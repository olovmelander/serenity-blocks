/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Odyssey diegetic PATH ribbon — TSL/WebGPU materials + geometry.
 *
 * The ribbon is TWO draws on one Catmull-Rom curve:
 *
 *   - the BODY: an opaque, unlit MeshBasic tube that carries each world's own ribbon — a
 *     half-Lambert-lit surface (per-chapter sun, no lit-material light-set dependency) plus
 *     an emissive surface character in world units, a hot centre line, the lit frontier and
 *     its spark, and
 *   - the HAZE: an additive back-face shell around it — the world's air around the ribbon
 *     (heat, mist, vapour, nebula), not a neon halo.
 *
 * ── ONE RECIPE PER WORLD, CROSSFADED IN ARC LENGTH (2026-10 seamless pass) ─────────────
 * Every chapter's ribbon is the SAME material driven by a row of recipe parameters
 * (ODYSSEY_RIBBON_RECIPES): albedo, emissive, sun direction/colour, fill, feature weights
 * (molten cracks / caustics / drifting grains / streaks / data packets), flow, haze, width.
 * The rows live in uniform arrays; the vertex shader computes a CHAPTER COORDINATE along the
 * arc that ramps smoothly from one row to the next over a window around each boundary (the
 * chapter's own seam width, i.e. the same window the environments crossfade over), and the
 * fragment mixes the two neighbouring rows. So nothing about the ribbon steps at a seam: the
 * old ribbon hard-switched its style at boundary - 0.006 and crossfaded colour over 0.012.
 *
 * ── CENTRE-LINE GEOMETRY ───────────────────────────────────────────────────────────────
 * Both tubes are built from CENTRE-LINE geometry (rings ON the spline, radial direction in
 * `normal`); the radius is applied in the vertex shader so the rail collapses near the lens,
 * holds a pixel floor far away, never exceeds a screen-fraction ceiling and tapers at both
 * ends. See ribbonRadius().
 *
 * ── ARC-LENGTH PATTERNS ────────────────────────────────────────────────────────────────
 * `uv.x` is the arc parameter (0..1 over the whole 2533-u journey). Every feature runs on
 * `s = uv.x * uArc` — world units — sized to 2-8 u, and fades to its mean with distance.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    clamp,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    fwidth,
    length,
    max,
    min,
    mix,
    mod,
    modelWorldMatrix,
    normalLocal,
    normalView,
    normalWorld,
    normalize,
    positionLocal,
    positionView,
    positionWorld,
    pow,
    sqrt,
    screenSize,
    sin,
    smoothstep,
    step,
    uniform,
    uniformArray,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { hash21 } from './chapter-environments/shared/odyssey-tsl-noise.js';
import {
    DEFAULT_ODYSSEY_TRANSITION,
    ODYSSEY_CHAPTER_PROFILES,
    ODYSSEY_WORLD_SUN,
} from './chapter-environments/shared/chapter-profile.js';
import { ODYSSEY_SEA_LEVEL } from './world/odyssey-world-height.js';
import { ODYSSEY_PATH_HORIZON, PATH_HORIZON_OPEN } from './odyssey-path-horizon.js';

const CHAPTER_COUNT = 8;

/**
 * The ribbon's shared cross-section + emission spec.
 *
 *  - outerRadius is the BODY radius before the per-chapter width; the live renderer passes
 *    ODYSSEY_PATH_DATA.radius (0.4). glowScale is the HAZE radius / body radius.
 *  - 1536 lengthwise rings (~1.65 u apart; 256 drew elbows at every tight turn), 8 around.
 *  - minPixels / maxScreenRadius: the body's on-screen floor (px diameter) and ceiling
 *    (radius as a fraction of screen height — a rail, never a pole).
 *  - near fades are world units from the camera; endTaper is world units at each path end.
 *  - minSeamWindow: the narrowest arc window (in p) a recipe crossfade may use.
 */
export const ODYSSEY_PATH_CROSS_SECTION = Object.freeze({
    outerRadius: 0.4,
    glowScale: 2.0,
    radialSegments: 8,
    glowRadialSegments: 6,
    tubularSegments: 1536,
    glowTubularSegments: 768,
    minPixels: 1.2,
    maxScreenRadius: 0.028,
    nearFadeStart: 1.5,
    nearFadeEnd: 6.0,
    glowNearFadeStart: 2.5,
    glowNearFadeEnd: 9.0,
    endTaper: 4.0,
    // NEAR-EYE THINNING (2026-10-20, Act II). A recipe's `nearThin` (0..1) narrows the body
    // inside `nearThinFar` world units of the lens, down to (1 - nearThin) of its width where the
    // collapse above takes over. The follow camera rides 30-42 u behind its rail point, so the
    // stretch of rail just ahead of the eye sat at the 2.8 %-of-screen ceiling: a 40 px white pipe
    // across the ch4/ch5 frames. Far rail (the way ahead) is untouched.
    nearThinFar: 110.0,
    emission: 1.0,
    minSeamWindow: 0.012,
    // widthScale compression: chapter widthScale s -> 1 + (s-1)*widthScaleBlend.
    widthScaleBlend: 0.35,
});

/**
 * THE RAIL PASSES BEHIND THE ORBS' WORLDS. The nodes are threaded on the rail, and the follow
 * camera looks down it, so the rail's last reach before every orb runs toward the eye and is
 * drawn across the orb's world window (since 2026-10-23 the orb shows its world as a picture).
 * The board hands the ribbon the nearest few windows each frame (centre + glass radius, world);
 * where the ribbon lies in front of one, inside its silhouette and within
 * ODYSSEY_PATH_ORB_OCCLUSION.reach glass radii of it, it is not drawn: the string goes behind
 * the bead. Rail nearer the eye than that stays in front, as it is.
 */
export const ODYSSEY_PATH_ORB_OCCLUDERS = 6;
export const ODYSSEY_PATH_ORB_OCCLUSION = Object.freeze({
    // The cut, in glass radii from the orb's centre across the view ray (the window is 0.92 of
    // the glass, set toward the eye, so it covers ~0.95 of it on screen).
    edge: 0.97,
    // The haze fades over this band instead of cutting (it is soft light, not a surface).
    hazeInner: 0.85,
    hazeOuter: 1.05,
    // In front of the orb's centre, glass radii: hidden to `near`, back by `reach`.
    near: 8.0,
    reach: 12.0,
});

/**
 * Compress a per-chapter `path.widthScale` toward 1.0 (a gentle nudge on the base radius).
 * @param {number} [widthScale]
 * @returns {number} multiplier near 1.0
 */
export function gentleWidthScale(widthScale = 1) {
    const s = Number.isFinite(widthScale) ? widthScale : 1;
    return 1 + (s - 1) * ODYSSEY_PATH_CROSS_SECTION.widthScaleBlend;
}

/**
 * ONE ribbon recipe per world. Colours are sRGB hex (authored for the display-space grade).
 * Sun direction/colour/intensity and the fill come from each chapter profile's atmosphere —
 * except Act II's surface chapters (3-5), which take ODYSSEY_WORLD_SUN, the sun the One
 * World terrain is actually shaded by, so the ribbon is lit from the same side as the land
 * it lies on. `lit` is how much of the albedo the sun shapes (0 = flat), `core` the hot
 * centre line, the feature weights pick the surface character, `speed` is u/s of flow.
 */
export const ODYSSEY_RIBBON_RECIPES = Object.freeze([
    // 1 — Earth Core: basalt crust, molten cracks, magma pushes travelling to the frontier.
    Object.freeze({
        base: 0x2b1d18,
        lit: 0.85,
        emis: 0xff6a1c,
        gain: 1.0,
        core: 0.25,
        sunGain: 1.4,
        crack: 1.0,
        caustic: 0.0,
        grain: 0.18,
        streak: 0.0,
        packet: 0.0,
        pulse: 0.9,
        scale: 1.0,
        speed: 3.0,
        haze: 0xff5a18,
        hazeAmt: 0.10,
        accent: 0xffb347,
    }),
    // 2 — Deep Ocean: lit from the surface far above, caustic shimmer, drifting plankton.
    Object.freeze({
        base: 0x0f4d62,
        lit: 0.9,
        emis: 0x45dcff,
        gain: 0.8,
        core: 0.2,
        sunGain: 1.0,
        crack: 0.0,
        caustic: 1.0,
        grain: 0.8,
        streak: 0.0,
        packet: 0.0,
        pulse: 0.5,
        scale: 1.0,
        speed: 2.0,
        haze: 0x37d6ff,
        hazeAmt: 0.07,
        accent: 0xb8f4ff,
        nearThin: 0.62,
    }),
    // 3 — Surface World: a sunlit golden thread, silk fibres, floating pollen.
    Object.freeze({
        base: 0x8f7535,
        lit: 1.0,
        emis: 0xffd27a,
        gain: 0.32,
        core: 0.16,
        sunGain: 0.85,
        worldSun: true,
        crack: 0.0,
        caustic: 0.0,
        grain: 0.9,
        streak: 0.35,
        packet: 0.0,
        pulse: 0.45,
        scale: 1.0,
        speed: 1.5,
        haze: 0xffe6a8,
        hazeAmt: 0.05,
        accent: 0xfff0c0,
        nearThin: 0.55,
    }),
    // 4 — Mountains: frosted stone with glinting ice veins.
    Object.freeze({
        base: 0x8b97a6,
        lit: 1.0,
        emis: 0xdaf1ff,
        gain: 0.65,
        core: 0.18,
        sunGain: 1.0,
        worldSun: true,
        crack: 0.8,
        caustic: 0.0,
        grain: 0.6,
        streak: 0.0,
        packet: 0.0,
        pulse: 0.4,
        scale: 1.35,
        speed: 1.0,
        haze: 0xe8f4ff,
        hazeAmt: 0.05,
        accent: 0xffffff,
        nearThin: 0.72,
    }),
    // 5 — Sky & Drift: a white contrail, warm on the sun side, cool on the sky side.
    Object.freeze({
        base: 0xeef2f8,
        lit: 1.0,
        emis: 0xffffff,
        gain: 0.22,
        core: 0.1,
        sunGain: 1.0,
        worldSun: true,
        crack: 0.0,
        caustic: 0.0,
        grain: 0.1,
        streak: 0.8,
        packet: 0.0,
        pulse: 0.3,
        scale: 1.0,
        speed: 3.0,
        haze: 0xffffff,
        hazeAmt: 0.09,
        accent: 0xffffff,
        fill: 0xb4d2ff,
        nearThin: 0.78,
    }),
    // 6 — Space: a luminous stream of stardust flowing toward the black hole. (2026-10-03: it
    // was a near-dark navy tube — base 0x0d1128, core 0.15; the path has to read as a current of
    // light in the dark, warming toward chapter 7's amber.)
    Object.freeze({
        base: 0x1a2148,
        lit: 0.6,
        emis: 0xe4dcff,
        gain: 1.0,
        core: 0.34,
        sunGain: 1.0,
        crack: 0.0,
        caustic: 0.0,
        grain: 1.0,
        streak: 0.25,
        packet: 0.0,
        pulse: 0.35,
        scale: 1.0,
        speed: 2.5,
        nearThin: 0.62,
        haze: 0x9c8cff,
        hazeAmt: 0.10,
        accent: 0xffc88a,
    }),
    // 7 — Black Hole: slender nearThin thread of light (P2-E) — accretion amber on the plunge,
    // subtly tinted toward each Fold room's signature palette inside the nine dimensions.
    Object.freeze({
        base: 0x1c0b12,
        lit: 0.5,
        emis: 0xffb45a,
        gain: 0.92,
        core: 0.28,
        sunGain: 1.0,
        crack: 0.0,
        caustic: 0.0,
        grain: 0.2,
        streak: 1.0,
        packet: 0.0,
        pulse: 0.45,
        scale: 1.0,
        speed: 6.0,
        haze: 0xffa04a,
        hazeAmt: 0.065,
        accent: 0xd0489a,
        nearThin: 0.62,
    }),
    // 8 — Urban Encore: the only true neon — a segmented light-rail carrying data packets.
    Object.freeze({
        base: 0x0a0a1a,
        lit: 0.3,
        emis: 0x18d8ea,
        gain: 1.0,
        core: 0.9,
        sunGain: 0.6,
        crack: 0.0,
        caustic: 0.0,
        grain: 0.0,
        streak: 0.0,
        packet: 1.0,
        pulse: 0.4,
        scale: 1.0,
        speed: 4.0,
        haze: 0x18d8ea,
        hazeAmt: 0.14,
        accent: 0xff4fc0,
    }),
]);

const _scratchColor = new THREE.Color();
function colorVec(hex, gain = 1) {
    _scratchColor.set(hex);
    return new THREE.Vector4(_scratchColor.r * gain, _scratchColor.g * gain, _scratchColor.b * gain, 0);
}

/**
 * Pack the eight recipes into the uniform-array rows the materials read. Pure JS.
 * @returns {Record<string, THREE.Vector4[]>}
 */
export function buildRibbonRecipeRows() {
    const rows = {
        base: [], emis: [], sun: [], sunCol: [], featA: [], featB: [], haze: [], fill: [], accent: [],
    };
    for (let i = 0; i < CHAPTER_COUNT; i += 1) {
        const r = ODYSSEY_RIBBON_RECIPES[i];
        const profile = ODYSSEY_CHAPTER_PROFILES[i] || ODYSSEY_CHAPTER_PROFILES[0];
        const atmo = profile.atmosphere || {};
        const dir = new THREE.Vector3(...(r.worldSun ? ODYSSEY_WORLD_SUN : (atmo.lightDir || [0, 1, 0])))
            .normalize();
        const base = colorVec(r.base); base.w = r.lit;
        const emis = colorVec(r.emis); emis.w = r.gain;
        const sun = new THREE.Vector4(dir.x, dir.y, dir.z, atmo.ambientIntensity ?? 0.4);
        const sunCol = colorVec(atmo.lightColor ?? 0xffffff, (atmo.lightIntensity ?? 1) * r.sunGain);
        sunCol.w = r.core;
        const width = Number.isFinite(profile.path?.widthScale) ? profile.path.widthScale : 1;
        rows.base.push(base);
        rows.emis.push(emis);
        rows.sun.push(sun);
        rows.sunCol.push(sunCol);
        rows.featA.push(new THREE.Vector4(r.crack, r.caustic, r.grain, r.streak));
        rows.featB.push(new THREE.Vector4(r.packet, r.pulse, r.scale, r.speed));
        const haze = colorVec(r.haze); haze.w = r.hazeAmt;
        const fill = colorVec(r.fill ?? atmo.ambientLight ?? 0x404040);
        // fill.w was a spare lane: the near-eye thinning (see ODYSSEY_PATH_CROSS_SECTION).
        fill.w = Number.isFinite(r.nearThin) ? r.nearThin : 0;
        const accent = colorVec(r.accent); accent.w = width;
        rows.haze.push(haze);
        rows.fill.push(fill);
        rows.accent.push(accent);
    }
    return rows;
}

/**
 * Seam window (in p) for each of the 7 interior boundaries: the source chapter's transition
 * seamWidth — the same half-width the environments crossfade over (±seamWidth).
 * @returns {number[]} length 7
 */
function seamWindows() {
    const out = [];
    for (let k = 0; k < CHAPTER_COUNT - 1; k += 1) {
        const t = ODYSSEY_CHAPTER_PROFILES[k]?.transition || {};
        const w = Number.isFinite(t.seamWidth) ? t.seamWidth : DEFAULT_ODYSSEY_TRANSITION.seamWidth;
        out.push(Math.max(ODYSSEY_PATH_CROSS_SECTION.minSeamWindow, w));
    }
    return out;
}

/**
 * Build the per-chapter uniform set shared by the body + haze materials.
 * @param {number[]} [chapterPositions] 8 chapter starts (+ trailing 1.0)
 * @param {object} [opts]
 * @param {number} [opts.arcLength] total arc length of the curve, world units
 */
export function createPathChapterUniforms(chapterPositions = [], opts = {}) {
    const bounds = chapterPositions.filter((p) => Number.isFinite(p));
    while (bounds.length < 9) bounds.push(1);
    if (bounds[bounds.length - 1] < 1) bounds.push(1);
    const rows = buildRibbonRecipeRows();
    const recipe = {};
    Object.keys(rows).forEach((key) => { recipe[key] = uniformArray(rows[key], 'vec4'); });
    // uniform() must wrap a plain JS value (number / THREE.Color), NOT a TSL node.
    return {
        uBounds: bounds.slice(0, 9).map((b) => uniform(b)),
        uSeamW: seamWindows().map((w) => uniform(w)),
        recipe,
        // World units along the whole curve: uv.x * uArc = distance along the path.
        uArc: uniform(Number.isFinite(opts.arcLength) && opts.arcLength > 0 ? opts.arcLength : 2532.7),
        // Path position of the "current" node — the frontier spark. < 0 → follow uProgress.
        uFocus: uniform(-1),
        uFlow: uniform(0),
        uHead: uniform(0),
        uBeat: uniform(0),
        // THE HORIZON (odyssey-path-horizon.js): the rail is not drawn past this path position
        // (its radius collapses over ODYSSEY_PATH_HORIZON.soft before it). 2 = nothing hidden.
        uHorizon: uniform(PATH_HORIZON_OPEN),
        // The orbs the rail passes behind (ODYSSEY_PATH_ORB_OCCLUSION): xyz centre, w glass
        // radius (world); w = 0 is an empty slot.
        uOrbs: uniformArray(
            Array.from({ length: ODYSSEY_PATH_ORB_OCCLUDERS }, () => new THREE.Vector4(0, 0, 0, 0)),
            'vec4',
        ),
        // THE RIPPLE (OdysseyPathRenderer.playRipple): a run of light along the rail from a
        // finished orb to the next one. x: where its head is (world units along the path),
        // y: its width (world units), z: its strength (0 = none), w: the way it runs (+1 / -1).
        uRipple: uniform(new THREE.Vector4(0, 1, 0, 1)),
    };
}

/**
 * The ripple at arc distance `s` (0..~1.3): a bright head and the wake it leaves on the side
 * it came from. The trailing waves meet the head with no hard step.
 */
function railRipple(s, uRipple, lit) {
    // Positive on the part already crossed. A bright leading edge
    // separates from a softer echo and tapers back to the lit ribbon.
    const d = uRipple.x.sub(s).mul(uRipple.w).div(uRipple.y);
    const head = exp(d.mul(d).mul(-2.2)).mul(1.32);
    const tail = max(d, 0.0);
    const echo = smoothstep(0.48, 1.65, tail).mul(exp(tail.mul(-0.31))).mul(0.87);
    // Keep both the body and its halo on the earned side of the glass.
    return head.add(echo).mul(uRipple.z).mul(lit);
}

/**
 * How much of the rail shows at this fragment (1) or lies in front of a listed orb's world
 * window (0): the view ray to the fragment passes within `inner..outer` glass radii of the
 * orb's centre, and the fragment sits in front of the orb, nearer it than the reach.
 * Fragment stage. See ODYSSEY_PATH_ORB_OCCLUSION.
 */
function orbOcclusion(chapter, inner, outer) {
    const O = ODYSSEY_PATH_ORB_OCCLUSION;
    const toFragment = positionWorld.sub(cameraPosition);
    const distance = length(toFragment);
    const ray = toFragment.div(max(distance, 1e-4));
    let shown = float(1.0);
    for (let k = 0; k < ODYSSEY_PATH_ORB_OCCLUDERS; k += 1) {
        const orb = chapter.uOrbs.element(k);
        const radius = max(orb.w, 1e-4);
        const toOrb = orb.xyz.sub(cameraPosition);
        const along = dot(toOrb, ray);
        const miss = length(toOrb.sub(ray.mul(along))).div(radius);
        const ahead = along.sub(distance).div(radius);
        const covered = smoothstep(outer, inner, miss)
            .mul(step(0.0, ahead))
            .mul(smoothstep(O.reach, O.near, ahead))
            .mul(step(1e-3, orb.w));
        shown = shown.mul(float(1.0).sub(covered));
    }
    return shown;
}

// ── Chapter coordinate + recipe lookup ───────────────────────────────────────────

/**
 * Chapter coordinate along the arc: an integer (0..7) inside a chapter, ramping smoothly
 * to the next integer over [b - w, b + w] around each boundary. Vertex stage.
 */
function chapterCoordinate(chapter, x) {
    const { uBounds, uSeamW } = chapter;
    let c = float(0.0);
    for (let k = 0; k < CHAPTER_COUNT - 1; k += 1) {
        const b = uBounds[k + 1];
        const w = uSeamW[k];
        c = c.add(smoothstep(b.sub(w), b.add(w), x));
    }
    return c;
}

/** Mix the two neighbouring recipe rows at chapter coordinate c. */
function recipeAt(chapter, c) {
    const lo = clamp(floor(c), 0.0, CHAPTER_COUNT - 1);
    const f = clamp(c.sub(lo), 0.0, 1.0);
    const i0 = lo.toInt();
    const i1 = min(lo.add(1.0), CHAPTER_COUNT - 1).toInt();
    const row = (arr) => mix(arr.element(i0), arr.element(i1), f);
    const r = chapter.recipe;
    return {
        base: row(r.base),
        emis: row(r.emis),
        sun: row(r.sun),
        sunCol: row(r.sunCol),
        featA: row(r.featA),
        featB: row(r.featB),
        haze: row(r.haze),
        fill: row(r.fill),
        accent: row(r.accent),
    };
}

// ── Seamless value noise around the tube ─────────────────────────────────────────

/**
 * 2D value noise whose lattice WRAPS in y with an integer period, so a pattern laid on
 * (s, uv.y * period) is seamless around the tube.
 */
const noise2Wrap = /* @__PURE__ */ Fn(([pIn, period]) => {
    const i = floor(pIn).toVar();
    const f = fract(pIn).toVar();
    const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)));
    const y0 = mod(i.y, period);
    const y1 = mod(i.y.add(1.0), period);
    const a = hash21(vec2(i.x, y0));
    const b = hash21(vec2(i.x.add(1.0), y0));
    const c = hash21(vec2(i.x, y1));
    const d = hash21(vec2(i.x.add(1.0), y1));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}).setLayout({
    name: 'odp_noise2wrap',
    type: 'float',
    inputs: [{ name: 'pIn', type: 'vec2' }, { name: 'period', type: 'float' }],
});

