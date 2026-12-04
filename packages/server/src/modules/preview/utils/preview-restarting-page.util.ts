/** How long the page waits for the dev server before it gives up. */
export const RESTARTING_PAGE_LIMIT_MS = 60_000;
export const RESTARTING_PAGE_POLL_MS = 1_000;
export const RESTARTING_PAGE_STATUS = 503;

const DOCUMENT_DESTINATIONS = new Set(['document', 'iframe', 'frame']);

/**
 * Whether a request loads a page. `Sec-Fetch-Dest` decides when the request carries it; the service worker of the
 * tunnel cannot read it, so there `Accept` does.
 */
export function isDocumentRequest(method: string, secFetchDest: string | undefined, accept: string | undefined): boolean {
  if (method !== 'GET') {
    return false;
  }
  return secFetchDest === undefined ? (accept ?? '').toLowerCase().includes('text/html') : DOCUMENT_DESTINATIONS.has(secFetchDest.toLowerCase());
}

/**
 * The page a browser gets in place of a document the dev server cannot serve. It asks for its own address until
 * something other than `502` answers and then reloads it, so a preview that comes back shows itself again; after the
 * limit it says the app is not answering. The inline script runs because neither transport sets a script policy.
 */
export const RESTARTING_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Your app is restarting</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font: 15px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
  main { max-width: 22rem; padding: 1.5rem; text-align: center; }
  h1 { margin: 0 0 .5rem; font-size: 1.1rem; font-weight: 600; }
  p { margin: 0; opacity: .7; }
</style>
</head>
<body>
<main>
  <h1 id="title">Your app is restarting…</h1>
  <p id="detail">This page reloads by itself once the app answers.</p>
</main>
<script>
(function () {
  var startedAt = Date.now();
  function check() {
    if (Date.now() - startedAt > ${RESTARTING_PAGE_LIMIT_MS}) {
      document.getElementById('title').textContent = "The app isn't answering.";
      document.getElementById('detail').textContent = 'Check the preview panel.';
      return;
    }
    fetch(location.href, { cache: 'no-store', headers: { accept: '*/*' } }).then(function (response) {
      if (response.status === 502) {
        throw new Error('down');
      }
      location.reload();
    }).catch(function () {
      setTimeout(check, ${RESTARTING_PAGE_POLL_MS});
    });
  }
  setTimeout(check, ${RESTARTING_PAGE_POLL_MS});
})();
</script>
<noscript><meta http-equiv="refresh" content="3"></noscript>
</body>
</html>
`;
