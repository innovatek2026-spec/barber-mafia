# Synthesizes the original "venta" (cash register "ka-ching") notification sound: res/raw/venta.ogg.
# 100% generated here (lever click + drawer thunk + two bell strikes + coin pings); no samples used.
# Run: python3 scripts/make-venta-sound.py  (needs numpy and ffmpeg)
import numpy as np, subprocess, wave, os, tempfile
SR = 44100
rng = np.random.default_rng(7)
out = np.zeros(int(SR * 1.15))

def add(sig, at):
    i = int(at * SR); n = min(len(sig), len(out) - i); out[i:i + n] += sig[:n]

def t(d): return np.arange(int(d * SR)) / SR

# "ka": lever click (bright noise burst) + drawer thunk (low decaying tone)
x = t(0.03); click = rng.standard_normal(len(x)) * np.exp(-x / 0.004)
click = np.convolve(click, [1, -0.9], "same")  # brighten
add(0.35 * click, 0.0)
x = t(0.09); add(0.45 * np.sin(2 * np.pi * 140 * x) * np.exp(-x / 0.025), 0.0)
x = t(0.03); add(0.25 * rng.standard_normal(len(x)) * np.exp(-x / 0.006), 0.055)

# "ching": two bell strikes, inharmonic partials
def bell(f0, dur, amp):
    x = t(dur); s = np.zeros_like(x)
    for ratio, a, dec in [(1, 1.0, 0.35), (2.0, 0.5, 0.22), (2.76, 0.45, 0.18), (4.07, 0.25, 0.12), (5.43, 0.18, 0.08)]:
        s += a * np.sin(2 * np.pi * f0 * ratio * x + rng.uniform(0, 6)) * np.exp(-x / dec)
    s *= np.minimum(1, x / 0.002)
    return amp * s
add(bell(2093, 1.0, 0.32), 0.085)
add(bell(2637, 0.95, 0.30), 0.15)

# coins: short metallic pings
for at in sorted(rng.uniform(0.17, 0.62, 9)):
    x = t(0.08); f = rng.uniform(4200, 7200)
    add(rng.uniform(0.05, 0.12) * np.sin(2 * np.pi * f * x) * np.exp(-x / 0.02) * (1 + 0.4 * np.sin(2 * np.pi * f * 1.48 * x)), at)

fade = int(0.25 * SR); out[-fade:] *= np.linspace(1, 0, fade) ** 2
out = out / np.abs(out).max() * 0.89
pcm = (out * 32767).astype(np.int16)
here = os.path.dirname(os.path.abspath(__file__))
tmp = os.path.join(tempfile.gettempdir(), "venta.wav")
with wave.open(tmp, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
dest = os.path.join(here, "..", "res", "raw", "venta.ogg")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-c:a", "libvorbis", "-q:a", "6", dest], check=True)
os.remove(tmp)
print("wrote", os.path.normpath(dest))
