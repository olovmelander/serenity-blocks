/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview Black Hole Transcendence Environment - Chapter 7 Visual Theme
 *
 * The journey's gravitational climax. MASTERPIECE PASS (2026-10): the chapter is now built
 * around ONE great black hole, lit as a film would light it and painted soft —
 *
 *   - a pure BLACK shadow, square to the eye, ringed by a thin blazing photon ring;
 *   - a thin, white-hot accretion band crossing in front of it, its plane tilted to within
 *     ~9° of edge-on so it reads as a blade of light, not a target;
 *   - the LENSED far side of that disk bowing over the top of the shadow (and, thinner, under
 *     it) — the fold arcs, which are what make it a black hole and not Saturn;
 *   - a Doppler-bright approaching limb, deep black space behind, and background stars that
 *     the ch7 post lens bends around the shadow; magenta/gold are accents, never a wash.
 *
 * What it replaced: the locked hero's disk faced the camera with an 18° tilt (a bullseye —
 * in-game a washed-out pale ring round a dark disc two thirds of the frame tall), a lensing
 * shell that sat INSIDE the opaque horizon and was never seen, an off-frame halo, a second
 * "entry" black hole, five secondary mini-holes with halos, three glow rings, a violet
 * camera-enveloping wash drawn with depthTest off (it painted the shadow purple), a 520 u
 * dome the camera sat OUTSIDE of (a purple noise wall), and nine flat-coloured infall tubes.
 *
 * Layers:
 *   0  Void dome        — near-black deep space with faint magenta/indigo nebulosity
 *   0b Far starfield    — a full shell behind everything (the post lens bends it)
 *   1  the great hole        — camera-locked: face pivot (shadow, photon ring, fold arcs) +
 *                         disk pivot (the tilted accretion band) + infall embers in its plane
 *   6  Near life        — transcendence shards + corridor dust (parallax motes)
 *
 * SEAMLESS PASS (2026-10): the shadow is fade-exempt and takes over from ch6's omen shadow
 * exactly where the omen hands off; across the 7->8 window the hero glides onto the
 * Retrosun's direction, its shadow closes and its light becomes the city's sun
 * (urban-dreams-sun-carry.js).
 *
 * THE FALL (2026-10-02): the hole no longer floats beside the journey - the traveller falls into
 * it. Still camera-locked (it can never leave the frame), but its angular size is authored by
 * progress (transitions/odyssey-black-hole-fall.js): it grows until it swallows the frustum, on the
 * glide from level 49 to level 50 (the dive, 2026-10-22), drifting onto the view axis; the disk
 * plane sweeps through edge-on; and the
 * shadow's surface becomes a window onto the singularity's interior
 * (createSingularityWindowTSL) - so the eye is "inside" without a cut.
 *
 * INSIDE (2026-10-26; masterpiece pass 2026-11-17): through the window, first the last ring of
 * starlight closing on the dark (odyssey-closing-sky.tsl.js, where a warp tunnel's streaks were),
 * then the fold: eight places, one for each room (odyssey-fold-places.tsl.js), each opening
 * through the last in its own time and held in the world while the eye turns
 * (transitions/odyssey-fold-rooms.js), alive on the fold's clock (transitions/odyssey-fold-clock.js).
 */

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { getActiveOdysseyChapterPositions, getChapterPathRange, resolveRailCarry } from '../path-utils.js';
import { prefersReducedMotion } from '../../../themes/shared/reduced-motion.js';
import { flashScale } from '../../../utils/photosensitivity.js';
import { resolveFoldClock } from '../transitions/odyssey-fold-clock.js';
import { foldStretchMeasure } from '../transitions/odyssey-fold-stretch.js';
import {
    CH7_FOLD_PLACE_IDS,
    CH7_FOLD_ROOMS,
    advanceFoldShow,
    createFoldShow,
    followFoldRoom,
    resolveFoldRoom,
    resolveFoldRoomAnchors,
} from '../transitions/odyssey-fold-rooms.js';
import { getChapterTransitionForChapter } from './shared/chapter-profile.js';
import { pickByQualityTier } from './shared/odyssey-quality-tier.js';
import {
    CH7_FALL,
    blackHoleFallAtRest,
    resolveBlackHoleFall,
    resolveBlackHoleFallDepth,
} from '../transitions/odyssey-black-hole-fall.js';
import {
    CH7_EXIT_MOUTH_MAX,
    resolveSunCarry,
    resolveSunCarryAxis,
} from './urban-dreams-sun-carry.js';
import { createSynthwaveSunTSL } from './urban-dreams.tsl.js';
import { resolveRetrosunReveal, resolveRetrosunStage, resolveUrbanEnergy } from './urban-dreams.js';
import { createBakedVoidSkyTSL } from './odyssey-cosmic-backdrop.js';
import {
    createAccretionDiskTSL,
    createGreatHolePhotonRingTSL,
    createLensedFoldMaterialTSL,
    createLensingStarfieldTSL,
    createCorridorDustTSL,
    createInfallEmberFieldTSL,
    createSingularityWindowTSL,
    CH7_CORRIDOR_DUST_SETTINGS,
    CH7_STARFIELD,
    GREAT_HOLE_LOCK,
    resolveGreatHoleFallPosition,
    resolveHeroSeatCamera,
} from './black-hole-transcendence.tsl.js';
import { runChapterSteps } from './shared/chapter-build-steps.js';
import { createGreatHoleLensSteps } from './odyssey-great-hole-lens.tsl.js';
import { greatHoleArrivalAt } from './odyssey-great-hole-life.js';
import {
    GREAT_HOLE_WHOLE,
    OMEN_LENS,
    advanceGreatHoleGlide,
    createGreatHoleGlide,
    endGreatHoleGlide,
    greatHoleBeatsShown,
    greatHoleGlideLeft,
    greatHoleGlideSeconds,
    greatHolePlaceShown,
    greatHoleShownSettled,
    readGreatHoleMove,
    showGreatHolePlace,
    startGreatHoleGlide,
} from './odyssey-great-hole-handover.js';
import {
    greatHoleHangs,
    greatHoleRelease,
    resolveGreatHoleHangingSeat,
    resolveGreatHolePlace,
} from './odyssey-great-hole-place.js';
import { closingSkyClock } from './odyssey-closing-sky.tsl.js';

// THE HOLE HANGS IN ONE PLACE (odyssey-great-hole-place.js): where, and its seat camera.
const _hangPlace = new THREE.Vector3();
const _hangCarry = new THREE.Vector3();
const _hangSeat = new THREE.PerspectiveCamera();

export const BLACK_HOLE_TRANSCENDENCE_CONFIG = {
    id: 7,
    name: 'black-hole-transcendence',
    // Spline-derived chapter y-range (matches getChapterPathRange(7)); kept here so
    // ChapterEnvironmentManager.getChapterAtPosition() and the userData fallback work
    // even if the path layout lookup is unavailable.
    yStart: 695.6,
    yEnd: 875.9,
    colors: {
        primary: 0x040208,
        secondary: 0x1b0f2d,
        tertiary: 0xff33cc,
        accent: 0x66e3ff,
        background: 0x000000,
    },
};

/**
 * The great hole hero, in WORLD units (no group scale). Sized so the shadow is ~25% of the
 * frame height at the lock depth and the disk band spans ~60% of a 16:9 frame.
 */
export const CH7_GREAT_HOLE = Object.freeze({
    // lockDepth / upBias / rightBias / shadowRadius — shared with ch6's omen handoff.
    ...GREAT_HOLE_LOCK,
    // Disk radii as multiples of the shadow radius.
    diskInner: 1.34,
    diskOuter: 4.8,
    // How far the disk plane is lifted out of edge-on toward the eye (rad, ~6°), and its roll
    // in the frame (rad) so the band crosses on a slight diagonal instead of a ruler line.
    // 0.16 put the band's near side across the LOWER half of the shadow; 0.10 crosses it
    // just below the middle, as the great hole's does.
    diskTilt: 0.10,
    diskRoll: -0.10,
    // Photon ring radii as multiples of the shadow radius.
    photonInner: 1.0,
    photonOuter: 1.075,
    // How much more the ring's profile is drawn in toward the shadow once the hole has grown past
    // ~40 deg in the plunge (uRazor = 1 + this): it stays a razor where it sweeps past the edges.
    photonRazor: 1.6,
    // Infall embers are authored at ~70-260 u; scaled onto the disk's radii.
    emberScale: 2.2,
});

/**
 * The lensed far side of the disk, bowed over (and, thinner, under) the shadow. World
 * units, in the face pivot's camera-facing plane.
 */
export const CH7_FOLD_ARC_SETTINGS = Object.freeze({
    opacity: 0.85,
    sweepRatio: 0.96,
    // Coverage for the radial light profile (1.0-2.2 shadow radii since the 2026-10-20 overhaul:
    // the far disk's image bowed over the shadow, see createLensedFoldMaterialTSL): centred at
    // 1.6 S with a 0.64 S tube. The sliver inside the silhouette is depth-hidden by the shadow
    // sphere, which is exactly where the photon ring sits.
    radius: 211,
    tube: 85,
    radialSegments: 12,
    tubularSegments: 96,
});

/**
 * Sprite budgets per quality tier (seamless pass). The far starfield went 760 -> 2200 sprites
 * in the masterpiece pass and the corridor dust sits AROUND the camera (its nearest motes are
 * the biggest quads in the chapter), so Lane B (Medium, the iGPU) no longer pays the High
 * field: `stars` is the starfield count, `dust` / `embers` scale the particleCount-derived
 * densities. High is unchanged (the authored chapter).
 */
// `foldSteps`: the steps a walked place of the fold takes per pixel (odyssey-fold-places.tsl.js:
// the lattice, the flock's and the paint's layers, the stairs' trace); the places met exactly take
// none. Measured per room in docs/ODYSSEY_CH7_FOLD_2026-10.md §6.
export const CH7_QUALITY_TIERS = Object.freeze({
    high: Object.freeze({
        stars: CH7_STARFIELD.count, dust: 1, embers: 1, foldSteps: 32,
    }),
    medium: Object.freeze({
        stars: 1300, dust: 0.6, embers: 0.7, foldSteps: 22,
    }),
    low: Object.freeze({
        stars: 800, dust: 0.4, embers: 0.5, foldSteps: 14,
    }),
});

/**
 * How much of the post's radial rush the fold calms on its rides (`amount`, 0..1), eased in over
 * chapter 7's local progress from orb 49's park on (`from`..`to`): none of it before, so the dive
 * and its closing ring keep their streaks exactly.
 */
export const CH7_FOLD_RUSH_CALM = Object.freeze({ amount: 0.65, from: 0.26, to: 0.36 });

/**
 * The share of the post's radial rush the fold calms at path progress `p` (0 through the dive).
 * @param {number} p path progress
 * @param {number} fold the fold's presence (0..1)
 * @param {number[]} chapterPositions
 * @returns {number}
 */
export function foldRushCalm(p, fold, chapterPositions) {
    const ch7 = chapterPositions?.[6];
    const ch8 = chapterPositions?.[7];
    if (!Number.isFinite(p) || !Number.isFinite(ch7) || !Number.isFinite(ch8) || !(ch8 > ch7)) return 0;
    const C = CH7_FOLD_RUSH_CALM;
    const x = Math.min(1, Math.max(0, (((p - ch7) / (ch8 - ch7)) - C.from) / (C.to - C.from)));
    return C.amount * x * x * (3 - (2 * x)) * Math.min(1, Math.max(0, Number.isFinite(fold) ? fold : 0));
}

/** Where along its way the fold is when the eye comes in: the clock's time within this span. */
export const CH7_FOLD_ENTRY_SPAN = 512;

// Camera-lock scratch (reused every frame — no per-frame allocation).
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _back = new THREE.Vector3();
const _heroWorld = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _lockDir = new THREE.Vector3();
const _roomTurn = new THREE.Quaternion();
const _noTurn = new THREE.Quaternion();
const _roomMatrix = new THREE.Matrix4();

// ═══════════════════════════════════════════════════════════════════════════════
// Environment Creation
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * The camera-locked great hole. The group itself is re-posed every frame in update(): placed
 * `lockDepth` ahead of the eye on a basis built from the CAMERA'S OWN up vector (the ch7
 * spline climbs nearly vertically at times, where a world-up basis degenerates), so the
 * shadow is always square to the eye and the disk band always reads across the frame.
 */
