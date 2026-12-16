/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Earth Core (Chapter 1) — TSL/WebGPU pilot conversion.
 *
 * Part of the Odyssey AAA WebGPU migration (P3). See docs/ODYSSEY_AAA_MASTER_PLAN.md
 * and docs/ODYSSEY_CHAPTER_BY_CHAPTER_IMPROVEMENT_PLAN.md (Chapter 1).
 *
 * THE MOLTEN CATHEDRAL. The chapter is a grand near-black charred-rock vault the
 * camera falls THROUGH: a calm mirror-bright opaque LAVA LAKE far below that the
 * camera looks ACROSS (not the old shard-y additive floor seen edge-on), a distant
 * LAVA-FALL hero pouring into it, ember-storm rising through god-ray shafts, framed
 * by deep near-black charred rock. Value target ~70% near-black rock / ~30% molten.
 *
 * Materials are NodeMaterials (run on WebGPURenderer + its WebGL2 fallback). The
 * chapter's private inline Ashima `snoise` maps to `snoise3` (three's built-in
 * MaterialX gradient noise) in the shared TSL noise lib; the GLSL `fbm` helper is
 * reproduced here (4 octaves) so the look is preserved exactly.
 *
 * Emissives are tagged `userData.emitsBloom = true` for the selective-bloom pass and
 * are soft-feathered + capped below 1.0 display so the downstream ACES + threshold
 * bloom + master grade gild them rather than clip to white.
 *
 * A shared `uDescent` uniform (0 at the vault top → 1 at the lake) is exposed by the
 * material builders that want it (lava lake emission, lava-fall) so earth-core.js can
 * drive descent drama from camera progress without any per-frame allocation.
 */

import * as THREE from 'three/webgpu';
import {
    abs,
    atan,
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    dFdx,
    dFdy,
    dot,
    exp,
    float,
    length,
    materialOpacity,
    max,
    min,
    mix,
    modelPosition,
    modelScale,
    modelWorldMatrixInverse,
    normalize,
    normalLocal,
    normalView,
    normalWorld,
    oneMinus,
    pow,
    positionLocal,
    positionViewDirection,
    positionWorld,
    select,
    sin,
    sqrt,
    smoothstep,
    step,
    fract,
    floor,
    texture3D,
    transformNormalToView,
    uniform,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { BASALT_FACES, BASALT_POINTS } from './earth-core-basalt.js';
import {
    fbm3, hash21, noise3, ridged3, snoise3,
} from './shared/odyssey-tsl-noise.js';
import { billboardWorld } from './shared/odyssey-tsl-billboard.js';
import { getLakeNoiseTexture, makeLakeNoiseSampler } from './shared/odyssey-lake-noise-bake.js';
import {
    bakeTileableNoise3DDataSteps, buildTileableNoise3D, tileableNoise3DTexture,
} from './shared/odyssey-baked-noise.js';
import { keepOdysseyTexture } from './shared/odyssey-resident-textures.js';
import { keptByChunk, noteEarthCoreArrays, takeKeptEarthCoreArrays } from './shared/earth-core-kept-arrays.js';

// Lake surface Y (mirrors LAVA_LAKE_Y in earth-core.js). Used for the emissive
// BLEED on prop bases near the lake line and the lake-distance grounding gradient.
const LAVA_LAKE_Y = -10;
// Lake centre (world XZ) the grounding distance gradient measures from. The chapter
// group is anchored at the path centre, so props use world position for the falloff.
const LAKE_CENTER_X = 0;
const LAKE_CENTER_Z = 0;
// The air over the lava, lit by the lake: the far lake hazes into it and its rim melts into it,
// matching the glow the vault's low walls take from the same lake (createVolcanoBackgroundTSL).
// A TSL node, annotated pure so it tree-shakes like the other module-level nodes.
const LAKE_LIT_AIR = /* @__PURE__ */ vec3(0.30, 0.095, 0.03);

/**
 * View-correct Fresnel rim (§4.3): pow(1 - |dot(normalView, viewDir)|, k). Works as
 * the camera dollies (no fixed +Z reference), so the silhouette is carved out of the
 * haze consistently rather than banding into crack-like stripes. `nView` lets callers
 * pass an analytically-recomputed view normal; defaults to the built-in normalView.
 */
function viewFresnel(k = 3.0, nView = normalView) {
    // Clamped: a dot of unit vectors can round past 1, and pow of a negative base is NaN, which
    // bloom spreads into a black block (as it once did on the old water surface's caustics).
    return pow(clamp(oneMinus(abs(dot(normalize(nView), positionViewDirection))), 0.0, 1.0), k);
}

// ── Shared fbm (mirrors earth-core.js noiseGLSL `fbm`, 4 octaves) ────────────────

/**
 * 4-octave fbm over the simplex stand-in, matching the chapter's inline GLSL `fbm`:
 * f += 0.5*snoise(p); p*=2.01; f += 0.25*snoise(p); p*=2.02; f += 0.125*snoise(p);
 * p*=2.03; f += 0.0625*snoise(p).
 */
function fbm(pInput, octaves = 4, sn = snoise3) {
    // octaves is a JS build-time count. The lake, canopy, clouds AND the shared moltenRockField
    // bodies pass 3: the 4th octave (amp 0.0625, ~8x freq) is sub-pixel detail eaten by haze/ACES
    // or the density smoothstep. Cutting it off the rock saved ~1.47s of earth-core's cold compile
    // (4211->2737ms, RTX 5080) with no visible change (screenshot A/B) — see compile-cost scoping.
    // `sn` selects the noise source: analytic snoise3 by default; the baked 3D-noise texture for
    // the forgiving low/mid-freq bulk under the ?earthCoreBakeNoise flag (see moltenRockField).
    const p0 = vec3(pInput);
    const p1 = p0.mul(2.01);
    const p2 = p1.mul(2.02);
    let f = sn(p0).mul(0.5)
        .add(sn(p1).mul(0.25))
        .add(sn(p2).mul(0.125));
    if (octaves >= 4) {
        const p3 = p2.mul(2.03);
        f = f.add(sn(p3).mul(0.0625));
    }
    return f;
}

// ── Bake lever (DEFAULT-ON) ──────────────────────────────────────────────────────
// Swaps the LOW/MID-freq bulk of moltenRockField (warp/rivers/crust, ~18 of its 21 snoise3)
// from analytic mx_noise to a single baked 3D-noise texture fetch each — trims earth-core's
// COLD WebGPU compile by ~900 ms (measured; warm-cache launches already compile fast, so this
// helps first launch / after a Dawn-cache evict). The sharp high-freq VEIN stays analytic
// (trilinear texture creasing would show as extra filaments there). In-scene A/B'd as
// imperceptible (docs §6b/§6c). Escape hatch: `?earthCoreBakeNoise=0` (dev URL) or
// `localStorage.serenity.earthCoreBakeNoise='0'` (packaged Electron) to force analytic.
function _readEarthCoreBakeFlag() {
    if (typeof window === 'undefined') return false;
    try {
        const url = new URLSearchParams(window.location.search).get('earthCoreBakeNoise');
        if (url === '0') return false;
        if (url === '1') return true;
        const ls = window.localStorage && window.localStorage.getItem('serenity.earthCoreBakeNoise');
        if (ls === '0') return false;
        if (ls === '1') return true;
    } catch { /* URL/localStorage unavailable — fall through to default */ }
    return true; // default ON
}
const EARTH_CORE_BAKE_NOISE = _readEarthCoreBakeFlag();
const BAKED_NOISE_PERIOD = 10; // world units per texture tile (features/unit = grid/period = 2)
let _bakedNoiseTex = null;
/** What the shared noise volume is baked from: texels a side, lattice cells a side, seed. */
const LAVA_NOISE = Object.freeze([96, 20, 1337]);

/**
 * Whether arrays kept across launches (shared/earth-core-kept-arrays.js) are this noise volume.
 * @param {Record<string, any>} kept
 * @returns {boolean}
 */
export function isKeptLavaNoise(kept) {
    return kept.data instanceof Float32Array && kept.data.length === LAVA_NOISE[0] ** 3
        && Array.isArray(kept.inputs) && kept.inputs.length === LAVA_NOISE.length
        && LAVA_NOISE.every((v, i) => v === kept.inputs[i]);
}

/**
 * Bake the chapter's shared noise texture ahead of the materials that sample it, in steps: the
 * first chapter-1 build of a session bakes it (30-110 ms in one go in a Node measurement, inside
 * whichever material asked first), and a build made while the map is on screen spreads it across
 * frames (chapter-build-steps.js). The same texture the samplers below bake on demand.
 * (2026-12-12: a launch after the first takes the texels an earlier launch kept, and bakes none.)
 * @returns {Generator<void, void, unknown>}
 */
export function* prepareEarthCoreNoiseSteps() {
    if (!EARTH_CORE_BAKE_NOISE || _bakedNoiseTex) return;
    const by = keptByChunk(import.meta.url);
    const kept = takeKeptEarthCoreArrays('noise', by, isKeptLavaNoise);
    const data = kept ? kept.data : (yield* bakeTileableNoise3DDataSteps(...LAVA_NOISE));
    if (!kept) noteEarthCoreArrays('noise', by, { data, inputs: [...LAVA_NOISE] });
    if (!_bakedNoiseTex) {
        _bakedNoiseTex = keepOdysseyTexture(tileableNoise3DTexture(data, LAVA_NOISE[0], BAKED_NOISE_PERIOD));
    }
}
function _getBakedNoiseSampler() {
    if (!_bakedNoiseTex) _bakedNoiseTex = keepOdysseyTexture(buildTileableNoise3D(96, 20, BAKED_NOISE_PERIOD, 1337));
    const invP = 1 / BAKED_NOISE_PERIOD;
    // Match snoise3's ~[-1,1]: sample R, wrap into [0,1), restore range.
    return (p) => texture3D(_bakedNoiseTex, fract(vec3(p).mul(invP))).r.mul(2.0).sub(1.0);
}
// [0,1] variant for the shared fbm3/ridged3 (their noise3 source is [0,1]-centred-0.5, and
// the baked texel is centred Perlin stored the same way — raw .r is distribution-compatible).
// Coordinate scale is 1/grid (= 0.05), NOT invP: the bake runs 2 features/unit, noise3's
// lattice ~1/unit, and the dome's unit-sphere domain would read the doubling as a new look.
function _getBakedNoise01Sampler() {
    if (!_bakedNoiseTex) _bakedNoiseTex = keepOdysseyTexture(buildTileableNoise3D(96, 20, BAKED_NOISE_PERIOD, 1337));
    return (p) => texture3D(_bakedNoiseTex, fract(vec3(p).mul(0.05))).r;
}

/**
 * The chapter's [0, 1] 3D noise source for the other Earth Core modules (the shaft walls): the
 * baked texture under the default-on bake lever, analytic value noise otherwise. One texture for
 * the whole chapter, so a new surface adds fetches, not a texture.
 * @returns {(p: *) => *} p (vec3 node) -> float node in [0, 1]
 */
export function earthCoreNoise01() {
    return EARTH_CORE_BAKE_NOISE ? _getBakedNoise01Sampler() : noise3;
}

/**
 * Height and fractures in rock space. Derivatives turn the same height
 * samples into a surface gradient in lighting space, even around the shaft
 * and on the rotating geodes. The determinant handles either winding.
 */
export function basaltSurface(pattern, point, normal, noise, scale = 1) {
    const p = pattern.mul(scale);
    const beds = noise(p.mul(vec3(0.19, 0.065, 0.19)));
    const flakes = noise(p.mul(vec3(0.47, 0.76, 0.47)));
    const chips = noise(p.mul(1.86));
    const plates = beds.mul(0.6).add(flakes.mul(0.4));
    const fault = noise(p.mul(vec3(0.175, 0.102, 0.175)).add(flakes.mul(0.24)).add(chips.mul(0.074)));
    const width = abs(fault.sub(0.5));
    const split = oneMinus(smoothstep(0.002, 0.046, width)).mul(smoothstep(0.39, 0.61, plates));
    const stepHeight = smoothstep(0.455, 0.54, flakes).mul(0.12);
    const relief = beds.add(flakes.mul(0.66)).add(chips.mul(0.135))
        .add(stepHeight).sub(split.mul(0.092))
        .div(scale);
    const dx = dFdx(point);
    const dy = dFdy(point);
    const a = cross(dy, normal);
    const b = cross(normal, dx);
    const det = dot(dx, a);
    const slope = a.mul(dFdx(relief)).add(b.mul(dFdy(relief)))
        .mul(det.div(max(det.mul(det), 1e-12)));
    // Dampen subpixel chips where a footprint spans several flakes.
    const detail = oneMinus(smoothstep(0.13, 0.62, max(length(dx), length(dy)).mul(scale)));
    const rockNormal = normalize(normal.sub(slope.mul(detail.mul(0.6).add(0.13))));
    const rough = smoothstep(0.25, 0.72, plates).mul(1.21).add(0.34)
        .mul(chips.mul(1.12).add(0.44));
    return {
        rockNormal, plates, rough, split,
    };
}

/**
 * THROUGH THE STEAM (Act I overhaul, 2026-10-20). The quench's shell draws after the cavern
 * (renderOrder 12), so every additive light of the chapter vanished behind it: the last third
 * of the climb was a featureless veil. The embers and the falls now draw AFTER the shell and
 * dim with distance by the same fog the steam lays over the rock (`uVeil`, the quench's
 * density squared — the board's own fog weight — over the chapter's base fog), so the ones
 * near the lens still show: sparks whitening into droplets as they rise through the vapour,
 * the falls glowing in it until the quench puts them out.
 * @param {*} uVeil the veil uniform (0 clear .. 1 dense)
 * @param {*} centreLocal vec3 node, the light's position in the group's local frame
 * @returns {*} float node, the share of the light that reaches the eye
 */
export function earthCoreVeilTransmission(uVeil, centreLocal) {
    const cameraLocal = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1.0)).xyz;
    const k = uVeil.mul(0.0385).add(0.0035);
    const d = length(cameraLocal.sub(centreLocal)).mul(k);
    return exp(d.mul(d).negate());
}
/** The quench's steam draws at renderOrder 12; the cavern's lights that must show through it, after. */
export const EARTH_CORE_THROUGH_STEAM_ORDER = 13;

