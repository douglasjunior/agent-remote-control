# Spike: host-sent Web Push (no central server)

## Goal

Check that a self-hosted Node host can deliver push notifications ("an agent needs your answer", "task finished") to a browser PWA with the page closed, with no central server: the host owns the VAPID keys, the page subscribes with `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, hands the subscription to the host, and the host POSTs the encrypted push (RFC 8030/8291/8292, `web-push` 4.0.0) straight to the browser vendor's push service. In the spike the subscription travels over a local HTTP POST (`/subscribe`); in production it would travel over the WebRTC DataChannel.

## Files

- `host.mjs`: the host (VAPID keys persisted in `vapid.json`, mode 0600; static server; `/subscribe`; `/sw-event`).
- `sw.js`: service worker. On `push` it reports to the host with `fetch('/sw-event')` (works with no page open), posts to clients and shows a notification.
- `page.html`: `window.subscribe(scope, keyEndpoint, swUrl)` registers a SW and subscribes.
- `run.mjs [headed|headless]`: full scenario. `fresh-sub.mjs`: time until a new subscription is accepted.

## How to run

```
cd spikes/web-push && npm install --no-package-lock && npx playwright install chromium
node run.mjs headed      # needs a display; ports 4210/4211; takes about 1-2 min
node run.mjs headless    # fails by design, see below
node fresh-sub.mjs
```
Needs outbound HTTPS to Google's push service. Logs of the last runs: `run-headed.log`, `run-headless.log`, `fresh.log`.

## Verified (Playwright Chromium 159, macOS arm64, http://localhost secure context)

- **Headless cannot subscribe**: `AbortError: Registration failed - push service not available`. **Headed Chromium (`headless:false`, persistent context, `permissions:['notifications']`) subscribes and receives pushes.** Endpoint host: `jmt17.google.com/fcm/send/...` (FCM; p256dh 87 chars, auth 22 chars).
- **SW `push` event fires** both with a page open and with all pages closed (browser process still running; SW woken by the push). Host send -> SW event latency, 10 pushes with no page open: 361, 390, 416, 470, 585, 1090, 1212, 1231, 1264, 1355 ms (median about 1.1 s). Another run: 313 ms to 1354 ms. Push service answers `201 Created` with a `Location` header.
- **Browser fully closed**: push accepted (`201`, TTL 300) but not delivered while the browser is down; delivered 8.4-8.6 s after relaunch (two runs). Real desktop browsers often run in the background; not testable here.
- **Cold start**: the very first subscription in a fresh profile took about 31 s to be created in one run (FCM registration). A new subscription can answer `410` for up to about 6 s (observed 0 to 5.7 s; in one run 2-3 sends in a row) before FCM accepts it.
- **Payload**: max plaintext 3993 bytes (aes128gcm: 4096 minus 103 bytes of overhead) -> `201` and delivered intact; 3994 bytes -> `400 binary data passed in the request must be less than 4096 bytes`. Send small JSON ids and let the SW fetch details over the link, or just show a fixed text.
- **Options**: `TTL: 0` and `TTL: 60` accepted; `urgency` is `very-low|low|normal|high` in RFC 8030, but FCM rejects `very-low` with `400` ("Valid options are: high, normal and low"). `urgency: 'high'` and `topic` (replaces a pending message with the same topic) accepted, `201`.
- **Invalid subscriptions**: tampered endpoint -> `410 push subscription has unsubscribed or expired`; after `unsubscribe()` -> `410` (in one run the first send right after unsubscribe still returned `201` and was never delivered: the 410 is eventually consistent); VAPID key different from the subscription's -> `403 the VAPID credentials ... do not correspond to the credentials used to create the subscriptions`; tampered `auth` key -> `201` but never delivered (the service cannot validate the encryption keys, the browser drops it silently).

## Multi-host finding

- A service worker registration holds ONE push subscription, bound to one `applicationServerKey`. Subscribing again with a different key on the same registration fails: `InvalidStateError: A subscription with a different applicationServerKey (or gcm_sender_id) already exists; to change the applicationServerKey, unsubscribe then resubscribe.` Re-subscribing with a changed key would also kill the first host's subscription.
- Solution, **tested**: one SW registration per host with a distinct scope on the same origin (`/scope/hostA/`, `/scope/hostB/`, the script is served with `Service-Worker-Allowed`). Each got its own subscription (distinct endpoints) with its own VAPID key; each host's push reached the SW of its own scope (`swScope` matched), about 0.5-1.1 s. A host sending with the other host's key gets `403`, so hosts cannot push to each other's subscriptions.
- Gotchas: `navigator.serviceWorker.ready` never resolves for a scope that does not control the current page (it hung my first attempt); wait on `registration.active` instead. The SW script URL must live under (or be allowed for) the scope, so the hosted web app must serve the SW from a path like `/push/<hostId>/sw.js` (or send `Service-Worker-Allowed`). Each registration needs the SW script fetched per scope; the same file can be served for all.

## Not verified here

- Safari/WebKit, Firefox and Edge: Playwright WebKit has no push; no Apple device or Firefox push run. Delivery with the machine asleep, OS notification UI rendering (the notification is shown by Chromium but not inspected), Chrome stable/Brave (only Playwright Chromium), Android, background behaviour of a real user browser.
- The production DataChannel hand-off of the subscription (replaced by local HTTP).

## Safari / WebKit (from documentation, not tested)

- macOS: Web Push works in Safari 16+ on macOS Ventura+ for regular websites, with no install. Needs a user gesture for the permission/subscribe, `userVisibleOnly: true` and a visible notification per push (violating it revokes the subscription). Delivery through `webpushd` over APNs, Safari need not be running. https://webkit.org/blog/12945/meet-web-push/
- iOS/iPadOS 16.4+: only for a site added to the Home Screen, with a manifest `display: standalone` (or `fullscreen`); permission request must come from a direct user gesture; not available in a normal Safari tab. https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ . The manifest `id` plus install name identifies each installed copy.
- Standards VAPID is used by Safari; no Apple Developer membership needed (per the posts above).
- Outbound hosts the **host** must reach (HTTPS 443): `*.push.apple.com` (e.g. `web.push.apple.com`), `fcm.googleapis.com` (new Chrome endpoints; this run used `jmt17.google.com/fcm/send/...`, so allow-list by the endpoint in the subscription, not a fixed list), `updates.push.services.mozilla.com`, plus `*.notify.windows.com` for Edge. A firewalled host should allow whatever origin appears in stored endpoints.

## Operational concerns and recommendations

1. **VAPID keys**: generate once, persist in the host's DATA_DIR (file mode 0600 or the SQLite DB); regenerating invalidates every subscription (403). Serve only the public key to the page; never the private key. Back it up with the host identity.
2. **`sub` claim**: web-push requires `mailto:` or `https:`. Use a neutral value (e.g. `https://<project-domain>/push-contact` or `mailto:noreply@<project-domain>`), never the user's email. Push services only use it to contact the sender on abuse. This spike used `https://agent-remote-control.invalid/contact` and FCM accepted it.
3. **One subscription per device/browser profile per host**: store a map keyed by endpoint, with a client id, created-at and last-success time. The page re-sends its subscription on every connect (idempotent), and also on `pushsubscriptionchange`.
4. **Pruning**: delete on `404/410`, but only after a grace period or 2-3 failures spread over time: new subscriptions can return 410 for several seconds and a just-removed one may still return 201. Treat `403` as a key mismatch (stale subscription from an old VAPID key). Retry `429/5xx` with backoff honoring `Retry-After`.
5. **Payload**: keep it under about 3.9 KB (encrypted), ideally just a type and ids. Never put secrets or agent output in it; the push service sees only ciphertext, but the SW must still show a visible notification for every push (`userVisibleOnly`, mandatory on Safari). Use `topic` to collapse repeated "task finished" messages, `urgency: 'high'` for "agent needs your answer", a TTL of minutes to hours (stale prompts are useless), and `normal`/`low` for informational ones. Avoid `very-low`.
6. **Multi-host**: one SW registration per host (scope `/push/<hostId>/`), each with that host's VAPID public key. Save the hostId-to-scope mapping in the web app. Unsubscribing a host unregisters its registration.
7. **Permission UX**: request notification permission from a button (required on Safari/iOS); on iOS only inside the installed Home Screen app.
8. **Headless CI**: Chromium headless cannot subscribe, so automated tests need headed Chromium (xvfb on Linux) or must stub the PushManager; the host-side encryption and send path can be tested with a fake endpoint.
9. **Privacy**: the browser vendor's push service learns that a given browser and host IP exchange pushes (metadata), not the content. Disclose this; it is the one third party left in an otherwise serverless design.
