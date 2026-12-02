#!/bin/bash
# Nova: READ-ONLY exposure check for the camera setup. Changes nothing and never prints a token, secret or notification name.
#   On the iMac:        curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-sentinel-check.sh | bash -s -- imac
#   On the dashboard Mac: curl -fsSL https://nathanboles28-dev.github.io/dashboard_vertical/nova-sentinel-check.sh | bash -s -- dash
MODE="${1:-}"; [ "$MODE" = imac ] || [ "$MODE" = dash ] || { echo "Usage: ... | bash -s -- imac    (or: dash)"; exit 1; }
HOMEDIR="${NOVA_HOME_DIR:-$HOME/Library/Application Support/NovaHome}"
SCFG="${SENTINEL_CONFIG:-$HOME/Library/Application Support/Sentinel/config.json}"
SPORT="${NOVA_SENTINEL_PORT:-8765}"; HPORT="${NOVA_HELPER_PORT:-8582}"
have(){ command -v "$1" >/dev/null 2>&1; }
LAN=""; for i in en0 en1 en2; do a="$(ipconfig getifaddr $i 2>/dev/null)"; [ -n "$a" ] && { LAN="$a"; break; }; done
echo "== Nova camera exposure check ($MODE) · $(hostname -s) · macOS $(sw_vers -productVersion 2>/dev/null) · $(date '+%Y-%m-%d %H:%M:%S') =="
echo "   up since: $(uptime | sed 's/,.*user.*//' | cut -c1-70)"
echo

echo "--- A. Network services this Mac is listening on (a '*' means every device on the Wi-Fi can try it)"
if have lsof; then lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR>1{print "   "$1"  "$9}' | sort -u | head -40; else echo "   (lsof not available)"; fi
echo "   Ports answering on this Mac's own Wi-Fi address ${LAN:-?} (what other devices on the Wi-Fi can reach):"
OPEN=""; for p in 22 80 443 3000 5900 8000 8080 8443 8581 8582 8765 8888 51826; do have nc && [ -n "$LAN" ] && nc -z -G 1 "$LAN" $p >/dev/null 2>&1 && OPEN="$OPEN $p"; done
echo "   ${OPEN:-none of the common ones}"
echo

echo "--- B. Tunnels, reverse proxies and remote-access programs"
T="$(ps -axo comm= 2>/dev/null | sed 's#.*/##' | grep -iE '^(cloudflared|ngrok|tailscaled?|zerotier-one|frpc|frps|chisel|localtunnel|bore|caddy|nginx|haproxy|sshd|teamviewer.*|anydesk|rustdesk|ssh-agent)$' | sort -u | tr '\n' ' ')"
echo "   running: ${T:-none found}"
L="$(ls ~/Library/LaunchAgents /Library/LaunchAgents /Library/LaunchDaemons 2>/dev/null | grep -iE 'cloudflare|ngrok|tailscale|zerotier|frp|tunnel|proxy|teamviewer|anydesk|rustdesk|caddy|nginx' | tr '\n' ' ')"
echo "   start-at-login items matching: ${L:-none found}"
if have /usr/libexec/ApplicationFirewall/socketfilterfw; then echo "   macOS firewall: $(/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate 2>/dev/null | sed 's/\.$//') | $(/usr/libexec/ApplicationFirewall/socketfilterfw --getstealthmode 2>/dev/null | sed 's/\.$//')"; fi
echo

echo "--- C. Internet-facing addresses"
echo "   Wi-Fi address: ${LAN:-unknown}"
G6="$(ifconfig 2>/dev/null | awk '/inet6 [23]/{print substr($2,1,9)"…"}' | sort -u | tr '\n' ' ')"
echo "   public (global) IPv6 address on this Mac: ${G6:-none}"
PUB="$(curl -s -m 6 https://api.ipify.org 2>/dev/null)"; echo "   your home's public IPv4 (as the internet sees it): ${PUB:-could not look up}"
echo

