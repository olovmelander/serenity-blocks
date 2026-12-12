/**
 * Supernova — shared TSL building blocks.
 *
 * Rules (from the fleet's perf sweeps):
 *  - every helper that is called more than once carries `setLayout`, so it is emitted ONCE as a
 *    real shader function instead of being inlined at each call site; laid-out helpers are pure
 *    (no captured uniforms or textures: values go in as parameters);
 *  - no `mx_noise_*` anywhere (a DXC compile pathology on this project's Windows machines): noise
 *    is ONE tileable 3D texture baked on the CPU, hashes are hash-without-sine. The texture holds
 *    four smooth fields; anything thin (a filament, a lane between two granules) is drawn in the
 *    shader as the place where a field crosses its middle, so its sharpness does not depend on
 *    the texture's resolution;
 *  - every read of the 3D texture names its level: the reads sit inside branches and loops;
 *  - nothing is lit by scene lights: every part emits (MeshBasicNodeMaterial), scene-linear and
 *    unbounded (HDR); the post stack owns the tone map;
 *  - nothing writes depth: the sky is drawn first, the nebula "over" it, the star over that, and
 *    every light added on top. What should hide behind the star tests the star's sphere itself.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    cameraPosition,
    dot,
    float,
    fract,
    max,
    normalize,
    smoothstep,
    sqrt,
    step,
    texture3D,
    uniform,
    uniformArray,
    vec3,
} from 'three/tsl';

import {
    AURA_PLUMES,
    IMPACT_SLOTS,
    RING,
    SHELL_ROWS,
    SHELL_STRIDE,
    SUPERNOVA_PALETTES,
} from './supernova-core.js';
import { CELLS3_SIZE, NOISE3_SIZE } from './supernova-bake.js';

export * from './supernova-core.js';

// ── Hashes (GPU) ────────────────────────────────────────────────────────────────

/** float → [0,1) */
export const snHash11 = /* @__PURE__ */ Fn(([pIn]) => {
    const p = fract(float(pIn).mul(0.1031)).toVar();
    p.mulAssign(p.add(33.33));
    p.mulAssign(p.add(p));
    return fract(p);
}).setLayout({ name: 'sn_hash11', type: 'float', inputs: [{ name: 'pIn', type: 'float' }] });

/** vec2 → [0,1) */
export const snHash21 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(vec3(pIn.x, pIn.y, pIn.x).mul(0.1031)).toVar();
    p3.addAssign(dot(p3, p3.yzx.add(33.33)));
    return fract(p3.x.add(p3.y).mul(p3.z));
}).setLayout({ name: 'sn_hash21', type: 'float', inputs: [{ name: 'pIn', type: 'vec2' }] });

/** vec3 → vec3 in [0,1) */
export const snHash33 = /* @__PURE__ */ Fn(([pIn]) => {
    const p3 = fract(pIn.mul(vec3(0.1031, 0.1030, 0.0973))).toVar();
    p3.addAssign(dot(p3, p3.yxz.add(33.33)));
    return fract(p3.xxy.add(p3.yxx).mul(p3.zyx));
}).setLayout({ name: 'sn_hash33', type: 'vec3', inputs: [{ name: 'pIn', type: 'vec3' }] });

// ── Small maths ─────────────────────────────────────────────────────────────────

/** Rec.709 luminance. */
export const snLuma = (c) => dot(c, vec3(0.2126, 0.7152, 0.0722));

/** Max of three channels. */
export const snMax3 = (c) => max(c.x, max(c.y, c.z));

/** (1 − |x|)² inside |x| < 1, else 0: a cheap bell with compact support. */
export const snBell = (x) => {
    const k = max(float(1.0).sub(abs(x)), 0.0);
    return k.mul(k);
};

/** 1 where a smooth field crosses its middle, falling to 0 either side: a thread, a lane. */
export const snRidge = (n) => float(1.0).sub(abs(n.mul(2.0).sub(1.0)));