// ── Shared molten-rock field (adapts pyrestorm's lava-river MOUNTAIN shader) ──────
//
// The old rock/column/pocket materials painted a flat near-black body with ONE
// ridge-noise crack band, which read as a tiled "cracked decal." This helper builds a
// proper glowing-magma field the way pyrestorm's MOUNTAIN_FRAGMENT_SHADER does:
//   1. a DOMAIN-WARPED fbm "flow" field (warp the lookup by a slow second fbm) so the
//      molten meanders in rivers instead of tiling;
//   2. a separate higher-frequency "crust" map that drops dark CHARRED CHUNKS floating
//      in the stream (pyrestorm's crustFactor) — this is what kills the repetition;
//   3. thin bright ridged VEINS/cracks of hot molten over the crust;
//   4. a slow emissive PULSE so the magma breathes.
// Returns { color, glow, crackHeat } in display space (callers add fresnel/baked bounce
// and cap). `pos` is the sample coordinate (object space), `heatBias` shifts how molten
// the body reads (0 = mostly charred rock, up to ~0.35 = a hot magma boulder), and
// `pool` (0..1) biases molten into recesses/downward faces so it pools like real lava.
function moltenRockField(pos, uTime, uPulseIntensity, heatBias, pool) {
    // §4.1 — lift the crust floor so "crust" is dark warm ROCK, never near-black voids
    // (the holey-mesh root cause). 0.045/0.018/0.008 → 0.07/0.03/0.012.
    // WAVE 3a — THIS FIELD OWNS THE CHAPTER'S PIXELS, so it owns its value structure.
    // Captures at four stations agree: the rock silhouette renders as saturated mid-red from
    // base to crown, which is what put 65 % of the frame in the luma 32-96 band while the
    // blacks and the fire were both fine. The Wave 1 study reached its structure the opposite
    // way — a near-black charred base, warmth re-admitted ONLY as a bounce from below and a
    // fresnel rim, both of which this material already has downstream.
    //
    // So the CRUST goes charred (it is rock that has cooled, not rock that is glowing) and the
    // cooling-molten river darkens. The bright river stop is untouched: the fire must stay
    // fire, or emptying the mid band just makes a grey cave.
    const uCrust = vec3(0.013, 0.006, 0.004); // charred rock — dark, still warm-hued
    const uRiverDark = vec3(0.105, 0.019, 0.006); // cooling molten (deep ember)
    const uRiverBright = vec3(0.92, 0.28, 0.035); // hot flowing magma, below yellow-white
    const uVein = vec3(0.95, 0.32, 0.04); // hottest crack core (warm-orange instead of gold-white)

    const ftime = uTime.mul(0.12);

    // Bulk noise source: baked 3D-texture fetch under ?earthCoreBakeNoise, else analytic.
    // The VEIN (below) always stays analytic — trilinear texture creasing shows there.
    const snBulk = EARTH_CORE_BAKE_NOISE ? _getBakedNoiseSampler() : snoise3;

    // 1. Domain warp: offset the river lookup by a slow low-freq fbm so the molten
    //    flows in meandering channels (no axis-aligned tiling).
    const warp = vec3(
        fbm(pos.mul(0.5).add(vec3(ftime, 0.0, 0.0)), 3, snBulk),
        fbm(pos.mul(0.5).add(vec3(0.0, ftime.mul(0.7), 5.0)), 3, snBulk),
        fbm(pos.mul(0.5).add(vec3(7.0, 0.0, ftime.mul(0.5))), 3, snBulk),
    ).mul(0.9);
    const warped = pos.add(warp);

    // River field: two octaves flowing at different rates → living molten rivers.
    const river1 = fbm(warped.mul(0.7).add(vec3(0.0, ftime.mul(1.3), 0.0)), 3, snBulk);
    const river2 = fbm(warped.mul(1.4).add(vec3(ftime.mul(-0.6), 0.0, ftime.mul(0.4))), 3, snBulk);
    const riverField = river1.mul(0.6).add(river2.mul(0.4)).add(0.5);

    // Pool the molten into recesses / down-facing crevices + the chosen heat bias.
    const riverIntensity = smoothstep(
        float(0.62).sub(heatBias).sub(pool.mul(0.12)),
        float(0.82).sub(heatBias.mul(0.5)),
        riverField,
    );

    // 2. Crust chunks: high-freq map that drops dark CHARRED islands into the stream
    //    (this is the variation that defeats the repetitive decal look).
    const crustMap = fbm(warped.mul(2.6).add(vec3(ftime.mul(0.4), 0.0, 0.0)), 3, snBulk).add(0.5);
    const crustFactor = smoothstep(0.34, 0.78, crustMap);

    // 3. Base gradient (river core is hotter), then float crust chunks over it.
    //    §4.1 — crust now MOTTLES rather than punching to near-black: mix strength
    //    0.72 → 0.55, and keep more base color in the fall-back mix (0.85/0.15 →
    //    0.7/0.3) so the body never collapses below the lit haze behind it.
    let color = mix(uRiverDark, uRiverBright, riverIntensity);
    color = mix(color, uCrust, crustFactor.mul(0.55));
    // Outside the rivers the body falls back to dark crust (but keeps 30% base).
    color = mix(uCrust, color, riverIntensity.mul(0.7).add(0.3));

    // 4. Thin bright veins (ridged crack threads) of hot molten over everything.
    const veinRidge = oneMinus(abs(fbm(warped.mul(3.2).add(vec3(0.0, ftime.mul(0.8), 0.0)), 3)));
    const veins = smoothstep(0.72, 0.93, veinRidge);
    const crackHeat = clamp(veins.add(riverIntensity.mul(0.5)), 0.0, 1.0);
    color = color.add(uVein.mul(veins).mul(0.46));

    // 5. Emissive pulse: the magma breathes (sin pulse biased to the molten zones).
    const breathe = sin(uTime.mul(1.6).add(pos.x.mul(0.15)).add(pos.z.mul(0.12)))
        .mul(0.5).add(0.5);
    const heatGlow = riverIntensity.mul(breathe.mul(0.35).add(0.65));
    color = color.add(uRiverBright.mul(heatGlow).mul(0.18));
    color = color.add(uRiverBright.mul(uPulseIntensity).mul(riverIntensity).mul(0.16));

    // §4.1 — FAKE AO instead of voids: where the crust map is DEEPEST, multiply the
    // body DOWN so dark reads as recessed/shadowed rock, not absence. Spared on the
    // molten veins (riverIntensity) so cracks still glow out of the crevices.
    const aoDepth = crustFactor.mul(oneMinus(riverIntensity.mul(0.6)));
    color = color.mul(mix(float(1.0), float(0.65), aoDepth));

    // §4.1 — clamp a minimum luminance floor so the darkest crust is still warm ROCK
    // (above the lit haze), never a see-through near-black hole.
    // Floor lowered with the crust: the old 0.05 floor was itself a mid-band generator,
    // holding every shadowed face above true black no matter how little light reached it.
    color = max(color, vec3(0.012, 0.005, 0.003));

    return { color, glow: heatGlow.add(veins.mul(0.6)), crackHeat };
}

/**
 * GENESIS PASS (2026-10-02): crust plates on a lava lake. A 2D cellular (Worley) field over a
 * 3x3 neighbourhood, unrolled at build time: `edge` is F2 - F1 (0 on the border between two
 * plates — where the melt shows through), `cellId` a per-plate random in [0, 1) for value
 * variation. 18 hashes; the lake only builds it on the High tier.
 * @returns {{ edge: *, cellId: * }}
 */
function lavaPlateField(p) {
    const cell = floor(p);
    const local = fract(p);
    let f1 = float(8.0);
    let f2 = float(8.0);
    let cellId = float(0.0);
    for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
            const offset = vec2(dx, dy);
            const id = cell.add(offset);
            const jitter = vec2(hash21(id), hash21(id.add(vec2(17.31, 41.7))));
            const toPoint = offset.add(jitter.mul(0.8).add(0.1)).sub(local);
            const d = dot(toPoint, toPoint);
            f2 = min(f2, max(f1, d));
            cellId = select(d.lessThan(f1), hash21(id.add(vec2(5.13, 2.71))), cellId);
            f1 = min(f1, d);
        }
    }
    return { edge: sqrt(f2).sub(sqrt(f1)), cellId };
}

// One site per patch of crust. Both shader stages use this exact clock and
// edge window so the shoulder rises and breaks where the hot skin opens.
function lavaBlister(xz, time) {
    const bp = xz.div(7.5);
    const bc = floor(bp);
    const jitter = vec2(hash21(bc), hash21(bc.add(vec2(7.1, 3.3))));
    const local = fract(bp).sub(0.5);
    const delta = local.sub(jitter.sub(0.5).mul(0.4)).mul(7.5);
    const radius = jitter.y.mul(0.94).add(1.22);
    const phase = fract(time.div(jitter.x.mul(5.0).add(4.0)).add(jitter.y.mul(7.0)));
    const alive = step(0.55, hash21(bc.add(vec2(13.7, 1.9))))
        .mul(oneMinus(smoothstep(0.38, 0.5, max(abs(local.x), abs(local.y)))));
    const rise = smoothstep(0.09, 0.61, phase);
    const melt = smoothstep(0.59, 0.648, phase);
    const swell = rise.mul(oneMinus(melt));
    const distance = length(delta).div(radius);
    const dome = oneMinus(smoothstep(0, rise.mul(0.57).add(0.48), distance));
    const after = smoothstep(0.6, 1, phase);
    const wake = distance.sub(after.mul(1.3).add(0.53));
    const rim = oneMinus(smoothstep(0, 0.29, abs(wake))).mul(melt).mul(oneMinus(after));
    const height = dome.mul(swell).add(rim.mul(0.42)).mul(radius).mul(0.78)
        .mul(alive);
    return {
        alive, height, distance, swell, rise, phase, after, wake, melt,
    };
}

