/**
 * @fileoverview OdysseyBoardController - Three.js Odyssey Board Scene
 *
 * Main controller for the Odyssey Mode level selection board.
 * Renders the 3D Odyssey path with themed level nodes.
 */

import * as THREE from 'three/webgpu';
import { OdysseyPathRenderer } from './OdysseyPathRenderer.js';
import { LevelNodeManager } from './LevelNodeManager.js';
import { PerfRing } from '../../utils/perf-ring.js';
import { createPassLabelInspector, passLabelFor } from './composition/odyssey-pass-label-inspector.js';
import { OdysseyCameraController } from './OdysseyCameraController.js';
import { ODYSSEY_WORLD_QUALITY, createOdysseyWorld } from './world/odyssey-world-renderer.js';
import { awaitWorldBake, startWorldBake } from './world/odyssey-world-bake-loader.js';
import { seedNoiseFields } from './world/odyssey-world-bake-noise.js';
import { oceanShaftUp } from './world/odyssey-ocean-scenery.js';
import { makeReliefSampler } from './world/odyssey-world-bake-data.js';
import { forestLodDistanceForTier } from './world/odyssey-forest-species.js';
import {
    ONE_WORLD_APPLY_EXPOSURE,
    ONE_WORLD_OUTPUT_SCALE,
    ONE_WORLD_OUTPUT_SATURATION,
    ONE_WORLD_SKY_RADIUS,
} from './world/odyssey-world-grade.js';
import {
    ODYSSEY_BREACH_P, ODYSSEY_MASSIFS, ODYSSEY_SEA_LEVEL, odysseyWorldHeight,
} from './world/odyssey-world-height.js';
import { reportWorldBuildFailure } from './world/world-build-failure-report.js';
import { ONE_WORLD_CHAPTERS } from './chapter-environments/registry.js';
import {
    qualityRebuildReason, readOdysseyQualityProfile, readOdysseyRenderScale,
} from './odyssey-quality-profile.js';
import { releaseDisposedRenderer, warmWebGpuDevice } from '../webgpu-device-warm.js';
import { lakeNoiseBakeEnabled, startLakeNoiseBake } from './chapter-environments/shared/odyssey-lake-noise-bake.js';
import { earthCoreKeptAnswer, startEarthCoreKeptRead } from './chapter-environments/shared/earth-core-kept-arrays.js';
import {
    ONE_WORLD_DEPARTURE_VOID,
    isWorldSoonAtProgress,
    isWorldVisibleAtProgress,
    worldClimbScale,
    worldDepartureFade,
} from './world/odyssey-world-act-gate.js';
import {
    STEAM_DECKS_BY_TIER,
    STEAM_QUENCH_APPROACH_HALF_WIDTH,
    STEAM_QUENCH_EXIT_HALF_WIDTH,
    STEAM_QUENCH_FOG_DENSITY,
    steamQuenchDensity,
    steamQuenchFogColour,
    createSteamQuench,
    setSteamVeil,
    steamQuenchSeamT,
} from './composition/odyssey-steam-quench.js';
import {
    createOrbitEarth,
    ORBIT_EARTH,
    orbitEarthAirglowElevation,
    orbitEarthAt,
    orbitEarthSunDirection,
} from './composition/odyssey-orbit-earth.js';
import { createWhalePass } from './composition/odyssey-whale-pass.js';
import { createOceanVisitors } from './composition/odyssey-ocean-visitors.js';
import { createSummitBirds } from './composition/odyssey-summit-birds.js';
import { createOdysseyFlights } from './composition/odyssey-flights.js';
import { createOdysseyEagle } from './composition/odyssey-eagle.js';
import { createOdysseyDeer } from './composition/odyssey-deer.js';
import { createOdysseyPondLife } from './composition/odyssey-pond-life.js';
import { createOdysseyIbex } from './composition/odyssey-ibex.js';
import { createOdysseyHorses, driveOdysseyHorses } from './composition/odyssey-horses.js';
import { createOdysseyAirMotes } from './composition/odyssey-air-motes.js';
import { createOdysseyMeadowLife } from './composition/odyssey-meadow-life.js';
import { createSummitSpindrift, findHeroSummit } from './composition/odyssey-summit-spindrift.js';
import { sampleColourScript } from './odyssey-colour-script.js';
import { ChapterEnvironmentManager } from './ChapterEnvironmentManager.js';
import { ODYSSEY_PATH_DATA } from './path-data.js';
import { OdysseyTslPipeline } from './odyssey-post/odyssey-tsl-pipeline.js';
import { OdysseyDirector } from './composition/OdysseyDirector.js';
import { OdysseyAudioReactor } from './composition/OdysseyAudioReactor.js';
import { OdysseyAtmosphere } from './composition/OdysseyAtmosphere.js';
import { OdysseyCorridorField } from './composition/odyssey-corridor-field.js';
import { OdysseyDebugOverlay, isOdysseyAAADebugEnabled } from './composition/odyssey-debug-overlay.js';
import { OdysseyAdaptiveQuality } from './composition/OdysseyAdaptiveQuality.js';
import {
    createFramePacer, resetFramePacer, resolveTargetFps, shouldRenderAtTargetFps,
} from '../../themes/theme-frame-pacer.js';
import { readFlag } from '../../core/flags.js';
import { warmMipmapPipelines } from '../mipmap-pipeline-warm.js';
import { ensureUniformRangeCounters } from '../three-uniform-update-ranges.js';
import { ChapterThresholdDirector, getOdysseyThresholdProfile } from './transitions/ChapterThresholdDirector.js';
import { ODYSSEY_WORLD_SUN, getChapterProfile } from './chapter-environments/shared/chapter-profile.js';
import { pickByQualityTier } from './chapter-environments/shared/odyssey-quality-tier.js';
import { applyOdysseyChapterMusic, releaseOdysseyBoardMusic } from '../../core/game-modes/odyssey-audio-policy.js';
import { setOdysseyGltfRenderer } from './chapter-environments/shared/odyssey-gltf-loader.js';
import {
    getOdysseyPathPointAt, getOdysseyRawPathPointAt, getOdysseyWorldRailPointAt, resetOdysseyPathLayout,
    getOdysseySeaCrossing, resolveRailCarry, setOdysseyPathLayout,
} from './path-utils.js';
import { createStartupTrace } from './odyssey-startup-trace.js';
import {
    buildChapterWarmSamples,
    buildJourneyWarmSamples,
    buildMotionWarmSamples,
    buildPointWarmSamples,
    buildRenderWarmOrder,
} from './odyssey-warmup-plan.js';
import { computeTravelFrontier, isHeldAtFrontier } from './odyssey-travel-frontier.js';
import { resolveOdysseyPathHorizon } from './odyssey-path-horizon.js';
import { resolveOdysseyPathInflowWeight } from './odyssey-path-inflow.js';
import {
    foldRideBetween,
    plungeTravelExtraMs,
    resolveBlackHoleFall,
    resolveBlackHoleInsideProgress,
} from './transitions/odyssey-black-hole-fall.js';
import {
    breachTravelExtraMs, cityRideBetween, cityTravelExtraMs, spaceTravelDistance,
} from './transitions/odyssey-travel-measure.js';
import { createFoldHypercubes } from './chapter-environments/odyssey-fold-hypercubes.js';
import { resolveCh1CloseUp } from './odyssey-ch1-close-ups.js';
import { resolveIslandCloseUp } from './odyssey-island-close-ups.js';
import { resolveCh6CloseUp } from './odyssey-ch6-close-ups.js';
import { prefersReducedMotion } from '../../themes/shared/reduced-motion.js';
import {
    CH7_FOLD_ROOMS,
    foldHypercubeCages,
    resolveFoldRoom,
    resolveFoldRoomAnchors,
} from './transitions/odyssey-fold-rooms.js';
import { resolveChapterArrivalProgress, resolveOrbParkProgress } from './odyssey-chapter-arrival.js';
import { odysseyScrollPace } from './odyssey-scroll-pace.js';
import {
    normalizeOdysseyWarmupMode,
    resolveOdysseyAdaptiveFrameRate,
    resolveOdysseyTargetFrameRate,
} from './odyssey-performance-utils.js';
import {
    applyOdysseyLayoutToLevels,
    buildOdysseyPresentationLayout,
    normalizeOdysseyLayoutData,
    ODYSSEY_LAYOUT_DATA,
} from '../../core/odyssey/data/odyssey-layout.js';
import {
    findScrollableWheelTarget as findSharedScrollableWheelTarget,
    findWheelLockTarget as findSharedWheelLockTarget,
    normalizeWheelDeltaToPixels,
    shouldCaptureWheelEvent,
} from '../../utils/wheel-routing.js';
import {
    computeScenePixelRatio,
    evaluateDynamicResolutionAdjustment,
} from '../../utils/desktop-performance-policy.js';
import { gpuResilience } from '../../utils/gpu-context-resilience.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { registerGpuSurface } from '../../utils/gpu-loss-coordinator.js';
import { releaseOdysseyTextures } from './chapter-environments/shared/odyssey-resident-textures.js';
import {
    beginAsyncRenderPipelines, isAsyncRenderPipelinesReady, preloadAsyncRenderPipelines,
} from '../async-render-pipelines.js';
import {
    beginPostTargetCompile,
    beginWarmTargetRender,
    createWarmRenderTarget,
    endPostTargetCompile,
    compileGroupThroughPost,
} from './warmup/post-target-compile.js';
import { createRevealHold } from './warmup/reveal-hold.js';

// Chapter 6's own fog tone — the void the world recedes into. Not the live fog: see the note
// at the call site for why fading toward the CURRENT sky brightened the world instead.
const ONE_WORLD_DEPARTURE_TARGET = new THREE.Color(ONE_WORLD_DEPARTURE_VOID);
/**
 * FROM ONE ORB TO THE NEXT (2026-11-25; the owner: "now when clicking an orb it snaps very fast").
 * Measured in the running game, a click or an arrow key to an orb of the same chapter flew the eye
 * 33 u from close-up to close-up in a fixed 0.8 s, at 100 u/s through the middle; to an orb of
 * another chapter it rode 254 u of rail in 1.2 s, the view turning 120 degrees on the way. Both
 * timings were older than the world they cross.
 *
 * - Inside a chapter the move is still one glide from close-up to close-up, but its time follows
 *   the way: `least` ms, plus `perUnit` ms for every world unit the eye has to go, up to `most`
 *   (the camera eases it with a smootherstep: OdysseyCameraController.updateAnimation).
 * - A trip a player asks for across chapters rides the rail for at least `tripBase` ms plus
 *   `tripPerJourney` ms for the whole journey's length (in proportion, chapter 6's longer rail at
 *   its length in the world: spaceTravelDistance), up to `tripMost`, and then settles into the
 *   close-up over `settle` ms. The rides that have their own measure (the fold,
 *   the city, the journey's flow from an orb to the next, the opening sweep) keep it.
 */
export const ODYSSEY_ORB_GLIDE = Object.freeze({
    least: 900,
    perUnit: 26,
    most: 2400,
    tripBase: 1800,
    tripPerJourney: 8000,
    tripMost: 6000,
    settle: 900,
});

// Chapters whose orb close-ups look along the rail (see _focusFramingFor), and how far off it.
// `level`: how much of the rail's climb the close-up flattens out. Keep the skyward
// tangent for the hero keys in chapter 6. At the first orb the tangent climbs 32°
// and the Earth is already below the horizon. Level just that fallback view.
// Chapter 7 rides a 671 u stretched spiral turning through all 360 deg of compass headings:
// looking along the local spiral tangent (+18 deg hero angle) keeps every Fold orb framed ahead
// of its room's centerpiece instead of snapping 90-180 deg backwards at Orbs 50, 54, and 55 (P2-A).
const ODYSSEY_FOCUS_ALONG_RAIL = new Map([
    [6, { yaw: THREE.MathUtils.degToRad(-40), level: 0 }],
    [7, { yaw: THREE.MathUtils.degToRad(18), level: 0.25 }],
    [8, { yaw: THREE.MathUtils.degToRad(30), level: 0.6 }],
]);

// Dynamic-resolution (DRS) tuning. The odyssey board pins a static pixel ratio at
// init/resize; here we wire the existing frame-time policy so render scale sheds under
// load and recovers when headroom returns. The policy itself enforces 6s-down/12s-up
// cooldowns + a 0.5..1.25 clamp, so we only need a rolling frame-time window + a 1Hz
// evaluation tick (NEVER per-frame — re-allocating the scene RT every frame can black-frame).
// Hard ceiling on top of the per-tier `odyssey` scene cap. Restored to 1.5 (was QW3's 1.2)
// so it no longer binds BELOW the theme's cap — the per-tier odyssey cap (now theme parity)
// governs, and the adaptive controller rides renderScale beneath it (user low-res report
// 2026-07-05). A DPR>1.5 panel is still clamped so 4K/retina can't runaway the fill cost.
const ODYSSEY_MAX_PIXEL_RATIO = 1.5;
/** What the post stack's targets shrink to while the board is parked (releaseParkedTargets). */
const PARKED_TARGET_SIZE = 16;
/** The longest the reveal waits for chapter 1's lake noise to land (see initialize()). */
const LAKE_BAKE_REVEAL_WAIT_MS = 1000;
// The board's own render-scale floor. BELOW this the browser upscale turns the Ch3 meadow to
// mush, so _applyRenderScale clamps here regardless of what the policy proposes. It is exported
// because the adaptive controller must be TOLD this floor: a controller that thinks it can reach
// 0.5 spends three 12 s recovery cooldowns proposing 0.55/0.60/0.65 — all clamped to the same
// 0.65 — before a single pixel comes back. SHARPEN_SCALE_FLOOR in odyssey-tsl-pipeline.js is the
// same number for the same reason; keep them in step.
export const ODYSSEY_RENDER_SCALE_FLOOR = 0.65;
/** Where computeScenePixelRatio's render-scale clamp stops (desktop-performance-policy.js). */
const MIN_SCENE_RENDER_SCALE = 0.5;
// Rolling frames for the p75/p95/p99 estimate: ~1.4 s at the dev laptop's 131.6 Hz. Sixty was
// under half a second there, so three compile frames were 5% of a window (2026-10-19).
const DRS_FRAME_WINDOW = 180;
const DRS_EVAL_INTERVAL_MS = 1000; // evaluate at ~1Hz (policy cooldowns gate actual changes).
// GPU samples for the adaptive controller's headroom veto: one timestamp resolve this often
// (each yields the last frame's GPU time; the 2048-query pool holds ~50 frames of this graph).
const ADAPTIVE_GPU_RESOLVE_MS = 250;
// Frames drawn under a transition are slowed by the transition, not by the map: an orb's gate
// closing over it (0.9 s, then the map is paused), the return's gate opening on it while the map's
// interface repaints. The adaptive quality sits out this long from the start of either and then
// measures from a clean window. Measured 2026-12-09 (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14):
// one second after a resume the window still read 5.4-11.4 ms at its 75th percentile against 4.3
// at rest, two seconds after it read rest.
const ADAPTIVE_TRANSITION_HOLD_MS = 2000;
// New node builds per frame on the live map (the frame itself is ~2.5 ms of a 7.6 ms budget).
const ODYSSEY_LIVE_BUILD_BUDGET_MS = 4;
/** How long the load waits for the pipelines its warm-up asked for (they take 20-100 ms). */
const ODYSSEY_WARM_PIPELINE_WAIT_MS = 1500;
// Concurrent compileAsync launches once the map is live (see _compileWidth).
const ODYSSEY_LIVE_COMPILE_WIDTH = 2;
const DRS_TARGET_FRAME_RATE = 60;

/**
 * Quality presets for the Odyssey Board
 */
// WHAT THESE ACTUALLY CONTROL — the table used to advertise two knobs it did not have.
// `bloomStrength` was declared on all six rows and read NOWHERE (the live value is the
// hardcoded 0.32 at the OdysseyTslPipeline construction below), and `bloomScale` was read as
// `qualityPreset.bloomScale ?? ODYSSEY_BLOOM_SCALE` while no row ever defined it, so the
// fallback always won. Both are removed rather than wired: quality.js's own header says a
// declared-but-unread flag is worse than no flag, and re-tuning bloom per tier is a VISUAL
// change that owes a capture (ADR-0007) — not something to smuggle in as a cleanup.
// So: two real levers per tier, and every value here is read.
const QUALITY_PRESETS = {
    Minimal: { enableBloom: false, particleCount: 100, starCount: 300 },
    Low: { enableBloom: true, particleCount: 200, starCount: 500 },
    Medium: { enableBloom: true, particleCount: 400, starCount: 800 },
    High: { enableBloom: true, particleCount: 600, starCount: 1200 },
    Ultra: { enableBloom: true, particleCount: 900, starCount: 1800 },
    Extreme: { enableBloom: true, particleCount: 1200, starCount: 2500 },
};

/** The bloom downsample every tier actually runs. Was an unreachable `?? 0.25` fallback. */
const ODYSSEY_BLOOM_SCALE = 0.25;

const ODYSSEY_WHEEL_LOCK_ATTRIBUTE = 'data-odyssey-wheel-lock';
const ODYSSEY_WHEEL_CAPTURE_OPTIONS = { capture: true, passive: false };
const ODYSSEY_WHEEL_LOCK_ATTRIBUTES = [ODYSSEY_WHEEL_LOCK_ATTRIBUTE, 'data-wheel-lock'];
/**
 * How long one answer to "is this wheel event the map's?" stands for the events that follow at
 * the same place over the same element (ms). A scroll is a run of such events, one a frame, and
 * each asked the page where the map lies, what is topmost under the pointer and whether anything
 * round it scrolls: the browser laid the page out again in the middle of every frame to answer,
 * 1 s of a 25 s travel on the page's thread (perf audit 2026-12-11). Short enough that a sheet
 * or a veil that comes up under a scroll takes the wheel within three frames at 60 Hz.
 */
export const ODYSSEY_WHEEL_ROUTE_HOLD_MS = 50;
/**
 * How long after the loading cover has gone the seams' stingers' noise beds wait to be made (ms):
 * the cover's fade and the seconds after it are when the map's own late work runs (the shaders
 * left for after the reveal), and a bed is 2 ms on the page's thread.
 */
export const ODYSSEY_SEAM_STINGER_REST_MS = 3000;

function getUrlSearchParams() {
    if (typeof window === 'undefined') return null;
    try {
        return new URLSearchParams(window.location?.search || '');
    } catch {
        return null;
    }
}

function parseChapterIdList(value, totalChapters = 8) {
    return [...new Set(
        String(value || '')
            .split(',')
            .map((entry) => Number.parseInt(entry.trim(), 10))
            .filter((entry) => Number.isInteger(entry) && entry >= 1 && entry <= totalChapters),
    )].sort((left, right) => left - right);
}

function readCaptureChapterIdsFromUrl(totalChapters = 8) {
    const search = getUrlSearchParams();
    return parseChapterIdList(search?.get('odysseyCaptureChapters'), totalChapters);
}

function readPixelRatioOverrideFromUrl() {
    const search = getUrlSearchParams();
    const value = Number.parseFloat(search?.get('odysseyPixelRatio'));
    if (!Number.isFinite(value) || value <= 0) return null;
    return Math.min(2, Math.max(0.5, value));
}

// The world's OUTPUT CONTRACT (output scale, saturation, sky radius, exposure ownership)
// moved 2026-08-13 to world/odyssey-world-grade.js beside the world it configures, so the
// board and the cloud playground rig grade by construction instead of by agreement — the
// same fix the steam quench's half-widths got, and the cure for the deck's "authored flat,
// shipped as navy shards" history.
// The quench's window half-widths (approach 0.06 / exit 0.03, with the full MEASURED
// rationale) moved 2026-08-13 to odyssey-steam-quench.js beside the volume they window, so
// the board and the seam-12-dive playground drive the same quench by construction. The
// ch5->ch6 cloud bank is gone: the Earth below (composition/odyssey-orbit-earth.js, 2026-10-24)
// is what the climb leaves.

function readBooleanUrlFlag(name) {
    const value = getUrlSearchParams()?.get(name);
    return value === '1' || value === 'true';
}

function readUrlValue(name) {
    return getUrlSearchParams()?.get(name);
}

/** How long a directed glide waits for its destination's compile before it sets out (ms). */
const GLIDE_COMPILE_HEAD_START_MS = 250;

/**
 * THE OPENING SWEEP (2026-11-01; the owner: "when Odyssey Mode starts, it should always begin at
 * the start of the path in Chapter 1, and then pan a bit faster to the current unfinished orb").
 * The map opens at orb 1 and glides to the orb to play next. It waits at the start (`minHoldMs`
 * at least, `maxHoldMs` at most) until every chapter on the way is built, compiled and warmed, so
 * the flight never meets a cold chapter; then it flies `baseMs + perPacedMs x the paced distance`
 * (the distance with each stretch weighed by 1 / the wheel's pace, odysseyScrollPace) plus the
 * plunge's own time, on its own cruise profile (SWEEP_TRAVEL in the camera).
 * 2026-11-02 (the owner: "The scroll and sweep is to fast in this moment"): it was 1.5 s + 4.6 s per
 * journey on a click's cubic ease, whose middle ran at three times its average; now it is longer and
 * cruises (its top speed about a third of what it was), slower where the wheel is slower.
 */
export const OPENING_SWEEP = Object.freeze({
    minHoldMs: 900,
    maxHoldMs: 9000,
    baseMs: 2500,
    perPacedMs: 7500,
});

/**
 * The opening sweep's flight time (ms) from `from` to `to` in journey progress.
 * @param {number} from
 * @param {number} to
 * @param {number[]} [chapterPositions]
 * @returns {number}
 */
export function computeOpeningSweepDuration(from, to, chapterPositions) {
    const plunge = plungeTravelExtraMs(from, to, chapterPositions);
    return Math.round(OPENING_SWEEP.baseMs + (pacedSweepDistance(from, to, chapterPositions) * OPENING_SWEEP.perPacedMs)
        + plunge);
}

/**
 * The distance from `from` to `to` with each stretch weighed by 1 / the wheel's pace there
 * (odysseyScrollPace), the measure the opening sweep cruises in.
 * @param {number} from
 * @param {number} to
 * @param {number[]} [chapterPositions]
 * @returns {number}
 */
export function pacedSweepDistance(from, to, chapterPositions) {
    const a = from ?? 0;
    const b = to ?? 0;
    const steps = 200;
    let total = 0;
    for (let i = 0; i < steps; i += 1) {
        const mid = a + ((b - a) * (i + 0.5)) / steps;
        total += Math.abs(b - a) / steps / odysseyScrollPace(mid, chapterPositions);
    }
    return total;
}

function readGlideCompileHeadStartMs() {
    const value = Number.parseFloat(readUrlValue('odysseyGlideCompileMs'));
    return Number.isFinite(value) && value >= 0 ? Math.min(value, 2000) : GLIDE_COMPILE_HEAD_START_MS;
}

/**
 * Everything the One World's boot bakes and its build read, for a board at `qualityName`: the
 * world lane and the forest scatter, from the URL levers and the active path
 * layout (the rail samples).
 */
function readWorldBuildOptions(qualityName) {
    const weakLane = qualityName === 'Minimal' || qualityName === 'Low';
    const q = ODYSSEY_WORLD_QUALITY[weakLane ? 'low' : 'high'] || ODYSSEY_WORLD_QUALITY.high;
    const railSamples = Array.from({ length: 48 }, (_, i) => {
        const pt = getOdysseyWorldRailPointAt(i / 47);
        return { x: pt.x, y: pt.y, z: pt.z }; // plain points: structured-clone friendly
    });
    // The forest scatter runs in the bake worker (it needs only the height mirror and the
    // rail); createOdysseyWorld builds the same options object and uses the landed result.
    const forestLodValue = readUrlValue('odysseyForestLod');
    const scatter = readBooleanUrlFlag('odysseyWorldNoForest')
        ? null
        : {
            spacing: q.treeSpacing,
            seaLevel: ODYSSEY_SEA_LEVEL,
            rail: railSamples,
            visibilityCull: !readBooleanUrlFlag('odysseyWorldNoVisCull'),
            meadowClearing: !readBooleanUrlFlag('odysseyNoMeadowClearing'),
            forceLod: ['hero', 'mid', 'far'].includes(forestLodValue) ? forestLodValue : null,
            lodDistance: forestLodDistanceForTier(qualityName),
        };
    // The sea's reef is baked with the world too (world/odyssey-world-bake-reef.js): asked for
    // with what the world will hand the sea's scenery, which uses it only if it fits.
    const reef = {
        rail: railSamples, seaLevel: ODYSSEY_SEA_LEVEL, quality: weakLane ? 'low' : 'high', toLight: oceanShaftUp(ODYSSEY_WORLD_SUN),
    };
    return {
        weakLane, q, railSamples, scatter, reef,
    };
}

/**
 * The boot-bake request for those options (world/odyssey-world-bake-loader.js), the one place it
 * is built: the board and OdysseyBoardController.prestartWorldBake must ask for the same bake.
 * `?odysseyNoBakeCache=1` bakes afresh, keeping nothing (the pre-2026-10-28 behaviour);
 * `?odysseyBakeViaPage=1` sends the relief's bands through the page (the pre-2026-12-11 one).
 */
function worldBakeRequest(options) {
    return {
        reliefRes: options.q.reliefRes,
        shadowRes: options.q.shadowRes,
        bandCount: Number.parseInt(readUrlValue('odysseyBakeBands'), 10) || undefined,
        cores: Number.parseInt(readUrlValue('odysseyBakeCores'), 10) || undefined,
        scatter: options.scatter,
        reef: options.reef,
        forceSync: readBooleanUrlFlag('odysseyWorldBakeSync'),
        cache: !readBooleanUrlFlag('odysseyNoBakeCache'),
        handOver: !readBooleanUrlFlag('odysseyBakeViaPage'),
    };
}

function readDetectedRefreshRate() {
    const runtime = typeof window !== 'undefined' ? window : null;
    return runtime?.serenityBlocks?.frameRateController?.monitorRefreshRate
        ?? runtime?.app?.frameRateController?.monitorRefreshRate
        ?? null;
}

function readOdysseyTargetFrameRate(explicit = null) {
    const runtime = typeof window !== 'undefined' ? window : null;
    return resolveOdysseyTargetFrameRate({
        explicit,
        urlValue: readUrlValue('odysseyPerfRefreshTarget'),
        settingsValue: runtime?.settings?.targetFrameRate,
        detectedRefreshRate: readDetectedRefreshRate(),
        fallback: DRS_TARGET_FRAME_RATE,
    });
}

function readOdysseyAdaptiveFrameRate(desiredTargetFrameRate = null) {
    return resolveOdysseyAdaptiveFrameRate({
        desiredTargetFrameRate,
        detectedRefreshRate: readDetectedRefreshRate(),
        fallback: DRS_TARGET_FRAME_RATE,
    });
}

function derivePresentationLayout(levelData = [], presentationLayout = null, layoutOverride = null) {
    const fallbackLevelPositionsById = Object.fromEntries(
        levelData
            .filter((level) => Number.isFinite(level?.id) && Number.isFinite(level?.pathPosition))
            .map((level) => [level.id, level.pathPosition]),
    );
    const fallbackLayout = {
        controlPoints: presentationLayout?.controlPoints
            || layoutOverride?.controlPoints
            || ODYSSEY_LAYOUT_DATA.controlPoints,
        levelPositionsById: {
            ...ODYSSEY_LAYOUT_DATA.levelPositionsById,
            ...fallbackLevelPositionsById,
        },
    };
    const sourceLayout = {
        controlPoints: layoutOverride?.controlPoints
            || presentationLayout?.controlPoints
            || fallbackLayout.controlPoints,
        levelPositionsById: {
            ...fallbackLayout.levelPositionsById,
            ...(presentationLayout?.levelPositionsById || {}),
            ...(layoutOverride?.levelPositionsById || {}),
        },
    };

    return buildOdysseyPresentationLayout(
        levelData,
        normalizeOdysseyLayoutData(sourceLayout, fallbackLayout, levelData),
    );
}

function resolveStyleForElement(element) {
    if (typeof getComputedStyle !== 'function' || !element) {
        return null;
    }

    try {
        return getComputedStyle(element);
    } catch {
        return null;
    }
}

export function findWheelLockTarget(target) {
    return findSharedWheelLockTarget(target, ODYSSEY_WHEEL_LOCK_ATTRIBUTES);
}

export function findScrollableWheelTarget(target, styleResolver = resolveStyleForElement) {
    return findSharedScrollableWheelTarget(target, styleResolver);
}

export function normalizeOdysseyWheelDelta(event, viewportHeight = null) {
    return normalizeWheelDeltaToPixels(event, {
        lineHeight: 16,
        pageHeight: viewportHeight,
        clampPx: 240,
    }) * 0.001;
}

function isPointInsideRect(x, y, rect) {
    if (!rect || !Number.isFinite(x) || !Number.isFinite(y)) {
        return false;
    }

    return x >= rect.left
        && x <= rect.right
        && y >= rect.top
        && y <= rect.bottom;
}

export function shouldRouteOdysseyWheel({
    isActive,
    isRenderingPaused,
    containerRect,
    target,
    clientX,
    clientY,
    styleResolver = resolveStyleForElement,
}) {
    if (!isActive || isRenderingPaused || !containerRect) {
        return false;
    }

    if (!isPointInsideRect(clientX, clientY, containerRect)) {
        return false;
    }

    if (!shouldCaptureWheelEvent({
        event: {
            target,
            clientX,
            clientY,
        },
        styleResolver,
        attributeNames: ODYSSEY_WHEEL_LOCK_ATTRIBUTES,
    })) {
        return false;
    }

    return true;
}

/**
 * Frame number encoded in a three timestamp uid, or NaN when the shape is not recognised.
 *
 * CORRECTION (this comment previously claimed the opposite, and that error is why the first
 * capture's keys were trusted as pass identities). three builds the uid as
 * `r:<frameCalls>:<RenderContext.id>:f<frame>` — renderers/common/Backend.js composes
 * `prefix + ':' + abstractRenderContext.id + ':f' + frame` where `prefix` is itself
 * `'r:' + this.renderer.info.render.frameCalls`. NEITHER half before `:f` is a pass identity:
 *
 *   - `frameCalls` is the render call's ORDINAL within the frame, so it renumbers the moment
 *     the number of calls AHEAD of a pass changes — which this pipeline does routinely, when
 *     the bloom node detaches or the RCAS wrapper attaches under DRS.
 *   - `RenderContext.id` is a CACHE BUCKET keyed by `<attachmentState>-<mrt>-<callDepth>`
 *     (renderers/common/RenderContexts.js), so all eight bloom targets share ONE id, and the
 *     RCAS RTT shares the SCENE pass's id whenever sceneSamples is 0.
 *
 * So use this only for the FRAME. Names come from _installPassLabelInspector.
 * @param {string} uid
 * @returns {number}
 */
function frameOfTimestampUID(uid) {
    const at = typeof uid === 'string' ? uid.lastIndexOf(':f') : -1;
    if (at < 0) return NaN;
    const frame = Number(uid.slice(at + 2));
    return Number.isFinite(frame) ? frame : NaN;
}

// How many frames of `uid -> pass name` to retain. The timestamp resolve that consumes a label
// lands several frames after the render that produced it (the readback is a GPUBuffer.mapAsync),
// so a single frame is not enough; 12 is generous against that latency and still bounded at
// ~10 passes/frame. A resolve later than this falls back to the raw ordinal key for that sample,
// which shows up as a stray `r:N:M` row rather than a WRONG attribution.
const PASS_LABEL_FRAMES = 12;

/**
 * OdysseyBoardController - Main Three.js scene for level selection
 */
export class OdysseyBoardController {
    constructor(container, options = {}) {
        this.container = container;
        this.getReducedMotion = options.getReducedMotion
            || (() => typeof window !== 'undefined' && window.settings?.reducedMotion === true);
        // The free frame (FRAME_SHIFT in the camera): the UI's own reader of where it leaves the
        // picture open, asked a few times a second.
        this.getFrameFree = typeof options.getFrameFree === 'function' ? options.getFrameFree : null;
        this._frameFreeAt = -Infinity;
        this.editorMode = !!options.editorMode;
        this.layoutOverride = options.layoutOverride || null;
        this.cinematicJourneyActive = options.cinematicJourneyActive !== false;
        // Master gate for the adaptive-quality controller. Default on; callers (or a future
        // settings toggle) can pass `adaptiveQuality:false` to pin the preset quality and let
        // the user's manual quality choice stand untouched. The Tier-1/2 post knobs only make
        // sense with the cinematic post stack, so the loop also gates on cinematicJourneyActive.
        this.adaptiveQualityEnabled = options.adaptiveQuality !== false
            && !readBooleanUrlFlag('odysseyDisableAdaptiveQuality');
        // GPU timestamps for the controller's headroom veto (WebGPU only; settled in
        // initRenderer). ?odysseyAdaptiveGpuTiming=0 returns the controller to frame time alone.
        this._adaptiveGpuTiming = this.adaptiveQualityEnabled
            && getUrlSearchParams()?.get('odysseyAdaptiveGpuTiming') !== '0';
        this._adaptiveGpuResolveAt = 0;
        this.debugOverlayActive = false;
        // Diagnostic: un-gate _probeWarmFailure independently of the debug HUD (?odysseyWarmProbe=1).
        // The HUD masks the render-warm setPipeline failure (Heisenbug), so the probe needs its own
        // flag to name the culprit while the bug still reproduces.
        this._warmProbeEnabled = typeof window !== 'undefined' && readBooleanUrlFlag('odysseyWarmProbe');
        this.captureChapterIds = parseChapterIdList(
            options.captureChapterIds || readCaptureChapterIdsFromUrl(),
        );
        this.restrictStartupChapterLoading = this.captureChapterIds.length > 0;
        // Cold-start: only CREATE + COMPILE this window of chapters before reveal (the
        // player's reachable neighbourhood); the rest load + compile in the background.
        // compileAsync is kicked per created chapter, and that async GPU compile is the
        // bulk of cold start — so loading 3 chapters instead of 8 is the real lever.
        // null = load all (full pre-reveal warm). Disable via ?odysseyEagerWindow=0.
        this.startupChapterWindow = (Array.isArray(options.startupChapters) && options.startupChapters.length > 0
            && !readBooleanUrlFlag('odysseyEagerWindowOff'))
            ? options.startupChapters.slice()
            : null;
        // Fast-start (now DEFAULT ON; opt-out ?odysseyFastStartOff=1): reveal the board after
        // warming only the player's current chapter (focusChapter); the rest warm in the
        // post-reveal background render-warm (and, failing that, on first scroll-in). The full
        // pre-reveal journey warm took ~21s (~5.5s/chapter through the post MRT), which is the
        // dominant cold-start cost — far too long for the player to wait before scrolling. The
        // recent material-share pass (~−44 pipeline variants) shrinks each chapter's first-visit
        // compile, so the fast-start trade (a small first-scroll hitch for a ~15s faster reveal)
        // is now clearly worth it. Restore the full pre-reveal warm with ?odysseyFastStartOff=1.
        this.warmupMode = normalizeOdysseyWarmupMode(readUrlValue('odysseyWarmupMode'), {
            fastStartOff: readBooleanUrlFlag('odysseyFastStartOff'),
        });
        this._fastStart = this.warmupMode === 'current';
        // PHASE A (masterplan): motion warm — fast-start scrubs p=0..0.21 behind the overlay
        // instead of warming a single static sample, covering the measured first-visible-frame
        // reveals (steam quench, lava fall, the One World act gate, the breach director, the
        // forest crossing). Opt-in for the A/B (?odysseyMotionWarm=1); graduates to default
        // when the patient-protocol criterion is met with non-overlapping IQRs.
        this._motionWarm = this._fastStart && readBooleanUrlFlag('odysseyMotionWarm');
        this._skipPreRevealWarmup = this.warmupMode === 'off';
        this.focusChapter = Number.isFinite(options.focusChapter) ? options.focusChapter : null;
        // The orb the map opens on (OdysseyMode passes the next orb to play). The camera starts
        // framed on it, so the chapters built and warmed before the reveal are the ones on
        // screen. Null keeps the old opening at orb 1 (a fresh journey's first arrival).
        this.revealLevelId = Number.isFinite(options.revealLevelId) ? options.revealLevelId : null;
        // The chapter whose music the board opens with when it is not the focus chapter (the
        // opening sweep opens at orb 1 and flies to an orb in this chapter: its track throughout).
        this.openingMusicChapter = Number.isFinite(options.musicChapter) ? options.musicChapter : null;
        // While the opening sweep holds and flies: no chapter music changes, no seam stingers.
        this._openingSweepActive = false;
        // One World's pipelines are compiled by the post-reveal queue (_worldCompiledForSweep).
        this._oneWorldCompiled = false;
        // Set once the camera is framed on that orb; cleared as soon as anything moves it.
        this._revealSeatLevelId = null;
        // LEVER 2 — chapter LRU eviction (default OFF; opt-in ?odysseyChapterEvict=1, window N=2).
        // Suppressed during capture-restricted runs. When ON it OWNS residency, so the
        // background chapter loader + full background render-warm are disabled (below) to avoid
        // fighting the evictor. NOT auto-enabled on the RTX/keep-alive path — flag-only.
        // Item 2.15 (default ON; ?odysseyDeferSeamCompiles=0 restores the pre-reveal barrier):
        // the corridor field, the seam breach and One World compile AFTER the reveal through the
        // live-loop path, so chapter 1 and the board do not share the driver with them.
        this.deferSeamCompiles = !readBooleanUrlFlag('odysseyDeferSeamCompilesOff')
            && readUrlValue('odysseyDeferSeamCompiles') !== '0';
        // The compiles left for after the reveal wait for the loading cover to have faded
        // (warmup/reveal-hold.js); ?odysseyHoldRevealCompiles=0 starts them as the map goes live.
        this.holdRevealCompiles = readUrlValue('odysseyHoldRevealCompiles') !== '0';
        this._revealHold = createRevealHold();
        // Item 2.11 (default ON; ?odysseyLiveCompile=0 falls back to the synchronous render-warm
        // alone): background chapters compile through the live-loop-safe compileAsync path
        // BEFORE their render-warm, so the warm creates no pipelines.
        this.liveCompileEnabled = !readBooleanUrlFlag('odysseyLiveCompileOff')
            && readUrlValue('odysseyLiveCompile') !== '0';
        // Chapter builds on the live map are spread over its frames (chapter-build-lane.js);
        // ?odysseyOneGoBuilds=1 builds them in one go, as before 2026-10-28, to compare the two.
        this.slicedChapterBuilds = !readBooleanUrlFlag('odysseyOneGoBuilds');
        this.chapterEvictionEnabled = (options.chapterEviction === true
            || readBooleanUrlFlag('odysseyChapterEvict'))
            && !this.restrictStartupChapterLoading;
        this.chapterEvictionWindow = Number.parseInt(readUrlValue('odysseyChapterEvictWindow'), 10) || 2;
        // ONE WORLD (ADR-0022, docs/ODYSSEY_ONE_WORLD_PLAN_2026-08.md): Act II, chapters 2-5, is a
        // single continuous surface. False only after a world that would not build or compile
        // has been given up (_abandonOneWorld).
        this.oneWorldEnabled = true;
        this.oneWorld = null;
        this._oneWorldActT = 0;
        // undefined until the first update; `!== false` above keeps pre-gate behaviour then.
        this._oneWorldVisible = undefined;
        this.steamQuench = null;
        this._steamBoundary = NaN;
        this.whalePass = null;
        this.oceanVisitors = null;
        this.orbitEarth = null;
        this.summitBirds = null;
        // Act II life (2026-10-20): the lowland flights (one opaque draw, uniforms only) and the
        // massif's eagle (the whale pass's fetch -> live-compile -> ready lifecycle).
        this.flights = null;
        this.eagle = null;
        // The glade's deer (chapter 3's ground animals, 2026-11-01): the eagle's lifecycle.
        this.deer = null;
        // Life at the pond (swans, a heron, two drinking deer; 2026-11-02): the deer's lifecycle.
        this.pondLife = null;
        // The massif's ibex (chapter 4, 2026-11-02): the deer's lifecycle, run by the ibex (tick).
        this.ibex = null;
        this.airMotes = null;
        this.meadowLife = null;
        this.spindrift = null;
        // WAVE -1 (docs/ODYSSEY_ONE_WORLD_PLAN_2026-08.md §5): GPU-time profiling on its own
        // flag. It used to ride on ?odysseyAAA=1, which meant a measurement run also had to
        // enable the debug overlay — and then measured a frame with the overlay in it.
        this.gpuProfileEnabled = readBooleanUrlFlag('odysseyGpuProfile');
        this.gpuProfileRing = this.gpuProfileEnabled ? new PerfRing(600) : null;
        // WAVE -1b — one ring PER RENDER PASS, from the same resolves that feed the aggregate
        // ring above. three 0.185.1 retains a resolved duration per pass uid
        // (WebGPUTimestampQueryPool `this.timestamps.set(uid, duration)`); only the per-frame
        // SUM is published as info.render.timestamp, which is why the split used to be taken as
        // an A/B matrix across runs. It no longer has to be: the scene pass, each bloom mip and
        // the composite each carry their own GPU ms, so a SINGLE run splits the frame — with no
        // differential to subtract and no baseline drift to bound. That matters here because a
        // Lane A frame is ~22 timestamp ticks total (65.536 us quantum), far too coarse for the
        // 0.0-0.3 ms per-object deltas an A/B is asked to resolve.
        this._gpuPassRings = this.gpuProfileEnabled ? new Map() : null;
        // WAVE -1c — `uid -> human pass name`, written on the render path by the inspector hook
        // (_installPassLabelInspector) and consumed by _recordPassTimestamps. Keyed by the FULL
        // uid, frame included, because that is what the query pool keys its durations by.
        this._passLabels = this.gpuProfileEnabled ? new Map() : null;
        // The frame currently being labelled, plus per-frame occurrence counts so a target
        // written twice in one frame (bloom composites back into _renderTargetsHorizontal[0])
        // gets a distinct name instead of silently overwriting the first pass's label.
        this._passLabelFrame = NaN;
        this._passLabelSeen = new Map();
        // Audit trail: the raw `r:<call>:<ctxId>` keys that fed each named ring. A name that
        // collects more than one is PROOF the ordinal drifted — the bug this wave fixes.
        this._passUidKeys = this.gpuProfileEnabled ? new Map() : null;
        this._passLabelInspector = null;
        if (this.gpuProfileRing && typeof window !== 'undefined') {
            // The harness discards everything sampled during startup: a cold pipeline compile
            // is a real cost but a STARTUP cost, and averaging it into steady state hides both.
            window.__ODYSSEY_GPU_RESET__ = () => {
                this.gpuProfileRing.reset();
                // Bump the epoch so a timestamp resolve still in flight from the SETTLE phase
                // cannot land in the freshly-reset measurement window. The harness resets
                // immediately before it starts sampling, so without this exactly one
                // settle-phase frame — the most atypical kind — can enter the window.
                this._gpuTimestampEpoch += 1;
                // Restart the draw-count range with the measurement window (_recordPerfCounters).
                // NOTE: keep this AFTER the epoch bump — odyssey-gpu-profile-sampling.test.js
                // reads the first 700 chars of this function to prove the bump is here.
                this._drawCallsRange = null;
                // Per-pass rings share the aggregate ring's measurement window, or a startup
                // compile would sit in the pass split after being discarded from the total.
                this._gpuPassRings?.clear();
                this._passUidKeys?.clear();
                this._passLabels?.clear();
                this._passLabelSeen.clear();
                this._passLabelFrame = NaN;
            };
        }
        this._gpuProfileLastSummary = 0;
        // One resolve in flight at a time, and one ring push per RESOLVED query. See
        // _resolveRenderTimestamps for why pushing per FRAME was silently wrong.
        this._gpuTimestampPending = false;
        this._gpuTimestampEpoch = 0;
        // A/B lever for the same wave: 55 nodes x 3 nested transparent shells, never measured.
        this.hideLevelNodes = readBooleanUrlFlag('odysseyHideLevelNodes');
        // LEVER — per-chapter detail LOD (default OFF; opt-in ?odysseyChapterLOD=1). Off-center
        // chapters shed their heaviest sublayers (Ch3's reflector 2nd render, big additive particle
        // clouds) via a detailLevel signal their update() reads — no teardown, no recompile. Stage 1
        // of the lightweight-streaming plan (docs/ODYSSEY_LIGHTWEIGHT_STREAMING_PLAN.md). Suppressed
        // during capture-restricted runs.
        this.chapterLodEnabled = (options.chapterLOD === true
            || readBooleanUrlFlag('odysseyChapterLOD'))
            && !this.restrictStartupChapterLoading;
        this.backgroundChapterLoadingEnabled = options.backgroundChapterLoading !== false
            && !this.restrictStartupChapterLoading
            && !readBooleanUrlFlag('odysseyDisableBackgroundLoading')
            && !this.chapterEvictionEnabled;
        // L8 dome-cull: hide the global atmosphere dome while a single chapter's own
        // full-coverage sky dome fully covers the frame (mid-chapter, not a seam), removing
        // a guaranteed full-screen overdraw layer. Default ON; ?odysseyDomeCullOff=1 reverts
        // to always-visible (today's behaviour). Per-chapter safety (does each chapter's dome
        // fully cover at weight 1?) is capture-verified; the dome is restored at every seam.
        this._domeCullEnabled = !readBooleanUrlFlag('odysseyDomeCullOff');
        this.pixelRatioOverride = Number.isFinite(options.pixelRatioOverride)
            ? Math.min(2, Math.max(0.5, options.pixelRatioOverride))
            : readPixelRatioOverrideFromUrl();
        const globalSoundManager = typeof window !== 'undefined' ? window.soundManager : null;
        this.soundManager = options.soundManager || globalSoundManager || null;
        this.isMusicContextActive = options.isMusicContextActive || (() => true);

        // Three.js core
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.composer = null;
        this.clock = new THREE.Clock();

        // Sub-controllers
        this.pathRenderer = null;
        this.nodeManager = null;
        this.cameraController = null;
        this.environmentManager = null;

        // Cinematic journey spine (director + audio + optional debug overlay).
        this.director = null;
        this.audioReactor = null;
        this.debugOverlay = null;
        this.atmosphere = null; // Director-driven global atmosphere.
        this.corridorField = null; // Parallax mid/far corridor depth filler (void fix).
        this.thresholdDirector = null; // Authored chapter breaches.

        // Enhanced post-processing
        this.postProcessingStack = null;
        this.aaaPostActive = false; // Cinematic OdysseyFallbackPipeline toggle.
        this.qualityName = 'High';
        this.targetFrameRateOption = options.targetFrameRate;
        this.targetFrameRate = readOdysseyTargetFrameRate(this.targetFrameRateOption);
        this.adaptiveTargetFrameRate = readOdysseyAdaptiveFrameRate(this.targetFrameRate);

        // GPU-loss resilience (coordinator-registered in initRenderer; see
        // gpu-loss-coordinator.js — Odyssey migration noted there).
        this._gpuMonitorUnsub = null;
        this._gpuSurfaceUnregister = null;

        // State
        this.isActive = false;
        this.isRenderingPaused = false;
        // Set once by dispose(). Every self-rescheduling loop checks it: isActive ===
        // false also means "parked", so a disposed board used to keep polling (and
        // stay reachable, with its whole scene) for the rest of the session.
        this._disposed = false;
        this.animationFrameId = null;
        this.time = 0;
        this.selectedLevelId = null;
        this.hoveredLevelId = null;

        // Quality
        this.qualityPreset = QUALITY_PRESETS.High;

        // Event callbacks
        this.onLevelSelect = null;
        this.onLevelHover = null;
        this.onEmptyClick = null; // Called when clicking on empty space (no node)
        this.onChapterArrival = null; // Called when scrolling arrives in a chapter

        // Raycaster for interaction
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        // Background elements
        this.stars = null;

        // Interaction/performance tracking
        this.lastInteractionAt = performance.now();
        this.backgroundLoadQuietWindowMs = 700;
        // Frame-health backpressure for speculative background work (chapter creation / prewarm /
        // render-warm). A rolling EMA of the RAW (pre-clamp) frame time: a heavy background build is
        // itself a multi-hundred-ms frame spike, so the EMA jumps and the shared gate closes until
        // the board renders smoothly again → builds self-space instead of back-to-back-freezing the
        // visible board (the post-reveal "feels frozen ~45s" jank). RAW (not the 50ms-clamped delta)
        // so a real build spike is distinguishable from a genuinely slow machine.
        this.frameMsEma = 16.7; // ~60fps seed
        // The map draws at the Target Frame Rate (animate()). Display refreshes are timed apart from
        // drawn frames: the slowest refresh since the last draw is what the adaptive quality judges.
        this._framePacer = createFramePacer();
        this._lastTickAt = 0;
        this._slowestTickMs = 0;
        this.frameHealthBudgetMs = 33; // ~30fps floor; above this, pause speculative bg work
        this._bgGateBlockedSince = 0; // starvation escape: force one pass after a long block

        // ── Adaptive quality (Wave 2). One controller owns the whole degrade ladder:
        // Tier 0 resolution (subsumes the old inline QW2 DRS call — there is no longer a
        // second competing resolution controller), Tier 1 bloom, Tier 2 post extras. It
        // reacts to MEASURED frame time, sheds cheapest-first, restores slowest-first, with
        // hysteresis. `_drs` is kept ONLY as the live render-scale the resize paths read
        // (initRenderer / onResize / _applyRenderScale); the controller is the brain and the
        // single source of truth for whether/when the scale changes. `renderScale` here is
        // the per-preset CEILING; the controller rides between it and the policy floor.
        this._drs = {
            renderScale: 1, // current live render scale (1 = full per-tier odyssey cap).
            baselineRenderScale: 1, // ceiling the adaptive controller rides back up to.
        };
        this.adaptiveQuality = new OdysseyAdaptiveQuality({
            enabled: this.adaptiveQualityEnabled,
            targetFrameRate: this.adaptiveTargetFrameRate,
            windowSize: DRS_FRAME_WINDOW,
            evalIntervalMs: DRS_EVAL_INTERVAL_MS,
            baselineRenderScale: this._drs.baselineRenderScale,
            renderScale: this._drs.renderScale,
            // Tell the controller the floor THIS board clamps to, or it burns whole cooldowns
            // proposing steps _applyRenderScale silently discards (36 s of dead recovery).
            resolutionFloor: ODYSSEY_RENDER_SCALE_FLOOR,
            evaluateResolution: evaluateDynamicResolutionAdjustment,
            // A step down costs a stall of its own here (the sharpen nesting recreates every
            // scene pipeline), so it waits for pressure that lasts (2026-10-19).
            requireSustainedPressure: true,
        });
        // Reused ctx for the per-frame adaptive update (NO per-frame allocation). applyRenderScale
        // is bound once; pipeline is refreshed lazily in the loop (it is built after this).
        this._adaptiveCtx = {
            applyRenderScale: (scale) => this._applyRenderScale(scale),
            pipeline: null,
            targetFrameRate: this.adaptiveTargetFrameRate,
        };
        this._perfCounters = {
            calls: 0,
            triangles: 0,
            geometries: 0,
            textures: 0,
            programs: 0,
        };
        this._perfSpikeContextCollector = null;
        this._warmupStats = null;
        this._bgRenderWarmStarted = false;
        this._bgRenderWarmComplete = false;
        /** performance.now() until which the adaptive quality sits out (holdAdaptiveQuality); 0: none. */
        this._adaptiveHoldUntil = 0;
        this._backgroundChapterLoadingStarted = false;
        this._backgroundChapterLoadingTimer = null;
        this._backgroundStartupChapterIds = null;

        // ── Per-frame work gating / throttle state (Batch5).
        // Position-derived work (visibility/blend-state/corridor parallax) is throttled to
        // ~30Hz when the camera is settled and no seam is active; time-driven uniform ticks
        // (env.update / pathRenderer / atmosphere drift) stay at 60Hz.
        this.positionWorkIntervalMs = 33; // ~30Hz cap for position-derived work when settled.
        this.lastPositionWorkAtMs = 0;
        this.lastActiveChapter = 1; // last resolved active chapter (gates BH ch7 work).
        this.cameraSettledThreshold = 0.0008;
        // Player-driven scroll velocity (progress units/sec) below which background work may run.
        // Compared against travelModel.inputVelocity, which excludes the cinematic auto-drift —
        // see _isScrollIdle for why the positional test cannot be used for this.
        this.scrollIdleThreshold = 0.004;
        // Travel gate (opt-in `?odysseyTravelGate=1`) — see _updateTravelFrontier.
        this._travelGateEnabled = readBooleanUrlFlag('odysseyTravelGate');
        // RETIRED BY THE r185 DRAIN REWORK: the background drain no longer runs compileAsync
        // batches (unsafe on r185 — see warmup/post-target-compile.js) and render-warms exactly
        // one chapter per tick, so this knob currently drives nothing. Field + flag kept so the
        // registry stays stable and a future batched warm can re-adopt it.
        this._prewarmConcurrency = Math.max(
            1,
            Number.parseInt(readUrlValue('odysseyPrewarmConcurrency'), 10) || 3,
        );
        this._frontierHoldSince = 0;
        // Release a stuck hold quickly. This is a UX judgement, not a safety margin: a player
        // pushing against the frontier would rather take one hitch than be unable to move, so the
        // window is short. 2.5s still lets a nearly-ready chapter land without the player noticing.
        this._frontierHoldReleaseMs = Number.parseFloat(readUrlValue('odysseyTravelGateReleaseMs')) || 2500;
        this.globalEnvProgressThreshold = 0.0005;
        this.globalEnvMaxIntervalMs = 33;
        this.lastGlobalEnvUpdateTime = 0;
        this.lastGlobalEnvUpdateProgress = Number.NaN;
        this.globalAmbientLight = null;
        this.prewarmQueue = [];
        this.queuedPrewarmChapters = new Set();
        this.isPrewarming = false;
        this.prewarmDrainTimer = null;
        this.pendingChapterLoads = new Set();
        this.selectionSequence = 0;
        this.activeSeamBoundaryId = null;
        this.seamMusicBoundaryId = null;
        // WAVE 5: the 2->3 stinger is deferred from ecotone entry and released the frame the
        // eye breaks the surface (ODYSSEY_BREACH_P). Null when nothing is pending.
        this._pendingBreachStinger = null;
        this.lastCameraProgress = 0;
        this.levelData = [];
        this.progressData = null;
        this.layoutEditor = null;
        this.presentationLayout = derivePresentationLayout();
        this.interactionAttached = false;
        // Debounce resize to prevent F11/fullscreen freeze from sync GPU ops
        this._resizeTimer = null;
        const debouncedResize = () => {
            clearTimeout(this._resizeTimer);
            if (this._disposed) return;
            this._resizeTimer = setTimeout(() => this.onResize(), 150);
        };
        this.boundHandlers = {
            mousemove: this.onMouseMove.bind(this),
            // The look around comes back to rest when the mouse leaves the map: out of the window,
            // and onto the map's own panels too. (It used to stay where it was over a panel. But the
            // look is measured from the free frame's middle now, so the card's edge is a full turn
            // to the right: reaching for Play would leave the view turned 16 degrees off the orb
            // for as long as the cursor sat on the card.)
            mouseleave: () => {
                this.cameraController?.restLook?.();
            },
            click: this.onClick.bind(this),
            wheel: this.onWheel.bind(this),
            touchstart: this.onTouchStart.bind(this),
            touchmove: this.onTouchMove.bind(this),
            touchend: this.onTouchEnd.bind(this),
            resize: debouncedResize,
        };

        console.log('[OdysseyBoard] Controller created');
    }

    // =============================
    // Lifecycle
    // =============================

    /**
     * Start the One World's boot bake for the board a mode entry is about to build, ahead of the
     * entry's prologue (the loading cover's paint, the board track, the board's construction).
     * The board's own request in initialize() is then handed the same bake: the loader keeps the
     * session's bake, and this builds the request exactly as initialize() does, from the same
     * level presentations, path layout and quality. Never throws; the board starts its own bake
     * if this could not.
     * @param {{getAllLevelPresentations?: Function, getPresentationLayout?: Function}} levelRegistry
     * @returns {?object} the bake handle, or null when it could not start
     */
    static prestartWorldBake(levelRegistry) {
        try {
            const levelData = levelRegistry?.getAllLevelPresentations?.() ?? [];
            setOdysseyPathLayout(derivePresentationLayout(levelData, levelRegistry?.getPresentationLayout?.() ?? null));
            return startWorldBake(worldBakeRequest(readWorldBuildOptions(readOdysseyQualityProfile().tier)));
        } catch (error) {
            console.warn('[OdysseyBoard] could not start the world bake early:', error?.message || error);
            return null;
        }
    }

    /**
     * Initialize the odyssey board
     * Structured to yield to the main thread between heavy steps
     * so the loading overlay CSS animations stay smooth.
     *
     * @param {Object} levelData - Level configurations
     * @param {Object} progressData - Player progress data
     */
    async initialize(levelData, progressData, presentationLayout = null) {
        console.log('[OdysseyBoard] Initializing...');
        const trace = createStartupTrace();
        this._startupTrace = trace;
        this.presentationLayout = derivePresentationLayout(levelData, presentationLayout, this.layoutOverride);
        this.levelData = applyOdysseyLayoutToLevels(levelData, this.presentationLayout);
        this.progressData = progressData;
        setOdysseyPathLayout(this.presentationLayout);

        // Get quality settings: as the themes read theirs (odyssey-quality-profile.js). What a
        // board is built with is kept, so a later change of tier or antialiasing is seen
        // (needsQualityRebuild); the render scale follows live (_refreshQualitySettings).
        this._builtQuality = readOdysseyQualityProfile();
        const quality = this._builtQuality.tier;
        this.qualityPreset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.High;
        this.qualityName = quality;
        this._readFrameRateTargets();
        this._syncResolutionFloor();
        this._listenForQualitySettings();

        // STARTUP OPTIMIZATION fallback: ?odysseySerialInit=1 restores the old fully-serial
        // create→compile chain (insurance against a driver that misbehaves when pipeline
        // compiles are launched in parallel).
        const serialInit = new URLSearchParams(window.location.search).get('odysseySerialInit') === '1';

        // Item 2.1: start the One World bakes NOW — before the renderer's requestAdapter/
        // requestDevice wait, chapter 1's creation, the path and the nodes — in a Worker (or the
        // synchronous twin on its first await). Every input is already known here; the world is
        // assembled after the nodes from the landed arrays (world/odyssey-world-bake-loader.js).
        // The loader keeps the session's bake (and, in a production build, a copy across
        // launches), so a re-entry, or the mode's start of it at activation
        // (OdysseyBoardController.prestartWorldBake), is handed the same bake here.
        this._worldBakeOptions = this.oneWorldEnabled ? this._readWorldBuildOptions() : null;
        this._worldBake = this.oneWorldEnabled ? startWorldBake(worldBakeRequest(this._worldBakeOptions)) : null;
        if (this._worldBake) {
            const lane = this._worldBake.viaWorker ? 'worker' : 'sync twin';
            trace.event(`world-bake started (${this._worldBake.reused ? 'already started this session' : lane})`);
        }
        // Chapter 1's lava lake samples a noise bake of its own (its kept copy, or a worker's
        // bake), which started only when the lake was made, and nothing waited for it: a reveal
        // fast enough showed the lake flat until it landed (perf audit 2026-10-28). Started here,
        // with the world's, when chapter 1 is built before the reveal; the reveal waits for it below.
        // (A page without workers would bake it here, on the main thread: it is left to the lake.)
        this._lakeBake = typeof Worker !== 'undefined' && this._startupBuildsChapter(1) && lakeNoiseBakeEnabled()
            ? startLakeNoiseBake()
            : null;
        // (Chapter 1's fixed arrays, kept across launches, are read from here too, 2026-12-12:
        // they land while the renderer's device is made. earth-core-kept-arrays.js.)
        startEarthCoreKeptRead();

        // ─── Step 1: Lightweight Three.js shell (very fast) ───
        trace.begin('renderer');
        await this.initRenderer();
        // Detect the GPU's KTX2 transcode target now that the renderer exists, so chapter
        // GLBs with KTX2 textures load (no-op for the current uncompressed assets).
        setOdysseyGltfRenderer(this.renderer);
        this.initScene();
        this.initCamera();
        this.createStarfield();
        // Post pipeline is created BEFORE the chapter prewarms (it depends only on
        // renderer/scene/camera): the chapters always render THROUGH the post PassNode's
        // HalfFloat/MRT target, so every prewarm compileAsync below binds that target —
        // building the pipelines that are actually used live, asynchronously, instead of
        // letting them compile SYNCHRONOUSLY inside the warm-up renders (the loading
        // freeze + the bulk of the remaining startup time).
        this.setupPostProcessing();
        trace.end('renderer');

        // Yield — let the loading overlay breathe (a TASK, not two frames: item 2.4)
        await this._yieldTask();

        // ─── Steps 2+3: Create chapter environments, compiling in PARALLEL ───
        // Default startup creates and warms the whole journey to prevent first-visit hitches.
        // Capture sessions can pass ?odysseyCaptureChapters=... to load only a local chapter
        // window and keep weak GPUs out of the TDR danger zone. Overlapped launches are safe
        // because compileGroupThroughPost holds ONE refcounted post-target binding across all
        // concurrent awaits (r185: node builds are deferred and read live renderer state, so
        // the binding must outlive every compile); the pool barrier sits before the warm-up
        // replay.
        this.environmentManager = new ChapterEnvironmentManager(this.scene, this.renderer, {
            chapterPositions: this.presentationLayout.chapterPositions,
            chapterLOD: this.chapterLodEnabled,
            // Tune the fast-scroll velocity threshold in-game: ?odysseyLodFastSpeed=0.004 (higher =
            // only VERY fast scrolls drop detail; lower = medium scrolls do too). Default 0.00065
            // (must stay below the ~0.00103/frame reachable at the 0.062 maxScrollVelocity cap).
            lodFastThreshold: Number.parseFloat(readUrlValue('odysseyLodFastSpeed')) || undefined,
        });
        this.environmentManager.configureChapterBuilds(this._chapterBuildGate());

        // TRACE BLIND SPOT FIX (masterplan F5): the ~1.2s One World build used to sit in the
        // untraced gap between 'renderer' and 'creates', so the startup summary's parts never
        // added up to its total and the cost was mis-attributed. Named span so regressions in
        // the world build are visible in every [OdysseyStartup] line.
        // Item 2.1 (2026-08-21): the One World is built AFTER the nodes — see the 'world' span
        // below. Its bakes started before the renderer (this._worldBake) and land while the
        // renderer, chapter 1, the path and the nodes are built.
        const compilePool = [];
        this._compilePool = serialInit ? null : compilePool;
        this._compileTimings = {}; // OD-05 scoping: per-item compile ms, emitted after the barrier
        trace.begin('creates');
        this.environmentManager.qualitySettings = {
            ...this.environmentManager.qualitySettings,
            particleCount: this.qualityPreset.particleCount,
            qualityTier: this.qualityName, // chapters gate their cost on it (shared/odyssey-quality-tier.js)
        };
        const chapterPositions = this.presentationLayout.chapterPositions || [];
        const totalChapters = Math.max(
            1,
            chapterPositions.length > 0 && chapterPositions[chapterPositions.length - 1] >= 0.999
                ? chapterPositions.length - 1
                : (chapterPositions.length || 8),
        );
        const allChapterIds = Array.from({ length: totalChapters }, (_, index) => index + 1);
        let startupChapterIds = allChapterIds;
        let startupScopeLabel = '';
        // When restricted to a subset, the warm-up must also restrict to it (else it scrolls
        // into deferred chapters and lazily creates them). null = warm the full journey.
        this._activeStartupChapterIds = null;
        if (this.restrictStartupChapterLoading) {
            startupChapterIds = parseChapterIdList(this.captureChapterIds, totalChapters);
            startupScopeLabel = ' (capture scoped)';
        } else if (this.startupChapterWindow && this.backgroundChapterLoadingEnabled) {
            // Only window when background loading is on, so the deferred chapters WILL load.
            const windowed = this.startupChapterWindow
                .filter((id) => Number.isFinite(id) && id >= 1 && id <= totalChapters);
            if (windowed.length > 0 && windowed.length < allChapterIds.length) {
                startupChapterIds = Array.from(new Set(windowed)).sort((a, b) => a - b);
                startupScopeLabel = ` (eager window; ${allChapterIds.length - startupChapterIds.length} deferred to background)`;
                this._activeStartupChapterIds = startupChapterIds;
            }
        }
        console.log(`[OdysseyBoard] Startup chapter set: ${startupChapterIds.join(', ')}${startupScopeLabel}`);

        // A2 EXPERIMENT (?odysseyLightsFirst=1, default OFF): hoist the global atmosphere
        // light rig + build ALL chapter environments (reparenting every chapter's lights into
        // the persistent rig) BEFORE launching any chapter compileAsync, so each prewarm
        // specializes on the FINAL scene light set. The persistent rig "keeps the light set
        // constant" only once every chapter is created — the default interleaved loop compiles
        // chapter 1 before chapters 2..8's lights exist, so the first real render re-specializes
        // the lit pipelines on the grown light-set hash (the ~5.5s/chapter warm suspect). Two
        // passes are required: a single interleaved pass can't see the not-yet-created chapters'
        // lights. Opt-in until a cold Electron boot A/B confirms the win (warm Dawn cache hides
        // the compile cost, so this can only be measured cold).
        const lightsFirst = this.aaaPostActive && readBooleanUrlFlag('odysseyLightsFirst');
        // 2026-08-21 — the atmosphere rig hoist is the DEFAULT now (`?odysseyLightsLate=1` restores
        // the old order for A/B). The A2 experiment could never be proven because three other
        // light-set changes (chapters 6/7/8 created in the background, each reparenting new
        // lights) re-created every pipeline anyway; the chapter light pool (2.9) removed those,
        // and the per-pipeline instrument then showed exactly ONE remaining re-creation wave —
        // ~50 sync createRenderPipeline calls on the first live post frame — whose only cause
        // left is this rig being born in setupDirector() after the compile barrier. The
        // two-pass compile ordering below is no longer needed for a constant light set and
        // stays opt-in.
        if (this.aaaPostActive && !readBooleanUrlFlag('odysseyLightsLate')) {
            this._createAtmosphereLightRig();
        }

        if (startupChapterIds.includes(1)) await earthCoreKeptAnswer(); // (in hand long before, as a rule)
        /* eslint-disable no-await-in-loop */
        for (const ch of startupChapterIds) {
            const createStart = performance.now();
            await this.environmentManager.createChapterEnvironment(ch);
            const createMs = performance.now() - createStart;
            // Diagnostic: surface unusually heavy CPU bakes so the trace pinpoints which
            // chapter to optimize next (only logs outliers — no per-boot spam).
            if (createMs > 150) {
                trace.event(`create ch${ch} took ${Math.round(createMs)}ms`);
            }
            // Default path: launch this chapter's compile immediately (interleaved with the
            // next chapter's create). In lightsFirst mode, defer ALL compiles to pass 2 below.
            if (!lightsFirst) {
                if (serialInit) {
                    await this._prewarmChapterEnvironment(ch);
                } else {
                    compilePool.push(this._timedCompile(`ch${ch}`, this._prewarmChapterEnvironment(ch)));
                }
            }
            await this._yieldTask();
        }
        if (lightsFirst) {
            // Pass 2 — the full light set (atmosphere + every chapter's reparented lights) is
            // now resident, so every chapter pipeline compiles against the light-set hash it
            // will actually render with. No first-render re-specialization.
            for (const ch of startupChapterIds) {
                if (serialInit) {
                    await this._prewarmChapterEnvironment(ch);
                } else {
                    compilePool.push(this._timedCompile(`ch${ch}`, this._prewarmChapterEnvironment(ch)));
                }
                await this._yieldTask();
            }
        }
        /* eslint-enable no-await-in-loop */
        this.environmentManager.updateVisibility(this.environmentManager.cameraProgress, { mode: 'progress' });

        // LEVER 2 — hand residency to the manager once the startup window is built. The
        // onRecreated hook re-queues prewarm + an offscreen render-warm so a chapter re-entering
        // the window is GPU-ready before it draws (no first-visit compile hitch on re-approach).
        if (this.chapterEvictionEnabled && this.environmentManager) {
            this.environmentManager.setChapterEviction({
                enabled: true,
                window: this.chapterEvictionWindow,
                onRecreated: (chapterId) => {
                    const env = this.environmentManager.environments.get(chapterId);
                    if (env) env._renderWarmed = false;
                    this._queueChapterPrewarm(chapterId);
                    if (env && this.isActive) {
                        // Warm AFTER the async prewarm compile resolves. Rendering synchronously in
                        // the SAME tick we queued the prewarm is a GUARANTEED (not merely racy)
                        // setPipeline(undefined) throw — the same warm-render-beats-compile bug the
                        // background sweep now guards (compileAsync leaves .pipeline undefined until
                        // its promise resolves). Defer with a bounded prewarmed-poll.
                        this._deferRenderWarm(chapterId, env, 0);
                    }
                },
            });
        }
        trace.end('creates');

        // ─── Step 4: Build path ───
        // Diegetic per-chapter path is part of the default cinematic journey.
        trace.begin('path');
        this.pathRenderer = new OdysseyPathRenderer(this.scene, { aaa: this.cinematicJourneyActive });
        await this.pathRenderer.buildPath({
            ...ODYSSEY_PATH_DATA,
            controlPoints: this.presentationLayout.controlPoints,
            chapterPositions: this.presentationLayout.chapterPositions,
        });
        trace.end('path');

        await this._yieldTask();

        // ─── Step 5: Create level nodes (55 nodes) ───
        trace.begin('nodes');
        this.nodeManager = new LevelNodeManager(this.scene, this.pathRenderer.pathCurve);
        this.nodeManager.setCamera(this.camera);
        // Node focal hierarchy + per-world shells ride the same always-on spine.
        this.nodeManager.setAAAVisualsEnabled(this.cinematicJourneyActive);
        // ONE WORLD Wave 3: level orbs consult the CPU mirror of the drawn ground, so a node
        // can never sit inside a rise the shader displaced above the spline. Act II only —
        // outside it the chapters own their ground, and Ch1's nodes are UNDER the terrain.
        if (this._worldBake) {
            // Item 2.1: the height mirror comes straight from the relief stage — the first the
            // worker posts — so the nodes never wait for the whole world. A failed bake leaves
            // the nodes unseated exactly as a failed world build did; the world step below
            // then bakes synchronously and reports the failure.
            try {
                const relief = await this._worldBake.relief;
                trace.event(`world-bake relief landed +${Math.round(performance.now() - this._worldBake.startedAt)}ms`);
                const cp = this.presentationLayout.chapterPositions;
                this.nodeManager.setGroundSampler(makeReliefSampler(relief), {
                    clearance: 7,
                    rangeStart: cp[1],
                    rangeEnd: cp[5],
                });
            } catch (error) {
                console.warn('[OdysseyBoard] world bake (relief) failed before the nodes:', error?.message || error);
            }
        }
        await this.nodeManager.createNodes(this.levelData, this._yieldTask.bind(this));
        this.nodeManager.updateFromProgress(this.progressData);
        // The ribbon's lit frontier starts at the furthest unlocked node (not at 0).
        this._syncPathFrontier(this.progressData);
        this._publishJourneyChart();

        // A/B lever, applied HERE so it works on its own (fixed 2026-08-12). It used to be
        // read only inside _sampleGpuProfile, i.e. ?odysseyHideLevelNodes=1 was a silent
        // no-op unless ?odysseyGpuProfile=1 was also passed — so anyone running the
        // comparison by hand from the URL measured two identical frames and concluded the
        // level nodes were free.
        if (this.hideLevelNodes) this.nodeManager.setAllVisible(false);

        trace.end('nodes');

        trace.begin('world');
        if (this.oneWorldEnabled) {
            // A failed world must never be able to brick boot: the failure mode that cost a
            // capture cycle here was a silent throw inside init, which just hangs bootstrap with
            // no diagnostic. It is logged, the player is told, and the journey plays on.
            try {
                const { weakLane } = this._worldBakeOptions ?? this._readWorldBuildOptions();
                // Landed bakes (or the synchronous twin's); a bake that failed outright falls
                // through to createOdysseyWorld's own synchronous bakes via prebaked = null.
                let prebaked = null;
                if (this._worldBake) {
                    try {
                        prebaked = await awaitWorldBake(this._worldBake);
                        seedNoiseFields(prebaked.textures?.noise); // (ahead of the director and the sky)
                        const waited = Math.round(performance.now() - this._worldBake.startedAt);
                        const timings = JSON.stringify(prebaked.ms)
                            + (prebaked.timeline ? ` timeline ${JSON.stringify(prebaked.timeline)}` : '');
                        trace.event(`world-bake landed (${prebaked.source}) +${waited}ms ${timings}`);
                    } catch (error) {
                        console.warn('[OdysseyBoard] world bake failed; baking on the main thread:', error?.message || error);
                    }
                }
                this.oneWorld = createOdysseyWorld({
                    prebaked,
                    quality: weakLane ? 'low' : 'high',
                    // The forest's tiers (FOREST_TIERS): where its near trees hand over to pictures,
                    // and how many cards each draws.
                    qualityTier: this.qualityName,
                    // ...and whether its leaves' edges can be softened by MSAA coverage.
                    sceneMultisampled: this._builtQuality?.sceneSamples !== 0,
                    // The post stack owns exposure and applies ACES after it, so the world
                    // must not apply exposure a second time, and must hand over scene-linear
                    // values rather than the display-referred palette the playground wants.
                    applyExposure: ONE_WORLD_APPLY_EXPOSURE,
                    outputScale: ONE_WORLD_OUTPUT_SCALE,
                    outputSaturation: ONE_WORLD_OUTPUT_SATURATION,
                    // Inside the board camera's 9,000 far plane, and inside the shipped
                    // r=4000 atmosphere backstop so the world's sky paints in front of it.
                    skyRadius: ONE_WORLD_SKY_RADIUS,
                    // The weather opens where the wall clock stands (world/odyssey-weather-clock.js),
                    // so a session does not start on the last one's weather. The playgrounds leave
                    // it at the world's 0, where a pinned `?t=` shot repeats.
                    weatherPhase: (Date.now() / 1000) % 7200,
                    // BISECT LEVER: ?odysseyWorldNoClouds=1 takes the sky's clouds away (world/odyssey-clouds.js).
                    clouds: !readBooleanUrlFlag('odysseyWorldNoClouds'),
                    // Bisect lever for the painted-water plan's Wave 0: ?odysseyWorldNoWater=1
                    // removes the sea plate entirely. The water is one ungated DoubleSide
                    // transparent clipmap drawing across the whole act window and NOTHING in
                    // the tree could switch it off, so its total cost had never been measured
                    // — and an unmeasured cost cannot fund a water package (ADR-0016).
                    water: !readBooleanUrlFlag('odysseyWorldNoWater'),
                    // Rollback lever: ?odysseySeaTwoShaders=1 builds the sea's shader once
                    // for each of its two passes, as before 2026-12-10.
                    seaOneShader: !readBooleanUrlFlag('odysseySeaTwoShaders'),
                    // Rollback lever: ?odysseyCloudShadowsCold=1 works the clouds' shadows'
                    // footprints out in the frame that first draws them, as before 2026-12-10.
                    cloudShadowsWarm: !readBooleanUrlFlag('odysseyCloudShadowsCold'),
                    // Bisect lever for the Act II forest plan's Wave 0a:
                    // ?odysseyWorldNoForest=1 removes the forest entirely. Exactly the same
                    // argument as the water lever above, and the forest is the larger unpriced
                    // system of the two — 15,427 trees in 40 chunks, never once measured as a
                    // differential because nothing could turn it off. Opt-OUT (the forest
                    // ships), so `no-forest` REMOVES and forestMs is baseline minus
                    // configuration. docs/ODYSSEY_ACT2_FOREST_PLAN_2026-08.md §5 Wave 0a.
                    forest: !readBooleanUrlFlag('odysseyWorldNoForest'),
                    // Ground plan Wave 0a — the ground's own pricing lever, opt-IN and
                    // shipping nothing: ?odysseyWorldFlatGround=1 keeps every triangle and
                    // every draw and withholds only the ground's fragment mesostructure, so
                    // `baseline - flat-ground` prices the stack the overhaul spends against.
                    // The ground could not use the forest's or water's shape (never built) —
                    // the clipmap IS the world, so removing it measures a different scene.
                    // docs/ODYSSEY_ACT2_GROUND_PLAN_2026-08.md §5 Wave 0a.
                    flatGround: readBooleanUrlFlag('odysseyWorldFlatGround'),
                    // The rail-visibility cull SHIPS (it removes only trees no camera can ever
                    // see, measured at 0.00% of pixels across four stations). ADR-0015:
                    // `?odysseyWorldNoVisCull=1` puts every tree back, so a suspected hole is
                    // attributable in one reload rather than unfalsifiable.
                    visibilityCull: !readBooleanUrlFlag('odysseyWorldNoVisCull'),
                    // The wild horses' meadow kept open; `?odysseyNoMeadowClearing=1` restores it.
                    meadowClearing: !readBooleanUrlFlag('odysseyNoMeadowClearing'),
                    // EXPERIMENT: `?odysseyForestLod=hero` pins every tree to the hero tier so
                    // the look can be FELT in the real game. Costs ~18 ms of forest on the
                    // integrated lane against a 10.6 ms whole-frame budget, so it is a test
                    // lever and not a quality option. Accepts hero | mid | far.
                    forestLod: (() => {
                        const v = readUrlValue('odysseyForestLod');
                        return ['hero', 'mid', 'far'].includes(v) ? v : null;
                    })(),
                    // THE SEA OF CLOUDS under chapter 5's evening (world/odyssey-cloud-sea.js).
                    // BISECT LEVER: ?odysseyNoCloudSea=1.
                    cloudSea: !readBooleanUrlFlag('odysseyNoCloudSea'),
                    // Seat the Ch2 god-ray shafts along the real rail's submerged stretch — the
                    // SAME 48 plain points the bake used (item 2.1), so the worker's cloud LOD
                    // promotion and the main thread's seating agree.
                    seaCrossing: getOdysseySeaCrossing(ODYSSEY_SEA_LEVEL),
                    railSamples: this._worldBakeOptions?.railSamples ?? Array.from(
                        { length: 48 },
                        (_, i) => getOdysseyWorldRailPointAt(i / 47),
                    ),
                });
                this.scene.add(this.oneWorld.group);
                console.log('[OdysseyBoard] One World enabled —', JSON.stringify(this.oneWorld.stats));
            } catch (error) {
                console.error('[OdysseyBoard] One World failed to build; playing on without it', error);
                this._abandonOneWorld(error);
            }
        }
        trace.end('world');

        await this._yieldTask();

        // ─── Step 6: Camera, post-processing, lighting, interaction ───
        // The map opens where the reveal orb parks (the next orb to play), not at orb 1: the
        // eager chapters, the warm-up and the opening music are all that orb's chapter's.
        const revealSeat = this._resolveRevealSeat();
        if (revealSeat) this.lastActiveChapter = revealSeat.chapter;
        this.cameraController = new OdysseyCameraController(
            this.camera,
            this.pathRenderer.pathCurve,
            {
                levelPositions: this.presentationLayout.levelPositions,
                chapterPositions: this.presentationLayout.chapterPositions,
                startPosition: revealSeat?.parkProgress ?? this.presentationLayout.levelPositions[0] ?? 0,
                getReducedMotion: this.getReducedMotion,
                // Tune scroll FEEL in-game. scrollSpeed = sensitivity (the primary mousepad "too
                // fast" lever): ?odysseyScrollSpeed=0.04 (slower) .. 0.15 (old). Default 0.072.
                // maxScrollVelocity = the hard-flick cap: ?odysseyMaxScroll=0.03 .. 0.4. Default 0.062.
                scrollSpeed: Number.parseFloat(readUrlValue('odysseyScrollSpeed')) || undefined,
                maxScrollVelocity: Number.parseFloat(readUrlValue('odysseyMaxScroll')) || undefined,
            },
        );
        // The journey's end rise over the roofs (JOURNEY_END_RISE) needs the full-width city:
        // Low builds four tower banks, and from up there its ground's edges showed.
        this.cameraController.journeyEndRise = pickByQualityTier(this.qualityName, { high: true, low: false });

        // Optimization: Link camera LUT evaluator to node manager to avoid redundant spline calls
        if (this.nodeManager && this.cameraController) {
            this.nodeManager.setPathEvaluator((t, pos) => {
                const { position } = this.cameraController.getPathDataAt(t, pos);
                return position;
            });
        }

        // Connect chapter change events to camera for FOV pulse and post-processing effects
        if (this.environmentManager && this.cameraController) {
            this.environmentManager.setOnChapterChange((chapterId, previousChapter) => {
                this.cameraController.onChapterChange(chapterId);
                this._syncChapterMusic(chapterId);
                this.onChapterArrival?.({
                    chapterId,
                    previousChapter,
                    profile: getChapterProfile(chapterId),
                });
                if (this.cinematicJourneyActive) {
                    this.director?.onChapterEnter(chapterId, previousChapter);
                    // (The 1.45 s wall-clock vista beat that fired here is now position-driven:
                    // _handleChapterSeam passes its strength with the seam phase every frame.)
                }
                console.log(`[OdysseyBoard] Chapter transition: ${previousChapter} → ${chapterId}`);
            });
        }

        if (this.environmentManager) {
            this.environmentManager.updateVisibility(
                this.cameraController.getCurrentPosition(),
                { mode: 'progress' },
            );
        }

        trace.begin('post+director');
        this.setupLighting();
        await this.setupDirector();
        trace.end('post+director');

        // Frame the reveal orb now that the director exists (its lens is part of the framing).
        // The default fast start frames it before the warm-up, so the warm-up draws the frame
        // the player will see; the opt-in sweeps move the camera along the rail, which a close-up
        // ignores, so they frame it after.
        const seatBeforeWarm = !!revealSeat && this._fastStart && !this._motionWarm;
        if (seatBeforeWarm) this._seatRevealOrb(revealSeat);

        await this._yieldTask();

        if (this.editorMode) {
            await this.initializeLayoutEditor();
        }

        // ─── Step 7: Interaction + compile barrier + warm-up + start render loop ───
        this.setupInteraction();
        this._registerPerfMonitorHooks();

        // Barrier: every chapter (and corridor/breach) compileAsync launched above must
        // land before the warm-up replay, so warm renders never serialize on a compile.
        trace.begin('compiles');
        await Promise.all(compilePool);
        this._compilePool = null;
        trace.end('compiles');
        // OD-05 scoping: emit the per-item compile breakdown. The barrier duration is the MAX
        // label; deferring the long-pole neighbor (vs the focus chapter) is the OD-05 win, so
        // this number is what justifies (or kills) the focus-only barrier split.
        const compileBreakdown = Object.entries(this._compileTimings)
            .sort((a, b) => b[1] - a[1])
            .map(([label, ms]) => `${label}=${ms}`)
            .join(' ');
        if (compileBreakdown) trace.event(`compile-breakdown ${compileBreakdown}`);

        // Replay the journey once (behind the loader) so first-visit per-chapter costs
        // (compile-through-post, GPU upload, first update(), the breach) are paid now, not on
        // the first live transition into each new chapter.
        trace.begin('warmup');
        const warmPipelines = await this._beginCoveredWarmPipelines();
        await this._warmUpJourney();
        await this._endCoveredWarmPipelines(warmPipelines);
        trace.end('warmup');
        if (revealSeat && !seatBeforeWarm && !this._disposed) this._seatRevealOrb(revealSeat);

        // The lake's noise, if it has not landed yet: a moment more under the cover rather than a
        // flat lake on the reveal (bounded; a later one still lands, as it always did).
        if (this._lakeBake && !this._disposed) {
            trace.begin('lake');
            let timer;
            const landed = await Promise.race([
                this._lakeBake.then(() => true, () => true),
                new Promise((resolve) => { timer = setTimeout(() => resolve(false), LAKE_BAKE_REVEAL_WAIT_MS); }),
            ]);
            clearTimeout(timer);
            trace.end('lake');
            if (!landed) trace.event(`lake bake still running after ${LAKE_BAKE_REVEAL_WAIT_MS}ms; revealing`);
        }

        // dispose() during the build (mode exit, GPU-loss route-out, a Steam invite)
        // must win: activating here revived a torn-down board as a render loop over a
        // disposed renderer, plus the background loaders below.
        if (this._disposed) return;

        this.isActive = true;
        this._applyChapterMusic(this.openingMusicChapter || this.focusChapter || 1, { reason: 'odyssey-board-initial' });
        this.animate();
        if (this.backgroundChapterLoadingEnabled) {
            this._queueChapterPrewarm(2);
            this._backgroundStartupChapterIds = startupChapterIds.slice();
            this.startDeferredBackgroundLoading({
                delayMs: Number.parseFloat(readUrlValue('odysseyBackgroundLoadDelayMs')) || 1800,
            });
        }

        // After reveal, render-warm every chapter we did NOT warm pre-reveal — OFFSCREEN,
        // during idle — so the first live scroll-in never compiles on a visible frame. This
        // is what actually removes the first-visit hitch (the prewarm queue above only does
        // compileAsync, which does not pay the real first-render compile + GPU upload). Fixes
        // the hitch for chapters 4-8 in every mode, and for the deferred chapters in fast-start.
        this._startBackgroundRenderWarm();
        this._drainDeferredCompilesAfterReveal();

        trace.summary();
        console.log('[OdysseyBoard] Initialized successfully');
    }

    async initializeLayoutEditor() {
        // The editor is DEV-only (isOdysseyLayoutEditorEnabled). Guarding the import
        // statically lets production builds drop its 362 KB chunk (audit ODY-21).
        if (import.meta.env.DEV) {
            const { OdysseyLayoutEditor } = await import('./OdysseyLayoutEditor.js');
            this.layoutEditor = new OdysseyLayoutEditor(this);
            this.layoutEditor.initialize();
        }
    }

    /**
     * Yield to the main thread so CSS animations and repaints can happen.
     * Uses a double-rAF to guarantee a full frame is painted.
     * @private
     */
    _yieldToMain() {
        return new Promise((resolve) => {
            requestAnimationFrame(() => {
                requestAnimationFrame(resolve);
            });
        });
    }

    /**
     * A CHEAP yield for the CPU-only startup steps (plan item 2.4).
     *
     * {@link _yieldToMain} waits TWO animation frames. That is right where the yield paces GPU
     * work (the warm-up replay renders a frame per step), but the startup CPU steps — chapter
     * creates, the path, the 55 level nodes in batches of 5, the world hand-off — yield only so
     * the loading overlay can breathe, and they paid 2 frames each. During startup a frame is
     * 40–60 ms (chapter compiles and the world worker are in flight), so the 11 node batches
     * alone cost most of the ~1 s `nodes` bucket for < 50 ms of work.
     *
     * The overlay does not need those frames: its ring/star animations are pure CSS
     * `transform`/`opacity` keyframes (cinematic-loading-overlay.js:741-761), i.e.
     * compositor-driven, and they keep running while the main thread works. What a yield must
     * actually provide is a TASK boundary — the event loop then gets its rendering opportunity
     * and input is not stuck. `scheduler.yield()` (Chrome >= 129, so Electron 38) resumes at
     * continuation priority, ahead of ordinary posted tasks; a MessageChannel round-trip is the
     * fallback.
     * @returns {Promise<void>}
     * @private
     */
    _yieldTask() {
        const scheduler = typeof globalThis !== 'undefined' ? globalThis.scheduler : null;
        if (scheduler && typeof scheduler.yield === 'function') {
            return scheduler.yield();
        }
        return new Promise((resolve) => {
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
                channel.port1.close();
                resolve();
            };
            channel.port2.postMessage(null);
        });
    }

    async _syncGpuQueueForDiagnostics() {
        const queue = this.renderer?.backend?.device?.queue;
        if (typeof queue?.onSubmittedWorkDone !== 'function') return false;
        await queue.onSubmittedWorkDone();
        return true;
    }

    _registerPerfMonitorHooks() {
        const perf = typeof window !== 'undefined' ? window.perfMonitor : null;
        if (!perf?.setSpikeContextCollector) return;

        this._perfSpikeContextCollector = () => this._buildPerfContext({ spike: true });
        perf.setSpikeContextCollector(this._perfSpikeContextCollector);
    }

    _recordPerfCounters() {
        const perf = typeof window !== 'undefined' ? window.perfMonitor : null;
        if (!perf?.recordCounters || !this.renderer?.info) return;

        const { memory = {}, render = {}, programs } = this.renderer.info;
        this._perfCounters.calls = render.drawCalls ?? render.calls ?? 0;
        // FLICKER INSTRUMENT: the harness's content-match check compares ONE frame's draw
        // count per run, which cannot tell a per-frame flicker (frustum edge, timed visibility)
        // from a one-shot settling event (async build landing inside the window). Track the
        // range since the last __ODYSSEY_GPU_RESET__; min==max exonerates the steady state.
        const { calls } = this._perfCounters;
        if (this._drawCallsRange) {
            if (calls < this._drawCallsRange.min) this._drawCallsRange.min = calls;
            if (calls > this._drawCallsRange.max) this._drawCallsRange.max = calls;
        } else {
            this._drawCallsRange = { min: calls, max: calls };
        }
        this._perfCounters.triangles = render.triangles ?? 0;
        this._perfCounters.geometries = memory.geometries ?? 0;
        this._perfCounters.textures = memory.textures ?? 0;
        this._perfCounters.programs = Array.isArray(programs) ? programs.length : (programs ?? 0);
        perf.recordCounters(this._perfCounters);
    }

    _buildPerfContext({ spike = false } = {}) {
        const directorState = this.director?.getState?.() || null;
        const blendState = this.environmentManager?.getBlendState?.(
            this.cameraController?.getCurrentPosition?.() ?? 0,
        ) || null;
        const info = this.renderer?.info || {};
        const canvas = this.renderer?.domElement;
        const render = info.render || {};
        const memory = info.memory || {};
        const fallbackBackend = this.isWebGL ? 'webgl2' : 'unknown';

        return {
            source: 'odyssey',
            spike,
            warmupMode: this.warmupMode,
            targetFrameRate: this.targetFrameRate,
            adaptiveTargetFrameRate: this.adaptiveTargetFrameRate,
            detectedRefreshRate: readDetectedRefreshRate(),
            backend: this.isWebGPU ? 'webgpu' : fallbackBackend,
            quality: this.qualityName,
            activeChapter: directorState?.activeChapter ?? blendState?.activeChapter ?? this.lastActiveChapter,
            boundaryId: directorState?.boundaryId ?? blendState?.boundaryId ?? null,
            inSeam: !!(directorState?.inSeam || blendState?.inSeam),
            seamProgress: directorState?.seamProgress ?? blendState?.seamProgress ?? null,
            progress: this.cameraController?.getCurrentPosition?.() ?? null,
            settled: this._isCameraSettled(),
            pendingChapterLoads: this.pendingChapterLoads?.size ?? 0,
            prewarmQueue: this.prewarmQueue?.length ?? 0,
            isPrewarming: !!this.isPrewarming,
            bgRenderWarm: {
                started: !!this._bgRenderWarmStarted,
                complete: !!this._bgRenderWarmComplete,
                current: this._bgRenderWarmCurrent ?? null,
                pending: this._bgRenderWarmPending ?? 0,
            },
            adaptive: this.adaptiveQuality?.getState?.() ?? null,
            post: this.postProcessingStack?.getPerfState?.() ?? {
                active: !!this.postProcessingStack,
                bloomEnabled: this.postProcessingStack?._bloomAllowed ?? null,
                bloomScale: this.postProcessingStack?.bloomScale ?? null,
            },
            canvas: canvas ? {
                width: canvas.width,
                height: canvas.height,
                clientWidth: canvas.clientWidth,
                clientHeight: canvas.clientHeight,
            } : null,
            render: {
                calls: render.drawCalls ?? render.calls ?? 0,
                triangles: render.triangles ?? 0,
                timestamp: render.timestamp ?? null,
            },
            memory: {
                geometries: memory.geometries ?? 0,
                textures: memory.textures ?? 0,
            },
        };
    }

    getPerfSnapshot(extra = {}) {
        return {
            ...extra,
            timestamp: new Date().toISOString(),
            odyssey: this._buildPerfContext(),
            warmup: this._warmupStats,
            startupMeasures: performance.getEntriesByType?.('measure')
                ?.filter((entry) => entry.name.startsWith('odyssey:'))
                ?.map((entry) => ({
                    name: entry.name,
                    duration: Math.round(entry.duration),
                })) || [],
        };
    }

    _markInteraction() {
        this.lastInteractionAt = performance.now();
    }

    _isInteractionIdle() {
        return (performance.now() - this.lastInteractionAt) >= this.backgroundLoadQuietWindowMs;
    }

    _isCameraSettled() {
        if (!this.cameraController) return true;
        if (this.cameraController.isAnimating) return false;

        const currentPosition = Number.isFinite(this.cameraController.currentPosition)
            ? this.cameraController.currentPosition
            : this.cameraController.getCurrentPosition?.();
        const targetPosition = Number.isFinite(this.cameraController.targetPosition)
            ? this.cameraController.targetPosition
            : currentPosition;

        if (!Number.isFinite(currentPosition) || !Number.isFinite(targetPosition)) {
            return true;
        }

        return Math.abs(targetPosition - currentPosition) <= this.cameraSettledThreshold;
    }

    /**
     * Is the PLAYER driving the camera? Deliberately distinct from {@link _isCameraSettled},
     * which asks whether the camera POSITION is static — a different question with a different
     * right answer, and conflating them is what broke background scheduling.
     *
     * The journey auto-drifts forward by design (`idleAutoDrift`, see
     * OdysseyCameraController.updateTravelCurrent), and `updateFollow` lerps `currentPosition`
     * toward that moving target. A lerp chasing a constant-velocity target settles at a CONSTANT
     * steady-state lag — measured at |target - current| = 0.000885 against a 0.0008 threshold, so
     * `_isCameraSettled()` could never return true while the journey drifted. Since
     * `_canRunBackgroundTask` gated on it, every background path (chapter creation, prewarm
     * compiles, render-warm) was throttled for the entire session: chapters compiled and ready at
     * 15.9s were not render-warmed until 44s.
     *
     * What backpressure actually wants is "is the player scrolling?", and the travel model already
     * separates that out: `inputVelocity` holds ONLY the player-driven component and decays as
     * exp(-dt * 2.4). One wheel notch (~0.216) therefore falls below this threshold after ~1.7s of
     * coasting, which is the backpressure the old positional test was reaching for.
     * @private
     */
    _isScrollIdle() {
        const cc = this.cameraController;
        if (!cc) return true;
        if (cc.isAnimating) return false;
        const inputVelocity = cc.travelModel?.inputVelocity;
        // Fall back to the positional test if the travel model is absent (non-follow modes/tests).
        if (!Number.isFinite(inputVelocity)) return this._isCameraSettled();
        return Math.abs(inputVelocity) <= this.scrollIdleThreshold;
    }

    /** @private true when recent frames are smooth enough to steal main-thread time for bg work. */
    _isFrameHealthy() {
        if (typeof document !== 'undefined' && document.hidden) return true; // nothing to stutter
        return this.frameMsEma <= this.frameHealthBudgetMs;
    }

    /**
     * Whether the map is quiet enough for work the player may never need, such as warming the
     * theme of an orb they hover (ui/odyssey/odyssey-theme-prefetch.js): drawn, not parked, no
     * glide, no scroll or tap in the last moments, frames in budget. The background gate's test
     * without its starvation escape, and read-only: polling it leaves the escape's clock
     * (_canRunBackgroundTask) to the chapter loader.
     * @returns {boolean}
     */
    isQuietForSpeculativeWork() {
        if (this._disposed || !this.isActive || this.isRenderingPaused) return false;
        if (this.cameraController?.isAnimating) return false;
        return this._isInteractionIdle() && this._isScrollIdle() && this._isFrameHealthy();
    }

    /**
     * Whether the player is moving the map now: a glide, a scroll, or a tap in the last moments.
     * For work that must stop while the map moves but whose own cost shows in the map's frames
     * (ui/odyssey/odyssey-picked-theme-build.js), so without isQuietForSpeculativeWork's
     * frame-health term.
     * @returns {boolean}
     */
    isPlayerMovingMap() {
        return !(this._isInteractionIdle() && this._isScrollIdle());
    }

    _canRunBackgroundTask() {
        if (this._disposed) return false;
        // A parked board waits (audit 2026-10-18): while an orb is entered or played the board
        // is paused, and a chapter build here (ch6's ~450 ms, ch1's ~250 ms) landed in the entry
        // tunnel or the first seconds of play. The frame-health average is frozen at "healthy"
        // while paused (it only updates in animate()), so it could not hold this back itself.
        if (!this.isActive || this.isRenderingPaused) return false;
        // Interaction-idle + camera-settled are the "user isn't busy" gate; frame-health is the
        // "board isn't already stuttering" gate — the three background paths (creation, prewarm,
        // render-warm) all funnel through here, so this one term backpressures every speculative
        // build. Starvation escape: if the board is idle+settled but stays frame-unhealthy for a
        // sustained window (e.g. a weak GPU whose ch1 alone exceeds budget), force one pass so
        // loading always completes (otherwise chapters never prebuild → first scroll hard-hitches).
        const playerBusy = !(this._isInteractionIdle() && this._isScrollIdle());
        if (!playerBusy && this._isFrameHealthy()) {
            this._bgGateBlockedSince = 0;
            return true;
        }
        // Starvation escape now covers BOTH block reasons, not just frame health. Measured
        // 2026-08-17: on a board with zero input for 25s the camera still reported UNSETTLED —
        // idle drift leaves a residual |target - current| of ~0.00089 against a 0.0008 threshold,
        // 11% over, permanently. The old hard `return false` on that branch had no escape, so a
        // hair-trigger threshold silently throttled every background path (creation, prewarm,
        // render-warm) for the whole session: chapters 6/7 were compiled and ready at 15.9s but
        // not render-warmed until 44s. A sustained block must always eventually yield one pass.
        if (!this._bgGateBlockedSince) this._bgGateBlockedSince = performance.now();
        // ...but never in the middle of a flight: a build landing on a glide's frame is a jump.
        if (this.cameraController?.isAnimating) return false;
        if (performance.now() - this._bgGateBlockedSince > 8000) {
            this._bgGateBlockedSince = 0;
            return true;
        }
        return false;
    }

    /**
     * Whether the startup set (the chapters built before the reveal) holds `chapterId`: the same
     * rule initialize() applies (the capture set, else the eager window with background loading
     * on, else the whole journey).
     * @param {number} chapterId
     * @returns {boolean}
     * @private
     */
    _startupBuildsChapter(chapterId) {
        if (this.restrictStartupChapterLoading) return this.captureChapterIds.includes(chapterId);
        if (this.startupChapterWindow && this.backgroundChapterLoadingEnabled) {
            return this.startupChapterWindow.includes(chapterId);
        }
        return true;
    }

    /**
     * How chapter builds made on the live map share its frames (ChapterEnvironmentManager's
     * sliced builds, chapter-build-lane.js). A turn runs right after a frame is drawn, for a share
     * of the frame interval the board targets: a third of it while the player is idle, a sixth
     * while they scroll or glide, three fifths for a build the player is waiting on (a travel's),
     * and most of it while a sheet covers the map (nothing of the map is drawn then). A parked
     * board builds nothing (an orb is being played), and background builds wait out a glide, as
     * every other background task does (_canRunBackgroundTask).
     * @private
     * @returns {{canRun: (build: {urgent: boolean}) => boolean, budgetMs: (build: {urgent: boolean}) => number}}
     */
    _chapterBuildGate() {
        return {
            canRun: ({ urgent }) => {
                if (this._disposed || !this.isActive || this.isRenderingPaused) return false;
                return urgent || this.cameraController?.isAnimating !== true;
            },
            budgetMs: ({ urgent }) => {
                const fps = this.targetFrameRate > 0 ? this.targetFrameRate : 60;
                const frameMs = 1000 / fps;
                let share = 1 / 3;
                if (this._isCovered()) share = 0.8;
                else if (urgent) share = 0.6;
                else if (!(this._isInteractionIdle() && this._isScrollIdle())) share = 1 / 6;
                return Math.max(1, frameMs * share);
            },
        };
    }

    /**
     * THE GALAXY GUARANTEE — push the travel frontier to the camera so the player can never
     * scroll into a chapter that is not prepared (see odyssey-travel-frontier.js for why this,
     * rather than a longer loading screen, is the right reading of "do it the Galaxy way").
     *
     * Opt-in for now (`?odysseyTravelGate=1`): this changes where the player may go, which is a
     * gameplay-visible contract, and it has not yet been verified in-game. Same pattern One World
     * shipped under before it became the default.
     * @private
     */
    _updateTravelFrontier() {
        if (!this._travelGateEnabled || !this.cameraController) return;
        const chapterPositions = this.presentationLayout?.chapterPositions || [];
        const suppressed = this.environmentManager?.suppressedChapters;
        const environments = this.environmentManager?.environments;

        let frontier = computeTravelFrontier({
            chapterPositions,
            isChapterReady: (chapterId) => {
                // Chapters One World owns have no environment of their own — the world is built
                // in full before reveal, so that whole stretch is ready by construction.
                if (suppressed?.has?.(chapterId)) return true;
                const env = environments?.get(chapterId);
                return !!(env && env._renderWarmed);
            },
        });

        // ANTI-SOFTLOCK. Being stuck is a worse bug than the stutter this prevents, so a hold that
        // outlasts the grace window releases and takes the hitch. It also logs: a release means
        // the warm pipeline failed to keep ahead of the player, which is the single most useful
        // diagnostic this system can emit.
        const position = this.cameraController.currentPosition;
        if (frontier === this._releasedFrontier) {
            // A release holds until this frontier's chapter is ready and the frontier moves on;
            // recomputed each frame, it released for one frame every 2.5 s (audit 2026-10-18).
            frontier = 1;
        } else if (isHeldAtFrontier(position, frontier)) {
            if (!this._frontierHoldSince) {
                this._frontierHoldSince = performance.now();
            } else if (performance.now() - this._frontierHoldSince > this._frontierHoldReleaseMs) {
                console.warn(
                    `[OdysseyTravelGate] released a ${Math.round(this._frontierHoldReleaseMs)}ms hold at `
                    + `p=${position.toFixed(3)} — warm pipeline did not keep ahead of the player`,
                );
                this._frontierHoldSince = 0;
                this._releasedFrontier = frontier;
                frontier = 1;
            }
        } else {
            this._frontierHoldSince = 0;
        }
        this.cameraController.setTravelFrontier(frontier);
    }

    _queueChapterPrewarm(chapterId) {
        if (!Number.isFinite(chapterId)) return;
        if (this.queuedPrewarmChapters.has(chapterId)) return;

        const env = this.environmentManager?.environments?.get(chapterId);
        // Nothing to compile (no environment: a chapter the One World draws, or one not built
        // yet, which is queued again when it is): an empty entry took the drain's one turn a
        // tick, nearest first, so over half the path chapters 6-8 never compiled ahead of the
        // player (perf audit 2026-10-28).
        if (!env || env.prewarmed) return;

        this.queuedPrewarmChapters.add(chapterId);
        this.prewarmQueue.push(chapterId);
        this._schedulePrewarmDrain(80);
    }

    /**
     * Compile a built chapter's pipelines through the live-loop-safe path, once: the drain and a
     * glide asking together share the one compile. Resolves whether the chapter is compiled.
     * @param {number} chapterId
     * @returns {Promise<boolean>}
     */
    _compileChapter(chapterId) {
        const env = this.environmentManager?.environments?.get(chapterId);
        if (!env) return Promise.resolve(false);
        if (env.prewarmed) return Promise.resolve(true);
        if (!env._compiling) {
            env._compiling = this._prewarmChapterEnvironment(chapterId)
                .catch(() => {})
                .then(() => {
                    env._compiling = null;
                    return env.prewarmed === true;
                });
        }
        return env._compiling;
    }

    /**
     * A directed glide's chapters compile as it sets out: the drain holds still while the camera
     * flies (_canRunBackgroundTask), so a chapter not compiled yet compiled on the frames that
     * first drew it, popping in on WebGPU and stalling on WebGL2. The destination gets a short
     * head start (GLIDE_COMPILE_HEAD_START_MS, ?odysseyGlideCompileMs=0 for none), the chapters
     * between are started after it without waiting, and every compile runs on under the glide.
     * Only built chapters: nothing is built here.
     * @param {number} fromChapter
     * @param {number} toChapter
     * @returns {Promise<void>}
     */
    async _compileGlideChapters(fromChapter, toChapter) {
        if (!this.liveCompileEnabled || !this.environmentManager) return;
        const { environments } = this.environmentManager;
        const lo = Math.min(fromChapter, toChapter);
        const hi = Math.max(fromChapter, toChapter);
        const step = toChapter >= fromChapter ? 1 : -1;
        const between = [];
        for (let ch = fromChapter + step; ch !== toChapter && ch >= lo && ch <= hi; ch += step) between.push(ch);
        const needs = (ch) => environments.get(ch) && !environments.get(ch).prewarmed;
        const destination = needs(toChapter) ? this._compileChapter(toChapter) : Promise.resolve(true);
        between.filter(needs).reduce((chain, ch) => chain.then(() => this._compileChapter(ch)), destination)
            .catch(() => {});
        const waitMs = readGlideCompileHeadStartMs();
        if (!needs(toChapter) || waitMs <= 0) return;
        let timer = null;
        await Promise.race([destination, new Promise((resolve) => { timer = setTimeout(resolve, waitMs); })]);
        clearTimeout(timer);
    }

    _schedulePrewarmDrain(delayMs = 120) {
        if (this._disposed || this.prewarmDrainTimer || this.prewarmQueue.length === 0) return;

        this.prewarmDrainTimer = setTimeout(() => {
            this.prewarmDrainTimer = null;
            this._drainPrewarmQueue().catch((error) => {
                console.warn('[OdysseyBoard] Prewarm drain failed:', error);
            });
        }, delayMs);
    }

    async _drainPrewarmQueue() {
        if (this._disposed || this.isPrewarming || this.prewarmQueue.length === 0) return;
        // A drain that fires while the board is not yet active (the pre-reveal warm queues
        // chapters via _ensureBoundaryAssets) must RESCHEDULE, not dead-end: the old plain
        // return left the queued ids stuck in the dedupe set with no timer, so their
        // compileAsync could be dropped for the whole session and land as a synchronous
        // compile on a live frame (scouts' verified strand bug, 2026-08-17).
        if (!this.isActive) {
            this._schedulePrewarmDrain(400);
            return;
        }
        if (!this._canRunBackgroundTask()) {
            this._schedulePrewarmDrain(160);
            return;
        }

        // r185 rework (2026-08-20) + item 2.11 (2026-08-21). r185's compileAsync defers every
        // object's node build into a main-thread-yielding loop that reads the LIVE renderer
        // target/MRT at build time, so from 08-20 this drain ran ONLY the synchronous
        // private-target render-warm — which paid each chapter's pipeline compile synchronously
        // (78 sync creations for chapters 6–8, 1.4–1.8 s idle-gated stalls, r185p1light cells).
        // Now the drain first compiles the chapter through the live-loop-safe path
        // (_prewarmChapterEnvironment → compileGroupUnderLiveLoop: the deferred builds' reads
        // are answered per item, nothing is bound across a yield — see post-target-compile.js),
        // then runs the same render-warm, which creates no pipelines any more (~4 ms: GPU
        // uploads + first update()). One chapter per tick, nearest-to-player first, idle-gated
        // by _canRunBackgroundTask above; ?odysseyLiveCompile=0 restores the 08-20 behaviour.
        const focus = this._liveFocusChapter();
        this.prewarmQueue.sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus));
        // One chapter a tick, and never a tick spent on an entry with nothing left to compile
        // (its environment went, or never came).
        const batch = [];
        while (this.prewarmQueue.length > 0 && batch.length === 0) {
            const ch = this.prewarmQueue.shift();
            this.queuedPrewarmChapters.delete(ch);
            if (this.environmentManager?.environments?.get(ch)) batch.push(ch);
        }
        this.isPrewarming = true;

        try {
            for (const ch of batch) {
                const env = this.environmentManager?.environments?.get(ch);
                if (!env || env._renderWarmed) continue;
                if (!env.prewarmed && this.liveCompileEnabled) {
                    const compileStart = performance.now();
                    // eslint-disable-next-line no-await-in-loop
                    await this._compileChapter(ch);
                    this._liveCompileTimings = this._liveCompileTimings || {};
                    this._liveCompileTimings[ch] = Math.round(performance.now() - compileStart);
                    // The chapter may have been evicted / the board torn down while compiling, or
                    // warmed meanwhile on the eye's approach (_warmChapterAhead).
                    if (!this.isActive || this.environmentManager?.environments?.get(ch) !== env) continue;
                    if (env._renderWarmed) continue;
                }
                const warmStart = performance.now();
                const warmed = this._renderWarmChapterOffscreen(ch, env);
                if (warmed) {
                    // A successful warm RENDER builds strictly more than a compile did:
                    // pipelines, GPU uploads, first update(). Mark both flags so the
                    // post-reveal sweep and the scroll-in fallback skip this chapter.
                    env.prewarmed = true;
                    env._renderWarmed = true;
                    const warmMs = Math.round(performance.now() - warmStart);
                    console.log(`[OdysseyBoard] Drain render-warmed chapter ${ch} in ${warmMs}ms`);
                } else {
                    // Warm failed (device/pipeline race) — re-queue bounded, like the sweep.
                    this._drainWarmRetries = this._drainWarmRetries || {};
                    this._drainWarmRetries[ch] = (this._drainWarmRetries[ch] || 0) + 1;
                    if (this._drainWarmRetries[ch] <= 5 && !this.queuedPrewarmChapters.has(ch)) {
                        this.prewarmQueue.push(ch);
                        this.queuedPrewarmChapters.add(ch);
                    }
                }
            }
        } finally {
            this.isPrewarming = false;
        }

        if (this.prewarmQueue.length > 0) {
            this._schedulePrewarmDrain(180);
        }
    }

    /**
     * THE LIVE MAP CREATES ITS PIPELINES ASYNC (2026-10-19). The warm machinery compiles each
     * chapter before it is seen, but only while the player lets it: a player who scrolls on
     * from the reveal reaches chapters 5-8 before their warm, and every first draw then created
     * its pipeline synchronously on the GPU process — 47 in one crossing, frames of 365-683 ms
     * (Extreme, dev laptop, scroll started 1.5 s after the reveal). Under this session (the one
     * the themes' loading surfaces use, src/rendering/async-render-pipelines.js) such a draw
     * compiles async and that object skips its draw until ready instead of stopping the frame.
     * Started at the reveal, not before: the pre-reveal warm stays synchronous so the first frame
     * is whole. The canvas composite and PMREM bakes stay synchronous by the module's exemptions.
     * The node builds those first draws need still ran in the frame (40-90 ms at the 5->6, ch6
     * and 7->8 crossings), so the session also carries a build budget: at most
     * ODYSSEY_LIVE_BUILD_BUDGET_MS of new builds per frame into the scene pass, the rest a frame
     * or two later. Draws into the canvas are never deferred, and the offscreen render-warm runs
     * outside the budget (it exists to build). Rollback: ?odysseyAsyncPipelines=0.
     * @private
     */
    _beginLiveAsyncPipelines() {
        if (this._liveAsyncPipelines || this._disposed || !this.isWebGPU || !this.renderer) return;
        if (getUrlSearchParams()?.get('odysseyAsyncPipelines') === '0') return;
        // No `name`: a session's owns() falls back to a `#<name>-theme` DOM lookup for renderers it
        // does not hold, and with a budget that check runs on every draw of every renderer — the
        // level theme's included, all through play. A nameless owner answers by identity alone.
        const owner = { renderer: this.renderer };
        const begin = () => {
            if (this._disposed || this._liveAsyncPipelines) return;
            this._liveAsyncPipelines = beginAsyncRenderPipelines(owner, {
                label: 'odyssey-board-live',
                buildBudgetMs: ODYSSEY_LIVE_BUILD_BUDGET_MS,
                exemptCanvasDraws: true,
            });
        };
        if (isAsyncRenderPipelinesReady()) begin();
        else preloadAsyncRenderPipelines().then(begin).catch(() => {});
    }

    /**
     * THE WARM-UP UNDER THE COVER CREATES ITS PIPELINES ASYNC (2026-12-10). The startup compiles
     * cover the scene; the post chain's own quads (the bloom's five passes, the output variants)
     * are first met by the warm-up's renders, which created them synchronously: nine pipelines
     * on the GPU process's main thread, which draws the display too, so the loading cover in
     * front stood still for 0.1-0.2 s just before it faded (one stop of 108 ms and three of
     * 27-36 ms on the display, docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14). Under this session
     * they compile off that thread, side by side; a quad whose pipeline is still compiling only
     * skips its draw, under a cover nobody sees through. Quads only: a scene object the warm-up
     * is first to meet keeps its whole first draw there. _endCoveredWarmPipelines waits for them
     * before the map goes live. Rollback: ?odysseyWarmPipelinesAsync=0.
     * @returns {Promise<?object>} the session, or null (WebGL2, rolled back, not available)
     * @private
     */
    async _beginCoveredWarmPipelines() {
        if (this._disposed || !this.isWebGPU || !this.renderer || this._skipPreRevealWarmup) return null;
        if (readUrlValue('odysseyWarmPipelinesAsync') === '0') return null;
        try {
            await preloadAsyncRenderPipelines();
        } catch {
            return null;
        }
        if (this._disposed || !isAsyncRenderPipelinesReady()) return null;
        return beginAsyncRenderPipelines({ renderer: this.renderer }, {
            label: 'odyssey-board-warmup',
            asyncCompositeWhileCovered: true,
            quadsOnly: true,
        });
    }

    /**
     * The warm-up is over: wait for the pipelines it asked for (bounded: a composite still
     * compiling is then created at once, as it always was), and end the session, so the first
     * frame of the live map is whole and the live map's own session starts from nothing.
     * @param {?object} session
     * @private
     */
    async _endCoveredWarmPipelines(session) {
        if (!session) return;
        const startedAt = performance.now();
        try {
            while (session.inFlight > 0 && !this._disposed
                && performance.now() - startedAt < ODYSSEY_WARM_PIPELINE_WAIT_MS) {
                // eslint-disable-next-line no-await-in-loop
                await new Promise((resolve) => { setTimeout(resolve, 4); });
            }
            const forced = this._disposed ? 0 : session.uncoverComposite();
            this._warmPipelineStats = {
                async: session.stats.async,
                syncExempt: session.stats.syncExempt,
                failed: session.stats.failed,
                forcedComposites: forced,
                stillCompiling: session.inFlight,
                waitMs: Math.round(performance.now() - startedAt),
            };
            this._compileTimings['warm-pipelines-wait'] = this._warmPipelineStats.waitMs;
        } catch (error) {
            // The load goes on: what is still missing is created by the frame that needs it.
            console.warn('[OdysseyBoard] warm-up pipelines not waited for:', error?.message || error);
        } finally {
            session.end();
        }
    }

    /**
     * After reveal, render-warm every chapter not warmed pre-reveal — OFFSCREEN, one at a
     * time during idle, nearest the player first — so the first live scroll-in never compiles
     * on a visible frame (the first-visit hitch). Disable with ?odysseyBgWarm=0.
     * @private
     */
    startDeferredBackgroundLoading({ delayMs = 0 } = {}) {
        // The reveal: from here on the live map compiles what it meets for the first time async.
        this._beginLiveAsyncPipelines();
        // Called with no delay the loading cover has gone (the mode says so), or the wait for
        // that is over: what was held for the reveal starts.
        if (!(Number.isFinite(delayMs) && delayMs > 0)) this._revealHold.settle();
        if (this._disposed || !this.backgroundChapterLoadingEnabled || !this.environmentManager) return;
        if (this._backgroundChapterLoadingStarted) return;

        const delay = Number.isFinite(delayMs) ? Math.max(0, delayMs) : 0;
        if (delay > 0) {
            if (this._backgroundChapterLoadingTimer) return;
            this._backgroundChapterLoadingTimer = setTimeout(() => {
                this._backgroundChapterLoadingTimer = null;
                this.startDeferredBackgroundLoading();
            }, delay);
            return;
        }

        if (this._backgroundChapterLoadingTimer) {
            clearTimeout(this._backgroundChapterLoadingTimer);
            this._backgroundChapterLoadingTimer = null;
        }

        this._backgroundChapterLoadingStarted = true;
        const startupChapterIds = Array.isArray(this._backgroundStartupChapterIds)
            ? this._backgroundStartupChapterIds
            : [];

        this.environmentManager.loadChaptersInBackground(startupChapterIds, {
            canRunTask: () => this._canRunBackgroundTask(),
            onEnvironmentCreated: (chapterId) => {
                this._queueChapterPrewarm(chapterId);
            },
            focusChapter: () => this._liveFocusChapter(),
            // The map is on screen: a few milliseconds a frame (_chapterBuildGate).
            sliced: this.slicedChapterBuilds !== false,
        });
    }

    /**
     * Fast start leaves the chapter-7 lens variants to their first visit, which hitched at the
     * 6-7 seam (audit 2026-10-18). Warm them once the background sweep is done and the board
     * idles. One task, no yields (a frame between would rebind the live variant mid-warm); the
     * lens branch idles at no-op uniforms and the live variant renders last, so nothing shows.
     * @private
     */
    _warmDeferredLensVariants() {
        if (this._lensVariantsWarmed || !this._fastStart || this._motionWarm) return;
        const attempt = () => {
            if (this._disposed || this._lensVariantsWarmed) return;
            const stack = this.postProcessingStack;
            if (typeof stack?.warmOutputVariants !== 'function') return;
            if (!this.isActive || this.isRenderingPaused || !this._canRunBackgroundTask()) {
                setTimeout(attempt, 500);
                return;
            }
            this._lensVariantsWarmed = true;
            Promise.resolve(stack.warmOutputVariants(null, { lensStates: [true], skipActive: true }))
                .catch((error) => console.warn('[OdysseyWarmup] Lens variant warm failed:', error));
        };
        attempt();
    }

    _startBackgroundRenderWarm() {
        if (this._bgRenderWarmStarted) return;
        // LEVER 2: when chapter eviction owns residency, do NOT sweep-warm all 8 chapters —
        // they would be evicted again moments later. Each chapter is render-warmed on approach
        // via the setChapterEviction onRecreated hook instead.
        if (this.chapterEvictionEnabled) {
            this._bgRenderWarmStarted = true;
            this._bgRenderWarmComplete = true;
            return;
        }
        this._bgRenderWarmStarted = true;
        this._bgRenderWarmComplete = false;
        this._bgRenderWarmCurrent = null;
        this._bgRenderWarmPending = 0;
        // Default ON; opt out with ?odysseyBgWarm=0.
        if (typeof window !== 'undefined') {
            try {
                const v = new URLSearchParams(window.location?.search || '').get('odysseyBgWarm');
                if (v === '0' || v === 'false' || v === 'off' || readBooleanUrlFlag('odysseyPerfDisableBackgroundWarm')) {
                    this._bgRenderWarmComplete = true;
                    return;
                }
            } catch { /* default on */ }
        }

        const chapterPositions = this.presentationLayout?.chapterPositions || [];
        const total = Math.max(
            1,
            chapterPositions.length > 0 && chapterPositions[chapterPositions.length - 1] >= 0.999
                ? chapterPositions.length - 1
                : (chapterPositions.length || 8),
        );
        const focus = Number.isFinite(this.focusChapter) ? this.focusChapter : 1;
        // Warm the chapters nearest the player first, and NEVER enqueue a chapter the
        // configuration will never create (One World suppresses 2-5) — see buildRenderWarmOrder
        // for the ~36s dead-wait that cost.
        const order = buildRenderWarmOrder({
            total,
            focus,
            suppressed: this.environmentManager?.suppressedChapters,
        });
        this._bgRenderWarmPending = order.length;
        if (order.length === 0) {
            this._bgRenderWarmComplete = true;
            return;
        }

        let idx = 0;
        const step = () => {
            // A disposed board ends the sweep. Without this exit the parked-board poll
            // below ran every 500 ms forever and pinned the whole controller in memory.
            if (this._disposed) return;
            if (!this.isActive || this.isRenderingPaused) {
                setTimeout(step, 500);
                return;
            }
            if (idx >= order.length) {
                this._bgRenderWarmCurrent = null;
                this._bgRenderWarmPending = 0;
                this._bgRenderWarmComplete = true;
                console.log('[OdysseyWarmup] background render-warm complete');
                this._warmDeferredLensVariants();
                return;
            }
            if (!this._canRunBackgroundTask()) {
                setTimeout(step, 200);
                return;
            }
            // WARM AHEAD OF THE CAMERA: re-target toward the player's LIVE position each step —
            // warm the un-warmed chapter nearest the CURRENT focus next (swap it to idx), so the
            // sweep chases the scroll direction instead of following a stale start-time order. The
            // chapter the user is scrolling TOWARD is warmed before arrival, which is the point of
            // killing the first-visit hitch (revisits were already smooth once warmed).
            const liveFocus = this._liveFocusChapter();
            let bestJ = idx;
            for (let j = idx + 1; j < order.length; j += 1) {
                if (Math.abs(order[j] - liveFocus) < Math.abs(order[bestJ] - liveFocus)) bestJ = j;
            }
            if (bestJ !== idx) {
                const swap = order[idx];
                order[idx] = order[bestJ];
                order[bestJ] = swap;
            }
            const ch = order[idx];
            this._bgRenderWarmCurrent = ch;
            this._bgRenderWarmPending = Math.max(0, order.length - idx);
            const env = this.environmentManager?.environments?.get(ch);
            if (!env) {
                // Not created yet — it is still background-loading. Do NOT sleep in place: a
                // chapter that is not ready must never block one that IS. Rotate it to the back
                // of the sweep and move on, so a slow create costs its own turn rather than
                // stalling every chapter behind it (the head-of-line blocking that let the
                // player out-scroll the warm). Bounded rotations so a chapter that never
                // materialises (capture/restricted startup) still lets the sweep COMPLETE —
                // _bgRenderWarmComplete gates the adaptive controller, so it must always be
                // reachable (session-review finding 2026-07-05).
                if (!this._bgWarmMissWaits) this._bgWarmMissWaits = {};
                this._bgWarmMissWaits[ch] = (this._bgWarmMissWaits[ch] || 0) + 1;
                idx += 1;
                // A generous bound is safe now that a miss ROTATES instead of blocking: an
                // un-created chapter costs one cheap timer turn, not 9s of everyone else's time.
                // It must stay bounded so the sweep can always COMPLETE (capture/restricted
                // startup never creates the deferred chapters at all).
                if (this._bgWarmMissWaits[ch] <= 40) order.push(ch);
                this._bgRenderWarmPending = Math.max(0, order.length - idx);
                setTimeout(step, 120);
                return;
            }
            // Do NOT render-warm until this chapter's async compile (prewarm) has RESOLVED.
            // _renderWarmChapterOffscreen does a SYNCHRONOUS renderer.render(); warming a chapter
            // whose pipelines are still building via compileAsync makes WebGPU bind a not-yet-ready
            // pipeline → "setPipeline … not of type GPURenderPipeline" (the ch3/5/8 warm failures —
            // console showed the warm firing BEFORE "Prewarmed chapter N shaders"). Bounded wait so
            // a stuck/rejected compile can't hang the sweep (which would leave _bgRenderWarmComplete
            // false forever); after the grace window, proceed — the live loop still warms on visit.
            if (!env.prewarmed) {
                if (!this._bgWarmWaits) this._bgWarmWaits = {};
                this._bgWarmWaits[ch] = (this._bgWarmWaits[ch] || 0) + 1;
                // WAIT FOR THE COMPILE. Measured repeatedly (2026-08-17): warming a chapter whose
                // compile has landed costs ~4ms; warming one whose compile has NOT costs ~490ms,
                // because the render then creates the pipelines synchronously on the main thread —
                // a visible hitch wherever the sweep happens to be. Rotating is free, so the
                // sweep should simply wait; the bound exists only so a stuck/rejected compile can
                // never leave _bgRenderWarmComplete false forever (the adaptive controller gates
                // on it). ~30 x 200ms = 6s, matching the original grace — but non-blocking now.
                // Item 2.11: with the live-loop compile on, the drain owns every un-compiled
                // chapter (compile, then the cheap warm) — the sweep must never "warm anyway",
                // that is exactly the synchronous compile this item removes. Queue it (dedupes)
                // and rotate; the bound still lets the sweep COMPLETE if a compile never lands.
                if (this.liveCompileEnabled) this._queueChapterPrewarm(ch);
                if (this._bgWarmWaits[ch] <= (this.liveCompileEnabled ? 90 : 30)) {
                    // Head-of-line rule again: a chapter still compiling must not hold up a
                    // chapter that is already compiled and ready to warm.
                    idx += 1;
                    order.push(ch);
                    this._bgRenderWarmPending = Math.max(0, order.length - idx);
                    setTimeout(step, 200);
                    return;
                }
                if (this.liveCompileEnabled) {
                    console.warn(`[OdysseyWarmup] chapter ${ch} compile never landed — left to first visit`);
                    idx += 1;
                    this._bgRenderWarmPending = Math.max(0, order.length - idx);
                    setTimeout(step, 75);
                    return;
                }
                console.warn(`[OdysseyWarmup] chapter ${ch} still not prewarmed after grace window — warming anyway`);
            }
            idx += 1;
            if (!env._renderWarmed) {
                const warmStart = performance.now();
                const warmed = this._renderWarmChapterOffscreen(ch, env);
                if (warmed) {
                    env._renderWarmed = true;
                    // The signal that matters is WHEN a chapter became safe to scroll into, not
                    // just that the sweep finished — this is the line to read when a transition
                    // hitches again.
                    const warmMs = Math.round(performance.now() - warmStart);
                    console.log(`[OdysseyWarmup] render-warmed chapter ${ch} in ${warmMs}ms`);
                } else {
                    // The offscreen warm threw setPipeline(undefined) — a compile-vs-warm race
                    // (ch3/5/8 on a cold GPU). Do NOT mark it warmed; RE-QUEUE it (bounded) so a
                    // later pass — after the pipeline fully resolves — actually warms it, instead of
                    // the chapter compiling on-screen on first visit (the 205ms seam hitch).
                    this._bgWarmRetries = this._bgWarmRetries || {};
                    this._bgWarmRetries[ch] = (this._bgWarmRetries[ch] || 0) + 1;
                    if (this._bgWarmRetries[ch] <= 5) order.push(ch);
                }
            }
            this._bgRenderWarmCurrent = null;
            this._bgRenderWarmPending = Math.max(0, order.length - idx);
            // Tighter cadence (was 120ms) so the orient-pause + each settle-pause warm MORE chapters
            // before the user scrolls on — this delay only runs between successful warms in an idle/
            // settled window (active scroll bails at the _canRunBackgroundTask gate above), so it
            // never bunches warm renders onto a live scroll frame.
            setTimeout(step, 75);
        };
        setTimeout(step, 280); // let the reveal settle briefly, then warm ahead during the orient-pause
    }

    /**
     * Render-warm a chapter once its async prewarm compile has RESOLVED (env.prewarmed). Used by
     * the eviction re-approach hook, where the chapter was just re-created + its prewarm queued in
     * the same tick — warming synchronously then throws setPipeline(undefined). Bounded poll so a
     * stuck/rejected compile never leaves a dangling timer chain. @private
     */
    _deferRenderWarm(chapterId, env, attempt) {
        if (!this.isActive || !env || env._renderWarmed) return;
        if (!env.prewarmed && attempt < 30) { // ~30 × 200ms = 6s grace for the compile to land
            setTimeout(() => this._deferRenderWarm(chapterId, env, attempt + 1), 200);
            return;
        }
        // Item 2.11: the drain compiles then warms; never fall back to a synchronous compile here.
        if (!env.prewarmed && this.liveCompileEnabled) {
            this._queueChapterPrewarm(chapterId);
            return;
        }
        this._renderWarmChapterOffscreen(chapterId, env);
        env._renderWarmed = true;
    }

    /**
     * Render one chapter's group OFFSCREEN (to the post scene-pass target, not the canvas) so
     * its real pipelines compile + geometry/textures upload now. No camera move — just force
     * the group visible — so this never triggers chapter-change/music side effects or a flash.
     * @private
     */
    _renderWarmChapterOffscreen(chapterId, env) {
        const group = env?.group;
        if (!group || !this.renderer || !this.scene || !this.camera) return false;
        // Bind the offscreen post scene-pass target FIRST; if post is inactive (null), skip —
        // rendering would otherwise hit the canvas and FLASH the warming chapter's full-screen
        // sky dome (BackSide, renderOrder -100) for a frame. The live loop warms it in the
        // no-post fallback instead.
        // Pre-reveal (loop idle) the scene-pass target itself is bindable and is the most exact
        // warm. Once the rAF loop is live that binding is forbidden — it would alias a texture as
        // both sampled binding and render attachment and poison the device — so fall back to a
        // PRIVATE format-matched target. Before this fallback existed the warm simply returned
        // false here, which made the whole post-reveal sweep inert (chapters 6/7/8 ended sessions
        // with _renderWarmed === false and six failed attempts each).
        const saved = this._beginPostTargetCompile() || this._beginWarmTargetRender();
        if (!saved) return false;
        let succeeded = false;
        const prevVisible = group.visible;
        const frustumOverrides = [];
        // Same deep-reveal as _prewarmChapterEnvironment (masterplan F2): the render-warm must
        // draw progress-gated sub-objects too, or their first real draw lands on a live frame.
        group.traverse((child) => {
            if (child === group) return;
            // NEVER reveal lights: they compile nothing, and a revealed light enters the render
            // list — the lights key (light ids, count) then differs from the live pass, the warm
            // builds a different program, and three disposes one side's pipelines when the key
            // flips back (chapter-light-pool.js: the pool's lights are VIRTUAL, visible=false).
            if (child.isLight) return;
            frustumOverrides.push({ child, visible: child.visible, frustumCulled: child.frustumCulled });
            child.visible = true;
            if (child?.isMesh || child?.isPoints || child?.isLine || child?.isSprite) {
                child.frustumCulled = false;
            }
        });
        try {
            group.visible = true;
            // This render exists to build: the live session's build budget must not defer it.
            const render = () => this.renderer.render(this.scene, this.camera);
            if (this._liveAsyncPipelines?.withoutBudget) this._liveAsyncPipelines.withoutBudget(render);
            else render();
            succeeded = true;
        } catch (error) {
            console.warn(`[OdysseyBoard] Background render-warm failed for chapter ${chapterId}:`, error?.message || error);
            // DIAGNOSTIC (debug overlay only, ?odysseyAAA=1): the failure-path probe re-renders the
            // WHOLE scene once PER chapter drawable (~46 renders/chapter) to name the culprit mesh.
            // That is pure main-thread waste in normal play — it fired for ch3/ch5/ch8, adding
            // ~138 stray full-scene renders to the post-reveal background-load window (a real chunk
            // of the "feels frozen for ~45s" jank). Gate it to the debug flag so shipped/normal runs
            // just log the one warning above and move on; ?odysseyAAA=1 still gets the culprit probe.
            if (this.debugOverlayActive || this._warmProbeEnabled) {
                if (!this._warmProbedChapters) this._warmProbedChapters = new Set();
                if (!this._warmProbedChapters.has(chapterId)) {
                    this._warmProbedChapters.add(chapterId);
                    this._probeWarmFailure(chapterId, group);
                }
            }
        } finally {
            this._endPostTargetCompile(saved);
            group.visible = prevVisible;
            frustumOverrides.forEach(({ child, visible, frustumCulled }) => {
                child.visible = visible;
                child.frustumCulled = frustumCulled;
            });
        }
        return succeeded;
    }

    /**
     * DIAGNOSTIC: a chapter's render-warm threw an invalid-pipeline error. Find the exact
     * culprit by hiding all of the chapter's drawables, then revealing them ONE at a time and
     * re-rendering — the reveal that re-throws names the offending mesh/material/geometry. Runs
     * once per failing chapter on the rare failure path; renders the scene N times (N = chapter
     * drawables) so it is deliberately gated to that path only. Saves+restores each mesh's
     * visibility. The post target is still bound by the caller. @private
     */
    _probeWarmFailure(chapterId, group) {
        const meshes = [];
        group.traverse((child) => {
            if (child?.isMesh || child?.isPoints || child?.isLine || child?.isSprite) meshes.push(child);
        });
        const savedVisible = meshes.map((m) => m.visible);
        meshes.forEach((m) => { m.visible = false; });
        let culprits = 0;
        for (let i = 0; i < meshes.length; i += 1) {
            const mesh = meshes[i];
            mesh.visible = true;
            try {
                this.renderer.render(this.scene, this.camera);
            } catch (err) {
                culprits += 1;
                const attrs = mesh.geometry?.attributes ? Object.keys(mesh.geometry.attributes) : [];
                const mat = mesh.material;
                console.warn(
                    `[OdysseyBoard][WARM-PROBE] ch${chapterId} CULPRIT #${culprits}: name="${mesh.name || '(unnamed)'}" `
                    + `objType=${mesh.type} matType=${mat?.type} blending=${mat?.blending} side=${mat?.side} `
                    + `transparent=${mat?.transparent} hasPositionNode=${!!mat?.positionNode} `
                    + `attrs(${attrs.length})=[${attrs.join(',')}] instanced=${!!mesh.geometry?.isInstancedBufferGeometry}`,
                    err?.message || err,
                );
                mesh.visible = false; // remove the bad mesh and keep probing for more
            }
        }
        if (culprits === 0) {
            console.warn(`[OdysseyBoard][WARM-PROBE] ch${chapterId}: no single chapter mesh reproduced the error in isolation — culprit is likely a shared/non-chapter object or an inter-object state.`);
        }
        meshes.forEach((m, i) => { m.visible = savedVisible[i]; });
    }

    /**
     * Bind the post scene-pass render target + MRT before a prewarm compileAsync, so the
     * compiled pipelines match the path the chapters ACTUALLY render through live (the
     * PassNode's HalfFloat/MRT target — see Renderer.compileAsync, which reads the
     * currently bound target for its render context, and PassNode.compileAsync upstream,
     * which uses this exact bind/compile/restore recipe). Without this, compileAsync
     * built canvas-format pipelines that the post path never uses, and the REAL pipelines
     * compiled synchronously inside the warm-up renders — the loading-screen freeze.
     * Returns the state to pass to _endPostTargetCompile, or null when post is inactive
     * (direct-to-canvas rendering — the plain compile is then correct as-is).
     * @private
     */
    // E2: the post-target compile mechanics live in warmup/post-target-compile.js (pure, testable,
    // no board state). These stay as thin wrappers so every internal caller is unchanged.
    /** @private */
    _beginPostTargetCompile() {
        return beginPostTargetCompile(this.renderer, this.postProcessingStack, this._renderLoopActive());
    }

    /**
     * Bind the private warm target so a render-warm can run while the rAF loop is live.
     * @private
     */
    _beginWarmTargetRender() {
        return beginWarmTargetRender(
            this.renderer,
            this._getWarmRenderTarget(),
            this.postProcessingStack?.scenePass,
        );
    }

    /**
     * The private warm target, built lazily and reused for the whole session (one small
     * allocation). Shared by the render-warm AND the background compile path.
     *
     * Only a real clone FAILURE latches (`_warmTargetFailed`). A missing scenePass must not, and
     * that distinction is load-bearing: the startup compile pool is kicked BEFORE post is built,
     * so the first callers legitimately see no scenePass — caching that as failure would silently
     * disable the warm target for the whole session.
     * @private
     */
    _getWarmRenderTarget() {
        if (this._warmRenderTarget) return this._warmRenderTarget;
        if (this._warmTargetFailed) return null;
        // The startup compile pool is kicked BEFORE post is built, so a missing scenePass here is
        // normal and must NOT be cached as a permanent failure — that would silently disable the
        // render-warm fallback for the whole session. Only a real clone failure latches.
        const scenePass = this.postProcessingStack?.scenePass;
        if (!scenePass) return null;
        this._warmRenderTarget = createWarmRenderTarget(scenePass) || null;
        if (!this._warmRenderTarget) {
            this._warmTargetFailed = true;
            console.warn('[OdysseyWarmup] no private warm target — background warm/compile degraded');
        }
        return this._warmRenderTarget;
    }

    /**
     * Is the rAF loop live? Binding the post scene-pass target for a compileAsync while it is
     * hands WebGPU the same texture as both a sampled binding and a render attachment inside one
     * encoder, which kills the device permanently (see warmup/post-target-compile.js).
     * @private
     */
    _renderLoopActive() {
        return this.animationFrameId !== null && this.animationFrameId !== undefined;
    }

    /** @private */
    _endPostTargetCompile(saved) {
        endPostTargetCompile(this.renderer, saved);
    }

    /** @private */
    /**
     * Fan-out width for the startup compiles (item 2.16). `?odysseyCompileWidth=N` overrides the
     * module default, which was picked when four groups shared the driver; chapter 1 now has it
     * nearly to itself (item 2.15), so the right width is worth re-measuring per machine.
     * @private
     */
    _compileWidth(live = false) {
        const raw = Number.parseInt(readUrlValue('odysseyCompileWidth'), 10);
        if (Number.isFinite(raw) && raw > 0) return Math.min(raw, 32);
        // LIVE compiles run two at a time (2026-10-19). Under the live loop the node builds yield
        // with scheduler.yield, whose continuations go ahead of the frame, and six at once kept
        // the GPU process compiling back to back: 29-32 frames over 20 ms in the 10 s after the
        // reveal at Extreme, 11-15 at width 2, with the board's appearance unchanged (width 1
        // added 0.4 s to it through the pre-reveal fan-out, which keeps the module default).
        return live ? ODYSSEY_LIVE_COMPILE_WIDTH : undefined;
    }

    _compileGroupThroughPost(group, options = {}) {
        // r185: resolves false (compile skipped) when the loop is live and post is active,
        // UNLESS `options.live` — item 2.11's live-loop path, which answers the deferred
        // builds' target/MRT reads per item instead of binding anything across a yield
        // (post-target-compile.js, "Item 2.11"). Without it, background warming belonged to
        // the synchronous private-target render-warm alone.
        return compileGroupThroughPost(
            this.renderer,
            this.postProcessingStack,
            this.scene,
            this.camera,
            group,
            this._renderLoopActive(),
            { concurrency: this._compileWidth(options.live === true), ...options },
        );
    }

    /**
     * OD-05 scoping instrumentation: wrap a compile-pool promise so its wall time
     * (push → resolve) is recorded per label in this._compileTimings. Behavior-neutral —
     * resolves exactly as the wrapped promise. The barrier is bounded by the MAX label; the
     * breakdown reveals the neighbor chapter's true share before an OD-05 focus-only split.
     */
    _timedCompile(label, promise) {
        const start = performance.now();
        return Promise.resolve(promise).then((value) => {
            this._compileTimings[label] = Math.round(performance.now() - start);
            return value;
        });
    }

    /**
     * The whale pass's lifecycle, one step per frame: fetch (no GPU), then — only while the
     * board is idle and the live loop runs — compile through the live-loop path, then draw.
     * Any failure leaves it hidden for the session; the ocean is exactly as it was without it.
     */
    _tickWhalePass(delta, cameraProgress) {
        const wp = this.whalePass;
        if (!wp || this._whaleFailed) return;
        const [c1, c2] = this._whaleRange || [0, 0];
        // Fetch as chapter 2 APPROACHES, not right after the reveal: the load decodes and clones
        // a ~25k-triangle skinned GLB on the main thread, which used to land in Earth Core (the
        // heaviest chapter). 0.04 of progress ahead of the boundary is ahead of the steam quench
        // window, so the pair is fetched, live-compiled and ready before the veil thins.
        const nearOcean = cameraProgress > c1 - 0.04 && cameraProgress < c2 + 0.01;
        if (!wp.isLoaded && !this._whaleLoading && this.isActive && nearOcean) {
            this._whaleLoading = true;
            wp.load()
                .then((ok) => {
                    if (!ok) return;
                    this._whaleLoadedAt = performance.now();
                    console.log('[OdysseyBoard] whale pass loaded');
                })
                .catch((error) => {
                    this._whaleFailed = true;
                    console.warn('[OdysseyBoard] whale pass load failed (non-fatal):', error);
                })
                .finally(() => { this._whaleLoading = false; });
        }
        // Idle-gated like the chapter drain, with the same kind of starvation escape: one small
        // async compile must not wait forever behind a camera that never reads as settled.
        const waitedMs = performance.now() - (this._whaleLoadedAt ?? performance.now());
        if (wp.isLoaded && !wp.isReady && !this._whaleCompiling && this.liveCompileEnabled
            && this._renderLoopActive() && (this._canRunBackgroundTask() || waitedMs > 4000)) {
            this._whaleCompiling = true;
            this._compileGroupThroughPost(wp.group, { live: true })
                .then((compiled) => {
                    if (compiled) {
                        wp.markReady();
                        console.log('[OdysseyBoard] whale pass ready (live-loop compiled)');
                    } else this._whaleFailed = true;
                })
                .catch((error) => {
                    this._whaleFailed = true;
                    console.warn('[OdysseyBoard] whale pass compile failed (non-fatal):', error);
                })
                .finally(() => { this._whaleCompiling = false; });
        }
        const inChapter = cameraProgress > c1 && cameraProgress < c2 + 0.01;
        // `lifePresence`: the world's 1->2 carry — the pair fades in with the fish (seamless pass).
        const worldState = this.oneWorld?.state;
        wp.update(
            this.time,
            delta,
            this.camera,
            worldState?.submerged ?? 0,
            inChapter,
            worldState?.lifePresence ?? 1,
        );
    }

    /**
     * The massif's eagle, one step per frame — the whale pass's lifecycle (see _tickWhalePass):
     * fetch as its window approaches (no GPU), compile through the live-loop path only while the
     * board is idle (with the same 4 s starvation escape), then draw. Any failure leaves it hidden
     * for the session; the act is exactly as it was without it.
     */
    _tickEagle(delta, cameraProgress) {
        const { eagle } = this;
        if (!eagle || this._eagleFailed) return;
        // Fetch ~0.03 p ahead of its window (the end of chapter 3), compile before it shows.
        const near = eagle.revealAt(cameraProgress + 0.03) > 0 || eagle.revealAt(cameraProgress) > 0;
        if (!eagle.isLoaded && !this._eagleLoading && this.isActive && near) {
            this._eagleLoading = true;
            eagle.load()
                .then((ok) => {
                    if (!ok) return;
                    this._eagleLoadedAt = performance.now();
                    console.log('[OdysseyBoard] eagle loaded');
                })
                .catch((error) => {
                    this._eagleFailed = true;
                    console.warn('[OdysseyBoard] eagle load failed (non-fatal):', error);
                })
                .finally(() => { this._eagleLoading = false; });
        }
        const waitedMs = performance.now() - (this._eagleLoadedAt ?? performance.now());
        if (eagle.isLoaded && !eagle.isReady && !this._eagleCompiling && this.liveCompileEnabled
            && this._renderLoopActive() && (this._canRunBackgroundTask() || waitedMs > 4000)) {
            this._eagleCompiling = true;
            this._compileGroupThroughPost(eagle.group, { live: true })
                .then((compiled) => {
                    if (compiled) {
                        eagle.markReady();
                        console.log('[OdysseyBoard] eagle ready (live-loop compiled)');
                    } else this._eagleFailed = true;
                })
                .catch((error) => {
                    this._eagleFailed = true;
                    console.warn('[OdysseyBoard] eagle compile failed (non-fatal):', error);
                })
                .finally(() => { this._eagleCompiling = false; });
        }
        eagle.update(this.time, delta, cameraProgress);
    }

    /**
     * The glade's deer, one step per frame — the eagle's lifecycle (see _tickEagle): fetch as their
     * window approaches (no GPU), compile through the live-loop path only while the board is idle
     * (with the same 4 s starvation escape), then draw. Their window opens deep in chapter 2, where
     * the glade cannot be seen, so they are compiled and standing long before the breach. Any
     * failure leaves them hidden for the session; the act is exactly as it was without them.
     */
    _tickDeer(cameraProgress) {
        const { deer } = this;
        if (!deer || this._deerFailed) return;
        const near = deer.revealAt(cameraProgress + 0.03) > 0 || deer.revealAt(cameraProgress) > 0;
        if (!deer.isLoaded && !this._deerLoading && this.isActive && near) {
            this._deerLoading = true;
            deer.load()
                .then((ok) => {
                    if (!ok) return;
                    this._deerLoadedAt = performance.now();
                    console.log('[OdysseyBoard] deer loaded');
                })
                .catch((error) => {
                    this._deerFailed = true;
                    console.warn('[OdysseyBoard] deer load failed (non-fatal):', error);
                })
                .finally(() => { this._deerLoading = false; });
        }
        const waitedMs = performance.now() - (this._deerLoadedAt ?? performance.now());
        if (deer.isLoaded && !deer.isReady && !this._deerCompiling && this.liveCompileEnabled
            && this._renderLoopActive() && (this._canRunBackgroundTask() || waitedMs > 4000)) {
            this._deerCompiling = true;
            this._compileGroupThroughPost(deer.group, { live: true })
                .then((compiled) => {
                    if (compiled) {
                        deer.markReady();
                        console.log('[OdysseyBoard] deer ready (live-loop compiled)');
                    } else this._deerFailed = true;
                })
                .catch((error) => {
                    this._deerFailed = true;
                    console.warn('[OdysseyBoard] deer compile failed (non-fatal):', error);
                })
                .finally(() => { this._deerCompiling = false; });
        }
        deer.update(this.time, cameraProgress);
    }

    /**
     * Life at the pond, one step per frame: the deer's lifecycle exactly (see _tickDeer). Its window
     * opens deep in chapter 2, where the tarn cannot be seen, so it is compiled and in place long
     * before the tarn comes into view.
     */
    _tickPondLife(cameraProgress) {
        const pond = this.pondLife;
        if (!pond || this._pondFailed) return;
        const near = pond.revealAt(cameraProgress + 0.03) > 0 || pond.revealAt(cameraProgress) > 0;
        if (!pond.isLoaded && !this._pondLoading && this.isActive && near) {
            this._pondLoading = true;
            pond.load()
                .then((ok) => {
                    if (ok) this._pondLoadedAt = performance.now();
                })
                .catch((error) => {
                    this._pondFailed = true;
                    console.warn('[OdysseyBoard] pond life load failed (non-fatal):', error);
                })
                .finally(() => { this._pondLoading = false; });
        }
        const waitedMs = performance.now() - (this._pondLoadedAt ?? performance.now());
        if (pond.isLoaded && !pond.isReady && !this._pondCompiling && this.liveCompileEnabled
            && this._renderLoopActive() && (this._canRunBackgroundTask() || waitedMs > 4000)) {
            this._pondCompiling = true;
            this._compileGroupThroughPost(pond.group, { live: true })
                .then((compiled) => {
                    if (compiled) pond.markReady();
                    else this._pondFailed = true;
                })
                .catch((error) => {
                    this._pondFailed = true;
                    console.warn('[OdysseyBoard] pond life compile failed (non-fatal):', error);
                })
                .finally(() => { this._pondCompiling = false; });
        }
        pond.update(this.time, cameraProgress);
    }

    /**
     * The ocean visitors' lifecycle — the whale pass's, step for step (see _tickWhalePass): fetch
     * as chapter 2 approaches (no GPU), live-compile only while idle (4 s starvation escape), then
     * draw. Any failure leaves them hidden for the session.
     */
    _tickOceanVisitors(delta, cameraProgress) {
        const ov = this.oceanVisitors;
        if (!ov || this._visitorsFailed) return;
        const [c1, c2] = this._visitorsRange || [0, 0];
        const nearOcean = cameraProgress > c1 - 0.04 && cameraProgress < c2 + 0.01;
        if (!ov.isLoaded && !this._visitorsLoading && this.isActive && nearOcean) {
            this._visitorsLoading = true;
            ov.load()
                .then((ok) => {
                    if (!ok) return;
                    this._visitorsLoadedAt = performance.now();
                    console.log('[OdysseyBoard] ocean visitors loaded');
                })
                .catch((error) => {
                    this._visitorsFailed = true;
                    console.warn('[OdysseyBoard] ocean visitors load failed (non-fatal):', error);
                })
                .finally(() => { this._visitorsLoading = false; });
        }
        const waitedMs = performance.now() - (this._visitorsLoadedAt ?? performance.now());
        if (ov.isLoaded && !ov.isReady && !this._visitorsCompiling && this.liveCompileEnabled
            && this._renderLoopActive() && (this._canRunBackgroundTask() || waitedMs > 4000)) {
            this._visitorsCompiling = true;
            this._compileGroupThroughPost(ov.group, { live: true })
                .then((compiled) => {
                    if (compiled) {
                        ov.markReady();
                        console.log('[OdysseyBoard] ocean visitors ready (live-loop compiled)');
                    } else this._visitorsFailed = true;
                })
                .catch((error) => {
                    this._visitorsFailed = true;
                    console.warn('[OdysseyBoard] ocean visitors compile failed (non-fatal):', error);
                })
                .finally(() => { this._visitorsCompiling = false; });
        }
        const inChapter = cameraProgress > c1 && cameraProgress < c2 + 0.01;
        const worldState = this.oneWorld?.state;
        ov.update(
            this.time,
            delta,
            this.camera,
            worldState?.submerged ?? 0,
            inChapter,
            worldState?.lifePresence ?? 1,
        );
    }

    async _prewarmChapterEnvironment(chapterId) {
        if (!this.environmentManager || !this.renderer || !this.scene || !this.camera) return;

        const env = this.environmentManager.environments.get(chapterId);
        if (!env || env.prewarmed) return;

        const { group } = env;

        // LIVE loop (item 2.11): the compile module reveals each object for compileAsync's
        // synchronous prologue only — revealing the whole (far, hidden) chapter across the
        // await would make every live frame DRAW it, frustum-uncullable, with pipelines that
        // do not exist yet. No deep-reveal here; `live` selects compileGroupUnderLiveLoop.
        if (this._renderLoopActive()) {
            if (!this.liveCompileEnabled) return;
            try {
                const compiled = await this._compileGroupThroughPost(group, { live: true });
                if (compiled) {
                    env.prewarmed = true;
                    console.log(`[OdysseyBoard] Prewarmed chapter ${chapterId} shaders (live loop)`);
                }
            } catch (error) {
                console.warn(`[OdysseyBoard] Live shader prewarm failed for chapter ${chapterId}:`, error);
            }
            return;
        }

        const previousGroupVisibility = group.visible;
        const frustumOverrides = [];

        // Reveal EVERY descendant, exactly as _prewarmGroup deliberately does: chapters gate
        // sub-objects on .visible until a progress threshold (Earth Core's lava fall, the steam
        // quench), and compileAsync skips invisible objects — so before this fix those
        // sub-objects were UNWARMABLE BY DESIGN and paid their compile on the first live frame
        // past their threshold (audit 2026-08-17, masterplan F2).
        group.traverse((child) => {
            if (child === group) return;
            // NEVER reveal lights: they compile nothing, and a revealed light enters the render
            // list — the lights key (light ids, count) then differs from the live pass, the warm
            // builds a different program, and three disposes one side's pipelines when the key
            // flips back (chapter-light-pool.js: the pool's lights are VIRTUAL, visible=false).
            if (child.isLight) return;
            frustumOverrides.push({ child, visible: child.visible, frustumCulled: child.frustumCulled });
            child.visible = true;
            if (child?.isMesh || child?.isPoints || child?.isLine || child?.isSprite) {
                child.frustumCulled = false;
            }
        });

        try {
            // Temporarily force visibility for shader compilation, then restore.
            group.visible = true;

            // Structural: TARGETED compile of just this chapter's group instead of the whole
            // scene, against the POST pass target (the pipelines the chapter actually uses
            // live). Compilation is async — r185 yields to main between objects, never blocks.
            // Concurrent pool launches share one refcounted binding inside
            // compileGroupThroughPost (r185 holds it across the whole await; the module
            // restores only after the last pooled compile resolves — see its file header).
            const compiled = await this._compileGroupThroughPost(group);

            if (compiled) {
                env.prewarmed = true;
                console.log(`[OdysseyBoard] Prewarmed chapter ${chapterId} shaders`);
            }
            // compiled === false: loop live + post active — compileAsync is unsafe on r185.
            // Leave env.prewarmed false; the background render-warm owns this chapter now.
        } catch (error) {
            console.warn(`[OdysseyBoard] Shader prewarm failed for chapter ${chapterId}:`, error);
        } finally {
            group.visible = previousGroupVisibility;
            frustumOverrides.forEach(({ child, visible, frustumCulled }) => {
                child.visible = visible;
                child.frustumCulled = frustumCulled;
            });
        }
    }

    /**
     * Generic shader/pipeline prewarm for ANY scene group (not just chapter envs).
     * Temporarily makes the group visible + frustum-uncullable, runs a TARGETED
     * compileAsync so every material pipeline in it is built during load, then restores
     * its prior state. Used for the seam-only breach + the corridor field, whose pipelines
     * would otherwise compile on the FIRST chapter transition (the first-transition hitch).
     */
    /**
     * A traverse-only stand-in for "everything the board added straight to the scene": the
     * scene's direct children except the groups other prewarms already cover (chapter
     * environments, One World, corridor field, threshold breach) and non-renderables. Exposes
     * just what _prewarmGroup / compileObjectsFannedOut read: `traverse` and `visible`.
     * @private
     */
    /**
     * Item 2.1: the inputs the One World bake and build share — read once, before the renderer,
     * so the Worker and `createOdysseyWorld` agree on quality, the cloud-field spec slice and
     * the 48 rail samples (the path layout is set just before this runs).
     * @private
     */
    _readWorldBuildOptions() {
        return readWorldBuildOptions(this.qualityName);
    }

    _boardPresentationGroup() {
        if (!this.scene) return null;
        const covered = new Set([
            this.environmentManager?.environmentGroup,
            this.oneWorld?.group,
            this.corridorField?.group,
            this.thresholdDirector?.group,
        ].filter(Boolean));
        const roots = this.scene.children.filter((child) => !covered.has(child)
            && !child.isLight && !child.isCamera);
        if (roots.length === 0) return null;
        return {
            visible: true,
            traverse(callback) {
                callback(this);
                roots.forEach((root) => root.traverse(callback));
            },
        };
    }

    /**
     * ITEM 2.15: compile the groups the REVEAL frame does not draw — the corridor field, the
     * seam breach, One World — after the board is up, through item 2.11's live-loop path
     * (`compileGroupThroughPost(..., { live: true })`: the scene-pass binding is applied only
     * for compileAsync's synchronous prologue and the drained builds' reads are answered from
     * it, so nothing is bound across a yield and every pipeline is created asynchronously).
     *
     * NOT idle-gated, and in first-needed order: the corridor and the breach draw at the first
     * chapter transition, which a player can reach a second or two after the reveal, so they
     * start first and One World (act-gated, a whole act away) follows.
     *
     * They start when the loading cover has faded, not as the map goes live under it: three's
     * compile works in turns of 8 ms or more with one frame between, which made the whole
     * 0.8 s fade stutter (warmup/reveal-hold.js; ?odysseyHoldRevealCompiles=0 for the old start).
     * @private
     */
    _drainDeferredCompilesAfterReveal() {
        if (!this.holdRevealCompiles || !this._deferredCompileGroups?.length) {
            this._drainDeferredCompiles();
            return;
        }
        this._revealHold.begin();
        this._revealHold.wait().then((opened) => {
            if (opened && !this._disposed && this.isActive) this._drainDeferredCompiles();
        });
    }

    /**
     * The queue itself: see _drainDeferredCompilesAfterReveal for when it starts.
     * @private
     */
    async _drainDeferredCompiles() {
        const queue = this._deferredCompileGroups;
        this._deferredCompileGroups = null;
        if (!queue?.length) return;
        for (const { label, group } of queue) {
            const target = group();
            if (!target) continue;
            const startedAt = performance.now();
            try {
                // eslint-disable-next-line no-await-in-loop
                await this._prewarmGroup(target, `${label} (post-reveal)`, { rethrow: true });
                if (label === 'one-world') this._oneWorldCompiled = true;
            } catch (error) {
                console.warn(`[OdysseyBoard] deferred compile failed for ${label}:`, error?.message || error);
                // (A WGSL validation error is asynchronous and never reaches this catch; the
                // device-loss path handles a device that dies of one.)
                if (label === 'one-world' && this.isActive) this._abandonWorldAfterFailedCompile(error, target);
            }
            this._compileTimings[`${label}-post`] = Math.round(performance.now() - startedAt);
            if (!this.isActive) return; // torn down mid-queue
        }
        console.log('[OdysseyBoard] post-reveal compiles done', JSON.stringify(this._compileTimings));
    }

    /**
     * A world whose node graph cannot build draws broken or not at all, for two thirds of the
     * journey, with nothing on screen saying why (audit 2026-10-18). Give it up as a failed
     * build is.
     * @param {*} error
     * @param {?THREE.Object3D} group the world group that failed to compile
     * @private
     */
    _abandonWorldAfterFailedCompile(error, group) {
        if (!group || this._disposed || this.oneWorld?.group !== group) return;
        this._abandonOneWorld(error);
        this.corridorField?.fillSuppressedChapters();
    }

    /**
     * Where the map opens: the reveal orb's park (resolveOrbParkProgress, where an ordinary
     * selection of it parks) and its chapter.
     * @returns {?{levelId: number, chapter: number, levelProgress: number, parkProgress: number}}
     *   null without a reveal orb, or for one the layout cannot place
     * @private
     */
    _resolveRevealSeat() {
        const levelId = this.revealLevelId;
        if (!Number.isFinite(levelId)) return null;
        const level = (this.levelData || []).find((entry) => entry?.id === levelId);
        const levelProgress = Number(level?.pathPosition);
        const chapter = Number(level?.chapter);
        if (!Number.isFinite(levelProgress) || !Number.isInteger(chapter)) return null;
        const parkProgress = resolveOrbParkProgress(chapter, levelProgress, this.presentationLayout?.chapterPositions);
        return {
            levelId,
            chapter,
            levelProgress,
            parkProgress: Number.isFinite(parkProgress) ? parkProgress : levelProgress,
        };
    }

    /**
     * Frame the reveal orb in one step: selected, in the close-up an orb selection settles into,
     * with the lens of its own chapter. No glide from orb 1 through chapters nobody built.
     * @param {ReturnType<OdysseyBoardController['_resolveRevealSeat']>} seat
     * @returns {boolean} whether the camera is framed on it
     * @private
     */
    _seatRevealOrb(seat) {
        const cc = this.cameraController;
        if (!seat || !cc || !this.nodeManager) return false;
        const nodePosition = this.nodeManager.getNodePosition?.(seat.levelId);
        if (!nodePosition) return false;
        // The director's camera state is a pure function of position, so one zero-time update
        // gives the lens at the park, and the camera takes it as a teleport would.
        const blendState = this.environmentManager?.getBlendState?.(seat.parkProgress) || null;
        const directorState = this.director?.update?.(0, {
            ascentProgress: seat.parkProgress,
            audio: null,
            blendState,
        }) || null;
        cc.settleAt(seat.parkProgress, directorState);
        if (this.selectedLevelId !== null && this.selectedLevelId !== seat.levelId) {
            this.nodeManager.setNodeSelected?.(this.selectedLevelId, false);
        }
        this.selectedLevelId = seat.levelId;
        this.nodeManager.setNodeSelected?.(seat.levelId, true);
        cc.focusOnNode(nodePosition, 0, {
            ...this._focusFramingFor(seat.chapter, seat.levelProgress, seat.levelId),
            railProgress: seat.levelProgress,
        });
        this._revealSeatLevelId = seat.levelId;
        return true;
    }

    /**
     * Whether the board opened framed on this orb and nothing has moved the camera since, so
     * the mode can show the orb's panel without sending the camera there again.
     * @param {number} levelId
     * @returns {boolean}
     */
    isSeatedOn(levelId) {
        const cc = this.cameraController;
        return Number.isFinite(levelId) && this._revealSeatLevelId === levelId
            && this.selectedLevelId === levelId && cc?.mode === 'focus' && cc.isAnimating !== true;
    }

    /**
     * Whether the opening frame shows the continuous world (a map that opens on an Act II orb).
     * @returns {boolean}
     * @private
     */
    _revealShowsWorld() {
        if (!this.oneWorld?.group) return false;
        const progress = this.cameraController?.getCurrentPosition?.();
        if (!Number.isFinite(progress)) return false;
        const cp = this.presentationLayout?.chapterPositions || [];
        return isWorldVisibleAtProgress(progress, cp[1], cp[5]);
    }

    /**
     * The chapter background work is ordered around: the camera's, once the map has drawn
     * (renderFrame keeps it current), the reveal chapter before that.
     * @returns {number}
     * @private
     */
    _liveFocusChapter() {
        if (Number.isFinite(this.lastActiveChapter)) return this.lastActiveChapter;
        return Number.isFinite(this.focusChapter) ? this.focusChapter : 1;
    }

    /**
     * Add every chapter the last frame drew to `drawn`.
     * @param {Set<number>} drawn
     * @private
     */
    _collectDrawnChapters(drawn) {
        this.environmentManager?.environments?.forEach((env, chapterId) => {
            if (env?.group?.visible === true) drawn.add(chapterId);
        });
    }

    /**
     * Which way an orb close-up looks (all-angles pass, 2026-10-18). Every chapter framed its
     * orbs from +z, so each close-up's backdrop was whatever lay to the orb's -z. In open space
     * (chapter 6) that was bare starfield for all fourteen orbs — the same picture fourteen
     * times — while the chapter's set pieces (the planet, the nebulae, the omen) are staged
     * AHEAD along the rail. Those chapters look along the rail instead, turned 30-40 degrees off it
     * so the camera does not sit inside the ribbon — chapter 8 too, where it looks down the
     * canyon at the Retrosun. The island alternates low views of the animals with
     * views up the slope. `{ viewDir: null }` keeps the shared +z framing.
     * @param {number} chapterId
     * @param {number} progress
     * @param {number|null} [levelId]
     * @returns {{viewDir: THREE.Vector3|null, up?: THREE.Vector3}} focusOnNode's options
     * @private
     */
    _focusFramingFor(chapterId, progress, levelId = null) {
        if (chapterId >= 3 && chapterId <= 5) return { viewDir: resolveIslandCloseUp(levelId) };
        // Chapter 1: down across the shaft onto the lava lake, from a different side at each orb
        // (odyssey-ch1-close-ups.js); the shared view met the shaft's wall.
        if (chapterId === 1 && Number.isFinite(progress)) {
            const end = this.presentationLayout?.chapterPositions?.[1];
            const view = end > 0 ? resolveCh1CloseUp(progress / end) : null;
            return { viewDir: view };
        }
        if (!ODYSSEY_FOCUS_ALONG_RAIL.has(chapterId) || !Number.isFinite(progress)) return { viewDir: null };
        // The SCENE's up, not world up: ch8's city stands on a near-vertical rail, so a world-up
        // framing looked at its orbs almost along the camera's own up and rolled the city to a
        // random tilt in every close-up.
        const up = this.cameraController?.getSceneUp?.(chapterId) ?? new THREE.Vector3(0, 1, 0);
        const p = Math.min(1, Math.max(0, progress));
        // Inside chapter 7's 15x stretched spiral, +-0.004 spans ~150 u (~70 deg of arc); use a
        // tighter local tangent sample so the close-up aligns cleanly with the orb's own curve.
        const step = chapterId === 7 ? 0.0005 : 0.004;
        // Chapter 6 on today's rail: its longer rail keeps today's picture (its far scene keeps
        // pace with the eye, path-utils resolveRailCarry), so each of its close-ups is today's.
        const railPointAt = chapterId === 6 ? getOdysseyRawPathPointAt : getOdysseyPathPointAt;
        const ahead = railPointAt(Math.min(1, p + step));
        const behind = railPointAt(Math.max(0, p - step));
        const along = new THREE.Vector3().subVectors(ahead, behind);
        const { yaw, level } = ODYSSEY_FOCUS_ALONG_RAIL.get(chapterId);
        const earthView = chapterId === 6 && levelId === 35;
        // Keep the close-up near level in that frame, whatever the rail's climb (by `level`).
        along.addScaledVector(up, -(earthView ? 1 : level) * along.dot(up));
        if (along.lengthSq() < 1e-8) return { viewDir: null };
        along.normalize();
        // Chapter 6: each orb beside the hero of its stretch of the chapter (odyssey-ch6-close-ups.js),
        // once the chapter has published where its heroes hang; the rail's view until then.
        if (chapterId === 6) {
            const positions = this.presentationLayout?.chapterPositions;
            const env6 = this.environmentManager?.environments?.get(6)?.group?.userData;
            if (env6?.heroPlaces && positions?.[6] > positions?.[5]) {
                const t = (p - positions[5]) / (positions[6] - positions[5]);
                // The hole where it will stand for the eye parked here (its one place,
                // odyssey-great-hole-place.js; on the rail with `?odysseyHoleHangs=0`).
                const heroes = this._ch6CloseUpHeroes ?? (this._ch6CloseUpHeroes = { omen: new THREE.Vector3() });
                heroes.planet = env6.heroPlaces.planet;
                heroes.galaxyDir = env6.heroPlaces.galaxyDir;
                if (!env6.omenAt?.(p, heroes.omen)) heroes.omen.copy(env6.heroPlaces.omen);
                const view = resolveCh6CloseUp(t, railPointAt(p), along, up, heroes);
                if (view) return { viewDir: view, up };
            }
        }
        const bearing = earthView ? THREE.MathUtils.degToRad(-18) : yaw;
        return { viewDir: along.applyAxisAngle(up, bearing).normalize(), up };
    }

    /**
     * THE HERO CAMERA (all-angles pass, 2026-10-18). The journey's heroes — ch6's planet at the
     * seam and its omen, ch7's great hole — are seated on the CAMERA'S basis so they hold their
     * place in the frame wherever the rail turns (a world-parked great hole left ch7 ~75 % black).
     * But that also made them follow the gaze: looking around freely, the same black hole sat
     * dead centre in every direction. While the eye looks around, the heroes are seated on this
     * camera instead — the render camera's position and lens with the orientation it had when
     * the look began — so they stay where they were. Published on `camera.userData.heroCamera`
     * only while looking around; every other frame is untouched.
     * @private
     */
    _syncHeroCamera() {
        const cam = this.camera;
        if (!cam?.userData) return;
        // The view without the mouse's look around and the breathing
        // (OdysseyCameraController.getAimCamera): the black hole seats on it, so the cursor turns
        // the view over the hole instead of dragging the hole to the middle of the screen, and the
        // breathing sways the view over the hole and the stars alike. Null while neither is on.
        cam.userData.aimCamera = this.cameraController?.getAimCamera?.() ?? null;
        if (this.cameraController?.isFreeMode?.() !== true) {
            this._heroAnchor = null;
            cam.userData.heroCamera = null;
            return;
        }
        if (!this._heroCamera) this._heroCamera = cam.clone(false);
        if (!this._heroAnchor) this._heroAnchor = cam.quaternion.clone();
        const hero = this._heroCamera;
        if (hero.fov !== cam.fov || hero.aspect !== cam.aspect || hero.near !== cam.near || hero.far !== cam.far) {
            hero.fov = cam.fov;
            hero.aspect = cam.aspect;
            hero.near = cam.near;
            hero.far = cam.far;
            hero.updateProjectionMatrix();
        }
        hero.position.copy(cam.position);
        hero.quaternion.copy(this._heroAnchor);
        hero.updateMatrixWorld(true);
        cam.userData.heroCamera = hero;
    }

    /**
     * THE RAIL CAMERA (2026-10-19): where the follow camera stands at the rail's progress,
     * whatever the eye is doing — an orb close-up, its swing in and out, free look. Chapter 6
     * seats its gas giant on it across the 5->6 seam (a screen seat, so the climb's pitch-up does
     * not slide it), so a close-up no longer drags the planet into its own view: it stays where
     * the rail's view has it. Published on `camera.userData.railCamera` every journey frame,
     * with `camera.userData.followProgress`: the progress the eased eye stands at, which chapter
     * 6 seats its black hole by so a scroll's ease cannot carry the hole ahead of the view.
     * @private
     */
    _syncRailCamera(progress) {
        const cam = this.camera;
        if (!cam?.userData) return;
        const controller = this.cameraController;
        const followProgress = controller?.getFollowProgress?.();
        cam.userData.followProgress = Number.isFinite(followProgress) ? followProgress : null;
        // The camera's jumps, its settled openings and whether the eye is in (or going into) an
        // orb's close-up: chapter 6 plays its arrivals out in time on a player's move and shows
        // them whole after any other jump (cosmic-expanse.js, followDeepSpaceBeats).
        cam.userData.teleportCount = controller?.teleportCount ?? null;
        cam.userData.settleCount = controller?.settleCount ?? null;
        cam.userData.inCloseUp = controller?.mode === 'focus';
        // The seconds the eye's glide to an orb takes while it runs (0 otherwise): what moves with
        // the eye (the black hole, odyssey-great-hole-handover.js) takes as long.
        cam.userData.glideSeconds = controller?.isAnimating && controller.animationKind === 'focus'
            ? Math.max(0, (controller.animationDuration ?? 0) / 1000)
            : 0;
        // How much the eye is in an orb's close-up, eased (0..1): chapter 6 holds its black hole at
        // its own place while it is (cosmic-expanse.js, the lock), not on the close-up's aim, where
        // it stood behind the orb's glass (the deep chapters audit, S2). Eased both ways over the
        // camera's swing in and out, so the hole comes back onto the aim without a jump.
        const now = performance.now();
        const step = Math.min(0.1, Math.max(0, (now - (this._closeUpAt ?? now)) / 1000));
        this._closeUpAt = now;
        const closeUpTarget = controller?.mode === 'focus' ? 1 : 0;
        const eased = this._closeUp ?? closeUpTarget;
        this._closeUp = eased + ((closeUpTarget - eased) * (1 - Math.exp(-step * 3.5)));
        cam.userData.closeUp = this._closeUp;
        if (!controller?.computeFollowFrame || !Number.isFinite(progress)) {
            cam.userData.railCamera = null;
            return;
        }
        if (!this._railCamera) this._railCamera = cam.clone(false);
        const rail = this._railCamera;
        if (rail.fov !== cam.fov || rail.aspect !== cam.aspect || rail.near !== cam.near || rail.far !== cam.far) {
            rail.fov = cam.fov;
            rail.aspect = cam.aspect;
            rail.near = cam.near;
            rail.far = cam.far;
            rail.updateProjectionMatrix();
        }
        // computeFollowFrame returns the controller's scratch vectors: used at once, never kept.
        const frame = controller.computeFollowFrame(progress);
        rail.position.copy(frame.camPos);
        rail.up.copy(frame.normal);
        rail.lookAt(frame.lookTarget);
        rail.updateMatrixWorld(true);
        cam.userData.railCamera = rail;
    }

    /**
     * THE PATH FLOWS INTO THE HOLE (odyssey-path-inflow.js): from the rail's end at the mouth orb
     * a stream of its light winds into whichever black hole is drawn this frame — chapter 6's
     * omen until chapter 7's great hole takes the shadow over — as the environments posed it.
     * @private
     */
    _updatePathInflow(cameraProgress) {
        if (!this.pathRenderer?.setInflow) return;
        // Off since 2026-11-02 (the owner: "i dont like that neon line"): the camera now holds its
        // aim on the rail's end, so the rail itself runs into the hole (RAIL_END_AIM in the camera).
        // ?odysseyPathInflow=1 brings the stream back to compare.
        if (this._pathInflowOn === undefined) this._pathInflowOn = readUrlValue('odysseyPathInflow') === '1';
        if (!this._pathInflowOn) {
            this.pathRenderer.setInflow(null);
            return;
        }
        const layout = this.presentationLayout;
        const weight = resolveOdysseyPathInflowWeight(cameraProgress, layout?.chapterPositions, layout?.levelPositions);
        const hole = weight > 0 ? this._resolveInflowHole() : null;
        this.pathRenderer.setInflow(hole
            ? {
                weight: weight * hole.reveal, camera: this.camera, centre: hole.centre, radius: hole.radius,
            }
            : null);
    }

    /**
     * THE HYPERCUBES (chapter 7's other dimension, step 4; docs/ODYSSEY_CH7_FOLD_2026-10.md):
     * inside the hole, round every orb that parks there, a four-dimensional cube turning through
     * the fourth dimension, in its room's light (odyssey-fold-hypercubes.js). Only while the fold
     * is there; still under reduced motion.
     * @private
     */
    _updateFoldHypercubes(cameraProgress, delta) {
        const cp = this.presentationLayout?.chapterPositions;
        const fall = cp ? resolveBlackHoleFall(cameraProgress, cp) : null;
        const fold = fall?.fold ?? 0;
        // P2-E: harmonize Chapter 7's rail accent subtly with the active Fold room's palette
        // while inside the Fold, returning to accretion amber during the plunge.
        if (this.pathRenderer?.setFoldRailTint) {
            if (fold > 0.001 && cp) {
                const anchors = resolveFoldRoomAnchors(cp);
                const r = resolveFoldRoom(cameraProgress, anchors, cp);
                const roomA = CH7_FOLD_ROOMS[Math.min(CH7_FOLD_ROOMS.length - 1, Math.floor(r.index))] ?? CH7_FOLD_ROOMS[0];
                const roomB = CH7_FOLD_ROOMS[Math.min(CH7_FOLD_ROOMS.length - 1, Math.floor(r.index) + 1)] ?? roomA;
                const m = r.morph ?? 0;
                const cr = roomA.cage[0] + ((roomB.cage[0] - roomA.cage[0]) * m);
                const cg = roomA.cage[1] + ((roomB.cage[1] - roomA.cage[1]) * m);
                const cb = roomA.cage[2] + ((roomB.cage[2] - roomA.cage[2]) * m);
                this.pathRenderer.setFoldRailTint(cr, cg, cb, fold * 0.72);
            } else {
                this.pathRenderer.setFoldRailTint(1, 0.71, 0.35, 0);
            }
        }
        // Until the first fold frame the cubes (made hidden at startup, so they compiled with the
        // board) wait; their clock starts on that frame, as it did when they were made on it.
        if (!this._foldHypercubesLive) {
            if (!(fold > 0.001)) return;
            if (!this._foldHypercubes && this.scene) {
                this._foldHypercubes = createFoldHypercubes({ count: 8 });
                this.scene.add(this._foldHypercubes.mesh);
            }
            this._foldHypercubesLive = true;
            this._foldHypercubeTime = 0;
        }
        const cubes = this._foldHypercubes;
        if (!cubes) return;
        if (!prefersReducedMotion()) this._foldHypercubeTime += Math.min(0.1, Math.max(0, delta || 0));
        const eye = this.camera?.position;
        const cages = fold > 0.001 && eye && this.nodeManager
            ? foldHypercubeCages(fold, eye, (id) => this.nodeManager.getNodePosition?.(id) ?? null, fall?.local)
            : [];
        cubes.update(this.camera, this._foldHypercubeTime, cages);
    }

    /**
     * B4 / Batch5: feed the Black Hole (ch7) screen-space lensing centre to the post
     * pipeline — but ONLY when the BH chapter is relevant. The lens centre projection
     * (getWorldDirection-derived world pos → NDC) is ch7-specific work; chapters 1-6/8
     * must not pay it. We gate on activeChapter===7 OR the 6→7 / 7→8 seam (source or
     * target chapter is 7), matching the window where the BH env is on-screen and its
     * lensWorldPos is being maintained. The pipeline still smooths/decays the centre on
     * exit via its internal lerp + the per-frame _lensActive reset.
     * Chapter 6's omen bends the sky as it nears (2026-10-19): set first, so at the 6->7 seam
     * chapter 7's hero — the same spot there — has the last word on the lens centre.
     * ...but only until chapter 7's shadow has taken over (2026-10-23): from there the two are
     * the same hole only at rest, and through the plunge the great hole grows while the omen's target
     * stays small. Both fed the lens each frame, so its smoothing settled between them (a lens
     * radius of 0.38 for a shadow of 0.59 at p 0.877): the bloom mask and the bend sat inside
     * the hole and painted a ghost of the photon ring across the shadow.
     * @private
     */
    _feedBlackHoleLens(blendState) {
        const post = this.postProcessingStack;
        if (!post?.setLensTarget || !this.cinematicJourneyActive) return;
        const environments = this.environmentManager?.environments;
        const omenRelevant = (this.lastActiveChapter === 6
            || (blendState?.inSeam === true && (blendState.sourceChapter === 6 || blendState.targetChapter === 6)))
            && !this._isGreatHoleShadowLive();
        const omenLens = omenRelevant && environments?.get(6)?.group?.userData?.lensWorldPos;
        if (omenLens?.lensStrength > 0) post.setLensTarget(omenLens);
        const bhRelevant = this.lastActiveChapter === 7
            || (blendState?.inSeam === true
                && (blendState.sourceChapter === 7 || blendState.targetChapter === 7));
        const lensWorldPos = bhRelevant && environments?.get(7)?.group?.userData?.lensWorldPos;
        if (lensWorldPos) post.setLensTarget(lensWorldPos);
    }

    /**
     * Whether chapter 7's great hole draws the black hole's shadow this frame (it takes the shadow
     * over from chapter 6's omen at the 6->7 hand-over and keeps it until the exit's mouth opens).
     * @private
     */
    _isGreatHoleShadowLive() {
        const ch7 = this.environmentManager?.environments?.get(7)?.group;
        return !!(ch7 && ch7.visible !== false && ch7.userData?.distantHole?.userData?.horizon?.visible);
    }

    /**
     * The black hole whose shadow is drawn this frame (exactly one is, from chapter 6's omen to
     * chapter 7's great hole): its world centre and shadow radius, from the lens targets the
     * chapters keep for the post pass. null when neither is on screen.
     * @private
     */
    _resolveInflowHole() {
        const environments = this.environmentManager?.environments;
        const lens7 = environments?.get(7)?.group?.userData?.lensWorldPos;
        if (this._isGreatHoleShadowLive() && lens7?.lensRadius > 0) {
            return { centre: lens7, radius: lens7.lensRadius, reveal: 1 };
        }
        const ch6 = environments?.get(6)?.group;
        const omen = ch6?.userData?.blackHole;
        const shadow = omen?.userData?.shadow;
        const lens6 = ch6?.userData?.lensWorldPos;
        if (ch6?.visible !== false && omen?.visible !== false && shadow?.visible && lens6?.lensRadius > 0) {
            return {
                centre: lens6,
                radius: lens6.lensRadius * shadow.scale.x,
                reveal: omen.userData.uReveal?.value ?? 1,
            };
        }
        return null;
    }

    /**
     * Give up on the One World (ADR-0022): chapters 2-5 play on without their ground, against
     * the corridor's sheets and the atmosphere, and the journey stays playable. LOUDLY: a
     * player-visible banner and a persisted localStorage log, because that state is
     * self-consistent enough to pass for a quieter map. Shared by a failed build and a failed
     * post-reveal compile.
     * @private
     */
    _abandonOneWorld(error) {
        const world = this.oneWorld;
        this.oneWorld = null;
        this.oneWorldEnabled = false;
        this._oneWorldVisible = undefined;
        if (world?.group) {
            this.scene?.remove(world.group);
            try {
                world.dispose?.();
            } catch { /* already broken; the scene no longer holds it */ }
        }
        // Reporting must never break the journey, hence its own guard.
        try {
            reportWorldBuildFailure(error);
        } catch { /* diagnostic only */ }
    }

    /**
     * @param {THREE.Object3D} group
     * @param {string} [label]
     * @param {{rethrow?: boolean}} [options] rethrow: hand a failed compile to the caller
     *   instead of only logging it (the post-reveal One World compile falls back on it)
     */
    async _prewarmGroup(group, label = 'group', { rethrow = false } = {}) {
        if (!group || !this.renderer || !this.scene || !this.camera) return;
        // UNDER THE LIVE LOOP (item 2.15) the deep-reveal below must NOT run: it would make the
        // group visible for the whole compile, so live frames would DRAW it — a corridor and a
        // whole world popping in at p=0, and every not-yet-compiled pipeline created synchronously
        // on a visible frame (13 of them, measured). The live path reveals each object only for
        // compileAsync's synchronous prologue instead (compileObjectsFannedOut's includeHidden +
        // launchCompileInScenePassPrologue), which is exactly what this reveal was for.
        if (this._renderLoopActive()) {
            try {
                await this._compileGroupThroughPost(group, { live: true });
                console.log(`[OdysseyBoard] Prewarmed ${label} shaders (live loop)`);
            } catch (error) {
                console.warn(`[OdysseyBoard] Shader prewarm failed for ${label}:`, error);
                if (rethrow) throw error;
            }
            return;
        }
        const previousVisibility = group.visible;
        // Force EVERY descendant visible + frustum-uncullable during compile: groups like
        // the corridor field toggle per-chapter sub-groups by .visible, and compileAsync
        // skips invisible objects — so we must reveal them all to build every pipeline.
        const overrides = [];
        group.traverse((child) => {
            if (child === group) return;
            // NEVER reveal lights: they compile nothing, and a revealed light enters the render
            // list — the lights key (light ids, count) then differs from the live pass, the warm
            // builds a different program, and three disposes one side's pipelines when the key
            // flips back (chapter-light-pool.js: the pool's lights are VIRTUAL, visible=false).
            if (child.isLight) return;
            overrides.push({ child, visible: child.visible, frustumCulled: child.frustumCulled });
            child.visible = true;
            if (child.isMesh || child.isPoints || child.isLine || child.isSprite) {
                child.frustumCulled = false;
            }
        });
        try {
            group.visible = true;
            // Compile against the post pass target (the live render path) — async, never
            // blocks main. See _compileGroupThroughPost.
            await this._compileGroupThroughPost(group);
            console.log(`[OdysseyBoard] Prewarmed ${label} shaders`);
        } catch (error) {
            console.warn(`[OdysseyBoard] Shader prewarm failed for ${label}:`, error);
            if (rethrow) throw error;
        } finally {
            group.visible = previousVisibility;
            overrides.forEach(({ child, visible, frustumCulled }) => {
                child.visible = visible;
                child.frustumCulled = frustumCulled;
            });
        }
    }

    async initRenderer() {
        const pixelRatio = this._scenePixelRatio();
        // WebGPU with automatic WebGL2 fallback (one TSL codebase runs on both backends).
        // ?forceWebGL=1 forces the WebGL2 backend for QA/parity testing.
        const forceWebGL = new URLSearchParams(window.location.search).get('forceWebGL') === '1';
        const powerPreference = readBooleanUrlFlag('odysseyLowPowerGpu') ? 'low-power' : 'high-performance';
        // ITEM 2.5: requestAdapter + requestDevice is ~97 % of this bucket and depends on nothing
        // the board knows, so it was started while the menu was up (rendering/webgpu-device-warm.js).
        // Await it here — it is normally long resolved — and hand the device to three, which then
        // skips its own request. three does NOT destroy an injected device (dispose() guards on
        // parameters.device), so it survives a board teardown and the next entry reuses it.
        const warmDevice = forceWebGL ? null : await warmWebGpuDevice({ powerPreference });
        this.renderer = new THREE.WebGPURenderer({
            ...(warmDevice ? { device: warmDevice } : {}),
            // QW1: scene-pass MSAA dropped (antialias:false). Edges are softened by the post
            // graph (ACES + grade + grain); MSAA on a full-res HalfFloat scene RT was a ~4×
            // sample multiplier on the heaviest pass. Biggest steady-state GPU win.
            antialias: false,
            alpha: true,
            forceWebGL,
            // Lane B of the §8 budget is the Radeon 610M iGPU, and a run that asks for
            // 'high-performance' gets handed the discrete part no matter what Chromium's
            // force_low_power_gpu switch says — the measurement would silently be Lane A
            // again, at Lane B's resolution, and nobody would be able to tell from the file.
            powerPreference,
            // Batch0: enable GPU timestamp tracking so renderer.info.render.timestamp is
            // populated (resolved after each render). ONLY when the ?odysseyAAA debug overlay is
            // active — otherwise the query pool fills and overflows (the renderer tracks queries
            // that nothing resolves once the per-frame resolve is gated to the overlay too).
            // Also for the adaptive controller's GPU headroom veto (WebGPU only, resolved every
            // ADAPTIVE_GPU_RESOLVE_MS by _tickAdaptiveGpuTiming so the pool never fills).
            trackTimestamp: isOdysseyAAADebugEnabled() || readBooleanUrlFlag('odysseyGpuProfile')
                || (this._adaptiveGpuTiming && !forceWebGL),
        });
        await this.renderer.init();
        // three's mipmap pipelines compiled off the GPU process's main thread before the chapters'
        // textures need them (two synchronous creations at every board start otherwise).
        if (readFlag('mipmapPipelineWarm', true)) warmMipmapPipelines(this.renderer);
        // three's uniform groups without the Set they fill and clear at every upload: on the map that
        // left 3-5 MB a second of dead tables in the old heap, and a major collection (a burst of late
        // frames) 6-13 times a minute.
        if (readFlag('uniformRangeCounters', true)) ensureUniformRangeCounters(this.renderer);
        // WAVE -1c — name the passes the timestamp pool measures. AFTER init(): the renderer
        // constructs its own default InspectorBase and calls its init() from inside the init
        // promise, so replacing the slot afterwards is the clean seam. Gated on the profile flag
        // (not on trackTimestamp, which the ?odysseyAAA overlay also turns on) so the render-path
        // callback exists only in runs that actually read passes[].
        if (this.gpuProfileEnabled) this._installPassLabelInspector();
        this.isWebGPU = this.renderer.backend?.isWebGPUBackend === true;
        this.isWebGL = this.renderer.backend?.isWebGLBackend === true;
        // The veto rides WebGPU timestamps only (the WebGL2 pool is 256 queries and its timer
        // queries are another driver path); a device without timestamp-query drops it by itself.
        if (this._adaptiveGpuTiming && (!this.isWebGPU || this.renderer.backend?.trackTimestamp !== true)) {
            this._adaptiveGpuTiming = false;
            if (this.isWebGL && !isOdysseyAAADebugEnabled() && !readBooleanUrlFlag('odysseyGpuProfile')) {
                this.renderer.backend.trackTimestamp = false;
            }
        }
        // Tonemapping happens in the TSL post graph (manual ACES) → renderer stays linear.
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
        this.renderer.setPixelRatio(pixelRatio);
        this.renderer.setClearColor(0x050510, 1);
        this.container.appendChild(this.renderer.domElement);
        console.log(`[OdysseyBoard] Renderer backend: ${this.isWebGPU ? 'WebGPU' : 'WebGL2 (fallback)'}`);

        this._watchGpuLoss();
    }

    /** @private GPU-loss resilience for whichever backend the board got (see below). */
    _watchGpuLoss() {
        // GPU-loss resilience (plan §4.2): a WebGPU device loss is TERMINAL (no restore
        // event) — without this, the board renders black forever with unhandled
        // popErrorScope rejections. Monitor the device so the loss is broadcast on the
        // bus, and register with the coordinator so the loss stops the render loop and
        // routes out through the coordinator's existing path (EXIT_TO_MAIN_MENU). No
        // in-place Odyssey rebuild is attempted: recover() throws so the coordinator's
        // failure path routes out immediately — the same terminal one-attempt-then-out
        // treatment WebGPU losses already get for themes.
        if (this.isWebGPU) {
            const device = this.renderer.backend?.device || null;
            if (device) {
                this._gpuMonitorUnsub = gpuResilience.monitorWebGPU(device, { label: 'odyssey-board' });
            }
            this._gpuSurfaceUnregister = registerGpuSurface('odyssey-board', {
                recover: () => {
                    this.pauseRendering();
                    throw new Error('Odyssey WebGPU device loss is terminal — routing out');
                },
            });
        } else if (this.renderer?.domElement) {
            // The WebGL2 fallback: three r186 marks the backend lost and drops every frame, with
            // no restore of its own, so the board sat frozen or black with no way out (audit
            // 2026-10-18). Treated as the WebGPU loss is: stop drawing and route out.
            this._gpuMonitorUnsub = gpuResilience.monitorWebGL(this.renderer.domElement, {
                label: 'odyssey-board',
                onLost: () => {
                    if (this._disposed) return;
                    this.pauseRendering();
                    eventBus.emit(EVENTS.EXIT_TO_MAIN_MENU, { reason: 'gpu-loss-unrecoverable' });
                },
            });
        }
    }

    initScene() {
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x050510, 0.008);
    }

    initCamera() {
        const aspect = this.container.clientWidth / this.container.clientHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 9000);
        this.camera.position.set(0, 5, 30);
        this.camera.lookAt(0, 0, 0);
    }

    setupPostProcessing() {
        // Use enhanced PostProcessingStack instead of basic bloom
        // This provides chromatic aberration, dynamic vignette, and film grain
        // based on quality preset.
        //
        // The cinematic journey uses OdysseyFallbackPipeline by default: the base stack
        // plus exposure, ACES, and director-grade passes for a consistent filmic finish.
        // ?odysseyAAA=1 now controls only the diagnostics overlay.
        this.debugOverlayActive = isOdysseyAAADebugEnabled();
        this.aaaPostActive = this.cinematicJourneyActive;
        try {
            const bloomScaleOverride = Number.parseFloat(readUrlValue('odysseyPerfBloomScale'));
            const postQualityOverride = Number.parseFloat(readUrlValue('odysseyPerfPostQuality'));
            const bloomScale = Number.isFinite(bloomScaleOverride)
                ? Math.min(1, Math.max(0.1, bloomScaleOverride))
                : ODYSSEY_BLOOM_SCALE;
            // RCAS sharpen on DRS'd output (three r185 SharpenNode; upgrade plan §11 item 4).
            // Default ON; opt out with ?odysseySharpen=0 (A/B at a low ?odysseyPixelRatio).
            // ?odysseySharpenMax=<0..1> overrides the lobe fraction reached at the 0.65 floor.
            const sharpenFlag = getUrlSearchParams()?.get('odysseySharpen');
            const sharpenEnabled = !(sharpenFlag === '0' || sharpenFlag === 'false' || sharpenFlag === 'off');
            const sharpenMaxOverride = Number.parseFloat(readUrlValue('odysseySharpenMax'));
            // WebGPU TSL post graph: bloom + ACES + per-chapter grade + CA + vignette + grain.
            // API-compatible with the old PostProcessingStack (update/render/resize/seam/dispose).
            this.postProcessingStack = new OdysseyTslPipeline(this.renderer, this.scene, this.camera, {
                // Tamed from the preset default: the additive path/node glow was blowing out
                // to pure white (see journey audit). Lower strength + higher threshold so only
                // genuinely bright emitters bloom and the scene keeps its colour/contrast.
                enableBloom: this.qualityPreset.enableBloom !== false
                    && !readBooleanUrlFlag('odysseyPerfDisableBloom'),
                bloomScale,
                bloomStrength: 0.32,
                bloomThreshold: 0.85,
                bloomRadius: 0.7,
                // Scene-pass MSAA (meadow petal aliasing fix), High tier and above only —
                // the sub-pixel wildflower geometry needs real sample coverage; lower tiers
                // keep QW1's zero-sample pass (the iGPU budget that motivated it).
                // 4 from High up, unless the game's antialiasing is off (themes/shared/scene-antialias.js).
                sceneSamples: this._builtQuality?.sceneSamples
                    ?? (['High', 'Ultra', 'Extreme'].includes(this.qualityName) ? 4 : 0),
                sharpen: sharpenEnabled,
                sharpenMaxAmount: Number.isFinite(sharpenMaxOverride) ? sharpenMaxOverride : undefined,
            });
            if (Number.isFinite(postQualityOverride)) {
                this.postProcessingStack.setPostQuality(postQualityOverride);
            }
            this.postProcessingStack.setSize(this.container.clientWidth, this.container.clientHeight);
            // Seat the ladder's tier-0 bloom target to what the pipeline was ACTUALLY authored
            // with. Read it back off the pipeline rather than re-deriving it, so a
            // ?odysseyPerfBloomScale override is honoured instead of being stomped to the
            // controller's hardcoded 0.5 the first time a pressure episode recovers.
            this.adaptiveQuality?.setBaselineBloomScale(this.postProcessingStack.bloomScale);
            this._syncOutputSharpen(); // the policy / ?odysseyPixelRatio may already start below 1
            this.composer = null;
            this.bloomPass = null;
            console.log(`[OdysseyBoard] OdysseyTslPipeline initialized (${this.qualityName})`);
        } catch (error) {
            this.aaaPostActive = false;
            this.postProcessingStack = null;
            this.composer = null;
            // No post: render the scene directly (renderFrame falls through to renderer.render).
            console.warn('[OdysseyBoard] OdysseyTslPipeline failed; rendering without post:', error);
        }
    }

    setupLighting() {
        // When the cinematic atmosphere is active it owns the global light rig
        // (key + ambient + fill) via OdysseyAtmosphere, so skip the board's own
        // static globals to avoid double-lighting.
        if (this.aaaPostActive) {
            return;
        }

        // Ambient light
        this.globalAmbientLight = new THREE.AmbientLight(0x404080, 0.3);
        this.scene.add(this.globalAmbientLight);
        this.environmentManager?.registerAmbientLight(this.globalAmbientLight);

        // Main directional light
        const directional = new THREE.DirectionalLight(0xffffff, 0.5);
        directional.position.set(10, 30, 20);
        this.scene.add(directional);

        // Point lights for path glow
        const pathLight1 = new THREE.PointLight(0x6688ff, 0.5, 50);
        pathLight1.position.set(0, 10, 0);
        this.scene.add(pathLight1);
    }

    /**
     * A2 — create the global atmosphere light rig (ambient + key + fill) so it exists
     * BEFORE the chapter compile pool launches (opt-in via ?odysseyLightsFirst=1). In the
     * default path this rig is born in setupDirector() AFTER the compile barrier, so the
     * first real render re-specializes every lit chapter pipeline on the changed light-set
     * hash (the ~5.5s/chapter warm-render suspect). Idempotent — setupDirector() reuses
     * this.atmosphere when it's already been hoisted. Same motivation as the post-target
     * hoist in initialize() (compiles must see their final render/lighting context).
     */
    _createAtmosphereLightRig() {
        if (this.atmosphere || !this.aaaPostActive) return;
        try {
            this.atmosphere = new OdysseyAtmosphere(this.scene, this.renderer);
            this.environmentManager?.setAtmosphereOwned(true);
            console.log('[OdysseyBoard] Atmosphere light rig hoisted before compile pool (odysseyLightsFirst)');
        } catch (error) {
            console.warn('[OdysseyBoard] Early atmosphere hoist failed (non-fatal):', error);
            this.atmosphere = null;
        }
    }

    /**
     * Set up the cinematic Odyssey spine: the director (conductor), the audio
     * reactor, and the optional debug overlay (?odysseyAAA=1).
     */
    async setupDirector() {
        try {
            this.director = new OdysseyDirector({
                chapterPositions: this.presentationLayout?.chapterPositions,
            });
            this.audioReactor = new OdysseyAudioReactor(this.soundManager);

            // The director-driven global atmosphere (graded sky-dome + fog +
            // shared key/ambient/fill light rig). When on,
            // it owns the global look so ChapterEnvironmentManager yields fog/clear/
            // ambient (it still detects chapter changes for the FOV pulse).
            if (this.aaaPostActive) {
                // Reuse the rig if ?odysseyLightsFirst hoisted it before the compile pool.
                if (!this.atmosphere) {
                    this.atmosphere = new OdysseyAtmosphere(this.scene, this.renderer);
                }
                // Parallax mid/far depth filler so the corridor between chapter set pieces
                // is never empty void (reads chapter-profile + path-utils; one cohesive rig).
                this.corridorField = new OdysseyCorridorField(this.scene, {
                    // Act II is a continuous landscape now, not a set piece with void around
                    // it — its parallax sheets would be overdraw in front of a real horizon
                    // (and are its backdrop when the world could not be built).
                    suppressedChapters: this.oneWorldEnabled ? ONE_WORLD_CHAPTERS : [],
                });
                // THE STEAM QUENCH — the ch1 -> Act II occlusion moment (playground-proven in
                // ?effect=seam-12-dive). Earth Core is a molten cavern and the rail enters Act
                // II ~160u below sea level, so the handoff is fire meeting water; the profile
                // already authors it as `stinger: 'steam-quench'`. Seated on the rail AT the
                // boundary so the camera flies through it rather than watching it pass.
                try {
                    const boundary12 = this.presentationLayout?.chapterPositions?.[1];
                    if (Number.isFinite(boundary12)) {
                        // The golden climb's decks per tier (each costs a full-screen noise pass).
                        this.steamQuench = createSteamQuench({
                            decks: pickByQualityTier(this.qualityName, STEAM_DECKS_BY_TIER),
                        });
                        const at = getOdysseyPathPointAt(boundary12);
                        this.steamQuench.mesh.position.set(at.x, at.y, at.z);
                        this.steamQuench.mesh.visible = false; // gated in the update below
                        this.scene.add(this.steamQuench.mesh);
                        this._steamBoundary = boundary12;
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] steam quench unavailable (non-fatal):', error);
                    this.steamQuench = null;
                }
                // THE FOLD'S HYPERCUBES (chapter 7) — made here, hidden, so the board-presentation
                // compile builds their pipeline before the reveal: made on the first fold frame
                // they compiled there, on a live frame (a stall on WebGL2, a pop-in on WebGPU).
                // They wait, clock and all, for that frame (_updateFoldHypercubes).
                try {
                    if (!this._foldHypercubes) {
                        this._foldHypercubes = createFoldHypercubes({ count: 8 });
                        this._foldHypercubes.mesh.visible = false;
                        this.scene.add(this._foldHypercubes.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] fold hypercubes made early unavailable (non-fatal):', error);
                    this._foldHypercubes = null;
                }
                // THE WHALE PASS — a mother and calf circling over the ocean ascent (see
                // composition/odyssey-whale-pass.js). Created HIDDEN and GPU-free; it is fetched,
                // live-compiled and only then shown by _tickWhalePass, so it can never create a
                // pipeline on a live frame. BISECT LEVER: ?odysseyNoWhales=1.
                try {
                    const c1 = this.presentationLayout?.chapterPositions?.[1];
                    const c2 = this.presentationLayout?.chapterPositions?.[2];
                    const noWhales = typeof window !== 'undefined'
                        && new URLSearchParams(window.location?.search || '').get('odysseyNoWhales') === '1';
                    if (this.oneWorldEnabled && !noWhales && Number.isFinite(c1) && Number.isFinite(c2)) {
                        // The pair roams its own route in the ocean (odyssey-ocean-roam.js).
                        this.whalePass = createWhalePass({
                            seaLevel: ODYSSEY_SEA_LEVEL,
                            shallowColour: new THREE.Color(...sampleColourScript(0.12).skyHorizon),
                            deepColour: new THREE.Color(...sampleColourScript(0.0).skyHorizon),
                        });
                        this.scene.add(this.whalePass.group);
                        this._whaleRange = [c1, c2];
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] whale pass unavailable (non-fatal):', error);
                    this.whalePass = null;
                }
                // THE OCEAN'S VISITORS — a whale shark and a manta in the deep half of the ascent
                // (composition/odyssey-ocean-visitors.js). The whale pass's lifecycle exactly:
                // hidden and GPU-free until fetched, live-compiled while idle, then shown
                // (_tickOceanVisitors). BISECT LEVER: ?odysseyNoVisitors=1.
                try {
                    const c1 = this.presentationLayout?.chapterPositions?.[1];
                    const c2 = this.presentationLayout?.chapterPositions?.[2];
                    const noVisitors = typeof window !== 'undefined'
                        && new URLSearchParams(window.location?.search || '').get('odysseyNoVisitors') === '1';
                    if (this.oneWorldEnabled && !noVisitors && Number.isFinite(c1) && Number.isFinite(c2)) {
                        // They roam their own routes in the ocean, as the whales do (odyssey-ocean-roam.js).
                        this.oceanVisitors = createOceanVisitors({
                            seaLevel: ODYSSEY_SEA_LEVEL,
                            shallowColour: new THREE.Color(...sampleColourScript(0.12).skyHorizon),
                            deepColour: new THREE.Color(...sampleColourScript(0.0).skyHorizon),
                        });
                        this.scene.add(this.oceanVisitors.group);
                        this._visitorsRange = [c1, c2];
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] ocean visitors unavailable (non-fatal):', error);
                    this.oceanVisitors = null;
                }
                // THE EARTH BELOW (2026-10-24, docs/ODYSSEY_INTO_SPACE_2026-10.md step 2) — the
                // round planet the 5->6 climb leaves. It replaces the cloud bank, whose band of
                // cloud was painted above the horizon. Driven by orbitEarthAt in the update below.
                // BISECT LEVER: ?odysseyNoEarth=1.
                try {
                    if (!readBooleanUrlFlag('odysseyNoEarth')) {
                        // It arrives wearing the world's own air (THE SEAM in its module).
                        this.orbitEarth = createOrbitEarth({
                            haze: this.oneWorld?.hazeFor ?? null,
                            worldAir: this.oneWorld?.earthAirFor ?? null,
                            qualityTier: this.qualityName,
                        });
                        this.scene.add(this.orbitEarth.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] the Earth below unavailable (non-fatal):', error);
                    this.orbitEarth = null;
                }
                // THE SUMMIT BIRDS — griffon vultures soaring beside the chapter-5 mountain (see
                // composition/odyssey-summit-birds.js). One opaque instanced draw, created here
                // so the board-presentation compile below builds its pipeline before the reveal;
                // after that it is uniforms only. BISECT LEVER: ?odysseyNoBirds=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoBirds')) {
                        this.summitBirds = createSummitBirds({
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                        });
                        this.scene.add(this.summitBirds.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] summit birds unavailable (non-fatal):', error);
                    this.summitBirds = null;
                }
                // THE LOWLAND FLIGHTS — gulls over the surf, swallows over the meadows and a skein
                // of geese across the massif (chapters 3-4, composition/odyssey-flights.js). Same
                // pattern as the summit birds: one opaque instanced draw per flock (the Blender
                // birds, all three on one material and so one pipeline) created here, so the
                // board-presentation compile below builds it before the reveal; uniforms after.
                // BISECT LEVER: ?odysseyNoFlights=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoFlights')) {
                        this.flights = createOdysseyFlights({
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            // The swallow fly-by past the meadow orbs; ?odysseyNoSwallowFlyby=1 drops it.
                            ...(readBooleanUrlFlag('odysseyNoSwallowFlyby') ? { flyby: null } : {}),
                        });
                        this.scene.add(this.flights.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] flights unavailable (non-fatal):', error);
                    this.flights = null;
                }
                // THE MASSIF'S EAGLE (chapters 4-5, composition/odyssey-eagle.js). Created HIDDEN
                // and GPU-free like the whale pass: fetched as chapter 4 approaches, live-compiled
                // while idle, only then drawn (see _tickEagle). BISECT LEVER: ?odysseyNoEagle=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoEagle')) {
                        this.eagle = createOdysseyEagle({
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                        });
                        this.scene.add(this.eagle.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] eagle unavailable (non-fatal):', error);
                    this.eagle = null;
                }
                // THE GLADE'S DEER (chapters 2-3, composition/odyssey-deer.js): a herd of red deer
                // grazing the slope above the chapter-3 shore. Created HIDDEN and GPU-free like the
                // eagle: fetched as chapter 2 begins, live-compiled while idle, only then drawn (see
                // _tickDeer). Their hooves stand on the world's own height mirror.
                // BISECT LEVER: ?odysseyNoDeer=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoDeer')) {
                        this.deer = createOdysseyDeer({
                            lightAt: this.oneWorld?.cloudPalette?.islandLightAt,
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            heightAt: this.oneWorld?.heightAt || undefined,
                        });
                        this.scene.add(this.deer.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] deer unavailable (non-fatal):', error);
                    this.deer = null;
                }
                // LIFE AT THE POND (chapter 3, composition/odyssey-pond-life.js): two swans on the
                // tarn (their wakes drawn by its water), a heron in its shallows, a hind and calf
                // that come down to drink. The deer's lifecycle (see _tickPondLife).
                // BISECT LEVER: ?odysseyNoPondLife=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoPondLife')) {
                        this.pondLife = createOdysseyPondLife({
                            lightAt: this.oneWorld?.cloudPalette?.islandLightAt,
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            heightAt: this.oneWorld?.heightAt || undefined,
                            world: this.oneWorld,
                        });
                        this.scene.add(this.pondLife.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] pond life unavailable (non-fatal):', error);
                    this.pondLife = null;
                }
                // THE MASSIF'S IBEX (chapter 4, composition/odyssey-ibex.js): a buck, two nannies and a
                // kid on the rock band's shelf at the massif's foot; the deer's lifecycle (fetched near
                // their window, live-compiled while idle, then drawn). BISECT LEVER: ?odysseyNoIbex=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoIbex')) {
                        this.ibex = createOdysseyIbex({
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            heightAt: this.oneWorld?.heightAt || undefined,
                        });
                        this.scene.add(this.ibex.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] ibex unavailable (non-fatal):', error);
                    this.ibex = null;
                }
                // THE MEADOW'S WILD HORSES (chapters 3-4, composition/odyssey-horses.js): the deer's
                // lifecycle (driveOdysseyHorses). BISECT LEVER: ?odysseyNoHorses=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoHorses')) {
                        this.horses = createOdysseyHorses({
                            lightAt: this.oneWorld?.cloudPalette?.islandLightAt,
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            heightAt: this.oneWorld?.heightAt || undefined,
                        });
                        this.scene.add(this.horses.group);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] wild horses unavailable (non-fatal):', error);
                    this.horses = null;
                }
                // THE AIR (composition/odyssey-air-motes.js): pollen over the shore, down on the
                // meadows, diamond dust on the climb — one additive draw of world-anchored motes in
                // a box round the eye, built here (presentation compile), uniforms after. Fewer on
                // the lower tiers. BISECT LEVER: ?odysseyNoAirMotes=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoAirMotes')) {
                        const lean = this.qualityName === 'Minimal' || this.qualityName === 'Low';
                        this.airMotes = createOdysseyAirMotes({
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            count: lean ? 420 : 900,
                        });
                        this.scene.add(this.airMotes.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] air motes unavailable (non-fatal):', error);
                    this.airMotes = null;
                }
                // THE MEADOWS' NEAR LIFE (composition/odyssey-meadow-life.js): blossom petals on the
                // wind and butterflies crossing the lens over the meadows — one opaque draw in a box
                // round the eye, same contract as the motes. BISECT LEVER: ?odysseyNoMeadowLife=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoMeadowLife')) {
                        const lean = this.qualityName === 'Minimal' || this.qualityName === 'Low';
                        this.meadowLife = createOdysseyMeadowLife({
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                            petals: lean ? 240 : 520,
                        });
                        this.scene.add(this.meadowLife.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] meadow life unavailable (non-fatal):', error);
                    this.meadowLife = null;
                }
                // THE SUMMIT'S SPINDRIFT (composition/odyssey-summit-spindrift.js): snow torn off the
                // hero summit streaming west into the banner cloud. Same contract as the motes.
                // BISECT LEVER: ?odysseyNoSpindrift=1.
                try {
                    if (this.oneWorldEnabled && !readBooleanUrlFlag('odysseyNoSpindrift')) {
                        const hero = ODYSSEY_MASSIFS.find((m) => m.id === 'hero');
                        const heightAt = this.oneWorld?.heightAt || odysseyWorldHeight;
                        this.spindrift = createSummitSpindrift({
                            summit: hero ? findHeroSummit(heightAt, hero) : undefined,
                            sunColour: this.oneWorld?.cloudPalette?.sunColour || null,
                            hazeColour: this.oneWorld?.cloudPalette?.skyHorizon || null,
                        });
                        this.scene.add(this.spindrift.mesh);
                    }
                } catch (error) {
                    console.warn('[OdysseyBoard] spindrift unavailable (non-fatal):', error);
                    this.spindrift = null;
                }
                this.environmentManager?.setAtmosphereOwned(true);
                this.thresholdDirector = new ChapterThresholdDirector(this.scene, this.pathRenderer?.pathCurve, {
                    chapterPositions: this.presentationLayout?.chapterPositions,
                    qualityName: this.qualityName,
                });
                // FIRST-TRANSITION HITCH FIX: the corridor field + the seam-only breach are
                // NOT chapter env groups, so the per-chapter prewarm misses them and their
                // WebGPU pipelines compile on the FIRST transition (lag once, smooth after).
                // Compile them during load — joining the parallel startup compile pool when
                // one is open (their driver compiles overlap the main-thread setup work; the
                // pool barrier in initialize() awaits them before the warm-up replay).
                const corridorWarm = this._prewarmGroup(this.corridorField?.group, 'corridor field');
                const breachWarm = this._prewarmGroup(this.thresholdDirector?.group, 'threshold breach');
                // Deferred (item 2.15): the post-reveal queue compiles One World through the
                // live-loop path, so it is not started here at all.
                // Deferred past the reveal only when the opening frame does not show the world: a
                // map that opens on an Act II orb draws it first in the warm-up, which would create
                // its pipelines synchronously behind the loading cover.
                const deferred = this.deferSeamCompiles && !!this._compilePool && !this._revealShowsWorld();
                // The world is not a chapter env group either, so it misses the same prewarm
                // and would compile four materials on the first Act II frame — the whole point
                // of collapsing 66 materials into 4 is lost if they land as a cold stall.
                // Compiled here, a world that cannot build falls back as it does after the reveal.
                const worldGroup = this.oneWorld?.group;
                const worldWarm = deferred ? null : this._prewarmGroup(worldGroup, 'one world', { rethrow: true })
                    .catch((error) => this._abandonWorldAfterFailedCompile(error, worldGroup));
                // The board's OWN presentation — path tube/core/glow + chapter rings, the 55
                // level nodes and their instanced glass/glow/lock/star meshes, the starfield —
                // is added straight to the scene, outside every group above, so nothing
                // compiled it: measured 2026-08-21 (renderer key trace) as the 14 pipelines
                // still created synchronously on the first live frame once every re-create
                // cause was gone. A pseudo-group over the scene's direct children minus the
                // groups already in the pool compiles exactly that residue (each cache-hit
                // compileAsync costs ~22 ms, so the covered groups are excluded, not re-walked).
                const boardWarm = this._prewarmGroup(this._boardPresentationGroup(), 'board presentation');
                if (this._compilePool) {
                    // ITEM 2.15: ONE WORLD leaves the pre-reveal barrier. It was 1,944 ms of
                    // driver time competing with chapter 1's 2,543 before the board could appear,
                    // and it is the one group the reveal provably never draws — the act gate keeps
                    // it invisible until Act II, a whole chapter of scrolling away. Item 2.11 made
                    // compiling under the live loop safe, so it compiles right after the reveal.
                    //
                    // The corridor field and the seam breach STAY in the barrier even though they
                    // only draw at a transition: the pre-reveal warm-up replay renders the whole
                    // scene, so deferring them just moved their compile into that SYNCHRONOUS
                    // render (measured: warmup 62 -> 203 ms, board visible +348, frame max
                    // 467 -> 707 — worse than the barrier time they saved). Their combined
                    // compile is ~0.7 s against One World's ~1.9 s, so this split takes the win
                    // and leaves the trap.
                    this._compilePool.push(
                        this._timedCompile('board', boardWarm),
                        this._timedCompile('corridor', corridorWarm),
                        this._timedCompile('breach', breachWarm),
                    );
                    if (deferred) {
                        this._deferredCompileGroups = [
                            { label: 'one-world', group: () => this.oneWorld?.group },
                        ];
                    } else {
                        this._compilePool.push(this._timedCompile('one-world', worldWarm));
                    }
                } else {
                    await corridorWarm;
                    await breachWarm;
                    await worldWarm;
                    await boardWarm;
                }
            }

            if (this.debugOverlayActive) {
                this.debugOverlay = new OdysseyDebugOverlay();
                console.log('[OdysseyBoard] Odyssey debug overlay active (?odysseyAAA=1)');
            }
        } catch (error) {
            console.warn('[OdysseyBoard] Director setup failed (non-fatal):', error);
            this.director = null;
            this.audioReactor = null;
            this.debugOverlay = null;
            this.corridorField = null;
            this.thresholdDirector = null;
        }
    }

    // =============================
    // Background Elements
    // =============================

    createGlobalParticleTexture() {
        if (typeof document === 'undefined') return null;
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');

        const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
        grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.4)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');

        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 32, 32);

        return new THREE.CanvasTexture(canvas);
    }

    createStarfield() {
        const count = this.qualityPreset.starCount;
        const geometry = new THREE.BufferGeometry();

        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const sizes = new Float32Array(count);

        for (let i = 0; i < count; i++) {
            const i3 = i * 3;

            // Distribute stars in a large sphere
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const radius = 200 + Math.random() * 300;

            positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
            positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            positions[i3 + 2] = radius * Math.cos(phi);

            // Vary star colors (white to blue to purple)
            const colorMix = Math.random();
            colors[i3] = 0.7 + colorMix * 0.3;
            colors[i3 + 1] = 0.7 + colorMix * 0.3;
            colors[i3 + 2] = 0.9 + colorMix * 0.1;

            sizes[i] = 1 + Math.random() * 2;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const material = new THREE.PointsMaterial({
            // No `map`: on WebGPU a PointsMaterial map samples the point uv, which a
            // THREE.Points geometry lacks ("uv not found" warning every frame). Solid
            // additive vertex-coloured points read fine for a distant starfield.
            size: 2.0,
            vertexColors: true,
            sizeAttenuation: true,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });

        this.stars = new THREE.Points(geometry, material);
        this.scene.add(this.stars);
    }

    // NOTE (remediation Phase 2): createNebula() and createAmbientParticles()
    // were removed here. createNebula() was the lone remaining raw
    // THREE.ShaderMaterial in the entire odyssey/ tree (a GLSL gradient plane),
    // which the WebGPU backend cannot compile — but it was never called from the
    // live init path (only createStarfield() above is). Both were dead code that
    // falsely signalled an incomplete WebGPU migration. The odyssey render path
    // is now verifiably NodeMaterial/TSL-only.

    // =============================
    // Interaction
    // =============================

    setupInteraction() {
        if (this.interactionAttached || !this.renderer?.domElement) {
            return;
        }

        const canvas = this.renderer.domElement;

        canvas.addEventListener('mousemove', this.boundHandlers.mousemove);
        canvas.addEventListener('mouseleave', this.boundHandlers.mouseleave);
        canvas.addEventListener('click', this.boundHandlers.click);

        // Touch support
        canvas.addEventListener('touchstart', this.boundHandlers.touchstart);
        canvas.addEventListener('touchmove', this.boundHandlers.touchmove);
        canvas.addEventListener('touchend', this.boundHandlers.touchend);

        document.addEventListener('wheel', this.boundHandlers.wheel, ODYSSEY_WHEEL_CAPTURE_OPTIONS);
        // Resize stays attached through locks (orb entries, the scenic flow): a lock is not a
        // reason to miss a fullscreen switch. Only dispose removes it.
        if (!this._resizeListening) {
            window.addEventListener('resize', this.boundHandlers.resize);
            this._resizeListening = true;
        }

        this.interactionAttached = true;
    }

    teardownInteraction() {
        if (!this.interactionAttached) {
            return;
        }

        const canvas = this.renderer?.domElement;
        if (canvas) {
            canvas.removeEventListener('mousemove', this.boundHandlers.mousemove);
            canvas.removeEventListener('mouseleave', this.boundHandlers.mouseleave);
            canvas.removeEventListener('click', this.boundHandlers.click);
            canvas.removeEventListener('touchstart', this.boundHandlers.touchstart);
            canvas.removeEventListener('touchmove', this.boundHandlers.touchmove);
            canvas.removeEventListener('touchend', this.boundHandlers.touchend);
        }

        document.removeEventListener('wheel', this.boundHandlers.wheel, ODYSSEY_WHEEL_CAPTURE_OPTIONS);
        this.interactionAttached = false;
    }

    onMouseMove(event) {
        if (this.layoutEditor?.isBoardInteractionBlocked?.()) {
            return;
        }

        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        // The look around (LOOK_AROUND in the camera): a mouse over the map, not a pen or touch.
        if ((!event.pointerType || event.pointerType === 'mouse') && !event.sourceCapabilities?.firesTouchEvents) {
            this.cameraController?.setLookPointer?.(this.mouse.x, this.mouse.y);
        }

        // Check for level node hover
        this.checkHover();
    }

    onClick() {
        if (this.layoutEditor?.isBoardInteractionBlocked?.()) {
            return;
        }

        if (this.hoveredLevelId !== null) {
            this.selectLevel(this.hoveredLevelId);
        } else {
            // Clicked on empty space - deselect and notify
            if (this.selectedLevelId !== null) {
                this.nodeManager?.setNodeSelected(this.selectedLevelId, false);
                this.selectedLevelId = null;
            }
            this.onEmptyClick?.();
        }
    }

    onWheel(event) {
        if (!this.shouldHandleWheelEvent(event)) {
            return;
        }

        // (Only a delta counted in pages is measured against the map's height, and reading that
        // height makes the browser lay the page out at once: not for every wheel event.)
        const delta = normalizeOdysseyWheelDelta(
            event,
            event?.deltaMode === 2 ? (this.container?.clientHeight || globalThis.window?.innerHeight || 900) : 0,
        );
        if (!delta) {
            return;
        }

        event.preventDefault();
        this._markInteraction();
        this.cameraController?.scroll(delta);
    }

    shouldHandleWheelEvent(event) {
        if (!this.isActive || this.isRenderingPaused) {
            this._wheelRoute = null;
            return false;
        }
        const target = event?.target ?? null;
        const clientX = event?.clientX;
        const clientY = event?.clientY;
        const now = performance.now();
        const held = this._wheelRoute;
        // (The same scroll: the answer stands, ODYSSEY_WHEEL_ROUTE_HOLD_MS.)
        if (held && held.target === target && held.clientX === clientX && held.clientY === clientY
            && now >= held.at && now - held.at < ODYSSEY_WHEEL_ROUTE_HOLD_MS) {
            return held.route;
        }
        const containerRect = this.container?.getBoundingClientRect?.();
        const route = shouldRouteOdysseyWheel({
            isActive: this.isActive,
            isRenderingPaused: this.isRenderingPaused,
            containerRect,
            target,
            clientX,
            clientY,
        });
        this._wheelRoute = {
            target, clientX, clientY, at: now, route,
        };
        return route;
    }

    onTouchStart(event) {
        if (event.touches.length === 1) {
            this._markInteraction();
            const touch = event.touches[0];
            const rect = this.renderer.domElement.getBoundingClientRect();
            this.mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
            this.mouse.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;
            this.touchStartY = touch.clientY;
        }
    }

    onTouchMove(event) {
        if (event.touches.length === 1) {
            this._markInteraction();
            const touch = event.touches[0];
            const delta = (this.touchStartY - touch.clientY) * 0.005;
            this.cameraController?.scroll(delta);
            this.touchStartY = touch.clientY;
        }
    }

    onTouchEnd() {
        // Check for tap selection
        this.checkHover();
        if (this.hoveredLevelId !== null) {
            this.selectLevel(this.hoveredLevelId);
        }
    }

    onResize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        // Parked (display:none) the container is 0x0: a NaN aspect and a 0 px canvas, so the
        // world came back blank after a quality or display change made mid-orb. Hold the
        // request; resumeRendering applies it once the board shows again.
        if (!(width > 0 && height > 0)) {
            this._resizePending = true;
            return;
        }
        this._resizePending = false;
        this._syncResolutionFloor();
        const pixelRatio = this._scenePixelRatio(); // the player's render scale and the live DRS

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();

        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(pixelRatio);

        // Resize post-processing stack
        if (this.postProcessingStack) {
            this.postProcessingStack.resize(width, height);
        } else if (this.composer) {
            this.composer.setSize(width, height);
        }
        this._syncOutputSharpen();
    }

    /**
     * QW2 — apply a new DRS render scale: recompute the odyssey pixel ratio and resize the
     * post stack to match. Called by the debounced DRS evaluator (never per-frame) and is the
     * hook Wave 2's adaptive-quality controller drives for its "Tier 0" resolution response.
     * @param {number} renderScale
     * @private
     */
    _applyRenderScale(renderScale) {
        if (!this.renderer) return;
        // Odyssey legibility floor (2026-08): the adaptive controller may ride the global
        // policy floor (0.5), but below ~0.65 the browser upscale turns the Ch3 meadow's
        // fine detail into visible pixel blocks. Clamp Odyssey only; when pinned here the
        // adaptive tier ladder escalates to its bloom-shed / post-soften rungs instead.
        const clampedRenderScale = Math.max(renderScale, this._resolutionFloor());
        this._drs.renderScale = clampedRenderScale;
        const width = this.container?.clientWidth || 1;
        const height = this.container?.clientHeight || 1;
        const pixelRatio = this._scenePixelRatio(clampedRenderScale);
        this.renderer.setPixelRatio(pixelRatio);
        if (this.postProcessingStack?.resize) {
            this.postProcessingStack.resize(width, height);
        } else if (this.composer?.setSize) {
            this.composer.setSize(width, height);
        }
        this._syncOutputSharpen();
    }

    /**
     * RCAS sharpen follow-through (three r185 SharpenNode; upgrade plan §11 item 4): hand
     * the TSL pipeline the LIVE render scale — the pixel ratio the renderer actually applied
     * over this tier's full-resolution ratio — so it attaches contrast-adaptive sharpening
     * only while the output is being upscaled (DRS below 0.95, or a low ?odysseyPixelRatio
     * override; the floor 0.65 reaches the full amount). Call after every setPixelRatio site
     * once the pipeline exists; edge events only (DRS is debounced, resize is user-driven).
     * No-op without the TSL pipeline (legacy/no-post paths).
     * @private
     */
    _syncOutputSharpen() {
        const pipeline = this.postProcessingStack;
        if (!pipeline?.setRenderScale || typeof this.renderer?.getPixelRatio !== 'function') return;
        // Full resolution is the player's own render scale: only the DRS's drops upscale (and
        // sharpen), never a scale the player chose, as no theme sharpens one either.
        const fullPixelRatio = computeScenePixelRatio({
            renderScale: readOdysseyRenderScale(),
            devicePixelRatio: window.devicePixelRatio || 1,
            maxPixelRatio: ODYSSEY_MAX_PIXEL_RATIO,
            sceneType: 'odyssey',
            qualityTier: this.qualityName,
        });
        pipeline.setRenderScale(fullPixelRatio > 0 ? this.renderer.getPixelRatio() / fullPixelRatio : 1);
    }

    /**
     * The scene's pixel ratio: the display's, under this tier's cap, times the player's render
     * scale (Settings > Render Scale, as the desktop policy resolves it: the themes' own scale)
     * and the board's live DRS scale.
     * @param {number} [drsScale]
     * @private
     */
    _scenePixelRatio(drsScale = this._drs.renderScale) {
        return this.pixelRatioOverride ?? computeScenePixelRatio({
            renderScale: drsScale * readOdysseyRenderScale(),
            devicePixelRatio: window.devicePixelRatio || 1,
            maxPixelRatio: ODYSSEY_MAX_PIXEL_RATIO,
            sceneType: 'odyssey',
            // The selected tier governs Odyssey's cap: without it computeScenePixelRatio defaults
            // to 'High', and Ultra/Extreme were unreachable (user low-res report 2026-07-05).
            qualityTier: this.qualityName,
        });
    }

    /**
     * How low the DRS may take the scale: Odyssey's legibility floor, or higher where the
     * player's own scale already sits low, since the product stops at the scale clamp (0.5) and a
     * DRS step under it would change nothing on screen.
     * @private
     */
    _resolutionFloor() {
        const own = readOdysseyRenderScale();
        return Math.min(1, Math.max(ODYSSEY_RENDER_SCALE_FLOOR, own > 0 ? MIN_SCENE_RENDER_SCALE / own : 1));
    }

    /** @private keep the adaptive controller's floor at _resolutionFloor() */
    _syncResolutionFloor() {
        if (this.adaptiveQuality) this.adaptiveQuality.resolutionFloor = this._resolutionFloor();
    }

    /** @private the Target Frame Rate and the adaptive budget it sets, read from the settings */
    _readFrameRateTargets() {
        this.targetFrameRate = readOdysseyTargetFrameRate(this.targetFrameRateOption);
        this.adaptiveTargetFrameRate = readOdysseyAdaptiveFrameRate(this.targetFrameRate);
        if (this.adaptiveQuality) this.adaptiveQuality.targetFrameRate = this.adaptiveTargetFrameRate;
        if (this._adaptiveCtx) this._adaptiveCtx.targetFrameRate = this.adaptiveTargetFrameRate;
    }

    /**
     * Follow the settings for as long as the board lives: the same events the themes follow,
     * read a microtask later, once main.js has applied the change to the render scale it keeps.
     * @private
     */
    _listenForQualitySettings() {
        if (this._qualityListeners || typeof window === 'undefined') return;
        let queued = false;
        const refresh = () => {
            if (queued) return;
            queued = true;
            queueMicrotask(() => {
                queued = false;
                if (!this._disposed) this._refreshQualitySettings();
            });
        };
        window.addEventListener?.('settingsChanged', refresh);
        window.addEventListener?.('desktopPerformancePolicyChanged', refresh);
        const offBus = eventBus.on(EVENTS.SETTINGS_CHANGED, refresh);
        this._qualityListeners = () => {
            window.removeEventListener?.('settingsChanged', refresh);
            window.removeEventListener?.('desktopPerformancePolicyChanged', refresh);
            if (typeof offBus === 'function') offBus();
        };
    }

    /**
     * Apply what can change on a built board: the render scale (resized now, or as soon as a
     * parked board shows again) and the frame-rate budget. A tier or antialiasing change waits
     * for the next build (needsQualityRebuild).
     * @private
     */
    _refreshQualitySettings() {
        this._readFrameRateTargets();
        this._syncResolutionFloor();
        const pixelRatio = this._scenePixelRatio();
        if (this.renderer && typeof this.renderer.getPixelRatio === 'function'
            && this.renderer.getPixelRatio() !== pixelRatio) {
            this.onResize();
        }
    }

    /**
     * Whether the settings now ask for a board other than this one was built as (a new tier, or
     * antialiasing switched where the tier draws with it): the reason, or null.
     * @returns {'tier'|'antialiasing'|null}
     */
    needsQualityRebuild() {
        if (this._disposed || !this._builtQuality) return null;
        return qualityRebuildReason(this._builtQuality, readOdysseyQualityProfile());
    }

    /**
     * Wave 2 — drive the adaptive-quality controller from the frame loop. Record this frame's
     * wall-clock time into the controller's rolling window (allocation-free) and tick it; the
     * controller self-throttles to ~1Hz and applies any tier change via the reused ctx (Tier 0
     * resolution → this._applyRenderScale; Tier 1 bloom / Tier 2 post extras → the pipeline
     * knobs). Safe + cheap to call every frame. Gated on the cinematic post stack being active
     * (the Tier-1/2 knobs are cinematic-pipeline-only) and on the master enable flag — when
     * disabled this is a no-op and the user's manual quality preset stands untouched.
     * @param {number} frameMs this frame time in milliseconds.
     * @private
     */
    _tickAdaptiveQuality(frameMs) {
        if (!this.adaptiveQuality || !this.adaptiveQualityEnabled || !this.cinematicJourneyActive) return;
        // Skip while the tab is hidden: rAF throttles to ~1fps when backgrounded and the loop's
        // 50ms delta clamp (animate()) then feeds the controller a stream of "20fps" frames, which
        // would spuriously downscale a board nobody is watching — it would then reveal low-res on
        // return. Quality should only adapt to frames the user actually sees.
        if (typeof document !== 'undefined' && document.hidden) return;
        // Do NOT let the adaptive controller react while the startup background chapter-load +
        // render-warm are still running. Those frames are main-thread-blocked by synchronous JS
        // chapter builds (not GPU fill), so feeding them to the resolution policy makes it slash
        // renderScale for the ENTIRE session — the board then looks low-res even at 200+fps once
        // the load settles, because recovery is a slow +0.05/12s climb (user "feels low-res"
        // report 2026-07-05: measured renderScale stuck at 0.6 @ 222fps). Freeze until the last
        // startup phase (_bgRenderWarmComplete) finishes, then measure from a clean window.
        if (!this._bgRenderWarmComplete) return;
        // A transition over the map (holdAdaptiveQuality): its frames are not the map's.
        if (this._adaptiveHoldUntil) {
            const now = performance.now();
            if (now < this._adaptiveHoldUntil) return;
            this._adaptiveHoldUntil = 0;
            this.adaptiveQuality.resetFrameWindow(now);
        }
        if (!this._adaptiveResumedAfterLoad) {
            this._adaptiveResumedAfterLoad = true;
            this.adaptiveQuality.resetFrameWindow(performance.now());
        }
        this.adaptiveQuality.recordFrame(frameMs);
        // Refresh the (cheap) pipeline reference each tick — the post stack is built after the
        // controller and can be torn down / re-created; ctx is reused so this is alloc-free.
        this._adaptiveCtx.pipeline = this.postProcessingStack;
        this._adaptiveCtx.targetFrameRate = this.adaptiveTargetFrameRate;
        this.adaptiveQuality.update(performance.now(), this._adaptiveCtx);
    }

    /**
     * A transition begins over the map: the adaptive quality neither records nor judges until it
     * is over, and then starts from an empty window.
     *
     * Before this (audit 2026-12-09, §14) the map lost a step of resolution on the first frame
     * after EVERY return from an orb, and reached its floor (0.65: a pixel ratio of 0.81 for 1.25)
     * after four. That frame's evaluation read the 180 frames recorded while the orb's gate was
     * closing over the map, with no GPU sample young enough to veto it; and each step was a
     * stall of its own (the first adds the sharpen pass: one synchronous pipeline as the gate
     * opens). An evaluation one second later read the return's own slow frames the same way.
     * Called by resumeRendering() and, for an orb's way in, by OdysseyMode.
     * @param {number} [ms]
     */
    holdAdaptiveQuality(ms = ADAPTIVE_TRANSITION_HOLD_MS) {
        const until = performance.now() + ms;
        if (until > this._adaptiveHoldUntil) this._adaptiveHoldUntil = until;
    }

    /**
     * Feed the adaptive controller's GPU headroom veto: one timestamp resolve every
     * ADAPTIVE_GPU_RESOLVE_MS (each reports the last frame's GPU time), sooner if a burst of
     * renders (a warm sweep) has filled half the query pool. Compute passes keep a pool of their
     * own, which is emptied the same way when it has anything in it.
     * @private
     */
    _tickAdaptiveGpuTiming() {
        const now = performance.now();
        const pools = this.renderer?.backend?.timestampQueryPool;
        const renderPool = pools?.[THREE.TimestampQuery?.RENDER ?? 'render'];
        const filling = (renderPool?.currentQueryIndex ?? 0) > (renderPool?.maxQueries ?? 2048) / 2;
        if (!filling && now - this._adaptiveGpuResolveAt < ADAPTIVE_GPU_RESOLVE_MS) return;
        this._adaptiveGpuResolveAt = now;
        this._resolveRenderTimestamps();
        const computePool = pools?.[THREE.TimestampQuery?.COMPUTE ?? 'compute'];
        if ((computePool?.currentQueryIndex ?? 0) > 0) {
            this.renderer.resolveTimestampsAsync(THREE.TimestampQuery?.COMPUTE ?? 'compute').catch(() => {});
        }
    }

    /**
     * Batch0 — resolve GPU timestamp queries so renderer.info.render.timestamp is populated
     * for the debug overlay, AND record one profile sample per resolved query.
     *
     * THE SAMPLE MUST BE TAKEN HERE, not per frame (fixed 2026-08-12). `Info.reset()` clears
     * drawCalls/triangles but deliberately NOT `render.timestamp` — only `dispose()` does — so
     * the field holds the last RESOLVED value indefinitely. The profiler used to read it every
     * frame and push unconditionally, which meant a "600 sample" window was really one resolved
     * value repeated however many frames it happened to dwell for. That is not merely imprecise:
     * a slower lane resolves less often, so its samples are weighted more heavily, biasing the
     * p50 in a direction no post-processing can undo. It is the same shape the playground
     * already got right (src/playground/main.js resolveGpuTimestamp).
     *
     * One resolve in flight at a time; the epoch guard drops a resolve that outlived a ring
     * reset. Guarded for backends/builds without the API.
     * @private
     */
    _resolveRenderTimestamps() {
        const { renderer } = this;
        if (typeof renderer?.resolveTimestampsAsync !== 'function') return;
        if (this._gpuTimestampPending) return;
        const renderType = THREE.TimestampQuery?.RENDER ?? 'render';
        const epoch = this._gpuTimestampEpoch;
        this._gpuTimestampPending = true;
        renderer.resolveTimestampsAsync(renderType)
            .then(() => {
                const ts = renderer.info?.render?.timestamp;
                // The adaptive controller's GPU headroom veto: one sample per resolve.
                if (Number.isFinite(ts) && ts > 0) this.adaptiveQuality?.recordGpuFrame?.(ts, performance.now());
                // The first resolves land as null/0 while the query pool warms; not frames.
                if (this.gpuProfileRing && epoch === this._gpuTimestampEpoch
                    && Number.isFinite(ts) && ts > 0) {
                    this.gpuProfileRing.push(ts);
                    // Same resolve, same guards — the per-pass durations this resolve produced.
                    this._recordPassTimestamps(renderType);
                }
            })
            .catch(() => {})
            .finally(() => { this._gpuTimestampPending = false; });
    }

    /**
     * WAVE -1c — name the render passes the timestamp pool measures.
     *
     * The uid three keys durations by encodes an ORDINAL and a format CACHE BUCKET, not a pass
     * (see frameOfTimestampUID). The renderer hands out the missing identity on a public hook:
     * it calls `this.inspector.beginRender(uid, scene, camera, renderTarget)` two lines after it
     * builds the uid. The render target IS the pass. So: install an inspector, resolve a stable
     * name from the target, and key the rings by that name instead.
     * @private
     */
    _installPassLabelInspector() {
        const { renderer } = this;
        if (!renderer || this._passLabelInspector) return;
        // Returns null when the installed three does not export InspectorBase — the instrument
        // then degrades to the raw ordinal keys rather than throwing.
        const inspector = createPassLabelInspector(
            (uid, scene, renderTarget) => this._notePassLabel(uid, scene, renderTarget),
        );
        if (!inspector) return;
        this._passLabelInspector = inspector;
        renderer.inspector = inspector;
    }

    /**
     * Record `uid -> pass name` for one render call. This runs on the RENDER path, ~10x a frame,
     * so it stays O(1) and free of steady-state allocation.
     *
     * Frame boundaries come from the uid's own `:f<frame>` suffix, NOT from inspector
     * begin()/finish(): three fires those around its animation loop callback, which is null here
     * because the board drives its own requestAnimationFrame.
     * @private
     */
    _notePassLabel(uid, scene, renderTarget) {
        const labels = this._passLabels;
        if (!labels || typeof uid !== 'string') return;
        const frame = frameOfTimestampUID(uid);
        if (frame !== this._passLabelFrame) {
            this._passLabelFrame = frame;
            this._passLabelSeen.clear();
            // Bounded: labels for frames no resolve ever folded would otherwise accumulate.
            if (labels.size > 16 * PASS_LABEL_FRAMES) {
                labels.forEach((_label, key) => {
                    if (!(frameOfTimestampUID(key) > frame - PASS_LABEL_FRAMES)) labels.delete(key);
                });
            }
        }
        const base = this._passLabelFor(renderTarget, scene);
        const seen = (this._passLabelSeen.get(base) ?? 0) + 1;
        this._passLabelSeen.set(base, seen);
        labels.set(uid, seen === 1 ? base : `${base}#${seen}`);
    }

    /**
     * A stable name for the render target a pass writes to. Rules and rationale live with the
     * implementation in composition/odyssey-pass-label-inspector.js.
     * @private
     */
    _passLabelFor(renderTarget, scene) {
        return passLabelFor(renderTarget, scene, this.postProcessingStack?.scenePass?.renderTarget);
    }

    /**
     * WAVE -1b — fold one resolve's PER-PASS durations into their rings.
     *
     * three 0.185.1 keeps a resolved duration per render-pass uid — `timestamps.set(uid,
     * duration)` in renderers/webgpu/utils/WebGPUTimestampQueryPool.js — with the uid built as
     * `<prefix>:<contextId>:f<frame>` by renderers/common/Backend.js and one query pair
     * allocated per pass by WebGPUBackend's `initTimestampQuery`. Only the per-frame SUM is
     * published as `info.render.timestamp`; the split is already measured and thrown away.
     *
     * `<prefix>:<contextId>` is the pass key. Earlier frames' entries stay in the Map, so only
     * the newest frame is folded in — otherwise a pass that stopped rendering would keep
     * contributing its final value forever and read as a live cost.
     *
     * Read through the public field rather than `backend.getTimestamp(uid)` because the uids
     * are not enumerable from outside, and `getTimestamp` warns on a miss.
     * @param {string} renderType
     * @private
     */
    _recordPassTimestamps(renderType) {
        const rings = this._gpuPassRings;
        const map = this.renderer?.backend?.timestampQueryPool?.[renderType]?.timestamps;
        if (!rings || !map || typeof map.forEach !== 'function' || map.size === 0) return;
        let newest = -Infinity;
        map.forEach((_ms, uid) => {
            const frame = frameOfTimestampUID(uid);
            if (frame > newest) newest = frame;
        });
        if (!Number.isFinite(newest)) return;
        map.forEach((ms, uid) => {
            const frame = frameOfTimestampUID(uid);
            // PRUNE, and work around an upstream leak while we are here. three's pool does
            // `timestamps.set(uid, duration)` and NEVER clears the Map — TimestampQueryPool
            // creates it once and _resolveQueries resets only the query index and offsets. Since
            // the uid carries `:f<frame>`, every pass of every frame adds a permanent entry:
            // ~10 a frame at 60 Hz is ~36k a minute for the life of the page, and this method
            // scans the whole thing per resolve. That makes the profiler a growing CPU cost
            // inside the very runs whose open question is unexplained CPU — and it means a long
            // run's later samples are not comparable to its earlier ones.
            //
            // Safe to delete: nothing inside three reads this Map. It exists for external
            // `getTimestamp(uid)` / `hasTimestampQuery(uid)` lookups and we are the only
            // consumer. Anything at or BELOW the frame being folded is finished with, because
            // this method always folds the newest frame and never revisits an older one.
            // Deleting the current key during Map.forEach is well-defined.
            if (frame <= newest) map.delete(uid);
            if (frame !== newest) return;
            if (!Number.isFinite(ms) || ms <= 0) return;
            const rawKey = uid.slice(0, uid.lastIndexOf(':f'));
            // The raw `r:<frameCalls>:<contextId>` key is an ORDINAL plus a format bucket, not
            // an identity — it renumbers whenever the count of render calls ahead of a pass
            // changes. Prefer the name the inspector recorded for this exact uid; fall back to
            // the raw key so a late resolve degrades to the old behaviour instead of being lost.
            const key = this._passLabels?.get(uid) ?? rawKey;
            let ring = rings.get(key);
            if (!ring) {
                ring = new PerfRing(600);
                rings.set(key, ring);
            }
            ring.push(ms);
            this._passLabels?.delete(uid);
            if (this._passUidKeys) {
                let seen = this._passUidKeys.get(key);
                if (!seen) {
                    seen = new Set();
                    this._passUidKeys.set(key, seen);
                }
                seen.add(rawKey);
            }
        });
    }

    /**
     * Percentiles per render pass, largest p50 first; null before anything has resolved.
     *
     * This is the answer to "which pass owns the frame" WITHOUT an A/B: the passes sum to the
     * frame, so a share is read directly rather than inferred from a difference of two runs.
     * @returns {Array<object>|null}
     * @private
     */
    _summarizePassTimestamps() {
        const rings = this._gpuPassRings;
        if (!rings || rings.size === 0) return null;
        const out = [];
        rings.forEach((ring, pass) => {
            const summary = ring.summarize();
            if (summary.samples > 0) {
                // uidKeys is the audit trail: more than one entry means three renumbered this
                // pass's ordinal mid-run, which is exactly why the key is a name and not that
                // ordinal. Keeping it visible makes the drift checkable, not inferred.
                const uidKeys = this._passUidKeys?.get(pass);
                out.push({ pass, uidKeys: uidKeys ? [...uidKeys] : null, ...summary });
            }
        });
        if (out.length === 0) return null;
        out.sort((a, b) => (b.p50 ?? 0) - (a.p50 ?? 0));
        return out;
    }

    /**
     * WAVE -1 — record this frame's GPU time and publish a throttled percentile summary.
     *
     * `renderer.info.render.timestamp` is one aggregate number per frame. The per-PASS split
     * is published alongside it as `summary.passes` (see _recordPassTimestamps) — three
     * 0.185.1 retains a duration per pass uid, so the split no longer needs the A/B MATRIX
     * across runs (bloom off, post off, level nodes hidden, ...) that this comment used to
     * mandate. Keep the matrix for what it is still the only instrument for: pricing an
     * OBJECT, which no pass boundary isolates.
     *
     * Sampling is per-frame and allocation-free; the O(n log n) summary is throttled to ~4 Hz
     * and parked on window for the harness to read.
     * @private
     */
    _sampleGpuProfile() {
        // NOTE: samples are pushed by _resolveRenderTimestamps, once per RESOLVED query —
        // not here, once per frame. See that method for why the per-frame push was wrong.
        const now = performance.now();
        if (now - this._gpuProfileLastSummary < 250) return;
        this._gpuProfileLastSummary = now;
        // Belt-and-braces re-assert. The primary application now happens right after
        // createNodes (so the flag works without the profiler) and setAllVisible latches
        // against the per-frame write, so this should be a no-op — it stays only to cover a
        // mesh built after node creation, which would otherwise silently rejoin the frame.
        if (this.hideLevelNodes) this.nodeManager?.setAllVisible(false);
        const summary = this.gpuProfileRing.summarize();
        summary.drawCalls = this._perfCounters?.calls ?? null;
        summary.drawCallsMin = this._drawCallsRange?.min ?? null;
        summary.drawCallsMax = this._drawCallsRange?.max ?? null;
        summary.triangles = this._perfCounters?.triangles ?? null;
        summary.oneWorld = !!this.oneWorld;
        summary.levelNodesHidden = !!this.hideLevelNodes;
        summary.quality = this.qualityName ?? null;
        // The per-pass split of the same window the percentiles above summarise.
        summary.passes = this._summarizePassTimestamps();
        // Texture/render-target counts and r185's byte accounting (Info.js `memory`). A
        // configuration that silently destroys and recreates a render target per frame shows
        // up as a churning renderTargets count, which no timing differential would name.
        summary.textures = this._perfCounters?.textures ?? null;
        const gpuMemory = this.renderer?.info?.memory;
        summary.renderTargets = gpuMemory?.renderTargets ?? null;
        summary.vramBytes = gpuMemory?.total ?? null;
        summary.texturesBytes = gpuMemory?.texturesSize ?? null;
        if (typeof window !== 'undefined') window.__ODYSSEY_GPU_PROFILE__ = summary;
    }

    checkHover() {
        if (!this.nodeManager) return;

        this.raycaster.setFromCamera(this.mouse, this.camera);
        const levelId = this.nodeManager.raycast(this.raycaster);

        if (levelId !== this.hoveredLevelId) {
            // Un-hover previous
            if (this.hoveredLevelId !== null) {
                this.nodeManager.setNodeHovered(this.hoveredLevelId, false);
            }

            // Hover new
            this.hoveredLevelId = levelId;
            if (levelId !== null) {
                this.nodeManager.setNodeHovered(levelId, true);
                this.renderer.domElement.style.cursor = 'pointer';
                this.onLevelHover?.(levelId);
            } else {
                this.renderer.domElement.style.cursor = 'default';
                this.onLevelHover?.(null);
            }
        }
    }

    selectLevel(levelId) {
        this.travelToLevel(levelId).catch((error) => {
            console.warn('[OdysseyBoard] Level travel failed:', error);
        });
    }

    async travelToLevel(levelId, options = {}) {
        if (this._disposed || !this.nodeManager || !this.cameraController || options.isCurrent?.() === false) {
            return false;
        }
        this._revealSeatLevelId = null;

        if (this.selectedLevelId !== null) {
            this.nodeManager.setNodeSelected(this.selectedLevelId, false);
        }

        this.selectedLevelId = levelId;
        this.nodeManager.setNodeSelected(levelId, true);
        this._markInteraction();

        const node = this.nodeManager.nodes.get(levelId);
        const nodePosition = this.nodeManager.getNodePosition(levelId);
        if (!node || !nodePosition) {
            this.onLevelSelect?.(levelId, { settled: false, traveled: false });
            return false;
        }

        const selectionId = ++this.selectionSequence;
        const isCurrent = () => !this._disposed && selectionId === this.selectionSequence
            && options.isCurrent?.() !== false;
        const targetChapter = node.config?.chapter ?? 1;
        const levelProgress = node.pathPosition ?? this.cameraController.getCurrentPosition();
        const chapterPositions = this.presentationLayout?.chapterPositions;
        const targetProgress = options.chapterArrival === true
            ? resolveChapterArrivalProgress(targetChapter, levelProgress, chapterPositions)
            : resolveOrbParkProgress(targetChapter, levelProgress, chapterPositions);
        const currentProgress = this.cameraController.getCurrentPosition();
        // The chapters drawn where the trip ends compile as it sets out (_warmChapterAhead): a trip
        // inside chapter 6 to orb 47 or 48 ends where chapter 7 is drawn, and the glide's own
        // compile (_compileGlideChapters) covers the chapters it travels between, not that one.
        if (this.presentationLayout) this._ensureBoundaryAssets(targetProgress);
        const currentBlendState = this.environmentManager?.getBlendState(currentProgress);
        const reducedMotion = this.cameraController.prefersReducedMotion?.() === true;
        const currentChapter = currentBlendState?.activeChapter ?? targetChapter;
        const traveled = currentChapter !== targetChapter;
        // Inside the black hole and through the city a trip between orbs rides the rail (both are
        // longer than their share of progress, and their orbs far apart):
        // odyssey-black-hole-fall.js foldRideBetween, odyssey-travel-measure.js cityRideBetween.
        const foldRide = !traveled && (foldRideBetween(currentProgress, targetProgress, chapterPositions)
            || cityRideBetween(currentProgress, targetProgress, chapterPositions));

        if (traveled || foldRide || options.chapterArrival === true || options.pathTravel === true) {
            await this._requestGlideChapters(currentChapter, targetChapter);
            if (!isCurrent()) return false;
            // A request can fail, still be pending, or resolve without creating scenery.
            // The One World's chapters have no environment of their own: they wait for the world
            // while it is coming, and stay reachable if it was given up (ADR-0022).
            const hasEnvironment = this.environmentManager?.environments?.has(targetChapter);
            const worldChapterReady = (this.oneWorld || this.oneWorldEnabled === false)
                && this.environmentManager?.suppressedChapters?.has(targetChapter);
            if (!hasEnvironment && !worldChapterReady) return false;
            await this._compileGlideChapters(currentChapter, targetChapter);
            if (!isCurrent()) return false;
            // Reduced motion cuts instead of gliding 0.9-3.5 s (audit 2026-10-18). A caller's
            // `minTravelDuration` is a floor under the computed trip, never a cap: the black
            // hole's plunge needs its extra time (audit 2026-10-23).
            // A trip the player asked for with a click or a key across chapters takes its time
            // (ODYSSEY_ORB_GLIDE); the rides with a measure of their own keep it.
            const asked = traveled && !foldRide && options.pathTravel !== true && options.chapterArrival !== true
                && options.minTravelDuration === undefined;
            const calm = asked ? Math.min(
                ODYSSEY_ORB_GLIDE.tripMost,
                ODYSSEY_ORB_GLIDE.tripBase
                    + (spaceTravelDistance(currentProgress, targetProgress, this.presentationLayout?.chapterPositions)
                        * ODYSSEY_ORB_GLIDE.tripPerJourney),
            ) : 0;
            const duration = options.travelDuration
                ?? (reducedMotion ? 0 : Math.max(
                    options.minTravelDuration ?? 0,
                    calm,
                    this.computeTravelDuration(currentProgress, targetProgress),
                ));
            const travelOptions = options.pathTravel === true || options.isPaused || options.isCurrent
                || options.travelProfile
                ? [{ isCurrent, isPaused: options.isPaused, profile: options.travelProfile }] : [];
            const arrived = await this.cameraController.travelToPosition(targetProgress, duration, ...travelOptions);
            if (arrived === false || !isCurrent()) return false;
        }

        if (!isCurrent()) {
            return false;
        }

        // A direct focus moves the eye while selecting the destination immediately.
        // Start from the light currently on screen, even on a mid-flight reversal.
        const alpineFocus = !traveled && !options.pathTravel && !options.chapterArrival
            && (targetChapter === 4 || targetChapter === 5);
        const sceneryFrom = alpineFocus ? this.cameraController.getSceneryProgress?.() ?? currentProgress : null;
        this.cameraController.setCurrentPosition(targetProgress);
        // Chapter arrivals retain the authored follow-camera panorama; ordinary
        // orb selection still brings its node forward for inspection — EXCEPT when an orb's
        // physical node sits BEFORE the black hole's event horizon (Orb 49 at 0.8709) while its
        // park sits INSIDE The Tide (0.8941): focusing on the mouth node would whip the camera
        // 35.8 u backwards across the 170° hairpin right back out of the black hole (P1-A).
        const blackHoleInside = resolveBlackHoleInsideProgress(chapterPositions);
        const crossedBlackHoleHorizon = targetChapter === 7
            && Number.isFinite(blackHoleInside)
            && levelProgress < blackHoleInside
            && targetProgress > blackHoleInside;
        if (options.focus !== false && !crossedBlackHoleHorizon) {
            // After a ride the eye settles into the close-up; inside a chapter the move is one glide
            // from close-up to close-up, timed by how far the eye has to go (ODYSSEY_ORB_GLIDE).
            let focusDuration = ODYSSEY_ORB_GLIDE.settle;
            if (!(traveled || foldRide)) {
                const eye = this.camera?.position;
                const far = eye?.distanceTo && nodePosition?.isVector3
                    ? Math.max(0, eye.distanceTo(nodePosition) - (this.cameraController.config?.focusDistance ?? 0))
                    : 0;
                focusDuration = Math.round(Math.min(
                    ODYSSEY_ORB_GLIDE.most,
                    ODYSSEY_ORB_GLIDE.least + ((Number.isFinite(far) ? far : 0) * ODYSSEY_ORB_GLIDE.perUnit),
                ));
            }
            if (reducedMotion) focusDuration = 0;
            // (railProgress: the far scene's carry glides with the eye to the orb's: path-utils
            // resolveRailCarry.)
            const focused = await this.cameraController.focusOnNode(
                nodePosition,
                options.focusDuration ?? focusDuration,
                {
                    ...this._focusFramingFor(targetChapter, levelProgress, levelId),
                    railProgress: levelProgress,
                    ...(alpineFocus ? { sceneryFrom } : {}),
                    ...(options.travelProfile === 'sweep' ? { sweep: true } : {}),
                },
            );
            if (focused === false) return false;
        }

        if (!isCurrent()) {
            return false;
        }

        this.onLevelSelect?.(levelId, {
            chapterId: targetChapter,
            settled: true,
            traveled,
        });
        return true;
    }

    /**
     * THE OPENING SWEEP (OPENING_SWEEP): from where the map opened (orb 1) to `levelId`. Holds at
     * the start until every chapter on the way is built, compiled and warmed (or OPENING_SWEEP's
     * cap), then glides there and frames the orb as a click would (its panel follows through
     * onLevelSelect). The music stays on the track the board opened with, and the seams it crosses
     * play no stingers. Any scroll, orb choice or teardown ends it.
     * @param {number} levelId
     * @param {{isCurrent?: () => boolean}} [options]
     * @returns {Promise<boolean>} whether it arrived and framed the orb
     */
    async playOpeningSweep(levelId, { isCurrent = () => true } = {}) {
        const cc = this.cameraController;
        const node = this.nodeManager?.nodes?.get(levelId);
        if (this._disposed || !cc || !node) return false;
        const chapterPositions = this.presentationLayout?.chapterPositions;
        const toChapter = node.config?.chapter ?? 1;
        const levelProgress = node.pathPosition ?? cc.getCurrentPosition();
        const target = resolveOrbParkProgress(toChapter, levelProgress, chapterPositions);
        const fromChapter = this.environmentManager?.getBlendState?.(cc.getCurrentPosition())?.activeChapter ?? 1;
        const sequence = this.selectionSequence;
        const inputAt = cc.travelModel?.lastInputAt || 0;
        const untouched = () => !this._disposed && this.isActive && isCurrent() !== false
            && this.selectionSequence === sequence && (cc.travelModel?.lastInputAt || 0) === inputAt;
        const startedAt = performance.now();
        this._openingSweepActive = true;
        try {
            // Build (urgent) and compile + warm (the drain, nearest first) everything on the way.
            this._requestGlideChapters(fromChapter, toChapter).catch(() => false);
            for (let ch = Math.min(fromChapter, toChapter); ch <= Math.max(fromChapter, toChapter); ch += 1) {
                this._queueChapterPrewarm(ch);
            }
            for (;;) {
                if (!untouched()) return false;
                const held = performance.now() - startedAt;
                if (held >= OPENING_SWEEP.maxHoldMs) break;
                if (held >= OPENING_SWEEP.minHoldMs && this._openingSweepPathReady(fromChapter, toChapter)) break;
                // eslint-disable-next-line no-await-in-loop
                await new Promise((resolve) => { setTimeout(resolve, 100); });
            }
            this._openingSweepTimings = {
                holdMs: Math.round(performance.now() - startedAt),
                ready: this._openingSweepPathReady(fromChapter, toChapter),
                chapters: this._openingSweepPathStates(fromChapter, toChapter),
            };
            const travelDuration = computeOpeningSweepDuration(cc.getCurrentPosition(), target, chapterPositions);
            this._openingSweepTimings.flightMs = travelDuration;
            console.log('[OdysseyBoard] opening sweep', JSON.stringify(this._openingSweepTimings));
            // Even the early saves fly along the ribbon. A normal selection
            // inside Earth Core would cut directly across the cavern.
            return await this.travelToLevel(levelId, {
                travelDuration, isCurrent, pathTravel: true, travelProfile: 'sweep',
            });
        } finally {
            this._openingSweepActive = false;
            // Ended early (a scroll mid-flight): the music catches up with the chapter it is in.
            const here = this.environmentManager?.getBlendState?.(cc.getCurrentPosition())?.activeChapter;
            if (Number.isFinite(here)) this._syncChapterMusic(here);
        }
    }

    /**
     * Whether everything the opening sweep flies through is ready: each chapter after the one on
     * screen built, compiled and render-warmed, or, for the One World's chapters, the world compiled
     * (nothing to wait for once the world is given up).
     * @param {number} fromChapter
     * @param {number} toChapter
     * @returns {boolean}
     * @private
     */
    _openingSweepPathReady(fromChapter, toChapter) {
        const suppressed = this.environmentManager?.suppressedChapters;
        const step = toChapter >= fromChapter ? 1 : -1;
        for (let ch = fromChapter + step; ch !== toChapter + step; ch += step) {
            if (suppressed?.has(ch)) {
                if (this.oneWorld && !this._worldCompiledForSweep()) return false;
            } else {
                const env = this.environmentManager?.environments?.get(ch);
                if (!env || !env.prewarmed || !env._renderWarmed) return false;
            }
        }
        return true;
    }

    /**
     * Whether One World has compiled: in the pre-reveal pool (its timing is recorded when it lands;
     * a failed compile abandons the world, so this.oneWorld is gone then) or by the post-reveal queue.
     * @returns {boolean}
     * @private
     */
    _worldCompiledForSweep() {
        return this._oneWorldCompiled === true || this._compileTimings?.['one-world'] != null;
    }

    /**
     * Each chapter's state on the opening sweep's way, for the log and the probes: 'world' (drawn by
     * the One World, compiled), 'world-cold', 'no-world', 'warm', 'compiled', 'built' or 'missing'.
     * @param {number} fromChapter
     * @param {number} toChapter
     * @returns {Record<number, string>}
     * @private
     */
    _openingSweepPathStates(fromChapter, toChapter) {
        const out = {};
        const suppressed = this.environmentManager?.suppressedChapters;
        const step = toChapter >= fromChapter ? 1 : -1;
        for (let ch = fromChapter + step; ch !== toChapter + step; ch += step) {
            const env = this.environmentManager?.environments?.get(ch);
            if (suppressed?.has(ch) && !this.oneWorld) out[ch] = 'no-world';
            else if (suppressed?.has(ch)) out[ch] = this._worldCompiledForSweep() ? 'world' : 'world-cold';
            else if (!env) out[ch] = 'missing';
            else if (env._renderWarmed) out[ch] = 'warm';
            else out[ch] = env.prewarmed ? 'compiled' : 'built';
        }
        return out;
    }

    /**
     * Build what a glide from one chapter to another passes through before it leaves: the
     * destination first, then the chapters between. Built during the glide, a chapter's build
     * landed on the flight's frames (sliced, it could not finish in the second the glide takes to
     * cross a preload window, and finishing it at once was the old freeze). Urgent: the player is
     * waiting, so these go ahead of the background builds.
     * @param {number} fromChapter
     * @param {number} toChapter
     * @returns {Promise<boolean>} the destination's request
     * @private
     */
    _requestGlideChapters(fromChapter, toChapter) {
        const destination = this._requestChapterEnvironment(toChapter, { urgent: true });
        const passed = [];
        if (Number.isInteger(fromChapter) && Number.isInteger(toChapter) && fromChapter !== toChapter) {
            const step = Math.sign(toChapter - fromChapter);
            for (let ch = fromChapter + step; ch !== toChapter; ch += step) {
                passed.push(this._requestChapterEnvironment(ch, { urgent: true }).catch(() => false));
            }
        }
        if (passed.length === 0) return destination;
        return Promise.all([destination, ...passed]).then(([reached]) => reached);
    }

    /** Settle the current navigation promise before a flow, map or renderer owner changes. */
    cancelTravel() {
        this._revealSeatLevelId = null;
        this.selectionSequence += 1;
        this.cameraController?.setFollowMode?.();
        const travelModel = this.cameraController?.travelModel;
        if (travelModel) {
            travelModel.velocity = 0;
            travelModel.inputVelocity = 0;
        }
    }

    // =============================
    // Navigation
    // =============================

    /**
     * Pan camera to a specific chapter
     * @param {number} chapterId
     * @param {number} duration - Animation duration in ms
     */
    async panToChapter(chapterId, duration = 1500) {
        const chapterPosition = this.presentationLayout.chapterPositions?.[chapterId - 1] || 0;
        await this._requestChapterEnvironment(chapterId, { urgent: true });
        return this.cameraController?.panToPosition(chapterPosition, duration);
    }

    /**
     * Focus on a specific level
     * @param {number} levelId
     */
    focusOnLevel(levelId) {
        this.travelToLevel(levelId).catch((error) => {
            console.warn('[OdysseyBoard] Focus-on-level failed:', error);
        });
    }

    // =============================
    // Animation Loop
    // =============================

    animate() {
        if (!this.isActive) return;

        this.animationFrameId = requestAnimationFrame(() => this.animate());

        // Every display refresh, drawn or not: the gap since the last one. Frame-health EMA for
        // background backpressure — fed the RAW gap so a long build/compile frame registers as jank
        // and closes the bg gate. Skip when the tab is hidden (rAF throttles to ~1fps → meaningless
        // gaps, and there are no visible frames to protect).
        const now = performance.now();
        const tickMs = this._lastTickAt > 0 ? now - this._lastTickAt : 0;
        this._lastTickAt = now;
        this._slowestTickMs = Math.max(this._slowestTickMs || 0, tickMs);
        if (!(typeof document !== 'undefined' && document.hidden)) {
            if (tickMs > 0 && tickMs < 2000) this.frameMsEma += (tickMs - this.frameMsEma) * 0.15;
        }

        // Draw at the player's Target Frame Rate, with the themes' pacer. The map drew on every
        // display refresh: ~130 times a second on a 165 Hz laptop panel against a 60 target (theme
        // and rendering audit 2026-10: REND-08 part 1, ODYR-03). A skipped refresh leaves the clock
        // alone, so the next drawn frame's delta covers it.
        if (!this._shouldDrawFrame(now)) return;

        // Frame-pacing guard: clamp the delta so a long frame (compile/transition/GC spike — the
        // board logs p99 ~8s cold-start spikes) cannot lurch the camera/director/grade by a
        // multi-second time step on the NEXT frame. 0.05s = 3 frames @60fps; anything longer is a
        // hitch we never want to integrate. Zero visual cost in steady state (delta << 0.05).
        const delta = Math.min(this.clock.getDelta(), 0.05);
        // The adaptive quality judges the slowest refresh since the last drawn frame, not the gap
        // between drawn frames: under the cap that gap is the cap itself (15 ms at 60 on a 131 Hz
        // panel) and would never read as headroom. Uncapped, the two are the same number.
        const frameMs = Math.min(this._slowestTickMs, 50);
        this._lastFrameGapMs = this._slowestTickMs; // uncapped, for the hitch log
        this._slowestTickMs = 0;
        this.renderFrame(delta, frameMs > 0 ? frameMs : delta * 1000, { draw: !this._isCovered() });
    }

    /**
     * An opaque sheet covers the whole map (the navigator, the charm guide), or no longer does.
     * While any covers it, frames go on updating (camera, director, chapter loading) and draw
     * nothing: GPU work nobody would see. The last cover to go draws the current frame at once,
     * so the first frame seen after it is not a stale one. `stillCovered` is asked on covered
     * frames, so a sheet removed by some other path never leaves the map undrawn.
     * @param {object} sheet the covering element (a key)
     * @param {boolean} covered
     * @param {?() => boolean} [stillCovered]
     */
    setCovered(sheet, covered, stillCovered = null) {
        if (!sheet) return;
        if (!this._covers) this._covers = new Map();
        if (covered) {
            this._covers.set(sheet, typeof stillCovered === 'function' ? stillCovered : null);
            return;
        }
        if (!this._covers.delete(sheet) || this._covers.size > 0) return;
        if (this.isActive && !this.isRenderingPaused && !this._disposed) this._drawPosedFrame();
    }

    /** @private whether a cover still hides the whole map (lifting any whose sheet has gone). */
    _isCovered() {
        if (!this._covers?.size) return false;
        this._covers.forEach((stillCovered, sheet) => {
            if (stillCovered && stillCovered() === false) this._covers.delete(sheet);
        });
        return this._covers.size > 0;
    }

    /** @private draw what the last update posed: through the post stack, the composer, or bare. */
    _drawPosedFrame() {
        if (this.postProcessingStack) this.postProcessingStack.render();
        else if (this.composer) this.composer.render();
        else this.renderer?.render(this.scene, this.camera);
    }

    /** @private whether this display refresh draws the map (see animate()). */
    _shouldDrawFrame(now) {
        // A hidden window, as the player's background behaviour asks (main.js
        // handleVisibilityChange): 'pause' stops the map, 'reduce' draws it at ~10 fps, as the
        // themes do (base-theme.js shouldRenderFrame). Both flags are clear while it is shown.
        const page = typeof window !== 'undefined' ? window : null;
        if (page?.isRenderingPaused === true) return false;
        if (page?.isRenderingReduced === true) {
            if (now - (this._reducedFrameAt || 0) < (page.reducedFrameInterval || 100)) return false;
            this._reducedFrameAt = now;
            return true;
        }
        if (this._fpsCapEnabled === undefined) this._fpsCapEnabled = !readFlag('noThemeFpsCap', false);
        if (!this._fpsCapEnabled) return true;
        if (!this._framePacer) this._framePacer = createFramePacer();
        return shouldRenderAtTargetFps(this._framePacer, now, resolveTargetFps());
    }

    /**
     * @param {number} [delta] seconds to advance
     * @param {number} [frameMs] the frame time the adaptive quality records; by default `delta`
     * @param {{draw?: boolean}} [options] `draw: false` updates without drawing (setCovered)
     */
    renderFrame(delta = 0, frameMs = delta * 1000, { draw = true } = {}) {
        this.time += delta;
        const previousDirectorState = this.director?.getState?.() || null;

        if (this.director && this.cinematicJourneyActive) {
            this.cameraController?.setDirectorState?.(previousDirectorState);
        }

        // Publish the travel frontier BEFORE the camera integrates this frame, so a chapter that
        // is not ready is never entered even for one frame.
        this._updateTravelFrontier();

        // The picture's centre follows the part of the frame the UI leaves open (FRAME_SHIFT).
        if (this.getFrameFree && !this.editorMode && this.time - this._frameFreeAt >= 0.12) {
            this._frameFreeAt = this.time;
            const free = this.getFrameFree();
            if (free) this.cameraController?.setFrameCentre?.(free.x, free.y);
        }

        // Feed director state to the path so it flows toward the head and reacts to beats.
        this.cameraController?.update(delta);
        const cameraProgress = this.cameraController?.getCurrentPosition() ?? 0;
        const sceneryProgress = this.cameraController?.getSceneryProgress?.() ?? cameraProgress;
        const blendState = this.environmentManager?.getBlendState(cameraProgress) || null;
        const audioState = this.audioReactor?.update(delta) || null;
        let directorState = previousDirectorState;

        if (this.director) {
            directorState = this.director.update(delta, {
                ascentProgress: cameraProgress,
                audio: audioState,
                blendState,
            });
        }

        this.pathRenderer?.update(delta, this.cinematicJourneyActive ? directorState : null);

        // Pass camera progress to node manager for distance-based culling
        if (this.nodeManager) {
            this.nodeManager.setCameraProgress(cameraProgress);
            this.nodeManager.setFocusedLevel?.(this.cameraController?.mode === 'focus' ? this.selectedLevelId : null);
        }
        this.nodeManager?.update(delta, this.cinematicJourneyActive ? (directorState?.node?.focalPulse ?? 0) : 0);
        // The rail passes behind the orbs' world windows (ODYSSEY_PATH_ORB_OCCLUSION).
        if (this.nodeManager) this.pathRenderer?.setOrbOccluders?.(this.nodeManager.getWindowOccluders());
        this.layoutEditor?.update(delta);

        // L8 dome-cull: when the dominant chapter's own full-coverage dome is fully opaque
        // (mid-chapter, NOT a seam), hide the global atmosphere dome to drop its full-screen
        // overdraw layer. The clear colour is driven to the horizon every frame regardless
        // (OdysseyAtmosphere.update), so the backdrop stays intact; we keep the dome visible
        // at seams + low max-weight so the zenith→horizon gradient never flattens during a
        // crossfade. Set BEFORE atmosphere.update so its gradient-uniform writes are skipped
        // while hidden. Reversible via ?odysseyDomeCullOff=1.
        if (this.atmosphere && this.oneWorld && this._oneWorldVisible !== false) {
            // ONE SKY (plan 3.4). The world draws its own full-coverage dome driven by the
            // colour script, so the global backstop is pure full-screen overdraw AND it
            // competes for the same pixels with a different palette.
            //
            // Gated on the world actually DRAWING (2026-08-12): this used to cull the global
            // dome whenever a world existed, which outside Act II handed the sky to a world
            // that the act-gate above has now hidden. Whoever draws owns the sky.
            this.atmosphere.setDomeVisible(false);
        } else if (this.atmosphere && this._domeCullEnabled) {
            const weightsMap = blendState?.weights;
            const maxWeight = weightsMap ? Math.max(0, ...Object.values(weightsMap)) : 0;
            const domeInSeam = blendState?.inSeam === true || this.activeSeamBoundaryId !== null;
            this.atmosphere.setDomeVisible(!(!domeInSeam && maxWeight >= 0.995));
        }

        // Drive the conductor from camera position + audio (time-driven — every frame).
        this.atmosphere?.update(this.camera, directorState);
        this.debugOverlay?.update(directorState, audioState);

        // ── Batch5: decouple POSITION-DERIVED work from the 60Hz uniform tick.
        // When the camera is settled and no chapter seam is active, the camera-position-
        // dependent work (corridor parallax, visibility/blend-state, boundary preload,
        // global-environment grade) produces no visible change between frames, so throttle
        // it to ~30Hz. Time-driven uniform ticks (env.update drift, atmosphere, path, nodes)
        // continue every frame above/below this gate. During motion or a seam it runs every
        // frame as before (correctness at transitions is preserved).
        const nowMs = performance.now();
        const inSeam = blendState?.inSeam === true || this.activeSeamBoundaryId !== null;
        // Never throttle position-work during a warm SCRUB: the scrub teleports the camera, so
        // it reads as trivially "settled", and a throttled sample can silently skip the seam /
        // visibility work it exists to warm (audit 2026-08-17, masterplan F2).
        const settled = !this._isWarmingUp && this._isCameraSettled() && !inSeam;
        const runPositionWork = !settled
            || (nowMs - this.lastPositionWorkAtMs) >= this.positionWorkIntervalMs;

        // The corridor's drift clock gets every frame's time, also the frames the gate skips: fed
        // one frame's delta per throttled run it drifted at ~20 % speed once the camera settled
        // (audit 2026-10-23).
        this._corridorPendingDelta = (this._corridorPendingDelta || 0) + delta;
        if (runPositionWork) {
            this.lastPositionWorkAtMs = nowMs;
            // Parallax corridor depth: cross-fade by active progress, drift, follow camera.
            const corridorDelta = Math.min(this._corridorPendingDelta, 0.25);
            this._corridorPendingDelta = 0;
            this.corridorField?.update(this.camera, cameraProgress, corridorDelta);
        }

        // Steam quench: time-driven (it billows) so it runs every frame, not on the throttled
        // position gate. Hidden outside its window so it costs nothing for 94% of the journey.
        if (this.whalePass) this._tickWhalePass(delta, cameraProgress);
        if (this.steamQuench && Number.isFinite(this._steamBoundary)) {
            const lo = this._steamBoundary - STEAM_QUENCH_APPROACH_HALF_WIDTH;
            const hi = this._steamBoundary + STEAM_QUENCH_EXIT_HALF_WIDTH;
            const inWindow = cameraProgress > lo && cameraProgress < hi;
            this.steamQuench.mesh.visible = inWindow;
            if (inWindow) this.steamQuench.update(this.time, steamQuenchSeamT(cameraProgress, this._steamBoundary));
            // The quench's seamT, clamped (0 before the window, 1 after it), drives the two things
            // that CARRY across this seam (seamless pass, 2026-10-02):
            //  - the world's underwater motes become rising bubbles warm -> white -> cyan and the
            //    fish fade by the quench density (WORLD session's setQuenchCarry; optional both ways);
            //  - scene fog thickens toward the vapour colour, so near rock dissolves into the steam
            //    (applied after the fog writers below; see _applySteamQuenchFog). Weighted by the
            //    density SQUARED: at the thin start of the approach a linear weight fogged the
            //    cavern's lava cracks toward the dim vapour and dipped the frame (luma 21 -> 12 at
            //    p 0.0349) before the steam itself had arrived.
            const quenchT = steamQuenchSeamT(cameraProgress, this._steamBoundary);
            // Every frame: the world CONSUMES each call (a frame without one is the neutral
            // ocean), so sending only on change snapped a camera parked in the window back to
            // full fish, rays and whales once the follow lerp settled (audit 2026-10-18).
            this.oneWorld?.setQuenchCarry?.(quenchT);
            this._steamFogWeight = inWindow ? steamQuenchDensity(quenchT) ** 2 : 0;
            this._steamFogT = quenchT;
            // ...and the ocean's life lies behind the steam while it is up (odyssey-steam-quench.js
            // setSteamVeil): there from the boundary, covered by the shell, never popping in.
            setSteamVeil(inWindow ? steamQuenchDensity(quenchT) : 0, this.steamQuench.mesh.position);
        }
        if (this.oceanVisitors) this._tickOceanVisitors(delta, cameraProgress);
        if (this.orbitEarth) {
            // THE EARTH BELOW: where it is (presence, the eye's height, the setting sun) is one
            // function of progress, shared with the camera's lean over it.
            const eye = this.camera?.position;
            // Its height and ground track from TODAY'S eye: on chapter 6's longer rail the eye
            // stands the rail's carry from where it stood (path-utils resolveRailCarry), and the
            // Earth, like the chapter's far scene, is today's picture from every eye.
            const today = eye
                ? (this._orbitEarthEye || (this._orbitEarthEye = new THREE.Vector3())).copy(eye)
                    .sub(resolveRailCarry(this.camera, cameraProgress, this._orbitEarthCarry
                        || (this._orbitEarthCarry = new THREE.Vector3())))
                : null;
            // THE ONE ALTITUDE: the eye's own height over the sea as the world sees it (its height
            // in the scene over the climb's scale toward the point beneath it, the same function
            // of progress the world shrinks by this frame).
            const cp = this.presentationLayout?.chapterPositions;
            const climb = cp ? worldClimbScale(sceneryProgress, cp[4], cp[5]) : 1;
            const eyeHeight = today ? Math.max(0, today.y - ODYSSEY_SEA_LEVEL) / climb : null;
            const earth = orbitEarthAt(sceneryProgress, cp, eyeHeight);
            this._orbitEarthSun = orbitEarthSunDirection(earth.sunElevation, this._orbitEarthSun);
            if (today) {
                this._orbitEarthTrack = this._orbitEarthTrack || new THREE.Vector3();
                this._orbitEarthTrack.set(today.x, 0, today.z).multiplyScalar(ORBIT_EARTH.trackPerUnit);
            }
            this.orbitEarth.update({
                altitude: earth.altitude,
                sun: this._orbitEarthSun,
                presence: earth.presence,
                aurora: earth.aurora,
                eye,
                time: this.time,
                track: this._orbitEarthTrack,
                frontSin: earth.frontSin,
                veil: earth.veil,
                cloudsAway: earth.cloudsAway,
                covers: earth.covers,
            });
            // The dome's straight limb yields to the Earth's rim, and its airglow line sits at the
            // airglow layer over the Earth's limb.
            const airglow = orbitEarthAirglowElevation(earth.altitude, earth.presence);
            this.oneWorld?.setEarth?.(earth.presence, airglow, earth.covers);
            // The world's airglow line yields to the aurora's curtains rising out of it.
            this.oneWorld?.setAuroraGlow?.(earth.aurora);
        }

        // The summit birds: time-driven (they wheel), revealed by progress; hidden elsewhere.
        if (this.summitBirds) this.summitBirds.update(this.time, sceneryProgress);
        // The lowland flights (same contract) and the massif's eagle (fetch/compile lifecycle).
        if (this.flights) this.flights.update(this.time, sceneryProgress);
        if (this.eagle) this._tickEagle(delta, sceneryProgress);
        if (this.deer) this._tickDeer(sceneryProgress);
        if (this.pondLife) this._tickPondLife(sceneryProgress);
        if (this.ibex) this.ibex.tick(this, sceneryProgress);
        if (this.horses) driveOdysseyHorses(this, this.horses, sceneryProgress);
        if (this.airMotes) this.airMotes.update(this.time, sceneryProgress);
        if (this.meadowLife) this.meadowLife.update(this.time, sceneryProgress);
        if (this.spindrift) this.spindrift.update(this.time, sceneryProgress);

        // WAVE 5: release the deferred breach stinger ON the constant — the frame the eye
        // breaks the surface, not the frame the ecotone begins (see _handleChapterSeam).
        if (this._pendingBreachStinger && cameraProgress >= ODYSSEY_BREACH_P) {
            const { seamIntensity, transition } = this._pendingBreachStinger;
            this._pendingBreachStinger = null;
            this._playThresholdStinger('2-3', seamIntensity, transition);
        }

        // Update chapter environments based on camera position
        if (this.environmentManager && this.camera) {
            if (runPositionWork) {
                this._ensureBoundaryAssets(cameraProgress);
                this._prepareSeamStingers(cameraProgress);
                this._handleChapterSeam(cameraProgress, blendState);
                // LEVER 2: drive windowed residency (evict far chapters, re-create approaching
                // ones) on the same throttled position-work cadence as visibility. Inert unless
                // ?odysseyChapterEvict=1. Runs BEFORE updateVisibility so a just-re-created
                // chapter's opacity is set correctly this frame.
                if (this.chapterEvictionEnabled && blendState) {
                    this.environmentManager.updateResidency(cameraProgress, blendState);
                }
                this.environmentManager.updateVisibility(cameraProgress, { mode: 'progress', blendState });

                const progressDelta = Number.isFinite(this.lastGlobalEnvUpdateProgress)
                    ? Math.abs(cameraProgress - this.lastGlobalEnvUpdateProgress)
                    : Infinity;
                const shouldUpdateGlobalEnvironment = progressDelta > this.globalEnvProgressThreshold
                    || (nowMs - this.lastGlobalEnvUpdateTime) >= this.globalEnvMaxIntervalMs;

                if (shouldUpdateGlobalEnvironment) {
                    this.environmentManager.updateGlobalEnvironment(cameraProgress);
                    this.lastGlobalEnvUpdateTime = nowMs;
                    this.lastGlobalEnvUpdateProgress = cameraProgress;
                    // The manager's fog is the BASE the per-frame layers below (the One World fog,
                    // the steam quench fog) are laid over. They used to lerp the live fog in place,
                    // so on the frames this throttled write skipped they compounded onto their own
                    // previous output; restoring the base first makes each layer an exact function
                    // of progress.
                    if (this.scene.fog) {
                        this._fogBaseColor = (this._fogBaseColor || new THREE.Color()).copy(this.scene.fog.color);
                        this._fogBaseDensity = this.scene.fog.density;
                    }
                }
            }

            // ONE WORLD: the continuous Act II surface is driven from the GROUND-TRACK point,
            // never the camera eye — centring the clipmap on the eye makes the ground change
            // shape when only the camera moves, which would break the hero framing.
            if (this.oneWorld) {
                const railPoint = getOdysseyPathPointAt(sceneryProgress);
                const actStart = this.presentationLayout.chapterPositions[1];
                const actEnd = this.presentationLayout.chapterPositions[5];
                const span = (actEnd - actStart) || 1;
                this._oneWorldActT = (sceneryProgress - actStart) / span;

                // ACT-GATE THE WORLD (2026-08-12). This is a CORRECTNESS fix before it is a
                // perf one. The world group was added to the scene once and its `.visible`
                // was never written, so its ground, water, sky dome, cloud deck and god-ray
                // shafts drew through chapters 1, 6, 7 and 8 as well — chapters that own
                // their own frame. Earth Core is the proof: its vault backstop is an OPAQUE
                // BackSide sphere at r=250 with `depthWrite = false` and renderOrder -90, so
                // the world's opaque geometry (renderOrder 0, depth-writing) passes the depth
                // test everywhere and paints straight over it. Captured before/after: the
                // authored ember-lit molten cathedral was rendering as magma columns floating
                // in Act II's blue-teal ocean, complete with god-ray shafts.
                //
                // The margin keeps the world present across the act-edge seams, where the fog
                // handoff ramps and the neighbouring chapter is still co-present.
                const worldVisible = isWorldVisibleAtProgress(cameraProgress, actStart, actEnd);
                this.oneWorld.group.visible = worldVisible;
                this._oneWorldVisible = worldVisible;

                // ── THE DEPARTURE FADE (Wave 1B) ─────────────────────────────────────
                // The gate above is a BOOLEAN, and until now it was also the artistic end of
                // Act II — the world drew at full strength right up to actEnd + margin and
                // then stopped between two frames. Measured at the 5->6 seam: a -89 luma step
                // at p=0.678, with 74% of the whole transition's brightness change landing in
                // its final fifth. That flag is what the owner sees as the mountain popping.
                //
                // So the world now RECEDES into the sky before the flag ever fires. The ramp
                // is derived from the act edge, never hardcoded, so a re-layout carries it:
                // it opens 30% of the sky chapter before the boundary and is fully closed at
                // 85% of the margin — comfortably ahead of the gate, which keeps its job as
                // the correctness backstop and simply never has anything visible left to hide.
                if (typeof this.oneWorld.setDepartureFade === 'function') {
                    const skyStart = this.presentationLayout.chapterPositions[4];
                    // ⚠️ RECEDE INTO THE VOID, NOT INTO THE LIVE FOG. The first version passed
                    // `scene.fog.color`, reasoning that aerial perspective means distant things
                    // take the sky's colour. True in atmosphere — and wrong here, because
                    // chapter 5's fog is 0xbcd8ec, a bright pale blue at ~212 luma. "Receding"
                    // therefore BRIGHTENED the world into a flat pale sheet: measured, p=0.618
                    // went from 133.8 to 197.8 luma, and the frame stayed saturated with
                    // fog-coloured world right up to the crossfade, which is why widening,
                    // staggering and dimming all failed to move the cliff.
                    //
                    // The rail is leaving the atmosphere, so the correct target is the void the
                    // journey is entering, not the sky it is leaving.
                    this.oneWorld.setDepartureFade(
                        worldDepartureFade(sceneryProgress, skyStart, actEnd),
                        ONE_WORLD_DEPARTURE_TARGET,
                    );
                }
                // THE CLIMB (2026-10-24): from late chapter 5 the world shrinks beneath the eye,
                // which the eye sees as climbing above the clouds; by the time the gate fires it
                // is a speck straight down, so the gate never hides a silhouette that still
                // covers chapter 6's stars (odyssey-world-act-gate.js `worldClimbScale`).
                this.oneWorld.setClimb?.(
                    worldClimbScale(sceneryProgress, this.presentationLayout.chapterPositions[4], actEnd),
                    this.camera?.position,
                );

                // Only update it while it draws. `heightAt` and `fog` are plain data and stay
                // readable either way, so the level-orb seating and the fog handover below are
                // unaffected by the gate.
                if (worldVisible) {
                    // The EYE decides whether we are under water, not the rail — see the
                    // note in odyssey-world-renderer's update().
                    const eyeY = this.camera?.position?.y;
                    this.oneWorld.update(this.time, railPoint, this._oneWorldActT, eyeY, this.camera);
                } else {
                    // (Not drawn: a little of its first frame's work is done ahead, a slice a frame.)
                    this.oneWorld.warmWhileHidden?.(
                        this.time,
                        isWorldSoonAtProgress(cameraProgress, actStart, actEnd),
                    );
                }
            }

            this._syncHeroCamera();
            this._syncRailCamera(cameraProgress);
            // Through chapter 6 the rail and its nodes vanish into the black hole (one schedule
            // of the eye's progress for both — odyssey-path-horizon.js).
            const pathHorizon = resolveOdysseyPathHorizon(
                cameraProgress,
                this.presentationLayout?.chapterPositions,
                this.presentationLayout?.levelPositions,
            );
            this.pathRenderer?.setHorizon?.(pathHorizon);
            this.nodeManager?.setPathHorizon?.(pathHorizon);
            // Time-driven uniform tick (animated material uniforms) — always 60Hz.
            this.environmentManager.update(
                delta,
                this.camera,
                cameraProgress,
                this.cinematicJourneyActive ? directorState : null,
            );
            // ...and from the rail's end the path flows on into the hole the environments have
            // just posed (odyssey-path-inflow.js).
            this._updatePathInflow(cameraProgress);
            // ...and inside it, a hypercube round every orb (chapter 7's other dimension).
            this._updateFoldHypercubes(cameraProgress, delta);

            // ONE WORLD owns the air. The manager above is still cross-fading scene fog and the
            // clear colour from the profiles of chapters 2-5 — chapters that no longer draw
            // anything — which is a second, contradictory atmosphere laid over the world's own.
            // Hand both to the colour script, ramped at the act edges so chapters 1 and 6 still
            // hand over without a step. The world's own materials opt out of scene fog entirely
            // (they carry applyAerial); this is for everything else in the frame: the path
            // ribbon, the level orbs, the traveller.
            if (this.scene.fog && this._fogBaseColor) {
                this.scene.fog.color.copy(this._fogBaseColor);
                this.scene.fog.density = this._fogBaseDensity;
            }
            if (this.oneWorld) {
                const t = this._oneWorldActT;
                const e = Math.max(0, Math.min(1, Math.min(t / 0.06, (1 - t) / 0.06)));
                const w = e * e * (3 - (2 * e));
                if (w > 0) {
                    const worldFog = this.oneWorld.fog;
                    if (this.scene.fog) {
                        this.scene.fog.color.lerp(worldFog.color, w);
                        this.scene.fog.density += (worldFog.density - this.scene.fog.density) * w;
                        this.renderer.setClearColor(this.scene.fog.color, 1);
                    } else {
                        this.renderer.setClearColor(worldFog.color, 1);
                    }
                }
            }
            this._applySteamQuenchFog();
        }

        // Track the active chapter (used to gate ch7-only Black Hole per-frame work below).
        if (blendState && Number.isFinite(blendState.activeChapter)) {
            this.lastActiveChapter = blendState.activeChapter;
        }

        // Rotate stars slowly
        if (this.stars) {
            this.stars.rotation.y += delta * 0.01;
        }

        this.thresholdDirector?.update(delta, this.camera, directorState);

        this._feedBlackHoleLens(blendState);

        // Update and render via PostProcessingStack.
        // When the cinematic pipeline is active it consumes director state (exposure/grade/
        // bloom); the default PostProcessingStack ignores the extra argument.
        this.postProcessingStack?.update(delta, this.cinematicJourneyActive ? directorState : undefined);
        // Covered: no draw, so nothing this frame to count, time or judge quality by.
        if (!draw) return;
        this._drawPosedFrame();
        this._recordPerfCounters();

        // Batch0: resolve GPU timestamps so the debug overlay can read render.info.timestamp.
        // ONLY when the overlay is active (?odysseyAAA=1) — otherwise this scheduled an async GPU
        // timestamp readback + allocated a Promise + a .catch closure EVERY frame for data that
        // nothing reads (per-frame GC the board never needed in normal play). Zero visual effect.
        if (this.debugOverlayActive || this.gpuProfileEnabled) {
            this._resolveRenderTimestamps();
        } else if (this._adaptiveGpuTiming) {
            this._tickAdaptiveGpuTiming();
        }
        if (this.gpuProfileRing) this._sampleGpuProfile();

        // Wave 2: feed this frame's wall-clock time into the adaptive-quality controller. It
        // records every frame and self-throttles its evaluation to ~1Hz; the resolution policy's
        // cooldowns gate any actual resolution change (never resizes per-frame), and bloom/post
        // tiers only shed once resolution is pinned at its floor under sustained pressure.
        if (!this._isWarmingUp) {
            this._tickAdaptiveQuality(frameMs);
            // Freeze diagnostics (debug-overlay only, ?odysseyAAA=1): log any large hitch + what
            // changed, so a remaining stall can be classified — a jump in geometries/textures =
            // GPU upload; no jump = compile/CPU. Gated so it never spams/over-heads normal runs.
            // (The delta is clamped to 50 ms, so it never read as a hitch: the raw gap does.)
            if (this.debugOverlayActive && this._lastFrameGapMs > 50 && this.renderer?.info) {
                const { memory, render } = this.renderer.info;
                console.warn(
                    `[OdysseyPerf] hitch ${this._lastFrameGapMs.toFixed(0)}ms @${cameraProgress.toFixed(3)} `
                    + `ch${this.lastActiveChapter ?? '?'} | geom ${memory?.geometries} tex ${memory?.textures} `
                    + `draws ${render?.drawCalls} tris ${render?.triangles}`,
                );
            }
        }
    }

    /**
     * THE robust first-visit fix: replay the real renderFrame() path across the whole journey
     * (progress 0→1) during load, so EVERY one-time per-chapter cost the live scroll triggers —
     * pipeline compile through the post PassNode, GPU geometry/texture upload, the chapter's
     * first-frame update() work, the breach at each seam, and the seam post-variant — happens
     * NOW (behind the loader), not on the first live transition. Sound is muted and all transient
     * state (camera position, seam, breach, time) is restored afterwards.
     */
    async _warmUpJourney() {
        const cc = this.cameraController;
        if (!cc || this._isWarmingUp || typeof this.renderFrame !== 'function') return;
        if (this._skipPreRevealWarmup) {
            this._warmupStats = {
                mode: this.warmupMode,
                skipped: true,
                sampleCount: 0,
                totalMs: 0,
            };
            console.log('[OdysseyWarmup] pre-reveal warm-up skipped (?odysseyWarmupMode=off)');
            return;
        }
        const savedPos = cc.currentPosition;
        const savedTarget = cc.targetPosition;
        const savedTime = this.time;
        const savedSeam = this.activeSeamBoundaryId;
        const savedSound = this.soundManager;
        this._isWarmingUp = true;
        this.soundManager = null; // mute music/stingers during the scrub
        const warmupStartedAt = performance.now();
        const syncGpu = readBooleanUrlFlag('odysseyPerfGpuSync');
        const warmupStats = {
            mode: this.warmupMode,
            skipped: false,
            syncGpu,
            sampleCount: 0,
            renderFrameMs: 0,
            yieldMs: 0,
            gpuSyncMs: 0,
            variantsMs: 0,
            totalMs: 0,
            samples: [],
        };
        this._warmupStats = warmupStats;
        try {
            // SLIMMED warm-up (startup optimization): pipelines specialize per material +
            // pass target, not per camera position, so the old ~40 even samples were mostly
            // redundant. buildJourneyWarmSamples keeps exactly the states that pay first-
            // visit costs: one interior sample per chapter (materials through the post
            // target with real visibility/blend state) + one sample AT each seam (both
            // chapters co-present, ecotone overlap, breach assets, crossfade lights) + the
            // journey ends. ~17 renders instead of ~64. If a seam ever regresses, widen
            // ONLY that boundary to a ±0.02 triplet.
            // Restrict the warm-up to the chapters we actually CREATED. Sampling the full
            // journey scrolls the camera into deferred chapters, which triggers their lazy
            // creation+compile DURING the warm-up (serially) — defeating the eager window.
            let warmChapterIds = this.restrictStartupChapterLoading
                ? this.captureChapterIds
                : (this._activeStartupChapterIds || null);
            // Fast-start (opt-in ?odysseyFastStart=1): warm ONLY the chapter the player reveals
            // into. Other chapters warm on first scroll-in (a brief hitch). Reveals several
            // seconds sooner — trades the warm-up's hitch-prevention for cold-start speed.
            if (this._fastStart && Number.isFinite(this.focusChapter)) {
                warmChapterIds = [this.focusChapter];
            }
            let fastStartPosition = 0;
            if (Number.isFinite(cc.currentPosition)) fastStartPosition = cc.currentPosition;
            else if (Number.isFinite(savedPos)) fastStartPosition = savedPos;
            let steps;
            if (this._fastStart) {
                const sample = this._motionWarm ? buildMotionWarmSamples : buildPointWarmSamples;
                steps = sample({ position: fastStartPosition });
            } else {
                const chapterPositions = this.presentationLayout?.chapterPositions || [];
                steps = warmChapterIds
                    ? buildChapterWarmSamples({ chapterPositions, chapterIds: warmChapterIds })
                    : buildJourneyWarmSamples({ chapterPositions });
            }
            const shouldYieldDuringWarmup = !this._fastStart || this._motionWarm;

            // The warm-up renders the whole journey, but only chapters that were actually
            // CREATED have a backdrop to compile/upload — uncreated (deferred) chapters'
            // samples are cheap. So the startup chapter WINDOW (see startupChapterIds) is the
            // real cold-start lever, not truncating samples here.
            warmupStats.sampleCount = steps.length;
            // The chapters these frames actually drew: only those are warm.
            const drawnChapters = new Set();
            for (let i = 0; i < steps.length; i += 1) {
                cc.currentPosition = steps[i];
                cc.targetPosition = steps[i];
                // Phase 0 instrumentation: time each warm-up render so a capture can
                // attribute warm-up cost to specific samples/chapters. (The ~22s figure
                // this was added for is historical — it predates the slimmed sample set
                // and the fast-start single-sample default above. Re-measure via
                // scripts/odyssey-perf-session.mjs.)
                const sampleStart = performance.now();
                const renderStart = performance.now();
                this.renderFrame(1 / 60);
                this._collectDrawnChapters(drawnChapters);
                const renderFrameMs = performance.now() - renderStart;
                let gpuSyncMs = 0;
                if (syncGpu) {
                    const gpuStart = performance.now();
                    // eslint-disable-next-line no-await-in-loop
                    await this._syncGpuQueueForDiagnostics();
                    gpuSyncMs = performance.now() - gpuStart;
                }
                let yieldMs = 0;
                if (shouldYieldDuringWarmup && i % 2 === 0) {
                    const yieldStart = performance.now();
                    // eslint-disable-next-line no-await-in-loop
                    await this._yieldToMain();
                    yieldMs = performance.now() - yieldStart;
                }
                const sampleMs = Math.round(performance.now() - sampleStart);
                warmupStats.renderFrameMs += renderFrameMs;
                warmupStats.gpuSyncMs += gpuSyncMs;
                warmupStats.yieldMs += yieldMs;
                warmupStats.samples.push({
                    index: i,
                    progress: Number.isFinite(steps[i]) ? +steps[i].toFixed(4) : null,
                    renderFrameMs: Math.round(renderFrameMs),
                    gpuSyncMs: Math.round(gpuSyncMs),
                    yieldMs: Math.round(yieldMs),
                    totalMs: sampleMs,
                });
                if (sampleMs > 120) {
                    const where = typeof steps[i] === 'number' ? steps[i].toFixed(3) : `${i}`;
                    console.log(`[OdysseyWarmup] sample ${i} @progress ${where} took ${sampleMs}ms`);
                }
            }
            // MOTION WARM, CONTINUOUS LEG (Phase A iteration 2). The teleport samples above
            // pay first-RENDER costs, but the diagnostic run showed the band's surviving gaps
            // sit at the exact p-values the samples visited (0.031/0.043/0.046/0.14): the core
            // of the band is TRANSITION-STATE work — the breach veil, the act-gate dissolve —
            // that exists only while a crossing is actually in progress, which a teleported
            // camera never triggers (backward-zero proves the cost is one-time). So after the
            // samples, DRIVE the camera continuously 0→0.21 through the real follow/seam path,
            // exactly like live scrolling, still behind the overlay.
            if (this._motionWarm && Number.isFinite(fastStartPosition) && fastStartPosition <= 0.05) {
                const driveStart = performance.now();
                // RESET THE TRANSITION STATE FIRST (the scouts' verified finding): the teleport
                // samples above end at p=0.21 and leave the chapter/seam machinery believing the
                // journey is already there — so without this reset the drive's crossings fire NO
                // chapter change, NO breach entry and NO camera beats, and the first GENUINE
                // crossings (with their GPU first-draws of the breach veil, the beat-widened
                // frustum, the lava reveal) happen on live frames instead. Same calls as the
                // final restore uses.
                cc.currentPosition = fastStartPosition;
                cc.targetPosition = fastStartPosition;
                this.thresholdDirector?.clearSeamPhase?.();
                this.environmentManager?.updateVisibility?.(fastStartPosition, { mode: 'progress' });
                this.renderFrame(1 / 60);
                cc.targetPosition = Math.min(1, 0.21);
                let driveFrames = 0;
                warmupStats.driveGaps = [];
                // ~84 frames at the live velocity cap; hard bound so a stalled lerp can't
                // hold the overlay hostage.
                while (cc.currentPosition < 0.205 && driveFrames < 300) {
                    const frameStart = performance.now();
                    this.renderFrame(1 / 60);
                    this._collectDrawnChapters(drawnChapters);
                    const frameMs = performance.now() - frameStart;
                    // Which drive frames are expensive, and WHERE: the discriminator for whether
                    // the drive actually triggers the live pass's path-locked costs.
                    if (frameMs > 100 && warmupStats.driveGaps.length < 20) {
                        warmupStats.driveGaps.push({
                            p: +cc.currentPosition.toFixed(4),
                            ms: Math.round(frameMs),
                        });
                    }
                    driveFrames += 1;
                    if (driveFrames % 6 === 0) {
                        // eslint-disable-next-line no-await-in-loop
                        await this._yieldToMain();
                    }
                }
                // A short settle tail after the drive. (It was sized for the wall-clock FOV pulse
                // and vista beat, which are gone — every seam beat is position-driven now, so the
                // drive itself draws them — but it still lets the last crossing's pipelines land.)
                const tailStart = performance.now();
                let tailFrames = 0;
                while (performance.now() - tailStart < 1400 && tailFrames < 120) {
                    this.renderFrame(1 / 60);
                    this._collectDrawnChapters(drawnChapters);
                    tailFrames += 1;
                    if (tailFrames % 6 === 0) {
                        // eslint-disable-next-line no-await-in-loop
                        await this._yieldToMain();
                    }
                }
                warmupStats.driveFrames = driveFrames;
                warmupStats.tailFrames = tailFrames;
                warmupStats.driveMs = Math.round(performance.now() - driveStart);
                console.log(`[OdysseyWarmup] continuous drive: ${driveFrames} frames `
                    + `to p=${cc.currentPosition.toFixed(3)} in ${warmupStats.driveMs}ms`);
            }
            // Mark the chapters this pre-reveal warm drew, so the post-reveal background
            // render-warm skips them (no redundant re-render). A chapter it only built, off
            // screen at every sample, stays unmarked: marked, the background warm skipped it and
            // its first draw's uploads landed on a live frame.
            for (const ch of (warmChapterIds || [])) {
                const warmedEnv = this.environmentManager?.environments?.get(ch);
                if (warmedEnv && drawnChapters.has(ch)) warmedEnv._renderWarmed = true;
            }
            // Warm every post output-quad variant (lean/ch7-lens × bloom/no-bloom) BEFORE
            // reveal so they never compile on a live frame. (Deferring this for the NORMAL
            // path only moved the multi-second compile onto the first camera-travel frames,
            // which the overlay dismiss waits for — making board-visible WORSE. Keep it
            // pre-reveal there.) Fast-start intentionally skips the full matrix: the focus
            // sample already warmed the ACTIVE variant, and the far variants (ch7 lens /
            // dark no-bloom) warm on first visit to those far chapters — the fast-start trade.
            if (this._fastStart && !this._motionWarm) {
                // Item 2.12: the bloom node's five quad passes were the last pipelines created
                // synchronously on the first live post frame (the director's bloom weight is 0
                // at the warm sample's p=0, so the sample bound the no-bloom variant). Warm the
                // lean pair (bloom on/off, lens off) minus the live one — one render + the
                // restore, ~150 ms behind the overlay (the compiles are synchronous quads).
                // The ch7 lens pair warms here too (2026-10-19). Deferred to the live map it was
                // two synchronous output-quad compiles in one idle frame a few seconds after the
                // reveal (87-93 ms measured at Extreme): a sync create stalls the GPU process, so
                // it freezes the overlay as well, but a still loading cover hides it where a
                // drifting map does not. Each variant now keeps its pipeline (see the pipeline's
                // per-binding RenderPipelines), so this is the only time they compile.
                const variantStart = performance.now();
                await this.postProcessingStack?.warmOutputVariants?.(
                    this._yieldToMain.bind(this),
                    { lensStates: [false, true], skipActive: true },
                );
                this._lensVariantsWarmed = true;
                warmupStats.variantsMs = performance.now() - variantStart;
                console.log(`[OdysseyWarmup] fast-start: focus chapter + lean and lens post variants warmed in ${Math.round(warmupStats.variantsMs)}ms; far chapters warm on first visit`);
            } else {
                const variantStart = performance.now();
                await this.postProcessingStack?.warmOutputVariants?.(this._yieldToMain.bind(this));
                warmupStats.variantsMs = performance.now() - variantStart;
                console.log(`[OdysseyWarmup] warmOutputVariants took ${Math.round(warmupStats.variantsMs)}ms`);
            }
            warmupStats.totalMs = performance.now() - warmupStartedAt;
            console.log('[OdysseyBoard] Journey warm-up complete (chapters + seams warmed through render path)');
        } catch (error) {
            console.warn('[OdysseyBoard] Journey warm-up failed:', error);
        } finally {
            warmupStats.totalMs = performance.now() - warmupStartedAt;
            this._isWarmingUp = false;
            this.soundManager = savedSound;
            this.time = savedTime;
            this.activeSeamBoundaryId = savedSeam;
            cc.currentPosition = savedPos;
            cc.targetPosition = savedTarget;
            this.thresholdDirector?.clearSeamPhase?.();
            // Re-settle visible chapters for the real start position.
            this.environmentManager?.updateVisibility?.(savedPos ?? 0, { mode: 'progress' });
        }
    }

    /**
     * Force a single synchronous render without restarting the board loop.
     * Used immediately before the portal breach snapshot.
     * @param {number} delta
     */
    renderOnce(delta = 0) {
        if (!this.renderer || !this.scene || !this.camera) return;
        this.renderFrame(delta);
    }

    /**
     * Capture the current board frame as a canvas snapshot.
     * Used as a frozen underlay during the orb-portal transition.
     * @returns {HTMLCanvasElement|null}
     */
    captureFrame() {
        const sourceCanvas = this.renderer?.domElement;
        if (!sourceCanvas) return null;

        const canvas = document.createElement('canvas');
        const width = Math.max(1, sourceCanvas.width || sourceCanvas.clientWidth || 1);
        const height = Math.max(1, sourceCanvas.height || sourceCanvas.clientHeight || 1);
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        try {
            ctx.drawImage(sourceCanvas, 0, 0, width, height);
            return canvas;
        } catch (error) {
            console.warn('[OdysseyBoard] Failed to capture frame snapshot:', error);
            return null;
        }
    }

    /**
     * Pause board rendering loop without disposing resources.
     * Safe to call repeatedly.
     */
    pauseRendering() {
        releaseOdysseyBoardMusic(this, { restore: false });
        if (this.isRenderingPaused) return;
        this.isRenderingPaused = true;
        this.isActive = false;

        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    /**
     * Resume board rendering loop after a pause.
     */
    resumeRendering() {
        if (this._disposed || !this.isRenderingPaused) return;
        if (!this.renderer || !this.scene || !this.camera) return;

        this.isRenderingPaused = false;
        this.isActive = true;
        // The container shows again before resume: take a resize it was too hidden to take, or
        // one that came while it was hidden at its old size, and give the post stack back the
        // size its targets had before the park released them (releaseParkedTargets).
        if (this._resizePending || this._parkedTargetsReleased || this._canvasSizeDrifted()) {
            this.onResize();
            if (!this._resizePending) this._parkedTargetsReleased = false;
        }
        this._applyChapterMusic(this._odysseyMusicChapter || 1, { reason: 'odyssey-board-resume' });
        this.clock.getDelta(); // Reset delta to avoid a huge first frame step.
        // And the pacing: the cadence and refresh gaps from before the pause say nothing about now.
        // Nor does the adaptive quality's window, and the frames the return's gate opens on are
        // the gate's: it sits those out (holdAdaptiveQuality).
        this.holdAdaptiveQuality();
        resetFramePacer(this._framePacer);
        this._lastTickAt = 0;
        this._slowestTickMs = 0;
        this.animate();
    }

    /**
     * Parked under an orb (paused and hidden), give back the post stack's targets. The scene
     * pass's attachments are the board's largest GPU allocation: at High, 4x MSAA over two
     * half-float targets plus depth, about 100 bytes a pixel by those formats (200-450 MB at
     * 1080p, by the pixel ratio), held while the orb's theme plays and needs the memory more.
     * Resizing a render target destroys its GPU textures at once, and the first frame after
     * resumeRendering() sizes them from the canvas again (pipelines do not depend on a target's
     * size: nothing recompiles), under the return gate.
     */
    releaseParkedTargets() {
        if (this._disposed || !this.isRenderingPaused || !this.postProcessingStack?.resize) return;
        // Not 1x1: a pass or the bloom chain scales the size down, and must not reach 0.
        this.postProcessingStack.resize(PARKED_TARGET_SIZE, PARKED_TARGET_SIZE);
        this._parkedTargetsReleased = true;
    }

    /** @private whether the canvas no longer matches its (visible) container. */
    _canvasSizeDrifted() {
        const width = this.container?.clientWidth;
        const height = this.container?.clientHeight;
        if (!(width > 0 && height > 0) || typeof this.renderer?.getSize !== 'function') return false;
        const size = this.renderer.getSize(this._resizeProbe || (this._resizeProbe = new THREE.Vector2()));
        return size.x !== width || size.y !== height;
    }

    /**
     * Phase 0 instrumentation: resident GPU resource counts from the board renderer.
     * These are COUNTS, not bytes — cross-check chrome://gpu for true VRAM. Used to
     * decide how aggressively the board can be kept resident during gameplay.
     * @returns {{geometries:number, textures:number, renderCalls:number}|null}
     */
    getMemorySnapshot() {
        const info = this.renderer?.info;
        if (!info) {
            return null;
        }
        return {
            geometries: info.memory?.geometries ?? 0,
            textures: info.memory?.textures ?? 0,
            renderCalls: info.render?.calls ?? 0,
        };
    }

    // =============================
    // Public API
    // =============================

    /**
     * Update progress visualization
     * @param {Object} progressData
     */
    updateProgress(progressData) {
        this.progressData = progressData;
        this.nodeManager?.updateFromProgress(progressData);
        this._syncPathFrontier(progressData);
        this._publishJourneyChart();
    }

    /**
     * Hand the orbs' places and progress to the chapters (the finale's constellation of the
     * journey, chapter 8). Cheap: sixty plain records, rebuilt only when progress or layout moves.
     * @private
     */
    _publishJourneyChart() {
        if (typeof this.nodeManager?.getJourneyChart !== 'function') return;
        const chart = this.nodeManager.getJourneyChart();
        this.environmentManager?.setJourneyChart?.(chart);
        // Every orb done: the eye at the journey's end looks up at it (resolveJourneyEndLook).
        if (this.cameraController) {
            this.cameraController.journeyComplete = chart.length > 0 && chart.every((orb) => orb.completed);
        }
    }

    /**
     * Light the ribbon up to the furthest unlocked node's REAL path position. The ribbon
     * compares this against arc length, so the old `furthestLevel / (levels + 1)` index
     * fraction missed the node by up to ~380 u (level 36 sits at 0.754; the fraction read
     * 0.60). The fraction stays only as a fallback before the nodes exist.
     * @param {Object} progressData
     */
    _syncPathFrontier(progressData) {
        if (!this.pathRenderer || !progressData) return;
        const frontier = this.nodeManager?.getFrontierPathPosition?.();
        this.pathRenderer.setProgress(Number.isFinite(frontier)
            ? frontier
            : (progressData.furthestLevel || 1) / (this.levelData.length + 1 || 60));
        this.pathRenderer.setFocus?.(this.nodeManager?.getCurrentPathPosition?.() ?? null);
    }

    getLayoutData() {
        return {
            controlPoints: this.presentationLayout.controlPoints.map((point) => ({ ...point })),
            levelPositionsById: { ...(this.presentationLayout.levelPositionsById || {}) },
        };
    }

    async applyLayoutOverride(layoutOverride) {
        if (!this.pathRenderer || !this.nodeManager || !this.cameraController || !this.environmentManager) {
            return false;
        }

        const currentPosition = this.cameraController.getCurrentPosition();
        const nextPresentationLayout = derivePresentationLayout(
            this.levelData,
            this.presentationLayout,
            layoutOverride,
        );

        this.presentationLayout = nextPresentationLayout;
        this.layoutOverride = {
            controlPoints: nextPresentationLayout.controlPoints,
            levelPositionsById: { ...nextPresentationLayout.levelPositionsById },
        };
        this.levelData = applyOdysseyLayoutToLevels(this.levelData, nextPresentationLayout);

        setOdysseyPathLayout(this.presentationLayout);
        await this.pathRenderer.rebuildPath({
            ...ODYSSEY_PATH_DATA,
            controlPoints: this.presentationLayout.controlPoints,
            chapterPositions: this.presentationLayout.chapterPositions,
        });

        this.nodeManager.updateLayout(this.levelData, this.pathRenderer.pathCurve);
        if (this.progressData) {
            this.nodeManager.updateFromProgress(this.progressData);
            // The re-laid-out nodes moved along the path; the lit frontier follows them.
            this._syncPathFrontier(this.progressData);
            this._publishJourneyChart();
        }

        this.cameraController.applyLayout(this.pathRenderer.pathCurve, {
            levelPositions: this.presentationLayout.levelPositions,
            chapterPositions: this.presentationLayout.chapterPositions,
            startPosition: this.presentationLayout.levelPositions[0] ?? 0,
            preservePosition: currentPosition,
        });

        this.environmentManager.setChapterPositions(this.presentationLayout.chapterPositions);
        this.director?.setChapterPositions?.(this.presentationLayout.chapterPositions);
        this.thresholdDirector?.setChapterPositions?.(this.presentationLayout.chapterPositions);
        this.thresholdDirector?.setPathCurve?.(this.pathRenderer.pathCurve);
        this.environmentManager.updateVisibility(currentPosition, { mode: 'progress' });
        this.environmentManager.updateGlobalEnvironment(currentPosition);
        return true;
    }

    computeTravelDuration(fromPosition, toPosition) {
        // (Chapter 6's longer rail at its length in the world: odyssey-space-stretch.js.)
        const distance = spaceTravelDistance(fromPosition, toPosition, this.presentationLayout?.chapterPositions);
        // A short trip through the black hole's plunge is given the time to show it (the camera
        // controller slows the trip there: CH7_PLUNGE_TRAVEL).
        const plunge = plungeTravelExtraMs(fromPosition, toPosition, this.presentationLayout?.chapterPositions);
        // ...and a short trip through the sea's surface the time to make the breach a moment, and
        // a ride between two orbs of the city the time to ride its longer rail.
        const city = cityTravelExtraMs(fromPosition, toPosition, this.presentationLayout?.chapterPositions);
        return Math.round(900 + (distance * 2600) + plunge + city + breachTravelExtraMs(fromPosition, toPosition));
    }

    /**
     * THE STEAM AS SCENE FOG (seamless pass, 2026-10-02). Laid over whatever fog the manager and
     * the One World wrote this frame: colour toward the vapour's average colour, density up to
     * STEAM_QUENCH_FOG_DENSITY, both by the quench density — so near rock dissolves into the steam
     * exactly as the shell thickens, with no extra draw. The shell itself opts out of fog.
     */
    _applySteamQuenchFog() {
        const weight = this._steamFogWeight || 0;
        if (!(weight > 1e-4) || !this.scene?.fog) return;
        this._steamFogColor = steamQuenchFogColour(this._steamFogT ?? 0.5, this._steamFogColor || new THREE.Color());
        this.scene.fog.color.lerp(this._steamFogColor, weight);
        this.scene.fog.density += (Math.max(this.scene.fog.density, STEAM_QUENCH_FOG_DENSITY)
            - this.scene.fog.density) * weight;
    }

    _handleChapterSeam(cameraProgress, blendState = null) {
        const resolvedBlendState = blendState || this.environmentManager?.getBlendState(cameraProgress);
        if (!resolvedBlendState) return;
        const boundaryId = resolvedBlendState.inSeam ? resolvedBlendState.boundaryId : null;
        const direction = this._resolveTravelDirection(cameraProgress);

        if (boundaryId && this.activeSeamBoundaryId !== boundaryId) {
            this.activeSeamBoundaryId = boundaryId;
            const { transition } = resolvedBlendState;
            let seamIntensity = 0.9;
            if (transition.fxPreset === 'heavy') {
                seamIntensity = 1.15;
            } else if (transition.fxPreset === 'neon') {
                seamIntensity = 1.0;
            }

            this.cameraController?.triggerChapterSeam({
                durationMs: transition.beatDurationMs,
                intensity: seamIntensity,
                direction,
            });
            this.director?.onBoundaryCross(boundaryId, direction);
            this.postProcessingStack?.triggerChapterSeam({
                preset: transition.fxPreset,
                intensity: seamIntensity,
            });
            this.thresholdDirector?.trigger({
                boundaryId,
                boundaryPosition: resolvedBlendState.boundaryPosition,
                durationMs: transition.beatDurationMs,
                direction,
                intensity: seamIntensity,
            });
            // WAVE 5: THE BREACH IS AN AUDIO MOMENT, NOT AN ECOTONE ONE. The 2->3 stinger is
            // the surface-break, and it must land the frame the EYE breaks the surface —
            // ODYSSEY_BREACH_P, bisected in Wave 0 — not when the camera enters the ecotone
            // ~0.03 of progress (tens of metres of water) earlier. Deferred here, released in
            // the update loop on the constant; travelling backwards (a re-dive) keeps the
            // immediate stinger, because there is no breach on the way down.
            if (boundaryId === '2-3' && direction > 0) {
                this._pendingBreachStinger = { seamIntensity, transition };
            } else {
                this._playThresholdStinger(boundaryId, seamIntensity, transition);
            }
            // Bridge to the chapter the camera is heading INTO: the seam's source going back.
            this._startChapterMusicBridge(
                direction < 0 ? resolvedBlendState.sourceChapter : resolvedBlendState.targetChapter,
                transition,
                boundaryId,
            );
            this.pathRenderer?.triggerChapterTransition({
                fromChapter: resolvedBlendState.sourceChapter,
                toChapter: resolvedBlendState.targetChapter,
                direction,
                boundaryPosition: resolvedBlendState.boundaryPosition,
                durationMs: transition.beatDurationMs,
            });
        }

        if (boundaryId) {
            const { transition } = resolvedBlendState;
            let seamIntensity = 0.9;
            if (transition.fxPreset === 'heavy') seamIntensity = 1.15;
            else if (transition.fxPreset === 'neon') seamIntensity = 1.0;
            const envelope = THREE.MathUtils.clamp(
                resolvedBlendState.seamEnvelope ?? Math.sin((resolvedBlendState.rawSeamProgress || 0) * Math.PI),
                0,
                1,
            );

            this.cameraController?.setSeamPhase?.({
                boundaryId,
                seamPhase: resolvedBlendState.seamPhase,
                envelope,
                direction,
                intensity: seamIntensity,
                // The vista breath rides the seam envelope (was a wall-clock beat at the flip).
                vista: resolvedBlendState.targetChapter >= 5 ? 1.08 : 0.9,
            });
            this.pathRenderer?.setSeamPhase?.({
                boundaryId,
                fromChapter: resolvedBlendState.sourceChapter,
                toChapter: resolvedBlendState.targetChapter,
                boundaryPosition: resolvedBlendState.boundaryPosition,
                seamWidth: resolvedBlendState.seamWidth,
                seamPhase: resolvedBlendState.seamPhase,
                envelope,
            });
            this.thresholdDirector?.setSeamPhase?.({
                boundaryId,
                boundaryPosition: resolvedBlendState.boundaryPosition,
                seamProgress: resolvedBlendState.rawSeamProgress,
                seamPhase: resolvedBlendState.seamPhase,
                envelope,
                direction,
                intensity: seamIntensity,
            });
            this.postProcessingStack?.setChapterSeamState?.({
                preset: transition.fxPreset,
                intensity: seamIntensity * envelope,
            });
        } else {
            const leavingSeam = this.activeSeamBoundaryId !== null;
            this.activeSeamBoundaryId = null;
            this.seamMusicBoundaryId = null;
            // A seam left on the side it was entered from: the bridge had already moved the
            // music to the far chapter, which the camera never reached.
            if (leavingSeam) this._syncChapterMusic(this.environmentManager?.currentChapter);
            // Left the seam without crossing the surface (scrubbed back out): the deferred
            // breach stinger must not fire later from stale state.
            if (this._pendingBreachStinger && cameraProgress < ODYSSEY_BREACH_P) {
                this._pendingBreachStinger = null;
            }
            this.cameraController?.clearSeamPhase?.();
            this.pathRenderer?.clearSeamPhase?.();
            this.thresholdDirector?.clearSeamPhase?.();
            this.postProcessingStack?.setChapterSeamState?.({ intensity: 0 });
        }

        this.lastCameraProgress = cameraProgress;
    }

    _applyChapterMusic(chapterId, options = {}) {
        const track = getChapterProfile(chapterId)?.audioTrack;
        if (!applyOdysseyChapterMusic(this, track, options)) return false;
        this._odysseyMusicChapter = chapterId;
        return true;
    }

    /**
     * The music belongs to the chapter the camera is in. The seam bridge only ever moved it on
     * entering a seam, and always to the seam's far side, so going back a chapter kept the later
     * chapter's track, and a cut (reduced motion, an instant trip) never changed it at all
     * (audit 2026-10-23). Called on the active-chapter flip and on leaving a seam.
     * @param {number} chapterId
     * @returns {boolean} whether the music changed
     */
    _syncChapterMusic(chapterId) {
        // Not before the board's own first chapter music (setup flips the chapter before it).
        if (this._odysseyMusicChapter == null) return false;
        // The opening sweep keeps its destination's track (playOpeningSweep).
        if (this._openingSweepActive) return false;
        if (!Number.isFinite(chapterId) || chapterId === this._odysseyMusicChapter) return false;
        const crossfadeDurationMs = getChapterProfile(chapterId)?.transition?.crossfadeDurationMs || 3500;
        return this._applyChapterMusic(chapterId, {
            reason: 'odyssey-chapter-music',
            fadeOutMs: Math.max(250, Math.round(crossfadeDurationMs * 0.48)),
            fadeInMs: Math.max(250, Math.round(crossfadeDurationMs * 0.52)),
        });
    }

    _startChapterMusicBridge(chapterId, transition = {}, boundaryId = null) {
        if (!boundaryId || this.seamMusicBoundaryId === boundaryId) {
            return false;
        }
        if (this._openingSweepActive) return false;

        this.seamMusicBoundaryId = boundaryId;
        const crossfadeDurationMs = transition.crossfadeDurationMs
            || getChapterProfile(chapterId)?.transition?.crossfadeDurationMs
            || 3500;

        return this._applyChapterMusic(chapterId, {
            reason: 'odyssey-seam-music-bridge',
            fadeOutMs: Math.max(250, Math.round(crossfadeDurationMs * 0.48)),
            fadeInMs: Math.max(250, Math.round(crossfadeDurationMs * 0.52)),
        });
    }

    /**
     * While the map rests: the noise beds of the stingers of the two seams round the camera are
     * made, one stinger a call (sound-manager.js `prepareOdysseyStinger`), so the frame that
     * crosses a seam does not make one. Never on a glide, and nothing sounds. Not under the
     * loading cover's fade nor in the seconds after it (ODYSSEY_SEAM_STINGER_REST_MS): a map
     * whose cover is never reported gone makes its beds at the seams, as before.
     * @param {number} cameraProgress
     */
    _prepareSeamStingers(cameraProgress) {
        if (typeof this.soundManager?.prepareOdysseyStinger !== 'function') return;
        if (!this._revealHold?.settled) return;
        const now = performance.now();
        this._seamStingersFrom ??= now + ODYSSEY_SEAM_STINGER_REST_MS;
        if (now < this._seamStingersFrom) return;
        if (!this._isInteractionIdle() || !this._isScrollIdle()) return;
        const positions = this.presentationLayout?.chapterPositions || [];
        let ahead = 1;
        while (ahead < positions.length - 1 && positions[ahead] <= cameraProgress) ahead += 1;
        this._seamStingersReady ??= new Set();
        for (const k of [ahead, ahead - 1]) {
            if (k < 1 || k > positions.length - 2) continue;
            const { stinger } = getOdysseyThresholdProfile(`${k}-${k + 1}`);
            if (this._seamStingersReady.has(stinger)) continue;
            if (this.soundManager.prepareOdysseyStinger(stinger)) this._seamStingersReady.add(stinger);
            return;
        }
    }

    _playThresholdStinger(boundaryId, intensity = 1, transition = null) {
        // A stinger at every seam the opening sweep crosses would be a pile of them in seconds.
        if (this._openingSweepActive) return;
        const profile = getOdysseyThresholdProfile(boundaryId);
        const stinger = transition?.stinger || profile.stinger;
        try {
            if (typeof this.soundManager?.playOdysseyStinger === 'function') {
                this.soundManager.playOdysseyStinger(stinger, { intensity });
            } else {
                this.soundManager?.sfxPlayer?.playOdysseyStinger?.(stinger, { intensity });
            }
        } catch (error) {
            console.warn(`[OdysseyBoard] Threshold stinger failed for ${boundaryId}:`, error);
        }
    }

    _resolveTravelDirection(cameraProgress) {
        const travelDirection = this.cameraController?.getTravelState?.().direction;
        if (travelDirection) {
            return Math.sign(travelDirection) || 1;
        }
        return Math.sign(cameraProgress - this.lastCameraProgress) || 1;
    }

    _ensureBoundaryAssets(cameraProgress) {
        const chapterPositions = this.presentationLayout.chapterPositions || [];
        for (let sourceChapter = 1; sourceChapter < (chapterPositions.length - 1); sourceChapter += 1) {
            const boundaryPosition = chapterPositions[sourceChapter];
            const transition = this.environmentManager?.getBoundaryTransition?.(sourceChapter);
            if (!Number.isFinite(boundaryPosition) || !transition) continue;

            if (Math.abs(cameraProgress - boundaryPosition) <= transition.preloadDistance) {
                this._requestChapterEnvironment(sourceChapter).catch((error) => {
                    console.warn(`[OdysseyBoard] Boundary preload failed for chapter ${sourceChapter}:`, error);
                });
                this._requestChapterEnvironment(sourceChapter + 1).catch((error) => {
                    console.warn(`[OdysseyBoard] Boundary preload failed for chapter ${sourceChapter + 1}:`, error);
                });
                this._warmChapterAhead(sourceChapter);
                this._warmChapterAhead(sourceChapter + 1);
            }
        }
    }

    /**
     * THE CHAPTER THE EYE NEARS IS READY BEFORE IT IS DRAWN (2026-12-07). The drain compiles and
     * warms the chapters only while the player lets it (_canRunBackgroundTask), and a player who
     * keeps the wheel going never does: on a trip to orb 44 and swipes on from there, chapter 7 was
     * first drawn at the 6->7 seam un-compiled. Its pipelines were still being made (the live map
     * makes them async and skips a draw until its pipeline is ready), so the black hole was gone for
     * two frames and then back. Within a seam's preload distance (the chapter on its far side is
     * drawn from one seam-width before the boundary: 0.048 of progress ahead at the 6->7 seam) its
     * chapters compile now, whatever the wheel does, through the live-loop-safe compile a glide
     * already runs under it; the cheap warm render follows while no glide flies (as the drain's).
     * @param {number} chapterId
     * @private
     */
    _warmChapterAhead(chapterId) {
        if (this._disposed || !this.isActive || !this.liveCompileEnabled) return;
        const env = this.environmentManager?.environments?.get(chapterId);
        if (!env || env._renderWarmed || env._warmingAhead) return;
        // (A compile that failed is tried again a second later, not on every frame of the window.)
        if (performance.now() < (env._warmAheadAfter ?? 0)) return;
        env._warmingAhead = true;
        this._compileChapter(chapterId)
            .then((compiled) => {
                if (!compiled) env._warmAheadAfter = performance.now() + 1000;
                if (!compiled || this._disposed || !this.isActive || this.cameraController?.isAnimating) return;
                if (this.environmentManager?.environments?.get(chapterId) !== env || env._renderWarmed) return;
                if (this._renderWarmChapterOffscreen(chapterId, env)) env._renderWarmed = true;
            })
            .catch(() => {})
            .finally(() => {
                env._warmingAhead = false;
            });
    }

    /**
     * Build a chapter's environment (and queue its compile).
     * @param {number} chapterId
     * @param {{urgent?: boolean}} [options] urgent: the player is waiting on it (a travel), so it
     *   goes ahead of the background builds with a larger share of each frame
     * @returns {Promise<boolean>} whether the chapter has its scenery
     */
    _requestChapterEnvironment(chapterId, { urgent = false } = {}) {
        if (!Number.isFinite(chapterId) || !this.environmentManager) return Promise.resolve(false);
        if (this.restrictStartupChapterLoading && !this.captureChapterIds.includes(chapterId)) {
            return Promise.resolve(false);
        }
        // Drawn by the One World: there is nothing to build, and nothing to compile. (Every
        // moving frame in a preload window used to run the create, re-settle visibility and
        // queue an empty compile for it.)
        if (this.environmentManager.suppressedChapters?.has?.(chapterId)) return Promise.resolve(true);

        const existing = this.environmentManager.environments.get(chapterId);
        if (existing) {
            this._queueChapterPrewarm(chapterId);
            return Promise.resolve(true);
        }

        // A build already on its way is waited for, not refused: travelToLevel gave up on a
        // chapter the boundary preload had started (a navigator Play then did nothing at all).
        const inFlight = this._chapterLoadPromises?.get(chapterId);
        if (inFlight) {
            // Waited on now: a background build on its way takes the urgent share.
            if (urgent) this.environmentManager.promoteChapterBuild?.(chapterId);
            return inFlight;
        }
        // Marked pending with nothing to wait on: never a second build of it.
        if (this.pendingChapterLoads.has(chapterId)) return Promise.resolve(false);

        this.pendingChapterLoads.add(chapterId);
        const load = (async () => {
            try {
                // Once the map is live (after the reveal) a build is sliced across its frames;
                // before it, under the loading cover, one go is fastest and nothing is drawn.
                await this.environmentManager.createChapterEnvironment(chapterId, {
                    sliced: this.isActive === true && this.slicedChapterBuilds !== false,
                    urgent,
                });
                if (this._disposed) return false; // torn down while it built
                this.environmentManager.updateVisibility(this.cameraController?.getCurrentPosition?.() ?? 0, {
                    mode: 'progress',
                });
                this._queueChapterPrewarm(chapterId);
                return true;
            } catch (error) {
                console.warn(`[OdysseyBoard] Failed to prepare chapter ${chapterId}:`, error);
                return false;
            } finally {
                this.pendingChapterLoads.delete(chapterId);
                this._chapterLoadPromises?.delete(chapterId);
            }
        })();
        if (!this._chapterLoadPromises) this._chapterLoadPromises = new Map();
        // Only while it is still pending (a build that settled synchronously already cleaned up).
        if (this.pendingChapterLoads.has(chapterId)) this._chapterLoadPromises.set(chapterId, load);
        return load;
    }

    /**
     * Get currently selected level ID
     */
    getSelectedLevelId() {
        return this.selectedLevelId;
    }

    /**
     * Cleanup and dispose
     */
    dispose() {
        releaseOdysseyBoardMusic(this);
        this._disposed = true;
        this._covers?.clear();
        this._qualityListeners?.();
        this._qualityListeners = null;
        if (this._foldHypercubes) {
            this._foldHypercubes.mesh.removeFromParent();
            this._foldHypercubes.dispose();
            this._foldHypercubes = null;
        }
        this._liveAsyncPipelines?.end();
        this._liveAsyncPipelines = null;
        this.cancelTravel();
        this.isActive = false;
        this.isRenderingPaused = false;
        clearTimeout(this._resizeTimer);
        this._resizeTimer = null;
        window.removeEventListener('resize', this.boundHandlers.resize);
        this._resizeListening = false;
        this._gpuSurfaceUnregister?.();
        this._gpuSurfaceUnregister = null;
        this._gpuMonitorUnsub?.();
        this._gpuMonitorUnsub = null;
        this.teardownInteraction();
        resetOdysseyPathLayout();
        this.layoutEditor?.dispose?.();
        this.layoutEditor = null;
        // Private render-warm target (see _beginWarmTargetRender). Owned solely by the board.
        this._warmRenderTarget?.dispose?.();
        this._warmRenderTarget = undefined;
        if (this._perfSpikeContextCollector && typeof window !== 'undefined') {
            window.perfMonitor?.setSpikeContextCollector?.(null);
            this._perfSpikeContextCollector = null;
        }

        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
        }
        if (this.prewarmDrainTimer) {
            clearTimeout(this.prewarmDrainTimer);
            this.prewarmDrainTimer = null;
        }
        if (this._backgroundChapterLoadingTimer) {
            clearTimeout(this._backgroundChapterLoadingTimer);
            this._backgroundChapterLoadingTimer = null;
        }
        this._revealHold.dispose();
        this.prewarmQueue.length = 0;
        this.queuedPrewarmChapters.clear();
        this.isPrewarming = false;
        this.pendingChapterLoads.clear();
        this._chapterLoadPromises?.clear();
        this.activeSeamBoundaryId = null;
        this.seamMusicBoundaryId = null;

        // Dispose AAA spine
        this.debugOverlay?.dispose?.();
        this.debugOverlay = null;
        this.atmosphere?.dispose?.();
        this.atmosphere = null;
        this.corridorField?.dispose?.();
        if (this.steamQuench) {
            this.scene.remove(this.steamQuench.mesh);
            this.steamQuench.dispose();
            this.steamQuench = null;
        }
        if (this.orbitEarth) {
            this.scene.remove(this.orbitEarth.mesh);
            this.orbitEarth.dispose();
            this.orbitEarth = null;
        }
        if (this.whalePass) {
            this.whalePass.dispose();
            this.whalePass = null;
        }
        if (this.oceanVisitors) {
            this.oceanVisitors.dispose();
            this.oceanVisitors = null;
        }
        if (this.summitBirds) {
            this.summitBirds.dispose();
            this.summitBirds = null;
        }
        if (this.flights) {
            this.flights.dispose();
            this.flights = null;
        }
        if (this.eagle) {
            this.eagle.dispose();
            this.eagle = null;
        }
        if (this.deer) {
            this.deer.dispose();
            this.deer = null;
        }
        if (this.pondLife) {
            this.pondLife.dispose();
            this.pondLife = null;
        }
        if (this.ibex) {
            this.ibex.dispose();
            this.ibex = null;
        }
        if (this.horses) {
            this.horses.dispose();
            this.horses = null;
        }
        if (this.meadowLife) {
            this.meadowLife.dispose();
            this.meadowLife = null;
        }
        if (this.airMotes) {
            this.airMotes.dispose();
            this.airMotes = null;
        }
        if (this.spindrift) {
            this.spindrift.dispose();
            this.spindrift = null;
        }
        this.corridorField = null;
        this.thresholdDirector?.dispose?.();
        this.thresholdDirector = null;
        this.audioReactor?.dispose?.();
        this.audioReactor = null;
        this.director?.dispose?.();
        this.director = null;

        // Dispose sub-controllers
        this.environmentManager?.dispose();
        this.pathRenderer?.dispose();
        this.nodeManager?.dispose();

        // Dispose post-processing stack
        this.postProcessingStack?.dispose();

        // The world's own teardown, while this renderer can still destroy the GPU copies: its
        // plates (~35 MB of DataTextures at High) are bound in node graphs the traverse below
        // cannot reach, and left to it they waited for garbage collection on a device the next
        // mode keeps using. Their arrays are not touched (the loader keeps them for a re-entry).
        if (this.oneWorld) {
            const world = this.oneWorld;
            this.oneWorld = null;
            this.scene?.remove?.(world.group);
            try {
                world.dispose?.();
            } catch (error) {
                console.warn('[OdysseyBoardController] One World disposal failed:', error?.message || error);
            }
        }

        // Dispose scene objects
        this.scene?.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
                if (Array.isArray(obj.material)) {
                    obj.material.forEach((m) => m.dispose());
                } else {
                    obj.material.dispose();
                }
            }
        });

        // The textures Odyssey modules keep for the process: freed here, or every visit kept
        // another GPU copy of each, and the dead renderer with them (odyssey-resident-textures.js).
        releaseOdysseyTextures();

        // Dispose renderer, then let go of it: on the shared warm device three keeps every
        // renderer reachable from device.lost (webgpu-device-warm.js releaseDisposedRenderer).
        const { renderer } = this;
        Promise.resolve(renderer?.dispose()).catch((error) => {
            console.warn('[OdysseyBoardController] Renderer disposal failed:', error);
        }).finally(() => releaseDisposedRenderer(renderer));
        this.composer?.dispose?.();

        // Remove canvas
        if (this.renderer?.domElement?.parentNode) {
            this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
        }

        console.log('[OdysseyBoard] Disposed');
    }
}

export default OdysseyBoardController;
