#!/bin/bash
# Nova: let the home helper show the hallway camera (Sentinel on the iMac) on the dashboard, and lock the whole helper down.
# The dashboard asks the helper at http://127.0.0.1:8582/sentinel/... and the helper passes it on to the iMac,
# so Sentinel's access token stays on this Mac (never in the page or on GitHub).
# Since build 407 the helper also:
#   - only talks to programs on THIS Mac, and only to web pages from the Nova dashboard (never any other website)
#   - needs a secret for every camera call (the dashboard picks it up by itself, once, right after you run this)
#   - gives the stream a one-time ticket instead of putting the secret in the address
#   - takes arm / camera-switch as POST only, and never passes Sentinel's phone-alert channel name back
# Run on the DASHBOARD Mac (Terminal):
#   curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-helper-sentinel.sh | bash -s -- http://IMAC-IP:8765 TOKEN
# Run it again with no address or token to keep your saved ones and just open a new 10-minute pairing window.
set -e
HOMEDIR="${NOVA_HOME_DIR:-$HOME/Library/Application Support/NovaHome}"
F="$HOMEDIR/nova-home.js"
PORT="${NOVA_HELPER_PORT:-8582}"
[ -f "$F" ] || { echo "Run this on the dashboard Mac (the Nova home helper isn't here)."; exit 1; }
URL="${1:-}"; TOKEN="${2:-}"
if [ -z "$URL" ] || [ -z "$TOKEN" ]; then
  if [ -f "$HOMEDIR/sentinel.json" ]; then echo "Keeping the saved Sentinel address and token."
  else echo "Usage: ... | bash -s -- http://IMAC-IP:8765 TOKEN"; exit 1; fi
