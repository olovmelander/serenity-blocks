/**
 * Bake Summer's cumulus transport. Run with node scripts/summer/bake-cumulus.mjs.
 * Pass a file name to preview the field elsewhere. The last line prints the pack record.
 *
 * The camera sees the low banks side-on. Sweep through a volume from the far side
 * to the eye, carrying the light from two azimuths and from overhead. The dome
 * interpolates those responses as the sun moves. Only two slices need to be live.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { encodePng } from '../high-coast/png.mjs';

const width = 2304;
const height = 320;
const pixels = width * height;
const dz = 1.6;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
let seed = 120624;
function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
}

const lattice = Float32Array.from({ length: 64 ** 3 }, () => random() - 0.5);
function noise(x, y, z) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const a = ease(x - ix);
    const b = ease(y - iy);
    const c = ease(z - iz);
    const l = ix & 63;
    const r = (ix + 1) & 63;
    const t = (iy & 63) * 64;
    const d = ((iy + 1) & 63) * 64;
    const f = (iz & 63) * 4096;
    const g = ((iz + 1) & 63) * 4096;
    return ((lattice[f + t + l] * (1 - a) + lattice[f + t + r] * a) * (1 - b)
        + (lattice[f + d + l] * (1 - a) + lattice[f + d + r] * a) * b) * (1 - c)
        + ((lattice[g + t + l] * (1 - a) + lattice[g + t + r] * a) * (1 - b)
        + (lattice[g + d + l] * (1 - a) + lattice[g + d + r] * a) * b) * c;
}

// A broad condensation level with piles of successively smaller lobes rising from it.
const billows = [];
function grow(x, y, z, rx, ry, rz, levels) {
    billows.push({
        x, y: height - y, z, rx, ry, rz,
    });
    if (levels < 1) return;
    for (let i = 0; i < 10; i++) {
        const angle = random() * Math.PI * 2;
        const up = random() * 1.42 - 0.47;
        const out = Math.sqrt(1 - up * up) * 0.88;
        const r = (0.19 + random() * 0.34) * Math.min(rx, ry * 1.4);
        grow(
            x + rx * out * Math.cos(angle),
            y + ry * up * 0.86,
            z + rz * out * Math.sin(angle),
            r * 1.14,
            r,
            r,
            levels - 1,
        );
    }
}
function bank(x, halfWidth, crests) {
    for (let dx = -halfWidth; dx < halfWidth; dx += 30) {
        const h = (1 - (dx / halfWidth) ** 2) * 29 + 10;
        grow(x + dx, 30 + random() * 21, random() * 58 - 29, 29 + random() * 32, h, h * 1.5, 1);
    }
    for (const [dx, y, r, z] of crests) grow(x + dx, y, z, r * 1.15, r, r, 2);
}
bank(268, 160, [[-85, 67, 38, 42], [-31, 98, 56, -34], [39, 67, 42, 27], [86, 107, 30, -40]]);
bank(718, 192, [[-75, 73, 55, 9], [-19, 110, 67, -38], [15, 157, 48, -9], [65, 85, 47, 21],
    [129, 65, 31, -10], [-61, 58, 38, 58]]);
bank(1075, 18, [[5, 44, 18, 30]]);
bank(1462, 214, [[-171, 75, 33, 12], [-101, 82, 57, -38], [-44, 106, 49, 37],
    [13, 133, 69, -33], [36, 192, 54, -13], [78, 162, 34, 20], [99, 97, 52, 33],
    [151, 92, 48, -31], [187, 69, 34, 34], [5, 73, 44, 57]]);
bank(1958, 125, [[-76, 80, 31, -16], [11, 78, 45, 37], [71, 56, 22, -13]]);
bank(2185, 14, [[6, 42, 15, -12]]);

const field = new Float32Array(pixels);
function slice(z) {
    field.fill(-36);
    for (const p of billows) {
        const radius = Math.min(p.rx, p.ry, p.rz);
        const limit = 1 + Math.min(1, 21 / radius);
        const depth = ((z - p.z) / p.rz) ** 2;
        if (depth >= limit * limit) continue;
        const x0 = Math.max(0, Math.floor(p.x - p.rx * limit));
        const x1 = Math.min(width, Math.ceil(p.x + p.rx * limit));
        const y0 = Math.max(0, Math.floor(p.y - p.ry * limit));
        const y1 = Math.min(height, Math.ceil(p.y + p.ry * limit));
        for (let y = y0; y < y1; y++) {
            const v = ((y - p.y) / p.ry) ** 2 + depth;
            for (let x = x0; x < x1; x++) {
                const i = y * width + x;
                const f = (1 - Math.sqrt(v + ((x - p.x) / p.rx) ** 2)) * radius;
                const gap = Math.max(0, 5 - Math.abs(f - field[i]));
                field[i] = Math.max(field[i], f) + gap * gap * 0.05;
            }
        }
    }
}

// Transmitted sun and the broad, softer light scattered inside the bank.
const response = (tau) => 0.55 * Math.exp(-tau) + 0.45 * Math.exp(-tau * 0.21);
const radiance = new Float32Array(pixels * 4);
const sky = new Float32Array(width);
const east = new Float32Array(pixels);
const west = new Float32Array(pixels);
const scan = new Float32Array(width);
for (let s = -86; s <= 86; s++) {
    const z = s * dz;
    slice(z);
    sky.fill(0);
    // Sunlight travels down half a row and across two columns per slice. Read the
    // previous slice before writing this one to the two light buffers.
    for (let y = 0; y < height; y++) {
        for (let x = 3; x < width - 3; x++) {
            const i = y * width + x;
            const prev = i - width;
            const left = y ? (east[prev - 2] + scan[x - 2]) * 0.5 : 0;
            const right = y ? (west[prev + 2] + west[i + 2]) * 0.5 : 0;
            scan[x] = east[i];
            let density = 0;
            if (field[i] > -21 && y > 6) {
                const f = noise(x / 33, y / 33, z / 33) * 23
                    + noise(y / 15, z / 15, x / 15) * 13 + noise(z / 7, x / 7, y / 7) * 8
                    + noise(x / 3.2, y / 3.2, z / 3.2) * 4.5 + noise(y / 1.6, x / 1.6, z / 1.6) * 2.8;
                const base = y - (height - 29) + noise(x / 60, z / 32, 0) * 16;
                // A margin of clear air stops the clamped texture from streaking below its base.
                density = ease(clamp((Math.min(field[i], -base) + f + 5.5) / 18))
                    * ease(clamp((height - 6 - y) / 12));
            }
            east[i] = left + density * 0.16;
            west[i] = right + density * 0.16;
            sky[x] += density * 0.058;
            if (density <= 0) continue;
            const a = 1 - Math.exp(-density * dz * 0.111);
            const j = i * 4;
            radiance[j] = radiance[j] * (1 - a) + response(left) * a;
            radiance[j + 1] = radiance[j + 1] * (1 - a) + response(right) * a;
            radiance[j + 2] = radiance[j + 2] * (1 - a) + response(sky[x]) * a;
            radiance[j + 3] += (1 - radiance[j + 3]) * a;
        }
    }
}

const rgba = Uint8Array.from(radiance, (v) => Math.round(255 * clamp(v)));
const png = encodePng(rgba, width, height);
const file = 'summer-cumulus.png';
const dir = new URL('../../src/themes/summer/assets/', import.meta.url);
writeFileSync(process.argv[2] || new URL(file, dir), png);
console.log(JSON.stringify({
    file, bytes: png.length, sha256: createHash('sha256').update(png).digest('hex'), kind: 'cumulus', width, height,
}));