// ── Opaque molten LAVA LAKE (the camera looks ACROSS it) ─────────────────────────
//
// THE #1 FIX. The old additive vertex-displaced PlaneGeometry seen edge-on read as a
// "wall of orange glass triangles." This is now a WIDE (360x360), LIFTED (y=-10),
// LOW-displacement, OPAQUE, NormalBlending, FrontSide, depthWrite lava LAKE: a calm
// mirror the camera looks across, ~70% dark charred crust / ~30% molten, with a
// fresnel grazing-angle reflection toward the cool obsidian toe and a thin bright
// horizon rim. `uDescent` lifts the lake emission as the camera drops toward it.
//
// Exported as `createLavaFloorTSL` (the public API name the plan + earth-core.js use)
// with a `createLavaLakeTSL` alias below for readability at call sites.
// `options.noise`: 'analytic' (default — the shared calibrated simplex, 19 noise bodies per fragment)
// or 'baked' (the SAME primitive baked into a periodic R16F 3D texture, 19 fetches — see
// shared/odyssey-lake-noise-bake.js and docs/ODYSSEY_EARTH_CORE_LAVA_LAKE_REMAKE_2026-08.md).
// `options.noiseSource`: an explicit `(p) => float` TSL closure (the playground's split A/B).
// `options.debug`: 0 (ship), 2 = tier-ID output (crust/mid/hot/bloom as flat colours) for mask
// statistics in captures — a BUILD-time option so the shipped graph is byte-identical.
// `options.uFlowDir`: S2-a — a vec3 uniform (unit, y = 0) the three flow fields drift along, from
// the lava-fall seat toward the lake centre. A rigid translation of each field, so marginals and
// every threshold are unchanged; null keeps today's three fixed drift vectors.
// `options.rimCrustBias`: S2-c — lifts the crust map by up to this much between radial 0.25 and
// 0.5 (the lake cools toward its edges: the Act I plan's "push crust % up at the lake rim"); 0 =
// off. Nothing inside radial 0.25, where the basins and the entry station live.
export function createLavaFloorTSL(uTime, uPulseIntensity = uniform(0), uDescent = uniform(0), options = {}) {
    let noiseMode = options.noise === 'baked' ? 'baked' : 'analytic';
    if (options.noiseSource) noiseMode = 'custom';
    const sn = options.noiseSource
        ?? (noiseMode === 'baked' ? makeLakeNoiseSampler(getLakeNoiseTexture()) : snoise3);
    const debugTiers = options.debug === 2;
    const uColorHot = uniform(new THREE.Color(0xff8a24)); // Warm molten orange (hottest veins)
    const uColorMid = uniform(new THREE.Color(0xb83208)); // Deep molten orange
    // Charred crust. Was 0x050206 — so near-black that the lake read as a VOID everywhere
    // outside the molten basins, which is what made the pillars look unattached: their bases
    // met no visible floor (user report 2026-08-12). Now dark warm ROCK with heat under it:
    // still the darkest value on the lake ladder, still far below the molten, but a surface.
    const uColorCool = uniform(new THREE.Color(0x1a0b06));
    // GENESIS PASS (2026-10-02): the lake MIRRORS THE LIT CAVERN. It was a cool obsidian sheen —
    // against walls that were black that was a fair accent, but once the vault glows with the
    // lake's own light (createVolcanoBackgroundTSL) a blue-black grazing reflection read as a dead
    // black band between the near molten and the glowing far wall. Now the grazing sheen is the
    // walls' warm glow, so the far lake melts into the far wall instead of meeting it at a ruler line.
    const uColorReflect = uniform(new THREE.Color(0x8a3e16)); // the lit cavern walls, reflected (~ the vault glow, linear 0.25,0.05,0.008)
    const uLegacyHot = uniform(new THREE.Color(0xffffaa)); // Legacy-floor yellow-white vein cores
    const uQuenchSilver = uniform(new THREE.Color(0x9fc2d4)); // silvery-blue pahoehoe sheen (seam)
    const uQuenchTeal = uniform(new THREE.Color(0x2a9eaa)); // teal quench end-state (seam)
    const uSeam = options.uSeam ?? uniform(0);
    // THE LAKE'S EVENTS (masterpiece pass, 2026-11-17; earth-core-clock.js is their schedule):
    //   uFountain  = (x, z, radius, power): a dome fountain swelling out of the lake at a vent;
    //   uFountainB = (height, age, 0, 0);
    //   uPlate     = (x, z, radius, amount): a reach of crust breaking up and skinning over again;
    //   uActivity  = the lake's mood, 0 banked .. 1 roused.
    // All in the lake's own XZ (the chapter group's). A build without them keeps the old graph.
    const uFountain = options.uFountain ?? null;
    const uFountainB = options.uFountainB ?? null;
    const uFissure = options.uFissure ?? null;
    const uPlate = options.uPlate ?? null;
    const uActivity = options.uActivity ?? null;
    // High builds moving plates and raised blisters. Low and Medium use
    // a cheaper set of fissures cut along the two main currents.
    const crustPlates = options.crustPlates === true;

    // MOLTEN BASINS (plan: legacy-floor revival). Designated pools along the rail where
    // the legacy additive floor's character returns at full energy — taller swells,
    // yellow-white veins, pulsing hot spots — while the dark-crust value structure owns
    // everything outside them. Centers/radii are baked at build from chapter-local
    // path samples (see createLavaFloor in earth-core.js).
    const basinList = Array.isArray(options.basins) ? options.basins : [];
    const basinMaskAt = (px, pz) => {
        let mask = float(0.0);
        basinList.forEach((b) => {
            const d = length(vec2(px.sub(b.x), pz.sub(b.z)));
            mask = max(mask, smoothstep(float(b.r), float(b.r * 0.4), d));
        });
        return clamp(mask, 0.0, 1.0);
    };

    // ── Vertex displacement → positionNode (gentle bubbling/flowing, NOT shards) ──
    // Plan: bubble*0.35 + flow*0.25 (down from 1.5 + 0.8) and a radial falloff to 0
    // at the rim so the lake reads flat-calm to the far shore, never a jagged wall.
    const posL = positionLocal;
    const vtime = uTime.mul(0.3);
    const bubble = sn(vec3(posL.x.mul(0.1), posL.z.mul(0.1), vtime));
    const flow = sn(vec3(posL.x.mul(0.05).add(vtime.mul(0.5)), posL.z.mul(0.05), vtime.mul(0.2)));
    const uvCentered = uv().sub(0.5);
    const radial = length(uvCentered);
    const rimFalloff = oneMinus(smoothstep(0.3, 0.55, radial)); // 1 center → 0 rim
    // Basin swells: inside the molten basins the surface rolls like the legacy floor
    // (~3x amplitude); outside them the lake stays the calm mirror the value ladder
    // depends on.
    const basinV = basinMaskAt(posL.x, posL.z);
    let displacement = bubble.mul(0.22).add(flow.mul(0.16))
        .mul(rimFalloff)
        .mul(basinV.mul(2.3).add(1.0))
        .mul(uPulseIntensity.mul(0.4).add(1.0));
    if (uFountain) {
        // The dome: the lake's skin lifted over the fountain's vent, a few units high.
        const domeD = length(vec2(posL.x.sub(uFountain.x), posL.z.sub(uFountain.y))).div(uFountain.z);
        displacement = displacement.add(exp(domeD.mul(domeD).mul(0.7).negate()).mul(uFountain.w)
            .mul(uFountainB.x.mul(0.035).add(0.75)));
    }
    if (crustPlates) {
        if (uFissure) {
            const offset = posL.xz.sub(uFissure.xy);
            displacement = displacement.add(exp(dot(offset, offset).mul(-0.31)).mul(uFissure.w).mul(1.37));
        }
        const blister = lavaBlister(posL.xz, uTime);
        displacement = displacement.add(blister.height.mul(rimFalloff));
        // A liquid mound and an outward travelling wake at each actual strike.
        for (const fall of options.falls ?? []) {
            if (!fall.impact) continue;
            const r = length(posL.xz.sub(vec2(fall.impact.x, fall.impact.z))).div(fall.width);
            const reach = oneMinus(smoothstep(0, 2.85, r));
            const wave = sin(r.mul(7.7).sub(uTime.mul(3.2)).add(fall.seed * 8));
            displacement = displacement.add(wave.mul(0.62).add(0.5).mul(reach));
        }
    }
    const displaced = vec3(posL.x, posL.y.add(displacement), posL.z);

    const vPos = varying(displaced);
    const vElevation = varying(displacement);
    const vBasin = varying(basinV);

    // ── Fragment temperature field → colorNode ──
    // DOMAIN-WARP the lookup (adapt pyrestorm's flow technique) so the molten reads as
    // meandering RIVERS of glowing lava, not a static amber temperature gradient.
    const ftime = uTime.mul(0.15);
    // Lava lake fbm dropped 4->3 octaves (perf): the largest co-visible surface in the chapter
    // (360x360 opaque plane the camera looks ACROSS); the finest octave is lost in haze + ACES.
    const warp = vec3(
        fbm(vPos.mul(0.035).add(vec3(ftime.mul(0.4), 0.0, 0.0)), 3, sn),
        0.0,
        fbm(vPos.mul(0.035).add(vec3(0.0, 0.0, ftime.mul(0.4)).add(9.0)), 3, sn),
    ).mul(6.0);
    // HEAT SHIMMER (masterpiece pass, 2026-11-17). Looking across the lake, the far melt is seen
    // through a hundred units of rising hot air: the pattern itself wobbles there, a fine fast
    // ripple that grows with distance (nothing at the eye's feet), so the far shore trembles.
    // The displaced surface is in lake space. Measure from the world
    // eye after both the lake and the chapter have been placed.
    const fromEye = positionWorld.sub(cameraPosition);
    const camDist = length(fromEye);
    const shimmerDist = smoothstep(35.0, 150.0, camDist);
    const shimmerWobble = vec3(
        sin(uTime.mul(3.1).add(vPos.z.mul(0.9)).add(vPos.x.mul(0.37))),
        0.0,
        sin(uTime.mul(2.6).add(vPos.x.mul(0.8)).sub(vPos.z.mul(0.29))),
    ).mul(shimmerDist).mul(0.55);
    const wPos = vPos.add(warp).add(shimmerWobble);
    // Drift of the three molten fields. Default: the authored fixed vectors. With `uFlowDir`
    // (S2-a) all three translate along the fall→centre direction at their authored SPEEDS
    // (|(1,0,0.5)| = 1.118, |(-0.3,0.2,0)| → 0.36 in-plane + the same 0.2 slice drift, |(0.1,0,0.15)|
    // = 0.18), so the rivers read as pouring away from the fall instead of three unrelated drifts.
    // SIGN: the offset is ADDED to the sampling coordinate, so the visible pattern moves along
    // MINUS the offset — the drift is −uFlowDir·speed·t. (Measured 2026-08-21 with block matching
    // between t = 9 and t = 11: +uFlowDir moved the rivers TOWARD the fall.)
    const uFlowDir = options.uFlowDir ?? null;
    const flowDrift1 = uFlowDir ? uFlowDir.mul(ftime.mul(-1.118)) : vec3(ftime, 0.0, ftime.mul(0.5));
    const flowDrift2 = uFlowDir
        ? uFlowDir.mul(ftime.mul(-0.36)).add(vec3(0.0, ftime.mul(0.2), 0.0))
        : vec3(ftime.mul(-0.3), ftime.mul(0.2), 0.0);
    const crackDrift = uFlowDir ? uFlowDir.mul(ftime.mul(-0.18)) : vec3(ftime.mul(0.1), 0.0, ftime.mul(0.15));
    const flow1 = fbm(wPos.mul(0.06).add(flowDrift1), 3, sn);
    const flow2 = fbm(wPos.mul(0.1).add(flowDrift2), 3, sn);
    const cracks = fbm(wPos.mul(0.3).add(crackDrift), 3, sn);
    // High-freq crust map: dark charred islands floating in the molten (pyrestorm).
    const rimCrustBias = Number.isFinite(options.rimCrustBias) ? options.rimCrustBias : 0;
    // Keep the finest of the three octaves for the pitted skin.
    const skin = wPos.mul(0.5).add(vec3(ftime.mul(0.2), 0.0, 0.0));
    const folds = skin.mul(2.01);
    const grit = sn(folds.mul(2.02));
    let crustMap = sn(skin).mul(0.5).add(sn(folds).mul(0.25)).add(grit.mul(0.125))
        .add(0.5);
    if (rimCrustBias > 0) crustMap = crustMap.add(smoothstep(0.25, 0.5, radial).mul(rimCrustBias));
    // WAVE 3a — THE STUDY'S CRUST WINDOW, ported. Wave 1 measured this exact trade three
    // times: at a wide window the lake is a dark floor with smears and stops being a key at
    // all; when the pale stop wins it becomes a cream beach. Crust is the MINORITY on a lake
    // that has to light a cathedral, so the window is narrowed and pushed up.
    let crustFactor = smoothstep(0.60, 0.90, crustMap);

    // THE EVENTS' HEAT. The fountain: a white-gold heart at its vent, and rings of fresh melt
    // travelling out from it through the crust. The plate: a reach (its edge broken by the flow,
    // not a disc) where the crust cracks open, glows, and skins over. The mood: the whole lake a
    // little hotter and more open when roused, darker and more crusted when banked.
    let eventHeat = float(0.0);
    let fountainCore = float(0.0);
    let plateBreak = float(0.0);
    if (uFountain) {
        const fd = length(vec2(vPos.x.sub(uFountain.x), vPos.z.sub(uFountain.y)));
        const fq = fd.div(uFountain.z);
        fountainCore = exp(fq.mul(fq).negate()).mul(uFountain.w);
        const rings = sin(fd.mul(0.85).sub(uFountainB.y.mul(3.4))).mul(0.5).add(0.5);
        const ringReach = exp(fq.div(-2.6)).mul(uFountain.w);
        eventHeat = eventHeat.add(fountainCore.mul(0.6)).add(rings.mul(ringReach).mul(0.16));
        crustFactor = crustFactor
            .mul(oneMinus(clamp(fountainCore.mul(1.6).add(rings.mul(ringReach).mul(0.55)), 0.0, 1.0)));
    }
    if (uPlate) {
        const pd = length(vec2(vPos.x.sub(uPlate.x), vPos.z.sub(uPlate.y)))
            .add(flow2.sub(0.5).mul(uPlate.z).mul(0.9));
        plateBreak = oneMinus(smoothstep(uPlate.z.mul(0.4), uPlate.z, pd)).mul(uPlate.w);
        eventHeat = eventHeat.add(plateBreak.mul(0.22));
        crustFactor = crustFactor.mul(oneMinus(plateBreak.mul(0.85)));
    }
    if (uActivity) {
        eventHeat = eventHeat.add(uActivity.sub(0.5).mul(0.17));
        crustFactor = crustFactor.mul(oneMinus(uActivity.sub(0.5).mul(0.45)));
    }

    // Lower base + wider contrast so most of the lake falls into the dark charred
    // crust band (the molten reads as glowing rivers/cracks across dark rock). Inside
    // the molten basins the temperature floor lifts so the pool reads mostly molten.
    const temp = clamp(
        flow1.mul(0.52).add(flow2.mul(0.28)).add(0.24)
            .add(vElevation.mul(0.08))
            .add(vBasin.mul(0.16))
            .mul(uPulseIntensity.mul(0.25).add(1.0))
            .add(eventHeat),
        0.0,
        1.0,
    );

    // The pale hot stop is reached only in the thinnest seams — `pow(...,3)` instead of a
    // linear ramp — so the lake body stays molten orange that still reads as melted ROCK.
    const hotMix = mix(uColorMid, uColorHot, pow(clamp(temp.sub(0.7).div(0.3), 0.0, 1.0), 3.0));
    const midMix = mix(uColorCool, uColorMid, temp.sub(0.4).div(0.3));
    // Floor the cool ramp: multiplying a near-black crust by a temperature that goes to zero
    // produced pure black, so the lake had no readable surface at its cold end.
    const coolMix = uColorCool.mul(clamp(temp.div(0.4), 0.34, 1.0));
    const lowColor = mix(coolMix, midMix, step(0.4, temp));
    let color = mix(lowColor, hotMix, step(0.7, temp));

    // Float dark charred crust islands over the molten (kills the amber-soup look).
    color = mix(color, uColorCool, crustFactor.mul(0.6));
    // QUANTISED GLITTER (plan §2.3): a hard smoothstep window makes discrete winking glints
    // on the melt seams instead of a smooth specular sheen. It is the cheapest thing in this
    // act that reads as "expensive", and it costs one smoothstep on a field already computed.
    const glint = smoothstep(0.62, 0.70, cracks).mul(oneMinus(crustFactor));
    color = color.add(uColorHot.mul(glint).mul(0.55));

    // Narrow bright molten veins/cracks (threads of glow across dark crust); brighter
    // where the crust has cracked open (no crust chunk on top). Inside the basins the
    // veins return to the legacy floor's yellow-white (#ffffaa cores over the orange
    // flows) at full energy; across the seam every vein quenches to the silvery-blue
    // pahoehoe sheen, then to teal — the ocean's first cyan.
    const veinIntensity = smoothstep(0.5, 0.66, cracks).mul(oneMinus(crustFactor.mul(0.7)));
    const seamMid = smoothstep(0.0, 0.55, uSeam);
    const seamEnd = smoothstep(0.55, 1.0, uSeam);
    let veinColor = mix(uColorHot, uLegacyHot, vBasin.mul(0.85));
    veinColor = mix(mix(veinColor, uQuenchSilver, seamMid), uQuenchTeal, seamEnd);
    color = color.add(veinColor.mul(veinIntensity).mul(vBasin.mul(0.5).add(0.48)));

    // Slow hot spots that pulse (sparse warm highlights, not a wash) — plus the legacy
    // floor's pow-3 pulse spots at full energy inside the basins, beat-reactive like
    // the original createLavaFloor shader.
    const hotSpot = pow(max(0.0, sn(wPos.mul(0.18).add(ftime.mul(1.4)))), 4.0);
    const heatAlive = oneMinus(uSeam.mul(0.6)); // molten emission dies across the seam
    color = color.add(uColorHot.mul(hotSpot).mul(0.24).mul(heatAlive));
    color = color.add(uLegacyHot.mul(hotSpot).mul(vBasin).mul(0.55).mul(heatAlive));
    color = color.add(
        uLegacyHot.mul(uPulseIntensity).mul(vBasin)
            .mul(veinIntensity.add(hotSpot)).mul(0.3)
            .mul(heatAlive),
    );

    // CRUST PLATES ON THE MELT (Genesis pass, 2026-10-02). Up close the lake was one flat red
    // sheet with soft dark blotches — a texture, not a lava lake. Real lava lakes (Nyiragongo,
    // Erta Ale) read as dark cooled plates jostling on the melt with incandescent seams between
    // them: so in the near/mid field (faded out before grazing range, where the cells would
    // alias) plates drift with the flow, each its own value, and the seams glow orange with
    // yellow-white cores — hottest in the molten basins, cooling silver -> teal across the quench.
    if (crustPlates) {
        // Slow rafts and a faster current underneath. Grit bites into the
        // edges, but the plate axes move with the large-scale flow.
        const near = oneMinus(smoothstep(30.0, 150.0, camDist));
        const close = oneMinus(smoothstep(29, 89, camDist));
        const plateWarp = vec2(flow1, flow2).mul(1.07);
        const plateP = wPos.xz.mul(0.086).add(plateWarp)
            .add(vec2(ftime.mul(0.23), ftime.mul(0.1)));
        const { edge, cellId } = lavaPlateField(plateP);
        const erosion = smoothstep(-0.15, 0.25, cracks.add(flow2.mul(0.44)).add(grit.mul(0.2)));
        const open = clamp(plateBreak.mul(0.81).add(fountainCore.mul(1.52)), 0, 1);
        const width = erosion.mul(erosion).mul(0.152).add(0.032).add(open.mul(0.18));
        const ragged = grit.mul(0.031).add(cracks.mul(0.058));
        const bank = edge.add(ragged).sub(width);
        const solid = smoothstep(-0.022, 0.051, bank).mul(oneMinus(open));
        const river = oneMinus(solid);
        const shelf = oneMinus(smoothstep(0, 0.108, abs(bank)));
        const core = oneMinus(smoothstep(0.0, width.mul(0.7), edge));
        const clinker = smoothstep(0.31, 0.69, crustMap.add(cracks.mul(0.32)));
        const falloff = oneMinus(smoothstep(-0.03, 0.39, bank));
        const incandescent = erosion.mul(0.72).add(0.18).mul(heatAlive);

        // A thick dark top, glowing undercut and a narrow rim facing the
        // adjacent current. Reuse the relief for reflections in the glassy skin.
        const chips = smoothstep(0.12, 0.46, grit.add(clinker.mul(0.42)).add(cracks.mul(0.37)));
        const relief = solid.mul(cellId.mul(0.28).add(0.31))
            .add(grit.mul(0.068)).add(chips.mul(0.085)).add(clinker.mul(0.22));
        const point = vPos.xz;
        const dx = dFdx(point);
        const dy = dFdy(point);
        const det = dx.x.mul(dy.y).sub(dx.y.mul(dy.x));
        const slope = vec2(dy.y, dy.x.negate()).mul(dFdx(relief))
            .sub(vec2(dx.y, dx.x.negate()).mul(dFdy(relief)))
            .mul(det.div(max(det.mul(det), 1e-10)));
        const N = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
        const light = clamp(dot(N, vec3(0.74, 0.32, 0.59)), 0, 1);
        const sheen = pow(max(dot(N, normalize(vec3(0.54, 1.24, -0.75))), 0.0), 9.0);
        const ash = mix(vec3(0.006, 0.005, 0.011), vec3(0.032, 0.023, 0.034), clinker)
            .mul(cellId.mul(0.91).add(0.65)).mul(light.mul(1.2).add(0.54));
        const reflected = vec3(0.038, 0.046, 0.063).mul(sheen).mul(close).mul(chips);
        const heat = vec3(0.41, 0.042, 0.004).mul(falloff.mul(0.4).add(0.028))
            .mul(light.mul(1.5).add(0.38)).mul(incandescent);
        const cooling = smoothstep(0.4, 0.68, temp).mul(0.3).add(0.043);
        const raft = mix(ash.add(heat).add(reflected), color, cooling);
        const streak = sin(flow2.mul(23).add(cracks.mul(9)).sub(uTime.mul(1.63)));
        const churn = smoothstep(-0.28, 0.53, grit.mul(0.78).add(streak.mul(0.24)).add(cracks));
        // Keep the banks at cherry red and reserve pale gold for the
        // narrow moving thread at the centre of an open channel.
        const stream = mix(vec3(0.57, 0.024, 0.002), vec3(1.0, 0.205, 0.006), churn);
        const thread = core.mul(core).mul(erosion).mul(vBasin.mul(0.21).add(0.29)).add(open.mul(0.19));
        const fluid = mix(stream, uLegacyHot, thread).mul(incandescent).add(color.mul(0.21));
        const lip = vec3(0.85, 0.139, 0.008).mul(shelf).mul(incandescent)
            .mul(chips.mul(0.48).add(0.11))
            .mul(close);
        const melt = mix(raft, fluid, river).add(lip);
        color = mix(color, melt, near.mul(oneMinus(uSeam)));

        const blister = lavaBlister(vPos.xz, uTime);
        const dist = blister.distance.add(cracks.mul(0.49)).add(grit.mul(0.17));
        const thin = oneMinus(smoothstep(0.0, 0.19, abs(dist.sub(blister.rise.mul(0.42).add(0.38)))));
        const skinCover = oneMinus(smoothstep(0.22, 0.92, dist)).mul(blister.swell);
        const life = near.mul(heatAlive).mul(blister.alive);
        const tear = smoothstep(0.31, 0.62, crustMap.add(grit.mul(0.32)));
        const burst = blister.melt.mul(oneMinus(smoothstep(0.63, 0.74, blister.phase)))
            .mul(oneMinus(smoothstep(0.0, 1.12, dist)));
        const ripple = oneMinus(smoothstep(0, 0.21, abs(blister.wake.add(cracks.mul(0.47)))))
            .mul(oneMinus(blister.after)).mul(blister.melt);
        const shell = mix(vec3(0.036, 0.013, 0.012), vec3(0.42, 0.053, 0.003), tear);
        color = mix(color, shell, skinCover.mul(life))
            .add(uColorHot.mul(thin.mul(blister.swell).add(ripple)).mul(tear.mul(0.48).add(0.085)).mul(life))
            .add(vec3(1.0, 0.41, 0.055).mul(burst).mul(0.89).mul(life));
    } else {
        // Low and Medium: follow the two currents already sampled for the
        // temperature ramp. No cell search, extra texture or extra vertices.
        const near = oneMinus(smoothstep(42, 154, camDist));
        const shear = flow1.add(flow2.mul(0.61)).add(cracks.mul(0.18)).add(grit.mul(0.017));
        const edge = abs(shear.sub(0.096));
        const width = smoothstep(-0.15, 0.24, cracks.add(grit.mul(0.13)))
            .mul(0.058).add(0.016).add(plateBreak.mul(0.03));
        const melt = oneMinus(smoothstep(0.002, width, edge));
        const core = oneMinus(smoothstep(0, width.mul(0.28), edge));
        const shelf = oneMinus(smoothstep(width, width.add(0.083), edge));
        const clinker = smoothstep(0.31, 0.7, crustMap.add(grit.mul(0.22)));
        const coals = vec3(0.27, 0.019, 0.002).mul(shelf).mul(clinker)
            .add(vec3(0.013, 0.012, 0.021).mul(clinker));
        const lava = mix(vec3(0.84, 0.115, 0.006), uLegacyHot, core.mul(0.5))
            .mul(melt).mul(grit.mul(0.4).add(0.78));
        const heated = color.mul(clinker.mul(0.42).add(0.43)).add(coals).add(lava);
        color = mix(color, heated, near.mul(oneMinus(uSeam)));
    }

    if (uFountain) {
        // The fountain's heart: white-gold where the melt wells up, falling to orange at its rim.
        color = color.add(uLegacyHot.mul(fountainCore.mul(fountainCore).mul(fountainCore)).mul(0.6))
            .add(uColorHot.mul(fountainCore).mul(0.30).mul(cracks.mul(0.8).add(0.5)));
    }

    if (uFissure) {
        const d = length(vPos.xz.sub(uFissure.xy)).add(cracks.mul(0.98));
        const pool = oneMinus(smoothstep(0, 2.79, d));
        const swell = sin(d.mul(2.86).sub(uTime.mul(3.43)));
        const ripple = smoothstep(0.54, 1, swell.add(grit.mul(0.36)))
            .mul(oneMinus(smoothstep(0.9, 6.8, d)));
        color = color.add(vec3(1.0, 0.45, 0.054).mul(pool).add(uColorHot.mul(ripple).mul(0.43))
            .mul(uFissure.w));
    }
    // Only the two long falls reach the lake. The hot rim drags with
    // the local current. Clinker breaks its crest into separate tongues
    // which cool back to copper as they cross the plates.
    if (crustPlates && options.falls?.length) {
        const drag = flow1.mul(0.52).add(flow2.mul(0.33)).add(cracks.mul(0.31)).add(grit.mul(0.085))
            .toVar();
        const tear = smoothstep(-0.2, 0.3, grit.mul(0.64).add(cracks).sub(crustFactor.mul(0.4))).toVar();
        const molten = mix(vec3(0.95, 0.14, 0.009), vec3(1.42, 0.79, 0.18), tear).mul(heatAlive).toVar();
        for (const fall of options.falls) {
            if (!fall.impact) continue;
            const r = length(vPos.xz.sub(vec2(fall.impact.x, fall.impact.z))).div(fall.width).toVar();
            const edge = r.add(drag.mul(smoothstep(0.1, 2.3, r).mul(0.78).add(0.4))).toVar();
            const wave = sin(edge.mul(7.7).sub(uTime.mul(3.2)).add(fall.seed * 8));
            const curl = smoothstep(0.67, 1.06, wave.add(tear.mul(0.32)));
            const hot = curl.mul(oneMinus(smoothstep(0.4, 3.2, r))).mul(smoothstep(0.07, 0.44, r));
            color = color.mul(smoothstep(0.15, 2.3, edge).mul(0.65).add(0.35))
                .add(molten.mul(hot).mul(tear.mul(0.82).add(0.18)))
                .add(molten.mul(oneMinus(smoothstep(0.16, 0.91, edge))).mul(0.86));
        }
    }

    // Fresnel grazing-angle reflection: at the shallow look-across angle the lake
    // surface picks up a cool obsidian sheen, breaking the monochrome amber (<10%).
    // The lake is horizontal (normal = +Y), so the grazing term is driven by how
    // shallow the view ray is to the surface (small |viewDir.y| → strong fresnel).
    const viewDir = normalize(fromEye);
    const fresnel = pow(oneMinus(clamp(abs(viewDir.y), 0.0, 1.0)), 3.0);
    color = mix(color, uColorReflect, fresnel.mul(0.42));

    // §3.1 Bright hot/dark horizon RIM line: a crisp molten edge where the lake meets
    // the far wall (the rim ring of the wide plane), so the floor reads as having a
    // far EDGE and the cavern a size. Driven off the centred radial: a thin bright
    // band near the rim, fading to charred just outside it. `uDescent` lifts it as the
    // camera nears the lake (the far shore opens up on the descent reveal).
    // SOFTENED 2026-10-01: at 1.65x over a 0.08-wide band, the ring compressed at grazing
    // angle into one hard, perfectly straight orange line across the opening frame — a laser
    // level, not a shore. Wider, dimmer, and broken along its length by the crust it meets, it
    // reads as the hot margin where the lake laps the far walls.
    const rimBand = smoothstep(0.30, 0.42, radial)
        .mul(oneMinus(smoothstep(0.42, 0.53, radial)));
    const rimPulse = sin(uTime.mul(0.8).add(radial.mul(40.0))).mul(0.12).add(0.88);
    // Broken by the lake's own flow, not by a straight sinusoid: `sin(x*37 + y*29)` cut the rim
    // ring into regular soft stripes, which across the lake read as a row of lit rectangles on
    // the far shore (audit 2026-10-18: "the core reads as a box").
    const rimBreak = smoothstep(0.30, 0.70, flow2);
    const rimGlow = rimBand.mul(rimPulse).mul(rimBreak.mul(0.7).add(0.3)).mul(uDescent.mul(0.5).add(0.6));
    color = color.add(uColorHot.mul(rimGlow).mul(0.6));
    // Beyond the rim the lake melts into the lake-lit air the vault glows with at that height.
    // It fell to near-black charred shore when the vault was black; against the lit wall that
    // drew the plane's square edge as a dark ruler line across the descent (audit 2026-10-18).
    // Full by the square's corners (radial 0.707), so no edge of the plane is ever drawn.
    const beyondRim = smoothstep(0.46, 0.64, radial);
    color = mix(color, LAKE_LIT_AIR, beyondRim);

    // §5.5 (cheap) heat-shimmer: wobble the molten read in the lower/near frame by a
    // small sin(uTime + worldY) so the lake surface visibly RIPPLES with heat. No pass.
    const shimmer = sin(uTime.mul(1.7).add(vPos.x.mul(0.08)).add(vPos.z.mul(0.06)))
        .mul(0.04).add(1.0);
    color = color.mul(shimmer);

    // Descent drama: the lake glows hotter as the camera drops toward it. Capped low
    // so the dark crust stays dark (no orange-slab blowout).
    const descentLift = uDescent.mul(0.18).add(0.92);
    color = color.mul(uPulseIntensity.mul(0.2).add(descentLift));

    // §5.6 atmospheric depth (manual for MeshBasic): mix toward the warm haze color
    // with camera distance so the far reaches of the wide lake desaturate into fog and
    // the near surface stays crisp — the depth cue lit materials get free from fogNode.
    // GENESIS PASS (2026-10-02): the air over a lava lake GLOWS — it is lit by the lake itself. The
    // old haze was a near-black smoke, so the far half of the lake fell into a dark band between
    // the near molten and the (now lake-lit) far wall. The far lake now hazes into the same warm
    // lit air the vault glows with, so floor, air and wall read as one lit chamber.
    const fogAmt = smoothstep(40.0, 260.0, camDist).mul(0.55);
    color = mix(color, LAKE_LIT_AIR, fogAmt);

    // Cap the displayed emission below 1.0 (soft) so ACES+bloom gild, never clip.
    // Basin vein cores may cross the 0.85 bloom threshold (sanctioned "vein centers"
    // in the palette law); outside the basins the original cap holds the dark-crust
    // value ladder, and the white-hot #ffe6b0 tier stays reserved for the First Heart.
    const cap = mix(vec3(0.78, 0.46, 0.26), vec3(0.93, 0.9, 0.62), clamp(vBasin.add(fountainCore), 0.0, 1.0));
    if (debugTiers) {
        // Tier-ID output for mask statistics (captures only), defined on the ladder's OWN fields
        // so the masks mean what the art law means (70 % crust / 30 % molten):
        //   crust  (blue)  — crustFactor ≥ 0.5, or temp < 0.4 (the cool end of the ladder)
        //   molten (green) — 0.4 ≤ temp < 0.7 and not crust (midMix: the rivers)
        //   hot    (red)   — temp ≥ 0.7 and not crust (hotMix: the pale seams / basin cores)
        //   bloom  (white) — PRE-cap luma ≥ 0.85 (what the bloom pass would pick up)
        // (A first cut binned by luma alone and filed most of the dark molten as crust.)
        const luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
        const isCrust = max(step(0.5, crustFactor), oneMinus(step(0.4, temp)));
        const heatTier = step(0.4, temp).add(step(0.7, temp)); // 0 cool, 1 molten, 2 hot
        const moltenTier = mix(heatTier, float(0.0), isCrust); // crust wins
        const tier = max(moltenTier, step(0.85, luma).mul(3.0));
        color = mix(
            mix(vec3(0.0, 0.0, 1.0), vec3(0.0, 1.0, 0.0), clamp(tier, 0.0, 1.0)),
            mix(vec3(1.0, 0.0, 0.0), vec3(1.0, 1.0, 1.0), clamp(tier.sub(2.0), 0.0, 1.0)),
            clamp(tier.sub(1.0), 0.0, 1.0),
        );
    } else {
        color = min(color, cap);
    }

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = `earth-core-lake-${noiseMode}${uFlowDir ? '-flow' : ''}`
        + `${rimCrustBias > 0 ? '-rim' : ''}${debugTiers ? '-debug' : ''}`;
    material.positionNode = displaced;
    material.colorNode = color;
    material.transparent = false;
    material.side = THREE.FrontSide;
    material.depthWrite = true;
    material.blending = THREE.NormalBlending;
    material.userData.emitsBloom = true;
    material.userData.uniforms = {
        uColorHot, uColorMid, uColorCool, uColorReflect, uLegacyHot, uSeam,
    };

    // §3.1 Widen the readable floor to 360×360 so the lake is visible ACROSS the whole
    // descent (the single highest-impact composition change).
    // Spend vertices within the cavern. The shoreline and UV falloff keep
    // their world radii. Outside the walls the grid opens out into the haze.
    const segments = crustPlates ? 124 : 72;
    const geometry = new THREE.PlaneGeometry(360, 360, segments, segments);
    geometry.rotateX(-Math.PI / 2);
    if (crustPlates) {
        const compress = (v) => v * (0.32 + 0.68 * (v / 180) ** 2);
        const pos = geometry.attributes.position;
        const tex = geometry.attributes.uv;
        for (let i = 0; i < pos.count; i += 1) {
            const x = compress(pos.getX(i));
            const z = compress(pos.getZ(i));
            pos.setXYZ(i, x, 0, z);
            tex.setXY(i, x / 360 + 0.5, 0.5 - z / 360);
        }
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = LAVA_LAKE_Y; // Lifted: the camera looks ACROSS a wide lake
    mesh.name = 'lava-lake';
    return { mesh, material, geometry };
}

// ── Distant LAVA-FALL hero (tall additive plane, downward molten streak) ──────────
//
// A focal scale-cue: a tall plane far down the corridor, biased off-centre, with a
// downward-scrolling FBM molten streak (hot core → mid shoulder, side-feathered to 0)
// and a glowing splash pool at the lake line. Additive + capped + feathered so it
// blooms soft, never clips. `uDescent` brightens it as the camera descends toward it.
export function createLavaFallTSL(uTime, uPulseIntensity = uniform(0), uDescent = uniform(0), options = {}) {
    const uOpacity = options.uOpacity ?? uniform(1);
    const uHot = uniform(new THREE.Color(0xffb45a)); // molten core
    const uMid = uniform(new THREE.Color(0xf0520b)); // deep ember shoulder
    const uCool = uniform(new THREE.Color(0x180400)); // charred margins

    const uvc = uv();
    const { x } = uvc;
    const { y } = uvc; // 0 at bottom (splash) → 1 at top (lip)

    // §5.5 (cheap) heat-shimmer: wobble the sampled uv by sin(uTime + worldY)*small so
    // the falling molten visibly shears with rising heat (strongest near the splash).
    const shimmer = sin(uTime.mul(2.2).add(y.mul(9.0))).mul(0.012).mul(oneMinus(y).add(0.3));
    const xs = x.add(shimmer);

    // Downward-scrolling FBM streak: the molten falls, so the noise field scrolls UP
    // in uv (the surface appears to move down). Vertical stretch for streaky flow.
    const streakP = vec3(xs.mul(5.0), y.mul(2.2).add(uTime.mul(0.5)), uTime.mul(0.1));
    // 3 octaves (was default 4): the lava-fall is a distant, additive, edge-feathered
    // plane; the 4th octave (amp 0.0625, ~8x/~16x freq) is sub-pixel here — same
    // proven-safe class as the 4->3 rock-field cut. Trims 2 snoise3 off ch1's cold compile.
    const streak = fbm(streakP, 3).mul(0.5).add(0.5);
    const streak2 = fbm(streakP.mul(2.0).add(vec3(0.0, uTime.mul(0.8), 0.0)), 3).mul(0.5).add(0.5);
    const flowField = streak.mul(0.65).add(streak2.mul(0.35));

    // The falling column is a vertical band centred horizontally; columns of molten.
    const columnMask = oneMinus(smoothstep(0.0, 0.42, abs(xs.sub(0.5))));
    const intensity = clamp(flowField.mul(columnMask), 0.0, 1.0);

    // Glowing splash pool: a bright bloom at the base where the fall hits the lake.
    const splash = oneMinus(smoothstep(0.0, 0.2, y))
        .mul(oneMinus(smoothstep(0.0, 0.55, abs(xs.sub(0.5)))));
    const splashPulse = sin(uTime.mul(2.0)).mul(0.15).add(0.85);

    const heat = clamp(intensity.add(splash.mul(splashPulse).mul(0.7)), 0.0, 1.0);

    let color = mix(uCool, uMid, smoothstep(0.0, 0.55, heat));
    color = mix(color, uHot, smoothstep(0.5, 1.0, heat));
    const descentLift = uDescent.mul(0.34).add(0.95);
    color = color.mul(uPulseIntensity.mul(0.2).add(descentLift));
    color = min(color, vec3(0.95, 0.88, 0.78));

    // Side + top/bottom feather to 0 BEFORE the quad edge so there is no hard rect.
    const sideFeather = smoothstep(0.0, 0.18, x).mul(oneMinus(smoothstep(0.82, 1.0, x)));
    const topFeather = oneMinus(smoothstep(0.86, 1.0, y));
    const bottomFeather = smoothstep(0.0, 0.05, y);
    const alpha = heat.mul(sideFeather).mul(topFeather).mul(bottomFeather).mul(0.86)
        .mul(uOpacity);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    // FLAT SURFACE, ONE PASS (plan item: forceSinglePass audit, 2026-08-22). `transparent +
    // DoubleSide` makes three draw the object TWICE — BackSide then FrontSide (Renderer.js
    // renderObject / _renderTransparents) — which exists so a CLOSED transparent shell sorts
    // against itself. Every surface here is a single facet (a billboard quad, a plane, an open
    // cone) with depthWrite off, so the second pass re-shades the same fragments: it doubles the
    // fill and, because the passes differ only in `material.side`, it compiles a SECOND pipeline
    // per material (33 of them across the startup groups). Precedent: odyssey-planet-aurora.js.
    material.forceSinglePass = true;
    material.blending = THREE.AdditiveBlending;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge (ChapterEnvironmentManager)
    material.userData.uniforms = { uHot, uMid, uCool };

    const geometry = new THREE.PlaneGeometry(96, 220, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'lava-fall';
    return { mesh, material, geometry };
}

// ── Vertical god-ray cone (low-opacity ember-light shaft over the lake) ───────────
//
// A large, low-opacity vertical cone of warm light suggesting a shaft punching down
// through the ash to the lake. Additive, very low alpha, radial-feathered, renderOrder
// behind the set pieces. 3–4 of these are placed by earth-core.js. No hard edges.
export function createGodRayConeTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    const uOpacity = options.uOpacity ?? uniform(1);
    const uTint = uniform(new THREE.Color(0xff8a2e));

    const uvc = uv();
    // Cone uv: ConeGeometry side uv maps `y` along the height (0 bottom/tip → 1
    // top/base) and `x` around the circumference. Brighter near the top (the light
    // source) fading toward the tip, with a soft top/bottom feather; the conical
    // geometry itself provides the volumetric silhouette (no angular-seam masking).
    const yBand = uvc.y;
    const vertical = smoothstep(0.0, 0.3, yBand).mul(oneMinus(smoothstep(0.8, 1.0, yBand)));
    const shimmer = sin(uTime.mul(0.6).add(uvc.y.mul(4.0))).mul(0.12).add(0.88);

    // §5.4 (cheap) depth-fade: a true soft-particle edge-fade reads scene depth (a post
    // pass — DEFERRED). The cheap material-level version fades the cone out as it nears
    // the camera so it never hard-cuts through a near geode (the worst "pops through"
    // tell): grazing the camera = transparent, far = full. No depth texture needed.
    const camDist = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(8.0, 28.0, camDist);
    // INSIDE FADE: a camera inside the shaft sees both DoubleSide walls of an additive shell —
    // a full-screen wash, not a shaft. Fade the whole cone out as the eye nears its axis
    // (radius 26 in geometry units, scaled per mesh). The shaft is a thing you SEE, never fog
    // you stand in.
    const axisDist = length(cameraPosition.xz.sub(modelPosition.xz)).div(modelScale.x.max(1e-3));
    const insideFade = smoothstep(22.0, 40.0, axisDist);

    const intensity = clamp(vertical.mul(shimmer), 0.0, 1.0);
    const color = uTint.mul(uPulseIntensity.mul(0.15).add(1.0));
    // FACING FADE — the lesson Act II already paid for on its own god rays, applied here.
    // A cone is a SHELL standing in for a volume, so without dimming where it is seen
    // edge-on it draws its own silhouette: the in-game captures show hard pale WEDGES rather
    // than columns of light, which is both the least painterly thing in the chapter and a
    // sizeable slice of its mid-band. The grazing angle IS the boundary, so fading there
    // means the shape has no visible edge at all.
    const rayView = normalize(cameraPosition.sub(positionWorld));
    const facingFade = pow(abs(dot(normalWorld, rayView)), 0.85);
    const alpha = intensity.mul(nearFade).mul(insideFade).mul(facingFade)
        .mul(0.06)
        .mul(uOpacity);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = min(color, vec3(0.9, 0.82, 0.7));
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.blending = THREE.AdditiveBlending;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = { uTint };

    // Open cone (wide base at top sky, narrow toward the lake): tip down.
    const geometry = new THREE.ConeGeometry(26, 120, 16, 1, true);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'god-ray-cone';
    mesh.renderOrder = -8;
    return { mesh, material, geometry };
}

// ── Volcanic background sphere (-90 backstop; must NOT bloom) ─────────────────────
//
// Darker vault ceiling for the value hierarchy: the dome is near-black charred rock
// with only a low warm GLOW BAND at the bottom (the lake's reflected light) so ~70%
// of the frame is deep rock and the molten reads as figure against ground.
export function createVolcanoBackgroundTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    // THE VAULT, REBORN (2026-10-01) — the Act I value study's ceiling, ported at last.
    //
    // The camera looks straight up this shell for ~80 % of the chapter, and until now it never
    // saw it: at the old fog density 0.014 everything past ~120 u was >94 % fog colour, so the
    // convection belt and the folded-in canopy (24 noise octaves per pixel) shaded pixels nobody
    // could see. With the fog re-palleted and thinned (chapter-profile.js), this shader IS the
    // ceiling, so it carries the study's proven device (src/playground/effects/
    // act1-earth-core.effect.js §1) instead:
    //   - a near-black CHARRED body (indigo-charcoal, not red) that admits the lake's warm
    //     bounce only low down, where the key actually reaches;
    //   - DARKNESS-GATED ember veins: thin ridged filaments at crack scale, invisible where the
    //     lake already lights the rock and blazing where it does not;
    //   - a sparse "galaxy" of twinkling ember points in the rock (a painted film's ceiling, in fire);
    //   - THE CRACK at the crown: the act's one cool accent, starved to a hint at the start and
    //     widening as the traveller climbs toward it (uAscent), the light the steam opens onto.
    // Values overshoot the study's flat-playground ones for the in-game ACES + master grade.
    const uAscent = options.uAscent ?? uniform(0);
    const posL = positionLocal;
    const dir = normalize(posL);
    // Height 0 at the lake horizon, 1 at the vault crown.
    const vH = clamp(dir.y.mul(0.5).add(0.5), 0.0, 1.0);
    const n3Bg = EARTH_CORE_BAKE_NOISE ? _getBakedNoise01Sampler() : noise3;

    // The key's reach: the lava lake lights the cavern FLOOR and dies with height.
    const keyReach = pow(oneMinus(vH), 3.2);
    const pulse = sin(uTime.mul(0.5)).mul(0.5).add(0.5);
    const vaultBase = vec3(0.0060, 0.0050, 0.0095); // 0x0d0b12 charred indigo, overshot
    // The lake's bounce on the low walls - a warm GREY, not a red (see the haze note below).
    const vaultWarm = vec3(0.028, 0.017, 0.012);
    let color = mix(vaultBase, vaultWarm, keyReach.mul(pulse.mul(0.25).add(0.75)));
    color = color.add(vec3(0.030, 0.016, 0.008).mul(uPulseIntensity).mul(keyReach));

    // Rock grain — LOW frequency on purpose (the study: column-scale noise reads as speckle at
    // vault range). Value variation only; no hue.
    const grain = fbm3(dir.mul(3.4), 3, n3Bg);
    color = color.mul(grain.mul(0.6).add(0.7));

    // THE LAKE LIGHTS THE CAVERN (Genesis pass, 2026-10-02). The key is the lava BELOW, but the
    // vault never showed it: looking across the lake the eye met black rock with ember squiggles
    // right down to the lake's far edge — a night sky, and a ruler-straight horizon. Now the walls
    // glow with the lake's light just above (and just below — the band beyond the lake's 180 u
    // rim that read as a black stripe) the lava, fading with height, breathing with the lake's
    // surge. The shell sits at the group origin, 10 u above the lake, unscaled, so posL.y minus
    // the lake height is world units above the lava. It is what makes the cavern a lit chamber.
    const aboveLake = posL.y.sub(LAVA_LAKE_Y);
    // A near band (the lake-lit walls) plus a faint long tail: the lava's bounce still warms the
    // upper vault the climb looks into (without it the shaft fell to luma ~14 and the step into
    // the steam grew to the seam gate's limit).
    const lakeGlow = exp(abs(aboveLake).div(58.0).negate())
        .add(exp(abs(aboveLake).div(240.0).negate()).mul(0.22));
    const lakeBreath = magmaSurgeTSL(uTime).mul(0.22).add(0.8);
    color = color.add(vec3(0.36, 0.115, 0.035).mul(lakeGlow).mul(lakeBreath)
        .mul(grain.mul(0.5).add(0.75)));

    // Across the opening, heat haze separates two broken silhouettes on
    // the far shore. Keep the profile tied to the vault as the head turns.
    const bearing = vec3(dir.x, 0.27, dir.z);
    const buttress = n3Bg(bearing.mul(8.0));
    const spurs = n3Bg(bearing.mul(29.0)).mul(0.7)
        .add(n3Bg(bearing.mul(94.0)).mul(0.3));
    const line = smoothstep(0.23, 0.79, buttress).mul(32).add(spurs.mul(24)).sub(10);
    const ledge = n3Bg(bearing.mul(16.0).add(3.0)).mul(30.0).add(spurs.mul(9)).sub(11.0);
    const foot = smoothstep(-3.5, 6, aboveLake);
    const farBank = oneMinus(smoothstep(line, line.add(1.3), aboveLake));
    const nearBank = oneMinus(smoothstep(ledge, ledge.add(0.78), aboveLake));
    const backlight = exp(abs(aboveLake.sub(line)).mul(-0.078)).mul(lakeBreath);
    color = color.add(vec3(0.29, 0.076, 0.009).mul(backlight))
        .mul(oneMinus(farBank.mul(foot).mul(0.43)))
        .mul(oneMinus(nearBank.mul(foot).mul(0.62)));
    // DARKNESS-GATED VEINS. ridged3 -> filaments; 11.0 puts the filament width at crack scale
    // on a 250 u shell (at 2.1 the study's first capture read as orange nebula). Squaring the
    // gate keeps the mid-heights genuinely dark instead of a gradient of half-lit veins.
    const veinField = ridged3(dir.mul(11.0).add(vec3(0.0, uTime.mul(0.015), 0.0)), 4, n3Bg);
    const veinMask = smoothstep(0.70, 0.95, veinField);
    const darknessGate = pow(oneMinus(keyReach), 2.0).mul(oneMinus(lakeGlow.mul(0.85)));
    // Veins breathe slowly and individually (phase from the field itself), so the ceiling is
    // alive without a global strobe.
    const veinBreath = sin(uTime.mul(0.9).add(veinField.mul(9.0))).mul(0.25).add(0.75);
    // FISSURE FIELDS, NOT WALLPAPER (2026-10-02). Looking up the shaft the darkness gate is ~1
    // over the whole frame, so the veins covered the dome at one even density and read as a
    // texture. The low-frequency grain (already computed) now gathers them into fissure
    // fields between quiet charred plates — the ceiling gets a value structure, for zero
    // extra noise. The live fields burn a little hotter so the dome's total ember light holds.
    const fissureField = smoothstep(0.30, 0.52, grain);
    // GLOWING CRACKS, NOT STICKERS (Genesis pass, 2026-10-02): one broad uniform mask read as
    // flat orange blobs pasted on the dome. A crack that glows is a thin HOT core inside a soft
    // dim halo — so the same field now gives a narrow yellow-orange core and a faint red glow.
    const veinCore = smoothstep(0.85, 0.965, veinField);
    const veinLight = vec3(1.0, 0.5, 0.15).mul(veinCore).mul(1.35)
        .add(vec3(0.8, 0.17, 0.04).mul(veinMask).mul(0.26));
    color = color.add(veinLight.mul(darknessGate).mul(veinBreath).mul(fissureField));

    // The galaxy: sparse ember points IN the rock, shaded inside their cell (a whole-cell fill
    // renders as skewed squares on the sphere — the study's t=32 capture).
    const starUv = vec2(dir.x, dir.z).mul(120.0).add(dir.y.mul(60.0));
    const cell = floor(starUv);
    const star = hash21(cell);
    const inCell = length(fract(starUv).sub(vec2(0.5)));
    const point = oneMinus(smoothstep(0.04, 0.40, inCell));
    const twinkle = sin(uTime.mul(1.7).add(star.mul(40.0))).mul(0.5).add(0.5);
    color = color.add(vec3(1.0, 0.42, 0.12).mul(
        smoothstep(0.985, 1.0, star).mul(point).mul(twinkle).mul(darknessGate)
            .mul(0.9),
    ));

    // THE CRACK — the destination. A narrow cool seam across the crown, its width and light
    // growing with the climb. Starved at the start (the study proved an unstarved seed turns
    // the cathedral into a cool cave with warm decorations); it only becomes a real light in
    // the chapter's last third, where the steam takes the frame anyway.
    // GENESIS PASS (2026-10-02): it was a band selecting every azimuth within ~37 deg of one axis
    // — seen from below near the zenith, a 74 deg teal BOW-TIE fanning out of the frame centre on
    // every climbing frame, not a crack. Now a narrow, jagged, meandering fissure through the
    // crown (the First Heart sits in it, dead centre above the climb), its cool light seeping a
    // little way into the rock, both widening with the ascent.
    const crackOpen = smoothstep(0.15, 0.9, uAscent);
    // Only round the zenith (the frame centre on the climb), fading toward the frame's edges —
    // a first cut at 0.78-0.96 drew it corner to corner like a bolt of lightning.
    const crown = smoothstep(0.90, 0.995, vH);
    const meander = n3Bg(vec3(dir.x.mul(7.0), 3.7, 1.3)).sub(0.5).mul(0.11)
        .add(n3Bg(vec3(dir.x.mul(29.0), 7.1, 2.9)).sub(0.5).mul(0.035));
    const across = abs(dir.z.add(meander));
    const crackWidth = mix(float(0.003), float(0.012), crackOpen);
    const fissure = oneMinus(smoothstep(crackWidth, crackWidth.mul(2.4), across));
    const seep = exp(across.div(mix(float(0.02), float(0.055), crackOpen)).negate());
    // Broken along its length (rock bridges), so it reads as a fissure, not one continuous arc.
    const bridges = smoothstep(0.32, 0.62, n3Bg(vec3(dir.x.mul(13.0), 5.3, 8.1)));
    const crackFlicker = grain.mul(0.5).add(0.5);
    const crackStrength = crackOpen.mul(crackOpen).mul(0.85).add(0.06);
    const crackGlow = fissure.mul(0.55).add(seep.mul(0.14));
    color = color.add(vec3(0.20, 0.38, 0.44).mul(crackGlow)
        .mul(crown)
        .mul(bridges)
        .mul(crackFlicker)
        .mul(crackStrength));

    // Backdrop discipline: capped below every set piece (veins and points are the exception
    // that defines the device, so the cap is generous on red and tight on the body).
    color = min(color, vec3(0.62, 0.62, 0.62));

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    // The manager's fade still drives `material.opacity` (materialOpacity); `uExit` closes the
    // vault once the climb has crossed into the sea (updateEarthCoreEnvironment).
    if (options.uExit) {
        material.opacityNode = materialOpacity.mul(options.uExit);
        // The manager's material.opacity still flows through this node (the ecotone guard).
        material.userData.opacityKeepsMaterialOpacity = true;
    }
    material.side = THREE.BackSide;
    material.depthWrite = false;

    const geometry = new THREE.SphereGeometry(250, 32, 24);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'volcano-background';
    // DO NOT "sky-last" this dome (tried 2026-08-12, plan §10.6, reverted): the classic
    // draw-the-backdrop-last-for-early-z trick assumes the dome lives in the OPAQUE pass,
    // but the chapter fade system flips these materials transparent post-creation, so
    // renderOrder moves it within the TRANSPARENT pass instead — drawn late there it is
    // depth-killed and the whole vault renders BLACK. The measured "saving" (28.0 ->
    // 22.2 ms Lane B) was the cost of not drawing the dome at all; it matched the
    // ?earthCoreNoBackdrop differential, and only the capture gate caught it. -90 keeps
    // the dome first among transparents: the backdrop every other layer blends over.
    mesh.renderOrder = -90;
    return { mesh, material, geometry };
}

