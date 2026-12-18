'use strict';
/* Nova IPTV helper (Dec 17). Runs inside the Nova home helper on the dashboard Mac, under /iptv/.
   Your provider login lives in iptv.json next to this file (made by nova-helper-iptv.sh, mode 600) and is never sent anywhere except your provider.
   The dashboard (a web page) can't play plain-http IPTV streams itself, so this passes them through from the Mac's own internet:
     /iptv/status                 is it set up, how many channels / movies / shows, account expiry
     /iptv/find?q=tsn&t=live      best matching channels (t = live | movie | series | all), adult categories left out
     /iptv/epg?id=123             what's on now and next
     /iptv/series?id=45           seasons + episodes of a show
     /iptv/play?t=live&id=123     how to play it: { fmt: 'hls' | 'ts' | 'mp4', url }
     /iptv/hls/123.m3u8, /iptv/ts/123.ts, /iptv/vod/9.mp4, /iptv/ep/77.mkv, /iptv/seg?u=...   the streams themselves (seeking works)
   Only one live stream is open at a time (most providers allow one or two connections). */
const fs = require('fs'), path = require('path'), { Readable } = require('stream');
const CONF = path.join(__dirname, 'iptv.json');
const UA = 'VLC/3.0.20 LibVLC/3.0.20';
let cfg = null, cfgAt = 0;
const conf = () => { if (!cfg || Date.now() - cfgAt > 4000) { try { cfg = JSON.parse(fs.readFileSync(CONF, 'utf8')); } catch (e) { cfg = null; } cfgAt = Date.now(); } return cfg; };
const G = global.__NOVA_IPTV = global.__NOVA_IPTV || { cache: {}, hosts: new Set(), live: null, ts: new Set() };

const json = (res, code, obj) => { try { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); } catch (e) {} return true; };
const baseUrl = c => String(c.host || '').replace(/\/+$/, '');
const api = (c, action, extra) => `${baseUrl(c)}/player_api.php?username=${encodeURIComponent(c.user)}&password=${encodeURIComponent(c.pass)}${action ? '&action=' + action : ''}${extra || ''}`;
const hostOf = u => { try { return new URL(u).host; } catch (e) { return ''; } };

/* the provider can answer slowly; a list is remembered for an hour */
async function cached(key, ttl, fn) {
  const h = G.cache[key];
  if (h && Date.now() - h.at < ttl) return h.v;
  if (h && h.p) return h.p;
  const p = (async () => { try { const v = await fn(); G.cache[key] = { at: Date.now(), v }; return v; } catch (e) { if (h && h.v) return h.v; throw e; } finally { if (G.cache[key]) delete G.cache[key].p; } })();
  G.cache[key] = Object.assign(G.cache[key] || { at: 0 }, { p });
  return p;
}
const getJson = async (url, ms) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms || 20000), headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('provider said HTTP ' + r.status);
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { throw new Error('provider sent something that is not a list'); }
};

