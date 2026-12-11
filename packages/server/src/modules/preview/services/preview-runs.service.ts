import { outputSourceKey, type PreviewMode, type PreviewOutputSource, type PreviewStopReason, type PreviewTask } from '@agent-remote-control/protocol/preview';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import type { PreviewOutputChange } from '../models/preview-output.model.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import { IPreviewProcessPort } from '../ports/preview-process.port.js';
import { IPreviewProxyPort } from '../ports/preview-proxy.port.js';
import type { IPreviewReleasePort } from '../ports/preview-release.port.js';
import { errorText } from '../utils/preview-run.util.js';

import { PreviewRun } from './preview-run.js';
import type { SetupOutcome, SharedSetupRun } from './preview-setup.js';
import type { SetupProgress } from './setup-progress.js';


const PROXY_SESSION_FALLBACK_TTL_MS = 86_400_000;

export type PreviewStartRequest = {
  readonly folder: string;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly preview: ProjectPreview;
  /** The web service to open. */
  readonly service: string;
  /** `open` starts what is missing; `retry` also starts again what failed; `rebuild` builds a bundled service again. */
  readonly action: 'open' | 'retry' | 'rebuild';
  /** The ports the services had last, tried first: a project folder's dev preview passes them, a task folder none. */
  readonly preferredPorts?: ReadonlyMap<string, number>;
  readonly onPortAllocated?: (service: string, port: number) => void;
};

const MODES: readonly PreviewMode[] = ['dev', 'bundled'];


type Entry = {
  readonly folder: string;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly run: PreviewRun;
  idleTimer?: ReturnType<typeof setTimeout>;
};

/**
 * The previews of every folder, a project folder or a task folder, one per mode: a dev preview runs the services of the
 * opened previews on loopback ports, a bundled one builds the opened web services and serves their files. A preview
 * stops when nobody has used it for the idle timeout, when its project's preview is recorded again, when its task
 * folder is released and when the server shuts down.
 */
@Injectable()
export class PreviewRunsService implements OnModuleDestroy, IPreviewReleasePort {
  private readonly logger = new Logger(PreviewRunsService.name);
  private readonly entries = new Map<string, Entry>();
  private readonly activeSetups = new Map<string, SharedSetupRun>();
  private readonly releasingFolders = new Map<string, number>();
  /** The end of each run that stopped and is still ending, by folder and mode, which the next run there waits for. */
  private readonly endings = new Map<string, Promise<void>>();
  private readonly listeners = new Set<(state: PreviewState) => void>();
  /** The readers of output, by folder, mode and source. */
  private readonly outputReaders = new Map<string, Set<(change: PreviewOutputChange) => void>>();
  private closing = false;

