/**
 * Winter — the moon's face (CPU only, three-free).
 *
 * The side of the moon the earth sees, drawn once as a map of the disc: its seas where they lie
 * (the great western ocean, the round sea of rains, the chain down the east), highlands pitted
 * with craters, and the young craters whose rays run out over half the face. Everything is laid
 * out on the sphere and then seen from in front, so a sea near the limb is the narrow ellipse it
 * is in the sky and the craters crowd toward the edge: that is what makes a disc a ball.
 *
 * The map holds what the sky's shader cannot afford per pixel: how bright the ground is, which
 * way it slopes (so craters throw shade where the light rakes them, along the edge of the lit
 * part) and where the seas are (they are a shade cooler than the highlands).
 */

import {
    clamp01, lerp, mulberry32, smooth,
} from './winter-core.js';
import { bakeOnce } from '../shared/bake-cache.js';

/** Texels across the map (a power of two: it is mipped); the tier's `moon` says how many. */
export const MOON_FACE_SIZE = 512;

/** The seed the world builds with. */
export const MOON_SEED = 0x300d;

/** The bake cache's key. */
export const moonFaceKey = (seed, size) => `winter:moon-face:${seed}:${size}`;

/** The map covers the disc and a margin round it, so the limb never filters in an edge. */
export const MOON_FACE_PAD = 1.05;

/**
 * The seas: [x, y on the disc (east and north of its middle, in radii), half width east-west,
 * half width north-south (both on the ground, in radii), turn (radians), depth of tone 0..1].
 */
const SEAS = Object.freeze([
    // The sea of rains and the sea of serenity, the two round ones in the north.
    [-0.25, 0.55, 0.3, 0.27, 0.2, 0.9],
    [0.27, 0.46, 0.19, 0.185, 0, 1.0],
    // The chain down the east: tranquillity, fertility, nectar, and the lone dark oval by the limb.
    [0.5, 0.14, 0.25, 0.185, -0.55, 1.0],
    [0.74, -0.07, 0.2, 0.2, 0.2, 0.85],
    [0.53, -0.27, 0.095, 0.095, 0, 0.8],
    [0.83, 0.29, 0.15, 0.11, 0, 1.0],
    // The ocean of storms down the west, and what it runs into.
    [-0.62, 0.36, 0.3, 0.33, 0.3, 0.75],
    [-0.67, 0.02, 0.26, 0.3, -0.2, 0.7],
    [-0.36, -0.03, 0.21, 0.13, 0.3, 0.75],
    [-0.24, -0.36, 0.215, 0.18, 0.1, 0.8],
    [-0.6, -0.4, 0.12, 0.12, 0, 0.95],
    // The cold sea along the north, as three reaches of one band.
    [-0.05, 0.845, 0.5, 0.05, 0, 0.6],
    [-0.47, 0.75, 0.2, 0.05, -0.5, 0.6],
    [0.36, 0.78, 0.2, 0.045, 0.45, 0.6],
    // The small ones in the middle of the face.
    [0.06, 0.22, 0.075, 0.07, 0, 0.7],
    [-0.14, 0.19, 0.07, 0.06, 0, 0.6],
    [0.0, 0.03, 0.05, 0.04, 0, 0.5],
    // Two dark floors: the walled plain in the north, and the one by the western limb.
    [-0.1, 0.78, 0.036, 0.036, 0, 1.0],
    [-0.925, -0.09, 0.05, 0.07, 0, 0.9],
]);

/**
 * The young craters: [x, y, radius, how far its rays run (radii of the moon), how bright,
 * how many rays].
 */
const RAYED = Object.freeze([
    [-0.1, -0.68, 0.034, 0.62, 1.0, 13],
    [-0.33, 0.17, 0.036, 0.2, 0.75, 11],
    [-0.6, 0.14, 0.016, 0.13, 0.6, 9],
    [-0.68, 0.4, 0.017, 0.07, 0.9, 7],
    [0.72, 0.27, 0.013, 0.1, 0.55, 7],
    [0.44, -0.2, 0.03, 0.06, 0.3, 8],
]);

/** How many craters the highlands carry (the seas keep one in six of theirs). */
const CRATERS = 620;

/** The largest slope the map can hold (rise over run): steeper ground is clipped to it. */
export const MOON_SLOPE_RANGE = 1.5;

