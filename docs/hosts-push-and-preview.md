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
- The home screen is the hosted web app at `/`. It lists the hosts, opens one `RTCPeerConnection` per host and shows
  their state (connecting, online, online through a relay, offline, or what the host needs: a new sign-in, an update,
  a trusted certificate), and a single "Needs you" inbox gathers the pending questions of every host. A host answers
  the `questions.pending` command with every open question of every conversation and the web app asks again whenever
  a question entry is published, so no polling runs. Opening a host or a conversation is a link to
  `/i/<instance id>/` or `/i/<instance id>/c/<conversation id>`, which loads the app of that host with its current
  routes; only the home screen holds several connections.
- The list belongs to one browser: a name per host is kept next to its token and fingerprint
  (`arc.remote.<instance id>.name`), and removing a host forgets all three. A phone adds a host by scanning the QR code
  the host shows (Settings, Advanced, Remote access), so moving between devices needs no server.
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
- The host prunes a subscription after repeated `404`/`410` answers over a grace period, since a fresh FCM
  subscription can answer `410` for a few seconds. A `401`/`403` means its own keys changed.
- The host reaches the push services outbound: `fcm.googleapis.com` (and the Google host its endpoints name),
  `*.push.apple.com`, `updates.push.services.mozilla.com` and `*.notify.windows.com`. The push service of the browser
  vendor sees the metadata of each push, never its content; the documentation says so.

**What exists.**

- **Host** (`packages/server/src/modules/push`): the key pair in `DATA_DIR/push/vapid.json` with the project's URL as
  `sub`, one SQLite row per device subscription, and the `push.key`, `push.subscribe` and `push.unsubscribe` commands.
  A device can only register an endpoint of a known push service (Google, Mozilla, Apple, Windows), so a subscription
  cannot make the host call another URL. The host sends a `question` push (`urgency: high`, TTL 4 hours) when a question
  opens and a `turn` push (`normal`, 1 hour) when a conversation goes idle with no question open; the topic is a hash
  of the type and the conversation id. A subscription goes after 3 answers of `404`/`410` over at least 10 minutes; a
  `401`/`403` is logged as the host's own keys problem. `PUSH_ENABLED` (default on, editable from the web) turns it off.
  The host also pushes when an agent stops: `setup`, `login` or `quota` (`high`, 4 hours) when a retry waits on an error that names a CLI that cannot start, a lost login or a usage limit (`classifyAgentFailure` in the push module; other errors the server retries on its own), and the same or `failed` (`normal`, 1 hour) for a failed response; a turn that already sent one of these sends no `turn` push when it ends.
- **Page** (`packages/web`): `public/push-sw.js` registered once per host with the scope `/push/<instance id>/`
  (`/push/local/` when the server serves the page itself), answered with `Service-Worker-Allowed: /push/` by the
  p2p-server, the server and the Rsbuild servers. "Notify me on this device" in Settings > General asks for the
  permission from the click, waits on `registration.active`, subscribes with the host's key and sends the
  subscription; the page sends it again every time the connection opens and when the worker reports
  `pushsubscriptionchange`. The worker shows the title and body of the type (English, like the rest of the interface)
  and opens `/i/<instance id>/c/<conversation id>` (`/c/<conversation id>` locally) on click.
- **Manifest**: `public/manifest.webmanifest` with icons of 192 and 512 px, linked from `index.html`, and the CSP of the
  p2p-server allowing `manifest-src` and `worker-src` from its own origin.

**Spike evidence** (`spikes/web-push` and `spikes/push-browsers`), with Playwright Chromium and stock Firefox 161
driven over WebDriver BiDi, on macOS:

| Check | Chromium (FCM) | Firefox (Mozilla push service) |
|---|---|---|
| Subscribe headless | Fails (`push service not available`) | Works |
| Host send to service worker `push` event, page open or every page closed | 361–1355 ms, median about 1.1 s | 274–517 ms, median about 0.35–0.39 s |
| Browser fully closed | Accepted (`201`), delivered 8.4–8.6 s after the browser started again | Not tested |
| Largest payload | 3993 bytes; one more answers `400` | 3993 bytes; one more answers `413` |
| `urgency: very-low` | `400` | `201` |
| Wrong VAPID key | `403` | `401` |
| Unsubscribed / tampered endpoint | `410` (eventually consistent right after `unsubscribe()`), and a fresh subscription can answer `410` for a few seconds | `410` / `404` |
| Second key on one registration | `InvalidStateError` | `InvalidStateError` |
| One registration per host scope | Each host reached only its own service worker | Same |

- Urgency stays within `high`, `normal` and `low`, which every push service accepts.
- CI tests push with headed Chromium, headless Firefox or a stubbed `PushManager`.
- Firefox under WebDriver BiDi leaves `dom.push.connection.enabled` off; a test profile turns it on.

