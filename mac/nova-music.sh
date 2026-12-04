#!/bin/bash
# Nova "Now playing" sender (v8: Nova FM). The little "Nova Music" app reads Apple Music every few seconds and hands the
# details to this script, which only sends a message when something changes: a new song, pause/play, or a skip.
# Nothing else from your library ever leaves this Mac.
exec 3>&1
DIR="$(cd "$(dirname "$0")" && pwd)"; . "$DIR/nova-music.env"; SF="$DIR/.np-state"
# the Nova Music app reports back after pressing play: --result "ok Song by Artist" "what you asked" "song" "app log"
if [ "$1" = "--result" ]; then BUS="${NOVA_BUS:-https://nova-bus.nathanboles28.workers.dev}"
  { [ -n "$5" ] && echo "app: $5"; echo "result: $2"; } >> "$DIR/music-debug.log"
  # Apple Music wouldn't start it: queue it for YouTube in Brave (the next check, a few seconds from now, plays it and reports back)
  case "$2" in notplayed*|needaccess*|opened*) if [ "$4" = song ] && { [ -d "/Applications/Brave Browser.app" ] || [ -d "$HOME/Applications/Brave Browser.app" ]; }; then
    echo "result: handing to YouTube" >> "$DIR/music-debug.log"; curl -sf -m 5 -d "yt|$3" "$BUS/bus/${NOVA_TOPIC}-mcmd" >/dev/null 2>&1; exit 0; fi;; esac
  curl -sf -m 5 -d "musicresult ${2}|${3}|${4}" "$BUS/bus/${NOVA_TOPIC}" >/dev/null 2>&1; exit 0; fi
last_key=""; last_pos=0; last_t=0; sent_day=""; sent=0; last_cmd_t=""; last_poll=0; last_hb=0; last_kfix=0; [ -f "$SF" ] && . "$SF"
DEV="${NOVA_DEVICE:-Macbook}"; CAP="${DAILY_CAP:-2000}"; [ "$CAP" -lt 2000 ] 2>/dev/null && CAP=2000
esc(){ printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr -d '\000-\037'; }
num(){ case "$1" in ''|*[!0-9-]*) echo 0;; *) echo "$1";; esac; }
sxm_js(){ osascript - "$1" 2>/dev/null <<'APPLESCRIPT'
on run argv
  set js to item 1 of argv
  set out to ""
  if application "Brave Browser" is not running then return ""
  tell application "Brave Browser"
    repeat with w in windows
      repeat with t in tabs of w
        if (URL of t) contains "siriusxm.com" then
          try
            set out to (execute t javascript js)
          end try
          return out
        end if
      end repeat
    end repeat
  end tell
  return out
end run
APPLESCRIPT
}
# Dec 2: YouTube Music in Safari (there is no desktop app) shows as Now Playing too, the same way SiriusXM in Brave does:
# the page's own media info (song, artist, album, cover, position) is read from the music.youtube.com tab. Needs, once, on this Mac:
# Safari > Develop > Developer Settings > "Allow JavaScript from Apple Events", and "OK" when macOS asks if Nova Music may control Safari.
ytm_js(){ osascript - "$1" 2>/dev/null <<'APPLESCRIPT'
on run argv
  set js to item 1 of argv
  set out to ""
  if application "Safari" is not running then return ""
  tell application "Safari"
    repeat with w in windows
      repeat with t in tabs of w
        set u to ""
        try
          set u to (URL of t) as text
        end try
        if u contains "music.youtube.com" then
          try
            set out to (do JavaScript js in t)
          end try
          return out
        end if
      end repeat
    end repeat
  end tell
  return out
end run
APPLESCRIPT
}
YTM_NP="(()=>{const m=navigator.mediaSession&&navigator.mediaSession.metadata,v=document.querySelector('video');if(!m||!m.title)return '';const u=m.artwork&&m.artwork.length?m.artwork[m.artwork.length-1].src:'',f=x=>isFinite(x)?Math.round(x):0;return [v&&!v.paused?'playing':'paused',m.title,m.artist,m.album,u,f(v&&v.currentTime),f(v&&v.duration)].join(String.fromCharCode(31))})()"
# Dec 4: regular YouTube videos in Safari (youtube.com/watch and /shorts), read the same way as YouTube Music above
ysf_js(){ osascript - "$1" 2>/dev/null <<'APPLESCRIPT'
on run argv
  set js to item 1 of argv
  set out to ""
  if application "Safari" is not running then return ""
  tell application "Safari"
    repeat with w in windows
      repeat with t in tabs of w
        set u to ""
        try
          set u to (URL of t) as text
        end try
        if u contains "youtube.com/watch" or u contains "youtube.com/shorts" then
          try
            set out to (do JavaScript js in t)
          end try
          if out is not "" then return out
        end if
      end repeat
    end repeat
  end tell
  return out
end run
APPLESCRIPT
}
YSF_NP="(()=>{const v=document.querySelector('video');if(!v)return '';const m=navigator.mediaSession&&navigator.mediaSession.metadata,f=x=>isFinite(x)?Math.round(x):0,h=document.querySelector('ytd-channel-name a,#owner #channel-name a,#upload-info #channel-name a'),i=(location.href.match(/[?&]v=([A-Za-z0-9_-]{11})/)||location.href.match(/shorts\\/([A-Za-z0-9_-]{11})/)||[])[1]||'',t=(m&&m.title)||document.title.replace(/^\\([0-9]+\\) /,'').replace(/ - YouTube\$/,'');return [v.paused?'paused':'playing',t,(m&&m.artist)||(h&&h.textContent.trim())||'','','',f(v.currentTime),f(v.duration),i].join(String.fromCharCode(31))})()"
ytm_pause(){ ytm_js "document.querySelectorAll('video,audio').forEach(v=>v.pause());'ok'" >/dev/null; ysf_js "document.querySelectorAll('video').forEach(v=>v.pause());'ok'" >/dev/null; }
# what Apple Music is playing from, shuffle, and (when not shuffling) the next 3 songs in that playlist/album
up_next(){ [ "$src" = youtube ] || [ "$src" = siriusxm ] || [ "$src" = spotify ] && return; osascript <<'APPLESCRIPT' 2>>"$DIR/music-debug.log"
tell application "Music"
  set out to ""
  try
    set p to current playlist
    set out to (name of p)
  on error
    return ""
  end try
  set sh to false
  try
    set sh to shuffle enabled
  end try
  set out to out & tab & (sh as text)
  if not sh then
    try
      set cid to persistent ID of current track
      set n to count of tracks of p
      if n < 4000 then
        set ids to persistent ID of every track of p
        set i to 0
        repeat with k from 1 to n
          if item k of ids is cid then
            set i to k
            exit repeat
          end if
        end repeat
        if i > 0 then
          repeat with k from (i + 1) to (i + 3)
            if k > n then exit repeat
            set t to track k of p
            set out to out & tab & (name of t) & "^" & (artist of t)
          end repeat
        end if
      end if
    end try
  end if
  return out
end tell
APPLESCRIPT
}
up_json(){ u="$(up_next)"; echo "upnext $(date +%T): $(printf %s "$u" | tr '\t' '|' | cut -c1-200)" >> "$DIR/music-debug.log"; [ -z "$u" ] && return; IFS=$'\t' read -r -a U <<< "$u"
  j=",\"from\":\"$(esc "${U[0]}")\",\"shuf\":$([ "${U[1]}" = true ] && echo true || echo false),\"next\":["; sep=""
  for x in "${U[@]:2}"; do j="$j$sep[\"$(esc "${x%%^*}")\",\"$(esc "${x#*^}")\"]"; sep=","; done; printf '%s]' "$j"; }
now=$(date +%s)
IFS=$'\037' read -r st nm ar al yr du ps pid src vid <<EOF2
$1
EOF2
# Dec 1: SiriusXM in Brave shows as Now Playing too (song, artist and cover from the page) while Apple Music isn't playing
art=""
case "$st" in *kPSP*|*kPSF*|*kPSR*|playing) ;; *) if [ "$src" != youtube ] && pgrep -xq "Brave Browser"; then   # started by Nova or by hand
  sx=$(sxm_js "(()=>{const m=navigator.mediaSession&&navigator.mediaSession.metadata,a=[...document.querySelectorAll('audio,video')],on=a.some(x=>!x.paused&&!x.muted);let t=(m&&m.title)||'',ar=(m&&m.artist)||'',al=(m&&m.album)||'',w=m&&m.artwork&&m.artwork.length?m.artwork[m.artwork.length-1].src:'';if(!t)t=document.title.replace(/\\s*[|\\-–]\\s*SiriusXM.*$/i,'').trim();return [a.length?(on?'playing':'paused'):'stopped',t,ar,al,w].join(String.fromCharCode(31))})()")
  if [ -n "$sx" ]; then IFS=$'\037' read -r xs xt xa xl xw <<EOF3
