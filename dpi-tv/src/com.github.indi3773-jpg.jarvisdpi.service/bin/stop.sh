#!/bin/sh
set -u

BASE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DATA=/tmp/jarvisdpi-tv
RESOLV_TARGET=/var/lib/misc/resolv.conf
YOUTUBE_RESOLV=/var/palm/jail/youtube.leanback.v4/etc/resolv.conf
NODE_MARKER=com.github.indi3773-jpg.jarvisdpi.service/bin/node-proxy.js
BYE_MARKER=com.github.indi3773-jpg.jarvisdpi.service/bin/ciadpi-armv7l

node "$BASE/control.js" scan-stop >/dev/null 2>&1 || true

stop_pid() {
  file=$1
  marker=$2
  [ -f "$file" ] || return 0
  pid=$(cat "$file" 2>/dev/null || true)
  case "$pid" in ''|*[!0-9]*) return 0 ;; esac
  [ -r "/proc/$pid/cmdline" ] || return 0
  cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)
  case "$cmd" in
    *"$marker"*) kill "$pid" 2>/dev/null || true ;;
  esac
}

stop_pid "$DATA/node.pid" "$NODE_MARKER"
stop_pid "$DATA/byedpi.pid" "$BYE_MARKER"
sleep 1

for file in "$DATA/node.pid" "$DATA/byedpi.pid"; do
  [ -f "$file" ] || continue
  pid=$(cat "$file" 2>/dev/null || true)
  case "$pid" in ''|*[!0-9]*) continue ;; esac
  if [ -r "/proc/$pid/cmdline" ]; then
    cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)
    case "$cmd" in
      *"$NODE_MARKER"*|*"$BYE_MARKER"*) kill -9 "$pid" 2>/dev/null || true ;;
    esac
  fi
done

if [ -f "$DATA/dns.bind.active" ] && grep -Fq " $RESOLV_TARGET " /proc/mounts; then
  umount "$RESOLV_TARGET" 2>/dev/null || true
fi
if [ -f "$DATA/dns.bind.active" ] && [ -e "$YOUTUBE_RESOLV" ] && grep -Fq " $YOUTUBE_RESOLV " /proc/mounts; then
  umount "$YOUTUBE_RESOLV" 2>/dev/null || true
fi

rm -f "$DATA/node.pid" "$DATA/byedpi.pid" "$DATA/dns.bind.active" "$DATA/status.json" "$DATA/config.json" "$DATA/selected.json"
printf 'Jarvis DPI TV stopped\n'
