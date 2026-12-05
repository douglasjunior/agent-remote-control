# Spike: remote preview on iOS Safari (Simulator)

Throwaway. Checks the riskiest parts of `spikes/remote-preview` on real iOS WebKit: a Service Worker on a separate preview origin inside an iframe of the app origin, tunnelling requests through the parent page and a WebRTC DataChannel to a node-datachannel host that proxies a Vite dev server (HMR through a WebSocket shim). Code is copied from `spikes/remote-preview` (host, proto, SW, boot, client shim) with changes listed below.

Environment: macOS arm64, Simulator iPhone 17 on iOS 26.5 (Safari 26.5) and iOS 27.2, node 24, Vite 5. Not a real device: see "Limits".

## Setup and run

```sh
cd spikes/ios-safari
npm install --no-package-lock
./make-certs.sh                                   # local CA + wildcard leaf (certs/ is git-ignored)
xcrun simctl create arc-spike "iPhone 17" com.apple.CoreSimulator.SimRuntime.iOS-26-5
xcrun simctl boot <udid>; xcrun simctl keychain <udid> add-root-cert certs/ca.pem
xcrun simctl shutdown <udid>; xcrun simctl boot <udid>      # reboot so Safari trusts the CA
DEVICE=<udid> TAG=http node run.mjs hmr cross                 # http://*.localhost cases
DEVICE=<udid> TAG=tls TLS=1 node run.mjs tls_same tls_cross   # https nip.io / sslip.io cases
DEVICE=<udid> TAG=bg TLS=1 BG_SECONDS=20 node run.mjs tls_background
xcrun simctl delete <udid>                                    # the CA lives only in that device
```

Ports 4700 (app origin), 4701 (preview origin), 4702 (results/control endpoint), 4750 (Vite), 4751 (unused bundled server), 4780 (push host). `run.mjs` starts everything (`servers.mjs`), opens `case.html` with `xcrun simctl openurl`, collects JSON posted by the pages to `/r`, takes screenshots with `simctl io screenshot` and kills its children on exit. Results: `results-*.json`; screenshots (JPEG, all under 300 KB): `shots/`.

Files: `host.mjs` (host: app + preview servers, signaling, DataChannel to Vite proxy; HTTPS when `TLS=1`), `servers.mjs`, `run.mjs`, `web/case.{html,js}` (app page: connect, mount iframe, isolation/HMR/probe steps, posts results), `web/app.js` + `web/proto.js` (tunnel, unchanged), `web/preview/{boot.html,sw.js,client.js}` (preview origin), `sample-app/` (React + Vite, `label.js` is edited by the harness to trigger HMR), `push/` (Web Push test kit, case 5).

## Origins used

| variant | app origin | preview origin | what WebKit says |
|---|---|---|---|
| localhost | `http://app.x.localhost:4700` | `http://preview.x.localhost:4701` | secure context, SW works; but `Sec-Fetch-Site: cross-site` on the iframe navigation and a `SameSite=Strict` cookie is NOT sent: WebKit treats sibling `*.localhost` names as cross-site |
| localhost, other name | same app | `http://preview.y.localhost:4701` | cross-site |
| https same-site | `https://app.127.0.0.1.nip.io:4700` | `https://preview.127.0.0.1.nip.io:4701` | `Sec-Fetch-Site: same-site`, Strict cookie sent: a true sibling-subdomain case |
| https cross-site | same app | `https://preview.127.0.0.1.sslip.io:4701` | cross-site |

`*.localhost` resolves in the Simulator with no `/etc/hosts` edit and is a secure context. `nip.io` and `sslip.io` are not in the Public Suffix List (checked against the list downloaded 2026-12-02), so their subdomains are same-site with each other, and nip.io versus sslip.io is cross-site. The https variants use a throwaway local CA installed with `simctl keychain add-root-cert` (trusted after a reboot of the device); real DNS names that resolve to 127.0.0.1 are needed (`dig` works, no wildcard DNS of our own).

## Results

All runs passed on iOS 26.5 and 27.2 (`results-https-ios26.json`, `results-https-ios27.json`, `results-http-localhost.json`) once the SW bug below was fixed.

**Case 1, same-site sibling (https nip.io)**: SW registers and controls the iframe at boot (`controlled: true`), the app renders through the tunnel (13 requests, `shots/tls-tls_same-rendered.jpg`), load from setting the iframe `src` to first render 57 to 150 ms (iOS 26.5, RTT 0, one cold sample was 739 ms), HMR file write to updated DOM 58 to 133 ms (about 100 ms typical; the harness did 3 to 8 consecutive edits, all hot). Re-running the case with a registration already stored also works. The DataChannel connected in 130 to 270 ms; the second channel `arc-preview` opened in about 0 to 1 ms without renegotiation.

**Case 2, cross-site**: the same, in all three cross-site variants (`preview.y.localhost`, sslip.io preview under a nip.io app, and the `*.localhost` sibling which WebKit already treats as cross-site). Render 56 to 109 ms, HMR 62 to 124 ms. No Safari setting was changed, so "Prevent Cross-Site Tracking" was at its default (on). Nothing was blocked, but the registration is partitioned by the top-level site (an iframe under the app never sees registrations made by opening the preview origin as a top-level page: `getRegistrations()` was empty there). That is harmless for the design (the preview is always framed by the app).