// ── The noise texture ───────────────────────────────────────────────────────────

// The bake is pure and three-free (supernova-bake.js): a first visit runs it in a worker.
export {
    CELLS3_GRID, CELLS3_SIZE, NOISE3_SIZE, bakeCells3D, bakeNoise3D,
} from './supernova-bake.js';

/** The baked convection cells as a tileable 3D texture. */
export function createCells3DTexture(data, size = CELLS3_SIZE) {
    const tex = createNoise3DTexture(data, size);
    tex.name = 'supernova-cells';
    return tex;
}

/** The baked fields as a tileable 3D texture (bytes filter on every device). */
export function createNoise3DTexture(data, size = NOISE3_SIZE) {
    const tex = new THREE.Data3DTexture(data, size, size, size);
    tex.format = THREE.RGBAFormat;
    tex.type = THREE.UnsignedByteType;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.wrapR = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    tex.colorSpace = THREE.NoColorSpace;
    tex.name = 'supernova-noise';
    tex.needsUpdate = true;
    return tex;
}

// ── Shared uniforms ─────────────────────────────────────────────────────────────

const v3 = (a) => uniform(new THREE.Vector3(a[0], a[1], a[2]));

/**
 * Every uniform the supernova's materials share. The world owns the values; materials only read.
 * @param {{ noise: THREE.Data3DTexture, cells: THREE.Data3DTexture }} textures
 */
