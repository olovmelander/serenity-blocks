// @ts-check
/**
 * @fileoverview ONE HOLE ACROSS TWO CHAPTERS (2026-12-06, docs/ODYSSEY_INTO_SPACE_2026-10.md
 * section 12). The black hole is two objects: chapter 6's omen until the rail reaches the 6->7
 * seam, chapter 7's great hole from there, swapped in one frame. On the slow rail the two were
 * solved to coincide at the swap. Olov, of the arrival: "there is like a pop from one shape to the
 * final shape". Measured in the real game: a move from orb 43 to orb 47 takes the rail past the
 * seam in one frame, and chapter 7's hole, always whole and at its own place and size, replaced
 * an omen still catching fire: the front of the fire from 7.4 to 14.2 radii, the hole 18 % larger
 * and 7 % of the frame's height away, between two frames.
 *
 * What is shown of the hole is now ONE record that both chapters read and write:
 *
 *   - HOW FAR IT HAS ARRIVED (the three beats of greatHoleArrivalAt). Chapter 6 follows them in
 *     time and shows them here; chapter 7's lens draws the same ones. The fire goes on running
 *     outward on whichever of the two is drawn.
 *   - WHERE IT STOOD AND HOW LARGE. The chapter that draws the hole writes its shadow's place and
 *     radius. A chapter that takes the hole over, or whose hole a move to an orb has just thrown
 *     across the sky, starts from there and glides to its own place over the eye's own glide.
 *
 * A record is good for the frame it was written on and the next: when nobody has shown the hole
 * since, there is nothing to continue from, and the hole is whole at its own place.
 *
 * Pure and three-free. The record is one per page, as the hole is (the lens's LIFE is too).
 */

export const GREAT_HOLE_HANDOVER = Object.freeze({
    /** Seconds the hole takes from where it was shown to the place of the chapter that draws it
     * now: the eye's own glide to the orb where the board says how long that is
     * (`camera.userData.glideSeconds`, OdysseyBoardController ODYSSEY_ORB_GLIDE), kept within
     * these, and `glideSeconds` where it does not (a swap on the slow rail). The hole must be
     * there when the eye is: a hole still creeping once the view has come to rest reads as drift. */
    glideSeconds: 1.4,
    glideLeast: 0.6,
    glideMost: 2.4,
    /** Seconds a record stays good: the frame it was written on and the next (the environment
     * manager's longest frame is 0.05 s). */
    freshSeconds: 0.06,
});

/** The hole whole: every beat of its arrival out. */
export const GREAT_HOLE_WHOLE = Object.freeze({ dark: 1, found: 1, fire: 1 });

/**
 * THE OMEN BENDS THE SKY (2026-10-19). The black hole used to be painted on an unbent sky until
 * the 6->7 seam switched chapter 7's lens on. Chapter 6's omen publishes a lens target from its
 * place on the rail (lensWorldPos, read by the board): the stars and the Milky Way are pulled round
 * it more as it nears — strength from `from` to `to` across the chapter's progress to the lock —
 * over a shorter `reach` than chapter 7's, so the orbs in the middle of the frame are left alone.
 * Chapter 7's hole carries that lens on from the swap while its own rises past it across the seam
 * (black-hole-transcendence.js, greatHoleLensCarry): one hole, one bend of the sky.
 */
export const OMEN_LENS = Object.freeze({
    from: 0.15,
    to: 0.45,
    reach: 0.6,
});

const record = {
    dark: 1,
    found: 1,
    fire: 1,
    beatsAt: Number.NaN,
    settled: false,
    x: 0,
    y: 0,
    z: 0,
    radius: 0,
    by: 0,
    placeAt: Number.NaN,
};

const isFresh = (at, time) => Number.isFinite(at) && Number.isFinite(time)
    && time >= at && time - at <= GREAT_HOLE_HANDOVER.freshSeconds;

/** Smootherstep: the ease of the eye's glide to an orb (OdysseyCameraController updateAnimation). */
const smoother01 = (x) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * t * ((t * ((t * 6) - 15)) + 10);
};

/** Forget everything shown (tests; a page has one hole and never needs to). */
export function resetGreatHoleHandover() {
    record.dark = 1;
    record.found = 1;
    record.fire = 1;
    record.beatsAt = Number.NaN;
    record.settled = false;
    record.by = 0;
    record.placeAt = Number.NaN;
}

/**
 * Chapter 6 shows how far the hole's arrival has come this frame.
 * @param {{ dark: number, found: number, fire: number }} beats
 * @param {number} time the environment manager's clock (seconds)
 * @param {boolean} [settled] the beats were shown at their targets, with nothing playing out
 */
export function showGreatHoleBeats(beats, time, settled = false) {
    record.dark = beats.dark;
    record.found = beats.found;
    record.fire = beats.fire;
    record.beatsAt = time;
    record.settled = settled === true;
}

/**
 * How far the hole's arrival has come, for a chapter that draws the hole without following the
 * beats itself: what chapter 6 showed on this frame or the last, else the hole whole.
 * @param {number} time
 * @returns {{ dark: number, found: number, fire: number }}
 */
export function greatHoleBeatsShown(time) {
    return isFresh(record.beatsAt, time) ? record : GREAT_HOLE_WHOLE;
}

/** Whether chapter 6, the last time it showed the hole (this frame or the last), showed it settled. */
export function greatHoleShownSettled(time) {
    return record.settled && isFresh(record.beatsAt, time);
}

