import { z } from 'zod';


/**
 * Why a preview is stopped: `not-started` when nothing has run (or it was never asked for), `idle` after nobody looked
 * at it for a while, `shutdown` with the server, `released` with the task folder it ran in.
 */
export const previewStopReasonSchema = z.enum(['not-started', 'idle', 'shutdown', 'released']);
export type PreviewStopReason = z.infer<typeof previewStopReasonSchema>;

export const previewPhaseSchema = z.enum(['setup', 'start', 'build']);
export type PreviewPhase = z.infer<typeof previewPhaseSchema>;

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
