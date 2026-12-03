import { z } from 'zod';


/**
 * The push services of the browser vendors, which a host sends to: FCM (Chrome, Edge, Opera, Brave), Mozilla, Apple and
 * Windows. A subscription naming any other host is refused, so a device cannot make the host call an arbitrary URL.
 */
export const PUSH_SERVICE_HOST_SUFFIXES = [
  'googleapis.com',
  'google.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
] as const;

export function isPushServiceUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && PUSH_SERVICE_HOST_SUFFIXES.some(suffix => hostname === suffix || hostname.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

/** A `PushSubscription` of the browser as `toJSON()` gives it; the expiration time is never used. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushServiceUrl, 'Not the endpoint of a known push service'),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(64),
  }),
});
export type PushSubscriptionJson = z.infer<typeof pushSubscriptionSchema>;

/** What a push carries: a type and the conversation, never its content; the page fetches that over the data channel. */
export const pushPayloadSchema = z.object({
  /**
   * `setup`, `login`, `quota` and `failed` tell why an agent stopped: its CLI cannot start, it needs a login, it hit a
   * usage limit, another error.
   */
  type: z.enum(['question', 'turn', 'setup', 'login', 'quota', 'failed']),
  conversationId: z.string().min(1).max(128),
});
export type PushPayload = z.infer<typeof pushPayloadSchema>;
