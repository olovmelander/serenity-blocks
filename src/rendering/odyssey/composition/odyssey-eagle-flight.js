/**
 * THE MASSIF'S EAGLE — how it flies (three-free; tests and the board ask it directly).
 *
 * A golden eagle working the thermal that rises off the hero massif's south flank, beside the
 * chapter-4 rail where the meadows end and the wall begins: it circles in the thermal while the
 * thermal itself wanders slowly round a wider loop and climbs, leans into every turn, rides the
 * air on a shallow V with its primaries splayed, and a few times a round puts in a short bout of
 * deep, slow wingbeats. Everything is closed form in the board clock (the clock is only ever
 * multiplied by constants — the closed-form phase trap), so a seek shows the same bird in the
 * same place with the same wings.
 *
 * PORTED from the Himalayan Peak theme (`himalayan-peak-eagle-flight.js`, which Odyssey may not
 * import): the joint posing is that module's, unchanged, so the Blender-built model
 * (`assets/chapter-04/eagle.glb`, 26 bones) moves exactly as it was tuned to. What differs is
 * WHERE: the theme's thermal hangs at a bearing from a fixed eye; Odyssey's is a world place
 * (`ODYSSEY_EAGLE.thermal`), sited against the real rail and terrain (odyssey-eagle.test.js).
 *
 * The bird's frame: x to its left, y up, z forward (the model's). Joint angles are radians,
 * applied in the order z, y, x about the bone's own axes (three's Euler order 'ZYX').
 *
 * THE BEAT (2026-11-03): the shapes the joints follow through a beat (the arm's height, the
 * hand's fold on the upstroke, the downstroke's push) were piecewise cosines and half-sines, with
 * a corner in each at the bottom of the stroke (the fingers' and the hand's twist jumped in
 * speed there: 4.5x the acceleration at 240 Hz than at 60), and the downstroke took 55 % of the
 * beat. They are now keyframed in Blender with the other birds' beats (scripts/blender/odyssey/
 * odyssey_birds.py, EAGLE_BEAT -> odyssey-bird-beats.js) and evaluated as a smooth series: a
 * downstroke of 44 % of the beat, the fold easing in after the bottom and out before the top. A
 * bout now starts and ends at mid-upstroke (where the beat's pose meets the glide's) and eases in
 * and out over C2 ramps, instead of starting at the top of a stroke from a glide.
 */
