#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
chmod +x "$APP_DIR"/xray-core/*.sh 2>/dev/null

if curl -fsS --max-time 1 http://127.0.0.1:8099/status >/dev/null 2>&1; then
    curl -sS --max-time 30 -X POST http://127.0.0.1:8099/stop-vpn >/dev/null 2>&1
else
    cd "$APP_DIR/xray-core" || exit 1
    sh ./stop_vpn.sh
fi
