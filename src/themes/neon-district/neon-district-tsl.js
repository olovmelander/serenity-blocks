/**
 * Neon District — shared TSL building blocks.
 *
 * Rules (from the fleet's perf sweeps):
 *  - every helper that is called more than once carries `setLayout`, so it is emitted ONCE as a
 *    real shader function instead of being inlined at each call site;
 *  - no `mx_noise_*` anywhere (a DXC compile pathology on this project's Windows machines): noise
 *    is ONE tileable half-float fBm texture baked on the CPU, hashes are hash-without-sine;
 *  - every surface shades itself (MeshBasicNodeMaterial, no scene lights): the district's light is
 *    the "glow map" (what the signs of each stretch of street throw on walls, road, rain and mist),
 *    the sky's haze and the event pulses below, so the reflector's second render stays cheap;
 *  - everything is scene-linear and unbounded (HDR): the post stack owns the tone map.
 *
 * The street runs along −Z from the camera and SCROLLS: every scrolling object carries its layout
 * depth z0 in [−PERIOD, 0) and is drawn at ndWrapZ(z0 + scroll), so the city flows past for ever
 * and re-enters inside the far haze.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    min,
    mix,
    pow,
    smoothstep,
    step,
    texture,
    uniform,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';

import {
    CLEAR_AFTERGLOW,
    CLEAR_DEPTH,
    CLEAR_FRONT_GAP,
    CLEAR_FRONT_WIDTH,
    CLEAR_SHAPE,
    CLEAR_SLOTS,
    CLEAR_TRAVEL,
    LOCK_FADE,
    LOCK_REACH,
    LOCK_SHELL_WIDTH,
    LOCK_SLOTS,
    LOCK_TAU,
    STREET,
    linRGB,
} from './neon-district-core.js';
import { NOISE_SEED, NOISE_SIZE, bakeNoiseLevels } from './neon-district-bake.js';
import { derivedOnce } from '../shared/bake-cache.js';

export * from './neon-district-core.js';

/**
 * How dense the haze is (1 = an ordinary night; a clear spell thins it, a fog bank thickens it).
 * One node for the module: ndFogAmount is called with a distance and a height alone, from every
 * material, and the world that is drawing sets it each frame.
 */
const ND_FOG = /* @__PURE__ */ uniform(1);

/** An sRGB hex as a scene-linear vec3 node. */
export function lin(hex) {
    const [r, g, b] = linRGB(hex);
    return vec3(r, g, b);
}

// ── Hashes (GPU) ────────────────────────────────────────────────────────────────

/** float → [0,1) */
export const ndHash11 = /* @__PURE__ */ Fn(([pIn]) => {
    const p = fract(float(pIn).mul(0.1031)).toVar();
    p.mulAssign(p.add(33.33));
    p.mulAssign(p.add(p));
    return fract(p);
}).setLayout({ name: 'nd_hash11', type: 'float', inputs: [{ name: 'pIn', type: 'float' }] });

/** vec2 → [0,1) */
export const ndHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'nd_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec2 → vec2 in [0,1) */
export const ndHash22 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.xx.add(p3.yz).mul(p3.zy));
}).setLayout({ name: 'nd_hash22', type: 'vec2', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec2 → vec3 in [0,1) */
export const ndHash23 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yxz.add(33.33)));
    return fract(p3.xxy.add(p3.yzz).mul(p3.zyx));
}).setLayout({ name: 'nd_hash23', type: 'vec3', inputs: [{ name: 'pIn', type: 'vec2' }] });

// ── Small maths ─────────────────────────────────────────────────────────────────

/** Rec.709 luminance. */
export const ndLuma = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));

/** Max of three channels. */
export const ndMax3 = (c) => max(c.x, max(c.y, c.z));

/** (1 − |x|)² inside |x| < 1, else 0: a cheap bell with compact support. */
export const ndBell = (x) => {
    const k = max(float(1.0).sub(abs(x)), 0.0);
    return k.mul(k);
};

/** Wrap a scrolled depth into [wrapMax − period, wrapMax). */
export const ndWrapZ = /* @__PURE__ */ Fn(([z]) => {
    const p = float(STREET.period);
    return z.sub(p.mul(floor(z.sub(STREET.wrapMax).div(p)))).sub(p);
}).setLayout({ name: 'nd_wrapZ', type: 'float', inputs: [{ name: 'z', type: 'float' }] });

/**
 * What a light burns in as play heats: a warm one turns deep amber, a cold one keeps its own hue.
 * (Everything mixed toward one gold, cyan and violet went grey on the way and the street khaki.)
 */