/**
 * The chapter drawing the hole writes where its shadow stands and its radius (world units, at its
 * full size: the share of it that has opened in the dark is the arrival's, not the place's).
 * @param {number} by the chapter (6 or 7)
 * @param {{ x: number, y: number, z: number }} at world position
 * @param {number} radius
 * @param {number} time
 */
export function showGreatHolePlace(by, at, radius, time) {
    record.x = at.x;
    record.y = at.y;
    record.z = at.z;
    record.radius = radius;
    record.by = by;
    record.placeAt = time;
}

/**
 * Where the hole was shown on this frame or the last, or null when nobody showed it.
 * @param {number} time
 * @returns {?{ x: number, y: number, z: number, radius: number, by: number }}
 */
export function greatHolePlaceShown(time) {
    return isFresh(record.placeAt, time) && record.radius > 0 ? record : null;
}

/**
 * What the journey's camera did since `state` looked on the last frame (the board counts the
 * rail's jumps and its settled openings: OdysseyBoardController._syncRailCamera). A chapter is
 * only updated while it is drawn, so one that has just come into view has not been looking: what
 * it remembers is old, and it reads no move from it (chapter 6, which was looking, says whether
 * the hole is shown settled: greatHoleShownSettled).
 * @param {object} state the environment's userData
 * @param {?{ userData?: any }} camera
 * @param {number} time the environment manager's clock (seconds)
 * @returns {{ live: boolean, settles: boolean, moved: boolean }} `live`: a journey's camera;
 *   `settles`: show the hole settled now (no journey, a place opened settled, a capture asking, a
 *   jump that is not a player's move); `moved`: a player's move to an orb, which the eye glides to
 */
export function readGreatHoleMove(state, camera, time) {
    const seen = camera?.userData;
    const live = Boolean(seen) && Number.isFinite(seen.teleportCount);
    const looking = isFresh(state.holeLookedAt, time);
    const jumped = live && looking && seen.teleportCount !== state.holeJumps;
    const opened = live && looking && seen.settleCount !== state.holeOpenings;
    if (live) {
        state.holeJumps = seen.teleportCount;
        state.holeOpenings = seen.settleCount;
        state.holeLookedAt = time;
    }
    // (`settleDeepSpace` is chapter 6's to clear: it is only read here.)
    const settles = !live || opened || seen.settleDeepSpace === true || (jumped && !seen.inCloseUp);
    return { live, settles, moved: Boolean(jumped) && !settles };
}

/**
 * A glide: how far from its own place the hole still is (world units; `grow` the natural log of
 * its size against its own), the seconds it has run and the seconds it takes.
 * @returns {{ x: number, y: number, z: number, grow: number, t: number, seconds: number }}
 */
export function createGreatHoleGlide() {
    return {
        x: 0, y: 0, z: 0, grow: 0, t: GREAT_HOLE_HANDOVER.glideSeconds, seconds: GREAT_HOLE_HANDOVER.glideSeconds,
    };
}

/**
 * The seconds a glide starting now takes: the eye's own glide where the board gives it.
 * @param {?{ userData?: any }} camera
 * @returns {number}
 */
export function greatHoleGlideSeconds(camera) {
    const H = GREAT_HOLE_HANDOVER;
    const eye = camera?.userData?.glideSeconds;
    return Number.isFinite(eye) && eye > 0 ? Math.min(H.glideMost, Math.max(H.glideLeast, eye)) : H.glideSeconds;
}

/**
 * Start a glide from where the hole was shown to where the chapter drawing it now has it. The
 * hole goes there in a straight line through the world, and its size from one to the other
 * evenly (by ratio). It used to ride there along the rail, by a progress that lagged the rail's
 * (2026-12-06, a day): on a move over several orbs the rail's bends swung it across the sky, from
 * 8.9 degrees to 11.2 and down to 4.5 on the move from orb 48 to orb 44.
 * @param {{ x: number, y: number, z: number, grow: number, t: number, seconds: number }} glide
 * @param {{ x: number, y: number, z: number, radius: number }} from where it was shown
 * @param {{ x: number, y: number, z: number, radius: number }} to its own place this frame
 * @param {number} [seconds] how long it takes (greatHoleGlideSeconds)
 */
export function startGreatHoleGlide(glide, from, to, seconds = GREAT_HOLE_HANDOVER.glideSeconds) {
    glide.x = from.x - to.x;
    glide.y = from.y - to.y;
    glide.z = from.z - to.z;
    glide.grow = from.radius > 0 && to.radius > 0 ? Math.log(from.radius / to.radius) : 0;
    glide.t = 0;
    glide.seconds = Number.isFinite(seconds) && seconds > 0 ? seconds : GREAT_HOLE_HANDOVER.glideSeconds;
}

/** A glide that is over: the hole stands at its own place. */
export function endGreatHoleGlide(glide) {
    glide.t = glide.seconds;
}

/** `seconds` more of a glide. */
export function advanceGreatHoleGlide(glide, seconds) {
    const dt = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    glide.t = Math.min(glide.seconds, glide.t + dt);
}

/**
 * The share of the glide still to go: 1 the frame it starts (the hole where it was shown), 0 once
 * it is over (exactly), eased at both ends as the eye's glide is.
 */
export function greatHoleGlideLeft(glide) {
    return glide.t >= glide.seconds ? 0 : 1 - smoother01(glide.t / glide.seconds);
}
