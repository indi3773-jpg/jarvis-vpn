#!/bin/sh
# Возврат системного DNS после остановки туннеля.
if [ -f /var/hack/resolv.pre-vless ]; then
    cat /var/hack/resolv.pre-vless > /etc/resolv.conf
fi
