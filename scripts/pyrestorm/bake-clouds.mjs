/**
 * The ash bank, seen from the ridge. Run with node scripts/pyrestorm/bake-clouds.mjs.
 *
 * Build a periodic volume of billows and transport three lights through it from
 * back to front. The texture stores coverage and the response to each direction,
 * never a sky colour. The live shader supplies the fires, moon and lightning.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { mulberry32 } from '../../src/themes/pyrestorm/pyrestorm-core.js';

const file = process.argv[2] ? resolve(process.argv[2])
    : fileURLToPath(new URL('../../src/themes/pyrestorm/assets/cloud-light.bin', import.meta.url));
const width = 2048;
const height = 384;
const pixels = width * height;
const random = mulberry32(0x71a510);
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);

// Eight units around the belt, one and a half high, two deep. Union the
// billows at quarter resolution, with a soft join at every saddle.
const shape = new Float32Array(512 * 96 * 128).fill(-0.2);
function lobe(x, y, z, rx, ry, rz) {
    const radius = Math.min(rx, ry, rz);
    const reach = 1 + 0.21 / radius;
    const start = (c, r) => Math.floor((c - r * reach) * 64);
    const end = (c, r) => Math.ceil((c + r * reach) * 64);
    for (let k = Math.max(0, start(z, rz)); k < Math.min(128, end(z, rz)); k++) {
        const dz = (k / 64 - z) / rz;
        for (let j = Math.max(0, start(y, ry)); j < Math.min(96, end(y, ry)); j++) {
            const dy = (j / 64 - y) / ry;
            const yz = dy * dy + dz * dz;
            for (let i = start(x, rx); i < end(x, rx); i++) {
                const dx = (i / 64 - x) / rx;
                const d = (1 - Math.sqrt(dx * dx + yz)) * radius;
                if (d < -0.2) continue;
                const p = (k * 96 + j) * 512 + (i & 511);
                const join = Math.max(0, 0.073 - Math.abs(shape[p] - d));
                shape[p] = Math.max(shape[p], d) + (join * join) / (4 * 0.073);
            }
        }
    }
}

// Vary the height, breadth and lean of each convective cell. Little towers
// spill down the flanks, with a few openings all the way to the horizon.
for (const [x, h, w, lean] of [
    [0.06, 0.7, 0.68, 0.11], [0.95, 0.39, 0.58, -0.16],
    [1.73, 1.06, 0.85, 0.18], [2.67, 0.65, 0.67, 0.16],
    [3.87, 0.37, 0.48, 0.19], [4.68, 0.76, 0.79, 0.04],
    [5.43, 0.5, 0.51, 0.14], [6.4, 1.19, 0.84, 0.22], [7.23, 0.71, 0.56, 0.07],
]) {
    const z = 0.76 + 0.45 * random();
    lobe(x, 0.18, z, w, 0.17, 0.43);
    lobe(x, 0.24 + h * 0.14, z, w * 0.68, h * 0.38, 0.4);
    for (let i = 0; i < 16; i++) {
        const f = random() * 2 - 1;
        const r = (0.09 + 0.18 * random()) * (0.64 + h * 0.43);
        const rise = h * (1 - Math.abs(f) ** 1.4) * (0.45 + 0.55 * random());
        const cx = x + w * f * 0.86 + lean * rise;
        const cy = Math.max(0.19, rise + 0.1 - r * 0.43);
        const cz = z + (random() - 0.5) * 0.83;
        lobe(cx, cy, cz, r * 1.26, r, r);
        for (let j = 0; j < 5; j++) {
            const a = random() * Math.PI * 2;
            const s = r * (0.3 + random() * 0.38);
            lobe(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.74, cz + r * 0.55, s, s, s);
        }
    }
}

const field = Float32Array.from({ length: 128 ** 3 }, () => random() * 2 - 1);
function noise(x, y, z) {
    const a = Math.floor(x);
    const b = Math.floor(y);
    const c = Math.floor(z);
    const u = ease(x - a);
    const v = ease(y - b);
    const w = ease(z - c);
    const x0 = a & 127;
    const x1 = (a + 1) & 127;
    const y0 = (b & 127) * 128;
    const y1 = ((b + 1) & 127) * 128;
    const l = (c & 127) * 16384;
    const r = ((c + 1) & 127) * 16384;
    const lo = ((1 - u) * field[l + y0 + x0] + u * field[l + y0 + x1]) * (1 - v)
        + ((1 - u) * field[l + y1 + x0] + u * field[l + y1 + x1]) * v;
    const hi = ((1 - u) * field[r + y0 + x0] + u * field[r + y0 + x1]) * (1 - v)
        + ((1 - u) * field[r + y1 + x0] + u * field[r + y1 + x1]) * v;
    return lo + w * (hi - lo);
}

function slice(x, y, z) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const p = (z * 96 + j) * 512;
    const a = p + (i & 511);
    const b = p + ((i + 1) & 511);
    return (shape[a] * (1 - u) + shape[b] * u) * (1 - v)
        + (shape[a + 512] * (1 - u) + shape[b + 512] * u) * v;
}

function density(i, j, k) {
    const x = i / 256;
    const y = j / 256;
    const z = k / 64;
    const warp = noise(x * 16, (y + z) * 12, (z - y) * 11);
    const a = x * 64 + 1.85 * noise(x * 16, y * 13 + 7, z * 12) + warp * 0.63;
    const b = y * 64 + 1.9 * noise(x * 16 + 7, z * 14, y * 15) + warp * 0.56;
    const form = slice(a, Math.max(0, Math.min(94, b)), k);
    if (form < -0.13) return 0;
    const u = a / 4;
    const v = b / 4;
    const w = k / 4 + warp * 0.33;
    // Carve turbulent folds into the skin. Rotate the finer octaves so the
    // small eddies run across, rather than along, the coarser folds.
    let d = form + 0.047 * noise(u + w * 0.5, v * 1.1 + u, w - v);
    d += 0.028 * noise(u * 2 + w, v * 1.7 - w, w * 1.5 + v);
    d += 0.017 * noise(u * 3 - v, w * 3 + u, v * 3.4);
    d += 0.01 * noise(u * 7 + w, v * 6.1, w * 5 - u);
    const foot = ease(clamp((y - 0.024) * 6.5));
    return ease(clamp(0.49 + d * 14.5)) * foot;
}

// A slab transmits the light arriving from the previous slab. Transport
// off-axis by offsetting the previous slice. The wrap is horizontal only.
let previous = new Float32Array(pixels * 3).fill(1);
let illum = new Float32Array(pixels * 3);
const result = new Float32Array(pixels * 4);
for (let k = 0; k < 128; k++) {
    // All lights arrive from a different row. Double buffering keeps the
    // transport independent of scan order.
    for (let j = 0; j < height; j++) {
        const row = j * width;
        const low = (j - 6) * width;
        const high = (j + 14) * width;
        for (let i = 0; i < width; i++) {
            const p = row + i;
            const l = j < 6 ? 1 : previous[(low + ((i - 12) & (width - 1))) * 3];
            const r = j < 6 ? 1 : previous[(low + ((i + 12) & (width - 1))) * 3 + 1];
            const s = j >= height - 14 ? 1 : previous[(high + ((i - 7) & (width - 1))) * 3 + 2];
            const d = density(i, j, k);
            const t = Math.exp(-d * 0.42);
            const shadow = t * t * t;
            illum[p * 3] = l * shadow;
            illum[p * 3 + 1] = r * shadow;
            illum[p * 3 + 2] = s * shadow;
            if (d === 0) continue;
            const scatter = (1 - t) * t;
            const out = p * 4;
            result[out] = result[out] * t + (1 - t);
            result[out + 1] = result[out + 1] * t + l * scatter;
            result[out + 2] = result[out + 2] * t + r * scatter;
            result[out + 3] = result[out + 3] * t + s * scatter;
        }
    }
    [previous, illum] = [illum, previous];
}
const data = Uint8Array.from(result, (v, i) => Math.round(255 * clamp(i % 4 ? Math.sqrt(v) : v)));
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, deflateSync(data, { level: 9 }));
