import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewSetupStepState } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';

import type { PreviewSetupStep } from '../../projects/models/project-preview.model.js';
import type { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import { STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import { directoryIn } from '../utils/preview-run.util.js';

import type { OutputLog, OutputLogEvent } from './output-log.js';
import { runToEnd } from './run-to-end.js';
import { SetupProgress } from './setup-progress.js';


/**
 * How many times the setup runs again because the manifests or lockfiles changed while it ran; past it, a setup that
 * keeps rewriting them (stamping a version, say) counts as done with what it wrote last.
 */
export const SETUP_RERUNS_FOR_CHANGES = 2;
export const DEPENDENCY_MANIFEST_FILES = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'] as const;

/** How the setup steps of a folder ended: done, failed at a step, or cut short because the preview stopped. */
export type SetupOutcome =
  | { readonly kind: 'done' }
  | { readonly kind: 'failed'; readonly step: string; readonly failure: CodedText<MessageCode> }
  | { readonly kind: 'stopped' };

/** A run of the setup of a folder: its progress and how it ends. */
export type SharedSetupRun = { readonly progress: SetupProgress; readonly outcome: Promise<SetupOutcome> };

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
   * Runs `setup` with `progress` unless the setup of the folder already runs for another preview, whose progress and
   * outcome it then shares.
   */
  readonly coordinateSetup: (folder: string, progress: SetupProgress, setup: (progress: SetupProgress) => Promise<SetupOutcome>) => SharedSetupRun;
  readonly onChange: () => void;
  /** A step's output changed; a `reset` also comes when the setup runs again, with what its new run holds. */
  readonly onOutput: (step: string, event: OutputLogEvent) => void;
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
  private progress: SetupProgress;
  private unfollow?: () => void;
  private done: Promise<boolean> = Promise.resolve(true);
  private started = false;
  private ended = false;
  private process?: IPreviewProcess;
  private fingerprintDone?: string;
  private stopWatching?: () => void;

  constructor(private readonly options: PreviewSetupOptions, private readonly deps: PreviewSetupDependencies) {
    this.progress = new SetupProgress(options.steps);
  }

  snapshot(): PreviewSetupStepState[] {
    return this.progress.snapshot();
  }

  get failed(): boolean {
    return this.progress.failed;
  }

  /** The output of a step of the run the setup follows. */
  output(step: string): OutputLog | undefined {
    return this.progress.output(step);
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
      this.done = previousEnded.then(() => !this.ended);
      return;
    }
    this.follow(this.progress);
    this.done = previousEnded.then(() => this.run());
  }

  /** Runs the setup again from its first step. */
  restart(): void {
    this.started = false;
    this.follow(new SetupProgress(this.options.steps));
    this.start();
  }

  /** Whether the manifests and lockfiles differ from what they were when the setup was done. */
  async manifestsChanged(): Promise<boolean> {
    return await this.fingerprint() !== this.fingerprintDone;
  }

  async stop(): Promise<void> {
    this.ended = true;
    this.unfollow?.();
    this.unfollow = undefined;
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
      const shared = this.deps.coordinateSetup(this.options.folder, this.progress, progress => this.runSteps(progress));
      this.follow(shared.progress);
      const outcome = await shared.outcome;
      if (this.ended) {
        return false;
      }
      if (outcome.kind === 'failed') {
        this.deps.onFailure(outcome.step, outcome.failure);
        return false;
      }
      if (outcome.kind === 'stopped') {
        this.follow(new SetupProgress(this.options.steps));
        continue;
      }
      const after = watching ? await this.fingerprint() : undefined;
      if (this.ended) {
        return false;
      }
      if (before !== after && reruns < SETUP_RERUNS_FOR_CHANGES) {
        reruns += 1;
        this.follow(new SetupProgress(this.options.steps));
        continue;
      }
      this.fingerprintDone = after;
      if (watching) {
        this.watch();
      }
      return true;
    }
  }

  /** Follows a run of the setup: its changes and its output reach the preview, which starts over on what it holds. */
  private follow(progress: SetupProgress): void {
    if (progress === this.progress && this.unfollow !== undefined) {
      return;
    }
    this.unfollow?.();
    this.progress = progress;
    const stopChanges = progress.onChange(() => this.deps.onChange());
    const stopOutput = progress.onOutput((step, event) => this.deps.onOutput(step, event));
    this.unfollow = () => {
      stopChanges();
      stopOutput();
    };
    this.options.steps.forEach(step => this.deps.onOutput(step.name, { kind: 'reset' }));
    this.deps.onChange();
  }

  private async runSteps(progress: SetupProgress): Promise<SetupOutcome> {
    for (const step of this.options.steps) {
      progress.begin(step.name);
      const outcome = await this.runStep(step, progress.output(step.name)!);
      if (outcome.kind === 'failed') {
        progress.fail(step.name, outcome.failure);
      }
      if (outcome.kind !== 'done') {
        return outcome;
      }
      progress.finish(step.name);
    }
    return { kind: 'done' };
  }

  private async runStep(step: PreviewSetupStep, log: OutputLog): Promise<SetupOutcome> {
    const code = await runToEnd(this.deps.processes, {
      log,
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
    return { kind: 'failed', step: step.name, failure };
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
