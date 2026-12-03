// node raw.mjs <dir>: the full-res passes as PNGs (key, sky), each normalised to its max, sRGB.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { writePng } from './png.mjs';
const dir = process.argv[2];
const { RW, RH } = JSON.parse(readFileSync(path.join(dir, 'render.json'), 'utf8'));
const enc = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
for (const name of ['key', 'sky']) {
    const f = new Float32Array(readFileSync(path.join(dir, `r_${name}.f32`)).buffer.slice(0));
    let max = 0;
    for (let i = 0; i < RW * RH; i++) max = Math.max(max, f[i * 4]);
    const img = new Uint8Array(RW * RH);
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) img[(RH - 1 - y) * RW + x] = enc(f[(y * RW + x) * 4] / max);
    writePng(path.join(dir, `raw_${name}.png`), RW, RH, 1, img);
}
