/**
 * Parhelion materials: the shared uniform bag and every drawable's node material (spec §5).
 *
 * The mesh materials use self-shaded linear light. The sky, the granite
 * and the snow share two filtered maps, decoded from a single Blender bake.
 * Helpers in parhelion-optics.js have TSL layouts. Quality changes rebuild
 * the graph to remove the extra texture and value-noise reads at low tiers.
 *
 * Visual pass 2026-10-20: the Vigil Stone is a weathered, backlit standing stone (bedding
 * ledges with snow lines, rime, a gold rim nearest the hidden sun); the snow carries analytic
 * drifts lit against the 9.5° sun (blue camera-facing slopes, gold crests), the far stones'
 * long shadows and the lower halo glinting in it; the dome draws two backlit mountain ranges
 * on the horizon; the far stones (createFarStoneMaterial) give the scene its scale.
 *
 * Living pass 2026-11: every material ends with the night's grade (ph_night; light that adds is
 * turned silver instead); the dome also draws the afterglow, mother-of-pearl cloud, stars and
 * the shafts of light round the stone, each behind a branch on its own uniform, so a clear noon
 * runs none of them; the snow draws the rings that cross the plain (a second loop, over the live
 * rows) and a level's band of gold; the stone holds the sky's own stars on the line of sight;
 * the far stones are cleaved menhirs with the model's occlusion and snow on their ledges.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    acos,
    asin,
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
    floor,
    fract,
    fwidth,
    inverseSqrt,
    length,
    log,
    max,
    min,
    mix,
    normalWorld,
    normalize,
    positionLocal,
    positionWorld,
    pow,
    reflect,
    saturate,
    screenUV,
    select,
    sign,
    sin,
    smoothstep,
    step,
    texture,
    uniform,
    uniformArray,
    vec2,
    vec3,
} from 'three/tsl';
import { createReliefMaps, RANGE_HEIGHT, RANGE_SPAN } from './parhelion-relief.js';
import { hash21, noise2 } from '../../rendering/odyssey/chapter-environments/shared/odyssey-tsl-noise.js';
import {
    CAM_REST, DEFAULT_LAYOUT, DOG_AZ, FAR_STONES, R22, S, STONE, TAN_V, U,
} from './parhelion-composition.js';
import {
    linearColor,
    phArcGlow,
    phCalmBox,
    phCrown,
    phDogs,
    phFarShadow,
    phFog,
    phFogFar,
    phHalo,
    phHaze,
    phLaneW,
    phLens,
    phLow,
    phLowitz,
    phNight,
    phParhelic,
    phRidge,
    phSkyOut,
    phSastrugi,
    phSoftCap,
    phSpectral,
    phStars,
    phSunPillar,
    phTone,
    phUta,
} from './parhelion-optics.js';

// ---------------------------------------------------------------------------------------
// Tiers (§9)
// ---------------------------------------------------------------------------------------

/**
 * Per-tier graph shape. `bloomD` is the `d` in `bloomNode.setResolutionScale(0.5 · d)`.
 * The ranges take one sample in every tier. skyEvals 1 and 2 use a
 * single veil layer. 3 adds fibres and a second sample of frost.
 * 4 adds fine structure to the cirrus.
 */
export const PARHELION_TIERS = Object.freeze({
    Minimal: Object.freeze({
        name: 'Minimal',
        post: false,
        skyEvals: 1,
        snowEvals: 1,
        rime: false,
        crown: false,
        lowitz: false,
        bloomD: 0,
        bloomMips: 0,
        bloomStrength: 0,
        pixelRatioCap: 0.9,
    }),
    Low: Object.freeze({
        name: 'Low',
        post: true,
        skyEvals: 2,
        snowEvals: 2,
        rime: true,
        crown: false,
        lowitz: false,
        bloomD: 0.5,
        bloomMips: 3,
        bloomStrength: 0.30,
        pixelRatioCap: 1.0,
    }),
    Medium: Object.freeze({
        name: 'Medium',
        post: true,
        skyEvals: 3,
        snowEvals: 2,
        rime: true,
        crown: true,
        lowitz: false,
        bloomD: 0.6,
        bloomMips: 5,
        bloomStrength: 0.32,
        pixelRatioCap: 1.15,
    }),
    High: Object.freeze({
        name: 'High',
        post: true,
        skyEvals: 3,
        snowEvals: 2,
        rime: true,
        crown: true,
        lowitz: true,
        bloomD: 0.7,
        bloomMips: 5,
        bloomStrength: 0.34,
        pixelRatioCap: 1.25,
    }),
    Ultra: Object.freeze({
        name: 'Ultra',
        post: true,
        skyEvals: 4,
        snowEvals: 2,
        rime: true,
        crown: true,
        lowitz: true,
        bloomD: 0.85,
        bloomMips: 5,
        bloomStrength: 0.34,
        pixelRatioCap: 1.35,
    }),
    Extreme: Object.freeze({
        name: 'Extreme',
        post: true,
        skyEvals: 4,
        snowEvals: 2,
        rime: true,
        crown: true,
        lowitz: true,
        bloomD: 1.0,
        bloomMips: 5,
        bloomStrength: 0.36,
        pixelRatioCap: 1.5,
    }),
});

/** Accepts a tier object or a tier name (case-insensitive); defaults to High. */
export function resolveParhelionTier(tier) {
    if (tier && typeof tier === 'object' && tier.name) return tier;
    if (typeof tier === 'string') {
        const key = Object.keys(PARHELION_TIERS).find((name) => name.toLowerCase() === tier.toLowerCase());
        if (key) return PARHELION_TIERS[key];
    }
    return PARHELION_TIERS.High;
}

// ---------------------------------------------------------------------------------------
// Shared uniforms (§5.0)
// ---------------------------------------------------------------------------------------

/** Reaction arc slots: 0–3 beads/orbits, 4–5 lock stations, 6 count-wave, 7 echo. */
export const ARC_SLOTS = 8;

/** Hound pillar lanes: 0/1 dogs, 2/3 outer lanes, 4/5 echo spares (§5.6). */
export const PILLAR_LANES = 6;

/** Idle optics gains: uK0 = (halo, dogs, parhelic, uta), uK1 = (crown, sunPillar, lowitz, displayDim). */
export const IDLE_OPTICS = Object.freeze({
    k0: Object.freeze([1.0, 0.85, 0.22, 0.30]),
    k1: Object.freeze([0.0, 0.55, 0.0, 1.0]),
});

/** Resting stone rim gain (§5.1: peak ≤ 0.9 at rest, no bloom). */
export const REST_RIM = 1.0;

/** Rings on the plain the snow reads (the optics state's GROUND_RING.slots). */
export const GROUND_SLOTS = 8;

/** What moonlight makes of light that adds (the ring, the hounds, a rim, a pillar): silver. */
const MOON_SILVER = Object.freeze([0.66, 0.79, 1.0]);

function rectVec4(r) {
    return new THREE.Vector4(r.x0, r.y0, r.x1, r.y1);
}

/**
 * Creates the shared uniform bag once; every material reads from it. The CPU side writes
 * values in place (deduped by the effect runtime); nothing here is re-created per frame.
 */