function createGreatHole(uniforms, tier = CH7_QUALITY_TIERS.high) {
    const S = CH7_GREAT_HOLE.shadowRadius;
    const group = new THREE.Group();
    group.name = 'distant-background-singularity';

    // ── FACE PIVOT: shadow, photon ring and lensed fold arcs, square to the eye ──
    const face = new THREE.Group();
    face.name = 'dominant-event-horizon-anchor';
    group.add(face);

    // The shadow IS the window onto the interior (black until the fall opens it): one opaque,
    // depth-writing material either way, so nothing about its pipeline changes mid-chapter.
    const singularity = createSingularityWindowTSL(uniforms.uTime, { foldSteps: tier.foldSteps });
    const horizon = new THREE.Mesh(new THREE.SphereGeometry(S, 64, 48), singularity.material);
    horizon.name = 'great-hole-shadow';
    // FADE-EXEMPT (seamless pass; agreed interface with the environment manager): the shadow
    // is an opaque occluder through every crossfade and the chapter drives its visibility —
    // see update(). Forced transparent and faded, it and ch6's omen shadow each covered only
    // part of the hole at the 6->7 seam, and stars showed through it.
    horizon.userData.odysseyFadeExempt = true;
    face.add(horizon);

    const uSwell = uniform(0);
    const uRazor = uniform(1);
    const photon = createGreatHolePhotonRingTSL(uniforms.uTime, {
        innerRadius: S * CH7_GREAT_HOLE.photonInner,
        outerRadius: S * CH7_GREAT_HOLE.photonOuter,
        shadowRadius: S,
        uSwell,
        uRazor,
    });
    photon.mesh.name = 'great-hole-photon-ring';
    face.add(photon.mesh);

    const foldArcMaterial = createLensedFoldMaterialTSL(uniforms.uTime, {
        shadowRadius: S,
        opacity: CH7_FOLD_ARC_SETTINGS.opacity,
    });
    foldArcMaterial.userData.foldArcOpacity = CH7_FOLD_ARC_SETTINGS.opacity;
    const FOLD_SWEEP = Math.PI * CH7_FOLD_ARC_SETTINGS.sweepRatio;
    const foldGeometry = new THREE.TorusGeometry(
        CH7_FOLD_ARC_SETTINGS.radius,
        CH7_FOLD_ARC_SETTINGS.tube,
        CH7_FOLD_ARC_SETTINGS.radialSegments,
        CH7_FOLD_ARC_SETTINGS.tubularSegments,
        FOLD_SWEEP,
    );
    const topFold = new THREE.Mesh(foldGeometry, foldArcMaterial);
    topFold.rotation.z = Math.PI / 2 - FOLD_SWEEP / 2; // bows OVER the shadow top
    topFold.name = 'lensed-fold-top';
    topFold.userData.readability = CH7_FOLD_ARC_SETTINGS;
    face.add(topFold);
    const bottomFold = new THREE.Mesh(foldGeometry, foldArcMaterial);
    bottomFold.rotation.z = -Math.PI / 2 - FOLD_SWEEP / 2; // bows UNDER the shadow
    // The underside image is the thinner, dimmer one (the shader dims it by `above`).
    bottomFold.name = 'lensed-fold-bottom';
    bottomFold.userData.readability = CH7_FOLD_ARC_SETTINGS;
    face.add(bottomFold);

    // ── DISK PIVOT: the accretion band, its plane lifted diskTilt out of edge-on ──
    // Euler 'ZYX': tilt about X first (ring normal +Z → mostly +Y, a little toward the eye),
    // then roll about the view axis.
    const diskPivot = new THREE.Group();
    diskPivot.name = 'great-hole-disk-pivot';
    diskPivot.rotation.order = 'ZYX';
    diskPivot.rotation.set(-(Math.PI / 2 - CH7_GREAT_HOLE.diskTilt), 0, CH7_GREAT_HOLE.diskRoll);
    group.add(diskPivot);

    const uDiskFade = uniform(1);
    const { mesh: disk } = createAccretionDiskTSL(uniforms.uTime, uniforms.uEnergy, {
        innerRadius: S * CH7_GREAT_HOLE.diskInner,
        outerRadius: S * CH7_GREAT_HOLE.diskOuter,
        uFade: uDiskFade,
    });
    disk.name = 'distant-accretion-disk';
    diskPivot.add(disk);

    group.userData.face = face;
    group.userData.diskPivot = diskPivot;
    group.userData.disk = disk;
    group.userData.horizon = horizon;
    group.userData.photonRing = photon.mesh;
    group.userData.foldArcs = [topFold, bottomFold];
    group.userData.uSwell = uSwell;
    group.userData.uRazor = uRazor;
    group.userData.uDiskFade = uDiskFade;
    group.userData.singularity = singularity.uniforms;
    return group;
}

/**
 * THE SUN COPY (7->8 carry). The Retrosun's own builder with its own uniforms, which chapter 7
 * ticks with chapter 8's formulas (resolveUrbanEnergy / resolveRetrosunReveal). Parented to the
 * chapter group (translated only) and oriented on the CITY's stage frame — billboardStage takes
 * "up" from its parent frame, so the copy's gradient and scanlines sit level with the city's
 * exactly as the real disc's do. Seated on the ray to the real sun and scaled by (its distance
 * / the sun's), it projects to the same pixels. Hidden outside the carry.
 */
