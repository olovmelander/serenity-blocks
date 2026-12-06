"""Measure songs against the hypnotic brief (docs/SUNO_HYPNOTIC_PROMPTS_2026-12.md).

Usage: python scripts/measure-songs.py <ffmpeg.exe> <file.mp3 | folder> [...]
Needs numpy (pip install --user numpy). ffmpeg: any build, e.g. imageio_ffmpeg's in the uv cache.

Per song it prints:
  top    share of energy above 2 kHz, dB (the owner's kept takes: -29 to -44; brighter than -22 is far)
  bass   share of energy below 60 Hz, dB (deep: -6 or above; thin: below -9)
  lra    loudness range from ffmpeg's ebur128, LU
  shape  loudness in 15-second steps, dB from the song's median (steady: within about +-3)
"""
import os
import re
import subprocess
import sys

import numpy as np

SR = 22050


def decode(ffmpeg, path):
    out = subprocess.run([ffmpeg, '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).astype(np.float64)


def loudness_range(ffmpeg, path):
    err = subprocess.run([ffmpeg, '-hide_banner', '-nostats', '-i', path, '-filter_complex', 'ebur128',
                          '-f', 'null', '-'], capture_output=True, text=True, errors='replace').stderr
    m = re.search(r'LRA:\s+([\d.]+) LU', err[err.rfind('Summary'):])
    return float(m.group(1)) if m else float('nan')


def band_shares(y):
    n, hop = 4096, 1024
    frames = 1 + (len(y) - n) // hop
    idx = np.arange(n)[None, :] + hop * np.arange(frames)[:, None]
    power = (np.abs(np.fft.rfft(y[idx] * np.hanning(n), axis=1)) ** 2).sum(0)
    f = np.fft.rfftfreq(n, 1 / SR)
    total = power.sum()
    share = lambda lo, hi: 10 * np.log10(power[(f >= lo) & (f < hi)].sum() / total + 1e-12)
    return share(2000, SR / 2), share(20, 60)


def shape(y, step_s=15):
    n = SR * step_s
    levels = [20 * np.log10(np.sqrt((y[i:i + n] ** 2).mean()) + 1e-9) for i in range(0, len(y) - n + 1, n)]
    median = np.median(levels)
    return ' '.join(f'{v - median:+.0f}' for v in levels)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    ffmpeg, targets = sys.argv[1], sys.argv[2:]
    files = []
    for t in targets:
        files += sorted(os.path.join(t, f) for f in os.listdir(t) if f.endswith('.mp3')) if os.path.isdir(t) else [t]
    print(f"{'song':28} {'length':>6} {'top':>6} {'bass':>6} {'lra':>5}  shape")
    for path in files:
        y = decode(ffmpeg, path)
        top, bass = band_shares(y)
        seconds = round(len(y) / SR)
        print(f'{os.path.basename(path)[:28]:28} {seconds // 60:>3}:{seconds % 60:02d} {top:6.1f} {bass:6.1f} '
              f'{loudness_range(ffmpeg, path):5.1f}  {shape(y)}')


if __name__ == '__main__':
    main()
