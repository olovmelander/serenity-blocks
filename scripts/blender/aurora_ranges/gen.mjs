// An alpine range as a heightfield, periodic across (x), for Aurora Dreams' snow ranges.
//   node gen.mjs <outDir> [seed]
// x in [0, LX) hero units (tiles), z in [0, LZ) depth (0 = the front, toward the eye), heights in
// hero units. A main divide with massifs along it, ridged multifractal relief, droplet erosion for
// couloirs and gullies; then a snow/rock/forest albedo from slope, curvature and strata.
// Writes height.f32, albedo.f32, meta.json, and a quick front-view preview (front.png).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { writePng } from './png.mjs';

const [outDir, seedArg = '7', tiltArg = '6'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const SEED = Number(seedArg) | 0;
export const LX = 4;
export const LZ = 2;
export const NX = Number(process.env.NX || 768);
export const NZ = NX / 2;
const CELL = LX / NX;

// ── periodic gradient noise ────────────────────────────────────────────────────────────
function hash(ix, iz, s) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s + 1013, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Gradient noise in about -0.7..0.7, periodic in x with `period` lattice cells. */
function gnoise(x, z, period, s) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const g = (i, j, dx, dz) => {
        const a = hash(((i % period) + period) % period, j, s) * Math.PI * 2;
        return Math.cos(a) * dx + Math.sin(a) * dz;
    };
    const u = fade(fx);
    const v = fade(fz);
    const n00 = g(ix, iz, fx, fz);
    const n10 = g(ix + 1, iz, fx - 1, fz);
    const n01 = g(ix, iz + 1, fx, fz - 1);
    const n11 = g(ix + 1, iz + 1, fx - 1, fz - 1);
    return (n00 + (n10 - n00) * u) + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v;
}
/** Noise at world (x, z) with `f` cycles per unit across (f * LX must be whole). */
const N = (x, z, f, s) => gnoise(x * f, z * f, Math.round(f * LX), s);

function fbm(x, z, f, oct, s) {
    let sum = 0;
    let amp = 0.5;
    for (let i = 0; i < oct; i++) {
        sum += N(x, z, f, s + i * 17) * amp;
        f *= 2;
        amp *= 0.5;
    }
    return sum;
}
/** Ridged multifractal: sharp crests, each octave weighted by the one before (rough on ridges). */
function ridged(x, z, f, oct, s) {
    let sum = 0;
    let amp = 0.5;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < oct; i++) {
        let n = 1 - Math.abs(N(x, z, f, s + i * 31) * 1.4);
        n *= n;
        n *= weight;
        weight = Math.min(1, Math.max(0, n * 1.6));
        sum += n * amp;
        norm += amp;
        f *= 2;
        amp *= 0.5;
    }
    return sum / norm;
}