fi
echo "== Nova hallway camera (Sentinel) + helper lock-down =="
NODE="$(command -v node || true)"; [ -z "$NODE" ] && for p in /usr/local/bin/node /opt/homebrew/bin/node; do [ -x "$p" ] && NODE="$p"; done
[ -n "$NODE" ] || { echo "Couldn't find node."; exit 1; }
SN="$HOMEDIR/sentinel.json"
# saved settings: address + Sentinel's token + this helper's own secret (made once) + a 10-minute pairing window
URL="$URL" TOKEN="$TOKEN" "$NODE" -e '
const fs=require("fs"),c=require("crypto"),f=process.argv[1];let j={};try{j=JSON.parse(fs.readFileSync(f,"utf8"))}catch(e){}
if(process.env.URL&&process.env.TOKEN){let u=process.env.URL.trim().replace(/\/+$/,"");if(!/^https?:\/\//.test(u))u="http://"+u;j.url=u;j.token=process.env.TOKEN.trim()}
if(!j.sk)j.sk=c.randomBytes(24).toString("base64url");
j.pairUntil=Date.now()+(+process.env.NOVA_PAIR_MINUTES||10)*60000;
fs.writeFileSync(f,JSON.stringify(j),{mode:0o600});fs.chmodSync(f,0o600)' "$SN"
cp "$F" "$F.bak-$(date +%s)"
TMPD="$(mktemp -d)"
cat > "$TMPD/guard.js" <<'GUARD'
/* ---- NOVA GUARD BEGIN: protects the whole helper (lights, power, flights, camera) ---- */
(function () {
  if (global.__NOVA_GUARD) return; global.__NOVA_GUARD = true;
  const http = require('http'), fs = require('fs'), crypto = require('crypto');
  const ORIGIN = 'https://nathanboles28-dev.github.io', SNF = __SN_FILE__;
  const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  const TICKETS = global.NOVA_TICKETS = new Map();
  let cache = null, cacheAt = 0;
  const conf = () => { if (!cache || Date.now() - cacheAt > 5000) { try { cache = JSON.parse(fs.readFileSync(SNF, 'utf8')); } catch (e) { cache = {}; } cacheAt = Date.now(); } return cache; };
  const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y); };
  const reply = (res, code, obj) => { try { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); } catch (e) {} return true; };
  /* whatever the helper's own code says, the only web address ever allowed to read an answer is the dashboard's */
  const lock = (res) => {
    const sh = res.setHeader, wh = res.writeHead;
    res.setHeader = function (k, v) { if (/^access-control-allow-origin$/i.test(k)) v = ORIGIN; return sh.call(this, k, v); };
    res.writeHead = function (code, a, b) {
      const h = (a && typeof a === 'object' && !Array.isArray(a)) ? a : (b && typeof b === 'object' && !Array.isArray(b)) ? b : null;
      if (h) for (const k of Object.keys(h)) if (/^access-control-allow-origin$/i.test(k)) h[k] = ORIGIN;
      return wh.apply(this, arguments);
    };
  };
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (ev, req, res) {
    if (ev !== 'request' || !req || !res || !req.socket) return emit.apply(this, arguments);
    const self = this, args = arguments;
    try {
      const sock = req.socket, port = sock.localPort;
      if (!LOOP.has(sock.remoteAddress)) { sock.destroy(); return true; }          /* only this Mac */
      lock(res);
      const H = req.headers, host = String(H.host || '').toLowerCase(), o = H.origin;
      if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port && host !== '[::1]:' + port) return reply(res, 403, { error: 'bad host' });
      if (o !== undefined && o !== ORIGIN) return reply(res, 403, { error: 'origin not allowed' });
      if (o === ORIGIN) { res.setHeader('Access-Control-Allow-Origin', ORIGIN); res.setHeader('Vary', 'Origin'); }
      if (req.method === 'OPTIONS' && o === ORIGIN) {
        const ph = { 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Nova-Sk', 'Access-Control-Max-Age': '600' };
        if (H['access-control-request-private-network']) ph['Access-Control-Allow-Private-Network'] = 'true';
        res.writeHead(204, ph); res.end(); return true;
      }
      let u; try { u = new URL(req.url, 'http://x'); } catch (e) { return reply(res, 400, { error: 'bad url' }); }
      const p = u.pathname, sfs = H['sec-fetch-site'], isSn = p.startsWith('/sentinel/'), what = isSn ? p.slice(10) : '';
      const media = isSn && (what === 'stream' || what === 'snapshot');
      /* a web page can fire a plain GET (image, link, form) with no Origin: refuse, except a camera picture with a valid one-time ticket */
      if (o === undefined && sfs && sfs !== 'none' && sfs !== 'same-origin' && !media) return reply(res, 403, { error: 'not allowed from a web page' });
      if (!isSn) return emit.apply(self, args);
      const C = conf(), sk = C.sk || '', now = Date.now();
      for (const [k, t] of TICKETS) if (t < now) TICKETS.delete(k);
      if (what === 'pair') {                                                              /* one-time hand-over of the secret to the dashboard, only while the installer's pairing window is open */
        if (req.method !== 'POST' || o !== ORIGIN) return reply(res, 403, { error: 'pairing not allowed' });
        if (!sk || !(C.pairUntil > now)) return reply(res, 403, { error: 'pairing closed' });
        C.pairUntil = 0; cache = C; cacheAt = Date.now();
        try { fs.writeFileSync(SNF, JSON.stringify(C), { mode: 0o600 }); fs.chmodSync(SNF, 0o600); } catch (e) {}
        return reply(res, 200, { sk });
      }
      if (!sk) return reply(res, 503, { error: 'Sentinel pairing needed on this Mac' });
      const hasKey = same(H['x-nova-sk'], sk);
      if (media) {
        if (req.method !== 'GET') return reply(res, 405, { error: 'GET only' });
        const tk = u.searchParams.get('tk');
        if (tk && TICKETS.has(tk)) TICKETS.delete(tk);                                    /* single use */
        else if (!hasKey) return reply(res, 401, { error: 'unauthorized' });
        return emit.apply(self, args);
      }
      if (!hasKey) return reply(res, 401, { error: 'unauthorized' });
      if (what === 'ticket') {
        if (req.method !== 'POST') return reply(res, 405, { error: 'POST only' });
        if (TICKETS.size > 40) return reply(res, 429, { error: 'too many' });
        const tk = crypto.randomBytes(24).toString('base64url'); TICKETS.set(tk, now + 45000);
        return reply(res, 200, { tk, ttl: 45 });
      }
      if (what === 'arm' || what === 'camera') {
        if (req.method !== 'POST') return reply(res, 405, { error: 'POST only' });
        let b = ''; req.setEncoding('utf8');
        req.on('data', c => { b += c; if (b.length > 1024) req.destroy(); });
        req.on('end', () => {
          let j; try { j = JSON.parse(b || '{}'); } catch (e) { return reply(res, 400, { error: 'bad json' }); }
          if (what === 'arm') { const m = Number(j.minutes); req.url = '/sentinel/arm?on=' + (j.armed === false ? '0' : '1') + '&minutes=' + (isFinite(m) ? Math.max(0, Math.min(10080, Math.floor(m))) : 0); }
          else req.url = '/sentinel/camera?kind=' + (j.kind === 'desk' ? 'desk' : 'hallway');
          emit.apply(self, args);
        });
        return true;
      }
      if (req.method !== 'GET') return reply(res, 405, { error: 'GET only' });
      return emit.apply(self, args);
    } catch (e) { return reply(res, 500, { error: 'guard error' }); }
  };
})();
/* ---- NOVA GUARD END ---- */
GUARD
cat > "$TMPD/routes.js" <<'ROUTES'
    /* ---- NOVA SENTINEL BEGIN: the hallway camera (Sentinel on the iMac), passed through so the page never needs its token; the guard at the top of this file has already checked the login ---- */
    if (u.pathname.startsWith('/sentinel/')) {
      let S = global.NOVA_SN;
      if (!S || Date.now() - S.at > 60000) { try { S = JSON.parse(require('fs').readFileSync(__SN_FILE__, 'utf8')); S.at = Date.now(); global.NOVA_SN = S; } catch (e) { S = null; } }
      if (!S || !S.url || !S.token) return send(503, { error: 'Sentinel is not set up on this Mac' });
      const strip = o => { if (o && typeof o === 'object') { delete o.ntfy_topic; for (const k in o) strip(o[k]); } return o; };   /* the private phone-alert channel never leaves the iMac */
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
            __RES__.writeHead(r.statusCode || 502, { 'Content-Type': r.headers['content-type'] || 'application/octet-stream', 'Cache-Control': 'no-store' });
            r.pipe(__RES__); r.on('end', () => done(true)); r.on('error', () => done(true));
          });
          up.on('timeout', () => up.destroy(new Error('timed out')));
          up.on('error', e => { if (!__RES__.headersSent) { try { send(502, { error: 'camera unreachable: ' + e.message }); } catch (x) {} } else { try { __RES__.end(); } catch (x) {} } done(true); });
          __RES__.on('close', () => { up.destroy(); done(true); });
        });
      }
      /* arm / disarm and switching cameras: the guard above has already checked the secret and the POST, and turned the body into these two values */
      if (what === 'arm' || what === 'camera') {
        const q = u.searchParams, body = what === 'arm' ? { armed: q.get('on') !== '0', minutes: Math.max(0, Math.min(10080, parseInt(q.get('minutes'), 10) || 0)) } : { kind: q.get('kind') === 'desk' ? 'desk' : 'hallway' };
        try {
          const r = await fetch(target, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000) });
          const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
          return send(r.ok ? 200 : r.status, strip(j));
        } catch (e) { return send(502, { error: 'camera unreachable: ' + e.message }); }
      }
      try {
        const r = await fetch(target, { headers: auth, signal: AbortSignal.timeout(4000) });
        const j = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
        return send(r.ok ? 200 : r.status, strip(j));
      } catch (e) { return send(502, { error: 'camera unreachable: ' + e.message }); }
    }
    /* ---- NOVA SENTINEL END ---- */