$sx
EOF3
    if [ "$xs" = playing ] || [ "$xs" = paused ]; then st="$xs"; nm="$xt"; ar="$xa"; al="${xl:-$(cat "$DIR/.sxm-on" 2>/dev/null)}"; yr=0; du=0; ps=0; src=siriusxm; vid=""; pid="sxm|$xt|$xa"; art="$xw"; fi
  fi; fi;; esac
# Dec 2: YouTube Music in Safari, when Apple Music isn't playing and SiriusXM isn't playing. It goes out as src "youtube" (so Nova FM
# leaves it alone, no DJ breaks over it) with ytm:1 so the dashboard can call it YouTube Music. A paused tab only counts when
# Apple Music has nothing paused of its own.
ytm=""
case "$st" in *kPSP*|*kPSF*|*kPSR*|playing) ;; *) if [ "$src" != youtube ] && pgrep -xq "Safari"; then
  ym=$(ytm_js "$YTM_NP")
  if [ -n "$ym" ]; then IFS=$'\037' read -r ys yt1 ya yl yw yp yd <<EOF4
$ym
EOF4
    ya="${ya% - Topic}"; pz=0; case "$st" in paused|*kPSp*) pz=1;; esac
    if [ "$ys" = playing ] || { [ "$ys" = paused ] && [ "$src" != siriusxm ] && [ "$pz" = 0 ]; }; then
      st="$ys"; nm="$yt1"; ar="$ya"; al="$yl"; yr=0; du="$yd"; ps="$yp"; src=youtube; ytm=1; vid=""; pid="ytm|$yt1|$ya"; art="$yw"; fi
  fi; fi;; esac
# Dec 4: a regular YouTube video in Safari (Nathan switched from Brave). Same output as YouTube in Brave: src "youtube" with the video id,
# no ytm flag. Only when Apple Music / SiriusXM / YouTube Music aren't already playing; a paused tab only counts when nothing else is paused.
case "$st" in *kPSP*|*kPSF*|*kPSR*|playing) ;; *) if [ "$src" != youtube ] && pgrep -xq "Safari"; then
  yv=$(ysf_js "$YSF_NP")
  if [ -n "$yv" ]; then IFS=$'\037' read -r vs vt va vl vw vp vd vi <<EOF5
$yv
EOF5
    pz=0; case "$st" in paused|*kPSp*) pz=1;; esac
    if [ "$vs" = playing ] || { [ "$vs" = paused ] && [ "$src" != siriusxm ] && [ "$pz" = 0 ]; }; then
      st="$vs"; nm="$vt"; ar="$va"; al=""; yr=0; du="$vd"; ps="$vp"; src=youtube; ytm=""; vid="$vi"; pid="yt|$vi|$vt"; art=""; fi
  fi; fi;; esac
# Dec 3: Spotify (the Mac app). Asked only while Spotify is already open, so Nova never launches it. Playing Spotify wins over
# anything paused; a paused Spotify only shows when nothing else is playing or paused. Goes out as src "spotify" (Nova FM and the
# DJ leave it alone) with Spotify's own cover.
sp=""
case "$st" in *kPSP*|*kPSF*|*kPSR*|playing) ;; *) if { [ "$src" != youtube ] || [ -n "$ytm" ]; } && pgrep -xq Spotify; then
  so=$(osascript 2>/dev/null <<'APPLESCRIPT'
tell application "Spotify"
  set s to player state as string
  if s is "stopped" then return ""
  set t to current track
  set u to ASCII character 31
  return s & u & (name of t) & u & (artist of t) & u & (album of t) & u & (artwork url of t) & u & ((player position) as integer) & u & ((duration of t) div 1000) & u & (id of t)
end tell
APPLESCRIPT
)
  if [ -n "$so" ]; then IFS=$'\037' read -r ss sn sa sl sw sps sd sid <<EOF5
$so
EOF5
    case "$ss" in *kPSP*) ss=playing;; *kPSp*) ss=paused;; esac
    ot=0; case "$st" in paused|*kPSp*) ot=1;; esac
    if [ "$ss" = playing ] || { [ "$ss" = paused ] && [ "$ot" = 0 ]; }; then
      st="$ss"; nm="$sn"; ar="$sa"; al="$sl"; yr=0; du="$sd"; ps="$sps"; src=spotify; sp=1; ytm=""; vid=""; pid="sp|$sid"; art="$sw"; fi
  fi; fi;; esac
if [ "$st" = error ]; then printf '%s  %s\n' "$(date)" "$nm" > "$DIR/nova-music-error.txt"; fi
# older macOS can hand back the raw code instead of the word
case "$st" in *kPSP*|*kPSF*|*kPSR*) st=playing;; *kPSp*) st=paused;; esac
case "$st" in playing|paused) ;; *) st=stopped;; esac
# AppleScript gives decimals (with your Mac's decimal mark): keep whole seconds
du=$(num "${du%%[.,]*}"); ps=$(num "${ps%%[.,]*}"); yr=$(num "$yr")
# YouTube in Brave: tidy the title, and pull the video id out of the address if that's all we got
if [ "$src" = youtube ]; then
  nm=$(printf '%s' "$nm" | sed -E 's/^\([0-9]+\) //; s/ - YouTube$//')
  case "$vid" in *youtube.com*) vid=$(printf '%s' "$vid" | sed -E 's#.*/shorts/([A-Za-z0-9_-]+).*#\1#; s#.*[?&]v=([A-Za-z0-9_-]+).*#\1#');; esac
  case "$vid" in *[!A-Za-z0-9_-]*) vid="";; esac
fi
prev_key="$last_key"; key="$st|$pid|$nm|$ar"; jump=0
if [ "$st" = playing ] && [ "$key" = "$last_key" ] && [ "$src" != siriusxm ]; then
  diff=$((ps - (last_pos + now - last_t))); [ "${diff#-}" -gt 6 ] && jump=1
fi
if [ "$key" != "$last_key" ] || [ "$jump" = 1 ]; then
  # genre for Nova FM's daily stats (only asked once per song)
  gn=""; if [ "$st" != stopped ] && [ -z "$src" ]; then gn=$(osascript -e 'tell application "Music" to get genre of current track' 2>/dev/null | head -1); fi
  if [ "$st" = stopped ]; then body="{\"state\":\"stopped\",\"at\":$now,\"dev\":\"$(esc "$DEV")\"}"
  else body="{\"state\":\"$st\",\"title\":\"$(esc "$nm")\",\"artist\":\"$(esc "$ar")\",\"album\":\"$(esc "$al")\",\"year\":$yr,\"genre\":\"$(esc "$gn")\",\"dur\":$du,\"pos\":$ps,\"at\":$now,\"dev\":\"$(esc "$DEV")\"${src:+,\"src\":\"$(esc "$src")\",\"vid\":\"$(esc "$vid")\"}${ytm:+,\"ytm\":1}${art:+,\"art\":\"$(esc "$art")\"}$( [ "$st" = playing ] && up_json )}"; fi
  d=$(date +%Y-%m-%d); [ "$d" != "$sent_day" ] && { sent_day=$d; sent=0; }
  # nothing to announce when it starts up with nothing playing; daily safety limit for the free channel
  if { [ -n "$last_key" ] || [ "$st" != stopped ]; } && [ "$sent" -lt "$CAP" ]; then
    # your own Cloudflare nova-bus first (no daily limit); the free ntfy.sh channel only if that fails
    BUS="${NOVA_BUS:-https://nova-bus.nathanboles28.workers.dev}"
    if curl -sf -m 8 -d "$body" "$BUS/bus/${NOVA_TOPIC}-music" >/dev/null 2>&1 || curl -sf -m 8 -d "$body" "https://ntfy.sh/${NOVA_TOPIC}-music" >/dev/null 2>&1; then sent=$((sent+1)); fi
  fi
  last_key="$key"