function createSunCopy(uniforms) {
    const uEnergy = uniform(0.45);
    const uReveal = uniform(0.62);
    const { mesh } = createSynthwaveSunTSL(uniforms.uTime, uEnergy, { uReveal });
    mesh.name = 'great-hole-sun-copy';
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.uEnergy = uEnergy;
    mesh.userData.uReveal = uReveal;
    return mesh;
}

// Chapter-local multiplier on a manager-driven opacity bridge: the environment manager writes
// the crossfade weight into `value` and records it as `__odysseyBaseOpacity`, so scaling from
// the base never compounds across frames.
function scaleBridge(uOpacity, factor) {
    if (!uOpacity) return;
    uOpacity.value = (uOpacity.__odysseyBaseOpacity ?? 1) * factor;
}

function createLensingStarfield(uniforms, count = CH7_STARFIELD.count) {
    // A full far shell behind everything — the ch7 post lens bends it round the shadow.
    const { mesh } = createLensingStarfieldTSL(uniforms.uTime, { count });
    mesh.name = 'lensing-starfield';
    return mesh;
}

export function createBlackHoleTranscendenceEnvironment(options = {}) {
    return runChapterSteps(buildBlackHoleTranscendenceEnvironmentSteps(options));
}

/**
 * The chapter's build in steps (shared/chapter-build-steps.js): the create above runs it straight
 * through; a build made while the map is on screen pauses it between the sky, the hole and its
 * fields. The group is returned, not added anywhere.
 * @param {object} [options] quality settings (particleCount, qualityTier)
 * @returns {Generator<void, THREE.Group, unknown>}
 */
export function* buildBlackHoleTranscendenceEnvironmentSteps(options = {}) {
    const group = new THREE.Group();
    group.name = 'black-hole-transcendence-environment';
    group.userData.chapterId = 7;
    const tier = pickByQualityTier(options, CH7_QUALITY_TIERS);
    group.userData.qualityTier = tier;

    // TSL uniform nodes (shared into the .tsl builders). They expose `.value`, so
    // update() (`uniforms.uTime.value = ...`) ticks them.
    const uniforms = {
        uTime: uniform(0),
        uEnergy: uniform(0.4),
    };
    group.userData.uniforms = uniforms;

    const chapterRange = getChapterPathRange(7);
    const chapterCenterY = chapterRange?.center.y
        ?? (BLACK_HOLE_TRANSCENDENCE_CONFIG.yStart + BLACK_HOLE_TRANSCENDENCE_CONFIG.yEnd) / 2;

    // Always set the chapter bounds so downstream consumers (getChapterAtPosition,
    // opacity blending) never see undefined, even if the path lookup fails.
    group.userData.yStart = chapterRange?.start.y ?? BLACK_HOLE_TRANSCENDENCE_CONFIG.yStart;
    group.userData.yEnd = chapterRange?.end.y ?? BLACK_HOLE_TRANSCENDENCE_CONFIG.yEnd;

    // 0. Deep space: THE SAME SKY AS CHAPTER 6 (all-angles pass, 2026-10-18). The chapter's own
    // dome was a near-black noise field, so every view turned away from the hole was an empty
    // void, and the Milky Way the traveller had just crossed under vanished at the 6->7 seam.
    // Chapter 6's baked sky (cached, and once baked the very texture chapter 6 shows) carries the
    // band on in the same world direction — seated on the eye each frame, so it hangs at
    // infinity — and the post lens bends it round the hole. One texture fetch per pixel, where
    // the old dome ran five octaves of noise across the whole frame.
    const voidOpacity = uniform(1);
    const { mesh: voidDome } = createBakedVoidSkyTSL(uniforms.uTime, uniforms.uEnergy, voidOpacity);
    voidDome.name = 'ch7-void-dome';
    voidDome.frustumCulled = false;
    voidDome.material.uniforms = { uOpacity: voidOpacity }; // ecotone crossfade bridge
    group.add(voidDome);
    group.userData.voidDome = voidDome;
    yield;

    // 0b. Far starfield shell (behind the hero; the post lens bends it).
    const lensingStarfield = createLensingStarfield(uniforms, tier.stars);
    group.add(lensingStarfield);
    group.userData.lensingStarfield = lensingStarfield;
    yield;

    // 1. The great hole — the one hero, camera-locked in update().
    const distantHole = createGreatHole(uniforms, tier);
    if (!readPaintedHoleFlag()) {
        const lens = yield* createGreatHoleLensSteps({
            shadowRadius: CH7_GREAT_HOLE.shadowRadius,
            uReveal: uniform(0),
            quality: tier === CH7_QUALITY_TIERS.low ? 'low' : 'high',
            // (`arrival`: it draws how far the hole had caught fire when chapter 6's omen handed
            // it over, odyssey-great-hole-handover.js. Whole, it is the lens as it was.)
            arrival: true,
        });
        lens.mesh.visible = false;
        distantHole.userData.face.add(lens.mesh);
        distantHole.userData.lens = lens;
        // The plunge's band is the traced disk's own gas, drawn flat (the lens hands the hole to it
        // at CH7_TRACED_HOLE): the old painted band's lanes and colours changed the look mid-dive.
        const { diskPivot, disk: paintedDisk, uDiskFade } = distantHole.userData;
        const band = lens.createBand({ uFade: uDiskFade });
        band.mesh.visible = false;
        diskPivot.remove(paintedDisk);
        paintedDisk.geometry.dispose();
        paintedDisk.material.dispose();
        diskPivot.add(band.mesh);
        distantHole.userData.disk = band.mesh;
    }
    group.add(distantHole);
    group.userData.distantHole = distantHole;
    group.userData.eventHorizon = distantHole.userData.face;

    // B4 HOOK: world-space centre of the camera-locked hero, refreshed every frame by
    // update(); the ch7 post lens projects it to centre the warp. `lensRadius` (world units)
    // rides on the same Vector3 so the lens can size itself to the PROJECTED shadow.
    group.userData.lensWorldPos = new THREE.Vector3(0, 120, -900);
    group.userData.lensWorldPos.lensRadius = CH7_GREAT_HOLE.shadowRadius;
    yield;

    // Drifting dust hugging the corridor (re-centred on the camera in update()).
    const dustCount = Math.floor((options.particleCount
        ? Math.min(CH7_CORRIDOR_DUST_SETTINGS.maxCount, Math.floor(options.particleCount * 2.0))
        : 720) * tier.dust);
    const { mesh: corridorDust, uniforms: dustUniforms } = createCorridorDustTSL(uniforms.uTime, dustCount);
    corridorDust.name = 'corridor-violet-dust';
    group.add(corridorDust);
    group.userData.corridorDust = corridorDust;
    corridorDust.userData.flowUniforms = dustUniforms;
    yield;

    // P2-E: retired orphaned transcendence-shards (previously fixed at [272, 1356.7, -1993.2],
    // 720-880 u off-course from every Fold orb). Keeps createTranscendenceShardsTSL exported in
    // .tsl.js while saving a dead instanced draw and per-frame uniform update.
    group.userData.shards = null;

    // The 7->8 carry's sun copy and the real Retrosun's stage (computed once: the layout is
    // fixed by the time chapters are created).
    const sunCopy = createSunCopy(uniforms);
    group.add(sunCopy);
    group.userData.sunCopy = sunCopy;
    group.userData.retrosunStage = resolveRetrosunStage();
    if (group.userData.retrosunStage) sunCopy.quaternion.copy(group.userData.retrosunStage.quaternion);
    yield;

    // Infall embers — matter in the disk plane, parented to the disk pivot so they orbit
    // IN the band (their authored orbit plane is local XZ; +90° about X lays it onto the
    // pivot's XY disk plane), scaled from their authored ~70-260 u radii onto the disk's.
    const emberCount = Math.floor((options.particleCount ? Math.floor(options.particleCount * 1.6) : 520)
        * tier.embers);
    const { mesh: infallEmbers } = createInfallEmberFieldTSL(uniforms.uTime, emberCount);
    infallEmbers.rotation.x = Math.PI / 2;
    infallEmbers.scale.setScalar(CH7_GREAT_HOLE.emberScale);
    distantHole.userData.diskPivot.add(infallEmbers);
    group.userData.infallEmbers = infallEmbers;

    // Anchor the whole environment to the path's FULL centre (x/y/z), not just Y.
    if (chapterRange?.center) {
        group.position.set(chapterRange.center.x, chapterCenterY, chapterRange.center.z);
    } else {
        group.position.y = chapterCenterY;
    }

    // Space has no atmospheric fog (backlog #3): disable it on EVERY material so the hero
    // reads at full contrast. Guarded by tests/unit/odyssey-chapter-fog-optout.test.js.
    group.traverse((child) => {
        if (!child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => { m.fog = false; });
    });

    return group;
}

