import { z } from 'zod';

import { previewModeSchema, previewNameSchema, previewTaskSchema } from './preview.js';


/** The data channel a preview connection opens to a host, apart from the `arc` channel of the web channel. */
export const PREVIEW_CHANNEL_LABEL = 'arc-preview';
/** Bytes of a body in one frame; a data channel message of this size travels everywhere. */
export const PREVIEW_CHUNK_BYTES = 32 * 1024;
/** Bytes of bodies a side sends before the other side acknowledges some, for the whole connection. */
export const PREVIEW_WINDOW_BYTES = 256 * 1024;
/** The receiver acknowledges the bytes it consumed in steps of at least this many. */
export const PREVIEW_ACK_STEP_BYTES = 32 * 1024;

/** A path the host answers itself with `PREVIEW_PROBE_BYTES` of zeros, which tells how fast the connection to the host is. */
export const PREVIEW_PROBE_PATH = '/__arc/probe';
export const PREVIEW_PROBE_BYTES = 1024 * 1024;

export const PREVIEW_FRAME_TYPES = {
  /** Browser to host, once, with request id 0: which preview this connection serves. */
  target: 1,
  /** Host to browser: the target is served. */
  ready: 2,
  request: 3,
  requestBody: 4,
  requestEnd: 5,
  response: 6,
  responseBody: 7,
  responseEnd: 8,
  error: 9,
  /** Either side stops a request or a socket it no longer needs. */
  cancel: 10,
  /** Request id 0; the payload is the number of body bytes consumed, as an unsigned 32-bit integer. */
  ack: 11,
  socketOpen: 12,
  socketOpened: 13,
  socketMessage: 14,
  socketClose: 15,
} as const;

export type PreviewFrameType = (typeof PREVIEW_FRAME_TYPES)[keyof typeof PREVIEW_FRAME_TYPES];

const FRAME_TYPE_VALUES: ReadonlySet<number> = new Set(Object.values(PREVIEW_FRAME_TYPES));
const HEADER_BYTES = 5;
const MAX_REQUEST_ID = 0xffff_ffff;

/** The frames whose payload is a slice of a body, which count against the window. */
const BODY_FRAME_TYPES: ReadonlySet<number> = new Set([
  PREVIEW_FRAME_TYPES.requestBody,
  PREVIEW_FRAME_TYPES.responseBody,
  PREVIEW_FRAME_TYPES.socketMessage,
]);

const headersSchema = z.array(z.tuple([z.string(), z.string()]));

export const previewTargetFrameSchema = z.object({
  project: z.string().min(1),
  task: previewTaskSchema.optional(),
  mode: previewModeSchema,
  service: previewNameSchema,
});
export type PreviewTargetFrame = z.infer<typeof previewTargetFrameSchema>;

export const previewRequestFrameSchema = z.object({ method: z.string().min(1).max(16), path: z.string().min(1).max(8192), headers: headersSchema });
export type PreviewRequestFrame = z.infer<typeof previewRequestFrameSchema>;

export const previewResponseFrameSchema = z.object({
  status: z.number().int().min(200).max(599),
  statusText: z.string().max(200),
  headers: headersSchema,
  /** `gzip` when the body frames hold a gzip stream the receiver must inflate. */
  encoding: z.enum(['identity', 'gzip']),
});
export type PreviewResponseFrame = z.infer<typeof previewResponseFrameSchema>;

export const previewErrorFrameSchema = z.object({ message: z.string(), status: z.number().int().optional() });
export type PreviewErrorFrame = z.infer<typeof previewErrorFrameSchema>;

export const previewSocketOpenFrameSchema = z.object({ path: z.string().min(1).max(8192), protocols: z.array(z.string()) });
export type PreviewSocketOpenFrame = z.infer<typeof previewSocketOpenFrameSchema>;

export const previewSocketCloseFrameSchema = z.object({ code: z.number().int(), reason: z.string().max(123) });
export type PreviewSocketCloseFrame = z.infer<typeof previewSocketCloseFrameSchema>;