// ── the range ──────────────────────────────────────────────────────────────────────────
const H = new Float32Array(NX * NZ);
const smooth = (a, b, t) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * (3 - 2 * k);
};
// Peaks along the divide: pyramids (each face a plane, so arêtes run down from the summit where
// faces meet), joined by a lower saddle ridge.
let prng = SEED * 7919 + 3;
const prand = () => {
    prng = (Math.imul(prng, 1103515245) + 12345) >>> 0;
    return prng / 4294967296;
};
const zdiv = (x) => 1.15 + 0.3 * fbm(x, 0.3, 0.75, 3, SEED + 5);
const ENV = (k, d) => (process.env[k] !== undefined ? Number(process.env[k]) : d);
const PEAKS = [];
const MAJOR = ENV('MAJOR', 8);
const peak = (x, z, h, s) => ({
    x, z, h, s, n: 3 + Math.floor(prand() * 2), a: prand() * 6.283, ribs: 9 + Math.floor(prand() * 9), seed: prand() * 100,
});
for (let k = 0; k < MAJOR; k++) {
    const x = ((k + 0.5 + (prand() - 0.5) * 0.6) / MAJOR) * LX;
    PEAKS.push(peak(x, zdiv(x) + (prand() - 0.5) * 0.3, ENV('PH0', 0.26) + ENV('PH1', 0.14) * prand(), ENV('PS0', 0.36) + ENV('PS1', 0.16) * prand()));
}
const MINOR = ENV('MINOR', 14);
for (let k = 0; k < MINOR; k++) {
    const x = prand() * LX;
    PEAKS.push(peak(x, zdiv(x) + (prand() - ENV('MZ', 0.7)) * 0.55, 0.13 + 0.11 * prand(), 0.2 + 0.12 * prand()));
}
const wrapDx = (dx) => dx - LX * Math.round(dx / LX);
const PROFILE = ENV('PROFILE', 1.1);
const FLUTE = ENV('FLUTE', 0.22);
for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
        const x = i * CELL;
        const z = j * CELL;
        const wx = x + 0.05 * fbm(x, z, 2, 3, SEED + 3);
        const wz = z + 0.05 * fbm(x, z, 2, 3, SEED + 9);
        let base = 0;
        for (const p of PEAKS) {
            const dx = wrapDx(wx - p.x);
            const dz = wz - p.z;
            if (Math.abs(dx) > p.s * 1.5 || Math.abs(dz) > p.s * 1.5) continue;
            let m = -1e9;
            for (let f = 0; f < p.n; f++) {
                const ang = p.a + (f * 6.283) / p.n;
                m = Math.max(m, dx * Math.cos(ang) + dz * Math.sin(ang));
            }
            const t = Math.max(0, m) / p.s;
            if (t >= 1) continue;
            // Flutes: ribs and gullies running down every face from the summit (sharp ribs, round
            // gullies), wandering a little as they descend, deepest mid-face.
            const phi = Math.atan2(dz, dx) / 6.2832 + 0.5;
            const wob = 0.35 * fbm(t * 2.5, p.seed, 1, 2, SEED + 91);
            const c = phi * p.ribs + wob;
            const tri = 1 - Math.abs(2 * (c - Math.floor(c)) - 1);
            const rib = tri * tri;
            const fl = FLUTE * (1 - rib) * Math.sqrt(t) * (1 - t);
            base = Math.max(base, p.h * ((1 - t) ** PROFILE - fl));
        }
        // The saddle ridge along the divide, and the long slopes of the massif either side.
        const zd = zdiv(wx);
        const sd = Math.abs(wz - zd) / (wz < zd ? 0.95 : 0.6);
        const gend = ridged(wx, 0.37, 7, 3, SEED + 13);
        const saddle = (0.15 + 0.06 * fbm(wx, 0.9, 1.5, 3, SEED + 11)) * (1 + ENV('JAG', 0) * (gend - 0.45)) * Math.max(0, 1 - sd) ** 1.6;
        base = Math.max(base, saddle, 0);
        const r = ridged(wx, wz, 5, 5, SEED + 21);
        const skirt = smooth(0.0, 0.05, base) * (1 - smooth(0.12, 0.22, base));
        const relief = base * (0.95 + ENV('RIDGE', 0.08) * r) + ENV('SPURS', 0.035) * skirt * (ridged(wx * 0.8, wz * 1.6, 6, 4, SEED + 33) - 0.4) + 0.008 * fbm(wx, wz, 16, 3, SEED + 41) * smooth(0, 0.05, base);
        const foot = 0.03 * smooth(0, 0.5, z) * (0.6 + 0.4 * ridged(wx, wz, 4, 4, SEED + 51));
        H[j * NX + i] = Math.max(relief, foot) + 0.002;
    }
}

