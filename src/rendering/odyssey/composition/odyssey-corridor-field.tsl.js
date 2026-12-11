/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Odyssey Corridor Depth Field — TSL (WebGPU) material builders.
 *
 * Part of the Odyssey Visual Cohesion master plan (Phase A, batch 2 — UNIT A2).
 * See docs/ODYSSEY_VISUAL_COHESION_MASTER_PLAN.md.
 *
 * Sibling helper for composition/odyssey-corridor-field.js. It holds the two reusable
 * NodeMaterial builders the corridor field instances per chapter:
 *
 *   • createCorridorSheetMaterial — a large parallax backdrop SHEET (PlaneGeometry):
 *     an FBM nebula/haze field tinted from the chapter palette, radially feathered to
 *     0 alpha before the quad edge so no rectangular border shows. Used for nebula
 *     sheets (cosmic), hazy cloud banks (aerial), depth murk / silhouette bands
 *     (terrestrial), and far building-silhouette sheets (urban).
 *
 *   • createCorridorParticulateMaterial — instanced camera-facing billboard quads
 *     (via makeQuadInstancedGeometry + billboardWorld) for the volumetric particulate
 *     that surrounds the camera: stars/dust (cosmic), motes (black hole), city-light
 *     bokeh (urban), drifting haze flecks (terrestrial/aerial). Round, soft, feathered.
 *
 * Both expose a per-instance / per-sheet `uOpacity` uniform the corridor field drives
 * each frame for the chapter cross-fade, plus a shared `uTime` for drift. WebGPU/TSL
 * only (MeshBasicNodeMaterial). They run on the WebGPURenderer and its WebGL2 fallback.
 *
 * ── PERF (Odyssey Performance plan §3b "Bake FBM to a texture") ──────────────────────
 * The sheet field used to recompute three full 5-octave `fbm2` evaluations PER PIXEL,
 * PER LAYER, EVERY FRAME — pure fill-rate burn for a field whose lattice is static.
 * It is now BAKED ONCE into a shared, tileable single-channel DataTexture
 * (`getCorridorFbmTexture`) and SAMPLED in-shader (3 texture fetches replacing ~45
 * noise-octave evaluations per pixel). The animated drift is preserved by offsetting
 * the texture UV with `uTime`; the per-sheet `scale` becomes a UV multiply into the
 * tiling field, so every recipe keeps its exact frequency/look. One texture is shared
 * across ALL chapters' sheets, so the bake cost (one DataTexture upload) is paid once.
 */

import * as THREE from 'three/webgpu';
import {
    Discard,
    abs,
    attribute,
    clamp,
    float,
    length,
    mix,
    oneMinus,
    pow,
    sin,
    smoothstep,
    texture,
    uniform,
    uv,
    vec2,
    vec3,
} from 'three/tsl';
import { billboardWorld, makeQuadInstancedGeometry } from '../chapter-environments/shared/odyssey-tsl-billboard.js';
import { keepOdysseyTexture } from '../chapter-environments/shared/odyssey-resident-textures.js';
import { CORRIDOR_FBM, getCorridorFbmData } from './odyssey-corridor-fbm-bake.js';

// Alpha below this contributes no visible glow but still costs a shaded+blended pixel.
// `Discard` it so the GPU skips the blend (overdraw saving on feathered corners / vacuum).
const ALPHA_DISCARD = 0.01;

// ── Baked FBM field (shared, tileable, built once) ───────────────────────────────────
//
// The field's bytes and the CPU mirror of `fbm2` that makes them live in
// odyssey-corridor-fbm-bake.js, three-free, so the world's bake can make them in a worker and
// keep them across launches; here they become the texture.

let _fbmTexture = null;

/**
 * Lazily build (once) and return the shared, tileable, single-channel `fbm2` DataTexture
 * the sheet material samples instead of recomputing FBM per pixel. RepeatWrapping +
 * LinearFilter so it reads like the smooth analytic field. Stored as 8-bit RED. Reused across
 * every sheet of every chapter. The bytes are the world's bake's when it handed them in
 * (`seedCorridorFbmData`), and baked here otherwise.
 * @returns {THREE.DataTexture}
 */