fi
last_pos=$ps; last_t=$now

# ---- commands from Nova: playlists, songs/artists/albums (your library first, then Apple Music), shuffle, pause, next, previous, volume (checked every ~7 s) ----
BUS="${NOVA_BUS:-https://nova-bus.nathanboles28.workers.dev}"
[ -z "$last_cmd_t" ] && last_cmd_t=$now
# Not in your library: find it on Apple Music (Apple's free search), open it in the Music app, and press play.
# Needs Accessibility for the Nova Music app (System Settings > Privacy & Security > Accessibility) the first time.
# Not in your library: find it on Apple Music (Apple's free search) and open it in the Music app.
# macOS won't let scripts press Play for you, so Music is asked to open it; if it doesn't start by itself, it's left ready for one tap.
catalog_play(){ q="$1"; ent="${2:-song}"; f="$DIR/.itunes.json"; LOG="$DIR/music-debug.log"
  # a song that isn't in your library: find it in Apple Music, then hand it to the Nova Music app, which has the
  # Accessibility permission to press play (a plain script can only open the page). The app reports back with --result.
  curl -sf -m 8 -G "https://itunes.apple.com/search" --data-urlencode "term=$q" -d "country=${NOVA_COUNTRY:-CA}" -d "media=music" -d "entity=$ent" -d "limit=5" -o "$f" || { echo "error search failed"; return; }
  key=trackViewUrl; nk=trackName; [ "$ent" = album ] && { key=collectionViewUrl; nk=collectionName; }
  # prefer a result whose title is in what was asked (so "hello adele" doesn't pick a cover)
  pick=0; ql=$(printf '%s' "$q" | tr '[:upper:]' '[:lower:]')
  for i in 0 1 2 3 4; do n=$(plutil -extract "results.$i.$nk" raw -o - "$f" 2>/dev/null) || break; a=$(plutil -extract "results.$i.artistName" raw -o - "$f" 2>/dev/null)
    nl=$(printf '%s' "$n" | tr '[:upper:]' '[:lower:]' | sed -E 's/ *[(\[].*//'); al=$(printf '%s' "$a" | tr '[:upper:]' '[:lower:]')
    case "$ql" in *"$nl"*) case "$ql" in *"$al"*) pick=$i; break;; esac; [ "$pick" = 0 ] && [ -z "${firstn:-}" ] && { pick=$i; firstn=1; };; esac; done; firstn=""
  url=$(plutil -extract "results.$pick.$key" raw -o - "$f" 2>/dev/null); [ -z "$url" ] && { echo "notfound"; return; }
  nm=$(plutil -extract "results.$pick.$nk" raw -o - "$f" 2>/dev/null); ar=$(plutil -extract "results.$pick.artistName" raw -o - "$f" 2>/dev/null)
  tn=$(plutil -extract "results.$pick.trackNumber" raw -o - "$f" 2>/dev/null); [ -z "$tn" ] && tn=1
  echo "---- $(date) | asked: $q | found: $nm by $ar | $url | handing to the Nova Music app" >> "$LOG"
  S=$(printf '\037'); printf 'NOVAPLAY%s%s%s%s%s%s%s%s%s%s%s%s%s%s\n' "$S" "music://${url#https://}" "$S" "$nm" "$S" "$ar" "$S" "$ent" "$S" "$tn" "$S" "$v" "$S" "$k" >&3
  echo "deferred"
}
# ---- Nova FM: a short DJ break from Nova, read in Zoe's voice over the music (ducked), with optional jingles and beds ----
# Put your own sounds in ~/Music/Nova FM/jingles (played at the start) and ~/Music/Nova FM/beds (quiet music under the voice).
# Optional settings in nova-music.env: DJ_VOICE="Zoe (Premium)"  DJ_RATE=160  DJ_VOL=1.0  DJ_BED=0.22  DJ_LOUD=0.33 (how loud her voice is; 0.33 is about as loud as songs)
FMDIR="${NOVA_FM_DIR:-$HOME/Music/Nova FM}"
# on air / speaking / off, to the dashboard: on the main channel and (as a backup) on the now-playing channel, and say in the log how it went
fm_post(){ B="${NOVA_BUS:-https://nova-bus.nathanboles28.workers.dev}"
  c1=$(curl -s -m 8 -o /dev/null -w '%{http_code}' -d "fmstate $1" "$B/bus/${NOVA_TOPIC}" 2>/dev/null)
  j=$(M="$1" perl -MJSON::PP -e 'print JSON::PP->new->encode({fm=>$ENV{M},at=>time})' 2>/dev/null)
  c2=$(curl -s -m 8 -o /dev/null -w '%{http_code}' -d "$j" "$B/bus/${NOVA_TOPIC}-music" 2>/dev/null)
  echo "fm $(date +%T) ${1%% *}: sent main $c1, music $c2 ($(printf %s "$1" | wc -c | tr -d ' ') chars)" >> "$DIR/music-debug.log"; }
fm_pick(){ ls "$1" 2>/dev/null | grep -iE '\.(mp3|m4a|wav|aiff?|caf)$' | awk 'BEGIN{srand()}{a[NR]=$0}END{if(NR)print a[int(rand()*NR)+1]}'; }
# which jingle (prints its full path):
#  sports / weather / news / id breaks: one from that folder
#  everything else: the general ones in jingles/, shuffled like a deck (all of them before any repeats, never the same twice in a row);
#  from midnight to 5 AM the ones in jingles/afterdark are mixed in, about 1 in 3
fm_jpick(){ k="$1"; J=""
  case "$k" in sports|weather|news|id|afterdark) f="$(fm_pick "$FMDIR/jingles/$k")"; [ -n "$f" ] && { echo "$FMDIR/jingles/$k/$f"; return; };; esac
  h=$((10#$(date +%H)))
  if [ "$h" -lt 5 ]; then f="$(fm_pick "$FMDIR/jingles/afterdark")"; [ -n "$f" ] && [ $((RANDOM % 3)) -eq 0 ] && { echo "$FMDIR/jingles/afterdark/$f"; return; }; fi
  G="$FMDIR/jingles"; all="$(ls "$G" 2>/dev/null | grep -iE '\.(mp3|m4a|wav|aiff?|caf)$')"; [ -z "$all" ] && return
  bag="$DIR/.jingle-deck"; last="$(cat "$DIR/.jingle-last" 2>/dev/null)"
  # take the next one from the deck that still exists; a new shuffled deck when it runs out
  while :; do
    if [ ! -s "$bag" ]; then printf '%s\n' "$all" | awk 'BEGIN{srand()}{print rand()"\t"$0}' | sort -n | cut -f2- > "$bag"
      [ "$(head -1 "$bag")" = "$last" ] && [ "$(wc -l < "$bag")" -gt 1 ] && { { tail -n +2 "$bag"; head -1 "$bag"; } > "$bag.t"; mv "$bag.t" "$bag"; }; fi
    f="$(head -1 "$bag")"; tail -n +2 "$bag" > "$bag.t"; mv "$bag.t" "$bag"
    [ -f "$G/$f" ] && break; [ ! -s "$bag" ] && [ -z "$f" ] && return
  done
  printf '%s' "$f" > "$DIR/.jingle-last"; echo "$G/$f"; }
# a jingle on its own between songs (no talking): the music dips, the jingle plays, the music comes back
fm_jingle(){ duckp="${1:-30}"; jkind="${2:-dj}"; L="$DIR/.dj-lock"
  mkdir "$L" 2>/dev/null || return
  # the dashboard can ask for a sports / weather / afterdark / id jingle to match what it shows on screen
  J="$(fm_jpick "$jkind")"; [ -z "$J" ] && { rmdir "$L"; return; }
  r=$(osascript -e 'tell application "Music" to (player state as text) & "|" & (sound volume as text)' 2>/dev/null)
  case "$r" in playing*) ;; *) rmdir "$L"; return;; esac
  v0=$(num "${r#*|}"); [ "$v0" -lt 1 ] 2>/dev/null && v0=50; [ "$duckp" -gt "${DJ_JDUCK:-15}" ] 2>/dev/null && duckp=${DJ_JDUCK:-15}; dv=$(( v0 * duckp / 100 ))
  # never over a song: pause it, play the jingle, then start the song again from the top (or carry on, if it was well into it)
  ppos=$(num "$(osascript -e 'tell application "Music" to player position' 2>/dev/null | cut -d. -f1)")
  echo "jingle $(date +%T): $(basename "$J") (song paused at ${ppos}s)" >> "$DIR/music-debug.log"
  fm_fade "$v0" 0 0.4; osascript -e 'tell application "Music" to pause' >/dev/null 2>&1
  osascript -e "tell application \"Music\" to set sound volume to $v0" >/dev/null 2>&1
  afplay -v "${DJ_JVOL:-1.15}" "$J"; sleep 0.25
  [ "${ppos:-0}" -lt 25 ] 2>/dev/null && osascript -e 'tell application "Music" to set player position to 0' >/dev/null 2>&1
  osascript -e 'tell application "Music" to play' >/dev/null 2>&1; rmdir "$L" 2>/dev/null; }
