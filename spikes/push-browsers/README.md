# Spike: Web Push on Firefox, multi-host scopes, PWA manifest

Follow-up of `spikes/web-push` (Chromium). Three questions:

1. Does the host-sent Web Push flow work on Firefox (headless and headed)?
2. Do several hosts on one origin work on Firefox, one service worker scope and VAPID key each, as on Chromium?
3. Is a minimal manifest for the hosted web app (`/i/<id>/` paths) installable on Chromium, and which manifest layout fits?

**Result in short:** the push flow and the multi-host layout work on Firefox 161 (stock, over WebDriver BiDi) and on Chromium 159 (Playwright), headed and headless on Firefox. Firefox delivers in about 0.3-0.4 s through `updates.push.services.mozilla.com`; Chromium in about 1 s through FCM, headed only. The manifest is installable with no errors.

## How to run

All commands from `spikes/push-browsers/`, Node 24.22.3 (`export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"`):

```
npm install --no-package-lock
npx playwright install chromium
node scenario.mjs chromium headed            # subscribe, 3 pushes page open, 10 pushes page closed, payload and option checks
node scenario.mjs chromium headless          # expected to fail at subscribe (same as spikes/web-push)
node ff.mjs headless single                  # stock Firefox 161 over BiDi: subscribe, 10 pushes open/closed, payload limit, invalid subscriptions
node ff.mjs headed single
node ff.mjs headless multi                   # hostA and hostB scopes on Firefox
node ff.mjs headed multi
node multi-host.mjs chromium headed          # hostA and hostB scopes /push/<id>/
node manifest-check.mjs headless             # CDP installability per variant
node make-icons.mjs                          # regenerates static/icons/*.png
```

Ports used: 4800 (scenario, `ff.mjs single`), 4801 (multi-host, `ff.mjs multi`), 4802 (manifest). `vapid.json` (the default host key, mode 0600) is created on first run and is gitignored. Logs of the runs below are in this folder (`*.log`).

Files: `host.mjs` (VAPID keys per host id, static routes, `/sw-event` store, `pushOnce` sender), `sw.js` (push handler reporting to the host), `page.html` (`window.subscribe(scope, keyUrl, swUrl)`), `scenario.mjs`, `multi-host.mjs` (Playwright, Chromium), `ff.mjs` (stock Firefox, puppeteer-core), `manifest-check.mjs`, `static/manifest.webmanifest`, `static/app-sw.js`, `static/icons/`.

## 1. Firefox 161 (stock) over WebDriver BiDi

Playwright's patched Firefox Nightly (build `firefox-1572`, 159.0) could not launch here (macOS sandbox: `sandbox_extension_issue_file_to_process failed ... Operation not permitted`, then a launch timeout; headless exits with `Could not find profile folder.`). Stock Firefox 161.0.1 (`/Applications/Firefox.app`) was driven instead with `puppeteer-core` over WebDriver BiDi (`ff.mjs`), a fresh temporary profile per run, the default Mozilla push server, `permissions.default.desktop-notification: 1`, `dom.push.enabled: true`.

**Gotcha:** the remote agent that BiDi starts leaves `dom.push.connection.enabled` off, and `pushManager.subscribe()` then fails with `AbortError: Error retrieving push subscription.` (headless and headed alike). Setting `dom.push.connection.enabled: true` in `extraPrefsFirefox` fixes it. A real Firefox profile has it on.

`node ff.mjs <headed|headless> single` (logs `firefox-headless-single.log`, `firefox-headed-single.log`), results identical in both modes:

