# Spike: preview tunnel under real network conditions (Linux tc netem)

Throwaway prototype. It re-runs the measurements of `../remote-preview/` (read its README first) with real packet-level network shaping instead of the delay the original spike injected in the host. Nothing outside `spikes/preview-netem/` is touched.

## How to run

```sh
cd spikes/preview-netem
docker build -t spike-netem .
mkdir -p results
docker run --rm --name spike-netem-run --cap-add=NET_ADMIN --cap-add=SYS_ADMIN \
  -v "$PWD/results:/out" spike-netem node run.mjs          # about 1 hour for every profile
node scripts/tables.mjs results/results.json               # markdown tables
```

Environment variables of `run.mjs`: `PROFILES=wifi,4g` (default: none, wifi, 4g, poor4g, 3g; the control profiles `*-noloss` and `*-nojitter` are only run when named), `ONLY=chromium|webkit`, `PARTS=load,hmr`, `GZIP=0,1`, `N=3`, `OUT=/out/results.json`, `LOAD_TIMEOUT` (ms, default 180000). Results of the runs documented below are in `results/` (`results.json` main run, `control-noloss.json`, `control-nojitter.json`, `nojitter-full.json`, `tables*.md`). The image is based on `mcr.microsoft.com/playwright:v1.65.2-noble` (Chromium 1255 and WebKit from the same Playwright version as the npm package), `node-datachannel 0.33.6` installs its linux-arm64 prebuilt binary.

`SYS_ADMIN` is needed in addition to `NET_ADMIN` only to create the network namespace and to make `/proc/sys` writable inside the container (see below). The container is not `--privileged` and publishes no port.

## What changed relative to `remote-preview`