A page waiting for a registration whose scope does not control it waits on `registration.active`:
`navigator.serviceWorker.ready` never resolves for that scope.

**Safari on iOS.** In a Safari tab of the iOS Simulator, `PushManager` and `Notification` do not exist. From the
WebKit documentation, iOS and iPadOS 16.4 and later deliver Web Push only to a web app added to the Home Screen,
with a manifest of `display: standalone` and a permission request from a user gesture; macOS Safari 16 and later
delivers it to ordinary websites. Adding to the Home Screen takes taps the Simulator cannot script, so
`spikes/ios-safari/push` holds the page, the host and the steps for a real iPhone.

**Manifest.** One manifest for the whole app (`id`, `scope` and `start_url` at `/`,
`display: standalone`, icons of 192 and 512 px) passed Chromium's installability check with no error, and so did one
per host under `/i/<instance id>/`. The app-wide one fits a single installed app that lists every host; the push
service workers under `/push/<instance id>/` are independent of the manifest scope and control no page of the app.

## 3. Live preview

### Local and LAN preview over WebSocket

Stage 2 shows the project's dev server in an iframe over any WebSocket connection (on the host machine or from another
device on the local network). **Delivered.**

- **Server.** The `preview` module starts the dev server of a folder (the project folder, or the task folder of one
  task of a conversation, which the server resolves from the conversation id and the task id and never from a path the
  client sends) as a shell command in its own process group, on a free port it finds on `127.0.0.1`.
  A template project runs `pnpm dev -- --host 127.0.0.1 --port <port> --strictPort`; any other project runs only the
  dev command an agent recorded with `project_set_commands`, with `{port}` where the port goes, and shows that it is not
  set up without one: no package manager is guessed. A project that has its command is always open: the panel asks with
  `preview.open`, and the server starts the preview again after an idle stop or a restart. It polls the port every 500 ms for up to 60 s, keeps one preview per folder and mode, so a project and its
  tasks preview at once on their own ports, and starts an authenticated HTTP/WebSocket reverse proxy on a dedicated port
  (`proxyPort`) listening on the same interfaces as the main server. It reports `starting`, `running` with `proxyPort`,
  `failed` with the step that failed and the end of its output, or `stopped` to every web connection.
- **Authentication.** The access token never goes to the preview origin. An authenticated WebSocket client requests a
  short-lived single-use ticket (`preview.ticket`), sending the hostname the page used; the iframe opens the proxy with
  `__arc_ticket`, which exchanges it for an `HttpOnly` session cookie (`__arc_preview_<proxy port>`, `Max-Age` equal to
  the idle timeout, at most 32 sessions per proxy) and redirects to the path without the ticket. The proxy answers only
  requests and upgrades whose `Host` is that hostname and the proxy port; any other, and any without a valid cookie,
  receives `401`.
- **Limit.** The proxy is plain HTTP, so a page served over https cannot frame it (mixed content). The panel then shows
  a notice asking for the page to be opened over http or for a direct remote connection.
- **Stops.** On request, after `PREVIEW_IDLE_TIMEOUT_MS` (30 minutes by default) without the web app asking about
  it (an open panel asks every minute) or proxy traffic, and when the server shuts down, which signals the whole process
  group and closes the proxy.
- **Web app.** A panel beside the chat (a button in the conversation header) offers the project folders and, after them,
  the tasks of the conversation whose folder exists; each target has its own state. It holds an iframe with
  `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` pointing at `http://<page hostname>:<proxyPort>/`
  and reload, open in a new tab and stop buttons. Because the proxy runs on a separate port, the preview cannot read
  the app's storage. The panel decides strictly by connection transport (`websocket` -> proxy, `webrtc` -> tunnel,
  `turn` -> direct-connection notice).
- **Template.** The `AGENTS.md` of the web app template tells the agents that the server runs the dev server and that
  they check their work with `pnpm build`.

### Remote preview over a direct connection

**Delivered.** The pieces below describe what runs; the spike evidence further down measured the design before it was
built. What differs from the spikes is listed after the bullets.

**Decision:** the remote preview runs only while the connection to the host is direct. Over the TURN relay the web
app shows no preview at all and says the network does not allow it; the conversation and the board keep working.

```text
Preview iframe (static preview origin)           App page (app origin)                        Host
  service worker ──MessageChannel──► relay ──postMessage──► shared RTCPeerConnection ═ arc-preview ═► dev server
  WebSocket shim (HMR) ───────────────────────postMessage──►                          ═ arc-preview ═► HMR socket
                                                            shared RTCPeerConnection ═ arc ═► web channel
```

