/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview LevelNodeManager - Manages level node orbs along the path
 *
 * Creates interactive 3D representations for each level,
 * showing state (locked/unlocked/completed) and stars.
 *
 * WebGPU: this is the live manager. Its node materials are TSL NodeMaterials built by
 * the sibling builders in ./level-node-manager.tsl.js — each orb is a world in a glass
 * marble: the glass shell, the world window (the theme icon on a camera-facing disc), the
 * halo and the stars (2026-10-23; the design and its state language are documented there).
 * The class API (createNodes/update/updateFromProgress/setCamera/setAAAVisualsEnabled/
 * updateLayout/setPathEvaluator/setCameraProgress + node hit-testing) is unchanged.
 */

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { flashScale } from '../../utils/photosensitivity.js';
import { THEME_REGISTRY } from '../../themes/theme-registry.js';
import { buildThemeIconLookup, resolveThemeIconAssetUrl } from './theme-icon-resolver.js';
import { decodeThemeIcon } from './theme-icon-decode.js';
import { fillIconAtlasOffThread } from './theme-icon-atlas-fill.js';
import { getChapterProfile } from './chapter-environments/shared/chapter-profile.js';
import { makeQuadInstancedGeometry } from './chapter-environments/shared/odyssey-tsl-billboard.js';
import { getActiveOdysseyChapterPositions } from './path-utils.js';
import {
    ORB_STAR_QUAD,
    ORB_STAR_SIZE,
    ORB_STAR_SLOTS,
    projectOrbAward,
    createFluidInnerTSL,
    createGlassShellTSL,
    createOrbHaloTSL,
    createOrbStarsTSL,
    createOrbWindowTSL,
} from './level-node-manager.tsl.js';
import { PATH_HORIZON_OPEN, odysseyPathHorizonWeight } from './odyssey-path-horizon.js';
import { starLandingPose, starLandingTotalMs } from './odyssey-flow-answers.js';
import { ODYSSEY_PATH_ORB_OCCLUDERS } from './odyssey-path-renderer.tsl.js';

// The icons the game ships are the PNG masters' twins (scripts/bake-theme-icon-runtime.mjs): the
// masters stay out of the build. The registry names the master; the lookup finds its twin.
const THEME_ICON_MODULES = import.meta.glob('../../themes/*/*-theme-icon.{avif,webp,svg}', {
    import: 'default',
});
const THEME_ICON_LOOKUP = buildThemeIconLookup(THEME_REGISTRY, THEME_ICON_MODULES);

/**
 * LEVER 1 (core texture-atlas instancing). DEFAULT ON in the browser. All the orbs' worlds
 * are ONE instanced draw (the world windows) + ONE material + ONE pipeline + a shared
 * theme-icon DataArrayTexture (−54 cold-start pipeline compiles + draws). Opt OUT via
 * `?odysseyCoreInstanced=0` to restore the legacy per-node inner-core sphere (the pre-window
 * look). Non-browser (tests/SSR) stays on the legacy path so unit suites remain deterministic.
 */
function readOdysseyCoreInstancedFlag() {
    if (typeof window === 'undefined') return false; // tests/SSR: legacy path (deterministic)
    try {
        const raw = new URLSearchParams(window.location?.search || '').get('odysseyCoreInstanced');
        if (raw === '0' || raw === 'false' || raw === 'off') return false;
    } catch { /* default on */ }
    return true;
}

const GLASS_ORB_SCALE = 1.4; // Slightly larger for better visibility and premium feel
const GLASS_INNER_RADIUS = 0.95 * GLASS_ORB_SCALE;
const GLASS_OUTER_RADIUS = 1.0 * GLASS_ORB_SCALE;
const GLASS_GLOW_RADIUS = 1.12 * GLASS_ORB_SCALE;
// The legacy per-node core sphere (?odysseyCoreInstanced=0) at a fraction of the shell radius,
// suspended inside the clear glass; large enough to cover the rail threaded through the orb.
const INNER_CORE_DISPLAY_SCALE = 0.66;

/**
 * Per-chapter NODE light (2026-10 seamless pass). The orbs take the light of their world —
 * `glow` is the halo / rim / padlock tint and the hue the theme icon is graded into, `accent`
 * the sparkle. (The orbs used to wear palette.primary, so ch7 nodes were hot pink against an
 * amber accretion disk, and every sparkle was the same hard-coded orange.) State is never told
 * with hue — see the state language in level-node-manager.tsl.js.
 */
export const ODYSSEY_NODE_CHAPTER_LOOK = Object.freeze({
    1: Object.freeze({ glow: 0xff9a3c, accent: 0xffd27a }), // ember amber — the lava's light, not its red
    2: Object.freeze({ glow: 0x5fe0ff, accent: 0xc8f6ff }), // plankton cyan
    3: Object.freeze({ glow: 0xffd77a, accent: 0xfff2c0 }), // sun-warmed seed-lantern gold
    4: Object.freeze({ glow: 0xbfe4ff, accent: 0xffffff }), // ice-light
    5: Object.freeze({ glow: 0xfff0cc, accent: 0xffd9a0 }), // sun-white
    6: Object.freeze({ glow: 0xffdcaa, accent: 0xfff1d6 }), // star-lantern gold (was a near-neutral periwinkle: grey moons)
    7: Object.freeze({ glow: 0xffb45a, accent: 0xffe0a8 }), // accretion amber
    8: Object.freeze({ glow: 0x3ff0ff, accent: 0xff66c4 }), // neon cyan, magenta sparks
});

export function getOdysseyNodeChapterLook(chapter) {
    return ODYSSEY_NODE_CHAPTER_LOOK[chapter] || ODYSSEY_NODE_CHAPTER_LOOK[1];
}

/**
 * Node scale by act CAMERA DISTANCE (ODYSSEY_CAMERA_PROFILES followDistance: 24 in Act I,
 * 30 in Act II, 42 in Act III, 36 in Act IV). One fixed size made the orbs ~20 px specks in
 * chapters 3-6, where the camera sits nearly twice as far back as in chapters 1-2.
 */
const CHAPTER_NODE_BASE_SCALE = Object.freeze({
    1: 1.0,
    2: 1.0,
    3: 1.25,
    4: 1.25,
    5: 1.75,
    6: 1.75,
    7: 1.5,
    8: 1.5,
});
// Inner-fluid flow/wobble strengths now live in the TSL builder (createFluidInnerTSL).
const UPDATE_PROXIMITY_THRESHOLD = 0.15; // Only fully update nodes within this path-distance of the camera
// Nodes are SEATED ON THE RIBBON — threaded on the rail like beads, at any rail direction.
// (They floated at a fixed world +Z 1.8 off it, which put them beside the rail wherever it
// climbs steeply — the "orbs off to one side" of ch2.)
const CHAPTER_1_NODE_QUENCH_START = 0.58;
const CHAPTER_1_NODE_QUENCH_END = 0.74;
const CHAPTER_1_NODE_MIN_SCALE = 0.0;
// The quench runs while the EYE goes from level with an orb to this far beyond it, along the
// rail (world units — the old 0.006 p). It once keyed on the rail point, which the eye trails by
// ~24 u, so it shrank orbs still ahead of the eye and on screen (L4/L5, 2026-10-20).
const CHAPTER_1_QUENCH_PASS = 15;
// A camera move can change a chapter-1 orb's quench while it is within this of the eye.
const CHAPTER_1_QUENCH_STALE_RADIUS = 40;
// QW11: below this per-frame camera-progress delta the instanced/particle GPU buffers
// are treated as unchanged, so update() skips the ~7040-particle + instance re-upload
// (the time-driven sparkle/iridescence still animates in-shader via uTime). Small enough
// that any real camera dolly re-flushes immediately, but 1e-4 (not 1e-5) so sub-pixel
// idle camera sway/breathing doesn't needlessly re-flush the whole particle buffer.
const UPDATE_PROGRESS_EPSILON = 1e-4;