fm_fade(){ osascript - "$1" "$2" "$3" >/dev/null 2>&1 <<'APPLESCRIPT'
on run argv
  set a to (item 1 of argv) as integer
  set b to (item 2 of argv) as integer
  set s to (item 3 of argv) as real
  set n to 12
  tell application "Music"
    repeat with i from 1 to n
      set sound volume to (a + (b - a) * i / n) as integer
      delay (s / n)
    end repeat
  end tell
end run
APPLESCRIPT
}
fm_air(){ txt="$1"; duckp="${2:-30}"; kind="${3:-dj}"; L="$DIR/.dj-lock"
  # "sports@am_puck": the break's kind, then the show host's Kokoro voice (from the dashboard)
  hostv=""; case "$kind" in *@*) hostv="${kind#*@}"; kind="${kind%%@*}";; esac; [ -z "$kind" ] && kind=dj
  case "$hostv" in *[!a-z_]*) hostv="";; esac
  mkdir -p "$FMDIR/jingles/id" "$FMDIR/jingles/sports" "$FMDIR/jingles/weather" "$FMDIR/jingles/news" "$FMDIR/jingles/afterdark" "$FMDIR/beds" 2>/dev/null
  if ! mkdir "$L" 2>/dev/null; then [ -n "$(find "$L" -maxdepth 0 -mmin +3 2>/dev/null)" ] && rmdir "$L" 2>/dev/null; mkdir "$L" 2>/dev/null || return; fi
  # her voice: Kokoro (the AI voice, if nova-fm-kokoro-setup.sh was run on this Mac), otherwise Zoe. Rendered to a file first, so there's no pause once the music is down
  AF="$DIR/.dj.aiff"; eng=say; rm -f "$DIR/.dj.wav"
  if [ "${DJ_ENGINE:-kokoro}" = kokoro ] && curl -s -m 2 http://127.0.0.1:8583/ 2>/dev/null | grep -q nova-voice; then
    body=$(TXT="$txt" OUT="$DIR/.dj.wav" SP="${DJ_SPEED:-0.95}" KV="${hostv:-${DJ_KOKORO:-af_heart}}" perl -MJSON::PP -e 'print JSON::PP->new->encode({text=>$ENV{TXT},out=>$ENV{OUT},speed=>$ENV{SP}+0,voice=>$ENV{KV}})' 2>/dev/null)
    rr=$(curl -s -m 90 --data-binary "$body" http://127.0.0.1:8583/render 2>/dev/null)
    case "$rr" in *'"ok": true'*) [ -s "$DIR/.dj.wav" ] && { AF="$DIR/.dj.wav"; eng=kokoro
        KP="$HOME/Library/Application Support/NovaVoice/venv/bin/python"; [ -x "$KP" ] && "$KP" -c 'import sys,os,soundfile as sf,numpy as np
a,r=sf.read(sys.argv[1])
if len(a):
  t=float(os.environ.get("DJ_LOUD","0.33"))
  v=np.abs(a)>0.02*float(np.max(np.abs(a)))
  rms=float(np.sqrt(np.mean(np.square(a[v])))) if v.any() else 0
  if rms>0.001:
    g=max(1.0,min(10.0,t/rms))
    sf.write(sys.argv[1],0.97*np.tanh(a*g),r)' "$AF" 2>>"$DIR/music-debug.log"; };; *) echo "dj kokoro failed $(date +%T): $(printf %s "$rr" | cut -c1-120)" >> "$DIR/music-debug.log";; esac
  fi
  if [ "$eng" = say ]; then
    V="${DJ_VOICE:-Zoe (Premium)}"; say -v '?' 2>/dev/null | grep -qF "$V" || V="Samantha"
    # read the words into a file first, so there's no pause once the music is down
    # a speaker's pauses: a beat between sentences and a breath at commas (Apple voices otherwise read it in one flat run)
    ptxt=$(printf '%s' "$txt" | perl -CSD -Mutf8 -pe 's/([.!?])["”\x27]?\s+(?=[A-Z0-9"“])/$1 [[slnc 300]] /g; s/([,;:])\s+/$1 [[slnc 120]] /g; s/\s+[—–-]\s+/ [[slnc 160]] /g' 2>/dev/null); [ -z "$ptxt" ] && ptxt="$txt"
    say -v "$V" -r "${DJ_RATE:-160}" -o "$DIR/.dj.aiff" "$ptxt" 2>/dev/null || { rmdir "$L"; return; }
  fi
  playing=0; v0=50; r=""
  # read Music's state + volume. On a "welcome back" the song is often still starting, so wait up to ~5s for it to be playing
  for _ in 1 2 3 4 5 6 7; do r=$(osascript -e 'tell application "Music" to (player state as text) & "|" & (sound volume as text)' 2>/dev/null)
    case "$r" in playing*) break;; esac; sleep 0.7; done
  # duck whenever Music answered at all: if it's paused/starting, lowering the volume now still keeps the song under her voice when it kicks in
  case "$r" in *\|*) playing=1; v0=$(num "${r#*|}");; esac
  [ "$v0" -lt 1 ] 2>/dev/null && v0=50
  dv=$(( v0 * duckp / 100 ))
  echo "dj air $(date +%T) [$eng]: music='$r' duck $v0 -> $dv" >> "$DIR/music-debug.log"
  # "on" carries the words she's about to say, so the dashboard's captions always have them
  fm_post "on $(printf '%s' "$txt" | base64 | tr -d '\n')"
  # a jingle for this kind of break (jingles/sports, weather, news, id) or any general one in jingles/
  J="$(fm_jpick "$kind")"; jp=""
  # DJ_MODE=pause (default): like a real station between songs. The song pauses, she talks over nothing (or a quiet bed),
  # then the song starts again from the top, so no part of it is talked over. DJ_MODE=duck: the old way, talking over the song turned down.
  pmode="${DJ_MODE:-pause}"; ppos=0
  if [ "$playing" = 1 ] && [ "$pmode" = pause ]; then
    fm_fade "$v0" 0 0.5
    ppos=$(num "$(osascript -e 'tell application "Music" to player position' 2>/dev/null | cut -d. -f1)")
    osascript -e 'tell application "Music" to pause' >/dev/null 2>&1
    osascript -e "tell application \"Music\" to set sound volume to $v0" >/dev/null 2>&1
    echo "dj air: paused the song at ${ppos}s" >> "$DIR/music-debug.log"
  elif [ "$playing" = 1 ]; then fm_fade "$v0" "$dv" 0.7
    # make sure it actually went down (Music sometimes ignores the fade right as a song starts)
    cv=$(num "$(osascript -e 'tell application "Music" to sound volume' 2>/dev/null)")
    [ "$cv" -gt $(( dv + 3 )) ] 2>/dev/null && { osascript -e "tell application \"Music\" to set sound volume to $dv" >/dev/null 2>&1; echo "dj air: fade missed ($cv), forced $dv" >> "$DIR/music-debug.log"; }; fi
  # the jingle plays once the music is already down, and louder than before (DJ_JVOL, 1.0 = file's own level)
  [ -n "$J" ] && { echo "dj jingle: $(basename "$J")" >> "$DIR/music-debug.log"; afplay -v "${DJ_JVOL:-1.15}" "$J"; }
  B="$(fm_pick "$FMDIR/beds")"; bp=""
  [ -n "$B" ] && { afplay -v "${DJ_BED:-0.22}" "$FMDIR/beds/$B" & bp=$!; }
  # tell the dashboard the exact moment she starts talking and how long the clip is, so the captions follow her voice
  dur=$(afinfo "$AF" 2>/dev/null | awk '/estimated duration/{print $3; exit}')
  ms=$(perl -MTime::HiRes=time -e 'printf "%.0f", time*1000' 2>/dev/null)
  fm_post "speak ${dur:-0} ${ms:-0}" &
  afplay -v "${DJ_VOL:-1.0}" "$AF"
  [ -n "$bp" ] && kill "$bp" 2>/dev/null
  if [ "$playing" = 1 ] && [ "$pmode" = pause ]; then
    sleep 0.25
    # back to the very start if it had only just begun (a break at a song change), otherwise carry on where it was
    [ "${ppos:-0}" -lt 25 ] 2>/dev/null && osascript -e 'tell application "Music" to set player position to 0' >/dev/null 2>&1
    osascript -e 'tell application "Music" to play' >/dev/null 2>&1
  elif [ "$playing" = 1 ]; then sleep 0.3; fm_fade "$dv" "$v0" 2.2; fi
  fm_post off; rm -f "$DIR/.dj.aiff" "$DIR/.dj.wav"; rmdir "$L" 2>/dev/null; }
