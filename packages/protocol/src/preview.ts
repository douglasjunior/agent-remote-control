import { z } from 'zod';

import { codedFieldsShape } from './message-text.js';


/**
 * Why a preview is stopped: `not-started` when nothing has run (or it was never asked for), `idle` after nobody looked
 * at it for a while, `shutdown` with the server, `released` with the task folder it ran in, `changed` when an agent
 * recorded the project's preview again.
 */
export const previewStopReasonSchema = z.enum(['not-started', 'idle', 'shutdown', 'released', 'changed']);
export type PreviewStopReason = z.infer<typeof previewStopReasonSchema>;

/** What a service of a preview is doing: running its preparation, starting its process, or building its page for the bundled preview. */
export const previewServicePhaseSchema = z.enum(['cleanup', 'prepare', 'start', 'build']);
export type PreviewServicePhase = z.infer<typeof previewServicePhaseSchema>;

/** The name of a setup step or a service of a project's preview. */
export const previewNameSchema = z.string().min(1).max(32);

/** Why a setup step or a service failed; its output is read with `preview.output.watch`. */
const failureShape = {
  error: z.string(),
  ...codedFieldsShape,
};

/** A setup step of a preview: `waiting` for the steps before it, `running`, `done`, or `failed` with the error. */
export const previewSetupStepStateSchema = z.discriminatedUnion('status', [
  z.object({ name: previewNameSchema, status: z.literal('waiting') }),
  z.object({ name: previewNameSchema, status: z.literal('running') }),
  z.object({ name: previewNameSchema, status: z.literal('done') }),
  z.object({ name: previewNameSchema, status: z.literal('failed'), ...failureShape }),
]);
export type PreviewSetupStepState = z.infer<typeof previewSetupStepStateSchema>;

/**
 * Which service a state is of: its name, whether it shows a page, the services it depends on, and the phases it goes
 * through, in order (`prepare` and `start` in a dev preview, `start` alone without a preparation, `build` in a bundled one).
 */
const serviceShape = {
  name: previewNameSchema,
  web: z.boolean(),
  dependsOn: z.array(previewNameSchema),
  phases: z.array(previewServicePhaseSchema).min(1),
};

/**
 * A service of a running preview: `waiting` for the setup steps or the services it depends on, `starting` in a phase,
 * `running` (a web service of a dev preview has the `proxyPort` of its page; a bundled one counts its builds in
 * `revision`), or `failed` in a phase, with the error.
 */
export const previewServiceStateSchema = z.discriminatedUnion('status', [
  z.object({ ...serviceShape, status: z.literal('waiting') }),
  z.object({ ...serviceShape, status: z.literal('starting'), phase: previewServicePhaseSchema }),
  z.object({ ...serviceShape, status: z.literal('running'), proxyPort: z.number().int().positive().optional(), revision: z.number().int().nonnegative() }),
  z.object({ ...serviceShape, status: z.literal('failed'), phase: previewServicePhaseSchema, ...failureShape }),
]);
export type PreviewServiceState = z.infer<typeof previewServiceStateSchema>;

/**
 * What the preview of a folder and mode is doing: `stopped`, with why, or `active`, with where each of its `setup`
 * steps is and each of its `services` (the ones the opened previews need). `dependenciesChanged` says the manifests or
 * lockfiles differ from what its finished setup read, so a retry runs the setup again.
 */
export const previewRunStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('stopped'), reason: previewStopReasonSchema }),
  z.object({
    status: z.literal('active'),
    setup: z.array(previewSetupStepStateSchema),
    services: z.array(previewServiceStateSchema),
    dependenciesChanged: z.literal(true).optional(),
  }),
]);
export type PreviewRunState = z.infer<typeof previewRunStateSchema>;
export type ActivePreviewRunState = Extract<PreviewRunState, { status: 'active' }>;

/** Where the setup of an active preview is: a step `running`, a step `failed`, or `done` (with no step, too). */
export function setupProgress(run: ActivePreviewRunState): 'running' | 'failed' | 'done' {
  if (run.setup.some(step => step.status === 'failed')) {
    return 'failed';
  }
  return run.setup.every(step => step.status === 'done') ? 'done' : 'running';
}

/** The output of a preview to read: a setup step's, or a service's in one of its phases. */
export const previewOutputSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('setup'), step: previewNameSchema }),
  z.object({ kind: z.literal('service'), service: previewNameSchema, phase: previewServicePhaseSchema }),
]);
export type PreviewOutputSource = z.infer<typeof previewOutputSourceSchema>;

/** A key that names a source of output: `setup:<step>` or `service:<name>:<phase>`. */
export function outputSourceKey(source: PreviewOutputSource): string {
  return source.kind === 'setup' ? `setup:${source.step}` : `service:${source.service}:${source.phase}`;
}

/** The most output sources one connection reads at once. */
export const MAX_PREVIEW_OUTPUT_WATCHES = 4;
/** How long the output of a source gathers before it is sent, in milliseconds. */
export const PREVIEW_OUTPUT_FLUSH_MS = 250;
/** The most output one `preview.output` event carries, in bytes: past it, the event starts over with the end of it. */
export const PREVIEW_OUTPUT_EVENT_BYTES = 32 * 1024;
/** The id a connection names one reading of output with. */
export const previewWatchIdSchema = z.string().min(1).max(64);

/**
 * `dev` runs the dev server and shows it; `bundled` runs the build of the project and serves its output, which is what
 * a remote device loads.
 */
export const previewModeSchema = z.enum(['dev', 'bundled']);
export type PreviewMode = z.infer<typeof previewModeSchema>;

/** A task folder of a conversation, which the server resolves itself: a client never names a path. */
/** A hostname as a browser writes it in a URL: a name, an IPv4 address or a bracketed IPv6 address, with no port. */
export const previewHostSchema = z.string().max(253).regex(/^(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])$/);

export const previewTaskSchema = z.object({ conversationId: z.string().min(1), taskId: z.string().min(1) });
export type PreviewTask = z.infer<typeof previewTaskSchema>;

/** A preview target: either a project folder or a task folder within it. */
export const previewTargetSchema = z.object({ project: z.string().min(1), task: previewTaskSchema.optional() });
export type PreviewTargetRef = z.infer<typeof previewTargetSchema>;

/** The query parameter that carries a single-use preview ticket in the address the proxy redeems. */
export const PREVIEW_TICKET_QUERY_PARAM = '__arc_ticket';

/** The address that makes the proxy at `proxyOrigin` redeem `ticket` for a session cookie of whoever loads it. */
export function previewTicketUrl(proxyOrigin: string, ticket: string): string {
  return `${proxyOrigin}/?${PREVIEW_TICKET_QUERY_PARAM}=${encodeURIComponent(ticket)}`;
}
