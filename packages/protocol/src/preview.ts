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
export const previewServicePhaseSchema = z.enum(['prepare', 'start', 'build']);
export type PreviewServicePhase = z.infer<typeof previewServicePhaseSchema>;

/** The name of a setup step or a service of a project's preview. */
export const previewNameSchema = z.string().min(1).max(32);

const failureShape = {
  error: z.string(),
  ...codedFieldsShape,
  /** The end of the output, which `logsCut` marks as shortened. */
  logs: z.array(z.string()),
  logsCut: z.boolean(),
};

/** Which service a state is of: its name, whether it shows a page, and the services it depends on. */
const serviceShape = {
  name: previewNameSchema,
  web: z.boolean(),
  dependsOn: z.array(previewNameSchema),
};

/**
 * A service of a running preview: `waiting` for the setup steps or the services it depends on, `starting` in a phase,
 * `running` (a web service of a dev preview has the `proxyPort` of its page; a bundled one counts its builds in
 * `revision`), or `failed` with the phase, the error and the end of its output.
 */
export const previewServiceStateSchema = z.discriminatedUnion('status', [
  z.object({ ...serviceShape, status: z.literal('waiting') }),
  z.object({ ...serviceShape, status: z.literal('starting'), phase: previewServicePhaseSchema }),
  z.object({ ...serviceShape, status: z.literal('running'), proxyPort: z.number().int().positive().optional(), revision: z.number().int().nonnegative() }),
  z.object({ ...serviceShape, status: z.literal('failed'), phase: previewServicePhaseSchema, ...failureShape }),
]);
export type PreviewServiceState = z.infer<typeof previewServiceStateSchema>;

/**
 * What the preview of a folder and mode is doing. `stopped` says why. While a setup step runs it is `starting` in that
 * `step`, and a step that failed makes it `failed`. Once the setup is done it is `running`, and each of its `services`
 * (the ones the opened previews need) says where it is.
 */
export const previewRunStateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('stopped'), reason: previewStopReasonSchema }),
  z.object({ status: z.literal('starting'), step: previewNameSchema, services: z.array(previewServiceStateSchema) }),
  z.object({ status: z.literal('failed'), step: previewNameSchema, ...failureShape, services: z.array(previewServiceStateSchema) }),
  z.object({ status: z.literal('running'), services: z.array(previewServiceStateSchema) }),
]);
export type PreviewRunState = z.infer<typeof previewRunStateSchema>;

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