**Case 3, isolation**: from the preview iframe `parent.localStorage` and `parent.document` throw `SecurityError`, and `localStorage.getItem('arc.token')` is `null` while the app origin holds `SECRET-APP-TOKEN`. Cookies: with the same-site nip.io pair, a cookie the app sets with `Domain=127.0.0.1.nip.io` is readable in the preview (`document.cookie` = `arc_strict=1`) and sent on its requests, as expected from the earlier spike: the app origin must not set parent-domain cookies. In the cross-site variants the cookie is not visible.

**Case 4, background and foreground** (`results-background-90s.json`, `shots/bg90-*`, `shots/ios27-*`): the harness launches Settings (`simctl launch com.apple.Preferences`), waits 20 s (iOS 26.5 and 27.2) or 90 s (iOS 26.5), and launches Safari again. The page saw `visibilitychange` hidden then visible and was NOT reloaded or discarded; `RTCPeerConnection` stayed `connected`, both channels `open`; a request through the tunnel from the iframe (SW still controlling it) returned 200; a file edit then updated the preview (127 to 131 ms). Caveat: the first edit after returning produced a `full-reload` style message from Vite (about 136 bytes, a new HMR socket opened right after) instead of the usual 212-byte `js-update`, so the iframe reloaded; the new content was shown. I could not explain it and it did not happen in 8 consecutive edits without backgrounding. In one run an edit after 25 s of idle (no background) took 1.1 s instead of about 100 ms.

**Case 5, Web Push**: not automatable here. In a plain Safari tab (iOS 26.5, https secure context) `PushManager` and `Notification` are absent (`shots/push-safari-tab.jpg`), which matches the documented rule that iOS Web Push exists only for a Home Screen web app. The Simulator has `webpushd` and `apsd` daemons, but adding to Home Screen needs taps in Safari's share sheet and `simctl` cannot tap or type; delivery would also need Apple's push service, which a Simulator does not reliably reach. I did not guess. A ready kit is in `push/`.

### Manual steps for Web Push on a real iPhone (iOS 16.4 or later)

1. The page must be on public HTTPS with a certificate iOS trusts (the local CA of this spike is not trusted on a phone). For example expose the host with a tunnel: `cloudflared tunnel --url http://localhost:4780` (or `tailscale serve`/`funnel`). Run `node push/push-host.mjs 4780` (without `TLS=1`; the tunnel terminates TLS).
2. On the iPhone open the https URL in Safari, Share, "Add to Home Screen", keep "Open as Web App" on, Add.
3. Open the new Home Screen icon (not Safari). The page logs `standalone: true` and `PushManager: true`; if not, the manifest was not picked up.
4. Tap "Enable push" (permission must come from this tap) and accept. The terminal prints `SUBSCRIBED` with an endpoint host (expected `web.push.apple.com`).
5. Press Enter in the host terminal: it prints `SENT <id> 201`. A notification titled "ARC" should show with the app closed, locked screen included; the SW also posts `PAGE {"event":"push"...}` to the host log when it runs.
6. Things worth noting: latency, whether it arrives with the app swiped away, behaviour with Focus modes, and whether a push without a visible notification revokes the subscription (do not test that on a device you care about).

## Findings and changes to the earlier design

- **Service Worker relay selection (real bug, fixed in `web/preview/sw.js`)**: when Safari reuses a tab, the SW's `clients.matchAll()` keeps returning documents of earlier page loads (`visibilityState: hidden`). The original `find(nested) ?? all[0]` picked such a stale client, the relay message was lost and the first navigation `/` hung until WebKit fell back to the network (the preview server then answered "service worker not in control", a leak). Fix: pick the last client that is `visible`, nested first. After the fix, re-opening works with a stored registration. Production SW must never trust `matchAll()` order or `[0]`.
- iOS Safari reuses one tab and keeps old pages alive in other tabs for a while (restored on relaunch). Old pages kept running their test steps and polluted results until the harness ignored URLs older than 15 s (`t=` parameter) and terminated Safari between runs. A production preview page should tolerate being one of several documents of the same origin.
- `Sec-Fetch-Site` and `SameSite=Strict` cookies show WebKit does not treat `a.x.localhost` and `b.x.localhost` as same-site, so dev setups on `*.localhost` exercise the cross-site path only. Both paths work.
- WebRTC over loopback: Safari in the Simulator reached the host with plain host candidates, no TURN/STUN and no flags (the pair was `host` to `host` or `prflx` to `host`, UDP, nominated). No mDNS obfuscation issue appeared. Real phones will use server-reflexive or relay candidates; not tested.
- The WebKit workaround of the earlier spike (no `Blob` in the SW) was kept.

## Limits and not done

- Simulator only: iOS does not suspend or kill Safari's processes in the Simulator the way it does on a device (memory pressure, 30 s background limit for network, locked screen), so case 4 does not prove survival on a phone. Test on a device: lock the screen for a minute and check `dc.readyState` and the HMR socket.
- RTT was loopback (0 ms); no latency simulation was run here (see the earlier spike for scaling).
- Safari settings (cross-site tracking prevention toggles, Private Browsing, Lockdown Mode, Low Power Mode) were not varied. ITP's 7-day storage cap on script-writable storage (which may include SW registrations for sites with no interaction) was not tested.
- `ARC_AGENTS`, the real web app, large downloads, uploads, many iframes, multiple tabs were not tested.
- The HMR behaviour after backgrounding (full reload) and the 1.1 s update after idle are single observations, unexplained.
- Cleanup: both Simulator devices were deleted (`xcrun simctl delete`), which also removed the installed CA; every process was killed; no system-wide change was made on the Mac.
