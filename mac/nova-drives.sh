#!/bin/bash
# Sends this Mac's external drive sizes to Nova (Home tech page).
# Usage: nova-drives.sh "<machine name exactly as on Home tech>" "<calkey>"
NAME="$1"; KEY="$2"
[ -z "$NAME" ] || [ -z "$KEY" ] && exit 1
RELAY="https://nova-relay.nathanboles28.workers.dev"
J=""
for v in /Volumes/*; do
  [ -d "$v" ] || continue
  [ -L "$v" ] && continue
  line=$(df -k "$v" 2>/dev/null | tail -1) || continue
  dev=$(echo "$line" | awk '{print $1}')
  case "$dev" in /dev/*) ;; *) continue ;; esac
  total=$(echo "$line" | awk '{print $2*1024}')
  free=$(echo "$line" | awk '{print $4*1024}')
  [ "$total" -gt 0 ] 2>/dev/null || continue
  n=$(basename "$v" | sed 's/\\/\\\\/g; s/"/\\"/g')
  J="$J{\"name\":\"$n\",\"free\":$free,\"total\":$total},"
done
[ -z "$J" ] && exit 0
curl -s -m 20 -X POST "$RELAY/stats?key=$KEY" -H 'Content-Type: application/json' \
  -d "{\"name\":\"$NAME\",\"drives\":[${J%,}]}" >/dev/null