matrix(){ # $1 = base URL. Every camera endpoint must refuse a request with no token and with a wrong token.
  base="$1"; bad=0; n=0; noans=0; list=""
  while read -r m p body; do
    [ -z "$m" ] && continue
    args=(-s -o /dev/null -m 4 -w '%{http_code}' -X "$m"); [ -n "$body" ] && args+=(-H 'Content-Type: application/json' -d "$body")
    c1=$(curl "${args[@]}" "$base$p" 2>/dev/null); c2=$(curl "${args[@]}" -H 'Authorization: Bearer not-the-token' "$base$p" 2>/dev/null)
    n=$((n+1)); ok=0
    if [ "$c1" = 000 ] || [ "$c2" = 000 ]; then v="NO ANSWER (could not connect: this proves nothing)"; noans=$((noans+1))
    else { [ "$c1" = 401 ] && [ "$c2" = 401 ]; } && ok=1; { [ "$p" = "/" ] && [ "$c1" = 302 ] && [ "$c2" = 302 ]; } && ok=1
      if [ $ok = 1 ]; then v=refused; else v="<<< NOT REFUSED"; bad=$((bad+1)); list="$list $m:$p($c1/$c2)"; fi; fi
    printf '   %-5s %-24s no token: %s   wrong token: %s   %s\n' "$m" "$p" "$c1" "$c2" "$v"
  done <<'EOF'
GET /
GET /stream.mjpg
GET /mask.mjpg
GET /snapshot.jpg
GET /api/status
GET /api/motion
GET /api/events
GET /api/settings
POST /api/settings []
GET /api/cameras
POST /api/camera/switch {}
POST /api/arm {"armed":false}
GET /api/history
POST /logout
EOF
  if [ $noans -gt 0 ]; then echo "   RESULT: INCONCLUSIVE. $noans of $n endpoints did not answer at all (is Sentinel running, and is this an allowed Mac?). Nothing here counts as secure."
  elif [ $bad = 0 ]; then echo "   RESULT: all $n camera endpoints refused requests without the token."
  else echo "   RESULT: PROBLEM. $bad of $n were NOT refused:$list"; fi
  echo "   (not sent on purpose: the test-alert button and 'clear history', so nothing is notified or deleted)"
  echo "   public pages (expected to answer): /login $(curl -s -o /dev/null -m 4 -w '%{http_code}' "$base/login") · /health $(curl -s -o /dev/null -m 4 -w '%{http_code}' "$base/health")"
}

if [ "$MODE" = imac ]; then
echo "--- D. Sentinel's settings (secrets are measured, never shown)"
if [ -f "$SCFG" ] && have python3; then python3 - "$SCFG" <<'PY'
import json,os,re,sys
p=sys.argv[1];c=json.load(open(p));s=c.get("server",{});a=c.get("alerts",{});tok=s.get("token","");top=a.get("ntfy_topic","")
print("   config file mode:",oct(os.stat(p).st_mode&0o777),"(600 = only you)")
print("   listens on:",s.get("host"),"port",s.get("port"))
print("   allowed devices:",s.get("allowed_networks"))
print("   websites allowed to call it:",s.get("cors_origins") or "none")
print("   access token: %d characters, letters/digits only: %s"%(len(tok),bool(re.fullmatch(r"[A-Za-z0-9_-]+",tok))))
print("   alert server:",a.get("ntfy_server"),"| picture attached to alerts:",a.get("snapshot"),"| armed now:",a.get("armed"))
print("   alert channel name:","not created yet" if not top else "%d characters, %d of them random (starts with 'sentinel-': %s)"%(len(top),len(top)-9,top.startswith("sentinel-")))
lg=os.path.expanduser("~/Library/Logs/Sentinel/server.log")
if os.path.exists(lg):
    t=open(lg,errors="ignore").read()
    print("   server log file mode:",oct(os.stat(lg).st_mode&0o777),"| times the token appears in it:",t.count(tok) if tok else 0,"| times the alert channel name appears:",t.count(top) if top else 0)
