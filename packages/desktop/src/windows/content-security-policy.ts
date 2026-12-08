/**
 * The policy of the renderer page, which holds the server's token in its bridge and renders markdown that agents wrote.
 * Scripts and styles come from the page's own origin (plus inline styles, which the UI components set); the page
 * reaches only the server it supervises, on `serverPort` of the loopback address (any port when it is not given, as in
 * the development server, which starts before the server's port is picked), and frames only that server's
 * previews, which are served on other loopback ports. In development, react-grab also loads its version check and its
 * font.
 */
export function rendererContentSecurityPolicy(development: boolean, serverPort?: number): string {
  const server = `127.0.0.1:${serverPort ?? '*'}`;
  const directives: Record<string, string[]> = {
    'default-src': ['\'none\''],
    'script-src': ['\'self\''],
    'style-src': ['\'self\'', '\'unsafe-inline\'', ...(development ? ['https://fonts.googleapis.com'] : [])],
    'img-src': ['\'self\'', 'data:', 'blob:', `http://${server}`],
    'media-src': ['\'self\'', 'blob:'],
    'font-src': ['\'self\'', 'data:', ...(development ? ['https://fonts.gstatic.com'] : [])],
    'connect-src': ['\'self\'', `ws://${server}`, `http://${server}`, ...(development ? ['https://www.react-grab.com'] : [])],
    'frame-src': ['http://127.0.0.1:*'],
    'worker-src': ['\'self\'', 'blob:'],
    'base-uri': ['\'none\''],
    'form-action': ['\'none\''],
    'object-src': ['\'none\''],
  };
  return Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ');
}