// ── Obsidian geode (solid LIT magma boulder; smooth sphere silhouette) ───────────
//
// §4.2/§4.3/§4.4: a SOLID lit boulder. The body was reading as holey because (a) the
// vertex push created slivers/facets, (b) the fresnel used a stale fixed +Z reference
// (silhouette banding), and (c) it was an unlit MeshBasic that could not fall into
// shadow or occlude with a real albedo. Now:
//   - Option B: no vertex displacement; the SphereGeometry silhouette stays clean;
//   - fresnel is view-correct (pow(1-|dot(nView,viewDir)|,3)) tinted warm + a cool
//     shadow-side term;
//   - it is a MeshStandardNodeMaterial (dark charred albedo + emissive ONLY on hot
//     veins) so it shares the chapter's 2-light key + a baked lake-distance bounce and
//     occludes properly. No new PointLights.
// -- Pyroclastic magma-cloud canopy ------------------------------------------------
//
// A separate inner sky layer adapted from pyrestorm's storm-cloud shader: multi-layer
// FBM density, slow churning motion, dark cool smoke, and lava-lit internal pockets.
// It sits just inside the background sphere so Chapter 1 gets an overhead "magma sky"
// instead of a flat red/black dome.
export function createMagmaCloudCanopyTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    const uOpacity = options.uOpacity ?? uniform(1);
    const dir = normalize(positionLocal);
    const cloudPos = dir.mul(3.0);
    const motion = vec3(uTime.mul(0.018), uTime.mul(0.012), uTime.mul(0.009));

    // Canopy fbm dropped 4->3 octaves (perf): a depthTest:false full-overdraw sky deck behind
    // everything; the density smoothstep below clips the finest octave to nothing.
    const cloud1 = fbm(cloudPos.add(motion), 3);
    const cloud2 = fbm(cloudPos.mul(2.05).sub(motion.mul(0.62)), 3);
    const cloud3 = fbm(cloudPos.mul(0.55).add(motion.mul(0.38)), 3);
    const densityRaw = cloud1.mul(0.52).add(cloud2.mul(0.32)).add(cloud3.mul(0.24));

    // Keep the deck mostly above/around the corridor. The very top is thinner, so the
    // sky has volume and holes instead of becoming a solid ceiling cap.
    const ceilingMask = smoothstep(-0.32, 0.46, dir.y)
        .mul(oneMinus(smoothstep(0.88, 1.0, dir.y).mul(0.32)));
    const density = smoothstep(-0.16, 0.48, densityRaw).mul(ceilingMask);

    const glowNoise = fbm(cloudPos.mul(2.35).add(vec3(0.0, uTime.mul(-0.08), 0.0)), 3)
        .add(0.5);
    const internalGlow = smoothstep(0.42, 0.86, glowNoise);
    const underLight = oneMinus(smoothstep(0.12, 0.78, dir.y)).mul(density);
    const pulse = sin(uTime.mul(0.55)).mul(0.15).add(0.85);

    let color = vec3(0.014, 0.010, 0.026)
        .add(vec3(0.070, 0.018, 0.012).mul(density));
    // WAVE 3a — THIS CEILING IS THE ACT'S BIGGEST SURFACE AND ITS BIGGEST WASH. The in-game
    // capture is unambiguous: the canopy fills the entire upper half of the frame as one
    // saturated red mass, which is what makes the chapter read as "all mid-red" no matter what
    // the rock and the lake do. (Two earlier attempts moved the backdrop sphere and the rock
    // bounce instead, and neither is what the camera is actually looking at.)
    //
    // Halved toward the vault's charred base, and the ceiling ceiling is dropped: a cloud lit
    // from below by a lake should be a dark vault with fire UNDER it, not a red sky.
    color = color.add(vec3(0.26, 0.062, 0.016).mul(internalGlow).mul(underLight).mul(pulse)
        .mul(0.58));
    color = color.add(vec3(0.09, 0.020, 0.008).mul(uPulseIntensity).mul(underLight));
    color = min(color, vec3(0.22, 0.10, 0.055));

    const alpha = density.mul(0.62).mul(smoothstep(-0.22, 0.28, dir.y).add(0.18)).mul(uOpacity);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    material.side = THREE.BackSide;
    material.blending = THREE.NormalBlending;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge

    const geometry = new THREE.SphereGeometry(238, 48, 24);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'magma-cloud-canopy';
    mesh.renderOrder = -89;
    return { mesh, material, geometry };
}

