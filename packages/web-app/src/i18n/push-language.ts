/** The cache and key through which the push service worker (`packages/web/public/push-sw.js`) reads the language of the interface. */
export const PUSH_LANGUAGE_CACHE = 'arc-language';
export const PUSH_LANGUAGE_KEY = '/arc-language';

/**
 * Keeps the language where the service worker can read it: a push arrives while no page runs, so the worker cannot ask
 * one. A browser without the Cache API leaves the worker on the browser's own language.
 */
export async function rememberLanguageForPush(language: string): Promise<void> {
  if (typeof caches === 'undefined') {
    return;
  }
  try {
    await (await caches.open(PUSH_LANGUAGE_CACHE)).put(PUSH_LANGUAGE_KEY, new Response(language));
  } catch {
    // The worker falls back to the browser's language.
  }
}