- **Connection layout.** The preview opens an `arc-preview` binary data channel on the same `RTCPeerConnection` that
  carries `arc`, avoiding a second signaling round trip and ICE negotiation. Up to 16 preview channels can share one
  peer connection; closing a preview closes only its data channel.
- **Framing.** Each frame is `type | request id | payload` (request, body, end, response head, response body, response
  end, error, cancel, ack and the WebSocket frames). Response bodies travel in 16–32 KB chunks.
- **Flow control.** Every sender bounds what it has in flight with an application window acknowledged by the
  receiver, for the whole preview and not only per request, and keeps `bufferedAmount` under a low mark.
  `bufferedAmount` alone does not bound the queue.
- **Service worker and shared preview origin.** A single dedicated static origin serves `/__arc/` (`boot`, `relay`,
  `sw`, `shim`). The relay and shim learn the parent ARC origin at runtime from query/data attributes and check it
  strictly on every `postMessage`. To isolate concurrent previews across tabs on that shared origin, each `TunnelFrame`
  generates a per-session id passed to both the relay (`session=`) and the visible frame (`__arc_session=`); the service
  worker tracks `clientId -> sessionId` in memory (recovered from client URLs or shim `client.register` messages if the
  worker restarts) and routes each request only to the matching relay.
- **Host side.** The host replays requests only against the project's dev server, rejects any path that does not
  start with a single `/` or holds CR/LF, and gzips text responses. A `Response` built by a service worker is not
  decoded by the browser, so the worker inflates it with `DecompressionStream`.
- **Delivered shape.** The `arc-preview` channel opens on the existing peer connection. Frames are
  `type | request id | payload` in `packages/protocol/src/preview-frames.ts`; bodies travel in chunks of 32 KB under a
  window of 256 KB, acknowledged every 32 KB. The web app asks the host to build or run a preview with `preview.open`
  (`mode` `bundled` or `dev`), reads `preview.state`, and shows the preview once the host serves the target and the
  path is direct.