- Endpoint host `updates.push.services.mozilla.com` (`/wpush/v2/...`); keys p256dh 87 chars, auth 22 chars. Subscribe works at once, no cold-start `410` window (Chromium/FCM had one).
- Notification permission granted by pref (`Notification.permission === 'granted'`).
- Page open, 10 pushes, all `201`, SW `push` event observed. Latency headless: sorted 298-396 ms, median 388 ms; headed: 305-408 ms, median 391 ms (a later run: 280-973 ms, median 392 ms).
- Page closed (tab closed, browser still running, SW alive via the push wake-up), 10 pushes, all `201`, all observed. Latency headless: 306-394 ms, median 379 ms; headed: 295-435 ms, median 392 ms (later runs medians 341 and 392 ms).
- Payload limit: exact plaintext bytes `3993` -> `201`, delivered with length 3993; `3994` -> `413 Payload Too Large` ("payload reached size limit", errno 104); `4078` and `4079` -> `413`. The limit is 3993 bytes of plaintext, as on Chromium (the JSON-wrapped `payload-3994` lines in the logs are only a rough probe: their JSON is shorter than the label, so they return `201`).
- `ttl: 0`: `201`. `urgency: 'very-low'`: `201` (accepted, unlike FCM's `400`).
- Invalid subscriptions: unsubscribed in the browser, then pushed -> `410` (`Gone`, "No such subscription", errno 106). Tampered endpoint token -> `404`. Valid subscription signed with another VAPID key -> `401` (`VAPID public key mismatch`, errno 109). Chromium/FCM returned `403` for that last case.

## 2. Multi-host

### Firefox 161 (`node ff.mjs <headed|headless> multi`, logs `firefox-*-multi.log`)

Same results headless and headed:

- Two registrations `/push/hostA/` and `/push/hostB/`, each subscribed with its own VAPID key; endpoints distinct, both on `updates.push.services.mozilla.com`.
- Second key on the hostA registration: `InvalidStateError: A subscription with a different application server key already exists.`
- Each host's push reached only its own SW scope: hostA `201` (page open 517/389 ms headless, 379/306 ms headed; page closed 400/350 ms, 274/276 ms), hostB `201` (page open 286/311 ms, 282/287 ms; page closed 331/308 ms, 300/293 ms), `swScope` always the signing host's scope.
- Cross key (hostB key on hostA subscription): `401 VAPID public key mismatch`.

Conclusion for Firefox: one registration per host scope with a key per host works.

### Chromium (`node multi-host.mjs chromium headed`)

`node multi-host.mjs chromium headed`: two registrations `/push/hostA/` and `/push/hostB/` (script `/push/<id>/sw.js` served with `Service-Worker-Allowed: /push/<id>/`), each with its own VAPID key.

- Registrations: `["http://localhost:4801/push/hostA/","http://localhost:4801/push/hostB/"]`; endpoints distinct (both on `jmt17.google.com`, FCM).
- Second key on the hostA registration: `InvalidStateError: Registration failed - A subscription with a different applicationServerKey ... already exists` (same as `spikes/web-push`).
- Pushes with page closed: hostA `201` latency 1117 ms and 1484 ms, SW scope `/push/hostA/`; hostB `201` 1117 ms and 1017 ms, SW scope `/push/hostB/`.
- Cross key (hostB key on hostA subscription): `403 the VAPID credentials ... do not correspond to the credentials used to create the subscriptions.`
- With the page open, the first two sends per host returned `410` (cold subscription, see below); the next ones returned `201` with latencies about 1.0-1.1 s.

Conclusion for Chromium: one registration per host scope works, with a key per host, and each host's push reaches only its own SW scope.

## Push flow on Chromium (Playwright Chromium 159, reference for Firefox)

`node scenario.mjs chromium headed` (`chromium-headed.log`):

- Endpoint host `jmt17.google.com/fcm/send/...` (FCM); keys p256dh 87 chars, auth 22 chars.
- Page open: 3 pushes, `201` after a cold-start `410` window. First push waited 26.3 s for the subscription to be accepted; then 1195 ms and 1179 ms.
- Page closed: 10 pushes, all `201`, SW `push` event observed. Latency sorted: 398, 474, 1035, 1090, 1094, 1097, 1098, 1117, 1144, 1154 ms (median 1097 ms).
- Payload 3993 bytes: `201`, 1032 ms. `ttl: 0`: `201`, 1079 ms. `urgency: 'very-low'`: `400 invalid urgency header defined. Valid options are: high, normal and low.`
- Headless: `AbortError: Registration failed - push service not available` (same as the earlier spike).

A first run without the 410 retry lost one latency sample (9 out of 10 succeeded, latencies 961-4884 ms, median 1177 ms); the scenario now retries on `410` for up to 15 s, which is the cold-start window the earlier spike measured.

## 3. PWA manifest and installability (Chromium headless)

Manifest: `static/manifest.webmanifest` (id `/`, name, short_name `ARC`, start_url `/`, scope `/`, display `standalone`, theme `#1f2937`, background `#ffffff`, icons `/icons/icon-192.png` and `icon-512.png` (generated by `make-icons.mjs`)).

`node manifest-check.mjs headless` (`manifest-headless.log`), CDP `Page.getAppManifest` and `Page.getInstallabilityErrors`, one fresh context per variant:

| Variant | Manifest parse errors | Installability errors | Push SW registered |
|---|---|---|---|
| app-wide: manifest `/`, scope `/`, app SW `/` | none | none | n/a |
| app-wide + push SW `/push/hostA/` | none | none | `/push/hostA/` |
| per-host: manifest `/i/hostA/` (id, start_url, scope `/i/hostA/`), app SW `/` | none | none | n/a |
| per-host + push SW `/push/hostA/` | none | none | `/push/hostA/` |
| per-host without any SW | none | none | none |
| negative control: per-host, start_url `/` outside scope `/i/hostA/` | `property 'scope' ignored. Start url should be within scope of scope URL.` | none | n/a |

Also observed: `beforeinstallprompt` did not fire in any variant in headless (Chromium fires it after engagement, so the absence says nothing about installability). `Page.getManifestIcons` returned no `primaryIcon` in headless; in the headed run (incognito-style context, see below) it returned the 192 px icon. The headed run also reports `in-incognito` for every variant: `browser.newContext()` is not a normal profile, so its installability result is not used. The headless table is the valid check.

## Manifest recommendation

- **One app-wide manifest at scope `/`** (`/manifest.webmanifest`, `id: "/"`, `start_url: "/"`), linked from the hosted app's shell. The hosted app is one origin serving many instances, so an app-wide manifest gives one install identity and one window scope. A per-host manifest would create a separate installed app per host, and each must satisfy "start_url within scope", which the negative control shows is enforced (the scope is dropped otherwise).
- Use a per-host manifest only if each host should appear as its own installed app. If so, the `id` must be `/i/<id>/` and `start_url` and `scope` must both be `/i/<id>/`; the test shows that such a manifest is valid and installable.
- **Push service workers are independent of the manifest scope.** The push SW at `/push/<id>/` only controls requests under that path. It does not control the `/i/<id>/` app pages, and push events arrive whether or not any page is open. The page that calls `register('/push/<id>/sw.js', { scope: '/push/<id>/' })` may live anywhere on the origin (`/i/<id>/` in the test), and the scope only needs `Service-Worker-Allowed`. So manifest scope and push scope do not have to match.
- Keep an app service worker at `/` for offline support even though Chromium reported no installability errors without one; this run did not test offline behaviour.

## Not verified

- Installability with an actual install prompt (`beforeinstallprompt` in a normal profile, headed), iOS/Safari (Home Screen install and web push), Edge, and background delivery on a real desktop profile.
- Firefox with the browser fully closed (the page-closed case keeps the browser running), and Firefox on Android.
- Chromium headless push (the push service is not available there).
