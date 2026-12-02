# Spike: live preview of a Vite app over the production TURN relay

Question: the production coturn (`deploy/coturn`) caps every session at `TURN_MAX_BPS=262144` bytes/s (256 KiB/s), with
2 MiB/s for the whole relay and 8 allocations per user. Is a live Vite preview usable when the connection is relayed, or
must the preview be disabled when the web app reports the `turn` transport?

Everything here is throwaway test code. Nothing outside `spikes/turn-relay/` was changed.

## Setup

```sh
export PATH="$HOME/.rd/bin:$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"   # docker (Rancher Desktop) + node 24
cd spikes/turn-relay
npm install --no-package-lock && npx playwright install chromium
(cd sample-app && npm install --no-package-lock && npx vite build)          # sample Vite + React app
node record-app.mjs                    # first-load payload of `vite dev` and of `vite build` -> results/app-*.json
./run-coturn.sh                        # coturn in Docker with the production limits (./run-coturn.sh 0 = no limit)
node relay-test.mjs limited 6         # host (node-datachannel) <-> Chromium (relay only) -> results/limited.json
./run-coturn.sh 0 && node relay-test.mjs unlimited 6
docker rm -f arc-turn-spike
```

Files: `turnserver.conf` (test-only coturn config), `run-coturn.sh`, `page.html` (browser side), `relay-test.mjs`
(host side, HTTP signaling on `127.0.0.1:4400`, scenarios), `record-app.mjs` (Vite dev on 4410, static build on 4411),
`sample-app/` (React 18, react-router-dom, zustand, date-fns, lucide-react), `results/*.json` (raw numbers).

### Test-only coturn config and macOS Docker notes

* `turnserver.conf` is `deploy/coturn/turnserver.conf` without the `denied-peer-ip` block. The production file denies
  loopback and private peers, and in this test both peers are on the developer's machine. **Never deploy it.**
* The bandwidth limits are passed as flags like `deploy/coturn/entrypoint.sh` does: `--max-bps=262144
  --bps-capacity=2097152 --user-quota=8 --total-quota=20`. Credentials are the production scheme: `use-auth-secret`,
  username `<expiry>:<id>`, password `base64(HMAC-SHA1(username, secret))`.
* "No limit" is `--max-bps=1073741824 --bps-capacity=1073741824`: coturn exits with a config error if `--bps-capacity`
  is given without `--max-bps`.
* Docker on macOS runs in a VM, so the container address (172.17.x) is unreachable from the Mac. Ports are published on
  the Mac's loopback (3478 udp+tcp, 49160-49179 udp, no clashes) and `--external-ip=127.0.0.1` makes coturn advertise
  `127.0.0.1:4916x` as the relayed address. The browser reaches TURN at `turn:127.0.0.1:3478`, the host process sends
  to the relayed address `127.0.0.1:4916x`; both go through the published ports.
