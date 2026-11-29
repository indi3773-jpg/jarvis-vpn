#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
PID_FILE="$APP_DIR/panel/server.pid"

if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE" 2>/dev/null)
    [ -n "$PID" ] && kill "$PID" 2>/dev/null
    rm -f "$PID_FILE"
fi
