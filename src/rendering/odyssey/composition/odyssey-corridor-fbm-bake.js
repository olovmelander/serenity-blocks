// @ts-check
/**
 * @fileoverview THE CORRIDOR SHEETS' HAZE FIELD, as bytes: the tileable 5-octave `fbm2` field the
 * corridor's sheet material samples (odyssey-corridor-field.tsl.js, `getCorridorFbmTexture`).
 *
 * The corridor sheet field is a sum of 5-octave `fbm2` lobes. Re-deriving that per pixel every
 * frame was the corridor's single biggest fill cost, so one tileable scalar `fbm2` field is baked
 * over a generous UV domain and sampled three times in the shader (the three lobes the old
 * per-pixel path computed). The CPU FBM below is a faithful mirror of the TSL/GLSL `fbm2`
 * (shared/odyssey-tsl-noise.js): same hash21, same value-noise lattice, same rotation
 * mat2(0.80, 0.60, -0.60, 0.80), lacunarity 2.02, 5 octaves, amplitude 0.5, so the baked field
 * matches the live shader's look.
 *
 * It lives apart from the material, three-free (2026-12-11), so the world's bake can make it in
 * a worker and keep it across launches (odyssey-world-bake-noise.js): on the page's thread it
 * was 5.2 million noise reads at every launch, inside the director's setup. The arithmetic is
 * what it was, line for line.
 */

/**
 * `domain`: the field is baked over [0, domain] in sheet-UV units and wraps beyond it. The
 * largest recipe `scale` is ~4.6 and the largest in-shader lobe multiplier is `scale * 2.3`,
 * and `vUv` is in [0, 1], so the in-shader sample coordinate `vUv * scale * 2.3` can reach
 * ~10.6; a tileable bake keeps the wrap seam invisible in a low-frequency additive haze.
 */
export const CORRIDOR_FBM = Object.freeze({ size: 512, domain: 12 });

/** vec2 → [0,1) scalar hash — CPU mirror of TSL `hash21` / GLSL `od_hash21`. */
function cpuHash21(x, y) {
    // p3 = fract(vec3(x, y, x) * 0.1031)
    let p3x = x * 0.1031;
    let p3y = y * 0.1031;
    let p3z = x * 0.1031;
    p3x -= Math.floor(p3x);
    p3y -= Math.floor(p3y);
    p3z -= Math.floor(p3z);
    // p3 += dot(p3, p3.yzx + 33.33)
    const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
    p3x += d;
    p3y += d;
    p3z += d;
    // fract((p3.x + p3.y) * p3.z)
    const v = (p3x + p3y) * p3z;
    return v - Math.floor(v);
}

/** Smooth 2D value noise in ~[0,1] — CPU mirror of TSL `noise2` / GLSL `od_noise2`. */
function cpuNoise2(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3.0 - 2.0 * fx);
    const uy = fy * fy * (3.0 - 2.0 * fy);
    const a = cpuHash21(ix, iy);
    const b = cpuHash21(ix + 1, iy);
    const c = cpuHash21(ix, iy + 1);
    const d = cpuHash21(ix + 1, iy + 1);
    const ab = a + (b - a) * ux;
    const cd = c + (d - c) * ux;
    return ab + (cd - ab) * uy;
}

/** 5-octave FBM — CPU mirror of TSL/GLSL `fbm2` (rot+2.02, amp 0.5). */
function cpuFbm2(xIn, yIn) {
    let value = 0.0;
    let amplitude = 0.5;
    let px = xIn;
    let py = yIn;
    for (let i = 0; i < 5; i += 1) {
        value += amplitude * cpuNoise2(px, py);
        // rot * p * 2.02 ; rot = mat2(0.80, 0.60, -0.60, 0.80)
        const rx = px * 0.80 + py * -0.60;
        const ry = px * 0.60 + py * 0.80;
        px = rx * 2.02;
        py = ry * 2.02;
        amplitude *= 0.5;
    }
    return value;
}

/**
 * The field: size x size bytes, 8-bit (`fbm2` is ~[0, 0.97], well inside a unit-normalised byte,
 * and the haze is low-frequency so 1/255 precision is invisible). To make it tile across the
 * [0, domain] period, the four corner copies are blended (toroidal wrap) so opposite edges
 * match: a standard tileable-FBM trick.
 * @param {{ size: number, domain: number }} [spec]
 * @returns {Uint8Array}
 */
export function bakeCorridorFbmData(spec = CORRIDOR_FBM) {
    const { size } = spec;
    const data = new Uint8Array(size * size);
    const period = spec.domain;

    for (let j = 0; j < size; j += 1) {
        const v = (j / size) * period; // 0..period (exclusive of period)
        for (let i = 0; i < size; i += 1) {
            const u = (i / size) * period;
            // Toroidal blend of four phase-shifted copies so the [0,period] field tiles.
            const wu = u / period; // 0..1 blend weight
            const wv = v / period;
            const f00 = cpuFbm2(u, v);
            const f10 = cpuFbm2(u - period, v);
            const f01 = cpuFbm2(u, v - period);
            const f11 = cpuFbm2(u - period, v - period);
            const top = f00 * (1 - wu) + f10 * wu;
            const bot = f01 * (1 - wu) + f11 * wu;
            const value = top * (1 - wv) + bot * wv;
            const byte = Math.max(0, Math.min(255, Math.round(value * 255)));
            data[j * size + i] = byte;
        }
    }
    return data;
}

/** @type {?Uint8Array} */
let cached = null;

/** The default field, baked once a session unless one baked elsewhere was handed in first. */
export function getCorridorFbmData() {
    if (!cached) cached = bakeCorridorFbmData();
    return cached;
}

/**
 * Take a field baked elsewhere (the world's bake: a worker's, or the copy kept across launches)
 * in place of baking it here. Only the default field's size is taken, and only while this
 * session has none: a field already in use is never swapped under its texture.
 * @param {unknown} data
 * @returns {boolean} whether it was taken
 */
export function seedCorridorFbmData(data) {
    if (cached || !(data instanceof Uint8Array) || data.length !== CORRIDOR_FBM.size * CORRIDOR_FBM.size) return false;
    cached = data;
    return true;
}

/** Forget the session's field (tests). */
export function forgetCorridorFbmData() {
    cached = null;
}
