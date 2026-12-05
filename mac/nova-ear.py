#!/usr/bin/env python3
"""nova-ear: listens to the Razer mic, hears "hey Nova" with Whisper on this Mac, and passes the command to the Nova dashboard.

Runs in SHADOW mode by default (EAR_LIVE=0): it only writes to its own log and to the Nova log what it WOULD have done,
and sends nothing to the dashboard. Set EAR_LIVE=1 in ~/nova-ear/nova-ear.env to let it send commands.

Privacy: everything is transcribed on this Mac. Full transcripts only go to ~/nova-ear/ear.log. The Nova log (and the bus)
only get counts, loudness, wake-word hits, and the text of near-misses (a sentence with a Nova-like word in it).
"""
import os, sys, re, time, wave, subprocess, tempfile, threading, queue, urllib.request, collections

HOME = os.path.expanduser('~/nova-ear')
SR = 16000
BLOCK = 1600                      # 0.1 s of audio per block
START_BLOCKS = 3                  # loud for 0.3 s starts a phrase
END_BLOCKS = 7                    # quiet for 0.7 s ends it
MAX_BLOCKS = 100                  # never longer than 10 s
MIN_LOUD_BLOCKS = 5               # at least 0.5 s of real sound
PRE_BLOCKS = 4                    # keep 0.4 s from before the start


def load_env():
    cfg = {'NOVA_BUS': 'https://nova-bus.nathanboles28.workers.dev', 'EAR_LIVE': '0', 'EAR_MIC': 'Seiren',
           'EAR_ABS_MIN': '0.015', 'EAR_FLOOR_MULT': '4', 'EAR_MODEL': os.path.join(HOME, 'ggml-base.en.bin')}
    try:
        for line in open(os.path.join(HOME, 'nova-ear.env')):
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                cfg[k.strip()] = v.strip().strip('"\'')
    except FileNotFoundError:
        pass
    return cfg


# ---------- pure helpers (tested with --selftest) ----------
WAKE = re.compile(r"^\W*(?:hey|hay|hi|hello|hiya|ok|okay|yo|a|eh)\W+(?:nova|noah|nover|no va|innova|renova|nobu|nowa)\b\W*(.*)$", re.I | re.S)
NEAR = re.compile(r"\b(nova|noah|no va|innova|renova|nobu|nowa)\b", re.I)
HALLU = re.compile(r"^(?:\W*(?:thank you(?: very much| for watching| so much)?|thanks(?: for watching)?|bye(?:[- ]bye)*|you|okay|ok|hmm+|uh+|um+|"
                   r"we'?ll see you next time|see you next time|see you|the end|\[[^\]]*\]|\([^)]*\)|\*[^*]*\*)\W*)+$", re.I)


def parse_wake(text):
    """-> (matched, command)"""
    m = WAKE.match(text.strip())
    if not m:
        return False, ''
    return True, m.group(1).strip(' ,.!?')


def is_hallucination(text):
    t = text.strip()
    return (not t) or bool(HALLU.match(t))


def rms(a):
    import numpy as np
    return float(np.sqrt(np.mean(a * a))) if len(a) else 0.0


class Segmenter:
    """Cuts a stream of 0.1 s blocks into phrases. 'Loud' means clearly above the room's own noise floor."""

    def __init__(self, abs_min=0.015, mult=4.0):
        self.abs_min, self.mult = abs_min, mult
        self.hist = collections.deque(maxlen=600)       # last 60 s of block loudness
        self.floor = 0.002
        self.n = 0
        self.pre = collections.deque(maxlen=PRE_BLOCKS)
        self.buf, self.rms_loud = [], []
        self.active, self.run, self.quiet = False, 0, 0

    def threshold(self):
        return max(self.abs_min, self.mult * self.floor)

    def feed(self, blk):
        import numpy as np
        r = rms(blk)
        self.n += 1
        # the noise floor only learns from quiet blocks, so a long conversation doesn't raise it
        if not self.active and r < self.threshold():
            self.hist.append(r)
            if self.n % 10 == 0 and len(self.hist) >= 50:
                self.floor = float(np.percentile(self.hist, 30))
        loud = r > self.threshold()
        if not self.active:
            self.pre.append(blk)
            self.run = self.run + 1 if loud else 0
            if self.run >= START_BLOCKS:
                self.active, self.quiet = True, 0
                self.buf = list(self.pre)
                self.rms_loud = [r] * self.run
            return None
        self.buf.append(blk)
        if loud:
            self.quiet = 0
            self.rms_loud.append(r)
        else:
            self.quiet += 1
        if self.quiet >= END_BLOCKS or len(self.buf) >= MAX_BLOCKS:
            seg = np.concatenate(self.buf)
            stats = {'dur': len(seg) / SR, 'loud_blocks': len(self.rms_loud),
                     'rms': float(np.median(self.rms_loud)) if self.rms_loud else 0.0, 'floor': self.floor}
            self.active, self.buf, self.rms_loud, self.run = False, [], [], 0
            self.pre.clear()
            return (seg, stats) if stats['loud_blocks'] >= MIN_LOUD_BLOCKS else None
        return None