// ── Geometry ─────────────────────────────────────────────────────────────────────

/**
 * A short CatmullRom curve so the builders construct standalone (pilot page, graph test).
 */
function defaultPathCurve() {
    return new THREE.CatmullRomCurve3([
        new THREE.Vector3(-20, -10, 0),
        new THREE.Vector3(-6, -2, 4),
        new THREE.Vector3(6, 4, -4),
        new THREE.Vector3(20, 12, 0),
    ]);
}

/**
 * Seconds for a glint to reach this ring at the recipes' local speeds.
 * Integrate reciprocal speed along the curve once when building the tube.
 * At a seam the integral of a smoothstep over 2w is w(2x³ − x⁴).
 * Multiplying elapsed time by a varying speed instead scrunches the
 * moving texture into a finer comb at each boundary the longer we play.
 * @param {number} t normalised arc length
 * @param {object} chapter shared recipe uniforms
 */
export function ribbonTravelTimeAt(t, chapter) {
    let inverse = 1 / ODYSSEY_RIBBON_RECIPES[0].speed;
    let elapsed = t * inverse;
    for (let k = 1; k < CHAPTER_COUNT; k += 1) {
        const d = t - chapter.uBounds[k].value;
        const w = chapter.uSeamW[k - 1].value;
        const x = Math.max(0, Math.min(1, (d + w) / (2 * w)));
        const integral = Math.max(0, d - w) + (w * x * x * x * (2 - x));
        const next = 1 / ODYSSEY_RIBBON_RECIPES[k].speed;
        elapsed += integral * (next - inverse);
        inverse = next;
    }
    return elapsed * chapter.uArc.value;
}

