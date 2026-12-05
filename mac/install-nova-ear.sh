#!/bin/bash
# Installs nova-ear on this Mac (the one with the Razer mic). Safe to run again: it updates the program and keeps your settings.
# It finds your channel name from the Nova dashboard page open in Chrome (or from the clipboard if you copied the page's address).
# It starts in SHADOW mode: it only logs what it would do and sends nothing to the dashboard.
set -e
D="$HOME/nova-ear"; RAW="https://raw.githubusercontent.com/nathanboles28-dev/dashboard_vertical/main/mac"
mkdir -p "$D"; cd "$D"
step(){ echo; echo "== $*"; }

step "settings"
if [ ! -f nova-ear.env ]; then
  T=$(pbpaste | sed -n 's/.*[#&?]topic=\([^&[:space:]]*\).*/\1/p' | head -1)
  # the kiosk hides Chrome's address bar, so if the clipboard has nothing, ask Chrome for its open pages (macOS may ask you to allow this: click OK)
  [ -n "$T" ] || T=$(osascript -e 'tell application "Google Chrome" to get URL of every tab of every window' 2>/dev/null | tr ',' '\n' | sed -n 's/.*[#&?]topic=\([^&[:space:]]*\).*/\1/p' | head -1)
  if [ -z "$T" ]; then echo "I could not find your channel name (is the Nova dashboard open in Chrome?)."; echo "Open it, or copy its address, and run this again."; exit 1; fi
  printf 'NOVA_TOPIC=%s\nEAR_LIVE=0\nEAR_MIC=Seiren\n' "$T" > nova-ear.env; chmod 600 nova-ear.env
  echo "saved your channel name (not shown) in ~/nova-ear/nova-ear.env"
else echo "keeping your existing settings"; fi

step "tools (Homebrew)"
command -v brew >/dev/null || { echo "Homebrew is missing"; exit 1; }
command -v whisper-cli >/dev/null || brew install whisper-cpp
[ -x /opt/homebrew/opt/python@3.12/bin/python3.12 ] || brew install python@3.12
PY=/opt/homebrew/opt/python@3.12/bin/python3.12

step "python environment"
[ -x venv/bin/python ] || "$PY" -m venv venv
venv/bin/pip install -q --upgrade pip
venv/bin/pip install -q sounddevice numpy

step "speech model (about 140 MB, once)"
[ -s ggml-base.en.bin ] || curl -L --fail -o ggml-base.en.bin "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin"

step "the program"
curl -fsSL -o nova-ear.py "$RAW/nova-ear.py"
venv/bin/python nova-ear.py --selftest | tail -1

step "microphone check (macOS may ask to allow the microphone: click Allow)"
venv/bin/python - <<'EOF'
import sounddevice as sd
ins=[d['name'] for d in sd.query_devices() if d['max_input_channels']>0]
print('microphones:', ', '.join(ins))
print('Razer found' if any('seiren' in n.lower() for n in ins) else 'WARNING: no Razer Seiren found')
sd.rec(8000, samplerate=16000, channels=1, blocking=True)
print('mic opened fine')
EOF

step "start at login"
PL="$HOME/Library/LaunchAgents/com.nova.ear.plist"; mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PL" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.nova.ear</string>
<key>ProgramArguments</key><array><string>$D/venv/bin/python</string><string>$D/nova-ear.py</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>30</integer>
<key>StandardOutPath</key><string>$D/out.log</string><key>StandardErrorPath</key><string>$D/out.log</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/com.nova.ear" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PL"
sleep 6; tail -n 3 ear.log 2>/dev/null || true
echo; echo "== done. nova-ear is running in SHADOW mode (it sends nothing to the dashboard)."