// Portable "hidden instance" matrix: far-below translation + zero scale. Zero scale alone
// hides an instance on r181 (vertices collapse to a point), but on r185 the instance matrix
// is applied BEFORE positionNode runs, so an additive positionNode (the old core wobble and
// shell displacement) re-inflated a scale-0 instance into a small blob at its translation.
// The glass keeps it: parked far below, a hidden orb also stays out of the raycast. The
// star/marker hides stay plain scale-0 (no positionNode → nothing can re-inflate them).
const HIDDEN_INSTANCE_MATRIX = new THREE.Matrix4().compose(
    new THREE.Vector3(0, -99999, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(0, 0, 0),
);

// Star/marker indicator placement relative to the orb is expressed in the CAMERA basis
// (camera-right, camera-up, toward-camera) and multiplied by node scale. Placing them in
// screen space — instead of a fixed world offset — keeps them where they belong round the orb
// and facing the camera at every chapter's wildly different camera angle. `toward` pushes them
// in FRONT of the orb's opaque world window so it never occludes them, while still leaving
// depth-test on so a far level's indicator can't bleed over a nearer orb. Applied each frame
// in _updateIndicatorBillboards(). (The padlock lives in the locked window's frost now.)
// The duel / boss glyphs scale with their orb, so the orb's near-lens cap bounds them too (a
// node passing the camera at the 4->5 seam once put a padlock the size of a quarter of the
// frame on screen). Only the FOCUSED orb, which the cap leaves alone, still eases its glyphs down
// in its close-up — as it always has. Passing orbs keep theirs until they leave the frame.
const GLYPH_NEAR_FADE = Object.freeze({ start: 5, end: 14 });
/**
 * THE NEAR-LENS CAP: an orb is never drawn larger on screen than `maxDeg` of apparent radius
 * (its glow shell, from the eye) — about what the focus close-up shows. Only the excess is taken
 * off, so an orb is never shrunk merely for being near.
 *
 * It replaced a fade to nothing inside 13 u of the eye (2026-10-20, in-game feedback: "orbs
 * shrink away before we have passed them"). The eye trails its rail point, so leaving an orb
 * flies the camera straight at it: on most of the journey the orb slides out of the bottom of
 * the frame ~9-11 u from the eye, and the fade had it shrinking from 13 u, a third of the way
 * up the picture. On the steep climbs (chapter 5, the black hole, the city) the eye passes
 * through the orb, and the fade emptied the middle of the frame (L28: scale 0 at 4 u, dead
 * centre). Capped, the leaving orb exits at full size and the one in the way holds the
 * close-up's size until the eye is past it. Measured on the real camera:
 * odyssey-orbs-until-passed.test.js. `staleRadius` is where a camera move can still change a
 * scale (it must cover the largest orb's cap distance, ~9.6 u in chapters 5-6).
 */
export const NODE_NEAR_CAP = Object.freeze({ maxDeg: 16, staleRadius: 13 });
const NODE_NEAR_CAP_TAN = Math.tan(THREE.MathUtils.degToRad(NODE_NEAR_CAP.maxDeg));

/**
 * Scale (0..1) that holds an orb's apparent radius within NODE_NEAR_CAP.
 * @param {number} eyeDistance world units from the eye to the orb's seat
 * @param {number} worldRadius the orb's glow radius at scale 1 (world units)
 */
export function nodeNearCapScale(eyeDistance, worldRadius) {
    if (!(worldRadius > 0) || !Number.isFinite(eyeDistance)) return 1;
    return Math.min(1, (Math.max(0, eyeDistance) * NODE_NEAR_CAP_TAN) / worldRadius);
}

/** An orb's glow radius at full size in `chapter` (world units) — what NODE_NEAR_CAP measures. */
export function getOdysseyNodeGlowRadius(chapter) {
    return GLASS_GLOW_RADIUS * (CHAPTER_NODE_BASE_SCALE[chapter] ?? 1.0);
}

// Rival and boss markers hang off the orb's lower side (the lock and stars live above it), so a
// chapter's duel and its boss read on the path itself, not only in the panel. They sit square
// to the path's on-screen direction, so a ribbon running down the frame never sits under them.
const MARKER_PLACEMENT = Object.freeze({ out: 1.38, toward: 1.0, size: 0.56 });
// A marker keeps its side of the path until that side climbs this far above the orb.
const MARKER_SIDE_SWAP = 0.2;

/** The marker an orb wears on the path: a rival duel, a chapter boss, or none. */
export function resolveOdysseyNodeMarker(levelConfig) {
    if (levelConfig?.mechanics?.versus) return 'rival';
    // One crown per chapter (campaign-order resolveChapterBossIds), not every role:'boss' tag.
    if (levelConfig?.chapterBoss) return 'boss';
    return null;
}

/**
 * LevelNodeManager - Manages level selection orbs
 */
export class LevelNodeManager {
    constructor(scene, pathCurve) {
        this.scene = scene;
        this.pathCurve = pathCurve;
        this.nodes = new Map(); // levelId → NodeObject
        // One World ground seating (see setGroundSampler). Null = pure spline placement.
        this._groundSampler = null;
        this._groundClearance = 6;
        this._groundRange = [0, 1];
        this.selectedNode = null;
        this.focusedLevelId = null;
        this.hoveredNode = null;
        this.time = 0;
        this.frameCount = 0;
        this.cameraProgress = 0;
        this.pathHorizon = PATH_HORIZON_OPEN; // see setPathHorizon
        this.textureLoader = new THREE.TextureLoader();
        this.themeTextureCache = new Map(); // iconUrl -> THREE.Texture
        this.themeTextureLoads = new Map(); // iconUrl -> Promise<THREE.Texture|null>
        this.cachedBasePositions = new Map(); // levelId -> THREE.Vector3

        // Shared geometries (reused across all 55 nodes). Segment counts trimmed (48→32
        // glass, 32→24 inner) — these render on all 55 orbs EVERY frame in EVERY chapter, so
        // the tri saving is the highest-leverage always-present win; a small refractive orb
        // reads identically at gameplay distance.
        this.sharedInnerGeo = new THREE.SphereGeometry(GLASS_INNER_RADIUS, 24, 24);
        this.sharedGlassGeo = new THREE.SphereGeometry(GLASS_OUTER_RADIUS, 32, 32);

        // Shared canvas textures (identical across all nodes)
        this.fallbackIconTexture = this.createFallbackIconTexture();
        this.sharedMarkerTextures = this._createSharedMarkerTextures();
        this.sharedGlowTexture = this.createGlowTexture(64);

        this.pathEvaluator = null;

        // Instanced Mesh state
        this.instanceCount = 0;
        this.glassInstancedMesh = null;
        this.haloMesh = null;
        this.starInstancedMesh = null;
        this.rivalMarkerMesh = null;
        this.bossMarkerMesh = null;
        this.instanceIdMap = new Map(); // levelId -> instanceIndex
        this.nodeIds = []; // index -> levelId
        this.camera = null;

        // LEVER 1: the instanced world windows (see readOdysseyCoreInstancedFlag). When ON,
        // every orb's world is ONE instanced draw + ONE material + ONE pipeline + a shared
        // DataArrayTexture of theme icons (per-instance layer index).
        this.coreInstanced = readOdysseyCoreInstancedFlag();
        // Set by setAllVisible(false); makes the A/B's hidden state stick against the
        // per-frame visibility write in update().
        this._forcedHidden = false;
        this.windowMesh = null;
        this.coreArrayTexture = null;
        this._coreAtlasFill = null; // the worker that makes the icons into layers, while it runs
        this.coreAtlasSize = 256;
        this.iconUrlToLayer = new Map(); // resolved iconUrl -> layer index (>=1)
        this.levelLayer = new Map(); // levelId -> layer index (-1 = no icon → procedural magma)

        // P3 focal hierarchy (AAA): the player's current/next node blazes + beat-pulses.
        this.focalHierarchy = false;
        this.currentLevelId = 1;
        // The furthest UNLOCKED level — the ribbon's lit frontier ends at its node.
        this.frontierLevelId = 1;
        this._beatPulse = 0;

        // QW11 (perf): reused per-frame scratch so update() allocates nothing per node.
        // The matrix, the scale vec, the camera-basis vectors used to place the star/marker
        // indicators in screen space, and a white fallback Color are all hoisted here and
        // .copy()'d into rather than re-`new`d / `.clone()`d each of the ~55 nodes/frame.
        this._scratchMatrix = new THREE.Matrix4();
        this._scratchScaleVec = new THREE.Vector3();
        // Camera-basis scratch for placing the star/marker indicators in screen space every
        // frame (round the orb, facing & slightly toward the camera). See
        // _updateIndicatorBillboards() + ORB_STAR_SLOTS / MARKER_PLACEMENT.
        this._scratchCamRight = new THREE.Vector3();
        this._scratchCamUp = new THREE.Vector3();
        this._scratchCamPos = new THREE.Vector3();
        this._scratchToCam = new THREE.Vector3();
        this._scratchIndicatorPos = new THREE.Vector3();
        // Camera world matrix at the last indicator placement — lets the per-frame pass skip
        // its (cheap) re-upload when the board is fully settled (no camera movement at all).
        this._lastIndicatorCamMatrix = new THREE.Matrix4();
        // Near-lens fade bookkeeping (_nearFadeStale).
        this._lastUploadCamPos = new THREE.Vector3(NaN, NaN, NaN);
        this._nearFadeLive = false;
        this._fallbackColor = new THREE.Color(0xffffff);
        this._scratchGlyphColor = new THREE.Color();

        // QW11 (perf): gate the ~7040-particle + 4-instanced-attribute GPU re-upload so
        // it only happens when something the buffers depend on actually changed (camera
        // progress / visibility / hover / select / state / layout), not every frame.
        // Bumping _uploadDirty marks the next update() to flush needsUpdate; otherwise
        // the time-driven sparkle/iridescence keeps animating purely in the shader (uTime
        // is still ticked every frame) with no per-frame CPU loop + GPU buffer churn.
        this._uploadDirty = true;
        this._lastUploadProgress = NaN;

        // Shared TSL uniform nodes (WebGPU): one uTime ticks every node material, uBeatPulse
        // drives the current orb's halo. These are passed into the .tsl builders so update()
        // keeps a single tick path.
        this.uTime = uniform(0);
        this.uBeatPulse = uniform(0);
        this.uApproach = uniform(new THREE.Vector3());
    }

    /**
     * QW11: mark the instanced/particle GPU buffers as needing a re-upload on the next
     * update(). Called from every state-changing entry point (hover/select/state/layout/
     * AAA toggle); camera-progress and visibility deltas are detected inside update().
     */
    _markUploadDirty() {
        this._uploadDirty = true;
    }

    setAAAVisualsEnabled(enabled) {
        this.focalHierarchy = !!enabled;
        this._markUploadDirty();
    }

    setCamera(camera) {
        this.camera = camera;
    }

    setPathEvaluator(evaluator) {
        this.pathEvaluator = evaluator;
    }

    _getPathPoint(t, target) {
        const clampedT = THREE.MathUtils.clamp(t, 0, 1);
        const point = this.pathEvaluator
            ? this.pathEvaluator(clampedT, target)
            : this.pathCurve.getPointAt(clampedT, target);
        // ONE WORLD (plan §3.0 / Wave 3): props consult the CPU mirror of the drawn ground.
        // The spline was solved against the MACRO terrain, but the drawn surface adds baked
        // relief on top — a node placed by spline altitude alone can sit inside a rise the
        // shader displaced above it. Seating is one-way: lift to clear the ground, never pull
        // down toward it (nodes in the sky are authored to float there).
        if (this._groundSampler && clampedT >= this._groundRange[0] && clampedT <= this._groundRange[1]) {
            const ground = this._groundSampler(point.x, point.z);
            if (Number.isFinite(ground)) {
                point.y = Math.max(point.y, ground + this._groundClearance);
            }
        }
        return point;
    }

    /**
     * Give node placement a ground truth to stand on. `sampler(x, z)` returns the drawn
     * terrain height (the One World CPU mirror) or a non-finite value to skip. Only path
     * positions within [rangeStart, rangeEnd] are seated — outside Act II the chapters own
     * their own ground (Ch1 is UNDER the terrain, so a global lift would be wrong there).
     * Re-seats every existing node immediately, so wiring order does not matter.
     * @param {(x:number, z:number) => number} sampler
     * @param {{clearance?:number, rangeStart?:number, rangeEnd?:number}} [opts]
     */
    setGroundSampler(sampler, { clearance = 6, rangeStart = 0, rangeEnd = 1 } = {}) {
        this._groundSampler = typeof sampler === 'function' ? sampler : null;
        this._groundClearance = clearance;
        this._groundRange = [rangeStart, rangeEnd];
        this.rebuildPositionCache();
        this.nodes.forEach((node) => this.updateNodePathPlacement(node));
        this._markUploadDirty();
    }

    setCameraProgress(progress) {
        this.cameraProgress = progress;
    }

    /**
     * The path position past which nodes are not drawn (odyssey-path-horizon.js): through chapter
     * 6 the rail and its nodes vanish into the black hole. Nodes in the taper scale out with the
     * rail; a change re-uploads the instance buffers.
     * @param {number} horizon path progress (PATH_HORIZON_OPEN: nothing hidden)
     */
    setPathHorizon(horizon) {
        const next = Number.isFinite(horizon) ? horizon : PATH_HORIZON_OPEN;
        if (next === this.pathHorizon) return;
        this.pathHorizon = next;
        this._markUploadDirty();
    }

    _getChapterOneNodeQuench(node) {
        if ((node?.config?.chapter ?? 1) !== 1) {
            return 0;
        }
        const chapterPositions = getActiveOdysseyChapterPositions();
        const start = chapterPositions[0] ?? 0;
        const end = chapterPositions[1] ?? 0.093;
        const span = Math.max(end - start, 1e-4);
        const local = THREE.MathUtils.clamp((this.cameraProgress - start) / span, 0, 1);
        const rawQuench = Math.max(
            THREE.MathUtils.smoothstep(local, CHAPTER_1_NODE_QUENCH_START, CHAPTER_1_NODE_QUENCH_END),
            THREE.MathUtils.smoothstep(this.cameraProgress, 0.078, 0.083),
        );
        // The quench retires chapter-1 orbs the camera has CLIMBED PAST (so the molten chapter's
        // nodes don't linger as you ascend). But it was driven purely by GLOBAL progress, so it
        // also shrank orbs still AHEAD of the camera — levels 4 & 5 (pathPos 0.056/0.074) collapsed
        // to CHAPTER_1_NODE_MIN_SCALE (0) as you dollied toward them, and the isVisible gate then
        // culled them entirely (the user's "orbs after level 3 shrink to super small on approach").
        // Gate the quench behind a per-node "passed" factor so an orb only starts to quench once
        // the camera has actually gone beyond it; approaching orbs stay full size. "The camera"
        // is the EYE, not cameraProgress: the eye trails its rail point by ~24 u, and keyed on
        // the rail point L4/L5 shrank to ~0.4 while still ahead of the eye and on screen.
        if (rawQuench <= 0) return 0;
        return rawQuench * this._eyePassedNode(node);
    }

    /**
     * How far (0..1) the eye has gone past an orb along the rail: 0 until it is level with the
     * orb, 1 once it is CHAPTER_1_QUENCH_PASS beyond. The orb the camera is focused on is never
     * passed (the close-up sits beside it). No camera: falls back to the rail point.
     * @private
     */
    _eyePassedNode(node) {
        if (node.config.id === this.focusedLevelId) return 0;
        if (!this.camera) {
            return THREE.MathUtils.smoothstep(this.cameraProgress, node.pathPosition, node.pathPosition + 0.006);
        }
        const seat = this.cachedBasePositions.get(node.config.id) || node.group.position;
        if (!this._scratchPass) this._scratchPass = [new THREE.Vector3(), new THREE.Vector3()];
        const ahead = this._getPathPoint(node.pathPosition + 0.002, this._scratchPass[0]);
        const behind = this._getPathPoint(node.pathPosition - 0.002, this._scratchPass[1]);
        const tangent = ahead.sub(behind);
        const len = tangent.length();
        if (!(len > 1e-6)) return 0;
        const along = ((this.camera.position.x - seat.x) * tangent.x
            + (this.camera.position.y - seat.y) * tangent.y
            + (this.camera.position.z - seat.z) * tangent.z) / len;
        return THREE.MathUtils.smoothstep(along, 0, CHAPTER_1_QUENCH_PASS);
    }

    /**
     * Extra near-lens easing for an orb's duel / boss glyph: only on the focused orb (every
     * other orb is already held to NODE_NEAR_CAP, which bounds its glyphs with it).
     * @private
     */
    _glyphNearScale(node, camPos) {
        if (node.config.id !== this.focusedLevelId) return 1;
        const distance = camPos.distanceTo(node.group.position);
        return THREE.MathUtils.smoothstep(distance, GLYPH_NEAR_FADE.start, GLYPH_NEAR_FADE.end);
    }

    _createSharedMarkerTextures() {
        // White glyphs tinted per node by the chapter light: crossed blades for a rival duel, a
        // three-point crown for a chapter boss. Both read at their size from any angle.
        const glyph = (draw) => {
            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 128;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, 128, 128);
            ctx.strokeStyle = '#ffffff';
            ctx.fillStyle = '#ffffff';
            ctx.lineWidth = 11;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            draw(ctx);
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.needsUpdate = true;
            return texture;
        };
        const rivalTexture = glyph((ctx) => {
            ctx.beginPath();
            ctx.moveTo(30, 30);
            ctx.lineTo(98, 98);
            ctx.moveTo(98, 30);
            ctx.lineTo(30, 98);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(64, 64, 9, 0, Math.PI * 2);
            ctx.fill();
        });
        const bossTexture = glyph((ctx) => {
            ctx.beginPath();
            ctx.moveTo(24, 96);
            ctx.lineTo(24, 46);
            ctx.lineTo(46, 68);
            ctx.lineTo(64, 30);
            ctx.lineTo(82, 68);
            ctx.lineTo(104, 46);
            ctx.lineTo(104, 96);
            ctx.closePath();
            ctx.fill();
        });
        return { rivalTexture, bossTexture };
    }

    rebuildPositionCache() {
        this.nodes.forEach((node) => {
            const point = this._getPathPoint(node.pathPosition);
            this.cachedBasePositions.set(node.config.id, point.clone());
            node.group.userData.markerTangent = null;
        });
    }

    async createNodes(levelData, yieldFn = null) {
        this.instanceCount = levelData.length;
        this.nodeIds = levelData.map((level) => level.id);
        this.nodeIds.forEach((id, index) => this.instanceIdMap.set(id, index));

        this._setupInstancedMeshes();

        // LEVER 1: build the shared theme-icon DataArrayTexture + the single instanced
        // world-window mesh ONCE before the node batch loop (so layer indices exist when
        // createGlassNode assigns each node its coreLayer). Only when the flag is ON.
        if (this.coreInstanced) {
            await this._buildCoreArrayTexture(levelData);
            this._setupWindowMesh();
        }

        const batchSize = 5;
        for (let i = 0; i < levelData.length; i += batchSize) {
            const batch = levelData.slice(i, i + batchSize);
            // Intentional batching keeps the loading overlay animating during node creation.
            // eslint-disable-next-line no-await-in-loop
            const batchNodes = await Promise.all(batch.map((level) => this.createNode(level)));

            const glassColorAttr = this.glassInstancedMesh.geometry.getAttribute('aNodeColor');
            const glassAccentAttr = this.glassInstancedMesh.geometry.getAttribute('aNodeAccentColor');

            batchNodes.forEach((node, index) => {
                const level = batch[index];
                this.nodes.set(level.id, node);
                this.scene.add(node.group);

                // Initialize instance matrix
                const idx = this.instanceIdMap.get(level.id);
                const matrix = new THREE.Matrix4();
                matrix.compose(
                    node.group.position,
                    node.group.quaternion,
                    node.group.scale,
                );
                this.glassInstancedMesh.setMatrixAt(idx, matrix);
                this._setGlassCentre(idx, node.group.position);

                // The glass rim's chapter light and the selection ring's accent (static).
                const look = getOdysseyNodeChapterLook(level.chapter || 1);
                const shellColor = node.group.userData.chapterColor || new THREE.Color(look.glow);
                const accentColor = new THREE.Color(look.accent);
                glassColorAttr.setXYZ(idx, shellColor.r, shellColor.g, shellColor.b);
                glassAccentAttr.setXYZ(idx, accentColor.r, accentColor.g, accentColor.b);
            });

            if (yieldFn) {
                // eslint-disable-next-line no-await-in-loop
                await yieldFn();
            }
        }

        this.glassInstancedMesh.instanceMatrix.needsUpdate = true;
        this._flagGlassCentres();
        this.glassInstancedMesh.geometry.getAttribute('aNodeColor').needsUpdate = true;
        this.glassInstancedMesh.geometry.getAttribute('aNodeAccentColor').needsUpdate = true;
        this.starInstancedMesh.instanceMatrix.needsUpdate = true;
        if (this.rivalMarkerMesh) this.rivalMarkerMesh.instanceMatrix.needsUpdate = true;
        if (this.bossMarkerMesh) this.bossMarkerMesh.instanceMatrix.needsUpdate = true;
        // Marker glyph tint = the node's chapter light.
        this.nodes.forEach((node) => {
            const idx = this.instanceIdMap.get(node.config.id);
            const tint = node.group.userData.chapterColor;
            if (Number.isInteger(idx) && tint) {
                this.rivalMarkerMesh?.setColorAt(idx, this._scratchGlyphColor.copy(tint).multiplyScalar(1.05));
                this.bossMarkerMesh?.setColorAt(idx, this._scratchGlyphColor.copy(tint).multiplyScalar(1.05));
            }
        });
        if (this.rivalMarkerMesh?.instanceColor) this.rivalMarkerMesh.instanceColor.needsUpdate = true;
        if (this.bossMarkerMesh?.instanceColor) this.bossMarkerMesh.instanceColor.needsUpdate = true;

        console.log('[LevelNodes] Created', this.nodes.size, 'level nodes in batches with instancing');
    }

    _setupInstancedMeshes() {
        const count = this.instanceCount;

        // 1. The glass marbles (InstancedMesh, TSL NodeMaterial with per-instance state). The
        // raycast picks against these; aNodeColor / aNodeAccentColor are set in createNodes.
        const glass = createGlassShellTSL(this.uTime, { roundOnScreen: true });
        this.glassInstancedMesh = new THREE.InstancedMesh(this.sharedGlassGeo, glass.material, count);
        this.glassInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        // Same stale-cached-bounding-sphere hazard as the star/window meshes below: three
        // computes an InstancedMesh's bounding sphere ONCE, lazily, from whatever matrices exist
        // at its first render. Rendered before createNodes() placed the instances (any frame
        // during the async node build), the sphere is cached around the origin and every shell
        // is culled for the rest of the session. The orbs hug the camera path; culling bought
        // nothing. Raycasting reads the same cached sphere, so raycast() refreshes it first.
        this.glassInstancedMesh.frustumCulled = false;
        const glassGeo = this.glassInstancedMesh.geometry;
        glassGeo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
        glassGeo.setAttribute('aNodeColor', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
        glassGeo.setAttribute('aNodeAccentColor', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
        // Each shell's centre (world), for its squeeze to a round outline (odyssey-orb-round.tsl.js).
        glassGeo.setAttribute('aCentre', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
        this.scene.add(this.glassInstancedMesh);

        // 2. The halos: instanced camera-facing quads (a smooth corona — the icosahedron shell
        // they replace showed its facets). aHalo.w = 0 hides one. Additive, after the glass.
        const halo = createOrbHaloTSL(this.uTime, this.uBeatPulse, this.uApproach);
        this.haloMesh = new THREE.Mesh(makeQuadInstancedGeometry(count, {
            aHalo: { array: new Float32Array(count * 4), itemSize: 4 },
            aColor: { array: new Float32Array(count * 3), itemSize: 3 },
            aState: { array: new Float32Array(count * 4), itemSize: 4 },
        }), halo.material);
        this.haloMesh.frustumCulled = false; // repositioned every frame, see the glass above
        this.haloMesh.renderOrder = 1;
        this.scene.add(this.haloMesh);

        // 3. Star Instanced Mesh (Plane Mesh) - 3 stars per level, vector-drawn (aStar: earned
        // or a slot still to earn). Placed in front of the orb (so its window can't hide them)
        // with a high renderOrder, depthTest kept on (so a far level's stars can't bleed over a
        // nearer orb — that bleed was making stars look like they sat on unfinished levels).
        // ORB_STAR_QUAD wide (star widths): room for the glow to fade out inside the quad.
        const starGeo = new THREE.PlaneGeometry(ORB_STAR_QUAD, ORB_STAR_QUAD);
        // position + uv + instanceMatrix (4) + aStar: well inside the 8-vertex-buffer limit.
        starGeo.deleteAttribute('normal');
        starGeo.setAttribute('aStar', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 1));
        this.starInstancedMesh = new THREE.InstancedMesh(starGeo, createOrbStarsTSL().material, count * 3);
        this.starInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.starInstancedMesh.renderOrder = 10; // Paint after the orb shells/halo
        // Disable whole-mesh frustum culling: this InstancedMesh is repositioned in world space
        // every frame (only the ~proximity window gets real matrices; the rest stay scale-0), but
        // three.js computes its bounding sphere LAZILY from the matrices present at first render —
        // which are confined to the path start — and caches it forever. Once the camera climbed
        // past the start, that stale start-region sphere left the frustum and the ENTIRE mesh was
        // culled, so every later orb's star rating vanished. Per-instance scale-0 already hides
        // off-window stars, so this only stops the bogus whole-mesh cull.
        this.starInstancedMesh.frustumCulled = false;
        // A completed orb shows its unearned slots too, so 1 star of 3 reads differently from
        // 3 of 3 (audit 2026-10-18: a completed orb drew only the stars it had earned).
        this._starSlotState = new Int8Array(count * 3);
        this.scene.add(this.starInstancedMesh);

        // 4. Rival and boss markers (Plane Mesh each) — in front of the orb, painted after the
        // shells, depth-tested, one pass, never culled whole.
        const createMarkerMesh = (texture) => {
            const geometry = new THREE.PlaneGeometry(0.9, 0.9);
            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                opacity: 0.92,
                alphaTest: 0.1,
                depthWrite: false,
                side: THREE.DoubleSide,
                // FLAT SURFACE, ONE PASS (plan item: forceSinglePass audit, 2026-08-22).
                // `transparent + DoubleSide` makes three draw the object TWICE — BackSide then
                // FrontSide (Renderer.js renderObject / _renderTransparents) — which exists so a
                // CLOSED transparent shell sorts against itself. A plane with depthWrite off only
                // re-shades the same fragments: double the fill and, because the passes differ
                // only in `material.side`, a SECOND pipeline per material. Precedent:
                // odyssey-planet-aurora.js.
                forceSinglePass: true,
            });
            const mesh = new THREE.InstancedMesh(geometry, material, count);
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.renderOrder = 10;
            mesh.frustumCulled = false;
            // instanceColor must exist BEFORE warm-up (it changes the pipeline): seed it white
            // here, tint per chapter in createNodes.
            for (let i = 0; i < count; i += 1) mesh.setColorAt(i, this._fallbackColor);
            this.scene.add(mesh);
            return mesh;
        };
        this.rivalMarkerMesh = createMarkerMesh(this.sharedMarkerTextures.rivalTexture);
        this.bossMarkerMesh = createMarkerMesh(this.sharedMarkerTextures.bossTexture);
    }

    /**
     * Create a single level node
     * @param {Object} levelConfig
     * @returns {Object}
     */
    async createNode(levelConfig) {
        return this.createGlassNode(levelConfig);
    }

    async createGlassNode(levelConfig) {
        const group = new THREE.Group();
        group.userData.levelId = levelConfig.id;
        group.userData.locked = true;
        group.userData.completed = false;
        group.userData.stars = 0;
        group.userData.marker = resolveOdysseyNodeMarker(levelConfig);
        const chapter = levelConfig.chapter || 1;
        const chapterColor = this.getChapterColor(chapter);
        const baseScale = CHAPTER_NODE_BASE_SCALE[chapter] ?? 1.0;
        group.userData.baseScale = baseScale;
        group.scale.setScalar(baseScale);

        // Position on path
        const pathPosition = levelConfig.pathPosition || (levelConfig.id - 1) / 55;
        const point = this._getPathPoint(pathPosition);
        group.position.copy(point);

        // Cache the base position for per-frame floating animation (avoids getPointAt per frame)
        this.cachedBasePositions.set(levelConfig.id, group.position.clone());

        // 1. Inner "Theme" Sphere (Solid textured sphere inside)
        let innerMesh = null;
        let innerMat = null;
        if (this.coreInstanced) {
            // LEVER 1: the shared inner-core InstancedMesh draws this core. Store its atlas
            // layer so update() can write the per-instance aCore attribute; no per-node mesh
            // or material (that is the 55→1 pipeline/draw collapse). -1 = no icon → magma.
            group.userData.coreLayer = this.levelLayer.get(levelConfig.id) ?? -1;
        } else {
            const themeId = levelConfig.iconThemeId
                || levelConfig.theme?.pathIcon
                || levelConfig.theme?.primary;
            const themeTex = await this.getOrLoadThemeTexture(themeId);

            // Inner sphere acts as the solid core, hiding the path line that passes through
            innerMat = this.createFluidInnerMaterial(themeTex, chapterColor, levelConfig.id);
            innerMesh = new THREE.Mesh(this.sharedInnerGeo, innerMat);
            // Same convention as the window/star meshes (frustumCulled = false): this
            // mesh rides a group whose position BOBS every frame, so default frustum culling
            // flips its draw on/off at the frustum edge — the 92<->93 draw flicker that voids
            // the gpu-split harness's content-matched pairs. The orbs hug the camera path, so
            // culling them bought nothing.
            innerMesh.frustumCulled = false;
            // Suspend a smaller themed core inside the clear glass shell (snow-globe read).
            innerMesh.scale.setScalar(INNER_CORE_DISPLAY_SCALE);
            group.add(innerMesh);
        }

        // 2. Outer Glass Sphere (Moved to InstancedMesh)
        // The interactive shell is now handled by the shared instanced mesh.

        // 3. Internal Particles (Moved to Instanced System)
        // We no longer add particles to individual groups

        // Standard UI Elements (Moved to Instanced System)
        // We no longer create individual lock/star groups

        // Store chapter color for instanced glow
        group.userData.chapterColor = chapterColor;

        return {
            group,
            coreMesh: innerMesh,
            coreMaterial: innerMat,
            config: levelConfig,
            pathPosition,
            isGlassNode: true,
            innerMesh,
        };
    }

    async getOrLoadThemeTexture(themeId) {
        const iconUrl = await resolveThemeIconAssetUrl(themeId, THEME_ICON_LOOKUP);
        if (!iconUrl) {
            return null;
        }

        if (this.themeTextureCache.has(iconUrl)) {
            return this.themeTextureCache.get(iconUrl);
        }

        if (this.themeTextureLoads.has(iconUrl)) {
            return this.themeTextureLoads.get(iconUrl);
        }

        const loadPromise = new Promise((resolve) => {
            this.textureLoader.load(
                iconUrl,
                (texture) => {
                    texture.colorSpace = THREE.SRGBColorSpace;
                    this.themeTextureCache.set(iconUrl, texture);
                    this.themeTextureLoads.delete(iconUrl);
                    resolve(texture);
                },
                undefined,
                (error) => {
                    console.warn(
                        `[LevelNodes] Failed to load theme icon texture for "${themeId || 'unknown'}":`,
                        error,
                    );
                    this.themeTextureLoads.delete(iconUrl);
                    resolve(null);
                },
            );
        });

        this.themeTextureLoads.set(iconUrl, loadPromise);
        return loadPromise;
    }

    createFluidInnerMaterial(themeTex, chapterColor, levelId) {
        // Ported to the validated createFluidInnerTSL builder (TSL NodeMaterial for
        // WebGPU). When themeTex is null the builder uses the procedural fallback colour
        // unconditionally (matches the old uUseTexture=0 path). The builder's `uniforms`
        // object is attached as material.uniforms so setNodeState/setNodeHovered/
        // setNodeSelected/update keep reading node.coreMaterial.uniforms.<x>.value.
        const { material, uniforms } = createFluidInnerTSL(
            themeTex || null,
            chapterColor,
            levelId,
            this.uTime,
        );
        material.uniforms = uniforms;
        return material;
    }

    /**
     * LEVER 1 — build the shared theme-icon DataArrayTexture (one layer per DISTINCT resolved
     * icon url; layer 0 reserved). Distinct themeIds dedup onto layers (mirrors
     * themeTextureCache keyed by iconUrl). All layers are forced to coreAtlasSize² by
     * redrawing each icon through a canvas (DataArrayTexture requires uniform layer dims).
     * Icons decode async + back-fill into their layer; until then a window shows dark glass.
     * A level with no icon (aCore.x = -1) keeps the procedural magma core.
     */
    async _buildCoreArrayTexture(levelData) {
        const SZ = this.coreAtlasSize;
        this.iconUrlToLayer = new Map();
        this.levelLayer = new Map();
        const urlByLevel = new Map();
        await Promise.all(levelData.map(async (level) => {
            const themeId = level.iconThemeId || level.theme?.pathIcon || level.theme?.primary;
            const iconUrl = await resolveThemeIconAssetUrl(themeId, THEME_ICON_LOOKUP);
            if (iconUrl) urlByLevel.set(level.id, iconUrl);
        }));
        let nextLayer = 1; // layer 0 reserved
        urlByLevel.forEach((url, levelId) => {
            if (!this.iconUrlToLayer.has(url)) {
                this.iconUrlToLayer.set(url, nextLayer);
                nextLayer += 1;
            }
            this.levelLayer.set(levelId, this.iconUrlToLayer.get(url));
        });
        levelData.forEach((level) => {
            if (!this.levelLayer.has(level.id)) this.levelLayer.set(level.id, -1);
        });
        const LAYERS = Math.max(this.iconUrlToLayer.size + 1, 1);
        const data = new Uint8Array(SZ * SZ * 4 * LAYERS);
        // Dark glass until an icon lands (RGBA 22,24,32,255: little-endian words). It was white,
        // which flashed every window at boot once the icon was no longer re-graded to the chapter.
        new Uint32Array(data.buffer).fill(0xff201816);
        this.coreArrayTexture = new THREE.DataArrayTexture(data, SZ, SZ, LAYERS);
        this.coreArrayTexture.colorSpace = THREE.SRGBColorSpace;
        this.coreArrayTexture.minFilter = THREE.LinearFilter;
        this.coreArrayTexture.magFilter = THREE.LinearFilter;
        this.coreArrayTexture.generateMipmaps = false;
        this.coreArrayTexture.needsUpdate = true;
        // Async back-fill: decode each distinct icon and blit it into its layer.
        //
        // Item 2.4 (2026-08-21): this used to be a TextureLoader per icon, each with its own
        // 256² canvas, a synchronous decode inside drawImage, and `needsUpdate = true` — which
        // re-uploads the WHOLE array (SZ²·4·layers ≈ 4.5 MB, once per icon ≈ 70 MB) to land one
        // layer. Now: ONE canvas is reused for every icon, and `addLayerUpdate(layer)` makes the
        // backend write just that layer (WebGPUTextureUtils.js:621-629, which clears the set
        // after the upload).
        //
        // 2026-12-11: `img.decode()` did not keep the decode off the main thread after all. The
        // draw into the canvas decoded each file again, synchronously (2.7 ms an icon, 160 ms
        // for the 63, inside the map's start). decodeThemeIcon() hands the draw decoded pixels.
        this._backfillCoreAtlas(SZ);
    }

    /**
     * Decode each distinct icon and blit it into its atlas layer, off the boot path.
     * @param {number} SZ atlas layer size in px
     * @private
     */
    _backfillCoreAtlas(SZ) {
        if (typeof document === 'undefined' || this.iconUrlToLayer.size === 0) return;
        // 2026-12-12: a worker draws and reads the icons (theme-icon-atlas-fill.js): the same
        // canvas calls, the same bytes, off the page's thread, which has no idle time to give
        // during the first compiles. The page's own way, below, stays for what the worker does
        // not deliver.
        const onPage = this._coreAtlasPageBlit(SZ);
        this._coreAtlasFill?.stop();
        this._coreAtlasFill = fillIconAtlasOffThread(
            { icons: [...this.iconUrlToLayer], size: SZ, base: document.baseURI },
            {
                landed: (layers) => {
                    if (!this.coreArrayTexture) return; // disposed while the worker drew
                    layers.forEach(({ layer, pixels }) => {
                        this.coreArrayTexture.image.data.set(pixels, layer * SZ * SZ * 4);
                        this.coreArrayTexture.addLayerUpdate?.(layer);
                    });
                    this.coreArrayTexture.needsUpdate = true;
                    this._markUploadDirty(); // re-run update() so aCore.x flips to the real layer
                },
                refused: (urls) => urls.forEach((url) => { onPage(url, this.iconUrlToLayer.get(url)); }),
            },
        );
        if (this._coreAtlasFill) return;
        // Fire and forget: the blit swallows its own errors, so no rejection can escape.
        this.iconUrlToLayer.forEach((layer, url) => { onPage(url, layer); });
    }

    /**
     * The page's own way of making an icon into its atlas layer: one canvas for them all.
     * @param {number} SZ atlas layer size in px
     * @returns {(url: string, layer: number) => Promise<void>} never rejects
     * @private
     */
    _coreAtlasPageBlit(SZ) {
        let canvas = null;
        let ctx = null;
        return async (url, layer) => {
            let image = null;
            try {
                image = await decodeThemeIcon(url);
                if (!this.coreArrayTexture) return; // disposed while decoding
                if (!ctx) {
                    canvas = document.createElement('canvas');
                    canvas.width = SZ;
                    canvas.height = SZ;
                    ctx = canvas.getContext('2d', { willReadFrequently: true });
                }
                ctx.clearRect(0, 0, SZ, SZ);
                ctx.drawImage(image, 0, 0, SZ, SZ); // normalize any size → SZ²
                const img = ctx.getImageData(0, 0, SZ, SZ).data;
                this.coreArrayTexture.image.data.set(img, layer * SZ * SZ * 4);
                this.coreArrayTexture.addLayerUpdate?.(layer);
                this.coreArrayTexture.needsUpdate = true;
                this._markUploadDirty(); // re-run update() so aCore.x flips to the real layer
            } catch (err) {
                console.warn('[LevelNodes] core atlas blit failed for', url, err);
            } finally {
                image?.close?.(); // a bitmap holds its pixels until closed; an element has no close
            }
        };
    }

    /** LEVER 1 — the one instanced draw of every orb's world window: camera-facing quads with
     *  aWindow (centre + glass radius; w = 0 hides it, which is how every one starts) and the
     *  packed aCore. Opaque and depth-writing, so it draws with the opaque pass. */
    _setupWindowMesh() {
        const count = this.instanceCount;
        const { material } = createOrbWindowTSL(this.coreArrayTexture, this.uTime);
        this.windowMesh = new THREE.Mesh(makeQuadInstancedGeometry(count, {
            aWindow: { array: new Float32Array(count * 4), itemSize: 4 },
            aCore: { array: new Float32Array(count * 4), itemSize: 4 },
        }), material);
        this.windowMesh.frustumCulled = false;
        this.scene.add(this.windowMesh);
    }

    /** LEVER 1 — pack a THREE.Color into one float as 5-5-5 bits (exact in float32, ≤32767). */
    _packCoreFallback(color) {
        const r = Math.min(31, Math.floor((color?.r ?? 1) * 31));
        const g = Math.min(31, Math.floor((color?.g ?? 1) * 31));
        const b = Math.min(31, Math.floor((color?.b ?? 1) * 31));
        return (r * 1024) + (g * 32) + b;
    }

    createFallbackIconTexture() {
        const data = new Uint8Array([255, 255, 255, 255]);
        const texture = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
    }
    // Old sprite methods removed

    /**
     * Create a radial glow texture for sprites
     * @param {number} size - Texture size
     * @returns {THREE.CanvasTexture}
     */
    createGlowTexture(size) {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        const gradient = ctx.createRadialGradient(
            size / 2,
            size / 2,
            0,
            size / 2,
            size / 2,
            size / 2,
        );
        gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
        gradient.addColorStop(0.2, 'rgba(255, 220, 100, 0.8)');
        gradient.addColorStop(0.5, 'rgba(255, 180, 50, 0.3)');
        gradient.addColorStop(1, 'rgba(255, 150, 0, 0)');

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);

        return new THREE.CanvasTexture(canvas);
    }

    getChapterColor(chapter) {
        // The node's chapter LIGHT (halo / rim / glyph / icon grade) — see
        // ODYSSEY_NODE_CHAPTER_LOOK. Falls back to the profile's primary for unknown ids.
        const look = ODYSSEY_NODE_CHAPTER_LOOK[chapter];
        return new THREE.Color(look ? look.glow : (getChapterProfile(chapter).palette?.primary ?? 0xffffff));
    }

    /**
     * Update nodes from player progress
     * @param {Object} progressData
     */
    updateFromProgress(progressData) {
        if (!progressData?.levelProgress) return;

        this.nodes.forEach((node, levelId) => {
            const levelProgress = progressData.levelProgress[levelId];
            const isUnlocked = levelId <= (progressData.furthestLevel || 1);
            const isCompleted = levelProgress?.completed || false;
            const stars = levelProgress?.stars || 0;

            this.setNodeState(levelId, {
                locked: !isUnlocked,
                completed: isCompleted,
                stars,
            });
        });

        // P3: the "current" node = the lowest unlocked level not yet completed
        // (the one the player should play next), else the furthest unlocked.
        const furthest = progressData.furthestLevel || 1;
        let current = furthest;
        for (let id = 1; id <= furthest; id += 1) {
            if (!progressData.levelProgress[id]?.completed) {
                current = id;
                break;
            }
        }
        this.currentLevelId = current;
        this.frontierLevelId = furthest;
        this._updateHaloApproach();
        // QW11: progress changes the focal/lock/star/glow attribute set → re-upload once.
        this._markUploadDirty();
    }

    /** The incoming rail in world space. Only a new destination or curve changes it. */
    _updateHaloApproach() {
        const t = this.getCurrentPathPosition();
        const incoming = this.uApproach.value;
        // The first marble has no rail behind it.
        if (t > 0 && this.pathCurve?.getTangentAt) {
            this.pathCurve.getTangentAt(t, incoming);
            incoming.negate();
        } else {
            incoming.set(0, 0, 0);
        }
    }

    /**
     * The journey's constellation chart (chapter 8's finale draws it in the sky): every orb in path
     * order, its resting place on the path, its chapter's glow colour (linear RGB) and the player's
     * progress on it.
     * @returns {Array<{ id: number, position: { x: number, y: number, z: number },
     *   colour: number[], completed: boolean, stars: number }>}
     */
    getJourneyChart() {
        const colour = new THREE.Color();
        return [...this.nodes.entries()]
            .filter(([, node]) => Number.isFinite(node.pathPosition))
            .sort((a, b) => a[1].pathPosition - b[1].pathPosition)
            .map(([id, node]) => {
                const seat = this.cachedBasePositions.get(id) ?? node.group.position;
                colour.setHex(getOdysseyNodeChapterLook(node.config?.chapter).glow);
                return {
                    id,
                    position: { x: seat.x, y: seat.y, z: seat.z },
                    colour: [colour.r, colour.g, colour.b],
                    completed: !!node.group.userData.completed,
                    stars: node.group.userData.stars || 0,
                };
            });
    }

    /**
     * Path position (arc parameter, 0..1) of a level's node, or null if unknown.
     * @param {number} levelId
     * @returns {number|null}
     */
    getNodePathPosition(levelId) {
        const node = this.nodes.get(levelId);
        return Number.isFinite(node?.pathPosition) ? node.pathPosition : null;
    }

    /**
     * Where the ribbon's lit frontier belongs: the REAL path position of the furthest
     * unlocked node. The board used to hand the ribbon `furthestLevel / (levels + 1)`, an
     * index fraction compared against ARC LENGTH in the shader — level 36 sits at 0.754 but
     * that formula read 0.60, so the lit frontier missed its node by up to ~380 u.
     * @returns {number|null}
     */
    getFrontierPathPosition() {
        return this.getNodePathPosition(this.frontierLevelId);
    }

    /**
     * Path position of the "current" node (the next one to play) — the ribbon's spark.
     * @returns {number|null}
     */
    getCurrentPathPosition() {
        return this.getNodePathPosition(this.currentLevelId);
    }

    /**
     * Set state for a specific node
     */
    setNodeState(levelId, state) {
        const node = this.nodes.get(levelId);
        if (!node) return;

        node.group.userData.locked = state.locked;
        node.group.userData.completed = state.completed;
        node.group.userData.stars = state.stars;

        // Update core material uniforms (this is the inner fluid sphere)
        if (node.coreMaterial?.uniforms) {
            if (node.coreMaterial.uniforms.uLocked) {
                node.coreMaterial.uniforms.uLocked.value = state.locked ? 1.0 : 0.0;
            }
            if (node.coreMaterial.uniforms.uCompleted) {
                node.coreMaterial.uniforms.uCompleted.value = state.completed ? 1.0 : 0.0;
            }
        }

        // Instanced UI (Lock, Stars) states are handled in update() based on userData below
        // Note: Glass and Glow effects are handled by InstancedMesh in update()
        // which pulls state from node.group.userData updated above.
        // QW11: locked/completed/stars feed the instanced attributes → flag a re-upload.
        this._markUploadDirty();
    }

    /**
     * Set hover state for a node
     */
    setNodeHovered(levelId, hovered) {
        const node = this.nodes.get(levelId);
        if (!node) {
            this.hoveredNode = null;
            return;
        }

        const isHovered = hovered ? 1.0 : 0.0;

        // Update core material uniforms if they exist
        if (node.coreMaterial?.uniforms?.uHovered) {
            node.coreMaterial.uniforms.uHovered.value = isHovered;
        }

        // Scale up on hover
        const baseScale = node.group.userData.baseScale ?? 1.0;
        const targetScale = baseScale * (hovered ? 1.16 : 1.0);
        node.group.scale.setScalar(targetScale);

        this.hoveredNode = hovered ? levelId : null;
        // QW11: hover changes the glass/glow aState + node scale matrices → re-upload.
        this._markUploadDirty();
    }

    /**
     * The orb the camera is parked on in focus (exempt from the near-lens fade), or null.
     * @param {number|null} levelId
     */
    setFocusedLevel(levelId) {
        const id = levelId ?? null;
        if (id === this.focusedLevelId) return;
        this.focusedLevelId = id;
        this._markUploadDirty();
    }

    /**
     * The near-lens fade reads the CAMERA, not path progress, so the progress gate alone
     * left it stale: an orb the camera flew through on the way to a focus kept its near-zero
     * scale once the camera parked (L57, scale 0.024 of 1.5). True when the camera has moved
     * since the last upload and some drawn orb is, or was, inside the fade band.
     * @private
     */
    _nearFadeStale() {
        const cam = this.camera.position;
        if (cam.distanceToSquared(this._lastUploadCamPos) < 1e-6) return false;
        if (this._nearFadeLive) return true;
        for (const node of this.nodes.values()) {
            if (!node.group.visible || node.config.id === this.focusedLevelId) continue;
            const seat = this.cachedBasePositions.get(node.config.id) || node.group.position;
            // Chapter 1's quench also reads the eye (it starts when the eye passes the orb).
            const r = (node.config.chapter ?? 1) === 1 ? CHAPTER_1_QUENCH_STALE_RADIUS : NODE_NEAR_CAP.staleRadius;
            if (cam.distanceToSquared(seat) < r * r) return true;
        }
        return false;
    }

    /**
     * Set selected state for a node
     */
    setNodeSelected(levelId, selected) {
        const node = this.nodes.get(levelId);
        if (!node) {
            this.selectedNode = null;
            return;
        }

        const isSelected = selected ? 1.0 : 0.0;

        // Update core material uniforms if they exist
        if (node.coreMaterial?.uniforms?.uSelected) {
            node.coreMaterial.uniforms.uSelected.value = isSelected;
        }

        this.selectedNode = selected ? levelId : null;
        // QW11: selection changes the glass aState (w) → re-upload.
        this._markUploadDirty();
    }

    /**
     * Get position of a node
     */
    getNodePosition(levelId) {
        const node = this.nodes.get(levelId);
        return node?.group.position.clone();
    }

    updateLayout(levelData = [], pathCurve = null) {
        if (pathCurve) {
            this.pathCurve = pathCurve;
        }

        levelData.forEach((level) => {
            const node = this.nodes.get(level.id);
            if (!node) return;

            node.config = {
                ...node.config,
                pathPosition: level.pathPosition,
            };
            node.pathPosition = level.pathPosition;
            this.updateNodePathPlacement(node);
        });

        // If the path curve changed, rebuild all cached positions
        if (pathCurve) {
            this.rebuildPositionCache();
        }
        this._updateHaloApproach();
        // QW11: layout moved node positions → instance matrices/particles need re-upload.
        this._markUploadDirty();
    }

    /**
     * Update path placement for a single node.
     * @param {Object} node - Node object (result of createNode)
     */
    updateNodePathPlacement(node) {
        if (!node) return;

        const point = this._getPathPoint(node.pathPosition);
        node.group.position.copy(point);
        // Refresh cached base position
        this.cachedBasePositions.set(node.config.id, node.group.position.clone());
        node.group.userData.markerTangent = null;
    }

    /**
     * Get projected screen-space metrics for a node's orb.
     * Used by the portal transition so the breach opens from the actual orb radius.
     * @param {number} levelId
     * @param {THREE.Camera} camera
     * @returns {{center: {x: number, y: number}, radius: number, onScreen: boolean, worldPosition: THREE.Vector3}|null}
     */
    getNodeCinematicMetrics(levelId, camera) {
        const node = this.nodes.get(levelId);
        if (!node?.group || !camera) {
            return null;
        }

        const worldPosition = new THREE.Vector3();
        const worldRight = new THREE.Vector3();
        const worldUp = new THREE.Vector3();
        const cameraQuaternion = new THREE.Quaternion();

        node.group.getWorldPosition(worldPosition);
        camera.getWorldQuaternion(cameraQuaternion);

        const scale = Math.max(
            Math.abs(node.group.scale.x || 1),
            Math.abs(node.group.scale.y || 1),
            Math.abs(node.group.scale.z || 1),
        );
        const orbRadiusWorld = GLASS_OUTER_RADIUS * scale;

        worldRight.set(1, 0, 0).applyQuaternion(cameraQuaternion).multiplyScalar(orbRadiusWorld);
        worldUp.set(0, 1, 0).applyQuaternion(cameraQuaternion).multiplyScalar(orbRadiusWorld);

        const centerNdc = worldPosition.clone().project(camera);
        const rightNdc = worldPosition.clone().add(worldRight).project(camera);
        const upNdc = worldPosition.clone().add(worldUp).project(camera);

        const center = {
            x: (centerNdc.x + 1) * 0.5,
            y: (1 - centerNdc.y) * 0.5,
        };
        const radiusX = Math.hypot(
            ((rightNdc.x + 1) * 0.5) - center.x,
            ((1 - rightNdc.y) * 0.5) - center.y,
        );
        const radiusY = Math.hypot(
            ((upNdc.x + 1) * 0.5) - center.x,
            ((1 - upNdc.y) * 0.5) - center.y,
        );
        const radius = Math.max(radiusX, radiusY);
        const onScreen = centerNdc.z >= -1
            && centerNdc.z <= 1
            && center.x >= 0
            && center.x <= 1
            && center.y >= 0
            && center.y <= 1
            && Number.isFinite(radius)
            && radius > 0;

        return {
            center,
            radius: Number.isFinite(radius) ? radius : 0,
            onScreen,
            worldPosition,
        };
    }

    /**
     * Raycast to find hovered node
     * @returns {number|null} Level ID or null
     */
    /**
     * Raycast against level nodes
     * @param {THREE.Raycaster} raycaster
     * @returns {number|null} Level ID or null
     */
    raycast(raycaster) {
        if (!this.glassInstancedMesh) return null;

        // three caches an InstancedMesh's bounding sphere at its first raycast and tests every
        // later ray against it. Orbs outside the shown window are parked far below the map
        // and move in as the camera travels, so a sphere cached in chapter 1 missed every orb
        // from chapter 5 on. Sixty instances: refreshing it per pointer move costs nothing.
        this.glassInstancedMesh.computeBoundingSphere();
        const intersects = raycaster.intersectObject(this.glassInstancedMesh);
        if (intersects.length > 0) {
            const [{ instanceId }] = intersects;
            const levelId = this.nodeIds[instanceId];
            const node = this.nodes.get(levelId);

            // Locked orbs answer too: hovering and selecting one opens its read-only panel
            // (what it asks, what unlocks it); only Play stays closed.
            if (node) {
                return levelId;
            }
        }
        return null;
    }

    /**
     * Update animation
     * @param {number} deltaTime
     * @param {number} [beatPulse] - director beat pulse (AAA focal hierarchy)
     */
    update(deltaTime, beatPulse = 0) {
        this.time += deltaTime;
        this.frameCount += 1;
        this._beatPulse = beatPulse;

        if (!this.glassInstancedMesh
            || !this.haloMesh
            || !this.camera
            || !this.starInstancedMesh) {
            return;
        }

        // Tick the shared TSL node uniforms (one source feeds glass/halo/window).
        // These ALWAYS tick (even when the buffers are clean) so the in-shader glints /
        // breathing / focal beat-pulse keep animating between settled frames.
        this.uTime.value = this.time;
        this.uBeatPulse.value = this.focalHierarchy ? beatPulse : 0;

        // QW11: detect camera/progress movement (also covers visibility flips, which are
        // derived from |pathPosition - cameraProgress|). Combined with the interaction
        // dirty flag, this decides whether the per-node CPU loop + GPU buffer re-upload
        // runs this frame. When nothing changed we early-out and let the shaders animate.
        // An entry pulse re-runs the full pass for its few hundred ms (scale, window, halo).
        if (this._pulse) {
            this._uploadDirty = true;
            if (performance.now() - this._pulse.startedAt >= this._pulse.durationMs) this._pulse = null;
        }
        // Stars landing on an orb just finished re-place its billboards for the second it takes.
        if (this._starLanding) {
            this._uploadDirty = true;
            if (performance.now() - this._starLanding.startedAt >= starLandingTotalMs()) this._starLanding = null;
        }
        const progressMoved = !(Math.abs(this.cameraProgress - this._lastUploadProgress)
            <= UPDATE_PROGRESS_EPSILON); // NaN-safe: first frame forces a flush.
        const needsUpload = this._uploadDirty || progressMoved || this._nearFadeStale();
        if (!needsUpload) {
            // The buffers are settled, but the drawn orbs still bob (a cheap pass over just
            // them), and the star/marker billboards follow them and the camera.
            this._bobDrawnNodes();
            this._updateIndicatorBillboards(true);
            return;
        }
        this._uploadDirty = false;
        this._lastUploadProgress = this.cameraProgress;
        this._lastUploadCamPos.copy(this.camera.position);
        let nearFadeLive = false;

        const glassStateAttr = this.glassInstancedMesh.geometry.getAttribute('aState');
        const haloAttr = this.haloMesh.geometry.getAttribute('aHalo');
        const haloColorAttr = this.haloMesh.geometry.getAttribute('aColor');
        const haloStateAttr = this.haloMesh.geometry.getAttribute('aState');
        // LEVER 1: the world windows (null when the lever is OFF).
        const windowAttr = this.windowMesh ? this.windowMesh.geometry.getAttribute('aWindow') : null;
        const aCoreAttr = this.windowMesh ? this.windowMesh.geometry.getAttribute('aCore') : null;

        // Reused scratch (hoisted to the instance) — no per-node allocation below.
        const matrix = this._scratchMatrix;

        this.nodes.forEach((node) => {
            const levelId = node.config.id;
            const idx = this.instanceIdMap.get(levelId);
            const distance = Math.abs(node.pathPosition - this.cameraProgress);
            const chapterOneQuench = this._getChapterOneNodeQuench(node);
            // Past the rail's horizon (it vanishes into the black hole through chapter 6).
            const horizonWeight = odysseyPathHorizonWeight(node.pathPosition, this.pathHorizon);

            // Strict visibility culling
            const isVisible = distance < (UPDATE_PROXIMITY_THRESHOLD * 1.5)
                && chapterOneQuench < 0.98
                && horizonWeight > 0.01
                // Honour the A/B latch: setAllVisible(false) must stay false, or this
                // per-frame write re-shows the group between the profiler's ~4 Hz ticks
                // and the measurement silently averages hidden and shown frames.
                && !this._forcedHidden;
            node.group.visible = isVisible;

            if (!isVisible) {
                // The glass parks below the map (out of the raycast too); the halo and the
                // window collapse to nothing (radius 0); stars and markers scale to 0.
                this.glassInstancedMesh.setMatrixAt(idx, HIDDEN_INSTANCE_MATRIX);
                haloAttr.setW(idx, 0);
                windowAttr?.setW(idx, 0);
                matrix.makeScale(0, 0, 0);
                for (let s = 0; s < 3; s++) this.starInstancedMesh.setMatrixAt(idx * 3 + s, matrix);
                // The duel/boss markers too: the billboard pass skips hidden orbs, so a culled
                // orb's marker otherwise stayed on screen at its last place.
                this.rivalMarkerMesh?.setMatrixAt(idx, matrix);
                this.bossMarkerMesh?.setMatrixAt(idx, matrix);
                return;
            }

            const isNear = distance < UPDATE_PROXIMITY_THRESHOLD;

            // Floating animation: bob on X, Y, Z slowly and organically around base position
            const basePos = this.cachedBasePositions.get(levelId);
            this._applyBob(node, basePos);
            const baseScale = node.group.userData.baseScale ?? 1.0;
            const hoverScale = this.hoveredNode === levelId ? 1.16 : 1.0;
            const quenchScale = THREE.MathUtils.lerp(1.0, CHAPTER_1_NODE_MIN_SCALE, chapterOneQuench);
            // Nothing fills the lens: the eye flies at (or through) each orb it leaves, so an
            // orb's apparent size is capped (NODE_NEAR_CAP) rather than faded away. Not the orb
            // the camera is focused on: the close-up is the size the cap is set to.
            const nearScale = this.camera && levelId !== this.focusedLevelId
                ? nodeNearCapScale(
                    this.camera.position.distanceTo(basePos || node.group.position),
                    GLASS_GLOW_RADIUS * baseScale,
                )
                : 1;
            if (nearScale < 1) nearFadeLive = true;
            const pulseScale = this._pulseScale(levelId);
            node.group.scale.setScalar(
                baseScale * hoverScale * quenchScale * nearScale * horizonWeight * pulseScale,
            );
            if (node.innerMesh) {
                node.innerMesh.visible = chapterOneQuench < 0.92;
            }

            // Sync instance matrices
            matrix.compose(node.group.position, node.group.quaternion, node.group.scale);
            this.glassInstancedMesh.setMatrixAt(idx, matrix);
            this._setGlassCentre(idx, node.group.position);

            // Star/marker PLACEMENT runs every frame in _updateIndicatorBillboards() (camera-
            // relative) so it tracks free-look / idle camera moves where path progress — and
            // thus this gated block — is frozen. Here we only read the state the glass, halo
            // and window attributes depend on; invisible nodes were zeroed above.
            const isLocked = node.group.userData.locked;
            const isCompleted = node.group.userData.completed;
            const isCurrent = (this.focalHierarchy && levelId === this.currentLevelId && !isLocked) ? 1.0 : 0.0;
            const isHovered = (this.hoveredNode === levelId) ? 1.0 : 0.0;
            const isSelected = (this.selectedNode === levelId) ? 1.0 : 0.0;
            const { position } = node.group;
            const glassRadius = GLASS_OUTER_RADIUS * node.group.scale.x;

            // Glass aState = (locked, completed, hovered + 2*current, selected).
            glassStateAttr.setXYZW(
                idx,
                isLocked ? 1.0 : 0.0,
                isCompleted ? 1.0 : 0.0,
                isHovered + (isCurrent * 2),
                isSelected,
            );

            // LEVER 1: the world window, at the orb's centre with its glass radius (0 = hidden,
            // as the legacy core sphere was once chapterOneQuench reached 0.92), and the packed
            // aCore: layer+0.5 / -1, seed, the locked|completed|hovered|selected|current bits and
            // the 5-5-5 chapter light. setNode*/hover/select mark dirty so this reflushes.
            if (windowAttr && aCoreAttr) {
                windowAttr.setXYZW(idx, position.x, position.y, position.z, chapterOneQuench < 0.92 ? glassRadius : 0);
                const layer = node.group.userData.coreLayer ?? -1;
                const layerEnc = layer >= 0 ? (layer + 0.5) : -1.0;
                const coreSeed = ((levelId || 1) * 0.61803398875) % 1000;
                const stateBits = (isLocked ? 1 : 0) + (isCompleted ? 2 : 0)
                    + (isHovered > 0.5 ? 4 : 0) + (isSelected > 0.5 ? 8 : 0) + (isCurrent > 0.5 ? 16 : 0);
                const packedFb = this._packCoreFallback(node.group.userData.chapterColor);
                aCoreAttr.setXYZW(idx, layerEnc, coreSeed, stateBits, packedFb);
            }

            // The halo: none round a locked orb (and no quad to fill for it).
            haloAttr.setXYZW(idx, position.x, position.y, position.z, isLocked ? 0 : glassRadius);
            // QW11: reuse a shared fallback Color instead of allocating one per node.
            const color = node.group.userData.chapterColor || this._fallbackColor;
            haloColorAttr.setXYZ(idx, color.r, color.g, color.b);
            haloStateAttr.setXYZW(
                idx,
                isLocked ? 1.0 : 0.0,
                isHovered + (isSelected * 2),
                // The excess above 1 is the swell at the arrival of the light.
                isCurrent * (pulseScale > 1 ? 1 + (pulseScale - 1) * this._pulse.light : 1),
                isCompleted ? 1.0 : 0.0,
            );

            if (isNear) {
                if (node.coreMaterial?.uniforms?.uTime) {
                    node.coreMaterial.uniforms.uTime.value = this.time;
                }
            }
        });
        this._nearFadeLive = nearFadeLive;

        // QW11: this whole re-upload block is reached only when needsUpload was true
        // (camera moved / visibility / hover / select / state / layout changed). When the
        // board is settled we early-out above, so the instanced-buffer GPU re-upload no
        // longer happens every frame.
        this.glassInstancedMesh.instanceMatrix.needsUpdate = true;
        this._flagGlassCentres();
        this.starInstancedMesh.instanceMatrix.needsUpdate = true;
        if (this.rivalMarkerMesh) this.rivalMarkerMesh.instanceMatrix.needsUpdate = true;
        if (this.bossMarkerMesh) this.bossMarkerMesh.instanceMatrix.needsUpdate = true;
        if (windowAttr && aCoreAttr) {
            windowAttr.needsUpdate = true;
            aCoreAttr.needsUpdate = true;
        }
        glassStateAttr.needsUpdate = true;
        haloAttr.needsUpdate = true;
        haloColorAttr.needsUpdate = true;
        haloStateAttr.needsUpdate = true;

        // Re-place the star/marker billboards against the current camera. Forced because the
        // gated block just moved node positions (float Y) / state this frame.
        this._updateIndicatorBillboards(true);
    }

    /**
     * The swell of an orb the player has just chosen to enter, before the gate gathers on it:
     * up quickly, down slowly, to 1.16 of its size, over `durationMs`. (OdysseyMode scaled the
     * node's group itself, which this manager rewrites, and a glow mesh that no longer exists:
     * the pulse never showed. Audit 2026-10-23.)
     * @param {number} levelId
     * @param {number} [durationMs]
     * @param {number} [amount] how much it swells (0.16: the entry's; an orb waking ahead of
     *   the ride swells less)
     */
    pulseNode(levelId, durationMs = 620, amount = 0.16) {
        if (!this.nodes.has(levelId) || !(durationMs > 0)) return;
        this._pulse = {
            levelId, startedAt: performance.now(), durationMs, amount, light: flashScale(),
        };
        this._markUploadDirty();
    }

    /** @private this frame's pulse factor for an orb (1 when it is not pulsing) */
    _pulseScale(levelId) {
        const pulse = this._pulse;
        if (!pulse || pulse.levelId !== levelId) return 1;
        const t = THREE.MathUtils.clamp((performance.now() - pulse.startedAt) / pulse.durationMs, 0, 1);
        const smooth = (x) => x * x * (3 - (2 * x));
        const swell = t < 0.3 ? smooth(t / 0.3) : 1 - smooth((t - 0.3) / 0.7);
        return 1 + (swell * (pulse.amount ?? 0.16));
    }

    /**
     * The stars of an orb just finished land on it: each drops onto its seat over the orb's
     * crown and settles, one after the other (odyssey-flow-answers.js STAR_LANDING). The orb
     * must already be marked completed (updateFromProgress); it is a second of motion, no state.
     * @param {number} levelId
     */
    landStars(levelId) {
        if (!this.nodes.has(levelId)) return;
        this._starLanding = { levelId, startedAt: performance.now(), light: flashScale() };
        this._markUploadDirty();
    }

    /** The orb's slow float round its seat (X, Y, Z on their own rates and phases). @private */
    _applyBob(node, basePos) {
        if (!basePos) return;
        const levelId = node.config.id;
        node.group.position.set(
            basePos.x + (Math.sin(this.time * 0.8 + levelId * 1.5) * 0.12),
            basePos.y + (Math.sin(this.time * 1.2 + levelId * 2.2) * 0.12),
            basePos.z + (Math.cos(this.time * 0.9 + levelId * 0.7) * 0.12),
        );
    }

    /**
     * The bob on frames the buffers are otherwise settled: only the drawn orbs' glass matrices
     * and window/halo centres move. Written only on dirty frames, the bob stepped at ~10 Hz
     * while the camera drifted (progress crosses its epsilon every 8-14 frames) and froze while
     * it was parked (audit 2026-10-23). The dirty pass gating once saved re-uploading a 5,760
     * instance sparkle buffer each frame; these few matrices and vec4s cost next to nothing.
     * @private
     */
    /**
     * A shell's centre (world) for its squeeze to a round outline (ROUND ON SCREEN,
     * odyssey-orb-round.tsl.js); written with its instance matrix.
     * @private
     */
    _setGlassCentre(idx, position) {
        this.glassInstancedMesh?.geometry.getAttribute('aCentre')?.setXYZ(idx, position.x, position.y, position.z);
    }

    /** @private */
    _flagGlassCentres() {
        const centres = this.glassInstancedMesh?.geometry.getAttribute('aCentre');
        if (centres) centres.needsUpdate = true;
    }

    _bobDrawnNodes() {
        const windowAttr = this.windowMesh?.geometry.getAttribute('aWindow') || null;
        const haloAttr = this.haloMesh?.geometry.getAttribute('aHalo') || null;
        const matrix = this._scratchMatrix;
        let moved = false;
        this.nodes.forEach((node) => {
            if (!node.group.visible) return;
            const idx = this.instanceIdMap.get(node.config.id);
            this._applyBob(node, this.cachedBasePositions.get(node.config.id));
            const { position } = node.group;
            matrix.compose(position, node.group.quaternion, node.group.scale);
            this.glassInstancedMesh.setMatrixAt(idx, matrix);
            this._setGlassCentre(idx, position);
            windowAttr?.setXYZ(idx, position.x, position.y, position.z);
            haloAttr?.setXYZ(idx, position.x, position.y, position.z);
            moved = true;
        });
        if (!moved) return;
        this.glassInstancedMesh.instanceMatrix.needsUpdate = true;
        this._flagGlassCentres();
        if (windowAttr) windowAttr.needsUpdate = true;
        if (haloAttr) haloAttr.needsUpdate = true;
    }

    /**
     * The world windows the rail passes behind (OdysseyPathRenderer.setOrbOccluders): the
     * nearest ones drawn to the eye, packed (x, y, z, glass radius) in world units, nearest
     * first, read from the window buffer so they are exactly what is on screen. Empty without
     * windows (the legacy core sphere is smaller than the glass; the rail stays in front of it).
     * @returns {Float32Array} ODYSSEY_PATH_ORB_OCCLUDERS * 4 numbers (reused)
     */
    getWindowOccluders() {
        const K = ODYSSEY_PATH_ORB_OCCLUDERS;
        if (!this._occluders) {
            this._occluders = new Float32Array(K * 4);
            this._occluderDistance = new Float32Array(K);
        }
        const out = this._occluders;
        const distance = this._occluderDistance;
        out.fill(0);
        distance.fill(Infinity);
        const windowAttr = this.windowMesh?.geometry.getAttribute('aWindow');
        if (!windowAttr || !this.camera || this._forcedHidden) return out;
        const eye = this.camera.position;
        const w = windowAttr.array;
        for (let i = 0; i < windowAttr.count; i += 1) {
            if (w[(i * 4) + 3] > 0) {
                const dx = w[i * 4] - eye.x;
                const dy = w[(i * 4) + 1] - eye.y;
                const dz = w[(i * 4) + 2] - eye.z;
                const d = (dx * dx) + (dy * dy) + (dz * dz);
                // Insert into the K nearest, kept sorted.
                let k = K - 1;
                if (d < distance[k]) {
                    while (k > 0 && distance[k - 1] > d) {
                        distance[k] = distance[k - 1];
                        out.copyWithin(k * 4, (k - 1) * 4, k * 4);
                        k -= 1;
                    }
                    distance[k] = d;
                    out.set(w.subarray(i * 4, (i * 4) + 4), k * 4);
                }
            }
        }
        return out;
    }

    /**
     * Place the star / marker billboards in screen space against the CURRENT camera so they
     * always sit round the orb, face the camera, and sit slightly toward it (near hemisphere),
     * in front of the orb's opaque world window at any viewing angle.
     *
     * Runs every frame — decoupled from the gated glass/halo/window re-upload in update() —
     * because the camera can rotate without path progress changing (free-look / idle sway), and
     * the indicators must keep tracking it. Only visible nodes are written here; invisible nodes
     * are scaled to 0 by the gated update() loop and skipped.
     * @param {boolean} forcePlace - re-place even when the camera matrix is unchanged (the gated
     *   block just moved node positions / state this frame).
     */
    _updateIndicatorBillboards(forcePlace = false) {
        if (!this.starInstancedMesh || !this.camera) {
            return;
        }

        // The follow camera's lookAt only updates its quaternion; matrixWorld is refreshed at
        // render time. Refresh it here so the camera-up basis below reflects THIS frame's angle
        // (otherwise the "upper side of the orb" offset would lag a frame behind a turning camera).
        this.camera.updateMatrixWorld();

        // Skip the re-upload when the board is fully settled (no camera movement) — preserves
        // the QW11 "no per-frame GPU churn" win. Any real camera move re-flushes immediately.
        const cameraMoved = !this.camera.matrixWorld.equals(this._lastIndicatorCamMatrix);
        if (!forcePlace && !cameraMoved) {
            return;
        }
        this._lastIndicatorCamMatrix.copy(this.camera.matrixWorld);

        const matrix = this._scratchMatrix;
        const scaleVec = this._scratchScaleVec;
        // Camera basis (world space): right = column 0, up = column 1, eye = column 3.
        const camRight = this._scratchCamRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
        const camUp = this._scratchCamUp.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
        const camPos = this._scratchCamPos.setFromMatrixColumn(this.camera.matrixWorld, 3);
        const starAttr = this.starInstancedMesh.geometry.getAttribute('aStar');
        let starsChanged = false;
        // Built once: this loop runs every frame for every drawn orb.
        const markerMeshes = this._markerMeshPairs
            || (this._markerMeshPairs = [['rival', this.rivalMarkerMesh], ['boss', this.bossMarkerMesh]]);

        this.nodes.forEach((node) => {
            // Invisible nodes are scaled to 0 by the gated update() loop; nothing to place.
            if (!node.group.visible) {
                return;
            }
            const idx = this.instanceIdMap.get(node.config.id);
            const scale = node.group.scale.x;
            const pos = node.group.position;
            const toCam = this._scratchToCam.copy(camPos).sub(pos).normalize();
            const glassRadius = GLASS_OUTER_RADIUS * scale;

            // Stars — three, arced over the marble's crown (ORB_STAR_SLOTS, in glass radii).
            const isCompleted = node.group.userData.completed;
            const stars = node.group.userData.stars || 0;
            // Landing on an orb just finished: each star's own drop and swell this frame.
            const landingMs = this._starLanding?.levelId === node.config.id
                ? performance.now() - this._starLanding.startedAt : null;
            for (let s = 0; s < 3; s += 1) {
                if (isCompleted) {
                    // Empty settings are already there when the gate opens.
                    // Only gold stars fly in. Their brief glint rides the
                    // same attribute, returning to exactly 1 at rest.
                    const landing = landingMs !== null && s < stars ? starLandingPose(landingMs, s) : null;
                    const gleam = landing ? Math.max(0, landing.scale - 1) * this._starLanding.light : 0;
                    const slotState = s < stars ? 1 : 2;
                    const slot = idx * 3 + s;
                    if (this._starSlotState && (gleam > 0 || this._starSlotState[slot] !== slotState)) {
                        this._starSlotState[slot] = gleam > 0 ? 0 : slotState;
                        starAttr?.setX(slot, slotState === 1 ? 1 + gleam : 0);
                        starsChanged = true;
                    }
                    const place = ORB_STAR_SLOTS[s];
                    matrix.copy(this.camera.matrixWorld);
                    const center = this._scratchIndicatorPos.copy(pos)
                        .addScaledVector(camRight, place.right * (1 + (landing?.lift ?? 0) * 0.38) * glassRadius)
                        .addScaledVector(camUp, (place.up + (landing?.lift ?? 0)) * glassRadius)
                        .addScaledVector(toCam, place.toward * glassRadius);
                    const perspective = projectOrbAward(center, camPos, glassRadius);
                    matrix.setPosition(center);
                    const starScale = ORB_STAR_SIZE * glassRadius * (landing?.scale ?? 1) * perspective;
                    matrix.scale(scaleVec.set(starScale, starScale, starScale));
                    this.starInstancedMesh.setMatrixAt(idx * 3 + s, matrix);
                } else {
                    this.starInstancedMesh.setMatrixAt(idx * 3 + s, matrix.makeScale(0, 0, 0));
                }
            }

            // Rival or boss marker — one billboard off the path's lower side, facing the camera.
            const { marker } = node.group.userData;
            const markerSide = marker ? this._markerScreenSide(node, camRight, camUp) : null;
            for (const [kind, mesh] of markerMeshes) {
                if (!mesh) continue;
                if (marker !== kind) {
                    mesh.setMatrixAt(idx, matrix.makeScale(0, 0, 0));
                    continue;
                }
                matrix.copy(this.camera.matrixWorld);
                matrix.setPosition(this._scratchIndicatorPos.copy(pos)
                    .addScaledVector(camRight, markerSide.x * MARKER_PLACEMENT.out * scale)
                    .addScaledVector(camUp, markerSide.y * MARKER_PLACEMENT.out * scale)
                    .addScaledVector(toCam, MARKER_PLACEMENT.toward * scale));
                const markerScale = scale * MARKER_PLACEMENT.size * this._glyphNearScale(node, camPos);
                matrix.scale(scaleVec.set(markerScale, markerScale, markerScale));
                mesh.setMatrixAt(idx, matrix);
            }
        });

        this.starInstancedMesh.instanceMatrix.needsUpdate = true;
        if (starsChanged && starAttr) starAttr.needsUpdate = true;
        if (this.rivalMarkerMesh) this.rivalMarkerMesh.instanceMatrix.needsUpdate = true;
        if (this.bossMarkerMesh) this.bossMarkerMesh.instanceMatrix.needsUpdate = true;
    }

    /**
     * The screen direction a rival/boss marker hangs in: square to the path's on-screen
     * direction at the orb, on its lower side, kept until that side climbs clearly above the
     * orb (so a swaying camera cannot flick it from one side of the ribbon to the other).
     * @returns {{x: number, y: number}} camera-right / camera-up components, unit length
     */
    _markerScreenSide(node, camRight, camUp) {
        const data = node.group.userData;
        if (!data.markerTangent) {
            const ahead = this._getPathPoint(node.pathPosition + 0.004, new THREE.Vector3());
            const behind = this._getPathPoint(node.pathPosition - 0.004, new THREE.Vector3());
            data.markerTangent = ahead.sub(behind).normalize();
        }
        const side = data.markerSideState || (data.markerSideState = { sign: 1, x: 0, y: -1 });
        const tx = data.markerTangent.dot(camRight);
        const ty = data.markerTangent.dot(camUp);
        const length = Math.hypot(tx, ty);
        if (length < 1e-3) {
            // The path runs straight at the lens: hang the marker under the orb.
            side.x = 0;
            side.y = -1;
            return side;
        }
        const perpX = -ty / length;
        const perpY = tx / length;
        if (perpY * side.sign > MARKER_SIDE_SWAP) side.sign = -side.sign;
        side.x = perpX * side.sign;
        side.y = perpY * side.sign;
        return side;
    }

    /**
     * Hide or show everything this manager draws, without disposing it.
     *
     * Wave -1 of docs/ODYSSEY_ONE_WORLD_PLAN_2026-08.md calls the level-node group "the most
     * likely 610M bottleneck and has never been measured": 55 nodes x 3 nested transparent
     * depthWrite:false shells is a fill-rate shape that a 4-ROP part hates. An A/B needs to
     * remove it from the frame WITHOUT changing anything else, so this toggles visibility
     * rather than tearing the manager down — the update path, the CPU work and the transforms
     * all keep running, and the difference measured is the rasterisation alone.
     * @param {boolean} visible
     */
    setAllVisible(visible) {
        const on = visible !== false;
        [
            this.glassInstancedMesh,
            this.haloMesh,
            this.starInstancedMesh,
            this.rivalMarkerMesh,
            this.bossMarkerMesh,
            // The instanced core WAS MISSING here (fixed 2026-08-12) and it was the one that
            // mattered most: the only OPAQUE, depth-writing part. Because
            // `odysseyCoreInstanced` defaults true, the per-node inner meshes that
            // `node.group.visible` would have hidden are never built — so the "hidden" half of
            // the A/B was still drawing it. Its successor, the world windows, is listed too.
            this.windowMesh,
        ].forEach((mesh) => { if (mesh) mesh.visible = on; });
        this.nodes.forEach((node) => { if (node?.group) node.group.visible = on; });
        // Latch it so the per-frame update() cannot re-show what the A/B just hid; update()
        // rewrites node.group.visible every dirty frame and previously only lost that race
        // ~4x/second when the throttled profiler tick re-asserted.
        this._forcedHidden = !on;
    }

    dispose() {
        this.nodes.forEach((node) => {
            if (node.coreMaterial) node.coreMaterial.dispose();
            if (node.glowMaterial) node.glowMaterial.dispose();
            if (node.innerMesh?.material) node.innerMesh.material.dispose();
            this.scene.remove(node.group);
        });

        // Dispose shared geometries
        this.sharedInnerGeo?.dispose();
        this.sharedGlassGeo?.dispose();

        // Dispose shared textures
        this.sharedMarkerTextures?.rivalTexture?.dispose();
        this.sharedMarkerTextures?.bossTexture?.dispose();
        this.sharedGlowTexture?.dispose();

        // Dispose instanced meshes
        if (this.glassInstancedMesh) {
            this.glassInstancedMesh.geometry.dispose();
            this.glassInstancedMesh.material.dispose();
            this.scene.remove(this.glassInstancedMesh);
        }
        if (this.haloMesh) {
            this.haloMesh.geometry.dispose();
            this.haloMesh.material.dispose();
            this.scene.remove(this.haloMesh);
        }
        if (this.starInstancedMesh) {
            this.starInstancedMesh.geometry.dispose();
            this.starInstancedMesh.material.dispose();
            this.scene.remove(this.starInstancedMesh);
        }
        [this.rivalMarkerMesh, this.bossMarkerMesh].forEach((mesh) => {
            if (!mesh) return;
            mesh.geometry.dispose();
            mesh.material.dispose();
            this.scene.remove(mesh);
        });

        // LEVER 1: free the world windows + the shared theme-icon array texture.
        if (this.windowMesh) {
            this.windowMesh.geometry.dispose();
            this.windowMesh.material.dispose();
            this.scene.remove(this.windowMesh);
            this.windowMesh = null;
        }
        this._coreAtlasFill?.stop();
        this._coreAtlasFill = null;
        if (this.coreArrayTexture) {
            this.coreArrayTexture.dispose();
            this.coreArrayTexture = null;
        }
        this.themeTextureCache.forEach((texture) => texture.dispose());
        this.themeTextureCache.clear();
        if (this.fallbackIconTexture) {
            this.fallbackIconTexture.dispose();
            this.fallbackIconTexture = null;
        }
        this.cachedBasePositions.clear();
        this.nodes.clear();
    }
}

export default LevelNodeManager;
