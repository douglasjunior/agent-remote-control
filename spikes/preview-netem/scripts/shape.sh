#!/bin/sh
# usage: shape.sh <rtt_ms> <jitter_ms> <rate_mbit|0> <loss_pct>   (rtt 0 and rate 0: no shaping)
# Every parameter applies to each direction of the veth pair, delay is RTT/2 per direction.
set -eu
RTT=$1; JIT=$2; RATE=$3; LOSS=$4
PID=$(cat /run/br.pid)
apply() {
  # $1 = command prefix, $2 = device
  $1 tc qdisc del dev "$2" root 2>/dev/null || true
  [ "$RTT" = 0 ] && [ "$RATE" = 0 ] && return 0
  HALF=$(awk "BEGIN{print $RTT/2}")
  NETEM="delay ${HALF}ms"
  [ "$JIT" != 0 ] && NETEM="$NETEM ${JIT}ms"
  [ "$LOSS" != 0 ] && NETEM="$NETEM loss ${LOSS}%"
  $1 tc qdisc add dev "$2" root handle 1: netem limit 20000 $NETEM
  if [ "$RATE" != 0 ]; then
    # bottleneck with a ~250 ms drop-tail buffer, after the delay line
    $1 tc qdisc add dev "$2" parent 1:1 handle 10: tbf rate "${RATE}mbit" burst 32kb latency 250ms
  fi
}
apply "" veth-h
apply "nsenter -t $PID -n" veth-b
