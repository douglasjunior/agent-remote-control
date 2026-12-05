# Spike: detecting a relayed WebRTC connection

Question: does `reportTransport` in `packages/web/src/connection/webrtc-server-connection.ts` (selected candidate pair,
`relay` on either end means `turn`, otherwise `webrtc`) classify correctly in a realistic topology? The earlier spike
(`spikes/turn-relay`) saw Chromium report the local candidate of a relayed pair as `prflx` with an empty address behind
Docker Desktop's port forwarding. Here everything runs inside the Docker Linux VM, with no published ports. Throwaway
test code; nothing outside this folder changed.

## Topology

```
 browser LAN  spike-relay-a   10.91.1.0/24 --- nat-a (.2) ---+
                                                              +--- spike-relay-pub 10.91.3.0/24: coturn .10, signaling .11
 host LAN     spike-relay-b   10.91.2.0/24 --- nat-b (.2) ---+
```

* `spike-relay-a`: Playwright container (Chromium or WebKit). `spike-relay-b`: node + `node-datachannel@0.33.6`.
  The LANs have no path to each other. Each LAN reaches `pub` only through its own Alpine router (`nat-a`, `nat-b`:
  MASQUERADE) via a route added in the peer container.
* Why a third "public" network and NAT routers instead of a dual-homed coturn: coturn advertises one relay address
  per allocation (it picked the address of the network the client arrived on), so with two relay addresses the
  other peer cannot reach it. A single relay address on a network both sides route to is also what production has.
* The routers also drop inbound packets that do not come from coturn or the signaling container (raw table, before
  conntrack). That makes hole punching impossible (an address-dependent firewall), so "peers cannot reach each other
  directly" holds even if the NAT would otherwise let a srflx pair work. Without that, the stray inbound packets made
  the Linux NAT remap the browser's source port in the middle of the TURN session and broke it.
