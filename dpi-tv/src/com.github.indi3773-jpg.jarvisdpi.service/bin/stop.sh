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

kill_marker() {
  marker=$1
  sig=${2:-TERM}
  for p in /proc/[0-9]*; do
    pid=${p#/proc/}
    [ "$pid" = "$$" ] && continue
    [ -r "$p/cmdline" ] || continue
    cmd=$(tr '\000' ' ' < "$p/cmdline" 2>/dev/null || true)
    case "$cmd" in
      *"$marker"*) kill -"$sig" "$pid" 2>/dev/null || true ;;
    esac
  done
}

kill_marker "$NODE_MARKER" TERM
kill_marker "$BYE_MARKER" TERM
sleep 1
kill_marker "$NODE_MARKER" 9
kill_marker "$BYE_MARKER" 9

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

same_file() {
  [ -e "$1" ] && [ -e "$2" ] || return 1
  [ "$(stat -c '%d:%i' "$1" 2>/dev/null)" = "$(stat -c '%d:%i' "$2" 2>/dev/null)" ]
}

if same_file "$DATA/resolv.host.conf" "$RESOLV_TARGET"; then
  umount "$RESOLV_TARGET" 2>/dev/null || true
fi
if same_file "$DATA/resolv.youtube.conf" "$YOUTUBE_RESOLV"; then
  umount "$YOUTUBE_RESOLV" 2>/dev/null || true
fi

restore_dns() {
  target=$1
  [ -f "$target" ] || return 0
  grep -q '^[[:space:]]*nameserver[[:space:]]*127\.0\.0\.2' "$target" 2>/dev/null || return 0
  saved="$DATA/original.resolv.conf"
  if [ -f "$saved" ] && ! grep -q '^[[:space:]]*nameserver[[:space:]]*127\.0\.0\.2' "$saved" 2>/dev/null; then
    cp "$saved" "$target"
    return 0
  fi
  gw=$(ip route 2>/dev/null | awk '/^default/ {print $3; exit}')
  if [ -n "$gw" ]; then
    printf 'nameserver %s\noptions timeout:1 attempts:2\n' "$gw" > "$target"
  fi
}

restore_dns "$RESOLV_TARGET"
restore_dns "$YOUTUBE_RESOLV"

rm -f "$DATA/node.pid" "$DATA/byedpi.pid" "$DATA/dns.bind.active" "$DATA/status.json" "$DATA/config.json" "$DATA/selected.json"
printf 'Jarvis DPI TV stopped\n'