# ---------- runtime ----------
CFG = load_env()
os.makedirs(HOME, exist_ok=True)
LOGQ = queue.Queue()


def _poster():
    while True:
        url, body = LOGQ.get()
        try:
            urllib.request.urlopen(urllib.request.Request(url, data=body.encode(), method='POST'), timeout=8).read()
        except Exception:
            pass


def log(msg, bus=True):
    line = time.strftime('%H:%M:%S') + ' ' + msg
    try:
        with open(os.path.join(HOME, 'ear.log'), 'a') as f:
            f.write(line + '\n')
    except Exception:
        pass
    topic = CFG.get('NOVA_TOPIC')
    if bus and topic:
        LOGQ.put((f"{CFG['NOVA_BUS']}/bus/{topic}-mcmd", 'log|ear ' + line))


def send_command(cmd):
    topic = CFG.get('NOVA_TOPIC')
    if not topic:
        return False
    try:
        urllib.request.urlopen(urllib.request.Request(f"{CFG['NOVA_BUS']}/bus/{topic}", data=('nova ' + cmd).encode(), method='POST'), timeout=8).read()
        return True
    except Exception as e:
        log(f'send failed: {e}')
        return False


def whisper_bin():
    for p in ('/opt/homebrew/bin/whisper-cli', '/usr/local/bin/whisper-cli', 'whisper-cli'):
        if os.path.isfile(p) or p == 'whisper-cli':
            return p


