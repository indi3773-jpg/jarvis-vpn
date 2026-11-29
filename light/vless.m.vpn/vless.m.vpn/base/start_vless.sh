#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
chmod +x "$APP_DIR"/xray-core/*.sh "$APP_DIR"/panel/*.sh "$APP_DIR"/base/*.sh 2>/dev/null
chmod +x "$APP_DIR"/xray-core/xray "$APP_DIR"/xray-core/tun2socks 2>/dev/null

"$APP_DIR/panel/start.sh" >/dev/null 2>&1

if [ -s "$APP_DIR/save_data/current_link.txt" ]; then
    curl -sS --max-time 35 -X POST http://127.0.0.1:8099/start-vpn >/dev/null 2>&1
else
    cd "$APP_DIR/xray-core" || exit 1
    sh ./start_vpn.sh split
fi
