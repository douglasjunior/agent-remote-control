import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewPhase, PreviewStopReason, PreviewTask } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { join } from 'node:path';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import type { PreviewState, PreviewStateBase, StoppedPreviewState } from '../models/preview-state.model.js';
import { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import { type IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import { IPreviewProxy, IPreviewProxyPort } from '../ports/preview-proxy.port.js';
import type { IPreviewReleasePort } from '../ports/preview-release.port.js';


export const READY_POLL_INTERVAL_MS = 500;
export const START_TIMEOUT_MS = 60_000;
export const BUILD_TIMEOUT_MS = 600_000;
export const DEPENDENCY_MANIFEST_FILES = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'] as const;
const PROXY_SESSION_FALLBACK_TTL_MS = 86_400_000;
/** The tail of the output of a step that a failure keeps, in bytes. */
export const LOG_BYTES_KEPT = 64 * 1024;
const ANSI_SEQUENCE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

type SetupOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly stopped: true }
  | { readonly ok: false; readonly stopped?: false; readonly failure: CodedText<MessageCode>; readonly logs: readonly string[]; readonly logsCut: boolean };

type Session = {
  readonly folder: string;
  /** The folder where commands run (`folder`, or a subfolder when `workingDir` is set). */
  readonly runFolder: string;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  state: PreviewState;
  /** The step the session is in, which a failure reports as the one that failed. */
  step: PreviewPhase;
  process?: IPreviewProcess;
  /** Where a running dev server listens. */
  port?: number;
  /** Authenticated reverse proxy for the running dev server. */
  proxy?: IPreviewProxy;
  /** Where the build of a bundled preview writes its files. */
  bundleDirectory?: string;
  /** The tail of the output of the running step, at most `LOG_BYTES_KEPT` bytes. */
  logs: string[];
  logBytes: number;
  /** Whether output before `logs` was dropped to stay within the cap. */
  logsCut: boolean;
  idleTimer?: ReturnType<typeof setTimeout>;
  buildTimer?: ReturnType<typeof setTimeout>;
  /** Resolves an active setup promise early when `stop` ends the session. */
  cancelSetup?: () => void;
  /** Setup command for this session when configured, used to rerun setup on dependency changes. */
  readonly setupCommand?: string;
  /** Dev or build command for this session. */
  readonly command: string;
  /** Preferred port for a dev preview; reused when free. */
  preferredPort?: number | null;
  /** Called once a dev port is chosen and differs from `preferredPort`. */
  readonly onPortAllocated?: (port: number) => Promise<void> | void;
  /** Hash of watched dependency files captured when setup ran. */
  dependencyFingerprint?: string;
  /** Unsubscribes the dependency file watcher for this session. */
  stopWatching?: () => void;
  /** Prevents overlapping dependency-triggered restarts. */
  restartingForDeps?: boolean;
  /** Signals another dependency change arrived while a restart was running. */
  pendingDepCheck?: boolean;
  /** Set once the session stopped or failed, so a late exit or poll changes nothing. */
  ended: boolean;
};

export type PreviewStartRequest = {
  readonly folder: string;
  /** Subfolder of `folder` where commands execute; defaults to `folder`. */
  readonly runFolder?: string;
  readonly project: string;
  readonly task?: PreviewTask;
  /** Run before starting or building when non-empty. */
  readonly setupCommand?: string | null;
  /** The dev command of a dev preview, the build command of a bundled one. */
  readonly command: string;
  readonly mode?: PreviewMode;
  /** Preferred port for a dev preview; reused when free. */
  readonly preferredPort?: number | null;
  /** Called once a dev port is chosen and differs from `preferredPort`. */
  readonly onPortAllocated?: (port: number) => Promise<void> | void;
  /** The folder a bundled preview serves after the build, relative to `runFolder`. */
  readonly outputDir?: string;
  /** Builds a running bundled preview again, which is how its files catch up with the changes made since the last build. */
  readonly rebuild?: boolean;
};

/**
 * Previews of a folder, which can be a project folder or a task folder: a dev preview runs the dev server on a free
 * loopback port and tells when it answers; a bundled one runs the build and serves its output. A folder has one of
 * each. A preview stops on request, when nobody has asked about it for the idle timeout, or when the server shuts down.
 */
@Injectable()
export class PreviewSessionsService implements OnModuleDestroy, IPreviewReleasePort {
  private readonly logger = new Logger(PreviewSessionsService.name);
  private readonly sessions = new Map<string, Session>();
  private readonly activeSetups = new Map<string, Promise<SetupOutcome>>();
  private readonly releasingFolders = new Map<string, number>();
  private readonly listeners = new Set<(state: PreviewState) => void>();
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
    await Promise.all([...this.sessions.values()].map(session => this.stop(session.folder, '', session.mode, undefined, 'shutdown')));
  }

  /** Whether the server is shutting down, which no preview may start in. */
  get isClosing(): boolean {
    return this.closing;
  }

  /** Whether a task folder is currently being released, which no preview may start in. */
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
    const stopped: StoppedPreviewState[] = [];
    let released = false;
    try {
      const outcomes = await Promise.all((['dev', 'bundled'] as const).map(mode => this.stop(folder, '', mode, undefined, 'idle')));
      stopped.push(...outcomes.filter((state): state is StoppedPreviewState => state.status === 'stopped' && state.reason !== 'not-started'));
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
        this.notify({ ...state, reason: released ? 'released' : 'idle' });
      }
    }
  }

  /** `listener` hears every state change of every preview; the returned function removes it. */
  onChange(listener: (state: PreviewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  state(folder: string, project: string, mode: PreviewMode = 'dev', task?: PreviewTask): PreviewState {
    return this.sessions.get(key(folder, mode))?.state ?? stoppedState(folder, project, mode, 'not-started', task);
  }

  /** Where the dev server of the folder listens, while it runs. */
  devPort(folder: string): number | undefined {
    const session = this.sessions.get(key(folder, 'dev'));
    return session?.state.status === 'running' ? session.port : undefined;
  }

  /** The directory the build of the folder wrote, while its bundled preview runs. */
  bundleDirectory(folder: string): string | undefined {
    const session = this.sessions.get(key(folder, 'bundled'));
    return session?.state.status === 'running' ? session.bundleDirectory : undefined;
  }

  /** Issues a single-use ticket for the running dev preview's authenticated proxy. */
  issueProxyTicket(folder: string, host: string): { readonly proxyPort: number; readonly ticket: string } | undefined {
    const session = this.sessions.get(key(folder, 'dev'));
    if (session?.state.status !== 'running' || !session.proxy) {
      return undefined;
    }
    this.touch(folder, 'dev');
    return { proxyPort: session.proxy.port, ticket: session.proxy.issueTicket(host) };
  }

  /** A browser session of the proxy lives as long as the preview may stay idle; a disabled idle stop falls back to a day. */
  private proxySessionTtlMs(): number {
    const idleMs = this.settings.get('PREVIEW_IDLE_TIMEOUT_MS');
    return idleMs > 0 ? idleMs : PROXY_SESSION_FALLBACK_TTL_MS;
  }

  /** Counts as someone still looking: the idle timer starts over. */
  touch(folder: string, mode: PreviewMode = 'dev'): void {
    const session = this.sessions.get(key(folder, mode));
    if (session?.state.status === 'running') {
      this.scheduleIdleStop(session);
    }
  }

  /** Starts the preview unless one already starts or runs for the folder; returns the state right after. */
  async start({ folder, runFolder = folder, project, task, setupCommand, command, mode = 'dev', preferredPort, onPortAllocated, outputDir, rebuild = false }: PreviewStartRequest): Promise<PreviewState> {
    if (this.closing) {
      return stoppedState(folder, project, mode, 'shutdown', task);
    }
    if (this.isReleasing(folder)) {
      return stoppedState(folder, project, mode, 'released', task);
    }
    const current = this.sessions.get(key(folder, mode));
    if (current?.state.status === 'running' && mode === 'bundled' && rebuild) {
      this.build(current, command);
      return current.state;
    }
    if (current && (current.state.status === 'starting' || current.state.status === 'running')) {
      this.touch(folder, mode);
      return current.state;
    }

    const hasSetup = setupCommand !== undefined && setupCommand !== null && setupCommand.trim() !== '';
    const initialPhase = hasSetup ? 'setup' : (mode === 'bundled' ? 'build' : 'start');
    const session: Session = {
      folder,
      runFolder,
      project,
      task,
      mode,
      state: { ...baseState(folder, project, mode, task), status: 'starting', phase: initialPhase },
      step: initialPhase,
      logs: [],
      logBytes: 0,
      logsCut: false,
      ...(hasSetup && { setupCommand }),
      command,
      preferredPort,
      onPortAllocated,
      ended: false,
    };
    this.sessions.set(key(folder, mode), session);
    if (mode === 'bundled') {
      session.bundleDirectory = join(runFolder, outputDir ?? 'dist');
    }
    if (hasSetup) {
      const beforeFingerprint = mode === 'dev' ? await this.dependencyFingerprint(session) : undefined;
      if (!session.ended) {
        this.publish(session, session.state);
        void this.coordinateSetup(session, setupCommand, command, beforeFingerprint);
      }
      return session.state;
    }
    this.publish(session, session.state);
    await this.startTargetPhase(session, command);
    return session.state;
  }

  private async coordinateSetup(
    session: Session,
    setupCommand: string,
    command: string,
    beforeFingerprint: string | undefined,
  ): Promise<void> {
    const existing = this.activeSetups.get(session.runFolder);
    if (existing) {
      const outcome = await existing;
      if (session.ended) {
        return;
      }
      if (outcome.ok) {
        await this.afterSetupOutcome(session, setupCommand, command, beforeFingerprint);
        return;
      }
      if (outcome.stopped) {
        await this.rerunSetup(session, setupCommand, command);
        return;
      }
      session.logs = [...outcome.logs];
      session.logsCut = outcome.logsCut;
      this.fail(session, outcome.failure);
      return;
    }
    const setupPromise = this.runSetup(session, setupCommand);
    this.activeSetups.set(session.runFolder, setupPromise);
    const outcome = await setupPromise;
    if (this.activeSetups.get(session.runFolder) === setupPromise) {
      this.activeSetups.delete(session.runFolder);
    }
    if (session.ended || !outcome.ok) {
      return;
    }
    await this.afterSetupOutcome(session, setupCommand, command, beforeFingerprint);
  }

  private async afterSetupOutcome(
    session: Session,
    setupCommand: string,
    command: string,
    beforeFingerprint: string | undefined,
  ): Promise<void> {
    if (await this.finishDevSetup(session, beforeFingerprint)) {
      await this.startTargetPhase(session, command);
      return;
    }
    if (!session.ended) {
      await this.rerunSetup(session, setupCommand, command);
    }
  }

  private async rerunSetup(session: Session, setupCommand: string, command: string): Promise<void> {
    const nextBefore = session.mode === 'dev' ? await this.dependencyFingerprint(session) : undefined;
    if (!session.ended) {
      await this.coordinateSetup(session, setupCommand, command, nextBefore);
    }
  }

  /**
   * Captures the post-setup dependency fingerprint and ensures watchers are active. Returns `false` if the session
   * ended or if a dependency file changed while setup was running (requiring one more setup cycle).
   */
  private async finishDevSetup(session: Session, beforeFingerprint: string | undefined): Promise<boolean> {
    if (session.mode !== 'dev' || !session.setupCommand) {
      return !session.ended;
    }
    const afterFingerprint = await this.dependencyFingerprint(session);
    if (session.ended) {
      return false;
    }
    if (beforeFingerprint !== undefined && afterFingerprint !== beforeFingerprint) {
      return false;
    }
    session.dependencyFingerprint = afterFingerprint;
    this.ensureDependencyWatch(session);
    return true;
  }

  private watchFolders(session: Session): readonly string[] {
    return session.runFolder === session.folder ? [session.runFolder] : [session.folder, session.runFolder];
  }

  private async dependencyFingerprint(session: Session): Promise<string> {
    const parts = await Promise.all(
      this.watchFolders(session).map(folder => this.folderWatch.fingerprint(folder, DEPENDENCY_MANIFEST_FILES)),
    );
    return parts.join(':');
  }

  private ensureDependencyWatch(session: Session): void {
    if (session.stopWatching) {
      return;
    }
    const unsubscribes = this.watchFolders(session).map(folder =>
      this.folderWatch.watch(folder, DEPENDENCY_MANIFEST_FILES, () => {
        void this.handleDependencyChange(session);
      }));
    session.stopWatching = () => {
      for (const unsubscribe of unsubscribes) {
        unsubscribe();
      }
    };
  }

  private async handleDependencyChange(session: Session): Promise<void> {
    if (session.ended || !session.setupCommand) {
      return;
    }
    if (session.restartingForDeps) {
      session.pendingDepCheck = true;
      return;
    }
    session.restartingForDeps = true;
    try {
      do {
        session.pendingDepCheck = false;
        const nextFingerprint = await this.dependencyFingerprint(session);
        if (session.ended || nextFingerprint === session.dependencyFingerprint) {
          continue;
        }
        clearTimeout(session.idleTimer);
        const previous = session.process;
        const previousProxy = session.proxy;
        session.process = undefined;
        session.port = undefined;
        session.proxy = undefined;
        await Promise.all([previous?.stop(), previousProxy?.close()]);
        if (session.ended) {
          return;
        }
        this.clearLogs(session);
        this.publish(session, { ...baseState(session.folder, session.project, session.mode, session.task), status: 'starting', phase: 'setup' });
        await this.coordinateSetup(session, session.setupCommand, session.command, nextFingerprint);
      } while (!session.ended && session.pendingDepCheck);
    } catch (error) {
      if (!session.ended) {
        this.fail(session, messageOf('preview.restartFailed', { detail: error instanceof Error ? error.message : String(error) }));
      }
    } finally {
      session.restartingForDeps = false;
      session.pendingDepCheck = false;
    }
  }

  private async startTargetPhase(session: Session, command: string): Promise<void> {
    if (session.mode === 'bundled') {
      this.build(session, command);
      return;
    }
    this.clearLogs(session);
    if (session.step !== 'start') {
      this.publish(session, { ...baseState(session.folder, session.project, session.mode, session.task), status: 'starting', phase: 'start' });
    }
    try {
      const port = await this.network.findFreePort(session.preferredPort ?? undefined);
      if (session.ended) {
        return;
      }
      if (session.preferredPort === null || session.preferredPort === undefined) {
        session.preferredPort = port;
        if (session.onPortAllocated) {
          Promise.resolve(session.onPortAllocated(port)).catch((error: unknown) => {
            this.logger.warn(`preview_port_save_failed: ${error instanceof Error ? error.message : String(error)}`);
          });
        }
      }
      this.spawn(session, port, command);
    } catch (error) {
      this.fail(session, messageOf('preview.startFailed', { detail: error instanceof Error ? error.message : String(error) }));
    }
  }

  private runSetup(session: Session, command: string): Promise<SetupOutcome> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (outcome: SetupOutcome) => {
        if (!settled) {
          settled = true;
          session.cancelSetup = undefined;
          resolve(outcome);
        }
      };
      session.cancelSetup = () => finish({ ok: false, stopped: true });
      let process: IPreviewProcess;
      try {
        process = this.processes.start({ directory: session.runFolder, command, port: 0 });
      } catch (error) {
        const failure = messageOf('preview.startFailed', { detail: error instanceof Error ? error.message : String(error) });
        this.fail(session, failure);
        finish({ ok: false, failure, logs: [], logsCut: false });
        return;
      }
      session.process = process;
      process.onOutput(text => this.remember(session, text));
      session.buildTimer = setTimeout(() => {
        if (!session.ended && session.process === process) {
          const failure = messageOf('preview.setupTimedOut', { minutes: BUILD_TIMEOUT_MS / 60_000 });
          const { logs, logsCut } = session;
          this.fail(session, failure);
          void process.stop();
          finish({ ok: false, failure, logs, logsCut });
        }
      }, BUILD_TIMEOUT_MS);
      session.buildTimer.unref();
      process.onExit((code) => {
        clearTimeout(session.buildTimer);
        if (session.process === process) {
          session.process = undefined;
        }
        if (session.ended) {
          return;
        }
        if (code !== 0) {
          const failure = code === null ? messageOf('preview.setupStopped') : messageOf('preview.setupStoppedWithCode', { code });
          const { logs, logsCut } = session;
          this.fail(session, failure);
          finish({ ok: false, failure, logs, logsCut });
          return;
        }
        finish({ ok: true });
      });
    });
  }

  /** Stops the preview of the folder, if any, and returns the stopped state, which says `reason`. */
  async stop(folder: string, project: string, mode: PreviewMode, task: PreviewTask | undefined, reason: Exclude<PreviewStopReason, 'not-started'>): Promise<PreviewState> {
    const session = this.sessions.get(key(folder, mode));
    if (!session) {
      return stoppedState(folder, project, mode, 'not-started', task);
    }
    session.ended = true;
    session.stopWatching?.();
    session.stopWatching = undefined;
    clearTimeout(session.idleTimer);
    clearTimeout(session.buildTimer);
    this.sessions.delete(key(folder, mode));
    const stopped = stoppedState(folder, session.project, mode, reason, session.task);
    this.publish(session, stopped);
    const proxy = session.proxy;
    session.proxy = undefined;
    try {
      await Promise.all([session.process?.stop(), proxy?.close()]);
    } finally {
      session.cancelSetup?.();
    }
    return stopped;
  }

  private spawn(session: Session, port: number, command: string): void {
    const process = this.processes.start({ directory: session.runFolder, command: command.replaceAll('{port}', String(port)), port });
    session.process = process;
    session.port = port;
    process.onOutput(text => this.remember(session, text));
    process.onExit((code) => {
      if (!session.ended && session.process === process) {
        const early = session.state.status !== 'running';
        this.fail(session, code === null
          ? messageOf(early ? 'preview.devServerStoppedEarly' : 'preview.devServerStopped')
          : messageOf(early ? 'preview.devServerStoppedEarlyWithCode' : 'preview.devServerStoppedWithCode', { code }));
      }
    });
    void this.waitUntilReady(session, port, process);
  }

  /** A build that ends well makes the preview running, with one more revision. */
  private build(session: Session, command: string): void {
    this.clearLogs(session);
    clearTimeout(session.idleTimer);
    this.publish(session, { ...baseState(session.folder, session.project, session.mode, session.task), status: 'starting', phase: 'build', revision: session.state.revision });
    let process: IPreviewProcess;
    try {
      process = this.processes.start({ directory: session.runFolder, command, port: 0 });
    } catch (error) {
      this.fail(session, messageOf('preview.startFailed', { detail: error instanceof Error ? error.message : String(error) }));
      return;
    }
    session.process = process;
    process.onOutput(text => this.remember(session, text));
    session.buildTimer = setTimeout(() => {
      if (!session.ended && session.process === process) {
        this.fail(session, messageOf('preview.buildTimedOut', { minutes: BUILD_TIMEOUT_MS / 60_000 }));
        void process.stop();
      }
    }, BUILD_TIMEOUT_MS);
    session.buildTimer.unref();
    process.onExit((code) => {
      clearTimeout(session.buildTimer);
      if (!session.ended && session.process === process) {
        void this.finishBuild(session, code);
      }
    });
  }

  private async finishBuild(session: Session, code: number | null): Promise<void> {
    if (code !== 0) {
      this.fail(session, code === null ? messageOf('preview.buildStopped') : messageOf('preview.buildStoppedWithCode', { code }));
      return;
    }
    const written = await this.bundles.hasEntry(session.bundleDirectory!);
    if (session.ended) {
      return;
    }
    if (!written) {
      this.fail(session, messageOf('preview.buildWroteNoIndex', { directory: session.bundleDirectory ?? '' }));
      return;
    }
    this.publish(session, { ...baseState(session.folder, session.project, session.mode, session.task), status: 'running', revision: session.state.revision + 1 });
    this.scheduleIdleStop(session);
  }

  private async waitUntilReady(session: Session, port: number, process: IPreviewProcess): Promise<void> {
    for (let waited = 0; waited < START_TIMEOUT_MS; waited += READY_POLL_INTERVAL_MS) {
      if (session.ended || session.process !== process) {
        return;
      }
      if (await this.network.isListening(port)) {
        if (!session.ended && session.process === process) {
          let proxy: IPreviewProxy;
          try {
            proxy = await this.proxies.start({
              targetPort: port,
              host: this.settings.started('HOST'),
              preferredPort: session.task === undefined && port < 65_535 ? port + 1 : undefined,
              sessionTtlMs: this.proxySessionTtlMs(),
              onActivity: () => this.touch(session.folder, session.mode),
            });
          } catch (error) {
            if (!session.ended && session.process === process) {
              this.fail(session, messageOf('preview.proxyFailed', { detail: error instanceof Error ? error.message : String(error) }));
              await session.process?.stop();
            }
            return;
          }
          if (session.ended || session.process !== process) {
            await proxy.close();
            return;
          }
          session.proxy = proxy;
          this.publish(session, { ...baseState(session.folder, session.project, session.mode, session.task), status: 'running', proxyPort: proxy.port });
          this.scheduleIdleStop(session);
        }
        return;
      }
      await new Promise(resolve => setTimeout(resolve, READY_POLL_INTERVAL_MS));
    }
    if (!session.ended && session.process === process) {
      this.fail(session, messageOf('preview.devServerSilent', { port, seconds: START_TIMEOUT_MS / 1_000 }));
      await session.process?.stop();
    }
  }

  private fail(session: Session, failure: CodedText<MessageCode>): void {
    session.ended = true;
    session.stopWatching?.();
    session.stopWatching = undefined;
    clearTimeout(session.idleTimer);
    clearTimeout(session.buildTimer);
    const proxy = session.proxy;
    session.proxy = undefined;
    void proxy?.close();
    this.logger.warn(`[Preview Failed] ${session.project}: ${failure.text}`);
    this.publish(session, {
      ...baseState(session.folder, session.project, session.mode, session.task),
      status: 'failed',
      revision: session.state.revision,
      phase: session.step,
      error: failure.text,
      code: failure.code,
      ...(failure.params && { params: failure.params }),
      logs: session.logs,
      logsCut: session.logsCut,
    });
  }

  private clearLogs(session: Session): void {
    session.logs = [];
    session.logBytes = 0;
    session.logsCut = false;
  }

  /** Keeps the tail of the output within `LOG_BYTES_KEPT`; a single line longer than that keeps its end. */
  private remember(session: Session, text: string): void {
    const lines = text.replace(ANSI_SEQUENCE, '').split(/\r?\n/).map(line => line.trimEnd()).filter(line => line !== '');
    const kept = [...session.logs, ...lines];
    let bytes = session.logBytes + lines.reduce((total, line) => total + Buffer.byteLength(line) + 1, 0);
    while (bytes > LOG_BYTES_KEPT && kept.length > 1) {
      bytes -= Buffer.byteLength(kept.shift()!) + 1;
      session.logsCut = true;
    }
    if (bytes > LOG_BYTES_KEPT) {
      kept[0] = tailBytes(kept[0], LOG_BYTES_KEPT - 1);
      bytes = Buffer.byteLength(kept[0]) + 1;
      session.logsCut = true;
    }
    session.logs = kept;
    session.logBytes = bytes;
  }

  private scheduleIdleStop(session: Session): void {
    clearTimeout(session.idleTimer);
    const idleMs = this.settings.get('PREVIEW_IDLE_TIMEOUT_MS');
    if (idleMs > 0) {
      session.idleTimer = setTimeout(() => {
        this.logger.log(`[Preview Stopped] ${session.project}: idle`);
        void this.stop(session.folder, session.project, session.mode, session.task, 'idle');
      }, idleMs);
      session.idleTimer.unref();
    }
  }

  private publish(session: Session, state: PreviewState): void {
    session.state = state;
    if ('phase' in state) {
      session.step = state.phase;
    }
    this.notify(state);
  }

  private notify(state: PreviewState): void {
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (error) {
        this.logger.error(`preview_listener_failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}

/** The last `max` bytes of `text`, starting on a character boundary. */
function tailBytes(text: string, max: number): string {
  const bytes = Buffer.from(text);
  let start = Math.max(0, bytes.length - max);
  while (start < bytes.length && (bytes[start] & 0xC0) === 0x80) {
    start += 1;
  }
  return bytes.subarray(start).toString();
}

function key(folder: string, mode: PreviewMode): string {
  return `${mode}:${folder}`;
}

function baseState(folder: string, project: string, mode: PreviewMode, task?: PreviewTask): PreviewStateBase {
  return { folder, project, ...(task !== undefined && { task }), mode, revision: 0 };
}

function stoppedState(folder: string, project: string, mode: PreviewMode, reason: PreviewStopReason, task?: PreviewTask): StoppedPreviewState {
  return { ...baseState(folder, project, mode, task), status: 'stopped', reason };
}