PY
else echo "   (config not found at $SCFG, or python3 missing)"; fi
echo "   backups kept: $(ls "$(dirname "$SCFG")" 2>/dev/null | grep -c 'bak-lock') (config.json.bak-lock-…)"
echo "   Sentinel server running since: $(ps -axo lstart=,command= 2>/dev/null | grep -i '[s]entinel' | grep -i python | head -1 | cut -c1-24)"
echo
echo "--- E. Does every camera endpoint need the token? (asked from the iMac itself; the Wi-Fi address check follows)"
matrix "http://127.0.0.1:$SPORT"
[ -n "$LAN" ] && echo "   the iMac's own Wi-Fi address is not on the allowed list, so it should be refused too: /health via $LAN -> $(curl -s -o /dev/null -m 4 -w '%{http_code}' "http://$LAN:$SPORT/health") (expect 403)"
fi

if [ "$MODE" = dash ]; then
F="$HOMEDIR/nova-home.js"; SN="$HOMEDIR/sentinel.json"
echo "--- D. The home helper on this Mac"
if have lsof; then echo "   helper listening on: $(lsof -nP -iTCP:$HPORT -sTCP:LISTEN 2>/dev/null | awk 'NR>1{print $9}' | sort -u | tr '\n' ' ') (want 127.0.0.1:$HPORT only)"; fi
if [ -f "$F" ]; then echo "   lock-down in the helper file: guard x$(grep -c 'NOVA GUARD BEGIN' "$F"), camera routes x$(grep -c 'NOVA SENTINEL BEGIN' "$F") (want 1 and 1) · backups kept: $(ls "$F".bak-* 2>/dev/null | wc -l | tr -d ' ')"; else echo "   helper file not found at $F"; fi
if [ -f "$SN" ] && have node; then node -e '
const fs=require("fs"),f=process.argv[1],j=JSON.parse(fs.readFileSync(f,"utf8")),m=(fs.statSync(f).mode&0o777).toString(8);
console.log("   saved settings file mode: "+m+" (want 600) · fields: "+Object.keys(j).join(", "));
console.log("   helper secret: "+(j.sk||"").length+" characters · pairing window: "+((j.pairUntil||0)>Date.now()?"OPEN (should be closed)":"closed"))' "$SN"; fi
echo
echo "--- E. The helper's own checks (does a fake website get through?)"
H="http://127.0.0.1:$HPORT"; D="https://nathanboles28-dev.github.io"; E="https://evil.example"
echo "   lights list: plain program $(curl -s -o /dev/null -m 4 -w '%{http_code}' $H/devices) (200) · dashboard $(curl -s -o /dev/null -m 4 -w '%{http_code}' -H "Origin: $D" $H/devices) (200) · fake website $(curl -s -o /dev/null -m 4 -w '%{http_code}' -H "Origin: $E" $H/devices) (403)"
echo "   camera status with no secret: $(curl -s -o /dev/null -m 4 -w '%{http_code}' $H/sentinel/status) (401) · snapshot as a web-page image: $(curl -s -o /dev/null -m 4 -w '%{http_code}' -H 'Sec-Fetch-Site: cross-site' -H 'Sec-Fetch-Dest: image' $H/sentinel/snapshot) (401) · asked from a wrong Host name: $(curl -s -o /dev/null -m 4 -w '%{http_code}' -H 'Host: evil.example' $H/devices) (403)"
[ -n "$LAN" ] && echo "   helper reached through this Mac's Wi-Fi address $LAN: $(curl -s -o /dev/null -m 4 -w '%{http_code}' "http://$LAN:$HPORT/devices") (000 = can't connect, which is what we want)"
echo
if [ -f "$SN" ] && have node; then
IMAC="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).url||"")' "$SN")"
echo "--- F. Does every camera endpoint on the iMac need the token? (asked from THIS Mac, which is on the allowed list)"
matrix "$IMAC"
HF="$(mktemp)"; chmod 600 "$HF"; node -e 'process.stdout.write("Authorization: Bearer "+JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).token)' "$SN" > "$HF"
echo "   with the real token from this Mac, status: $(curl -s -o /dev/null -m 4 -w '%{http_code}' -H "@$HF" "$IMAC/api/status") (200 = the allowed Mac works)"; rm -f "$HF"
echo
fi
echo "--- G. Does the router have open doors? (asks the router which ports it has opened to the internet for devices on this network)"
node -e '
const dgram=require("dgram"),http=require("http");
const get=(u,o,b)=>new Promise((res,rej)=>{const x=new URL(u),q=http.request({host:x.hostname,port:x.port,path:x.pathname+x.search,method:b?"POST":"GET",headers:o||{},timeout:4000},r=>{let t="";r.on("data",c=>t+=c);r.on("end",()=>res({s:r.statusCode,t}))});q.on("error",rej);q.on("timeout",()=>q.destroy(new Error("timeout")));if(b)q.write(b);q.end()});
const find=()=>new Promise(res=>{if(process.env.NOVA_IGD_LOCATION)return res([process.env.NOVA_IGD_LOCATION]);const s=dgram.createSocket("udp4"),L=new Set();
 s.on("message",m=>{const x=/^location:\s*(\S+)/im.exec(m.toString());if(x)L.add(x[1])});s.on("error",()=>res([]));
 s.bind(()=>{const q="M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:InternetGatewayDevice:1\r\n\r\n";s.send(q,1900,"239.255.255.250");setTimeout(()=>{s.close();res([...L])},3500)})});