ROUTES
cat > "$TMPD/patch.js" <<'PATCH'
const fs=require("fs"),[f,routesF,guardF,snFile]=process.argv.slice(2);
let s=fs.readFileSync(f,"utf8");
if(/^\s*import\s[^;]*from\s/m.test(s)||/^\s*export\s/m.test(s)){console.error("the helper is an ES module; stopping");process.exit(1)}
const cut=(t,b,e)=>{const i=t.indexOf(b),j=t.indexOf(e);if(i>=0&&j>i){let end=j+e.length;if(t[end]==="\n")end++;return t.slice(0,i)+t.slice(end)}return t};
s=cut(s,"    /* ---- NOVA SENTINEL BEGIN","    /* ---- NOVA SENTINEL END ---- */");
s=cut(s,"/* ---- NOVA GUARD BEGIN","/* ---- NOVA GUARD END ---- */");
let r=fs.readFileSync(routesF,"utf8"),g=fs.readFileSync(guardF,"utf8");
const a="    if (u.pathname === \x27/\x27) return send(200,",j=s.indexOf(a);
if(j<0){console.error("helper looks different, stopping");process.exit(1)}
let res=null;const head=s.slice(0,j);
let m=head.match(/createServer\(\s*(?:async\s*)?(?:function\s*[\w$]*\s*)?\(\s*([A-Za-z_$][\w$]*)\s*,\s*([A-Za-z_$][\w$]*)\s*\)/);
if(m)res=m[2];else{const n=head.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/)||s.match(/createServer\(\s*([A-Za-z_$][\w$]*)\s*\)/);
  if(n){const h=n[1],d=s.match(new RegExp("(?:function\\s+"+h+"\\s*\\(|"+h+"\\s*=\\s*(?:async\\s*)?(?:function\\s*)?\\()\\s*([A-Za-z_$][\\w$]*)\\s*,\\s*([A-Za-z_$][\\w$]*)"));if(d)res=d[2]}}
