/**
 * Vesper Chrysalis — shared TSL building blocks.
 *
 * Rules (from the fleet's perf sweeps):
 *  - no `mx_noise_*` anywhere (a DXC compile pathology on this project's Windows machines): noise
 *    is ONE tileable half-float fBm texture baked on the CPU, hashes are hash-without-sine;
 *  - helpers that are pure functions of their arguments carry `setLayout` (emitted once); helpers
 *    that read uniforms or the noise texture are plain JS functions that build nodes inline;
 *  - every surface shades itself (MeshBasicNodeMaterial): the evening's light is the sky function
 *    below, read along a normal or a mirror ray, plus the light the gameplay makes;
 *  - everything is scene-linear and unbounded (HDR): the post stack owns the tone map.
 *
 * The whole distance is ONE function of a direction, `vcBackdrop`: the dusk gradient, the day's
 * last light, the stars, the ringed world, the evening star, the aurora, the clouds and the
 * mountain ranges with the mist at their feet. The sky dome draws it along the view ray and the
 * lake draws it along its mirror ray, so the reflection is exact, costs no second render and
 * bends with every ripple.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    atan,
    clamp,
    cos,
    cross as crossOf,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    normalize,
    sin,
    smoothstep,
    sqrt,
    step,
    texture,
    uniform,
    vec2,
    vec3,
} from 'three/tsl';

import {
    PLANET,
    RING_SLOTS,
    SUN,
    HEART,
    STALK,
    SWELL_SLOTS,
    TAU,
    THREAD_PULSES,
    VESPER,
    VESPER_PALETTES,
    mulberry32,
    skyDirection,
} from './vesper-chrysalis-core.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

export * from './vesper-chrysalis-core.js';

// ── Hashes (GPU) ────────────────────────────────────────────────────────────────

/** float → [0,1) */
export const vcHash11 = /* @__PURE__ */ Fn(([pIn]) => {
    const p = fract(float(pIn).mul(0.1031)).toVar();
    p.mulAssign(p.add(33.33));
    p.mulAssign(p.add(p));
    return fract(p);
}).setLayout({ name: 'vc_hash11', type: 'float', inputs: [{ name: 'pIn', type: 'float' }] });

/** vec2 → [0,1) */
export const vcHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'vc_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec3 → [0,1)³ */
export const vcHash33 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yxz.add(33.33)));
    return fract(p3.xxy.add(p3.yxx).mul(p3.zyx));
}).setLayout({ name: 'vc_hash33', type: 'vec3', inputs: [{ name: 'pIn', type: 'vec3' }] });

// ── Small maths ─────────────────────────────────────────────────────────────────

/** Rec.709 luminance. */
export const vcLuma = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));

/** Max of three channels. */
export const vcMax3 = (c) => max(c.x, max(c.y, c.z));

/** (1 − |x|)² inside |x| < 1, else 0: a cheap bell with compact support. */
export const vcBell = (x) => {
    const k = max(float(1.0).sub(abs(x)), 0.0);
    return k.mul(k);
};

/** x⁵ by products (a `pow` whose base strays below zero is a NaN). */
export const vcPow5 = (x) => {
    const x2 = x.mul(x);
    return x2.mul(x2).mul(x);
};

/** Schlick's Fresnel for a clamped cosine. */
export const vcFresnel = (cosine, f0 = 0.04) => float(f0)
    .add(float(1 - f0).mul(vcPow5(float(1.0).sub(clamp(cosine, 0.0, 1.0)))));

// ── The noise texture ───────────────────────────────────────────────────────────

export const NOISE_SIZE = 256;

/** How long one slice of the noise bake runs before it yields to the page (ms). */
const NOISE_SLICE_MS = 8;

/**
 * Periodic fBm gradient noise, four decorrelated channels stretched to [0, 1].
 * @returns {Float32Array} size × size × 4
 */
export function bakeNoise(seed = 9127, size = NOISE_SIZE) {
    return drainSteps(bakeNoiseSteps(seed, size));
}

/**
 * `bakeNoise` as steps (the world's build breathes between them: shared/build-steps.js): the same
 * field from the same draws, yielding between rows once a slice has run NOISE_SLICE_MS. In one
 * task it held Vesper's first-visit switch 18 ms (2026-10-31).
 * @returns {Generator<string, Float32Array>} size × size × 4
 */
export function* bakeNoiseSteps(seed = 9127, size = NOISE_SIZE) {
    const clock = stepClock(NOISE_SLICE_MS);
    const n = size;
    const rand = mulberry32(seed);
    const base = new Float32Array(n * n * 4);
    const field = new Float32Array(n * n);
    const fade = (v) => v * v * v * (v * (v * 6 - 15) + 10);
    for (let c = 0; c < 4; c++) {
        field.fill(0);
        let amp = 1;
        for (let o = 0; o < 5; o++) {
            const period = 4 << o;
            const gx = new Float32Array(period * period);
            const gy = new Float32Array(period * period);
            for (let i = 0; i < gx.length; i++) {
                const a = rand() * TAU;
                gx[i] = Math.cos(a);
                gy[i] = Math.sin(a);
            }
            const scale = period / n;
            for (let y = 0; y < n; y++) {
                const fy = y * scale;
                const y0 = Math.floor(fy);
                const ty = fy - y0;
                const y1 = (y0 + 1) % period;
                const sy = fade(ty);
                for (let x = 0; x < n; x++) {
                    const fx = x * scale;
                    const x0 = Math.floor(fx);
                    const tx = fx - x0;
                    const x1 = (x0 + 1) % period;
                    const sx = fade(tx);
                    const i00 = y0 * period + x0;
                    const i10 = y0 * period + x1;
                    const i01 = y1 * period + x0;
                    const i11 = y1 * period + x1;
                    const d00 = gx[i00] * tx + gy[i00] * ty;
                    const d10 = gx[i10] * (tx - 1) + gy[i10] * ty;
                    const d01 = gx[i01] * tx + gy[i01] * (ty - 1);
                    const d11 = gx[i11] * (tx - 1) + gy[i11] * (ty - 1);
                    const top = d00 + (d10 - d00) * sx;
                    const bottom = d01 + (d11 - d01) * sx;
                    field[y * n + x] += (top + (bottom - top) * sy) * amp;
                }
                if (clock.due()) {
                    yield 'noise';
                    clock.restart();
                }
            }
            amp *= 0.5;
        }
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < field.length; i++) {
            if (field[i] < lo) lo = field[i];
            if (field[i] > hi) hi = field[i];
        }
        const inv = 1 / Math.max(1e-6, hi - lo);
        for (let i = 0; i < field.length; i++) base[i * 4 + c] = (field[i] - lo) * inv;
    }
    return base;
}