// ── droplet erosion (heights in cell units, so slopes are true) ────────────────────────
const HSCALE = Number(process.env.HSCALE || 1);
for (let k = 0; k < H.length; k++) H[k] *= HSCALE;
const E = new Float32Array(NX * NZ);
for (let k = 0; k < E.length; k++) E[k] = H[k] / CELL;
const wrap = (i) => ((i % NX) + NX) % NX;
function sample(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const i0 = wrap(ix);
    const i1 = wrap(ix + 1);
    const a = E[iz * NX + i0];
    const b = E[iz * NX + i1];
    const c = E[(iz + 1) * NX + i0];
    const d = E[(iz + 1) * NX + i1];
    return {
        h: a * (1 - fx) * (1 - fz) + b * fx * (1 - fz) + c * (1 - fx) * fz + d * fx * fz,
        gx: (b - a) * (1 - fz) + (d - c) * fz,
        gz: (c - a) * (1 - fx) + (d - b) * fx,
    };
}
const R = Math.max(2, Math.round(3 * NX / 768));
const brush = [];
let wsum = 0;
for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) {
        const w = Math.max(0, R - Math.hypot(dx, dz));
        if (w > 0) { brush.push([dx, dz, w]); wsum += w; }
    }
}
brush.forEach((b) => { b[2] /= wsum; });
let rng = SEED * 9781 + 1;
const rand = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
};
const DROPS = Number(process.env.DROPS || 260000);
const P = {
    inertia: 0.06, capacity: Number(process.env.CAP || 8), minCap: 0.01, erode: Number(process.env.ERODE || 0.5), deposit: 0.2, evaporate: 0.015, gravity: 4, life: 64,
};
for (let n = 0; n < DROPS; n++) {
    let x = rand() * NX;
    let z = 2 + rand() * (NZ - 4);
    let dx = 0;
    let dz = 0;
    let speed = 1;
    let water = 1;
    let sediment = 0;
    for (let step = 0; step < P.life; step++) {
        const ix = Math.floor(x);
        const iz = Math.floor(z);
        const fx = x - ix;
        const fz = z - iz;
        const s0 = sample(x, z);
        dx = dx * P.inertia - s0.gx * (1 - P.inertia);
        dz = dz * P.inertia - s0.gz * (1 - P.inertia);
        const len = Math.hypot(dx, dz);
        if (len < 1e-9) break;
        dx /= len;
        dz /= len;
        x += dx;
        z += dz;
        if (z < 1 || z > NZ - 2) break;
        x = ((x % NX) + NX) % NX;
        const dh = sample(x, z).h - s0.h;
        const cap = Math.max(-dh * speed * water * P.capacity, P.minCap);
        if (sediment > cap || dh > 0) {
            const put = dh > 0 ? Math.min(dh, sediment) : (sediment - cap) * P.deposit;
            sediment -= put;
            const i0 = wrap(ix);
            const i1 = wrap(ix + 1);
            E[iz * NX + i0] += put * (1 - fx) * (1 - fz);
            E[iz * NX + i1] += put * fx * (1 - fz);
            E[(iz + 1) * NX + i0] += put * (1 - fx) * fz;
            E[(iz + 1) * NX + i1] += put * fx * fz;
        } else {
            const take = Math.min((cap - sediment) * P.erode, -dh);
            for (const [bx, bz, w] of brush) {
                const jz = iz + bz;
                if (jz < 0 || jz >= NZ) continue;
                const k = jz * NX + wrap(ix + bx);
                const t = Math.min(E[k], take * w);
                E[k] -= t;
                sediment += t;
            }
        }
        speed = Math.sqrt(Math.max(0, speed * speed - dh * P.gravity));
        water *= 1 - P.evaporate;
    }
}
for (let k = 0; k < E.length; k++) H[k] = E[k] * CELL;

