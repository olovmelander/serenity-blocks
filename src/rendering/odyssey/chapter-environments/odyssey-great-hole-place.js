/**
 * THE HOLE HANGS IN ONE PLACE (2026-12-07; the owner chose it over the path-locked hole after a
 * trial the same day: "I like this hanging"). `?odysseyHoleHangs=0` shows the path-locked hole.
 *
 * Olov: "the black hole still moves around a bit and not feel as stable as the galaxy and the gas
 * giant." The galaxy is a fixed direction of the sky (GALAXY_SKY_SEAT) and the giant one point in
 * the world (PLANET_WORLD_SEAT); the black hole rides the rail instead: chapter 6's omen in the
 * spine's frame at the eye's progress (resolveOmenPathPlace, owner 2026-10-22: "i want it to be
 * locked at the journey path we are moving on"), chapter 7's great hole on the camera's aim
 * (GREAT_HOLE_LOCK, RAIL_END_AIM: the rail runs into its middle). The rail's end is a near point,
 * and as the rail bends and the eye closes on it, its direction swings ~13 deg across the sky
 * between orb 40 and the mouth (10 deg on the 37 -> 38 trip alone, 3-4 deg on each trip from 44 to
 * 48), and the hole swings with it while the giant slides ~1 deg a trip by parallax and the galaxy
 * not at all.
 *
 * Here the hole hangs at ONE world point (GREAT_HOLE_WORLD_SEAT) from the moment it shows to orb
 * 48, where the run-in begins (CH7_APPROACH): the place the camera lock gives it on the rail's own
 * view there, so the dive starts exactly as it always has. Across the run-in it eases onto the
 * lock (greatHoleRelease), and from the mouth on it is the lock, as before. What it costs: the
 * rail's end no longer sits in its middle all chapter. It closes on the middle as the eye nears
 * the hole (at the shadow's rim by orb 44, in the middle from orb 46 to 48).
 *
 * Only the hole's DIRECTION hangs: its distance from the eye, and so its size on screen, is what
 * each chapter gave it before. Chapter 6 keeps the omen's distance (the path's), chapter 7 the
 * lock's depth and the fall's growth.
 *
 * CHAPTER 6 IS LONGER IN SPACE (2026-12-07, odyssey-space-stretch.js). The place is solved on
 * today's rail (the raw rail under the re-paced one), and the far scene keeps pace with the eye:
 * the hole is drawn `carry` from it (path-utils resolveRailCarry, the eye's offset from where it
 * would stand on today's rail), so from every eye it is where it was. From the run-in on the
 * carry is the rail's whole offset, and the dive is today's, moved.
 */
import * as THREE from 'three/webgpu';
import { getOdysseyRawPathCurve } from '../path-utils.js';
import { CH7_APPROACH } from '../transitions/odyssey-black-hole-fall.js';
import { GREAT_HOLE_LOCK } from './odyssey-great-hole-lock.js';

/**
 * Where the hole hangs: a point in the spine's frame (tangent, up, right; resolveSpineFramePoint's
 * form) at the run-in's start (chapter 7's start less CH7_APPROACH.runIn). Solved from the camera
 * lock on the real game's settled rail camera there (the aim camera, no breathing; the same at
 * 1000x1040, 1600x900 and 1280x1024), so the hand-over to the lock at the run-in starts where the
 * lock already is. tests/unit/odyssey-hole-hangs.test.js pins that on the BEYOND act's camera.
 */
export const GREAT_HOLE_WORLD_SEAT = Object.freeze({ along: 852.1, up: -103.2, right: 23.0 });

const WORLD_UP = Object.freeze(new THREE.Vector3(0, 1, 0));

/** Does the hole hang? Yes, unless `?odysseyHoleHangs=0` asks for the path-locked hole. Read once. */
let hangsFlag = null;
export function greatHoleHangs() {
    if (hangsFlag === null) {
        const search = typeof window !== 'undefined' ? window.location?.search : '';
        const value = search ? new URLSearchParams(search).get('odysseyHoleHangs') : null;
        hangsFlag = !(value === '0' || value === 'false');
    }
    return hangsFlag;
}