import { ODYSSEY_BIRD_BEATS } from './odyssey-bird-beats.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/**
 * The thermal and the flight:
 *   thermal   centre (world), the turn radius, and the slow loop the thermal makes over a round
 *             (x/z wander, height swing, the tilt of each turn) — world units
 *   round     seconds one round takes; `turns` circles of the thermal fit in it
 *   span      wingspan as drawn (world units): five times life, as a long lens shows it
 *   window    [fade in from, fully in by, fade out from, gone by] in JOURNEY progress
 *
 * THE WINDOW (2026-11-20, with the thermal's new place). It comes in with the shore itself (the
 * breach, where the whole island appears: from there it is a speck turning at the massif's foot,
 * 580 u off, that the journey walks up to) and goes between L28 and L29: the rail camera loses
 * the thermal at p 0.340, as it starts up the wall over it, L27's close-up (p 0.3942) still looks
 * down on it, and L28's (p 0.3996) and every seat after have none of it in frame. A window never
 * ends where a parked orb or the travelling camera still sees the bird (it once faded over p
 * 0.386-0.404 with the thermal in the middle of L28's picture): odyssey-bird-staging.test.js and
 * odyssey-act2-fade-out-of-view.test.js hold both views.
 */
export const ODYSSEY_EAGLE = Object.freeze({
    // THE THERMAL (2026-11-20). It stood at (-96, 612, -616), sited for the travelling rail
    // camera: from the orbs' close-ups (the eye 10 u south of its orb, looking due north and 12
    // degrees down) it was 20-50 degrees over the top of the frame at every seat it was drawn
    // for, so a parked player never saw the island's biggest bird. It now turns low over the foot
    // of the wall, just west of where the rail starts up it (the rail is a hundred units overhead
    // there) and under the skein's line: sited against the close-ups, clear of the ground by 33 u
    // (the tree crowns by 5: it hunts the forest's edge), of the rail by 46 and of every seat's
    // eye by 57. Every seat from L16 to L25 has it in frame the whole time, left of the middle
    // (28 px across from L16, 65 from L24, 92 from L25), and the wall's first two look down on
    // it nine tenths of the time (about 120 px). tests/unit/odyssey-bird-staging.test.js.
    thermal: Object.freeze({
        x: -254,
        y: 392,
        z: -548,
        radius: 25,
        wanderX: 7,
        wanderZ: 8,
        swing: 2.5,
        tilt: 2.5,
    }),
    round: 84,
    turns: 3,
    span: 11,
    window: Object.freeze([0.132, 0.142, 0.402, 0.412]),
});
/** Wingbeats a second in a bout. */
export const EAGLE_BEAT = 1.6;
/** The bouts in a round: [start (s into the round), beats]. */
export const EAGLE_BOUTS = Object.freeze([[14.0, 4], [40.0, 3], [69.5, 5]]);
/** How much more the bird leans than a coordinated turn needs (it shows the wings' spread). */
const LEAN_GAIN = 2.8;
const LEAN_MAX = 0.78;
const G = 9.81;

/** The eagle's place at `time` (world). */
export function eaglePoint(time, out = { x: 0, y: 0, z: 0 }, cfg = ODYSSEY_EAGLE) {
    const th = cfg.thermal;
    const phi = (time / cfg.round) * TAU * cfg.turns + 0.9;
    const psi = (time / cfg.round) * TAU;
    out.x = th.x + Math.cos(phi) * th.radius + Math.sin(psi) * th.wanderX;
    out.z = th.z - Math.sin(phi) * th.radius + Math.cos(psi + 0.7) * th.wanderZ;
    out.y = th.y + Math.sin(psi + 1.2) * th.swing + Math.sin(phi + 0.3) * th.tilt;
    return out;
}

const pa = { x: 0, y: 0, z: 0 };
const pb = { x: 0, y: 0, z: 0 };
const pc = { x: 0, y: 0, z: 0 };
const H = 0.02;

/** Position, heading (unit) and lean (radians, positive with its left wing down) at `time`. */
export function eaglePath(time, out = {
    x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 1, lean: 0,
}, cfg = ODYSSEY_EAGLE) {
    eaglePoint(time - H, pa, cfg);
    eaglePoint(time, pb, cfg);
    eaglePoint(time + H, pc, cfg);
    const vx = (pc.x - pa.x) / (2 * H);
    const vy = (pc.y - pa.y) / (2 * H);
    const vz = (pc.z - pa.z) / (2 * H);
    const speed = Math.hypot(vx, vy, vz) || 1;
    out.x = pb.x;
    out.y = pb.y;
    out.z = pb.z;
    out.hx = vx / speed;
    out.hy = vy / speed;
    out.hz = vz / speed;
    const ax = (pc.x - 2 * pb.x + pa.x) / (H * H);
    const az = (pc.z - 2 * pb.z + pa.z) / (H * H);
    const flat = Math.hypot(out.hx, out.hz) || 1;
    const toLeft = (ax * out.hz - az * out.hx) / flat;
    out.lean = Math.max(-LEAN_MAX, Math.min(LEAN_MAX, Math.atan(toLeft / G) * LEAN_GAIN));
    out.speed = speed;
    return out;
}

const smooth = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
};
/** Quintic smootherstep: C2, so a bout's start and end never jump in acceleration. */
const smoother = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * t * ((t * ((t * 6) - 15)) + 10);
};
const wrap01 = (x) => x - Math.floor(x);

/**
 * A bout's shape, in beats: it starts at `start` of a beat (mid-upstroke), its weight rising over
 * `rise`; after the last downstroke it eases out over `fall`, ending `tail` past the count.
 */
export const EAGLE_BOUT_SHAPE = Object.freeze({
    start: 0.70, rise: 0.30, fall: 0.42, tail: 0.12,
});

