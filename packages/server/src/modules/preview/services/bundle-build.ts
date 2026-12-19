import type { CodedText } from '@agent-remote-control/protocol/message-text';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { join } from 'node:path';

import { STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import type { IPreviewProcessPort } from '../ports/preview-process.port.js';
import { directoryIn } from '../utils/preview-run.util.js';

import { runToEnd } from './run-to-end.js';
import type { ServiceRun } from './service-run.js';


const DEFAULT_OUTPUT_DIR = 'dist';

export type BundleBuildContext = {
  readonly processes: IPreviewProcessPort;
  readonly bundles: IPreviewBundlePort;
  readonly folder: string;
  /** The variables of the service, which the build receives. */
  readonly variables: Readonly<Record<string, string>>;
  /** The start the build belongs to is over. */
  readonly stopped: () => boolean;
  /** The build began: the service is starting its `build` phase. */
  readonly building: () => void;
  /** The build wrote the page: the service runs, one revision after the one it had. */
  readonly built: (revision: number) => void;
  readonly failed: (failure: CodedText<MessageCode>) => void;
};

/** Builds the service with `buildCommand` and checks the build wrote the page the bundled preview serves. */
export async function buildBundle(run: ServiceRun, buildCommand: string, context: BundleBuildContext): Promise<void> {
  const { definition } = run;
  const revision = run.state.status === 'running' ? run.state.revision : 0;
  const directory = directoryIn(context.folder, definition.directory);
  const bundleDirectory = join(directory, definition.outputDir ?? DEFAULT_OUTPUT_DIR);
  run.bundleDirectory = bundleDirectory;
  run.logs.build.clear();
  context.building();
  const code = await runToEnd(context.processes, {
    log: run.logs.build,
    folder: context.folder,
    directory,
    command: buildCommand,
    variables: context.variables,
    started: (process) => {
      run.process = process;
    },
    stopped: context.stopped,
  });
  if (context.stopped()) {
    return;
  }
  run.process = undefined;
  if (code === 'timeout') {
    context.failed(messageOf('preview.buildTimedOut', { minutes: STEP_TIMEOUT_MS / 60_000 }));
    return;
  }
  if (code !== 0) {
    context.failed(code === null ? messageOf('preview.buildStopped') : messageOf('preview.buildStoppedWithCode', { code }));
    return;
  }
  const written = await context.bundles.hasEntry(bundleDirectory);
  if (context.stopped()) {
    return;
  }
  if (!written) {
    context.failed(messageOf('preview.buildWroteNoIndex', { directory: bundleDirectory }));
    return;
  }
  context.built(revision + 1);
}