# start a break in the background so the now-playing checks keep running
fm_go(){ ( fm_air "$1" "$2" "$3" ) </dev/null >/dev/null 2>&1 3>&- & }
# YouTube in Brave (ad-blocked): the backup when Apple Music can't start a song. Searches for the official audio so it's
# the studio track, not the video. Brave already lets this app run JavaScript in it (that's how YouTube shows as Now Playing).
brave_js(){ osascript - "$1" 2>/dev/null <<'APPLESCRIPT'
on run argv
  set js to item 1 of argv
  set out to ""
  if application "Brave Browser" is not running then return ""
  tell application "Brave Browser"
    repeat with w in windows
      repeat with t in tabs of w
        if (URL of t) contains "youtube.com/watch" then
          try
            set out to (execute t javascript js)
          end try
        end if
      end repeat
    end repeat
  end tell
  return out
end run
APPLESCRIPT
}
# Dec 1: SiriusXM gets its own Brave window, full size while it finds the channel, then shrinks to a small player in the
# bottom-right corner. SXM_MINI="460x320" sets the size (SXM_MINI=off keeps it full size). Other Brave tabs aren't touched.
SXM_MINI="${SXM_MINI:-460x320}"
# screen size without asking Finder (that needs a permission prompt, and the prompt froze everything)
sxm_scr(){ osascript -l JavaScript -e 'ObjC.import("AppKit");var f=$.NSScreen.mainScreen.visibleFrame;Math.round(f.size.width)+" "+Math.round($.NSScreen.mainScreen.frame.size.height)' 2>/dev/null || echo "1512 982"; }
# a window of its own: Brave makes an empty window (that part works), then the same `open` that works by hand puts SiriusXM in
# it (it lands in the front window), then the empty tab is closed
sxm_win(){ if [ "$1" = own ]; then local o; o=$(sxm_win_as own)
    if [ "$o" = new ]; then open -a "Brave Browser" "$SXM_ALL" >/dev/null 2>&1; sleep 2
      osascript -e 'tell application "Brave Browser"' -e 'repeat with w in windows' -e 'repeat with t in (tabs of w)' -e 'if (URL of t) contains "newtab" then close t' -e 'end repeat' -e 'end repeat' -e 'end tell' >/dev/null 2>&1; fi
    echo "$o"; return; fi; sxm_win_as "$1"; }