- `host.mjs`: the artificial `RTT/2` delay on received and sent frames is removed. New `state.gzip`: text responses (javascript, html, css, json, svg, text/*) are compressed with gzip level 6 on the host (streamed through `zlib`), marked with the head header `x-arc-encoding: gzip`.
- `web/preview/sw.js`: a response with that header is decompressed in the Service Worker with `DecompressionStream('gzip')` (for the HTML rewrite path and for the streamed path). A `Response` built by a SW is not decoded by the browser, so a plain `Content-Encoding` header would not work through this tunnel. Credit-window ACKs count the compressed bytes that actually cross the channel.
- `web/app.js`: `arcTest.pingStart/pingStop`, an echo ping every 100 ms on the `arc` channel during the load (it shares the SCTP association with `arc-preview`).
- `run.mjs`: new driver, same metrics (cold load median of 3 in a fresh browser context each time, HMR median of 5 edits), per profile and per browser, with and without gzip. The "direct to Vite" baselines and the security/cross-site parts are not repeated.

## Shaping setup and why

Everything runs in one container: Vite dev, `vite build --watch`, the host (app origin 4100, preview origin 4101, bundled origin 4151) and the Playwright driver live in the main network namespace; **the browser runs in a second network namespace** joined by a veth pair (`veth-h` 10.200.0.1 on the host side, `veth-b` 10.200.0.2 in the browser namespace), set up by `scripts/netns-setup.sh`.

Why not `lo`: the host talks to Vite over loopback as well, so netem on `lo` would also slow Vite to host traffic (and the Playwright pipes are not affected, but the file system watcher and the HMR websocket are). With the veth pair only browser to host traffic is shaped: the signaling POST, the preview origin pages (boot.html, client.js, sw.js) and, above all, the WebRTC DTLS/SCTP packets. A second container on a Docker network would work as well but would need a control channel between the driver and the host process (stats, file writes for HMR); the namespace keeps `run.mjs` in-process like the original.

Details:

- `scripts/shape.sh RTT JITTER RATE LOSS` applies to **each direction** (both ends of the veth, egress): `netem delay RTT/2 [jitter] [loss]` as root qdisc plus a child `tbf rate R burst 32kb latency 250ms` (a drop-tail bottleneck with about 250 ms of buffer after the delay line). So jitter and loss values are per direction (a round trip sees up to twice the loss); delay is RTT/2 per direction. Without the tbf child, netem's default 1000 packet limit would silently drop packets at the higher rates.
- TSO/GSO/GRO are off on both veth ends so that packets are at most MTU 1500 and the token bucket works at packet granularity.
- The browser must keep using `http://localhost:4100` and `:4101` (WebRTC and Service Workers need a secure context, and `localhost` is one in both engines). Inside the browser namespace an iptables rule DNATs `127.0.0.1:4100/4101` to `10.200.0.1` (needs `route_localnet=1`, set after `mount -o remount,rw /proc/sys`) plus MASQUERADE. A user-space proxy (socat) was rejected because it would terminate TCP locally and hide one RTT of every handshake.
- WebRTC ICE runs between 10.200.0.2 and 10.200.0.1 over the veth (no STUN/TURN), so the data channel packets are shaped.
- The browsers start through a wrapper (`nsenter -n` into the namespace) given to Playwright as `executablePath`. Playwright's own control pipes are inherited file descriptors and are not shaped; `Date.now()` deltas between the driver and the page are on the same clock.
- Calibration is recorded per profile in `results.json` (`ping` between both ends and a 2 MB `curl` through the DNAT path). Examples: wifi RTT 23 ms, curl 2 MB at 4.5 MB/s; poor 4G RTT 150 ms, curl 358 KB/s; 3G RTT 305 ms, curl 126 KB/s (nominal 187 KB/s, loss 1% per direction).
- The host machine is a Rancher Desktop VM with 2 CPUs shared with other spikes running in parallel during the runs; absolute times for the fast profiles may carry a few tens of ms of noise.

Profiles (per direction): wifi RTT 20, 50 Mbit; 4g RTT 60, jitter 10, 20 Mbit, loss 0.5%; poor4g RTT 150, jitter 30, 5 Mbit, loss 2%; 3g RTT 300, 1.5 Mbit, loss 1%; `none` is the veth without netem.

## Results

Cold load, Chromium and WebKit, median of 3. Load time = parent starts setting the iframe `src` until the first React `useEffect` of the app. Dev mode: 60 requests, 4.75 MB uncompressed (0.86 MB with gzip); bundled: 2 requests, 0.28 MB (0.09 MB with gzip).

### Cold load, no compression (as in the original spike)

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit |
|---|---|---|---|---|
| none (veth only) | 278 ms | 327 ms | 102 ms | 96 ms |
| good Wi-Fi (20 ms, 50 Mbit) | 1.17 s | 1.18 s | 338 ms | 321 ms |
| 4G (60 ms +-10, 20 Mbit, 0.5%) | 35.8 s | 34.2 s | 2.62 s | 2.69 s |
| poor 4G (150 ms +-30, 5 Mbit, 2%) | 103 s | 100 s | 7.73 s | 8.08 s |
| 3G-ish (300 ms, 1.5 Mbit, 1%) | 119 s | 127 s | 5.31 s | 6.40 s |

### Cold load, host-side gzip

| profile | dev Chromium | dev WebKit | bundled Chromium | bundled WebKit |
|---|---|---|---|---|
| none | 256 ms | 267 ms | 92 ms | 95 ms |
| good Wi-Fi | 483 ms | 549 ms | 302 ms | 296 ms |
| 4G | 7.13 s | 7.50 s | 1.25 s | 1.33 s |
| poor 4G | 19.5 s | 21.6 s | 2.89 s | 2.95 s |
| 3G-ish | 20.0 s | 19.8 s | 3.48 s | 3.80 s |

Effect of gzip (mean of the two engines): dev 1.2x (none), 2.3x (wifi), 4.8x (4G), 4.9x (poor 4G), 6.2x (3G); bundled 1.1x, 1.1x, 2.1x, 2.7x, 1.6x.

### HMR latency (file write to updated DOM, median of 5 edits)

| profile | Chromium | WebKit | Chromium gzip | WebKit gzip |
|---|---|---|---|---|
| none | 50 ms | 51 ms | 50 ms | 49 ms |
| good Wi-Fi | 74 ms | 84 ms | 87 ms | 101 ms |
| 4G | 254 ms | 259 ms | 207 ms | 209 ms |
| poor 4G | 560 ms | 532 ms | 447 ms | 436 ms |
| 3G-ish | 1.12 s | 1.11 s | 797 ms | 492 ms |

Single outliers are common on the first edits (for example 3G gzip: 2.5 s, 0.8 s, 0.8 s, 0.5 s, 0.5 s); see `allMs` in the JSON.

### Ping on `arc` during the dev load (Chromium, median / p95 in ms)

| profile | idle | dev | dev gzip | bundled | bundled gzip |
|---|---|---|---|---|---|
| none | 1 | 2 / 6 | 3 / 3 | 1 | 1 |
| good Wi-Fi | 25 | 120 / 229 | 30 / 39 | 44 | 24 |
| 4G | 67 | 10 982 / 21 736 | 420 / 2 652 | 762 | 201 |
| poor 4G | 163 | 70 151 / 87 908 | 2 616 / 8 255 | 2 668 | 315 |
| 3G-ish | 306 | 66 597 / 100 796 | 2 039 / 8 742 | 838 | 306 |

The ping travels in the same SCTP association as the preview data, so it measures the queueing a control message (for example a Discord-style event or a cancel) would suffer behind a preview transfer: seconds on 4G and tens of seconds to minutes on the poor profiles, without gzip. This is a strong argument for a separate peer connection (or for a hard cap on the preview bytes in flight) if control traffic must stay responsive during a preview load.

## Why the slow profiles are so slow: jitter reordering and loss

The numbers for 4G and worse are far above the "RTT scales linearly" extrapolation of the simulation, and above what the link rate alone predicts (4.75 MB at 20 Mbit is 2 s, at 5 Mbit 8 s, at 1.5 Mbit 25 s). Controls, Chromium only, N=1 (`control-*.json`) isolate the cause:

| variant | dev | dev gzip | bundled | bundled gzip |
|---|---|---|---|---|
| 4G as specified (jitter 10, loss 0.5%) | 35.8 s | 7.1 s | 2.6 s | 1.25 s |
| 4G, no loss | 33.0 s | 6.7 s | 2.5 s | 1.21 s |
| 4G, no jitter (loss 0.5%), N=3 both engines | 18.1 / 16.5 s | 3.7 / 4.5 s | 0.92 / 1.33 s | 0.77 / 0.74 s |
| 4G, no jitter, no loss | 3.6 s | 1.25 s | 0.87 s | 0.77 s |
| poor 4G as specified (jitter 30, loss 2%) | 103 s | 19.5 s | 7.7 s | 2.9 s |
| poor 4G, no loss | 78 s | 17.5 s | 5.1 s | 2.6 s |
| poor 4G, no jitter (loss 2%) | 89.8 s | 15.6 s | 4.7 s | 3.4 s |
| poor 4G, no jitter, no loss | 20.5 s | 4.1 s | 2.0 s | 1.7 s |
| 3G, loss 1% (as specified, no jitter) | 119 s | 20.0 s | 5.3 s | 3.5 s |
| 3G, no loss | 59 s | 14.4 s | 4.4 s | 3.2 s |

Two independent effects, both hitting the SCTP stack of the data channel (usrsctp in libdatachannel on the host, and the browser's own):

1. netem's per-packet random jitter **reorders** packets (it sorts by departure time). SCTP reads reordering as loss (fast retransmit after 3 gap reports) and collapses its congestion window: 4G with jitter and no loss is 9x slower than without jitter. Reordering of this kind is much rarer on real paths, where jitter mostly comes from queueing and keeps the order, so the jitter rows are a pessimistic bound for the profiles that name a jitter, not a typical case.
2. Random loss (0.5% to 2% per direction) is a real hit to SCTP goodput: 4G no jitter goes from 3.6 s to 18 s, poor 4G from 20 s to 90 s. TCP over the same shaping is much less affected (the 2 MB `curl` got 358 KB/s on poor 4G with loss and 511 KB/s without), so a plain HTTPS preview would not see the same collapse.

Everything that reduces the bytes crossing the channel therefore pays more than its share, which is why gzip helps more than the byte ratio suggests on the lossy profiles.

## Comparison with the simulated numbers

The simulation delayed each frame (RTT/2 each way), with no rate, jitter or loss; fitted from its table: dev about 190 ms + 8.3 ms per ms of RTT, bundled about 45 ms + 2.2 per ms, HMR about 53 ms + 2 per ms.

| profile (RTT) | dev simulated | dev real, no gzip | bundled simulated | bundled real | HMR simulated | HMR real |
|---|---|---|---|---|---|---|
| wifi (20) | about 360 ms | 1.17 s | about 90 ms | 330 ms | about 95 ms | 74-84 ms |
| 4G (60) | about 690 ms | 35 s (18 s without jitter, 3.6 s without jitter and loss) | about 180 ms | 2.7 s (0.9 s, 0.87 s) | about 175 ms | 255 ms |
| poor 4G (150) | about 1.4 s | 101 s | about 375 ms | 7.9 s | about 355 ms | 550 ms |
| 3G (300) | about 2.7 s | 123 s | about 705 ms | 5.9 s | about 655 ms | 1.1 s |

(The simulated column for 20, 60, 150 and 300 ms is an interpolation or extrapolation of the original 0, 50, 100 and 200 ms rows, not a measurement.)

Conclusions on the comparison: the simulation was right about the shape (dev scales with the number of sequential round trips, bundled is about 2 to 3 RTT plus transfer, HMR about 2 RTT) and wrong about the absolute cost once there is a bandwidth limit, because the 4.75 MB of dev mode is then transfer-bound, and, much more, because loss and reordering cripple the SCTP stack. At RTT 20 ms with 50 Mbit the real dev load is already 3x the simulated one (1.17 s: even without a real WAN the DataChannel sends at about 4 MB/s, and the first-use ramp of the congestion window shows). The simulation was therefore a lower bound by one to two orders of magnitude on the poor profiles. The bundled-mode load also includes real TCP round trips for `boot.html`, `client.js` and `sw.js` from the preview origin (not present in the simulation, about 3 to 4 RTT at 60 ms: `bootMs` 150 ms at 4G and 640 ms at 3G in the JSON).

## Conclusions

"Acceptable" below means a cold load of a few seconds at most and an interactive HMR; thresholds are a judgment call.

| profile | dev mode (no gzip) | dev mode + gzip | bundled (no gzip) | bundled + gzip |
|---|---|---|---|---|
| good Wi-Fi | acceptable (1.2 s) | good (0.5 s) | good (0.33 s) | good (0.3 s) |
| 4G | not acceptable (35 s as specified; 18 s without jitter) | borderline (7 s; 3.7-4.5 s without jitter) | acceptable (2.7 s) | good (1.3 s) |
| poor 4G | unusable (100 s) | not acceptable (20 s) | borderline (8 s) | acceptable (3 s) |
| 3G-ish | unusable (2 min) | not acceptable (20 s) | borderline (5.3-6.4 s) | borderline (3.5-3.8 s) |

- Bundled mode is the default for remote use: acceptable from 4G up and borderline but still usable on poor 4G and 3G, 12 to 20 times faster than dev at the same conditions (4G: 2.7 s against 35 s).
- Dev mode (a Vite dev server with 60 requests and 4.75 MB of unminified modules) only works on a good link. It is acceptable on good Wi-Fi without gzip; with gzip it is borderline on 4G; on poor 4G and 3G it should be hidden behind an explicit opt-in and a warning, or preceded by a prebundling step (`optimizeDeps`, or a production-like bundle with source maps) to cut the bytes, because even with gzip the 20 s cold load is dominated by SCTP goodput, not by the round trips.
- Once the dev page is loaded, HMR is fine on good Wi-Fi (80 ms), usable on 4G (about 250 ms, 200 ms with gzip), sluggish on poor 4G (about 0.5 s) and slow on 3G (about 1 s, 0.5 to 0.8 s with gzip). HMR updates are small, so they are RTT-bound (about 2 RTT, plus a longer tail from retransmissions).
- Host-side gzip is worth implementing: it cuts the bytes 5.5x (dev 4.75 to 0.86 MB; bundled 0.28 to 0.09 MB), which gives 2.3x faster dev loads on good Wi-Fi, about 5x on 4G and poor 4G, 6x on 3G, and 2 to 2.7x for the bundled mode on 4G and poor 4G (1.6x on 3G where the per-request round trips already dominate). Its cost is small: a `DecompressionStream` in the SW (Chromium and WebKit both fine here) and a gzip level 6 stream on the host. It must be done in the SW because a Response built by a SW is never decoded by the browser. Brotli would shrink the payload by roughly another 15 to 20% but `DecompressionStream('br')` is not available in every engine; not tested. It also shrinks the bufferbloat seen by control messages (ping during a 4G dev load: 10.9 s median to 0.4 s).
- Control traffic must not share the channel with preview transfers: during a dev load without gzip the echo on `arc` waited seconds (4G) to more than a minute (poor profiles). A second peer connection for preview, or a cap on the bytes queued by the host, is needed so that cancellation and chat messages stay responsive.
- Recommendations that follow: bundled and gzip by default; keep dev opt-in with a visible cost estimate; avoid large single transfers; investigate the SCTP stack tuning of the host (the 2% loss rows show much worse goodput than TCP on the same link; usrsctp parameters or a different transport such as a WebSocket relay over TCP for the bulk preview traffic would need to be compared).

## Limits and caveats

- Loss and jitter are applied independently in each direction, and jitter uses netem's default uniform distribution (reordering); the no-jitter controls show how much of the slowness this causes. A real WAN link is somewhere between the two.
- Controls other than "4G no jitter" were run once (N=1, Chromium only).
- A single container shares 2 CPUs with the browser, the host, Vite and other spikes; the faster profiles can carry small noise.
- No TURN, no cross-engine security re-checks, Service Worker cache warm runs and Firefox/real Safari were not repeated. The 3G ping rows show `max` of up to 100 s which is mostly the SCTP send queue and the 1 MB `bufferedAmount` limit, not the link.
- Compression is applied only to the tunnel responses of this spike; ETag revalidation in the SW cache sees the identity ETag with a compressed body.
