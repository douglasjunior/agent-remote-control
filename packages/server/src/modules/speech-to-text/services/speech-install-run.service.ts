import type { SpeechStep } from '@agent-remote-control/protocol/speech';
import { Injectable } from '@nestjs/common';

import type { SpeechInstallOutcome, SpeechInstallProgress, SpeechInstallReport } from '../models/speech-install.model.js';


/**
 * The one install run of the process and its progress. Callers while a run is going share it, whichever device started
 * it, and a task that must not overlap a run (the removal) waits for it and holds back the next one.
 */
@Injectable()
export class SpeechInstallRunService {
  /** What callers wait on: the run, and the wait for an exclusive task before it starts. */
  private shared?: Promise<SpeechInstallOutcome>;
  private running?: Promise<SpeechInstallOutcome>;
  private controller?: AbortController;
  private current?: SpeechInstallProgress;
  private readonly listeners = new Set<() => void>();
  /** Ends when the exclusive task that is running, or the last one, has ended. */
  private exclusive: Promise<unknown> = Promise.resolve();

  /**
   * Starts `work` once no exclusive task runs, or hands back the run that is going, whose `work` is the one that runs.
   * `work` never rejects: it turns every failure into its outcome.
   */
  start(work: (signal: AbortSignal, report: SpeechInstallReport) => Promise<SpeechInstallOutcome>): Promise<SpeechInstallOutcome> {
    this.shared ??= this.exclusive.then(() => this.begin(work));
    return this.shared;
  }

  /** The step being installed and how far the whole setup is; `undefined` while none runs. */
  progress(): SpeechInstallProgress | undefined {
    return this.current;
  }

  cancel(): void {
    this.controller?.abort();
  }

  /**
   * Stops the run and waits for it, then does the task while no run can start: a run requested meanwhile begins when the
   * task ends. A rejection of the task reaches only the caller.
   */
  exclusively<T>(task: () => Promise<T>): Promise<T> {
    const run = this.exclusive.then(async () => {
      this.cancel();
      await this.running;
      return task();
    });
    this.exclusive = run.catch(() => undefined);
    return run;
  }

  /** Called when the run starts, moves along or ends; returns the function that stops listening. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private begin(work: (signal: AbortSignal, report: SpeechInstallReport) => Promise<SpeechInstallOutcome>): Promise<SpeechInstallOutcome> {
    const controller = new AbortController();
    this.controller = controller;
    this.running = work(controller.signal, (step, fraction) => this.report(step, fraction)).finally(() => {
      this.shared = undefined;
      this.running = undefined;
      this.controller = undefined;
      this.current = undefined;
      this.notify();
    });
    return this.running;
  }

  private report(step: SpeechStep, fraction: number): void {
    const progress = Math.min(1, Math.max(0, Math.round(fraction * 100) / 100));
    if (this.current?.part !== step || this.current.progress !== progress) {
      this.current = { part: step, progress };
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