/**
 * Pose the hero `lockDepth` ahead of the camera on the CAMERA'S basis (screen-right,
 * screen-up, toward-eye) so the shadow is square to the eye and the disk band reads across
 * the frame whatever the spline does — including the near-vertical climb, where the old
 * world-up `lookAt` basis degenerated. Writes the world centre into `lensWorldPos`.
 */
export function poseGreatHole(group, camera, glide = 0, fall = null, ride = null) {
    const { distantHole } = group.userData;
    if (!distantHole || !camera?.position) return false;
    const fallState = fall ?? blackHoleFallAtRest();
    // Grown: in the fall, or already looming on the run-in before it (CH7_APPROACH).
    const grown = fallState.active || fallState.alpha > CH7_FALL.restAlpha + 1e-9;
    // THE FALL: as the hole grows it recedes along the view axis just enough to keep its near
    // surface clear of the rail and nodes, and eases onto the axis (resolveBlackHoleFallDepth).
    const depth = grown ? resolveBlackHoleFallDepth(fallState.alpha) : GREAT_HOLE_LOCK.lockDepth;
    resolveGreatHoleFallPosition(camera, _heroWorld, depth, fallState.centring);
    // THE 7->8 GLIDE: off the lock onto the Retrosun's direction, at the lock's distance (so the
    // shadow keeps its angular size, which is also the sun disc's). The target is held within
    // maxOffAxis of the view axis so the hero can never leave the frame.
    const sunWorld = group.userData.retrosunStage?.position;
    if (glide > 0 && sunWorld) {
        _lockDir.copy(_heroWorld).sub(camera.position);
        const lockDist = _lockDir.length();
        resolveSunCarryAxis(camera, sunWorld, glide, _lockDir);
        _heroWorld.copy(camera.position).addScaledVector(_lockDir, lockDist);
    }
    // The hero's scale: the shadow subtends the fall's angular radius from the eye (exactly 1 at
    // rest, where the lock already subtends it).
    const ownDistance = _heroWorld.distanceTo(camera.position);
    const ownScale = grown
        ? Math.max(1e-3, (ownDistance * Math.sin(fallState.alpha)) / CH7_GREAT_HOLE.shadowRadius)
        : 1;
    // ONE HOLE ACROSS TWO CHAPTERS (`ride`, resolveGreatHoleRide): still on its way here from
    // where it was last shown, this far off its own place and its own size there.
    if (ride) _heroWorld.set(_heroWorld.x + ride.x, _heroWorld.y + ride.y, _heroWorld.z + ride.z);
    const heroDistance = ride ? _heroWorld.distanceTo(camera.position) : ownDistance;
    const heroScale = ride ? ownScale * Math.exp(ride.grow) : ownScale;
    group.userData.lensWorldPos?.copy(_heroWorld);
    distantHole.scale.setScalar(heroScale);
    group.userData.heroScale = heroScale;
    const windowUniforms = distantHole.userData.singularity;
    if (windowUniforms?.uEyeZ) windowUniforms.uEyeZ.value = heroDistance / heroScale;
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    // The group is translated but not rotated, so world → local is a subtract.
    distantHole.position.copy(_heroWorld).sub(group.position);
    // Face pivot +Z toward the eye: basis (right, up, back) with back from the hero to the eye.
    _back.copy(camera.position).sub(_heroWorld).normalize();
    _right.crossVectors(_up, _back).normalize();
    _up.crossVectors(_back, _right).normalize();
    _basis.makeBasis(_right, _up, _back);
    distantHole.quaternion.setFromRotationMatrix(_basis);
    // NO PRECESSION (2026-12-07). The hero turned slowly about the view axis by the clock (up to
    // 3.4 degrees), and chapter 6's omen, which hands the hole over to this one at the 6->7 seam,
    // never did: the disk turned by however far the clock had got in the frame the two swapped
    // (1.1 degrees half a minute into a session). Olov: "som kind of small reshape at one certain
    // point, like something locks and it changes the shape and alignment a little". Both are
    // seated the same way now, so the swap is invisible.
    return true;
}

/**
 * Where ch7's shadow takes over from ch6's omen shadow: the omen's handoff completes at the
 * 6->7 seam's start (ch7Start - ch6's seam half-width; cosmic-expanse.js
 * resolveOmenHandoffWindow), and this chapter is only drawn past it — so exactly one opaque
 * shadow covers the hole at every progress, and the two coincide where they swap.
 */
const _blendCamera = new THREE.PerspectiveCamera();
/**
 * The camera the hero locks to: the held free-look camera, or the view without the mouse's look
 * around (resolveHeroSeatCamera), slerped onto the live gaze by `toLive`.
 * @param {THREE.Camera} camera the render camera (its userData.heroCamera set while free-looking,
 *   its userData.aimCamera while the mouse's look around is off centre)
 * @param {number} toLive 0 = the held direction, 1 = the live gaze
 */
export function resolveFallLockCamera(camera, toLive) {
    const held = resolveHeroSeatCamera(camera);
    if (held === camera || !held) return camera;
    if (!(toLive > 0)) return held;
    if (toLive >= 1) return camera;
    _blendCamera.position.copy(camera.position);
    _blendCamera.quaternion.copy(held.quaternion).slerp(camera.quaternion, toLive);
    _blendCamera.updateMatrixWorld(true);
    return _blendCamera;
}

const _closeUpCamera = new THREE.PerspectiveCamera();
/**
 * The camera the hero locks to in an orb's close-up (2026-11-25, the deep chapters audit, S2):
 * the rail's view (the board's `userData.railCamera`), eased in by `userData.closeUp`, so the hole
 * stands where the rail's view has it, beside the orb the close-up aims at, not behind its glass.
 * `release` (the fall's portal) hands the lock back to the live gaze as the tunnel opens.
 * @param {THREE.Camera} camera the render camera
 * @param {number} release 0..1
 * @returns {THREE.Camera}
 */
export function resolveCloseUpLockCamera(camera, release = 0) {
    const rail = camera?.userData?.railCamera;
    const opened = Math.min(1, Math.max(0, release));
    const w = Math.min(1, Math.max(0, camera?.userData?.closeUp ?? 0)) * (1 - opened);
    if (!rail || !(w > 0) || camera?.userData?.heroCamera) return camera;
    if (_closeUpCamera.fov !== camera.fov || _closeUpCamera.aspect !== camera.aspect
        || _closeUpCamera.near !== camera.near || _closeUpCamera.far !== camera.far) {
        _closeUpCamera.fov = camera.fov;
        _closeUpCamera.aspect = camera.aspect;
        _closeUpCamera.near = camera.near;
        _closeUpCamera.far = camera.far;
        _closeUpCamera.updateProjectionMatrix();
    }
    _closeUpCamera.position.lerpVectors(camera.position, rail.position, w);
    // From the view without the mouse's look around (eased onto the live gaze as the window
    // opens, as resolveFallLockCamera does, so the hand-back at w = 0 meets it).
    const aim = camera?.userData?.aimCamera;
    _closeUpCamera.quaternion.copy(aim ? aim.quaternion : camera.quaternion);
    if (aim && opened > 0) _closeUpCamera.quaternion.slerp(camera.quaternion, opened);
    _closeUpCamera.quaternion.slerp(rail.quaternion, w);
    _closeUpCamera.updateMatrixWorld(true);
    return _closeUpCamera;
}

const _holePlace = new THREE.Vector3();
const _holeTarget = {
    x: 0, y: 0, z: 0, radius: 0,
};
const _holeRide = {
    x: 0, y: 0, z: 0, grow: 0,
};

/**
 * How far the hole still is from the place and size poseGreatHole has just given it, on its way
 * there from where the hole was last shown (odyssey-great-hole-handover.js); null once it is there.
 * A glide starts when this chapter takes the hole over from chapter 6's omen, and on a player's
 * move to an orb; only while the hole is an object in the sky (inside it there is no place to
 * glide from). Where the hole is shown settled, or nobody showed it last frame, there is none.
 */
