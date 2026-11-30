#!/bin/sh
set -u

BASE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DATA=/tmp/jarvis-dpi
RESOLV_TARGET=/var/lib/misc/resolv.conf
YOUTUBE_RESOLV=/var/palm/jail/youtube.leanback.v4/etc/resolv.conf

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

stop_pid "$DATA/node.pid" node-proxy.js
stop_pid "$DATA/byedpi.pid" ciadpi-armv7l
sleep 1

for file in "$DATA/node.pid" "$DATA/byedpi.pid"; do
  [ -f "$file" ] || continue
  pid=$(cat "$file" 2>/dev/null || true)
  case "$pid" in ''|*[!0-9]*) continue ;; esac
  if [ -r "/proc/$pid/cmdline" ]; then
    cmd=$(tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)
    case "$cmd" in
      *node-proxy.js*|*ciadpi-armv7l*) kill -9 "$pid" 2>/dev/null || true ;;
    esac
  fi
done

if grep -Fq " $RESOLV_TARGET " /proc/mounts; then
  umount "$RESOLV_TARGET" 2>/dev/null || true
fi
if [ -e "$YOUTUBE_RESOLV" ] && grep -Fq " $YOUTUBE_RESOLV " /proc/mounts; then
  umount "$YOUTUBE_RESOLV" 2>/dev/null || true
fi

rm -f "$DATA/node.pid" "$DATA/byedpi.pid" "$DATA/dns.bind.active" "$DATA/status.json"
printf 'Jarvis DPI stopped\n'
