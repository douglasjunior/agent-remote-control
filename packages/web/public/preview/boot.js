/* global document, location */

// The page a preview origin answers when no service worker controls it yet. It registers the worker and loads the same
// address again, which the worker then answers with the page of the preview. A second load within a few seconds of the
// first means the worker does not take control, which the page says instead of looping.
const LOOP_MS = 5000;
const key = `arc-preview-boot:${location.pathname}${location.search}`;

function say(text) {
  const message = document.createElement('p');
  message.textContent = text;
  message.style.cssText = 'font: 14px system-ui, sans-serif; margin: 2rem; color: #555';
  document.body.append(message);
}

function loadedJustNow() {
  try {
    return Date.now() - Number(sessionStorage.getItem(key)) < LOOP_MS;
  } catch {
    return false;
  }
}

if (!('serviceWorker' in navigator)) {
  say('This browser cannot show the preview: it has no service workers.');
} else if (loadedJustNow()) {
  say('The preview could not start: the browser did not let its service worker take control.');
} else {
  navigator.serviceWorker.register('/__arc/sw.js', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      try {
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        // Without storage the guard against a loop is off.
      }
      location.reload();
    })
    .catch(() => say('The preview could not start: the service worker did not register.'));
}