export const ndHeated = /* @__PURE__ */ Fn(([rgb, heat]) => {
    const peak = max(rgb.x, max(rgb.y, rgb.z));
    const warm = smoothstep(0.1, 0.6, rgb.x.sub(rgb.z).div(max(peak, 1e-4)));
    return mix(rgb, vec3(1.0, 0.42, 0.045).mul(peak), warm.mul(heat));
}).setLayout({
    name: 'nd_heated', type: 'vec3', inputs: [{ name: 'rgb', type: 'vec3' }, { name: 'heat', type: 'float' }],
});

/** Anti-aliased box mask: 1 inside [lo, hi] on both axes, `aa` wide edges. */
export const ndBoxAA = (p, lo, hi, aa) => {
    const a = smoothstep(lo.sub(aa), lo.add(aa), p);
    const b = float(1.0).sub(smoothstep(hi.sub(aa), hi.add(aa), p));
    return a.x.mul(a.y).mul(b.x).mul(b.y);
};

// ── The noise texture ───────────────────────────────────────────────────────────

// The bake is pure and three-free (neon-district-bake.js): a first visit runs it in a worker.
export { NOISE_SIZE } from './neon-district-bake.js';

/**
 * A tileable RGBA fBm texture: four decorrelated channels of periodic gradient noise (five
 * octaves), stretched to [0, 1], half floats, with a CPU-built mip chain (the street reads it at
 * grazing angles; generating half-float mips on the GPU is not portable to every WebGL2 device).
 * Baked once (≈ 45 ms); every cloud, grime streak and puddle in the district is a fetch of it.
 */
