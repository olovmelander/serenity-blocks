/**
 * @fileoverview OdysseyCameraController - Camera navigation for Odyssey Board
 *
 * Handles camera movement, zoom, and transitions along the path.
 * Supports follow mode, free mode, and focused node viewing.
 */

import * as THREE from 'three/webgpu';
import { createOpeningFocus } from './odyssey-opening-camera.js';
import { orbitEarthAt } from './composition/odyssey-orbit-earth.js';
import { applyArrivalMove } from './odyssey-arrival-move.js';
import { applyGlideLife } from './odyssey-glide-life.js';
import { odysseyScrollPace } from './odyssey-scroll-pace.js';
import { railStretchRate, railStretchReach } from './transitions/odyssey-rail-stretch.js';
import { spaceStretchArea } from './transitions/odyssey-space-stretch.js';
import { ODYSSEY_PATH_HORIZON, resolveOdysseyPathReveal } from './odyssey-path-horizon.js';
import { ODYSSEY_PATH_DATA } from './path-data.js';
import {
    greatHoleHangs,
    greatHoleRelease,
    resolveGreatHoleAimDirection,
    resolveGreatHolePlaceOn,
} from './chapter-environments/odyssey-great-hole-place.js';
import {
    ODYSSEY_ACTS,
    getChapterProfile,
} from './chapter-environments/shared/chapter-profile.js';
import {
    URBAN_STAGE_HERO,
    computeStageBasis,
    urbanIgnition,
} from './composition/odyssey-stage-frame.js';
import {
    seamHalfWidth,
    seamWindowAt,
    smooth01,
    smoother01,
} from './transitions/odyssey-seam-schedule.js';
import {
    isBlackHolePlungeTrip,
    resolveBlackHoleFallCamera,
    resolveBlackHoleFallExit,
} from './transitions/odyssey-black-hole-fall.js';
// The travel measure a trip eases in: the plunge's, with the breach's weight added to it
// (transitions/odyssey-travel-measure.js), so a trip slows at the sea's surface as it does at the hole.
import {
    journeyTravelMeasure as plungeTravelMeasure,
    journeyTravelProgress as plungeTravelProgress,
    journeyTravelTouches as plungeTravelTouches,
} from './transitions/odyssey-travel-measure.js';

const DEFAULT_CHAPTER_POSITIONS = ODYSSEY_PATH_DATA.chapterPositions || [0, 1];
// The progress a wheel step is walked through the scroll's pace in (odyssey-scroll-pace.js).
const SCROLL_PACE_WALK = 0.002;
const CHAPTER_1_LOOK_DOWN = new THREE.Vector3(0, -26, 0);
const CHAPTER_1_LOOK_FADE_RANGE = 0.035;
// THE EYE STARTED INSIDE THE LAVA (user report 2026-08-12; recorded but never actioned in the
// Act I plan's own Phase 0 table, "birth - below the lava lake plane").
//
// Nothing in this controller ever bounded the camera's world Y. The eye is pulled BACKWARDS
// along the path tangent by `followDistance` (see computeFollowFrame), and chapter 1 is a
// near-vertical shaft, so "backwards" is straight DOWN: -24 * 0.789 ~= -19 units at p=0, which
// the +6.7 followOffset.y and +4.6 camUp lifts do not repay. Replaying the shipped LUT maths:
// the eye bottoms out at y = -40.86 at the steady followDistance 24, and at **-44.01** during
// the first second while the director is still lerping down from the constructor's 28 - i.e.
// up to 4 units UNDER the lake, and `startPosition` is p=0, so the Odyssey's very first frame
// was inside the lava. It dips again around p ~ 0.005 on the spline's S-bend.
//
// Fixed as a hard positional floor rather than by retuning camUp, because the violation is
// worst exactly when followDistance is still time-varying at boot, and a tuned constant cannot
// cover a moving target. Scoped to chapter 1: this function serves all eight chapters, and
// chapter 7's group legitimately sits at negative Y.
const CHAPTER_1_LAVA_SURFACE_Y = -40; // world; chapterRange.start.y (-30) + LAVA_LAKE_Y (-10)
const CHAPTER_1_EYE_CLEARANCE = 6; // eye stays this far above the lava, never in or on it
const FREE_CAMERA_WORLD_UP = new THREE.Vector3(0, 1, 0);
/** The view axis a camera rolls about (Object3D.rotateZ), for taking a roll back out of a pose. */
const AIM_VIEW_AXIS = Object.freeze(new THREE.Vector3(0, 0, 1));
// The most a glide, focus or portal move advances in one frame (ms). They ran on the wall
// clock, so a 400 ms main-thread stall moved a glide 8.8% in one frame (audit 2026-10-18);
// past this step a stall now lengthens the move instead of jumping it.
const MAX_MOVE_STEP_MS = 50;
/**
 * A path trip starts from wherever the camera is — an orb's close-up ~10 u from it, an eye still
 * lagging its rail point — and eases onto the rail frame over this long (at most TRAVEL_BLEND_SHARE
 * of the trip). It snapped onto the rail on its first frame: every cross-chapter orb click, the
 * navigator, arrow keys and the D-pad cut the picture from the close-up (audit 2026-10-23).
 * (450 ms until 2026-11-25: leaving a close-up for a rail that runs another way turned the view
 * ~70 degrees in that time, 200 degrees a second at its fastest.)
 */
export const TRAVEL_BLEND_IN_MS = 900;
const TRAVEL_BLEND_SHARE = 0.45;
const PATH_FRAME_GRAVITY_UP = new THREE.Vector3(0, 1, 0);
const ACT_TRAVEL_SPEEDS = Object.freeze({
    [ODYSSEY_ACTS.ORIGIN]: 7.5,
    [ODYSSEY_ACTS.LIVING]: 6.0,
    [ODYSSEY_ACTS.BEYOND]: 4.2,
    [ODYSSEY_ACTS.TRANSCENDENCE]: 7.0,
});

// ═══════════════════════════════════════════════════════════════════════════════
// UNIT A7-CAMERA — Per-chapter framing overrides (data-driven, easy to tweak)
//
// All biases are expressed in the camera's PATH-FRAME basis so they ride the
// spline cleanly regardless of world orientation:
//   • forward  → along the travel tangent (+ pushes the look target down-path)
//   • right    → path "right" (rule-of-thirds yaw; + biases toward screen-right)
//   • up       → path "up"/gravity-blended normal (+ raises the look target)
// Camera-position nudges (camRight / camUp / camForward) reframe the eye itself so
// the hero / set piece sits in frame instead of the void. Keep heroes off
// dead-centre (rule-of-thirds) and lerp between chapters via FRAMING_BLEND_RATE.
//
// Defaults (all zero) preserve the legacy framing for any chapter not listed.
// ═══════════════════════════════════════════════════════════════════════════════
const DEFAULT_CHAPTER_FRAMING = Object.freeze({
    // Look-target bias in path-frame units.
    lookForward: 0,
    lookRight: 0,
    lookUp: 0,
    // Eye/position bias in path-frame units.
    camRight: 0,
    camUp: 0,
    camForward: 0,
    // Earth-Core descent: scales the legacy straight-down look offset
    // (0 = forward-looking, 1 = original top-down). Only chapter 1 uses this.
    downLookScale: 1,
    // Roll-stabilisation: blend the camera up-vector toward WORLD up (0 = the legacy
    // path-normal/gravity blend, 1 = pure world up). On a near-vertical spline the
    // Frenet normal twists the up-vector and rolls the horizon (Ch5 measured ~42°); a
    // high worldUp levels it. Default 0 leaves every other chapter untouched.
    worldUp: 0,
    // Scales the climb-bias up-push on the look target (1 = legacy "look up the climb").
    // Ch5 sets this low/negative so the gentle aim drops to the peak+aurora horizon
    // instead of staring up the near-vertical rail. Default 1 = unchanged.
    climbScale: 1,
    // SHOT LANGUAGE in real camera terms (2026-10). The look/cam keys above are WORLD-UNIT
    // offsets, so at a ~85 u aim distance a lookUp of 2.5 is ~1.7 deg — effectively centred.
    // These are applied AFTER the target is resolved, as true angular moves:
    //   fovOffset  degrees added to the director's per-act base FOV (crane = widen)
    //   pitchDeg   tilt of the look direction about the camera's right axis (+ = up)
    //   yawDeg     pan of the look direction about the camera's up axis (+ = right)
    fovOffset: 0,
    pitchDeg: 0,
    yawDeg: 0,
    //   rollDeg    roll about the view axis, applied after lookAt (+ = counter-clockwise).
    //              Only chapter 7's fall authors it (caught by the hole's spin); zero for
    //              players who prefer reduced motion.
    rollDeg: 0,
    // STAGE FRAME (2026-10). A set-piece chapter authored in a fixed basis (the Urban
    // corridor) needs the camera to share that basis, or the camera's own path frame rolls
    // the set on screen. stage (0..1) blends the camera up-vector, right-vector and dolly
    // direction toward the chapter's stage basis; stageAim (0..1) blends the look DIRECTION
    // toward the stage forward (a one-point-perspective shot down the set). 0 = untouched.
    stage: 0,
    stageAim: 0,
});

const CHAPTER_FRAMING_OVERRIDES = Object.freeze({
    // 1 — Earth Core (origin): kill the top-down lava shaft. Drop the downward
    // look to a low 3/4 "descending into the core" angle, raise the look target,
    // and push the eye up + back a touch so the magma horizon and charred crust
    // read ahead instead of a vertical well over void.
    1: Object.freeze({
        // Strengthened from the first pass (still read too top-down on capture):
        // near-eliminate the downward look and lean the aim forward + up so the
        // magma-horizon band (added in the Earth Core set-piece pass) reads ahead.
        downLookScale: 0.65,
        lookForward: 4.0,
        lookUp: 0.5,
        camUp: 1.4,
        camForward: -2.2,
    }),
    // 2 — Deep Ocean (origin) 🏆 FLAGSHIP: REVEAL the true vertical so the dive
    // reads bright caustic ceiling above -> teal mid -> indigo abyss below. The
    // STATIC entry below is the mid-act baseline (used to seed _activeFraming and as
    // the resolveChapterFraming fallback); the live three-act arc (early tilt UP,
    // mid level-to-leviathan biased left, late tilt DOWN) is applied per in-chapter
    // progress in resolveChapter2Framing()/updateChapterFraming() so a static camera
    // table can still stage a vertical reveal across the chapter.
    2: Object.freeze({
        lookRight: -4.0,
        lookUp: 1.0,
    }),
    // 3 — Surface (living): the baseline look down the coast toward the massif. The per-orb
    // shots in CHAPTER_3_SHOTS carry the composition.
    3: Object.freeze({
        lookForward: 2.0,
        lookUp: 1.2,
    }),
    // 4 — Mountains (living): look up the path toward the summit, eye slightly low.
    4: Object.freeze({
        lookForward: 3.0,
        lookUp: 3.4,
        camUp: -1.6,
        camForward: -1.0,
    }),
    // 5 — Sky (beyond): mid-act baseline for the staged summit-liftoff arc in
    // resolveChapter5Framing(). The camera begins by holding the receding mountain in
    // the lower frame, then cranes into the aurora/sun canopy once the rail has safely
    // cleared the peak mass.
    5: Object.freeze({
        lookForward: 1.2,
        lookUp: 1.8,
        lookRight: -1.4,
        camUp: 1.0,
        camForward: -1.2,
    }),
    // 6 — Space (beyond): hero gas giant sits up-and-left of the dead-ahead black
    // hole. Bias yaw left + lift so the planet rides the left third of frame. The yaw
    // bias was softened (-5.0 -> -3.2) so the galaxy/triad on the RIGHT third stops
    // getting shoved off the right edge (the env marches it inward via uApproach).
    6: Object.freeze({
        lookRight: -3.2,
        lookUp: 2.4,
        camRight: 2.6,
        camUp: 1.0,
        // Horizon levelling (2026-08). Ch5 hands over at worldUp 0.5 (its exit framing),
        // which leaves the camera rolled ~11.6 deg at the boundary; ch6 used to drop
        // straight back to worldUp 0 and roll 23.3 deg — a visible lurch right where the
        // carried summit ring + aurora are still on screen. 0.55 enters at 10.5 deg (i.e.
        // continuous with Ch5) and settles to ~5.7 deg. Space needs no hard-level horizon,
        // so this stops short of Ch5's 0.92 and keeps some path-frame character.
        worldUp: 0.55,
    }),
    // 7 — Black Hole (transcendence): preserve the strong entry composition — keep
    // the accretion disk biased off dead-centre (slightly low-right) for the run.
    7: Object.freeze({
        lookRight: 3.2,
        lookUp: -1.4,
        camRight: -1.6,
        camUp: 1.4,
    }),
    // 8 — Urban Encore (transcendence): the camera rides the CITY'S stage frame (the
    // corridor basis the canyon is built in) so the towers stand upright on screen; before
    // this the path frame rolled the city -34 deg at entry and -90 deg at the journey end.
    // A one-point-perspective dolly straight down the canyon toward the Retrosun, tilted
    // down over the wet street. The finale crane lives in resolveChapter8Framing().
    8: Object.freeze({
        stage: 1,
        stageAim: 0.82,
        climbScale: 0,
        camForward: -3.0,
        camUp: 1.5,
        pitchDeg: -9,
    }),
});

/** How far under the eye the rail behind the followed point is kept in a stage frame (u), and how
 * many points of it are tested (see `_railOverEye`). */
const RAIL_UNDER_EYE = Object.freeze({ clear: 3, samples: 4 });

// Exponential blend rate (per second) for easing between per-chapter framings.
const FRAMING_BLEND_RATE = 2.4;

const FRAMING_KEYS = Object.freeze([
    'lookForward', 'lookRight', 'lookUp', 'camRight', 'camUp', 'camForward', 'downLookScale',
    'worldUp', 'climbScale', 'fovOffset', 'pitchDeg', 'yawDeg', 'stage', 'stageAim', 'rollDeg',
]);

// Chapters whose set piece is authored in a fixed stage basis (see `stage` above).
const STAGE_FRAME_CHAPTERS = Object.freeze([8]);

// setCurrentPosition() jumps larger than this (path progress) are teleports: the smoothed
// camera state snaps on the next update (see setCurrentPosition).
const TELEPORT_SNAP_THRESHOLD = 5e-4;

// ── ARRIVAL SHOT (journey end) ──────────────────────────────────────────────────────
// Reaching p=1 used to simply stop the camera. Once the camera has ARRIVED (progress
// >= start) and the player is idle, a slow held move takes over: the eye orbits the final
// node by up to `orbitDeg` around the stage up while easing in, and the aim settles onto
// the spire placed on the right third (the Retrosun behind it). Any input releases it.
export const ARRIVAL_SHOT = Object.freeze({
    start: 0.997, // path progress
    idleSeconds: 1.2, // no scroll input for this long before the shot begins
    blendInSeconds: 3.5,
    orbitSeconds: 26, // time to complete the orbit (eased), then it holds
    orbitDeg: 24,
    pushIn: 0.1, // fraction of the eye->node distance closed over the orbit
    heroYawDeg: -21, // aim this far LEFT of the spire = spire on the right third
    heroPitchDeg: -6, // keeps the final node in the lower frame while the crown rides high
});

function resolveChapterFraming(chapterId) {
    return {
        ...DEFAULT_CHAPTER_FRAMING,
        ...(CHAPTER_FRAMING_OVERRIDES[chapterId] || {}),
    };
}

// Chapter 1 opens as a legible "above the Level 1 orb" lava-floor view, then settles
// back into the established upward core-shaft framing as the journey starts moving.
const CHAPTER_1_BASE = CHAPTER_FRAMING_OVERRIDES[1];
const CHAPTER_1_START_FRAMING = Object.freeze({
    ...DEFAULT_CHAPTER_FRAMING,
    // 1.05 -> 1.40: THE OPENING SHOT NOW SHOWS THE FLOOR IT IS BORN FROM (user request
    // 2026-08-12: "an angle so that you see the first level orb as well as the lava floor").
    // With the eye floored above the lava the view still pitched 23.7 degrees UP, which put
    // the lake behind the bottom edge entirely (the nearest floor sample projected to NDC y
    // -1.75). Deepening the start-only down-look levels the opening to ~0 degrees: measured
    // NDC, the first orb sits at (-0.21, +0.29) and the lava reads across the lower half
    // (-0.70 at 15 units out, -0.35 at 30, -0.14 at 80). This value is start-only — the
    // framing lerps to the chapter base (0.65) over in-chapter progress 0.12 -> 0.34, so the
    // ascent is untouched.
    downLookScale: 1.4,
    lookForward: 1.8,
    lookUp: -2.8,
    camUp: 4.8,
    camForward: -4.0,
});
const CHAPTER_1_SETTLE_START = 0.12;
const CHAPTER_1_SETTLE_END = 0.34;

function resolveChapter1Framing(t) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const settle = THREE.MathUtils.smoothstep(clamped, CHAPTER_1_SETTLE_START, CHAPTER_1_SETTLE_END);
    const base = { ...DEFAULT_CHAPTER_FRAMING, ...CHAPTER_1_BASE };
    const out = { ...DEFAULT_CHAPTER_FRAMING };
    for (let i = 0; i < FRAMING_KEYS.length; i += 1) {
        const key = FRAMING_KEYS[i];
        out[key] = THREE.MathUtils.lerp(CHAPTER_1_START_FRAMING[key], base[key], settle);
    }
    return out;
}

// ── Chapter 2 Deep Ocean — three-act vertical-reveal arc ──────────────────────────
// The single most important Deep Ocean fix: with one level camera the dive only ever
// sees the gradient's pale-teal mid-band. Stage a vertical reveal as a function of the
// camera's progress WITHIN chapter 2:
//   • EARLY  (0.0): tilt UP toward the shimmering surface / god-rays   = "light far above"
//   • MID    (0.5): level toward the leviathan, biased to the left third (hero off-centre)
//   • LATE   (1.0): tilt UP AGAIN toward the brightening surface       = the breach
// ⚠️ LATE USED TO TILT DOWN (lookUp -6, camUp -2: "toward the reef / indigo abyss"), which was
// the dive of an older layout. The live rail ASCENDS through the end of chapter 2 and breaks
// the surface at the 2->3 seam, so the down-tilt aimed the eye at the abyss in the last
// seconds before the breach and the seam then had to swing it up to chapter 3's level shot.
// Seamless pass (2026-10-02): the late beat looks UP toward the light the rail is climbing
// into, and lands close to chapter 3's entry framing so the breach needs no swing at all.
// Each keyframe is a full framing record (DEFAULT + overrides) so the lerp is total and
// never leaks another chapter's bias. Smoothstep-crossfaded between the three acts; the
// result still flows through the SAME _activeFraming seam-lerp path as every chapter.
const CHAPTER_2_ARC = Object.freeze({
    early: Object.freeze({
        ...DEFAULT_CHAPTER_FRAMING,
        lookUp: 6.0,
        lookForward: 3.0,
        camUp: 2.0,
    }),
    mid: Object.freeze({
        ...DEFAULT_CHAPTER_FRAMING,
        lookRight: -4.0,
        lookUp: 1.0,
    }),
    late: Object.freeze({
        ...DEFAULT_CHAPTER_FRAMING,
        lookForward: 2.0,
        lookUp: 4.0,
        camUp: 0.6,
    }),
});

/**
 * Resolve the chapter-2 framing for an in-chapter progress (0=entry, 1=exit) by
 * crossfading the early/mid/late acts. Returns a full framing record (no allocation of
 * a new closure path — a plain object is fine; this runs once per frame only in ch2).
 * @param {number} t in-chapter progress 0..1
 * @returns {object} framing record
 */
function resolveChapter2Framing(t) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    // early -> mid over [0, 0.5], mid -> late over [0.5, 1].
    const toMid = THREE.MathUtils.smoothstep(clamped, 0.0, 0.5);
    const toLate = THREE.MathUtils.smoothstep(clamped, 0.5, 1.0);
    const out = { ...DEFAULT_CHAPTER_FRAMING };
    for (let i = 0; i < FRAMING_KEYS.length; i += 1) {
        const key = FRAMING_KEYS[i];
        const earlyToMid = THREE.MathUtils.lerp(CHAPTER_2_ARC.early[key], CHAPTER_2_ARC.mid[key], toMid);
        out[key] = THREE.MathUtils.lerp(earlyToMid, CHAPTER_2_ARC.late[key], toLate);
    }
    return out;
}

/**
 * Add a shot list's ANGULAR moves to a framing record, each weighted by its in/out window
 * (chapter-local progress ramps). Shared by chapters 3, 4 and 5.
 * @param {object} out framing record (mutated)
 * @param {number} t chapter-local progress 0..1
 * @param {ReadonlyArray<{in:number[], out:number[], pitchDeg?:number, yawDeg?:number, fovOffset?:number}>} shots
 * @returns {object} `out`
 */
function addChapterShots(out, t, shots) {
    for (let i = 0; i < shots.length; i += 1) {
        const shot = shots[i];
        const weight = THREE.MathUtils.smoothstep(t, shot.in[0], shot.in[1])
            * (1 - THREE.MathUtils.smoothstep(t, shot.out[0], shot.out[1]));
        if (weight <= 0) continue;
        out.pitchDeg += (shot.pitchDeg ?? 0) * weight;
        out.yawDeg += (shot.yawDeg ?? 0) * weight;
        out.fovOffset += (shot.fovOffset ?? 0) * weight;
    }
    return out;
}

/**
 * A KEYFRAMED SHOT PATH: angular moves held at each parked orb (chapter-local t) and eased
 * between neighbours with a smootherstep over the WHOLE glide, so the pan between two orbs is one
 * continuous move with zero slope at both orbs (the parked frame is exactly the authored one).
 * Before the first key / after the last the edge key holds.
 * @param {object} out framing record (mutated: yawDeg / pitchDeg / fovOffset are ADDED)
 * @param {number} t chapter-local progress 0..1
 * @param {ReadonlyArray<{t:number, yawDeg:number, pitchDeg:number, fovOffset:number}>} keys sorted by t
 * @returns {object} out
 */
function addKeyframedShots(out, t, keys) {
    let a = keys[0];
    let b = keys[0];
    let w = 0;
    if (t >= keys[keys.length - 1].t) {
        a = keys[keys.length - 1];
        b = a;
    } else if (t > keys[0].t) {
        for (let i = 0; i < keys.length - 1; i += 1) {
            if (t >= keys[i].t && t < keys[i + 1].t) {
                a = keys[i];
                b = keys[i + 1];
                const x = (t - a.t) / (b.t - a.t);
                w = x * x * x * (x * (x * 6 - 15) + 10);
                break;
            }
        }
    }
    out.yawDeg += THREE.MathUtils.lerp(a.yawDeg, b.yawDeg, w);
    out.pitchDeg += THREE.MathUtils.lerp(a.pitchDeg, b.pitchDeg, w);
    out.fovOffset += THREE.MathUtils.lerp(a.fovOffset, b.fovOffset, w);
    return out;
}

const shotKey = (t, yawDeg, pitchDeg = 0, fovOffset = 0) => Object.freeze({
    t, yawDeg, pitchDeg, fovOffset,
});

// ── Chapter 3 Surface — one picture per parked orb ────────────────────────────────
// The player sees this chapter mostly PARKED at an orb (a glide between two is ~0.9 s), and the
// orbs are only ~33 u apart on a ~1 km view of the massif: with one framing all eight parked views
// were the same picture. Each orb now holds its own angle (scouted by a capture panorama of every
// orb, 2026-10-20) and the glide between two orbs is the pan. Yaw stays inside +-38 deg so the
// orb underfoot and the way ahead stay on screen; keys inside the 2->3 / 3->4 seam windows (L12,
// L18) stay small so the seam camera keeps its continuity budget (odyssey-seam-camera-continuity).
// Orbs (chapter-local t): L11 0 (the 2->3 seam), L12 0.120, L13 0.248, L14 0.369, L15 0.501,
// L16 0.622, L17 0.749, L18 0.870.
export const CHAPTER_3_SHOTS = Object.freeze([
    shotKey(0.000, 0),
    shotKey(0.120, 14, -1), // L12: the massif left of centre, the east meadows opening right
    shotKey(0.248, -30, -2, 2), // L13: the coast curving away left, the sea and the far isle
    shotKey(0.369, -38, -3, 5), // L14: the long beach and the open sea, on a wider lens
    shotKey(0.501, 10, 0, 0), // L15: back to the massif, the shower gathering on its right
    shotKey(0.622, 34, 3, 2), // L16: the bow standing over the east meadows
    shotKey(0.749, -5, 0, -3), // L17: the forest and the shore left, the massif on a longer lens
    shotKey(0.870, 2, 0, 0), // L18: the massif ahead, into chapter 4 (3->4 seam window)
    shotKey(1.000, 0),
]);
const CHAPTER_3_BASE = CHAPTER_FRAMING_OVERRIDES[3];
function resolveChapter3Framing(t) {
    const out = { ...DEFAULT_CHAPTER_FRAMING, ...CHAPTER_3_BASE };
    return addKeyframedShots(out, THREE.MathUtils.clamp(t, 0, 1), CHAPTER_3_SHOTS);
}