export function getCorridorFbmTexture() {
    if (_fbmTexture) return _fbmTexture;

    const { size } = CORRIDOR_FBM;
    const data = getCorridorFbmData();

    const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    tex.name = 'odyssey-corridor-fbm';
    _fbmTexture = keepOdysseyTexture(tex);
    return tex;
}

/**
 * Sample the baked FBM field at a sheet-UV coordinate scaled into the tiling domain.
 * Mirrors the old `fbm2(vUv * mul + offset)` call sites. Returns a float node in ~[0,1].
 * @param {THREE.Texture} tex the shared baked field
 * @param {*} coord vec2 node — the (already scaled/offset) sample coordinate in UV units
 */
function sampleFbm(tex, coord) {
    // Map the UV-domain coordinate into [0,1) texture space; RepeatWrapping tiles beyond.
    return texture(tex, coord.div(CORRIDOR_FBM.domain)).r;
}

/**
 * Build one parallax backdrop sheet material — an FBM field, two-tone tinted, radially
 * feathered. The mesh placement (position/rotation/scale) is the caller's job; this only
 * builds the surface. The FBM is now sampled from a shared baked texture rather than
 * recomputed per pixel (see module header / getCorridorFbmTexture).
 *
 * @param {object} opts
 * @param {THREE.Color|number} opts.inner inner (denser) tint
 * @param {THREE.Color|number} opts.outer outer/edge tint
 * @param {number} [opts.density] FBM coverage bias (0..1, higher = more body)
 * @param {number} [opts.scale] FBM frequency
 * @param {number} [opts.drift] horizontal drift speed factor
 * @param {boolean} [opts.additive] additive (glows: nebula/haze) vs normal (silhouettes)
 * @param {number} [opts.baseOpacity] peak opacity ceiling
 * @param {number} [opts.pocket] 0..1 POCKETING strength. 0 (default) = the original
 *   uniform-haze field (terrestrial/urban keep their exact prior look); >0 carves the
 *   sheet into a few bright bands on near-black vacuum (cosmic/aerial).
 * @param {number} [opts.coverage] 0..1 fraction lit when pocketing. LOW = sparse bright
 *   pockets on dark; HIGH = broad fill. Only acts when pocket > 0. (Default 0.5.)
 * @param {number} [opts.contrast] >1 sharpens the lit/dark falloff (pow on the cloud);
 *   1 = no change. High contrast + low coverage = the deep-vacuum-with-pockets read.
 * @param {*} [opts.uTime] shared time uniform (created if omitted)
 * @returns {{ material: THREE.Material, uniforms: object }}
 */