/* ---- names: "CA| TSN 1 HD" -> "tsn 1" ---- */
const NUMW = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
function clean(s) {
  s = String(s || '').replace(/[\u1d00-\u1d22\ua730-\ua7af\u0299\u0262\u029c\u026a\u029f\u0274\u0280\u028f\u01eb]/g, c => ({'ᴀ':'a','ʙ':'b','ᴄ':'c','ᴅ':'d','ᴇ':'e','ꜰ':'f','ɢ':'g','ʜ':'h','ɪ':'i','ᴊ':'j','ᴋ':'k','ʟ':'l','ᴍ':'m','ɴ':'n','ᴏ':'o','ᴘ':'p','ǫ':'q','ʀ':'r','ꜱ':'s','ᴛ':'t','ᴜ':'u','ᴠ':'v','ᴡ':'w','ʏ':'y','ᴢ':'z'}[c] || c)).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  s = s.replace(/^[\s\[\(|]*(?:ca|us|uk|usa|can|gb|ie|au|nz|fr|de|es|it|mx|canada)\s*[\]\)|:\-]+\s*/, '');
  s = s.replace(/\b(?:hd|fhd|uhd|sd|4k|hevc|h265|raw|50fps|60fps|backup|vip|multi)\b/g, ' ');
  s = s.replace(/[^a-z0-9+&]+/g, ' ').replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (m, w) => NUMW[w]);
  s = s.replace(/\b([a-z]+)\s?(\d+)\b/g, '$1 $2');
  return s.replace(/\s+/g, ' ').trim();
}
const ADULT = /\b(adult|xxx|18\+|porn|erotic|sex)\b/i;
async function lists() {
  const c = conf();
  const [cats, live] = await Promise.all([cached('lcat', 3600e3, () => getJson(api(c, 'get_live_categories'))), cached('live', 3600e3, () => getJson(api(c, 'get_live_streams'), 60000))]);
  const cn = {}; (cats || []).forEach(x => { cn[x.category_id] = String(x.category_name || ''); });
  if (!G.live || G.live.src !== live) {
    G.live = { src: live, items: (live || []).filter(x => !ADULT.test(cn[x.category_id] || '') && !ADULT.test(x.name || '')).map(x => ({ id: String(x.stream_id), n: String(x.name || ''), c: clean(x.name), cat: cn[x.category_id] || '', icon: x.stream_icon || '' })) };
  }
  return G.live.items;
}
const REGION = /\b(canada|canadian|ca|usa|us|united states|america)\b/i;
function score(q, it) {
  const c = it.c; if (!c) return 0; let s = 0;
  if (c === q) s = 100;
  else if (c.startsWith(q + ' ') || q.startsWith(c + ' ')) s = 80 - Math.min(20, Math.abs(c.length - q.length));
  else { const qt = q.split(' '), ct = new Set(c.split(' ')); if (qt.every(t => ct.has(t))) s = 60 - Math.min(20, Math.abs(c.length - q.length)); else if (c.includes(q) && q.length >= 4) s = 40; }
  if (!s) return 0;
  if (REGION.test(it.cat) || REGION.test(it.n)) s += 4;
  if (/\b(hd|fhd|1080)/i.test(it.n)) s += 2;
  return s;
}
const FAVF = path.join(__dirname, 'favorites.txt');
/* Your favourites list: a plain file (favorites.txt next to this one) with one channel name per line, or an M3U / playlist export. Names are matched to your provider's channels. */
async function favs() {
  let st, txt; try { st = fs.statSync(FAVF); txt = fs.readFileSync(FAVF, 'utf8'); } catch (e) { return { at: 0, fav: [], missed: [] }; }
  const L = await lists(), byId = new Map(L.map(x => [x.id, x])), out = [], missed = [], seen = new Set();
  const add = x => { if (x && !seen.has(x.id)) { seen.add(x.id); out.push({ id: x.id, name: x.n }); } };
  let pend = '';
  for (let line of txt.split(/\r?\n/)) {
    line = line.trim(); if (!line || /^#EXTM3U/i.test(line)) continue;
    let m;
    if ((m = line.match(/^#EXTINF:[^,]*,(.*)$/i))) { pend = m[1].trim(); continue; }
    if (line[0] === '#') continue;
    if (/^https?:\/\//i.test(line)) { const mm = line.match(/\/live\/[^\/]+\/[^\/]+\/(\d+)\.(?:ts|m3u8)/i) || line.match(/\/(\d+)\.(?:ts|m3u8)(?:\?|$)/i); const it = mm && byId.get(mm[1]); if (it) add(it); else if (pend) { const r = await findLive(pend); if (r[0]) add(byId.get(r[0].id)); else missed.push(pend); } pend = ''; continue; }
    const nm = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim(); if (!nm) continue;
    const r = await findLive(nm); if (r[0]) add(byId.get(r[0].id)); else missed.push(nm); pend = '';
  }
  return { at: st.mtimeMs, fav: out, missed: missed.slice(0, 20) };
}
async function findLive(q) {
  const qq = clean(q); if (!qq) return [];
  const L = await lists();
  const r = L.map(it => ({ it, s: score(qq, it) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8);
  return r.map(x => ({ id: x.it.id, name: x.it.n, cat: x.it.cat, score: x.s, exact: x.s >= 100, strong: x.s >= 80 }));
}
async function vodList(kind) {
  const c = conf();
  const act = kind === 'series' ? 'get_series' : 'get_vod_streams', cact = kind === 'series' ? 'get_series_categories' : 'get_vod_categories';
  const [cats, items] = await Promise.all([cached(kind + 'cat', 3600e3, () => getJson(api(c, cact))), cached(kind, 3600e3, () => getJson(api(c, act), 90000))]);
  const cn = {}; (cats || []).forEach(x => { cn[x.category_id] = String(x.category_name || ''); });
  const key = kind + 'x';
  if (!G[key] || G[key].src !== items) G[key] = { src: items, items: (items || []).filter(x => !ADULT.test(cn[x.category_id] || '') && !ADULT.test(x.name || x.title || '')).map(x => ({ id: String(kind === 'series' ? x.series_id : x.stream_id), n: String(x.name || x.title || ''), c: clean(String(x.name || x.title || '').replace(/\(\d{4}\)\s*$/, '')), year: String(x.year || x.releaseDate || (x.name || '').match(/\((\d{4})\)/)?.[1] || '').slice(0, 4), cat: cn[x.category_id] || '', ext: x.container_extension || 'mp4' })) };
  return G[key].items;
}
async function findVod(q, kind) {
  const qq = clean(q.replace(/\(\d{4}\)/g, '')); if (!qq) return [];
  const L = await vodList(kind);
  return L.map(it => ({ it, s: score(qq, it) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6)
    .map(x => ({ id: x.it.id, name: x.it.n, year: x.it.year, ext: x.it.ext, exact: x.s >= 100 }));
}
const b64 = s => { try { return Buffer.from(String(s || ''), 'base64').toString('utf8'); } catch (e) { return ''; } };
async function epg(id) {
  const c = conf(), j = await cached('epg' + id, 120e3, () => getJson(api(c, 'get_short_epg', '&stream_id=' + encodeURIComponent(id) + '&limit=4'), 12000));
  const now = Date.now() / 1000, rows = ((j && j.epg_listings) || []).map(e => ({ t: b64(e.title) || e.title || '', d: b64(e.description) || '', s: +e.start_timestamp || 0, e: +e.stop_timestamp || 0 })).filter(e => e.t && e.e > now).sort((a, b) => a.s - b.s);
  const cur = rows.find(e => e.s <= now) || null, nxt = rows.find(e => e.s > now) || null;
  return { now: cur, next: nxt };
}
async function seriesInfo(id) {
  const c = conf(), j = await cached('si' + id, 600e3, () => getJson(api(c, 'get_series_info', '&series_id=' + encodeURIComponent(id)), 30000));
  const eps = []; const E = (j && j.episodes) || {};
  Object.keys(E).forEach(sn => (E[sn] || []).forEach(e => eps.push({ id: String(e.id), season: +e.season || +sn || 1, ep: +e.episode_num || 0, title: e.title || '', ext: e.container_extension || 'mp4', dur: +((e.info || {}).duration_secs) || 0, plot: String(((e.info || {}).plot) || '').slice(0, 400) })));
  eps.sort((a, b) => a.season - b.season || a.ep - b.ep);
  const i = (j && j.info) || {};
  return { title: i.name || '', plot: String(i.plot || '').slice(0, 500), year: String(i.releaseDate || '').slice(0, 4), episodes: eps };
}

/* ---- the streams ---- */
function allow(url) { const h = hostOf(url); if (h) G.hosts.add(h); }
const stopLive = () => { for (const a of G.ts) { try { a.abort(); } catch (e) {} } G.ts.clear(); };
async function pipeUp(req, res, url, opt) {
  opt = opt || {};
  const ctl = new AbortController(); if (opt.live) { stopLive(); G.ts.add(ctl); }
  res.on('close', () => { try { ctl.abort(); } catch (e) {} G.ts.delete(ctl); });
  const h = { 'User-Agent': UA }; if (req.headers.range) h.Range = req.headers.range;
  let r;
  try { r = await fetch(url, { signal: ctl.signal, headers: h, redirect: 'follow' }); }
  catch (e) { if (!res.headersSent) json(res, 502, { error: 'provider unreachable: ' + (e.message || e) }); return true; }
  if (r.url) allow(r.url);
  if (!r.ok && r.status !== 206) { if (!res.headersSent) json(res, r.status === 404 ? 404 : 502, { error: 'provider said HTTP ' + r.status }); try { ctl.abort(); } catch (e) {} return true; }
  const ct = r.headers.get('content-type') || '';
  if (opt.rewrite && (/mpegurl/i.test(ct) || /\.m3u8(\?|$)/i.test(r.url || url))) {
    const text = await r.text(), base = r.url || url;
    const abs = u => { try { return new URL(u, base).toString(); } catch (e) { return u; } };
    const prox = u => { const a = abs(u); allow(a); return '/iptv/seg?u=' + Buffer.from(a).toString('base64url'); };
    const out = text.split(/\r?\n/).map(l => { if (!l) return l; if (l[0] === '#') return l.replace(/URI="([^"]+)"/g, (m, u) => 'URI="' + prox(u) + '"'); return prox(l.trim()); }).join('\n');
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' }); res.end(out); return true;
  }
  const H = { 'Content-Type': opt.type || ct || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  for (const k of ['content-length', 'content-range']) { const v = r.headers.get(k); if (v) H[k.replace(/(^|-)./g, m => m.toUpperCase())] = v; }
  res.writeHead(r.status === 206 ? 206 : 200, H);
  if (!r.body) { res.end(); return true; }
  const rs = Readable.fromWeb(r.body);
  rs.on('error', () => { try { res.end(); } catch (e) {} });
  rs.pipe(res);
  return true;
}
const EXT = { mp4: 'video/mp4', mkv: 'video/x-matroska', ts: 'video/mp2t', avi: 'video/x-msvideo' };

async function handle(req, res, u) {
  const p = u.pathname.replace(/^\/iptv\//, ''), c = conf();
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
  if (!c || !c.host || !c.user || !c.pass) return json(res, 503, { error: 'IPTV is not set up on this Mac yet', setup: true });
  const q = u.searchParams;
  try {
    if (p === 'status') {
      const j = await getJson(api(c), 15000), ui = (j && j.user_info) || {};
      const out = { ok: ui.auth === 1 || ui.auth === '1' || ui.status === 'Active', host: hostOf(baseUrl(c)), status: ui.status || '', expires: ui.exp_date ? +ui.exp_date : null, maxConnections: ui.max_connections ? +ui.max_connections : null, activeConnections: ui.active_cons ? +ui.active_cons : null };
      try { out.live = (await lists()).length; } catch (e) { out.liveError = String(e.message || e); }
      return json(res, 200, out);
    }
    if (p === 'favs') return json(res, 200, await favs());
    if (p === 'find') {
      const t = q.get('t') || 'live', s = q.get('q') || '', out = {};
      if (t === 'live' || t === 'all') out.live = await findLive(s);
      if (t === 'movie' || t === 'all') out.movie = await findVod(s, 'movie').catch(e => []);
      if (t === 'series' || t === 'all') out.series = await findVod(s, 'series').catch(e => []);
      return json(res, 200, out);
    }
    if (p === 'epg') return json(res, 200, await epg(String(q.get('id') || '').replace(/\D/g, '')));
    if (p === 'series') return json(res, 200, await seriesInfo(String(q.get('id') || '').replace(/\D/g, '')));
    if (p === 'play') {
      const t = q.get('t') || 'live', id = String(q.get('id') || '').replace(/\D/g, ''), port = (String(req.headers.host || '').split(':')[1]) || '8582', B = 'http://127.0.0.1:' + port + '/iptv/';
      if (!id) return json(res, 400, { error: 'no id' });
      if (t === 'live') {
        /* does this provider give a playlist (.m3u8)? Most do; otherwise the raw stream is used */
        const k = 'fmt' + id; let fmt = G.cache[k] && Date.now() - G.cache[k].at < 6 * 3600e3 ? G.cache[k].v : null;
        if (!fmt) {
          fmt = 'ts';
          try { const r = await fetch(`${baseUrl(c)}/live/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${id}.m3u8`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': UA }, redirect: 'follow' }); const tx = r.ok ? await r.text().catch(() => '') : ''; if (r.ok && /#EXTM3U/.test(tx)) fmt = 'hls'; if (!r.ok && r.body) r.body.cancel().catch(() => {}); } catch (e) {}
          G.cache[k] = { at: Date.now(), v: fmt };
        }
        return json(res, 200, { fmt, url: fmt === 'hls' ? B + 'hls/' + id + '.m3u8' : B + 'ts/' + id + '.ts' });
      }
      const ext = String(q.get('ext') || 'mp4').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'mp4';
      return json(res, 200, { fmt: ext === 'mp4' ? 'mp4' : 'file', url: B + (t === 'series' ? 'ep/' : 'vod/') + id + '.' + ext });
    }
    let m;
    if ((m = p.match(/^hls\/(\d+)\.m3u8$/))) { stopLive(); return pipeUp(req, res, `${baseUrl(c)}/live/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${m[1]}.m3u8`, { rewrite: true }); }
    if ((m = p.match(/^ts\/(\d+)\.ts$/))) return pipeUp(req, res, `${baseUrl(c)}/live/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${m[1]}.ts`, { live: true, type: 'video/mp2t' });
    if ((m = p.match(/^(vod|ep)\/(\d+)\.([a-z0-9]{2,5})$/i))) return pipeUp(req, res, `${baseUrl(c)}/${m[1] === 'vod' ? 'movie' : 'series'}/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${m[2]}.${m[3]}`, { type: EXT[m[3].toLowerCase()] });
    if (p === 'seg') {
      let target = ''; try { target = Buffer.from(String(q.get('u') || ''), 'base64url').toString(); } catch (e) {}
      if (!/^https?:\/\//i.test(target) || !G.hosts.has(hostOf(target))) return json(res, 403, { error: 'not a stream address' });
      return pipeUp(req, res, target, { rewrite: true });
    }
    return json(res, 404, { error: 'unknown IPTV call' });
  } catch (e) { return json(res, 502, { error: String(e && e.message || e).slice(0, 160) }); }
}
G.hosts.clear(); { const c = conf(); if (c && c.host) G.hosts.add(hostOf(baseUrl(c))); }

/* keep this file current: once an hour, fetch the latest from the dashboard's site (only when it parses) and let the helper pick it up */
if (!global.__NOVA_IPTV_UPD) {
  global.__NOVA_IPTV_UPD = true;
  const upd = async () => {
    try {
      const r = await fetch('https://nathanboles28-dev.github.io/dashboard_vertical/nova-iptv.js?t=' + Date.now(), { signal: AbortSignal.timeout(20000) }); if (!r.ok) return;
      const t = await r.text(), cur = fs.readFileSync(__filename, 'utf8');
      if (t && t !== cur && /Nova IPTV helper/.test(t)) { new (require('vm').Script)(t); fs.writeFileSync(__filename + '.tmp', t); fs.renameSync(__filename + '.tmp', __filename); }
    } catch (e) {}
  };
  setTimeout(upd, 60e3).unref(); setInterval(upd, 3600e3).unref();
}
module.exports = { handle, clean, score };