export function createSharedUniforms() {
    const arcSlots = Array.from({ length: ARC_SLOTS }, () => new THREE.Vector4(0, 0, 1, 0));
    // Hound pillars (§5.6): (birth, amp, beadStartV, life) and (worldX, worldZ, width, height).
    const pillarSlots = Array.from({ length: PILLAR_LANES }, () => new THREE.Vector4(-1e4, 0, 1.05, 1));
    const pillarPlaceSlots = Array.from({ length: PILLAR_LANES }, () => new THREE.Vector4(0, -180, 3.2, 260));
    const groundSlots = Array.from({ length: GROUND_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0));
    const { aspect } = DEFAULT_LAYOUT;
    return {
        // Clocks (CPU-integrated so rate changes never jump; seek(t) sets them to t·rate).
        maps: createReliefMaps(),
        uTime: uniform(0),
        uDustClock: uniform(0),
        uVeilPhase: uniform(0),
        uDriftPhase: uniform(0),
        // Environment.
        uWarmth: uniform(0.1),
        uBreath: uniform(1),
        // Optics gains.
        uK0: uniform(new THREE.Vector4(...IDLE_OPTICS.k0)),
        uK1: uniform(new THREE.Vector4(...IDLE_OPTICS.k1)),
        // Sundogs and parhelic pulse.
        uDogFlare: uniform(new THREE.Vector2(0, 0)),
        uDogTail: uniform(1),
        uDogTint: uniform(0),
        uPc: uniform(new THREE.Vector2(DOG_AZ, 0)),
        // Arc slots: (phiCenter, amp, width, mode).
        arcSlots,
        uArcs: uniformArray(arcSlots, 'vec4'),
        uArcCount: uniform(0, 'int'),
        // Dust effects (consumed by the dust/glint materials next step).
        uRingFlash: uniform(0),
        uPrism: uniform(0),
        uShower: uniform(0),
        uSpoke: uniform(new THREE.Vector2(0, 0)),
        uCrossArm: uniform(0),
        uDustGain: uniform(1),
        uDensity: uniform(0.6),
        uRim: uniform(REST_RIM),
        // Calm rect and screen.
        uCalmUnion: uniform(rectVec4(DEFAULT_LAYOUT.card)),
        uAspect: uniform(aspect),
        uUnionDim: uniform(0),
        uPixAng: uniform((2 * TAN_V) / 1080),
        uDpr: uniform(1),
        uTanHV: uniform(new THREE.Vector2(TAN_V * aspect, TAN_V)),
        // Rest camera.
        uCamRest: uniform(new THREE.Vector3(CAM_REST.x, CAM_REST.y, CAM_REST.z)),
        // Stone (baseHW, midHW, topHW, shoulderH) — written from solveStone().
        uStoneHW: uniform(new THREE.Vector4(
            STONE.DEFAULT_SX * 1.1,
            STONE.DEFAULT_SX,
            STONE.DEFAULT_SX * 0.9,
            STONE.DEFAULT_SY * STONE.UNIT_SHOULDER,
        )),
        // Far stones (x, z, halfWidth, height): static, read by the snow's shadow loop.
        uFarStones: uniformArray(FAR_STONES.map(([x, z, hw, h]) => new THREE.Vector4(x, z, hw, h)), 'vec4'),
        // Hound pillars.
        pillarSlots,
        pillarPlaceSlots,
        uPillars: uniformArray(pillarSlots, 'vec4'),
        uPillarPlace: uniformArray(pillarPlaceSlots, 'vec4'),
        // ── The living pass (2026-11): the night, the air, and each event's own shape.
        /** 0 day .. 1 the moonlit night; the afterglow on the sunward horizon between them. */
        uFigures: uniform(new THREE.Vector4(0, 0, 0, 0)),
        uCrests: uniform(new THREE.Vector4(0, 0, 0, 0)),
        uDial: uniform(new THREE.Vector4(0, 0, 0, 0)),
        uChime: uniform(new THREE.Vector4(0, 0, 0, 0)),
        uMotion: uniform(1),
        uNight: uniform(0),
        uDusk: uniform(0),
        /** The stars' light in the sky, and in the Vigil Stone (it holds the night by day too). */
        uStars: uniform(0),
        uStoneStars: uniform(0.42),
        /** (veil ×, ice fog lift 0..1, blowing snow ×, glow round the ring 0..1). */
        uAir: uniform(new THREE.Vector4(1, 0, 1, 0)),
        uNacre: uniform(0),
        /** Shafts of light round the stone: (gain, turn rad, wheel 0..1, spectrum 0..1). */
        uRays: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** Rings crossing the plain: (radius m, crest width m, strength, tint), live rows first. */
        groundSlots,
        uGround: uniformArray(groundSlots, 'vec4'),
        uGroundCount: uniform(0, 'int'),
        /** A level's band of light: (distance m, width in e-folds, strength, the range's flush). */
        uSweep: uniform(new THREE.Vector4(2800, 0.17, 0, 0)),
        /** The avenue's answer: (birth, strength, seconds between stones, life). */
        uAvenue: uniform(new THREE.Vector4(-1e4, 0, 0.07, 2.2)),
    };
}

// ---------------------------------------------------------------------------------------
// Shared per-fragment direction frame
// ---------------------------------------------------------------------------------------

const round6 = (x) => Math.round(x * 1e6) / 1e6;
const S_VEC = [S.x, S.y, S.z].map(round6);
const U_VEC = [U.x, U.y, U.z].map(round6);
/** Shader literals for the ring radius and the hard lens step. */
const R22S = Math.round(R22 * 1e5) / 1e5;
const LENS_IN = Math.round((R22 - 0.014) * 1e5) / 1e5;
const LENS_OUT = Math.round((R22 - 0.002) * 1e5) / 1e5;
/** Where the rings on the plain leave from: the foot of the Vigil Stone's front face (z, m). */
const RING_Z = STONE.Z + 7;

// ---------------------------------------------------------------------------------------
// Sky dome + halo display (§5.3) — THE hero
// ---------------------------------------------------------------------------------------

/**
 * @param {ReturnType<typeof createSharedUniforms>} u shared uniforms
 * @param {object|string} [tierIn] tier object or name
 * @param {{ calmDebug?: boolean }} [options] calmDebug draws the calm-union outline (build-time)
 */
