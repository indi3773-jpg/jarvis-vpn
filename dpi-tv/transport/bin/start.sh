#!/bin/sh
set -eu

BASE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DATA=/tmp/jarvis-dpi
RESOLV_TARGET=/var/lib/misc/resolv.conf
YOUTUBE_RESOLV=/var/palm/jail/youtube.leanback.v4/etc/resolv.conf

"$BASE/stop.sh" >/dev/null 2>&1 || true
mkdir -p "$DATA"
rm -f "$DATA/proxy.log" "$DATA/byedpi.log" "$DATA/error.log" "$DATA/status.json" "$DATA/resolv.conf"

printf 'nameserver 127.0.0.2\noptions timeout:1 attempts:2\n' > "$DATA/resolv.host.conf"
printf 'nameserver 127.0.0.2\noptions timeout:1 attempts:2\n' > "$DATA/resolv.youtube.conf"
mount --bind "$DATA/resolv.host.conf" "$RESOLV_TARGET"
printf 'active\n' > "$DATA/dns.bind.active"
if [ -e "$YOUTUBE_RESOLV" ]; then
  mount --bind "$DATA/resolv.youtube.conf" "$YOUTUBE_RESOLV"
fi

"$BASE/ciadpi-armv7l" \
  -i 127.0.0.1 -p 1080 \
  -o1 -a1 -r-5+se -x 1 \
  >> "$DATA/byedpi.log" 2>&1 &
printf '%s\n' "$!" > "$DATA/byedpi.pid"

sleep 1
if ! kill -0 "$(cat "$DATA/byedpi.pid")" 2>/dev/null; then
  printf 'ByeDPI failed to start\n' > "$DATA/error.log"
  cat "$DATA/byedpi.log" >> "$DATA/error.log" 2>/dev/null || true
  "$BASE/stop.sh" >/dev/null 2>&1 || true
  exit 1
fi

node "$BASE/node-proxy.js" "$BASE/../config.json" >> "$DATA/proxy.log" 2>&1 &
printf '%s\n' "$!" > "$DATA/node.pid"

i=0
while [ "$i" -lt 10 ] && ! grep -q '"running":true' "$DATA/status.json" 2>/dev/null; do
  sleep 1
  i=$((i + 1))
done
if ! kill -0 "$(cat "$DATA/node.pid")" 2>/dev/null; then
  printf 'DNS/SNI proxy failed to start\n' > "$DATA/error.log"
  cat "$DATA/proxy.log" >> "$DATA/error.log" 2>/dev/null || true
  "$BASE/stop.sh" >/dev/null 2>&1 || true
  exit 1
fi

if ! grep -q '"running":true' "$DATA/status.json" 2>/dev/null; then
  printf 'Proxy did not become ready\n' > "$DATA/error.log"
  cat "$DATA/proxy.log" >> "$DATA/error.log" 2>/dev/null || true
  "$BASE/stop.sh" >/dev/null 2>&1 || true
  exit 1
fi

printf 'Jarvis DPI started\n'