// ── albedo: snow, rock, forest ─────────────────────────────────────────────────────────
const A = new Float32Array(NX * NZ);
const at = (i, j) => H[Math.min(NZ - 1, Math.max(0, j)) * NX + wrap(i)];
let hmax = 0;
for (let k = 0; k < H.length; k++) hmax = Math.max(hmax, H[k]);
for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
        const h = at(i, j);
        const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL);
        const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL);
        const slope = Math.hypot(gx, gz);
        // Curvature over a few cells: hollows (> 0) hold snow, ribs and crests (< 0) shed it.
        const s = Math.max(1, Math.round(3 * NX / 768));
        const lap = (at(i + s, j) + at(i - s, j) + at(i, j + s) + at(i, j - s) - 4 * h) / (s * CELL) ** 2;
        const x = i * CELL;
        const z = j * CELL;
        // Rock bands: tilted strata where the snow cannot hold.
        const strata = Math.sin((h * 90 + 2.5 * fbm(x, z, 3, 2, SEED + 61)) * 1.0);
        const band = smooth(0.55, 0.95, strata) * smooth(0.06, 0.12, h);
        let snow = 1 - smooth(ENV('SNOW0', 1.25), ENV('SNOW1', 1.9), slope * (1 + 0.5 * band) - 0.0025 * lap + 0.25 * fbm(x, z, 12, 3, SEED + 71));
        snow = Math.max(0, Math.min(1, snow));
        // Forest climbs the foot (dark), thinning upward.
        const forest = 1 - smooth(0.025, 0.07, h - 0.00008 * Math.max(0, lap) + 0.02 * fbm(x, z, 10, 3, SEED + 81));
        const rock = 0.06 + 0.06 * Math.max(0, fbm(x, z, 20, 2, SEED + 77) + 0.3);
        A[j * NX + i] = (rock + (0.85 - rock) * snow) * (1 - 0.88 * forest);
    }
}

writeFileSync(path.join(outDir, 'height.f32'), Buffer.from(H.buffer));
writeFileSync(path.join(outDir, 'albedo.f32'), Buffer.from(A.buffer));
writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({
    LX, LZ, NX, NZ, CELL, hmax, seed: SEED, drops: DROPS,
}));

// ── a quick front view (floating horizon) with a crude light, to judge the form ─────────
const tilt = (Number(tiltArg) * Math.PI) / 180;
const W = NX;
const HH = 200;
const top = hmax * Math.cos(tilt) + LZ * Math.sin(tilt);
const px = new Uint8Array(W * HH * 3);
const L = [-0.55, 0.78, -0.3];
const ll = Math.hypot(...L);
for (let i = 0; i < W; i++) {
    let best = -1;
    for (let j = 0; j < NZ; j++) {
        const v = at(i, j) * Math.cos(tilt) + j * CELL * Math.sin(tilt);
        const row = Math.floor((v / top) * HH);
        if (row > best) {
            const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL);
            const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL);
            const n = [-gx, 1, -gz];
            const nl = Math.hypot(...n);
            const lit = Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / nl / ll);
            const a = A[j * NX + i];
            const c = a * (0.12 + 0.88 * lit);
            const fog = Math.exp(-j * CELL * 0.4);
            for (let r = best + 1; r <= Math.min(row, HH - 1); r++) {
                const o = ((HH - 1 - r) * W + i) * 3;
                px[o] = Math.round(255 * Math.min(1, c * fog * 0.8 + 0.1 * (1 - fog)));
                px[o + 1] = Math.round(255 * Math.min(1, c * fog * 0.9 + 0.12 * (1 - fog)));
                px[o + 2] = Math.round(255 * Math.min(1, c * fog + 0.16 * (1 - fog)));
            }
            best = row;
        }
    }
}
writePng(path.join(outDir, 'front.png'), W, HH, 3, px);
// And a plan view hillshade.
const plan = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
        const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * CELL);
        const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * CELL);
        const lit = Math.max(0, (-gx * -0.6 + 1 * 0.6 + -gz * 0.5) / Math.hypot(gx, 1, gz));
        plan[(NZ - 1 - j) * NX + i] = Math.round(255 * Math.min(1, lit * 0.9 * (0.3 + 0.7 * A[j * NX + i])));
    }
}
writePng(path.join(outDir, 'plan.png'), NX, NZ, 1, plan);
console.log(JSON.stringify({ hmax, top, drops: DROPS }));