export function createDomeMaterial(u, tierIn, { calmDebug = false } = {}) {
    const tier = resolveParhelionTier(tierIn);
    const minimal = !tier.post;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'parhelion-dome';
    material.side = THREE.BackSide;
    material.transparent = false;
    material.depthTest = true;
    material.depthWrite = false;
    material.fog = false;

    material.colorNode = Fn(() => {
        // ── Direction terms (§5.0). The dome is re-centred on the camera and never rotated,
        //    so the local position IS the view direction.
        const d = normalize(positionLocal).toVar();
        const cA = dot(d, vec3(...S_VEC)).toVar();
        const a = acos(clamp(cA, -1.0, 1.0)).toVar();
        const ly = dot(d, vec3(...U_VEC));
        const inv = inverseSqrt(d.x.mul(d.x).add(ly.mul(ly)).add(1e-8));
        const cphi = d.x.mul(inv).toVar();
        const sphi = ly.mul(inv).toVar();
        const cphi2 = cphi.mul(cphi).toVar();
        const alpha = a.mul(cphi).toVar();
        const beta = a.mul(sphi).toVar();
        const el = asin(clamp(d.y, -1.0, 1.0)).toVar();
        const az = atan(d.x, d.z.negate()).toVar();
        const xG = a.sub(R22S).toVar();
        const sunward = pow(max(cA, 0.0), 4.0).toVar();
        // Steeper than the spec's pow(ss(0, .6, d.y), .7): the corners must reach L .03–.06.
        // Under the late golden sun the low sky's light reaches higher before the cobalt.
        const lowSun = phLow(u.uWarmth).toVar();
        const up = pow(smoothstep(0.0, lowSun.mul(0.1).add(0.40), d.y), 0.75);

        // ── Cirrostratus veil (noise evals: 1 / 2 / 3 by tier).
        const veilA = noise2(vec2(az.mul(3.0).add(u.uVeilPhase), el.mul(9.0))).toVar();
        let veil = veilA;
        if (tier.skyEvals >= 3) {
            // Fibrous cirrostratus: the second read is stretched across a slanting fibre direction.
            const fibreU = az.add(el.mul(0.6)).mul(2.4).sub(u.uVeilPhase.mul(1.5));
            const fibreUv = vec2(fibreU, el.sub(az.mul(0.3)).mul(30.0));
            const veilB = noise2(fibreUv);
            veil = veilA.mul(0.65).add(veilB.mul(0.35));
        }
        if (tier.skyEvals >= 4) {
            const veilC = noise2(vec2(az.mul(15.3).add(u.uVeilPhase.mul(2.0)), el.mul(44.0)));
            veil = veil.mul(0.8).add(veilC.mul(0.2));
        }
        const v = veil.toVar();

        // ── Sky: bright outside the ring, a hard step into the dusky lens inside it. The thin
        //    cirrostratus sheet (the halo's own cloud) shows as faint fibres, lit by forward
        //    scattering toward the hidden sun, continuous across the ring.
        const fib = smoothstep(0.42, 0.88, v).mul(float(1.0).sub(up.mul(0.45))).toVar();
        // The air's cirrus (uAir.x) thickens the sheet's light: mares' tails over the whole sky.
        // Two layers in shear. Fine filaments stream along the arc of the sky
        // while the veil's slower folds roll through them. Keep the lens clear.
        const tilt = el.add(az.mul(0.13)).sub(az.mul(az).mul(0.38)).add(veilA.mul(0.052));
        const threads = texture(u.maps.frost, vec2(az.mul(0.51).sub(u.uVeilPhase.mul(0.18)), tilt.mul(3.2))).r.toVar();
        const comb = tier.skyEvals >= 3
            ? texture(u.maps.frost, vec2(az.mul(1.2).add(u.uVeilPhase.mul(0.08)), tilt.mul(8.5))).r
            : threads;
        const weave = smoothstep(0.38, 0.81, threads.mul(0.72).add(comb.mul(0.28))).toVar();
        const stream = weave.mul(fib.mul(0.68).add(0.22)).mul(smoothstep(0.035, 0.22, el)).toVar();
        const veilGlow = stream.mul(u.uAir.x.mul(0.42).add(0.32)).add(fib.mul(0.025));
        const tide = u.uDial.x;
        const sheenCol = mix(vec3(0.115, 0.44, 0.93), vec3(1.0, 0.47, 0.43), lowSun.max(tide.mul(0.83)));
        const veilSheen = sheenCol.mul(veilGlow).toVar();
        const skyHue = mix(vec3(0.52, 1.14, 1.18), vec3(1.42, 0.8, 1.28), tide);
        const outSky = phSkyOut(d, sunward, up, u.uWarmth).mul(mix(vec3(1.0), skyHue, up)).add(veilSheen);
        const inner = smoothstep(LENS_IN, LENS_OUT, a);
        const lens = phLens(a, u.uWarmth, u.uBreath).add(veilSheen.mul(0.16));
        const haze = phHaze(d, sunward, u.uWarmth).toVar();
        const skyCore = select(d.y.lessThan(0.0), haze, mix(lens, outSky, inner));

        // The two ranges share one filtered sample of the Blender bake.
        const laneW = phLaneW(screenUV, u.uCalmUnion);
        const reliefUv = vec2(az.div(RANGE_SPAN).add(0.5), el.div(RANGE_HEIGHT));
        const relief = texture(u.maps.range, reliefUv).toVar();
        const rid = phRidge(relief, el, sunward, haze, u.uWarmth, u.uSweep.w, v.mul(laneW)).toVar();
        // ── Ice fog lying on the far plain: veils the mountains' feet, glows toward the sun.
        const fog = phFog(az, el, sunward, u.uWarmth, u.uVeilPhase, u.uAir.y).toVar();
        // ph_ridge is premultiplied (its snow banners add light over the open sky).
        const horizon = mix(skyCore.mul(float(1.0).sub(rid.a)).add(rid.rgb), fog.rgb, fog.a);
        // Meet the plain in the same blue fog. Carry the afterglow higher
        // up the bank so the rose sky never ends in a straight line.
        const aboveFog = smoothstep(-0.003, 0.036, el).toVar();
        const dusk = u.uDusk.mul(aboveFog);
        const skyDay = horizon.add(linearColor(0xFF6D69).mul(dusk)
            .mul(exp(abs(el.sub(0.096)).mul(-11.0))).mul(0.56));
        const lift = max(d.y, 0.0);
        const afterglow = exp(lift.div(0.085).negate()).mul(sunward.mul(0.7).add(0.3)).mul(dusk);
        const sky = phNight(skyDay, u.uNight.mul(float(1.0).sub(afterglow.mul(0.85)))).toVar();
        const open = float(1.0).sub(rid.a).mul(float(1.0).sub(fog.a)).toVar();
        If(u.uNacre.greaterThan(0.004), () => {
            // Mother-of-pearl cloud: lens clouds high in the afterglow, still in the sun that has
            // left the plain, their thin ice turning the light to pearl. The veil's own reads,
            // no new noise: a body picked from one, the film's thickness from both.
            const body = smoothstep(0.18, 0.6, stream).mul(smoothstep(0.1, 0.24, d.y))
                .mul(smoothstep(R22S + 0.04, R22S + 0.2, a));
            const film = v.mul(1.6).add(el.mul(2.2)).add(az.mul(0.7)).add(weave.mul(0.4))
                .mul(6.2832);
            const hue = cos(vec3(film, film.add(2.094), film.add(4.189))).mul(0.5).add(0.5);
            const pearl = mix(vec3(0.94, 0.9, 0.98), hue, 0.42);
            const m = body.mul(u.uNacre).mul(open);
            sky.assign(mix(sky, pearl.mul(0.6), m.mul(0.75)).add(pearl.mul(m).mul(0.08)));
        });
        If(u.uStars.greaterThan(0.004), () => {
            // Stars: hidden by the ranges and the fog, thinned by the cirrus, lost in the low air.
            // A star shows only against a dark sky (the afterglow and the lens's glow drown it).
            const dark = float(1.0).sub(smoothstep(0.03, 0.2, dot(sky, vec3(0.2126, 0.7152, 0.0722))));
            // Ribbons of ice-lit cloud are brightest along a travelling fold.
            const fold = el.add(sin(az.mul(5.4).add(u.uVeilPhase.mul(3.2))).mul(0.085))
                .add(v.mul(0.125)).sub(tide.mul(0.28).add(0.19));
            const band = exp(abs(fold).mul(-15.0)).mul(weave.mul(0.93).add(0.13));
            const pearl = mix(vec3(0.03, 0.75, 0.71), vec3(0.39, 0.14, 0.93), smoothstep(-0.02, 0.14, fold));
            sky.addAssign(pearl.mul(stream.mul(0.32).add(band.mul(0.33))).mul(u.uNight.mul(open)));
            const clear = open.mul(smoothstep(0.0, 0.12, d.y)).mul(float(1.0).sub(fib.mul(0.6))).mul(dark);
            sky.addAssign(phStars(d, u.uPixAng, u.uDustClock).mul(u.uStars.mul(clear)));
        });

        // ── The halo display.
        const parhelicCol = mix(linearColor(0xF5F1EA), linearColor(0xFFD6B0), lowSun);
        const parhelic = parhelicCol.mul(phParhelic(az, el, u.uPc.x, u.uPc.y, u.uK0.z));
        const pillar = linearColor(0xFFD98A).mul(phSunPillar(alpha, beta, u.uK1.y.mul(u.uBreath)));
        // The late golden sun warms the ring toward gold (the hounds warm through uDogTint).
        const haloWarm = mix(vec3(1.0), vec3(1.04, 0.9, 0.7), lowSun);
        let optics = phHalo(a, cphi2, v, u.uK0.x).mul(haloWarm)
            .add(phDogs(az, el, u.uDogFlare.x, u.uDogFlare.y, u.uDogTail, u.uDogTint, u.uK0.y))
            .add(parhelic)
            .add(phUta(alpha, beta, u.uK0.w))
            .add(pillar);
        if (tier.crown) optics = optics.add(linearColor(0xF4F2FF).mul(phCrown(a, cphi2, u.uK1.x)));
        if (tier.lowitz) optics = optics.add(linearColor(0xFFF6E6).mul(phLowitz(a, sphi, u.uK1.z)));
        // Ice fog (uAir.w) scatters the ring into a wide soft glow, and fills the lens with light.
        optics = optics.add(linearColor(0xDCE2F4).mul(exp(abs(xG).div(0.075).negate()).mul(0.2)
            .add(exp(a.div(0.3).negate()).mul(0.12)).mul(u.uAir.w)));
        const opt = optics.toVar();

        // Shafts of light round the stone (the air's, a four-line clear's burst, the Sun Cross's):
        // the hidden sun breaking out past its edge. A sum of whole-number waves round the sun,
        // so the pattern closes on itself (no seam, no comb: gotcha #1706), each bundle its own
        // length; the hub is behind the stone. A twist winds them into a wheel of three curved
        // shafts that turns once (uRays.y), a perfect clear splits them into the spectrum.
        If(u.uRays.x.greaterThan(0.004), () => {
            const phi = atan(sphi, cphi).toVar();
            const slow = u.uVeilPhase.mul(3.0);
            const g = sin(phi.mul(5.0).add(slow).add(0.7)).mul(0.5)
                .add(sin(phi.mul(9.0).sub(slow.mul(1.7)).sub(1.9)).mul(0.3))
                .add(sin(phi.mul(14.0).add(slow.mul(0.6)).add(2.6)).mul(0.22))
                .add(sin(phi.mul(23.0).add(0.3)).mul(0.12));
            const god = smoothstep(0.0, 0.95, g).toVar();
            // The wheel: three arms, each a LINE of one thickness with a soft skirt (a power of a
            // cosine is wide soft bands that read as haze; gotcha #1715), curving as they run out.
            const turn = fract(phi.sub(u.uRays.y).add(a.mul(3.2)).mul(0.47746).add(0.5)).sub(0.5).mul(2.0944);
            const arm = exp(turn.mul(turn).mul(-170.0)).mul(0.8).add(exp(abs(turn).mul(-4.2)).mul(0.12));
            const pattern = mix(god.mul(god).mul(god.mul(0.6).add(0.4)), arm, u.uRays.z);
            const reach = mix(sin(phi.mul(3.0).add(1.1)).mul(0.12).add(0.4), 0.5, u.uRays.z);
            const shaft = exp(a.div(reach).negate()).mul(smoothstep(0.05, 0.17, a));
            const band = phi.mul(0.3183).add(a.mul(2.0)).mul(6.2832);
            const prism = cos(vec3(band, band.add(2.094), band.add(4.189))).mul(0.46).add(0.5);
            const plain = mix(linearColor(0xFFC670), linearColor(0xFFAC55), lowSun);
            opt.addAssign(mix(plain, prism, u.uRays.w.mul(0.8)).mul(pattern.mul(shaft).mul(u.uRays.x).mul(2.3)));
        });

        // Reaction arcs: ONE WGSL loop over the live slots; costs nothing when idle.
        If(u.uArcCount.greaterThan(0), () => {
            const phiM = atan(sphi, abs(cphi));
            const phiO = atan(sphi, cphi);
            Loop(u.uArcCount, ({ i }) => {
                opt.addAssign(phArcGlow(phiM, phiO, xG, u.uArcs.element(i)));
            });
        });

        // Optics dim over the calm union (the card) — the stone occludes most of it anyway.
        // A level sends a second arc up from the horizon. At run end the
        // halo sinks into blue shadow, with the thinnest rim still visible.
        const levelArc = abs(xG.sub(0.028).sub(u.uSweep.z.mul(0.065)));
        opt.addAssign(vec3(1.0, 0.52, 0.17).mul(exp(levelArc.mul(-205.0))).mul(u.uSweep.z.mul(1.5)));
        const shadow = smoothstep(-0.22, 0.0, el.sub(u.uDial.y.mul(0.98)));
        opt.mulAssign(mix(1.0, shadow.mul(0.89).add(0.11), u.uDial.y));
        const calmU = phCalmBox(screenUV, u.uCalmUnion, 0.046, u.uAspect);
        // By moonlight the whole display is silver (a paraselene keeps only a whisper of colour).
        const optL = dot(opt, vec3(0.2126, 0.7152, 0.0722));
        // (A perfect clear's open night keeps every colour: its shafts carry the spectrum.)
        const moonOpt = mix(
            opt,
            vec3(optL, optL, optL).mul(vec3(0.8, 0.9, 1.12)),
            u.uNight.mul(0.8).mul(float(1.0).sub(u.uRays.w)),
        );
        let col = sky.add(moonOpt.mul(mix(1.0, 0.2, calmU)).mul(u.uK1.w).mul(aboveFog));
        if (minimal) col = phTone(col).mul(float(1.0).sub(u.uUnionDim.mul(calmU)));
        if (calmDebug) {
            const edge = phCalmBox(screenUV, u.uCalmUnion, 0.004, u.uAspect);
            const line = smoothstep(0.05, 0.35, edge).mul(smoothstep(0.95, 0.65, edge));
            col = mix(col, vec3(1.0, 0.0, 1.0), line);
        }
        return col;
    })();

    return material;
}