function resolveGreatHoleRide(group, moved, settled, fall, time, seconds, glideSeconds) {
    const { distantHole } = group.userData;
    const glide = group.userData.holeGlide ?? (group.userData.holeGlide = createGreatHoleGlide());
    const before = settled ? null : greatHolePlaceShown(time);
    if (!before) {
        endGreatHoleGlide(glide);
    } else if ((before.by !== 7 || moved) && !fall.active) {
        _holePlace.copy(distantHole.position).add(group.position);
        _holeTarget.x = _holePlace.x;
        _holeTarget.y = _holePlace.y;
        _holeTarget.z = _holePlace.z;
        _holeTarget.radius = CH7_GREAT_HOLE.shadowRadius * (group.userData.heroScale ?? 1);
        startGreatHoleGlide(glide, before, _holeTarget, glideSeconds);
    } else {
        advanceGreatHoleGlide(glide, seconds);
    }
    const left = greatHoleGlideLeft(glide);
    if (!(left > 0)) return null;
    _holeRide.x = glide.x * left;
    _holeRide.y = glide.y * left;
    _holeRide.z = glide.z * left;
    _holeRide.grow = glide.grow * left;
    return _holeRide;
}

/**
 * THE LENS GOES ON WITH THE HOLE (2026-12-07). Chapter 6's omen bends the sky round itself
 * (OMEN_LENS: 0.45 over a reach of 0.6 by the lock), and the board stops reading its lens target
 * the frame chapter 7's shadow takes the hole over, at the start of the 6->7 seam. Chapter 7's
 * target carried no strength of its own, and the post's lens for chapter 7 rises with the
 * director's chapter-7 weight, which is nil at the start of that seam: the bend of the sky fell from
 * 0.45 to nothing in half a second after the swap (and its reach from 0.6 to the whole frame), then
 * grew back across the seam. Olov: "it also have som kind of small reshape at one certain point,
 * like something locks and it shanges the shape and alignment a little". Chapter 7's target now
 * carries the omen's whole lens on to chapter 7's start, where chapter 7's own (fully present there:
 * the director's weight is on the staggered schedule) has come up to it, and lets go of it over the
 * seam's second half. The post takes the larger of the two, so the swap changes nothing, and past
 * chapter 7's start chapter 7's own is the larger: the dive's lens is as it was.
 * @param {number} progress the camera's progress on the path
 * @param {number[]} chapterPositions
 * @returns {number} 0..1, the share of the omen's full lens (1 to chapter 7's start, 0 by the seam's end)
 */
export function greatHoleLensCarry(progress, chapterPositions) {
    const ch7Start = chapterPositions?.[6];
    if (!Number.isFinite(progress) || !Number.isFinite(ch7Start)) return 0;
    const seamWidth = getChapterTransitionForChapter(6)?.seamWidth ?? 0.0222;
    if (!(seamWidth > 0)) return 0;
    return 1 - THREE.MathUtils.smoothstep(progress, ch7Start, ch7Start + seamWidth);
}

function resolveShadowTakeover(chapterPositions) {
    const ch7Start = chapterPositions?.[6];
    if (!Number.isFinite(ch7Start)) return null;
    return ch7Start - (getChapterTransitionForChapter(6)?.seamWidth ?? 0.0222);
}

/**
 * THE WARP DRIVE (overhaul 2026-10-20). Olov: "how do we really make it feel like we are in a warp
 * going into the black hole?" Inside the hole the tunnel used to stream at a fixed clock rate, so a
 * glide between orbs looked exactly like sitting still. The drive measures how fast the eye travels
 * along the path (progress per second, against one orb spacing per glide), eases that into a
 * throttle — a quick rise as a glide starts, a slower release as it lands — and integrates the
 * tunnel's PHASE from it on the CPU (a closed form may never multiply the clock by a changing
 * rate: four minutes in, a rate change would jump the phase by radians per frame). Parked at an
 * orb the warp cruises; every glide punches it.
 */
export const CH7_WARP_DRIVE = Object.freeze({
    /** Progress per second that reads as a full glide (one ch7 orb spacing, ~0.0113 p, per ~0.93 s). */
    refSpeed: 0.012,
    /** Throttle while parked, as a share of the full drive. */
    cruise: 0.35,
    /** Ease time constants (s): the punch arrives fast, the coast is slower. */
    rise: 0.12,
    release: 0.7,
    /** Phase rate (tunnel radii-ish per second) = base + gain * throttle^2. */
    base: 0.6,
    gain: 3.4,
    /** The phase wraps here. (The fold does not follow the wrap: its places are not periodic along
     * the way, so inside it travels on the drive's steps summed, see `foldPhase` in the update.)
     * The closing sky's abyss stirs on it (CH7_CLOSING_SKY.stir): 1280 x 0.05 = 64, one whole
     * period of the lattice noise, so the wrap is seamless there (at 2048 it stepped once per
     * half hour or so of drive). */
    wrap: 1280,
    /** A progress jump larger than this in one frame is a teleport (map jump), not travel. */
    teleport: 0.02,
});

/**
 * Advance the warp drive one frame (pure: all state lives in `state`).
 * @param {{ lastProgress?: number, glide?: number, throttle?: number, phase?: number }} state
 * @param {number} delta seconds
 * @param {number|null} progress the eye's path progress
 * @param {number} warp the fall's warp envelope (0 outside the tunnel)
 * @param {{ reducedMotion?: boolean, override?: number|null }} [opts]
 */
export function advanceWarpDrive(state, delta, progress, warp, opts = {}) {
    const D = CH7_WARP_DRIVE;
    const dt = Math.min(0.1, Math.max(0, Number.isFinite(delta) ? delta : 0));
    let speed = 0;
    if (Number.isFinite(state.lastProgress) && Number.isFinite(progress) && dt > 0) {
        const step = Math.abs(progress - state.lastProgress);
        speed = step > D.teleport ? 0 : step / dt;
    }
    state.lastProgress = Number.isFinite(progress) ? progress : state.lastProgress;
    const target = Math.min(1.6, speed / D.refSpeed);
    const glide = Number.isFinite(state.glide) ? state.glide : 0;
    const tau = target > glide ? D.rise : D.release;
    state.glide = glide + (target - glide) * (1 - Math.exp(-dt / tau));
    let throttle = (Number.isFinite(warp) ? warp : 0) * (D.cruise + (1 - D.cruise) * state.glide);
    if (Number.isFinite(opts.override)) throttle = (Number.isFinite(warp) ? warp : 0) * opts.override;
    if (opts.reducedMotion) throttle = Math.min(throttle, (Number.isFinite(warp) ? warp : 0) * D.cruise * 0.6);
    state.throttle = throttle;
    const phase = Number.isFinite(state.phase) ? state.phase : 0;
    state.phase = (phase + dt * (D.base + D.gain * throttle * throttle)) % D.wrap;
    return state;
}

/**
 * THE TRACED HOLE CARRIES THE DIVE (2026-10-31; 2026-11-02). Chapter 6's omen and the great hole are one
 * hole: the same traced lens round the same shadow, in the same pose, so the 6->7 hand-over changes
 * nothing. Until 2026-11-02 the eye had to stay outside the lens's march sphere, which it left at
 * ~12.9 deg of hole, and the dive was handed to painted parts (a razor ring on the silhouette, a
 * flat band, embers): the bent light went flat exactly as the hole filled the frame. The lens now
 * works with the eye inside (GREAT_HOLE_LENS_CARRIER), so the traced hole carries the whole dive:
 * the disk arching over and under the shadow as it sweeps through edge-on, its gas fading as it
 * has swept past (the fall's `band`), and the photon ring riding the silhouette out past the
 * frame's edges (~51 deg of hole on a 16:9 frame), gone between `ringFrom` and `ringTo` degrees.
 * `?odysseyPaintedHole=1` builds the painted hole and keeps it throughout.
 */
// P1-E: keep the traced incandescent photon ring blazing right to the viewport corners as the
// eye crosses the event horizon.
export const CH7_TRACED_HOLE = Object.freeze({ ringFrom: 62, ringTo: 71.5 });

function readPaintedHoleFlag() {
    if (typeof window === 'undefined' || !window.location?.search) return false;
    const value = new URLSearchParams(window.location.search).get('odysseyPaintedHole');
    return value === '1' || value === 'true';
}

/**
 * THE ROOM IS HELD IN THE WORLD (odyssey-fold-rooms.js CH7_FOLD_HOLD): the room keeps an
 * orientation of its own, which follows the hole's (the view's) only as far as followFoldRoom
 * says, and the view's turn into the room's frame is written into `turn` (a Matrix3 for the
 * fold's rays, which have +z ahead). On the way out the turn eases onto none, so the hall runs
 * straight into the mouth. Locked to the view under reduced motion and across a jump on the map.
 */