export function createCorridorSheetMaterial({
    inner = 0x6a3cff,
    outer = 0x140a2e,
    density = 0.5,
    scale = 1.6,
    drift = 0.04,
    additive = true,
    baseOpacity = 0.42,
    pocket = 0,
    coverage = 0.5,
    contrast = 1.0,
    uTime = uniform(0),
} = {}) {
    const uOpacity = uniform(1);
    const uInner = uniform(new THREE.Color(inner));
    const uOuter = uniform(new THREE.Color(outer));
    const uDensity = uniform(density);
    const uBaseOpacity = uniform(baseOpacity);

    const fbmTex = getCorridorFbmTexture();

    const vUv = uv();
    // Centre-relative coordinate for the radial feather (no rectangular edge).
    const centered = vUv.sub(0.5);
    const radial = clamp(length(centered).mul(2.0), 0.0, 1.0);
    const feather = oneMinus(smoothstep(0.55, 1.0, radial));

    // Two FBM lobes at different scale/drift for a sense of internal parallax — now
    // SAMPLED from the baked field instead of recomputed per pixel. The coordinate
    // transforms mirror the old `fbm2(vUv.mul(...).add(driftOffset))` exactly.
    const p0 = vUv.mul(scale).add(vec2(uTime.mul(drift), uTime.mul(drift * 0.55)));
    const p1 = vUv.mul(scale * 2.3).add(vec2(uTime.mul(-drift * 0.7), uTime.mul(drift * 0.4)));
    const fa = sampleFbm(fbmTex, p0);
    const fb = sampleFbm(fbmTex, p1);
    const base = clamp(fa.mul(0.7).add(fb.mul(0.35)).add(uDensity.sub(0.5).mul(0.6)), 0.0, 1.0);

    // POCKETING (opt-in): a broad low-frequency lobe carves the field into a FEW bright
    // bands on near-black vacuum, with a coverage threshold + contrast falloff. At
    // pocket = 0 this branch contributes nothing and `cloud` == the original `base`,
    // so terrestrial/urban sheets keep their exact prior look.
    const pPocket = vUv.mul(scale * 0.42).add(vec2(uTime.mul(drift * 0.25), uTime.mul(-drift * 0.18)));
    const lobe = pow(clamp(sampleFbm(fbmTex, pPocket).mul(1.4).sub(0.2), 0.0, 1.0), 1.6);
    const carved = base.mul(lobe.mul(0.9).add(0.1));
    // Threshold by coverage (lower coverage -> darker vacuum), then sharpen by contrast.
    const thresholded = clamp(carved.sub(oneMinus(float(coverage)).mul(0.55)), 0.0, 1.0);
    const pocketed = pow(thresholded, float(contrast));
    const cloud = mix(base, pocketed, float(pocket));

    // Tint from edge tone (sparse) to inner tone (dense).
    const color = mix(uOuter, uInner, smoothstep(0.15, 0.85, cloud));

    // Vertical gradient so sheets read as banded depth (denser toward the band centre).
    const vertical = oneMinus(abs(centered.y).mul(2.0));
    const body = clamp(cloud.mul(vertical.mul(0.6).add(0.4)), 0.0, 1.0);

    const alpha = clamp(
        body.mul(feather).mul(uBaseOpacity).mul(uOpacity),
        0.0,
        1.0,
    );

    // Skip the blend for sub-visible feathered corners / dark vacuum (overdraw saving).
    Discard(alpha.lessThan(ALPHA_DISCARD));

    const material = new THREE.MeshBasicNodeMaterial();
    // Additive sheets pre-multiply colour by alpha so they glow without a hard plate;
    // normal sheets (silhouettes) keep their tint and just fade via opacity.
    material.colorNode = additive ? color.mul(alpha) : color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;
    material.side = THREE.DoubleSide;
    // FLAT SURFACE, ONE PASS (plan item: forceSinglePass audit, 2026-08-22). `transparent +
    // DoubleSide` makes three draw the object TWICE — BackSide then FrontSide (Renderer.js
    // renderObject / _renderTransparents) — which exists so a CLOSED transparent shell sorts
    // against itself. Every surface here is a single facet (a billboard quad, a plane, an open
    // cone) with depthWrite off, so the second pass re-shades the same fragments: it doubles the
    // fill and, because the passes differ only in `material.side`, it compiles a SECOND pipeline
    // per material (33 of them across the startup groups). Precedent: odyssey-planet-aurora.js.
    material.forceSinglePass = true;
    material.toneMapped = false;
    material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;

    return {
        material,
        uniforms: {
            uTime, uOpacity, uInner, uOuter, uDensity, uBaseOpacity,
        },
    };
}

/**
 * Build the per-instance particulate buffer (deterministic, no per-frame allocation).
 * Distributes `count` motes inside a box hugging the corridor (centred on origin; the
 * caller positions the parent group on the path). Each instance carries a base offset,
 * a per-instance size, and a seed for drift/twinkle.
 *
 * @param {number} count
 * @param {object} opts
 * @param {number} opts.spread half-extent on x/y (lateral)
 * @param {number} opts.depth half-extent on z (along view)
 * @param {number} opts.minSize world-space sprite half-size
 * @param {number} opts.maxSize world-space sprite half-size
 * @returns {THREE.InstancedBufferGeometry}
 */
export function createCorridorParticulateGeometry(count, {
    spread = 80,
    depth = 110,
    minSize = 0.6,
    maxSize = 2.4,
} = {}) {
    const bases = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);

    // Deterministic pseudo-random so the field is stable across reloads (no allocation
    // churn, reproducible captures). Cheap fract-of-sine hash (no bitwise ops).
    let s = 1.2345;
    const rand = () => {
        s += 0.6180339887;
        const v = Math.sin(s * 127.1) * 43758.5453123;
        return v - Math.floor(v);
    };

    for (let i = 0; i < count; i += 1) {
        const idx = i * 3;
        bases[idx] = (rand() * 2 - 1) * spread;
        bases[idx + 1] = (rand() * 2 - 1) * spread;
        bases[idx + 2] = (rand() * 2 - 1) * depth;
        sizes[i] = minSize + rand() * (maxSize - minSize);
        seeds[i] = rand();
    }

    return makeQuadInstancedGeometry(count, {
        aBase: { array: bases, itemSize: 3 },
        aSize: { array: sizes, itemSize: 1 },
        aSeed: { array: seeds, itemSize: 1 },
    });
}

