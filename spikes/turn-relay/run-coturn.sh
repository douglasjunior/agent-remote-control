#!/bin/sh
# Usage: ./run-coturn.sh [max-bps]   (0 = unlimited). Starts coturn in Docker as container "arc-turn-spike".
# macOS: Docker runs in a VM, so the ports are published on the Mac's 127.0.0.1 and the relay advertises
# 127.0.0.1 as its public address (--external-ip=127.0.0.1): both the browser and the node process then reach
# the relayed address 127.0.0.1:4916x through the published UDP ports.
set -eu
export PATH="$HOME/.rd/bin:$PATH"
DIR="$(cd "$(dirname "$0")" && pwd)"
BPS="${1:-262144}"
docker rm -f arc-turn-spike >/dev/null 2>&1 || true
# coturn rejects --bps-capacity without --max-bps, so "unlimited" means a 1 GiB/s cap on both.
if [ "$BPS" = "0" ]; then LIMITS="--max-bps=1073741824 --bps-capacity=1073741824"
else LIMITS="--max-bps=$BPS --bps-capacity=2097152"; fi
LIMITS="$LIMITS --user-quota=8 --total-quota=20"
docker run -d --name arc-turn-spike \
  -p 127.0.0.1:3478:3478/udp -p 127.0.0.1:3478:3478/tcp \
  -p 127.0.0.1:49160-49179:49160-49179/udp \
  -v "$DIR/turnserver.conf:/etc/coturn/turnserver.conf:ro" \
  coturn/coturn:latest -c /etc/coturn/turnserver.conf \
  --static-auth-secret=spike-secret --realm=spike.local \
  --external-ip=127.0.0.1 $LIMITS