export type PreviewFrame = {
  readonly type: PreviewFrameType;
  readonly requestId: number;
  readonly payload: Uint8Array;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** `payload` is raw bytes, or a value that travels as JSON. */
export function encodePreviewFrame(type: PreviewFrameType, requestId: number, payload?: Uint8Array | object): Uint8Array {
  const body = payload === undefined ? new Uint8Array(0) : payload instanceof Uint8Array ? payload : encoder.encode(JSON.stringify(payload));
  const frame = new Uint8Array(HEADER_BYTES + body.length);
  frame[0] = type;
  new DataView(frame.buffer).setUint32(1, requestId);
  frame.set(body, HEADER_BYTES);
  return frame;
}

/** `null` for bytes that are not a frame of this protocol. */
export function decodePreviewFrame(data: ArrayBuffer | Uint8Array): PreviewFrame | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length < HEADER_BYTES || !FRAME_TYPE_VALUES.has(bytes[0])) {
    return null;
  }
  const requestId = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1);
  return { type: bytes[0] as PreviewFrameType, requestId, payload: bytes.subarray(HEADER_BYTES) };
}

/** The payload of a frame that carries JSON, checked against `schema`; `null` when it does not match. */
export function parsePreviewPayload<T>(schema: z.ZodType<T>, frame: PreviewFrame): T | null {
  try {
    const result = schema.safeParse(JSON.parse(decoder.decode(frame.payload)));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** The bytes a frame adds to the window of its sender, none for a frame that carries no body. */
export function previewWindowCost(frame: PreviewFrame): number {
  return BODY_FRAME_TYPES.has(frame.type) ? frame.payload.length : 0;
}

export function encodePreviewAck(bytes: number): Uint8Array {
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, bytes);
  return encodePreviewFrame(PREVIEW_FRAME_TYPES.ack, 0, payload);
}

/** The count an `ack` frame holds, `0` for a malformed one. */
export function decodePreviewAck(frame: PreviewFrame): number {
  return frame.payload.length === 4 ? new DataView(frame.payload.buffer, frame.payload.byteOffset, 4).getUint32(0) : 0;
}

/** Whether `id` fits a request id, which a side allocates counting up from 1. */
export function isPreviewRequestId(id: number): boolean {
  return Number.isInteger(id) && id >= 0 && id <= MAX_REQUEST_ID;
}

/**
 * Bounds the body bytes a side has sent and not seen acknowledged. A body larger than the window still goes through
 * once nothing else is in flight, so a chunk never waits for room it can never have.
 */
export class PreviewSendWindow {
  private inFlight = 0;
  private waiters: (() => void)[] = [];

  constructor(private readonly limit = PREVIEW_WINDOW_BYTES) {}

  async reserve(bytes: number): Promise<void> {
    while (this.inFlight > 0 && this.inFlight + bytes > this.limit) {
      await new Promise<void>(resolve => this.waiters.push(resolve));
    }
    this.inFlight += bytes;
  }

  acknowledge(bytes: number): void {
    this.inFlight = Math.max(0, this.inFlight - bytes);
    this.wake();
  }

  /** Lets every waiter go on, for a connection that ended. */
  open(): void {
    this.inFlight = 0;
    this.wake();
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach(resolve => resolve());
  }
}

/** Counts the body bytes a side consumed and tells the sender in steps. */
export class PreviewAckCounter {
  private pending = 0;

  constructor(private readonly send: (bytes: number) => void, private readonly step = PREVIEW_ACK_STEP_BYTES) {}

  consumed(bytes: number): void {
    this.pending += bytes;
    if (this.pending >= this.step) {
      this.flush();
    }
  }

  /** Acknowledges what is pending, which the end of a request needs so its last bytes leave the window. */
  flush(): void {
    if (this.pending > 0) {
      const bytes = this.pending;
      this.pending = 0;
      this.send(bytes);
    }
  }
}