* Side effect of the VM's port forward: the relay sees the host's packets from the VM bridge (`192.168.64.1`, which is
  also one of the host's ICE candidates, so the TURN permission matched) and the host reports a different mapped
  address back to the browser. Chromium then reports the selected local candidate as `prflx` with an empty address
  instead of `relay`, although a `relay` local candidate was allocated and the browser (`iceTransportPolicy: 'relay'`)
  can only send through it. **On this setup `reportTransport` in `webrtc-server-connection.ts` (which looks for a
  `relay` candidate in the selected pair) would say `webrtc`.** The harness therefore also records whether a `relay`
  local candidate exists. Production (public coturn, no NAT in front of the relay) gives `relay` as usual.
  The throughput being capped at the 256 KiB/s limit is further proof that the traffic goes through the relay.
* The host peer uses `iceServers: []` (host candidates only): one relay on one side is enough.

## Results

All figures: host process -> Chromium over the relay, single data channel, ordered/reliable, loopback network, so
network RTT is about 2 ms (idle ping on the text channel: 2.0 ms mean). Real internet RTT adds to everything per round
trip but not to the bandwidth numbers.

### Throughput (64 KB chunks, 6 s per run)

| Relay limit | Backpressure | Throughput |
|---|---|---|
| `max-bps` 262144 (production) | `bufferedAmount` 256 KiB | 200 KiB/s (158-228 over runs) |
| `max-bps` 262144 | `bufferedAmount` 16 KiB | 242 KiB/s |
| `max-bps` 262144 | ack window 64 KiB | 236 KiB/s |
| `max-bps` 262144 | ack window 16 KiB | 137-199 KiB/s |
| no limit (1 GiB/s) | `bufferedAmount` 256 KiB | 32 172 KiB/s (about 31 MiB/s) |
| no limit | ack window 64 KiB | 34 717 KiB/s |

The limit holds: the sustained rate is about 200-245 KiB/s, which is 78-95% of 256 KiB/s (headers, SCTP and DTLS
overhead count against the relay budget). The relay itself is not a bottleneck on this machine (about 31-34 MiB/s), so the
production limit is the only reason for the slowness.

A short transfer after an idle period is much faster than the sustained rate (the limiter lets a burst through): 177 KiB
arrived in 0.01 s, 468 KiB in 1.1 s (about 430 KiB/s). Transfers above roughly 0.5 MiB converge to the sustained rate.

### Latency of a small message while the relay is saturated

A 20-byte JSON ping on a second (text) channel of the same peer connection every 250 ms while the host sends bulk data.
Idle: 2 ms.

| Relay limit | Backpressure | Ping p50 | Ping p95 | Max |
|---|---|---|---|---|
| 256 KiB/s | `bufferedAmount` 256 KiB | 5.3 s | 10.6 s | 11.1 s |
| 256 KiB/s | `bufferedAmount` 16 KiB | 5.1 s | 9.9 s | 10.4 s |
| 256 KiB/s | ack window 64 KiB | 3.0 s | 6.1 s | 6.3 s |
| 256 KiB/s | ack window 16 KiB | 0.77 s | 1.8 s | 1.8 s |
| no limit | `bufferedAmount` 256 KiB | 2.3 s | 5.0 s | 5.3 s |
| no limit | ack window 64 KiB | 2.4 ms | 3.6 ms | 3.7 ms |
| no limit | ack window 16 KiB | 1.2 ms | 2.6 ms | 2.6 ms |

* The ping latency grows linearly during the transfer, and replies complete when the bulk transfer drains: small
  messages queue behind the bulk data, so with the production limit **a saturating preview makes the chat, the board
  and the keystrokes of the same connection unusable (seconds of lag)**.
* `bufferedAmount` backpressure does not bound that queue: node-datachannel hands the data to its SCTP stack
  immediately, and even without a relay limit pings took 2.3 s. An application-level acknowledgement window does, with
  no relay limit (2 ms). Under the production limit the window must be tiny (16 KiB) to keep p50 under a second, and that
  costs throughput (137 KiB/s in that run). I did not isolate whether the remaining delay at 64 KiB comes from the relay's
  limiter queuing packets or from SCTP retransmissions.

### First load of the sample Vite app

Recorded with Playwright (cold cache, `networkidle`). Sizes are response bodies plus about 300 bytes of headers per
request.

| | Requests | Bytes (raw) | Bytes (gzip) |
|---|---|---|---|
| `vite dev` | 16 | 2 595 KiB (about 2.5 MiB) | 468 KiB |
| `vite build` (static) | 3 | 177 KiB | 58 KiB |

Dev is dominated by the pre-bundled dependencies (`lucide-react` 853 KiB, a shared chunk 910 KiB, `react-router-dom`
204 KiB, `date-fns` 188 KiB, `@vite/client` 178 KiB, `@react-refresh` 110 KiB). A real project has more source modules
and more dependencies, so this app is closer to a lower bound.

The exact payloads were replayed over the relayed channel (6 requests in flight, 64 KB chunks, request on the text
channel, 4 s idle before each run so the burst allowance is refilled):

| Payload | Requests | Size | Time at 256 KiB/s relay | Time with no limit |
|---|---|---|---|---|
| `vite dev`, raw | 16 | 2 595 KiB | **10.0 s** (258 KiB/s) | 0.09 s |
| `vite dev`, gzip | 16 | 468 KiB | 1.1 s (burst helps) | 0.02 s |
| `vite build`, raw | 3 | 177 KiB | 0.01 s (inside the burst) | 0.01 s |
| `vite build`, gzip | 3 | 58 KiB | 0.01 s (inside the burst) | 0.01 s |

Add round trips on a real network: `vite dev` is a waterfall (HTML, then the entry module, then its imports, then the
dependency chunks; about 4 levels), so roughly 4 x RTT of TURN (typically 100-300 ms each) = 0.4-1.2 s on top. The raw
dev number matches the arithmetic 2 595 KiB / 256 KiB/s = 10.1 s. Every later change that triggers HMR is small
(a few KiB), but a full reload with cache disabled, or a new route that loads a dependency, repeats part of it. One
preview session also consumes the whole 256 KiB/s of its allocation, so everything else on that connection is delayed
as in the table above, and other users compete for the 2 MiB/s relay capacity (8 saturating sessions fill it).

## Recommendation

1. **Do not offer the live Vite dev preview when the transport is `turn`.** About 10 s of fully saturated link per
   first load (more for real projects: a 10 MiB dev payload is 40 s), plus multi-second lag for the chat, board and
   input on the same connection, plus it eats the relay's shared capacity. The 256 KiB/s limit is a deliberate protection
   of a small host and should stay.
2. **A preview of the bundled build is acceptable over TURN** if it is served gzip-compressed (58 KiB here; typical
   real build 0.3-2 MiB gzip, so 1-8 s) and kept off the control channel: it must not delay the chat. Do it on its own
   connection or channel with an application-level window of about 16 KiB, or rate-limit it to roughly 150 KiB/s, and show a
   "slow connection" notice. This is optional and a later step.
3. **Preferred fallback over TURN: screenshots.** A page screenshot (about 50-200 KiB as JPEG/WebP) refreshed on
   demand or every few seconds fits the budget (under 1 s each, at most a fraction of the bandwidth) and shows the agent's work
   without a dev server in the path. Combine with a quality/size cap per image.
4. Whatever is sent over a relayed connection, bound the sender with an acknowledgement window rather than
   `bufferedAmount`: `bufferedAmount` did not prevent multi-second queueing, and the control channel's latency depends
   on it.
5. Detection: the existing `reportTransport` check (any `relay` candidate in the selected pair) is right for production but
   misses relayed connections whose selected local candidate is `prflx` (as seen behind the Docker/VM port forward).
   Behind a NAT in front of the relay the same can occur in production, so treat a `prflx` local candidate with a
   non-public address as unknown rather than direct, or also check whether any local `relay` candidate exists and traffic
   is capped; for the decision above a false `webrtc` means the preview is offered over a relay. A cheap guard is a
   throughput probe when the preview opens.

Limits of this measurement: loopback network (no real RTT or loss), one Chromium version, one run per cell (the
`bufferedAmount 256 KiB` sustained rate varied between 158 and 228 KiB/s across runs), a single session at a time
(`bps-capacity` contention was not tested), and a sample app that is smaller than a typical real project.