  constructor(
    @Inject(IPreviewProcessPort) private readonly processes: IPreviewProcessPort,
    @Inject(IPreviewNetworkPort) private readonly network: IPreviewNetworkPort,
    @Inject(IPreviewProxyPort) private readonly proxies: IPreviewProxyPort,
    @Inject(IPreviewBundlePort) private readonly bundles: IPreviewBundlePort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(IFolderWatchPort) private readonly folderWatch: IFolderWatchPort,
  ) {}

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    await Promise.all([...this.entries.values()].map(entry => this.stop(entry.folder, entry.mode, 'shutdown')));
    await Promise.all(this.endings.values());
  }

  /** Whether the server is shutting down, which no preview may start in. */
  get isClosing(): boolean {
    return this.closing;
  }

  /** Whether a task folder is being released, which no preview may start in. */
  isReleasing(folder: string): boolean {
    return (this.releasingFolders.get(folder) ?? 0) > 0;
  }

  /**
   * Stops and awaits every preview of `folder` and keeps new starts blocked while `work` runs. The previews stop as
   * `idle` meanwhile; when `work` ends with the folder released they are reported `released`, and when the folder stays
   * (or `work` fails) they are reported `idle` again, which makes their panels open them once more.
   */
  async duringRelease<T extends { readonly released: boolean }>(folder: string, work: () => Promise<T>): Promise<T> {
    this.releasingFolders.set(folder, (this.releasingFolders.get(folder) ?? 0) + 1);
    const stopped: PreviewState[] = [];
    let released = false;
    try {
      const outcomes = await Promise.all(MODES.map(mode => this.stop(folder, mode, 'idle')));
      stopped.push(...outcomes.filter((state): state is PreviewState => state !== undefined));
      await Promise.all(MODES.map(mode => this.endings.get(key(folder, mode))));
      const result = await work();
      released = result.released;
      return result;
    } finally {
      const remaining = this.releasingFolders.get(folder)! - 1;
      if (remaining === 0) {
        this.releasingFolders.delete(folder);
      } else {
        this.releasingFolders.set(folder, remaining);
      }
      for (const state of stopped) {
        this.notify({ ...state, run: { status: 'stopped', reason: released ? 'released' : 'idle' } });
      }
    }
  }

  /** Stops every preview of `project`, its task folders included, as `changed`: its preview was recorded again. */
  async stopProject(project: string): Promise<void> {
    const entries = [...this.entries.values()].filter(entry => entry.project === project);
    await Promise.all(entries.map(entry => this.stop(entry.folder, entry.mode, 'changed')));
  }

  /** `listener` hears every state change of every preview; the returned function removes it. */
  onChange(listener: (state: PreviewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * `listener` hears the output of a source of the folder's preview in `mode`: at once what it holds, then the lines it
   * adds, and a `reset` with what it holds whenever it starts over (a new run of the preview, a step or a service that
   * runs again). A source the run does not have, or no run, reads as empty. The returned function stops it.
   */
  watchOutput(folder: string, mode: PreviewMode, source: PreviewOutputSource, listener: (change: PreviewOutputChange) => void): () => void {
    const readerKey = outputKey(folder, mode, source);
    const readers = this.outputReaders.get(readerKey) ?? new Set();
    readers.add(listener);
    this.outputReaders.set(readerKey, readers);
    listener(this.outputReset(folder, mode, source));
    return () => {
      readers.delete(listener);
      if (readers.size === 0 && this.outputReaders.get(readerKey) === readers) {
        this.outputReaders.delete(readerKey);
      }
    };
  }

  /** What a source of the folder's preview in `mode` holds now: empty for a source the run does not have, or no run. */
  output(folder: string, mode: PreviewMode, source: PreviewOutputSource): Extract<PreviewOutputChange, { kind: 'reset' }> {
    return this.outputReset(folder, mode, source);
  }

  state(folder: string, project: string, mode: PreviewMode, task?: PreviewTask): PreviewState {
    const entry = this.entries.get(key(folder, mode));
    return entry === undefined ? stoppedState(folder, project, mode, 'not-started', task) : stateOf(entry);
  }

  /** Where a service of the folder's dev preview listens, while it runs. */
  servicePort(folder: string, service: string): number | undefined {
    return this.entries.get(key(folder, 'dev'))?.run.servicePort(service);
  }

  /** The directory a web service of the folder's bundled preview is served from, while it runs. */
  bundleDirectory(folder: string, service: string): string | undefined {
    return this.entries.get(key(folder, 'bundled'))?.run.bundleDirectory(service);
  }

  /** Issues a single-use ticket for the authenticated proxy of a running web service of the folder's dev preview. */
  issueProxyTicket(folder: string, service: string, host: string): { readonly proxyPort: number; readonly ticket: string } | undefined {
    const ticket = this.entries.get(key(folder, 'dev'))?.run.issueTicket(service, host);
    if (ticket !== undefined) {
      this.touch(folder, 'dev');
    }
    return ticket;
  }

  /** Counts as someone still looking: the idle timer starts over. */
  touch(folder: string, mode: PreviewMode): void {
    const entry = this.entries.get(key(folder, mode));
    if (entry !== undefined) {
      this.scheduleIdleStop(entry);
    }
  }

  /** Opens, retries or rebuilds a service of the folder's preview; returns the state right after. */
  start(request: PreviewStartRequest): PreviewState {
    const { folder, project, task, mode } = request;
    if (this.closing) {
      return stoppedState(folder, project, mode, 'shutdown', task);
    }
    if (this.isReleasing(folder)) {
      return stoppedState(folder, project, mode, 'released', task);
    }
    for (const other of MODES) {
      const existing = this.entries.get(key(folder, other));
      if (existing !== undefined && !isDeepStrictEqual(existing.run.definition, request.preview)) {
        void this.stop(folder, other, 'changed');
      }
    }
    const entry = this.entries.get(key(folder, mode)) ?? this.create(request);
    switch (request.action) {
      case 'open':
        entry.run.open(request.service);
        break;
      case 'retry':
        entry.run.retry(request.service);
        break;
      case 'rebuild':
        entry.run.rebuild(request.service);
        break;
    }
    this.touch(folder, mode);
    return stateOf(entry);
  }

  /** Stops the preview of the folder in `mode`, if any, and returns the stopped state, which says `reason`. */
  async stop(folder: string, mode: PreviewMode, reason: Exclude<PreviewStopReason, 'not-started'>): Promise<PreviewState | undefined> {
    const entry = this.entries.get(key(folder, mode));
    if (entry === undefined) {
      return undefined;
    }
    this.entries.delete(key(folder, mode));
    clearTimeout(entry.idleTimer);
    const stopped = stoppedState(folder, entry.project, mode, reason, entry.task);
    this.notify(stopped);
    // An ending always resolves, so a run that failed to end never keeps the folder from starting again.
    const ended = Promise.allSettled([this.endings.get(key(folder, mode)), entry.run.stop()]).then((outcomes) => {
      for (const outcome of outcomes) {
        if (outcome.status === 'rejected') {
          this.logger.error(`preview_stop_failed: ${entry.project}: ${errorText(outcome.reason)}`);
        }
      }
    });
    this.endings.set(key(folder, mode), ended);
    await ended;
    if (this.endings.get(key(folder, mode)) === ended) {
      this.endings.delete(key(folder, mode));
    }
    return stopped;
  }

  private create(request: PreviewStartRequest): Entry {
    const { folder, project, task, mode } = request;
    const run: PreviewRun = new PreviewRun(
      {
        folder,
        mode,
        preview: request.preview,
        preferredPorts: request.preferredPorts,
        onPortAllocated: request.onPortAllocated,
        previousEnded: this.endings.get(key(folder, mode)),
      },
      {
        processes: this.processes,
        network: this.network,
        proxies: this.proxies,
        bundles: this.bundles,
        folderWatch: this.folderWatch,
        proxyHost: this.settings.started('HOST'),
        proxySessionTtlMs: () => this.proxySessionTtlMs(),
        coordinateSetup: (setupFolder, progress, setup) => this.coordinateSetup(setupFolder, progress, setup),
        // A preview that stopped is reported once, by `stop`; what its processes do while they end is not news.
        onChange: () => {
          const current = this.entries.get(key(folder, mode));
          if (current?.run === run) {
            this.notify(stateOf(current));
          }
        },
        onOutput: (source, event) => {
          if (this.entries.get(key(folder, mode))?.run === run) {
            this.publishOutput(folder, mode, source, event.kind === 'append' ? event : this.outputReset(folder, mode, source));
          }
        },
        onActivity: () => this.touch(folder, mode),
        onFailure: (name, failure) => this.logger.warn(`[Preview Failed] ${project} ${name}: ${failure.text}`),
      },
    );
    const entry: Entry = { folder, project, ...(task !== undefined && { task }), mode, run };
    this.entries.set(key(folder, mode), entry);
    const prefix = `${key(folder, mode)}|`;
    for (const [readerKey, readers] of this.outputReaders) {
      if (readerKey.startsWith(prefix)) {
        readers.forEach(reader => reader({ kind: 'reset', lines: [], cut: false }));
      }
    }
    return entry;
  }

  /** The setup of a folder runs once at a time: a preview that asks while it runs shares its progress and outcome. */
  private coordinateSetup(folder: string, progress: SetupProgress, setup: (progress: SetupProgress) => Promise<SetupOutcome>): SharedSetupRun {
    const running = this.activeSetups.get(folder);
    if (running !== undefined) {
      return running;
    }
    const shared: SharedSetupRun = { progress, outcome: setup(progress) };
    this.activeSetups.set(folder, shared);
    const forget = () => {
      if (this.activeSetups.get(folder) === shared) {
        this.activeSetups.delete(folder);
      }
    };
    void shared.outcome.then(forget, forget);
    return shared;
  }

  private outputReset(folder: string, mode: PreviewMode, source: PreviewOutputSource): Extract<PreviewOutputChange, { kind: 'reset' }> {
    const snapshot = this.entries.get(key(folder, mode))?.run.output(source)?.snapshot();
    return { kind: 'reset', lines: snapshot?.lines ?? [], cut: snapshot?.cut ?? false };
  }

  private publishOutput(folder: string, mode: PreviewMode, source: PreviewOutputSource, change: PreviewOutputChange): void {
    this.outputReaders.get(outputKey(folder, mode, source))?.forEach(reader => reader(change));
  }

  /** A browser session of a proxy lives as long as the preview may stay idle; a disabled idle stop falls back to a day. */
  private proxySessionTtlMs(): number {
    const idleMs = this.settings.get('PREVIEW_IDLE_TIMEOUT_MS');
    return idleMs > 0 ? idleMs : PROXY_SESSION_FALLBACK_TTL_MS;
  }

  private scheduleIdleStop(entry: Entry): void {
    clearTimeout(entry.idleTimer);
    const idleMs = this.settings.get('PREVIEW_IDLE_TIMEOUT_MS');
    if (idleMs > 0) {
      entry.idleTimer = setTimeout(() => {
        this.logger.log(`[Preview Stopped] ${entry.project}: idle`);
        void this.stop(entry.folder, entry.mode, 'idle');
      }, idleMs);
      entry.idleTimer.unref();
    }
  }

  private notify(state: PreviewState): void {
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (error) {
        this.logger.error(`preview_listener_failed: ${errorText(error)}`);
      }
    }
  }
}

function key(folder: string, mode: PreviewMode): string {
  return `${mode}:${folder}`;
}

function outputKey(folder: string, mode: PreviewMode, source: PreviewOutputSource): string {
  return `${key(folder, mode)}|${outputSourceKey(source)}`;
}

function stateOf(entry: Entry): PreviewState {
  return { folder: entry.folder, project: entry.project, ...(entry.task !== undefined && { task: entry.task }), mode: entry.mode, run: entry.run.snapshot() };
}

function stoppedState(folder: string, project: string, mode: PreviewMode, reason: PreviewStopReason, task?: PreviewTask): PreviewState {
  return { folder, project, ...(task !== undefined && { task }), mode, run: { status: 'stopped', reason } };
}
