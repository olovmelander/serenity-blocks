import * as THREE from 'three/webgpu';
import { ODYSSEY_PATH_DATA } from './path-data.js';
import { createOdysseyPathCurve } from './odyssey-path-stretch.js';
import { setSpaceStretchRate } from './transitions/odyssey-space-stretch.js';

export const ODYSSEY_PATH_CURVE_TYPE = 'catmullrom';
export const ODYSSEY_PATH_TENSION = 0.3;
export const ODYSSEY_SURFACE_BREAKOUT_Y_OFFSET = 10;

let cachedCurve = null;
let activeControlPoints = ODYSSEY_PATH_DATA.controlPoints.map((point) => ({ ...point }));
let activeChapterPositions = [...(ODYSSEY_PATH_DATA.chapterPositions || [])];
// Wave-0 E: getActiveOdysseyChapterPositions() sits on the per-frame hot path (called via
// default args ~5×/frame in Ch3, 2× in Ch4, 1× in Ch5), and used to clone a fresh array on
// every call → steady 60 fps GC pressure. The positions only change when the path layout is
// re-authored, so cache a FROZEN copy and hand out that shared reference. Callers read it
// read-only (verified — none sort/push/mutate it); the freeze turns any accidental mutation
// into a throw instead of silently corrupting the source. Rebuilt only in set/reset below.
let frozenChapterPositions = Object.freeze(activeChapterPositions.slice());

function cloneControlPoints(controlPoints = []) {
    return controlPoints.map((point) => ({
        x: Number(point.x),
        y: Number(point.y),
        z: Number(point.z),
    }));
}

export function setOdysseyPathLayout(layout = {}) {
    const nextControlPoints = Array.isArray(layout.controlPoints) && layout.controlPoints.length >= 2
        ? cloneControlPoints(layout.controlPoints)
        : null;
    const nextChapterPositions = Array.isArray(layout.chapterPositions)
        ? layout.chapterPositions.filter((position) => Number.isFinite(position))
        : null;

    if (nextControlPoints) {
        activeControlPoints = nextControlPoints;
        cachedCurve = null;
    }

    if (nextChapterPositions && nextChapterPositions.length >= 2) {
        // The fold's stretch is placed by chapter 7's boundaries: a new curve when they move.
        const moved = nextChapterPositions.length !== activeChapterPositions.length
            || nextChapterPositions.some((position, index) => position !== activeChapterPositions[index]);
        activeChapterPositions = [...nextChapterPositions];
        frozenChapterPositions = Object.freeze(activeChapterPositions.slice());
        if (moved) cachedCurve = null;
    }
}

export function resetOdysseyPathLayout() {
    activeControlPoints = cloneControlPoints(ODYSSEY_PATH_DATA.controlPoints || []);
    activeChapterPositions = [...(ODYSSEY_PATH_DATA.chapterPositions || [])];
    frozenChapterPositions = Object.freeze(activeChapterPositions.slice());
    cachedCurve = null;
}

export function getActiveOdysseyPathData() {
    return {
        ...ODYSSEY_PATH_DATA,
        controlPoints: cloneControlPoints(activeControlPoints),
        chapterPositions: [...activeChapterPositions],
    };
}

export function getActiveOdysseyChapterPositions() {
    return frozenChapterPositions;
}

/**
 * `?odysseyFoldStretch=0`: the shorter rail through chapter 7 too; `?odysseyCityStretch=0`: the
 * shorter rail through chapter 8 too (A/B captures; odyssey-path-stretch.js).
 */
function readStretchFlag(name) {
    if (typeof window === 'undefined' || !window.location?.search) return true;
    const value = new URLSearchParams(window.location.search).get(name)?.toLowerCase();
    return !(value === '0' || value === 'false' || value === 'off');
}

/**
 * `?odysseySpaceStretch=<k>`: chapter 6's longer rail at rate k (odyssey-space-stretch.js; each
 * gap between orbs 35 and 48 is k times today's mean gap); `=0` (or 1, off, false) lays today's
 * rail. Read once, when this module loads, so the curve and every reader of the schedule (the
 * drift, the wheel, the look-ahead) agree on it.
 */