export function createRockClusterMaterialTSL(
    uTime,
    uPulseIntensity = uniform(0),
    uBakedBounce = uniform(1),
    options = {},
) {
    const uSeam = options.uSeam ?? uniform(0);
    const uOpacity = options.uOpacity ?? uniform(1);
    const uColorPrimary = uniform(new THREE.Color(0x9c2e06)); // dimmer hot orange (crack glow)
    const uColorSecondary = uniform(new THREE.Color(0x2a0804)); // deep near-black rock body
    const uColorTertiary = uniform(new THREE.Color(0xff7711)); // hottest crack core (warm-orange instead of 0xffcc66)
    const uHot = uniform(new THREE.Color(0xe94b0a)); // hottest emissive vein core (warm-orange instead of 0xffc066)

    const posL = positionLocal;
    const nrm = normalize(normalLocal);
    const displaced = posL;
    const recomputedNormal = nrm;

    const vNormal = varying(recomputedNormal);
    const vPos = varying(posL);
    const vWorldY = varying(positionWorld.y);
    const vLakeDist = varying(length(positionWorld.xz.sub(vec2(LAKE_CENTER_X, LAKE_CENTER_Z))));

    // ── Fragment: a HOT MAGMA BOULDER (pyrestorm lava-river look), not a flat decal ──
    // Pool molten into the down-/inward-facing crevices so the boulder reads gravity-lit
    // (top crust dark, undersides glowing) rather than a uniform crackle wrapped on it.
    const pool = clamp(oneMinus(vNormal.y).mul(0.6).add(0.2), 0.0, 1.0);
    const { color: field, glow, crackHeat } = moltenRockField(
        vPos.mul(0.9),
        uTime,
        uPulseIntensity,
        float(-0.18), // boulder heat bias: supporting crusty rock, not a hero orb
        pool,
    );
    let color = mix(field, uColorSecondary, 0.35);

    // Subtle cool sub-surface glow in the deepest cracks (complementary accent <10%).
    const deepCrack = smoothstep(0.7, 0.92, crackHeat);
    color = color.add(vec3(0.03, 0.07, 0.10).mul(deepCrack).mul(0.22));

    // §4.3 View-correct fresnel rim: warm where the rim is already molten, with a small
    // COOL term on the shadow side (warm/cool edge separation) so the silhouette is
    // carved from the haze as the camera dollies (no fixed +Z banding).
    const fresnel = viewFresnel(3.0, transformNormalToView(recomputedNormal));
    const warmRim = uColorPrimary.mul(glow.mul(0.5).add(0.25));
    const coolRim = vec3(0.039, 0.102, 0.149); // ~0x0a1a26 cool shadow-side accent
    const shadowSide = oneMinus(clamp(vNormal.y.mul(0.5).add(0.5), 0.0, 1.0));
    color = color.add(mix(warmRim, coolRim.mul(0.6), shadowSide.mul(0.5)).mul(fresnel));

    // §5.2 Lake-distance grounding gradient: near the lake the boulder picks up a warm
    // baked bounce; far away it goes charred. Capped low (holds the ~70% dark).
    const lakeFalloff = oneMinus(clamp(vLakeDist.div(140.0), 0.0, 1.0)); // 1 near → 0 far
    // WAVE 3a — THE KEY COMES FROM BELOW, SO THE BOUNCE MUST TOO. This term reached the whole
    // cluster at `lakeFalloff*0.8 + 0.2` — a floor of 0.2 everywhere, including crowns metres
    // above the lake — which is why the rock glowed red base to crown with no charred anchor.
    // Gating by HEIGHT ABOVE THE LAKE turns an ambient wash back into a bounce, and deleting
    // the floor is the point: a floor is what made it ambient.
    const aboveLake = clamp(vWorldY.sub(float(LAVA_LAKE_Y)).div(46.0), 0.0, 1.0);
    const bounceReach = pow(oneMinus(aboveLake), 2.0);
    const bakedWarm = vec3(0.14, 0.045, 0.012)
        .mul(lakeFalloff.mul(0.85).add(0.05))
        .mul(bounceReach)
        .mul(uBakedBounce);
    color = color.add(bakedWarm);

    // §5.1 Emissive BLEED on the base: where the boulder sits low (near the lake line)
    // the lava licks its underside, so the lowest band glows warm.
    const baseBleed = oneMinus(smoothstep(LAVA_LAKE_Y, LAVA_LAKE_Y + 10.0, vWorldY));

    // LIMB DARKENING (user report 2026-08-13: the big geode reads as a flat disc). The
    // face was emissive-vein-bright right up to the silhouette — the full-moon effect.
    // Darkening toward the limb (the fresnel node is already the edge signal) restores
    // the curvature read; the emissive below takes the same factor, because emissive is
    // the dominant term at these sizes.
    const limb = oneMinus(fresnel.mul(0.5));
    color = color.mul(limb);
    color = color.mul(uPulseIntensity.mul(0.15).add(1.0));
    color = min(color, vec3(0.62, 0.34, 0.18));

    // §4.4 — a real lit SOLID: dark charred albedo, emissive ONLY on the hottest veins
    // (dark crust contributes ZERO bloom), roughness 0.85 / metalness 0.05, opaque.
    const material = new THREE.MeshStandardNodeMaterial();
    material.positionNode = displaced;
    material.normalNode = transformNormalToView(recomputedNormal);
    material.colorNode = color;
    material.emissiveNode = uHot.mul(pow(crackHeat, 3.0)).mul(0.28)
        .add(uColorPrimary.mul(glow).mul(0.08))
        .add(uHot.mul(baseBleed).mul(0.14)) // base bleed near the lake
        .mul(limb) // curvature survives the veins (see limb above)
        .mul(oneMinus(uSeam.mul(0.7))); // hot veins quench as the waterline rises
    // Plan item 5 + seam choreography: a camera-proximity fade kills the frame-07
    // near-clip class (a geode can never fill the lens as raw planes), and the uSeam
    // term is the authored sink-and-fade so no magma sphere survives past the
    // frame-18 equivalent. uOpacity is the manager-driven ecotone bridge.
    // NARROWED 14 -> 7 (user report: the big geode read as TRANSPARENT). A 4.5-6 u core
    // at 14 u fills a third of the frame, and the old band had it half-faded exactly
    // there — a huge boulder at ghost opacity. The near-clip class this fade exists for
    // (a geode filling the LENS as raw planes) lives inside ~5 u; 3->7 still kills it.
    const camDistGeode = length(positionWorld.sub(cameraPosition));
    material.opacityNode = uOpacity
        .mul(smoothstep(3.0, 7.0, camDistGeode))
        .mul(oneMinus(uSeam));
    material.roughness = 0.85;
    material.metalness = 0.05;
    material.transparent = true; // authored at build (QW5) so the fades above can act
    material.depthWrite = true;
    material.blending = THREE.NormalBlending;
    material.side = THREE.FrontSide;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = {
        uColorPrimary, uColorSecondary, uColorTertiary, uHot, uBakedBounce, uSeam,
    };

    return { material };
}