// ---------------------------------------------------------------------------------------
// Vigil Stone (§5.1): a weathered standing stone in contre-jour
// ---------------------------------------------------------------------------------------

/**
 * The Vigil Stone in contre-jour: the sun stands right behind it, so the face the camera sees
 * is in its own shadow, lit by the cobalt sky above and a faint warm bounce off the sunlit snow
 * below. Rock is a cool dark granite with a bedding grain; snow lies on every up-facing shelf
 * and on the crown (gold where the low sun grazes it from behind, sky-blue where it does not),
 * rime feathers the windward (left) flank, and the silhouette burns gold nearest the hidden sun.
 * All of the detail is OUTSIDE the card: behind it the face settles to the calm stone value
 * over a wide feather, so no dark rectangle shows round the card's edges.
 */
export function createStoneMaterial(u, tierIn) {
    const tier = resolveParhelionTier(tierIn);
    const minimal = !tier.post;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'parhelion-stone';
    material.fog = false;

    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const n0 = normalize(normalWorld).toVar();
        const view = normalize(cameraPosition.sub(p)).toVar();
        const calmU = phCalmBox(screenUV, u.uCalmUnion, 0.096, u.uAspect).toVar();
        const open = float(1.0).sub(calmU).toVar();
        const hN = p.y.div(u.uStoneHW.w).toVar();

        // A coarse grain stretched along the bedding and a finer fracture field.
        const grain = vec2(p.x.mul(0.008).add(p.z.mul(0.004)), p.y.mul(0.018));
        const g = (minimal ? float(0.5) : texture(u.maps.frost, grain).r).toVar();

        // A gentle bump from the grain (surface-gradient form): a few decimetres of relief, so
        // the light breaks up across a face without turning it to putty.
        const cut = texture(u.maps.frost, vec2(p.x.mul(0.083).add(p.z.mul(0.029)), p.y.mul(0.022))).r.toVar();
        const dpx = dFdx(p);
        const dpy = dFdy(p);
        const hgt = g.mul(0.33).add(cut.mul(0.09));
        const r1 = cross(dpy, n0);
        const r2 = cross(n0, dpx);
        const det = dot(dpx, r1);
        const grad = r1.mul(dFdx(hgt)).add(r2.mul(dFdy(hgt))).mul(sign(det));
        const n = normalize(n0.mul(max(abs(det), 1e-6)).sub(grad.mul(open))).toVar();

        // Contre-jour fill: faces turned toward either side see the bright horizon sky and the
        // sunlit snow there; faces toward the camera see the darker sky behind it and the snow in
        // the stone's own shadow; up-facing ones catch the cobalt zenith. The foot, over the
        // stone's own shadow, is darkest.
        const side = abs(n.x);
        const foot = smoothstep(0.0, 0.55, hN);
        const light = saturate(side.mul(side).mul(0.72).add(max(n.y, 0.0).mul(0.4)).add(0.06)
            .add(g.sub(0.5).mul(0.3))
            .mul(foot.mul(0.45).add(0.55))).toVar();
        let rock = mix(linearColor(0x070A12), linearColor(0x37446F), light);
        let glaze = float(0.0);
        if (tier.rime) {
            // The darkest cuts catch a thin glaze of frozen water.
            const polish = smoothstep(0.52, 0.82, cut);
            rock = rock.mul(float(1.0).sub(polish.mul(0.43)));
            glaze = polish.mul(smoothstep(0.38, 0.7, g)).mul(smoothstep(0.2, 0.6, hN));
        }
        const lowSun = phLow(u.uWarmth).toVar();
        const warmSide = linearColor(0x4A3A2A).mul(smoothstep(0.6, 0.97, side).mul(0.6)).mul(lowSun.mul(1.3).add(1.0));
        const bounce = linearColor(0x22201C).mul(smoothstep(0.05, -0.7, n.y).mul(0.6)).mul(lowSun.mul(0.8).add(1.0));
        let col = rock.add(warmSide).add(bounce);

        // Bedding ledges (aLedge: unit height above each ledge line; aLedgeW: where each ledge
        // exists): a shadow under the lip and a line of snow on the shelf above it.
        // Rough obsidian on the sides, with an ice-blue fracture where it cleaves.
        const fracture = abs(cut.add(g.mul(0.12)).sub(0.56));
        const mineral = exp(fracture.mul(-50.0)).mul(smoothstep(0.55, 1.1, abs(positionLocal.x)));
        col = col.mul(cut.mul(1.3).add(0.3)).add(vec3(0.045, 0.105, 0.24).mul(mineral));
        const ledge = attribute('aLedge', 'vec4').add(cut.sub(0.5).mul(0.016));
        const ledgeW = attribute('aLedgeW', 'vec4');
        const onShelf = smoothstep(0.0, 0.003, ledge).mul(float(1.0).sub(smoothstep(0.008, 0.02, ledge)))
            .mul(ledgeW);
        const underLip = smoothstep(-0.03, -0.004, ledge).mul(float(1.0).sub(smoothstep(-0.004, 0.0, ledge)))
            .mul(ledgeW);
        const shelfSnow = max(max(onShelf.x, onShelf.y), max(onShelf.z, onShelf.w)).mul(smoothstep(0.28, 0.52, cut));
        const lip = max(max(underLip.x, underLip.y), max(underLip.z, underLip.w));
        col = col.mul(float(1.0).sub(lip.mul(0.6).mul(open)));

        // Snow on the shelves and patchily over the crown; gold where the sun grazes it.
        const sunLit = saturate(dot(n, vec3(...S_VEC)));
        const cap = smoothstep(0.85, 0.97, hN).mul(smoothstep(0.12, 0.45, n0.y.add(g.sub(0.5).mul(0.6))));
        const snowM = saturate(shelfSnow.add(cap)).mul(open).toVar();
        const snowShade = mix(linearColor(0x4A5C92), linearColor(0x91A4D6), smoothstep(-0.2, 0.8, n.y))
            .mul(mix(vec3(1.0), vec3(0.95, 0.84, 1.0), lowSun));
        const snowSun = mix(linearColor(0xFFDDA0), linearColor(0xFFB476), lowSun.mul(0.7)).mul(1.2);
        const snowCol = mix(snowShade, snowSun, smoothstep(0.0, 0.2, sunLit));
        col = mix(col, snowCol, snowM);

        if (tier.rime) {
            // Rime feathers on the windward (left) flank.
            const flank = smoothstep(0.35, 0.8, n.x.negate()).mul(smoothstep(0.08, 0.35, hN));
            const rime = flank.mul(smoothstep(0.45, 0.7, g).mul(0.6).add(0.1)).mul(open).mul(float(1.0).sub(snowM));
            col = mix(col, linearColor(0x6A7EB0), saturate(rime).mul(0.45));
        }

        if (tier.rime) {
            // The ice glaze mirrors the sky: faces turned sideways catch the bright horizon,
            // faces toward the camera the darker cobalt behind it (Schlick fresnel, 5th power).
            const refl = reflect(view.negate(), n);
            const nv = float(1.0).sub(saturate(dot(n, view)));
            const fres = pow(nv, 5.0).mul(0.8).add(0.035);
            const skyRefl = mix(linearColor(0x2C4580), linearColor(0xCAD8EE), smoothstep(0.55, 0.0, abs(refl.y)));
            col = col.add(skyRefl.mul(glaze.mul(fres)).mul(open).mul(float(1.0).sub(snowM)));
        }

        // Contre-jour rim on the true silhouette (geometry normal): it burns gold to white-gold
        // nearest the hidden sun (blooming there), and snow at the edge glows more.
        const toSunA = acos(clamp(dot(view.negate(), vec3(...S_VEC)), -1.0, 1.0));
        const prox = exp(toSunA.div(0.19).negate()).mul(4.0).add(0.15).toVar();
        const edge = float(1.0).sub(saturate(dot(n0, view)));
        const rim = pow(edge, 4.0).mul(prox).mul(snowM.mul(1.5).add(1.0)).mul(u.uRim)
            .mul(open);
        // Lower Sun (uWarmth climbs with the level): the rim deepens toward amber.
        const rimWarm = mix(linearColor(0xFFB55E), linearColor(0xFF9440), u.uWarmth.mul(0.8));
        const rimCol = mix(rimWarm, linearColor(0xFFF0D0), smoothstep(0.8, 2.4, prox));
        col = col.add(rimCol.mul(rim.mul(0.85)));

        // Facets on the snow shelves catch the rim as the air moves.
        const twinkle = sin(cut.mul(68.0).add(u.uDustClock.mul(2.2)));
        col = col.add(rimCol.mul(smoothstep(0.94, 1.0, twinkle).mul(snowM).mul(0.42)));

        col = phNight(col, u.uNight);
        const faceOn = smoothstep(0.3, 0.75, dot(n0, view)).mul(float(1.0).sub(snowM));
        const stars = phStars(view.negate(), u.uPixAng, u.uDustClock).mul(u.uStoneStars);
        const dial = vec2(positionLocal.x, positionLocal.y.sub(0.51).mul(1.56)).toVar();
        const radius = length(dial).toVar();
        const meridian = atan(dial.y, abs(dial.x).add(1e-6)).toVar();
        // An open window into a slow-moving river of light. Its stars are fixed
        // in the same sky as those outside. The engraving stays on the stone.
        const wind = u.uVeilPhase;
        const skyP = vec2(view.x.mul(2.4), view.y.mul(1.35));
        const mist = texture(u.maps.frost, skyP.add(vec2(wind.mul(0.04), wind.mul(-0.027)))).r.toVar();
        const dust = minimal ? mist : texture(u.maps.frost, skyP.mul(2.8).sub(wind.mul(0.037))).r;
        const arc = radius.sub(0.667).add(sin(dial.y.mul(6.2).add(wind)).mul(0.105))
            .add(mist.sub(0.5).mul(0.29)).add(dial.x.mul(0.045));
        const path = exp(abs(arc).mul(-8.5));
        const cloud = smoothstep(0.25, 0.85, mist.mul(0.7).add(dust.mul(0.3))).mul(path);
        const hue = sin(dial.y.mul(5.5).add(dial.x).sub(wind.mul(1.65))).mul(0.5).add(0.5);
        const gas = mix(vec3(0.018, 0.38, 0.76), vec3(0.365, 0.076, 0.87), hue);
        const galaxy = gas.mul(cloud.mul(0.76)).add(vec3(0.16, 0.33, 0.49).mul(cloud.mul(cloud)));
        const halo = u.uCrossArm.add(u.uRingFlash).add(u.uSweep.z).mul(0.55).add(1.0);
        const deep = galaxy.mul(u.uStoneStars.add(0.53)).mul(halo).add(stars.mul(path.add(0.8)));
        col = col.add(deep.mul(faceOn));

        // Thin twin inlaid arcs, with diamond-shaped seats at twelve bearings.
        const r = radius.sub(0.824).toVar();
        const tick = abs(fract(meridian.mul(1.91).add(0.5)).sub(0.5)).mul(0.48);
        const pin = abs(r).add(tick.mul(1.6));
        const width = max(fwidth(radius), 0.0025);
        const wire = exp(abs(r).div(width).mul(-1.7)).mul(0.34)
            .add(exp(abs(r.sub(0.042)).div(width).mul(-1.9)).mul(0.15));
        const gem = exp(abs(pin.sub(0.032)).div(width).mul(-1.1)).mul(0.8)
            .add(exp(pin.mul(-62.0)).mul(3.0));
        const wake = mix(u.uDial.z, u.uDial.w, step(0.0, dial.x));
        const pulse = sin(meridian.mul(8.0).add(wind.mul(6.0))).mul(0.24).add(0.76).add(wake.mul(3.0));
        const inlay = mix(vec3(1.0, 0.62, 0.27), vec3(0.46, 0.89, 1.0), u.uNight);
        col = col.add(inlay.mul(wire.add(gem).mul(pulse).mul(halo).mul(faceOn)));
        col = mix(col, linearColor(0x101524), calmU);
        const bank = sin(p.x.mul(0.11).add(1.3)).mul(0.9).add(sin(p.x.mul(0.29).add(0.4)).mul(0.45));
        const driftH = bank.add(2.2).sub(p.x.mul(0.028)).add(g.mul(2.2));
        const buried = float(1.0).sub(smoothstep(driftH.sub(0.12), driftH.add(0.55), p.y));
        const driftLit = mix(linearColor(0x233666), linearColor(0x91ABEA), smoothstep(-1.6, 0.75, p.y.sub(driftH)))
            .mul(mix(vec3(1.0), vec3(0.95, 0.84, 1.0), lowSun));
        const driftCol = mix(phNight(driftLit, u.uNight), linearColor(0x171D2F), calmU);
        let out = mix(col, driftCol, buried);
        if (minimal) out = phTone(out).mul(float(1.0).sub(u.uUnionDim.mul(calmU)));
        return out;
    })();

    return material;
}

