#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
CORE="$APP_DIR/xray-core"
MODE="${1:-split}"
[ "$MODE" = "all" ] || MODE="split"

cd "$CORE" || exit 1
chmod +x xray tun2socks ./*.sh 2>/dev/null

./stop_vpn.sh >/dev/null 2>&1
sleep 1

[ -f Sss.json ] || { echo "Sss.json not found"; exit 1; }

GATEWAY_IP=$(ip route | awk '/^default/{print $3; exit}')
[ -n "$GATEWAY_IP" ] || { echo "default route not found"; exit 1; }

REMOTE_HOSTS=$(sed -n 's/.*"address"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' Sss.json | sort -u)

: > routes.added
for host in $REMOTE_HOSTS; do
    if echo "$host" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'; then
        ip="$host"
    else
        ip=$(getent hosts "$host" 2>/dev/null | awk '{print $1; exit}')
    fi
    [ -n "$ip" ] || continue
    if ! ip route show | grep -q "^$ip via $GATEWAY_IP"; then
        ip route add "$ip" via "$GATEWAY_IP" dev wlan0 2>/dev/null && echo "$ip via $GATEWAY_IP dev wlan0" >> routes.added
    fi
done

nohup ./xray --config Sss.json >/tmp/vless_xray.log 2>&1 </dev/null &
XRAY_PID=$!
echo "$XRAY_PID" > xray.pid
sleep 1

if ! kill -0 "$XRAY_PID" 2>/dev/null; then
    echo "xray failed to start"
    rm -f xray.pid
    exit 1
fi

start_tun2socks() {
    nohup ./tun2socks -tunName tun0 -proxyServer 127.0.0.1:10801 >/tmp/vless_tun2socks.log 2>&1 </dev/null &
    TUN2SOCKS_PID=$!
    echo "$TUN2SOCKS_PID" > tun2socks.pid
}

start_tun2socks
i=0
TRIES=0
while [ $i -lt 12 ]; do
    ip link show tun0 >/dev/null 2>&1 && break
    if ! kill -0 "$TUN2SOCKS_PID" 2>/dev/null; then
        TRIES=$((TRIES+1))
        [ $TRIES -gt 1 ] && break
        sleep 1
        start_tun2socks
        i=0
    fi
    sleep 1
    i=$((i+1))
done

if ! kill -0 "$XRAY_PID" 2>/dev/null || ! kill -0 "$TUN2SOCKS_PID" 2>/dev/null || ! ip link show tun0 >/dev/null 2>&1; then
    echo "xray/tun2socks failed"
    rm -f xray.pid tun2socks.pid mode.txt 2>/dev/null
    exit 1
fi

ip addr add 198.18.0.1/30 peer 198.18.0.2 dev tun0 2>/dev/null
ip link set tun0 up 2>/dev/null

if [ "$MODE" = "split" ]; then
    SPLIT_LIST="/var/hack/vless-split.list"
    cp -f ./split.list "$SPLIT_LIST" 2>/dev/null
    [ -f "$SPLIT_LIST" ] || SPLIT_LIST="./split.list"
    while read -r net; do
        case "$net" in ""|\#*) continue ;; esac
        ip route add "$net" via 198.18.0.2 dev tun0 2>/dev/null
    done < "$SPLIT_LIST"
    echo split > mode.txt
    echo "tunnel up (split: youtube/google only)"
else
    ip route add 0.0.0.0/1 via 198.18.0.2 dev tun0 2>/dev/null
    ip route add 128.0.0.0/1 via 198.18.0.2 dev tun0 2>/dev/null
    sh ./dns_on.sh
    echo all > mode.txt
    echo "tunnel up (all traffic)"
fi

ADDED=$(ip route | grep -c "via 198.18.0.2 dev tun0")
echo "routes=$ADDED"
exit 0
