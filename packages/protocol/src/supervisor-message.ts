import { z } from 'zod';


/**
 * The messages between the server and the app that started it with `child_process.fork` (the desktop app), over the
 * IPC channel `fork` opens. Both ends parse what they receive with these schemas.
 */

const port = z.number().int().min(1).max(65_535);

/** How other devices reach the server: the remote link while remote access is on, the LAN URL while it listens beyond loopback. */
export const wayInSchema = z.object({
  lanUrl: z.string().optional(),
  remoteLink: z.string().optional(),
});
export type WayIn = z.infer<typeof wayInSchema>;

export const serverToAppMessageSchema = z.discriminatedUnion('type', [
  /** The server listens on `port`; `token` signs the window in. */
  z.object({ type: z.literal('ready'), port, token: z.string().min(1), wayIn: wayInSchema }),
  /** Listening failed because another program holds `port`. */
  z.object({ type: z.literal('portInUse'), port }),
  /** A setting that applies on restart was saved. */
  z.object({ type: z.literal('restart') }),
  z.object({ type: z.literal('wayIn'), ...wayInSchema.shape }),
  /** A question opened, a turn ended or an agent stopped. */
  z.object({ type: z.literal('notify'), title: z.string(), body: z.string(), conversationId: z.string() }),
]);
export type ServerToAppMessage = z.infer<typeof serverToAppMessageSchema>;

export const appToServerMessageSchema = z.discriminatedUnion('type', [
  /** Close every resource and exit with code 0: the app quits, updates or restarts the server. */
  z.object({ type: z.literal('shutdown') }),
  /** Save a setting, as the settings page would: the tray changed the projects folder, the splash window chose a port. */
  z.object({ type: z.literal('setting'), key: z.string(), value: z.unknown() }),
]);
export type AppToServerMessage = z.infer<typeof appToServerMessageSchema>;