def transcribe(audio):
    import numpy as np
    pcm = (np.clip(audio, -1, 1) * 32767).astype('<i2')
    fd, fn = tempfile.mkstemp(suffix='.wav', dir=HOME)
    os.close(fd)
    try:
        with wave.open(fn, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        p = subprocess.run([whisper_bin(), '-m', CFG['EAR_MODEL'], '-f', fn, '-nt', '-np', '-l', 'en', '--prompt', 'Hey Nova.'],
                           capture_output=True, text=True, timeout=40)
        if p.returncode != 0:
            log('whisper error: ' + (p.stderr or '')[-160:].replace('\n', ' '))
            return ''
        return ' '.join(p.stdout.split())
    finally:
        try:
            os.remove(fn)
        except Exception:
            pass


def pick_mic():
    import sounddevice as sd
    want = CFG['EAR_MIC'].lower()
    for i, d in enumerate(sd.query_devices()):
        if d['max_input_channels'] > 0 and want in d['name'].lower():
            return i, d['name']
    return None, None


def run():
    import numpy as np
    import sounddevice as sd
    live = CFG.get('EAR_LIVE') == '1'
    idx, name = pick_mic()
    if idx is None:
        log(f"mic '{CFG['EAR_MIC']}' not found; inputs: " + ', '.join(d['name'] for d in sd.query_devices() if d['max_input_channels'] > 0))
        time.sleep(20)
        sys.exit(1)
    q = queue.Queue(maxsize=2000)
    dec = 1

    def open_stream(sr):
        def cb(indata, frames, t, status):
            x = indata[:, 0].copy()
            if dec > 1:
                x = x[:len(x) // dec * dec].reshape(-1, dec).mean(axis=1)
            try:
                q.put_nowait(x)
            except queue.Full:
                pass
        return sd.InputStream(device=idx, samplerate=sr, channels=1, blocksize=BLOCK * (sr // SR), dtype='float32', callback=cb)

    try:
        stream = open_stream(SR)
        stream.start()
    except Exception:
        dec = 3
        stream = open_stream(SR * 3)
        stream.start()
    log(f"started: mic [{name}] mode={'LIVE' if live else 'SHADOW'} abs_min={CFG['EAR_ABS_MIN']} mult={CFG['EAR_FLOOR_MULT']}")
    seg = Segmenter(float(CFG['EAR_ABS_MIN']), float(CFG['EAR_FLOOR_MULT']))
    st = collections.Counter()
    last_beat, expect_until, quiet_until = time.time(), 0.0, 0.0
    while True:
        try:
            blk = q.get(timeout=5)
        except queue.Empty:
            if time.time() - last_beat > 600:
                log('no audio coming from the mic for 10 minutes')
                sys.exit(2)
            continue
        out = seg.feed(blk)
        now = time.time()
        if now - last_beat >= 300:
            last_beat = now
            log(f"alive: phrases={st['seg']} transcribed={st['text']} junk={st['junk']} wakes={st['wake']} near_miss={st['near']} floor={seg.floor:.4f} thr={seg.threshold():.4f}")
        if not out:
            continue
        audio, stats = out
        st['seg'] += 1
        if now < quiet_until:
            continue
        text = transcribe(audio)
        tag = f"{stats['dur']:.1f}s loud {stats['rms']:.3f} floor {stats['floor']:.4f}"
        if is_hallucination(text):
            st['junk'] += 1
            log(f'junk [{tag}]', bus=False)
            continue
        st['text'] += 1
        ok, cmd = parse_wake(text)
        if now < expect_until and not ok:           # the answer to a bare "hey Nova"
            ok, cmd = True, text.strip(' ,.!?')
            expect_until = 0
        if ok:
            st['wake'] += 1
            log(f"WAKE [{tag}] command=[{cmd}]" + ('' if live else ' (shadow: not sent)'))
            if not cmd:
                expect_until = now + 8
            elif live and send_command(cmd):
                quiet_until = time.time() + 4
        elif NEAR.search(text):
            st['near'] += 1
            log(f'near miss [{tag}] heard=[{text[:80]}]')
        else:
            log(f'speech [{tag}] [{text[:200]}]', bus=False)      # full text stays on this Mac


def selftest():
    import numpy as np
    bad = 0

    def chk(name, ok):
        nonlocal bad
        print(('ok   ' if ok else 'FAIL ') + name)
        bad += (not ok)
    for t, want in [('Hey Nova, what time is it?', (True, 'what time is it')), ('hey nova', (True, '')), ('Hey, Nova.', (True, '')),
                    ('okay nova turn on the lights', (True, 'turn on the lights')), ('Nova is a pretty name', (False, '')),
                    ('I love you', (False, '')), ('hey buddy what is up', (False, '')), ('hi Noah what\'s the weather', (True, "what's the weather"))]:
        chk(f'wake {t!r}', parse_wake(t) == want)
    for t, want in [('Thank you.', True), ('Bye, Bye, Bye, Bye.', True), ("We'll see you next time.", True), ('[BLANK_AUDIO]', True),
                    ('(silence)', True), ('', True), ('Thanks for watching!', True), ('hey nova what time is it', False), ('thank you for the star', False)]:
        chk(f'junk {t!r}', is_hallucination(t) == want)
    rng = np.random.default_rng(1)
    s = Segmenter(0.015, 4.0)
    segs = []
    for i in range(300):                                           # 30 s of room noise
        o = s.feed((rng.standard_normal(BLOCK) * 0.003).astype('float32'))
        if o: segs.append(o)
    chk('quiet room makes no phrases', not segs)
    tone = (np.sin(np.arange(BLOCK) * 2 * np.pi * 150 / SR) * 0.1).astype('float32')
    for i in range(20):                                            # 2 s of speech-like sound
        o = s.feed(tone + (rng.standard_normal(BLOCK) * 0.003).astype('float32'))
        if o: segs.append(o)
    for i in range(20):
        o = s.feed((rng.standard_normal(BLOCK) * 0.003).astype('float32'))
        if o: segs.append(o)
    chk('one loud phrase is cut out', len(segs) == 1 and 2.0 < segs[0][1]['dur'] < 3.6)
    s2 = Segmenter(0.015, 4.0)
    faint = (np.sin(np.arange(BLOCK) * 2 * np.pi * 400 / SR) * 0.006).astype('float32')
    got = []
    for i in range(300):
        o = s2.feed(faint + (rng.standard_normal(BLOCK) * 0.002).astype('float32'))
        if o: got.append(o)
    chk('faint voices (like upstairs) are ignored', not got)
    s3 = Segmenter(0.015, 4.0)
    got = []
    for i in range(300):
        o = s3.feed((tone if i % 40 < 2 else np.zeros(BLOCK, 'float32')) + (rng.standard_normal(BLOCK) * 0.003).astype('float32'))
        if o: got.append(o)
    chk('a short bump (door, click) is ignored', not got)
    print('SELFTEST ' + ('FAILED' if bad else 'PASSED'))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    if '--selftest' in sys.argv:
        selftest()
    if '--devices' in sys.argv:
        import sounddevice as sd
        print(sd.query_devices())
        sys.exit(0)
    if '--wav' in sys.argv:                      # python nova-ear.py --wav file.wav : what would it hear?
        import numpy as np
        with wave.open(sys.argv[sys.argv.index('--wav') + 1]) as w:
            a = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype('float32') / 32768
        t = transcribe(a)
        print('heard:', repr(t), '| wake:', parse_wake(t), '| junk:', is_hallucination(t))
        sys.exit(0)
    threading.Thread(target=_poster, daemon=True).start()
    run()
