#!/usr/bin/env python3
"""Original "moneda" (coin) notification sound for Barber Mafia Admin, synthesized from scratch (no samples,
no third-party audio): two quick bright metallic tones (B5 → E6, the classic "coin pickup" interval) built from
inharmonic partials like a struck coin, with a short shimmer tail. Writes res/raw/moneda.ogg (Vorbis, 44.1 kHz mono).
Usage: python3 scripts/make-moneda-sound.py   (needs numpy + ffmpeg)"""
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
def coin(freq, dur, decay):
    t = np.arange(int(SR * dur)) / SR
    # struck-metal partials (inharmonic ratios) for a "ting" instead of a pure beep
    parts = [(1.0, 1.0), (2.76, 0.45), (5.40, 0.22), (8.93, 0.10)]
    s = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t * decay * (1 + 0.6 * i)) for i, (r, a) in enumerate(parts))
    attack = np.minimum(1, t / 0.002)
    return s * attack

a = coin(987.77, 0.11, 18)            # B5, short
b = coin(1318.51, 0.75, 6.5)          # E6, rings out
gap = int(SR * 0.075)
out = np.zeros(gap + len(b))
out[:len(a)] += a
out[gap:gap + len(b)] += b
# tiny second "bounce" of the coin
c = coin(1318.51 * 1.002, 0.35, 11) * 0.35
o = int(SR * 0.32)
out[o:o + len(c)] += c[: len(out) - o]
out = out / np.max(np.abs(out)) * 0.89
pcm = (out * 32767).astype(np.int16)
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
dest = os.path.join(root, "res", "raw", "moneda.ogg")
with tempfile.TemporaryDirectory() as tmp:
    w = os.path.join(tmp, "m.wav")
    with wave.open(w, "wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-c:a", "libvorbis", "-q:a", "6", "-map_metadata", "-1", dest], check=True)
print("wrote", dest)
