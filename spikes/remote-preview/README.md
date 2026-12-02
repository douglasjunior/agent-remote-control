# Spike: live preview of a host dev server over a WebRTC DataChannel

Throwaway prototype. Nothing outside `spikes/remote-preview/` is touched.

## Goal

Show, inside a remote browser, a live preview (Vite dev server and bundled output) of an app running on the self-hosted host, using only a DIRECT DataChannel (no TURN), with HMR working, and measure the cost.

## How to run

```sh
cd spikes/remote-preview
npm install --no-package-lock && (cd sample-app && npm install --no-package-lock) && npx playwright install chromium webkit
npm run spike          # N=3 repetitions; env: ONLY=chromium|webkit, PARTS=security,cross,load,hmr, N=
```

`run.mjs` starts the Vite dev server (4150) and `vite build --watch` (output served on 4151), the host (app origin 4100, preview origin 4101) and drives Chromium and WebKit through Playwright. Results go to `results.json`. Ports used: 4100, 4101, 4150, 4151. Every child process is killed on exit.

## Design as built

- `web/app.js` (app origin, `http://localhost:4100`): one `RTCPeerConnection`; channel `arc` opens first (echo), then `arc-preview` (binary) is created on the same connection with no renegotiation. The host received both through `onDataChannel` (about 0 to 1 ms apart). Signaling is a single POST of the offer, with non-trickle ICE, to a local endpoint.
- Preview is an iframe on `http://localhost:4101` (same-site, different origin). That origin's server only serves `/__arc/boot.html`, `/__arc/client.js`, `/sw.js`; any other path increments a "leak" counter (it stayed 0, so the SW was always in control).
- `boot.html` registers the SW, waits for control, loads `client.js`, then `location.replace('/')`.
- `sw.js` intercepts every fetch of its origin (except `/__arc/*` and `/sw.js`). For each request it creates a fresh `MessageChannel`, posts `{method, path, headers, body}` plus the port to a relay window client, which forwards it to `parent` (target origin pinned to the app origin). So no port lives in the SW: a restarted SW needs no state. The parent assigns a request id and sends frames over `arc-preview`; the host replays with `http.request` against `127.0.0.1:<dev port>`; the response comes back as `RES_HEAD`, `RES_BODY` (32 KB chunks), `RES_END` and the SW builds a streaming `Response` (`ReadableStream`).
- Frames: `u8 type | u32 id | payload` (`web/proto.js`). Types: REQ, REQ_BODY, REQ_END, RES_HEAD, RES_BODY, RES_END, ERR, CANCEL, ACK, WS_*.
- Backpressure: browser to host and host to browser both pump only while `bufferedAmount < 1 MB` (low threshold 256 KB, `bufferedamountlow` / `onBufferedAmountLow`). In addition a per-request credit window (512 KB unacked) is driven by the SW stream `pull()` through ACK frames, so a slow consumer stalls the upstream read. Observed peak host `bufferedAmount`: 229 KB.
- HTML responses are buffered in the SW and `<script src="/__arc/client.js">` is injected at the start of `<head>`. It installs a `Proxy` over `window.WebSocket` that tunnels sockets using the `vite-hmr` subprotocol (postMessage to parent, `arc-preview`, `ws` client to the real Vite HMR socket); other sockets stay native.
- SW cache (Cache API): responses with `immutable` are served locally, responses with an ETag are revalidated with `If-None-Match` through the tunnel (304 reuses the cached body). Toggle with `cache=0`.
- Parent accepts a window message only if `event.origin === previewOrigin`, `event.source === iframe.contentWindow`, `arcPreview === 1` and the fields typecheck; everything else is counted as dropped. The host only connects to its configured dev port and rejects paths that do not start with a single `/` or contain CR/LF.

## Measurements

Environment: macOS arm64, node 24, Playwright Chromium and WebKit (Playwright builds), median of N=3 (spread is small, see `results.json`). Load time = parent starts setting the iframe `src` to the app's first React `useEffect` (marker posted to the parent). "Cold" = fresh browser context (no SW, no cache); "warm" = same context, iframe mounted a second time.

**RTT is simulated, not real.** There is no netem on macOS: the host delays each frame it receives and each frame it sends by RTT/2 (so the pipe is a pure latency element, with no bandwidth limit or loss, and SCTP itself still runs over loopback). Real networks add bandwidth limits, jitter and loss, so treat the numbers as a lower bound that shows how the RTT scales.