/**
 * The stone's gold contre-jour rim as an inverted hull: the stone mesh drawn BACK-faces-only a
 * hair larger (see STONE_RIM_SCALE in parhelion.effect.js), additive, after the sky. The stone
 * occludes all of it except a few-pixel line along the true silhouette — a fresnel rim on an
 * 11-facet stone lights whole facets instead. Strongest nearest the hidden sun, ONLY outside
 * the card, and ≤ 0.9 at rest (uRim 1) so no bloom halo traces the card.
 */
export function createStoneRimMaterial(u) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'parhelion-stone-rim';
    material.side = THREE.BackSide;
    material.transparent = true;
    material.blending = THREE.AdditiveBlending;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;
    material.colorNode = Fn(() => {
        const toSun = dot(normalize(positionWorld.sub(cameraPosition)), vec3(...S_VEC));
        // Real contre-jour rims die off fast away from the sun: bright beside the hidden sun at
        // the stone's flanks (A ≈ .22), a whisper along the crown (A ≈ .35).
        const sunProx = exp(acos(clamp(toSun, -1.0, 1.0)).div(0.12).negate());
        const calmU = phCalmBox(screenUV, u.uCalmUnion, 0.02, u.uAspect);
        // Fades into the snow bank at the base.
        const lift = smoothstep(4.0, 14.0, positionWorld.y);
        const outside = float(1.0).sub(calmU).mul(lift);
        const gain = sunProx.mul(6.0).add(0.01).mul(u.uRim).mul(outside);
        // A moon's rim is silver.
        return mix(linearColor(0xFFCF7A), linearColor(0xC4D6FF), u.uNight).mul(gain.mul(0.9));
    })();
    material.opacityNode = float(1.0);
    return material;
}