function readSpaceStretchFlag() {
    if (typeof window === 'undefined' || !window.location?.search) return;
    const value = new URLSearchParams(window.location.search).get('odysseySpaceStretch')?.toLowerCase();
    if (value === undefined || value === null || value === '') return;
    if (value === 'off' || value === 'false') {
        setSpaceStretchRate(1);
        return;
    }
    const rate = Number.parseFloat(value);
    if (Number.isFinite(rate)) setSpaceStretchRate(Math.max(1, rate));
}
readSpaceStretchFlag();

export function buildOdysseyPathCurve(pathData = ODYSSEY_PATH_DATA) {
    const sourcePoints = pathData === ODYSSEY_PATH_DATA
        ? activeControlPoints
        : pathData.controlPoints;
    const points = sourcePoints.map(
        (point) => new THREE.Vector3(point.x, point.y, point.z),
    );
    // Chapter 6 (space), chapter 7's middle (the fold) and chapter 8 after its seam (the city) are
    // longer in the world than their share of progress (odyssey-path-stretch.js): chapter 6's
    // re-paced rail moves everything after it by one offset; elsewhere the curve is today's.
    const chapterPositions = pathData === ODYSSEY_PATH_DATA
        ? activeChapterPositions
        : pathData.chapterPositions;
    return createOdysseyPathCurve(
        points,
        ODYSSEY_PATH_CURVE_TYPE,
        ODYSSEY_PATH_TENSION,
        chapterPositions,
        { fold: readStretchFlag('odysseyFoldStretch'), city: readStretchFlag('odysseyCityStretch') },
    );
}

export function getOdysseyPathCurve(pathData = ODYSSEY_PATH_DATA) {
    if (pathData !== ODYSSEY_PATH_DATA) {
        return buildOdysseyPathCurve(pathData);
    }

    if (!cachedCurve) {
        cachedCurve = buildOdysseyPathCurve(getActiveOdysseyPathData());
    }

    return cachedCurve;
}

export function getOdysseyPathPointAt(position) {
    const curve = getOdysseyPathCurve();
    const t = THREE.MathUtils.clamp(position ?? 0, 0, 1);
    return curve.getPointAt(t);
}

/**
 * Where the ribbon cuts the water. Resolve once when seating the world.
 * The slope moves the cut sideways as a wave lifts the point of contact.
 * @param {number} seaLevel
 */
export function getOdysseySeaCrossing(seaLevel) {
    let lo = activeChapterPositions[1];
    let hi = activeChapterPositions[2];
    const point = getOdysseyPathPointAt;
    if (!(point(lo).y < seaLevel && point(hi).y > seaLevel)) return null;
    for (let i = 0; i < 16; i += 1) {
        const mid = (lo + hi) / 2;
        if (point(mid).y < seaLevel) lo = mid;
        else hi = mid;
    }
    const p = (lo + hi) / 2;
    const axis = point(p + 0.0005).sub(point(p - 0.0005));
    if (axis.y < 1e-5) return null;
    return { point: point(p), slope: axis.divideScalar(axis.y) };
}

/**
 * TODAY'S RAIL ITSELF (2026-12-07): the journey's curve without any longer rail, not even chapter
 * 6's re-pacing (odyssey-path-stretch.js `rawCurve`). Chapter 6's far scene is authored on it and
 * carried with the eye (resolveRailCarry).
 * @returns {THREE.CatmullRomCurve3}
 */
export function getOdysseyRawPathCurve() {
    const curve = getOdysseyPathCurve();
    return curve.rawCurve ?? curve.baseCurve ?? curve;
}

/**
 * A point on today's rail itself (getOdysseyRawPathCurve).
 * @param {number} position progress 0..1
 * @returns {THREE.Vector3}
 */
export function getOdysseyRawPathPointAt(position) {
    const t = THREE.MathUtils.clamp(position ?? 0, 0, 1);
    return getOdysseyRawPathCurve().getPointAt(t);
}

