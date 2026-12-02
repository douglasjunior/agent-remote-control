# Several hosts, push notifications and remote preview

Design for three features on top of remote access ([Stage 3](ROADMAP.md#stage-3-peer-to-peer-remote-access) and
[Stage 4](ROADMAP.md#stage-4-remote-preview-over-the-datachannel)): reaching several hosts from one browser, push
notifications sent by the host, and the live preview of the project on a remote device. Every decision below keeps the
roadmap principles: the user's own agents, the code on the user's machine, and no central server holding data or
accounts. The [spikes](#spike-results) under `spikes/` measured each risky part before this plan was written.

## Reference: how Orca handles several hosts

[Orca](https://github.com/stablyai/orca) runs agents on several machines and shows them in one app. Its documentation
and source show the model this plan follows:

- **The client is the hub.** The desktop, the phone and the CLI each hold their own connection to each host. Hosts
  never talk to each other; a coordinator placing workers on another machine exists only as an experimental opt-in.
- **The host list lives in the client**, in a local file of the desktop app. No backend stores the user's machines.
- **Sign-in is optional** ("local-first and sign-in is optional") and only needed for Orca's own cloud services: the
  relay of the mobile app, push, and the Slack, GitHub and Linear connectors.

Agent Remote Control applies the same split without the cloud services: the browser is the hub, each host stays
independent, and delegation never crosses hosts, since every hop between agents costs tokens.

## 1. Several hosts in one browser

**Decision:** the hosted web app keeps the user's hosts in the browser and holds one connection per host. The
p2p-server does not change and no account exists.

- The hosted web app already stores the access token (`arc.accessToken.<instance id>`) and the pinned fingerprint
  (`arc.remote.<instance id>.fingerprint`) of every host it opened. The host list is those entries, plus a name the
  user gives each host.
- A home screen lists the hosts, opens one `RTCPeerConnection` per host and shows their state, and a single "needs
  you" inbox gathers the pending questions of every host. Opening a conversation keeps the current routes under
  `/i/<instance id>/`.
- The list belongs to one browser. A phone adds a host by scanning the QR code the host shows (the pairing step of
  Stage 3), so moving between devices needs no server.
- Each connection counts against the TURN quota of its own instance, so several hosts do not compete for one quota.

**Spike evidence** (`spikes/multi-host`): one page held connections to two host processes at once in Chromium and
WebKit, with sub-millisecond ping round trips on both; killing one host left the other answering every ping, and the
dead one showed as disconnected after about 6 s (the ICE consent timeout), which is how long the home screen takes to
mark a host offline when its process dies without closing the connection.

## 2. Push notifications sent by the host

**Decision:** each host sends Web Push itself, with its own VAPID keys, straight to the push service of the user's
browser. No server of the project takes part.

- The host creates its VAPID key pair once and keeps it in `DATA_DIR` (mode `0600`); a new pair invalidates every
  subscription. The `sub` claim is a neutral URL of the project, never the user's email.
- The web app registers **one service worker per host**, with the scope `/push/<instance id>/`, and subscribes it with
  that host's public key. A registration holds a single subscription bound to a single key, so one shared
  registration cannot serve two hosts.
- The page sends the subscription to the host over the data channel on every connection and on
  `pushsubscriptionchange`. The host keeps one subscription per device.
- Payloads carry ids and a type only ("question pending in conversation X"); the page fetches the content over the
  data channel when the user opens the notification. `topic` collapses repeats, `urgency: high` marks a question
  waiting for the user, and the TTL is minutes to hours.
- The host prunes a subscription after repeated `404`/`410` answers over a grace period, since a fresh subscription
  can answer `410` for a few seconds.
- The host reaches the push services outbound: `fcm.googleapis.com` (and the Google host its endpoints name),
  `*.push.apple.com`, `updates.push.services.mozilla.com` and `*.notify.windows.com`. The push service of the browser
  vendor sees the metadata of each push, never its content; the documentation says so.

**Spike evidence** (`spikes/web-push`), with Playwright Chromium on macOS:

| Check | Result |
|---|---|
| Subscribe in headless Chromium | Fails (`push service not available`); headed works, so CI needs a headed browser or a stubbed `PushManager` |
| Host send to service worker `push` event | 361–1355 ms, median about 1.1 s, with the page open and with every page closed |
| Browser fully closed | Accepted (`201`), delivered 8.4–8.6 s after the browser started again |
| Largest payload | 3993 bytes of plain text; one more byte answers `400` |
| Wrong VAPID key / unsubscribed or tampered endpoint | `403` / `410` (eventually consistent right after `unsubscribe()`) |
| Second key on one registration | `InvalidStateError` |
| One registration per host scope | Each host got its own subscription and reached only its own service worker; the other host's key answered `403` |

A page waiting for a registration whose scope does not control it waits on `registration.active`:
`navigator.serviceWorker.ready` never resolves for that scope.

**Not verified here:** Safari, Firefox and Edge, real devices, and delivery while the machine sleeps. From the WebKit
documentation, macOS Safari 16 and later delivers Web Push to ordinary websites, while iOS and iPadOS 16.4 and later
deliver it only to a web app added to the Home Screen, which needs a manifest with `display: standalone` and a
permission request from a user gesture. The web app has no manifest yet; adding one is part of this work.

## 3. Live preview

### Local first

Stage 2 shows the project's dev server in an iframe on the same machine (`http://localhost:<port>`). It needs no
tunnel and comes before any remote preview.

### Remote preview over a direct connection

**Decision:** the remote preview runs only while the connection to the host is direct. Over the TURN relay the web
app shows no preview at all and says the network does not allow it; the conversation and the board keep working.

```text
Preview iframe (preview origin)                 App page (app origin)                     Host
  service worker ──MessageChannel──► relay ──postMessage──► RTCPeerConnection ═ arc-preview ═► dev server
  WebSocket shim (HMR) ───────────────────────postMessage──►                  ═ arc-preview ═► HMR socket
```

- **Channel layout.** `arc` keeps carrying the web channel. The preview opens a second, binary channel
  `arc-preview` on the same connection; data channels opened after the first one need no renegotiation. A third
  channel for HMR traffic is worth measuring, so a large asset never delays an update.
- **Framing.** Each frame is `type | request id | payload` (request, body, end, response head, response body, response
  end, error, cancel, ack and the WebSocket frames). Response bodies travel in 16–32 KB chunks.
- **Flow control.** Every sender bounds what it has in flight with an application window acknowledged by the
  receiver, per request, and keeps `bufferedAmount` under a low mark. `bufferedAmount` alone does not bound the
  queue: control messages on `arc` wait behind everything already buffered for the same connection.
- **Service worker.** The service worker of the preview origin answers every request of the iframe. It keeps no
  state: each request goes through a fresh `MessageChannel` to a relay page of its origin, which posts it to the app
  page, so a restarted worker loses nothing. It injects into HTML responses the script that replaces
  `window.WebSocket` with a shim tunnelled the same way, which keeps hot reload working. Hashed assets go to the
  Cache API; the rest is revalidated with its ETag. Service worker code avoids `Blob.arrayBuffer()`, which throws
  `NotFoundError` inside a WebKit service worker.
- **Host side.** The host replays requests only against the project's dev server, rejects any path that does not
  start with a single `/` or holds CR/LF, and compresses text responses (gzip or brotli).
- **Modes.** The bundled mode (`vite build --watch` or the project's equivalent, served as static files) is the
  default for remote devices; the dev mode with hot reload is an option the user turns on.

### Isolation of the preview

The preview runs code the agents wrote, inside the page that holds the access token of a machine that runs agents
with full autonomy. It therefore runs on its own origin:

- The iframe loads from a sibling subdomain of the hosted web app (for example `preview-<instance id>.<domain>`),
  which serves only the bootstrap page, the relay script and the service worker. A different port on the same host
  is not enough: cookies ignore ports.
- The app origin sets no cookie with a `Domain` attribute, and the access token stays in the `localStorage` of the
  app origin.
- The app page accepts a message only when its origin is the preview origin, its source is the preview iframe and
  its fields match the preview protocol. Anything else is dropped, so the preview cannot send web channel commands.
- The iframe takes `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`. The preview origin answers
  with `Content-Security-Policy: frame-ancestors <app origin>`, and the CSP of the p2p-server gains
  `frame-src <preview origin>`: today `default-src 'self'` blocks any other frame.

### Detecting the relay

The web app already reports `turn` when a candidate of the selected pair is `relay`
(`packages/web/src/connection/webrtc-server-connection.ts`), and that state switches the preview off. Two cases need
care:

- A page that failed a direct attempt takes the relay for the rest of its life, so a phone moving from Wi-Fi to a
  mobile network can switch to the relay mid-session; the preview closes with the same notice and the conversation
  goes on.
- In the TURN spike, Docker's port forwarding made Chromium report the local candidate of a relayed pair as
  `prflx` with an empty address. A `prflx` candidate with no public address counts as unknown, and a short
  throughput probe when the preview opens settles it.

### Spike evidence

**Direct connection** (`spikes/remote-preview`): a Vite + React + MUI app, 60 requests and 4.9 MB uncompressed in dev
mode, 2 requests and 284 KB bundled. macOS has no netem, so the host delayed every frame by half the round trip: the
numbers cover latency only, with no bandwidth limit or loss.

| Cold load (ms, Chromium / WebKit) | Iframe straight to the server | Tunnel, RTT 0 | RTT 50 | RTT 100 | RTT 200 |
|---|---|---|---|---|---|
| Dev mode | 79 / 111 | 192 / 215 | 593 / 607 | 1008 / 1051 | 1874 / 1825 |
| Bundled | 31 / 42 | 45 / 70 | 160 / 172 | 273 / 274 | 480 / 471 |

| Hot reload, file written to DOM updated (ms) | Chromium | WebKit |
|---|---|---|
| Iframe straight to the dev server | 54 | 52 |
| Tunnel, RTT 0 | 53 | 54 |
| Tunnel, RTT 100 | 256 | 254 |

- Dev mode costs about 10 round trips per load (the depth of the import waterfall) and bundled about 2.3, so bundled
  loads 3.7 times faster at 100 ms. A warm dev load at 100 ms still takes about 620 ms: the Cache API saves the bytes,
  not the 48 revalidations.
- Inside the preview, `parent.localStorage`, `parent.document` and `top.location` throw `SecurityError` in both
  engines, and the fake token stored by the app origin is invisible. Forged messages from the preview and from a
  foreign origin were dropped; paths such as `//evil` and `http://…` answered `400` without reaching the dev server.
- A cross-site preview origin (`127.0.0.1` under a `localhost` app) also worked in both Playwright engines, but real
  Safari with tracking prevention was not tried, which is one more reason for the sibling subdomain.

**Throughput** (`spikes/multi-host`, loopback, 50 MiB host to browser):

| Chunk | Chromium | WebKit |
|---|---|---|
| 16 KiB | 50.0 MB/s | 48.4 MB/s |
| 64 KiB | 53.9 MB/s | 51.2 MB/s |
| 256 KiB | 45.8 MB/s | 51.9 MB/s |

Both browsers accept messages up to 262 144 bytes (`pc.sctp.maxMessageSize`). During a transfer paced by
`bufferedAmount` (1 MiB high mark), pings on `arc` rose from under 1 ms to a median of 25–28 ms: the queues of one
connection are shared, which the application window keeps small.

**TURN relay** (`spikes/turn-relay`, coturn in Docker with the production limits, Chromium forced to `relay`):

| | Result |
|---|---|
| Sustained throughput at `TURN_MAX_BPS=262144` | 200–245 KiB/s (158–242 across runs); 31–34 MiB/s without the limit |
| First load of a Vite + React app, dev mode (16 requests, 2.6 MB raw, 468 KB gzip) | 10.0 s raw, 1.1 s gzip, plus the round trips of the waterfall |
| First load, bundled (3 requests, 177 KB raw, 58 KB gzip) | Under 0.1 s, helped by the burst coturn allows after an idle period |
| Ping on `arc` while the relay is saturated, paced by `bufferedAmount` | p50 about 5 s, p95 about 10 s |
| Same, with a 16 KiB application window | p50 0.77 s, p95 1.8 s, at 137–199 KiB/s |

A live dev preview over the relay saturates the link for seconds per load, delays every message of the conversation
by seconds and drains the relay shared by every user (2 MiB/s in all), hence the decision to switch the preview off
there entirely, screenshots included, so the relay carries the conversation alone.

## Spike results

| Spike | Question | Answer |
|---|---|---|
| [`spikes/multi-host`](../spikes/multi-host/README.md) | Can one page hold independent connections to several hosts, and open a second channel without renegotiation? | Yes, in Chromium and WebKit |
| [`spikes/web-push`](../spikes/web-push/README.md) | Can the host send push notifications with no server of ours? | Yes in Chromium; one service worker registration per host |
| [`spikes/remote-preview`](../spikes/remote-preview/README.md) | Does a dev server tunnelled over a direct data channel, with hot reload, work and stay isolated? | Yes in Chromium and WebKit; bundled mode for remote devices |
| [`spikes/turn-relay`](../spikes/turn-relay/README.md) | Is the preview usable through the production TURN relay? | No; the preview is off over the relay |

Each folder holds the code, the command that runs it and the raw results. Every spike ran once per setting on one
Mac, on loopback.

## Still to verify

- **Real networks.** The preview numbers simulate latency only. Running `spikes/remote-preview` between two machines,
  or under netem on Linux, gives bandwidth and loss as well.
- **Safari on iOS.** The preview service worker under a sibling subdomain, and push from a web app on the Home
  Screen, on a real iPhone.
- **Push on other browsers and devices.** Firefox, Edge, Safari on macOS and Android, including delivery while the
  machine sleeps.
- **Relay detection behind a real NAT**, confirming that the selected pair shows `relay` outside Docker.

## Delivery order

| # | Delivers | Depends on |
|---|---|---|
| 1 | QR pairing (Stage 3) | — |
| 2 | Home screen with the hosts of the browser and the "needs you" inbox | 1 |
| 3 | Web app manifest and push sent by the host | 2 |
| 4 | Local preview (Stage 2) | — |
| 5 | Remote preview over a direct connection: `arc-preview`, preview origin, service worker, bundled mode, preview off over the relay | 4 |
| 6 | Dev mode with hot reload on remote devices | 5 |
