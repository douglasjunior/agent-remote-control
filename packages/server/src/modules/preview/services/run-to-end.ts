import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import { errorText } from '../utils/preview-run.util.js';

import type { OutputTail } from './output-tail.js';


/** How long a setup step or a build may run. */
export const STEP_TIMEOUT_MS = 600_000;

/** How a command run to its end ended: its exit code, `null` for a signal or a process that could not start, or a timeout. */
type RunToEndOutcome = number | null | 'timeout';

/**
 * Runs a command that takes no port until it ends or `STEP_TIMEOUT_MS` passes, keeping its output in `tail`; it ends
 * the process on a timeout, and answers `null` when `stopped` turned true while it waited.
 */
export function runToEnd(processes: IPreviewProcessPort, { tail, directory, command, started, stopped }: {
  readonly tail: OutputTail;
  readonly directory: string;
  readonly command: string;
  readonly started: (process: IPreviewProcess) => void;
  readonly stopped: () => boolean;
}): Promise<RunToEndOutcome> {
  return new Promise((resolve) => {
    let process: IPreviewProcess;
    try {
      process = processes.start({ directory, command, port: null });
    } catch (error) {
      tail.append(errorText(error));
      resolve(null);
      return;
    }
    started(process);
    process.onOutput(text => tail.append(text));
    const timer = setTimeout(() => {
      void process.stop();
      resolve('timeout');
    }, STEP_TIMEOUT_MS);
    timer.unref();
    process.onExit((code) => {
      clearTimeout(timer);
      resolve(stopped() ? null : code);
    });
  });
}