export function createNoiseTexture(seed = NOISE_SEED, size = NOISE_SIZE) {
    const n = size;
    // The levels' half floats, made once per bake (the bytes three uploads; never written).
    const levels = bakeNoiseLevels(seed, size);
    const mipmaps = derivedOnce(levels, 'half', () => levels.map(({ data, width, height }) => {
        const half = new Uint16Array(data.length);
        for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
        return { data: half, width, height };
    }));
    const tex = new THREE.DataTexture(mipmaps[0].data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mipmaps = mipmaps.map((level) => ({ ...level }));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.name = 'neon-district-noise';
    tex.needsUpdate = true;
    return tex;
}

/** The glow map as a texture: GLOW_TEXELS × 2 half floats, repeating along the street. */
export function createGlowTexture(glow, texels) {
    const data = new Uint16Array(glow.length);
    for (let i = 0; i < glow.length; i++) data[i] = THREE.DataUtils.toHalfFloat(glow[i]);
    const tex = new THREE.DataTexture(data, texels, 2, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.name = 'neon-district-glow';
    tex.needsUpdate = true;
    return tex;
}

// ── Shared uniforms ─────────────────────────────────────────────────────────────

/**
 * Every uniform the district's materials share. The world owns the values; materials only read.
 * @param {{ noise: THREE.Texture, glow: THREE.Texture }} textures
 */
export function createDistrictUniforms(textures) {
    const u = {
        time: uniform(0),
        /** Metres the city has flowed toward the camera. */
        scroll: uniform(0),
        /** 0..1: the district's charge (combo). */
        power: uniform(0),
        /** 0..1: palette temperature — cyan/rose at rest, molten gold in overdrive. */
        heat: uniform(0),
        /** Gain on every neon emitter (blackouts pull it down, overdrive pushes it up). */
        neon: uniform(1),
        /** 0..1: sign glitch (twists, the blackout's edges). */
        glitch: uniform(0),
        /** Sheet lightning in the smog, 0..1. */
        storm: uniform(0),
        /** Rain energy and wetness of every surface: 1 at rest, up to ~1.75 in a downpour. */
        rain: uniform(1),
        /** 0..1: how hard it is coming down (the rain leans in the wind and streaks longer). */
        downpour: uniform(0),
        /** How much rain is falling: 1 an ordinary night, 0 a clear spell, ~1.7 a downpour. */
        fall: uniform(1),
        /** The haze's density (see ND_FOG). */
        fog: ND_FOG,
        /** 0..1: how far the smog has parted over the canyon (the moon and stars show). */
        sky: uniform(0),
        /** How bright the mist at street level glows with the signs' light (1 = an ordinary night). */
        mist: uniform(1),
        /** A passer-by's light: (world z, strength, reach along the street, world x) and its colour. */
        pass: uniform(new THREE.Vector4(0, 0, 8, 0)),
        passC: uniform(new THREE.Vector3(1, 1, 1)),
        // Each side has its own moving wash of light, shared by windows, metal,
        // airborne rain and water. Activity gates flicker and fast sign animation.
        west: uniform(new THREE.Vector3()),
        east: uniform(new THREE.Vector3()),
        drift: uniform(0),
        activity: uniform(1),
        flight: uniform(0),
        // The brighter dragon's pool of light travels under the swarm.
        wake: uniform(new THREE.Vector4()),
        wakeColor: uniform(new THREE.Vector3()),
        /**
         * Clocks that integrate a changing pace (seconds at the resting pace), so speeding up
         * never jumps anything: the rain's fall (and the puddles' rings), the flying traffic, and
         * the kerb lights' chase (a phase in [0, 1)).
         */
        rainClock: uniform(0),
        traffic: uniform(0),
        chase: uniform(0),
        /** Afterglow left by a clear wave whose slot a newer wave took (fades on the CPU). */
        clearGlow: uniform(0),
        /** How full the lungs are, 0..1: the breath Sukha's adverts and logos follow. */
        breath: uniform(0),
        viewport: uniform(new THREE.Vector2(1920, 1080)),
        /** Haze colours: at street level and high in the smog. */
        hazeLow: uniform(new THREE.Vector3(0.05, 0.02, 0.09)),
        hazeHigh: uniform(new THREE.Vector3(0.012, 0.01, 0.035)),
        /** The two district accents (scene-linear) the unlit architecture borrows. */
        accentA: uniform(new THREE.Vector3(0.03, 0.75, 1.0)),
        accentB: uniform(new THREE.Vector3(1.0, 0.03, 0.27)),
        /** Lock slots: (x, z − scroll at birth, birth time, strength) + colour. */
        lockA: [],
        lockC: [],
        /** Clear slots: (birth time, fronts, strength, gold 0..1) + colour. */
        clearA: [],
        clearC: [],
        noiseTex: textures.noise,
        glowTex: textures.glow,
    };
    for (let i = 0; i < LOCK_SLOTS; i++) {
        u.lockA.push(uniform(new THREE.Vector4(0, 0, -100, 0)));
        u.lockC.push(uniform(new THREE.Vector3(1, 1, 1)));
    }
    for (let i = 0; i < CLEAR_SLOTS; i++) {
        u.clearA.push(uniform(new THREE.Vector4(-100, 1, 0, 0)));
        u.clearC.push(uniform(new THREE.Vector3(1, 1, 1)));
    }
    u.noise = (st) => texture(u.noiseTex, st);
    return u;
}

// ── The district's light ────────────────────────────────────────────────────────

/**
 * What the signs of this stretch of street throw at a world point: the glow map is two rows
 * (left wall, right wall) of colour along the period; x blends between them.
 */
export function ndGlow(u, p) {
    const s = fract(p.z.sub(u.scroll).div(STREET.period));
    const t = smoothstep(-STREET.halfStreet, STREET.halfStreet, p.x).mul(0.5).add(0.25);
    // ... and what a vehicle flying by throws as it passes (a pool of light that travels with it).
    const dz = p.z.sub(u.pass.x).div(u.pass.z);
    const dx = p.x.sub(u.pass.w).mul(1 / 9);
    const passing = u.passC.mul(u.pass.y).mul(exp(dz.mul(dz).add(dx.mul(dx)).negate()));
    const wash = mix(u.west, u.east, t.sub(0.25).mul(2.0));
    const pool = p.z.mul(0.18).add(u.drift).add(p.x.mul(0.23)).sin()
        .mul(0.32)
        .add(0.68);
    return texture(u.glowTex, vec2(s, t)).rgb.mul(u.neon).add(passing).add(wash.mul(pool));
}

/** Fraction of light lost between the camera and a point `dist` away at height `y`. */
export function ndFogAmount(dist, y) {
    const thin = mix(float(1.0), float(0.06), smoothstep(6.0, 150.0, y));
    const k = dist.mul(1 / 172).mul(ND_FOG);
    return float(1.0).sub(exp(k.mul(k).mul(thin).negate()));
}

/**
 * The haze a view ray ends in: street-level mist carries the district's own light, the smog above
 * is dark and only catches the city from below. `rel` = point − camera.
 */
export function ndHaze(u, rel) {
    const up = rel.y.div(max(length(rel), 1e-3));
    const k = smoothstep(-0.05, 0.42, up);
    // The mist follows the district's power down (a blackout darkens it) but not up: a charged
    // district must keep its blacks, or its neon has nothing to burn against.
    const low = u.hazeLow.mul(min(u.neon, 1.0).mul(0.75).add(0.25));
    return mix(low, u.hazeHigh, k);
}

/** Apply the atmosphere to a shaded colour at world point `p`. */
export function ndAtmosphere(u, col, p) {
    const rel = p.sub(cameraPosition);
    const dist = length(rel);
    const f = ndFogAmount(dist, max(p.y, 0.0));
    // Mist near the ground also carries the local signs' colour.
    const local = ndGlow(u, p).mul(exp(max(p.y, 0.0).mul(-0.11))).mul(u.mist.mul(0.16));
    return mix(col, ndHaze(u, rel).add(local), f);
}

/**
 * Light of the lock shells at world point `p`: each lock throws an expanding shell from where the
 * piece landed. Returns the summed colour (HDR).
 */
export function ndLockLight(u, p) {
    let sum = vec3(0.0);
    for (let i = 0; i < LOCK_SLOTS; i++) {
        const A = u.lockA[i];
        const age = u.time.sub(A.z);
        const radius = float(LOCK_REACH).mul(float(1.0).sub(exp(age.div(-LOCK_TAU))));
        const d = length(p.sub(vec3(A.x, 0.0, A.y.add(u.scroll))));
        const shell = ndBell(d.sub(radius).div(LOCK_SHELL_WIDTH));
        const env = exp(age.mul(-LOCK_FADE)).mul(step(0.0, age)).mul(A.w);
        sum = sum.add(u.lockC[i].mul(shell.mul(env)));
    }
    return sum;
}

/**
 * The clear waves at depth `z` (world, negative ahead of the camera). Returns
 * vec4(colour · front, afterglow): the bright leading fronts (one per cleared line) and the
 * afterglow of everything the wave has already passed.
 */
export function ndClearLight(u, z) {
    let front = vec3(0.0);
    let glow = float(0.0);
    const depth = clamp(z.negate().div(CLEAR_DEPTH), 0.0, 1.0);
    const pass = float(CLEAR_TRAVEL).mul(float(1.0).sub(pow(depth, 1 / CLEAR_SHAPE)));
    for (let i = 0; i < CLEAR_SLOTS; i++) {
        const A = u.clearA[i];
        const since = u.time.sub(A.x).sub(pass);
        let f = float(0.0);
        for (let k = 0; k < 4; k++) {
            f = f.add(ndBell(since.sub(k * CLEAR_FRONT_GAP).div(CLEAR_FRONT_WIDTH)).mul(step(k + 0.5, A.y)));
        }
        const live = step(0.0, since).mul(A.z);
        front = front.add(u.clearC[i].mul(f.mul(A.z)));
        glow = glow.add(exp(since.div(-CLEAR_AFTERGLOW)).mul(live));
    }
    // Afterglows stack while waves overlap, up to a district fully lit (never past it: the
    // halos in the haze scale with it, and a cascade must not turn the street to milk).
    // Adjacent fronts keep their hue even if a cascade catches the one before it.
    return vec4(front.div(ndMax3(front).mul(0.45).add(1.0)), min(glow.add(u.clearGlow), 1.4));
}

// ── Materials and geometry ──────────────────────────────────────────────────────

/** A premultiplied "over" material: `vec4(emission, 0)` adds, `vec4(rgb·a, a)` occludes. */
export function ndFxMaterial(name, { depthTest = true } = {}) {
    const m = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest,
        side: THREE.DoubleSide,
    });
    m.name = name;
    m.fog = false;
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor;
    m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.forceSinglePass = true;
    return m;
}

