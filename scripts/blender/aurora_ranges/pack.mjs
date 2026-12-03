// Pack the Blender passes into the ranges strip: OW x OH RGBA8,
//   R = sqrt(key / KEYMAX), G = sqrt(sky / SKYMAX), B = depth of the visible point (0 front .. 1 back),
//   A = crest height of the column (0..1 of the strip), the same all the way down the column.
// Above the crest every channel but A holds the topmost face value of its column (so bilinear
// filtering at the silhouette never reads empty sky).
//   node pack.mjs <bakeDir> [OW=384] [OH=42]
// Writes strip.bin, strip.json (scales), preview.png (night colours, upsampled from the strip).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { writePng } from './png.mjs';

const [dir, owArg = '384', ohArg = '42'] = process.argv.slice(2);
const OW = Number(owArg);
const OH = Number(ohArg);
const load = (name) => new Float32Array(readFileSync(path.join(dir, `r_${name}.f32`)).buffer.slice(0));
const key = load('key');
const sky = load('sky');
const dep = load('depth');
const total = key.length / 4;
const meta = JSON.parse(readFileSync(path.join(dir, 'render.json'), 'utf8'));
const { RW, RH } = meta;
if (RW * RH !== total) throw new Error(`size ${RW}x${RH} != ${total}`);
const SX = RW / OW;
const SY = RH / OH;
if (!Number.isInteger(SX) || !Number.isInteger(SY)) throw new Error('render must be a whole multiple of the strip');
// Unpremultiply and fill upward (rows are bottom first).
const ch = (buf, o) => buf[o * 4];
const a = new Float32Array(total);
const fk = new Float32Array(total);
const fs = new Float32Array(total);
const fd = new Float32Array(total);
const crest = new Float32Array(RW);
for (let x = 0; x < RW; x++) {
    let lk = 0;
    let ls = 0;
    let ld = 0;
    let sum = 0;
    for (let y = 0; y < RH; y++) {
        const o = y * RW + x;
        const al = key[o * 4 + 3];
        a[o] = al;
        sum += Math.min(1, al);
        if (al > 0.02) {
            lk = ch(key, o) / al;
            ls = ch(sky, o) / Math.max(al, sky[o * 4 + 3]);
            ld = ch(dep, o) / Math.max(al, dep[o * 4 + 3]);
        }
        fk[o] = lk;
        fs[o] = ls;
        fd[o] = ld;
    }
    crest[x] = sum / RH;
}
let KEYMAX = 0;
let SKYMAX = 0;
const ok = new Float32Array(OW * OH);
const os = new Float32Array(OW * OH);
const od = new Float32Array(OW * OH);
const oc = new Float32Array(OW);
for (let i = 0; i < OW; i++) {
    let c = 0;
    for (let sx = 0; sx < SX; sx++) c += crest[i * SX + sx];
    oc[i] = c / SX;
    for (let j = 0; j < OH; j++) {
        let k = 0;
        let s = 0;
        let d = 0;
        for (let sy = 0; sy < SY; sy++) {
            for (let sx = 0; sx < SX; sx++) {
                const o = (j * SY + sy) * RW + i * SX + sx;
                k += fk[o];
                s += fs[o];
                d += fd[o];
            }
        }
        const n = SX * SY;
        ok[j * OW + i] = k / n;
        os[j * OW + i] = s / n;
        od[j * OW + i] = d / n;
        KEYMAX = Math.max(KEYMAX, k / n);
        SKYMAX = Math.max(SKYMAX, s / n);
    }
}
// Texture rows: row 0 is the bottom of the strip (v = 0 at the horizon line), as three uploads it.
const bytes = new Uint8Array(OW * OH * 4);
const q = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
for (let j = 0; j < OH; j++) {
    for (let i = 0; i < OW; i++) {
        const o = j * OW + i;
        bytes[o * 4] = q(Math.sqrt(ok[o] / KEYMAX));
        bytes[o * 4 + 1] = q(Math.sqrt(os[o] / SKYMAX));
        bytes[o * 4 + 2] = q(od[o]);
        bytes[o * 4 + 3] = q(oc[i]);
    }
}
writeFileSync(path.join(dir, 'strip.bin'), bytes);
writeFileSync(path.join(dir, 'strip.json'), JSON.stringify({
    OW, OH, KEYMAX, SKYMAX, top: meta.top, LX: meta.LX, tilt: meta.tilt,
}));

// Preview: the strip as the shader will read it (bilinear, from the bytes), in night colours.
const PW = 1536;
const PH = 0;
const ph = Math.round(PW * (meta.top / meta.LX));
const KEY = [0.075 * 0.4, 0.172 * 0.4, 0.138 * 0.4];
const FILL = [0.0045 * 2.2, 0.0085 * 2.2, 0.02 * 2.2];
const SKY = [0.0035, 0.0085, 0.018];
const HAZE = [0.012, 0.022, 0.035];
const tex = (u, v, c) => {
    const x = u * OW - 0.5;
    const y = v * OH - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.max(0, Math.min(OH - 1, Math.floor(y)));
    const y1 = Math.max(0, Math.min(OH - 1, y0 + 1));
    const fx = x - x0;
    const fy = Math.max(0, Math.min(1, y - Math.floor(y)));
    const at = (i, j) => bytes[(j * OW + (((i % OW) + OW) % OW)) * 4 + c] / 255;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x0 + 1, y1) * fx) * fy;
};
const enc = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const img = new Uint8Array(PW * ph * 3);
const exposure = Number(process.env.EXPOSURE || 2.2);
for (let y = 0; y < ph; y++) {
    for (let x = 0; x < PW; x++) {
        const u = (x + 0.5) / PW;
        const v = 1 - (y + 0.5) / ph;
        const cr = tex(u, v, 3);
        const inside = Math.max(0, Math.min(1, (cr - v) * ph * 0.7 + 0.5));
        const k = tex(u, v, 0) ** 2 * KEYMAX;
        const s = tex(u, v, 1) ** 2 * SKYMAX;
        const d = tex(u, v, 2);
        const o = (y * PW + x) * 3;
        for (let c = 0; c < 3; c++) {
            const face = KEY[c] * k * 3.0 + FILL[c] * s * 1.6;
            const hz = 0.15 + 0.35 * d;
            const col = (face * (1 - hz) + HAZE[c] * hz) * inside + SKY[c] * (1 - inside);
            img[o + c] = enc(col * exposure);
        }
    }
}
writePng(path.join(dir, 'preview.png'), PW, ph, 3, img);
console.log(JSON.stringify({ OW, OH, KEYMAX, SKYMAX, bytes: bytes.length, PH, ph }));