/**
 * Build a single obsidian geode mesh (solid sphere) using the TSL rock-cluster
 * material. Smooth, dark, lit, with narrow glowing cracks. `uBakedBounce` feeds the
 * lake-distance grounding bounce (defaulted so existing callers stay compatible).
 */
export function createRockClusterTSL(
    uTime,
    uPulseIntensity = uniform(0),
    size = 6,
    uBakedBounce = uniform(1),
    options = {},
) {
    const { material } = createRockClusterMaterialTSL(uTime, uPulseIntensity, uBakedBounce, options);
    const geometry = new THREE.SphereGeometry(size, 32, 32);
    const mesh = new THREE.Mesh(geometry, material);
    return { mesh, material, geometry };
}

// ── Magma-horizon glow band (far up-corridor backstop; bloom-eligible) ───────────
//
// A large additive emissive plane placed far ahead so a low forward camera sees a
// READABLE LAVA-LAKE HORIZON LINE (a crisp hot/dark band) at the far shore, not bare
// void. A thin bright rim band makes the lake edge read as a sharp hot/dark LINE; the
// charred margins go near-black `0x050100`. Capped + feathered (no hard edge/blowout).
export function createMagmaHorizonTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    const uOpacity = options.uOpacity ?? uniform(1);
    const uHot = uniform(new THREE.Color(0xff7a1e)); // molten core of the band
    const uWarm = uniform(new THREE.Color(0x4a1002)); // deep ember red shoulder
    const uCool = uniform(new THREE.Color(0x050100)); // charred margins (near-black)

    const uvc = uv();
    const band = uvc.y;
    const horizonLine = float(0.32);
    const belowHorizon = oneMinus(smoothstep(0.0, horizonLine, band)); // 1 at bottom
    const glowBand = smoothstep(0.0, horizonLine, band)
        .mul(oneMinus(smoothstep(horizonLine, horizonLine.add(0.2), band)));

    // A thin bright rim band exactly at the horizon line so the lake edge is a LINE.
    const rim = smoothstep(horizonLine.sub(0.02), horizonLine, band)
        .mul(oneMinus(smoothstep(horizonLine, horizonLine.add(0.03), band)));

    const ripple = snoise3(vec3(uvc.x.mul(6.0), band.mul(3.0), uTime.mul(0.12)))
        .mul(0.5).add(0.5);
    const heat = clamp(
        glowBand.mul(ripple.mul(0.55).add(0.55)).add(belowHorizon.mul(0.45)).add(rim.mul(0.8)),
        0.0,
        1.0,
    );

    let color = mix(uCool, uWarm, smoothstep(0.0, 0.6, heat));
    color = mix(color, uHot, smoothstep(0.55, 1.0, heat));
    color = color.mul(uPulseIntensity.mul(0.2).add(1.0));
    color = min(color, vec3(0.92, 0.84, 0.72));

    const sideFeather = smoothstep(0.0, 0.16, uvc.x)
        .mul(oneMinus(smoothstep(0.84, 1.0, uvc.x)));
    const vFeather = smoothstep(0.0, 0.06, band)
        .mul(oneMinus(smoothstep(0.82, 1.0, band)));
    const alpha = heat.mul(sideFeather).mul(vFeather).mul(0.82).mul(uOpacity);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.depthTest = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.blending = THREE.AdditiveBlending;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = { uHot, uWarm, uCool };

    const geometry = new THREE.PlaneGeometry(560, 200, 1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'magma-horizon';
    mesh.renderOrder = -85;
    return { mesh, material, geometry };
}

// ── Molten volumetric haze (instanced additive puffs hugging the path) ───────────
//
// Warm glowing haze filling the camera corridor. Instanced billboard quads; radial
// feather to 0 at the quad edge; additive + low opacity so layers build softly.
export function createMoltenHazeMaterialTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    const uOpacity = options.uOpacity ?? uniform(1);
    const aBase = attribute('aBase', 'vec3');
    const aSeed = attribute('aSeed', 'float');
    const aSize = attribute('aSize', 'float');

    const t = uTime.mul(0.18).add(aSeed.mul(6.2831));
    const sway = vec3(
        sin(t).mul(2.2),
        sin(t.mul(0.7).add(aSeed)).mul(1.4),
        cos(t.mul(0.6)).mul(2.2),
    );
    const center = aBase.add(sway);
    const worldSize = aSize.mul(uPulseIntensity.mul(0.12).add(1.0));

    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = billboardWorld(center, worldSize);

    // §5.5 (cheap) heat-shimmer: wobble the sprite uv by sin(uTime + worldY) so the
    // warm haze visibly shears with rising heat (strongest low, near the lava).
    const heatWobble = sin(uTime.mul(1.3).add(center.y.mul(0.25)).add(aSeed.mul(7.0)))
        .mul(0.03);
    const p = uv().sub(0.5).add(vec2(heatWobble, 0.0));
    const dist = length(p).mul(2.0);
    const feather = pow(clamp(oneMinus(dist), 0.0, 1.0), 1.7);
    const flick = sin(uTime.mul(0.9).add(aSeed.mul(12.0))).mul(0.12).add(0.88);

    // §5.6 distance-graded haze: warmer + denser FAR, thinner + cooler NEAR, so the
    // puffs read as depth-stacked atmosphere (the cheap atmospheric-perspective win).
    const camDist = length(center.sub(cameraPosition));
    const depthT = smoothstep(40.0, 220.0, camDist); // 0 near → 1 far
    // Darkened with the backdrop (Wave 3a): haze is the SECOND broad wash, and it sits in
    // front of everything, so its mid-band contribution is paid at full screen coverage. Warm
    // smoke should be the thing you see the cavern THROUGH, not a layer of its own.
    // SMOKE, NOT GLOW (2026-10-01). This was 112 ADDITIVE red-tinted billboards hugging the
    // rail - a red light layer laid over the whole shaft, the second-largest share of the
    // chapter's red wash after the corridor sheets. Smoke over a lava shaft is dark and LIT
    // from below: normal-blended charcoal that warms only low in the shaft (group-local y, the
    // lake at -10) lays depth over the vault and softens the fire behind it instead of adding.
    const lowHeat = oneMinus(smoothstep(-20.0, 110.0, center.y));
    const smokeWarmth = lowHeat.mul(0.75).mul(aSeed.mul(0.4).add(0.6));
    // Warm GREY, not red: in linear an sRGB brown is a saturated red-orange and the master
    // grade's saturation lift crushes it to pure red (G down to B). ~1 : 0.62 : 0.45 reads as
    // smoke lit by fire.
    const smoke = mix(vec3(0.020, 0.018, 0.022), vec3(0.065, 0.042, 0.031), smokeWarmth);

    // IN THE STEAM THE SMOKE BECOMES VAPOUR (Act I overhaul, 2026-10-20). The quench's shell is
    // 110 u out, so its billows were all far and the last third of the climb a flat veil. While
    // the veil is up (`uVeil`, set by the chapter) these puffs take the vapour's own colour, a
    // little lighter than its mean, thicken, and draw after the shell (the chapter swaps their
    // sort order): near billows streaming past the lens, dimming with distance into the veil.
    const uVeil = options.uVeil ?? uniform(0);
    const uVeilColour = options.uVeilColour ?? uniform(new THREE.Color(0, 0, 0));
    const wisp = smoothstep(0.03, 0.5, uVeil);
    const veilTrans = options.uVeil ? earthCoreVeilTransmission(uVeil, center) : float(1.0);
    material.colorNode = mix(
        smoke.mul(flick).mul(uPulseIntensity.mul(0.15).add(1.0)),
        uVeilColour.mul(feather.mul(0.7).add(1.2)),
        wisp,
    );
    // Lifted 0.12→0.16: enough warm mid-depth fog to backfill the dead-red gaps the
    // screenshots showed without breaking the ~70% dark value hierarchy or blowing out.
    // Denser far (depthT) so distant assets fade into the medium; a near-fade keeps a
    // puff from hard-cutting through a near geode (§5.7 cheap soft-particle proxy).
    const nearFade = smoothstep(6.0, 22.0, camDist);
    // ...AND THEN THEY ARE GONE (masterpiece pass, 2026-11-17). The steam has its own near vapour
    // now (the decks the eye climbs through, odyssey-steam-quench.js), lit and layered; these
    // translucent puffs in front of it were flat tan discs over the billows and, worse, over the
    // sea's dark eye (capture p 0.056-0.060: a grey veil across half the frame). The shaft's smoke
    // thins away as the steam closes.
    material.opacityNode = feather
        .mul(mix(depthT.mul(0.06).add(0.10), veilTrans.mul(0.0), wisp))
        .mul(nearFade).mul(uOpacity);
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.NormalBlending;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge

    return { material };
}

