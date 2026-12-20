import { STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import { errorCodeOf } from '../utils/preview-run.util.js';

import type { OutputLog } from './output-log.js';


/** How a command run to its end ended: its exit code, `null` for a signal or a process that could not start, or a timeout. */
type RunToEndOutcome = number | null | 'timeout';

/**
 * Runs a command that takes no port until it ends or `STEP_TIMEOUT_MS` passes, keeping its output in `log`; it ends
 * the process on a timeout, and answers `null` when `stopped` turned true while it waited.
 */
export function runToEnd(processes: IPreviewProcessPort, { log, folder, directory, command, servicePorts, variables, started, stopped }: {
  readonly log: OutputLog;
  readonly folder: string;
  readonly directory: string;
  readonly command: string;
  /** The ports of the services it may reach, as `ARC_PORT_<NAME>`. */
  readonly servicePorts?: Readonly<Record<string, number>>;
  /** The variables the process receives: the service's, or none for a setup step. */
  readonly variables: Readonly<Record<string, string>>;
  readonly started: (process: IPreviewProcess) => void;
  readonly stopped: () => boolean;
}): Promise<RunToEndOutcome> {
  return new Promise((resolve) => {
    let process: IPreviewProcess;
    try {
      process = processes.start({ folder, directory, command, port: null, variables, ...(servicePorts !== undefined && { servicePorts }) });
    } catch (error) {
      log.append(errorCodeOf(error));
      log.end();
      resolve(null);
      return;
    }
    started(process);
    process.onOutput(text => log.append(text));
    const timer = setTimeout(() => {
      void process.stop();
      resolve('timeout');
    }, STEP_TIMEOUT_MS);
    timer.unref();
    process.onExit((code) => {
      clearTimeout(timer);
      log.end();
      resolve(stopped() ? null : code);
    });
  });
}