export function createSupernovaUniforms(textures) {
    const p = SUPERNOVA_PALETTES[0];
    const u = {
        time: uniform(0),
        viewport: uniform(new THREE.Vector2(1920, 1080)),
        /** Radians of view per pixel. */
        pixelAngle: uniform(0.0005),
        /** The star in the world, and its distance from the rest camera. */
        centre: uniform(new THREE.Vector3(0, 0, -22)),
        /** The star's frame → world, and back (rotations only). */
        starRot: uniform(new THREE.Matrix3()),
        starInv: uniform(new THREE.Matrix3()),
        /** The star's radius now (it breathes, pulses, falls in and swells back). */
        starR: uniform(1),
        /** 0 at rest, → 1 with a chain, past 1 for a newborn star: shifts the photosphere up its ramp. */
        heat: uniform(0),
        /** White-hot cracks across the photosphere, 0..1 (a long chain, a collapse). */
        fissure: uniform(0),
        /** The star's own light, pulsed by a clear: 1 at rest. */
        starGain: uniform(1),
        /** The corona's reach and brightness: 1 at rest. */
        coronaGain: uniform(1),
        /** The glare and the spikes round the star: (glare, spikes). */
        glare: uniform(new THREE.Vector2(0.4, 0.2)),
        /** The photosphere's clock and the wind's clock (gameplay bends both). */
        boil: uniform(0),
        flow: uniform(0),
        /** Gain on every light: a collapse holds the nebula's breath. */
        breath: uniform(1),
        /** How far the corona is wound round the star (a twist winds it and lets it go). */
        twist: uniform(0),
        // The palette (scene-linear), eased by the world between levels.
        starDeep: v3(p.starDeep),
        starMid: v3(p.starMid),
        starHot: v3(p.starHot),
        rim: v3(p.rim),
        corona: v3(p.corona),
        gasA: v3(p.gasA),
        gasB: v3(p.gasB),
        gasC: v3(p.gasC),
        skyA: v3(p.skyA),
        skyB: v3(p.skyB),
        voidCol: v3(p.void),
        /** Lock impacts: (direction in the star's frame, birth time) + (colour, strength). */
        impactA: [],
        impactC: [],
        /** 1 while any impact is still on the photosphere. */
        impactsLive: uniform(0),
        /** The nebula's shell table (see supernova-nebula.js) and how many rows are live. */
        shells: null,
        shellCount: uniform(0),
        /** The scattered light that fills the nebula round the star. */
        haze: uniform(0.5),
        /**
         * The remnant's axis (a world unit vector: the ring's normal), and how strongly the
         * shells take their form from it (0 = balls of gas, 1 = a belt, two lobes and open poles).
         */
        axis: uniform(new THREE.Vector3(0, 1, 0)),
        form: uniform(1),
        /** The flash crossing the far clouds: (birth, strength, radians per second, width) + colour. */
        echo: uniform(new THREE.Vector4(-100, 0, 0.9, 0.05)),
        echoCol: v3([1, 0.9, 0.75]),
        /** Where the star is on the sky (the echo and the sky's glow are measured from it). */
        starDir: uniform(new THREE.Vector3(0, 0, -1)),
        /** The sky's stars answer a clear: 0..1. */
        skyPulse: uniform(0),
        /**
         * The sky's own frame (world → sky): y is the pole of the galaxy's band, and the frame
         * turns about it. And the picture's right and up in that frame (a bright star's rays).
         */
        skyRot: uniform(new THREE.Matrix3()),
        skyRight: uniform(new THREE.Vector3(1, 0, 0)),
        skyUp: uniform(new THREE.Vector3(0, 1, 0)),
        /** The ring's beads: (colour, how lit). */
        beads: null,
        /** The ring itself: (base glow, flare, turn, _). */
        ring: uniform(new THREE.Vector4(0.5, 0, 0, 0)),
        /** The pulsar: (gain, phase of its turn, beam length, collapse progress). */
        pulsar: uniform(new THREE.Vector4(0, 0, 14, 0)),
        // ── The aura sheet (supernova-aura.js): an event's own shape round the star ──
        /** 1 while anything on the sheet is alive (it has no size otherwise). */
        auraLive: uniform(0),
        /** Half-size in star radii. Short effects stay in a small patch around the star. */
        auraExtent: uniform(0),
        orbit: uniform(0),
        /** The remnant's projected axis (unit x, unit y, projected length, rate of turn). */
        auraAxis: uniform(new THREE.Vector4(0, 1, 1, 0)),
        /** Jets: (birth, light now, reach in radii, _) and their colour. */
        jet: uniform(new THREE.Vector4(-100, 0, 8, 0)),
        jetCol: v3([1, 1, 1]),
        /** The corkscrew: (birth, light now, reach, where its winding starts) and its colour. */
        helix: uniform(new THREE.Vector4(-100, 0, 7, 0)),
        helixCol: v3([1, 1, 1]),
        /** The wave in the ring's plane: (birth, light now, how far it runs, its width) and its colour. */
        disc: uniform(new THREE.Vector4(-100, 0, 9, 0.16)),
        discCol: v3([1, 1, 1]),
        /** The crown of rays: (birth, light now, reach, which rays). */
        crown: uniform(new THREE.Vector4(-100, 0, 9, 0.3)),
        /** Swept fans of plasma (birth, light now, number of arms, phase). */
        fans: uniform(new THREE.Vector4(-100, 0, 2, 0)),
        fanCol: v3([1, 0.8, 0.3]),
        /** The pulsar's ripples in the ring's plane: their light now. */
        wisps: uniform(0),
        /** How far the star has gone dark after a run that ended: 0 = burning, 1 = a dark star. */
        hole: uniform(0),
        /** Plumes: (unit x, unit y on the sheet, birth, light now) + (colour, height); live rows first. */
        plumes: null,
        plumeCount: uniform(0),
        noiseTex: textures.noise,
        cellsTex: textures.cells,
        /**
         * How restless the star is, 0..1: its spots, its bright network, the reach of its rays.
         * A slow cycle of its own (see starActivity).
         */
        activity: uniform(0.4),
        // Projected pole (xy), plume opening (z), differential drift (w).
        wind: uniform(new THREE.Vector4(1, 0, 0, 0)),
        /** The granules' size: periods of the cell volume across one star radius. */
        granules: uniform(1.7),
    };
    for (let i = 0; i < IMPACT_SLOTS; i++) {
        u.impactA.push(uniform(new THREE.Vector4(0, 1, 0, -100)));
        u.impactC.push(uniform(new THREE.Vector4(1, 1, 1, 0)));
    }
    u.shellRows = Array.from({ length: SHELL_ROWS * SHELL_STRIDE }, () => new THREE.Vector4(0, 0, 0, 0));
    u.shells = uniformArray(u.shellRows, 'vec4');
    u.beadRows = Array.from({ length: RING.beads }, () => new THREE.Vector4(1, 1, 1, 0));
    u.beads = uniformArray(u.beadRows, 'vec4');
    u.plumeRows = Array.from({ length: AURA_PLUMES * 2 }, () => new THREE.Vector4(0, 1, -100, 0));
    u.plumes = uniformArray(u.plumeRows, 'vec4');
    /** Four smooth fields at a point of the texture's own space (period 1). */
    u.noise = (point) => texture3D(u.noiseTex, point).level(0);
    /** The convection cells at a point of their own space (period 1): dome, wall, number, network. */
    u.cells = (point) => texture3D(u.cellsTex, point).level(0);
    return u;
}