// ── Contact-shadow / radial-AO decal (grounding) ─────────────────────────────────
//
// §5.1 — a small dark radial-feathered quad laid flat at the lake/ledge line under each
// column/shelf/geode to fake the ambient-occlusion contact a prop casts where it meets
// the surface (the #1 grounding cue). NormalBlending toward near-black, depthWrite
// false, renderOrder just above the lake so it composites over the molten floor without
// z-fighting. `opacityNode = pow(1 - dist, 2)`.
export function createContactShadowDecalTSL(size = 12, uOpacity = uniform(1)) {
    const uShadow = uniform(new THREE.Color(0x0a0301)); // near-black contact pool

    const p = uv().sub(0.5);
    const dist = clamp(length(p).mul(2.0), 0.0, 1.0); // 0 center → 1 edge
    const feather = pow(oneMinus(dist), 2.0);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = uShadow;
    material.opacityNode = feather.mul(0.82).mul(uOpacity);
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.NormalBlending;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = { uShadow };

    const geometry = new THREE.PlaneGeometry(size, size, 1, 1);
    geometry.rotateX(-Math.PI / 2); // lay flat on the lake/ledge
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'contact-shadow';
    mesh.renderOrder = 6; // after the lake, stable enough to read as contact AO
    return { mesh, material, geometry };
}

// ── Molten pocket / obsidian column shelf (solid; narrow glowing cracks) ──────────
//
// A dark obsidian shelf beside each level node, and (via createObsidianColumnTSL)
// near-black silhouetted foreground columns at corridor corners (repoussoir). Solid
// rock that occludes; only narrow cracks glow (bloom-eligible).
/**
 * The lava lake's shared SURGE phase — one closed-form scalar that every magma-contact
 * system samples, so they read as ONE body of liquid: the molten material's waterline and
 * tongues (below) and the splash sparks in earth-core.js's ember storm. `base` is a slow
 * ~17 s breath; `rogue` is a pow-9 spike that fires for a couple of seconds every ~25 s —
 * the lake HEAVES, the tongues jump, the sparks fly hardest, then it settles. Serenity
 * with occasional drama, in five ALU. Evaluate at (now − age) to sample the heave a
 * particle was BORN in.
 */
export function magmaSurgeTSL(uTime) {
    const surgeBase = sin(uTime.mul(0.37)).mul(0.35).add(0.8);
    const rogue = pow(clamp(sin(uTime.mul(0.25).add(1.3)), 0.0, 1.0), 9.0).mul(0.85);
    return surgeBase.add(rogue);
}

export function createMoltenPocketMaterialTSL(
    uTime,
    uPulseIntensity = uniform(0),
    uBakedBounce = uniform(1),
    isColumnOrOptions = false,
) {
    const options = typeof isColumnOrOptions === 'object' ? isColumnOrOptions : {};
    const isColumn = typeof isColumnOrOptions === 'boolean'
        ? isColumnOrOptions
        : Boolean(options.isColumn);
    const uOpacity = options.uOpacity ?? uniform(1);
    const uSeam = options.uSeam ?? uniform(0);
    // Callers pass the WORLD lake height: every term below reads positionWorld (the 2026-08-12
    // "the bottom is not attached" space bug - the chapter-local -10 sat 30 u up the shaft).
    const uLakeY = options.uLakeY ?? uniform(LAVA_LAKE_Y);
    const uRock = uniform(new THREE.Color(0x0d0604)); // deepest crust (kept for callers/tuning)
    const uCrack = uniform(new THREE.Color(0xff5a14)); // molten crack glow
    const uHot = uniform(new THREE.Color(isColumn ? 0xcc4400 : 0xffc066)); // waterline / blob core

    // -- BASALT, NOT LEOPARD (2026-10-01) ------------------------------------------------
    // This material used to sample the 21-noise moltenRockField at object-space x0.55 and then
    // ADD a baked warm floor, an ember wash, a hemisphere fill and a fresnel wash into the
    // ALBEDO - under the chapter's orange key that summed to saturated red rock covered in
    // black crust blotches (the "leopard print" every capture showed). The Act I value study
    // (playground act1-earth-core section 2) proved the opposite device, and this ports it:
    //   - the ALBEDO is charred basalt: near-neutral charcoal in big low-frequency plates and,
    //     on the columns, horizontal colonnade joints - value variation, no hue;
    //   - HEAT IS EMISSIVE ONLY: thin cracks that run ALONG the columns, hot near the lake and
    //     cooling with height; the lake's light on the faces that look DOWN at it; the
    //     waterline splash below; a hint of the crown's cool light on the rims above.
    // The crust and joint relief share four baked samples.
    const n3 = EARTH_CORE_BAKE_NOISE ? _getBakedNoise01Sampler() : noise3;
    const vNormal = varying(normalize(normalLocal));
    const vWorldPos = varying(positionWorld);
    // Pattern space: the columns are static, so world space keeps their plates continuous across
    // separate meshes; the floating blobs bob and spin every frame, so their crust and cracks must
    // ride with them (object space) instead of sliding across the surface.
    const vPatternPos = isColumn ? vWorldPos : varying(positionLocal);
    const vWorldY = varying(positionWorld.y);
    const vLakeDist = varying(length(positionWorld.xz.sub(vec2(LAKE_CENTER_X, LAKE_CENTER_Z))));
    const lakeFalloff = oneMinus(clamp(vLakeDist.div(160.0), 0.0, 1.0));

    const facets = basaltSurface(vPatternPos, vWorldPos, normalWorld, n3, isColumn ? 1 : 1.65);
    const {
        plates, rockNormal, rough, split,
    } = facets;
    const facetValue = isColumn
        ? hash21(vNormal.xz.mul(37.0).add(modelPosition.xz.mul(0.13)))
        : float(0.5);
    // Cold cleavage planes, rust in the softer interbeds and fresh glass
    // wherever a flake shears off. Light moves over a stationary fault map.
    const stain = smoothstep(0.43, 0.65, plates);
    const albedo = mix(vec3(0.012, 0.013, 0.021), vec3(0.059, 0.035, 0.028), stain)
        .mul(rough).mul(facetValue.mul(1.1).add(0.46));
    const veinField = split;
    const veinMask = smoothstep(0.68, 0.966, veinField);
    const heightAboveLake = vWorldY.sub(uLakeY);
    const heatWithHeight = oneMinus(smoothstep(0.0, isColumn ? 75.0 : 45.0, heightAboveLake));
    const lapLight = sin(vWorldY.mul(-0.4).add(plates.mul(8.0)).add(uTime.mul(1.3)));
    const veinBreath = lapLight.mul(0.31).add(0.79);
    // 0.18 -> 0.34 on the columns (all-angles pass, 2026-10-18): the cracks are the only fire
    // a column shows above the lake's reach, and at 0.18 the upper columns had none left.
    const veinGate = isColumn ? heatWithHeight.mul(0.66).add(0.34) : float(1.0);
    const veinHeat = veinMask.mul(veinGate).mul(veinBreath);
    // `crackHeat` keeps its old role for the splash tongues: they climb the open cracks.
    const crackHeat = veinMask;

    // The lake is the key and it is BELOW: faces that look down at it catch its light.
    const downFace = clamp(rockNormal.y.negate(), 0.0, 1.0);
    const inward = normalize(vec3(0.5, -12, 0.5).sub(vec3(vWorldPos.x, 0.0, vWorldPos.z)));
    const catchLight = max(dot(rockNormal, inward), 0.0);
    const underLight = isColumn ? vec3(0.31, 0.066, 0.012) : vec3(0.54, 0.133, 0.027);
    const bounce = underLight
        .mul(downFace.mul(0.37).add(catchLight.mul(catchLight).mul(0.38)).add(0.021))
        .mul(heatWithHeight.mul(0.77).add(isColumn ? 0.38 : 0.31))
        .mul(lakeFalloff.mul(0.6).add(0.4))
        .mul(rough)
        .mul(lapLight.mul(0.2).add(0.91))
        .mul(uBakedBounce);

    // Rims: warm where the edge faces the fire, a cool hint of the crown's light above.
    const rim = viewFresnel(isColumn ? 4.0 : 3.0);
    const upFace = clamp(rockNormal.y.mul(0.5).add(0.5), 0.0, 1.0);
    const rimLight = mix(vec3(0.20, 0.06, 0.018), vec3(0.035, 0.07, 0.09), upFace)
        .mul(rim)
        .mul(isColumn ? 0.6 : 0.35);

    let color = albedo;
    const glint = pow(max(dot(rockNormal, normalize(vec3(0.46, 0.68, -0.56))), 0.0), 8.0);
    let emissive = vec3(1.0, 0.29, 0.044).mul(veinHeat).mul(isColumn ? 1.6 : 2.2)
        .add(vec3(0.027, 0.038, 0.054).mul(glint).mul(rough))
        .add(bounce)
        .add(rimLight)
        .add(vec3(0.20, 0.05, 0.012).mul(uPulseIntensity).mul(veinMask));

    // 5.1 THE SPLASH - liquid finds PATHS: the waterline laps (lap/surge), gold tongues climb
    // the open cracks (gated by crackHeat), a bright core sits in the first ~0.45 u, and the
    // veins alone keep conducting heat a few units above the contact. COLUMN-ONLY: a floating
    // blob at the lake line wore the whole stack and washed cream (2026-08-13).
    const vWorldXZ = varying(positionWorld.xz);
    const lapPhase = vWorldXZ.x.mul(0.55).add(vWorldXZ.y.mul(0.47));
    const surge = magmaSurgeTSL(uTime);
    const lap = sin(lapPhase.add(uTime.mul(1.7))).mul(0.5)
        .add(sin(lapPhase.mul(2.3).sub(uTime.mul(2.6))).mul(0.3));
    const lakeLineY = uLakeY.add(lap.mul(1.1).mul(surge));
    const baseBleed = pow(oneMinus(smoothstep(lakeLineY, lakeLineY.add(9.0), vWorldY)), 1.6);
    const tongueH = float(0.9).add(crackHeat.mul(2.6)).mul(surge.mul(0.5).add(0.6));
    const splashLine = oneMinus(smoothstep(lakeLineY, lakeLineY.add(tongueH), vWorldY))
        .mul(lap.mul(0.15).add(0.9));
    const splashCore = oneMinus(smoothstep(lakeLineY, lakeLineY.add(0.45), vWorldY));
    const conduction = crackHeat
        .mul(oneMinus(clamp(vWorldY.sub(lakeLineY).div(6.0), 0.0, 1.0)));
    if (isColumn) {
        color = color.add(uHot.mul(baseBleed).mul(0.19));
        emissive = emissive
            .add(uCrack.mul(split).mul(0.085))
            .add(uHot.mul(baseBleed).mul(0.30))
            .add(vec3(1.0, 0.33, 0.04).mul(splashLine).mul(0.46))
            .add(vec3(1.0, 0.52, 0.13).mul(splashCore).mul(0.54))
            .add(uCrack.mul(conduction).mul(0.30));
    } else {
        // The floating molten blobs: a hot heart seen through the crust (strongest around the
        // cracks), and LIMB DARKENING so they read as balls, not discs.
        emissive = emissive.add(uHot.mul(smoothstep(0.45, 0.9, veinField)).mul(0.12));
        color = color.mul(oneMinus(rim.mul(0.45)));
        emissive = emissive.mul(oneMinus(rim.mul(0.35)));
    }

    const material = new THREE.MeshStandardNodeMaterial();
    material.colorNode = color;
    material.emissiveNode = min(emissive, vec3(1.15, 1.0, 0.85));
    material.opacityNode = uOpacity.mul(isColumn ? float(1.0) : oneMinus(uSeam.mul(0.96)));
    material.transparent = true;
    // TRUE FOR BOTH VARIANTS (2026-08-13): a closed blob that does not write depth cannot
    // occlude itself - both hemispheres blend and it reads flat and see-through.
    material.depthWrite = true;
    material.roughness = 0.9;
    material.metalness = 0.05;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity };
    material.userData.uniforms = {
        uRock, uCrack, uHot, uBakedBounce, uOpacity, uSeam, uLakeY,
    };

    return { material };
}

/**
 * Build a single molten pocket mesh. Historically a low flat slab (the ledge read);
 * `options.flatten` now controls the vertical squash — the legacy 0.2 default keeps the
 * slab for callers that want a floor glow (the selenite chapel's under-pocket), and the
 * floating node blobs pass ~0.92 for a rocky ball.
 */
const _boulderNoise = new ImprovedNoise();

/**
 * MOLTEN BOULDERS, NOT POTATOES (Genesis pass, 2026-10-02). Shapes a sphere geometry IN PLACE into
 * a lumpy, pitted volcanic bomb: every vertex is pushed along its direction by deterministic
 * multi-scale Perlin noise (big lumps, mid bulges, small pits), optionally flattened in Y. Seam and
 * pole duplicates share a position, so they get the same displacement and the shell stays closed;
 * the seam's lighting crease is then welded. UVs and the index are untouched.
 * @param {THREE.BufferGeometry} geometry a SphereGeometry (any radius)
 * @param {{ seed?: number, flatten?: number }} [opts]
 * @returns {THREE.BufferGeometry} the same geometry
 */
export function shapeMoltenBoulder(geometry, { seed = 0, flatten = 1 } = {}) {
    const pos = geometry.attributes.position;
    const o = seed * 13.71;
    for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const r0 = Math.hypot(x, y, z) || 1;
        const dx = x / r0;
        const dy = y / r0;
        const dz = z / r0;
        const lumps = _boulderNoise.noise((dx * 1.3) + o, dy * 1.3, dz * 1.3);
        const bulges = _boulderNoise.noise(dx * 3.1, (dy * 3.1) + o, dz * 3.1);
        const pits = Math.abs(_boulderNoise.noise(dx * 7.3, dy * 7.3, (dz * 7.3) + o));
        // Intersect the lobes with oblique fracture planes. Repeated pole
        // and seam vertices receive exactly the same cut.
        const split = Math.max(
            Math.abs(dx * 0.74 - dy * 0.63 + dz * 0.23),
            Math.abs(dy * 0.78 + dz * 0.61),
            Math.abs(dz * 0.7 - dx * 0.71),
        );
        const r = r0 * Math.min(
            1 + 0.33 * lumps + 0.13 * bulges - 0.08 * pits,
            0.79 / Math.max(0.55, split) + 0.035 * bulges,
        );
        pos.setXYZ(i, dx * r, dy * r * flatten, dz * r);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    weldCoincidentNormals(geometry);
    geometry.computeBoundingSphere();
    return geometry;
}

export function createMoltenPocketTSL(
    uTime,
    uPulseIntensity = uniform(0),
    size = 6,
    uBakedBounce = uniform(1),
    options = {},
) {
    // CONSOLIDATION (remake plan, boot-reveal saver): reuse a shared isColumn=false material when
    // provided. The moltenRockField graph (~21 snoise3 — the chapter's heaviest, first-compiled-on-
    // reveal pipeline) is byte-identical across pockets; only the geometry `size` differs. Passing
    // one shared material collapses N pocket compiles to 1. Backward-compatible (default builds one).
    const material = options.material ?? createMoltenPocketMaterialTSL(
        uTime,
        uPulseIntensity,
        uBakedBounce,
        { ...options, isColumn: false },
    ).material;
    // GENESIS PASS: a shaped molten boulder (shapeMoltenBoulder) — the coarse 320-face icosahedron
    // read as a faceted potato wherever a pocket passed near the camera on the climb. `flatten`
    // keeps its meaning (0.2 = the chapel's legacy floor-slab, ~0.92 = the floating node blobs).
    const flattenY = options.flatten ?? 0.2;
    const geometry = shapeMoltenBoulder(new THREE.SphereGeometry(size, 40, 28), {
        seed: (options.seed ?? 0) + 7,
        flatten: flattenY,
    });
    const mesh = new THREE.Mesh(geometry, material);
    return { mesh, material, geometry };
}

/**
 * Build a tall near-black obsidian COLUMN (repoussoir foreground silhouette) using
 * the same dark-rock-with-cracks material. Vertically stretched + jittered so it
 * reads as a charred pillar/stalactite at a corridor corner.
 */