function holdFoldRoom(group, viewQuaternion, delta, progress, { locked, exit, turn }) {
    if (!viewQuaternion || !turn) return;
    const hold = group.userData.foldHold
        ?? (group.userData.foldHold = { room: new THREE.Quaternion(), live: false, progress: null });
    const jumped = Number.isFinite(hold.progress) && Number.isFinite(progress)
        && Math.abs(progress - hold.progress) > CH7_WARP_DRIVE.teleport;
    hold.progress = progress;
    if (!hold.live || locked || jumped) {
        hold.room.copy(viewQuaternion);
        hold.live = true;
    } else {
        const lag = THREE.MathUtils.radToDeg(hold.room.angleTo(viewQuaternion));
        if (lag > 1e-4) hold.room.slerp(viewQuaternion, 1 - (followFoldRoom(lag, delta) / lag));
    }
    _roomTurn.copy(hold.room).invert().multiply(viewQuaternion);
    if (exit > 0) _roomTurn.slerp(_noTurn, Math.min(1, exit));
    const e = _roomMatrix.makeRotationFromQuaternion(_roomTurn).elements;
    // The turn among rays with +z ahead: the hole's own have +z toward the eye.
    turn.set(
        e[0],
        e[4],
        -e[8],
        e[1],
        e[5],
        -e[9],
        -e[2],
        -e[6],
        e[10],
    );
}

/** `?odysseyCh7Fold=0|1`: hold the fold off or on inside the hole (A/B captures and timing). */
function readCh7FoldOverride() {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const value = Number.parseFloat(new URLSearchParams(window.location.search).get('odysseyCh7Fold'));
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
}

function readCh7ThrottleOverride() {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const value = Number.parseFloat(new URLSearchParams(window.location.search).get('odysseyCh7Throttle'));
    return Number.isFinite(value) ? Math.max(0, Math.min(1.6, value)) : null;
}

