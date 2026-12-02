#!/bin/bash
# Nova: let the home helper show the hallway camera (Sentinel on the iMac) on the dashboard.
# The dashboard asks the helper at http://127.0.0.1:8582/sentinel/... and the helper passes it on to the iMac,
# so Sentinel's access token stays on this Mac (never in the page or on GitHub).
# Run on the DASHBOARD Mac (Terminal):
#   curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-helper-sentinel.sh | bash -s -- http://IMAC-IP:8765 TOKEN
set -e
HOMEDIR="${NOVA_HOME_DIR:-$HOME/Library/Application Support/NovaHome}"
F="$HOMEDIR/nova-home.js"
[ -f "$F" ] || { echo "Run this on the dashboard Mac (the Nova home helper isn't here)."; exit 1; }
URL="${1:-}"; TOKEN="${2:-}"
if [ -z "$URL" ] || [ -z "$TOKEN" ]; then
  if [ -f "$HOMEDIR/sentinel.json" ]; then echo "Keeping the saved Sentinel address and token."
  else echo "Usage: ... | bash -s -- http://IMAC-IP:8765 TOKEN"; exit 1; fi
fi
echo "== Nova hallway camera (Sentinel) =="
NODE="$(command -v node || true)"; [ -z "$NODE" ] && for p in /usr/local/bin/node /opt/homebrew/bin/node; do [ -x "$p" ] && NODE="$p"; done
[ -n "$NODE" ] || { echo "Couldn't find node."; exit 1; }
if [ -n "$URL" ] && [ -n "$TOKEN" ]; then
  "$NODE" -e 'const fs=require("fs");let u=process.argv[1].trim().replace(/\/+$/,"");if(!/^https?:\/\//.test(u))u="http://"+u;
    fs.writeFileSync(process.argv[3],JSON.stringify({url:u,token:process.argv[2].trim()}));fs.chmodSync(process.argv[3],0o600)' "$URL" "$TOKEN" "$HOMEDIR/sentinel.json"
fi
cp "$F" "$F.bak-$(date +%s)"
TMP="$(mktemp)"
cat > "$TMP" <<'ROUTES'
    /* ---- NOVA SENTINEL BEGIN: the hallway camera (Sentinel on the iMac), passed through so the page never needs its token ---- */
    if (u.pathname.startsWith('/sentinel/')) {
      let S = global.NOVA_SN;
      if (!S || Date.now() - S.at > 60000) { try { S = JSON.parse(require('fs').readFileSync(__SN_FILE__, 'utf8')); S.at = Date.now(); global.NOVA_SN = S; } catch (e) { S = null; } }
      if (!S || !S.url || !S.token) return send(503, { error: 'Sentinel is not set up on this Mac' });
      const what = u.pathname.slice('/sentinel/'.length);
      const map = { status: '/api/status', motion: '/api/motion', history: '/api/history', snapshot: '/snapshot.jpg', stream: '/stream.mjpg', arm: '/api/arm', camera: '/api/camera/switch' };
      if (!map[what]) return send(404, { error: 'unknown Sentinel route' });
      const target = new URL(map[what], S.url + '/');
      if (what === 'stream') target.searchParams.set('fps', String(Math.min(15, Math.max(1, parseInt(u.searchParams.get('fps'), 10) || 10))));
      const auth = { Authorization: 'Bearer ' + S.token };
      if (what === 'stream' || what === 'snapshot') {
        return new Promise(done => {
          const up = require(target.protocol === 'https:' ? 'https' : 'http').get(target, { headers: auth, timeout: 8000 }, r => {
            up.setTimeout(0);
            __RES__.writeHead(r.statusCode || 502, { 'Content-Type': r.headers['content-type'] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true' });
            r.pipe(__RES__); r.on('end', () => done(true)); r.on('error', () => done(true));
          });
          up.on('timeout', () => up.destroy(new Error('timed out')));
          up.on('error', e => { if (!__RES__.headersSent) { try { send(502, { error: 'camera unreachable: ' + e.message }); } catch (x) {} } else { try { __RES__.end(); } catch (x) {} } done(true); });
          __RES__.on('close', () => { up.destroy(); done(true); });
        });
      }
      /* arm / disarm ("?on=1&minutes=120") and switching cameras ("?kind=desk"): sent on as a POST */
      if (what === 'arm' || what === 'camera') {
        const q = u.searchParams, body = what === 'arm' ? { armed: q.get('on') !== '0', minutes: Math.max(0, Math.min(10080, parseInt(q.get('minutes'), 10) || 0)) } : { kind: q.get('kind') === 'desk' ? 'desk' : 'hallway' };
        try {
          const r = await fetch(target, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000) });
          const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
          return send(r.ok ? 200 : r.status, j);
        } catch (e) { return send(502, { error: 'camera unreachable: ' + e.message }); }
      }
      try {
        const r = await fetch(target, { headers: auth, signal: AbortSignal.timeout(4000) });
        const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
        return send(r.ok ? 200 : r.status, j);
      } catch (e) { return send(502, { error: 'camera unreachable: ' + e.message }); }
    }
    /* ---- NOVA SENTINEL END ---- */
ROUTES
"$NODE" -e '
const fs=require("fs"),f=process.argv[1],file=process.argv[3];let r=fs.readFileSync(process.argv[2],"utf8");let s=fs.readFileSync(f,"utf8");
/* take out an older copy of this block */
const b=s.indexOf("    /* ---- NOVA SENTINEL BEGIN"),e=s.indexOf("    /* ---- NOVA SENTINEL END ---- */");
if(b>=0&&e>b)s=s.slice(0,b)+s.slice(e+"    /* ---- NOVA SENTINEL END ---- */\n".length);
const a="    if (u.pathname === \x27/\x27) return send(200,";const j=s.indexOf(a);
if(j<0){console.error("helper looks different, stopping");process.exit(1)}
/* streaming video needs the raw response object: find what the helper calls it */
let res=null;const head=s.slice(0,j);
let m=head.match(/createServer\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*)?\(\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\)/);
if(m)res=m[2];else{const n=head.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/)||s.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/);
  if(n){const h=n[1],d=s.match(new RegExp("(?:function\\s+"+h+"\\s*\\(|"+h+"\\s*=\\s*(?:async\\s*)?(?:function\\s*)?\\()\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*([A-Za-z_$][\\w$]*)"));if(d)res=d[2]}}
if(!res||!new RegExp("\\b"+res+"\\.(?:writeHead|end|setHeader)\\(").test(s)){console.error("could not find the helper response object, stopping");process.exit(1)}
r=r.split("__RES__").join(res).split("__SN_FILE__").join(JSON.stringify(file));
s=s.slice(0,j)+r+s.slice(j);fs.writeFileSync(f,s)' "$F" "$TMP" "$HOMEDIR/sentinel.json"
rm -f "$TMP"
"$NODE" --check "$F" || { echo "Something went wrong; putting the old helper back."; cp "$(ls -t "$F".bak-* | head -1)" "$F"; exit 1; }
launchctl kickstart -k "gui/$(id -u)/com.nova.home" 2>/dev/null || true
sleep 3
echo "Testing…"
R=$(curl -s --max-time 10 "http://127.0.0.1:8582/sentinel/status")
case "$R" in
  *'"camera"'*) echo "✓ The dashboard can see the hallway camera.";;
  *) echo "The helper answered: $(printf %s "$R" | cut -c1-300)"; echo "(Check the iMac's address and token, and that Sentinel is running.)";;
esac
