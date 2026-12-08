import type { PreviewPhase } from '@agent-remote-control/protocol/preview';


/**
 * The message the preview panel puts in the composer to ask the CEO to record the commands that run a project: the
 * dev preview needs the dev command and the bundled preview the build command and its output folder, so it asks for
 * all of them and a project set up once previews in both panels.
 */
export function setUpPreviewPrompt(project: string): string {
  return `Set up the preview of the project "${project}": find its setup, dev, build and output commands and record them.`;
}

const PROMPT_LOG_LINES = 150;

const STEP_NAMES: Readonly<Record<PreviewPhase, string>> = {
  setup: 'installing its dependencies',
  start: 'starting its dev server',
  build: 'building it',
};

/** A fence longer than any run of backticks in `text`, so the text cannot close it. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * The message the preview panel puts in the composer to ask the CEO to fix a preview that failed: the project (and the
 * task folder), the step, the error, and the end of the log, which keeps at most `PROMPT_LOG_LINES` lines.
 */
export function fixPreviewPrompt({ project, taskId, step, error, logs, logsCut }: {
  readonly project: string;
  readonly taskId?: string;
  readonly step: PreviewPhase;
  readonly error: string;
  readonly logs: readonly string[];
  readonly logsCut: boolean;
}): string {
  const shown = logs.slice(-PROMPT_LOG_LINES);
  const heading = shown.length < logs.length
    ? `The end of the log (the last ${shown.length} lines; earlier output was cut)`
    : logsCut ? 'The end of the log (earlier output was cut)' : 'The log';
  const where = taskId === undefined ? `the project "${project}"` : `the folder of task ${taskId} of the project "${project}"`;
  const lines = [`The preview of ${where} failed while ${STEP_NAMES[step]}.`];
  lines.push('', `Error: ${error}`);
  if (shown.length > 0) {
    const text = shown.join('\n');
    const fence = fenceFor(text);
    lines.push('', `${heading}:`, fence, text, fence);
  }
  lines.push('', 'Find the cause, fix it and show the preview again.');
  return lines.join('\n');
}
