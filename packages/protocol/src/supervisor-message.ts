import { z } from 'zod';

import { pushPayloadSchema } from './push.js';


/**
 * The messages between the server and the app that started it with `child_process.fork` (the desktop app), over the
 * IPC channel `fork` opens. Both ends parse what they receive with these schemas.
 */

const port = z.number().int().min(1).max(65_535);

export const serverToAppMessageSchema = z.discriminatedUnion('type', [
  /** The server listens on `port`, whether or not the web channel is on; `token` signs the window in. */
  z.object({ type: z.literal('ready'), port, token: z.string().min(1) }),
  /** A setting that applies on restart was saved. */
  z.object({ type: z.literal('restart') }),
  /**
   * A question opened, a turn ended or an agent stopped. `kind` names which, so the app shows the text in the language
   * of its menus; `title` and `body` are the English text the app shows when `kind` is absent or one it does not know.
   */
  z.object({ type: z.literal('notify'), kind: pushPayloadSchema.shape.type.optional().catch(undefined), title: z.string(), body: z.string(), conversationId: z.string() }),
  /**
   * How many conversations have an agent turn running, whatever channel started it: the agent work stopping the server
   * interrupts. Sent once the server starts and again on every change.
   */
  z.object({ type: z.literal('activity'), runningTurns: z.number().int().min(0) }),
]);
export type ServerToAppMessage = z.infer<typeof serverToAppMessageSchema>;

export const appToServerMessageSchema = z.discriminatedUnion('type', [
  /** Close every resource and exit with code 0: the app quits, updates or restarts the server. */
  z.object({ type: z.literal('shutdown') }),
]);
export type AppToServerMessage = z.infer<typeof appToServerMessageSchema>;
