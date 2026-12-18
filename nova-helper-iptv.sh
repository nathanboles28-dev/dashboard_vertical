#!/bin/bash
# Nova: watch your IPTV subscription on the dashboard.
# Run on the DASHBOARD Mac (Terminal), once:
#   curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-helper-iptv.sh | bash
# It asks for your M3U link (what you type is hidden) and keeps it on this Mac only, in a file only you can read.
# The link is never put in the dashboard page, on GitHub, or in any chat.
# Run it again any time to change the link or to repair the helper after an update.
set -e
HOMEDIR="${NOVA_HOME_DIR:-$HOME/Library/Application Support/NovaHome}"
F="$HOMEDIR/nova-home.js"
PORT="${NOVA_HELPER_PORT:-8582}"
BASE="${NOVA_IPTV_BASE:-https://nathanboles28-dev.github.io/dashboard_vertical}"
[ -f "$F" ] || { echo "Run this on the dashboard Mac (the Nova home helper isn't here)."; exit 1; }
NODE="$(command -v node || true)"; [ -z "$NODE" ] && for p in /usr/local/bin/node /opt/homebrew/bin/node; do [ -x "$p" ] && NODE="$p"; done
[ -n "$NODE" ] || { echo "Couldn't find node."; exit 1; }
echo "== Nova IPTV =="
if [ "$1" = "favs" ]; then
  # your favourites: copy your list (channel names, one per line, or an M3U export), then run this line with "favs" on the end
  if [ -n "$NOVA_IPTV_FAVS" ]; then printf '%s\n' "$NOVA_IPTV_FAVS" > "$HOMEDIR/favorites.txt"; else pbpaste > "$HOMEDIR/favorites.txt"; fi
  chmod 600 "$HOMEDIR/favorites.txt"
  echo "Saved your favourites list ($(grep -c . "$HOMEDIR/favorites.txt") lines)."
fi
CONF="$HOMEDIR/iptv.json"
if [ -f "$CONF" ] && [ -z "$NOVA_IPTV_RESET" ]; then
  echo "Keeping your saved IPTV login. (To change it: NOVA_IPTV_RESET=1 before the command.)"
else
  if [ -n "$NOVA_IPTV_M3U" ]; then LINK="$NOVA_IPTV_M3U"
  else
    printf "Paste your M3U link and press Return (it stays hidden): "
    read -rs LINK < /dev/tty; echo
  fi
  LINK="$LINK" "$NODE" -e '
const fs=require("fs");let l=(process.env.LINK||"").trim();
let u;try{u=new URL(l)}catch(e){console.error("That does not look like a link.");process.exit(1)}
const user=u.searchParams.get("username"),pass=u.searchParams.get("password");
if(!user||!pass){console.error("I could not find username and password in that link. It should look like http://host/get.php?username=...&password=...");process.exit(1)}
const o={host:u.protocol+"//"+u.host,user,pass,m3u:l};
fs.writeFileSync(process.argv[1],JSON.stringify(o),{mode:0o600});fs.chmodSync(process.argv[1],0o600);
console.log("Saved login for "+u.host+" (hidden).")' "$CONF"
fi
# helper module: fetched once now; it keeps itself updated hourly afterwards
curl -fsSL "$BASE/nova-iptv.js?$(date +%s)" -o "$HOMEDIR/nova-iptv.new.js"
"$NODE" --check "$HOMEDIR/nova-iptv.new.js" || { echo "The download looks broken; stopping."; rm -f "$HOMEDIR/nova-iptv.new.js"; exit 1; }
mv "$HOMEDIR/nova-iptv.new.js" "$HOMEDIR/nova-iptv.js"
cp "$F" "$F.bak-$(date +%s)"
TMPD="$(mktemp -d)"
cat > "$TMPD/routes.js" <<'ROUTES'
    /* ---- NOVA IPTV BEGIN ---- */
    if (u.pathname.startsWith('/iptv/')) {
      try {
        const __ip = require('path').join(__dirname, 'nova-iptv.js'), __st = require('fs').statSync(__ip);
        if (!global.__NOVA_IPTV || global.__NOVA_IPTV_T !== __st.mtimeMs) { delete require.cache[__ip]; global.__NOVA_IPTV = require(__ip); global.__NOVA_IPTV_T = __st.mtimeMs; }
        Promise.resolve(global.__NOVA_IPTV.handle(req, __RES__, u)).catch(e => { try { if (!__RES__.headersSent) { __RES__.writeHead(500, { 'Content-Type': 'application/json' }); } __RES__.end(JSON.stringify({ error: 'iptv: ' + e.message })); } catch (x) {} });
      } catch (e) { return send(500, { error: 'iptv not available: ' + e.message }); }
      return;
    }
    /* ---- NOVA IPTV END ---- */