# the window sizes are worked out here in bash; Brave only gets four numbers (the text maths inside Brave's AppleScript failed silently)
sxm_win_as(){ read -r SW SH <<< "$(sxm_scr)"; SW=$(num "${SW:-1512}"); SH=$(num "${SH:-982}"); [ "$SW" -gt 0 ] || SW=1512; [ "$SH" -gt 0 ] || SH=982
  m="$1"; [ "$SXM_MINI" = off ] && [ "$m" = mini ] && m=big
  MW=$(num "${SXM_MINI%x*}"); MH=$(num "${SXM_MINI#*x}"); [ "$MW" -gt 0 ] || MW=460; [ "$MH" -gt 0 ] || MH=320
  if [ "$m" = mini ]; then B="$((SW-MW-16)) $((SH-MH-16)) $((SW-16)) $((SH-16))"; else B="80 60 1280 $((SH-60))"; fi
  osascript - "$m" $B 2>/dev/null <<'APPLESCRIPT'
on run argv
  set mode to item 1 of argv
  set b1 to (item 2 of argv) as integer
  set b2 to (item 3 of argv) as integer
  set b3 to (item 4 of argv) as integer
  set b4 to (item 5 of argv) as integer
  tell application "Brave Browser"
    set w0 to missing value
    repeat with w in windows
      repeat with t in tabs of w
        if (URL of t) contains "siriusxm.com" then
          set w0 to w
          exit repeat
        end if
      end repeat
      if w0 is not missing value then exit repeat
    end repeat
    if mode is "own" then
      -- SiriusXM shares a window with other tabs (or isn't open): give it a window of its own
      if w0 is not missing value then
        if (count of tabs of w0) is 1 then return "ok"
        repeat with t in tabs of w0
          if (URL of t) contains "siriusxm.com" then
            close t
            exit repeat
          end if
        end repeat
      end if
      if (count of windows) > 0 then make new window
      return "new"
    end if
    if w0 is missing value then return ""
    set wid to id of w0
    set bounds of (window id wid) to {b1, b2, b3, b4}
    return "ok"
  end tell
end run
APPLESCRIPT
}
# SiriusXM in Brave (signed in once): "sxm|56" plays channel 56, "sxm|stop" stops it
SXM_ALL="https://www.siriusxm.com/player/curated-grouping/all-channels/403ab6a5-d3c9-4c2a-a722-a94a6a5fd056/3JoBfOCIwo6FmTpzM1S2H7/all"
sxm_play(){ n="$1"; LOG="$DIR/music-debug.log"
  case "$n" in stop) sxm_js "document.querySelectorAll('audio,video').forEach(m=>m.pause());'ok'" >/dev/null; rm -f "$DIR/.sxm-on"; echo "ok stopped"; return;; esac
  nm=""; case "$n" in @*) nm=$(printf '%s' "${n#@}" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9 &-');; ''|*[!0-9]*) echo "notfound"; return;; esac
  [ -d "/Applications/Brave Browser.app" ] || [ -d "$HOME/Applications/Brave Browser.app" ] || { echo "notfound"; return; }
  osascript -e 'tell application "Music" to pause' >/dev/null 2>&1
  brave_js "document.querySelectorAll('video').forEach(v=>v.pause())" >/dev/null
  h=$(sxm_js "location.href")
  if [ -z "$h" ]; then   # not open: the same plain `open` YouTube uses (that one always works), then wait for the tab
    open -a "Brave Browser" "$SXM_ALL" >/dev/null 2>&1
    for i in $(seq 1 30); do sleep 0.5; h=$(sxm_js "location.href"); [ -n "$h" ] && break; done
    echo "---- $(date) | siriusxm: opened in Brave -> ${h:-no SiriusXM tab yet} | Brave tabs: $(osascript -e 'tell application "Brave Browser" to get URL of tabs of windows' 2>&1 | cut -c1-200)" >> "$LOG"; sleep 3
  else w=$(sxm_win own); [ "$w" = new ] && sleep 4; sxm_win big >/dev/null; h=$(sxm_js "location.href")
    case "$h" in *all-channels*) ;; *) sxm_js "location.href='$SXM_ALL';'ok'" >/dev/null; sleep 4;; esac; fi
  nn="$n"; [ -n "$nm" ] && nn=0
  r=""; for i in $(seq 1 120); do
    r=$(sxm_js "(()=>{if(/welcome|login|sign-?in/.test(location.href))return 'L';const L=[...document.querySelectorAll('[data-qa=browse-set-list-item]')];if(!L.length)return 'W';const NM='$nm';if(NM){const z=x=>String(x||'').toLowerCase().replace(/[^a-z0-9& '-]/g,'').replace(/\\s+/g,' ').trim();for(const li of L){const b=li.querySelector('[data-qa=epg-item-play]'),tx=z(li.textContent+' '+[...li.querySelectorAll('img[alt]')].map(i=>i.alt).join(' '));if(b&&tx.includes(NM)){b.click();return 'P|'+(b.textContent.trim()||NM)}}const s=document.scrollingElement;if(s.scrollTop+s.clientHeight>=s.scrollHeight-4)return 'N';s.scrollTop+=600;return 'S'}for(const li of L){const l=li.querySelector('[data-qa=epg-item-label]'),b=li.querySelector('[data-qa=epg-item-play]');if(l&&b&&l.textContent.trim()==='$nn'){b.click();return 'P|'+b.textContent.trim()}}const s=document.scrollingElement;if(s.scrollTop+s.clientHeight>=s.scrollHeight-4)return 'N';const nums=L.map(li=>+(li.querySelector('[data-qa=epg-item-label]')||{}).textContent).filter(x=>x>0);const mx=Math.max(...nums,0);s.scrollTop+=(nums.length&&mx>$nn&&Math.min(...nums)>$nn)?-600:600;return 'S'})()")
    # "N" (bottom of the list) only counts once the list has stopped growing: a freshly opened page is still loading
    case "$r" in P\|*|L) break;; N) nb=$((${nb:-0}+1)); [ "$nb" -ge 12 ] && break; sleep 0.5;; *) nb=0;; esac; sleep 0.25; done; nb=0
  echo "---- $(date) | siriusxm: channel $n -> ${r:-no answer from Brave}" >> "$LOG"
  [ -z "$r" ] && { h=$(sxm_js "location.href"); case "$h" in *siriusxm.com*player*) ;; *siriusxm.com*) r=L;; esac; }
  case "$r" in P\|*) sleep 3; sxm_js "document.querySelectorAll('audio,video').forEach(m=>{m.muted=false;if(m.paused)m.play()});'ok'" >/dev/null; sxm_win mini >/dev/null; printf '%s' "${r#P|}" > "$DIR/.sxm-on"; echo "ok ${r#P|} on SiriusXM";; L) echo "needaccess SiriusXM";; *) echo "notfound channel ${n#@}";; esac
}
yt_play(){ q="$1"; LOG="$DIR/music-debug.log"
  [ -d "/Applications/Brave Browser.app" ] || [ -d "$HOME/Applications/Brave Browser.app" ] || { echo "notfound"; return; }
  id=$(curl -sf -m 10 -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36" -H "Accept-Language: en-CA,en" -G "https://www.youtube.com/results" --data-urlencode "search_query=$q official audio" | grep -o '"videoId":"[A-Za-z0-9_-]\{11\}"' | head -1 | cut -d'"' -f4)
  [ -z "$id" ] && { echo "---- $(date) | youtube: nothing for $q" >> "$LOG"; echo "notfound"; return; }
  osascript -e 'tell application "Music" to pause' >/dev/null 2>&1
  brave_js "document.querySelectorAll('video').forEach(v=>v.pause())" >/dev/null
  open -a "Brave Browser" "https://www.youtube.com/watch?v=$id" >/dev/null 2>&1 || { echo "error Brave wouldn't open"; return; }
  t=""; for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 1
    t=$(brave_js "(()=>{if(!location.href.includes('$id'))return '';const v=document.querySelector('video');if(!v)return '';v.muted=false;if(v.paused)v.play();try{const t=document.querySelector('.ytp-autonav-toggle-button[aria-checked=true]');if(t)t.click()}catch(e){}if(!v._novaEnd){v._novaEnd=1;v.loop=false;v.addEventListener('timeupdate',()=>{if(v.duration&&v.currentTime>v.duration-1.2&&!v.paused){v.pause()}});v.addEventListener('ended',()=>v.pause())}return (v.paused?'':'P|')+document.title.replace(/ - YouTube\$/,'')})()")
    case "$t" in P\|*) break;; esac; done
  echo "---- $(date) | youtube: $q -> $id | ${t:-no answer from Brave}" >> "$LOG"
  # "Reba McEntire - I'm a Survivor (Lyrics)" -> "I'm a Survivor by Reba McEntire"
  nm=$(printf '%s' "${t#P|}" | sed -E 's/^\([0-9]+\) //; s/ *[(][^)]*([Oo]fficial|[Ll]yric|[Aa]udio|[Vv]isuali[sz]er|[Vv]ideo|HD|4K|[Rr]emaster)[^)]*[)]//g; s/ *\[[^]]*([Oo]fficial|[Ll]yric|[Aa]udio|[Vv]isuali[sz]er|[Vv]ideo|HD|4K|[Rr]emaster)[^]]*\]//g; s/ *[|].*$//; s/ +$//')
  nm=$(printf '%s' "$nm" | sed 's/ – / - /; s/ — / - /'); case "$nm" in *" - "*) nm="${nm#* - } by ${nm%% - *}";; esac
  [ -z "$nm" ] && nm="$q"
  echo "ok $nm on YouTube"
}
music_cmd(){ k="${1%%|*}"; v="${1#*|}"; r=""
  # something new is starting: YouTube Music in Safari (if that's what's on) steps aside, the same way Apple Music does for YouTube
  case "$k" in playlist|song|album|artist|shuffle|yt|sxm) ytm_pause; [ "$sp" = 1 ] && osascript -e 'tell application "Spotify" to pause' >/dev/null 2>&1;; esac
  case "$k" in
    playlist) r=$(osascript - "$v" 2>&1 <<'APPLESCRIPT'
on run argv
  set q to item 1 of argv
  tell application "Music"
    set ps to (every user playlist whose name is q)
    if ps is {} then set ps to (every user playlist whose name contains q)
    if ps is {} then return "notfound " & q
    try
      set shuffle enabled to true
    end try
    play item 1 of ps
    return "ok " & (name of item 1 of ps)
  end tell
end run
APPLESCRIPT
); case "$r" in ok*|notfound*) ;; *) r="error $r";; esac;;
    song|album|artist|shuffle)
      if [ "$k" = shuffle ] && [ "$v" = "*" ]; then
        osascript -e 'tell application "Music"' -e 'set shuffle enabled to true' -e 'play library playlist 1' -e 'end tell' >/dev/null 2>&1; r="ok your library"
      else
        q2=$(printf '%s' "$v" | sed -E 's/ by / /g; s/[[:space:]]+/ /g')
        r=$(osascript - "$q2" "$k" 2>&1 <<'APPLESCRIPT'
on run argv
  set q to item 1 of argv
  set mode to item 2 of argv
  tell application "Music"
    set L to library playlist 1
    set res to (search L for q)
    if res is {} then return "notfound"
    if mode is "album" then
      set an to album of item 1 of res
      return my playSet((every track of L whose album is an), false, an)
    end if
    if mode is "song" then
      repeat with t in res
        if (name of t) is q then
          play t
          return "ok " & (name of t) & " by " & (artist of t)
        end if
      end repeat
    end if
    repeat with t in res
      if (artist of t) is q then
        set ar to artist of t
        return my playSet((every track of L whose artist is ar), true, ar)
      end if
    end repeat
    if mode is "song" then
      set t to item 1 of res
      play t
      return "ok " & (name of t) & " by " & (artist of t)
    end if
    set ar to artist of item 1 of res
    return my playSet((every track of L whose artist is ar), true, ar)
  end tell
end run
on playSet(ts, shuf, label)
  tell application "Music"
    set n to count of ts
    if n is 0 then return "notfound"
    if n > 150 then set n to 150
    if not (exists user playlist "Nova Queue") then make new user playlist with properties {name:"Nova Queue"}
    set P to user playlist "Nova Queue"
    delete every track of P
    repeat with i from 1 to n
      duplicate (item i of ts) to P
    end repeat
    set shuffle enabled to shuf
    play P
    return "ok " & label
  end tell
end playSet
APPLESCRIPT
)
        # not in the library: a song goes straight to YouTube in Brave (seconds, every time); Apple Music's catalog only
        # for albums, or a song when there's no Brave (set NOVA_CATALOG_FIRST=1 in nova-music.env to try Apple Music first)
        have_brave(){ [ -d "/Applications/Brave Browser.app" ] || [ -d "$HOME/Applications/Brave Browser.app" ]; }
        case "$r" in ok*) ;; *) if [ "$k" = song ] && have_brave && [ "${NOVA_CATALOG_FIRST:-0}" != 1 ]; then r=$(yt_play "$q2")
          elif [ "$k" = album ]; then r=$(catalog_play "$q2" album); else r=$(catalog_play "$q2" song); fi;; esac
        case "$r" in notfound*|error*) [ "$k" = song ] && have_brave && r=$(yt_play "$q2");; esac
        case "$r" in ok*|notfound*|notplayed*|needaccess*|opened*|deferred) ;; *) r="error $(printf '%s' "$r" | tr -d '|' | tr '\n' ' ' | cut -c1-120)";; esac
      fi;;
    yt)       r=$(yt_play "$v"); k=song;;
    spuri)    # Dec 3: "spuri|song|spotify:track:ID|Up Up & Away by Kid Cudi": the dashboard found it on Spotify, play exactly that.
              # If Spotify won't start it, fall back to the old way (library, then YouTube) so a request never just dies.
              sk="${v%%|*}"; rest="${v#*|}"; su="${rest%%|*}"; lb="${rest#*|}"; v="$lb"; k="$sk"
              case "$su" in spotify:track:*|spotify:artist:*|spotify:album:*) ;; *) su="";; esac
              if [ -n "$su" ] && { [ -d "/Applications/Spotify.app" ] || [ -d "$HOME/Applications/Spotify.app" ]; }; then
                osascript -e 'tell application "Music" to pause' >/dev/null 2>&1; pgrep -xq "Brave Browser" && brave_js "document.querySelectorAll('video').forEach(v=>v.pause())" >/dev/null; ytm_pause
                pgrep -xq Spotify || { open -a Spotify >/dev/null 2>&1; sleep 5; }
                r=""; for i in 1 2 3; do
                  r=$(osascript - "$su" 2>&1 <<'APPLESCRIPT'
on run argv
  tell application "Spotify"
    play track (item 1 of argv)
    delay 1.5
    return (player state as string)
  end tell
end run
APPLESCRIPT
)
                  case "$r" in *playing*|*kPSP*) break;; esac; sleep 2; done
                echo "---- $(date) | spotify: $lb -> $su | ${r:-no answer}" >> "$DIR/music-debug.log"
                case "$r" in *playing*|*kPSP*) r="ok $lb on Spotify";; *) r="";; esac
              fi
              if [ -z "$r" ]; then case "$sk" in song|artist|album) music_cmd "$sk|${lb% on Spotify}" >/dev/null; return;; *) r="error Spotify didn't start";; esac; fi;;
    sxm)      r=$(sxm_play "$v"); k=sxm;;
    hush)     # "hush|on" while you talk to Nova: music, YouTube and SiriusXM drop to a third; "hush|off" puts them back
              HF="$DIR/.hush-vol"
              if [ "$v" = on ]; then
                if [ ! -f "$DIR/.dj-lock" ] && [ ! -f "$HF" ]; then hv=$(osascript -e 'tell application "Music" to get sound volume' 2>/dev/null); [ -n "$hv" ] && echo "$hv" > "$HF" && osascript -e "tell application \"Music\" to set sound volume to $(( hv * 30 / 100 ))" >/dev/null 2>&1; fi
                brave_js "document.querySelectorAll('video').forEach(v=>{if(v.dataset.hv==null){v.dataset.hv=v.volume;v.volume=v.volume*.3}})" >/dev/null
                [ "$ytm" = 1 ] && ytm_js "document.querySelectorAll('video').forEach(v=>{if(v.dataset.hv==null){v.dataset.hv=v.volume;v.volume=v.volume*.3}});'ok'" >/dev/null
                if [ "$sp" = 1 ] && [ ! -f "$DIR/.hush-sp" ]; then sv=$(osascript -e 'tell application "Spotify" to get sound volume' 2>/dev/null); case "$sv" in ''|*[!0-9]*) ;; *) echo "$sv" > "$DIR/.hush-sp"; osascript -e "tell application \"Spotify\" to set sound volume to $((sv*3/10))" >/dev/null 2>&1;; esac; fi
                sxm_js "document.querySelectorAll('audio,video').forEach(v=>{if(v.dataset.hv==null){v.dataset.hv=v.volume;v.volume=v.volume*.3}});'ok'" >/dev/null
              else
                if [ -f "$DIR/.hush-sp" ]; then sv=$(cat "$DIR/.hush-sp"); rm -f "$DIR/.hush-sp"; [ -n "$sv" ] && pgrep -xq Spotify && osascript -e "tell application \"Spotify\" to set sound volume to $sv" >/dev/null 2>&1; fi
                if [ -f "$HF" ]; then hv=$(cat "$HF"); rm -f "$HF"; [ -n "$hv" ] && osascript -e "tell application \"Music\" to set sound volume to $hv" >/dev/null 2>&1; fi
                brave_js "document.querySelectorAll('video').forEach(v=>{if(v.dataset.hv!=null){v.volume=+v.dataset.hv;delete v.dataset.hv}})" >/dev/null
                ytm_js "document.querySelectorAll('video').forEach(v=>{if(v.dataset.hv!=null){v.volume=+v.dataset.hv;delete v.dataset.hv}});'ok'" >/dev/null
                sxm_js "document.querySelectorAll('audio,video').forEach(v=>{if(v.dataset.hv!=null){v.volume=+v.dataset.hv;delete v.dataset.hv}});'ok'" >/dev/null
              fi;;
    pause)    pgrep -xq Spotify && osascript -e 'tell application "Spotify" to pause' >/dev/null 2>&1; osascript -e 'tell application "Music" to pause' >/dev/null 2>&1; brave_js "document.querySelectorAll('video').forEach(v=>v.pause())" >/dev/null; sxm_js "document.querySelectorAll('audio,video').forEach(m=>m.pause());'ok'" >/dev/null; ytm_pause;;
    play)     if [ "$sp" = 1 ]; then osascript -e 'tell application "Spotify" to play' >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "document.querySelectorAll('video').forEach(v=>{if(v.paused)v.play()});'ok'" >/dev/null; else osascript -e 'tell application "Music" to play' >/dev/null 2>&1; fi;;
    next)     if [ "$sp" = 1 ]; then osascript -e 'tell application "Spotify" to next track' >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "(()=>{const b=document.querySelector('ytmusic-player-bar .next-button');if(b)b.click();return 'ok'})()" >/dev/null; else osascript -e 'tell application "Music" to next track' >/dev/null 2>&1; fi;;
    previous) if [ "$sp" = 1 ]; then osascript -e 'tell application "Spotify" to previous track' >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "(()=>{const b=document.querySelector('ytmusic-player-bar .previous-button');if(b)b.click();return 'ok'})()" >/dev/null; else osascript -e 'tell application "Music" to previous track' >/dev/null 2>&1; fi;;
    volume)   if [ "$sp" = 1 ]; then osascript -e "tell application \"Spotify\" to set sound volume to $(num "$v")" >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "document.querySelectorAll('video').forEach(v=>{v.volume=Math.max(0,Math.min(1,$(num "$v")/100))});'ok'" >/dev/null; else osascript -e "tell application \"Music\" to set sound volume to $(num "$v")" >/dev/null 2>&1; fi;;
    up)       if [ "$sp" = 1 ]; then osascript -e 'tell application "Spotify" to set sound volume to (sound volume + 15)' >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "document.querySelectorAll('video').forEach(v=>{v.volume=Math.min(1,v.volume+.15)});'ok'" >/dev/null; else osascript -e 'tell application "Music" to set sound volume to (sound volume + 15)' >/dev/null 2>&1; fi;;
    down)     if [ "$sp" = 1 ]; then osascript -e 'tell application "Spotify" to set sound volume to (sound volume - 15)' >/dev/null 2>&1; elif [ "$ytm" = 1 ]; then ytm_js "document.querySelectorAll('video').forEach(v=>{v.volume=Math.max(0,v.volume-.15)});'ok'" >/dev/null; else osascript -e 'tell application "Music" to set sound volume to (sound volume - 15)' >/dev/null 2>&1; fi;;
    log)      echo "$v" >> "$DIR/music-debug.log";;   # a line from the dashboard for the Nova log
    jingle)   jd="${v%%|*}"; jk=""; case "$v" in *"|"*) jk="${v#*|}";; esac; case "$jk" in *[!a-z]*) jk="";; esac; ( fm_jingle "$(num "$jd")" "$jk" ) </dev/null >/dev/null 2>&1 3>&- & r="";;   # "jingle|30": a jingle between songs
    req)      # "req|artist|Luke Combs" = play that when the current song is nearly done
              printf '%s|%s|%s' "$now" "$pid" "$v" > "$DIR/.req"; echo "request $(date +%T): $v" >> "$DIR/music-debug.log";;
    dj)       # "dj|now|30|<base64 words>" = right away · "dj|next|30|..." = when the next song starts
              mode="${v%%|*}"; kind="dj"; case "$mode" in *:*) kind="${mode#*:}"; mode="${mode%%:*}";; esac; rest="${v#*|}"; duckp="$(num "${rest%%|*}")"; b64="${rest#*|}"
              b64=$(printf '%s' "$b64" | tr -d '\\\\'); words=$(printf '%s' "$b64" | base64 -D 2>/dev/null)
              if [ -n "$words" ]; then
                if [ "$mode" = now ]; then fm_go "$words" "$duckp" "$kind"; echo "dj now $(date +%T)" >> "$DIR/music-debug.log"; else printf '%s|%s|%s|%s|%s' "$now" "$duckp" "$b64" "$pid" "$kind" > "$DIR/.dj-queue"; printf '%s %s' "$ps" "$du" > "$DIR/.dj-qpos"; echo "dj queued $(date +%T) during: $nm" >> "$DIR/music-debug.log"; fi
              fi;;
  esac
  [ -n "$r" ] && [ "$r" != deferred ] && curl -sf -m 5 -d "musicresult ${r}|${v}|${k}" "$BUS/bus/${NOVA_TOPIC}" >/dev/null 2>&1
}
# keep itself up to date: every 30 minutes, fetch the latest copy from the dashboard's site and swap it in if it changed
# (checked for syntax first; the old copy is kept as nova-music.sh.bak-auto). The next run uses the new one.
if [ $((now - ${last_upd:-0})) -ge 1800 ]; then last_upd=$now
  ( T="$DIR/.nm-new"; curl -fsSL -m 20 "https://nathanboles28-dev.github.io/dashboard_vertical/mac/nova-music.sh?t=$now" -o "$T" 2>/dev/null \
    && grep -q 'Nova "Now playing" sender' "$T" && bash -n "$T" 2>/dev/null && ! cmp -s "$T" "$DIR/nova-music.sh" \
    && cp "$DIR/nova-music.sh" "$DIR/nova-music.sh.bak-auto" && chmod +x "$T" && mv -f "$T" "$DIR/nova-music.sh" \
    && echo "mac $(date +%H:%M:%S) music script updated itself" >> "$DIR/music-debug.log"; rm -f "$T" ) </dev/null >/dev/null 2>&1 3>&- &