/**
 * How far the rail is from today's at `position` by chapter 6's re-pacing (odyssey-path-stretch.js
 * spaceOffsetAt): 0 before orb 35, growing through chapter 6, one fixed offset from the run-in on
 * (chapters 7 and 8 are today's moved by it). Zero when the stretch is not laid.
 * @param {number} position progress 0..1
 * @param {THREE.Vector3} [out]
 * @returns {THREE.Vector3}
 */
export function getOdysseySpaceOffsetAt(position, out = new THREE.Vector3()) {
    const curve = getOdysseyPathCurve();
    if (typeof curve.spaceOffsetAt !== 'function') return out.set(0, 0, 0);
    return curve.spaceOffsetAt(THREE.MathUtils.clamp(position ?? 0, 0, 1), out);
}

/**
 * THE FAR SCENE KEEPS PACE (2026-12-07). How far the eye is from where it would be on today's rail:
 * the camera controller carries it alongside the eye's every move (OdysseyCameraController
 * `railCarry`, published on the render camera as `userData.railCarry`), so what is placed on today's
 * rail plus this is seen exactly as today. Without one (a bare camera: the playground, tests) the
 * rail's own offset at `progress`.
 * @param {THREE.Camera|null|undefined} camera the render camera
 * @param {number|null|undefined} progress the camera's progress, for the fallback
 * @param {THREE.Vector3} [out]
 * @returns {THREE.Vector3}
 */
export function resolveRailCarry(camera, progress, out = new THREE.Vector3()) {
    const carry = camera?.userData?.railCarry;
    if (carry?.isVector3) return out.copy(carry);
    if (!Number.isFinite(progress)) return out.set(0, 0, 0);
    return getOdysseySpaceOffsetAt(progress, out);
}

/**
 * A point on TODAY'S rail itself (getOdysseyRawPathCurve): what the One World (Act II's island,
 * its forest, clouds, sea and rocks) was baked and measured against. Its rail samples span the
 * whole journey, and the longer rails inside the black hole and through the city
 * (odyssey-path-stretch.js) swing out over the island's far ground (the fold's spiral reaches z
 * -1290) where they would promote far trees to the hero tier for chapters that never show the
 * island. The forest's visibility stamp reads the same rail (odyssey-forest-visibility-stamp.js).
 * @param {number} position progress 0..1
 * @returns {THREE.Vector3}
 */
export function getOdysseyWorldRailPointAt(position) {
    return getOdysseyRawPathPointAt(position);
}

/**
 * A chapter's ends and centre, where its set piece is anchored. Read on the rail under the fold
 * and the city (the curve's `baseCurve`): the longer rails (odyssey-path-stretch.js) leave every
 * chapter boundary on it but the journey's end, which the city's carried rail moves on down the
 * boulevard; the city, its Retrosun and the camera's stage frame stay where they were authored.
 * Chapter 6's re-pacing (space's longer rail) does move the boundaries after orb 35, by its offset:
 * chapters 7 and 8 stand on today's rail moved by it. `raw` reads today's rail itself (chapter 6's
 * scene, which is carried with the eye instead: resolveRailCarry).
 * @param {number} chapterId 1-based
 * @param {{ raw?: boolean }} [options]
 */
export function getChapterPathRange(chapterId, { raw = false } = {}) {
    const startPosition = activeChapterPositions[chapterId - 1];
    if (startPosition === undefined) return null;

    const endPosition = activeChapterPositions[chapterId] ?? 1;
    const curve = getOdysseyPathCurve();
    const rail = raw ? getOdysseyRawPathCurve() : (curve.baseCurve ?? curve);
    const start = rail.getPointAt(THREE.MathUtils.clamp(startPosition, 0, 1));
    const end = rail.getPointAt(THREE.MathUtils.clamp(endPosition, 0, 1));
    const center = start.clone().add(end).multiplyScalar(0.5);

    return { start, end, center };
}