ROUTES
cat > "$TMPD/patch.js" <<'PATCH'
const fs=require("fs"),[f,routesF]=process.argv.slice(2);
let s=fs.readFileSync(f,"utf8");
if(/^\s*import\s[^;]*from\s/m.test(s)||/^\s*export\s/m.test(s)){console.error("the helper is an ES module; stopping");process.exit(1)}
const cut=(t,b,e)=>{const i=t.indexOf(b),j=t.indexOf(e);if(i>=0&&j>i){let end=j+e.length;if(t[end]==="\n")end++;return t.slice(0,i)+t.slice(end)}return t};
s=cut(s,"    /* ---- NOVA IPTV BEGIN","    /* ---- NOVA IPTV END ---- */");
let r=fs.readFileSync(routesF,"utf8");
const a="    if (u.pathname === \x27/\x27) return send(200,",j=s.indexOf(a);
if(j<0){console.error("helper looks different, stopping");process.exit(1)}
let res=null;const head=s.slice(0,j);
let m=head.match(/createServer\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*)?\(\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\)/);
if(m)res=m[2];else{const n=head.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/)||s.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/);
  if(n){const h=n[1],d=s.match(new RegExp("(?:function\\s+"+h+"\\s*\\(|"+h+"\\s*=\\s*(?:async\\s*)?(?:function\\s*)?\\()\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*([A-Za-z_$][\\w$]*)"));if(d)res=d[2]}}
if(!res||!new RegExp("\\b"+res+"\\.(?:writeHead|end|setHeader)\\(").test(s)){console.error("could not find the helper response object, stopping");process.exit(1)}
if(!/\breq\b/.test(head)){console.error("could not find the helper request object, stopping");process.exit(1)}
r=r.split("__RES__").join(res);
s=s.slice(0,j)+r+s.slice(j);
fs.writeFileSync(f,s);
PATCH
"$NODE" "$TMPD/patch.js" "$F" "$TMPD/routes.js"
rm -rf "$TMPD"
"$NODE" --check "$F" || { echo "Something went wrong; putting the old helper back."; cp "$(ls -t "$F".bak-* | head -1)" "$F"; exit 1; }
if [ -z "$NOVA_NO_RESTART" ]; then launchctl kickstart -k "gui/$(id -u)/com.nova.home" 2>/dev/null || true; sleep 3; fi
echo "Testing…"
R=$(curl -s --max-time 25 -H "Origin: https://nathanboles28-dev.github.io" "http://127.0.0.1:$PORT/iptv/status" || true)
case "$R" in
  *'"ok":true'*) echo "✓ Your IPTV provider answered. $(printf %s "$R" | "$NODE" -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{try{const j=JSON.parse(t);console.log((j.status||"")+(j.live?", "+j.live+" live channels":"")+(j.maxConnections?", "+j.maxConnections+" screens at once":""))}catch(e){}})')";;
  *) echo "The helper answered: $(printf %s "$R" | cut -c1-300)"; echo "(If it says unauthorized or auth failed, the link may be wrong. Run this again with NOVA_IPTV_RESET=1.)";;
esac
if [ -f "$HOMEDIR/favorites.txt" ]; then
  FR=$(curl -s --max-time 60 -H "Origin: https://nathanboles28-dev.github.io" "http://127.0.0.1:$PORT/iptv/favs" || true)
  printf %s "$FR" | "$NODE" -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{try{const j=JSON.parse(t);console.log("✓ "+j.fav.length+" favourite channels matched: "+j.fav.map(x=>x.name).join(", "));if(j.missed&&j.missed.length)console.log("Could not match: "+j.missed.join(", "))}catch(e){console.log("(Could not read the favourites list yet.)")}})'
fi
echo "Done. Nothing to paste into the dashboard."
