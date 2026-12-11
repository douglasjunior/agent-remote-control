import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';

import type { PreviewSetupStep } from '../../projects/models/project-preview.model.js';
import type { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import { STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import { directoryIn } from '../utils/preview-run.util.js';

import { OutputTail } from './output-tail.js';
import { runToEnd } from './run-to-end.js';


/**
 * How many times the setup runs again because the manifests or lockfiles changed while it ran; past it, a setup that
 * keeps rewriting them (stamping a version, say) counts as done with what it wrote last.
 */
export const SETUP_RERUNS_FOR_CHANGES = 2;
export const DEPENDENCY_MANIFEST_FILES = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'] as const;

type SetupFailure = {
  readonly step: string;
  readonly failure: CodedText<MessageCode>;
  readonly logs: readonly string[];
  readonly logsCut: boolean;
};

/** How the setup steps of a folder ended: done, failed at a step, or cut short because the preview stopped. */
export type SetupOutcome = { readonly kind: 'done' } | { readonly kind: 'failed'; readonly failure: SetupFailure } | { readonly kind: 'stopped' };

/** Where the setup is: running a step, failed at one, or done (which a preview without steps always is). */
type SetupPhase =
  | { readonly kind: 'running'; readonly step: string }
  | { readonly kind: 'failed'; readonly failure: SetupFailure }
  | { readonly kind: 'done' };

type PreviewSetupOptions = {
  readonly folder: string;
  readonly mode: PreviewMode;
  readonly steps: readonly PreviewSetupStep[];
  /** Nothing runs before it: the end of the run the preview replaces in the folder and mode. */
  readonly previousEnded?: Promise<void>;
};

export type PreviewSetupDependencies = {
  readonly processes: IPreviewProcessPort;
  readonly folderWatch: IFolderWatchPort;
  /**
   * Runs `setup` unless the setup of the folder already runs for another preview, whose outcome it then shares;
   * `onStep` hears each step that starts, whichever preview runs it.
   */
  readonly coordinateSetup: (
    folder: string,
    onStep: (step: string) => void,
    setup: (report: (step: string) => void) => Promise<SetupOutcome>,
  ) => Promise<SetupOutcome>;
  readonly onChange: () => void;
  readonly onFailure: (step: string, failure: CodedText<MessageCode>) => void;
  /** A dev setup is done and a manifest or lockfile it watches was written. */
  readonly onManifestsWritten: () => void;
};

/**
 * The setup steps of a preview: they run in order, each to its end, once per start, sharing the run of another
 * preview of the folder. A dev setup fingerprints the manifests and lockfiles of the folder and of each step's
 * directory before and after it runs, runs again when they changed meanwhile, and once done watches them.
 */
export class PreviewSetup {
  private current: SetupPhase = { kind: 'done' };
  private done: Promise<boolean> = Promise.resolve(true);
  private started = false;
  private ended = false;
  private readonly tail = new OutputTail();
  private process?: IPreviewProcess;
  private fingerprintDone?: string;
  private stopWatching?: () => void;

  constructor(private readonly options: PreviewSetupOptions, private readonly deps: PreviewSetupDependencies) {}

  get phase(): SetupPhase {
    return this.current;
  }

  /** Whether the setup ended well, once it ended; `false` too when it stopped. */
  get ready(): Promise<boolean> {
    return this.done;
  }

  /** Starts the setup unless it already started. */
  start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    const previousEnded = this.options.previousEnded ?? Promise.resolve();
    if (this.options.steps.length === 0) {
      this.current = { kind: 'done' };
      this.done = previousEnded.then(() => !this.ended);
      return;
    }
    this.current = { kind: 'running', step: this.options.steps[0].name };
    this.done = previousEnded.then(() => this.run());
  }

  /** Runs the setup again from its first step. */
  restart(): void {
    this.started = false;
    this.start();
  }

  /** Whether the manifests and lockfiles differ from what they were when the setup was done. */
  async manifestsChanged(): Promise<boolean> {
    return await this.fingerprint() !== this.fingerprintDone;
  }

  async stop(): Promise<void> {
    this.ended = true;
    this.stopWatching?.();
    this.stopWatching = undefined;
    const process = this.process;
    this.process = undefined;
    await process?.stop();
  }

  private async run(): Promise<boolean> {
    const watching = this.options.mode === 'dev';
    let reruns = 0;
    for (;;) {
      const before = watching ? await this.fingerprint() : undefined;
      if (this.ended) {
        return false;
      }
      const outcome = await this.deps.coordinateSetup(this.options.folder, step => this.show(step), report => this.runSteps(report));
      if (this.ended) {
        return false;
      }
      if (outcome.kind === 'failed') {
        this.current = { kind: 'failed', failure: outcome.failure };
        this.deps.onFailure(outcome.failure.step, outcome.failure.failure);
        this.deps.onChange();
        return false;
      }
      if (outcome.kind === 'stopped') {
        continue;
      }
      const after = watching ? await this.fingerprint() : undefined;
      if (this.ended) {
        return false;
      }
      if (before !== after && reruns < SETUP_RERUNS_FOR_CHANGES) {
        reruns += 1;
        continue;
      }
      this.fingerprintDone = after;
      if (watching) {
        this.watch();
      }
      this.current = { kind: 'done' };
      this.deps.onChange();
      return true;
    }
  }

  private show(step: string): void {
    if (!this.ended) {
      this.current = { kind: 'running', step };
      this.deps.onChange();
    }
  }

  private async runSteps(report: (step: string) => void): Promise<SetupOutcome> {
    for (const step of this.options.steps) {
      this.tail.clear();
      report(step.name);
      const outcome = await this.runStep(step);
      if (outcome.kind !== 'done') {
        return outcome;
      }
    }
    return { kind: 'done' };
  }

  private async runStep(step: PreviewSetupStep): Promise<SetupOutcome> {
    const code = await runToEnd(this.deps.processes, {
      tail: this.tail,
      folder: this.options.folder,
      directory: directoryIn(this.options.folder, step.directory),
      command: step.command,
      started: (process) => {
        this.process = process;
      },
      stopped: () => this.ended,
    });
    this.process = undefined;
    if (this.ended) {
      return { kind: 'stopped' };
    }
    if (code === 0) {
      return { kind: 'done' };
    }
    const failure = code === 'timeout'
      ? messageOf('preview.setupTimedOut', { step: step.name, minutes: STEP_TIMEOUT_MS / 60_000 })
      : code === null
        ? messageOf('preview.setupStopped', { step: step.name })
        : messageOf('preview.setupStoppedWithCode', { step: step.name, code });
    return { kind: 'failed', failure: { step: step.name, failure, logs: [...this.tail.lines], logsCut: this.tail.isCut } };
  }

  private watchedFolders(): readonly string[] {
    return [...new Set([this.options.folder, ...this.options.steps.map(step => directoryIn(this.options.folder, step.directory))])];
  }

  private async fingerprint(): Promise<string> {
    const parts = await Promise.all(this.watchedFolders().map(folder => this.deps.folderWatch.fingerprint(folder, DEPENDENCY_MANIFEST_FILES)));
    return parts.join(':');
  }

  private watch(): void {
    if (this.stopWatching !== undefined) {
      return;
    }
    const unsubscribes = this.watchedFolders().map(folder =>
      this.deps.folderWatch.watch(folder, DEPENDENCY_MANIFEST_FILES, () => this.deps.onManifestsWritten()));
    this.stopWatching = () => unsubscribes.forEach(unsubscribe => unsubscribe());
  }
}
