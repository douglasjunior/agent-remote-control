# Shared helpers. Source after exporting PATH.
#
# Topology (all inside the Docker Linux VM, no published ports):
#   spike-relay-a   10.91.1.0/24  browser side LAN      browser .10   nat-a .2
#   spike-relay-b   10.91.2.0/24  host side LAN         host    .10   nat-b .2
#   spike-relay-pub 10.91.3.0/24  "Internet"           nat-a .2  nat-b .3  turn .10  sig .11
# nat-a / nat-b are Linux routers doing MASQUERADE between their LAN and pub, so the LANs cannot reach each other and
# the NATs only accept inbound packets from coturn and signaling (a firewall that blocks hole punching), the only common point is pub (coturn + signaling), like two peers behind home routers.
IMG=spike-relay-playwright
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TURN_IP=10.91.3.10
SIG_URL=http://10.91.3.11:8080

setup() {
  docker network create --subnet 10.91.1.0/24 spike-relay-a >/dev/null
  docker network create --subnet 10.91.2.0/24 spike-relay-b >/dev/null
  docker network create --subnet 10.91.3.0/24 spike-relay-pub >/dev/null
  [ -d "$DIR/node_modules/node-datachannel" ] || docker run --rm -v "$DIR":/work -w /work $IMG npm install --no-package-lock >/dev/null 2>&1
  for side in a b; do
    local n=2; [ $side = b ] && n=3
    docker create --name spike-relay-nat-$side --cap-add NET_ADMIN --sysctl net.ipv4.ip_forward=1 \
      --network spike-relay-$side --ip 10.91.$([ $side = a ] && echo 1 || echo 2).2 alpine:3.20 \
      sh -c "apk add -q iptables >/dev/null 2>&1; iptables -t nat -A POSTROUTING -d 10.91.3.0/24 -j MASQUERADE; \
        iptables -t raw -A PREROUTING -d 10.91.3.$n -s 10.91.3.10 -j ACCEPT; iptables -t raw -A PREROUTING -d 10.91.3.$n -s 10.91.3.11 -j ACCEPT; iptables -t raw -A PREROUTING -d 10.91.3.$n -j DROP; touch /ready; sleep 100000" >/dev/null
    docker network connect --ip 10.91.3.$n spike-relay-pub spike-relay-nat-$side
    docker start spike-relay-nat-$side >/dev/null
  done
  # coturn on pub only: production auth style and limits, relay address on pub (reachable from both NATs)
  docker create --name spike-relay-turn --network spike-relay-pub --ip $TURN_IP --entrypoint turnserver \
    -v "$DIR/turnserver.conf":/etc/coturn/turnserver.conf:ro coturn/coturn:latest \
    -c /etc/coturn/turnserver.conf --static-auth-secret=spike-secret --realm=spike.local \
    --listening-ip=$TURN_IP --relay-ip=$TURN_IP ${TURN_DEBUG:+-V} \
    --max-bps=262144 --bps-capacity=2097152 --user-quota=8 --total-quota=20 >/dev/null
  docker start spike-relay-turn >/dev/null
  docker create --name spike-relay-sig --network spike-relay-pub --ip 10.91.3.11 -v "$DIR":/work -w /work $IMG node sig.mjs >/dev/null
  docker start spike-relay-sig >/dev/null
  for side in a b; do until docker exec spike-relay-nat-$side test -f /ready 2>/dev/null; do sleep 1; done; done
}

teardown() {
  docker rm -f spike-relay-turn spike-relay-sig spike-relay-host spike-relay-browser spike-relay-nat-a spike-relay-nat-b >/dev/null 2>&1
  docker network rm spike-relay-a spike-relay-b spike-relay-pub >/dev/null 2>&1
}

gw() { [ "$1" = a ] && echo 10.91.1.2 || echo 10.91.2.2; }
ipof() { [ "$1" = a ] && echo $2 || echo $3; }

# run_case <label> <browser-lan a|b> <host-lan a|b> <engine> <policy> <browser-turn: udp|tcp|none> <host-ice: none|stun|stun-turn> [block-udp-to-coturn: 1]
run_case() {
  local label=$1 bnet=$2 hnet=$3 engine=$4 policy=$5 bturn=$6 hice=$7 block=${8:-}
  docker exec spike-relay-sig node -e "fetch('http://127.0.0.1:8080/reset')"
  local bip=10.91.1.10 hip=10.91.2.10
  [ $bnet = $hnet ] && { [ $bnet = a ] && hip=10.91.1.11 || bip=10.91.2.11; }
  docker run -d --name spike-relay-host --cap-add NET_ADMIN --network spike-relay-$hnet --ip $hip -v "$DIR":/work -w /work \
    -e SIG=$SIG_URL ${DC_LOG:+-e DC_LOG=$DC_LOG} -e ICE=$hice -e TURN_HOST=$TURN_IP $IMG \
    sh -c "ip route add 10.91.3.0/24 via $(gw $hnet) && timeout 85 node host.mjs" >/dev/null
  sleep 1
  docker run --rm --ipc=host --name spike-relay-browser --cap-add NET_ADMIN --network spike-relay-$bnet --ip $bip -v "$DIR":/work -w /work \
    -e SIG=$SIG_URL -e ENGINE=$engine -e POLICY=$policy -e TURN_TRANSPORT=$bturn -e TURN_HOST=$TURN_IP $IMG \
    sh -c "ip route add 10.91.3.0/24 via $(gw $bnet) && ${block:+iptables -A OUTPUT -p udp -d $TURN_IP --dport 3478 -j DROP &&} timeout 80 node browser.mjs" 2>"$DIR/results/$label.browser.log" | sed -n 's/^RESULT //p' >"$DIR/results/$label.browser.json"
  sleep 1
  docker logs spike-relay-host >"$DIR/results/$label.host.log" 2>&1; sed -n "s/^RESULT //p" "$DIR/results/$label.host.log" >"$DIR/results/$label.host.json"
  docker rm -f spike-relay-host >/dev/null 2>&1
}