- **Modes.** The bundled mode (`vite build --watch` or the project's equivalent, served as static files) is the
  default for remote devices: about 1.3 s on 4G with gzip. The dev mode with hot reload is an option the user turns
  on, suited to a good Wi-Fi network: on 4G a dev load takes seconds even gzipped. The panel offers it as the "Live reload"
  switch. The host builds with the project's build command (`pnpm build` for a template) and serves the folder it writes
  (`dist`), both kept in the project's settings; a Refresh button builds again. A rebuild on every file change is not
  delivered.

### Isolation of the preview

The preview runs code the agents wrote, inside the page that holds the access token of a machine that runs agents
with full autonomy. It therefore runs on its own origin:

- The iframe loads from the dedicated static preview origin, which serves only the bootstrap page, the relay script
  and the service worker. A different port on the same host is not enough: cookies ignore ports.
- The app origin sets no cookie with a `Domain` attribute, and the access token stays in the `localStorage` of the
  app origin.
- The app page accepts a message only when its origin is the preview origin, its source is the preview iframe and
  its fields match the preview protocol. Anything else is dropped, so the preview cannot send web channel commands.
- The iframe takes `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`. The preview origin answers
  with `Content-Security-Policy: frame-ancestors <PREVIEW_FRAME_ANCESTORS>`, and the CSP of the p2p-server gains
  `frame-src <P2P_PREVIEW_ORIGIN>`.

### Detecting the relay

The web app already reports `turn` when a candidate of the selected pair is `relay`
(`packages/web-app/src/connection/webrtc-server-connection.ts`), and that state switches the preview off. Two cases need
care:

- A page that failed a direct attempt takes the relay for the rest of its life, so a phone moving from Wi-Fi to a
  mobile network can switch to the relay mid-session; the preview closes with the same notice and the conversation
  goes on.
- A `prflx` candidate with an empty address and no `relay` on either end counts as unknown, and unknown counts as
  relayed until a throughput probe on the preview connection says otherwise (1 MiB took 25–36 ms direct and about
  4 s relayed). Docker's port forwarding produced exactly that pair for a relayed connection in the TURN spike; behind
  real NAT routers the current check was right in every case, so the guard is insurance. A candidate of type `host`
  with an empty address is an mDNS name, not this case.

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
- A cross-site preview origin (`127.0.0.1` under a `localhost` app) also worked in both Playwright engines.

**Real networks** (`spikes/preview-netem`, the same app, the browser in its own network namespace shaped by `tc
netem` and `tbf` on Linux, cold load, median of 3, Chromium / WebKit):

| Profile | Dev | Bundled | Dev, gzip | Bundled, gzip | Hot reload |
|---|---|---|---|---|---|
| Good Wi-Fi: RTT 20 ms, 50 Mbit/s | 1.17 / 1.18 s | 0.34 / 0.32 s | 0.48 / 0.55 s | 0.30 s | about 80 ms |
| 4G: RTT 60 ms ± 10, 20 Mbit/s, 0.5% loss | 35.8 / 34.2 s | 2.6 / 2.7 s | 7.1 / 7.5 s | 1.25 / 1.33 s | about 255 ms |
| Poor 4G: RTT 150 ms ± 30, 5 Mbit/s, 2% loss | 103 / 100 s | 7.7 / 8.1 s | 19.5 / 21.6 s | 2.9 s | about 550 ms |
| 3G: RTT 300 ms, 1.5 Mbit/s, 1% loss | 119 / 127 s | 5.3 / 6.4 s | 20 s | 3.5 / 3.8 s | about 1.1 s |

- Loss and reordering, not bandwidth, drive the slow rows: SCTP takes reordered packets for lost ones. On 4G without
  jitter a dev load took 18 s, and 3.6 s without jitter or loss; a TCP download over the same link degraded far less.
  netem's jitter reorders more than real networks do, so the rows with jitter are a pessimistic bound.
- During a dev load without gzip, pings on `arc` (same connection) took a median of 11 s on 4G and over a minute on
  the poor profiles; with gzip, 0.4 s on 4G. Hence the separate connection for the preview.
- The latency-only simulation above underestimated the cost three times on good Wi-Fi and by one to two orders of
  magnitude on the lossy profiles.

**Safari on iOS** (`spikes/ios-safari`, iOS 26.5 and 27.2 in the Simulator, HTTPS with a local CA installed in the
Simulator only):

- A sibling subdomain preview (same site) and a cross-site one both registered the service worker, rendered the
  app through the tunnel and applied hot reload updates, with Safari's default cross-site tracking prevention.
  Service worker registrations inside a cross-site iframe are partitioned by the top-level site, which the design
  tolerates.
- `parent.localStorage` and `parent.document` threw `SecurityError`; a cookie set on the shared parent domain was
  visible to the same-site preview, as expected, hence no `Domain` cookies on the app origin.
- The page, the data channel, the service worker and the tunnel survived Safari going to the background for 20 s and
  90 s. The Simulator does not suspend Safari the way a phone does.

**Relay detection** (`spikes/relay-detection`, browser and host on separate Docker networks behind their own NAT
routers, coturn on a third network): the selected pair showed `relay` on the browser side when it relayed (UDP and
TCP), `relay` on the remote side when only the host relayed (the local side was `prflx` with an empty address), and
`host` when direct. The current check answered right in every case that connected.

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
| [`spikes/preview-netem`](../spikes/preview-netem/README.md) | How does the preview behave with real latency, bandwidth and loss? | Bundled with gzip is usable from 4G up; dev mode only on good Wi-Fi |
| [`spikes/ios-safari`](../spikes/ios-safari/README.md) | Does the preview design work in Safari on iOS? | Yes in the Simulator, same-site and cross-site |
| [`spikes/relay-detection`](../spikes/relay-detection/README.md) | Does the relay check hold behind real NAT? | Yes; a guard for `prflx` with an empty address stays as insurance |
| [`spikes/push-browsers`](../spikes/push-browsers/README.md) | Push on Firefox, and the web app manifest | Push works on Firefox like on Chromium; the manifest passes the installability check |

Each folder holds the code, the command that runs it and the raw results. The spikes ran on one Mac, on loopback or
inside Docker's Linux VM.

## Still to verify

- **Two real machines.** The preview over a real mobile network, which netem only approximates, and the cost of a
  second `RTCPeerConnection` per host.
- **A real iPhone.** The preview after the phone suspends Safari, and push from a web app on the Home Screen: the
  implementation has not run on iOS (`spikes/ios-safari/push` holds the page, the host and the manual steps).
- **Push elsewhere.** The implementation was tested with stubs and the spikes ran in Chromium and Firefox; Edge, Safari
  on macOS and Android, including delivery while the machine sleeps, are still to verify.
- **Login and quota pushes.** They read the error text of the agent CLIs, matched by words the CLIs share; a CLI that
  words a lost login or a usage limit differently sends a `failed` push.

## Delivery order

| # | Delivers | Depends on |
|---|---|---|
| 1 | QR pairing (Stage 3) | — |
| 2 | Home screen with the hosts of the browser and the "needs you" inbox | 1 |
| 3 | Web app manifest and push sent by the host | 2 |
| 4 | Local preview (Stage 2) | — |
| 5 | Remote preview over a direct connection: preview connection, preview origin, service worker, bundled mode with gzip, preview off over the relay (**delivered**) | 4 |
| 6 | Dev mode with hot reload on remote devices, for good networks (**delivered**) | 5 |
