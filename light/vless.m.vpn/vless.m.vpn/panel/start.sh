#!/bin/sh

APP_DIR="/media/developer/apps/usr/palm/applications/vless.m.vpn"
PANEL_DIR="$APP_DIR/panel"
PID_FILE="$PANEL_DIR/server.pid"

chmod +x "$APP_DIR"/xray-core/*.sh "$APP_DIR"/panel/*.sh "$APP_DIR"/base/*.sh 2>/dev/null
chmod +x "$APP_DIR"/xray-core/xray "$APP_DIR"/xray-core/tun2socks 2>/dev/null

if curl -fsS --max-time 1 http://127.0.0.1:8099/status >/dev/null 2>&1; then
    exit 0
fi

if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE" 2>/dev/null)
    [ -n "$PID" ] && kill "$PID" 2>/dev/null
    rm -f "$PID_FILE"
fi

cd "$PANEL_DIR" || exit 1
nohup /usr/bin/node server.js >>/tmp/vless_panel.log 2>&1 </dev/null &
PID=$!
echo "$PID" > "$PID_FILE"

i=0
while [ $i -lt 10 ]; do
    if curl -fsS --max-time 1 http://127.0.0.1:8099/status >/dev/null 2>&1; then
        exit 0
    fi
    if ! kill -0 "$PID" 2>/dev/null; then
        break
    fi
    sleep 1
    i=$((i+1))
done

echo "panel failed to start"
exit 1