// ── Chapter 4 Mountains — one picture per parked orb, and the wall ─────────────────
// Same language as chapter 3. (The old "saddle approach" pushed the eye toward a V-notch and
// cornice that only the diorama chapter built; in the shipped world it pushed the eye under the
// steepening rail, so the last orbs looked ~50 deg up into empty sky past a fat rail.)
// Orbs: L19 0 (the 3->4 seam), L20 0.126, L21 0.251, L22 0.371, L23 0.500, L24 0.620,
// L25 0.742, L26 0.871 — L24 onward sit inside the 4->5 seam window (half-width 0.0443 p).
export const CHAPTER_4_SHOTS = Object.freeze([
    shotKey(0.000, 0),
    shotKey(0.126, 8), // L20: the flower meadows and the sea opening right (3->4 seam window)
    shotKey(0.251, 17, 0, 0), // L21: the meadow below the massif's sunlit flank, the bow beyond
    shotKey(0.371, -20, 0, 2), // L22: the west peak over the forest
    shotKey(0.500, -36, -2, 8), // L23: wide, the coast and the isles beyond the west woods
    shotKey(0.620, -12, 0, 3), // L24: the massif ahead-right (the 4->5 window opens)
    shotKey(0.742, 0, -4, 3), // L25: the face begins to rise
    // L26, THE WALL: the rail stands up the massif's face; without this the view followed it
    // ~45-60 deg up into empty sky. Held through the boundary, where chapter 5's entry shot
    // (CHAPTER_5_SHOTS.face) matches it across the seam.
    shotKey(0.871, 0, -16, 6),
]);
const CHAPTER_4_BASE = CHAPTER_FRAMING_OVERRIDES[4];
function resolveChapter4Framing(t) {
    const out = { ...DEFAULT_CHAPTER_FRAMING, ...CHAPTER_4_BASE };
    return addKeyframedShots(out, THREE.MathUtils.clamp(t, 0, 1), CHAPTER_4_SHOTS);
}

// ── Chapter 5 Sky Drift — summit-liftoff composition ─────────────────────────────
// The rail now physically clears the canonical Ch4 hero peak; the camera needs to make
// that legible. Entry holds a lower, wider mountain+rail composition, the middle opens
// the aurora behind the summit, and the exit cranes into the sky/space hand-off.
// Composition overhaul (2026-06-15): the Ch5 spline is near-vertical (load-bearing for
// mountain clearance), so the legacy path-frame framing rolled the horizon ~42° and
// craned the eye ~69° up at empty sky. worldUp levels the horizon; climbScale 0 kills
// the climb up-push; a negative lookUp drops the aim to the peak+aurora HORIZON so the
// snowy summits fill the lower frame and the aurora arcs above them the whole chapter.
// The EXIT relaxes worldUp + cranes back up for the Sky→Space hand-off. lookUp values
// calibrated against the live NDC projection in the playground harness.
const CHAPTER_5_ENTRY_FRAMING = Object.freeze({
    ...DEFAULT_CHAPTER_FRAMING,
    worldUp: 0.92,
    climbScale: 0,
    lookForward: 1.0,
    lookRight: -1.6,
    lookUp: -40.0,
    camUp: 0.6,
    camForward: -1.6,
});
const CHAPTER_5_BASE = Object.freeze({
    ...DEFAULT_CHAPTER_FRAMING,
    worldUp: 0.92,
    climbScale: 0,
    lookForward: 1.0,
    lookRight: -0.6,
    lookUp: -46.0,
    camUp: 0.9,
    camForward: -1.2,
});
const CHAPTER_5_EXIT_FRAMING = Object.freeze({
    ...DEFAULT_CHAPTER_FRAMING,
    worldUp: 0.5,
    climbScale: 0.5,
    lookForward: 3.4,
    lookRight: 1.6,
    lookUp: 1.0,
    camUp: 2.2,
    camForward: -0.2,
});
/**
 * A LIFT AND TWO SHOTS (2026-10-03, owner: improve chapter 5's experience and composition).
 *
 * A real-camera replay of the climb found the chapter's middle was ONE frame held for 0.2 of
 * progress. The base arc above levels the view to the horizon and past it (in game: pitch 37 deg
 * at lift-off, 6 by p 0.45, -5 at p 0.55, -19 passing the summit) while the rail keeps climbing,
 * so the node the camera stood on sat ON the top edge of the screen, the next one above it, the
 * summit was cut off by the top edge and the rail ran dead centre. The player could not see where
 * the climb went.
 *
 * ⚠️ SOLVE THESE ON THE IN-GAME CAMERA: the BEYOND profile's `drift` (0.7) shortens the look-ahead
 * and lowers the pitch by ~9 deg against a bare controller (drift 1). The first lift (14 deg) was
 * solved without it and left every node on the top edge in the first in-game capture.
 *
 * These are ANGULAR moves on top of the base arc. Windows are chapter-local progress ([from, to]
 * ramps in and out); all are zero at lift-off and zero again before the 5->6 hand-off begins:
 *   - `lift`     tilts the view up the face for the whole climb: the node underfoot at y ~0.5,
 *                the next at 0.6-0.8, the summit mid-frame, and — passing the summit, where the
 *                base arc looked DOWN — a level look across the world from the shoulder (L34).
 * (The `lookOut` and `summit` windows that sat here became one view per orb in 2026-11:
 * CHAPTER_5_CLIMB_SHOTS below.)
 */
export const CHAPTER_5_SHOTS = Object.freeze({
    // THE FACE AT LIFT-OFF (2026-10-20): L27 sits on the 4->5 boundary where the rail stands
    // near-vertical; the entry framing aimed ~60 deg up past the summit into empty sky. Held from
    // the boundary (chapter 4's wall shot matches it across the seam) and released by L28.
    face: Object.freeze({
        in: Object.freeze([-2, -1]), out: Object.freeze([0.03, 0.10]), pitchDeg: -16, yawDeg: 0, fovOffset: 6,
    }),
    // L28'S STOP (2026-11-01). L28 parks at 0.125, between the face shot and the lift, and was framed
    // by the base arc alone: the orb sat on the top edge, the eye looking up the face at it (the
    // open item since the 2026-10-20 overhaul). A small tilt up comes in just past L27's stop (which
    // parks at 0.112, past the 4->5 seam, and keeps the geese's crossing up the wall in view) and
    // hands over to the lift: the orb sits in the upper half.
    ledge: Object.freeze({
        in: Object.freeze([0.114, 0.124]), out: Object.freeze([0.17, 0.25]), pitchDeg: 13, yawDeg: 0, fovOffset: 0,
    }),
    lift: Object.freeze({
        in: Object.freeze([0.17, 0.25]), out: Object.freeze([0.80, 0.90]), pitchDeg: 23, yawDeg: 0, fovOffset: 0,
    }),
});
const CHAPTER_5_SHOT_LIST = Object.values(CHAPTER_5_SHOTS);

/**
 * THE CLIMB'S VIEWS (2026-11-02, the owner: "more variety on chapter 5's long climb"). The climb
 * was one picture: the summit cone dead ahead, from L28 to L32. Now each orb of the climb holds its
 * own view, in the keyframed language of chapters 3 and 4, on top of the lift. The glide between
 * two orbs is the pan, and a parked orb shows exactly its key.
 *
 * The rail climbs at ~50 deg, so the orb underfoot sits ~45 deg above the eye. To keep it and the
 * next orb in frame (odyssey-ch5-climb-framing) the view can turn about +-35 deg and drop only a
 * few degrees. So the variety is in where the view turns, the lens, and how much of the world
 * below the frame shows. Pans stay at 35 deg or less a glide.
 * Orbs (chapter-local t): L28 0.125, L29 0.25, L30 0.375, L31 0.5, L32 0.625, L33 0.75, L34 0.875.
 */
export const CHAPTER_5_CLIMB_SHOTS = Object.freeze([
    shotKey(0.125, 0), // L28: the ledge shot (CHAPTER_5_SHOTS.ledge) alone
    shotKey(0.250, 0), // L29: the summit above, the wall
    shotKey(0.375, -34, -4, 8), // L30: across the west slope: the plume, the west peak, the horizon
    shotKey(0.500, -8, 4, -8), // L31: the horn looms, on a long lens, the plume tearing off it
    shotKey(0.625, 26, -3, 9), // L32: out east among the clouds, the island and the sea below
    shotKey(0.750, 8, -6, 8), // L33: the shoulder: down past the horn to the island below
    shotKey(0.875, 0), // L34: as before, into the 5->6 hand-off
]);

function resolveChapter5Framing(t) {
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    const toCanopy = THREE.MathUtils.smoothstep(clamped, 0.12, 0.56);
    const toExit = THREE.MathUtils.smoothstep(clamped, 0.74, 1.0);
    const out = { ...DEFAULT_CHAPTER_FRAMING };
    for (let i = 0; i < FRAMING_KEYS.length; i += 1) {
        const key = FRAMING_KEYS[i];
        const entryToBase = THREE.MathUtils.lerp(
            CHAPTER_5_ENTRY_FRAMING[key],
            CHAPTER_5_BASE[key],
            toCanopy,
        );
        out[key] = THREE.MathUtils.lerp(entryToBase, CHAPTER_5_EXIT_FRAMING[key], toExit);
    }
    addChapterShots(out, clamped, CHAPTER_5_SHOT_LIST);
    return addKeyframedShots(out, clamped, CHAPTER_5_CLIMB_SHOTS);
}

/**
 * CHAPTER 6 HOLDS ONE FRAME (2026-12-07; the owner: "always frame the key elements well, with the
 * black hole held steady as we approach it"). From 2026-11-02 ("a more well compositioned chapter
 * 6") each orb from 38 to 45 held a pan of its own here (CHAPTER_6_SHOTS: the giant on a long lens
 * at orb 39, the galaxy and the Milky Way at orbs 40 and 41, the view tilted up at the rising hole
 * from 42 to 44), composed round a hole that rode the rail. The hole hangs at one place in the
 * world now (odyssey-great-hole-place.js), and under those pans it stood low in the frame, the
 * giant cut by the corner and the top half empty. The chapter's view is ONE frame instead, held by
 * the aim (CHAPTER_6_HERO_AIM, below): the heroes arrive in it one after another (cosmic-expanse.js,
 * DEEP_SPACE_BEATS), and each orb's close-up still stands beside the hero of its stretch
 * (odyssey-ch6-close-ups.js). So the chapter has no angular shots: its framing is its base.
 */

// ── Chapter 8 Urban — FINALE CRANE arc ────────────────────────────────────────────
// ONE clock with the env + post (composition/odyssey-stage-frame.js urbanIgnition): the
// arrival is a dark, level dolly down the canyon; as the spire ignites (local 0.35->0.9) the
// camera rises and TILTS UP the megastructure while the lens widens, so the ignition, the
// crane and the bloom swell land together. Real angular moves (pitch/FOV), not the former
// 4.5 u lift with a constant downward pitch. Returns a full framing record (total lerp).
const CHAPTER_8_BASE = CHAPTER_FRAMING_OVERRIDES[8];
export const CHAPTER_8_CRANE = Object.freeze({
    camUp: 9.0,
    pitchDeg: 12,
    fovOffset: 6,
    stageAim: 0.92,
});
/**
 * The look up at the journey's end (2026-11-01): once every orb is done, the eye arriving at the
 * end of the rail tilts from the city to the sky where the journey is drawn in stars, on a slightly
 * wider lens. Over the same last stretch of the final chapter as the environment manager's
 * journeyEnd ramp (JOURNEY_END_BAND there), so the sky clears, the line draws and the eye lifts
 * together.
 */
// A gentle lift: the street, the spire and the sun stay in the frame (looking further up from inside
// the canyon showed mostly tower walls leaning in).
export const JOURNEY_END_LOOK = Object.freeze({ pitchDeg: 7, fovOffset: 4, band: 0.18 });
/**
 * THE RISE (2026-11-01, evening): with the whole journey done, the arrival shot (the eye resting
 * at the end of the rail) cranes up out of the canyon over the rooftops, so the journey drawn in
 * the sky has the open sky round it instead of the strip between the towers. `height` world units
 * along the stage's up, eased in over `seconds` of the shot; `pitchDeg` more look up once risen.
 * The board turns it off on the Low tiers (`journeyEndRise = false`): their city is four tower
 * banks wide, and from up there its ground's edges showed.
 */
export const JOURNEY_END_RISE = Object.freeze({ height: 140, seconds: 18, pitchDeg: 8 });

/**
 * THE LOOK AROUND (2026-11-01; the owner: "When we move the mouse cursor to the sides in odyssey
 * mode, can the camera also move so that we can look around a bit ... We have this for almost all
 * the themes also"; then 2026-11-02: "We need to improve this so that we look the way we move the
 * mouse pointer, i want to be able to look around a bit more!"). The view TURNS toward the cursor:
 * `yawDeg` sideways and `pitchDeg` up or down at the screen's edges, after the camera has aimed, so
 * nothing it frames or follows changes. A little of the themes' parallax stays under it: the eye also
 * shifts `shift` of a screen height (the themes' rig unit, camera-rig.js) toward the same side, so
 * near things slide past far ones as it turns. Eased at `dampRate` (s^-1) so it never snaps. Off with
 * reduced motion and in the free camera; the cursor over the map's panels leaves it where it was, and
 * leaving the window brings it back to the middle.
 */
/**
 * THE OPENING SWEEP'S PACE (2026-11-02; the owner: "The scroll and sweep is to fast in this moment").
 * An ordinary glide eases in and out on a cubic, so its middle runs at three times its average:
 * across most of the journey that is chapters flashing by. The sweep instead eases in over `easeIn`
 * and out over `easeOut` of its time and cruises between (its top speed is ~1.35x its average), and
 * it keeps the wheel's own pace on the way (odysseyScrollPace: slower where the climb into space
 * changes the picture fastest), measured over `samples` steps. `chapterShare` of its time is shared
 * evenly between the chapters it crosses and the rest by (paced) distance: by distance alone the
 * short early chapters (the ocean, the island, the forest) passed in about half a second each while
 * the long climb of chapter 5 took half the flight.
 */
export const SWEEP_TRAVEL = Object.freeze({
    easeIn: 0.22, easeOut: 0.30, samples: 256, chapterShare: 0.5,
});

/**
 * Time share -> distance share for SWEEP_TRAVEL: a smooth start, a constant cruise, a smooth stop.
 * @param {number} t 0..1
 * @returns {number} 0..1
 */
export function sweepTravelEase(t) {
    const x = THREE.MathUtils.clamp(t, 0, 1);
    const a = SWEEP_TRAVEL.easeIn;
    const b = SWEEP_TRAVEL.easeOut;
    // Integrate smoothstep velocity so acceleration is zero at lift-off,
    // both joins with the cruise and the hand-off to the orb's close-up.
    const v = 1 / (1 - (a / 2) - (b / 2));
    if (x < a) return v * a * (x / a) ** 3 * (1 - x / (2 * a));
    if (x <= 1 - b) return (v * a) / 2 + v * (x - a);
    const r = (1 - x) / b;
    return 1 - v * b * r ** 3 * (1 - r / 2);
}

/**
 * The trip's parameter (0..1) at which a cumulative pacing table reaches `share`.
 * @param {Float32Array} table cumulative shares, table[0] = 0, table[n] = 1
 * @param {number} share 0..1
 * @returns {number}
 */
export function invertSweepPacing(table, share) {
    const n = table.length - 1;
    const x = THREE.MathUtils.clamp(share, 0, 1);
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (table[mid] < x) lo = mid; else hi = mid;
    }
    const span = table[hi] - table[lo];
    const f = span > 1e-12 ? (x - table[lo]) / span : 0;
    return (lo + f) / n;
}

/**
 * THE RAIL RUNS INTO THE HOLE (2026-11-02; the owner: "i dont like that neon line going from our
 * path towards the black hole ... use the orb path going into the black hole instead"). Through
 * chapter 6 the rail is drawn only to the mouth orb (odyssey-path-horizon.js), and the black hole
 * hangs on the camera's own aim (GREAT_HOLE_LOCK). On the last approach the follow camera's look-ahead
 * ran on past the mouth into chapter 7's bend, so the aim swung up to 31 degrees off the rail and the
 * hole slid off it: the inflow's thin stream had to bridge the gap. Now, as the look-ahead reaches
 * the rail's drawn end, the aim is held on that end (eased over `lead` of progress before it), so
 * the rail climbs straight into the middle of the hole all the way to the mouth; it lets go round
 * the moment the way on is laid out inside the hole (from `releaseEarly` before it starts to
 * `releaseLate` after it ends: the reveal alone is ~0.003 of progress, too quick a swing), hidden by
 * the hole filling the view.
 */
export const RAIL_END_AIM = Object.freeze({ lead: 0.008, releaseEarly: 0.010, releaseLate: 0.004 });

/**
 * THE HERO FRAME (2026-12-07, the owner: "The placement of every element must be perfect ... The
 * camera ... should move smoothly along the path and always frame the key elements well, with the
 * black hole held steady as we approach it"). Chapter 6's three heroes hang where they are in the
 * world: the galaxy a direction of the sky, the ringed giant one point, the black hole one point
 * (odyssey-great-hole-place.js). The follow aim rode the rail's look-ahead, and the rail bends, so
 * the three swung through the frame, and each orb's own pan (CHAPTER 6 HOLDS ONE FRAME, above)
 * turned after one of them. From `from` to `to` (fractions of chapter 6's span: between orbs 37 and
 * 38 to orb 39) the aim now turns off the rail onto the ONE view that holds the hole on its lock's
 * spot of the frame (resolveGreatHoleAimDirection: the hanging seat's own axis), and stays on it
 * to orb 48. One steady frame, the hole on one spot of it from every eye, in which the galaxy, the
 * giant, the Milky Way and the hole's light arrive one after another (DEEP_SPACE_BEATS); the
 * heroes' seats are solved on it (cosmic-expanse.js: the galaxy upper left, the hole in the
 * middle, the giant lower right, on one diagonal). The turn runs with the view's lift off the
 * Earth (ORBIT_EARTH_SCHEDULE's lean): the galaxy arrives at orb 38 clear of the header, over a
 * strip of the Earth's limb, and orb 39 is on the frame. Across the run-in the aim lets go with
 * the hole (greatHoleRelease) onto the rail's end (RAIL_END_AIM), where the two views already
 * agree, so the dive is what it was.
 */
export const CHAPTER_6_HERO_AIM = Object.freeze({ from: 0.17, to: 0.305 });

/** Seconds over which the eye's breathing offset is let go when a glide to an orb begins. */
export const BREATH_RELEASE_SECONDS = 0.6;

export const LOOK_AROUND = Object.freeze({
    yawDeg: 16,
    pitchDeg: 9,
    shift: 0.035,
    dampRate: 2.2,
});

/**
 * THE FREE FRAME (2026-11-25). The map's UI covers part of the picture: the orb's card stands over
 * the right 344 px (19 % of a 1920 px window, 28 % of a 1280 px one, or a sheet across the bottom
 * of a narrow one) and the header over the top 76 px. The camera aimed at the middle of the whole
 * screen, so the orb sat off the middle of what the player could see, and what stood beside it
 * (the black hole at orb 47, the ringed planet through early space, the sun down the city's avenue)
 * was under the card.
 *
 * The lens is shifted instead: the picture's centre moves to the middle of the free part of the
 * frame (`setFrameCentre`, measured by the UI). It is a shift of the lens, not a turn of the
 * camera: the eye, the aim and every pose the camera works out stay as they were, and the whole
 * picture slides over, as a view camera's rising front does. Nothing that seats itself on the
 * camera's basis has to know.
 *
 * - `share`: how far toward the free area's middle the centre goes (1 = all the way).
 * - `max`: the furthest it goes, as a share of the screen's width or height (a wider shift
 *   stretches the far edge of the frame).
 * - `dampRate`: how fast it eases when the UI comes and goes (1/s); reduced motion sets it at once.
 */
export const FRAME_SHIFT = Object.freeze({ share: 1, max: 0.16, dampRate: 3 });

/**
 * How far the picture's centre goes for a free area whose middle is at (`x`, `y`): both in
 * half-screens from the screen's middle (x to the right, y up), out as shares of the screen's
 * width and height.
 * @param {number} x
 * @param {number} y
 * @returns {{ x: number, y: number }}
 */
export function resolveFrameShift(x, y) {
    const limit = (v) => THREE.MathUtils.clamp((Number(v) || 0) * 0.5 * FRAME_SHIFT.share, -FRAME_SHIFT.max, FRAME_SHIFT.max);
    return { x: limit(x), y: limit(y) };
}

/**
 * 0..1: how far the journey's-end look up has come at `progress` (0 unless `complete`).
 * @param {number} progress
 * @param {number[]} chapterPositions [s1, ..., sN, 1]
 * @param {boolean} complete every orb done
 */
export function resolveJourneyEndLook(progress, chapterPositions, complete) {
    if (!complete || !Number.isFinite(progress) || !Array.isArray(chapterPositions)) return 0;
    const last = chapterPositions.length - 1;
    const end = chapterPositions[last] ?? 1;
    const start = chapterPositions[last - 1];
    if (!Number.isFinite(start) || !(end > start)) return 0;
    const from = end - ((end - start) * JOURNEY_END_LOOK.band);
    return smooth01((progress - from) / Math.max(1e-6, end - from));
}

function resolveChapter8Framing(t) {
    const crane = urbanIgnition(THREE.MathUtils.clamp(t, 0, 1));
    const out = { ...DEFAULT_CHAPTER_FRAMING, ...CHAPTER_8_BASE };
    out.camUp = THREE.MathUtils.lerp(CHAPTER_8_BASE.camUp ?? 0, CHAPTER_8_CRANE.camUp, crane);
    out.pitchDeg = THREE.MathUtils.lerp(CHAPTER_8_BASE.pitchDeg ?? 0, CHAPTER_8_CRANE.pitchDeg, crane);
    out.fovOffset = THREE.MathUtils.lerp(0, CHAPTER_8_CRANE.fovOffset, crane);
    out.stageAim = THREE.MathUtils.lerp(CHAPTER_8_BASE.stageAim ?? 0, CHAPTER_8_CRANE.stageAim, crane);
    return out;
}

// THE FALL (chapter 7): attraction compresses the lens, then the eye pulls forward and the
// view widens into the warp. Every envelope settles before the LIVE 7->8 window opens, so
// none of the fall's framing changes the established city reveal.
let reducedMotionPreferred = null;
let reducedMotionQuery = null;
let reducedMotionWindow = null;
function prefersReducedMotion(setting = false) {
    if (setting === true || reducedMotionPreferred === true) return true;
    if (reducedMotionPreferred === false || typeof window === 'undefined') return false;
    // MediaQueryList.matches stays current when the OS preference changes; caching its
    // initial boolean left a resident Odyssey world on the old comfort policy.
    if (reducedMotionWindow !== window) {
        reducedMotionWindow = window;
        reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
    }
    return reducedMotionQuery?.matches === true;
}
/** Test hook for pure framing helpers. Runtime cameras receive their own settings reader. */
export function setOdysseyCameraReducedMotion(value) {
    reducedMotionPreferred = value === null ? null : !!value;
}
function resolveChapter7Framing(t, chapterPositions, reducedMotion) {
    const exit = resolveBlackHoleFallExit(chapterPositions) ?? 0.82;
    const fall = resolveBlackHoleFallCamera(t, exit);
    return {
        ...resolveChapterFraming(7),
        rollDeg: reducedMotion ? 0 : fall.rollDeg,
        fovOffset: reducedMotion ? 0 : fall.fovOffset,
        camForward: reducedMotion ? 0 : fall.camForward,
    };
}

function resolveChapterFramingForProgress(
    chapterId,
    inChapterProgress = 0,
    chapterPositions = DEFAULT_CHAPTER_POSITIONS,
    reducedMotion = prefersReducedMotion(),
) {
    if (chapterId === 1) return resolveChapter1Framing(inChapterProgress);
    if (chapterId === 2) return resolveChapter2Framing(inChapterProgress);
    if (chapterId === 3) return resolveChapter3Framing(inChapterProgress);
    if (chapterId === 4) return resolveChapter4Framing(inChapterProgress);
    if (chapterId === 5) return resolveChapter5Framing(inChapterProgress);
    if (chapterId === 7) return resolveChapter7Framing(inChapterProgress, chapterPositions, reducedMotion);
    if (chapterId === 8) return resolveChapter8Framing(inChapterProgress);
    return resolveChapterFraming(chapterId);
}

export { resolveChapterFramingForProgress };

// Framing keys that re-base the camera's ORIENTATION BASIS (the Urban stage basis, and the
// world-up roll lock). They follow the staggered (coverage) schedule instead of the symmetric
// seam lerp — see resolveJourneyFraming. worldUp is here because a HALF-applied roll lock is
// the one state that is worse than either end: the up-vector is then a moving mix of the path
// normal and gravity, and where the view is steep (4->5 looks ~68 deg up the near-vertical rail)
// that mix sits almost parallel to the view axis, so the image rolled up to 80 deg mid-seam.
// The value is where in the window (0..1, 0.5 = the boundary) the lock completes. worldUp locks
// by the boundary. The STAGE basis by 0.7: the Urban basis sits ~40-60 deg off the black hole's
// near-vertical rail, and squeezing that swing into the first half of a 0.0324 p window swung
// the eye ~8 u per 0.001 p (3x plain travel); at 0.7 the city is ~80 % aligned at the boundary
// — it is fully drawn there, so the residual is a few degrees of roll — and the swing is gentle.
// 7->8 PORTAL ALIGNMENT (P3-B): complete stage-basis vertical alignment by t = 0.28..0.34 of
// seam78 (p ≈ 0.9538..0.9557, right as The Hall finishes its corridor breath and the portal opens)
// so the Neon City and Retrosun stand upright inside the portal instead of hanging -51°..-17° sideways.
const BASIS_ALIGN_END = Object.freeze({ stage: 0.28, stageAim: 0.34, worldUp: 0.5 });

function chapterAtProgress(progress, chapterPositions) {
    for (let index = 0; index < chapterPositions.length - 1; index += 1) {
        const start = chapterPositions[index];
        const end = chapterPositions[index + 1] ?? 1;
        if (progress >= start && progress <= end) return index + 1;
    }
    return 1;
}

function localChapterProgress(chapterId, progress, chapterPositions) {
    const start = chapterPositions[chapterId - 1];
    const end = chapterPositions[chapterId] ?? 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
    return THREE.MathUtils.clamp((progress - start) / (end - start), 0, 1);
}

