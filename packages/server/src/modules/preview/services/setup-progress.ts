import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewSetupStepState } from '@agent-remote-control/protocol/preview';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';

import type { PreviewSetupStep } from '../../projects/models/project-preview.model.js';
import { codedError } from '../utils/preview-run.util.js';

import { OutputLog, type OutputLogEvent } from './output-log.js';
import type { OutputMasker } from './output-masker.js';


type StepStatus =
  | { readonly status: 'waiting' | 'running' | 'done' }
  | { readonly status: 'failed'; readonly failure: CodedText<MessageCode> };

type StepProgress = {
  readonly step: PreviewSetupStep;
  readonly log: OutputLog;
  current: StepStatus;
};

/**
 * One run of the setup steps of a folder: where each step is and the output each wrote. The previews of the folder
 * that share the run read the same progress; listeners hear every status change and every line.
 */
export class SetupProgress {
  private readonly steps: readonly StepProgress[];
  private readonly changeListeners = new Set<() => void>();
  private readonly outputListeners = new Set<(step: string, event: OutputLogEvent) => void>();

  constructor(steps: readonly PreviewSetupStep[], masker: OutputMasker) {
    this.steps = steps.map((step) => {
      const log = new OutputLog(masker);
      log.onEvent(event => this.outputListeners.forEach(listener => listener(step.name, event)));
      return { step, log, current: { status: 'waiting' } };
    });
  }

  snapshot(): PreviewSetupStepState[] {
    return this.steps.map(({ step: { name }, current }) => current.status === 'failed'
      ? { name, status: 'failed', ...codedError(current.failure) }
      : { name, status: current.status });
  }

  get failed(): boolean {
    return this.steps.some(step => step.current.status === 'failed');
  }

  /** The steps in order, each with the log its run writes to. */
  get entries(): readonly { readonly step: PreviewSetupStep; readonly log: OutputLog }[] {
    return this.steps;
  }

  /** The output of a step, `undefined` for a step the setup does not have. */
  output(step: string): OutputLog | undefined {
    return this.find(step)?.log;
  }

  /** Masks the output kept of every step again. */
  remask(): void {
    this.steps.forEach(({ log }) => log.remask());
  }

  begin(step: string): void {
    this.set(step, { status: 'running' });
  }

  finish(step: string): void {
    this.set(step, { status: 'done' });
  }

  fail(step: string, failure: CodedText<MessageCode>): void {
    this.set(step, { status: 'failed', failure });
  }

  /** Calls `listener` when a step changes status; returns the function that stops it. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => void this.changeListeners.delete(listener);
  }

  /** Calls `listener` with the output of every step; returns the function that stops it. */
  onOutput(listener: (step: string, event: OutputLogEvent) => void): () => void {
    this.outputListeners.add(listener);
    return () => void this.outputListeners.delete(listener);
  }

  private find(step: string): StepProgress | undefined {
    return this.steps.find(candidate => candidate.step.name === step);
  }

  /** Changes the status of a step the setup has: only its own steps run. */
  private set(step: string, current: StepStatus): void {
    const progress = this.find(step);
    if (progress !== undefined) {
      progress.current = current;
      this.changeListeners.forEach(listener => listener());
    }
  }
}
