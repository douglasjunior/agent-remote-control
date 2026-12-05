# Multi-host WebRTC data-channel spike

Throwaway spike that checks, in Chromium and WebKit, whether one browser page can hold
one RTCPeerConnection per host process, add a second data channel without
renegotiation, sustain bulk transfer with backpressure, and keep control messages
responsive while a bulk transfer runs.

## How to run

From this folder (macOS arm64, Node 24):

```sh
npm install --no-package-lock
npx playwright install chromium webkit
node run.mjs            # both browsers; or: node run.mjs chromium | node run.mjs webkit
```

`run.mjs` serves `public/index.html` on `http://localhost:4320`, starts two host processes
(`host.mjs`) on ports 4321 (host A) and 4322 (host B) for each browser, opens the page
in Playwright, and writes the results to `results/<browser>.json`. Host stdout goes to
`results/<browser>.hosts.log`. All processes are stopped at the end of each run.

The ports are in the 4320-4322 range because 4300 is shared with other spikes.

## Files

- `host.mjs`: a host process. `POST /offer` takes the browser's SDP offer (sent after ICE
  gathering is complete), creates a node-datachannel PeerConnection and returns the answer.
  Channel `arc` answers `ping:<id>` with `pong:<id>`. Channel `arc-preview` serves
  `down-request:<chunk>:<total>` (host to browser, paced by `bufferedAmount`) and receives
  `up-begin` / binary / `up-end` (browser to host) with the host-side byte count.
  `GET /stats` reports offers, channels and messages; `POST /crash` exits without closing
  peers (used for the isolation check).
- `public/index.html`: the test page. It runs every task in order and posts the results to
  the driver.
- `run.mjs`: the driver (static server, host lifecycle, Playwright).

## Method

- The browser creates the offer, waits for ICE gathering to complete, and sends the full SDP
  in one HTTP request. The host answers with its complete SDP. No trickle ICE. ICE servers are
  empty, so only host candidates are used (loopback).
- Task 1 connects both hosts at the same time, then sends 50 rounds of one ping to each host
  per round. Isolation: host A exits (`/crash`) and host B must keep answering pings for at
  least 100 pings.
- Task 2 creates `arc-preview` (binaryType `arraybuffer`) after `arc` opens. It counts
  `negotiationneeded` events in the browser and offers in the host's `/stats`.
- Task 3 downloads 50 MiB from host A in 16 KiB, 64 KiB and 256 KiB chunks. The host sends
  while `bufferedAmount` is under 1 MiB and resumes on `bufferedamountlow` at 256 KiB. The
  browser measures from the first `down-begin` to `down-end`. Upload is 10 MiB in 64 KiB chunks,
  with the same thresholds in the browser; the host measures the same span.
- Task 4 sends 50 ping/pong round trips while idle, then pings every ~20 ms during the 50 MiB
  64 KiB-chunk download. Pings are sequential, so the number of samples during the transfer is
  small (n=20).
- Each run is a single measurement. No averaging across runs.

## Results

Browsers: Chromium 159.0.8154.6 (Playwright), WebKit 27.2 (Playwright). Loopback, same machine.

| Check | Chromium 159 | WebKit 27.2 |
|---|---|---|
| Connect time, host A / B (ms) | 155 / 154 | 179 / 149 |
| Task 1: concurrent ping RTT to A, n=50 (ms, median / p95 / max) | 0.5 / 0.8 / 0.9 | 1 / 1 / 1 |
| Task 1: concurrent ping RTT to B, n=50 (ms, median / p95 / max) | 0.5 / 0.7 / 0.9 | 1 / 1 / 1 |
| Task 1: isolation, host A killed, B pings ok | 100/100, median 0.7, p95 1, max 6.1 ms | 100/100, median 1, p95 2, max 3 ms |
| Task 1: A detected as disconnected after kill | 6.3 s (ICE consent) | 6.0 s (ICE consent) |
| Task 2: `negotiationneeded` before / after `arc-preview` | 1 / 1 | 0 / 0 |
| Task 2: host offers after `arc-preview` (per host) | 1 | 1 |
| Task 2: host sees `arc` and `arc-preview` (onDataChannel) | yes, both hosts | yes, both hosts |
| Task 2: `arc-preview` binaryType | arraybuffer | arraybuffer |
| Task 3: `pc.sctp.maxMessageSize` (both hosts) | 262144 (256 KiB) | 262144 (256 KiB) |
| Task 3: host to browser 50 MiB, 16 KiB chunks (MB/s, browser / host clock) | 49.99 / 49.97 | 48.36 / 48.39 |
| Task 3: host to browser 50 MiB, 64 KiB chunks (MB/s, browser / host clock) | 53.85 / 53.91 | 51.18 / 51.28 |
| Task 3: host to browser 50 MiB, 256 KiB chunks (MB/s, browser / host clock) | 45.83 / 46.08 | 51.92 / 52.15 |
| Task 3: browser to host 10 MiB, 64 KiB chunks (MB/s, host / browser clock) | 47.25 / 47.04 | 62.25 / 62.11 |
| Task 3: bytes received equal bytes sent | yes, all runs | yes, all runs |
| Task 4: ping RTT idle, n=50 (ms, median / p95 / max) | 0.5 / 0.8 / 3.2 | 1 / 1 / 1 |
| Task 4: ping RTT during 50 MiB download, 64 KiB chunks, n=20 (ms, median / p95 / max) | 25.2 / 46.7 / 46.7 | 28 / 66 / 66 |

Timing notes: WebKit's `performance.now()` resolution in this page was 1 ms, so the WebKit
idle figures are coarse. Chromium reports sub-millisecond values.

`hostFalseReturns` (the count of `sendMessageBinary` calls that returned `false`, from the
host's point of view) was 3044 to 3059 for 16 KiB chunks, 782 to 785 for 64 KiB, and 196 for
256 KiB in both browsers. In every run the browser received the full byte count, so the
`false` return did not mean lost data here. The meaning of `false` is not documented in the
node-datachannel API and was not investigated further.

## Conclusions

- One page can hold several RTCPeerConnections, one per host process, at the same time. Concurrent pings
  to both hosts all completed in about 1 ms, and losing one host left the other unaffected
  (both browsers).
- A second data channel on an established connection needs no new offer or answer. The host
  receives it through `onDataChannel`. The browser's `negotiationneeded` count did not change
  (Chromium 1 → 1, WebKit 0 → 0), and the host's offer count stayed at 1 in both browsers.
- Loopback bulk throughput is about 50 MB/s in both browsers, measured on the receiving side
  for downloads and on the host side for uploads. In this single run per setting, the 256 KiB
  chunk was not faster than 64 KiB in Chromium, and WebKit showed little difference between
  chunk sizes. 64 KiB is a reasonable default. A bigger chunk does not buy much on loopback.
- The maximum message size is 256 KiB in both browsers, so a 256 KiB chunk is the largest
  usable size. It was accepted in both directions in these tests.
- Control messages are not blocked until the whole transfer finishes. They do share the sender's
  queue, though. Ping RTT rose from about 0.5 ms idle to a median of 25 ms (Chromium) and 28 ms
  (WebKit) during the download. That is roughly the time to drain the 1 MiB high-water mark at
  50 MB/s (about 20 ms). This is an inference from the numbers and was not tested by changing
  the high-water mark. If a control channel must stay under a few milliseconds during bulk
  transfers, the transfer needs a smaller high-water mark, or control traffic needs its own
  connection.
- Failure detection is not instant. A host that disappears without closing its peer was seen
  as `disconnected` after about 6 s, which is the ICE consent timeout, not an immediate close.