/**
 * THE JOURNEY FRAMING — the target framing as a CONTINUOUS function of progress.
 *
 * Seamless pass (2026-10-02). The target used to be "the framing of whichever chapter the
 * camera is in", so it SWITCHED at every boundary and a 2.4/s wall-clock ease hid the switch.
 * Hidden badly: 4->5 swapped ch4's end pose (lookUp +4.6, worldUp 0) for ch5's entry pose
 * (lookUp -40, worldUp 0.92) and the eye swooped from dirY 0.94 to 0.69 inside 0.004 p; every
 * other seam stepped 3-30 u of eye and up to 78 deg of roll in one frame of a teleport capture.
 *
 * Now, inside a seam window (the same window the chapter fades use), the framing is
 * lerp(source chapter's framing, target chapter's framing, smootherstep(t)), each side
 * evaluated at its own in-chapter progress (the source holds its exit pose past the boundary,
 * the target holds its entry pose before it). At the window edges it equals the plain chapter
 * framing, so it is continuous everywhere and the wall-clock ease is only a lag filter on top.
 *
 * STAGE keys (the Urban corridor basis) use the staggered coverage schedule instead: a stage
 * chapter is fully drawn by the boundary (ChapterEnvironmentManager), so the camera must be on
 * its basis by then — the city used to show through the black hole rolled ~40 deg because the
 * alignment only began AFTER the boundary.
 *
 * @param {number} progress 0..1
 * @param {number[]} chapterPositions live chapter boundaries [0, ..., 1]
 * @returns {object} full framing record (DEFAULT keys + overrides)
 */
export function resolveJourneyFraming(
    progress,
    chapterPositions = DEFAULT_CHAPTER_POSITIONS,
    reducedMotion = prefersReducedMotion(),
) {
    const out = resolveChapterBlendFraming(progress, chapterPositions, reducedMotion);
    // THE EARTH BELOW (2026-10-24, docs/ODYSSEY_INTO_SPACE_2026-10.md step 2): across the 5->6
    // departure the view leans down over the planet the climb leaves, on a wider lens, and lifts
    // back to the rail as it sinks out. A function of progress, added after the chapter blend,
    // so it is continuous across the seam by construction.
    const earth = orbitEarthAt(progress, chapterPositions);
    out.pitchDeg = (out.pitchDeg ?? 0) + earth.lookDownDeg;
    out.fovOffset = (out.fovOffset ?? 0) + earth.widenDeg;
    return out;
}

function resolveChapterBlendFraming(progress, chapterPositions, reducedMotion) {
    const seam = seamWindowAt(progress, chapterPositions);
    if (!seam) {
        const chapterId = chapterAtProgress(progress, chapterPositions);
        return resolveChapterFramingForProgress(
            chapterId,
            localChapterProgress(chapterId, progress, chapterPositions),
            chapterPositions,
            reducedMotion,
        );
    }
    const src = resolveChapterFramingForProgress(
        seam.source,
        localChapterProgress(seam.source, progress, chapterPositions),
        chapterPositions,
        reducedMotion,
    );
    const dst = resolveChapterFramingForProgress(
        seam.target,
        localChapterProgress(seam.target, progress, chapterPositions),
        chapterPositions,
        reducedMotion,
    );
    const blend = smoother01(seam.t);
    const out = { ...DEFAULT_CHAPTER_FRAMING };
    for (let i = 0; i < FRAMING_KEYS.length; i += 1) {
        const key = FRAMING_KEYS[i];
        const fallback = DEFAULT_CHAPTER_FRAMING[key];
        const a = src[key] ?? fallback;
        const b = dst[key] ?? fallback;
        let w = blend;
        const alignEnd = BASIS_ALIGN_END[key];
        if (alignEnd) {
            // Moving ONTO a stronger basis lock completes early (by `alignEnd` of the window);
            // moving off one holds it until the mirror point (the staggered coverage schedule).
            w = b >= a ? smooth01(seam.t / alignEnd) : 1 - smooth01((1 - seam.t) / alignEnd);
        }
        out[key] = THREE.MathUtils.lerp(a, b, w);
    }
    return out;
}

const FALL_CAMERA_KEYS = Object.freeze(['rollDeg', 'fovOffset', 'camForward']);
// A progress step this large in one frame outside a path trip is a jump (an orb selected, a
// cut), not travel; the fall's terms then ease over FALL_JUMP_EASE_S (the focus move's length).
const FALL_JUMP_PROGRESS = 0.002;
const FALL_JUMP_EASE_S = 0.8;

/** The fall is already smooth in progress; easing it again would carry it into the city. */
function resolveJourneyFallCamera(progress, chapterPositions, reducedMotion) {
    const local = localChapterProgress(7, progress, chapterPositions);
    const fall = resolveChapter7Framing(local, chapterPositions, reducedMotion);
    const seam = seamWindowAt(progress, chapterPositions);
    const weight = seam
        ? ((seam.source === 7 ? 1 : 0) * (1 - smoother01(seam.t))
            + (seam.target === 7 ? 1 : 0) * smoother01(seam.t))
        : 1;
    return {
        rollDeg: fall.rollDeg * weight,
        fovOffset: fall.fovOffset * weight,
        camForward: fall.camForward * weight,
    };
}

// ── 6->7 HAIRPIN — the path turns ~170 deg just past the boundary ─────────────────
// The rail doubles back between ~p 0.877 and 0.892 (tangent yaw 65 -> -135 deg in ~35 u), and
// the follow camera swung round with it: the view turned at up to 13 deg per 0.001 p, while
// The great hole (camera-locked) sat still and the whole starfield whipped past it. The seam
// look-ahead made it worse by aiming INTO the turn from the boundary on.
//
// Inside this window the camera's travel direction is a CHORD of the rail,
// P(p + h(1 - lag)) - P(p - h(1 + lag)), instead of the local tangent. A chord is exact on a
// straight run; across a U-turn it rotates over the chord's whole span rather than the turn's,
// and because the U also CLIMBS, the chord rolls over the top of the turn instead of swinging
// flat across it — measured on the live spline: peak view rotation 13.1 -> ~6 deg per 0.001 p,
// spread over the whole window (pitch peaks ~63 deg at the apex; the great hole is camera-locked,
// so the hero holds its place in frame through it). The eye placement, the look target and the
// lateral biases all use it. h is 0 at both window edges (h = H sin(pi u)), so the chord IS the
// tangent there and the frame is continuous; the lag keeps the camera a little behind the
// turn rather than anticipating it. The window starts AT the boundary — ch6's dive onto the
// omen (pinned by odyssey-ch6-hero-framing.test.js) is untouched — and is sized in 6->7 seam
// half-widths, so a re-layout carries it.
// P1-B: the raw spline stays straight (< 2° pitch change) from p = 0.868 to p = 0.8785, with
// the 170° hairpin occurring inside the black hole (p = 0.8795..0.892). Starting the wide chord
// at startSeams = 0.36 (p ≈ 0.8789, once the shadow already dominates the frame) keeps the
// visible plunge dead straight down the gravity well instead of pitching +29° nose-up mid-dive.
export const HAIRPIN_67 = Object.freeze({
    boundaryIndex: 6, // chapterPositions[6] = the 6->7 boundary
    startSeams: 0.36, // start once the horizon swallows the frame (~0.8789)
    endSeams: 2.10, // finish gently inside The Tide (~0.9175)
    chordSeams: 1.15, // damped chord half-span H, in seam half-widths
    lag: 0.22, // chord centre trails the camera slightly
    rampIn: 0.25,
    rampOut: 0.22,
});

function buildChapterBoundaryPositions(chapterPositions) {
    const terminalTrimmed = chapterPositions[chapterPositions.length - 1] >= 1
        ? chapterPositions.slice(0, -1)
        : chapterPositions;

    return terminalTrimmed
        .slice(1)
        .map((position, index) => ({
            id: `${index + 1}-${index + 2}`,
            fromChapter: index + 1,
            toChapter: index + 2,
            position,
        }));
}

/**
 * OdysseyCameraController - Camera navigation along the odyssey path
 */
export class OdysseyCameraController {
    constructor(camera, pathCurve, options = {}) {
        this.camera = camera;
        this.pathCurve = pathCurve;
        this.getReducedMotion = options.getReducedMotion || (() => options.reducedMotion === true);
        this.levelPositions = Array.isArray(options.levelPositions)
            ? options.levelPositions.filter((position) => Number.isFinite(position))
            : [];
        this.chapterPositions = Array.isArray(options.chapterPositions) && options.chapterPositions.length >= 2
            ? [...options.chapterPositions]
            : [...DEFAULT_CHAPTER_POSITIONS];
        this.chapterBoundaryPositions = buildChapterBoundaryPositions(this.chapterPositions);
        this.chapter1EndPosition = this.chapterPositions[1] ?? 0.125;
        // Minimum world Y for the eye while inside chapter 1 (see the constant's note).
        // Settable so earth-core can publish the real plane if the chapter is ever re-anchored.
        this.chapterOneEyeFloorY = CHAPTER_1_LAVA_SURFACE_Y + CHAPTER_1_EYE_CLEARANCE;
        this.startPosition = Number.isFinite(options.startPosition)
            ? options.startPosition
            : (this.levelPositions[0] ?? this.chapterPositions[0] ?? 0);

        // State
        this.mode = 'follow'; // 'follow' | 'free' | 'focus'
        this.currentPosition = this.startPosition; // Start framed toward Level 1
        this.targetPosition = this.startPosition;
        // The progress the EASED follow eye stands at (see updateFollowPosition): a scroll eases
        // the eye ~0.14 s behind currentPosition, a direct move (travel, teleport) puts it there.
        this.followProgress = this.startPosition;
        // THE FAR SCENE KEEPS PACE (2026-12-07, chapter 6's longer rail: odyssey-space-stretch.js).
        // How far the eye is from where it would stand on today's rail: chapter 6's re-paced rail
        // (odyssey-space-repaced-curve.js spaceOffsetAt) moves every frame of the path by the offset at its
        // progress, and this follows the eye through every move the same way its position does (a
        // follow frame takes its progress's offset, an ease eases it, a glide to an orb glides it
        // to the orb's). Chapter 6's far scene, authored on today's rail, is placed this far from
        // today's place, so from every eye it is today's picture (path-utils resolveRailCarry).
        // Published on the camera (userData.railCarry), as the aim and hero cameras are.
        this.railCarry = new THREE.Vector3();
        this._carryFrom = new THREE.Vector3();
        this._carryTo = new THREE.Vector3();
        this._carryEase = new THREE.Vector3();
        this._carryGlides = false;
        this._sceneryFrom = null;
        this._focusEase = 0;
        this._mountainGlideLength = 0;
        if (camera?.userData) camera.userData.railCarry = this.railCarry;
        // How many jumps the camera has settled (a teleport, a cut, an orb chosen in its own
        // chapter), and how many times it was opened settled (settleAt). Chapter 6 reads them to
        // tell a player's move, whose arrivals play out in time, from a capture's or the map's
        // opening, which must show the place whole (cosmic-expanse.js, followDeepSpaceBeats).
        this.teleportCount = 0;
        this.settleCount = 0;
        // Travel frontier — 1 means "no limit". Only the board lowers it.
        this.travelFrontier = 1;
        this.lookAtTarget = new THREE.Vector3();
        this.lookAtOffset = new THREE.Vector3();
        this.freeCameraQuaternion = new THREE.Quaternion();
        this.freeCameraTempQuat = new THREE.Quaternion();
        this.freeCameraDirection = new THREE.Vector3(0, 0, -1);
        this.freeCameraUp = new THREE.Vector3(0, 1, 0);
        // The SCENE's up for free-look turns: world up, or the set piece's up where the follow
        // frame shares a stage basis (ch8's city climbs a near-vertical rail; turning about world
        // up there spun the view about its own forward axis). Captured on entering free mode.
        this.freeCameraYawAxis = new THREE.Vector3(0, 1, 0);
        this.freeCameraRight = new THREE.Vector3(1, 0, 0);
        this.freeCameraAnchor = new THREE.Vector3();
        this.followCameraUp = new THREE.Vector3(0, 1, 0);
        this.positionSeamBeat = null;
        // Arrival shot state (see ARRIVAL_SHOT).
        this._arrivalTime = 0;
        this._arrivalWeight = 0;
        this._arrivalPivot = new THREE.Vector3();
        this._arrivalHero = new THREE.Vector3();
        this._arrivalScratch = new THREE.Vector3();
        this._arrivalQuat = new THREE.Quaternion();
        // Dev/capture preview: ?odysseyArrivalPreview=<seconds> pre-ages the arrival shot; a
        // bare flag (=1, what the capture harness's --url-flag passes) jumps to its settled end.
        this._arrivalPreview = (() => {
            if (typeof window === 'undefined') return 0;
            try {
                const raw = new URLSearchParams(window.location?.search || '').get('odysseyArrivalPreview');
                const v = Number(raw);
                if (!Number.isFinite(v) || v <= 0) return 0;
                return v <= 1 ? ARRIVAL_SHOT.orbitSeconds + 2 : v;
            } catch {
                return 0;
            }
        })();

        // Animation state
        this.isAnimating = false;
        this.animationStartTime = 0;
        this.animationDuration = 0;
        this.animationStartPos = new THREE.Vector3();
        this.animationEndPos = new THREE.Vector3();
        this.animationStartLookAt = new THREE.Vector3();
        this.animationEndLookAt = new THREE.Vector3();
        this.animationStartFov = camera?.fov ?? 60;
        this.animationEndFov = camera?.fov ?? 60;
        this.animationResolve = null;
        this.animationKind = null;
        this.portalApproach = null;
        this.pathTravel = null;
        this.seamBeat = null;
        this.vistaBeat = null;
        this.directorCamera = {
            followDistance: 28,
            fovBase: camera?.fov ?? 60,
            sway: 1,
            bob: 1,
            drift: 1,
            energy: 0,
            beatPulse: 0,
        };
        this.directorCameraTarget = { ...this.directorCamera };
        this._dynamicFollowOffset = new THREE.Vector3();
        this._framePosition = new THREE.Vector3();
        this._frameTangent = new THREE.Vector3();
        this._frameNormal = new THREE.Vector3();
        this._frameRight = new THREE.Vector3();
        // B7 (perf): reused scratch for computeFollowFrame's per-frame outputs so the always-on
        // camera follow stops allocating ~3 Vector3/frame (clones + an untargeted getPathDataAt) —
        // that per-frame GC is a contributor to the scroll/seam frame-time spikes. Aliasing-safe:
        // updateFollowPosition (the only caller) copies/lerps camPos/lookTarget into persistent
        // targets synchronously and never retains them; these three stay distinct from the
        // _frame* frame vectors above (camPos ≠ position, cameraUp ≠ normal, lookTarget ≠ position).
        this._frameCamPos = new THREE.Vector3();
        this._frameCameraUp = new THREE.Vector3();
        this._frameLookTarget = new THREE.Vector3();
        // Discard sink for the look-ahead getPathDataAt's tangent/normal/right, which that call
        // computes but the caller ignores (only the look-ahead POSITION is used). Passing one
        // shared throwaway for all three avoids 3 fresh Vector3/frame — they're overwritten in
        // sequence and never read, so the aliasing is intentional and harmless.
        this._frameThrow = new THREE.Vector3();
        // Stage-frame / angular-framing scratch (computeFollowFrame), never reallocated.
        this._frameRightBlend = new THREE.Vector3();
        this._frameDolly = new THREE.Vector3();
        this._frameAim = new THREE.Vector3();
        this._frameAxis = new THREE.Vector3();
        this._frameLookTangent = new THREE.Vector3();
        this._frameQuat = new THREE.Quaternion();
        // 6->7 hairpin chord (see HAIRPIN_67), never reallocated.
        this._frameChord = new THREE.Vector3();
        this._railBehindPos = new THREE.Vector3();
        this._railBehindTan = new THREE.Vector3();
        this._railBehindNormal = new THREE.Vector3();
        this._railBehindRight = new THREE.Vector3();
        this._frameChordA = new THREE.Vector3();
        this._frameTravel = new THREE.Vector3();
        this._frameTravelRight = new THREE.Vector3();
        this._frameReach = new THREE.Vector3();
        this._hairpinWindow = undefined;

        // UNIT A7-CAMERA: smoothed per-chapter framing. `_activeFraming` is eased
        // toward the resolved framing of the chapter under the camera so boundary
        // changes never snap. Seeded from the start chapter so the first frame is
        // already framed correctly.
        const reducedMotion = this.prefersReducedMotion();
        this._activeFraming = resolveJourneyFraming(this.currentPosition, this.chapterPositions, reducedMotion);
        this._fallCameraFraming = resolveJourneyFallCamera(this.currentPosition, this.chapterPositions, reducedMotion);
        this._appliedFallEyeOffset = new THREE.Vector3();
        this._frameFallEyeOffset = new THREE.Vector3();
        this._appliedFallFovOffset = 0;
        this._framingInitialized = false;

        // Configuration
        this.config = {
            // Raised well ABOVE the path (was -1.4, slightly below) so the camera looks
            // down on the journey at an elevated 3/4 angle; pulled back via followDistance.
            followOffset: new THREE.Vector3(0, 7, 18),
            followLerpSpeed: 0.03,
            // Input SENSITIVITY: how far one wheel/mousepad delta moves the target. Mousepads emit
            // a flood of small deltas, so a high value makes a single swipe run the target far ahead
            // and the camera race across the map (the "way too fast" feel). Lowered 0.5 -> 0.15 ->
            // 0.09 -> 0.072; tunable in-game via the board controller (?odysseyScrollSpeed=).
            scrollSpeed: Number.isFinite(options.scrollSpeed) ? options.scrollSpeed : 0.072,
            // Cap on manual scroll velocity (progress units/sec). A hard wheel flick used to
            // build unbounded velocity and teleport across the map; this keeps the travel readable
            // AND lets the background render-warm + per-chapter LOD stay ahead of the player. The
            // gentle cinematic auto-drift is well under this, so it only bites flicks. Lowered
            // 0.4 -> 0.15 -> 0.10 -> 0.062 (2026-12-07; tuned for brisk yet readable full-speed
            // mousepad travel along the rail); tunable via ?odysseyMaxScroll=.
            maxScrollVelocity: Number.isFinite(options.maxScrollVelocity) ? options.maxScrollVelocity : 0.062,
            focusDistance: 10,
            minPosition: 0, // Allow scrolling all the way to Level 1
            maxPosition: 1, // Allow scrolling all the way to the end
            magneticRadius: 0.004,
            magneticFriction: 0.45,
            idleAutoDrift: options.idleAutoDrift !== false,
            // TRAVEL FRONTIER (see odyssey-travel-frontier.js): the furthest progress the player
            // is currently allowed to reach, so travel can never enter a chapter that is not
            // prepared. 1 = no limit; the board pushes a lower value while a chapter ahead is
            // still building. Applied ONLY to the two continuous player-travel paths — manual
            // scroll and the cinematic auto-drift — never to travelToPosition/focus, which are
            // deliberate navigation (entering a level) rather than travel.
            autoDriftScale: 0.55,
            beatDriftScale: 0.55,
            freeCamera: {
                lookSensitivity: 0.0015,
                keyboardRotateSpeed: 1.35,
                pitchLimit: Math.PI * 0.49,
                lookDistance: 18,
                wheelDollyDistance: 72,
                progressSampleCount: 240,
                pathLutSamples: 2048,
            },
        };

        // ═══════════════════════════════════════════════════════════════════
        // Cinematic Camera Breathing Settings
        // ═══════════════════════════════════════════════════════════════════
        this.cinematicConfig = {
            // BREATHING (2026-10). The old sway/bob added `amp * dt * 2` to WORLD x/y every
            // frame, BEFORE the 7.2/s follow lerp pulled the eye back — about 0.05 u of
            // motion survived: invisible. Breathing is now a camera-relative offset applied
            // AFTER the follow (and removed again before the next follow step, so it never
            // accumulates), scaled to the follow distance and built from incommensurate
            // sines so it never visibly loops. Amplitudes are fractions of followDistance
            // (36 u in the finale -> ~0.4 u sway, ~0.3 u bob: felt, never seasick).
            swayEnabled: true,
            swayAmplitude: 0.011, // x followDistance, camera-right
            swayFrequency: 0.071, // Hz of the dominant term (slow, dreamlike)

            bobEnabled: true,
            bobAmplitude: 0.008, // x followDistance, camera-up
            bobFrequency: 0.093,

            surgeAmplitude: 0.006, // x followDistance, along the view (a slow breath in/out)

            // Camera roll breathing (very subtle tilt)
            rollEnabled: true,
            rollAmplitude: 0.003, // Radians (~0.17 degrees)
            rollFrequency: 0.25, // Very slow

            // FOV pulse for chapter transitions — ONE hump (fast attack, long release) that
            // starts from the CURRENT fov, so a restart never snaps.
            fovPulseEnabled: true,
            baseFov: 60,
            fovPulseAmount: 6, // Degrees at the peak of the hump
            fovPulseDuration: 1.5, // Seconds for the whole pulse
            fovPulseAttack: 0.32, // fraction of the duration spent widening

            // Look-ahead bias (anticipate path direction)
            lookAheadEnabled: true,
            // ⚠️ THIS IS A PATH FRACTION, SO WAVE 1A's ASCENT CHANGED WHAT IT BUYS.
            // `p` is arc-normalised over the whole curve; the ascent took the total
            // 1767.65 -> 2393.89, so a fixed 0.02 started looking 35% FURTHER ahead in world
            // terms everywhere in the journey — measured as a framing shift at the board's
            // opening frame, where chapter 1's starting level slid to ndcY -1.02 against a
            // -1.0 floor. Scaled by 0.7384 to keep the same world look-ahead it was tuned for.
            // Note `followDistance` needs no such treatment: it is already in world units.
            // RE-SCALED for Wave 1C's flyby (2393.89 -> 2532.66): 0.02 * 1767.65/2532.66.
            lookAheadDistance: 0.01396, // world-equivalent of the pre-ascent 0.02
        };

        // Breathing animation state
        this.breatheTime = 0;
        // The look around (LOOK_AROUND): where the cursor asks for (-1..1, right / up) and the
        // eased value, and the offset applied this frame (taken out again at the next update).
        this._lookTarget = { x: 0, y: 0 };
        this._look = { x: 0, y: 0 };
        // The free frame (FRAME_SHIFT): the middle of what the UI leaves open, asked for and eased,
        // and the shift the lens carries now (shares of the screen).
        this._frameTarget = { x: 0, y: 0 };
        this._frame = { x: 0, y: 0 };
        this._frameApplied = { x: 0, y: 0 };
        this._frameSeen = false;
        this._lookOffset = new THREE.Vector3();
        this._lookTurnAxis = new THREE.Vector3();
        // The view without the look around and the breathing (getAimCamera): its aim, the aim once
        // turned, the view-axis roll taken back out, and the camera it is published on while either
        // moves the eye.
        this._aimQuaternion = new THREE.Quaternion();
        this._turnedQuaternion = new THREE.Quaternion();
        this._afterTurn = new THREE.Quaternion();
        this._aimUnroll = new THREE.Quaternion();
        this._aimRoll = 0;
        this._aimEye = new THREE.Vector3();
        this._aimMatrix = new THREE.Matrix4();
        this._aimCamera = null;
        this._aimLive = false;
        this._frameRailEnd = new THREE.Vector3();
        this._frameHeroAim = new THREE.Vector3();
        this._frameHeroPlace = new THREE.Vector3();
        this._frameHeroCarry = new THREE.Vector3();
        this._frameLookCarry = new THREE.Vector3();
        this._frameRailEndScratch = new THREE.Vector3();
        this._lookApplied = false;
        this._breathOffset = new THREE.Vector3();
        // 0..1 envelope: reset whenever breathing is suspended (focus/zoom animations, portal,
        // free camera) and eased back in, so it never resumes at full amplitude in one frame.
        this._breathWeight = 1;
        this._breathApplied = false;
        // The up coming round over a glide to an orb (_glideFollowUp).
        this._upGlide = {
            active: false, time: 0, seconds: 1, from: new THREE.Vector3(), to: new THREE.Vector3(),
        };
        // The breath letting go as a glide to an orb begins (_releaseBreath).
        this._breathWasApplied = false;
        this._breathReleasing = false;
        this._breathReleaseTime = 0;
        this._breathReleaseFrom = new THREE.Vector3();
        this._breathForward = new THREE.Vector3();
        this._breathRight = new THREE.Vector3();
        this._breathUp = new THREE.Vector3();
        this.fovPulseStartFov = camera?.fov ?? 60;
        this.fovPulseActive = false;
        this.fovPulseStartTime = 0;
        this.fovPulseType = 'expand'; // 'expand' | 'contract'
        this.fovPulseAmount = this.cinematicConfig.fovPulseAmount;
        this.fovPulseDuration = this.cinematicConfig.fovPulseDuration;
        this.lastChapterId = 1;
        this.freeCameraState = {
            lookDistance: this.config.freeCamera.lookDistance,
        };
        this.travelModel = {
            velocity: 0,
            lastInputAt: 0,
            inputVelocity: 0,
            pathLength: 1,
        };

        // Initialize LUT
        this._buildPathLut();

        // Initialize camera position
        this.updateFollowPosition({ direct: true });
    }