App: Vite 5 + React 18 + react-router + MUI + lucide + date-fns + zustand, 46 source modules plus prebundled deps. Dev mode makes 60 requests (4.9 MB, uncompressed, over the tunnel); the bundled build makes 2 (HTML + one 284 KB JS, no compression either).

### Load time (ms), cold

| mode | Chromium | WebKit | requests | MB over tunnel |
|---|---|---|---|---|
| dev, iframe direct to Vite (baseline) | 79 | 111 | 60 | - |
| dev, tunnel RTT 0 | 192 | 215 | 60 | 4.9 |
| dev, tunnel RTT 50 | 593 | 607 | 60 | 4.9 |
| dev, tunnel RTT 100 | 1008 | 1051 | 60 | 4.9 |
| dev, tunnel RTT 200 | 1874 | 1825 | 60 | 4.9 |
| bundled, iframe direct (baseline) | 31 | 42 | 2 | - |
| bundled, tunnel RTT 0 | 45 | 70 | 2 | 0.28 |
| bundled, tunnel RTT 50 | 160 | 172 | 2 | 0.28 |
| bundled, tunnel RTT 100 | 273 | 274 | 2 | 0.28 |
| bundled, tunnel RTT 200 | 480 | 471 | 2 | 0.28 |

Dev mode costs about 9 to 10 sequential round trips (import waterfall depth), bundled about 2.3 RTT (the page navigation, then the script, plus overhead).

### Load time (ms), warm

| mode | Chromium | WebKit | requests through tunnel |
|---|---|---|---|
| dev direct | 37 | 80 | 60 (HTTP cache) |
| dev tunnel RTT 0, SW cache on | 54 | 66 | 48 |
| dev tunnel RTT 100, SW cache on | 615 | 642 | 48 |
| dev tunnel RTT 100, SW cache off | 625 | 625 | 48 (0.48 MB) |
| bundled tunnel RTT 100, SW cache on | 129 | 133 | 1 |
| bundled tunnel RTT 100, SW cache off | 129 | 132 | 1 |

The SW cache saves bytes (482 KB to 0 in dev) but not time, because 48 revalidations remain and the waterfall stays. Bundled warm shows 1 request even with the SW cache off; I did not find out why the hashed asset does not reach the host again (the browser may be reusing it from the HTTP cache for responses the SW built, I did not verify). Treat the swcache=0 bundled row as unexplained.

### HMR latency (file write to updated DOM, ms; 5 edits, median)

| path | Chromium | WebKit |
|---|---|---|
| iframe direct to Vite | 54 | 52 |
| tunnel RTT 0 | 53 | 54 |
| tunnel RTT 100 | 256 | 254 |

At RTT 100 an update costs about 2.5 RTT (WS push, then `import` of the new module through the SW). The first edit after load was sometimes an outlier (133 ms Chromium, 196 ms WebKit at RTT 0 and 100 respectively).

### Channel setup

| | Chromium | WebKit |
|---|---|---|
| `arc` open (offer to open, localhost) | 132 ms | 228 ms |
| `arc-preview` created later, no renegotiation | opened in about 0 ms, host got it via `onDataChannel` | same |

For Chromium the flag `--disable-features=WebRtcHideLocalIpsWithMdns` was passed (otherwise the host candidate is an mDNS name; not tested without it, WebKit needed no flag). This only matters for same-host tests, a real remote browser uses server-reflexive candidates.

### Security checks (both engines, same result)

- From inside the preview iframe: `parent.localStorage`, `parent.document`, `top.location.href` throw `SecurityError`; own `localStorage.getItem('arc.accessToken.x')` is `null` (the fake token set on the app origin is not visible).
- Same-host different-port shares cookies: a cookie set on `localhost` by the app origin IS readable in the preview (`document.cookie` returned `arc_sess=1`). Cookies ignore ports. In production the preview must be on a different host (subdomain) and the app origin must not set cookies with a `Domain` attribute. The access token lives in localStorage, which is isolated.
- Junk and forged messages from the preview app's own JS (non-protocol, missing port, unknown type): dropped (counter), no crash. A foreign origin (`127.0.0.1:4101`) in another iframe posting valid-looking `fetch` and `ws-open` messages: dropped, `accepted` unchanged. Note that app JS running inside the preview origin is by design allowed to ask for any path of the dev server (it is the app).
- Host side: `//evil.example/x`, `http://evil.example/x` and a path with CRLF returned error 400, the host never made a request.