if(!res||!new RegExp("\\b"+res+"\\.(?:writeHead|end|setHeader)\\(").test(s)){console.error("could not find the helper response object, stopping");process.exit(1)}
r=r.split("__RES__").join(res).split("__SN_FILE__").join(JSON.stringify(snFile));
g=g.split("__SN_FILE__").join(JSON.stringify(snFile));
s=s.slice(0,j)+r+s.slice(j);
const top=s.match(/^(#![^\n]*\n)?(\s*(["\x27])use strict\3;?[ \t]*\n)?/);const pos=top?top[0].length:0;
s=s.slice(0,pos)+g+"\n"+s.slice(pos);
fs.writeFileSync(f,s);
PATCH
"$NODE" "$TMPD/patch.js" "$F" "$TMPD/routes.js" "$TMPD/guard.js" "$SN"
rm -rf "$TMPD"
"$NODE" --check "$F" || { echo "Something went wrong; putting the old helper back."; cp "$(ls -t "$F".bak-* | head -1)" "$F"; exit 1; }
if [ -z "$NOVA_NO_RESTART" ]; then launchctl kickstart -k "gui/$(id -u)/com.nova.home" 2>/dev/null || true; sleep 3; fi
echo "Testing…"
HF="$(mktemp)"; chmod 600 "$HF"
"$NODE" -e 'process.stdout.write("X-Nova-Sk: "+JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).sk)' "$SN" > "$HF"
R=$(curl -s --max-time 10 -H "@$HF" "http://127.0.0.1:$PORT/sentinel/status" || true)
R0=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$PORT/sentinel/status" || true)
rm -f "$HF"
[ "$R0" = "401" ] && echo "✓ The camera now refuses calls without the secret." || echo "(Without the secret the helper answered $R0, expected 401.)"
case "$R" in
  *'"camera"'*) echo "✓ The dashboard can see the hallway camera.";;
  *) echo "The helper answered: $(printf %s "$R" | cut -c1-300)"; echo "(Check the iMac's address and token, and that Sentinel is running.)";;
esac
echo "The dashboard pairs itself within about a minute (the pairing window is open for ${NOVA_PAIR_MINUTES:-10} minutes). Nothing to copy or paste."
