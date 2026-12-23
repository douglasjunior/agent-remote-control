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

/** A web service a person can open: `bundled` when it has a build, so it opens in both modes, else in `dev` alone. */
export const offeredPreviewSchema = z.object({ name: previewNameSchema, bundled: z.boolean() });
export type OfferedPreview = z.infer<typeof offeredPreviewSchema>;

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

/**
 * The address that makes the proxy at `proxyOrigin` redeem `ticket` for a session cookie of whoever loads it, and then
 * show `path`: the ticket is the last query parameter, before the hash, and the rest of the path stays as written.
 */
export function previewTicketUrl(proxyOrigin: string, ticket: string, path = '/'): string {
  return `${proxyOrigin}${withQueryParam(path, PREVIEW_TICKET_QUERY_PARAM, ticket)}`;
}

/** `address`, a path with its query and hash, with the query parameter `name` after the ones it has, which stay as written. */
export function withQueryParam(address: string, name: string, value: string): string {
  const [beforeHash, hash] = splitHash(address);
  const separator = !beforeHash.includes('?') ? '?' : beforeHash.endsWith('?') ? '' : '&';
  return `${beforeHash}${separator}${name}=${encodeURIComponent(value)}${hash}`;
}

/**
 * `address`, a path with its query and hash, without the query parameter `name`. The other characters stay as written,
 * which `URLSearchParams` would not keep: it writes `?flag` as `?flag=` and `%20` as `+`.
 */
export function withoutQueryParam(address: string, name: string): string {
  const [beforeHash, hash] = splitHash(address);
  const queryStart = beforeHash.indexOf('?');
  if (queryStart === -1) {
    return address;
  }
  const parameters = beforeHash.slice(queryStart + 1).split('&');
  // The leading `&` keeps `URLSearchParams` from dropping a `?` that belongs to the name.
  const kept = parameters.filter(parameter => !new URLSearchParams(`&${parameter}`).has(name));
  if (kept.length === parameters.length) {
    return address;
  }
  const query = kept.join('&');
  return `${beforeHash.slice(0, queryStart)}${query === '' ? '' : `?${query}`}${hash}`;
}

/** An address cut before its `#`; the second part is empty without one. */
function splitHash(address: string): [string, string] {
  const hashStart = address.indexOf('#');
  return hashStart === -1 ? [address, ''] : [address.slice(0, hashStart), address.slice(hashStart)];
}

/**
 * The path, on a preview's origin, of the script the host puts in the pages of a preview, which tells the app page where
 * the frame is. It stays outside `/__arc/`, which the service worker of a remote preview never asks the host for.
 */
export const PREVIEW_PAGE_SCRIPT_PATH = '/@arc/page.js';

/**
 * What the page inside the preview frame posts to the app page, which cannot read the address of another origin:
 * `path` is its pathname, search and hash, and `canGoBack` whether the frame has an earlier entry of its own.
 */
export const previewPageReportSchema = z.object({
  arcPreview: z.literal(1),
  type: z.literal('page.at'),
  path: z.string().startsWith('/').max(8192),
  canGoBack: z.boolean(),
});
export type PreviewPageReport = z.infer<typeof previewPageReportSchema>;

/** What the app page posts to the preview frame to take it back one entry of its own history. */
export const PREVIEW_PAGE_BACK_MESSAGE = { arcPreview: 1, type: 'page.back' } as const;
