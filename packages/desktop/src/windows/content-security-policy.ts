/**
 * The policy of the renderer page, which holds the server's token in its bridge and renders markdown that agents wrote.
 * Scripts and styles come from the page's own origin (plus inline styles, which the UI components set); the page
 * reaches only the server it supervises on the loopback address, and frames only that server's previews, which are
 * served on other loopback ports. In development, react-grab also loads its version check and its font.
 */
export function rendererContentSecurityPolicy(development: boolean): string {
  const directives: Record<string, string[]> = {
    'default-src': ['\'none\''],
    'script-src': ['\'self\''],
    'style-src': ['\'self\'', '\'unsafe-inline\'', ...(development ? ['https://fonts.googleapis.com'] : [])],
    'img-src': ['\'self\'', 'data:', 'blob:', 'http://127.0.0.1:*'],
    'media-src': ['\'self\'', 'blob:'],
    'font-src': ['\'self\'', 'data:', ...(development ? ['https://fonts.gstatic.com'] : [])],
    'connect-src': ['\'self\'', 'ws://127.0.0.1:*', 'http://127.0.0.1:*', ...(development ? ['https://www.react-grab.com'] : [])],
    'frame-src': ['http://127.0.0.1:*'],
    'worker-src': ['\'self\'', 'blob:'],
    'base-uri': ['\'none\''],
    'form-action': ['\'none\''],
    'object-src': ['\'none\''],
  };
  return Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ');
}