/**
 * A unit quad (xy in −0.5..0.5, uv 0..1) for `count` instances.
 *
 * WebGPU allows a pipeline 8 vertex buffers by default, and each separate instance attribute
 * is one: a part with many per-instance values passes `interleave`, which packs them all into
 * ONE instanced buffer (one vertex buffer, any number of attributes up to the 16 allowed).
 * @param {number} count
 * @param {Record<string, [Float32Array, number]>} attributes  name → [data, itemSize]
 * @param {{ interleave?: boolean }} [opts]
 */
export function ndQuadGeometry(count, attributes = {}, { interleave = false } = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
    ], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    const names = Object.keys(attributes);
    if (interleave && names.length) {
        const stride = names.reduce((sum, name) => sum + attributes[name][1], 0);
        const rows = attributes[names[0]][0].length / attributes[names[0]][1];
        const packed = new Float32Array(rows * stride);
        let offset = 0;
        const buffer = new THREE.InstancedInterleavedBuffer(packed, stride, 1);
        names.forEach((name) => {
            const [data, itemSize] = attributes[name];
            for (let r = 0; r < rows; r++) {
                for (let k = 0; k < itemSize; k++) packed[r * stride + offset + k] = data[r * itemSize + k];
            }
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, itemSize, offset));
            offset += itemSize;
        });
    } else {
        names.forEach((name) => {
            const [data, itemSize] = attributes[name];
            geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, itemSize));
        });
    }
    geometry.instanceCount = count;
    return geometry;
}
