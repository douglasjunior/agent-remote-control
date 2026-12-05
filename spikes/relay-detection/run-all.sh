#!/usr/bin/env bash
# Usage: ./run-all.sh   (creates the topology, runs every case on Chromium and WebKit, tears everything down)
set -u
export PATH="$HOME/.rd/bin:$PATH"
cd "$(dirname "$0")"
source ./lib.sh
trap teardown EXIT
docker build -q -t spike-relay-playwright . >/dev/null
teardown; setup
for engine in chromium webkit; do
  e=${engine:0:2}
  run_case c1-$e   a b $engine all   udp  stun            # 1  browser TURN, host STUN (production), separate LANs
  run_case c1h-$e  a b $engine all   udp  none            # 1  host without any ICE server
  run_case c2-$e   a a $engine all   udp  stun            # 2  same LAN: direct
  run_case c3-$e   a b $engine relay udp  stun            # 3  forced relay
  run_case c4-$e   a b $engine all   none stun-turn       # 4  relay on the host side only
  run_case c4b-$e  a b $engine all   udp  stun-turn       # 4  relay on both sides
  run_case c5-$e   a b $engine all   tcp  stun 1          # 5  TURN over TCP only (UDP to coturn blocked)
done
python3 summarize.py > results/summary.md
cat results/summary.md