### Service worker robustness and cross-site

- SW stopped through CDP `ServiceWorker.stopAllWorkers` (Chromium): the next fetch worked (SW woke, found its relay client); a fetch with the SW stopped during the call also worked (status 200). A request genuinely lost mid-stream when the SW dies (a half-streamed body) was not tested, nor was killing the parent. WebKit: not testable (no CDP).
- Navigations inside the iframe (`/about`, the HTML is injected again, the shim stays active) worked in both engines.
- Cross-site preview (app `http://localhost:4100`, preview `http://127.0.0.1:4101`): the SW registered, controlled the iframe, the full app loaded and rendered in BOTH Chromium (194 ms) and WebKit (217 ms), no errors, 60 requests. Playwright's default Chromium and WebKit contexts do not block this. This was NOT tried with real Safari with "Prevent cross-site tracking" and a fresh profile, Firefox, or Chrome with third-party storage blocked, so it is not proof that all user agents allow it. Prefer a same-site subdomain regardless.

## What worked

Everything in the proposal: second channel without renegotiation, SW tunnel with streaming, HMR through the WebSocket shim, origin isolation, in both engines.

## What broke or was surprising

- WebKit: `new Blob(uint8arrays).arrayBuffer()` inside the SW threw `NotFoundError`, breaking HTML rewriting. Replaced by `TextDecoder` with `stream: true`. Keep SW code free of Blob.
- The host crashed once on `sendMessageBinary` after the channel closed; it now checks `isOpen()` and tears down WebSockets and requests on `onClosed`.
- SW-built responses are not stored in the HTTP cache by the SW itself; caching needs the Cache API (done here) and still does not remove revalidation round trips.
- Not achieved: real latency/loss/bandwidth (only simulated delay), TURN, request body streaming (bodies are buffered in the SW), large-upload test, many concurrent iframes/tabs, multiple conversations, Firefox, real Safari, mobile, Range requests, SW update flow, compression.

## Risks

- Dev mode is latency-bound (about 10 RTT, 60 requests here; bigger apps have deeper waterfalls). At 200 ms RTT it already takes about 1.9 s for a small app, realistic projects could take many seconds.
- Single ordered channel: a large response delays small ones (mitigated by 32 KB chunks and per-request windows; no priority between requests).
- The SW and the parent page must both be alive; closing the app tab breaks the preview. A hung host leaves 502 responses.
- Third-party storage rules in browsers can change; cross-site SW works today in the tested engines.
- App code in the preview can call any dev-server path (including `/@fs`, which Vite restricts by its own allow list) and the HMR socket; the host must only talk to the configured dev server and never to arbitrary URLs.
- Cookie sharing between ports of one host (see above).

## Recommendations for production

- Framing: iframe on a sibling subdomain of the app origin (for example `preview-<id>.<host>`), served by a tiny static origin with only bootstrap + SW; add `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` and `Referrer-Policy`, and a CSP `frame-ancestors` limited to the app origin. Never put the access token or cookies on the parent domain scope.
- Channel layout: keep `arc` text for control, `arc-preview` binary for the tunnel (same connection, no renegotiation). Consider a second channel for HMR/WebSocket traffic so a large asset cannot delay HMR, and chunk size 16 to 32 KB with the credit window used here.
- SW lifecycle: stateless SW with per-request MessageChannel through a relay client (as built); re-register on every preview open (`boot.html`), version the SW URL, treat a missing relay client as 503 and have the parent retry. Cache hashed/immutable assets and revalidate with ETag; show a reconnect banner when the DataChannel closes.
- Bundled vs dev: offer bundled (`vite build --watch` or equivalent, about 2 requests, 3 to 4 times faster at 100 ms RTT, 4 RTT at 200 ms) as the default for remote use, with dev mode (HMR, about 250 ms update at 100 ms RTT) as opt-in, noting that dev has a multi-second cold load on slow links. A cheap win for either mode is host-side compression (brotli/gzip) of text responses, which this spike does not do; for dev, also consider letting Vite pre-bundle everything it can (`optimizeDeps`) to flatten the waterfall.
- Run the same harness with real network conditions (tc/netem on Linux, or two machines) before committing.