/** The brightest ground the map can hold (a ray crater's splash on the highlands). */
export const MOON_ALBEDO_RANGE = 1.25;

// ── Noise on the sphere ─────────────────────────────────────────────────────────

function lattice3(ix, iy, iz) {
    let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(iz | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1 at a point in space. */
function noise3(x, y, z) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);
    const a = lerp(
        lerp(lattice3(ix, iy, iz), lattice3(ix + 1, iy, iz), ux),
        lerp(lattice3(ix, iy + 1, iz), lattice3(ix + 1, iy + 1, iz), ux),
        uy,
    );
    const b = lerp(
        lerp(lattice3(ix, iy, iz + 1), lattice3(ix + 1, iy, iz + 1), ux),
        lerp(lattice3(ix, iy + 1, iz + 1), lattice3(ix + 1, iy + 1, iz + 1), ux),
        uy,
    );
    return lerp(a, b, uz);
}

/** A few octaves of it, still in 0..1. */
function fbm3(x, y, z, octaves) {
    let sum = 0;
    let amp = 0.5;
    let total = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
        sum += amp * noise3(x * f + o * 17.3, y * f + o * 9.1, z * f + o * 5.7);
        total += amp;
        amp *= 0.5;
        f *= 2.03;
    }
    return sum / total;
}

// ── The seas ────────────────────────────────────────────────────────────────────

/** A frame on the ground at a place on the disc: where it is on the ball, its east and its north. */
function groundFrame(x, y) {
    const z = Math.sqrt(Math.max(0.02, 1 - x * x - y * y));
    const el = Math.hypot(z, x) || 1;
    const east = [z / el, 0, -x / el];
    const at = [x, y, z];
    const north = [
        at[1] * east[2] - at[2] * east[1],
        at[2] * east[0] - at[0] * east[2],
        at[0] * east[1] - at[1] * east[0],
    ];
    return { at, east, north };
}

const SEA_FRAMES = SEAS.map(([x, y, a, b, turn, tone]) => ({
    ...groundFrame(x, y), a, b, cos: Math.cos(turn), sin: Math.sin(turn), tone, least: Math.min(a, b),
}));

/** Smooth minimum: two shores that nearly meet run into one. */
function smin(a, b, k) {
    const h = clamp01(0.5 + (0.5 * (b - a)) / k);
    return lerp(b, a, h) - k * h * (1 - h);
}

const seaScratch = [0, 0];

/**
 * How far a point on the ball is from the nearest shore (negative: at sea), and how deep in tone
 * the sea it is in or nearest to is. Before the noise ravels the coast.
 * @returns {number[]} [distance, tone]
 */
function seaAt(px, py, pz, out = seaScratch) {
    let d = 9;
    let tone = 0;
    let weight = 0;
    for (let i = 0; i < SEA_FRAMES.length; i++) {
        const s = SEA_FRAMES[i];
        // (On the far side of the ball from this sea: not in it.)
        if (px * s.at[0] + py * s.at[1] + pz * s.at[2] < 0.2) continue;
        const u = px * s.east[0] + py * s.east[1] + pz * s.east[2];
        const v = px * s.north[0] + py * s.north[1] + pz * s.north[2];
        const ur = (u * s.cos + v * s.sin) / s.a;
        const vr = (v * s.cos - u * s.sin) / s.b;
        const di = (Math.hypot(ur, vr) - 1) * s.least;
        d = smin(d, di, 0.04);
        const w = Math.exp(-Math.max(di, 0) * 30);
        tone += s.tone * w;
        weight += w;
    }
    out[0] = d;
    out[1] = weight > 1e-6 ? tone / weight : 0;
    return out;
}

// ── The bake ────────────────────────────────────────────────────────────────────

/**
 * The map, drawn once and kept (shared/bake-cache.js): a rebuild, or a build after the worker
 * drew it (winter-bakes.js), finds it there.
 * @returns {Uint8Array} size × size × 4, rows from the south: (how bright the ground is, over
 *   MOON_ALBEDO_RANGE; its slope east and north, over MOON_SLOPE_RANGE and about 0.5; how much
 *   of it is sea). Read-only.
 */
export function bakeMoonFace(seed = MOON_SEED, size = MOON_FACE_SIZE) {
    return bakeOnce(moonFaceKey(seed, size), () => drawMoonFace(seed, size));
}

