# Remote access: signaling server and TURN relay

A server with remote access on (`REMOTE_ENABLED=true`, off by default) keeps a WebSocket open to the signaling server
at `REMOTE_URL`, which has no default and must be HTTPS (plain HTTP only for `localhost`), and shows a link, as a QR code and as text, in its
startup banner. The browser that opens the link loads the web app from the signaling
server, which introduces it to the server; from then on they talk over a WebRTC data channel, encrypted end to end.

```text
Server ──(WebSocket it opens, /signal/host)──────► p2p-server ◄──(page + /signal/client)── Browser
Server ◄════════ WebRTC data channel, DTLS ═══════════════════════════════════════════════► Browser
                 (through coturn when no direct path exists)
```

Two pieces run on a machine with a public address:

- **`packages/p2p-server`**: the NestJS signaling server. It serves the `p2p` build of `packages/web` and relays the
  offer, the answer and the candidates. When the data channel opens, the browser reports the path before closing
  its signaling socket. The server keeps signaling state and any pending dashboard events in memory. Dashboard
  reporting is off by default. See [Privacy policy](../PRIVACY.md#remote-access).
- **coturn** (`deploy/coturn`): the TURN relay for the networks where no direct path exists, such as a mobile carrier
  or a corporate firewall on both ends. Optional: without it those connections fail.

## Trust model

- **The signaling server never holds what controls a host.** A host registers by signing a random challenge with the
  key of its DTLS certificate, whose fingerprint derives the instance id; it never sends a secret. A browser proves it
  holds the access token with an HMAC bound to its own certificate before the host creates any peer connection, so the
  signaling server relays the proof without learning the token, and the host answers nobody else.
- **The data channel is end to end.** The link pins the host's certificate, so neither the signaling server nor the
  TURN relay can read the messages or stand in for the host.
- **The page is the exception.** The browser runs the web app the signaling server serves, and that page reads the
  access token. Whoever operates the signaling server (or controls its deployment, domain or repository) could serve a
  page that sends the token elsewhere. That is why remote access is off by default: turning it on trusts the operator of
  `REMOTE_URL`, and self-hosting this server removes that trust.

## Push notifications

A host with notifications on (`PUSH_ENABLED`, the default) sends a notification to the devices that subscribed when an agent
asks a question, a turn ends or an agent stops (a CLI that cannot start, a lost login, a usage limit, an error), even while no page is open. The host calls the push service of the user's browser
itself, outbound over HTTPS, signed with its own VAPID keys (`DATA_DIR/push/vapid.json`); neither the signaling
server nor any server of the project takes part. A host that sends push reaches, by the browser the device uses:

| Browser | Host called |
|---|---|
| Chrome, Edge, Brave, Opera | `fcm.googleapis.com` (and the other `*.googleapis.com` or `*.google.com` host the endpoint names, such as `jmt17.google.com` in Chromium) |
| Firefox | `updates.push.services.mozilla.com` |
| Safari | `*.push.apple.com` |
| Edge on Windows | `*.notify.windows.com` |

A firewall that blocks these hosts stops the notifications and nothing else. A push carries a type and a conversation
id, and is encrypted for the device, so the push service sees metadata only: which device, when and how large. The
service worker of the page (`/push-sw.js`) is served by the same server as the page and registers with the scope
`/push/<instance id>/`, so a reverse proxy in front of the p2p-server must pass the `Service-Worker-Allowed` header.

## p2p-server

| Variable | Description | Default |
|---|---|---|
| `PORT` | HTTP port | `3100` |
| `P2P_WEB_DIR` | Directory with the `p2p` build of the web app (`packages/web/dist-p2p`); the image sets it | *(not served)* |
| `P2P_STUN_URLS` | STUN servers handed to both peers (comma-separated) | Google and Cloudflare |
| `P2P_TURN_URLS` | TURN URLs (comma-separated), such as `turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp` | *(no relay)* |
| `P2P_TURN_SECRET` | Secret shared with coturn (`TURN_SECRET`); TURN is off without it | *(no relay)* |
| `P2P_TURN_TTL_SECONDS` | Window of the TURN credentials: each one lasts until the end of the window after the one it was issued in | `3600` |
| `P2P_PREVIEW_ORIGIN` | Origin of the dedicated static preview app (`https://arc-preview.arc.douglasjunior.work`), see [Remote preview](#remote-preview) | *(no remote preview)* |
| `P2P_ALLOWED_ORIGINS` | Extra browser origins (comma-separated) allowed to open `/signal/client` | *(same origin only)* |
| `P2P_ALLOWED_INSTANCES` | Instance ids (comma-separated) this server introduces browsers to; any other host is refused | *(any instance)* |
| `P2P_TRUSTED_PROXY_HOPS` | Proxies in front of the server, whose `X-Forwarded-For` entries give the client's address for the limits per address | `0` |
| `P2P_CLIENT_SESSIONS_PER_WINDOW` | Browser sockets (`/signal/client`, one negotiation each) one address may open in a window | `20` |
| `P2P_CLIENT_SESSION_WINDOW_SECONDS` | Length of that window | `60` |
| `P2P_DASHBOARD_ENABLED` | Set to `true` to send handshake events to a private dashboard | `false` |
| `P2P_DASHBOARD_URL` | Base HTTP(S) address of the dashboard, such as `http://webrtc-dashboard:3301`. The server posts to `/events` under this address. | *(unset)* |

If reporting is enabled without a valid dashboard address, the server logs a startup warning and skips delivery.

A browser gets the ICE servers, with a TURN credential, only once the host of its link accepted its proof of the
access token; the host gets STUN only, since a relay on one side is enough. Each credential is
`<expiry>:<instance id>` signed with the shared secret, so it expires by itself and coturn needs no user list; every
browser of an instance gets the same one within a window, so coturn's quota per user counts per instance. A relayed
connection drops when its credential expires, and the web app reconnects with a new one.

Every TURN allocation holds a relay port for as long as its connection lives, even when the connection ends up
direct, so the web app first tries without the relay and takes it only after an attempt fails to connect (8 s from
its offer). Most connections then hold no relay port at all, and one that needs the relay holds about two (browsers
allocate once per TURN URL).

`P2P_ALLOWED_INSTANCES` turns a public server into a private one: with it, nobody else can register a host and get
relay credentials. A host prints its instance id in its remote link (`/i/<instance id>`).

The server caps the sockets it holds (2 000 in all, 20 per address), the sockets an address opens in a burst, the
browser sockets an address opens in a window (a refusal is a `429`, which keeps one address from filling the 16
negotiation slots of a host) and the messages each socket sends. Behind a proxy every socket comes from the proxy's address, so `P2P_TRUSTED_PROXY_HOPS`
must count the proxies that append to `X-Forwarded-For`: `1` behind CapRover, `2` with a CDN proxy in front of it.
Each session request reaches the host with a keyed hash of the browser's address, so the host backs off the addresses
that send wrong proofs, and only them, without learning the addresses.
Every page goes out with a strict Content Security Policy, no framing and `index.html` uncached.

Locally, `pnpm dev:p2p-server` starts it on port 3100 and `pnpm dev:web:p2p` serves the web app in `p2p` mode with
`/signal` proxied to it; a server with `REMOTE_URL=http://localhost:5173` prints a link to that page.

## Remote preview

A remote browser shows the preview of a project through an `arc-preview` data channel on the same direct WebRTC peer
connection to the host. The page of the preview runs code
the agents wrote, so it loads from a dedicated fixed origin (for example `https://arc-preview.arc.douglasjunior.work`),
served by its own minimal static container (`Dockerfile.preview` / `captain-definition-preview`):

- The preview origin serves only the boot page, the relay page and the scripts of its service worker under `/__arc/`.
  Every byte the preview renders comes from the parent ARC page that frames it over `postMessage`, so a foreign framer
  only serves itself.
- `PREVIEW_FRAME_ANCESTORS` (default `https://arc-p2p-server.arc.douglasjunior.work http:`) sets
  `Content-Security-Policy: frame-ancestors` on the preview origin. Allowing `http:` lets local ARC pages on
  unpredictable LAN or `localhost` origins frame it alongside the hosted app.
- The p2p-server sets `frame-src <P2P_PREVIEW_ORIGIN>` in its Content Security Policy and answers `GET /preview-config`
  with `{ origin }`, or `{ origin: null }` when `P2P_PREVIEW_ORIGIN` is unset. The app sets no cookie with a `Domain`,
  and the access token stays in its `localStorage`.

The image is nginx with the configuration under `deploy/preview/`: the files of `packages/web/public/preview` are served
at `/__arc/<name>`, `boot.html` answers any other navigation (`Accept: text/html`), and anything else is `404`. To try it
locally:

```bash
docker build -f Dockerfile.preview -t arc-preview .
docker run --rm -p 8080:8080 -e PREVIEW_FRAME_ANCESTORS="http:" arc-preview
curl -si http://localhost:8080/__arc/sw.js
```

On CapRover, deploy `captain-definition-preview` as its own app with HTTPS enabled and **Force HTTPS** on (container
HTTP port `8080`), then set `P2P_PREVIEW_ORIGIN=https://arc-preview.arc.douglasjunior.work` on the `p2p-server` app. No
wildcard DNS record or wildcard certificate is needed.

## Several hosts in one browser

The hosted web app at `/` lists every host this browser opened, each with its state (online, online through a relay,
offline, or what it needs), and one "Needs you" inbox with the questions agents of any host wait on you for. A host
appears the first time its link is opened; "Rename" gives it a name and "Remove" makes the browser forget it. The list
lives in the browser, so the signaling server learns nothing about it.

## Pairing a phone

With remote access on, the **Open on another device** button in the top bar of the web app, on any connection (local,
LAN, direct or through a relay), opens a dialog with the QR code and the link, and **Settings › Network** has a "Show QR code" button. The code holds the remote link, drawn by the web app in the page, so the link and
the access token it carries reach no other service. Scanning it with the phone's camera opens the link, which signs the
phone in and pins the host. From a conversation, the dialog's link opens that same conversation on the phone. With
remote access off, the dialog says how to turn it on.

## coturn

`deploy/coturn` builds coturn with `turnserver.conf` and an entrypoint that reads:

| Variable | Description | Default |
|---|---|---|
| `TURN_SECRET` | Same value as `P2P_TURN_SECRET` | *(required)* |
| `TURN_REALM` | Domain of the relay, such as `turn.example.com` | *(required)* |
| `TURN_EXTERNAL_IP` | Public IP of the machine, which the relay never forwards to; coturn refuses to start without it | *(required)* |
| `TURN_RELAY_IP` | Address coturn relays from, mapped to `TURN_EXTERNAL_IP` | The address of the default route's interface |
| `TURN_MAX_BPS` | Bytes per second each session may relay | `262144` (256 KiB/s) |
| `TURN_BPS_CAPACITY` | Bytes per second the whole relay may carry; each allocation reserves `TURN_MAX_BPS` of it | `2097152` (2 MiB/s) |
| `TURN_USER_QUOTA` | Allocations at once per credential, that is per instance: about two per relayed browser | `8` |
| `TURN_TOTAL_QUOTA` | Allocations at once on the relay | `20` |

The relay listens on 3478 (UDP and TCP) and relays through ports 49160–49179 (UDP), one per allocation, from a
single address: the one of the default route's interface, which under Docker Swarm is `docker_gwbridge`, where the
ports published in host mode arrive. The log shows it as `Relay address to use`. It relays to
public addresses only, and never to `TURN_EXTERNAL_IP`, so nobody reaches the network of its machine, nor the services
its firewall hides, through it.

The relay takes at once the smaller of `TURN_TOTAL_QUOTA` and `TURN_BPS_CAPACITY` divided by `TURN_MAX_BPS`: 8
allocations with the defaults, about four relayed browsers, whatever they really transfer. Any further one gets the
error `486`. Raising `TURN_BPS_CAPACITY` to `5242880` (5 MiB/s) makes room for the 20 of `TURN_TOTAL_QUOTA`,
of which a single instance still takes `TURN_USER_QUOTA` at most.

**Known limitation:** a network that lets traffic out only on ports 80 and 443, as many office, hotel and café networks
do, reaches the signaling server but neither the host directly nor the relay on 3478, so a browser on it never
connects, and the web app keeps retrying with the host shown as connecting. Covering those networks takes the relay
over TLS on 443 (`turns:<relay>:443?transport=tcp`). On a CapRover machine, 443 belongs to its nginx, whose HTTP proxy
cannot carry TURN, so that relay needs an address or machine of its own, or nginx's `stream` module routing by SNI in
CapRover's base configuration.

## Deploying with CapRover

Each app points at its own definition in its **Deployment** tab (**Captain Definition Path**). Both definitions sit
at the repository root, since CapRover reads the Dockerfile path from the folder of the definition and the
Dockerfiles copy from the root.

**Signaling server (`arc.example.com`)**

1. Create an app with **Websocket Support** on, connect your domain, enable HTTPS and **Force HTTPS**.
2. Set the Captain Definition Path to `./captain-definition-p2p-server` and the **Container HTTP Port** to `3100`.
3. Set `P2P_TRUSTED_PROXY_HOPS=1` (CapRover's nginx), or `2` when a CDN proxy sits in front of it.
4. For a private server, set `P2P_ALLOWED_INSTANCES` to the instance ids of your hosts.
5. Set `P2P_TURN_URLS` and `P2P_TURN_SECRET` once the relay is up.

**TURN relay (`turn.example.com`)**

1. Point `turn.example.com` straight at the machine: TURN does not go through CapRover's HTTP proxy.
2. Create an app with **Do not expose as web-app** checked and the Captain Definition Path `./captain-definition-coturn`.
3. Set `TURN_SECRET`, `TURN_REALM` and `TURN_EXTERNAL_IP` (the public IP of the machine).
4. Publish the ports in host mode through **Service Update Override**: CapRover's port mapping takes no ranges, and
   host mode keeps the client addresses coturn needs.
5. Open 3478/udp, 3478/tcp and 49160–49179/udp in the firewall of the machine and of the cloud provider.

```yaml
EndpointSpec:
  Ports:
    - Protocol: udp
      TargetPort: 3478
      PublishedPort: 3478
      PublishMode: host
    - Protocol: tcp
      TargetPort: 3478
      PublishedPort: 3478
      PublishMode: host
    - Protocol: udp
      TargetPort: 49160
      PublishedPort: 49160
      PublishMode: host
    - Protocol: udp
      TargetPort: 49161
      PublishedPort: 49161
      PublishMode: host
    - Protocol: udp
      TargetPort: 49162
      PublishedPort: 49162
      PublishMode: host
    - Protocol: udp
      TargetPort: 49163
      PublishedPort: 49163
      PublishMode: host
    - Protocol: udp
      TargetPort: 49164
      PublishedPort: 49164
      PublishMode: host
    - Protocol: udp
      TargetPort: 49165
      PublishedPort: 49165
      PublishMode: host
    - Protocol: udp
      TargetPort: 49166
      PublishedPort: 49166
      PublishMode: host
    - Protocol: udp
      TargetPort: 49167
      PublishedPort: 49167
      PublishMode: host
    - Protocol: udp
      TargetPort: 49168
      PublishedPort: 49168
      PublishMode: host
    - Protocol: udp
      TargetPort: 49169
      PublishedPort: 49169
      PublishMode: host
    - Protocol: udp
      TargetPort: 49170
      PublishedPort: 49170
      PublishMode: host
    - Protocol: udp
      TargetPort: 49171
      PublishedPort: 49171
      PublishMode: host
    - Protocol: udp
      TargetPort: 49172
      PublishedPort: 49172
      PublishMode: host
    - Protocol: udp
      TargetPort: 49173
      PublishedPort: 49173
      PublishMode: host
    - Protocol: udp
      TargetPort: 49174
      PublishedPort: 49174
      PublishMode: host
    - Protocol: udp
      TargetPort: 49175
      PublishedPort: 49175
      PublishMode: host
    - Protocol: udp
      TargetPort: 49176
      PublishedPort: 49176
      PublishMode: host
    - Protocol: udp
      TargetPort: 49177
      PublishedPort: 49177
      PublishMode: host
    - Protocol: udp
      TargetPort: 49178
      PublishedPort: 49178
      PublishMode: host
    - Protocol: udp
      TargetPort: 49179
      PublishedPort: 49179
      PublishMode: host
```

**Preview origin (`arc-preview.example.com`)**

1. Create an app, connect your domain, enable HTTPS and **Force HTTPS**.
2. Set the Captain Definition Path to `./captain-definition-preview` and the **Container HTTP Port** to `8080`.
3. Optionally override `PREVIEW_FRAME_ANCESTORS` (defaults to `https://arc-p2p-server.arc.douglasjunior.work http:`).
4. Set `P2P_PREVIEW_ORIGIN=https://arc-preview.example.com` on the signaling server app.

**Deploys**

Point the apps at this repository in their Deployment tab, on the branch the releases come from. The workflow
`Deploy remote access` calls their build webhooks whenever a release is published (pre-releases excepted), or on
demand from the Actions tab for one app or all. It reads the webhooks from the repository secrets
`CAPROVER_P2P_SERVER_WEBHOOK_URL`, `CAPROVER_COTURN_WEBHOOK_URL` and `CAPROVER_PREVIEW_WEBHOOK_URL`. The hosted web app refuses hosts of another
protocol version, so it follows releases rather than every push.
[Build and release](build-and-release.md) lists the apps of the public deployment and how to change them from the
command line.

To try the relay alone, open the [Trickle ICE](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/)
page with the TURN URL and a credential: a candidate of type `relay` means it works. In the web app, the connection
badge reads "WebRTC through a TURN relay" when a session goes through it.