    _buildPathLut() {
        this._stageFrame = undefined; // re-derived lazily against the new curve
        this._hairpinWindow = undefined;
        const count = this.config.freeCamera.pathLutSamples;
        this.pathLut = {
            positions: new Float32Array(count * 3), // x, y, z
            tangents: new Float32Array(count * 3), // x, y, z
            normals: new Float32Array(count * 3),
            rights: new Float32Array(count * 3),
            count,
        };
        this.travelModel.pathLength = Math.max(1, this.pathCurve?.getLength?.() || 1);

        const point = new THREE.Vector3();
        const tangent = new THREE.Vector3();
        const previousTangent = new THREE.Vector3();
        const normal = new THREE.Vector3();
        const right = new THREE.Vector3();
        const rotationAxis = new THREE.Vector3();
        const rotation = new THREE.Matrix4();

        // On today's rail (the fold's longer rail inside the black hole is read from the curve
        // itself, getPathDataAt): the table's frames are carried from the journey's start, and a
        // longer middle would turn every frame after it.
        const lutCurve = this.pathCurve.baseCurve ?? this.pathCurve;
        // Its places on today's rail itself: chapter 6's longer rail (odyssey-path-stretch.js
        // spaceOffsetAt) is added exactly where the table is read (getPathDataAt), not sampled
        // into it. (Sampled, the table drew the offset in straight lines between samples 1.2 u
        // apart and rounded it with the place: the eye stood up to 0.07 u off its carry, a third
        // of a pixel the far scene rippled by as it travelled. THE FAR SCENE KEEPS PACE.)
        const placeCurve = lutCurve.rawCurve ?? lutCurve;
        this._foldEndNormals = null;
        for (let i = 0; i < count; i++) {
            const t = i / (count - 1);
            placeCurve.getPointAt(t, point);
            lutCurve.getTangentAt(t, tangent).normalize();

            if (i === 0) {
                const seedUp = Math.abs(tangent.dot(PATH_FRAME_GRAVITY_UP)) > 0.92
                    ? new THREE.Vector3(0, 0, 1)
                    : PATH_FRAME_GRAVITY_UP.clone();
                right.crossVectors(tangent, seedUp).normalize();
                normal.crossVectors(right, tangent).normalize();
            } else {
                rotationAxis.crossVectors(previousTangent, tangent);
                if (rotationAxis.lengthSq() > 1e-8) {
                    rotationAxis.normalize();
                    const angle = previousTangent.angleTo(tangent);
                    rotation.makeRotationAxis(rotationAxis, angle);
                    normal.applyMatrix4(rotation).normalize();
                }
                right.crossVectors(tangent, normal).normalize();
                normal.crossVectors(right, tangent).normalize();
            }
            previousTangent.copy(tangent);

            const idx = i * 3;
            this.pathLut.positions[idx] = point.x;
            this.pathLut.positions[idx + 1] = point.y;
            this.pathLut.positions[idx + 2] = point.z;

            this.pathLut.tangents[idx] = tangent.x;
            this.pathLut.tangents[idx + 1] = tangent.y;
            this.pathLut.tangents[idx + 2] = tangent.z;

            this.pathLut.normals[idx] = normal.x;
            this.pathLut.normals[idx + 1] = normal.y;
            this.pathLut.normals[idx + 2] = normal.z;
            this.pathLut.rights[idx] = right.x;
            this.pathLut.rights[idx + 1] = right.y;
            this.pathLut.rights[idx + 2] = right.z;
        }
    }

    /**
     * Get interpolated path position and tangent from LUT
     * @param {number} t - 0 to 1
     * @param {THREE.Vector3} [optionalTargetPos]
     * @param {THREE.Vector3} [optionalTargetTangent]
     * @returns {{position: THREE.Vector3, tangent: THREE.Vector3}}
     */
    getPathDataAt(t, optionalTargetPos, optionalTargetTangent, optionalTargetNormal, optionalTargetRight, today = false) {
        const clampedT = THREE.MathUtils.clamp(t, 0, 1);
        // THE FOLD'S LONGER RAIL (odyssey-path-stretch.js): exact from the curve, its frame turned
        // to meet the table's at both ends. (`today`: the table's own rail, where the set pieces
        // were authored: the city's stage frame is read there.)
        if (!today && this.pathCurve?.inFoldStretch?.(clampedT)) {
            const ends = this._getFoldEndNormals();
            const pos = optionalTargetPos || new THREE.Vector3();
            const tan = optionalTargetTangent || new THREE.Vector3();
            const normal = optionalTargetNormal || new THREE.Vector3();
            const right = optionalTargetRight || new THREE.Vector3();
            if (ends && this.pathCurve.foldFrameAt(clampedT, ends.a, ends.b, pos, tan, normal, right)) {
                return {
                    position: pos, tangent: tan, normal, right,
                };
            }
        }
        const { count } = this.pathLut;
        const rawIdx = clampedT * (count - 1);
        const i0 = Math.floor(rawIdx);
        const i1 = Math.min(i0 + 1, count - 1);
        const lerp = rawIdx - i0;

        const pos = optionalTargetPos || new THREE.Vector3();
        const tan = optionalTargetTangent || new THREE.Vector3();
        const normal = optionalTargetNormal || new THREE.Vector3();
        const right = optionalTargetRight || new THREE.Vector3();

        const idx0 = i0 * 3;
        const idx1 = i1 * 3;

        pos.set(
            THREE.MathUtils.lerp(this.pathLut.positions[idx0], this.pathLut.positions[idx1], lerp),
            THREE.MathUtils.lerp(this.pathLut.positions[idx0 + 1], this.pathLut.positions[idx1 + 1], lerp),
            THREE.MathUtils.lerp(this.pathLut.positions[idx0 + 2], this.pathLut.positions[idx1 + 2], lerp),
        );
        // CHAPTER 6'S LONGER RAIL: the table holds today's rail; its offset is exact (_buildPathLut),
        // so the eye moved back by its carry is today's eye (0 before the stretch, and without one).
        pos.add(this._railOffsetAt(clampedT, this._lutSpaceOffset || (this._lutSpaceOffset = new THREE.Vector3())));

        tan.set(
            THREE.MathUtils.lerp(this.pathLut.tangents[idx0], this.pathLut.tangents[idx1], lerp),
            THREE.MathUtils.lerp(this.pathLut.tangents[idx0 + 1], this.pathLut.tangents[idx1 + 1], lerp),
            THREE.MathUtils.lerp(this.pathLut.tangents[idx0 + 2], this.pathLut.tangents[idx1 + 2], lerp),
        ).normalize();

        normal.set(
            THREE.MathUtils.lerp(this.pathLut.normals[idx0], this.pathLut.normals[idx1], lerp),
            THREE.MathUtils.lerp(this.pathLut.normals[idx0 + 1], this.pathLut.normals[idx1 + 1], lerp),
            THREE.MathUtils.lerp(this.pathLut.normals[idx0 + 2], this.pathLut.normals[idx1 + 2], lerp),
        ).normalize();

        right.set(
            THREE.MathUtils.lerp(this.pathLut.rights[idx0], this.pathLut.rights[idx1], lerp),
            THREE.MathUtils.lerp(this.pathLut.rights[idx0 + 1], this.pathLut.rights[idx1 + 1], lerp),
            THREE.MathUtils.lerp(this.pathLut.rights[idx0 + 2], this.pathLut.rights[idx1 + 2], lerp),
        ).normalize();

        // THE CITY'S LONGER RAIL (odyssey-path-stretch.js): today's rail carried on down the
        // boulevard's axis (0 at its start): the place moves by that, the direction tilts toward
        // the axis and the table's frame is turned square to it. (In the city the eye rides the
        // stage's fixed basis anyway.)
        if (!today && this.pathCurve?.inCityStretch?.(clampedT)) {
            pos.add(this.pathCurve.cityOffsetAt(clampedT, this._cityOffset || (this._cityOffset = new THREE.Vector3())));
            this.pathCurve.getTangentAt(clampedT, tan).normalize();
            right.crossVectors(tan, normal).normalize();
            normal.crossVectors(right, tan).normalize();
        }

        return {
            position: pos,
            tangent: tan,
            normal,
            right,
        };
    }

    /**
     * The table's normals where the fold's longer rail leaves today's line and rejoins it (cached
     * per table): the rail's frame inside it is carried from the one and arrives on the other.
     * @private
     */
    _getFoldEndNormals() {
        if (this._foldEndNormals !== null && this._foldEndNormals !== undefined) return this._foldEndNormals;
        const range = this.pathCurve?.range;
        if (!range) {
            this._foldEndNormals = false;
            return false;
        }
        const read = (p) => {
            const { count } = this.pathLut;
            const raw = THREE.MathUtils.clamp(p, 0, 1) * (count - 1);
            const i0 = Math.floor(raw);
            const i1 = Math.min(i0 + 1, count - 1);
            const f = raw - i0;
            const n = this.pathLut.normals;
            return new THREE.Vector3(
                THREE.MathUtils.lerp(n[i0 * 3], n[i1 * 3], f),
                THREE.MathUtils.lerp(n[(i0 * 3) + 1], n[(i1 * 3) + 1], f),
                THREE.MathUtils.lerp(n[(i0 * 3) + 2], n[(i1 * 3) + 2], f),
            ).normalize();
        };
        this._foldEndNormals = { a: read(range.a), b: read(range.b) };
        return this._foldEndNormals;
    }

    applyLayout(pathCurve, options = {}) {
        if (pathCurve) {
            this.pathCurve = pathCurve;
            this._buildPathLut();
        }

        if (Array.isArray(options.levelPositions)) {
            this.levelPositions = options.levelPositions.filter((position) => Number.isFinite(position));
        }

        if (Array.isArray(options.chapterPositions) && options.chapterPositions.length >= 2) {
            this.chapterPositions = [...options.chapterPositions];
        }

        this.chapterBoundaryPositions = buildChapterBoundaryPositions(this.chapterPositions);
        this.chapter1EndPosition = this.chapterPositions[1] ?? this.chapter1EndPosition;
        this._stageFrame = undefined;
        this._hairpinWindow = undefined;
        this.startPosition = Number.isFinite(options.startPosition)
            ? options.startPosition
            : (this.levelPositions[0] ?? this.chapterPositions[0] ?? 0);

        const preservePosition = Number.isFinite(options.preservePosition)
            ? options.preservePosition
            : this.currentPosition;
        const clampedPosition = THREE.MathUtils.clamp(
            preservePosition,
            this.config.minPosition,
            this.config.maxPosition,
        );

        this.currentPosition = clampedPosition;
        this.targetPosition = clampedPosition;
        if (this.mode === 'free') {
            return;
        }
        this.updateFollowPosition({ position: clampedPosition, direct: true });
    }

    /**
     * Scroll along the path
     * @param {number} delta - Scroll amount (-1 to 1)
     */
    scroll(delta) {
        if (this.mode === 'free') {
            this.dollyFree(-delta * this.config.freeCamera.wheelDollyDistance);
            return;
        }

        // A wheel hands focus back to the path, mid-animation or settled on an orb. Settled focus
        // (an orb click, a return from a level) has no frame of its own that leaves it: the wheel
        // only moved the target while the camera sat at the orb (Odyssey audit 2026-10-18).
        if (this.pathTravel?.active || (this.mode === 'focus' && !this.portalApproach?.active)) {
            // Hand the wheel this frame, including its horizon. The flight's
            // remaining distance must never become the player's first scroll.
            if (this.pathTravel?.active && this.pathTravel.sweep) this.targetPosition = this.currentPosition;
            if (this._openingFocus) this.followCameraUp.copy(this._openingFocus.up);
            this._cancelActiveAnimation(false);
            this.mode = 'follow';
        }

        // Apply magnetic friction if near a level
        let effectiveDelta = delta;
        const nearestLevel = this.findNearestLevel(this.targetPosition);

        if (nearestLevel) {
            const distance = Math.abs(this.targetPosition - nearestLevel);
            if (distance < this.config.magneticRadius) {
                // If we are moving AWAY from the level, don't apply as much friction
                // If we are moving TOWARDS or ACROSS the level, apply friction
                const movingAway = (delta > 0 && this.targetPosition > nearestLevel)
                    || (delta < 0 && this.targetPosition < nearestLevel);

                if (!movingAway) {
                    effectiveDelta *= this.config.magneticFriction;
                } else {
                    // Slight sticky feel when leaving too
                    effectiveDelta *= 0.6;
                }
            }
        }

        // THE PACE (odyssey-scroll-pace.js): the wheel slows through the climb into space, where
        // the picture changes far faster per unit of progress than anywhere else. Walked in small
        // steps, so a long swipe that runs on into the climb slows where it enters it, not only
        // where it began (a swipe from the sky used to carry the target across the whole climb).
        const wheel = effectiveDelta * this.config.scrollSpeed;
        const direction = Math.sign(wheel);
        let paced = this.targetPosition;
        for (let left = Math.abs(wheel); left > 1e-9; left -= SCROLL_PACE_WALK) {
            paced += direction * Math.min(left, SCROLL_PACE_WALK) * odysseyScrollPace(paced, this.chapterPositions);
        }
        // THE LEAD IS PACED TOO (2026-12-07): the target runs at most `maxLead` ahead of the eye in
        // the wheel's own measure (walked by the pace, as the wheel is), not in progress, so a
        // swipe let go at the cap glides about as far in the world, and as long, everywhere. In
        // progress the lead carried a glide ~2/3 of chapter 6's longer rail on, into the hole, and
        // ran ~8 s through the climb into space.
        const maxLead = Math.max(0.02, this.config.maxScrollVelocity * 1.25);
        const minTarget = Math.max(this.config.minPosition, this._pacedLeadEnd(-1, maxLead, paced));
        const maxTarget = Math.min(this.maxTravelPosition(), this._pacedLeadEnd(1, maxLead, paced));
        const clampedTarget = THREE.MathUtils.clamp(paced, minTarget, maxTarget);
        const advance = clampedTarget - this.targetPosition;

        this.targetPosition = clampedTarget;
        this.travelModel.lastInputAt = performance.now();
        this.travelModel.inputVelocity += advance * 1.1;
    }

    /**
     * Where the wheel's lead ends in `direction`: `measure` of the wheel's own measure from the eye,
     * walked by the pace as the wheel is (scroll). The walk stops once it is past `until`, the
     * wheel's own target: the lead cannot bind short of it.
     * @param {number} direction 1 ahead, -1 back
     * @param {number} measure the lead, in the wheel's measure
     * @param {number} until the wheel's target
     * @returns {number} progress
     * @private
     */
    _pacedLeadEnd(direction, measure, until) {
        let at = this.currentPosition;
        for (let left = measure; left > 1e-9 && (direction > 0 ? at < until : at > until); left -= SCROLL_PACE_WALK) {
            at += direction * Math.min(left, SCROLL_PACE_WALK) * odysseyScrollPace(at, this.chapterPositions);
        }
        return at;
    }

    findNearestLevel(position) {
        if (!this.levelPositions.length) return null;

        // Binary search for nearest position in sorted array
        let low = 0;
        let high = this.levelPositions.length - 1;

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            const val = this.levelPositions[mid];

            if (val < position) {
                low = mid + 1;
            } else if (val > position) {
                high = mid - 1;
            } else {
                return val; // Exact match
            }
        }

        // Check the two closest candidates
        const left = high >= 0 ? this.levelPositions[high] : null;
        const right = low < this.levelPositions.length ? this.levelPositions[low] : null;

        let nearest = null;
        let minDist = Infinity;

        if (left !== null) {
            minDist = Math.abs(position - left);
            nearest = left;
        }

        if (right !== null) {
            const dist = Math.abs(position - right);
            if (dist < minDist) {
                minDist = dist;
                nearest = right;
            }
        }