/** The bout of wingbeats under way at `time`: amount (0..1) and the beat's phase (0 the top). */
export function eagleBout(time, out = { amount: 0, phase: 0 }, cfg = ODYSSEY_EAGLE) {
    const local = wrap01(time / cfg.round) * cfg.round;
    const shape = EAGLE_BOUT_SHAPE;
    out.amount = 0;
    out.phase = shape.start;
    for (let i = 0; i < EAGLE_BOUTS.length; i++) {
        const [start, beats] = EAGLE_BOUTS[i];
        const into = (local - start) * EAGLE_BEAT; // beats into the bout
        const end = beats + shape.tail;
        if (into < 0 || into > end) continue;
        out.amount = smoother(0, shape.rise, into) * (1 - smoother(end - shape.fall, end, into));
        out.phase = wrap01(shape.start + into);
        break;
    }
    return out;
}

const BEAT = ODYSSEY_BIRD_BEATS.eagle.cycle;
/** A keyframed beat shape (odyssey-bird-beats.js) at `phase` (beats). */
function series(coef, phase) {
    const phi = phase * TAU;
    let v = coef[0];
    for (let k = 1; (2 * k) < coef.length; k++) {
        v += (coef[(2 * k) - 1] * Math.cos(k * phi)) + (coef[2 * k] * Math.sin(k * phi));
    }
    return v;
}
/** The arm's height through a beat: 1 at the top, -1 at the bottom (44 % of the beat down). */
const beatHeight = (phase) => series(BEAT.height, phase);
/** The hand swept back on the upstroke (0 through the downstroke). */
const beatFold = (phase) => series(BEAT.fold, phase);
/** The downstroke's drive (0 through the upstroke). */
const beatPush = (phase) => series(BEAT.push, phase);
const teeter = (t) => 2.0 * Math.sin(1.13 * t + 0.4) + 1.2 * Math.sin(2.07 * t + 1.9) + 0.6 * Math.sin(3.31 * t + 0.7);

export const EAGLE_FINGERS = 7;
const SIDES = [['L', 1], ['R', -1]];
const FINGER_BONES = SIDES.map(([sfx]) => Array.from({ length: EAGLE_FINGERS }, (_, j) => `f${j}${sfx}`));
/** Every joint the pose sets, in the model's skeleton. */
export const EAGLE_BONES = Object.freeze([
    'root', 'neck', 'head', 'tail', 'tailL', 'tailR',
    ...SIDES.flatMap(([sfx], s) => [`arm${sfx}`, `fore${sfx}`, `hand${sfx}`, ...FINGER_BONES[s]]),
]);

/** A pose: every joint's [x, y, z] (radians), the body's frame and its heave. */
export function createEaglePose() {
    const joints = {};
    EAGLE_BONES.forEach((name) => { joints[name] = [0, 0, 0]; });
    return {
        joints,
        path: {
            x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 1, lean: 0, speed: 0,
        },
        bout: { amount: 0, phase: 0 },
        left: [1, 0, 0],
        up: [0, 1, 0],
        forward: [0, 0, 1],
        heave: 0,
        roll: 0,
    };
}

const setJoint = (joints, name, x, y, z) => {
    const j = joints[name];
    j[0] = x * DEG;
    j[1] = y * DEG;
    j[2] = z * DEG;
};

/**
 * The whole bird at `time`.
 * @param {number} time board clock (s)
 * @param {object} [air]
 * @param {number} [air.wind] 0..1 how hard the air works the bird (the act's wind)
 * @param {boolean} [air.reduced] reduced motion: it glides, and the air hardly moves it
 * @param {object} [pose] createEaglePose() to write into
 * @param {object} [cfg] ODYSSEY_EAGLE override
 */