const tag=(t,n)=>{const m=new RegExp("<"+n+">([^<]*)</"+n+">").exec(t);return m?m[1]:""};
(async()=>{const locs=await find();if(!locs.length){console.log("   No router answered the UPnP question. That usually means UPnP is switched off (good), but it is not proof by itself.");return}
 for(const loc of locs){let d;try{d=await get(loc)}catch(e){console.log("   router at "+loc+": could not read ("+e.message+")");continue}
  const base=new URL(loc),sv=/<service>[\s\S]*?<\/service>/g;let svc=null,m;while((m=sv.exec(d.t))){if(/WAN(IP|PPP)Connection/.test(m[0]))svc={type:tag(m[0],"serviceType"),ctl:tag(m[0],"controlURL")}}
  if(!svc){console.log("   router at "+base.host+": answers UPnP but offers no port-opening service (good)");continue}
  const url=new URL(svc.ctl,base).href,soap=(a,body)=>get(url,{"Content-Type":"text/xml","SOAPAction":"\""+svc.type+"#"+a+"\""},"<?xml version=\"1.0\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:"+a+" xmlns:u=\""+svc.type+"\">"+(body||"")+"</u:"+a+"></s:Body></s:Envelope>");
  try{const ip=tag((await soap("GetExternalIPAddress")).t,"NewExternalIPAddress");const cg=/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);
   console.log("   router says its internet-side address is "+(ip||"unknown")+(ip&&cg?"  <- a private/shared address: the internet cannot start connections to you":""))}catch(e){}
  let i=0,rows=[];for(;i<200;i++){let r;try{r=await soap("GetGenericPortMappingEntry","<NewPortMappingIndex>"+i+"</NewPortMappingIndex>")}catch(e){break}if(r.s!==200)break;
   rows.push("   OPEN DOOR: internet port "+tag(r.t,"NewExternalPort")+"/"+tag(r.t,"NewProtocol")+" -> "+tag(r.t,"NewInternalClient")+":"+tag(r.t,"NewInternalPort")+"  ("+(tag(r.t,"NewPortMappingDescription")||"no name")+(tag(r.t,"NewEnabled")==="0"?", disabled":"")+")")}
  console.log(rows.length?rows.join("\n"):"   The router has opened no ports to the internet through UPnP (checked "+i+" entries).")}
})()' 2>&1
echo "   (Manual port forwards, DMZ and firewall rules are not visible to UPnP: those are checked in the oxio app and by the outside test.)"
fi
echo
echo "== end of check · nothing was changed =="