        // Only return if within reasonable range to care
        return minDist < 0.1 ? nearest : null;
    }

    /**
     * Pan to a specific position along the path
     * @param {number} position - 0 to 1
     * @param {number} duration - Animation duration in ms
     */
    panToPosition(position, duration = 1500, options = {}) {
        return this.travelToPosition(position, duration, options);
    }

    /**
     * Travel along the Odyssey path while keeping logical progress in sync.
     * @param {number} position - 0 to 1
     * @param {number} duration - Animation duration in ms
     * @param {Object} options
     * @returns {Promise<boolean>}
     */
    travelToPosition(position, duration = 1500, options = {}) {
        if (options.isCurrent?.() === false) return Promise.resolve(false);
        const clampedPosition = THREE.MathUtils.clamp(
            position,
            this.config.minPosition,
            this.config.maxPosition,
        );

        this._cancelActiveAnimation(false);
        this.portalApproach = null;
        this.mode = 'follow';
        this.targetPosition = clampedPosition;
        this.travelModel.velocity = 0;
        this.travelModel.inputVelocity = 0;
        if (duration <= 0) {
            this.pathTravel = null;
            this.setCurrentPosition(clampedPosition);
            // A cut settles everything, the lens too, even when it lands where the camera was: a
            // scenic return cuts to its orb from the entry zoom's FOV 42 and eased out on screen.
            this._teleportPending = true;
            this.updateFollowPosition({ position: clampedPosition, direct: true });
            return Promise.resolve(true);
        }
        this.isAnimating = true;
        this.animationKind = 'path-travel';

        const startPosition = THREE.MathUtils.clamp(
            options.startPosition ?? this.currentPosition,
            this.config.minPosition,
            this.config.maxPosition,
        );
        const travelDuration = Math.max(1, duration);
        const direction = Math.sign(clampedPosition - startPosition);

        const now = performance.now();
        const fromPosition = this._restingPosition(new THREE.Vector3());
        this.pathTravel = {
            active: true,
            startTime: now,
            lastUpdatedAt: now,
            elapsed: 0,
            paused: options.isPaused?.() === true,
            isPaused: options.isPaused,
            isCurrent: options.isCurrent,
            duration: travelDuration,
            startPosition,
            lastPosition: startPosition,
            endPosition: clampedPosition,
            direction,
            progress: 0,
            crossedBoundaryIds: [],
            // Through the black hole's plunge the trip eases in its travel measure, so it slows
            // there instead of crossing it in a few frames (CH7_PLUNGE_TRAVEL).
            plunge: plungeTravelTouches(startPosition, clampedPosition, this.chapterPositions)
                ? {
                    from: plungeTravelMeasure(startPosition, this.chapterPositions),
                    to: plungeTravelMeasure(clampedPosition, this.chapterPositions),
                }
                : null,
            // Distinguish the 6->7 black-hole dive from other weighted travels (3's ocean breach
            // and 8's Fold exit) so Chapter 8's and Chapter 3's authored arrival moves still play.
            blackHolePlunge: isBlackHolePlungeTrip(startPosition, clampedPosition, this.chapterPositions),
            // The pose the trip eases out of (TRAVEL_BLEND_IN_MS), without this frame's breathing.
            from: {
                position: fromPosition,
                look: this.lookAtTarget.clone(),
                up: this.followCameraUp.clone(),
            },
            blendMs: Math.min(TRAVEL_BLEND_IN_MS, travelDuration * TRAVEL_BLEND_SHARE),
            // The opening sweep's profile (SWEEP_TRAVEL): its cruise and the wheel's pace on the way.
            sweep: options.profile === 'sweep',
            paced: null,
        };
        if (this.pathTravel.sweep) this.pathTravel.paced = this._buildSweepPacing(this.pathTravel);

        return new Promise((resolve) => {
            this.animationResolve = resolve;
            this.currentPosition = startPosition;
            this.updateFollowPosition({ direct: true });
            this._blendTravelStart(this.pathTravel);
        });
    }

    /**
     * Ease the rail frame the trip has just placed the camera on from the pose the trip started
     * in (smoothstep over `blendMs` of the trip's own clock), then let go of that pose.
     * @private
     */
    _blendTravelStart(travel) {
        const from = travel?.from;
        if (!from) return;
        let t = travel.blendMs > 0 ? THREE.MathUtils.clamp(travel.elapsed / travel.blendMs, 0, 1) : 1;
        if (travel.sweep && travel.startPosition < 0.003) {
            // The first bend doubles back over the lake. A chase camera on
            // that tangent swings from shore to shore. Lift from the opening
            // view into the shaft instead, meeting the moving rail at speed.
            const shaft = this.chapter1EndPosition * 0.32;
            const join = Math.min(shaft, travel.endPosition);
            t = THREE.MathUtils.clamp((travel.lastPosition - travel.startPosition)
                / Math.max(join - travel.startPosition, 1e-6), 0, 1);
            if (t < 1) {
                const ahead = Math.min(join, THREE.MathUtils.lerp(shaft, travel.lastPosition, t));
                const { camPos, lookTarget, normal } = this.computeFollowFrame(ahead);
                this.camera.position.copy(camPos);
                this.lookAtTarget.copy(lookTarget);
                this.followCameraUp.copy(normal);
            }
        }
        if (t >= 1) {
            travel.from = null;
            return;
        }
        const w = t * t * (3 - 2 * t);
        const b = this._travelBlend || (this._travelBlend = {
            fromDir: new THREE.Vector3(),
            railDir: new THREE.Vector3(),
            turn: new THREE.Quaternion(),
            partial: new THREE.Quaternion(),
        });
        // The VIEW DIRECTION turns, not the look point: lerping from the orb a close-up looks at
        // to the rail's target far ahead swept the view fastest at the start (7 deg a frame of a
        // 68 deg turn in the first 100 ms, measured); a slerp spreads the turn over the blend.
        const fromDistance = b.fromDir.subVectors(from.look, from.position).length();
        const railDistance = b.railDir.subVectors(this.lookAtTarget, this.camera.position).length();
        // lerpVectors(a, b, w) reads b per component before writing it, so b may be the target.
        this.camera.position.lerpVectors(from.position, this.camera.position, w);
        if (fromDistance > 1e-6 && railDistance > 1e-6) {
            b.fromDir.divideScalar(fromDistance);
            b.railDir.divideScalar(railDistance);
            b.turn.setFromUnitVectors(b.fromDir, b.railDir);
            b.partial.identity().slerp(b.turn, w);
            this.lookAtTarget.copy(this.camera.position).addScaledVector(
                b.fromDir.applyQuaternion(b.partial),
                THREE.MathUtils.lerp(fromDistance, railDistance, w),
            );
        } else {
            this.lookAtTarget.lerpVectors(from.look, this.lookAtTarget, w);
        }
        this.followCameraUp.lerpVectors(from.up, this.followCameraUp, w).normalize();
    }

    /**
     * Focus camera on a specific node position
     * @param {THREE.Vector3} nodePosition
     * @param {number} duration - Animation duration in ms
     */
    /**
     * @param {THREE.Vector3} nodePosition
     * @param {number} [duration]
     * @param {{viewDir?: THREE.Vector3, up?: THREE.Vector3, railProgress?: number, sceneryFrom?: number, sweep?: boolean}} [options]
     *   viewDir: the direction to look at the orb ALONG (unit). Default: from +z, the fixed framing
     *   every chapter used to share. up: the scene's up for the eye's small lift (default world
     *   up). railProgress: the orb's progress on the rail, so the eye's offset from today's rail
     *   glides to the orb's (railCarry; without it the offset holds). sceneryFrom
     *   keeps the alpine weather on the eye during a direct move between orbs.
     */
    focusOnNode(nodePosition, duration = 800, {
        viewDir = null, up = null, railProgress = null, sceneryFrom = null, sweep = false,
    } = {}) {
        this._cancelActiveAnimation(false);
        this.portalApproach = null;
        this.mode = 'focus';
        this.isAnimating = true;
        this.animationKind = 'focus';
        this.animationStartTime = performance.now();
        this.animationDuration = duration;
        this._carryFrom.copy(this.railCarry);
        this._sceneryFrom = sceneryFrom;
        this._focusEase = 0;
        if (Number.isFinite(railProgress)) this._railOffsetAt(railProgress, this._carryTo);
        else this._carryTo.copy(this.railCarry);
        this._carryGlides = true;

        this._restingPosition(this.animationStartPos);
        if (viewDir?.isVector3 && viewDir.lengthSq() > 1e-8) {
            this.animationEndPos.copy(nodePosition)
                .addScaledVector(viewDir, -this.config.focusDistance)
                .addScaledVector(up?.isVector3 ? up : FREE_CAMERA_WORLD_UP, 2);
        } else {
            this.animationEndPos.copy(nodePosition).add(new THREE.Vector3(0, 2, this.config.focusDistance));
        }

        this.animationStartLookAt.copy(this.lookAtTarget);
        this.animationEndLookAt.copy(nodePosition);
        if (sweep && duration > 0) {
            this._openingFocus = createOpeningFocus(this);
            this.animationDuration = Math.max(duration, this._openingFocus.duration);
        }
        // The valley seats face up the route. A straight interpolation passes
        // within two units of the glass at 23. Only bend direct mountain moves.
        const valley = Number.isFinite(sceneryFrom)
            && this.currentPosition >= this.chapterPositions[3] && this.currentPosition < this.chapterPositions[4];
        this._mountainGlideLength = valley ? this.animationStartPos.distanceTo(this.animationEndPos) : 0;
        // Land on the path camera's own lens. A return from a level focuses here straight after
        // the entry zoom (FOV 42) or the portal plunge (34), and focus never re-applies the base.
        this.animationStartFov = this.camera.fov;
        this.animationEndFov = this._resolveBaseFov();
        // Focus leaves the travel model alone, so a scroll's velocity would never decay and the
        // map would read as "still scrolling" (background warming waits on it).
        this.travelModel.velocity = 0;
        this.travelModel.inputVelocity = 0;

        if (duration <= 0) {
            this.camera.position.copy(this.animationEndPos);
            this._forgetAppliedOffsets();
            this.lookAtTarget.copy(this.animationEndLookAt);
            this.camera.fov = this.animationEndFov;
            this.camera.updateProjectionMatrix();
            this.railCarry.copy(this._carryTo);
            this._carryGlides = false;
            this.isAnimating = false;
            this.animationKind = null;
            return Promise.resolve(true);
        }

        return new Promise((resolve) => {
            this.animationResolve = resolve;
        });
    }

    /**
     * Rapid zoom into a position (for dramatic level entry)
     * @param {THREE.Vector3} targetPosition - Position to zoom toward
     * @param {number} duration - Animation duration in ms
     */
    zoomToPosition(targetPosition, duration = 600) {
        this._cancelActiveAnimation(false);
        this.portalApproach = null;
        this.mode = 'focus';
        this.isAnimating = true;
        this.animationKind = 'zoom';
        this.animationStartTime = performance.now();
        this.animationDuration = duration;

        this._restingPosition(this.animationStartPos);

        // Zoom very close to the position (almost inside it)
        const zoomOffset = new THREE.Vector3(0, 0, 1); // Very close
        this.animationEndPos.copy(targetPosition).add(zoomOffset);

        this.animationStartLookAt.copy(this.lookAtTarget);
        this.animationEndLookAt.copy(targetPosition);
        this.animationStartFov = this.camera.fov;
        this.animationEndFov = this.camera.fov;

        console.log('[Camera] Zooming to position', targetPosition);

        return new Promise((resolve) => {
            this.animationResolve = resolve;
        });
    }

    /**
     * Clean level-entry zoom for Odyssey board launch.
     * Uses one eased dolly plus a controlled FOV contraction.
     * @param {Object} config
     * @param {THREE.Vector3} config.targetPosition
     * @param {number} [config.durationMs]
     * @param {number} [config.fovStart]
     * @param {number} [config.fovEnd]
     * @param {number} [config.distanceBias]
     * @returns {boolean}
     */
    playLevelEntryZoom({
        targetPosition,
        durationMs = 520,
        fovStart = this.camera.fov,
        fovEnd = Math.max(34, this.camera.fov - 12),
        distanceBias = 0.34,
    } = {}) {
        if (!(targetPosition instanceof THREE.Vector3)) {
            return false;
        }

        this._cancelActiveAnimation(false);
        this.portalApproach = null;
        this.mode = 'focus';
        this.isAnimating = true;
        this.animationKind = 'level-entry-zoom';
        this.animationStartTime = performance.now();
        this.animationDuration = Math.max(1, durationMs);

        const startPosition = this._restingPosition(new THREE.Vector3());
        const direction = startPosition.clone().sub(targetPosition);
        if (direction.lengthSq() < 1e-6) {
            this.camera.getWorldDirection(direction);
            direction.multiplyScalar(-1);
        }
        direction.normalize();

        const startDistance = Math.max(startPosition.distanceTo(targetPosition), 1);
        const stopDistance = THREE.MathUtils.clamp(startDistance * distanceBias, 2.75, 14);
        const endPosition = targetPosition.clone()
            .addScaledVector(direction, stopDistance)
            .add(new THREE.Vector3(0, 0.2, 0));

        this.animationStartPos.copy(startPosition);
        this.animationEndPos.copy(endPosition);
        this.animationStartLookAt.copy(this.lookAtTarget);
        this.animationEndLookAt.copy(targetPosition);
        this.animationStartFov = fovStart;
        this.animationEndFov = Math.min(fovStart, fovEnd);
        this.camera.fov = fovStart;
        this.camera.updateProjectionMatrix();

        return true;
    }

    /**
     * Dedicated portal-entry approach used during Odyssey orb lock.
     * The motion is split into alignment, accelerating dolly, then suction into the orb.
     * @param {Object} config
     * @param {THREE.Vector3} config.targetPosition
     * @param {number} [config.targetRadius]
     * @param {number} [config.duration]
     * @param {string} [config.motionPreset]
     * @returns {boolean}
     */
    playPortalApproach({
        targetPosition,
        targetRadius = 0.14,
        duration = 650,
        motionPreset = 'default',
    } = {}) {
        if (!(targetPosition instanceof THREE.Vector3)) {
            return false;
        }

        this._cancelActiveAnimation(false);
        const startPosition = this._restingPosition(new THREE.Vector3());
        const startLookAt = this.lookAtTarget.clone();
        const startDistance = Math.max(startPosition.distanceTo(targetPosition), 1);
        const approachDirection = startPosition.clone().sub(targetPosition);

        if (approachDirection.lengthSq() < 1e-6) {
            this.camera.getWorldDirection(approachDirection);
            approachDirection.multiplyScalar(-1);
        }
        approachDirection.normalize();

        const cameraQuaternion = this.camera.quaternion.clone();
        const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(cameraQuaternion).normalize();
        const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cameraQuaternion).normalize();

        const nearDistance = -0.05; // Plunge straight through the literal center
        const midDistance = Math.max(1.5, startDistance * 0.42);
        const lockDistance = Math.max(midDistance + 2.8, startDistance * 0.82);

        const lockPosition = targetPosition.clone()
            .addScaledVector(approachDirection, lockDistance)
            .addScaledVector(cameraUp, 0.22);
        const midPosition = targetPosition.clone()
            .addScaledVector(approachDirection, midDistance)
            .addScaledVector(cameraRight, 0.42)
            .addScaledVector(cameraUp, 0.12);
        const finalPosition = targetPosition.clone()
            .addScaledVector(approachDirection, nearDistance);

        this.mode = 'focus';
        this.isAnimating = false;
        this.animationKind = null;
        this.fovPulseActive = false;
        this.portalApproach = {
            active: true,
            startTime: performance.now(),
            duration: Math.max(1, duration),
            startPosition,
            startLookAt,
            targetPosition: targetPosition.clone(),
            targetRadius: THREE.MathUtils.clamp(targetRadius, 0.04, 0.38),
            motionPreset,
            startFov: this.camera.fov,
            lockPosition,
            midPosition,
            finalPosition,
            approachDirection,
            cameraRight,
            cameraUp,
        };

        return true;
    }

    /**
     * Quick zoom in (for fallback)
     * @param {number} factor - Zoom multiplier
     * @param {number} duration - Animation duration in ms
     */
    zoomIn(factor = 2, duration = 600) {
        this._cancelActiveAnimation(false);
        this.isAnimating = true;
        this.animationKind = 'zoom';
        this.animationStartTime = performance.now();
        this.animationDuration = duration;

        this._restingPosition(this.animationStartPos);

        // Move camera closer along the look direction
        const direction = new THREE.Vector3();
        this.camera.getWorldDirection(direction);
        this.animationEndPos.copy(this.camera.position).addScaledVector(direction, this.config.focusDistance * factor);

        this.animationStartLookAt.copy(this.lookAtTarget);
        this.animationEndLookAt.copy(this.lookAtTarget);
        this.animationStartFov = this.camera.fov;
        this.animationEndFov = this.camera.fov;

        return new Promise((resolve) => {
            this.animationResolve = resolve;
        });
    }

    /**
     * Update camera each frame
     * @param {number} deltaTime
     */
    update(deltaTime) {
        // The carry stays published on the camera (a caller that clears its userData loses it).
        const seen = this.camera?.userData;
        if (seen && seen.railCarry !== this.railCarry) seen.railCarry = this.railCarry;
        // Update breathing time
        this.breatheTime += deltaTime;
        // Take last frame's breathing offset back out so the follow/animation maths always
        // starts from the un-breathed pose (the offset is re-applied after the follow).
        this._breathWasApplied = this._breathApplied;
        if (this._breathApplied) {
            this.camera.position.sub(this._breathOffset);
            this._breathApplied = false;
        }
        if (this._lookApplied) {
            this.camera.position.sub(this._lookOffset);
            this._lookApplied = false;
        }
        // Desired view-axis roll for this frame, applied AFTER lookAt() (which would otherwise
        // rebuild the quaternion and discard any camera.rotation.z written before it). Set by
        // applyBreathingMotion() and updatePortalApproach(); 0 = no roll. (masterplan §2 #6)
        this._pendingViewRoll = 0;
        this.applyFrameShift(deltaTime);
        const teleported = this._teleportPending === true;
        this._teleportPending = false;
        if (teleported) {
            this.teleportCount += 1;
            Object.assign(this.directorCamera, this.directorCameraTarget);
            this.cinematicConfig.baseFov = this.directorCamera.fovBase;
            this._framingInitialized = false; // updateChapterFraming snaps to the target
        }
        this.updateDirectorCamera(deltaTime);
        this.updateChapterFraming(deltaTime);
        // A cut that lands in a close-up (an orb chosen with reduced motion, or any zero-length
        // trip) runs no follow frame at its new place, and the camera kept the up of the place it
        // came from: arriving in the city from the fold rolled the city ~70 degrees (deep chapters
        // audit, 2026-11-25). The framing has just snapped to the new place; take its up too.
        // ...AND A GLIDE BRINGS IT ROUND (2026-12-06). A move to an orb in its own chapter is a
        // jump of the rail too, with the eye gliding to the new close-up: the up snapped on the
        // glide's first frame, and the whole view rolled with it between two frames (1.5 degrees
        // from orb 43 to orb 47, the giant stepping 2 % of the frame). It now comes round over
        // the glide; only a cut still takes it at once.
        if (teleported && this.mode !== 'follow' && this.mode !== 'free') {
            const up = this.computeFollowFrame(this.currentPosition).normal;
            const glides = this.isAnimating && this.animationKind === 'focus' && this.animationDuration > 0;
            if (glides) {
                this._upGlide.active = true;
                this._upGlide.time = 0;
                this._upGlide.seconds = Math.max(0.3, this.animationDuration / 1000);
                this._upGlide.from.copy(this.followCameraUp);
                this._upGlide.to.copy(up);
            } else {
                this._upGlide.active = false;
                this.followCameraUp.copy(up);
            }
        }
        this._glideFollowUp(deltaTime);

        this.updateArrivalShot(deltaTime);

        if (this.pathTravel?.active) {
            this.updatePathTravel();
        } else if (this.portalApproach?.active) {
            this._appliedFallEyeOffset.set(0, 0, 0);
            this.updatePortalApproach();
        } else if (this.isAnimating) {
            this._appliedFallEyeOffset.set(0, 0, 0);
            this.updateAnimation();
        } else if (this.mode === 'follow') {
            if (teleported) {
                this.updateFollowPosition({ direct: true });
            } else {
                this.updateFollow(deltaTime);
            }
        }

        this.updateSeamBeat();
        this.updateVistaBeat();

        // Apply cinematic breathing effects
        this.applyBreathingMotion(deltaTime);
        this.applyLookAround(deltaTime);

        // Keep the baseline framing synced to the OdysseyDirector camera profile.
        this.applyBaseFov(deltaTime, teleported);

        // Update FOV pulse
        this.updateFovPulse(deltaTime);

        // Free camera is driven directly from its quaternion to avoid lookAt singularities.
        if (this.mode === 'free') {
            this._appliedFallEyeOffset.set(0, 0, 0);
            this._aimLive = false;
            this.camera.quaternion.copy(this.freeCameraQuaternion);
            this.camera.updateMatrixWorld(true);
            return;
        }

        this.camera.up.copy(this._openingFocus?.up || this.followCameraUp || FREE_CAMERA_WORLD_UP);
        this.camera.lookAt(this.lookAtTarget);
        // The view as it would be without the look around and the breathing (getAimCamera), then
        // the look's turn toward the cursor (LOOK_AROUND) on the aimed view.
        const looking = this._captureAimPose();
        this.applyLookTurn();
        if (looking) this._turnedQuaternion.copy(this.camera.quaternion);
        this._aimRoll = looking ? (this._pendingViewRoll || 0) : 0;

        // Re-apply the subtle breathing / portal-approach roll about the local view axis,
        // AFTER lookAt has set the orientation (masterplan §2 #6 — this roll was previously
        // written to camera.rotation.z before lookAt and silently discarded every frame).
        if (this._pendingViewRoll) {
            this.camera.rotateZ(this._pendingViewRoll);
        }
        this.applyFramingRoll();
        // A chapter arrival's gaze coming round onto its view (odyssey-arrival-move.js).
        applyArrivalMove(this, deltaTime);
        this._publishAimPose(looking);
    }

    /**
     * THE VIEW WITHOUT THE LOOK AROUND (2026-12-07). Olov: "As we drift towards the black hole it
     * like moves to the right towards the gas giant and kind locks ... I want it to appear and feel
     * stable." The black hole is seated on the camera's basis from the 6->7 lock on (GREAT_HOLE_LOCK),
     * and the camera's basis carried the cursor's turn: with the pointer to the right the view turns
     * ~7-16 deg right, the rail and orbs slide left on the screen, and the hole slid off the rail's
     * end onto the middle of the screen, toward the giant, and stayed there. The heroes seat on this
     * camera instead: the eye where it is, aimed as the camera would be with the cursor in the middle
     * (the look's eye shift taken out of the aim too), with every turn that comes after the look's
     * (a framing's roll, an arrival's gaze). Null while the look rests in the middle, in free look and
     * with reduced motion: the render camera is that view then.
     *
     * ...AND WITHOUT THE BREATHING (2026-12-07, the same day). Olov: "the black hole still moves
     * around a bit while we drift towards it". The breathing sways the eye half a unit about its
     * place while it looks at a target thirty-odd units ahead, so the aim swung 0.2-0.4 deg every
     * four to five seconds, and it rolls the view about its axis (as a glide's bank does): the hole,
     * seated on that aim, swayed and rolled against the stars and the giant while everything else
     * far away held still. The aim is now taken from where the eye stands without the breathing's
     * offset, and the view-axis roll (breathing, a glide's bank, an orb plunge's suction) is taken
     * back out: the hole holds its place in the sky like the stars do, and the breathing moves the
     * view over all of them alike. Live whenever the look or the breathing is on.
     * @returns {THREE.PerspectiveCamera|null}
     */
    getAimCamera() {
        return this._aimLive ? this._aimCamera : null;
    }

    /**
     * Right after lookAt, before the look's turn: the aim the eye would have without the look
     * around and the breathing (from where the eye stands without their shifts, at the same target).
     * @returns {boolean} whether the look or the breathing moves the view this frame
     * @private
     */
    _captureAimPose() {
        const { x, y } = this._look;
        const rolls = Math.abs(this._pendingViewRoll || 0) > 1e-9;
        if (!this._lookApplied && !this._breathApplied && !rolls && Math.abs(x) < 1e-5 && Math.abs(y) < 1e-5) {
            this._aimLive = false;
            return false;
        }
        this._restingPosition(this._aimEye);
        // A camera's lookAt: eye first (Object3D.lookAt for cameras).
        this._aimMatrix.lookAt(this._aimEye, this.lookAtTarget, this.camera.up);
        this._aimQuaternion.setFromRotationMatrix(this._aimMatrix);
        return true;
    }

    /**
     * At the end of the update: the aim with whatever was turned after the look's turn (all of it
     * about the view's own axes, so it carries over as a right-multiplied delta) except the pending
     * view roll, published on the aim camera with the render camera's eye and lens.
     * @param {boolean} looking what _captureAimPose returned this frame
     * @private
     */
    _publishAimPose(looking) {
        if (!looking) {
            this._aimLive = false;
            return;
        }
        const cam = this.camera;
        if (!this._aimCamera) this._aimCamera = new THREE.PerspectiveCamera(cam.fov, cam.aspect, cam.near, cam.far);
        const aim = this._aimCamera;
        if (aim.fov !== cam.fov || aim.aspect !== cam.aspect || aim.near !== cam.near || aim.far !== cam.far) {
            aim.fov = cam.fov;
            aim.aspect = cam.aspect;
            aim.near = cam.near;
            aim.far = cam.far;
            aim.updateProjectionMatrix();
        }
        this._afterTurn.copy(this._turnedQuaternion).invert().multiply(cam.quaternion);
        // The pending roll was the first turn after the look's (update()), the left-most factor here:
        // the same turn the other way, on the left, takes it back out.
        if (this._aimRoll) {
            this._afterTurn.premultiply(this._aimUnroll.setFromAxisAngle(AIM_VIEW_AXIS, -this._aimRoll));
        }
        // The render camera's eye (the traced hole's shader measures from it), only the turn out.
        aim.position.copy(cam.position);
        aim.up.copy(cam.up);
        aim.quaternion.copy(this._aimQuaternion).multiply(this._afterTurn);
        aim.updateMatrixWorld(true);
        this._aimLive = true;
    }

    /**
     * The active framing's authored roll (chapter 7's fall), about the view axis, after lookAt.
     * Public so harnesses that drive lookAt themselves (the ch7 playground bench) can apply it.
     */
    applyFramingRoll() {
        const rollDeg = this._activeFraming?.rollDeg ?? 0;
        if (rollDeg) this.camera.rotateZ(THREE.MathUtils.degToRad(rollDeg));
    }

    /**
     * The opening sweep's measure along its trip: share of the paced distance (each step weighed
     * by 1 / odysseyScrollPace at its place) at each of SWEEP_TRAVEL.samples steps of the trip's own
     * parameter (the plunge's measure through the black hole, else progress), so the sweep slows
     * where the wheel does.
     * @param {object} travel this.pathTravel
     * @returns {Float32Array | null} the cumulative shares, or null when the trip has no length
     * @private
     */
    _buildSweepPacing(travel) {
        const n = SWEEP_TRAVEL.samples;
        const at = (q) => (travel.plunge
            ? plungeTravelProgress(THREE.MathUtils.lerp(travel.plunge.from, travel.plunge.to, q), this.chapterPositions)
            : THREE.MathUtils.lerp(travel.startPosition, travel.endPosition, q));
        const cp = this.chapterPositions || [];
        // Chapter units: the chapter's index plus how far through it (each chapter one unit long).
        const unitOf = (p) => {
            for (let c = 0; c < cp.length - 1; c += 1) {
                if (p < cp[c + 1] || c === cp.length - 2) {
                    const span = Math.max(1e-6, cp[c + 1] - cp[c]);
                    return c + THREE.MathUtils.clamp((p - cp[c]) / span, 0, 1);
                }
            }
            return p;
        };
        const paced = new Float32Array(n + 1);
        const units = new Float32Array(n + 1);
        let pacedTotal = 0;
        let unitTotal = 0;
        let previous = at(0);
        for (let i = 1; i <= n; i += 1) {
            const position = at(i / n);
            const middle = (position + previous) / 2;
            pacedTotal += Math.abs(position - previous) / odysseyScrollPace(middle, this.chapterPositions);
            unitTotal += Math.abs(unitOf(position) - unitOf(previous));
            paced[i] = pacedTotal;
            units[i] = unitTotal;
            previous = position;
        }
        if (!(pacedTotal > 1e-9)) return null;
        const share = unitTotal > 1e-9 ? SWEEP_TRAVEL.chapterShare : 0;
        const table = new Float32Array(n + 1);
        for (let i = 1; i <= n; i += 1) {
            table[i] = ((1 - share) * (paced[i] / pacedTotal)) + (share * (unitTotal > 1e-9 ? units[i] / unitTotal : 0));
        }
        // Ease across changes of pace at chapter boundaries. A symmetric
        // average preserves the cruise on either side and both endpoints.
        for (let i = 1, left = 0; i < n; i += 1) {
            const here = table[i];
            table[i] = (left + 2 * here + table[i + 1]) / 4;
            left = here;
        }
        return table;
    }

    /**
     * How far the follow aim is held on the rail's drawn end (RAIL_END_AIM), and where that end is.
     * @param {number} lookAheadT the look-ahead's raw progress
     * @param {number} position the camera's progress
     * @param {THREE.Vector3} out the rail's drawn end (world), written when the weight is > 0
     * @returns {number} 0..1
     * @private
     */
    _resolveRailEndAim(lookAheadT, position, out) {
        // The rail's end while it is held (odyssey-path-horizon.js): the mouth, chapter 6's end. A
        // fixed point, so the aim never chases the horizon as it opens; the weight's two ramps (the
        // look-ahead reaching it, the release round the reveal) say when it applies.
        const mouth = this.chapterPositions?.[ODYSSEY_PATH_HORIZON.chapter];
        if (!Number.isFinite(mouth)) return 0;
        const { lead } = RAIL_END_AIM;
        const x = THREE.MathUtils.clamp((lookAheadT - (mouth - lead)) / lead, 0, 1);
        let weight = x * x * (3 - (2 * x));
        // ...and it lets go as the way on is laid out inside the hole (the reveal), at its pace.
        const reveal = resolveOdysseyPathReveal(this.chapterPositions, this.levelPositions);
        if (reveal && reveal.end > reveal.start) {
            const from = reveal.start - RAIL_END_AIM.releaseEarly;
            const to = reveal.end + RAIL_END_AIM.releaseLate;
            const r = THREE.MathUtils.clamp((position - from) / (to - from), 0, 1);
            weight *= 1 - (r * r * (3 - (2 * r)));
        }
        if (weight <= 0) return 0;
        const { position: end } = this.getPathDataAt(
            mouth,
            this._frameRailEndScratch,
            this._frameThrow,
            this._frameThrow,
            this._frameThrow,
        );
        out.copy(end);
        return weight;
    }

    /**
     * How far the follow aim is held on the hero frame (CHAPTER_6_HERO_AIM), and that frame's view
     * axis from this eye.
     * @param {number} position the camera's progress
     * @param {THREE.Vector3} camPos the eye
     * @param {THREE.Vector3} cameraUp the frame's up
     * @param {THREE.Vector3} out the view axis (unit), written when the weight is > 0
     * @returns {number} 0..1
     * @private
     */
    _resolveHeroAim(position, camPos, cameraUp, out) {
        // Only while the hole hangs: path-locked (`?odysseyHoleHangs=0`) it rides the rail's end,
        // and so must the aim.
        if (!greatHoleHangs()) return 0;
        const positions = this.chapterPositions;
        const start = positions?.[5];
        const end = positions?.[6];
        if (!(end > start)) return 0;
        const { from, to } = CHAPTER_6_HERO_AIM;
        const x = THREE.MathUtils.clamp((((position - start) / (end - start)) - from) / (to - from), 0, 1);
        // Smootherstep in, and out with the hole's own release across the run-in.
        const weight = (x * x * x * (x * ((x * 6) - 15) + 10)) * (1 - greatHoleRelease(position, positions));
        if (weight <= 0) return 0;
        // Today's place, moved with this eye (THE FAR SCENE KEEPS PACE, railCarry): the hole is
        // drawn there for every eye on chapter 6's longer rail, so from every eye it is today's aim.
        const place = resolveGreatHolePlaceOn(
            this.pathCurve?.rawCurve ?? this.pathCurve,
            positions,
            this._frameHeroPlace,
        );
        if (!place) return 0;
        place.add(this._railOffsetAt(position, this._frameHeroCarry));
        if (!resolveGreatHoleAimDirection(camPos, place, cameraUp, out)) return 0;
        return weight;
    }

    /**
     * Where the cursor is over the map (LOOK_AROUND), -1..1 each way: x to the right, y up.
     * @param {number} x
     * @param {number} y
     */
    setLookPointer(x, y) {
        // Measured from the middle of the free frame (FRAME_SHIFT), out to its edge (the free part is
        // as wide to either side of its own middle): with the orb's card over the right of the
        // screen the cursor reached less than half of the look to the right, and all of it to the left.
        const from = (v, middle) => {
            const reach = Math.max(0.2, 1 - Math.abs(middle));
            return THREE.MathUtils.clamp(((Number(v) || 0) - middle) / reach, -1, 1);
        };
        this._lookTarget.x = from(x, this._frameTarget.x * 2);
        this._lookTarget.y = from(y, this._frameTarget.y * 2);
    }

    /** The cursor has left the map: the look eases back to rest (the orb in the frame's middle). */
    restLook() {
        this._lookTarget.x = 0;
        this._lookTarget.y = 0;
    }

    /**
     * Where the middle of the free part of the frame is (FRAME_SHIFT): in half-screens from the
     * screen's middle, x to the right, y up. (0, 0) is the whole screen.
     * @param {number} x
     * @param {number} y
     */
    setFrameCentre(x, y) {
        const shift = resolveFrameShift(x, y);
        this._frameTarget.x = shift.x;
        this._frameTarget.y = shift.y;
    }

    /** The lens's shift this frame, as shares of the screen's width and height (x right, y up). */
    getFrameShift() {
        return this._frameApplied;
    }

    /**
     * Ease the lens toward the free frame's middle and write it to the camera (FRAME_SHIFT). The
     * first one asked for is taken at once, as is every one with reduced motion.
     * @param {number} deltaTime seconds
     */
    applyFrameShift(deltaTime = 0) {
        const target = this._frameTarget;
        const eased = this._frame;
        const asked = target.x !== 0 || target.y !== 0;
        if (!this._frameSeen || this.prefersReducedMotion()) {
            eased.x = target.x;
            eased.y = target.y;
            if (asked) this._frameSeen = true;
        } else {
            const damp = 1 - Math.exp(-FRAME_SHIFT.dampRate * Math.max(0, deltaTime));
            eased.x += (target.x - eased.x) * damp;
            eased.y += (target.y - eased.y) * damp;
            if (Math.abs(target.x - eased.x) < 1e-4) eased.x = target.x;
            if (Math.abs(target.y - eased.y) < 1e-4) eased.y = target.y;
        }
        const applied = this._frameApplied;
        if (Math.abs(eased.x - applied.x) < 2e-5 && Math.abs(eased.y - applied.y) < 2e-5) return;
        applied.x = eased.x;
        applied.y = eased.y;
        if (!this.camera?.isPerspectiveCamera) return;
        if (applied.x === 0 && applied.y === 0) {
            this.camera.clearViewOffset();
            return;
        }
        // A view offset in shares of the frame: the window slides the other way, so the picture's
        // centre moves by (x, y) on the screen. (setViewOffset takes the camera's aspect from the
        // full frame it is given, so the frame is given as aspect x 1.)
        const { aspect } = this.camera;
        this.camera.setViewOffset(aspect, 1, -applied.x * aspect, applied.y, aspect, 1);
    }

    /**
     * Ease the look toward the cursor and shift the eye a little toward its side (LOOK_AROUND's
     * parallax). Applied after the follow, every animation and the breathing, and taken out again
     * at the start of the next update, so nothing the camera works out from its pose ever sees it.
     * The turn itself comes after the aim (applyLookTurn).
     * @param {number} deltaTime seconds
     */
    applyLookAround(deltaTime = 0) {
        if (this.mode === 'free' || this.prefersReducedMotion()) {
            this._look.x = 0;
            this._look.y = 0;
            return;
        }
        const damp = 1 - Math.exp(-LOOK_AROUND.dampRate * Math.max(0, deltaTime));
        this._look.x += (this._lookTarget.x - this._look.x) * damp;
        this._look.y += (this._lookTarget.y - this._look.y) * damp;
        if (Math.abs(this._look.x) < 1e-5 && Math.abs(this._look.y) < 1e-5) return;
        const forward = this._breathForward.copy(this.lookAtTarget).sub(this.camera.position);
        const distance = forward.length();
        if (!(distance > 1e-4)) return;
        forward.divideScalar(distance);
        const right = this._breathRight.crossVectors(forward, this.followCameraUp || FREE_CAMERA_WORLD_UP);
        if (right.lengthSq() < 1e-8) return;
        right.normalize();
        const up = this._breathUp.crossVectors(right, forward).normalize();
        // One screen height at the look target, the rig's unit (camera-rig.js).
        const screen = THREE.MathUtils.degToRad(this.camera.fov || 60) * distance;
        this._lookOffset.set(0, 0, 0)
            .addScaledVector(right, this._look.x * LOOK_AROUND.shift * screen)
            .addScaledVector(up, this._look.y * LOOK_AROUND.shift * 0.6 * screen);
        this.camera.position.add(this._lookOffset);
        this._lookApplied = true;
    }

    /**
     * Turn the aimed view toward the cursor (LOOK_AROUND): about the scene's up for the sideways
     * look, then about the view's own right for up and down. Called right after lookAt; the roll
     * that follows is about the turned view.
     */
    applyLookTurn() {
        const { x, y } = this._look;
        if (Math.abs(x) < 1e-5 && Math.abs(y) < 1e-5) return;
        if (this.mode === 'free' || this.prefersReducedMotion()) return;
        const axis = this._lookTurnAxis.copy(this.followCameraUp || FREE_CAMERA_WORLD_UP);
        if (axis.lengthSq() < 1e-8) return;
        axis.normalize();
        // A positive turn about up looks left: the cursor's right is the negative.
        this.camera.rotateOnWorldAxis(axis, -THREE.MathUtils.degToRad(LOOK_AROUND.yawDeg) * x);
        this.camera.rotateX(THREE.MathUtils.degToRad(LOOK_AROUND.pitchDeg) * y);
    }

    /**
     * The camera was placed outright (an instant focus, a direct follow): it no longer carries the
     * breathing and look-around offsets, so the next update must not take them out of it.
     */
    _forgetAppliedOffsets() {
        this._breathApplied = false;
        this._lookApplied = false;
    }

    /** The camera's up coming round to the new close-up's over a glide to an orb (see update()). */
    _glideFollowUp(deltaTime) {
        const glide = this._upGlide;
        if (!glide.active) return;
        // The follow camera and the free camera keep their own up.
        if (this.mode === 'follow' || this.mode === 'free') {
            glide.active = false;
            return;
        }
        glide.time += Math.max(0, deltaTime);
        const t = Math.min(1, glide.time / glide.seconds);
        // Smootherstep, as the glide itself (updateAnimation).
        const eased = t * t * t * (t * ((t * 6) - 15) + 10);
        this.followCameraUp.copy(glide.from).lerp(glide.to, eased).normalize();
        if (t >= 1) {
            this.followCameraUp.copy(glide.to);
            glide.active = false;
        }
    }

    /**
     * THE BREATH LETS GO (2026-12-06). A glide to an orb starts from the eye's place without its
     * breathing offset, and the breathing stopped on that frame: the eye lost the whole offset it
     * had (0.4-0.6 u) between two frames. An orb's close-up looks at an orb a dozen units away, so
     * the view swung about 3 degrees with it, and everything far (the black hole, the giant)
     * stepped ~3 % of the frame's width the moment an orb was chosen. The offset the eye had is
     * now let go over BREATH_RELEASE_SECONDS, eased at both ends, on top of the glide. Only where
     * the breathing was on the frame before, and not in the plunge into an orb or the free camera,
     * which never had it.
     * @param {number} deltaTime seconds
     */
    _releaseBreath(deltaTime) {
        const gliding = this.isAnimating && this.mode === 'focus' && !this.portalApproach?.active;
        if (!gliding || !this._breathWasApplied) return;
        if (!this._breathReleasing) {
            this._breathReleasing = true;
            this._breathReleaseTime = 0;
            this._breathReleaseFrom.copy(this._breathOffset);
        }
        this._breathReleaseTime += Math.max(0, deltaTime);
        const t = Math.min(1, this._breathReleaseTime / BREATH_RELEASE_SECONDS);
        const left = 1 - (t * t * (3 - (2 * t)));
        if (!(left > 0)) return;
        this._breathOffset.copy(this._breathReleaseFrom).multiplyScalar(left);
        this.camera.position.add(this._breathOffset);
        this._breathApplied = true;
    }

    /**
     * The camera's position without this frame's breathing and look-around offsets: where an
     * animation starting now starts from (they are added again on top of it).
     * @param {THREE.Vector3} out
     * @returns {THREE.Vector3}
     */
    _restingPosition(out) {
        out.copy(this.camera.position);
        if (this._breathApplied) out.sub(this._breathOffset);
        if (this._lookApplied) out.sub(this._lookOffset);
        return out;
    }

    /** The game setting can reduce motion; the OS preference can always reduce it too. */
    prefersReducedMotion() {
        return prefersReducedMotion(this.getReducedMotion?.() === true);
    }

    /** Apply breathing only when the player's effective comfort policy allows it. */
    applyBreathingMotion(deltaTime = 0) {
        if (this.prefersReducedMotion()) {
            this._breathWeight = 0;
            this._breathOffset.set(0, 0, 0);
            this._pendingViewRoll = 0;
            return;
        }
        const cc = this.cinematicConfig;
        const t = this.breatheTime;
        const seamWeight = this.getSeamBeatStrength();
        const vistaWeight = this.getVistaBeatStrength();
        const swayScale = this.directorCamera.sway * (1 + this.directorCamera.energy * 0.12);
        const bobScale = this.directorCamera.bob * (1 + this.directorCamera.beatPulse * 0.08);
        const driftScale = this.directorCamera.drift;

        // Don't apply during rapid animations (focus/zoom). Resetting the envelope here is what
        // makes the hand-back gentle: without it, the end of every focus or level-entry zoom
        // switched breathing on at full amplitude — a 0.4-0.6 u one-frame twitch (pre-merge review).
        if (this.mode === 'free' || this.portalApproach?.active || (this.isAnimating && this.mode === 'focus')) {
            this._breathWeight = 0;
            this._releaseBreath(deltaTime);
            return;
        }
        this._breathReleasing = false;
        this._breathWeight += (1 - this._breathWeight) * (1 - Math.exp(-Math.max(0, deltaTime) * 1.5));
        const breath = this._breathWeight;

        // Camera-relative basis from the current pose (forward to the look target).
        const forward = this._breathForward.copy(this.lookAtTarget).sub(this.camera.position);
        if (forward.lengthSq() > 1e-8 && (cc.swayEnabled || cc.bobEnabled)) {
            forward.normalize();
            const right = this._breathRight.crossVectors(forward, this.followCameraUp || FREE_CAMERA_WORLD_UP);
            if (right.lengthSq() > 1e-8) {
                right.normalize();
                const up = this._breathUp.crossVectors(right, forward).normalize();
                const reach = Math.max(4, this.directorCamera.followDistance || 0);
                const calm = (1 - seamWeight * 0.6) * (1 - vistaWeight * 0.4);
                const tau = Math.PI * 2;
                const fs = cc.swayFrequency;
                const fb = cc.bobFrequency;
                // Three incommensurate sines per axis: a slow dominant drift, a lighter
                // counter-drift and a faint quick shimmer.
                const swayWave = Math.sin(t * tau * fs) * 0.6
                    + Math.sin(t * tau * fs * 1.93 + 1.3) * 0.3
                    + Math.sin(t * tau * fs * 4.41 + 2.1) * 0.1;
                const bobWave = Math.sin(t * tau * fb + 0.7) * 0.6
                    + Math.sin(t * tau * fb * 2.17 + 2.4) * 0.3
                    + Math.sin(t * tau * fb * 3.71 + 0.2) * 0.1;
                const surgeWave = Math.sin(t * tau * fs * 0.61 + 4.0);
                const sway = cc.swayEnabled ? swayWave * cc.swayAmplitude * reach * swayScale * calm * breath : 0;
                const bob = cc.bobEnabled ? bobWave * cc.bobAmplitude * reach * bobScale * calm * breath : 0;
                const surge = surgeWave * (cc.surgeAmplitude ?? 0) * reach * driftScale * calm * breath;
                this._breathOffset.set(0, 0, 0)
                    .addScaledVector(right, sway)
                    .addScaledVector(up, bob)
                    .addScaledVector(forward, surge);
                this.camera.position.add(this._breathOffset);
                this._breathApplied = true;
            }
        }

        // Camera roll (very subtle tilt)
        if (cc.rollEnabled) {
            const rollAmplitude = cc.rollAmplitude * driftScale * (1 - (seamWeight * 0.82)) * (1 - vistaWeight * 0.55);
            const roll = Math.sin(t * Math.PI * 2 * cc.rollFrequency) * rollAmplitude;
            // Deferred to after lookAt() in update() so it isn't discarded (masterplan §2 #6).
            // Added, not set: a glide's bank (odyssey-glide-life.js) is already in it this frame.
            this._pendingViewRoll += roll;
        }
    }

    setDirectorState(directorState = null) {
        const cameraState = directorState?.camera;
        if (!cameraState) return;

        // Ceiling raised 32 -> 44 so the per-act camera language can actually WIDEN to the
        // BEYOND act (followDistance 42, the 4->5 "buoyant float") and the TRANSCENDENCE
        // act (36, the 6->7 "gravitational inward pull"). The old 32 cap silently clamped
        // both BEYOND/TRANSCENDENCE back to the LIVING framing — the act widen never read.
        this.directorCameraTarget.followDistance = THREE.MathUtils.clamp(
            cameraState.followDistance ?? this.directorCameraTarget.followDistance,
            10,
            44,
        );
        this.directorCameraTarget.fovBase = THREE.MathUtils.clamp(
            cameraState.fovBase ?? this.directorCameraTarget.fovBase,
            48,
            74,
        );
        this.directorCameraTarget.sway = THREE.MathUtils.clamp(cameraState.sway ?? 1, 0.25, 1.8);
        this.directorCameraTarget.bob = THREE.MathUtils.clamp(cameraState.bob ?? 1, 0.25, 1.8);
        this.directorCameraTarget.drift = THREE.MathUtils.clamp(cameraState.drift ?? 1, 0.25, 1.8);
        this.directorCameraTarget.energy = THREE.MathUtils.clamp(directorState.energy ?? 0, 0, 1);
        this.directorCameraTarget.beatPulse = THREE.MathUtils.clamp(directorState.beatPulse ?? 0, 0, 1);
    }

    updateDirectorCamera(deltaTime) {
        const lerp = 1 - Math.exp(-Math.max(0, deltaTime) * 2.6);
        const target = this.directorCameraTarget;
        const current = this.directorCamera;

        current.followDistance = THREE.MathUtils.lerp(current.followDistance, target.followDistance, lerp);
        current.fovBase = THREE.MathUtils.lerp(current.fovBase, target.fovBase, lerp);
        current.sway = THREE.MathUtils.lerp(current.sway, target.sway, lerp);
        current.bob = THREE.MathUtils.lerp(current.bob, target.bob, lerp);
        current.drift = THREE.MathUtils.lerp(current.drift, target.drift, lerp);
        current.energy = THREE.MathUtils.lerp(current.energy, target.energy, lerp);
        current.beatPulse = THREE.MathUtils.lerp(current.beatPulse, target.beatPulse, lerp);
        this.cinematicConfig.baseFov = current.fovBase;
    }

    /**
     * UNIT A7-CAMERA: ease the active per-chapter framing toward the chapter under
     * the camera so set-piece / hero composition crossfades smoothly at seams.
     * @param {number} deltaTime
     */
    /**
     * In-chapter progress (0=chapter entry, 1=chapter exit) for the given chapter id
     * at the current path progress. Used by the chapter-2 three-act vertical reveal.
     * @param {number} chapterId
     * @returns {number}
     */
    _getInChapterProgress(chapterId) {
        const start = this.chapterPositions[chapterId - 1];
        const end = this.chapterPositions[chapterId] ?? 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
        return THREE.MathUtils.clamp((this.currentPosition - start) / (end - start), 0, 1);
    }

    updateChapterFraming(deltaTime) {
        // A few chapters stage a target framing that varies with the camera's progress
        // THROUGH the chapter (a live act-arc), not a single static override:
        //   • ch2 Deep Ocean — three-act vertical reveal (tilt up -> level -> tilt up to the breach)
        //   • ch3 Surface     — hero-tree lookAt strengthening at the mid-chapter beat
        //   • ch5 Sky Drift    — summit hold -> aurora canopy -> atmosphere-edge crane
        //   • ch8 Urban        — finale CRANE up the igniting spire over the last ~18%
        // Every other chapter uses its static override. Across a seam the two sides are
        // lerped by progress (resolveJourneyFraming), so the target itself never steps; the
        // exponential ease below only filters it.
        const reducedMotion = this.prefersReducedMotion();
        const target = resolveJourneyFraming(this.currentPosition, this.chapterPositions, reducedMotion);
        // THE JOURNEY'S END (2026-11-01): with every orb done, the eye arriving at the end of the
        // rail lifts from the city to the sky, where the whole journey is drawn in stars
        // (chapter-environments/shared/odyssey-journey-constellation.js). Until then orb 60 stays
        // in the frame, to be played.
        const complete = this.journeyComplete === true;
        const endLook = resolveJourneyEndLook(this.currentPosition, this.chapterPositions, complete);
        // (The arrival shot at the end of the rail aims by itself and reads this too.)
        this._journeyEndLookNow = endLook;
        if (endLook > 0) {
            target.pitchDeg = (target.pitchDeg ?? 0) + (JOURNEY_END_LOOK.pitchDeg * endLook);
            target.fovOffset = (target.fovOffset ?? 0) + (JOURNEY_END_LOOK.fovOffset * endLook);
        }
        let fall = resolveJourneyFallCamera(this.currentPosition, this.chapterPositions, reducedMotion);
        const previousFall = this._fallCameraFraming;
        const active = this._activeFraming;
        const jumpedBy = Math.abs(this.currentPosition - (this._framingProgress ?? this.currentPosition));
        this._framingProgress = this.currentPosition;

        // Snap on the very first frame (avoids a visible ease-in from defaults on load).
        if (!this._framingInitialized) {
            this._framingInitialized = true;
            Object.assign(active, target);
            this._fallCameraFraming = fall;
            this._fallJumpEase = null;
            return;
        }

        // The fall is added unfiltered (it must track the drawn position on a trip), so a JUMP
        // in progress — selecting another orb in chapter 7 sets the position and then focuses
        // over 800 ms — stepped its roll by up to 14 deg (and its FOV) in one frame (audit
        // 2026-10-23). A jump into a focus move eases the fall from what was applied; a cut in
        // follow mode still snaps (it teleports, and settles everything with it).
        if (this.pathTravel?.active) {
            this._fallJumpEase = null;
        } else if (jumpedBy > FALL_JUMP_PROGRESS && this.mode === 'focus') {
            this._fallJumpEase = { t: 0, from: { ...previousFall } };
        }
        if (this._fallJumpEase) {
            const ease = this._fallJumpEase;
            ease.t = Math.min(1, ease.t + (Math.max(0, deltaTime) / FALL_JUMP_EASE_S));
            const e = ease.t * ease.t * (3 - 2 * ease.t);
            const eased = {};
            for (let i = 0; i < FALL_CAMERA_KEYS.length; i += 1) {
                const key = FALL_CAMERA_KEYS[i];
                eased[key] = THREE.MathUtils.lerp(ease.from[key] ?? 0, fall[key] ?? 0, e);
            }
            fall = eased;
            if (ease.t >= 1) this._fallJumpEase = null;
        }

        const lerp = 1 - Math.exp(-Math.max(0, deltaTime) * FRAMING_BLEND_RATE);
        for (let i = 0; i < FRAMING_KEYS.length; i += 1) {
            const key = FRAMING_KEYS[i];
            const fallback = DEFAULT_CHAPTER_FRAMING[key];
            const a = (active[key] ?? fallback) - (previousFall[key] ?? 0);
            const b = (target[key] ?? fallback) - (fall[key] ?? 0);
            active[key] = THREE.MathUtils.lerp(a, b, lerp) + (fall[key] ?? 0);
        }
        this._fallCameraFraming = fall;
    }

    /** Travel integrates after generic framing; sync the fall to the position actually drawn. */
    _syncFallCameraFraming(position) {
        const fall = resolveJourneyFallCamera(position, this.chapterPositions, this.prefersReducedMotion());
        for (let i = 0; i < FALL_CAMERA_KEYS.length; i += 1) {
            const key = FALL_CAMERA_KEYS[i];
            this._activeFraming[key] += fall[key] - this._fallCameraFraming[key];
        }
        this._fallCameraFraming = fall;
    }

    /**
     * The 6->7 hairpin window in progress (see HAIRPIN_67), cached; null if the layout has no
     * 6->7 boundary.
     * @returns {{start:number, end:number, h:number}|null}
     */
    _getHairpinWindow() {
        if (this._hairpinWindow !== undefined) return this._hairpinWindow;
        const boundary = this.chapterPositions[HAIRPIN_67.boundaryIndex];
        if (!Number.isFinite(boundary) || this.chapterPositions.length < HAIRPIN_67.boundaryIndex + 2) {
            this._hairpinWindow = null;
            return null;
        }
        const w = seamHalfWidth(HAIRPIN_67.boundaryIndex);
        this._hairpinWindow = {
            start: boundary + HAIRPIN_67.startSeams * w,
            end: Math.min(1, boundary + HAIRPIN_67.endSeams * w),
            h: HAIRPIN_67.chordSeams * w,
        };
        return this._hairpinWindow;
    }

    /**
     * How strongly the camera rides the rail CHORD instead of its tangent at `progress`
     * (0 outside the 6->7 hairpin window). Writes the chord direction into `_frameChord`.
     * @param {number} progress
     * @returns {number} 0..1
     */
    _resolveHairpinDamp(progress) {
        const win = this._getHairpinWindow();
        if (!win || progress <= win.start || progress >= win.end) return 0;
        const u = (progress - win.start) / (win.end - win.start);
        const weight = smooth01(u / HAIRPIN_67.rampIn)
            * (1 - smooth01((u - (1 - HAIRPIN_67.rampOut)) / HAIRPIN_67.rampOut));
        if (!(weight > 1e-4)) return 0;
        const h = win.h * Math.sin(Math.PI * u);
        const throwaway = this._frameThrow;
        const ahead = this.getPathDataAt(
            progress + h * (1 - HAIRPIN_67.lag),
            this._frameChord,
            throwaway,
            throwaway,
            throwaway,
        ).position;
        const behind = this.getPathDataAt(
            progress - h * (1 + HAIRPIN_67.lag),
            this._frameChordA,
            throwaway,
            throwaway,
            throwaway,
        ).position;
        ahead.sub(behind);
        if (ahead.lengthSq() < 1e-8) return 0;
        ahead.normalize();
        return weight;
    }

    /**
     * The fixed stage basis of the nearest stage-frame chapter (the Urban corridor), derived
     * from the SAME function the env builds its corridor with. Cached; rebuilt on re-layout.
     * @returns {{forward:THREE.Vector3, right:THREE.Vector3, up:THREE.Vector3}|null}
     */
    _getStageFrame() {
        if (this._stageFrame !== undefined) return this._stageFrame;
        const chapterId = STAGE_FRAME_CHAPTERS[0];
        const tStart = this.chapterPositions[chapterId - 1];
        const tEnd = this.chapterPositions[chapterId] ?? 1;
        // On today's rail, as the city reads it (urban-dreams.js computeCorridorOrientation).
        this._stageFrame = computeStageBasis(this.pathCurve?.baseCurve ?? this.pathCurve, tStart, tEnd) || null;
        if (this._stageFrame) {
            // The set piece is anchored at the chapter's path-range centre (env convention), on
            // today's rail like the city (path-utils getChapterPathRange): the city's longer rail
            // carries the journey's end on down the boulevard, the city stays where it stood.
            const a = this.getPathDataAt(tStart, undefined, undefined, undefined, undefined, true).position;
            const b = this.getPathDataAt(tEnd, undefined, undefined, undefined, undefined, true).position;
            this._stageFrame.center = a.add(b).multiplyScalar(0.5);
        }
        return this._stageFrame;
    }

    /**
     * Director base FOV + the active chapter's angular fovOffset (crane widening).
     * @returns {number}
     */
    _resolveBaseFov() {
        const base = this.directorCamera.fovBase;
        const offset = this._activeFraming?.fovOffset ?? 0;
        return Number.isFinite(offset) ? base + offset : base;
    }

    /**
     * Arrival-shot clock (see ARRIVAL_SHOT): accumulates while the camera rests at the
     * journey's end in follow mode with no recent input; any travel/input releases it.
     * @param {number} deltaTime
     */
    updateArrivalShot(deltaTime) {
        const dt = Math.max(0, deltaTime || 0);
        const lastInput = this.travelModel.lastInputAt || 0;
        const idleFor = lastInput > 0 ? (performance.now() - lastInput) / 1000 : Infinity;
        // Reduced motion: the 24-degree orbit and push-in never start.
        const resting = this.mode === 'follow'
            && !this.prefersReducedMotion()
            && !this.isAnimating
            && !this.pathTravel?.active
            && this.currentPosition >= ARRIVAL_SHOT.start
            && this.targetPosition >= ARRIVAL_SHOT.start;
        // The orbit clock is FROZEN while the shot fades out and reset only once it has fully
        // faded: resetting it on the first non-resting frame dropped the 24-degree orbit and the
        // push-in in a single frame (a ~16 u eye pop when travel starts — pre-merge review).
        // `target` follows `resting`, so the weight eases out at the release rate below.
        if (resting && idleFor >= ARRIVAL_SHOT.idleSeconds) {
            this._arrivalTime = Math.max(this._arrivalTime + dt, this._arrivalPreview);
        } else if (!resting && this._arrivalWeight <= 1e-4) {
            this._arrivalTime = 0;
        }
        const target = (resting && this._arrivalTime > 0)
            ? THREE.MathUtils.smoothstep(this._arrivalTime, 0, ARRIVAL_SHOT.blendInSeconds)
            : 0;
        // Release quickly when the player moves again, ease in slowly.
        const rate = target > this._arrivalWeight ? 1.2 : 3.0;
        this._arrivalWeight = this._arrivalPreview > 0
            ? target
            : THREE.MathUtils.lerp(this._arrivalWeight, target, 1 - Math.exp(-dt * rate));
    }

    /**
     * Apply the arrival orbit/push-in/hero aim to a resolved follow frame (in place).
     * @private
     */
    _applyArrivalShot(camPos, lookTarget, cameraUp) {
        const weight = this._arrivalWeight;
        if (!(weight > 1e-4)) return;
        const stage = this._getStageFrame();
        const throwaway = this._frameThrow;
        const pivot = this.getPathDataAt(1, this._arrivalPivot, throwaway, throwaway, throwaway).position;
        const orbitT = THREE.MathUtils.clamp(this._arrivalTime / ARRIVAL_SHOT.orbitSeconds, 0, 1);
        const orbitEase = orbitT * orbitT * orbitT * (orbitT * (orbitT * 6 - 15) + 10);
        const axis = stage?.up || cameraUp;

        // Orbit the eye around the final node + push in.
        const offset = this._arrivalScratch.copy(camPos).sub(pivot);
        this._arrivalQuat.setFromAxisAngle(axis, THREE.MathUtils.degToRad(ARRIVAL_SHOT.orbitDeg) * orbitEase * weight);
        offset.applyQuaternion(this._arrivalQuat).multiplyScalar(1 - ARRIVAL_SHOT.pushIn * orbitEase * weight);
        camPos.copy(pivot).add(offset);

        // THE RISE (JOURNEY_END_RISE): only with every orb done, out of the canyon over the roofs.
        const endLook = this._journeyEndLookNow ?? 0;
        const rise = JOURNEY_END_RISE;
        const riseOn = this.journeyEndRise === false ? 0 : 1;
        const riseT = THREE.MathUtils.clamp(this._arrivalTime / rise.seconds, 0, 1);
        const riseShare = riseT * riseT * riseT * (riseT * (riseT * 6 - 15) + 10) * endLook * weight * riseOn;
        if (riseShare > 0) camPos.addScaledVector(axis, rise.height * riseShare);

        // Hero aim: the spire on the right third, a touch above it.
        if (!stage) return;
        const hero = this._resolveArrivalHero(stage);
        if (!hero) return;
        const aim = this._frameAim.copy(hero).sub(camPos);
        const distance = Math.max(1, lookTarget.distanceTo(camPos));
        aim.normalize();
        this._arrivalQuat.setFromAxisAngle(axis, -THREE.MathUtils.degToRad(ARRIVAL_SHOT.heroYawDeg));
        aim.applyQuaternion(this._arrivalQuat);
        const pitchAxis = this._frameAxis.crossVectors(aim, axis);
        if (pitchAxis.lengthSq() > 1e-8) {
            pitchAxis.normalize();
            // With the whole journey done the shot looks up past the spire, at the journey in the
            // sky (JOURNEY_END_LOOK), instead of keeping the final node in the lower frame.
            const lift = (JOURNEY_END_LOOK.pitchDeg * endLook) + (rise.pitchDeg * riseShare);
            this._arrivalQuat.setFromAxisAngle(pitchAxis, THREE.MathUtils.degToRad(ARRIVAL_SHOT.heroPitchDeg + lift));
            aim.applyQuaternion(this._arrivalQuat);
        }
        const current = this._arrivalScratch.copy(lookTarget).sub(camPos).normalize();
        current.lerp(aim, weight).normalize();
        lookTarget.copy(camPos).addScaledVector(current, distance);
    }

    /**
     * World position of the urban hero (spire) from the stage basis + chapter centre.
     * @private
     */
    _resolveArrivalHero(stage) {
        if (!stage?.center) return null;
        const [lx, ly, lz] = URBAN_STAGE_HERO;
        return this._arrivalHero.copy(stage.center)
            .addScaledVector(stage.right, lx)
            .addScaledVector(stage.up, ly)
            .addScaledVector(stage.forward, -lz);
    }

    applyBaseFov(deltaTime, snap = false) {
        if (this.mode !== 'follow') {
            this._appliedFallFovOffset = 0;
            return;
        }
        if (this.fovPulseActive || this.portalApproach?.active || (this.isAnimating && this.mode === 'focus')) {
            this._appliedFallFovOffset = 0;
            return;
        }

        let targetFov = this._resolveBaseFov();
        const flight = this.pathTravel;
        if (flight?.active && flight.sweep) {
            // Let the view open out as we gather speed. Release the lens
            // ahead of the black hole so the dive keeps its own framing.
            const t = THREE.MathUtils.clamp(flight.elapsed / flight.duration, 0, 1);
            const hole = this.chapterPositions?.[6] ?? 2;
            targetFov += 4 * (4 * t * (1 - t)) ** 2
                * (1 - THREE.MathUtils.smoothstep(this.currentPosition, hole - 0.06, hole - 0.02));
        }
        if (!Number.isFinite(targetFov)) return;

        const lerp = snap ? 1 : 1 - Math.exp(-Math.max(0, deltaTime) * 2.2);
        const fallFov = this._fallCameraFraming.fovOffset;
        const nextFov = THREE.MathUtils.lerp(
            this.camera.fov - this._appliedFallFovOffset,
            targetFov - fallFov,
            lerp,
        ) + fallFov;
        if (Math.abs(nextFov - this.camera.fov) > 0.01 || fallFov !== this._appliedFallFovOffset) {
            this.camera.fov = nextFov;
            this.camera.updateProjectionMatrix();
            this._appliedFallFovOffset = fallFov;
        }
    }

    /**
     * Update FOV pulse animation
     */
    updateFovPulse() {
        const cc = this.cinematicConfig;
        if (!cc.fovPulseEnabled || !this.fovPulseActive || this.portalApproach?.active) return;

        const elapsed = (performance.now() - this.fovPulseStartTime) / 1000;
        const t = Math.min(elapsed / this.fovPulseDuration, 1);
        const fallFov = this._fallCameraFraming.fovOffset;
        const base = this._resolveBaseFov() - fallFov;

        // ONE hump: a quick smooth widen, then a long smooth release. (The old curve hit
        // sin(pi * t / 0.4) — a full hump by t=0.4 — then a SECOND hump on the way down,
        // and it started from the base FOV, so a re-trigger snapped.) The pulse rides on
        // a carrier that eases from the FOV it started at to the live base, so restarts
        // and base changes are continuous.
        const attack = THREE.MathUtils.clamp(cc.fovPulseAttack ?? 0.32, 0.05, 0.95);
        const smooth = (x) => x * x * (3 - 2 * x);
        const envelope = t < attack
            ? smooth(t / attack)
            : 1 - smooth((t - attack) / (1 - attack));
        const carrier = THREE.MathUtils.lerp(
            this.fovPulseStartFov - (this._fovPulseStartFallOffset ?? 0),
            base,
            smooth(Math.min(1, t / 0.6)),
        );
        const direction = this.fovPulseType === 'expand' ? 1 : -0.5;
        this.camera.fov = carrier + envelope * this.fovPulseAmount * direction + fallFov;
        this._appliedFallFovOffset = fallFov;
        this.camera.updateProjectionMatrix();

        // End pulse (envelope and carrier have both landed on the base: no snap)
        if (t >= 1) {
            this.fovPulseActive = false;
            this.camera.fov = base + fallFov;
            this.camera.updateProjectionMatrix();
        }
    }

    /**
     * Trigger FOV pulse effect (for chapter transitions)
     * @param {string} type - 'expand' | 'contract'
     */
    triggerFovPulse(type = 'expand', options = {}) {
        if (!this.cinematicConfig.fovPulseEnabled) return;

        this.fovPulseActive = true;
        this.fovPulseStartTime = performance.now();
        this.fovPulseStartFov = Number.isFinite(this.camera?.fov) ? this.camera.fov : this._resolveBaseFov();
        this._fovPulseStartFallOffset = this._appliedFallFovOffset;
        this.fovPulseType = type;
        this.fovPulseAmount = options.amount ?? this.cinematicConfig.fovPulseAmount;
        this.fovPulseDuration = options.duration ?? this.cinematicConfig.fovPulseDuration;
    }

    /**
     * Notify camera of chapter change (for transition effects)
     * @param {number} chapterId
     */
    onChapterChange(chapterId) {
        // NO FOV PULSE AT A CHAPTER CHANGE (seamless pass, 2026-10-02). The pulse was a
        // wall-clock +7-8 deg widen fired as the camera ENTERED a seam (triggerChapterSeam)
        // and again here at the boundary whenever the seam took longer than 2.5 s to cross —
        // which, at travel speed, it always did. A lens breathing on a timer is a non-diegetic
        // beat: invisible in a position capture, a hiccup in play. The per-act FOV still moves,
        // continuously, through the director's seam-blended fovBase.
        this.lastChapterId = chapterId;
    }

    triggerChapterSeam({
        durationMs = 850,
        intensity = 1,
        direction = 1,
    } = {}) {
        this.seamBeat = {
            active: true,
            startTime: performance.now(),
            duration: Math.max(1, durationMs),
            intensity: THREE.MathUtils.clamp(intensity, 0, 1.6),
            direction: Math.sign(direction) || 1,
        };
        // (The FOV pulse that used to fire here is gone — see onChapterChange. This is now
        // bookkeeping for the position-driven beat only.)
    }

    /**
     * Position-driven seam phase, set by the board every frame the camera is inside a seam.
     * Every seam beat the camera plays (the forward lean, the look-ahead stretch, the vista
     * breath) reads THIS envelope — sin(pi * t) across the seam window — so each one is 0 at
     * the window edges and continuous in progress, never a wall-clock event.
     * @param {object} phase
     * @param {string} phase.boundaryId
     * @param {number} [phase.seamPhase] -1..1 across the window
     * @param {number} [phase.envelope] 0..1, peaks at the boundary
     * @param {number} [phase.direction] travel direction sign
     * @param {number} [phase.intensity] seam intensity (fx preset)
     * @param {number} [phase.vista] vista-breath strength for this seam (0 = none)
     */
    setSeamPhase({
        boundaryId,
        seamPhase = 0,
        envelope = 0,
        direction = 1,
        intensity = 1,
        vista = undefined,
    } = {}) {
        if (!boundaryId) return;
        this.positionSeamBeat = {
            boundaryId,
            seamPhase: THREE.MathUtils.clamp(seamPhase || 0, -1, 1),
            envelope: THREE.MathUtils.clamp(envelope || 0, 0, 1),
            direction: Math.sign(direction) || 1,
            intensity: THREE.MathUtils.clamp(intensity, 0, 1.6),
            vista: Number.isFinite(vista) ? THREE.MathUtils.clamp(vista, 0, 1.4) : null,
        };
    }

    clearSeamPhase() {
        this.positionSeamBeat = null;
    }

    /**
     * Legacy vista trigger. The vista breath is driven by the seam envelope now
     * (getVistaBeatStrength); this only records a default strength for seam phases that do
     * not pass their own, and never starts a timer.
     */
    triggerVistaBeat({
        chapterId = 1,
        intensity = 1,
    } = {}) {
        this.vistaBeat = {
            active: false,
            chapterId,
            intensity: THREE.MathUtils.clamp(intensity, 0, 1.4),
        };
    }

    _getChapterAtProgress(progress) {
        for (let index = 0; index < this.chapterPositions.length - 1; index += 1) {
            const start = this.chapterPositions[index];
            const end = this.chapterPositions[index + 1] ?? 1;
            if (progress >= start && progress <= end) {
                return index + 1;
            }
        }
        return 1;
    }

    _getSeamSlowdown(progress) {
        let slowdown = 1;
        // Measured in the world on chapter 6's longer rail (odyssey-space-stretch.js), so the drift
        // slows over as much of it, and as long, as it did (the drift's progress pace is already
        // divided by the rail's rate). Progress itself everywhere else.
        const positions = this.chapterPositions;
        const at = progress + spaceStretchArea(progress, positions);
        for (let index = 1; index < positions.length - 1; index += 1) {
            const boundary = positions[index];
            if (!Number.isFinite(boundary)) continue;
            const distance = Math.abs(at - (boundary + spaceStretchArea(boundary, positions)));
            const window = 0.03;
            if (distance <= window) {
                const local = THREE.MathUtils.smoothstep(distance / window, 0, 1);
                slowdown = Math.min(slowdown, THREE.MathUtils.lerp(0.48, 1, local));
            }
        }
        return slowdown;
    }

    updateTravelCurrent(deltaTime) {
        const dt = Math.max(0, deltaTime || 0);
        // The player's share decays whatever holds the drift (drift off, the frontier): the board
        // reads it as "still scrolling" and keeps background warming waiting until it does.
        this.travelModel.inputVelocity *= Math.exp(-dt * 3.2);
        if (!this.config.idleAutoDrift || this.mode !== 'follow') {
            return;
        }

        // Stop integrating at the frontier too, so drift velocity does not accumulate against
        // a wall and then lurch the moment the chapter ahead becomes ready.
        if (dt <= 0 || this.targetPosition >= this.maxTravelPosition()) {
            return;
        }

        const chapterId = this._getChapterAtProgress(this.currentPosition);
        const profile = getChapterProfile(chapterId);
        const worldSpeed = ACT_TRAVEL_SPEEDS[profile.act] ?? ACT_TRAVEL_SPEEDS[ODYSSEY_ACTS.LIVING];
        const seamSlowdown = this._getSeamSlowdown(this.currentPosition);
        const beatSurge = this.directorCamera.beatPulse * this.config.beatDriftScale;
        const energyLift = this.directorCamera.energy * 0.28;
        // Reduced motion: no idle drift; the camera moves only when the player moves it.
        // (On the fold's and the city's longer rails the same world speed takes more progress:
        // railStretchRate.)
        const autoVelocity = this.prefersReducedMotion() ? 0 : (worldSpeed / this.travelModel.pathLength)
            * this.config.autoDriftScale
            * (1 + beatSurge + energyLift)
            * seamSlowdown
            * (1 / railStretchRate(this.currentPosition, this.chapterPositions));

        const targetVelocity = autoVelocity + this.travelModel.inputVelocity;
        const lerp = 1 - Math.exp(-dt * 2.8);
        this.travelModel.velocity = THREE.MathUtils.lerp(this.travelModel.velocity, targetVelocity, lerp);
        // Cap the manual scroll velocity so a hard flick can't outrun the background chapter
        // render-warm (and stays cinematically readable). autoVelocity is well under this. The cap
        // follows the wheel's pace too, so a flick cannot rush the climb into space either: the
        // slower of the eye's and the target's, so a swipe's glide from the sky slows as soon as
        // it carries the target into the climb.
        const pace = Math.min(
            odysseyScrollPace(this.currentPosition, this.chapterPositions),
            odysseyScrollPace(this.targetPosition, this.chapterPositions),
        );
        const maxV = this.config.maxScrollVelocity * pace;
        if (maxV > 0) {
            this.travelModel.velocity = THREE.MathUtils.clamp(this.travelModel.velocity, -maxV, maxV);
        }

        if (Math.abs(this.travelModel.velocity) < 1e-5) {
            return;
        }

        this.targetPosition = THREE.MathUtils.clamp(
            this.targetPosition + this.travelModel.velocity * dt,
            this.config.minPosition,
            this.maxTravelPosition(),
        );
    }

    /**
     * The furthest position continuous travel may currently reach: the journey end, or the
     * board's travel frontier when a chapter ahead is not yet prepared.
     * @returns {number} max travel progress
     */
    maxTravelPosition() {
        const frontier = Number.isFinite(this.travelFrontier) ? this.travelFrontier : 1;
        return Math.min(this.config.maxPosition, frontier);
    }

    /**
     * Set the travel frontier (see odyssey-travel-frontier.js). Clamps the TARGET only — never
     * currentPosition — so a frontier that retreats behind the player stops travel rather than
     * yanking them backwards.
     * @param {number} frontier max reachable progress, or 1 for no limit
     */
    setTravelFrontier(frontier) {
        this.travelFrontier = Number.isFinite(frontier) ? frontier : 1;
        if (this.targetPosition > this.travelFrontier) {
            this.targetPosition = Math.max(this.currentPosition, this.travelFrontier);
        }
    }

    updateFollow(deltaTime) {
        this.updateTravelCurrent(deltaTime);

        // Lerp current position toward target, then CAP the per-frame step so a far target
        // (a hard wheel flick) can't lurch the camera across the map faster than
        // maxScrollVelocity. This is the real bound on visible scroll speed — it keeps the
        // travel readable and lets the background chapter render-warm stay ahead of the
        // player. (Directed travel uses focus/path modes, not this lerp, so it stays fast.)
        const lerpFactor = 1 - (1 - this.config.followLerpSpeed) ** (deltaTime * 60);
        let nextPosition = THREE.MathUtils.lerp(
            this.currentPosition,
            this.targetPosition,
            lerpFactor,
        );
        const maxV = this.config.maxScrollVelocity * odysseyScrollPace(this.currentPosition, this.chapterPositions);
        if (maxV > 0 && deltaTime > 0) {
            const maxStep = maxV * deltaTime;
            const step = nextPosition - this.currentPosition;
            if (Math.abs(step) > maxStep) {
                nextPosition = this.currentPosition + Math.sign(step) * maxStep;
            }
        }
        this.currentPosition = nextPosition;

        const frameBlend = 1 - Math.exp(-Math.max(0, deltaTime) * 7.2);
        this.updateFollowPosition({
            direct: false,
            positionBlend: frameBlend,
            lookBlend: frameBlend,
        });
    }

    updateFreeCameraBasis() {
        this.freeCameraDirection.set(0, 0, -1).applyQuaternion(this.freeCameraQuaternion).normalize();
        this.freeCameraRight.set(1, 0, 0).applyQuaternion(this.freeCameraQuaternion).normalize();
        this.freeCameraUp.set(0, 1, 0).applyQuaternion(this.freeCameraQuaternion).normalize();
    }

    updateFreeLookTarget() {
        this.updateFreeCameraBasis();
        this.lookAtTarget.copy(this.camera.position).addScaledVector(
            this.freeCameraDirection,
            this.freeCameraState.lookDistance,
        );
    }

    syncFreeCameraFromScene() {
        const direction = this.lookAtTarget.clone().sub(this.camera.position);
        if (direction.lengthSq() < 1e-6) {
            this.camera.getWorldDirection(direction);
        }

        direction.normalize();
        this.camera.updateMatrixWorld(true);
        this.freeCameraQuaternion.copy(this.camera.quaternion).normalize();
        this.freeCameraState.lookDistance = Math.max(
            6,
            this.camera.position.distanceTo(this.lookAtTarget) || this.config.freeCamera.lookDistance,
        );
        this.updateFreeLookTarget();
    }

    findNearestPathPosition(worldPosition, sampleCount = this.config.freeCamera.progressSampleCount) {
        if (!(worldPosition instanceof THREE.Vector3) || !this.pathCurve) {
            return Number.NaN;
        }

        let bestPosition = this.currentPosition;
        let bestDistanceSq = Infinity;
        const samplePoint = new THREE.Vector3();

        for (let sampleIndex = 0; sampleIndex <= sampleCount; sampleIndex += 1) {
            const position = sampleIndex / sampleCount;
            this.getPathDataAt(position, samplePoint);
            const distanceSq = samplePoint.distanceToSquared(worldPosition);
            if (distanceSq < bestDistanceSq) {
                bestDistanceSq = distanceSq;
                bestPosition = position;
            }
        }

        return bestPosition;
    }

    syncFreeProgressFromCamera() {
        this.freeCameraAnchor.copy(this.camera.position).lerp(this.lookAtTarget, 0.35);
        const nearestPosition = this.findNearestPathPosition(this.freeCameraAnchor);
        if (!Number.isFinite(nearestPosition)) {
            return;
        }

        this.currentPosition = nearestPosition;
        this.targetPosition = nearestPosition;
    }

    setFreeMode(enabled = true) {
        if (!enabled) {
            this.setFollowMode();
            return;
        }

        this._cancelActiveAnimation(false);
        this.portalApproach = null;
        this.mode = 'free';
        this.camera.rotation.z = 0;
        this._resolveFreeYawAxis();
        this.syncFreeCameraFromScene();
        this.camera.quaternion.copy(this.freeCameraQuaternion);
        this.camera.updateMatrixWorld(true);
        this.syncFreeProgressFromCamera();
    }

    isFreeMode() {
        return this.mode === 'free';
    }

    /**
     * The scene's up in a chapter: world up, or the set piece's own up where the chapter is
     * staged on a fixed basis (ch8's city stands on a near-vertical rail).
     * @param {number} chapterId
     * @param {THREE.Vector3} [out]
     * @returns {THREE.Vector3}
     */
    getSceneUp(chapterId, out = new THREE.Vector3()) {
        const stage = STAGE_FRAME_CHAPTERS.includes(chapterId) ? this._getStageFrame() : null;
        return out.copy(stage?.up ?? FREE_CAMERA_WORLD_UP).normalize();
    }

    _resolveFreeYawAxis() {
        const weight = THREE.MathUtils.clamp(this._activeFraming?.stage ?? 0, 0, 1);
        const stage = weight > 0 ? this._getStageFrame() : null;
        this.freeCameraYawAxis.copy(FREE_CAMERA_WORLD_UP);
        if (stage?.up) this.freeCameraYawAxis.lerp(stage.up, weight).normalize();
        return this.freeCameraYawAxis;
    }

    applyFreeLookDelta(deltaX = 0, deltaY = 0) {
        if (!this.isFreeMode()) {
            return false;
        }

        return this.rotateFreeCamera(
            -deltaX * this.config.freeCamera.lookSensitivity,
            -deltaY * this.config.freeCamera.lookSensitivity,
        );
    }

    rotateFreeCamera(yawDelta = 0, pitchDelta = 0) {
        if (!this.isFreeMode()) {
            return false;
        }

        if (yawDelta !== 0) {
            // About the SCENE's up (pre-multiplied): post-multiplying turned about the camera's
            // own tilted up axis, so every yaw from a pitched view rolled the horizon.
            this.freeCameraTempQuat.setFromAxisAngle(this.freeCameraYawAxis, yawDelta);
            this.freeCameraQuaternion.premultiply(this.freeCameraTempQuat).normalize();
        }

        if (pitchDelta !== 0) {
            this.updateFreeCameraBasis();
            const sinPitch = this.freeCameraDirection.dot(this.freeCameraYawAxis);
            const currentPitch = Math.asin(THREE.MathUtils.clamp(sinPitch, -1, 1));
            const nextPitch = THREE.MathUtils.clamp(
                currentPitch + pitchDelta,
                -this.config.freeCamera.pitchLimit,
                this.config.freeCamera.pitchLimit,
            );
            const clampedDelta = nextPitch - currentPitch;
            if (clampedDelta !== 0) {
                this.freeCameraTempQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), clampedDelta);
                this.freeCameraQuaternion.multiply(this.freeCameraTempQuat).normalize();
            }
        }

        this.camera.rotation.z = 0;
        this.updateFreeLookTarget();
        this.camera.quaternion.copy(this.freeCameraQuaternion);
        this.camera.updateMatrixWorld(true);
        this.syncFreeProgressFromCamera();
        return true;
    }

    moveFreeCamera(localMovement) {
        if (!this.isFreeMode()) {
            return false;
        }

        const movement = localMovement instanceof THREE.Vector3
            ? localMovement
            : new THREE.Vector3(
                Number(localMovement?.x) || 0,
                Number(localMovement?.y) || 0,
                Number(localMovement?.z) || 0,
            );

        if (movement.lengthSq() === 0) {
            return false;
        }

        this.updateFreeCameraBasis();
        this.camera.position.addScaledVector(this.freeCameraRight, movement.x);
        this.camera.position.addScaledVector(this.freeCameraYawAxis, movement.y);
        this.camera.position.addScaledVector(this.freeCameraDirection, movement.z);
        this.updateFreeLookTarget();
        this.syncFreeProgressFromCamera();
        return true;
    }

    dollyFree(distance) {
        if (!this.isFreeMode() || !Number.isFinite(distance) || distance === 0) {
            return false;
        }

        return this.moveFreeCamera(new THREE.Vector3(0, 0, distance));
    }

    /**
     * THE RAIL BEHIND STAYS UNDER THE EYE (2026-11-25, the deep chapters audit). In a stage frame
     * (the city) the eye sits back along the stage's level forward, not along the rail; where the
     * rail drops into the city out of the fold (~23 degrees over p 0.955-0.972) its reach behind the
     * followed point climbed past the eye's height and passed over the lens, a pipe hanging from the
     * top of the frame onto the orb. Returns how far (along `up`) to lift the eye so the rail
     * between it and the followed point stays RAIL_UNDER_EYE.clear under it; 0 almost everywhere.
     * @private
     */
    _railOverEye(position, pathPoint, up, eyeHeight, framing) {
        const length = this.travelModel?.pathLength || 1;
        const back = Math.max(0, this.directorCamera.followDistance - (framing.camForward ?? 0));
        let highest = -Infinity;
        for (let i = 1; i <= RAIL_UNDER_EYE.samples; i += 1) {
            const t = THREE.MathUtils.clamp(position - ((back * i) / (RAIL_UNDER_EYE.samples * length)), 0, 1);
            const behind = this.getPathDataAt(
                t,
                this._railBehindPos,
                this._railBehindTan,
                this._railBehindNormal,
                this._railBehindRight,
            ).position;
            highest = Math.max(highest, behind.sub(pathPoint).dot(up));
        }
        return Math.max(0, highest + RAIL_UNDER_EYE.clear - eyeHeight);
    }

    computeFollowFrame(position) {
        const clampedPosition = THREE.MathUtils.clamp(position, 0, 1);
        const {
            position: pathPoint,
            tangent,
            normal,
            right,
        } = this.getPathDataAt(
            clampedPosition,
            this._framePosition,
            this._frameTangent,
            this._frameNormal,
            this._frameRight,
        );
        const seamWeight = this.getSeamBeatStrength();
        const vistaWeight = this.getVistaBeatStrength();
        const seamDirection = this.positionSeamBeat?.direction || this.seamBeat?.direction || 1;
        const seamIntensity = this.positionSeamBeat?.intensity || this.seamBeat?.intensity || 0;
        const forwardOffset = 1.15 * seamWeight * seamIntensity;
        const vistaPullback = vistaWeight * (2.6 + this.directorCamera.followDistance * 0.08);
        const vistaLift = vistaWeight * 1.85;

        // 6->7 HAIRPIN: ride the rail's chord, not its tangent (see HAIRPIN_67). `travel` and
        // `travelRight` are the tangent/right everywhere else, so the frame is untouched there.
        const hairpin = this._resolveHairpinDamp(clampedPosition);
        let travel = tangent;
        let travelRight = right;
        if (hairpin > 0) {
            travel = this._frameTravel.copy(tangent).lerp(this._frameChord, hairpin).normalize();
            travelRight = this._frameTravelRight.crossVectors(travel, normal);
            if (travelRight.lengthSq() > 1e-8) travelRight.normalize();
            else travelRight = right;
        }

        // UNIT A7-CAMERA: smoothed per-chapter framing (path-frame biases).
        const framing = this._activeFraming;

        const gravityBlend = THREE.MathUtils.clamp(1 - Math.abs(travel.y) * 0.45, 0.35, 0.9);
        const cameraUp = this._frameCameraUp.copy(normal).lerp(PATH_FRAME_GRAVITY_UP, gravityBlend).normalize();
        // Roll-stabilisation (per-chapter): pull the up-vector toward WORLD up so a
        // near-vertical spline can't tilt the horizon. Default worldUp 0 = unchanged.
        const worldUpBlend = THREE.MathUtils.clamp(framing.worldUp ?? 0, 0, 1);
        if (worldUpBlend > 0) {
            cameraUp.lerp(PATH_FRAME_GRAVITY_UP, worldUpBlend).normalize();
        }
        // STAGE FRAME: share the set piece's fixed basis (up / right / dolly axis). With
        // stage 0 every vector below is the untouched path-frame value.
        const stageWeight = THREE.MathUtils.clamp(framing.stage ?? 0, 0, 1);
        const stageAimWeight = THREE.MathUtils.clamp(framing.stageAim ?? 0, 0, 1);
        const stage = (stageWeight > 0 || stageAimWeight > 0) ? this._getStageFrame() : null;
        let eyeRight = travelRight;
        let dolly = travel;
        if (stage && stageWeight > 0) {
            cameraUp.lerp(stage.up, stageWeight).normalize();
            eyeRight = this._frameRightBlend.copy(travelRight).lerp(stage.right, stageWeight).normalize();
            dolly = this._frameDolly.copy(travel).lerp(stage.forward, stageWeight).normalize();
        }
        const eyeHeight = this.config.followOffset.y + vistaLift + framing.camUp;
        const camPos = this._frameCamPos.copy(pathPoint)
            .addScaledVector(dolly, -(this.directorCamera.followDistance + vistaPullback))
            .addScaledVector(eyeRight, this.config.followOffset.x + framing.camRight)
            .addScaledVector(cameraUp, eyeHeight)
            .addScaledVector(dolly, framing.camForward);
        if (stage && stageWeight > 0) {
            const lift = this._railOverEye(clampedPosition, pathPoint, cameraUp, eyeHeight, framing);
            if (lift > 0) camPos.addScaledVector(cameraUp, lift * stageWeight);
        }
        const fallEyeOffset = this._frameFallEyeOffset.copy(dolly)
            .multiplyScalar(this._fallCameraFraming.camForward);
        if (forwardOffset > 0) {
            camPos.addScaledVector(dolly, forwardOffset * seamDirection);
        }

        // Chapter 1's lava floor. Placed here, at the one point where the eye position is
        // finalised, so every entry that reaches the rail inherits it - the follow lerp,
        // travelToPosition's direct seek, setFollowMode, applyLayout and the capture harness.
        // `Math.max` keeps the position continuous; it only binds for p < ~0.006, where the
        // eye would otherwise be in the lake. The LOOK target is deliberately not clamped:
        // gazing down into the lava is the chapter's opening image ("born from lava").
        // Free/spectator mode writes camera.position directly and is intentionally left
        // unbounded - it is an authoring tool (OdysseyLayoutEditor) and must reach anywhere.
        let eyeLift = 0;
        if (clampedPosition < this.chapter1EndPosition
            && Number.isFinite(this.chapterOneEyeFloorY)) {
            eyeLift = Math.max(0, this.chapterOneEyeFloorY - camPos.y);
            camPos.y += eyeLift;
        }

        const lookAheadDistance = this.cinematicConfig.lookAheadEnabled
            ? this.cinematicConfig.lookAheadDistance
            : 0.01;
        // The seam stretches the look-ahead by up to 40 %, CONTINUOUSLY with the seam envelope.
        // (It used to switch x1.4 on the first frame forwardOffset was > 0 — a ~14 u aim jump
        // at every seam entry and exit, measured 30-32 u of look-target step per 0.001 p.)
        // The vista breath adds a little reach (was 0.018 p = 45 u, which at 6->7 aimed the
        // boundary frame straight into the hairpin's far leg).
        const seamStretch = 1 + 0.4 * Math.min(1, seamWeight);
        const rawLookAheadT = clampedPosition
            + (lookAheadDistance * seamStretch * this.directorCamera.drift)
            + vistaWeight * 0.006;
        // As far ahead in the world on the fold's and the city's longer rails as anywhere else
        // (the same value wherever the look-ahead does not reach them). Chapter 6's longer rail
        // keeps today's picture (THE FAR SCENE KEEPS PACE, railCarry): there the aim reaches as far
        // in progress as it did, to today's rail moved by this eye's own offset, so from every eye
        // it is today's aim (and the same value wherever eye and aim share an offset).
        const lookAheadT = THREE.MathUtils.clamp(
            railStretchReach(clampedPosition, rawLookAheadT, this.chapterPositions, { space: false }),
            0,
            1,
        );
        const { position: lookTarget, tangent: lookTangent } = this.getPathDataAt(
            lookAheadT,
            this._frameLookTarget,
            this._frameLookTangent,
            this._frameThrow,
            this._frameThrow,
        );
        lookTarget.sub(this._railOffsetAt(lookAheadT, this._frameLookCarry))
            .add(this._railOffsetAt(clampedPosition, this._frameLookCarry));
        // Past the journey's end the look-ahead used to CLAMP onto the final node, so the aim
        // collapsed toward the camera's own feet over the last ~1.4% of the path. Continue the
        // look target along the end tangent instead (world-equivalent distance).
        if (rawLookAheadT > 1) {
            lookTarget.addScaledVector(lookTangent, (rawLookAheadT - 1) * this.travelModel.pathLength);
        }
        // HAIRPIN: the look-ahead point lies on the far side of the turn; aim along the chord at
        // the same reach instead, blended by the same weight as the eye.
        if (hairpin > 0) {
            const reach = lookTarget.distanceTo(pathPoint);
            this._frameReach.copy(pathPoint).addScaledVector(travel, reach);
            lookTarget.lerp(this._frameReach, hairpin);
        }
        if (forwardOffset > 0) {
            lookTarget.addScaledVector(travel, forwardOffset * 0.45 * seamDirection);
        }
        const climbBias = THREE.MathUtils.clamp((travel.y + 0.15) * 0.55, 0, 0.65)
            * (framing.climbScale ?? 1);
        lookTarget.addScaledVector(cameraUp, climbBias * (2.5 + this.directorCamera.followDistance * 0.12));

        // UNIT A7-CAMERA: per-chapter look-target re-aim (rule-of-thirds yaw/pitch
        // + down-path bias) so the hero / set piece stays in frame, not the void.
        lookTarget
            .addScaledVector(travel, framing.lookForward)
            .addScaledVector(travelRight, framing.lookRight)
            .addScaledVector(cameraUp, framing.lookUp);

        lookTarget.add(this.getLookAtOffset(clampedPosition));

        // THE RAIL RUNS INTO THE HOLE (RAIL_END_AIM): never aim past where the rail is drawn.
        const railEndWeight = this._resolveRailEndAim(rawLookAheadT, clampedPosition, this._frameRailEnd);
        if (railEndWeight > 0) lookTarget.lerp(this._frameRailEnd, railEndWeight);

        // STAGE AIM: blend the look DIRECTION toward the stage forward (distance preserved).
        if (stage && stageAimWeight > 0) {
            const aim = this._frameAim.copy(lookTarget).sub(camPos);
            const distance = aim.length();
            if (distance > 1e-4) {
                aim.divideScalar(distance).lerp(stage.forward, stageAimWeight).normalize();
                lookTarget.copy(camPos).addScaledVector(aim, distance);
            }
        }

        // ANGULAR SHOT LANGUAGE: pan (yaw) about the camera up, then tilt (pitch) about the
        // camera right — real degrees, independent of the aim distance.
        const yawDeg = framing.yawDeg ?? 0;
        const pitchDeg = THREE.MathUtils.clamp(framing.pitchDeg ?? 0, -75, 75);
        if (yawDeg !== 0 || pitchDeg !== 0) {
            const aim = this._frameAim.copy(lookTarget).sub(camPos);
            const distance = aim.length();
            if (distance > 1e-4) {
                aim.divideScalar(distance);
                if (yawDeg !== 0) {
                    this._frameQuat.setFromAxisAngle(cameraUp, -THREE.MathUtils.degToRad(yawDeg));
                    aim.applyQuaternion(this._frameQuat);
                }
                if (pitchDeg !== 0) {
                    const axis = this._frameAxis.crossVectors(aim, cameraUp);
                    if (axis.lengthSq() > 1e-8) {
                        axis.normalize();
                        this._frameQuat.setFromAxisAngle(axis, THREE.MathUtils.degToRad(pitchDeg));
                        aim.applyQuaternion(this._frameQuat);
                    }
                }
                lookTarget.copy(camPos).addScaledVector(aim, distance);
            }
        }

        // THE HERO FRAME (CHAPTER_6_HERO_AIM): the aim's DIRECTION turned onto the view that holds
        // the black hole still (distance kept). After the angular shots, so it has the last word:
        // at full weight the frame is that view whatever leans on the aim (the last of the lean
        // over the Earth, ORBIT_EARTH_SCHEDULE, runs on past orb 39).
        const heroWeight = this._resolveHeroAim(clampedPosition, camPos, cameraUp, this._frameHeroAim);
        if (heroWeight > 0) {
            const aim = this._frameAim.copy(lookTarget).sub(camPos);
            const distance = aim.length();
            if (distance > 1e-4) {
                aim.divideScalar(distance).lerp(this._frameHeroAim, heroWeight).normalize();
                lookTarget.copy(camPos).addScaledVector(aim, distance);
            }
        }

        // ARRIVAL SHOT (journey end, idle): orbit + push-in + hero aim, weighted.
        if (this._arrivalWeight > 1e-4) {
            this._applyArrivalShot(camPos, lookTarget, cameraUp);
        }

        // The floor TRANSLATES the eye; it must not re-aim it. Lifting the eye against a
        // fixed look target would rotate the view downward, and the chapter's opening look
        // is already pushed 26 units down (CHAPTER_1_LOOK_DOWN) — that combination swung the
        // First Heart out of the top of frame (NDC y 2.08, caught by
        // earth-core-environment.test.js). Raising the target by the same amount preserves
        // the view DIRECTION exactly, so the opening composition is unchanged and the camera
        // simply sits higher.
        if (eyeLift > 0) lookTarget.y += eyeLift;

        return {
            camPos,
            lookTarget,
            tangent,
            normal: cameraUp,
            right: eyeRight,
            fallEyeOffset,
        };
    }

    updateFollowPosition(options = {}) {
        const {
            position = this.currentPosition,
            direct = false,
            positionBlend = 0.1,
            lookBlend = 0.1,
        } = options;

        this._syncFallCameraFraming(position);
        const {
            camPos, lookTarget, normal, fallEyeOffset,
        } = this.computeFollowFrame(position);

        if (direct) {
            this.camera.position.copy(camPos);
            this._forgetAppliedOffsets();
            this.lookAtTarget.copy(lookTarget);
            this.followCameraUp.copy(normal);
            this._appliedFallEyeOffset.copy(fallEyeOffset);
            this.followProgress = position;
            this._carryGlides = false;
            this._railOffsetAt(position, this.railCarry);
            return;
        }

        this.camera.position.sub(this._appliedFallEyeOffset)
            .lerp(camPos.sub(fallEyeOffset), positionBlend)
            .add(fallEyeOffset);
        // The eye's offset from today's rail eases with it.
        this._carryGlides = false;
        this.railCarry.lerp(this._railOffsetAt(position, this._carryEase), positionBlend);
        this._appliedFallEyeOffset.copy(fallEyeOffset);
        this.lookAtTarget.lerp(lookTarget, lookBlend);
        this.followCameraUp.lerp(normal, lookBlend).normalize();
        // The eye eases toward the frame at `position` at this blend, so (to first order) it
        // stands where the frame at the same eased progress would put it.
        this.followProgress += (position - this.followProgress) * positionBlend;
    }

    getLookAtOffset(position) {
        if (position >= this.chapter1EndPosition) {
            return this.lookAtOffset.set(0, 0, 0);
        }

        const fadeStart = Math.max(0, this.chapter1EndPosition - CHAPTER_1_LOOK_FADE_RANGE);
        const fade = CHAPTER_1_LOOK_FADE_RANGE > 0
            ? 1 - THREE.MathUtils.smoothstep(position, fadeStart, this.chapter1EndPosition)
            : 1;

        // UNIT A7-CAMERA: Earth Core no longer stares straight down a lava shaft.
        // The smoothed framing's downLookScale collapses the legacy top-down offset
        // to a gentle drop, leaving a low 3/4 forward "descending into the core" aim
        // (the forward/up reframing is applied in computeFollowFrame).
        const downScale = this._activeFraming?.downLookScale ?? 1;
        return this.lookAtOffset.copy(CHAPTER_1_LOOK_DOWN).multiplyScalar(fade * downScale);
    }

    /**
     * A move's start time, pushed forward by however much of the gap since its last frame went
     * past MAX_MOVE_STEP_MS, so a stall resumes the move where it was instead of jumping it.
     * @param {number} startTime the move's start (performance.now() clock)
     * @param {object} tick per-move scratch: its last frame time and the start it belonged to
     * @param {number} now
     * @returns {number} the start time to use from now on
     * @private
     */
    _capMoveStep(startTime, tick, now) {
        let start = startTime;
        if (tick.tickFor === startTime && Number.isFinite(tick.tickAt)) {
            const gap = now - tick.tickAt;
            if (gap > MAX_MOVE_STEP_MS) start += gap - MAX_MOVE_STEP_MS;
        }
        tick.tickAt = now;
        tick.tickFor = start;
        return start;
    }

    updateAnimation() {
        const now = performance.now();
        this._animationTick = this._animationTick || {};
        this.animationStartTime = this._capMoveStep(this.animationStartTime, this._animationTick, now);
        const elapsed = now - this.animationStartTime;
        let t = Math.min(elapsed / this.animationDuration, 1);

        // Ease in-out. A glide into an orb's close-up takes a smootherstep (2026-11-25): the cubic
        // runs at three times its mean speed through the middle, which is what made a move from
        // one orb to the next read as a snap; this one peaks under twice its mean.
        if (this.animationKind === 'focus') {
            t = t * t * t * (t * ((t * 6) - 15) + 10);
        } else {
            t = t < 0.5
                ? 4 * t * t * t
                : 1 - (-2 * t + 2) ** 3 / 2;
        }

        if (this._openingFocus && t < 1) {
            this._openingFocus.sample(t, this.camera.position, this.lookAtTarget);
        } else {
            this.camera.position.lerpVectors(this.animationStartPos, this.animationEndPos, t);
            this.lookAtTarget.lerpVectors(this.animationStartLookAt, this.animationEndLookAt, t);
        }
        // ...and the eye's offset from today's rail with it (a glide to an orb: focusOnNode).
        if (this._carryGlides) {
            this.railCarry.lerpVectors(this._carryFrom, this._carryTo, t);
            this._focusEase = t;
        }

        if (this._carryGlides && this._mountainGlideLength > 0) {
            // Pass above and to the west. Ease away from each endpoint by
            // distance so a skipped orb gets the same clearance. Carry the
            // aim with the eye to keep the horizon and both parked views.
            const arc = 1 - Math.exp(-0.22 * this._mountainGlideLength * t * (1 - t));
            this.camera.position.x -= 6 * arc;
            this.camera.position.y += 4 * arc;
            this.lookAtTarget.x -= 6 * arc;
            this.lookAtTarget.y += 4 * arc;
        }

        if (Number.isFinite(this.animationStartFov) && Number.isFinite(this.animationEndFov)) {
            this.camera.fov = THREE.MathUtils.lerp(
                this.animationStartFov,
                this.animationEndFov,
                t,
            );
            this.camera.updateProjectionMatrix();
        }

        // End animation
        if (elapsed >= this.animationDuration) {
            this._carryGlides = false;
            this.isAnimating = false;
            this.animationKind = null;
            if (this.mode === 'follow') {
                this.currentPosition = this.targetPosition;
            }
            this._resolveAnimation(true);
        }
    }

    updatePathTravel() {
        const travel = this.pathTravel;
        if (!travel?.active) return;

        if (travel.isCurrent?.() === false) {
            this.targetPosition = this.currentPosition;
            this._finishPathTravel(false);
            return;
        }
        const now = performance.now();
        const paused = travel.isPaused?.() === true;
        // Include only intervals observed wholly unpaused. The first frame after Resume
        // holds its position too, so a background-tab gap cannot jump to the destination.
        if (!paused && !travel.paused) {
            travel.elapsed += Math.min(MAX_MOVE_STEP_MS, Math.max(0, now - travel.lastUpdatedAt));
        }
        travel.lastUpdatedAt = now;
        travel.paused = paused;
        if (paused) return;
        const { elapsed } = travel;
        const rawProgress = Math.min(elapsed / travel.duration, 1);
        let easedProgress = rawProgress < 0.5
            ? 4 * rawProgress * rawProgress * rawProgress
            : 1 - ((-2 * rawProgress + 2) ** 3) / 2;
        if (travel.sweep) {
            easedProgress = sweepTravelEase(rawProgress);
            if (travel.paced) easedProgress = invertSweepPacing(travel.paced, easedProgress);
        }
        const nextPosition = travel.plunge
            ? plungeTravelProgress(
                THREE.MathUtils.lerp(travel.plunge.from, travel.plunge.to, easedProgress),
                this.chapterPositions,
            )
            : THREE.MathUtils.lerp(travel.startPosition, travel.endPosition, easedProgress);

        const crossings = this.getCrossedBoundaryIds(travel.lastPosition, nextPosition);
        crossings.forEach((boundaryId) => {
            if (!travel.crossedBoundaryIds.includes(boundaryId)) {
                travel.crossedBoundaryIds.push(boundaryId);
            }
        });

        travel.lastPosition = nextPosition;
        travel.progress = easedProgress;
        this.currentPosition = nextPosition;
        this.targetPosition = travel.endPosition;
        this.updateFollowPosition({ position: nextPosition, direct: true });
        this._blendTravelStart(travel);
        applyGlideLife(this, travel);

        if (elapsed >= travel.duration) {
            this.currentPosition = travel.endPosition;
            this.targetPosition = travel.endPosition;
            this.updateFollowPosition({ position: travel.endPosition, direct: true });
            this._finishPathTravel(true);
        }
    }

    updatePortalApproach() {
        const approach = this.portalApproach;
        if (!approach?.active) return;

        const now = performance.now();
        approach.startTime = this._capMoveStep(approach.startTime, approach, now);
        const elapsed = now - approach.startTime;
        const t = Math.min(elapsed / approach.duration, 1);
        const alignEnd = 220 / 650;
        const dollyEnd = 520 / 650;
        this._tmpApproachPosition = this._tmpApproachPosition || new THREE.Vector3();
        const tmpPosition = this._tmpApproachPosition;

        let roll = 0;

        if (t <= alignEnd) {
            const local = THREE.MathUtils.smoothstep(t / alignEnd, 0, 1);
            this.camera.position.lerpVectors(
                approach.startPosition,
                approach.lockPosition,
                local,
            );
            this.lookAtTarget.lerpVectors(
                approach.startLookAt,
                approach.targetPosition,
                0.55 + (local * 0.45),
            );
            this.camera.fov = THREE.MathUtils.lerp(approach.startFov, 56, local);
            roll = 0.01 * local;
        } else if (t <= dollyEnd) {
            const local = (t - alignEnd) / (dollyEnd - alignEnd);
            const accel = local ** 2.2;
            tmpPosition.lerpVectors(approach.lockPosition, approach.midPosition, accel);
            tmpPosition.addScaledVector(approach.cameraRight, Math.sin(local * Math.PI) * 0.22);
            tmpPosition.addScaledVector(approach.cameraUp, Math.sin(local * Math.PI * 0.7) * 0.09);
            this.camera.position.copy(tmpPosition);
            this.lookAtTarget.lerpVectors(
                approach.startLookAt,
                approach.targetPosition,
                THREE.MathUtils.clamp(0.82 + (local * 0.18), 0, 1),
            );
            this.camera.fov = THREE.MathUtils.lerp(56, 44, accel);
            roll = 0.012 + (Math.sin(local * Math.PI) * 0.016);
        } else {
            const local = (t - dollyEnd) / (1 - dollyEnd);
            const suction = 1 - ((1 - local) ** 3);
            tmpPosition.lerpVectors(approach.midPosition, approach.finalPosition, suction);
            tmpPosition.addScaledVector(
                approach.approachDirection,
                -0.18 * (1 - local) * (0.7 + approach.targetRadius),
            );
            this.camera.position.copy(tmpPosition);
            this.lookAtTarget.copy(approach.targetPosition);
            this.camera.fov = THREE.MathUtils.lerp(44, 34, suction);
            roll = THREE.MathUtils.lerp(0.024, 0, suction);
        }

        // Deferred to after lookAt() in update() so the suction roll survives (masterplan §2 #6).
        this._pendingViewRoll = roll;
        this.camera.updateProjectionMatrix();

        if (elapsed >= approach.duration) {
            this.camera.position.copy(approach.finalPosition);
            this.lookAtTarget.copy(approach.targetPosition);
            this.camera.fov = 34;
            this.camera.updateProjectionMatrix();
            this.portalApproach.active = false;
        }
    }

    updateSeamBeat() {
        if (!this.seamBeat?.active) return;

        const elapsed = performance.now() - this.seamBeat.startTime;
        if (elapsed >= this.seamBeat.duration) {
            this.seamBeat.active = false;
        }
    }

    updateVistaBeat() {
        // Position-driven now (getVistaBeatStrength); nothing runs on the clock.
    }

    /**
     * Seam beat strength, from the POSITION envelope only. The wall-clock fallback (a sin hump
     * over beatDurationMs from seam entry) is gone: it was the only thing left that could move
     * the camera in a frame where progress did not.
     * @returns {number}
     */
    getSeamBeatStrength() {
        // Reduced motion: no lean at the seams (audit 2026-10-18: only breathing honoured it).
        if (!this.positionSeamBeat || this.prefersReducedMotion()) return 0;
        return this.positionSeamBeat.envelope * (this.positionSeamBeat.intensity || 0);
    }

    /**
     * THE VISTA BREATH — the camera eases back and up as it crosses a boundary so the new
     * chapter opens wide. It used to be a 1.45 s wall-clock beat fired at the active-chapter
     * flip (the board's onChapterChange), so it began on a step and never appeared in a
     * capture. Now it is the seam envelope squared: 0 at the window edges, peak at the
     * boundary, identical at any travel speed.
     * @returns {number}
     */
    getVistaBeatStrength() {
        const seam = this.positionSeamBeat;
        if (!seam || this.prefersReducedMotion()) return 0;
        const strength = Number.isFinite(seam.vista) ? seam.vista : (this.vistaBeat?.intensity ?? 0.9);
        return seam.envelope * seam.envelope * strength;
    }

    getCrossedBoundaryIds(startPosition, endPosition) {
        if (!Number.isFinite(startPosition) || !Number.isFinite(endPosition) || startPosition === endPosition) {
            return [];
        }

        const low = Math.min(startPosition, endPosition);
        const high = Math.max(startPosition, endPosition);
        const direction = Math.sign(endPosition - startPosition);
        const crossed = this.chapterBoundaryPositions.filter(({ position }) => {
            if (direction > 0) {
                return position > low && position <= high;
            }
            return position >= low && position < high;
        });

        if (direction < 0) {
            crossed.reverse();
        }

        return crossed.map(({ id }) => id);
    }

    _finishPathTravel(success) {
        if (!this.pathTravel?.active) return;

        this.pathTravel.active = false;
        this.isAnimating = false;
        this.animationKind = null;
        this.mode = 'follow';
        this._resolveAnimation(success);
    }

    _cancelActiveAnimation(resolveValue = false) {
        if (this.pathTravel?.active) {
            this.pathTravel.active = false;
        }

        if (this.isAnimating) {
            this.isAnimating = false;
            this.animationKind = null;
        }
        // (A glide cut short leaves the eye, and its offset from today's rail, where they were.)
        this._carryGlides = false;

        this._resolveAnimation(resolveValue);
    }

    _resolveAnimation(value) {
        this._openingFocus = null;
        if (typeof this.animationResolve === 'function') {
            const resolve = this.animationResolve;
            this.animationResolve = null;
            resolve(value);
        }
    }

    /**
     * Set mode to follow
     */
    setFollowMode(options = {}) {
        this._cancelActiveAnimation(false);
        this.mode = 'follow';
        this.portalApproach = null;
        this.camera.rotation.z = 0;
        this.camera.up.copy(FREE_CAMERA_WORLD_UP);

        const nextPosition = THREE.MathUtils.clamp(
            Number.isFinite(options.position) ? options.position : this.currentPosition,
            this.config.minPosition,
            this.config.maxPosition,
        );
        this.currentPosition = nextPosition;
        this.targetPosition = nextPosition;
        this.updateFollowPosition({
            position: nextPosition,
            direct: options.direct !== false,
        });
    }

    /**
     * Chapter 6's re-paced rail's offset from today's at progress `p` (0 without the stretch).
     * @param {number} p
     * @param {THREE.Vector3} out
     * @returns {THREE.Vector3}
     * @private
     */
    _railOffsetAt(p, out) {
        const curve = this.pathCurve;
        if (typeof curve?.spaceOffsetAt !== 'function' || !Number.isFinite(p)) return out.set(0, 0, 0);
        return curve.spaceOffsetAt(THREE.MathUtils.clamp(p, 0, 1), out);
    }

    /**
     * How far the eye is from where it would stand on today's rail (THE FAR SCENE KEEPS PACE, see
     * the constructor): chapter 6's far scene is placed this far from today's place.
     * @returns {THREE.Vector3} live: copy it to keep it
     */
    getRailCarry() {
        return this.railCarry;
    }

    /**
     * Get current position along path
     * @returns {number} 0 to 1
     */
    getCurrentPosition() {
        return this.currentPosition;
    }

    /** A direct selection already points at the destination while the eye is still moving. */
    getSceneryProgress() {
        if (!this._carryGlides || !Number.isFinite(this._sceneryFrom)) return this.currentPosition;
        return THREE.MathUtils.lerp(this._sceneryFrom, this.currentPosition, this._focusEase);
    }

    /**
     * The progress the eased follow eye stands at: currentPosition after a direct move, ~0.14 s
     * behind it while a scroll eases the eye. Held while a close-up or free look moves the eye.
     * @returns {number} 0 to 1
     */
    getFollowProgress() {
        return this.followProgress;
    }

    getTravelState() {
        return {
            active: !!this.pathTravel?.active,
            progress: this.pathTravel?.progress ?? 1,
            direction: this.pathTravel?.direction ?? Math.sign(this.targetPosition - this.currentPosition),
            crossedBoundaryIds: [...(this.pathTravel?.crossedBoundaryIds ?? [])],
            animationKind: this.animationKind,
            seamStrength: this.getSeamBeatStrength(),
        };
    }

    /**
     * Set target position directly
     * @param {number} position - 0 to 1
     */
    setTargetPosition(position) {
        this.targetPosition = THREE.MathUtils.clamp(
            position,
            this.config.minPosition,
            this.config.maxPosition,
        );
    }

    setCurrentPosition(position) {
        const clampedPosition = THREE.MathUtils.clamp(
            position,
            this.config.minPosition,
            this.config.maxPosition,
        );
        // A TELEPORT (not travel — travel never comes through here) settles every smoothed
        // camera state on the next update instead of easing in from wherever the camera was:
        // framing, director distance/FOV, follow pose. Measured 2026-10-01: the chapter
        // capture harness teleports between stations and its settle advances only ~0.1–0.5 s
        // of camera time, so every capture photographed a half-blended framing/FOV.
        if (Math.abs(clampedPosition - this.currentPosition) > TELEPORT_SNAP_THRESHOLD) {
            this._teleportPending = true;
        }
        this.currentPosition = clampedPosition;
        this.targetPosition = clampedPosition;
    }

    /**
     * Stand at `position` with every smoothed state settled there now (framing, director
     * distance and FOV, follow pose), as a teleport settles them on its next frame. The board
     * opens the map this way on the orb it reveals, before anything has drawn, so the close-up
     * it then frames uses that chapter's lens and not the constructor's.
     * @param {number} position 0..1
     * @param {?object} [directorState] the director's state at `position`
     */
    settleAt(position, directorState = null) {
        this.setDirectorState(directorState);
        this.setCurrentPosition(position);
        this._teleportPending = true;
        this.settleCount += 1;
        this.update(0);
    }
}

export default OdysseyCameraController;
