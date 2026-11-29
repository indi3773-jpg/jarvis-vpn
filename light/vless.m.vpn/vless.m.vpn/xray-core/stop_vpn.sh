#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
CORE="$APP_DIR/xray-core"
cd "$CORE" || exit 1

for list in /var/hack/vless-split.list ./split.list; do
    [ -f "$list" ] || continue
    while read -r net; do
        case "$net" in ""|\#*) continue ;; esac
        ip route del "$net" via 198.18.0.2 dev tun0 2>/dev/null
    done < "$list"
done

ip route del 0.0.0.0/1 via 198.18.0.2 dev tun0 2>/dev/null
ip route del 128.0.0.0/1 via 198.18.0.2 dev tun0 2>/dev/null

if [ -f routes.added ]; then
    while read -r route; do
        [ -n "$route" ] && ip route del $route 2>/dev/null
    done < routes.added
    rm -f routes.added
fi

XRAY_PID=""
TUN2SOCKS_PID=""
if [ -f xray.pid ]; then
    XRAY_PID=$(cat xray.pid 2>/dev/null)
    [ -n "$XRAY_PID" ] && kill "$XRAY_PID" 2>/dev/null
    rm -f xray.pid
fi
if [ -f tun2socks.pid ]; then
    TUN2SOCKS_PID=$(cat tun2socks.pid 2>/dev/null)
    [ -n "$TUN2SOCKS_PID" ] && kill "$TUN2SOCKS_PID" 2>/dev/null
    rm -f tun2socks.pid
fi

sleep 1
[ -n "$XRAY_PID" ] && kill -0 "$XRAY_PID" 2>/dev/null && kill -9 "$XRAY_PID" 2>/dev/null
[ -n "$TUN2SOCKS_PID" ] && kill -0 "$TUN2SOCKS_PID" 2>/dev/null && kill -9 "$TUN2SOCKS_PID" 2>/dev/null

ip link set tun0 down 2>/dev/null
i=0
while ip link show tun0 >/dev/null 2>&1 && [ $i -lt 5 ]; do
    ip link del tun0 2>/dev/null
    sleep 1
    i=$((i+1))
done

rm -f mode.txt 2>/dev/null
sh ./dns_off.sh
echo "VPN stopped. Network restored."