/** For tests: hang the hole or lock it to the path, or `null` to read the URL again. */
export function setGreatHoleHangs(on) {
    hangsFlag = on === null ? null : Boolean(on);
}

/**
 * The run-in, where the hanging hole hands over to the camera lock: from chapter 7's start less
 * CH7_APPROACH.runIn (orb 48) to chapter 7's start (the mouth).
 * @param {number[]} chapterPositions
 * @returns {{from: number, to: number}|null}
 */
export function resolveGreatHoleHangWindow(chapterPositions) {
    const ch7Start = chapterPositions?.[6];
    if (!Number.isFinite(ch7Start)) return null;
    return { from: ch7Start - CH7_APPROACH.runIn, to: ch7Start };
}

/**
 * How far the hole has gone over to the camera lock at `progress`: 0 while it hangs, 1 from the
 * mouth on (and without a layout or a progress, where there is no place to hang it).
 * @returns {number} 0..1
 */
export function greatHoleRelease(progress, chapterPositions) {
    const run = resolveGreatHoleHangWindow(chapterPositions);
    if (!run || !Number.isFinite(progress)) return 1;
    return THREE.MathUtils.smoothstep(progress, run.from, run.to);
}

const _place = { curve: null, at: NaN, point: new THREE.Vector3() };
const _tangent = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * The world point the hole hangs at for the active layout (cached per curve and run-in start):
 * today's place (on today's rail), moved by `carry` when one is given (the eye's offset from
 * today's rail: path-utils resolveRailCarry; the far scene keeps pace with it). Chapter 6's own
 * update draws for today's camera and is moved by the carry as a whole, so it asks without one.
 * @param {number[]} chapterPositions
 * @param {THREE.Vector3} out
 * @param {?THREE.Vector3} [carry]
 * @returns {THREE.Vector3|null} `out`, or null without a layout
 */
export function resolveGreatHolePlace(chapterPositions, out, carry = null) {
    const place = resolveGreatHolePlaceOn(getOdysseyRawPathCurve(), chapterPositions, out);
    if (place && carry) place.add(carry);
    return place;
}

/**
 * The same on a given rail: the camera aims on today's rail under its own curve
 * (OdysseyCameraController.js, CHAPTER_6_HERO_AIM), which in the game is the active one.
 * @param {{getPointAt: Function, getTangentAt: Function}} curve
 * @param {number[]} chapterPositions
 * @param {THREE.Vector3} out
 * @returns {THREE.Vector3|null} `out`, or null without a layout or a curve
 */
export function resolveGreatHolePlaceOn(curve, chapterPositions, out) {
    const run = resolveGreatHoleHangWindow(chapterPositions);
    if (!run || !curve?.getPointAt || !curve.getTangentAt) return null;
    if (_place.curve !== curve || _place.at !== run.from) {
        const at = THREE.MathUtils.clamp(run.from, 0, 1);
        curve.getPointAt(at, _place.point);
        curve.getTangentAt(at, _tangent).normalize();
        _right.crossVectors(_tangent, WORLD_UP);
        if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
        _right.normalize();
        _up.crossVectors(_right, _tangent).normalize();
        _place.point.addScaledVector(_tangent, GREAT_HOLE_WORLD_SEAT.along)
            .addScaledVector(_up, GREAT_HOLE_WORLD_SEAT.up)
            .addScaledVector(_right, GREAT_HOLE_WORLD_SEAT.right);
        _place.curve = curve;
        _place.at = run.from;
    }
    return out.copy(_place.point);
}

// The lock's offset in a camera's own frame (x right, y up, -z ahead), as a direction, and the turn
// that takes it onto the view axis.
const LOCK_IN_VIEW = new THREE.Vector3(
    GREAT_HOLE_LOCK.rightBias,
    GREAT_HOLE_LOCK.upBias,
    -GREAT_HOLE_LOCK.lockDepth,
).normalize();
const LOCK_TO_AXIS = new THREE.Quaternion().setFromUnitVectors(LOCK_IN_VIEW, new THREE.Vector3(0, 0, -1));
const _hangMatrix = new THREE.Matrix4();
// The view axis in the frame of a camera that looks straight at the place: the lock's offset
// mirrored through the axis (LOCK_TO_AXIS applied to -z).
const AXIS_FROM_PLACE = new THREE.Vector3(0, 0, -1).applyQuaternion(LOCK_TO_AXIS);
const _aimX = new THREE.Vector3();
const _aimY = new THREE.Vector3();
const _aimZ = new THREE.Vector3();

/**
 * THE AIM THAT HOLDS THE HOLE STILL: the view axis of the camera at `eye`, level on `up`, whose
 * lock (resolveGreatHoleLockPosition) lies on the line to `place`. It is the hanging seat's own
 * axis (resolveGreatHoleHangingSeat), so a camera aimed along it IS that seat, and the hole stands
 * on the lock's spot of its frame from every eye.
 * @param {THREE.Vector3} eye
 * @param {THREE.Vector3} place resolveGreatHolePlace
 * @param {THREE.Vector3} up the camera's up
 * @param {THREE.Vector3} out unit direction, written
 * @returns {THREE.Vector3|null} `out`, or null where the eye is at the place or looks along `up`
 */
export function resolveGreatHoleAimDirection(eye, place, up, out) {
    // A camera's lookAt frame: z back from the target, x to the right, y up.
    _aimZ.copy(eye).sub(place);
    if (_aimZ.lengthSq() < 1e-6) return null;
    _aimZ.normalize();
    _aimX.crossVectors(up ?? WORLD_UP, _aimZ);
    if (_aimX.lengthSq() < 1e-8) return null;
    _aimX.normalize();
    _aimY.crossVectors(_aimZ, _aimX);
    return out.set(0, 0, 0)
        .addScaledVector(_aimX, AXIS_FROM_PLACE.x)
        .addScaledVector(_aimY, AXIS_FROM_PLACE.y)
        .addScaledVector(_aimZ, AXIS_FROM_PLACE.z)
        .normalize();
}

/**
 * The camera the hole is seated on while it hangs at `place`: at `seat`'s eye, level on `up`, and
 * turned so that the lock (resolveGreatHoleLockPosition) lies on the line from the eye to `place`;
 * slerped onto `seat` itself by `release`. So everything already seated on a camera (the omen's
 * lock, the great hole's pose, its disk facing the eye) is seated on the hanging place.
 *
 * LEVEL ON THE RENDER CAMERA'S UP, NEVER THE SEAT'S (2026-12-07, the owner: "a short twist of the
 * black hole at one point of time"). The seats the chapters hand in are not all one camera: chapter
 * 7's close-up and fall seats (black-hole-transcendence.js) are set by their quaternion alone and keep
 * a default up, and the board's close-up weight eases toward 0 without ever reaching it, so after any
 * orb's close-up chapter 7 seated the hole on its close-up camera for good. Levelled on that seat's
 * up, the disk turned 4.1 deg in one frame at the 6->7 swap, the hole's place unmoved. The render
 * camera's up (the rail's, which both chapters see) is one vector on both sides of every swap.
 * @param {THREE.Camera} seat the camera the hole is otherwise seated on (resolveHeroSeatCamera)
 * @param {THREE.Vector3|null} place resolveGreatHolePlace, or null for `seat` itself
 * @param {number} release 0 = hangs, 1 = `seat`
 * @param {THREE.Camera} out scratch camera written and returned
 * @param {THREE.Vector3} [up] the render camera's up; world up without one
 * @returns {THREE.Camera}
 */
export function resolveGreatHoleHangingSeat(seat, place, release, out, up = WORLD_UP) {
    if (!place || !seat?.position || !(release < 1)) return seat;
    if (place.distanceToSquared(seat.position) < 1e-6) return seat;
    out.up.copy(up ?? WORLD_UP);
    // A camera's lookAt (-z toward the target), then the lock's own offset turned onto that line.
    _hangMatrix.lookAt(seat.position, place, out.up);
    out.quaternion.setFromRotationMatrix(_hangMatrix).multiply(LOCK_TO_AXIS);
    if (release > 0) out.quaternion.slerp(seat.quaternion, release);
    out.position.copy(seat.position);
    out.updateMatrixWorld(true);
    return out;
}