/**
 * CENTRE-LINE tube geometry: each ring's vertices sit on the curve at arc parameter
 * t = i/segments (uv.x), with the unit radial direction in `normal` and uv.y = 0..1 around.
 * The materials apply the radius in their positionNode. Indexed exactly like a TubeGeometry
 * so the winding faces outward once inflated.
 * @param {THREE.Curve} curve arc-length parameterised curve
 * @param {number} tubularSegments
 * @param {number} radialSegments
 * @param {boolean} [withTangent] The body needs a transverse coordinate. The haze does not.
 * @param {object} [chapter] optional, for the travel time in the fourth tangent component
 * @returns {THREE.BufferGeometry}
 */
export function createPathCentreLineGeometry(curve, tubularSegments = 256, radialSegments = 8, withTangent = true, chapter = null) {
    const evenSegments = Math.max(2, Math.floor(tubularSegments));
    // The fold's longer rail inside the black hole gets more rings, so they are as far apart in
    // the world there as anywhere (odyssey-path-stretch.js railSamplePlan); elsewhere the same.
    const plan = typeof curve.railSamplePlan === 'function' ? curve.railSamplePlan(evenSegments) : null;
    const segments = plan ? plan.us.length - 1 : evenSegments;
    const sides = Math.max(3, Math.floor(radialSegments));
    const vertexCount = (segments + 1) * (sides + 1);
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const stride = chapter ? 4 : 3;
    const tangents = withTangent ? new Float32Array(vertexCount * stride) : null;
    const uvs = new Float32Array(vertexCount * 2);
    const indices = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(segments * sides * 6);
    const frames = plan ?? curve.computeFrenetFrames(segments, false);
    const point = new THREE.Vector3();
    const radial = new THREE.Vector3();

    for (let i = 0; i <= segments; i += 1) {
        const t = plan ? plan.us[i] : i / segments;
        curve.getPointAt(t, point);
        const travel = chapter && withTangent ? ribbonTravelTimeAt(t, chapter) : 0;
        for (let j = 0; j <= sides; j += 1) {
            const v = j / sides;
            const angle = v * Math.PI * 2;
            radial.copy(frames.normals[i]).multiplyScalar(Math.cos(angle));
            radial.addScaledVector(frames.binormals[i], Math.sin(angle)).normalize();
            const vertexIndex = i * (sides + 1) + j;
            const p3 = vertexIndex * 3;
            positions[p3] = point.x;
            positions[p3 + 1] = point.y;
            positions[p3 + 2] = point.z;
            normals[p3] = radial.x;
            normals[p3 + 1] = radial.y;
            normals[p3 + 2] = radial.z;
            if (tangents) {
                frames.tangents[i].toArray(tangents, vertexIndex * stride);
                if (chapter) tangents[(vertexIndex * stride) + 3] = travel;
            }
            uvs[vertexIndex * 2] = t;
            uvs[vertexIndex * 2 + 1] = v;
        }
    }

    let k = 0;
    for (let i = 0; i < segments; i += 1) {
        for (let j = 0; j < sides; j += 1) {
            const a = i * (sides + 1) + j;
            const b = (i + 1) * (sides + 1) + j;
            const c = (i + 1) * (sides + 1) + j + 1;
            const d = i * (sides + 1) + j + 1;
            indices[k] = a; indices[k + 1] = b; indices[k + 2] = d;
            indices[k + 3] = b; indices[k + 4] = c; indices[k + 5] = d;
            k += 6;
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    if (tangents) geometry.setAttribute('railTangent', new THREE.BufferAttribute(tangents, stride));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    // The inflated tube is at most a couple of units wider than the centre line.
    if (geometry.boundingSphere) geometry.boundingSphere.radius += 4;
    return geometry;
}

// ── Shared vertex-stage radius ───────────────────────────────────────────────────

/**
 * World-space radius for a centre-line vertex: base * chapter width, held between a
 * `minPixels` floor and a `maxScreen` ceiling (fraction of screen height), collapsed near
 * the lens, tapered at both path ends.
 * MUST be called inside a positionNode (positionLocal = the centre-line point there).
 */
function ribbonRadius({
    baseRadius, width, arc, minPixels, maxScreen, nearStart, nearEnd, taper, thin = null, horizon = null,
}) {
    const centreWorld = modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz;
    const dCam = length(centreWorld.sub(cameraPosition));
    // The screen spans 2 d tan(fov/2) = 2 d / P11 world units vertically at distance d.
    const p11 = cameraProjectionMatrix.element(1).y;
    const screenSpan = dCam.mul(2.0).div(p11);
    const pixelRadius = screenSpan.mul(minPixels).mul(0.5).div(max(screenSize.y, 1.0));
    const maxRadius = screenSpan.mul(maxScreen);
    // Near-eye thinning (Act II recipes; 0 elsewhere): narrower close to the lens only, both
    // the world width and the screen ceiling, so the pixel floor still keeps it readable.
    // The screen CEILING thins harder than the world width: the follow camera can pass 6-12 u from
    // the rail behind its orb (the ch4 wall), where even a 0.1 u tube is a 12 px pipe; there the
    // ceiling falls to ~10 % (a 3-4 px thread) while the far rail keeps its full ceiling.
    const nearRamp = smoothstep(nearEnd, float(ODYSSEY_PATH_CROSS_SECTION.nearThinFar), dCam);
    const nearK = thin ? float(1.0).sub(thin.mul(float(1.0).sub(nearRamp))) : float(1.0);
    const ceilK = thin ? clamp(float(1.0).sub(thin.mul(float(1.0).sub(nearRamp)).mul(1.15)), 0.1, 1.0) : float(1.0);
    const r = min(max(baseRadius.mul(width).mul(nearK), pixelRadius), max(maxRadius.mul(ceilK), pixelRadius));
    // Squared so the last few units before the lens collapse to nothing rather than
    // streaking across the frame as a thinning wedge (7->8 capture at p 0.9649).
    const near = smoothstep(nearStart, nearEnd, dCam);
    const s = uv().x.mul(arc);
    const ends = smoothstep(0.0, taper, s).mul(smoothstep(0.0, taper, arc.sub(s)));
    // Past the horizon the rail is not drawn. It starts to taper where the nodes beyond it start
    // to scale out (odysseyPathHorizonWeight) but ends within `railSoft`, inside the glass of the
    // last node it reaches: held at the mouth, the inflow (createPathInflowTSL) carries it on from
    // that orb into the hole, and a 15 u taper the other way read as a stub of rail going nowhere.
    const taperFrom = horizon ? horizon.sub(ODYSSEY_PATH_HORIZON.soft) : null;
    const beyond = horizon
        ? float(1.0).sub(smoothstep(taperFrom, taperFrom.add(ODYSSEY_PATH_HORIZON.railSoft), uv().x))
        : float(1.0);
    return r.mul(near).mul(near).mul(ends).mul(beyond);
}

/**
 * CHAPTER THRESHOLDS — folded into the ribbon (they were 8 lit torus rings, each sitting
 * around the first orb of its chapter: every chapter starts ON a level node). Two collars
 * stand proud of the rail at ±COLLAR_OFFSET u either side of each interior boundary — just
 * outside the threshold node's glass at its largest act scale — so the gate frames the node
 * instead of hiding behind it. Returns 0..1 (sum over the 7 boundaries; they never overlap).
 */
const COLLAR_OFFSET = 3.6;
// Crisp light band (fragment) vs. the bulge's wider kernel (vertex): rings are ~1.65 u apart,
// so a bulge as narrow as the band would alias between them.
const COLLAR_HALF_WIDTH = 0.5;
const COLLAR_BULGE_HALF_WIDTH = 0.95;
function thresholdCollars(chapter, s, halfWidth = COLLAR_HALF_WIDTH) {
    const { uBounds, uArc } = chapter;
    let collar = float(0.0);
    for (let k = 1; k < CHAPTER_COUNT; k += 1) {
        const d = abs(s.sub(uBounds[k].mul(uArc))).sub(COLLAR_OFFSET).div(halfWidth);
        collar = collar.add(exp(d.mul(d).negate()));
    }
    return min(collar, 1.0);
}

/** 0..1 breathing at 0.5 Hz (shared with the level nodes' state language). */
function breathe(uTime) {
    return sin(uTime.mul(Math.PI)).mul(0.5).add(0.5);
}

/**
 * Lit-frontier terms shared by body + haze: `lit` (1 on the unlocked stretch), the frontier
 * `fuse` (the last 15 u running into the current node, breathing), all in world units.
 */
function frontierTerms(s, uProgress, uFocus, uArc, uTime) {
    const sHead = uProgress.mul(uArc);
    // Soft 1.5-u edge instead of a hard step (no stair-step under MSAA-less tiers).
    const lit = float(1.0).sub(smoothstep(sHead.sub(0.75), sHead.add(0.75), s));
    const sFocus = mix(sHead, uFocus.mul(uArc), step(0.0, uFocus));
    // The light gathers outside the occluded part of the tube. A crest
    // arrives on the same two-second breath as the current orb. Its tail
    // fades before it repeats, and neither reaches an unearned stretch.
    const lead = sFocus.sub(s);
    const wick = float(1).sub(smoothstep(3, 16, lead)).mul(smoothstep(0, 2.4, lead)).mul(lit);
    const fuse = wick.mul(breathe(uTime).mul(0.35).add(0.51));
    const wave = sin(lead.mul(0.43).add(uTime.mul(Math.PI)).sub(1.45));
    const crest = smoothstep(0.74, 1, wave).mul(wick);
    return {
        lit, fuse, crest, sHead,
    };
}

// ── Body ───────────────────────────────────────────────────────────────────────────

/**
 * The ribbon BODY. Opaque unlit tube on centre-line geometry, one recipe per world.
 * @param {object} uTime shared time uniform (uniform(0))
 * @param {object} [opts]
 */
export function createPathOuterTSL(uTime = uniform(0), opts = {}) {
    const curve = opts.curve ?? defaultPathCurve();
    const chapter = opts.chapter ?? createPathChapterUniforms(opts.chapterPositions, {
        arcLength: curve.getLength(),
    });
    const geometry = opts.geometry ?? createPathCentreLineGeometry(
        curve,
        opts.tubularSegments ?? 160,
        opts.radialSegments ?? ODYSSEY_PATH_CROSS_SECTION.radialSegments,
        true,
        chapter,
    );

    const uEmission = opts.uEmission ?? uniform(ODYSSEY_PATH_CROSS_SECTION.emission);
    const uRadius = opts.uRadius ?? uniform(opts.radius ?? ODYSSEY_PATH_CROSS_SECTION.outerRadius);
    const uMinPixels = opts.uMinPixels ?? uniform(ODYSSEY_PATH_CROSS_SECTION.minPixels);
    const uTransitionColor = opts.uTransitionColor ?? uniform(new THREE.Color(0xffffff));
    const uTransitionMix = opts.uTransitionMix ?? uniform(0);
    const uTransitionHead = opts.uTransitionHead ?? uniform(0.5);
    const uTransitionWidth = opts.uTransitionWidth ?? uniform(0.08);
    const uProgress = opts.uProgress ?? uniform(0);

    const {
        uFlow, uBeat, uArc, uFocus,
    } = chapter;

    const vUv = uv();
    // Chapter coordinate, once per vertex; interpolates exactly between ring vertices.
    const vChapter = varying(chapterCoordinate(chapter, vUv.x));

    const positionNode = Fn(() => {
        const Rv = recipeAt(chapter, chapterCoordinate(chapter, vUv.x));
        const width = Rv.accent.w
            .mul(thresholdCollars(chapter, vUv.x.mul(uArc), COLLAR_BULGE_HALF_WIDTH).mul(1.5).add(1.0));
        const r = ribbonRadius({
            baseRadius: uRadius,
            width,
            thin: Rv.fill.w,
            arc: uArc,
            minPixels: uMinPixels,
            maxScreen: float(ODYSSEY_PATH_CROSS_SECTION.maxScreenRadius),
            nearStart: float(ODYSSEY_PATH_CROSS_SECTION.nearFadeStart),
            nearEnd: float(ODYSSEY_PATH_CROSS_SECTION.nearFadeEnd),
            taper: float(ODYSSEY_PATH_CROSS_SECTION.endTaper),
            horizon: chapter.uHorizon,
        });
        return positionLocal.add(normalLocal.mul(r));
    })();

    // Looking along the rail, even its middle is at grazing incidence. Project the
    // ring onto its visible width once per vertex. Interpolate *signed* distances
    // across each face so the line is continuous as the camera rolls past a facet.
    const timed = geometry.getAttribute('railTangent')?.itemSize === 4;
    const tangent = attribute('railTangent', timed ? 'vec4' : 'vec3');
    const travel = timed ? varying(tangent.w) : null;
    const across = geometry.hasAttribute('railTangent') ? varying(Fn(() => {
        const axis = modelWorldMatrix.mul(vec4(tangent.xyz, 0)).xyz;
        const centreWorld = modelWorldMatrix.mul(vec4(attribute('position', 'vec3'), 1)).xyz;
        const lateral = cross(axis, cameraPosition.sub(centreWorld)).toVar();
        return dot(lateral, normalWorld).div(max(length(lateral), 0.001));
    })()) : null;

    const colorNode = Fn(() => {
        const R = recipeAt(chapter, vChapter);
        const s = vUv.x.mul(uArc);
        const v = vUv.y;
        const dView = length(positionView);
        const viewDir = normalize(positionView.negate());
        const ndv = min(abs(dot(normalize(normalView), viewDir)), 1.0);

        // ── Light: half-Lambert from the world's sun + the world's fill (unlit material,
        // so no dependence on the scene light set). ──
        const N = normalize(normalWorld);
        const ndl = dot(N, normalize(R.sun.xyz));
        const hl = pow(ndl.mul(0.5).add(0.5), 2.0);
        const light = R.fill.rgb.mul(R.sun.w).add(R.sunCol.rgb.mul(hl));
        const albedo = R.base.rgb;
        const body = mix(albedo, albedo.mul(light), R.base.w).toVar();

        // ── Surface character, world units (fades to its mean with distance). ──
        const detail = float(1.0).sub(smoothstep(110.0, 360.0, dView));
        const sc = R.featB.z;
        // A common clock moves through the seams. In the middle of a
        // chapter a travelling feature covers its recipe's speed in u/s.
        const moving = travel ? travel.mul(2.5) : s;
        const n1 = noise2Wrap(vec2(s.mul(0.32), v.mul(4.0)), float(4.0));
        const n2 = noise2Wrap(vec2(s.mul(0.95).add(13.0), v.mul(8.0)), float(8.0));

        // Molten cracks / ice veins: thin iso-lines of the noise, plus a finer octave.
        const crackLine = float(1.0).sub(smoothstep(0.0, 0.06, abs(n1.sub(0.5))));
        const crackFine = float(1.0).sub(smoothstep(0.0, 0.05, abs(n2.sub(0.5)))).mul(0.5).mul(sc);
        const crack = max(crackLine, crackFine).mul(R.featA.x);
        // Crust plates vary in tone between the cracks.
        body.mulAssign(float(1.0).sub(n1.mul(0.35).mul(R.featA.x)));
        // Magma pushes: brightening waves running toward the frontier (+s).
        const push = smoothstep(0.55, 1, sin(moving.mul(0.3).sub(uTime.mul(0.75))));

        // Caustics: a drifting light network on the side facing the light.
        const cA = sin(s.mul(1.05).add(n1.mul(4.0)).sub(uTime.mul(1.4)));
        const cB = sin(v.mul(Math.PI * 4).add(s.mul(0.37)).add(uTime.mul(0.9)).add(n2.mul(3.0)));
        const caustic = pow(float(1.0).sub(abs(cA.mul(cB))), 6.0)
            .mul(smoothstep(-0.2, 0.8, ndl))
            .mul(R.featA.y);

        // Drifting grains (plankton / pollen / embers / glints / stardust): round dots on a
        // lattice that slides along the rail.
        const gs = vec2(moving.sub(uTime).mul(1.7), v.mul(12));
        const gCell = floor(gs);
        const gHash = hash21(gCell.add(7.0));
        const gDot = float(1.0).sub(smoothstep(0.12, 0.34, length(fract(gs).sub(0.5))));
        const grain = step(0.86, gHash).mul(gDot)
            .mul(sin(uTime.mul(gHash.mul(3.0).add(2.0)).add(gHash.mul(40.0))).mul(0.5).add(0.5))
            .mul(R.featA.z);

        // Streaks (contrail turbulence / plasma / silk fibres): noise stretched along s.
        const st1 = noise2Wrap(vec2(moving.mul(0.06).sub(uTime.mul(0.125)), v.mul(4)), float(4));
        const st2 = noise2Wrap(
            vec2(moving.mul(0.15).sub(uTime.mul(0.275)), v.mul(8).add(3)),
            float(8.0),
        );
        const streak = smoothstep(0.42, 0.85, st1.mul(0.6).add(st2.mul(0.4))).mul(R.featA.w);

        // Data packets on a segmented light-rail.
        const segGap = step(0.1, fract(s.div(2.4)));
        const pk = fract(moving.sub(uTime.mul(2.5)).div(6.875));
        const packet = smoothstep(0.0, 0.04, pk).mul(float(1.0).sub(smoothstep(0.08, 0.14, pk))).mul(R.featB.x);

        // Lit frontier + spark.
        const {
            lit, fuse, crest, sHead,
        } = frontierTerms(s, uProgress, uFocus, uArc, uTime);
        const dormant = mix(float(0.23), float(1), lit);
        // Keep a single continuous pulse, even as the chapter and music change.
        const wave = sin(s.sub(sHead).mul(0.35).sub(uTime.mul(2)).sub(uFlow));
        const pulse = smoothstep(0.53, 1, wave).mul(R.featB.y).mul(lit);

        // Streak tint runs from the emissive toward the accent (ch7 amber → magenta).
        const streakCol = mix(R.emis.rgb, R.accent.rgb, st2);
        body.assign(mix(body, body.mul(0.72).add(streakCol.mul(0.45)), streak.mul(detail)));
        // Neon rail: dark gaps between segments.
        body.mulAssign(mix(float(1.0), segGap.mul(0.85).add(0.15), R.featB.x));

        const hot = R.emis.rgb.mul(R.emis.w);
        const features = crack.mul(push.mul(1.2).add(1.0))
            .add(caustic.mul(0.9))
            .add(grain.mul(1.4))
            .add(packet.mul(1.6));
        // Distance mean of the features, so the far ribbon keeps the same average glow.
        const featureMean = R.featA.x.mul(0.12).add(R.featA.y.mul(0.12)).add(R.featA.z.mul(0.04))
            .add(R.featB.x.mul(0.1));
        // Project the whole ribbon across its apparent width, including
        // the steep ascents where the view runs almost along the tube.
        // Below a few pixels merge the fine threads into one steady light.
        const side = across ? clamp(across, -1, 1) : sqrt(max(float(1).sub(ndv), 0));
        const span = abs(side);
        const pixel = clamp(fwidth(side), 0.002, 2);
        const wide = float(1).sub(smoothstep(0.19, 0.82, pixel)).mul(detail);
        const profile = float(1).sub(side.mul(side).mul(0.65));
        const orbit = float(1).sub(smoothstep(0, 1, abs(vChapter.sub(5)))).mul(wide);
        const fold = float(1).sub(smoothstep(0, 1, abs(vChapter.sub(6)))).mul(detail);
        const metro = smoothstep(6, 7, vChapter).mul(detail);
        const segments = mix(float(1), segGap, R.featB.x);
        const thread = mix(float(0.31), pow(profile, 15), wide);
        const centre = thread.mul(R.sunCol.w).mul(lit.mul(0.77).add(0.23)).mul(segments);

        // Dark shoulders keep the centre legible over lava, beach and snow.
        // A finer reflection follows the sunlit edge. The two sides pick up
        // different amounts of the chapter's accent, like a turned ribbon.
        const shoulder = smoothstep(0.12, 0.56, span).mul(wide);
        const edge = float(1).sub(smoothstep(0.012, 0.13, abs(span.sub(0.79))));
        const curl = smoothstep(-0.15, 0.85, ndl).mul(edge).mul(wide);
        const live = mix(R.emis.rgb, R.accent.rgb, st1.mul(0.52));
        const fleck = edge.mul(wide).mul(segments).mul(dormant).mul(side.mul(0.25).add(0.4));
        const flow = thread.mul(segments).mul(lit).mul(push.mul(0.18).add(0.18));
        body.mulAssign(float(1).sub(shoulder.mul(0.6)).mul(lit.mul(0.29).add(0.71)));
        const emissive = hot.mul(
            mix(featureMean, features, detail).mul(dormant)
                .add(centre.mul(1.32))
                .add(pulse.mul(thread.mul(0.72).add(0.055)))
                .add(uBeat.mul(0.12).mul(lit)),
        )
            .add(live.mul(fleck.mul(st2.mul(0.59).add(0.31)).add(flow)))
            .add(mix(hot, vec3(1), 0.24).mul(fuse).mul(thread.mul(0.75).add(0.095)))
            .add(mix(R.accent.rgb, vec3(1), 0.43).mul(crest).mul(thread.mul(0.96).add(0.14)))
            .add(vec3(0.72, 0.79, 1.0).mul(fold).mul(centre).mul(lit)
                .mul(st2.mul(0.21).add(0.41)))
            .add(R.accent.rgb.mul(curl).mul(push.mul(0.28).add(0.08)).mul(dormant))
            // Packets read in the accent (magenta data on the cyan rail).
            .add(R.accent.rgb.mul(packet).mul(0.5).mul(detail).mul(dormant));

        // The world's air at the silhouette — the ribbon's edge melts into its atmosphere.
        // Clamped: a dot of unit vectors can round past 1, and pow of a negative base is NaN, which
        // bloom spreads into a black block (as it once did on the old water surface's caustics).
        const rim = pow(clamp(float(1.0).sub(ndv), 0.0, 1.0), 2.0);
        let color = body.add(emissive.mul(float(1).sub(shoulder.mul(0.23))))
            .add(R.haze.rgb.mul(rim).mul(R.haze.w).mul(1.48));
        // A wet gold thread from the morning on the far side of the
        // breach. The caustic recipe confines this to the sea, and it
        // rides on the geometry as the lens passes the moving surface.
        const wash = float(1).sub(smoothstep(0.0, 8.0, abs(positionWorld.y.sub(ODYSSEY_SEA_LEVEL))))
            .mul(R.featA.y);
        color = color.add(vec3(1.0, 0.71, 0.35).mul(wash).mul(centre.add(rim).add(0.16)));
        const flank = smoothstep(0.04, 0.49, float(1).sub(profile)).mul(orbit);
        // A pair of narrow edge lights like those on the passing trains.
        // Only the energised part carries their moving white highlights.
        const border = float(1).sub(smoothstep(0.025, 0.11, abs(profile.sub(0.635)))).mul(wide);
        const enamel = smoothstep(0.015, 0.29, float(1).sub(profile)).mul(metro);
        color = color.mul(mix(vec3(1), vec3(0.37, 0.31, 0.69), enamel))
            .add(vec3(0.99, 0.1, 0.48).mul(border).mul(metro).mul(dormant)
                .mul(push.mul(0.38).add(0.59)))
            .add(vec3(0.6, 0.83, 1).mul(centre).mul(lit).mul(metro)
                .mul(0.74));
        color = color.mul(mix(vec3(1), vec3(0.46, 0.58, 0.96), flank)).mul(uEmission);
        // Hue-preserving cap: scale by the brightest channel (a per-channel clamp turns an
        // ember orange yellow and a glare olive) so the ribbon never clips to white.
        color = color.div(max(max(max(color.r, color.g), color.b), 1.0));

        // Threshold collars: a steady glow in the blend of both worlds' light, swelling as
        // the camera crosses (the seam envelope is POSITION-driven, so this never pops). The
        // crossing band touches ONLY the collars — it used to tint the whole visible ribbon
        // toward the incoming colour for 850 ms of wall clock at every boundary.
        const collar = thresholdCollars(chapter, s);
        const transitionBand = float(1.0).sub(
            smoothstep(0.0, uTransitionWidth, abs(vUv.x.sub(uTransitionHead))),
        );
        const collarGlow = collar.mul(transitionBand.mul(uTransitionMix).mul(0.25).add(0.75));
        const collarCol = mix(
            mix(R.emis.rgb, vec3(1.0), 0.35),
            uTransitionColor,
            transitionBand.mul(uTransitionMix).mul(0.4),
        );
        const withCollar = mix(color, collarCol, collarGlow.mul(0.85));
        const capped = withCollar.div(max(max(max(withCollar.r, withCollar.g), withCollar.b), 1.0));
        // The ripple: the rail turns to light from the orb just finished to the one ahead. Laid
        // over the capped colour (a rail already at full brightness has nowhere brighter to go:
        // added before the cap it did not show on the island's gold), toward white.
        return mix(capped, vec3(1.0), min(railRipple(s, chapter.uRipple, lit), 1.0).mul(0.86));
    })();

    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = colorNode;
    // Cut where the rail lies in front of an orb's world (opaque: a clean edge at the glass).
    const cut = ODYSSEY_PATH_ORB_OCCLUSION.edge;
    material.opacityNode = orbOcclusion(chapter, cut - 0.01, cut + 0.01);
    material.alphaTest = 0.5;
    material.transparent = false;
    material.userData.emitsBloom = true;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'odyssey-path-outer-tsl';
    return {
        mesh,
        material,
        geometry,
        chapter,
        uniforms: {
            uTime,
            uProgress,
            uEmission,
            uRadius,
            uMinPixels,
            uTransitionColor,
            uTransitionMix,
            uTransitionHead,
            uTransitionWidth,
        },
    };
}

// ── Additive haze shell ────────────────────────────────────────────────────────────

/**
 * The additive back-face HAZE around the body (AdditiveBlending, depthWrite off): each
 * world's air around the ribbon — heat over the lava, mist in the sea, vapour in the sky,
 * nebula in space, the neon bloom of the city. Radius = body * glowScale, no pixel floor,
 * faded near the lens (smoothstep(2.5, 9, d)) and with distance.
 */
export function createPathGlowTSL(uTime = uniform(0), opts = {}) {
    const curve = opts.curve ?? defaultPathCurve();
    const chapter = opts.chapter ?? createPathChapterUniforms(opts.chapterPositions, {
        arcLength: curve.getLength(),
    });
    const geometry = opts.geometry ?? createPathCentreLineGeometry(
        curve,
        opts.tubularSegments ?? 96,
        opts.radialSegments ?? ODYSSEY_PATH_CROSS_SECTION.glowRadialSegments,
        false,
    );

    const uRadius = opts.uRadius ?? uniform(
        (opts.radius ?? ODYSSEY_PATH_CROSS_SECTION.outerRadius) * ODYSSEY_PATH_CROSS_SECTION.glowScale,
    );
    const uTransitionColor = opts.uTransitionColor ?? uniform(new THREE.Color(0xffffff));
    const uTransitionMix = opts.uTransitionMix ?? uniform(0);
    const uTransitionHead = opts.uTransitionHead ?? uniform(0.5);
    const uTransitionWidth = opts.uTransitionWidth ?? uniform(0.1);
    const uProgress = opts.uProgress ?? uniform(0);

    const { uBeat, uArc, uFocus } = chapter;

    const vUv = uv();
    const vChapter = varying(chapterCoordinate(chapter, vUv.x));

    const positionNode = Fn(() => {
        const Rv = recipeAt(chapter, chapterCoordinate(chapter, vUv.x));
        const width = Rv.accent.w;
        const r = ribbonRadius({
            baseRadius: uRadius,
            width,
            thin: Rv.fill.w,
            arc: uArc,
            minPixels: float(0.0),
            maxScreen: float(ODYSSEY_PATH_CROSS_SECTION.maxScreenRadius * ODYSSEY_PATH_CROSS_SECTION.glowScale),
            nearStart: float(ODYSSEY_PATH_CROSS_SECTION.glowNearFadeStart),
            nearEnd: float(ODYSSEY_PATH_CROSS_SECTION.glowNearFadeEnd),
            taper: float(ODYSSEY_PATH_CROSS_SECTION.endTaper * 2.0),
            horizon: chapter.uHorizon,
        });
        return positionLocal.add(normalLocal.mul(r));
    })();

    // Haze colour + strength (pure expressions per slot — colour and opacity are separate
    // graphs; see the glass-shell note in level-node-manager.tsl.js).
    const hazeTerms = () => {
        const R = recipeAt(chapter, vChapter);
        const s = vUv.x.mul(uArc);
        const { lit, fuse, crest } = frontierTerms(s, uProgress, uFocus, uArc, uTime);
        const dView = length(positionView);
        // Soft radial profile: back faces seen head-on (centre of the halo) are densest.
        const soft = pow(abs(dot(normalize(normalView), normalize(positionView.negate()))), 1.5);
        const nearFade = smoothstep(
            ODYSSEY_PATH_CROSS_SECTION.glowNearFadeStart,
            ODYSSEY_PATH_CROSS_SECTION.glowNearFadeEnd,
            dView,
        );
        const farFade = float(1.0).sub(smoothstep(160.0, 600.0, dView));
        // A slow drift in the air (heat shimmer / mist) along the rail.
        const drift = sin(s.mul(0.45).sub(uTime.mul(1.6))).mul(0.25).add(0.75);
        const transitionBand = float(1.0).sub(
            smoothstep(0.0, uTransitionWidth, abs(vUv.x.sub(uTransitionHead))),
        );
        const collar = thresholdCollars(chapter, s);
        // The ripple's glow in the air round the rail (it may pass the haze's usual ceiling).
        const ripple = railRipple(s, chapter.uRipple, lit);
        const alpha = clamp(
            R.haze.w.mul(drift).mul(lit.mul(0.6).add(0.4))
                .add(fuse.mul(0.15)).add(crest.mul(0.22))
                .add(collar.mul(transitionBand.mul(uTransitionMix).mul(0.25).add(0.08)))
                .add(uBeat.mul(0.04).mul(lit))
                .add(ripple.mul(0.7)),
            0.0,
            float(0.5).add(min(ripple, 1.0).mul(0.45)),
        ).mul(nearFade).mul(farFade).mul(soft)
            .mul(orbOcclusion(chapter, ODYSSEY_PATH_ORB_OCCLUSION.hazeInner, ODYSSEY_PATH_ORB_OCCLUSION.hazeOuter))
            // The near-eye thinning recipes' haze thins with the body (capture: the white halo of
            // the rail passing ~8 u from the eye at ch4 L26 doubled its apparent width).
            .mul(float(1.0).sub(R.fill.w.mul(float(1.0).sub(smoothstep(
                ODYSSEY_PATH_CROSS_SECTION.glowNearFadeEnd,
                ODYSSEY_PATH_CROSS_SECTION.nearThinFar,
                dView,
            )))));
        const color = mix(
            mix(
                mix(R.haze.rgb, R.emis.rgb, max(fuse, collar.mul(0.6))),
                mix(R.emis.rgb, vec3(1.0), 0.6),
                min(ripple, 1.0),
            ),
            uTransitionColor,
            transitionBand.mul(uTransitionMix).mul(collar),
        );
        return { color, alpha };
    };

    const material = new THREE.MeshBasicNodeMaterial();
    material.positionNode = positionNode;
    material.colorNode = Fn(() => hazeTerms().color)();
    material.opacityNode = Fn(() => hazeTerms().alpha)();
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.BackSide;
    material.blending = THREE.AdditiveBlending;
    material.userData.emitsBloom = true;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'odyssey-path-glow-tsl';
    return {
        mesh,
        material,
        geometry,
        chapter,
        uniforms: {
            uTime,
            uProgress,
            uRadius,
            uTransitionColor,
            uTransitionMix,
            uTransitionHead,
            uTransitionWidth,
        },
    };
}

// ── The inflow — the rail's last reach into the black hole ───────────────────────

/**
 * THE INFLOW (odyssey-path-inflow.js): the orb path's last reach, from the mouth orb into the black
 * hole's centre. A camera-facing strip whose vertices the renderer rewrites each frame; `aInflow`
 * carries (along, rim, inner, across).
 *
 * THE PATH ITSELF (2026-10-31; Olov: "why do we need this neon line into the black hole, cant just
 * the orb path go into the black hole???"). It was a neon thread: a hot white core in a glow four
 * times its width, heating to the disk's amber, flaring white at the photon ring. It is drawn as
 * the rail is now (the ribbon's own recipe for chapter 6, its shading read across the strip as
 * across a tube): an indigo body, the lavender line of light along its middle, the violet haze at
 * its edges, stardust riding in. Blended over what is behind it, like the rail, and swallowed into
 * the dark toward the hole's centre. Every point of it is nearer the eye than the shadow's near
 * surface, so it is seen going in.
 * @param {object} uTime shared time uniform
 * @param {object} [opts]
 * @param {number} [opts.segments] centre-line points (two vertices each)
 * @param {number} [opts.glow] strip half-width over core radius (ODYSSEY_PATH_INFLOW.glow)
 */
export function createPathInflowTSL(uTime = uniform(0), opts = {}) {
    const segments = opts.segments ?? 128;
    const glow = opts.glow ?? 2.0;
    const uWeight = opts.uWeight ?? uniform(0);
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(segments * 6), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    const inflow = new THREE.BufferAttribute(new Float32Array(segments * 8), 4);
    inflow.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', position);
    geometry.setAttribute('aInflow', inflow);
    const index = [];
    for (let i = 0; i < segments - 1; i += 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setIndex(index);

    // Chapter 6's rail (ODYSSEY_RIBBON_RECIPES[5]): the path it continues.
    const R6 = ODYSSEY_RIBBON_RECIPES[5];
    const uBase = uniform(new THREE.Color(R6.base));
    const uEmis = uniform(new THREE.Color(R6.emis));
    const uHaze = uniform(new THREE.Color(R6.haze));

    const f = varying(attribute('aInflow', 'vec4'));
    const along = f.x;
    const inner = f.z;
    const across = abs(f.w);
    // Across the strip as across a tube: its edge at 1 / glow, the facing (n.v) from there.
    const xn = across.mul(glow);
    const ndv = sqrt(max(float(1.0).sub(xn.mul(xn)), 0.0));
    const tube = float(1.0).sub(smoothstep(0.82, 1.0, xn));
    // The ribbon's terms: a lit body, the line of light along its middle, haze at its silhouette.
    const body = uBase.mul(mix(float(1.0), float(0.85), float(R6.lit)));
    const centre = pow(ndv, 6.0).mul(R6.core);
    // Stardust riding in, as on the rail (its pulse): packets that slow as they near the centre.
    const phase = fract(along.mul(16.0).sub(uTime.mul(0.9)));
    const packet = smoothstep(0.4, 0.92, phase).mul(float(1.0).sub(smoothstep(0.92, 1.0, phase)));
    const emissive = uEmis.mul(R6.gain).mul(centre.add(0.05).add(packet.mul(R6.pulse).mul(0.6)));
    const rim = pow(clamp(float(1.0).sub(ndv), 0.0, 1.0), 2.0);
    const haze = uHaze.mul(rim).mul(R6.hazeAmt * 3.0);
    // Swallowed: into the dark toward the hole's centre (the light stays a little longer).
    const dark = float(1.0).sub(smoothstep(0.1, 0.95, inner).mul(0.9));
    // ...and the rail's haze shell round the body (out to glowScale = 2 body radii), soft and violet.
    const shell = float(1.0).sub(smoothstep(1.0, 2.0, xn)).mul(0.3);
    const colour = mix(uHaze.mul(R6.hazeAmt * 4.0), body.add(emissive).add(haze), tube).mul(dark);
    const leaveOrb = smoothstep(0.0, 0.02, along);
    const fadeCentre = float(1.0).sub(smoothstep(0.7, 1.0, inner));

    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = colour;
    material.opacityNode = max(tube, shell).mul(leaveOrb).mul(fadeCentre).mul(uWeight);
    material.transparent = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.forceSinglePass = true;
    material.fog = false;
    material.userData.emitsBloom = true;

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'odyssey-path-inflow-tsl';
    // Rewritten in world space every frame: the template's bounds mean nothing.
    mesh.frustumCulled = false;
    mesh.visible = false;
    return {
        mesh,
        material,
        geometry,
        uniforms: { uTime, uWeight },
    };
}

/**
 * Assemble the body + haze on one short demo curve into a THREE.Group + the shared
 * uniforms the caller ticks each frame. Used by the standalone WebGPU pilot page and the
 * graph-construct smoke test.
 * @param {object} [opts]
 */
export function createPathRendererPilotTSL(opts = {}) {
    const uTime = uniform(0);
    const curve = opts.curve ?? defaultPathCurve();
    const chapter = createPathChapterUniforms(opts.chapterPositions, { arcLength: curve.getLength() });

    const group = new THREE.Group();
    group.name = 'odyssey-path-renderer-pilot-tsl';

    const outer = createPathOuterTSL(uTime, { chapter, curve });
    const glow = createPathGlowTSL(uTime, { chapter, curve });

    group.add(outer.mesh, glow.mesh);

    const parts = [outer, glow];

    return {
        group,
        uniforms: {
            uTime,
            uFlow: chapter.uFlow,
            uHead: chapter.uHead,
            uBeat: chapter.uBeat,
        },
        chapter,
        dispose() {
            parts.forEach((part) => {
                part.geometry?.dispose?.();
                part.material?.dispose?.();
            });
        },
    };
}

export default createPathRendererPilotTSL;