fi
# Nova FM health check: once a minute, tell the dashboard this Mac is alive, what Music is doing and whether the voice is up
# (if the Kokoro voice is down, restart it, at most every 5 minutes)
if [ $((now - ${last_hb:-0})) -ge 60 ]; then
  last_hb=$now; mu="$st"; case "$1" in off*) mu=closed;; error*) mu=error;; esac; khk=$(num "$last_kfix")
  kv=down; { [ -e "$DIR/.dj-lock" ] || curl -s -m 4 http://127.0.0.1:8583/ 2>/dev/null | grep -q nova-voice; } && kv=up
  # only restart after two checks in a row say it's down (a busy voice can be slow to answer once)
  if [ "$kv" = down ] && [ ! -e "$DIR/.kdown" ]; then touch "$DIR/.kdown"; kv=slow; elif [ "$kv" = up ]; then rm -f "$DIR/.kdown"; fi
  if [ "$kv" = down ] && [ "${DJ_ENGINE:-kokoro}" = kokoro ] && [ $((now - khk)) -ge 300 ] && launchctl print "gui/$(id -u)/com.nova.voice" >/dev/null 2>&1; then
    last_kfix=$now; kv=restarting; rm -f "$DIR/.kdown"; launchctl kickstart -k "gui/$(id -u)/com.nova.voice" >/dev/null 2>&1 &
    echo "health $(date +%T): Kokoro voice was down, restarting it" >> "$DIR/music-debug.log"; fi
  [ "${DJ_ENGINE:-kokoro}" = kokoro ] || kv=off
  # what this Mac is drawing from the charger right now (milliwatts, Apple Silicon), for the "What Nova costs" page
  pw=$(ioreg -rw0 -c AppleSmartBattery 2>/dev/null | grep -o '"SystemPowerIn"=[0-9]*' | head -1 | grep -o '[0-9]*$'); [ -n "$pw" ] || pw=-
  ( curl -sf -m 8 -d "fmstate hb $mu $kv $now $pw" "$BUS/bus/${NOVA_TOPIC}" ) </dev/null >/dev/null 2>&1 3>&- &
fi
if [ $((now - ${last_poll:-0})) -ge 2 ]; then
  last_poll=$now
  out=$(curl -sf -m 5 "$BUS/bus/${NOVA_TOPIC}-mcmd/json?since=$last_cmd_t" 2>/dev/null)
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    t=$(printf '%s' "$line" | sed -n 's/.*"time":\([0-9]*\).*/\1/p'); m=$(printf '%s' "$line" | sed -n 's/.*"message":"\([^"]*\)".*/\1/p')
    [ -n "$t" ] && [ "$t" -gt "$last_cmd_t" ] && last_cmd_t=$t
    [ -n "$m" ] && music_cmd "$m"
  done <<< "$out"
fi
# a listener request: start it when the current song is in its last few seconds (or has already changed)
if [ -f "$DIR/.req" ] && [ "$st" = playing ]; then
  IFS='|' read -r rt rp rk rq < "$DIR/.req"
  if [ $((now - $(num "$rt"))) -gt 1200 ]; then rm -f "$DIR/.req"
  elif [ "$pid" != "$rp" ] || { [ "$(num "$du")" -gt 0 ] && [ $(( $(num "$du") - $(num "$ps") )) -le 7 ]; }; then
    rm -f "$DIR/.req"; echo "request playing $(date +%T): $rk $rq" >> "$DIR/music-debug.log"; music_cmd "$rk|$rq" >/dev/null 2>&1
  fi
fi
# Nova FM: a break is waiting -> play it as soon as a different song is playing (talks over its intro)
if [ -f "$DIR/.dj-queue" ] && [ "$st" = playing ]; then
  IFS='|' read -r qt qd qb qp qk < "$DIR/.dj-queue"
  if [ $((now - $(num "$qt"))) -gt 900 ]; then rm -f "$DIR/.dj-queue"; echo "dj expired $(date +%T)" >> "$DIR/music-debug.log"
  elif [ -n "$pid" ] && [ "$pid" = "$qp" ]; then printf '%s %s' "$ps" "$du" > "$DIR/.dj-qpos"   # how far into the song we are (to tell a finished song from a skipped one)
  elif [ -n "$pid" ] && [ "$pid" != "$qp" ]; then
    read -r lp ld < "$DIR/.dj-qpos" 2>/dev/null; lp=$(num "$lp"); ld=$(num "$ld"); rm -f "$DIR/.dj-queue" "$DIR/.dj-qpos"
    left=$((ld - lp)); lim=$((ld / 10)); [ "$lim" -lt 20 ] && lim=20
    if [ "$ld" -gt 0 ] && [ "$left" -gt "$lim" ]; then
      # the song the break was about got skipped (with ${left}s still to go): drop it, the dashboard writes a fresh one about a song you stay on
      echo "dj dropped $(date +%T): song skipped with ${left}s left" >> "$DIR/music-debug.log"; fm_post skip
    else echo "dj on air $(date +%T) over: $nm" >> "$DIR/music-debug.log"; fm_go "$(printf '%s' "$qb" | base64 -D 2>/dev/null)" "$qd" "${qk:-dj}"; fi
  fi
fi
# a copy of the recent log in Music > Nova FM, so it's easy to look at (or for Claude to read)
mkdir -p "$FMDIR" 2>/dev/null; [ "$DIR/music-debug.log" -nt "$FMDIR/nova-log.txt" ] && tail -n 400 "$DIR/music-debug.log" > "$FMDIR/nova-log.txt" 2>/dev/null
printf 'last_key=%q\nlast_pos=%q\nlast_t=%q\nsent_day=%q\nsent=%q\nlast_cmd_t=%q\nlast_poll=%q\nlast_hb=%q\nlast_kfix=%q\nlast_upd=%q\n' "$last_key" "$last_pos" "$last_t" "$sent_day" "$sent" "$last_cmd_t" "$last_poll" "$last_hb" "$last_kfix" "${last_upd:-0}" > "$SF"