/**
 * Average vertex normals across vertices that share a position, but only where the normals
 * are already within ~60 degrees. Closing the jitter seam (above) welds the POSITIONS, but
 * computeVertexNormals() still gives each duplicate only the faces on its own side, so the
 * seam would keep a visible lighting crease down the pillar. The 60-degree guard keeps
 * genuine hard edges — the cap/wall rim — hard, so the top still reads as a cut face.
 */
function weldCoincidentNormals(geometry) {
    const pos = geometry.attributes.position;
    const nrm = geometry.attributes.normal;
    const groups = new Map();
    for (let i = 0; i < pos.count; i += 1) {
        const key = `${pos.getX(i).toFixed(3)}|${pos.getY(i).toFixed(3)}|${pos.getZ(i).toFixed(3)}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(i);
    }
    // Two passes. Averaging in place would make the result order-dependent — the first
    // vertex of a pair gets the mean, then the second averages against that already-moved
    // value and lands somewhere else, so the pair never actually converges and the crease
    // survives (measured: 0.29 divergence, ~44 degrees, after an in-place first attempt).
    const out = new Map();
    groups.forEach((idx) => {
        if (idx.length < 2) return;
        idx.forEach((vi) => {
            let nx = nrm.getX(vi);
            let ny = nrm.getY(vi);
            let nz = nrm.getZ(vi);
            let count = 1;
            idx.forEach((vj) => {
                if (vj === vi) return;
                const bx = nrm.getX(vj);
                const by = nrm.getY(vj);
                const bz = nrm.getZ(vj);
                // cos(60 deg) = 0.5 — the standard smoothing-angle guard, so the cap/wall
                // rim stays a hard edge and the top still reads as a cut face.
                if (nrm.getX(vi) * bx + nrm.getY(vi) * by + nrm.getZ(vi) * bz < 0.5) return;
                nx += bx; ny += by; nz += bz; count += 1;
            });
            if (count < 2) return;
            const len = Math.hypot(nx, ny, nz) || 1;
            out.set(vi, [nx / len, ny / len, nz / len]);
        });
    });
    out.forEach(([nx, ny, nz], vi) => nrm.setXYZ(vi, nx, ny, nz));
    nrm.needsUpdate = true;
}

/**
 * Small deterministic PRNG (mulberry32) so seeded basalt geometry is identical run to run.
 * @param {number} seed
 * @returns {() => number} uniform [0, 1)
 */
export function basaltRandom(seed) {
    let a = (seed * 2654435761) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Blender's fractured stack is eight radii tall. Each of the three seats keeps
 * its footprint and crown height. The lowest joints extend through the waves.
 * Expand directly into flat triangles once, without temporary sub-meshes.
 */
export function createBasaltBundleGeometry(radius, height, seed = 0) {
    const turn = seed * 2.399963;
    const dx = Math.cos(turn) * radius * 0.001;
    const dz = Math.sin(turn) * radius * 0.001;
    const positions = new Float32Array(BASALT_FACES.length * 3);
    const lean = Math.sin(turn * 2) * 0.12;
    for (let i = 0; i < BASALT_FACES.length; i += 1) {
        const k = BASALT_FACES[i] * 3;
        const x = BASALT_POINTS[k];
        const rise = BASALT_POINTS[k + 1] / 8000;
        const z = BASALT_POINTS[k + 2];
        positions[3 * i] = x * dx - z * dz + rise * radius * lean;
        positions[3 * i + 1] = (rise - 0.5) * height;
        positions[3 * i + 2] = x * dz + z * dx;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

export function createObsidianColumnTSL(
    uTime,
    uPulseIntensity = uniform(0),
    radius = 6,
    height = 70,
    uBakedBounce = uniform(1),
    sharedMaterial = null,
    seed = 0,
) {
    // The column graph is byte-identical for every column/slab (isColumn=true; only geometry
    // + transform vary), so callers can pass ONE pre-built material to share across all of
    // them and collapse N pipeline compiles of this heavy graph to 1 (cold-start variant cut,
    // zero visual change). Falls back to building its own for standalone callers.
    const { material } = sharedMaterial
        ? { material: sharedMaterial }
        : createMoltenPocketMaterialTSL(uTime, uPulseIntensity, uBakedBounce, true);
    // The closed bottom slabs are embedded beneath the lake.
    const geometry = createBasaltBundleGeometry(radius, height, seed);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'obsidian-column';
    return { mesh, material, geometry };
}

// ── THE FIRST HEART (chapter hero / destination landmark) ────────────────────────
//
// Plan item 1: a white-hot caldera fissure seated on the rail's vanishing point at the
// chapter's far end — the chapter's Journey-mountain, visible from frame 01 and growing
// across the whole descent. A single camera-facing sprite carrying three radial tiers
// (#ffe6b0 white-hot core, #ff6a00 ring, #7a1500 outer ember fade) modulated by a slow
// fissure noise so it reads volcanic, breathing at 0.2 Hz. The white-hot tier belongs to
// this object EXCLUSIVELY (palette law). Across the seam (uSeam) the Heart is the LAST
// emissive to dim: the core walks back down the blackbody ladder (white → orange →
// oxblood) until only the drowned amber ember remains — the same light Chapter 2
// inherits as its hydrothermal vent glow.
export function createFirstHeartTSL(uTime, uPulseIntensity = uniform(0), uDescent = uniform(0), options = {}) {
    // THE FIRST HEART IS ALIVE (Genesis pass, 2026-10-02). It was a soft radial glow — a light that
    // could have been any light — at the centre of every climbing frame. Now it is FIRE WITH
    // PERSONALITY (the Act I plan's Calcifer / Himi grammar), seen from below the way the climb
    // sees it: flame tongues licking outward from a white-hot core, each on its own flicker,
    // curling as they reach, coloured down the fire ramp (white-hot -> gold -> orange -> deep-red
    // tips) — and it BEATS: a slow lub-dub swell every 2.4 s, the heart of the world. Across the
    // seam the tongues shrink and the ramp walks back down the blackbody ladder to a drowned ember.
    const uSeam = options.uSeam ?? uniform(0);
    const uOpacity = options.uOpacity ?? uniform(1);
    const uCore = uniform(new THREE.Color(0xffe6b0)); // white-hot focal tier (reserved)
    const uRing = uniform(new THREE.Color(0xff6a00)); // flowing-orange body
    const uOuter = uniform(new THREE.Color(0x7a1500)); // oxblood tips / halo
    const uGold = uniform(new THREE.Color(0xffb347)); // the flame's gold shoulder
    const n3 = EARTH_CORE_BAKE_NOISE ? _getBakedNoise01Sampler() : noise3;

    const p = uv().sub(0.5);
    const r = clamp(length(p).mul(2.0), 0.0, 1.0); // 0 at the core, 1 at the sprite's edge
    const ang = atan(p.y, p.x);

    // THE HEARTBEAT: two quick swells (lub, dub) then a rest, every 2.4 s.
    const beatT = fract(uTime.div(2.4));
    const lubX = beatT.sub(0.08).div(0.05);
    const dubX = beatT.sub(0.25).div(0.06);
    const beat = exp(lubX.mul(lubX).negate()).add(exp(dubX.mul(dubX).negate()).mul(0.7));

    // TONGUES: the flame's edge radius per direction — two noise octaves around the circle on their
    // own clocks, the angle swirled by radius so tongues curl as they reach.
    const swirl = ang.add(r.mul(1.4)).add(uTime.mul(0.12));
    const ring = vec2(cos(swirl), sin(swirl));
    const lick = n3(vec3(ring.x.mul(1.8), ring.y.mul(1.8), uTime.mul(0.7)));
    const flicker = n3(vec3(ring.x.mul(4.2), ring.y.mul(4.2), uTime.mul(1.6).add(3.1)));
    const seamShrink = oneMinus(uSeam.mul(0.6));
    const reach = lick.mul(0.42).add(flicker.mul(0.2)).add(0.3).add(beat.mul(0.06))
        .mul(seamShrink)
        .max(0.08);
    // Fine tongues rise through the two broad lobes. Their bases
    // stay attached to the pulsing core even as their edges tear off.
    const stream = r.mul(3.1).sub(uTime.mul(0.66));
    const lace = n3(vec3(ring.mul(7.7).add(lick.mul(1.8)), stream));
    const curls = n3(vec3(ring.mul(3.7).add(lace.mul(1.36)), stream.mul(1.48)));
    const shape = reach.mul(curls.mul(0.56).add(lace.mul(0.28)).add(0.59));
    const inFlame = oneMinus(smoothstep(shape.mul(0.69), shape, r));
    // Heat runs from the core to each tongue's tip.
    const heat = clamp(oneMinus(r.div(shape)).add(curls.sub(0.5).mul(0.36)), 0.0, 1.0);

    // Seam quench: white surrenders to orange, then oxblood (the blackbody ladder in reverse).
    const quenchMid = smoothstep(0.0, 0.6, uSeam);
    const quenchEnd = smoothstep(0.55, 1.0, uSeam);
    const coreColor = mix(uCore, mix(uRing, uOuter, quenchEnd), quenchMid);
    const goldColor = mix(uGold, uOuter, quenchMid);
    let flameColor = mix(uOuter, uRing, smoothstep(0.0, 0.35, heat));
    flameColor = mix(flameColor, goldColor, smoothstep(0.35, 0.7, heat));
    flameColor = mix(flameColor, coreColor, smoothstep(0.6, 0.9, heat));

    // The glow in the air round the fire, and the beat swelling the core.
    const halo = pow(oneMinus(r), 2.2);
    const shimmer = flicker.mul(0.18).add(0.59).add(lace.mul(0.41));
    // The white-hot heart at the centre of the fire is the brightest point of the chapter.
    const whiteCore = pow(heat, 4.0).mul(inFlame).mul(0.45);
    let color = flameColor.mul(inFlame).mul(shimmer).mul(beat.mul(0.3).mul(heat).add(1.0))
        .add(coreColor.mul(whiteCore))
        .add(uOuter.mul(halo).mul(0.39))
        .add(goldColor.mul(smoothstep(0.51, 0.77, lace)).mul(halo).mul(0.36));
    const energy = uDescent.mul(0.45).add(0.75)
        .mul(uPulseIntensity.mul(0.25).add(1.0))
        .mul(oneMinus(uSeam.mul(0.82)));
    color = color.mul(energy);
    color = min(color, vec3(0.95, 0.9, 0.78)); // capped <1.0; the core crosses the bloom threshold

    const alpha = max(inFlame, halo.mul(0.6)).mul(oneMinus(uSeam.mul(0.55))).mul(uOpacity);

    const material = new THREE.SpriteNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    // Depth-TESTED: at its size a depth-blind sprite would glow through the basalt columns and
    // ceiling slabs. Nothing it must read through writes depth (the vault, haze, smoke and steam
    // are all depthWrite=false), so it still reads through the air.
    material.blending = THREE.AdditiveBlending;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = {
        uCore, uRing, uOuter, uGold, uSeam,
    };

    const mesh = new THREE.Sprite(material);
    mesh.name = 'first-heart';
    mesh.frustumCulled = false;
    mesh.renderOrder = -40; // after the backstops (-90..-85), behind the set pieces
    return { mesh, material };
}

// ── Selenite geode chapel crystals (mid-chapter cool counterpoint) ────────────────
//
// Plan item 4: the cracked geode "chapel" that fills the frames-08–11 dead zone — 5–9
// translucent selenite beams (#bfe8f0) jutting at conflicting angles, backlit warm by a
// molten pocket beneath (assembled in earth-core.js). Naica's Cave of Crystals is the
// reference: selenite glows because light passes through it. Authored sub-bloom-threshold
// normally; across the seam (uSeam) the crystals brighten and cool toward #58d8ff as the
// heat dies — the cavern's first bioluminescent lights, foreshadowing Chapter 2.
export function createSeleniteCrystalsTSL(uTime, uPulseIntensity = uniform(0), options = {}) {
    const uSeam = options.uSeam ?? uniform(0);
    const uOpacity = options.uOpacity ?? uniform(1);
    const beamCount = options.beamCount ?? 7;
    const uSelenite = uniform(new THREE.Color(0xbfe8f0)); // translucent gypsum blade
    const uWarmBack = uniform(new THREE.Color(0xff8a3a)); // molten-pocket backlight
    const uBio = uniform(new THREE.Color(0x58d8ff)); // seam: first ocean cyan

    // Merged beam geometry: 5–7-sided prisms at conflicting angles (one draw call).
    const beamGeometries = [];
    for (let i = 0; i < beamCount; i += 1) {
        const beamLength = 7 + Math.random() * 9;
        const beamRadius = 0.7 + Math.random() * 0.9;
        const beam = new THREE.CylinderGeometry(beamRadius * 0.5, beamRadius, beamLength, 6, 1);
        beam.translate(0, beamLength * 0.5, 0); // base at the chamber floor
        beam.rotateX((Math.random() - 0.5) * 1.5);
        beam.rotateZ((Math.random() - 0.5) * 1.5);
        beam.rotateY(Math.random() * Math.PI * 2);
        beam.translate((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5);
        beamGeometries.push(beam);
    }
    const geometry = mergeGeometries(beamGeometries, false);
    beamGeometries.forEach((g) => g.dispose());

    const vLocalY = varying(positionLocal.y);
    const fres = viewFresnel(2.2);
    // Backlit from beneath: the molten pocket under the chamber floods the blade bases.
    const backlit = oneMinus(smoothstep(-2.0, 10.0, vLocalY));
    const shimmer = sin(uTime.mul(0.6).add(vLocalY.mul(0.7))).mul(0.08).add(0.92);

    let color = uSelenite.mul(fres.mul(0.85).add(0.18));
    color = color.add(uWarmBack.mul(backlit).mul(0.4));
    // Seam: the crystals ignite cool as the heat dies (heat hands off to depth).
    color = color.add(uBio.mul(uSeam).mul(fres.add(backlit.mul(0.5))).mul(0.7));
    color = color.mul(uPulseIntensity.mul(0.12).add(1.0)).mul(shimmer);
    // Rest-state cap stays UNDER the 0.85 bloom threshold; only the seam lift raises
    // it, so the crystals ignite as the heat dies (never compete with the Heart).
    color = min(color, mix(vec3(0.74, 0.8, 0.82), vec3(0.85, 0.94, 0.97), uSeam));

    const alpha = clamp(fres.mul(0.5).add(0.42), 0.0, 1.0).mul(uOpacity);

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = color;
    material.opacityNode = alpha;
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.blending = THREE.NormalBlending;
    material.userData.emitsBloom = true;
    material.uniforms = { uOpacity }; // ecotone crossfade bridge
    material.userData.uniforms = {
        uSelenite, uWarmBack, uBio, uSeam,
    };

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'selenite-crystals';
    mesh.frustumCulled = false;
    return { mesh, material, geometry };
}

/**
 * Assemble the converted Earth Core materials into one group + a single uTime uniform
 * the caller ticks each frame. Used by the standalone WebGPU pilot validation page.
 */
export function createEarthCorePilotTSL() {
    const uTime = uniform(0);
    const uPulseIntensity = uniform(0);
    const uDescent = uniform(0);
    const group = new THREE.Group();
    group.name = 'earth-core-pilot-tsl';

    const background = createVolcanoBackgroundTSL(uTime, uPulseIntensity);
    const cloudCanopy = createMagmaCloudCanopyTSL(uTime, uPulseIntensity);
    const lavaLake = createLavaFloorTSL(uTime, uPulseIntensity, uDescent);
    const lavaFall = createLavaFallTSL(uTime, uPulseIntensity, uDescent);
    lavaFall.mesh.position.set(70, 50, -120);

    group.add(background.mesh, cloudCanopy.mesh, lavaLake.mesh, lavaFall.mesh);

    // A few obsidian geodes distributed around the lake (Fibonacci-ish ring).
    const balls = [];
    const ballCount = 6;
    for (let i = 0; i < ballCount; i += 1) {
        const ballSize = 4 + (i % 3) * 2;
        const ball = createRockClusterTSL(uTime, uPulseIntensity, ballSize);
        const angle = (i / ballCount) * Math.PI * 2;
        const radius = 45;
        ball.mesh.position.set(
            Math.cos(angle) * radius,
            2 + (i % 3) * 4,
            Math.sin(angle) * radius,
        );
        group.add(ball.mesh);
        balls.push(ball);
    }

    return {
        group,
        uniforms: { uTime, uPulseIntensity, uDescent },
        dispose() {
            [background, cloudCanopy, lavaLake, lavaFall, ...balls].forEach((part) => {
                part.geometry?.dispose?.();
                part.material?.dispose?.();
            });
        },
    };
}

/** Readability alias for {@link createLavaFloorTSL} (the opaque molten lava LAKE). */
export const createLavaLakeTSL = createLavaFloorTSL;

export default createEarthCorePilotTSL;