* `pub` must not be `--internal`: coturn then has no default route and every relay to an unroutable peer address
  (such as the host's `10.91.2.10`) fails with `ENETUNREACH`, which made Chromium close its TURN allocation after
  0.5 s. A public coturn always has a default route.
* coturn (`coturn/coturn:latest`, `turnserver.conf`): the production file minus the `denied-peer-ip` block, with
  `use-auth-secret`, `static-auth-secret`, `<expiry>:<id>` HMAC-SHA1 credentials, and the production limits as flags
  (`--max-bps=262144 --bps-capacity=2097152 --user-quota=8 --total-quota=20`). **The missing `denied-peer-ip` block is
  test-only**: both peers are on private addresses, which production denies. Never deploy it.
* Signaling: `sig.mjs` on `pub` (offer/answer relay and the page). ICE servers follow production: the browser gets
  STUN + TURN, the host gets STUN only (`ICE=stun`). Variants: host with no ICE server (`none`), host with STUN + TURN
  (`stun-turn`). STUN is coturn's too.
* Containers need `--ipc=host` (Chromium crashes on the default 64 MB `/dev/shm`) and `NET_ADMIN` (routes, iptables).
* Probe: after connecting, the browser asks the host for 256 KiB and then 1 MiB on the data channel (3 s idle before
  each) and times the transfer, plus the median of 9 pings.

## How to run

```sh
export PATH="$HOME/.rd/bin:$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"
cd spikes/relay-detection
./run-all.sh        # builds the image, creates the topology, runs all cases, tears everything down (about 12 min)
python3 summarize.py   # table from results/*.json
```

`lib.sh` has `setup`, `teardown` and `run_case <label> <browser-lan> <host-lan> <engine> <policy> <browser-turn>
<host-ice> [block-udp]`. Raw results: `results/<case>.browser.json`, `.host.json`, logs. Playwright 1.65.2 (Chromium
and WebKit builds of that release).

## Results

Detection columns: `production` is the current logic; `guard` is the proposed guard (relay on either end is `turn`; a
`prflx` candidate with an empty address is `unknown`; otherwise `webrtc`); `guard+probe` resolves `unknown` with the
probe (256 KiB taking more than 300 ms means relayed). Candidate notation: type/protocol/address present.

| Case | Engine | Local | Remote | Production | Guard | Guard + probe | Probe 256 KiB / 1 MiB |
|---|---|---|---|---|---|---|---|
| 1 separate LANs, policy `all`, host STUN | Chromium | relay/udp/addr, relayProtocol udp | srflx/udp/addr | turn | turn | turn | 1007 / 4203 ms |
| 1 same | WebKit | relay/udp/addr | srflx/udp/addr | turn | turn | turn | 564 / 4123 ms |
| 1h same, host without ICE servers | both | no connection (the host's private address is unreachable and nothing else is published) | | | | | |
| 2 same LAN (direct) | Chromium | host/udp/EMPTY (mDNS) | host/udp/addr | webrtc | webrtc | webrtc | 8 / 36 ms |
| 2 same | WebKit | host/udp/EMPTY | host/udp/EMPTY | webrtc | webrtc | webrtc | 8 / 34 ms |
| 3 policy `relay` | Chromium | relay/udp/addr, relayProtocol udp | srflx/udp/addr | turn | turn | turn | 1057 / 4004 ms |
| 3 same | WebKit | no connection | | | | | |
| 4 relay on the host side only (browser without TURN, host STUN+TURN) | Chromium | **prflx/udp/EMPTY** | relay/udp/addr | turn | turn | turn | 793 / 4001 ms |
| 4 same | WebKit | no connection | | | | | |
| 4b relay on both sides | Chromium | relay/udp/addr | relay/udp/addr | turn | turn | turn | 842 / 4256 ms |
| 4b same | WebKit | no connection | | | | | |
| 5 TURN over TCP only (UDP to coturn dropped in the browser container) | Chromium | relay/udp/addr, relayProtocol **tcp** | srflx/udp/addr | turn | turn | turn | 794 / 4068 ms |
| 5 same | WebKit | no connection | | | | | |

The host's own view (node-datachannel `getSelectedCandidatePair`) is in `results/summary.md`: it reports
`srflx -> relay` whenever the browser relays and `relay -> prflx` in case 4.

Findings:

1. **Production detection is correct in every case that connected here** (relayed, direct, forced relay, relay on
   either or both sides, TURN over TCP). In particular a relayed Chromium pair with a normal topology reports a real
   `relay` local candidate with an address; a relay-only-host pair reports `relay` on the remote.
2. The empty-address `prflx` of the earlier spike shows up in case 4, but there the *remote* candidate is the
   `relay` one, so the production logic still answers `turn`. The case that fooled the logic (the browser's own relayed
   candidate shown as `prflx` with an empty address while the remote is `srflx`/`host`) did not occur in this topology
   in any run. It needs a NAT in front of the relay that rewrites the address the browser's relayed pair was
   learned from (Docker Desktop's port forward). The guard cannot be shown to be needed from these runs; it is
   cheap insurance.
3. The direct pair is never `prflx`-with-no-address in these runs: Chromium and WebKit hide their host address behind
   mDNS (`host` with an empty address), which the guard does not mistake for a relay because its type is `host`. Only
   `prflx` with an empty address is `unknown`.
4. The probe separates the classes by an order of magnitude: direct 6-8 ms for 256 KiB and 25-36 ms for 1 MiB,
   relayed 0.5-1.1 s and about 4 s (the 256 KiB/s limit). The 256 KiB probe sometimes lands near 0.5 s because the
   limiter's bucket lets part of it through. A 300 ms threshold classified all 8 connected cases correctly; a real
   internet RTT adds to the direct figure, so use a threshold relative to the measured RTT plus the transfer
   (for example more than 150 ms plus 4 RTTs) rather than a bare constant. 1 MiB is a sturdier probe than 256 KiB
   (about 4 s versus 0.03 s), at the price of spending the relay's burst allowance.
5. WebKit (Playwright's Linux build) connected only in cases 1 and 2. In 3, 4, 4b and 5 it never connected (not
   investigated: policy `relay`, a relay candidate on the host, and TURN over TCP all failed there; the Playwright
   WebKit build is not Safari). Its stats put the candidate address in `address`, same as Chromium, and report no
   `relayProtocol`.
6. Host without any ICE server cannot be reached across NATs at all (case 1h), so production's STUN for the host is
   required, not optional.

## Recommendation for the production detection logic

* Keep the current rule: a `relay` candidate on either end means `turn`. It was right in all connected cases.
* Add the guard: if the selected candidate on either end is `prflx` with no address and neither end is `relay`,
  the transport is `unknown`, not `webrtc`. Treat `unknown` as relayed for the purpose of disabling the live preview
  until a probe says otherwise (fail safe: a wrongly disabled preview is cheaper than a preview that saturates the
  256 KiB/s relay and starves the chat).
* Resolve `unknown` with a throughput probe on the data channel (about 1 MiB, timed, after the channel opens), using
  a threshold relative to the measured ping RTT. Cache the verdict for the connection and re-evaluate on ICE
  restarts or `selectedcandidatepairchange`.
* Keep `relayProtocol` out of the decision (it is only present on the local candidate and Safari/WebKit may omit it).