export function eagleFlight(time, { wind = 0.3, reduced = false } = {}, pose = createEaglePose(), cfg = ODYSSEY_EAGLE) {
    const path = eaglePath(time, pose.path, cfg);
    const bout = eagleBout(time, pose.bout, cfg);
    if (reduced) bout.amount = 0;
    const flap = bout.amount;
    const glide = 1 - flap;
    const w = Math.max(0, Math.min(1, wind));
    const calm = reduced ? 0.3 : 1;

    const sway = teeter(time) * (0.45 + 0.9 * w) * glide * calm;
    const answer = -teeter(time - 0.3) * (0.45 + 0.9 * w) * glide * calm * 0.9;
    pose.roll = -path.lean + sway * DEG;

    // The body's frame: heading, then the roll about it (built from world up: never a flip).
    const { hx, hy, hz } = path;
    const flat = Math.hypot(hx, hz) || 1;
    const lx = hz / flat;
    const lz = -hx / flat;
    const ux = hy * lz;
    const uy = hz * lx - hx * lz;
    const uz = -hy * lx;
    const c = Math.cos(pose.roll);
    const s = Math.sin(pose.roll);
    pose.left[0] = lx * c + ux * s;
    pose.left[1] = uy * s;
    pose.left[2] = lz * c + uz * s;
    pose.up[0] = -lx * s + ux * c;
    pose.up[1] = uy * c;
    pose.up[2] = -lz * s + uz * c;
    pose.forward[0] = hx;
    pose.forward[1] = hy;
    pose.forward[2] = hz;

    const p = bout.phase;
    const height = beatHeight(p);
    const tip = beatHeight(p - 0.07);
    const fold = beatFold(p);
    const push = beatPush(p);
    pose.heave = -0.05 * beatHeight(p - 0.12) * flap;

    const tuck = (0.12 + 0.55 * w) * calm + (reduced ? 0.12 : 0);
    const breathe = Math.sin(time * 0.23 + 0.6) * 2 * calm;
    const load = 0.6 + 0.4 * Math.min(1, Math.abs(path.lean) / 0.35);
    const turn = Math.max(-1, Math.min(1, path.lean / 0.3));

    const mix = (a, b) => a * glide + b * flap;
    const { joints } = pose;
    for (let side = 0; side < 2; side++) {
        const [sfx, sign] = SIDES[side];
        const lift = sign * answer;
        const armSweep = mix(-3 + tuck * 14 + breathe, -5 * push + 16 * fold);
        const armBeat = mix(7 + lift, 6 + 38 * height);
        setJoint(joints, `arm${sfx}`, 0, sign * armSweep, sign * armBeat);
        setJoint(joints, `fore${sfx}`, 0, sign * mix(tuck * 6, 10 * fold), sign * mix(-2, -2 + 4 * tip));
        // A gust reaches the thumb before the outer flight feathers.
        // At the end of the downstroke the spread fingers catch up again.
        const flex = Math.sin(time * 2.5 + sign * 0.6) * w * glide * calm;
        const handTwist = mix(2 + 3.4 * flex, 7 * push - 22 * fold);
        const handSweep = mix(-4 + tuck * 16 - breathe * 0.5, -4 + 30 * fold);
        setJoint(joints, `hand${sfx}`, handTwist, sign * handSweep, sign * mix(4, 18 * tip));
        const fingers = FINGER_BONES[side];
        for (let j = 0; j < EAGLE_FINGERS; j++) {
            const reach = 0.55 + 0.12 * j;
            const flick = Math.sin(time * 5.3 + j * 1.7 + side * 2.1) * 1.5 * w * calm;
            const curl = (9 + 6 * load) * reach * (1 - tuck * 0.4) + flick + (flex * reach * 3);
            const spread = mix((j - 3) * 1.8 * (1 - tuck * 0.6), (j - 3) * (1.2 + 2.6 * fold));
            setJoint(joints, fingers[j], 0, sign * spread, sign * mix(curl, (14 * push - 8 * fold) * reach));
        }
    }

    const fan = (10 + 8 * Math.abs(turn) - 7 * tuck + 1.8 * Math.sin(time * 1.53) * calm)
        * glide + (16 + 4 * fold) * flap;
    setJoint(pose.joints, 'tail', 3 * flap * height, 0, -6 * turn);
    setJoint(pose.joints, 'tailL', 0, -fan, 0);
    setJoint(pose.joints, 'tailR', 0, fan, 0);

    setJoint(pose.joints, 'root', 2.5 * height * flap, 0, 0);
    const look = 14 * turn + (10 * Math.sin(time * 0.31 + 0.5) + 5 * Math.sin(time * 0.83 + 2.2)) * calm;
    const level = -pose.roll / DEG;
    setJoint(pose.joints, 'neck', 0, look * 0.4, level * 0.35);
    setJoint(pose.joints, 'head', -3 * flap * height, look * 0.6, level * 0.45);
    return pose;
}

/** Reveal (0..1) at journey progress `p`. */
export function eagleRevealAt(p, cfg = ODYSSEY_EAGLE) {
    const [a, b, c, d] = cfg.window;
    return smooth(a, b, p) * (1 - smooth(c, d, p));
}