/**
 * Build the particulate sprite material — camera-facing, round, soft, feathered to 0
 * alpha before the quad edge. Drifts each mote on its seed; twinkles cosmic pinpoints.
 *
 * @param {object} opts
 * @param {THREE.Color|number} opts.color sprite tint
 * @param {number} [opts.drift] world-units drift amplitude
 * @param {number} [opts.twinkle] 0..1 twinkle depth (1 = strong, for stars)
 * @param {number} [opts.softness] 1 = soft puff (dust), higher = tighter pinpoint (stars)
 * @param {number} [opts.baseOpacity] peak opacity ceiling
 * @param {boolean} [opts.additive] additive glow vs normal
 * @param {*} [opts.uTime] shared time uniform (created if omitted)
 * @returns {{ material: THREE.Material, uniforms: object }}
 */
export function createCorridorParticulateMaterial({
    color = 0xbfd6ff,
    drift = 3.0,
    twinkle = 0.4,
    softness = 1.0,
    baseOpacity = 0.7,
    additive = true,
    uTime = uniform(0),
} = {}) {
    const uOpacity = uniform(1);
    const uColor = uniform(new THREE.Color(color));
    const uDrift = uniform(drift);
    const uTwinkle = uniform(twinkle);
    const uBaseOpacity = uniform(baseOpacity);

    const aBase = attribute('aBase', 'vec3');
    const aSize = attribute('aSize', 'float');
    const aSeed = attribute('aSeed', 'float');

    // Gentle per-mote drift on the seed phase (cheap sine wander; no allocation).
    const phase = aSeed.mul(6.2831);
    const wanderX = sin(uTime.mul(0.18).add(phase)).mul(uDrift);
    const wanderY = sin(uTime.mul(0.13).add(phase.mul(1.7)).add(1.7)).mul(uDrift.mul(0.8));
    const wanderZ = sin(uTime.mul(0.09).add(phase.mul(0.6)).add(3.1)).mul(uDrift.mul(0.6));
    const center = vec3(
        aBase.x.add(wanderX),
        aBase.y.add(wanderY),
        aBase.z.add(wanderZ),
    );

    const positionNode = billboardWorld(center, aSize);

    // Round sprite mask: feather radially to 0 well before the quad edge. Higher softness
    // = a TIGHTER pinpoint (crisp star) rather than a broad puff. A small extra-bright
    // central kernel gives stars a crisp glint instead of a flat disc.
    const p = uv().sub(0.5);
    const r = clamp(length(p).mul(2.0), 0.0, 1.0);
    const core = pow(oneMinus(smoothstep(0.0, 1.0, r)), float(softness).add(1.0));
    const glint = pow(oneMinus(smoothstep(0.0, 0.42, r)), float(softness).mul(1.6).add(2.0));
    const shape = clamp(core.add(glint.mul(0.6)), 0.0, 1.0);

    // Twinkle: cosmic pinpoints flicker; dust stays steady (twinkle ~0).
    const tw = sin(uTime.mul(2.4).add(aSeed.mul(41.0))).mul(0.5).add(0.5);
    const flick = mix(float(1.0), tw, uTwinkle);

    const alpha = clamp(shape.mul(flick).mul(uBaseOpacity).mul(uOpacity), 0.0, 1.0);

    // Skip the blend for the sub-visible feathered corners of each sprite quad — these
    // round masks zero out well before the quad edge, so a large fraction of every
    // billboard quad is dead pixels we no longer pay to blend (overdraw saving).
    Discard(alpha.lessThan(ALPHA_DISCARD));

    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = additive ? uColor.mul(alpha) : uColor;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.toneMapped = false;
    material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;

    return {
        material,
        uniforms: {
            uTime, uOpacity, uColor, uDrift, uTwinkle, uBaseOpacity,
        },
    };
}

export default createCorridorSheetMaterial;
