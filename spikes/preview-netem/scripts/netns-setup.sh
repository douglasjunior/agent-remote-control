#!/bin/sh
# Browser network namespace joined to the main one by a veth pair.
# Main side veth-h 10.200.0.1 (host, Vite), browser side veth-b 10.200.0.2.
set -eu
unshare -n sleep infinity &
echo $! > /run/br.pid
sleep 0.3
PID=$(cat /run/br.pid)
ip link add veth-h type veth peer name veth-b
ip link set veth-b netns "$PID"
ip addr add 10.200.0.1/24 dev veth-h
ip link set veth-h up
NS="nsenter -t $PID -n"
$NS ip addr add 10.200.0.2/24 dev veth-b
$NS ip link set veth-b up
$NS ip link set lo up
# Big GSO/TSO frames would exceed the tbf burst and skew packet-level shaping.
ethtool -K veth-h tso off gso off gro off >/dev/null
$NS ethtool -K veth-b tso off gso off gro off >/dev/null
# The browser keeps using http://localhost:4100 and :4101 (secure contexts: WebRTC, Service Worker).
# Inside its namespace, loopback traffic to those ports is redirected over the veth to the host.
mount -o remount,rw /proc/sys
$NS sh -c 'for d in all lo veth-b; do echo 1 > /proc/sys/net/ipv4/conf/$d/route_localnet; done'
for port in 4100 4101; do
  $NS iptables -t nat -A OUTPUT -d 127.0.0.1 -p tcp --dport $port -j DNAT --to-destination 10.200.0.1:$port
done
$NS iptables -t nat -A POSTROUTING -o veth-b -j MASQUERADE
cat > /usr/local/bin/in-browser-ns <<EOT
#!/bin/sh
exec nsenter -t $PID -n -- "\$@"
EOT
chmod +x /usr/local/bin/in-browser-ns
