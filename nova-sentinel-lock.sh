#!/bin/bash
# Nova: on the iMac, let Sentinel talk ONLY to the Macs you name (plus the iMac itself), instead of every device on your Wi-Fi.
# It changes one setting, server.allowed_networks, in Sentinel's config.json, after saving a dated backup next to it.
# Nothing else is touched, and the access token is never printed.
#   Lock:    curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-sentinel-lock.sh | bash -s -- DASHBOARD-MAC-IP MACBOOK-IP
#   Look:    ... | bash -s -- --show
#   Undo:    ... | bash -s -- --restore        (puts the newest backup back)
# Give each Mac a reserved ("static") address in your router first, or a changed address will lock that Mac out.
# Then quit and reopen Sentinel on the iMac so it reads the new list.
set -e
CFG="${SENTINEL_CONFIG:-$HOME/Library/Application Support/Sentinel/config.json}"
[ -f "$CFG" ] || { echo "Can't find Sentinel's config ($CFG). Run this on the iMac, after Sentinel has run once."; exit 1; }
PY="$(command -v python3 || true)"; [ -n "$PY" ] || { echo "Needs python3 (Sentinel uses it too)."; exit 1; }
case "${1:-}" in
  --show) "$PY" - "$CFG" <<'PYEOF'
import json,sys
c=json.load(open(sys.argv[1]));print("allowed_networks:");[print("  ",n) for n in c.get("server",{}).get("allowed_networks",[])]
PYEOF
    exit 0;;
  --restore)
    B="$(ls -t "$CFG".bak-lock-* 2>/dev/null | head -1)"; [ -n "$B" ] || { echo "No backup found."; exit 1; }
    cp -p "$B" "$CFG"; chmod 600 "$CFG"; echo "Restored $B. Quit and reopen Sentinel."; exit 0;;
  "") echo "Usage: bash -s -- DASHBOARD-MAC-IP MACBOOK-IP [more IPs…]   (or --show / --restore)"; exit 1;;
esac
B="$CFG.bak-lock-$(date +%Y%m%d-%H%M%S)"; cp -p "$CFG" "$B"; chmod 600 "$B"
"$PY" - "$CFG" "$@" <<'PYEOF'
import ipaddress,json,os,sys,tempfile
cfg,ips=sys.argv[1],sys.argv[2:]
nets=["127.0.0.1/32","::1/128"]   # the iMac itself
for i in ips:
    try: a=ipaddress.ip_address(i.strip())
    except ValueError: sys.exit(f"'{i}' isn't an IP address; nothing was changed (backup kept).")
    if a.is_unspecified or a.is_multicast or a.is_loopback: sys.exit(f"'{i}' isn't a device address; nothing was changed.")
    if not (a.is_private or a.is_link_local): sys.exit(f"'{i}' isn't a home-network address; nothing was changed.")
    n=f"{a}/{32 if a.version==4 else 128}"
    if n not in nets: nets.append(n)
if len(nets)<3: sys.exit("Give at least one other Mac's IP, or nothing could reach the camera; nothing was changed.")
c=json.load(open(cfg)); c.setdefault("server",{})["allowed_networks"]=nets
fd,tmp=tempfile.mkstemp(dir=os.path.dirname(cfg));os.fchmod(fd,0o600)
with os.fdopen(fd,"w") as f: json.dump(c,f,indent=2)
os.replace(tmp,cfg)
print("Sentinel will now accept only:");[print("  ",n) for n in nets]
PYEOF
echo "Backup: $B"
echo "Now quit and reopen Sentinel on the iMac. To undo: ... | bash -s -- --restore"
