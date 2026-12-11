import type { PreviewServicePhase } from '@agent-remote-control/protocol/preview';


/** Where a preview failed: a setup step, or a service in one of its phases. */
export type PreviewFailureStep = 'setup' | PreviewServicePhase;

/**
 * The message the preview panel puts in the composer to ask the CEO to record how a project runs its previews: every
 * app, backend and backing service, with the builds the bundled preview needs, so a project set up once previews in
 * both panels.
 */
export function setUpPreviewPrompt(project: string): string {
  return `Set up the preview of the project "${project}": find every app, backend and service it runs and record its setup steps and services, with their builds.`;
}

const PROMPT_LOG_LINES = 150;

const STEP_NAMES: Readonly<Record<PreviewFailureStep, (name: string) => string>> = {
  setup: name => `running the setup step "${name}"`,
  prepare: name => `preparing the service "${name}"`,
  start: name => `starting the service "${name}"`,
  build: name => `building the service "${name}"`,
};

/** A fence longer than any run of backticks in `text`, so the text cannot close it. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * The message the preview panel puts in the composer to ask the CEO to fix a preview that failed: the preview shown,
 * the project (and the task folder), the step or service and what it was doing, the error, and the end of the log,
 * which keeps at most `PROMPT_LOG_LINES` lines.
 */
export function fixPreviewPrompt({ preview, project, taskId, step, name, error, logs, logsCut }: {
  /** The web service the panel shows; `null` before one is chosen. */
  readonly preview: string | null;
  readonly project: string;
  readonly taskId?: string;
  readonly step: PreviewFailureStep;
  /** The setup step or the service that failed. */
  readonly name: string;
  readonly error: string;
  readonly logs: readonly string[];
  readonly logsCut: boolean;
}): string {
  const shown = logs.slice(-PROMPT_LOG_LINES);
  const heading = shown.length < logs.length
    ? `The end of the log (the last ${shown.length} lines; earlier output was cut)`
    : logsCut ? 'The end of the log (earlier output was cut)' : 'The log';
  const where = taskId === undefined ? `the project "${project}"` : `the folder of task ${taskId} of the project "${project}"`;
  const which = preview === null ? 'The preview' : `The preview "${preview}"`;
  const lines = [`${which} of ${where} failed while ${STEP_NAMES[step](name)}.`];
  lines.push('', `Error: ${error}`);
  if (shown.length > 0) {
    const text = shown.join('\n');
    const fence = fenceFor(text);
    lines.push('', `${heading}:`, fence, text, fence);
  }
  lines.push('', `Find the cause, fix it and show ${preview === null ? 'the preview' : `the preview "${preview}"`} again.`);
  return lines.join('\n');
}