export function updateBlackHoleTranscendenceEnvironment(group, delta, time, camera, ...updateArgs) {
    const [cameraProgress = null, directorState = null] = updateArgs;
    const chapterPositions = getActiveOdysseyChapterPositions();
    const carry = resolveSunCarry(cameraProgress, chapterPositions);
    const fall = resolveBlackHoleFall(cameraProgress, chapterPositions);
    group.userData.fall = fall;
    const { uniforms } = group.userData;
    if (uniforms?.uTime) {
        uniforms.uTime.value = time;
    }
    if (uniforms?.uEnergy) {
        const audioEnergy = directorState
            ? THREE.MathUtils.clamp((directorState.energy || 0) * 0.62 + (directorState.bass || 0) * 0.38, 0, 1)
            : null;
        uniforms.uEnergy.value = audioEnergy === null
            ? 0.4 + Math.sin(time * 0.45) * 0.2
            : 0.3 + audioEnergy * 0.7 + (directorState.beatPulse || 0) * 0.1;
    }

    const { voidDome } = group.userData;
    if (voidDome) {
        if (camera?.position) {
            voidDome.position.set(
                camera.position.x - group.position.x,
                camera.position.y - group.position.y,
                camera.position.z - group.position.z,
            );
        }
        // Inside the singularity the window covers every pixel: the deep-space dome behind it is
        // only depth-rejected fill, so it stops drawing.
        voidDome.visible = fall.inside < 0.999;
    }

    // ── CAMERA-LOCK THE HERO ─────────────────────────────────────────────────────
    // The HERO camera while the eye looks around freely (OdysseyBoardController
    // _syncHeroCamera): the lock holds the direction it had when the look began instead of
    // following the gaze — while the hole is an object in the sky. As its window opens the
    // hold eases onto the gaze: inside, the tunnel is wherever the eye looks (and the dome and
    // far stars stop drawing on exactly that promise). Identical to the render camera otherwise.
    // THE HOLE HANGS IN ONE PLACE (odyssey-great-hole-place.js): seated on the line to its one place in
    // the world up to orb 48, and eased onto that lock across the run-in to the mouth. Moved with the
    // eye's carry on chapter 6's longer rail (path-utils resolveRailCarry), as chapter 6 draws it.
    const hangPlace = greatHoleHangs() && camera?.isCamera
        ? resolveGreatHolePlace(chapterPositions, _hangPlace, resolveRailCarry(camera, cameraProgress, _hangCarry))
        : null;
    const lockCamera = resolveGreatHoleHangingSeat(
        resolveFallLockCamera(resolveCloseUpLockCamera(camera, fall.portal), fall.portal),
        hangPlace,
        greatHoleRelease(cameraProgress, chapterPositions),
        _hangSeat,
        camera?.up,
    );
    const posed = poseGreatHole(group, lockCamera, carry?.glide ?? 0, fall);
    if (!posed && group.userData.distantHole) {
        // No-camera fallback (smoke tests): a slow precession in place.
        group.userData.distantHole.rotation.z -= delta * 0.025;
    }

    // ── ONE OPAQUE SHADOW, AND THE 7->8 CARRY ────────────────────────────────────
    const { distantHole, sunCopy } = group.userData;
    const hero = distantHole?.userData;
    const open = carry?.open ?? 0;
    // ONE HOLE ACROSS TWO CHAPTERS (odyssey-great-hole-handover.js): what the journey's camera
    // did this frame, and how far the hole's arrival has come. Chapter 6 follows that in time and
    // this lens draws the same beats, so the hole taking over here is the hole that was there.
    // Whole without a journey, where it is shown settled, and where chapter 6 is not showing it.
    const journey = readGreatHoleMove(group.userData, camera, time);
    const settled = journey.settles || greatHoleShownSettled(time);
    const holeArrival = greatHoleArrivalAt(settled ? GREAT_HOLE_WHOLE : greatHoleBeatsShown(time));
    // (The painted hole, `?odysseyCh7PaintedHole=1`, has no arrival: its shadow is always whole.)
    const shadowShare = hero?.lens ? Math.max(1e-3, Math.sqrt(holeArrival.shadow)) : 1;
    let drawsHole = false;
    if (hero?.horizon) {
        const takeover = resolveShadowTakeover(chapterPositions);
        // ...and across the 7->8 window the tunnel's mouth opens from the vanishing point; once it
        // has passed the frame's edges the window is gone.
        hero.horizon.visible = (!Number.isFinite(cameraProgress) || takeover === null
            || cameraProgress > takeover) && open < 0.999;
        drawsHole = hero.horizon.visible;
        // Re-asserted until the environment manager honours `odysseyFadeExempt` (until then
        // it still writes a crossfade opacity into this material every frame of a seam).
        if (hero.horizon.material) hero.horizon.material.opacity = 1;
        // The shadow's share of its full size (it opens in the dark: greatHoleArrivalAt).
        hero.horizon.scale.setScalar(shadowShare);
    }
    // IT STARTS WHERE IT WAS SHOWN. A move to an orb past the seam (to 47 or 48, or between
    // them) jumps the rail in one frame while the eye glides there, and this hole stood at once
    // at its new place and size: chapter 6's omen swapped for it 18 % larger and 7 % of the
    // frame's height away. It glides there from where the hole was last shown, by either chapter.
    if (posed && journey.live && drawsHole) {
        const glideSeconds = greatHoleGlideSeconds(camera);
        const ride = resolveGreatHoleRide(group, journey.moved, settled, fall, time, delta, glideSeconds);
        if (ride) poseGreatHole(group, lockCamera, carry?.glide ?? 0, fall, ride);
        _holePlace.copy(distantHole.position).add(group.position);
        showGreatHolePlace(7, _holePlace, CH7_GREAT_HOLE.shadowRadius * (group.userData.heroScale ?? 1), time);
    }
    // The post lens shrinks with the hole: no warp — and no bloom mask — around the new sun. It
    // also grows with the fall (the shadow's world radius scales with the hero), and `portal`
    // tells the post pass to stop masking bloom where the shadow has become the tunnel window.
    if (group.userData.lensWorldPos) {
        group.userData.lensWorldPos.lensRadius = CH7_GREAT_HOLE.shadowRadius
            * (group.userData.heroScale ?? 1) * (1 - open);
        group.userData.lensWorldPos.portal = fall.portal;
        // The omen's bend of the sky, carried on from the swap (greatHoleLensCarry).
        group.userData.lensWorldPos.lensStrength = OMEN_LENS.to * greatHoleLensCarry(cameraProgress, chapterPositions);
        group.userData.lensWorldPos.lensReach = OMEN_LENS.reach;
    }
    const windowUniforms = hero?.singularity;
    // The warp drive: travel speed -> throttle -> the tunnel's phase (see advanceWarpDrive).
    const drive = group.userData.warpDrive ?? (group.userData.warpDrive = {});
    if (group.userData.throttleOverride === undefined) {
        group.userData.throttleOverride = readCh7ThrottleOverride();
    }
    // (On the world measure: the fold's longer rail covers more world per unit of progress.)
    advanceWarpDrive(drive, delta, foldStretchMeasure(cameraProgress, chapterPositions), fall.warp, {
        // Settings > Reduce motion or the system's, as the chapter camera reads it (the system's
        // alone, re-queried every frame, missed the in-game setting).
        reducedMotion: prefersReducedMotion(),
        override: group.userData.throttleOverride,
    });
    if (windowUniforms) {
        windowUniforms.uPortal.value = fall.portal;
        windowUniforms.uWarp.value = fall.warp;
        // The mouth grows to 80 deg: past the corners of a 70 deg-FOV frame.
        windowUniforms.uOpen.value = open * CH7_EXIT_MOUTH_MAX;
        if (windowUniforms.uPhase) windowUniforms.uPhase.value = drive.phase;
        // THE CROSSING: the closing sky travels with the drive until the fold begins, then holds
        // still while the fold travels on; back out of the fold, it moves again.
        if (windowUniforms.uTunnelPhase) {
            if (!((fall.fold ?? 0) > 0.001) || !Number.isFinite(drive.frozenPhase)) drive.frozenPhase = drive.phase;
            windowUniforms.uTunnelPhase.value = drive.frozenPhase;
        }
        if (windowUniforms.uThrottle) windowUniforms.uThrottle.value = drive.throttle;
        // The last ring of starlight, closing on the middle of the view (odyssey-closing-sky.tsl.js).
        if (windowUniforms.uRing) windowUniforms.uRing.value = fall.ring ?? CH7_FALL.ringOpen;
        // ...on its own clock: the chapter's taken modulo a period every term of the ring divides,
        // so it looks the same at any hour of a session (odyssey-closing-sky.tsl.js).
        if (windowUniforms.uSkyClock) windowUniforms.uSkyClock.value = closingSkyClock(time);
        // THE FOLD: the other dimension past the horizon; still under reduced motion.
        if (group.userData.foldOverride === undefined) group.userData.foldOverride = readCh7FoldOverride();
        const { foldOverride } = group.userData;
        if (windowUniforms.uFold) {
            windowUniforms.uFold.value = Number.isFinite(foldOverride)
                ? foldOverride * (fall.portal > 0 ? 1 : 0) : (fall.fold ?? 0);
        }
        if (windowUniforms.uMotion) windowUniforms.uMotion.value = prefersReducedMotion() ? 0 : 1;
        // THE ROOMS: the place of the fold at the eye's progress, the next one opening through
        // it between their orbs, the fold's clock, and the room held in the world.
        const foldNow = windowUniforms.uFold?.value ?? 0;
        // THE FOLD'S OWN TRAVEL. The drive's phase wraps (the old tunnel's rates were chosen so it
        // could), but the places are not periodic along the way: a wrap would throw the room the
        // eye is in somewhere else on one frame. Inside, the fold travels on the drive's steps
        // summed without a wrap (a stay of hours is still exact in a float), begun afresh each
        // time the eye comes in, at a place that depends on when.
        const driveStep = Number.isFinite(drive.lastPhase)
            ? ((drive.phase - drive.lastPhase) + CH7_WARP_DRIVE.wrap) % CH7_WARP_DRIVE.wrap : 0;
        drive.lastPhase = drive.phase;
        if (!(foldNow > 0)) {
            drive.foldPhase = null;
        } else {
            drive.foldPhase = (drive.foldPhase ?? ((Number.isFinite(time) ? Math.abs(time) : 0) % CH7_FOLD_ENTRY_SPAN))
                + driveStep;
            if (windowUniforms.uPhase) windowUniforms.uPhase.value = drive.foldPhase;
        }
        if (windowUniforms.room && foldNow > 0) {
            const r = resolveFoldRoom(cameraProgress, resolveFoldRoomAnchors(chapterPositions), chapterPositions);
            const u = windowUniforms.room;
            const still = prefersReducedMotion();
            // What is shown follows where the eye is on the clock (a trip between two orbs of the
            // chapter jumps the progress): the first frame inside takes the eye's room whole.
            const show = advanceFoldShow(
                group.userData.foldShow ?? (group.userData.foldShow = createFoldShow()),
                r,
                delta,
                { snap: !group.userData.foldShown },
            );
            group.userData.foldShown = true;
            u.placeA.value = show.from;
            u.placeB.value = show.to;
            u.morph.value = show.morph;
            // P2-D: softly harmonize the transition rim with the incoming room's palette and anchor
            // the opening door gently closer to the forward path axis (Tide/Hall stay dead center).
            const nextRoom = CH7_FOLD_ROOMS.find((room) => CH7_FOLD_PLACE_IDS[room.place] === show.to);
            if (u.tint && nextRoom?.cage) {
                u.tint.value.set(nextRoom.cage[0], nextRoom.cage[1], nextRoom.cage[2]);
            }
            const doorPull = (show.door[0] === 0 && show.door[1] === 0) ? 1 : 0.65;
            u.door.value.set(show.door[0] * doorPull, show.door[1] * doorPull, 1).normalize();
            u.exit.value = show.exit;
            u.straight.value = r.straight;
            u.pour.value = open * CH7_EXIT_MOUTH_MAX;
            const clock = resolveFoldClock(time, { still });
            u.mood.value.set(clock.mood[0], clock.mood[1], clock.mood[2]);
            u.event.value.set(clock.event, clock.eventAge, clock.eventSeed, clock.turns);
            u.flash.value = flashScale();
            holdFoldRoom(group, distantHole?.quaternion, delta, cameraProgress, {
                locked: still, exit: show.exit, turn: u.turn.value,
            });
        } else {
            group.userData.foldShown = false;
            if (group.userData.foldHold) group.userData.foldHold.live = false;
        }
    }
    // The post's radial rush (zoom blur) rides the same throttle, only inside the window and gone
    // before the mouth opens onto the city. In the fold, where every trip between orbs is now a ride
    // through the rooms, it is a breath of speed, not the hyperspace streaks the plunge outgrew.
    if (group.userData.lensWorldPos) {
        const calm = foldRushCalm(cameraProgress, windowUniforms?.uFold?.value ?? 0, chapterPositions);
        group.userData.lensWorldPos.rush = Math.min(1, drive.throttle) * fall.portal * (1 - open) * (1 - calm);
    }
    // The disk-plane crossing: the band's plane sweeps through edge-on (a razor line) and reopens.
    // Its outer edge is held in front of the eye (<= 0.85 of the hero's distance): left at its
    // physical 4.8 shadow radii, the disk passed BEHIND the camera once the hole outgrew ~12 deg
    // and its face became a cream floor under half the frame.
    if (hero?.diskPivot) {
        hero.diskPivot.rotation.x = -(Math.PI / 2 - fall.diskTilt);
        const heroScale = group.userData.heroScale ?? 1;
        const diskOuter = CH7_GREAT_HOLE.shadowRadius * CH7_GREAT_HOLE.diskOuter * heroScale;
        const heroDistance = group.userData.lensWorldPos && camera?.position
            ? group.userData.lensWorldPos.distanceTo(camera.position) : Infinity;
        hero.diskPivot.scale.setScalar(Math.min(1, (0.85 * heroDistance) / Math.max(1e-3, diskOuter)));
    }
    const fill = carry?.fill ?? 0;
    // Once the disk has swept past, the band, its fold arcs and the embers fade out with it.
    const band = (carry?.band ?? 1) * fall.band;
    const motifs = carry?.motifs ?? 1;
    // The photon ring brightens and warms into the new sun's limb; the thin band, its lensed
    // fold arcs and the infall embers collapse into the light; dust, shards and the far stars
    // are gone by the boundary, so no chapter-7 motif lingers over the city.
    if (hero?.uSwell) hero.uSwell.value = fill;
    // THE RING ON THE SILHOUETTE (2026-10-23). The photon ring lay in the plane through the hole's
    // centre, which is the shadow's edge only while the hole is small: a sphere's silhouette is
    // the circle of its tangent points, R cos(alpha) across and R sin(alpha) nearer the eye. From
    // ~20 deg the shadow hid the razor, and the plunge was a flat black disc growing over the
    // frame. The ring now rides the silhouette, a razor ~1.5 deg wide at any size, and sweeps out
    // past the frame's edges as the eye crosses — until the exit's mouth opens, where it swells
    // into the new sun's limb from the centre plane as before (at that swap it is past the frame's
    // edges or behind the shadow, so the move is never seen).
    if (hero?.photonRing) {
        const S = CH7_GREAT_HOLE.shadowRadius;
        const heroDistance = group.userData.lensWorldPos && camera?.position
            ? group.userData.lensWorldPos.distanceTo(camera.position) : Infinity;
        const sinA = Math.min(0.995, (S * (group.userData.heroScale ?? 1)) / Math.max(1e-3, heroDistance));
        // (Without a camera there is no silhouette to ride: the centre plane.)
        const onSilhouette = !(open > 0) && sinA > 1e-4;
        // A hair nearer the eye than the tangent points (0.4 % of the way), so the razor never
        // fights the shadow's depth at any size.
        const toPlane = onSilhouette ? (S / sinA) - (S * sinA) : 0;
        hero.photonRing.position.z = onSilhouette ? (S * sinA) + (0.004 * toPlane) : 0;
        hero.photonRing.scale.setScalar((onSilhouette ? Math.sqrt(1 - (sinA * sinA)) : 1) * (1 + fill * 0.08));
        // Drawn in toward the shadow as the hole grows: a razor where it sweeps past the edges.
        if (hero.uRazor) {
            const sizeDeg = THREE.MathUtils.radToDeg(Math.asin(sinA));
            hero.uRazor.value = onSilhouette
                ? 1 + (CH7_GREAT_HOLE.photonRazor * THREE.MathUtils.smoothstep(sizeDeg, 14, 40))
                : 1;
        }
    }
    // THE FAR DISK'S IMAGE IS A VIEW FROM OUTSIDE (overhaul 2026-10-20). The lensed halo spans 1-2.2
    // shadow radii: once the hole outgrows ~9 deg it would flood the frame with amber (the 6->7
    // gate read 100 luma at p 0.893), so it fades out by ~19 deg. The photon ring stays: on the
    // silhouette it is a razor at every size (it used to dim from 12 deg as a fat band).
    const holeDeg = THREE.MathUtils.radToDeg(fall.alpha ?? 0);
    const imageFade = 1 - THREE.MathUtils.smoothstep(holeDeg, 9, 19);
    // The traced hole carries the whole dive (CH7_TRACED_HOLE); the painted parts only without it.
    const tracer = hero?.lens;
    const traced = tracer ? 1 : 0;
    const painted = 1 - traced;
    if (tracer) {
        // The ring rides the silhouette out of the frame; the gas fades as the disk sweeps past.
        const ring = (carry?.band ?? 1)
            * (1 - THREE.MathUtils.smoothstep(holeDeg, CH7_TRACED_HOLE.ringFrom, CH7_TRACED_HOLE.ringTo));
        tracer.uniforms.reveal.value = ring;
        tracer.uniforms.gas.value = ring > 1e-3 ? Math.min(1, band / ring) : 0;
        // How far it has arrived (greatHoleArrivalAt): the hairline of starlight, the ring
        // catching, the front of the fire. Whole: the lens as it was composed.
        tracer.uniforms.fireFront.value = holeArrival.front;
        tracer.uniforms.ringFire.value = holeArrival.ringFire;
        tracer.uniforms.starlight.value = holeArrival.starlight;
        tracer.mesh.visible = !!hero.horizon?.visible && ring * holeArrival.lit > 0.002;
        // The eye goes in: the lens's carrier stays ahead of it.
        if (tracer.mesh.visible || band * painted > 0.002) {
            tracer.update(hero.diskPivot, delta, shadowShare, camera?.position ?? null);
        }
    }
    if (hero?.uDiskFade) hero.uDiskFade.value = band * painted;
    // With the traced hole the painted far-side arcs never draw: by the time it hands over they
    // have faded (the image is a view from outside, below). (Carrying them on past the hand-over,
    // 2026-11-01, brought back a ruled, target-like halo that is not the traced gas.)
    const arcs = band * imageFade * (tracer ? 0 : 1);
    scaleBridge(hero?.foldArcs?.[0]?.material?.uniforms?.uOpacity, arcs);
    scaleBridge(hero?.photonRing?.material?.uniforms?.uOpacity, painted);
    const {
        infallEmbers, corridorDust: dust, shards: shardMesh, lensingStarfield: stars,
    } = group.userData;
    // The embers belong to the plunge's painted disk: the traced gas has its own, and the sparks read
    // as dust on the lens while it is up.
    scaleBridge(infallEmbers?.material?.uniforms?.uOpacity, band * painted);
    scaleBridge(dust?.material?.uniforms?.uOpacity, motifs);
    scaleBridge(shardMesh?.material?.uniforms?.uOpacity, motifs);
    scaleBridge(stars?.material?.uniforms?.uOpacity, motifs);
    // Hidden outright once collapsed / gone, so nothing keeps drawing at zero.
    // (The traced lens reads the pivot's pose whether or not it is drawn.)
    if (hero?.diskPivot) hero.diskPivot.visible = band > 0.002;
    if (hero?.disk) hero.disk.visible = band * painted > 0.002;
    if (infallEmbers) infallEmbers.visible = band * painted > 0.002;
    hero?.foldArcs?.forEach((fold) => { fold.visible = arcs > 0.002; });
    if (hero?.photonRing) hero.photonRing.visible = painted > 0.002;
    if (dust) dust.visible = motifs > 0.002;
    if (shardMesh) shardMesh.visible = motifs > 0.002;
    // The far stars sit behind the window once inside: depth-rejected fill, so they stop drawing.
    if (stars) stars.visible = motifs > 0.002 && fall.inside < 0.999;

    // The sun copy fills the closing hole and hands the sun to chapter 8 (which draws the
    // identical disc) at carry.handedOver.
    const stage = group.userData.retrosunStage;
    if (sunCopy) {
        const copyVisible = !!(stage && distantHole && camera?.position) && fill > 0.001 && !carry?.handedOver;
        sunCopy.visible = copyVisible;
        if (copyVisible) {
            distantHole.getWorldPosition(_heroWorld);
            const heroDist = _heroWorld.distanceTo(camera.position);
            const sunDist = Math.max(1, stage.position.distanceTo(camera.position));
            sunCopy.position.copy(_heroWorld).sub(group.position);
            sunCopy.scale.setScalar(heroDist / sunDist);
            sunCopy.userData.uEnergy.value = resolveUrbanEnergy(time, directorState);
            sunCopy.userData.uReveal.value = resolveRetrosunReveal(cameraProgress);
            // Full strength once filled, independent of this chapter's crossfade weight: the
            // copy must match chapter 8's disc pixel for pixel at the hand-over.
            const copyOpacity = sunCopy.material?.uniforms?.uOpacity;
            if (copyOpacity) copyOpacity.value = fill;
        }
    }

    // Keep the streaming dust ahead of the eye on the camera's own basis, including the
    // near-vertical rail climb. A world-Z field used to slide beside/behind the camera.
    const { corridorDust } = group.userData;
    if (camera?.position && corridorDust) {
        corridorDust.position.set(
            camera.position.x - group.position.x,
            camera.position.y - group.position.y,
            camera.position.z - group.position.z,
        );
        // On the HERO camera's basis: the streaks stream along the direction of travel, so
        // looking around freely shows them running past instead of radiating from every view.
        corridorDust.quaternion.copy(lockCamera.quaternion);
    }
    const dustFlow = corridorDust?.userData?.flowUniforms;
    const dustWarp = dustFlow?.uWarp;
    if (dustWarp) {
        // The dust drifts as motes of light, and streaks only while the eye glides between orbs in
        // the fold (the warp drive's punch): not at rest, and no longer through the plunge, where
        // streaks out of the middle of the view made the closing sky a hyperspace tunnel again.
        const fold = windowUniforms?.uFold?.value ?? 0;
        const glide = THREE.MathUtils.smoothstep(group.userData.warpDrive?.throttle ?? 0, 0.5, 1.4);
        dustWarp.value = fall.warp * fold * glide;
    }
    if (dustFlow?.uShadowCos && dustFlow?.uShadowMask) {
        const coneAngle = (fall.inside ?? 0) > 0.5
            ? ((fall.ring ?? 0) * 1.04) + 0.03
            : ((fall.alpha ?? CH7_FALL.restAlpha) * 1.06) + 0.03;
        const shadowAngle = Math.min(Math.PI * 0.49, Math.max(0.03, coneAngle));
        dustFlow.uShadowCos.value = Math.cos(shadowAngle);
        dustFlow.uShadowMask.value = 1 - THREE.MathUtils.smoothstep(fall.fold ?? 0, 0.0, 0.35);
    }

    // Vertical shard drift runs in the TSL material; feed it the camera Y.
    const { shards } = group.userData;
    const shardDrift = shards?.userData?.driftUniforms;
    if (shardDrift?.uCameraY) {
        shardDrift.uCameraY.value = camera?.position?.y ?? group.position.y;
    }

    // THE STARS AT INFINITY (overhaul 2026-10-20), as the dome above and chapter 6's sky: seated
    // on the eye and never turned. The whole field used to yaw 0.002 rad/s about the chapter's
    // centre — the same kind of whole-sky slide chapter 6 dropped — so the stars drifted against
    // the hole that holds the frame's centre.
    const { lensingStarfield } = group.userData;
    if (lensingStarfield && camera?.position) {
        lensingStarfield.position.set(
            camera.position.x - group.position.x,
            camera.position.y - group.position.y,
            camera.position.z - group.position.z,
        );
    }
}

export default {
    config: BLACK_HOLE_TRANSCENDENCE_CONFIG,
    create: createBlackHoleTranscendenceEnvironment,
    update: updateBlackHoleTranscendenceEnvironment,
};