// ── What hides behind the star ──────────────────────────────────────────────────

/**
 * 1 where a world point can be seen past the star, 0 where the star's sphere stands between it
 * and the camera, with an edge a few hundredths of a radius soft.
 */
export const snPastStar = (u, world) => {
    const ro = cameraPosition.sub(u.centre);
    const toPoint = world.sub(cameraPosition);
    const span = max(sqrt(dot(toPoint, toPoint)), 1e-4);
    const rd = toPoint.div(span);
    const b = dot(ro, rd);
    const h = b.mul(b).sub(dot(ro, ro)).add(u.starR.mul(u.starR));
    // The ray enters the sphere at −b − √h: hidden when that is nearer than the point.
    const enters = b.negate().sub(sqrt(max(h, 0.0)));
    const behind = step(enters, span).mul(step(0.0, enters));
    return float(1.0).sub(smoothstep(0.0, u.starR.mul(u.starR).mul(0.06), h).mul(behind));
};

/** A unit vector turned about the star's own axis (local Y) by `angle`. */
export const snTurnY = (v, angle) => {
    const c = angle.cos();
    const s = angle.sin();
    return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
};

/** Safe normalise for a vector that may be zero. */
export const snUnit = (v) => normalize(v.add(vec3(1e-6, 0.0, 0.0)));

// ── Materials and geometry ──────────────────────────────────────────────────────

/** A premultiplied "over" material: `vec4(emission, 0)` adds, `vec4(rgb·a, a)` occludes. */
export function snFxMaterial(name) {
    const m = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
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
 * @param {number} count
 * @param {Record<string, [Float32Array, number]>} attributes  name → [data, itemSize]
 */
export function snQuadGeometry(count, attributes = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
    ], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    Object.keys(attributes).forEach((name) => {
        const [data, itemSize] = attributes[name];
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, itemSize));
    });
    geometry.instanceCount = count;
    return geometry;
}

/**
 * A strip for `count` instances: `segments` quads along it. position.x runs 0..1 along the
 * strip, position.y is −1 on one edge and +1 on the other; uv is the same pair in 0..1.
 */
export function snStripGeometry(count, segments, attributes = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    const positions = [];
    const uvs = [];
    const index = [];
    for (let i = 0; i <= segments; i++) {
        const s = i / segments;
        positions.push(s, -1, 0, s, 1, 0);
        uvs.push(s, 0, s, 1);
        if (i < segments) {
            const a = i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    Object.keys(attributes).forEach((name) => {
        const [data, itemSize] = attributes[name];
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, itemSize));
    });
    geometry.instanceCount = count;
    return geometry;
}

/** The mesh wrapper every part returns. */
export function snPart(name, geometry, material, renderOrder = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = renderOrder;
    return { mesh, material, geometry };
}
