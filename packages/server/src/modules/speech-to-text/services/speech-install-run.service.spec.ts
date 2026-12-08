import { beforeEach, describe, expect, it } from '@rstest/core';

import type { SpeechInstallOutcome, SpeechInstallReport } from '../models/speech-install.model.js';

import { SpeechInstallRunService } from './speech-install-run.service.js';


const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const OK: SpeechInstallOutcome = { ok: true };
const CANCELLED: SpeechInstallOutcome = { ok: false, cancelled: true, reason: 'cancelled' };

describe('SpeechInstallRunService', () => {
  let runs: SpeechInstallRunService;
  /** How many runs of `work` started. */
  let started: number;
  /** Runs until the run is cancelled, reporting through `report`. */
  let report: SpeechInstallReport;

  const untilCancelled = (signal: AbortSignal, onReport: SpeechInstallReport): Promise<SpeechInstallOutcome> => {
    started++;
    report = onReport;
    return new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve(CANCELLED));
    });
  };

  beforeEach(() => {
    runs = new SpeechInstallRunService();
    started = 0;
  });

  it('should share the run that is going with every caller, and start a new one after it ended', async () => {
    const first = runs.start(untilCancelled);
    const second = runs.start(async () => OK);
    await Promise.resolve();

    expect(second).toBe(first);
    expect(started).toBe(1);
    runs.cancel();
    await expect(first).resolves.toEqual(CANCELLED);

    await expect(runs.start(async () => OK)).resolves.toEqual(OK);
  });

  it('should do nothing when cancelled with no run going', () => {
    expect(() => runs.cancel()).not.toThrow();
  });

  it('should report the progress rounded to hundredths and kept within 0 and 1, telling listeners of each change only', async () => {
    const seen: unknown[] = [];
    runs.onChange(() => seen.push(runs.progress()));
    const run = runs.start(untilCancelled);
    await Promise.resolve();

    report('tools', -0.5);
    report('tools', 0.123);
    report('tools', 0.124);
    report('model', 0.124);
    report('warmup', 2);
    expect(runs.progress()).toEqual({ part: 'warmup', progress: 1 });
    runs.cancel();
    await run;

    expect(seen).toEqual([
      { part: 'tools', progress: 0 },
      { part: 'tools', progress: 0.12 },
      { part: 'model', progress: 0.12 },
      { part: 'warmup', progress: 1 },
      undefined,
    ]);
    expect(runs.progress()).toBeUndefined();
  });

  it('should stop telling a listener that unsubscribed', async () => {
    const calls: number[] = [];
    runs.onChange(() => calls.push(1))();

    await runs.start(async () => OK);

    expect(calls).toEqual([]);
  });

  describe('exclusive tasks', () => {
    it('should hold back a run requested while a task runs until the task ends', async () => {
      const order: string[] = [];
      const gate = deferred<void>();
      const task = runs.exclusively(async () => {
        await gate.promise;
        order.push('task done');
      });

      const run = runs.start(async () => {
        order.push('run');
        return OK;
      });
      await Promise.resolve();
      expect(order).toEqual([]);
      gate.resolve();
      await task;
      await expect(run).resolves.toEqual(OK);

      expect(order).toEqual(['task done', 'run']);
    });

    it('should cancel a run that is going, wait for it and then do the task', async () => {
      const run = runs.start(untilCancelled);
      await Promise.resolve();

      await expect(runs.exclusively(async () => runs.progress())).resolves.toBeUndefined();

      await expect(run).resolves.toEqual(CANCELLED);
    });

    it('should reject only the caller of a task that fails, and go on with the next one', async () => {
      await expect(runs.exclusively(() => Promise.reject(new Error('disk')))).rejects.toThrow('disk');
      await expect(runs.exclusively(async () => 'next')).resolves.toBe('next');
    });
  });
});