function drawMoonFace(seed, size) {
    const n = size;
    const albedo = new Float32Array(n * n);
    const height = new Float32Array(n * n);
    const sea = new Float32Array(n * n);
    const texel = (2 * MOON_FACE_PAD) / n;
    const coordOf = (i) => (((i + 0.5) / n) * 2 - 1) * MOON_FACE_PAD;
    // (The map is drawn on the disc and a texel or two past its limb; the corners beyond are
    // filled from the limb at the end, so nothing filters in an edge.)
    const reach = 1 + 2 * texel;
    const inDisc = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) {
        const y = coordOf(j);
        for (let i = 0; i < n; i++) {
            const x = coordOf(i);
            if (x * x + y * y <= reach * reach) inDisc[j * n + i] = 1;
        }
    }
    const pointAt = (i, j, out) => {
        let x = coordOf(i);
        let y = coordOf(j);
        const r = Math.hypot(x, y);
        // (Beyond the limb the map repeats the limb.)
        if (r > 0.9995) {
            x *= 0.9995 / r;
            y *= 0.9995 / r;
        }
        out[0] = x;
        out[1] = y;
        out[2] = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        return out;
    };
    const p = [0, 0, 0];
    const at = [0, 0];

    // What changes slowly over the face is worked out on a grid half as fine and read between
    // its points: the broad mottling, and the shores before they are ravelled (no sea is an
    // ellipse: each is pulled about first).
    const half = Math.max(32, n >> 1);
    const broadField = new Float32Array(half * half);
    const shoreField = new Float32Array(half * half);
    const toneField = new Float32Array(half * half);
    for (let j = 0; j < half; j++) {
        for (let i = 0; i < half; i++) {
            let x = (((i + 0.5) / half) * 2 - 1) * MOON_FACE_PAD;
            let y = (((j + 0.5) / half) * 2 - 1) * MOON_FACE_PAD;
            const r = Math.hypot(x, y);
            if (r > 0.9995) {
                x *= 0.9995 / r;
                y *= 0.9995 / r;
            }
            const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
            const k = j * half + i;
            broadField[k] = fbm3(x * 2.6 + 4.1, y * 2.6 + 1.7, z * 2.6 + 9.2, 4);
            const pullX = fbm3(x * 3.3 + 21.7, y * 3.3 + 0.4, z * 3.3 + 6.6, 3) - 0.5;
            const pullY = fbm3(x * 3.3 + 2.9, y * 3.3 + 31.2, z * 3.3 + 14.5, 3) - 0.5;
            seaAt(x + pullX * 0.3, y + pullY * 0.3, z, at);
            shoreField[k] = at[0];
            toneField[k] = at[1];
        }
    }
    const between = (field, i, j) => {
        const u = Math.max(0, Math.min(half - 1, ((i + 0.5) * half) / n - 0.5));
        const v = Math.max(0, Math.min(half - 1, ((j + 0.5) * half) / n - 0.5));
        const i0 = Math.floor(u);
        const j0 = Math.floor(v);
        const i1 = Math.min(half - 1, i0 + 1);
        const j1 = Math.min(half - 1, j0 + 1);
        const fu = u - i0;
        const fv = v - j0;
        return lerp(
            lerp(field[j0 * half + i0], field[j0 * half + i1], fu),
            lerp(field[j1 * half + i0], field[j1 * half + i1], fu),
            fv,
        );
    };

    // The ground itself: seas with ravelled coasts in the highlands' pale, mottled rock.
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const k = j * n + i;
            if (!inDisc[k]) continue;
            pointAt(i, j, p);
            const [x, y, z] = p;
            const broad = between(broadField, i, j);
            const mid = fbm3(x * 7.5 + 11.3, y * 7.5 + 3.9, z * 7.5 + 2.4, 4);
            const fine = fbm3(x * 26 + 5.5, y * 26 + 8.8, z * 26 + 1.1, 3);
            const coast = between(shoreField, i, j) + (broad - 0.5) * 0.1 + (mid - 0.5) * 0.075 + (fine - 0.5) * 0.028;
            const wet = smooth(0.014, -0.016, coast);
            // Seas: dark, uneven (old flows of different rock), darkest away from their shores.
            const deep = smooth(0, -0.1, coast);
            const seaTone = 0.45 - between(toneField, i, j) * 0.12 - deep * 0.05 + (broad - 0.5) * 0.16
                + (mid - 0.5) * 0.12 + (fine - 0.5) * 0.05;
            // Highlands: pale, brightest in the cratered south.
            const land = 0.84 + (broad - 0.5) * 0.2 + (mid - 0.5) * 0.12 + (fine - 0.5) * 0.08
                + 0.05 * smooth(0.25, -0.7, y);
            sea[k] = wet;
            albedo[k] = lerp(land, seaTone, wet);
            // The land is rough; the seas are smooth plains a shade lower.
            height[k] = -0.003 * wet + (fine - 0.5) * 0.012 * (1 - wet * 0.8) + (mid - 0.5) * 0.02 * (1 - wet * 0.75);
        }
    }

    // Craters: many small, few large; the seas are younger ground and keep few of theirs.
    const rand = mulberry32(seed);
    const indexOf = (c) => ((c / MOON_FACE_PAD) * 0.5 + 0.5) * n;
    const stamp = (cx, cy, radius, fresh, flat) => {
        const cz = Math.sqrt(Math.max(0, 1 - cx * cx - cy * cy));
        const far = radius * 2.3;
        const i0 = Math.max(0, Math.floor(indexOf(cx - far)));
        const i1 = Math.min(n - 1, Math.ceil(indexOf(cx + far)));
        const j0 = Math.max(0, Math.floor(indexOf(cy - far)));
        const j1 = Math.min(n - 1, Math.ceil(indexOf(cy + far)));
        const depth = radius * (flat ? 0.18 : 0.34);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const k = j * n + i;
                if (!inDisc[k]) continue;
                pointAt(i, j, p);
                // (Distance over the ball, so a crater by the limb is the ellipse it looks.)
                const s = Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) / radius;
                if (s > 2.3) continue;
                const rim = Math.exp(-(((s - 1) / 0.2) ** 2));
                let bowl = 0;
                if (s < 1) bowl = flat ? smooth(1, 0.72, s) : 1 - s * s;
                height[k] += depth * (rim * 0.42 - bowl);
                const apron = Math.exp(-((s / 1.5) ** 2));
                albedo[k] += fresh * (0.1 * apron + 0.06 * rim) + (1 - fresh) * (0.035 * rim - 0.03 * bowl);
            }
        }
    };
    let placed = 0;
    let tries = 0;
    while (placed < CRATERS && tries < CRATERS * 20) {
        tries += 1;
        // (Anywhere on the near side, evenly over the ground.)
        const cz = rand();
        const turn = rand() * Math.PI * 2;
        const ring = Math.sqrt(Math.max(0, 1 - cz * cz));
        const cx = Math.cos(turn) * ring;
        const cy = Math.sin(turn) * ring;
        const radius = Math.min(0.056, 0.007 / (rand() ** 0.66 + 0.02));
        const fresh = rand() < 0.14 ? 0.4 + rand() * 0.6 : 0;
        if (cz < 0.06) continue;
        seaAt(cx, cy, cz, at);
        if (at[0] < 0.01 && rand() > 0.16) continue;
        stamp(cx, cy, radius, fresh, radius > 0.03 && rand() < 0.5);
        placed += 1;
    }

    // The young craters, and their rays: thin streaks of bright dust, each of its own length.
    RAYED.forEach(([cx, cy, radius, run, bright, count], which) => {
        stamp(cx, cy, radius, 1, false);
        const frame = groundFrame(cx, cy);
        const rays = [];
        let longest = 0;
        for (let r = 0; r < count; r++) {
            const angle = ((r + rand() * 0.8) / count) * Math.PI * 2;
            const ray = {
                cos: Math.cos(angle),
                sin: Math.sin(angle),
                width: 0.006 + rand() * 0.012,
                run: run * (0.35 + rand() * rand() * 1.3),
                gain: 0.45 + rand() * 0.55,
            };
            longest = Math.max(longest, ray.run);
            rays.push(ray);
        }
        // (Past four of its longest ray's lengths a ray has faded to a fiftieth: nothing to draw.)
        const far = Math.max(longest * 4, radius * 6);
        const i0 = Math.max(0, Math.floor(indexOf(cx - far)));
        const i1 = Math.min(n - 1, Math.ceil(indexOf(cx + far)));
        const j0 = Math.max(0, Math.floor(indexOf(cy - far)));
        const j1 = Math.min(n - 1, Math.ceil(indexOf(cy + far)));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const k = j * n + i;
                if (!inDisc[k]) continue;
                pointAt(i, j, p);
                const dx = p[0] - frame.at[0];
                const dy = p[1] - frame.at[1];
                const dz = p[2] - frame.at[2];
                const u = dx * frame.east[0] + dy * frame.east[1] + dz * frame.east[2];
                const v = dx * frame.north[0] + dy * frame.north[1] + dz * frame.north[2];
                const dist = Math.hypot(u, v);
                if (dist > far || dist < radius * 0.9) continue;
                let light = 0;
                for (let r = 0; r < rays.length; r++) {
                    const ray = rays[r];
                    // (A streak of one width along its length, not a wedge: how far along the
                    // ray the point is, and how far to its side.)
                    const along = u * ray.cos + v * ray.sin;
                    if (along <= 0) continue;
                    const across = Math.abs(v * ray.cos - u * ray.sin) / ray.width;
                    if (across > 3) continue;
                    light += ray.gain * Math.exp(-across * across) * Math.exp(-dist / ray.run);
                }
                // The splash round the crater itself, and the rays broken along their length.
                const splash = Math.exp(-((dist / (radius * 2.6)) ** 2)) * 0.7;
                let lit = splash * 0.2;
                if (light > 1e-4) {
                    lit += light * 0.26 * (0.55 + 0.45 * noise3(p[0] * 19 + which * 7.7, p[1] * 19, p[2] * 19));
                }
                albedo[k] += bright * lit * smooth(radius * 0.9, radius * 1.6, dist);
            }
        }
    });

    // Slopes of the ground as the eye in front sees them: the map's east and north. Toward the
    // limb the ground turns away, so a slope along the radius is seen squeezed.
    const out = new Uint8Array(n * n * 4);
    const pack = (v) => Math.max(0, Math.min(255, Math.round(((v / MOON_SLOPE_RANGE) * 0.5 + 0.5) * 255)));
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const k = j * n + i;
            if (!inDisc[k]) continue;
            const iw = i > 0 && inDisc[k - 1] ? i - 1 : i;
            const ie = i < n - 1 && inDisc[k + 1] ? i + 1 : i;
            const js = j > 0 && inDisc[k - n] ? j - 1 : j;
            const jn = j < n - 1 && inDisc[k + n] ? j + 1 : j;
            let gx = ie > iw ? (height[j * n + ie] - height[j * n + iw]) / ((ie - iw) * texel) : 0;
            let gy = jn > js ? (height[jn * n + i] - height[js * n + i]) / ((jn - js) * texel) : 0;
            pointAt(i, j, p);
            const r = Math.hypot(p[0], p[1]);
            if (r > 1e-4) {
                const rx = p[0] / r;
                const ry = p[1] / r;
                const along = gx * rx + gy * ry;
                // (Seen squeezed by z once for the ground's own tilt and once for its foreshortening.)
                const kept = p[2] * p[2];
                gx += along * (kept - 1) * rx;
                gy += along * (kept - 1) * ry;
            }
            const o = k * 4;
            out[o] = Math.max(0, Math.min(255, Math.round((albedo[k] / MOON_ALBEDO_RANGE) * 255)));
            out[o + 1] = pack(gx);
            out[o + 2] = pack(gy);
            out[o + 3] = Math.round(clamp01(sea[k]) * 255);
        }
    }
    // The corners beyond the limb repeat the limb's own ground, level.
    for (let j = 0; j < n; j++) {
        const y = coordOf(j);
        for (let i = 0; i < n; i++) {
            const k = j * n + i;
            if (inDisc[k]) continue;
            const x = coordOf(i);
            const r = Math.hypot(x, y);
            const si = Math.max(0, Math.min(n - 1, Math.floor(indexOf(x / r))));
            const sj = Math.max(0, Math.min(n - 1, Math.floor(indexOf(y / r))));
            const from = (sj * n + si) * 4;
            const o = k * 4;
            out[o] = out[from];
            out[o + 1] = 128;
            out[o + 2] = 128;
            out[o + 3] = out[from + 3];
        }
    }
    return out;
}