// ---------------------------------------------------------------------------------------
// Far stones: the small standing stones out on the plain (scale for the Vigil Stone)
// ---------------------------------------------------------------------------------------

/**
 * The far stones in contre-jour, like the Vigil Stone but small and far: dark rock lit by the
 * sky from above and the sides, a snow cap, a gold rim that burns toward the hidden sun, and
 * aerial perspective into the horizon haze. No calm logic: they stand in the side lanes.
 */
export function createFarStoneMaterial(u, tierIn) {
    const tier = resolveParhelionTier(tierIn);
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'parhelion-far-stones';
    material.fog = false;
    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const n = normalize(normalWorld).toVar();
        const toP = p.sub(cameraPosition);
        const dist = length(toP).toVar();
        const dir = toP.div(dist).toVar();
        const side = abs(n.x);
        // The model's own occlusion darkens its cracks and the undersides of its ledges.
        const ao = attribute('aAo', 'float');
        const light = saturate(side.mul(side).mul(0.9).add(max(n.y, 0.0).mul(0.45)).add(0.08)).mul(ao.mul(0.65).add(0.35));
        let col = mix(linearColor(0x0B0F1A), linearColor(0x3A4874), light);
        // Snow on every top and ledge: sky-blue in the stone's own shade, gold-white where the
        // low sun behind the stone grazes it.
        const sunLit = smoothstep(0.02, 0.2, dot(n, vec3(...S_VEC)));
        const snowCol = mix(linearColor(0x7F93C8), mix(linearColor(0xFFE2B0), linearColor(0xFFB888), phLow(u.uWarmth)), sunLit);
        col = mix(col, snowCol, smoothstep(0.5, 0.8, n.y).mul(0.9));
        const cA = dot(dir, vec3(...S_VEC)).toVar();
        const prox = pow(max(cA, 0.0), 16.0).add(0.23);
        const edge = float(1.0).sub(saturate(dot(n, dir.negate())));
        const farRim = mix(linearColor(0xFFC978), linearColor(0xFFA060), phLow(u.uWarmth));
        // The gold rim: only on a face seen nearly edge-on AND turned to the sun behind it. On a
        // cleaved stone a plain fresnel term lights a whole flat face a muddy brown.
        const edge5 = pow(edge, 5.0);
        const grazed = smoothstep(-0.25, 0.35, dot(n, vec3(...S_VEC)));
        col = col.add(farRim.mul(edge5.mul(grazed).mul(prox).mul(1.5)));
        // Aerial perspective into the horizon air (ph_fog over ph_haze, as the snow and the dome).
        // A level's band of light crossing the plain lights each stone as it passes.
        const lg = log(dist.div(u.uSweep.x)).div(u.uSweep.y.mul(1.6));
        const pass = exp(lg.mul(lg).negate()).mul(u.uSweep.z);
        col = col.add(farRim.mul(pass.mul(edge.mul(1.6).add(0.25))));
        const sw = pow(max(cA, 0.0), 4.0);
        const air = phFogFar(phHaze(dir, sw, u.uWarmth), sw, u.uWarmth);
        // The air's ice fog and ground blizzard (uAir.y) bring the horizon's air nearer.
        const airNear = float(1.0).sub(u.uAir.y.mul(0.62));
        col = mix(linearColor(0x6481B7), col, saturate(p.y.mul(0.37)));
        col = mix(col, air, smoothstep(airNear.mul(200.0), airNear.mul(2600.0), dist).mul(u.uAir.y.mul(0.2).add(0.75)));
        col = phNight(col, u.uNight);
        return tier.post ? col : phTone(col);
    })();
    return material;
}

// ---------------------------------------------------------------------------------------
// Snowfield (§5.2): wind-carved sastrugi in contre-jour
// ---------------------------------------------------------------------------------------

/**
 * Low sun (9.5°) behind the stone rakes the snow: the flat surface glows warm-white toward the
 * sun and cool-white away from it; wind-cut sastrugi are SHORT, ANGULAR, BROKEN blades
 * elongated along the wind (two jittered grids of ph_sastrugi), each with a crisp gold crest
 * and a long cobalt lee shadow cast toward the camera; a specular glitter field of pixel points
 * lies over the near strip. Three value-noise evals at High: macro drifts, the regional
 * sastrugi field, spindrift. Blades and glitter are hashes (no noise); everything fades by
 * its own screen frequency, so the horizon never shimmers.
 */