/** Bilinear, wrapping read of one channel of a baked noise field (the CPU twin of a fetch). */
export function sampleNoise(field, size, x, y, channel = 0) {
    const fx = (((x % 1) + 1) % 1) * size - 0.5;
    const fy = (((y % 1) + 1) % 1) * size - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const at = (ix, iy) => field[((((iy % size) + size) % size) * size + (((ix % size) + size) % size)) * 4 + channel];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return top + (bottom - top) * ty;
}

/**
 * The noise field as a tileable half-float texture with a CPU-built mip chain (the lake reads it
 * at grazing angles; generating half-float mips on the GPU is not portable to every WebGL2
 * device).
 */
export function createNoiseTexture(field, size = NOISE_SIZE) {
    const mipmaps = [];
    let level = field;
    let w = size;
    for (;;) {
        const half = new Uint16Array(level.length);
        for (let i = 0; i < level.length; i++) half[i] = THREE.DataUtils.toHalfFloat(level[i]);
        mipmaps.push({ data: half, width: w, height: w });
        if (w === 1) break;
        const nw = w >> 1;
        const next = new Float32Array(nw * nw * 4);
        for (let y = 0; y < nw; y++) {
            for (let x = 0; x < nw; x++) {
                const a = (y * 2 * w + x * 2) * 4;
                const b2 = a + 4;
                const c2 = a + w * 4;
                const d2 = c2 + 4;
                const o = (y * nw + x) * 4;
                for (let c = 0; c < 4; c++) {
                    next[o + c] = (level[a + c] + level[b2 + c] + level[c2 + c] + level[d2 + c]) * 0.25;
                }
            }
        }
        level = next;
        w = nw;
    }
    const tex = new THREE.DataTexture(mipmaps[0].data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mipmaps = mipmaps;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.name = 'vesper-chrysalis-noise';
    tex.needsUpdate = true;
    return tex;
}

// ── The sky's fixed geometry (constants baked into the shaders) ─────────────────

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A tangent frame about a direction: [right, up] as seen by a viewer looking along it. */
const frameOf = (f) => {
    const right = unit(cross(f, [0, 1, 0]));
    return [right, cross(right, f)];
};
const lit = (a) => vec3(a[0], a[1], a[2]);

export const SUN_DIR = Object.freeze(skyDirection(SUN.azimuth, SUN.elevation));
const SUN_FLAT = (() => {
    const l = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
    return [SUN_DIR[0] / l, SUN_DIR[2] / l];
})();

export const PLANET_DIR = Object.freeze(skyDirection(PLANET.azimuth, PLANET.elevation));
const [PLANET_X, PLANET_Y] = frameOf(PLANET_DIR);
const PLANET_TAN = Math.tan(PLANET.radius);
const RING_COS = Math.cos(PLANET.ringLean);
const RING_SIN = Math.sin(PLANET.ringLean);
const RING_K = PLANET.ringOpen;
const RING_S = Math.sqrt(1 - RING_K * RING_K);
const PLANET_SUN_FLAT = unit([dot3(SUN_DIR, PLANET_X), dot3(SUN_DIR, PLANET_Y), 0]);

/**
 * The sun as the ringed world sees it, `behind` (0..1) of the way round behind it: its light
 * comes from where the sun set, but from further behind than the true angle (a thin crescent
 * reads as a world at dusk, a fat one as a ball). Written in (right, up, toward the viewer) into
 * `planet`, and in the rings' own frame (major axis, minor axis, toward the viewer) into `ring`.
 */
export function planetSunAt(behind, planet = [0, 0, 0], ring = [0, 0, 0]) {
    const b = Math.max(0, Math.min(0.98, behind));
    const side = Math.sqrt(1 - b * b);
    planet[0] = PLANET_SUN_FLAT[0] * side;
    planet[1] = PLANET_SUN_FLAT[1] * side;
    planet[2] = -b;
    ring[0] = planet[0] * RING_COS + planet[1] * RING_SIN;
    ring[1] = -planet[0] * RING_SIN + planet[1] * RING_COS;
    ring[2] = planet[2];
    return planet;
}
const RING_SUN_REST = [0, 0, 0];
const PLANET_SUN_REST = planetSunAt(0.8, [0, 0, 0], RING_SUN_REST);

/** The two moons: how far out they ride (planet radii), their size, their pace and where they start. */
const MOONS = [
    {
        far: 3.05, size: 0.124, pace: 7, start: 0.33, tint: [0.92, 0.84, 0.78],
    },
    {
        far: 3.95, size: 0.083, pace: -4, start: 0.32, tint: [0.78, 0.84, 0.95],
    },
];

const [SUN_X, SUN_Y] = frameOf(SUN_DIR);
/** The pole the stars wheel about, and the plane the river of stars lies in. */
const POLE = unit([-0.28, 0.62, -0.73]);
const RIVER = unit([-0.44, 0.89, 0.36]);

export const VESPER_DIR = Object.freeze(skyDirection(VESPER.azimuth, VESPER.elevation));
const [VESPER_X, VESPER_Y] = frameOf(VESPER_DIR);

/** Where the last light lies: on the horizon over the place the sun went down. */
export const GLOW_DIR = Object.freeze((() => {
    const flat = Math.hypot(SUN_DIR[0], SUN_DIR[2]);
    const lift = 0.05;
    const l = Math.hypot(1, lift);
    return [SUN_DIR[0] / flat / l, lift / l, SUN_DIR[2] / flat / l];
})());

// ── Shared uniforms ─────────────────────────────────────────────────────────────

const v3 = (a) => uniform(new THREE.Vector3(a[0], a[1], a[2]));

/**
 * Every uniform the evening's materials share. The world owns the values; materials only read.
 * @param {{ noise: THREE.Texture, dusk?: THREE.Texture, loaded?: boolean }} textures
 */
export function createVesperUniforms(textures) {
    const p = VESPER_PALETTES[0];
    const u = {
        time: uniform(0),
        // Level and perfect-clear births, motion with flash scaling, flash scaling.
        celebration: uniform(new THREE.Vector4(-100, -100, 1, 1)),
        viewport: uniform(new THREE.Vector2(1920, 1080)),
        /** Radians one pixel subtends at the centre of the frame (edges drawn in the sky function). */
        pixelAngle: uniform(0.001),
        /** 0..1: the chrysalis's charge (combo). */
        power: uniform(0),
        /** 0..1.3: the overdrive after a four-line clear. */
        surge: uniform(0),
        /** Gain on every light the evening makes: a four-line clear holds its breath (→ 0.15). */
        breath: uniform(1),
        /** 0..1: how awake the chrysalis is (its inner light and the reach of its cracks). */
        wake: uniform(0.12),
        crack: uniform(0),
        starDir: v3(VESPER_DIR),
        starX: v3(VESPER_X),
        starY: v3(VESPER_Y),
        // High cirrus, cold light in the upper air, stillness, and dew.
        weather: uniform(new THREE.Vector4()),
        sleep: uniform(0),
        shellPhase: uniform(new THREE.Vector4(0, 0, 1, 1)), // ripe, opened, left, size
        hatch: uniform(new THREE.Vector4()), // pressing, away, spinning, star
        airborne: uniform(0),
        clearBeat: uniform(new THREE.Vector4(-100, 0, 0, 0)),
        butterfly: uniform(new THREE.Vector4()), // xyz and light
        silk: v3([0.08, 1.14, 1.28]),
        velvet: v3([0.26, 0.08, 0.93]),
        jewel: v3([1.65, 0.46, 0.085]),
        pattern: uniform(new THREE.Vector4(10, 0.5, 0.1, 0)),
        /** The chain, for what counts steps (the diadem). */
        combo: uniform(0),
        /** 0..1: how far into the night (stars), and the aurora's strength (0..1.6). */
        night: uniform(p.night),
        aurora: uniform(0),
        /** How far the clouds have drifted, and the slow clock everything unhurried runs on. */
        cloudDrift: uniform(0),
        drift: uniform(0),
        // The palette (scene-linear), eased by the world between levels.
        zenith: v3(p.zenith),
        mid: v3(p.mid),
        horizon: v3(p.horizon),
        far: v3(p.far),
        glow: v3(p.glow),
        cloudLit: v3(p.cloudLit),
        cloudShade: v3(p.cloudShade),
        haze: v3(p.haze),
        range: v3(p.range),
        deep: v3(p.deep),
        crystal: v3(p.crystal),
        shell: v3(p.shell),
        core: v3(p.core),
        wingRoot: v3(p.wingRoot),
        wingMid: v3(p.wingMid),
        wingEdge: v3(p.wingEdge),
        auroraA: v3(p.auroraA),
        auroraB: v3(p.auroraB),
        /** What the chrysalis last took in: a colour, and how much of it is left (0..1). */
        fed: uniform(new THREE.Vector4(1, 0.7, 0.4, 0)),
        /**
         * How hot play runs (src/themes/shared/gameplay-surge.js): (level 0..1, fever 0..1, the
         * gold a back-to-back lays in the wings' veins 0..~1.2, the evening star's flare 0..~2).
         */
        heat: uniform(new THREE.Vector4(0, 0, 0, 0)),
        // ── The wings ──
        /** (how far unfurled 0..1, stroke angle, how far fallen to dust 0..1, flash). */
        wing: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** (hind eyes open 0..1, fore eyes open 0..1, radiance past full 0..1, _). */
        eyes: uniform(new THREE.Vector4(0, 0, 0, 0)),
        // ── Events ──
        /** 1 while any ring / swell / thread pulse is still running (the loops are skipped at rest). */
        ringsLive: uniform(0),
        swellLive: uniform(0),
        pulsesLive: uniform(0),
        /** Ring slots: (x, z, birth time, strength) + (colour, reach as a fraction of RING_REACH). */
        ringA: [],
        ringC: [],
        /** Swell slots: (birth time, fronts, strength, sunfire 0..1) + colour. */
        swellA: [],
        swellC: [],
        /** Thread pulse slots: (birth time, side −1 | 0 | +1, strength, _) + colour. */
        pulseA: [],
        pulseC: [],
        // ── The chrysalis's pose ──
        /** Where it hangs from (the top of its stalk), and its own axes in the world. */
        relicAt: uniform(new THREE.Vector3(STALK[0], STALK[1], STALK[2])),
        relicX: uniform(new THREE.Vector3(1, 0, 0)),
        relicY: uniform(new THREE.Vector3(0, 1, 0)),
        relicZ: uniform(new THREE.Vector3(0, 0, 1)),
        /** The centre of its light in the world (it swings with the chrysalis). */
        relicHeart: uniform(new THREE.Vector3(HEART[0], HEART[1], HEART[2])),
        /** How far the chrysalis hangs from its place at rest (it stands clear of the board). */
        perch: uniform(new THREE.Vector3(0, 0, 0)),
        /** Where the wings hang: (offset x, y, z from their place at rest, scale on their span). */
        wingMount: uniform(new THREE.Vector4(0, 0, 0, 1)),
        /** (heartbeat phase 0..1, how hard what is inside stirs 0..1, a twitch's flare 0..1, _). */
        beat: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** The light the lanterns on the lake throw up from below (rgb). */
        lakeLight: uniform(new THREE.Vector3(0, 0, 0)),
        // ── The sky's own clockwork ──
        /** The stars wheel about the pole: (cos, sin) of how far they have turned. */
        skyTurn: uniform(new THREE.Vector2(1, 0)),
        /** The shafts the set sun still throws up the sky (0..1.5). */
        rays: uniform(0.5),
        /** Where the sun stands for the ringed world, in its own frame and in its rings' frame. */
        planetSun: uniform(new THREE.Vector3(PLANET_SUN_REST[0], PLANET_SUN_REST[1], PLANET_SUN_REST[2])),
        ringSun: uniform(new THREE.Vector3(RING_SUN_REST[0], RING_SUN_REST[1], RING_SUN_REST[2])),
        /** How far the ringed world has turned (turns), and its moons with it. */
        planetSpin: uniform(0),
        /** How much of the sky the clouds take (−0.08 thin .. 0.12 heavy). */
        cloudCover: uniform(0),
        // ── What crosses the lake ──
        /** A gust: (heading x, heading z, when it set out, how hard it ruffles). */
        gust: uniform(new THREE.Vector4(1, 0, -100, 0)),
        /** A whirl stirred into the water: (x, z, when, how strong) and its colour. */
        whirl: uniform(new THREE.Vector4(0, -70, -100, 0)),
        whirlTint: uniform(new THREE.Vector3(1, 1, 1)),
        /** A lotus of light that opens on the lake: (x, z, when, how strong). */
        lotus: uniform(new THREE.Vector4(0, -64, -100, 0)),
        // ── What lives over the water ──
        /** The moths round the chrysalis: (the share of them about 0..1, how close a chain draws them 0..1, _, _). */
        flutter: uniform(new THREE.Vector4(0.4, 0, 0, 0)),
        /** A burst of them out of the chrysalis: (when, how strong 0..1, _, _). */
        burst: uniform(new THREE.Vector4(-100, 0, 0, 0)),
        /** The fireflies' manners: (gathered into swarms, flashing in step, rising, drawn into a whirl) each 0..1. */
        flies: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** What scatters the fireflies: (x, z of where it struck, _, how far they are thrown now). */
        flyScatter: uniform(new THREE.Vector4(0, -64, 0, 0)),
        /** How far each kind of lily stands open by itself now (kind 0, 1, 2, _). */
        tide: uniform(new THREE.Vector4(0.5, 0.1, 0, 0)),
        /** A wave of opening that crosses the lake: (heading x, heading z, when it set out, how far it opens them). */
        bloomWave: uniform(new THREE.Vector4(1, 0, -100, 0)),
        /** A chime through the crystal: (when it rang, how hard, _, _) and its colour. */
        chime: uniform(new THREE.Vector4(-100, 0, 0, 0)),
        chimeTint: uniform(new THREE.Vector3(1, 1, 1)),
        noiseTex: textures.noise,
        hasDusk: uniform(textures.loaded ? 1 : 0),
        dusk: (st) => texture(textures.dusk ?? textures.noise, st),
    };
    for (let i = 0; i < RING_SLOTS; i++) {
        u.ringA.push(uniform(new THREE.Vector4(0, 0, -100, 0)));
        u.ringC.push(uniform(new THREE.Vector4(1, 1, 1, 1)));
    }
    for (let i = 0; i < SWELL_SLOTS; i++) {
        u.swellA.push(uniform(new THREE.Vector4(-100, 1, 0, 0)));
        u.swellC.push(uniform(new THREE.Vector3(1, 1, 1)));
    }
    for (let i = 0; i < THREAD_PULSES; i++) {
        u.pulseA.push(uniform(new THREE.Vector4(-100, 0, 0, 0)));
        u.pulseC.push(uniform(new THREE.Vector3(1, 1, 1)));
    }
    u.noise = (st) => texture(u.noiseTex, st);
    return u;
}

/** A scene part: what the world adds, hides and disposes. */
export function vcPart(name, geometry, material, renderOrder = 0, extra = {}) {
    const mesh = extra.mesh || new THREE.Mesh(geometry, material);
    mesh.name = name;
    // A Group's renderOrder outranks its children's own (three sorts by it first): a part made
    // of several draws keeps the order on each of them instead.
    if (!mesh.isGroup) mesh.renderOrder = renderOrder;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return {
        mesh, geometry, material, ...extra,
    };
}

// ── The evening's light ─────────────────────────────────────────────────────────

/** 0..1: how nearly a direction points (in plan) at the place the sun went down. */
export const vcToward = (dir) => {
    const flat = dir.xz.div(max(length(dir.xz), 1e-4));
    return dot(flat, vec2(SUN_FLAT[0], SUN_FLAT[1])).mul(0.5).add(0.5);
};

/**
 * The sky a direction ends in, without anything that stands in it: the gradient from the zenith
 * down to the horizon, which is rose toward the set sun and dusky opposite it, and the day's
 * last light lying on the horizon there. Every material uses it: as the colour of distance, as
 * the light a surface gathers from the side it faces, as what a facet mirrors.
 */
export const vcSkyBase = (u, dir) => {
    const up = clamp(dir.y, 0.0, 1.0);
    const toward = vcToward(dir);
    const t2 = toward.mul(toward);
    const t4 = t2.mul(t2);
    const t8 = t4.mul(t4);
    const t32 = t8.mul(t8).mul(t8).mul(t8);
    const low = mix(u.far, u.horizon, t4);
    const rise = sqrt(up);
    const g1 = mix(low, u.mid, smoothstep(0.0, 0.4, rise));
    const grad = mix(g1, u.zenith, smoothstep(0.28, 0.9, rise));
    // The afterglow: a wide low wash, a taller dome where the sun went down, a hot line under it.
    const after = u.glow.mul(
        t8.mul(0.12).mul(exp(up.mul(-8.0)))
            .add(t32.mul(0.55).mul(exp(up.mul(-5.4))))
            .add(t32.mul(t32).mul(0.9).mul(exp(up.mul(-13.0)))),
    );
    // A band of light lies on the horizon itself, all the way round.
    const band = low.mul(exp(up.mul(-16.0))).mul(0.42);
    return grad.add(after).add(band).mul(u.breath.mul(0.4).add(0.6));
};

/**
 * The light a surface with normal `n` gathers from the sky: the sky function read a little above
 * the way the surface faces, warm on the side that looks at the afterglow.
 */
export const vcSkyLight = (u, n) => {
    const d = normalize(vec3(n.x, max(n.y, 0.0).add(0.4), n.z));
    return vcSkyBase(u, d).mul(n.y.mul(0.3).add(0.7));
};

/** The mist that lies on the far water and at the mountains' feet, seen along a direction. */
export const vcHaze = (u, dir) => {
    const toward = vcToward(dir);
    const t4 = toward.mul(toward).mul(toward).mul(toward);
    return mix(u.haze, u.glow.mul(0.9).add(u.haze.mul(0.4)), t4.mul(t4).mul(0.6)).mul(t4.mul(0.5).add(0.5))
        .mul(u.breath.mul(0.4).add(0.6));
};

/**
 * The evening along a direction as cut stone mirrors it: the sky above, and below the horizon the
 * lake's own mirror of it, a shade darker, with the lanterns' light coming up from the water.
 */
export const vcEvening = (u, d) => {
    const down = smoothstep(0.0, -0.3, d.y);
    return vcSkyBase(u, normalize(vec3(d.x, abs(d.y).add(0.02), d.z))).mul(float(1.0).sub(down.mul(0.4)))
        .add(u.lakeLight.mul(down).mul(0.55));
};

/** x raised to 2^n by squaring (a `pow` whose base strays below zero is a NaN). */
export const vcPow2n = (x, n) => {
    let v = x;
    for (let i = 0; i < n; i++) v = v.mul(v);
    return v;
};

/**
 * The evening's own lamps as cut crystal finds them along a direction: the last light on the
 * horizon (a broad lobe), the ringed world (a soft one) and the evening star (a pin). A facet
 * that turns one of them to the eye flashes; everything else of the sky is vcSkyBase.
 */
export const vcGemLights = (u, d) => {
    const g = clamp(dot(d, lit(GLOW_DIR)), 0.0, 1.0);
    const s = clamp(dot(d, u.starDir), 0.0, 1.0);
    const p = clamp(dot(d, lit(PLANET_DIR)), 0.0, 1.0);
    const glow = u.glow.mul(vcPow2n(g, 4).mul(vcPow2n(g, 3)).mul(2.6));
    const star = vec3(1.0, 0.93, 0.82).mul(vcPow2n(s, 9).mul(u.heat.w.mul(0.6).add(1.0)).mul(30.0));
    const world = u.glow.mul(0.5).add(vec3(0.75, 0.66, 0.58)).mul(vcPow2n(p, 6).mul(1.5));
    return glow.add(star).add(world).mul(u.breath);
};

/**
 * Everything at a distance, along a direction. Call inside a `Fn` (it declares variables).
 * @param {object} u
 * @param {*} dirIn  unit direction; anything below the horizon reads the horizon
 * @param {object} [opts]
 * @param {boolean} [opts.lite=false]   no stars, no aurora rays, one cloud octave (low tiers' mirror)
 * @param {number} [opts.soft=1]        edge softness multiplier (the mirror's edges are softer)
 */
export const vcBackdrop = (u, dirIn, opts = {}) => {
    const lite = opts.lite === true;
    const soft = opts.soft ?? 1;
    const dir = vec3(dirIn).toVar();
    const up = clamp(dir.y, 0.0, 1.0).toVar();
    const horiz = max(length(dir.xz), 1e-4).toVar();
    /** tan(elevation), and the azimuth (0 = straight ahead, + to the right). */
    const el = max(dir.y, 0.0).div(horiz).toVar();
    const az = atan(dir.x, dir.z.negate()).toVar();
    const toward = vcToward(dir).toVar();
    const t4 = toward.mul(toward).mul(toward).mul(toward).toVar();
    const aa = u.pixelAngle.mul(1.4 * soft).toVar();

    const col = vcSkyBase(u, vec3(dir.x, up, dir.z)).toVar();
    const cool = smoothstep(0.11, 0.56, up).mul(u.weather.y);
    col.assign(mix(col, col.mul(vec3(0.49, 0.82, 1.24)).add(vec3(0.006, 0.012, 0.034)), cool));
    const blueHour = smoothstep(0.48, 0.96, u.night).mul(smoothstep(0.065, 0.29, up)).toVar();
    col.mulAssign(mix(vec3(1), vec3(0.27, 0.31, 0.61), blueHour));
    // Narrow band of molten light trapped under the last clouds.
    const sunset = vcBell(az.sub(SUN.azimuth).div(0.35)).mul(exp(up.mul(-12)));
    col.addAssign(mix(u.glow, vec3(1, 0.82, 0.5), 0.34).mul(sunset).mul(float(1).sub(u.night)).mul(1.34));
    // A low notch between the mountains holds the last point of sunlight.
    const duskSun = float(1).sub(smoothstep(0.39, 0.85, u.night)).toVar();
    const pin = vec2(az.sub(SUN.azimuth), el.sub(0.054).mul(1.38)).toVar();
    const corona = exp(length(pin).mul(-17)).mul(duskSun);
    col.addAssign(vec3(1.0, 0.63, 0.24).mul(corona).mul(1.36));
    /** 1 where nothing stands between the viewer and the stars. */
    const open = float(1.0).toVar();

    // ── The ringed world ──
    // Keep the planet's disc on the visible strip to the left of a tall board.
    const narrow = float(1).sub(smoothstep(0.44, 0.76, u.viewport.x.div(max(1, u.viewport.y)))).toVar();
    const yaw = narrow.mul(0.06);
    const planetRay = vec3(
        dir.x.mul(cos(yaw)).add(dir.z.mul(sin(yaw))),
        dir.y,
        dir.z.mul(cos(yaw)).sub(dir.x.mul(sin(yaw))),
    ).toVar();
    const cp = dot(planetRay, lit(PLANET_DIR)).toVar();
    const levelAge = u.time.sub(u.celebration.x).toVar();
    const crownAge = u.time.sub(u.celebration.y).toVar();
    const rising = smoothstep(0, 0.58, levelAge).mul(float(1).sub(smoothstep(1.05, 3.9, levelAge)))
        .mul(u.celebration.z).toVar();
    If(cp.greaterThan(Math.cos(PLANET.radius * (MOONS[1].far + 0.4))), () => {
        const radius = float(PLANET_TAN).mul(float(1).sub(narrow.mul(0.39))).toVar();
        const q = vec2(dot(planetRay, lit(PLANET_X)), dot(planetRay, lit(PLANET_Y))).div(cp.mul(radius)).toVar();
        const r2 = dot(q, q).toVar();
        const edge = aa.div(radius).mul(1.2).toVar();
        const sunCol = u.glow.mul(0.55).add(vec3(0.75, 0.66, 0.58)).toVar();
        If(r2.lessThan((PLANET.ringOut + 0.4) ** 2), () => {
            const disc = float(1.0).sub(smoothstep(float(1.0).sub(edge), float(1.0).add(edge), sqrt(r2))).toVar();
            const nz = sqrt(max(float(1.0).sub(r2), 0.0)).toVar();
            // In the rings' frame: major axis, minor axis, toward the viewer.
            const qr = vec2(
                q.x.mul(RING_COS).add(q.y.mul(RING_SIN)),
                q.y.mul(RING_COS).sub(q.x.mul(RING_SIN)),
            ).toVar();
            const sun = u.ringSun;
            const nr = vec3(qr.x, qr.y, nz);
            const day = dot(nr, sun).toVar();
            // Bands of cloud run round the axis the rings turn about; the world turns under them,
            // and the bands are not ruled lines: they wander, and one storm rides in them.
            const lat = qr.y.mul(RING_S).add(nz.mul(RING_K)).toVar();
            const lon = atan(qr.x, qr.y.mul(RING_K).sub(nz.mul(RING_S))).div(TAU).add(u.planetSpin).toVar();
            const swirl = lite ? vec3(0.5) : u.noise(vec2(lon.mul(2.0), lat.mul(0.6).add(0.41))).rgb.toVar();
            const bands = u.noise(vec2(lat.mul(0.42).add(0.2).add(swirl.g.sub(0.5).mul(0.03)), 0.63)).toVar();
            const belt = smoothstep(0.3, 0.7, bands.r).mul(0.7).add(bands.g.mul(0.3)).add(swirl.r.sub(0.5).mul(0.22));
            const stormAt = vec2(fract(lon.add(0.31)).sub(0.5).div(0.07), lat.add(0.24).div(0.085));
            const storm = exp(dot(stormAt, stormAt).negate());
            const albedo = mix(
                u.mid.mul(1.2).add(u.horizon.mul(0.4)).add(0.1),
                u.cloudLit.mul(0.6).add(vec3(0.42, 0.36, 0.32)),
                clamp(belt, 0.0, 1.0),
            ).add(u.cloudLit.mul(storm).mul(0.5));
            const shade = smoothstep(-0.06, 0.42, day);
            // The night side is the sky's own colour, a little darker: the air is in front of it.
            const stripe = sin(lat.mul(84).add(swirl.r.mul(7))).mul(0.5).add(0.5);
            const stratus = belt.mul(0.61).add(stripe.mul(0.18)).add(swirl.g.mul(0.21));
            const duskBand = smoothstep(0.2, 0.8, stratus.add(swirl.b.sub(0.5).mul(0.26)));
            const blue = mix(vec3(0.009, 0.008, 0.045), u.crystal.mul(0.18), duskBand);
            const night = col.mul(0.12).add(blue.mul(nz.mul(0.48).add(0.16)))
                .add(u.mid.mul(storm.mul(0.32))).add(u.cloudLit.mul(0.035).mul(smoothstep(-0.65, 0, day)));
            const limb = float(1.0).sub(nz);
            const air = sunCol.mul(limb.mul(limb).mul(limb)).mul(smoothstep(-0.3, 0.25, day)).mul(1.5);
            const rim = exp(abs(r2.sub(1)).mul(-26)).mul(smoothstep(-0.74, 0.37, day));
            const terminator = smoothstep(-0.18, 0.17, day).mul(float(1).sub(shade));
            const body = mix(night, albedo.mul(sunCol).mul(stratus.mul(0.67).add(1.04)), shade)
                .add(u.glow.mul(terminator).mul(0.54)).add(air)
                .add(u.crystal.mul(limb.mul(limb)).mul(0.19));
            col.addAssign(u.crystal.mul(rim).mul(0.21));
            col.assign(mix(col, body, disc));
            open.assign(float(1.0).sub(disc));

            // The rings: a flat annulus about the planet, seen nearly edge on.
            const rr = sqrt(qr.x.mul(qr.x).add(qr.y.mul(qr.y).div(RING_K * RING_K))).toVar();
            const ringEdge = edge.mul(2.0).add(0.02);
            const span = smoothstep(PLANET.ringIn, float(PLANET.ringIn).add(ringEdge), rr)
                .mul(float(1.0).sub(smoothstep(float(PLANET.ringOut).sub(ringEdge), PLANET.ringOut, rr)));
            const grooves = u.noise(vec2(rr.mul(1.9), 0.27)).toVar();
            const gap = float(1.0).sub(vcBell(rr.sub(1.92).div(0.045)).mul(0.9));
            const braid = sin(rr.mul(119).add(grooves.g.mul(3))).mul(0.12).add(0.82);
            const gap2 = float(1).sub(vcBell(rr.sub(1.55).div(0.038)).mul(0.7));
            const dens = span.mul(gap).mul(gap2).mul(braid).mul(smoothstep(0.2, 0.62, grooves.b).mul(0.79).add(0.21))
                .toVar();
            // Depth of the ring toward the viewer: its lower half passes in front of the planet.
            const depth = qr.y.mul(-RING_S / RING_K);
            const front = max(float(1.0).sub(disc), step(nz, depth));
            const x3 = vec3(qr.x, qr.y, depth);
            const along = dot(x3, sun);
            const off2 = dot(x3, x3).sub(along.mul(along));
            const shadow = float(1.0).sub(smoothstep(0.86, 1.02, sqrt(max(off2, 0.0)))).mul(step(along, 0.0));
            // Ice in the rings: a grain of it turns the sun to the eye and is gone.
            const grainAt = vec2(rr.mul(46.0), atan(qr.y.div(RING_K), qr.x).mul(30.0)).toVar();
            const grainId = vcHash21(floor(grainAt).add(vec2(40.0, 60.0)));
            const ice = lite
                ? float(0.0)
                : step(0.94, grainId).mul(vcBell(length(fract(grainAt).sub(0.5)).div(0.45)))
                    .mul(sin(u.time.mul(grainId.mul(3.0).add(1.0)).add(grainId.mul(80.0))).mul(0.5).add(0.5));
            const iceBlue = mix(u.crystal, u.cloudLit, smoothstep(1.35, 2.25, rr));
            const ringCol = mix(iceBlue, vec3(1.0, 0.9, 0.8), grooves.g.mul(0.45).add(0.28))
                .mul(sunCol).mul(float(1.0).sub(shadow.mul(0.93))).mul(ice.mul(1.6).add(0.42).add(vcBell(rr.sub(2.19).div(0.021)).mul(0.45)));
            // Narrow ice lanes have a different hue and optical depth to the dusty sheet.
            const lane = vcBell(rr.sub(1.78).div(0.105)).add(vcBell(rr.sub(2.16).div(0.048)));
            const sheen = mix(vec3(0.5, 0.78, 1.0), vec3(1, 0.64, 0.37), smoothstep(1.72, 2.1, rr));
            const ringA = dens.mul(front).mul(0.86);
            const gild = vcBell(rr.sub(levelAge.mul(1.3)).sub(0.44).div(0.27)).mul(rising)
                .add(u.heat.z.mul(0.36).mul(u.celebration.w));
            const litIce = ringCol.mul(sheen.add(0.27)).mul(lane.mul(1.45).add(u.weather.y.mul(0.32)).add(0.94))
                .add(vec3(1, 0.54, 0.12).mul(gild).mul(2.6));
            col.assign(mix(col, litIce.add(col.mul(0.22)), ringA));
            open.mulAssign(float(1.0).sub(ringA.mul(0.8)));
        });

        // Its moons ride out past the rings, in the rings' own plane, each at its own pace.
        MOONS.forEach((moon) => {
            const turn = u.planetSpin.mul(moon.pace).add(moon.start).mul(TAU);
            const mx = cos(turn).mul(moon.far);
            const my = sin(turn).mul(moon.far * RING_K);
            const towards = sin(turn).mul(-moon.far * RING_S);
            const at = vec2(mx.mul(RING_COS).sub(my.mul(RING_SIN)), mx.mul(RING_SIN).add(my.mul(RING_COS)));
            const dq = q.sub(at).div(moon.size).toVar();
            const m2 = dot(dq, dq).toVar();
            // Behind the world it is hidden.
            const hidden = step(towards, 0.0).mul(float(1).sub(open));
            const mEdge = edge.div(moon.size);
            const on = float(1.0).sub(smoothstep(float(1.0).sub(mEdge), float(1.0).add(mEdge), sqrt(m2)))
                .mul(float(1.0).sub(hidden));
            const mn = vec3(dq.x, dq.y, sqrt(max(float(1.0).sub(m2), 0.0)));
            const mDay = smoothstep(-0.05, 0.4, dot(mn, u.planetSun));
            const moonCol = mix(col.mul(0.25).add(lit(moon.tint).mul(0.037)), lit(moon.tint).mul(sunCol).mul(1.38), mDay)
                .add(lit(moon.tint).mul(exp(abs(m2.sub(1)).mul(-3))).mul(0.19));
            const relief = lite ? float(1) : u.noise(dq.xy.mul(0.24)).b.mul(0.48).add(0.73);
            col.assign(mix(col, moonCol.mul(relief), on));
            open.mulAssign(float(1.0).sub(on));
        });
    });

    // ── The shafts the set sun still throws up the sky ──
    if (!lite) {
        const cs = dot(dir, lit(SUN_DIR)).toVar();
        If(cs.greaterThan(0.45).and(u.rays.greaterThan(0.01)), () => {
            const s = vec2(dot(dir, lit(SUN_X)), dot(dir, lit(SUN_Y))).div(cs).toVar();
            const far = length(s).toVar();
            const ang = atan(s.y, s.x);
            const n1 = u.noise(vec2(ang.mul(0.55).add(u.drift.mul(0.0016)), u.drift.mul(0.0007).add(0.37))).r;
            const n2 = u.noise(vec2(ang.mul(1.7).sub(u.drift.mul(0.0011)), 0.71)).g;
            const streak = smoothstep(0.42, 0.74, n1.mul(0.65).add(n2.mul(0.35)));
            const fall = exp(far.mul(-2.3)).mul(smoothstep(0.03, 0.22, far));
            col.addAssign(u.glow.mul(streak.mul(fall).mul(smoothstep(0.0, 0.07, up)).mul(u.rays).mul(0.34))
                .mul(u.breath.mul(0.4).add(0.6)));
        });
    }

    // ── Stars: two sizes of them on a grid over the sphere ──
    if (!lite) {
        // The stars wheel slowly about the pole (a new level turns them in a rush).
        const pole = lit(POLE);
        const sdir = dir.mul(u.skyTurn.x)
            .add(crossOf(pole, dir).mul(u.skyTurn.y))
            .add(pole.mul(dot(pole, dir).mul(float(1.0).sub(u.skyTurn.x))))
            .toVar();
        // A river of them lies across the sky: more stars in it, and a faint milk of the ones
        // too small to tell apart.
        const offRiver = dot(sdir, lit(RIVER)).div(0.17);
        const river = exp(offRiver.mul(offRiver).negate()).toVar();
        const milk = u.noise(vec2(sdir.x.mul(0.65).add(sdir.y.mul(0.2)), sdir.z.mul(0.65).sub(sdir.y.mul(0.1)))).toVar();
        const veil = u.noise(sdir.xy.mul(vec2(1.8, 2.4)).add(milk.bg.mul(0.25))).toVar();
        const lane = vcBell(offRiver.add(milk.g.mul(1.9)).sub(0.88).div(0.6)).mul(0.83);
        const nebula = milk.r.mul(milk.g).mul(0.56).add(veil.r.mul(veil.b).mul(0.21))
            .mul(float(1).sub(lane))
            .mul(u.night.mul(0.89).add(0.13));
        const starLight = mix(vec3(0.18, 0.48, 0.98), vec3(0.88, 0.29, 0.73), veil.g)
            .mul(river.mul(nebula)).toVar();
        [[78, 0.977, 2.35], [190, 0.955, 0.98]].forEach(([scale, rarity, gain], layer) => {
            const p = sdir.mul(scale);
            const cell = floor(p);
            const h = vcHash33(cell.add(layer * 17.0)).toVar();
            const at = cell.add(0.5).add(h.sub(0.5).mul(0.7));
            const d = length(p.sub(at));
            const size = aa.mul(scale).mul(0.79).add(0.016);
            const spark = vcBell(d.div(size.mul(2.0))).mul(step(float(rarity).sub(river.mul(0.016)), h.z));
            const mag = fract(h.x.mul(57.0)).mul(fract(h.x.mul(57.0))).mul(0.85).add(0.15);
            const twinkle = sin(u.time.mul(h.y.mul(2.6).add(1.3)).add(h.x.mul(40.0))).mul(0.3).add(0.7);
            const tint = mix(vec3(0.74, 0.84, 1.0), vec3(1.0, 0.86, 0.7), h.y);
            starLight.addAssign(tint.mul(spark.mul(mag).mul(twinkle).mul(gain)));
        });
        // They come out as the sky darkens, and never through the glow.
        const dark = clamp(float(1.0).sub(vcLuma(col).mul(3.2)), 0.0, 1.0);
        col.addAssign(starLight.mul(open).mul(dark).mul(smoothstep(0.03, 0.3, up)).mul(u.night.mul(1.5).add(0.25))
            .mul(u.breath)
            .mul(1 / soft));
    }

    // ── The evening star ──
    const cv = dot(dir, u.starDir).toVar();
    If(cv.greaterThan(0.985), () => {
        const s = vec2(dot(dir, u.starX), dot(dir, u.starY)).div(cv).toVar();
        const d = length(s);
        const w = aa.mul(1.6).add(0.0006);
        const core = exp(d.div(w).mul(d.div(w)).negate()).mul(9.0);
        const halo = exp(d.mul(-76.0)).mul(0.71);
        const spikes = exp(abs(s.x).mul(-75.0)).mul(exp(s.y.div(w).mul(s.y.div(w)).negate()))
            .add(exp(abs(s.y).mul(-75.0)).mul(exp(s.x.div(w).mul(s.x.div(w)).negate())));
        // It flares when play runs hot, and for a back-to-back or a perfect clear.
        const breathe = sin(u.time.mul(1.7)).mul(0.08).add(0.92).add(u.heat.w);
        const diamond = exp(min(abs(s.x.add(s.y)), abs(s.x.sub(s.y))).div(w).negate());
        const ray = exp(d.mul(-92)).mul(float(1).add(u.hatch.w.mul(6)));
        // At the turn of an hour the star opens into a six-pointed lily.
        const theta = atan(s.y, s.x.add(1e-6)).add(levelAge.mul(0.31));
        const lobe = cos(theta.mul(6)).mul(0.5).add(0.5);
        const petal = d.div(lobe.mul(0.081).add(0.018));
        const filaments = vcBell(petal.sub(0.83).div(0.17)).mul(0.7)
            .add(exp(petal.mul(-3.6)).mul(2.7));
        col.addAssign(mix(u.crystal, vec3(1, 0.7, 0.21), lobe).mul(filaments).mul(rising));
        const haloRing = vcBell(d.sub(u.hatch.w.mul(0.039).add(0.009)).div(0.009))
            .mul(u.hatch.w).mul(sin(atan(s.y, s.x.add(1e-6)).mul(8)).mul(0.31).add(0.42));
        col.addAssign(mix(u.crystal, u.silk, u.hatch.w).mul(haloRing.mul(0.34).add(ray.mul(diamond).mul(0.72))));
        col.addAssign(vec3(1.0, 0.93, 0.82).mul(core.add(halo).add(spikes.mul(1.5))).mul(breathe).mul(u.breath));
    });

    // A clear lake answers a perfect sky. The colour climbs in soft
    // columns from the horizon before the swallowtail begins to unfold.
    If(crownAge.greaterThan(0).and(crownAge.lessThan(5.2)), () => {
        const curtain = u.noise(vec2(az.mul(1.27).add(0.53), crownAge.mul(0.041))).toVar();
        const lift = smoothstep(0, 1.4, crownAge).mul(float(1).sub(smoothstep(2.1, 5.2, crownAge)));
        const height = curtain.r.mul(0.53).add(0.15).mul(lift);
        const veil = smoothstep(0.09, 0.82, curtain.g).mul(exp(up.mul(-4.4))).mul(lift)
            .mul(float(1).sub(smoothstep(0, max(0.01, height), up)))
            .mul(open);
        col.addAssign(mix(u.auroraB, u.silk, curtain.r).mul(veil).mul(u.celebration.z).mul(1.92));
    });

    // ── The aurora: curtains with a sharp lower hem and a long fade upward ──
    If(u.aurora.add(rising).greaterThan(0.01), () => {
        const light = vec3(0.0).toVar();
        [[0.21, 0.19, 0.31, 0.17], [0.34, 0.33, 0.52, 0.67]].forEach(([height, sway, freq, row], i) => {
            const wave = u.noise(vec2(az.mul(freq * 0.16).add(u.drift.mul(0.004 * (i + 1))), row)).toVar();
            const curl = sin(az.mul(11).add(wave.g.mul(6)).add(u.drift.mul(0.065)));
            const hem = float(height).add(wave.r.sub(0.5).mul(sway))
                .add(curl.mul(0.027)).add(u.weather.w.sub(0.5).mul(0.064));
            const x = el.sub(hem).div(0.26);
            const profile = smoothstep(-0.06, 0.0, x).mul(exp(max(x, 0.0).mul(-3.2)));
            const rays = lite
                ? float(0.7)
                : u.noise(vec2(az.mul(1.9).add(wave.g.mul(0.35)), float(row).add(u.drift.mul(0.011)))).b;
            const fold = smoothstep(0.25, 0.8, wave.b);
            const fringe = smoothstep(0.17, 0.92, rays).mul(0.87).add(0.32);
            const band = profile.mul(fringe).mul(fold.mul(0.85).add(0.14)).mul(curl.mul(0.28).add(0.78));
            const grad = clamp(x.mul(1.9).add(wave.r.mul(0.43)), 0.0, 1.0);
            light.addAssign(mix(u.auroraA, u.auroraB, grad).mul(band));
        });
        col.addAssign(light.mul(u.aurora.add(rising.mul(0.86))).mul(open.mul(0.86).add(0.14))
            .mul(blueHour.mul(0.89).add(0.58)).mul(u.breath));
    });

    // ── Clouds: a high deck of streaks that catch the last light from below ──
    const scroll = u.cloudDrift.toVar();
    const wind = vec2(az.mul(0.43).sub(scroll), el.mul(1.63).add(scroll.mul(0.16))).toVar();
    const shape = u.noise(wind).toVar();
    const cirrus = lite ? shape.b : u.noise(vec2(
        wind.x.mul(2.1).add(el.mul(1.2)),
        el.mul(5.1).add(az.mul(0.67)).add(shape.g.mul(0.48)).sub(scroll.mul(0.7)),
    )).a.toVar();
    // High ice filaments stay translucent against the moons.
    const gauze = smoothstep(0.44, 0.83, cirrus.mul(0.44).add(shape.g.mul(0.56)).add(u.cloudCover))
        .mul(smoothstep(0.07, 0.36, el)).mul(open.mul(0.85).add(0.15));
    col.addAssign(mix(u.mid, u.cloudLit, t4.mul(0.55).add(0.12)).mul(gauze)
        .mul(u.weather.x.mul(0.26).add(0.09)).mul(float(1).sub(blueHour.mul(0.62)))
        .mul(u.breath));

    // The billows stand above the skyline. Separate drift, vertical growth
    // and shear change the profile even when an hour holds the same light.
    If(el.lessThan(0.54).and(u.hasDusk.greaterThan(0.5)), () => {
        const growth = u.weather.x.mul(0.34).add(0.69).add(u.cloudCover.mul(0.68));
        const shear = shape.rg.sub(0.5).mul(vec2(0.035, 0.018));
        const ray = vec2(
            az.mul(0.49).add(0.47).sub(scroll.mul(0.79)).sub(el.mul(0.044)),
            el.div(growth),
        ).add(shear).toVar();
        const bank = u.dusk(vec2(ray.x, clamp(ray.y.mul(1.49), 0.005, 0.582))).toVar();
        const sunward = vcBell(az.sub(SUN.azimuth).div(0.34)).toVar();
        const volume = clamp(bank.r, 0, 1).toVar();
        const dusk = float(1).sub(u.night.mul(0.72)).toVar();
        const sunlight = bank.g.mul(u.weather.z.mul(0.36).add(0.84)).mul(dusk).toVar();
        const edge = volume.mul(float(1).sub(volume)).mul(sunlight.mul(4.5).add(0.26));
        const diffuse = mix(u.cloudShade, u.mid, 0.23).mul(volume.mul(0.94).add(bank.b.mul(1.18)))
            .add(u.horizon.mul(bank.b.mul(0.078)).mul(dusk));
        const hot = mix(u.cloudLit, u.glow, sunward.mul(0.57));
        const scatter = hot.mul(sunlight.mul(0.7).add(edge)).mul(t4.mul(0.89).add(0.34))
            .add(vec3(1, 0.62, 0.28).mul(edge).mul(sunward).mul(duskSun)
                .mul(2.8));
        const lift = smoothstep(0.015, 0.089, el).mul(float(1).sub(smoothstep(0.38, 0.54, el)));
        const amount = lift.mul(open.mul(0.83).add(0.17)).mul(u.weather.w.mul(0.17).add(0.78))
            .mul(float(1).sub(vcBell(az.sub(SUN.azimuth).div(0.14)).mul(0.53))).toVar();
        col.assign(col.mul(float(1).sub(volume.mul(amount)))
            .add(diffuse.add(scatter).mul(amount).mul(u.breath.mul(0.4).add(0.6))));
    });
    If(u.clearBeat.y.greaterThan(3.5), () => {
        const skyAge = u.time.sub(u.clearBeat.x);
        const arc = up.sub(skyAge.mul(0.31)).add(az.mul(az).mul(0.29)).add(cirrus.mul(0.056));
        const sweep = vcBell(arc.div(0.14)).mul(vcBell(skyAge.sub(0.91).div(1)))
            .mul(open).mul(u.clearBeat.w)
            .mul(u.celebration.w);
        col.addAssign(mix(u.jewel, u.silk, cirrus).mul(sweep).mul(cirrus.mul(0.72)));
    });
    const haze = vcHaze(u, dir).toVar();
    If(el.lessThan(0.25), () => {
        const hills = u.dusk(vec2(
            clamp(az.div(1.8).add(0.5), 0.001, 0.999),
            el.mul(288 / (704 * 0.25)).add(416 / 704).clamp(0.595, 0.998),
        )).toVar();
        const depth = hills.r.div(max(hills.a, 0.01)).toVar();
        const sunSide = t4.mul(0.79).add(0.21);
        const rock = u.range.mul(0.76).add(u.mid.mul(0.068));
        const snow = mix(u.crystal, u.cloudLit, sunSide).mul(hills.b.mul(0.44));
        const crags = rock.add(snow.mul(0.65)).add(u.glow.mul(hills.g).mul(sunSide)
            .mul(hills.b.mul(0.64).add(depth.mul(0.24))).mul(duskSun.mul(0.59).add(0.41)));
        const mist = exp(el.mul(-27)).mul(shape.b.mul(0.38).add(0.59)).mul(u.weather.w.mul(0.44).add(0.55));
        const air = clamp(depth.mul(depth).mul(0.56).add(mist), 0, 0.89);
        const colour = mix(crags, mix(haze, u.mid, u.night.mul(0.39)).mul(depth.mul(0.55).add(0.49)), air)
            .add(u.glow.mul(corona).mul(depth).mul(0.46));
        const fallback = float(1).sub(smoothstep(0.06, 0.065, el.add(shape.g.mul(0.045))));
        col.assign(mix(col, colour, mix(fallback, hills.a, u.hasDusk)));
    });
    // Mist lies on the water all the way round.
    col.assign(mix(col, haze, exp(el.mul(-70.0)).mul(0.8)));
    col.mulAssign(mix(vec3(1), vec3(0.29, 0.38, 0.71), u.sleep));
    return col;
};