export function createSnowMaterial(u, tierIn) {
    const tier = resolveParhelionTier(tierIn);
    const minimal = !tier.post;
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'parhelion-snow';
    material.fog = false;

    material.colorNode = Fn(() => {
        const p = positionWorld.toVar();
        const toP = p.sub(cameraPosition);
        const dist = length(toP).toVar();
        const dir = toP.div(dist).toVar();
        const pixH = dist.mul(u.uPixAng).toVar();
        // Metres per pixel in depth (the ground footprint), for LOD (§5.2 Bluehour graft).
        const fp = pixH.div(max(abs(dir.y), 0.02)).toVar();
        const along = dot(p.xz, vec2(0.94, 0.34)).toVar();
        const across = dot(p.xz, vec2(-0.34, 0.94)).toVar();

        // 1 — macro drifts: low-contrast undulation (±8 %), never colour banding.
        const macro = noise2(vec2(along.mul(0.004), across.mul(0.02))).toVar();
        // Wind-cut snow over the blue ice. Compute the texture footprint before
        // narrowing the sun's reflection, so it stays smooth near the horizon.
        const silt = texture(u.maps.frost, vec2(along.mul(0.011), across.mul(0.053))).r.toVar();
        const powder = minimal ? silt : texture(u.maps.frost, p.xz.mul(0.041)).r;
        const roll = silt.mul(0.58).add(powder.mul(0.42)).sub(0.5).toVar();
        // 2 — regional sastrugi field: wind-scoured patches between smoother drifts.
        const field = tier.snowEvals >= 2
            ? smoothstep(0.28, 0.55, noise2(vec2(along.mul(0.012), across.mul(0.04))))
            : float(0.7);

        // Two jittered blade grids (≈ 26 × 8 m and 10 × 3.5 m, the second at a slightly
        // different wind angle), each LOD'd by its own screen frequency.
        const gA = vec2(along.div(26.0), across.div(8.0));
        const along2 = dot(p.xz, vec2(0.97, 0.24));
        const across2 = dot(p.xz, vec2(-0.24, 0.97));
        const gB = vec2(along2.div(10.0), across2.div(3.5)).add(vec2(0.37, 0.61));
        const faA = fwidth(gA.y);
        const faB = fwidth(gB.y);
        const bladeA = phSastrugi(gA, faA.mul(1.1).add(0.004), 0.0);
        const bladeB = phSastrugi(gB, faB.mul(1.1).add(0.004), 11.0);
        const lodA = float(1.0).sub(smoothstep(0.16, 0.42, faA)).mul(field);
        const lodB = float(1.0).sub(smoothstep(0.16, 0.42, faB)).mul(field);
        const lee = max(bladeA.x.mul(lodA), bladeB.x.mul(lodB)).toVar();
        const stoss = max(bladeA.y.mul(lodA), bladeB.y.mul(lodB));
        const crest = max(bladeA.z.mul(lodA), bladeB.z.mul(lodB));

        const toSun = max(dot(dir, vec3(...S_VEC)), 0.0).toVar();
        const fwd = pow(toSun, 12.0);
        const sunward = pow(toSun, 3.0);

        // Drifts: three oblique swells whose crests run ACROSS the view, so their slopes face the
        // camera (turned from the 9.5° sun: sky-blue shade) or the sun (lit, gold-white). The
        // slopes are analytic; each swell fades by its own screen frequency (k · footprint), so
        // the far field never shimmers and the plain flattens toward the horizon.
        const warp = macro.mul(2.0).add(roll.mul(0.48));
        // Drift height varies across the plain (wind-scoured flats between heavier drifts) and
        // along each crest, so the swells break into segments instead of long stripes.
        const crestRun = sin(dot(p.xz, vec2(0.96, -0.28)).mul(0.035).add(macro.mul(4.0))).mul(0.5).add(0.5);
        const drifty = field.mul(0.8).add(0.35).mul(mix(0.35, 1.25, crestRun));
        const w1 = dot(p.xz, vec2(0.26, 0.966)).mul(0.11).add(warp.mul(2.5));
        const w2 = dot(p.xz, vec2(-0.42, 0.907)).mul(0.19).add(warp.mul(1.5)).add(1.7);
        const w3 = dot(p.xz, vec2(0.09, 0.996)).mul(0.045).add(warp).add(0.6);
        const s1 = cos(w1).mul(float(1.0).sub(smoothstep(0.3, 1.0, fp.mul(0.11)))).mul(1.3 * 0.11).mul(drifty);
        const s2 = cos(w2).mul(float(1.0).sub(smoothstep(0.3, 1.0, fp.mul(0.19)))).mul(0.55 * 0.19).mul(drifty);
        const s3 = cos(w3).mul(float(1.0).sub(smoothstep(0.3, 1.0, fp.mul(0.045)))).mul(2.6 * 0.045);
        const dHdx = s1.mul(0.26).sub(s2.mul(0.42)).add(s3.mul(0.09));
        const dHdz = s1.mul(0.966).add(s2.mul(0.907)).add(s3.mul(0.996)).add(roll.mul(0.32));
        const nS = normalize(vec3(dHdx.negate(), 1.0, dHdz.negate()));
        // Sun on the slope relative to flat snow (1 on the flat, 0 on a camera-facing slope
        // steeper than the sun), cut by the sastrugi lee shadows.
        const sunK = clamp(dot(nS, vec3(...S_VEC)).div(0.16505), 0.0, 1.7).mul(float(1.0).sub(lee.mul(0.9))).toVar();

        // Analytic stone shadow toward the camera (0 noise).
        const t = p.z.add(124.0).div(0.986286);
        const yq = t.mul(0.165047);
        const soft = t.mul(0.009).add(1.45).max(0.1);
        const hw = mix(u.uStoneHW.x, u.uStoneHW.z, clamp(yq.div(u.uStoneHW.w), 0.0, 1.0));
        const acrossShadow = float(1.0).sub(smoothstep(hw.sub(soft), hw.add(soft), abs(p.x)));
        const underTop = float(1.0).sub(smoothstep(u.uStoneHW.w.sub(soft), u.uStoneHW.w.add(soft), yq));
        const inShadow = acrossShadow.mul(underTop).mul(step(-124.0, p.z)).toVar();
        // The far stones' long shadows (one loop over the static row).
        const farShadow = float(0.0).toVar();
        const penumbra = max(pixH, fwidth(p.x).mul(0.58)).toVar();
        Loop(FAR_STONES.length, ({ i }) => {
            farShadow.assign(max(farShadow, phFarShadow(p.xz, u.uFarStones.element(i), penumbra)));
        });
        const sunHere = sunK.mul(float(1.0).sub(inShadow)).mul(float(1.0).sub(farShadow.mul(0.92))).toVar();

        // Rings crossing the plain from the stone's foot (a hard drop, four lines, a perfect
        // clear): a crest of lifted snow with a blue trough behind it. ONE loop over the live rows.
        const ringLight = float(0.0).toVar();
        const ringShade = float(0.0).toVar();
        const ringTint = float(0.0).toVar();
        const rr = length(p.xz.sub(vec2(0.0, RING_Z))).toVar();
        If(u.uGroundCount.greaterThan(0), () => {
            Loop(u.uGroundCount, ({ i }) => {
                const row = u.uGround.element(i);
                const x = rr.sub(row.x).div(row.y).toVar();
                ringLight.addAssign(exp(x.mul(x).mul(-2.5)).mul(row.z));
                const back = x.add(2.0);
                ringShade.addAssign(exp(back.mul(back).mul(-0.5)).mul(row.z));
                ringTint.assign(max(ringTint, row.w));
            });
        });

        // Lit snow: white, warming toward the sun's azimuth; forward-scatter glare near it. Under
        // the late golden sun the whole lit field turns peach-gold, deeper toward the sun.
        const lowSun = phLow(u.uWarmth).toVar();
        const lateLit = mix(linearColor(0xF2C2A2), linearColor(0xFFB078), sunward);
        const dayLit = mix(linearColor(0x91B6E9), linearColor(0xFFEDDE), sunward.mul(0.92));
        const flat = mix(dayLit, lateLit, lowSun.mul(0.88));
        // Lower Sun: as the levels climb, the low light warms and spreads wider from the sun.
        const goldK = pow(toSun, mix(7.0, 3.5, u.uWarmth)).mul(u.uWarmth.mul(0.5).add(0.55));
        const golden = mix(flat, mix(linearColor(0xFFE0AE), linearColor(0xFFC890), u.uWarmth), goldK);
        const lit = golden.mul(macro.mul(0.14).add(0.87)).mul(stoss.mul(0.08).add(1.0)).mul(roll.mul(0.46).add(0.92));
        // Shade: sky-lit blue snow (the stone's shadow is the same snow, not a painted band).
        // Shade is sky-lit: it leans toward violet as the light lowers (Lower Sun).
        const shade = mix(linearColor(0x223869), linearColor(0x678DD3), macro.mul(0.6).add(stoss.mul(0.4)))
            .mul(mix(vec3(1.0), vec3(1.07, 0.94, 1.03), u.uWarmth))
            // … and the late sun's long shadows deepen to cobalt-violet.
            .mul(mix(vec3(1.0), vec3(0.84, 0.76, 0.96), lowSun));
        const snowCol = mix(shade, lit, min(sunHere, 1.0)).add(lit.mul(max(sunHere.sub(1.0), 0.0).mul(0.12)));
        const gold = linearColor(0xFFD39A).mul(crest.mul(fwd.mul(1.6).add(0.9)).mul(min(sunHere, 1.0)));
        const surf = phSoftCap(snowCol.add(gold), 0.85);
        const glaze = smoothstep(0.18, 0.8, macro.sub(roll.mul(0.64))).mul(smoothstep(0.07, 0.24, abs(dir.y)));
        const ice = mix(linearColor(0x102957), linearColor(0x648DC1), sunHere.min(1.0));
        const waterline = mix(surf, ice, glaze.mul(0.7));
        const az = atan(abs(dir.x), dir.z.negate()).sub(DOG_AZ);
        const hound = exp(abs(az.add(roll.mul(0.075))).mul(-21.0));
        const glimmer = hound.mul(smoothstep(0.25, 0.79, silt)).mul(sunHere).mul(1.25);
        const road = mix(vec3(1.0, 0.56, 0.24), vec3(0.39, 0.85, 1.0), u.uNight).mul(glimmer);
        const calmU = phCalmBox(screenUV, u.uCalmUnion, 0.02, u.uAspect);
        let col = mix(waterline, linearColor(0x171D2F), calmU.mul(inShadow));
        // A level's band of gold crossing the plain from the horizon to the eye (a multiply of
        // the snow's own light: white snow cannot get whiter, it can turn gold; gotcha #1733).
        const lg = log(dist.div(u.uSweep.x)).div(u.uSweep.y);
        const band = exp(lg.mul(lg).negate()).mul(u.uSweep.z).toVar();
        col = col.mul(mix(vec3(1.0), vec3(1.14, 0.86, 0.52), band.mul(0.9)))
            .add(linearColor(0xFFC978).mul(band.mul(smoothstep(0.0, 1.2, lg)).mul(0.8)));
        // The rings: their trough takes a little light away, their crest is lifted snow in the sun.
        // (Gold, not white: on sunlit snow a white line is the snow. The trough alone would be
        // one more drift shadow among the plain's own.)
        const drop = max(u.uChime.z, u.uChime.w);
        const shock = mix(linearColor(0xFFD08A), vec3(0.12, 0.81, 1.65), drop);
        const crestCol = mix(shock, phSpectral(fract(rr.mul(0.004))), ringTint);
        col = col.mul(float(1.0).sub(min(ringShade, 1.0).mul(0.4))).add(crestCol.mul(min(ringLight, 1.5).mul(1.9)));

        // 3 — blowing snow: long thin streamers running with the wind, lifted off the surface, so
        //     they catch the low sun even over the shaded drift troughs (gold-white toward the sun,
        //     faint white away from it); only the Vigil Stone's own shadow puts them out.
        if (tier.snowEvals >= 2) {
            const wisp = noise2(vec2(along.mul(0.02).sub(u.uDriftPhase), across.mul(0.22).add(macro.mul(1.5))));
            // The air's ground blizzard (uAir.z): more of the plain is streaming, and harder.
            const blow = u.uAir.z;
            const streamer = min(smoothstep(float(0.53).sub(blow.mul(0.03)), 0.9, wisp).mul(blow), 2.0)
                .mul(smoothstep(950.0, 140.0, dist));
            const backlit = pow(toSun, 8.0).mul(0.7).add(0.15);
            const blowCol = mix(linearColor(0xE2EAF8), linearColor(0xFFE6C2), pow(toSun, 6.0));
            col = col.add(blowCol.mul(streamer.mul(backlit).mul(float(1.0).sub(inShadow.mul(0.85)))));
        }

        // Aerial perspective into the horizon air — the ice fog over the shared haze, exactly the
        // dome's colour just under the horizon, so the seam never shows; a darker foreground strip.
        const sw = pow(toSun, 4.0);
        const air = phFogFar(phHaze(dir, sw, u.uWarmth), sw, u.uWarmth);
        // The air's ice fog and ground blizzard (uAir.y) bring the horizon's air nearer.
        const airNear = float(1.0).sub(u.uAir.y.mul(0.62));
        const airK = smoothstep(airNear.mul(450.0), airNear.mul(2600.0), dist).mul(0.9).add(smoothstep(2600.0, 5000.0, dist).mul(0.1));
        col = mix(col, air, airK);
        col = col.mul(mix(0.76, 1.0, smoothstep(110.0, 460.0, dist)));
        col = phNight(col, u.uNight).add(road.mul(float(1.0).sub(calmU)).mul(float(1.0).sub(airK)));
        // Light that adds on the snow (glitter, the lower halo) is silver under the moon.
        const silver = mix(vec3(1.0), vec3(...MOON_SILVER), u.uNight);

        if (!minimal) {
            // Specular glitter: one 0.9 m cell in ~70 holds a pixel-point ice plate.
            const cell = floor(p.xz.div(0.9));
            const g = hash21(cell);
            const local = p.xz.sub(cell.add(0.5).mul(0.9));
            const px = vec2(local.x.div(pixH), local.y.div(fp));
            const spot = float(1.0).sub(smoothstep(0.35, 1.1, length(px)));
            const twPhase = u.uDustClock.mul(g.mul(5.0).add(2.0)).add(g.mul(40.0));
            const tw = pow(sin(twPhase).mul(0.5).add(0.5), 6.0).mul(0.75).add(0.25);
            const near = float(1.0).sub(smoothstep(0.8, 3.0, fp));
            const visible = smoothstep(0.3, 0.8, sunHere).mul(float(1.0).sub(calmU));
            // A ring's crest and a level's band set the plain glittering as they pass.
            const stirred = min(ringLight, 1.5).mul(3.0).add(band.mul(2.0)).add(1.0);
            const glit = step(0.986, g).mul(spot).mul(tw.mul(near)).mul(visible)
                .mul(stirred);
            const aRing = acos(clamp(dot(dir, vec3(...S_VEC)), -1.0, 1.0)).sub(R22S).toVar();
            // The lower halo in the diamond dust over the snow: crystals glint along the 22° ring
            // below the horizon, red inside → white → ice-blue outside, closing the circle round
            // the stone. Its glints live on a grid in the RESTING eye's projected coordinates
            // (x / −z, eye height / −z), ≈ 3 buffer pixels a cell at any range yet fixed to the
            // ground, so they neither shimmer far out nor swim as the camera breathes.
            const gz = max(p.z.negate(), 1.0);
            const gq = vec2(p.x.div(gz), float(25.0).div(gz)).div(u.uPixAng.mul(3.0));
            const gc = floor(gq);
            const gh = hash21(gc.add(91.7));
            const gOff = vec2(hash21(gc.add(13.1)), hash21(gc.add(47.3))).mul(0.6).add(0.2);
            const gSpot = float(1.0).sub(smoothstep(0.25, 0.9, length(fract(gq).sub(gOff).mul(3.0))));
            const ringBand = exp(aRing.mul(aRing).div(0.00019).negate());
            const gTw = pow(sin(u.uDustClock.mul(gh.mul(4.0).add(1.5)).add(gh.mul(30.0))).mul(0.5).add(0.5), 4.0);
            const ringGlit = step(float(1.0).sub(ringBand.mul(0.55)), gh).mul(gSpot).mul(gTw.mul(0.8).add(0.2))
                .mul(ringBand)
                .mul(float(1.0).sub(calmU))
                .mul(smoothstep(0.1, 0.6, sunHere).mul(0.7).add(0.3));
            const ringCol = mix(
                mix(linearColor(0xFF7A55), linearColor(0xFFF4DC), smoothstep(-0.008, 0.0, aRing)),
                linearColor(0xA8CCF4),
                smoothstep(0.004, 0.012, aRing),
            );
            const dustBow = ringBand.mul(silt.mul(silt)).mul(float(1.0).sub(calmU));
            col = col.add(ringCol.mul(silver).mul(ringGlit.mul(3.2).add(dustBow.mul(0.48))));
            // Below-horizon ring flash (reactions; 0 at rest): the prism arc through the glitter.
            const prism = u.uPrism.mul(exp(aRing.mul(aRing).div(0.0004).negate()));
            // Two-stop prism (red inside → ice-blue outside): the full ramp is not worth its bytes here.
            const prismT = clamp(aRing.add(0.01).div(0.03), 0.0, 1.0);
            const prismCol = mix(linearColor(0xFF6A4A), linearColor(0x9CC7F0), prismT).mul(prism.mul(3.0));
            col = col.add(linearColor(0xFFF3D6).mul(sunward.mul(0.8).add(1.6)).add(prismCol).mul(silver)
                .mul(glit));
        } else {
            col = phTone(col).mul(float(1.0).sub(u.uUnionDim.mul(calmU)));
        }
        return col;
    })();

    return material;
}
