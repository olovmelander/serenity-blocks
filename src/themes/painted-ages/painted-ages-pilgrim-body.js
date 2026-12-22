/* eslint-disable max-classes-per-file -- a figure's measures, and the body that moves them: one kit */
/**
 * Painted Ages — how a pilgrim moves: one person's forty-eight bones, solved every tick from where
 * they are on their path and what they are doing.
 *
 * Nothing here is a played-back clip. The feet are planted where they land on the real planks and
 * treads and stay there until they lift; the pelvis rides over them, dips and sways; the spine,
 * the shoulders and the head carry on from it; the arms swing against the legs or hold what they
 * carry; and the skirt of the robe, the sleeves, the braids and the lantern hang from all of it as
 * cloth and pendulums. Standing people shift their weight, turn with small steps, join their
 * palms, bow, kneel and bow to the floor.
 *
 * Frames: a person's own frame is x to their left, y up, z forward; a turn of `yaw` about y looks
 * along (sin yaw, cos yaw). World metres; `k` is how large the person is drawn there. No three.js.
 */
import { clamp, lerp, smooth } from './painted-ages-core.js';

export const BONE_COUNT = 48;
const NAMES = [
    'pelvis', 'spine', 'chest', 'neck', 'head',
    'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR',
    'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR',
    'sleeveL', 'sleeveR',
    ...Array.from({ length: 10 }, (_, i) => `skirtA${i}`), ...Array.from({ length: 10 }, (_, i) => `skirtB${i}`),
    'dangle1', 'dangle2', 'propA', 'propB', 'back',
];
export const BONE = Object.freeze(Object.fromEntries(NAMES.map((n, i) => [n, i])));
export const BONE_NAMES = Object.freeze(NAMES);
const CHAINS = 10;
/** Where along a fold it is held off the legs: three on its upper length, three on its lower. */
const PUSH_AT = [0.5, 0.75, 1, 0.5, 0.78, 1];
const TAU = Math.PI * 2;

// ── Vectors and turns (plain objects, written in place) ───────────────────────────

const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
const Q = () => ({
    x: 0, y: 0, z: 0, w: 1,
});
const set = (o, x, y, z) => { o.x = x; o.y = y; o.z = z; return o; };
const copy = (o, a) => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
const sub = (o, a, b) => set(o, a.x - b.x, a.y - b.y, a.z - b.z);
const madd = (o, a, b, t) => set(o, a.x + b.x * t, a.y + b.y * t, a.z + b.z * t);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
const norm = (a) => {
    const l = len(a) || 1;
    return set(a, a.x / l, a.y / l, a.z / l);
};
const cross = (o, a, b) => set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const mix = (o, a, b, t) => set(o, lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));

const qset = (o, x, y, z, w) => { o.x = x; o.y = y; o.z = z; o.w = w; return o; };
const qcopy = (o, a) => qset(o, a.x, a.y, a.z, a.w);
const qmul = (o, a, b) => qset(
    o,
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
);
/** v turned by q (o may be v). */
const qrot = (o, q, v) => {
    const tx = 2 * (q.y * v.z - q.z * v.y);
    const ty = 2 * (q.z * v.x - q.x * v.z);
    const tz = 2 * (q.x * v.y - q.y * v.x);
    return set(
        o,
        v.x + q.w * tx + q.y * tz - q.z * ty,
        v.y + q.w * ty + q.z * tx - q.x * tz,
        v.z + q.w * tz + q.x * ty - q.y * tx,
    );
};
/** Yaw, then roll, then pitch, all about the person's own axes. */
const qeuler = (o, yaw, pitch, roll) => {
    const cy = Math.cos(yaw / 2);
    const sy = Math.sin(yaw / 2);
    const cp = Math.cos(pitch / 2);
    const sp = Math.sin(pitch / 2);
    const cr = Math.cos(roll / 2);
    const sr = Math.sin(roll / 2);
    // qy * qz * qx
    const x = sy * sr;
    const y = sy * cr;
    const z = cy * sr;
    const w = cy * cr;
    return qset(o, x * cp + w * sp, y * cp + z * sp, z * cp - y * sp, w * cp - x * sp);
};
const qnlerp = (o, a, b, t) => {
    const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -t : t;
    const q = 1 - t;
    const x = a.x * q + b.x * s;
    const y = a.y * q + b.y * s;
    const z = a.z * q + b.z * s;
    const w = a.w * q + b.w * s;
    const l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
    return qset(o, x / l, y / l, z / l, w / l);
};
/** The turn whose columns are the unit axes x, y, z. */
const qbasis = (o, x, y, z) => {
    const t = x.x + y.y + z.z;
    if (t > 0) {
        const s = Math.sqrt(t + 1) * 2;
        return qset(o, (y.z - z.y) / s, (z.x - x.z) / s, (x.y - y.x) / s, s / 4);
    }
    if (x.x > y.y && x.x > z.z) {
        const s = Math.sqrt(1 + x.x - y.y - z.z) * 2;
        return qset(o, s / 4, (y.x + x.y) / s, (z.x + x.z) / s, (y.z - z.y) / s);
    }
    if (y.y > z.z) {
        const s = Math.sqrt(1 + y.y - x.x - z.z) * 2;
        return qset(o, (y.x + x.y) / s, s / 4, (z.y + y.z) / s, (z.x - x.z) / s);
    }
    const s = Math.sqrt(1 + z.z - x.x - y.y) * 2;
    return qset(o, (z.x + x.z) / s, (z.y + y.z) / s, s / 4, (x.y - y.x) / s);
};
/** The least turn that carries unit a onto unit b. */
const qbetween = (o, a, b) => {
    const d = dot(a, b);
    if (d < -0.9999) {
        const flat = Math.abs(a.x) < 0.8;
        const x = flat ? 0 : a.y;
        const y = flat ? a.z : -a.x;
        const z = flat ? -a.y : 0;
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        return qset(o, x / l, y / l, z / l, 0);
    }
    const x = a.y * b.z - a.z * b.y;
    const y = a.z * b.x - a.x * b.z;
    const z = a.x * b.y - a.y * b.x;
    const w = 1 + d;
    const l = Math.sqrt(x * x + y * y + z * z + w * w);
    return qset(o, x / l, y / l, z / l, w / l);
};

const _bx = V();
const _by = V();
const _bz = V();
/** A turn from a direction (the frame's y) and a pole it should face (its z). */
const qaim = (o, dir, pole) => {
    copy(_by, dir);
    madd(_bz, pole, _by, -dot(pole, _by));
    if (len(_bz) < 1e-5) set(_bz, _by.y, _by.z, _by.x);
    norm(_bz);
    cross(_bx, _by, _bz);
    return qbasis(o, _bx, _by, _bz);
};
const conj = (o, q) => qset(o, -q.x, -q.y, -q.z, q.w);

// ── The person as built ───────────────────────────────────────────────────────────

/** What a figure's file says of its body, made ready for solving. */
export class Rig {
    constructor(name, extras) {
        this.name = name;
        this.height = extras.height;
        this.foot = extras.foot;
        this.ankle = extras.ankle;
        this.girth = extras.girth || [0.075, 0.06];
        this.traits = extras.traits || {};
        this.hangs = extras.hangs || {};
        this.uses = new Set(extras.uses || []);
        this.j = [];
        for (let i = 0; i < BONE_COUNT; i++) this.j.push(V(extras.joints[i * 3], extras.joints[i * 3 + 1], extras.joints[i * 3 + 2]));
        this.tips = [];
        for (let i = 0; i < CHAINS; i++) this.tips.push(V(extras.tips[i * 3], extras.tips[i * 3 + 1], extras.tips[i * 3 + 2]));
        const { j } = this;
        const span = (a, b) => len(sub(V(), j[b], j[a]));
        this.thigh = span(BONE.thighL, BONE.shinL);
        this.shin = span(BONE.shinL, BONE.footL);
        this.upper = span(BONE.armL, BONE.foreL);
        this.fore = span(BONE.foreL, BONE.handL);
        this.leg = this.thigh + this.shin;
        /** Sizes against a grown man's, for distances that are his in the notes below. */
        this.size = this.height / 1.72;
        const rest = (a, b) => conj(Q(), qaim(Q(), norm(sub(V(), j[b], j[a])), V(0, 0, 1)));
        this.rest = {
            [BONE.thighL]: rest(BONE.thighL, BONE.shinL),
            [BONE.shinL]: rest(BONE.shinL, BONE.footL),
            [BONE.thighR]: rest(BONE.thighR, BONE.shinR),
            [BONE.shinR]: rest(BONE.shinR, BONE.footR),
            [BONE.armL]: rest(BONE.armL, BONE.foreL),
            [BONE.foreL]: rest(BONE.foreL, BONE.handL),
            [BONE.armR]: rest(BONE.armR, BONE.foreR),
            [BONE.foreR]: rest(BONE.foreR, BONE.handR),
        };
        /** From the wrist to the hollow of the closed hand (the left's; the right mirrors it). */
        const g = sub(V(), j[BONE.propA], j[BONE.handR]);
        this.grip = V(-g.x, g.y, g.z);
        if (this.uses.has('propB') && !this.traits.load) {
            const b = sub(V(), j[BONE.propB], j[BONE.handL]);
            this.grip = V(b.x, b.y, b.z);
        }
        this.anchor = BONE[extras.anchor || 'pelvis'];
        // The skirt: each chain's two lengths, and its neighbours' distances at both levels.
        this.la = [];
        this.lb = [];
        this.ringA = [];
        this.ringB = [];
        this.dirA = [];
        this.dirB = [];
        for (let i = 0; i < CHAINS; i++) {
            const a = j[BONE.skirtA0 + i];
            const b = j[BONE.skirtB0 + i];
            const c = this.tips[i];
            const n = (i + 1) % CHAINS;
            this.la.push(len(sub(V(), b, a)));
            this.lb.push(len(sub(V(), c, b)));
            this.ringA.push(len(sub(V(), j[BONE.skirtB0 + n], b)));
            this.ringB.push(len(sub(V(), this.tips[n], c)));
            this.dirA.push(norm(sub(V(), b, a)));
            this.dirB.push(norm(sub(V(), c, b)));
        }
        // Which way each chain hangs out from the body, and which leg it can meet.
        const mid = j[BONE.pelvis];
        this.out = this.la.map((_, i) => norm(V(j[BONE.skirtA0 + i].x - mid.x, 0, j[BONE.skirtA0 + i].z - mid.z)));
        this.meets = this.out.map((d) => [d.x > -0.5, d.x < 0.5]);
        // Behind it (1), at the side (0.5), before it (0).
        this.behind = this.out.map((d) => smooth(0.75, -0.75, d.z));
        this.hem = this.tips[0].y;
        this.long = this.hem < this.j[BONE.shinL].y - 0.1;
        // Where a staff is set down: clear of the hem.
        this.beside = Math.max(0.27 * this.size, this.long ? Math.max(...this.tips.map((p) => Math.abs(p.x))) + 0.075 : 0);
        // How wide the skirt stands where the hands swing past it.
        const y = this.j[BONE.handL].y - 0.05;
        const t = clamp((j[BONE.skirtA0].y - y) / (j[BONE.skirtA0].y - j[BONE.skirtB0].y), 0, 1);
        const side = lerp(Math.abs(j[BONE.skirtA0 + 2].x), Math.abs(j[BONE.skirtB0 + 2].x), t);
        this.clear = Math.max(0, side + 0.07 - Math.abs(j[BONE.handL].x)) / (this.upper + this.fore);
    }
}

// ── Steps ─────────────────────────────────────────────────────────────────────────

/** How long both feet are down at once, either side of a landing (in steps). */
const BOTH = 0.1;
const LIFT = 0.5 + BOTH;

/**
 * Where the feet land along a path: `F` (metres along it) and `Y` (what they stand on), the first
 * two together at its start and the last two together at its end. `step` is the person's own easy
 * step at life size. On a flight every step lands whole on a tread.
 * `phase(d)` turns the body's distance along the path into its step phase p: over foot n at p = n.
 */
export function planSteps(path, { step, foot }) {
    const F = [0, 0];
    const total = path.length;
    const at = {};
    const f = {};
    const g = {};
    let cur = 0;
    let { y } = path.foot(0, f);
    const Y = [y, y];
    let guard = 0;
    while (total - cur > 1e-3 && guard++ < 4000) {
        const { k } = path.at(cur, at);
        // Shorter steps on a slope: up it or down it.
        path.at(Math.min(total, cur + step * k), at);
        const fall = at.y;
        const { hx, hz } = at;
        path.at(cur, at);
        const slope = Math.min(0.6, Math.abs(fall - at.y) / (step * k));
        // And round a bend.
        const bend = 1 - (hx * at.hx + hz * at.hz);
        const stride = step * k * (1 - 0.6 * slope) * (1 - 0.45 * smooth(0.04, 0.7, bend)) * (F.length === 2 ? 0.72 : 1);
        const rem = total - cur;
        let next;
        if (rem <= stride * 1.22) next = total;
        else if (rem < stride * 2.1) next = cur + rem / 2;
        else {
            next = cur + stride;
            const size = foot * k;
            for (let tries = 0; tries < 6; tries++) {
                path.foot(next, f);
                if (f.d1 - f.d0 > 1e-6) {
                    const m = size * 0.46;
                    next = f.d1 - f.d0 < m * 2 ? (f.d0 + f.d1) / 2 : clamp(next, f.d0 + m, f.d1 - m);
                    // Not two risers at once.
                    if (Math.abs(f.y - y) > 0.27 * k && next - cur > stride * 0.45) {
                        next = f.d0 - m * 0.9;
                        continue;
                    }
                }
                break;
            }
            if (next < cur + stride * 0.34) next = Math.min(total, cur + stride * 0.6);
        }
        ({ y } = path.foot(next, g));
        cur = next;
        F.push(cur);
        Y.push(y);
    }
    F[F.length - 1] = total;
    F.push(total);
    Y.push(y);
    const last = F.length - 3; // the foot that lands at the end is n = last; the other gathers to it
    const KP = [];
    const KD = [];
    const first = F[2] - F[1];
    KP.push(-0.5 + BOTH);
    KD.push(0);
    KP.push(0);
    KD.push(first * 0.16);
    for (let n = 1; n < last; n++) {
        KP.push(n);
        KD.push(F[n + 1]);
    }
    const lastStep = total - F[last];
    if (last > 0) {
        KP.push(last);
        KD.push(total - lastStep * 0.16);
    }
    KP.push(last + 0.5 - BOTH);
    KD.push(total);
    return {
        F,
        Y,
        KP,
        KD,
        last,
        end: last + 0.5 - BOTH,
        cursor: 0,
        /** The step phase at d metres along. */
        phase(d) {
            let i = this.cursor;
            if (KD[i] > d) i = 0;
            while (i < KD.length - 2 && KD[i + 1] < d) i++;
            this.cursor = i;
            const w = KD[i + 1] - KD[i];
            return lerp(KP[i], KP[i + 1], clamp((d - KD[i]) / (w || 1), 0, 1));
        },
        /** This step's length against an even one: short steps on narrow treads go slower. */
        length(p) {
            const n = clamp(Math.floor(p) + 1, 1, F.length - 2);
            return F[n + 1] - F[n];
        },
    };
}

// ── The pose a person is asked for ────────────────────────────────────────────────

/** What the acts ask of the body (painted-ages-pilgrim-plan.js writes these). */
export const freshPose = () => ({
    /** Palms joined before the chest (0..1), lifted to the brow (0..1). */
    palms: 0,
    raise: 0,
    /** A bow from the hips (radians). */
    bow: 0,
    /** Down on both knees (0..1), and folded to the floor (0..1). */
    kneel: 0,
    fold: 0,
    /** Both hands reaching out to lay something down (0..1). */
    reach: 0,
    /** Looking somewhere: turns of the head from straight ahead (radians), up positive. */
    lookYaw: 0,
    lookPitch: 0,
    /** The free arm lifted in greeting (0..1). */
    wave: 0,
});

// Scratch.
const _v = V();
const _w = V();
const _u = V();
const _d = V();
const _p = V();
const _n = V();
const _q = Q();
const _r = Q();
const _s = Q();
const _at = {};
const UP = V(0, 1, 0);
const DOWN = V(0, -1, 0);

const wrapAngle = (a) => a - TAU * Math.round(a / TAU);

/** One pilgrim's body. */
export class Body {
    constructor(rig, style = {}) {
        this.rig = rig;
        this.style = {
            /** Easy step (share of the height), arm swing (radians), stoop (radians), hips' sway. */
            step: 0.37, swing: 0.36, stoop: 0, sway: 1, gauge: 0.072, right: 'swing', left: 'swing', bounce: 1, ...style,
        };
        this.seed = this.style.seed ?? 0;
        this.q = Array.from({ length: BONE_COUNT }, Q);
        this.p = Array.from({ length: BONE_COUNT }, () => V());
        this.size = new Float64Array(BONE_COUNT).fill(1);
        this.time = this.seed * 7.3;
        this.feet = [0, 1].map(() => ({
            // Planted at: n is the foothold it stands on while walking.
            n: -9,
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            pitch: 0,
            // A step in place under way: from there to here.
            t: -1,
            fx: 0,
            fy: 0,
            fz: 0,
            fyaw: 0,
            tx: 0,
            ty: 0,
            tz: 0,
            tyaw: 0,
        }));
        /** Where each foot is now; `bear` is how much of it stands on the ground. */
        this.sole = [0, 1].map(() => ({
            ankle: V(), yaw: 0, pitch: 0, bear: 1,
        }));
        this.wrist = [V(), V()];
        this.palm = [Q(), Q()];
        this.pole = [V(), V()];
        this.hold = V();
        // The skirt's free points: ten at the knee, ten at the hem.
        this.c = new Float64Array(CHAINS * 2 * 3);
        this.o = new Float64Array(CHAINS * 2 * 3);
        this.t = new Float64Array(CHAINS * 3);
        this.caps = new Float64Array(7 * 7);
        this.outs = new Float64Array(CHAINS * 3);
        this.sway = [0, 1].map(() => ({ d: V(0, -1, 0), v: V() }));
        this.bag = [0, 1].map(() => ({ d: V(0, 0, -1), v: V() }));
        this.spin = 0;
        this.tip = {
            x: 0, y: 0, z: 0, n: -9, set: false,
        };
        this.look = { yaw: 0, pitch: 0 };
        this.fresh = true;
        this.root = V();
        this.was = V();
    }

    /** Forget where the cloth and the feet were (a new trip, a jump in time). */
    reset() {
        this.fresh = true;
        this.tip.set = false;
        this.feet[0].n = -9;
        this.feet[1].n = -9;
        this.feet[0].t = -1;
        this.feet[1].t = -1;
    }

    /**
     * Solve one tick. `who`: { x, y, z, yaw, k, grade, pace, moving, path, steps, p, dev, pose, yawTo,
     * wind: {x, z}, hand: {side, x, y, z} | null, carry: 0..1 } — y is what the person stands on.
     */
    solve(dt, who) {
        this.time += dt;
        this.stepFeet(dt, who);
        this.trunk(dt, who);
        this.legs(who);
        this.arms(dt, who);
        this.gear(dt, who);
        this.skirt(dt, who);
        copy(this.was, this.root);
        this.fresh = false;
    }

    // ── Feet ──────────────────────────────────────────────────────────────────

    /** A foothold's own place: beside the path's line, turned a little out. */
    foothold(who, n, out) {
        const { steps, path } = who;
        const i = clamp(n + 1, 0, steps.F.length - 1);
        const side = n & 1 ? -1 : 1; // even: the left
        path.at(steps.F[i], _at);
        const yaw = Math.atan2(_at.hx, _at.hz);
        const off = who.dev - side * this.style.gauge * this.rig.size * _at.k;
        out.x = _at.x - _at.hz * off;
        out.z = _at.z + _at.hx * off;
        out.y = steps.Y[i];
        out.yaw = yaw + side * 0.1;
        return out;
    }

    stepFeet(dt, who) {
        const { rig } = this;
        const { k } = who;
        const at = this._hold || (this._hold = {});
        if (who.moving && who.path !== this.path) {
            // Off on another way without having stood still: the foot in the air has landed first.
            for (const foot of this.feet) {
                if (foot.n !== -9 && Number.isFinite(foot.gx) && !this.fresh) {
                    foot.x = foot.gx;
                    foot.y = foot.gy;
                    foot.z = foot.gz;
                    foot.yaw = foot.gyaw;
                }
                foot.gx = NaN;
                foot.n = -9;
            }
            this.path = who.path;
        }
        for (let s = 0; s < 2; s++) {
            const foot = this.feet[s];
            const sole = this.sole[s];
            let { x } = foot;
            let { y } = foot;
            let { z } = foot;
            let { yaw } = foot;
            let pitch = 0;
            sole.bear = 1;
            if (who.moving) {
                const { p } = who;
                foot.t = -1;
                // The foothold this foot stands on, or swings from: the last of its own that p has not left behind.
                let n = Math.floor(p + LIFT);
                if ((n & 1) !== s) n -= 1;
                // It lifts at n + LIFT and lands on n + 2 at n + 2 - LIFT.
                const from = n;
                if (foot.n !== from) {
                    // Landed: it stays exactly here until it lifts.
                    if (foot.n === from - 2 && !this.fresh && Number.isFinite(foot.gx)) {
                        foot.x = foot.gx;
                        foot.y = foot.gy;
                        foot.z = foot.gz;
                        foot.yaw = foot.gyaw;
                    } else if (!(from <= 0 && foot.placed && !this.fresh)) {
                        this.foothold(who, from, at);
                        foot.x = at.x;
                        foot.y = at.y;
                        foot.z = at.z;
                        foot.yaw = at.yaw;
                    }
                    foot.n = from;
                    foot.placed = true;
                }
                ({
                    x, y, z, yaw,
                } = foot);
                const u = (p - (from + LIFT)) / (1 - 2 * BOTH);
                const pace = clamp(who.pace, 0, 1);
                if (u > 0 && from + 2 <= who.steps.last + 1) {
                    const e = clamp(u, 0, 1);
                    this.foothold(who, from + 2, at);
                    foot.gx = at.x;
                    foot.gy = at.y;
                    foot.gz = at.z;
                    foot.gyaw = at.yaw;
                    const go = e - (0.7 * Math.sin(TAU * e)) / TAU;
                    sole.bear = Math.max(1 - smooth(0, 0.2, e), smooth(0.5, 1, e));
                    const rise = at.y - foot.y;
                    let climb = e;
                    if (rise > 0.02 * k) climb = smooth(0.02, 0.55, e);
                    else if (rise < -0.02 * k) climb = smooth(0.42, 1, e);
                    x = lerp(foot.x, at.x, go);
                    z = lerp(foot.z, at.z, go);
                    y = lerp(foot.y, at.y, climb) + k * rig.size * (0.034 + Math.min(0.09, Math.abs(rise / k) * 0.35)) * Math.sin(Math.PI * e) ** 1.2 * lerp(0.55, 1, pace);
                    yaw = foot.yaw + wrapAngle(at.yaw - foot.yaw) * e;
                    // The heel comes up behind, the toe lifts to land on the heel (on the toe going down).
                    const land = rise < -0.05 * k ? 0.16 : -0.27;
                    pitch = lerp(0.72 * pace, land * pace, smooth(0.05, 0.72, e));
                } else {
                    if (u > 0) foot.gx = NaN;
                    // Planted: rolls flat after landing, and the heel rises before it goes.
                    const down = (p - (from - LIFT)) / 0.22;
                    const off = (p - (from + 0.1)) / (LIFT - 0.1);
                    const fell = foot.land ?? -0.27;
                    pitch = fell * pace * (1 - smooth(0, 1, down)) + 0.72 * pace * smooth(0, 1, off) ** 1.7;
                    if (from >= who.steps.last) pitch = fell * pace * (1 - smooth(0, 1, down));
                    if (from + 2 <= who.steps.last + 1) {
                        const i = from + 3;
                        foot.land = who.steps.Y[i] - who.steps.Y[i - 2] < -0.05 * k ? 0.16 : -0.27;
                    }
                }
            } else {
                if (foot.n !== -9 && Number.isFinite(foot.gx) && !this.fresh) {
                    // Just come to a stand: the foot in the air has landed.
                    foot.x = foot.gx;
                    foot.y = foot.gy;
                    foot.z = foot.gz;
                    foot.yaw = foot.gyaw;
                }
                foot.gx = NaN;
                foot.n = -9;
                // Standing: a foot that is out of place under the body steps back under it.
                const side = s ? -1 : 1;
                const face = who.yaw;
                const g = side * this.style.gauge * rig.size * k;
                const wx = who.x + Math.cos(face) * g;
                const wz = who.z - Math.sin(face) * g;
                const wyaw = face + side * 0.12;
                if (this.fresh || !foot.placed) {
                    foot.x = wx;
                    foot.y = who.y;
                    foot.z = wz;
                    foot.yaw = wyaw;
                    foot.t = -1;
                    foot.placed = true;
                }
                const other = this.feet[1 - s];
                const turn = Math.abs(wrapAngle(wyaw - foot.yaw));
                const off = Math.hypot(wx - foot.x, wz - foot.z) / k;
                if (foot.t < 0 && other.t < 0 && who.pose.kneel < 0.01 && (turn > 0.42 || off > 0.075)) {
                    const theirs = Math.abs(wrapAngle(face - side * 0.12 - other.yaw));
                    if (turn >= theirs - 0.02) {
                        foot.t = 0;
                        foot.fx = foot.x;
                        foot.fz = foot.z;
                        foot.fyaw = foot.yaw;
                        foot.fy = foot.y;
                    }
                }
                if (foot.t >= 0) {
                    // Aim a little past where the body faces now, toward where it is turning.
                    const ahead = face + clamp(wrapAngle((who.yawTo ?? face) - face), -0.5, 0.5);
                    foot.t = Math.min(1, foot.t + dt / 0.44);
                    const e = smooth(0, 1, foot.t);
                    foot.x = lerp(foot.fx, who.x + Math.cos(ahead) * g, e);
                    foot.z = lerp(foot.fz, who.z - Math.sin(ahead) * g, e);
                    foot.yaw = foot.fyaw + wrapAngle(ahead + side * 0.12 - foot.fyaw) * e;
                    foot.y = lerp(foot.fy, who.y, e);
                    ({ y } = foot);
                    y += 0.036 * k * rig.size * Math.sin(Math.PI * foot.t);
                    pitch = 0.3 * Math.sin(Math.PI * Math.min(1, foot.t * 1.4)) * (1 - foot.t);
                    if (foot.t >= 1) foot.t = -1;
                } else ({ y } = foot);
                ({ x, z, yaw } = foot);
                // Down on the knees: the right foot goes back first, then the left; toes tucked under.
                const { kneel } = who.pose;
                if (kneel > 0) {
                    const go = s ? smooth(0, 0.3, kneel) : smooth(0.62, 0.94, kneel);
                    const back = 0.535 * rig.leg * (0.84 / 0.835) * k * go;
                    x -= Math.sin(face) * back;
                    z -= Math.cos(face) * back;
                    y += 0.05 * k * rig.size * Math.sin(Math.PI * go);
                    pitch = lerp(pitch, 1.14, go);
                }
            }
            sole.yaw = yaw;
            sole.pitch = pitch;
            this.placeAnkle(sole, x, y, z, k);
        }
    }

    /** The ankle over a sole at (x, y, z): rolled about the ball of the foot, or back on the heel. */
    placeAnkle(sole, x, y, z, k) {
        const { rig } = this;
        const back = -0.012;
        const pivot = sole.pitch > 0 ? back + rig.foot * 0.52 : back - rig.foot * 0.25;
        const ay = rig.ankle - 0.012;
        const az = back - pivot;
        const c = Math.cos(sole.pitch);
        const s = Math.sin(sole.pitch);
        const ry = ay * c - az * s + 0.012;
        const rz = ay * s + az * c + pivot;
        const sy = Math.sin(sole.yaw);
        const cy = Math.cos(sole.yaw);
        set(sole.ankle, x + sy * rz * k, y + ry * k, z + cy * rz * k);
    }

    // ── Hips, spine and head ──────────────────────────────────────────────────

    /** A joint's place from its parent bone. */
    place(bone, parent, k) {
        const { j } = this.rig;
        sub(_v, j[bone], j[parent]);
        qrot(_v, this.q[parent], _v);
        return madd(this.p[bone], this.p[parent], _v, k);
    }

    trunk(dt, who) {
        const { rig, style } = this;
        const { k, pose } = who;
        const pace = clamp(who.pace, 0, 1.25);
        const p = who.moving ? who.p : 0;
        const wave = Math.sin(Math.PI * p);
        const over = Math.cos(Math.PI * p);
        const still = 1 - clamp(pace * 1.6, 0, 1);
        const t = this.time;
        // Standing, the weight goes slowly from one leg to the other.
        const shift = still * (0.6 * Math.sin(t * 0.43 + this.seed) + 0.4 * Math.sin(t * 0.19 + 2 * this.seed)) * (1 - pose.kneel);
        const breath = Math.sin(t * 1.65);
        const { size } = rig;
        // A step in place leans over the foot that stays.
        let lean = 0;
        if (this.feet[0].t >= 0) lean = -Math.sin(Math.PI * this.feet[0].t);
        if (this.feet[1].t >= 0) lean = Math.sin(Math.PI * this.feet[1].t);
        const sway = (0.021 * style.sway * over * pace + 0.014 * shift + 0.028 * lean) * size * k;
        const list = 0.055 * style.sway * over * pace + 0.022 * shift + 0.03 * lean;
        const bow = pose.bow + 0;
        const down = smooth(0.12, 0.74, pose.kneel);
        const bend = Math.sin(Math.PI * clamp((pose.kneel - 0.08) / 0.8, 0, 1));
        const { fold } = pose;
        const hip = rig.j[BONE.thighL];
        const rest = rig.j[BONE.pelvis].y;
        const kneel = rest - hip.y + rig.thigh + 0.05 * size;
        let h = rest - (0.020 - 0.013 * Math.cos(TAU * p) * style.bounce) * size * pace - 0.010 * size * Math.abs(shift) * still;
        h -= 0.05 * size * Math.sin(Math.min(bow, 1.2)) ** 2;
        h = lerp(h, kneel, down);
        h = lerp(h, 0.36 * rig.leg, fold);
        const ahead = -0.095 * size * Math.sin(bow) * (1 - down) - 0.10 * size * bend - 0.30 * rig.leg * fold + 0.012 * size * pace;
        const { yaw } = who;
        const sy = Math.sin(yaw);
        const cy = Math.cos(yaw);
        set(this.root, who.x, who.y, who.z);
        const P = this.p[BONE.pelvis];
        set(P, who.x + cy * sway + sy * ahead * k, who.y + h * k, who.z - sy * sway + cy * ahead * k);

        const grade = clamp(who.grade || 0, -0.6, 0.6) * pace;
        const lift = (0.035 + 0.20 * Math.max(0, grade) + 0.10 * Math.min(0, grade)) * pace + style.stoop * 0.35 * (1 - fold);
        const total = lift + style.stoop * 0.65 * (1 - fold) + bow + 0.32 * bend + 1.86 * fold + 0.007 * breath;
        const pr = 0.075 * wave * pace;
        const hips = lift * 0.6 + bow * 0.62 + 0.10 * bend + 1.28 * fold;
        qeuler(this.q[BONE.pelvis], yaw + pr, hips, list);

        // Keep both feet within the legs' reach.
        if (!pose.kneel) this.reach(k);

        const twist = -0.28 * wave * pace * style.swing;
        qeuler(this.q[BONE.spine], yaw + pr * 0.4 + twist * 0.3, lerp(hips, total, 0.45), list * 0.35);
        qeuler(this.q[BONE.chest], yaw + twist, total, -list * 0.35);
        // The head keeps level, looks where it is asked, and goes with the back in a bow.
        const ease = 1 - Math.exp(-dt * 5.5);
        this.look.yaw += (clamp(pose.lookYaw, -1.25, 1.25) - this.look.yaw) * (this.fresh ? 1 : ease);
        this.look.pitch += (clamp(pose.lookPitch, -0.7, 0.6) - this.look.pitch) * (this.fresh ? 1 : ease);
        const deep = clamp(bow * 1.1 + fold, 0, 1);
        const nod = lerp(0.05 - this.look.pitch + style.stoop * 0.2, total + 0.22, deep);
        const turned = this.look.yaw * (1 - deep);
        qeuler(this.q[BONE.head], yaw + turned + twist * 0.25, nod + 0.012 * Math.cos(TAU * p) * pace, -list * 0.2 + turned * 0.05);
        qnlerp(this.q[BONE.neck], this.q[BONE.chest], this.q[BONE.head], 0.5);
        if (Math.abs(this.look.yaw) > 0.45) {
            // A long look turns the shoulders too.
            const add = (Math.abs(turned) - 0.45) * 0.5 * Math.sign(turned);
            qeuler(this.q[BONE.chest], yaw + twist + add, total, -list * 0.35);
        }
        this.place(BONE.spine, BONE.pelvis, k);
        this.place(BONE.chest, BONE.spine, k);
        this.place(BONE.neck, BONE.chest, k);
        this.place(BONE.head, BONE.neck, k);
        this.place(BONE.back, BONE.chest, k);
        qcopy(this.q[BONE.back], this.q[BONE.chest]);
        this.lean = total;
    }

    /** Lower the hips as far as the farther leg needs. */
    reach(k) {
        const { rig } = this;
        const P = this.p[BONE.pelvis];
        const most = rig.leg * 0.996 * k;
        for (let s = 0; s < 2; s++) {
            const bone = s ? BONE.thighR : BONE.thighL;
            sub(_v, rig.j[bone], rig.j[BONE.pelvis]);
            qrot(_v, this.q[BONE.pelvis], _v);
            const hx = P.x + _v.x * k;
            const hy = P.y + _v.y * k;
            const hz = P.z + _v.z * k;
            const { ankle } = this.sole[s];
            const flat = Math.hypot(hx - ankle.x, hz - ankle.z);
            const up = Math.sqrt(Math.max(0.01, most * most - flat * flat));
            const over = (hy - ankle.y - up) * this.sole[s].bear;
            if (over > 0) P.y -= over;
        }
    }

    // ── Limbs ─────────────────────────────────────────────────────────────────

    /**
     * Two bones from a (placed) root joint to an end: a (its bone), b (the next), lengths la, lb,
     * bending toward `pole` (a knee bends to the front, `front` 1; an elbow to the back, -1).
     * Places joint b; turns both.
     */
    limb(a, b, end, la, lb, pole, front) {
        const root = this.p[a];
        sub(_d, end, root);
        const dist = len(_d);
        const l = clamp(dist, Math.abs(la - lb) + 1e-3, (la + lb) * 0.9995);
        norm(_d);
        const x = (la * la - lb * lb + l * l) / (2 * l);
        const h = Math.sqrt(Math.max(0, la * la - x * x));
        madd(_n, pole, _d, -dot(pole, _d));
        if (len(_n) < 1e-4) set(_n, 0, 0, 1);
        norm(_n);
        const mid = this.p[b];
        set(mid, root.x + _d.x * x + _n.x * h, root.y + _d.y * x + _n.y * h, root.z + _d.z * x + _n.z * h);
        // The end it can reach.
        set(_p, root.x + _d.x * l, root.y + _d.y * l, root.z + _d.z * l);
        set(_n, _n.x * front, _n.y * front, _n.z * front);
        norm(sub(_u, mid, root));
        qaim(_q, _u, _n);
        qmul(this.q[a], _q, this.rig.rest[a]);
        norm(sub(_u, _p, mid));
        qaim(_q, _u, _n);
        qmul(this.q[b], _q, this.rig.rest[b]);
        return _p;
    }

    legs(who) {
        const { rig } = this;
        const { k, pose } = who;
        for (let s = 0; s < 2; s++) {
            const base = s ? BONE.thighR : BONE.thighL;
            const sole = this.sole[s];
            this.place(base, BONE.pelvis, k);
            // The knee goes over the toes; kneeling, down to the floor.
            const go = s ? smooth(0.05, 0.6, pose.kneel) : smooth(0.6, 0.95, pose.kneel);
            const face = lerp(sole.yaw, who.yaw, 0.4);
            const side = s ? -1 : 1;
            set(_w, Math.sin(face) * (1 - 0.35 * go) + Math.cos(face) * side * 0.06, -go, Math.cos(face) * (1 - 0.35 * go) - Math.sin(face) * side * 0.06);
            const end = this.limb(base, base + 1, sole.ankle, rig.thigh * k, rig.shin * k, _w, 1);
            copy(this.p[base + 2], end);
            qeuler(this.q[base + 2], sole.yaw, sole.pitch, 0);
            this.place(base + 3, base + 2, k);
            // The toes stay down while the heel rises.
            qeuler(this.q[base + 3], sole.yaw, sole.pitch > 0 ? Math.max(0, sole.pitch - 0.95) * 0.6 : sole.pitch, 0);
        }
    }

    /** A point given in the figure's standing frame, carried by the chest, in the world. */
    onChest(out, x, y, z, k) {
        const c = this.rig.j[BONE.chest];
        set(out, x - c.x, y - c.y, z - c.z);
        qrot(out, this.q[BONE.chest], out);
        return madd(out, this.p[BONE.chest], out, k);
    }

    /** A hand's turn from the way its thumb side points and the way its fingers point (chest frame). */
    grasp(out, ux, uy, uz, fx, fy, fz) {
        set(_u, -fx, -fy, -fz);
        set(_w, ux, uy, uz);
        norm(_w);
        // z: the thumb; y: against the fingers.
        madd(_u, _u, _w, -dot(_u, _w));
        norm(_u);
        cross(_v, _u, _w);
        qbasis(_q, _v, _u, _w);
        return qmul(out, this.q[BONE.chest], _q);
    }

    /**
     * Where a hand wants to be in one of its ways of being held: the wrist, the hand's turn and the
     * elbow's pole, in the world.
     */
    hand(mode, s, who, wrist, palm, pole) {
        const { rig, style } = this;
        const { k } = who;
        const side = s ? -1 : 1;
        const { j } = rig;
        const { size } = rig;
        const cy = j[BONE.chest].y;
        const ny = j[BONE.neck].y;
        const wy = j[BONE.pelvis].y;
        const at = (x, y, z) => this.onChest(wrist, x, y, z, k);
        const bend = (x, y, z) => qrot(pole, this.q[BONE.chest], set(pole, x, y, z));
        const pace = clamp(who.pace, 0, 1.2);
        const p = who.moving ? who.p : 0;
        const sway = Math.sin(Math.PI * p) * side * pace;
        const bob = Math.cos(TAU * p) * pace * 0.006 * size;
        switch (mode) {
        case 'palms': {
            // Palms together before the breast, elbows down and out; lifted to the brow by `raise`.
            const up = who.pose.raise;
            const one = this.busy(1) ? 0.006 : 0.0205;
            at(side * one * size, lerp(cy + 0.035 * size, ny - 0.03 * size, up), lerp(0.215, 0.205, up) * size);
            this.grasp(palm, 0, 0.10, -1, 0, 1, 0.20 - 0.2 * up);
            bend(side * 0.75, -0.75, -0.25);
            break;
        }
        case 'floor': {
            // Flat on the floor before the knees, either side of the brow.
            const sy = Math.sin(who.yaw);
            const cs = Math.cos(who.yaw);
            const x = side * 0.135 * size * k;
            const z = (0.36 * rig.leg + 0.36 * size) * k;
            set(wrist, who.x + cs * x + sy * z, who.y + 0.035 * size * k, who.z - sy * x + cs * z);
            // Fingers forward, palm down.
            set(_w, side * cs, 0, -side * sy);
            set(_u, -sy, 0, -cs);
            cross(_v, _u, _w);
            // x is up for the left hand's palm to face down, down for the right's.
            set(_bx, 0, side, 0);
            set(_by, -sy, 0, -cs);
            cross(_bz, _bx, _by);
            qbasis(palm, _bx, _by, _bz);
            set(pole, cs * side - sy * 0.4, 0.55, -sy * side - cs * 0.4);
            break;
        }
        case 'offer': {
            const x = this.busy(1 - s) ? 0.03 : 0.055;
            at(side * x * size, cy - 0.02 * size, 0.40 * size);
            this.grasp(palm, 0, 0.9, 0.2, -side * 0.35, 0.05, 1);
            bend(side * 0.6, -0.9, -0.2);
            break;
        }
        case 'strap':
            // The fists closed round the straps before the armpits, the elbows down.
            at(side * 0.155 * size, ny - 0.200 * size + bob, 0.132 * size);
            this.grasp(palm, side * 0.10, 1, -0.12, -side * 0.35, 0.72, 0.62);
            bend(side * 0.55, -1, -0.25);
            break;
        case 'crook':
            at(side * 0.115 * size, cy - 0.055 * size + bob, 0.195 * size + 0.01 * sway);
            this.grasp(palm, side * 0.30, 1, 0.28, -side * 0.45, 0.1, 1);
            bend(side * 0.7, -1, -0.5);
            break;
        case 'beads':
            at(side * 0.135 * size, cy - 0.10 * size + bob, 0.185 * size + 0.012 * sway);
            this.grasp(palm, 0, 1, 0.1, -side * 0.35, 0.05, 1);
            bend(side * 0.6, -1, -0.5);
            break;
        case 'behind':
            at(side * 0.045 * size, wy + 0.10 * size, -0.185 * size);
            this.grasp(palm, 0, 1, 0, -side, -0.15, -0.1);
            bend(side * 1, -0.3, -0.75);
            break;
        case 'sleeves':
            at(side * 0.055 * size, wy + 0.17 * size + bob, 0.215 * size);
            this.grasp(palm, 0, 1, 0.1, -side, 0.05, 0.2);
            bend(side * 0.9, -0.8, -0.35);
            break;
        case 'bowl': {
            at(side * 0.052 * size, cy - 0.10 * size + bob, 0.235 * size);
            // Palms up under the bowl, the fingers meeting under it.
            set(_bx, 0, -side, 0);
            set(_by, side * 0.55, 0, -0.83);
            norm(_by);
            cross(_bz, _bx, _by);
            qbasis(_q, _bx, _by, _bz);
            qmul(palm, this.q[BONE.chest], _q);
            bend(side * 0.6, -1, -0.35);
            break;
        }
        case 'staff':
        case 'parasol':
        case 'pole':
        case 'toy': {
            if (mode === 'staff') at(-0.235 * size, lerp(cy, wy, 0.12) + 0.02, (0.205 + 0.05 * Math.cos(Math.PI * p) * pace) * size);
            else if (mode === 'parasol') at(-0.118 * size, cy - 0.055 * size + bob, 0.165 * size);
            else if (mode === 'pole') at(-0.215 * size, wy + 0.17 * size + bob, 0.10 * size);
            else at(-0.150 * size, cy + 0.015 * size + bob, 0.205 * size + 0.015 * sway);
            // The hand turns with what it holds (gear() lays the thing along the same line).
            qrot(_p, conj(_r, this.q[BONE.chest]), this.stick(mode, who, _p));
            this.grasp(palm, _p.x, _p.y, _p.z, mode === 'pole' ? 0.15 : 0.35, 0, 1);
            bend(-0.75, -1, -0.45);
            break;
        }
        case 'wave': {
            const t = Math.sin(this.time * 9) * 0.35;
            at(side * 0.30 * size, ny + 0.16 * size, 0.10 * size);
            this.grasp(palm, -side * 0.6, 0.2, -1, side * t, 1, 0.1);
            bend(side, -0.6, -0.4);
            break;
        }
        default: {
            // Hanging, and swinging against the leg on its own side.
            const a = style.swing * pace;
            const fwd = 0.05 + style.swing * sway * (sway > 0 ? 1 : 0.8) + 0.02 * Math.sin(this.time * 0.9 + s);
            const flex = 0.16 + 0.10 * pace + 0.34 * a * Math.max(0, sway) + (style.bend || 0);
            const out = rig.clear + 0.05 + 0.02 * (1 - pace);
            const f2 = fwd + flex;
            const so = Math.sin(out);
            const co = Math.cos(out);
            const o2 = out * 0.55;
            const arm = s ? BONE.armR : BONE.armL;
            set(_d, side * so * rig.upper, -co * Math.cos(fwd) * rig.upper, Math.sin(fwd) * rig.upper);
            set(_n, side * Math.sin(o2), -Math.cos(o2) * Math.cos(f2), Math.sin(f2));
            madd(_d, _d, _n, rig.fore);
            // The arms hang from the shoulders, not from a bowed back.
            qeuler(_s, who.yaw + 0.4 * -0.10 * Math.sin(Math.PI * p) * pace, clamp(this.lean, 0, 0.35) * 0.4, 0);
            qrot(_d, _s, _d);
            madd(wrist, this.p[arm], _d, k);
            // The hand goes on along the forearm, fingers falling a little back.
            qrot(_n, _s, _n);
            set(_u, -_n.x, -_n.y, -_n.z);
            qrot(_w, _s, set(_w, 0, 0.12, 1));
            qaim(palm, _u, _w);
            qrot(pole, _s, set(pole, side * 0.25, 0, -1));
        }
        }
    }

    /** Whether a hand has something in it that it does not put down to pray. */
    busy(s) {
        return s === 1 && ['staff', 'parasol', 'pole', 'toy'].includes(this.style.right);
    }

    /** The way a stick held in the right hand points, in the world. */
    stick(mode, who, out) {
        const sy = Math.sin(who.yaw);
        const cy = Math.cos(who.yaw);
        const local = (x, y, z) => norm(set(out, cy * x + sy * z, y, -sy * x + cy * z));
        const p = who.moving ? who.p : 0;
        const pace = clamp(who.pace, 0, 1);
        if (mode === 'staff') {
            const { tip } = this;
            if (!tip.set) return local(0, 1, 0);
            this.onChest(out, -0.235 * this.rig.size, lerp(this.rig.j[BONE.chest].y, this.rig.j[BONE.pelvis].y, 0.12), 0.24 * this.rig.size, who.k);
            return norm(set(out, out.x - tip.x, out.y - tip.y, out.z - tip.z));
        }
        // Over the shoulder, over the head: a parasol leans back and in; a lantern's pole points ahead.
        if (mode === 'parasol') return local(0.17 + 0.012 * Math.sin(Math.PI * p) * pace, 1, -0.23 + 0.012 * Math.cos(TAU * p) * pace);
        if (mode === 'pole') return local(-0.02, 0.62 + 0.03 * Math.cos(TAU * p) * pace, 1);
        return local(0.08, 1, 0.34);
    }

    arms(dt, who) {
        const { rig, style } = this;
        const { k, pose } = who;
        const wrist = this._wr || (this._wr = V());
        const palm = this._pa || (this._pa = Q());
        const pole = this._po || (this._po = V());
        if (style.right === 'staff') this.plantStaff(dt, who);
        for (let s = 0; s < 2; s++) {
            const clav = s ? BONE.clavR : BONE.clavL;
            const W = this.wrist[s];
            const H = this.palm[s];
            const O = this.pole[s];
            const busy = this.busy(s);
            let own = s ? style.right : style.left;
            if (who.carry <= 0) own = (s ? style.homeRight : style.homeLeft) || own;
            this.place(clav, BONE.chest, k);
            qcopy(this.q[clav], this.q[BONE.chest]);
            this.place(clav + 1, clav, k);
            this.hand(own, s, who, W, H, O);
            const to = (mode, w) => {
                if (w <= 0) return;
                this.hand(mode, s, who, wrist, palm, pole);
                mix(W, W, wrist, w);
                qnlerp(H, H, palm, w);
                mix(O, O, pole, w);
            };
            if (!busy) {
                to('offer', smooth(0, 1, pose.reach));
                to('palms', smooth(0, 1, pose.palms) * (1 - pose.fold));
                to('floor', smooth(0.25, 0.85, pose.fold));
            }
            if (who.hand && who.hand.side === s && who.hand.w > 0) {
                // Hand in hand.
                set(wrist, who.hand.x, who.hand.y, who.hand.z);
                mix(W, W, wrist, who.hand.w);
            }
            if (s === 0 && pose.wave > 0) to('wave', smooth(0, 1, pose.wave));
            // The shoulder comes up and forward with a raised arm.
            const shoulder = this.p[clav + 1];
            const up = clamp((W.y - shoulder.y) / (k * (rig.upper + rig.fore)) + 0.35, 0, 1);
            const roll = (s ? -1 : 1) * 0.42 * up * up;
            if (roll) {
                qeuler(_q, 0, 0, roll);
                qmul(this.q[clav], this.q[BONE.chest], _q);
                this.place(clav + 1, clav, k);
            }
            const end = this.limb(clav + 1, clav + 2, W, rig.upper * k, rig.fore * k, O, -1);
            copy(this.p[clav + 3], end);
            qcopy(this.q[clav + 3], H);
            this.sleeve(dt, s, who);
        }
    }

    /** A wide sleeve hangs from the forearm: straight behind a hanging arm, down from a raised one. */
    sleeve(dt, s, who) {
        const fore = s ? BONE.foreR : BONE.foreL;
        const bone = s ? BONE.sleeveR : BONE.sleeveL;
        this.place(bone, fore, who.k);
        const bag = this.bag[s];
        const under = qrot(_u, this.q[fore], set(_u, 0, 0, -1));
        const along = qrot(_n, this.q[fore], set(_n, 0, -1, 0));
        // Down, across the forearm.
        madd(_d, DOWN, along, -dot(DOWN, along));
        const w = len(_d);
        mix(_d, under, _d, clamp(w * w * 1.1, 0, 0.92));
        // Trails a little behind the walk.
        const vx = (this.root.x - this.was.x) * (this.fresh ? 0 : 1);
        const vz = (this.root.z - this.was.z) * (this.fresh ? 0 : 1);
        _d.x -= (vx * 1.4) / Math.max(who.k, 0.5);
        _d.z -= (vz * 1.4) / Math.max(who.k, 0.5);
        norm(_d);
        this.swing(bag, _d, dt, 9, 3.2);
        qbetween(_q, under, bag.d);
        qmul(this.q[bone], _q, this.q[fore]);
    }

    /** A damped pendulum's unit direction toward a rest direction. */
    swing(it, to, dt, rate, drag) {
        if (this.fresh || dt <= 0) {
            copy(it.d, to);
            set(it.v, 0, 0, 0);
            return it.d;
        }
        const h = Math.min(dt, 0.05);
        it.v.x += ((to.x - it.d.x) * rate * rate - it.v.x * drag * 2) * h;
        it.v.y += ((to.y - it.d.y) * rate * rate - it.v.y * drag * 2) * h;
        it.v.z += ((to.z - it.d.z) * rate * rate - it.v.z * drag * 2) * h;
        madd(it.d, it.d, it.v, h);
        return norm(it.d);
    }

    // ── What is carried, and what hangs ───────────────────────────────────────

    /** The staff walks like a third foot: down with the left, over it, and on. */
    plantStaff(dt, who) {
        const { tip, rig } = this;
        const { k } = who;
        const sy = Math.sin(who.yaw);
        const cy = Math.cos(who.yaw);
        const spot = (ahead, y) => {
            const x = -rig.beside * k;
            const z = ahead * rig.size * k;
            return { x: who.x + cy * x + sy * z, y, z: who.z - sy * x + cy * z };
        };
        if (!who.moving) {
            const t = spot(0.24, who.y);
            if (!tip.set || this.fresh) Object.assign(tip, t, { set: true, n: -9 });
            // Standing, it is set down beside the foot and only moved when the person turns.
            const off = Math.hypot(t.x - tip.x, t.z - tip.z) / k;
            if (off > 0.16 || tip.lift > 0) {
                tip.lift = Math.min(1, (tip.lift || 0) + dt / 0.45);
                const e = 1 - Math.exp(-dt * 9);
                tip.x += (t.x - tip.x) * e;
                tip.z += (t.z - tip.z) * e;
                tip.y = who.y + 0.035 * k * Math.sin(Math.PI * tip.lift);
                if (tip.lift >= 1) tip.lift = 0;
            } else tip.y = who.y;
            return;
        }
        tip.lift = 0;
        // Down over phases [n - 0.5, n + 0.75] with the left foot n; swinging on until n + 1.5.
        const n = 2 * Math.floor((who.p + 0.5) / 2);
        const u = (who.p - (n + 0.72)) / 0.78;
        if (tip.n !== n || !tip.set || this.fresh) {
            if (tip.n === n - 2 && Number.isFinite(tip.gx) && !this.fresh) {
                tip.x = tip.gx;
                tip.y = tip.gy;
                tip.z = tip.gz;
            } else if (!tip.set || this.fresh || tip.n !== -9) Object.assign(tip, spot(0.24, who.y));
            tip.n = n;
            tip.set = true;
            tip.bx = tip.x;
            tip.by = tip.y;
            tip.bz = tip.z;
        }
        if (u > 0) {
            // It lands beside where the left foot will.
            const i = clamp(n + 3, 0, who.steps.F.length - 1);
            who.path.at(who.steps.F[i], _at);
            const x = who.dev + rig.beside * _at.k;
            const z = 0.10 * rig.size * _at.k;
            tip.gx = _at.x - _at.hz * x + _at.hx * z;
            tip.gz = _at.z + _at.hx * x + _at.hz * z;
            tip.gy = who.steps.Y[i];
            const e = smooth(0, 1, clamp(u, 0, 1));
            tip.x = lerp(tip.bx, tip.gx, e);
            tip.z = lerp(tip.bz, tip.gz, e);
            tip.y = lerp(tip.by, tip.gy, e) + 0.07 * rig.size * k * Math.sin(Math.PI * clamp(u, 0, 1));
        }
    }

    /** The hollow of a hand, in the world. */
    hollow(out, s, k) {
        const { grip } = this.rig;
        set(out, s ? -grip.x : grip.x, grip.y, grip.z);
        const bone = s ? BONE.handR : BONE.handL;
        qrot(out, this.q[bone], out);
        return madd(out, this.p[bone], out, k);
    }

    gear(dt, who) {
        const { rig, style } = this;
        const { k, pose } = who;
        const A = BONE.propA;
        const Bp = BONE.propB;
        this.size[A] = 1;
        qeuler(_s, who.yaw, 0, 0);
        const { right } = style;
        if (this.busy(1)) {
            this.hollow(this.p[A], 1, k);
            if (right === 'staff') {
                // From its foot on the ground up through the hand.
                sub(_d, this.p[A], this.tip);
                norm(_d);
                madd(this.p[A], this.tip, _d, rig.j[A].y * k);
            } else this.stick(right, who, _d);
            qbetween(_q, UP, _d);
            qmul(this.q[A], _q, _s);
            if (right === 'pole') {
                // Built pointing up and ahead already.
                set(_u, 0, 0.545, 0.838);
                qrot(_u, _s, _u);
                qbetween(_q, _u, _d);
                qmul(this.q[A], _q, _s);
            } else if (right === 'toy') {
                set(_u, 0, 0.98, 0.196);
                qrot(_u, _s, _u);
                qbetween(_q, _u, _d);
                qmul(this.q[A], _q, _s);
            }
        } else {
            this.hollow(this.p[A], 1, k);
            qcopy(this.q[A], this.q[BONE.handR]);
        }
        // The offering, and where it goes when it is laid down.
        const B = this.p[Bp];
        if (rig.traits.load) {
            this.place(Bp, BONE.chest, k);
            qcopy(this.q[Bp], this.q[BONE.chest]);
            this.size[Bp] = who.carry > 0 ? 1 : 0;
        } else {
            this.size[Bp] = who.carry > 0 ? 1 : 0;
            if (style.left === 'bowl') {
                this.hollow(B, 0, k);
                this.hollow(_w, 1, k);
                mix(B, B, _w, 0.5);
                B.y += 0.030 * k * rig.size;
                qeuler(this.q[Bp], who.yaw, 0, 0);
            } else {
                this.hollow(B, 0, k);
                // Upright from the hand, leaning out a little.
                const lay = pose.reach;
                if (rig.traits.scarf) set(_d, 0, 1, 0);
                else set(_d, 0.22 * (1 - lay), 1, 0.26 + 0.25 * lay);
                qrot(_d, _s, _d);
                norm(_d);
                qbetween(_q, UP, _d);
                qmul(this.q[Bp], _q, _s);
            }
        }
        // Pendulums.
        for (let i = 0; i < 2; i++) {
            const bone = i ? BONE.dangle2 : BONE.dangle1;
            const [parent, kind] = rig.hangs[i ? 'dangle2' : 'dangle1'] || ['chest', ''];
            this.place(bone, BONE[parent], k);
            this.size[bone] = this.size[BONE[parent]];
            if (!kind) {
                qcopy(this.q[bone], this.q[BONE[parent]]);
                continue;
            }
            if (kind === 'windmill') {
                // Turns with the wind and faster on the run.
                this.spin += dt * (1.4 + 2.2 * Math.hypot(who.wind.x, who.wind.z) + 4.5 * clamp(who.pace, 0, 1.2));
                qeuler(_q, 0, 0, this.spin);
                qmul(this.q[bone], this.q[A], _q);
                continue;
            }
            const it = this.sway[i];
            const speed = this.fresh || dt <= 0 ? 0 : 1 / dt;
            const vx = clamp((this.root.x - this.was.x) * speed, -3, 3) / k;
            const vz = clamp((this.root.z - this.was.z) * speed, -3, 3) / k;
            const give = kind === 'lantern' ? 0.05 : 0.09;
            const wind = kind === 'lantern' ? 0.05 : 0.07;
            set(_d, -vx * give + who.wind.x * wind, -1, -vz * give + who.wind.z * wind);
            const lurch = Math.sin(TAU * (who.moving ? who.p : 0)) * clamp(who.pace, 0, 1) * (kind === 'beads' ? 0.12 : 0.05);
            _d.x += Math.sin(who.yaw) * lurch;
            _d.z += Math.cos(who.yaw) * lurch;
            norm(_d);
            if (kind === 'tail' || kind === 'braid') {
                // Never through the back it lies on, or the breast.
                qrot(_u, this.q[BONE.chest], set(_u, 0, 0.0, kind === 'tail' ? -1 : 1));
                const into = 0.02 - dot(_d, _u);
                if (into > 0) norm(madd(_d, _d, _u, into));
            }
            this.swing(it, _d, dt, kind === 'lantern' ? 5.2 : 7.5, kind === 'lantern' ? 0.8 : 1.9);
            if (kind === 'braid') {
                // Built already falling forward over the shoulder.
                qnlerp(_r, _s, this.q[BONE.chest], 0.5);
                qbetween(_q, DOWN, it.d);
                qmul(this.q[bone], _q, _r);
            } else {
                qbetween(_q, DOWN, it.d);
                qmul(this.q[bone], _q, _s);
            }
        }
    }

    // ── The skirt ─────────────────────────────────────────────────────────────

    skirt(dt, who) {
        const {
            rig, c, o, t, caps,
        } = this;
        const { k } = who;
        const anchor = this.q[rig.anchor];
        const base = this.p[rig.anchor];
        const j0 = rig.j[rig.anchor];
        // The waist's points, and the way the cloth would fall if nothing moved it.
        for (let i = 0; i < CHAINS; i++) {
            sub(_v, rig.j[BONE.skirtA0 + i], j0);
            qrot(_v, anchor, _v);
            t[i * 3] = base.x + _v.x * k;
            t[i * 3 + 1] = base.y + _v.y * k;
            t[i * 3 + 2] = base.z + _v.z * k;
        }
        const { fold } = who.pose;
        const tilt = clamp(this.lean, 0, 1.2) * 0.12 * (1 - fold) + 0.95 * fold;
        qeuler(_s, who.yaw, tilt, 0);
        const { outs } = this;
        qeuler(_r, who.yaw, 0, 0);
        for (let i = 0; i < CHAINS; i++) {
            // Behind, over the back of someone bowed; before, straight out over the knees.
            qnlerp(_q, _r, anchor, rig.behind[i]);
            qrot(_v, _q, rig.out[i]);
            outs[i * 3] = _v.x;
            outs[i * 3 + 1] = _v.y;
            outs[i * 3 + 2] = _v.z;
        }
        // What the cloth may not pass: hips, thighs, shins and feet.
        const thigh = (rig.girth[0] + 0.040) * k;
        const shin = (rig.girth[1] + 0.036) * k;
        // (A foot sliding back under the hem lifts it clear, between the folds too.)
        const shoe = (0.066 + 0.034 * smooth(0, 0.12, who.pose.kneel)) * rig.size * k;
        let n = 0;
        const cap = (a, b, ra) => {
            caps[n++] = a.x;
            caps[n++] = a.y;
            caps[n++] = a.z;
            caps[n++] = b.x;
            caps[n++] = b.y;
            caps[n++] = b.z;
            caps[n++] = ra;
        };
        // Three to a leg, the left's first; the hips last.
        cap(this.p[BONE.thighL], this.p[BONE.shinL], thigh);
        cap(this.p[BONE.shinL], this.p[BONE.footL], shin);
        cap(this.heel(0, k), this.p[BONE.toeL], shoe);
        cap(this.p[BONE.thighR], this.p[BONE.shinR], thigh);
        cap(this.p[BONE.shinR], this.p[BONE.footR], shin);
        cap(this.heel(1, k), this.p[BONE.toeR], shoe);
        cap(this.p[BONE.thighL], this.p[BONE.thighR], thigh + 0.02 * k);
        const sy = Math.sin(who.yaw);
        const cy = Math.cos(who.yaw);
        const rest = (i, low, out) => {
            const top = rig.j[BONE.skirtA0 + i];
            const p = low ? rig.tips[i] : rig.j[BONE.skirtB0 + i];
            set(out, p.x - top.x, p.y - top.y, p.z - top.z);
            qrot(out, _s, out);
            return set(out, t[i * 3] + out.x * k, t[i * 3 + 1] + out.y * k, t[i * 3 + 2] + out.z * k);
        };
        let ticks = 1;
        let h = dt;
        if (this.fresh) {
            for (let i = 0; i < CHAINS * 2; i++) {
                rest(i % CHAINS, i >= CHAINS, _v);
                c[i * 3] = _v.x;
                c[i * 3 + 1] = _v.y;
                c[i * 3 + 2] = _v.z;
                o[i * 3] = _v.x;
                o[i * 3 + 1] = _v.y;
                o[i * 3 + 2] = _v.z;
            }
            ticks = 6;
            h = 1 / 60;
        } else if (dt > 0) {
            h = Math.min(dt, 0.066);
            ticks = Math.max(1, Math.ceil(h / 0.0125));
            h /= ticks;
        } else ticks = 0;
        const g = 9.8 * k;
        const fx = who.wind.x * 1.1 * k;
        const fz = who.wind.z * 1.1 * k;
        const grade = who.grade || 0;
        const floor = (x, z) => who.y + clamp(((x - who.x) * sy + (z - who.z) * cy) * grade, -0.4 * k, 0.4 * k) + 0.012 * k;
        const drag = Math.exp(-3.1 * h);
        for (let step = 0; step < ticks; step++) {
            for (let i = 0; i < CHAINS * 2; i++) {
                const low = i >= CHAINS;
                rest(i % CHAINS, low, _v);
                // Woven cloth keeps some of its cut: drawn back toward how it hangs.
                const stiff = low ? 17 : 30;
                const a = i * 3;
                const x = c[a];
                const y = c[a + 1];
                const z = c[a + 2];
                const flutter = Math.sin(this.time * 3.1 + i * 1.7) * 0.25 + 1;
                c[a] = x + (x - o[a]) * drag + ((_v.x - x) * stiff + fx * flutter) * h * h;
                c[a + 1] = y + (y - o[a + 1]) * drag + (-g + (_v.y - y) * stiff * 0.4) * h * h;
                c[a + 2] = z + (z - o[a + 2]) * drag + ((_v.z - z) * stiff + fz * flutter) * h * h;
                o[a] = x;
                o[a + 1] = y;
                o[a + 2] = z;
            }
            for (let pass = 0; pass < 3; pass++) {
                for (let i = 0; i < CHAINS; i++) {
                    const m = (i + 1) % CHAINS;
                    this.link(CHAINS + i, CHAINS + m, rig.ringB[i] * k, 0.55, 1.06);
                    this.link(i, m, rig.ringA[i] * k, 0.6, 1.05);
                }
                for (let i = 0; i < CHAINS; i++) this.pushOut(i);
                for (let i = 0; i < CHAINS; i++) {
                    this.hang(i, rig.la[i] * k);
                    // The hem gathers where the floor holds it up.
                    this.link(i, CHAINS + i, rig.lb[i] * k, 0.4, 1.0, 0.25);
                }
            }
            for (let i = 0; i < CHAINS * 2; i++) {
                const a = i * 3;
                const y = floor(c[a], c[a + 2]);
                if (c[a + 1] < y) {
                    c[a + 1] = y;
                    // The floor holds it.
                    o[a] = lerp(o[a], c[a], 0.4);
                    o[a + 2] = lerp(o[a + 2], c[a + 2], 0.4);
                }
            }
        }
        const down = rig.long ? smooth(0.3, 0.9, who.pose.kneel) : 0;
        if (fold > 0 || down > 0) this.gather(who, down, fold, thigh / k);
        // The bones follow the points.
        qeuler(_s, who.yaw, 0, 0);
        for (let i = 0; i < CHAINS; i++) {
            const a = BONE.skirtA0 + i;
            const b = BONE.skirtB0 + i;
            set(this.p[a], t[i * 3], t[i * 3 + 1], t[i * 3 + 2]);
            set(this.p[b], c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
            const e = (CHAINS + i) * 3;
            set(_w, c[e], c[e + 1], c[e + 2]);
            qrot(_u, _s, rig.dirA[i]);
            sub(_d, this.p[b], this.p[a]);
            this.size[a] = clamp(len(_d) / (rig.la[i] * k), 0.3, 1.02);
            norm(_d);
            qbetween(_q, _u, _d);
            qmul(this.q[a], _q, _s);
            qrot(_u, _s, rig.dirB[i]);
            sub(_d, _w, this.p[b]);
            this.size[b] = clamp(len(_d) / (rig.lb[i] * k), 0.4, 1);
            norm(_d);
            qbetween(_q, _u, _d);
            qmul(this.q[b], _q, _s);
        }
    }

    /**
     * On the knees one sits in one's robe. Upright (`down`), a long one falls over the knees to the
     * boards, and behind over the calves, the soles of the shoes looking out; bowed to the floor
     * (`fold`) it lies over the knees before, over the heels behind and round the folded legs.
     * `thick`: half a clothed thigh.
     */
    gather(who, down, fold, thick) {
        const {
            rig, c, o, t,
        } = this;
        const { k } = who;
        const bowed = smooth(0.04, 0.6, fold);
        const w = Math.max(down, bowed);
        const { size } = rig;
        const sy = Math.sin(who.yaw);
        const cy = Math.cos(who.yaw);
        const along = (p) => ((p.x - who.x) * sy + (p.z - who.z) * cy) / k;
        const knees = Math.max(along(this.p[BONE.shinL]), along(this.p[BONE.shinR]));
        const heels = Math.min(along(this.p[BONE.footL]), along(this.p[BONE.footR]));
        const middle = (knees + heels) / 2;
        const half = (knees - heels) / 2;
        const seat = along(this.p[BONE.pelvis]) - 0.20 * size;
        const spread = Math.abs(rig.j[BONE.shinL].x) + thick;
        const lay = (i, j, length, x, y, z, from) => {
            // No farther from what it hangs from than the cloth is long.
            set(_p, who.x + (cy * x + sy * z) * k, who.y + y * k, who.z + (cy * z - sy * x) * k);
            sub(_d, _p, from);
            const l = len(_d);
            if (l > length * k) madd(_p, from, _d, (length * k) / l);
            const a = j * 3;
            for (const list of [c, o]) {
                list[a] = lerp(list[a], _p.x, w);
                list[a + 1] = lerp(list[a + 1], _p.y, w);
                list[a + 2] = lerp(list[a + 2], _p.z, w);
            }
        };
        for (let i = 0; i < CHAINS; i++) {
            const d = rig.out[i];
            const back = rig.behind[i];
            const deep = d.z > 0 ? half + thick * 0.55 : half + 0.16 * size;
            // Upright: down from the seat behind, then along the calves to the ankles.
            const over = Math.max(0, -d.z) ** 3;
            // Bowing down the hem goes over the shoes, not through them.
            const step = 0.14 * Math.sqrt(over) * Math.sin(Math.PI * bowed);
            const front = knees + thick * 0.75;
            const upper = d.z > 0 ? lerp((front + seat) / 2, front, d.z) : lerp((front + seat) / 2, seat, -d.z);
            const hem = d.z > 0 ? lerp(middle, front + 0.07 * size, d.z) : lerp(middle, heels + 0.03 * size, -d.z);
            set(_w, t[i * 3], t[i * 3 + 1], t[i * 3 + 2]);
            lay(
                i,
                i,
                rig.la[i],
                d.x * (spread + 0.03),
                (lerp(0.20 + 0.10 * over, 0.175 + 0.095 * back, bowed) + 0.5 * step) * size,
                lerp(upper, middle + d.z * deep, bowed),
                _w,
            );
            set(_w, c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
            lay(
                i,
                CHAINS + i,
                rig.lb[i],
                d.x * (spread + 0.11),
                lerp(0.018 + 0.20 * size * over, 0.018, bowed) + step * size,
                lerp(hem, middle + d.z * (deep + 0.10 * size), bowed),
                _w,
            );
        }
    }

    /** The back of a heel. */
    heel(s, k) {
        const { rig } = this;
        const bone = s ? BONE.footR : BONE.footL;
        qrot(_p, this.q[bone], set(_p, 0, 0.035 - rig.ankle, -rig.foot * 0.2));
        return madd(_p, this.p[bone], _p, k);
    }

    /** Two points kept between `lo` and `hi` of their length apart; `share` of the change to the first. */
    link(a, b, length, lo, hi, share = 0.5) {
        const { c } = this;
        const i = a * 3;
        const j = b * 3;
        const dx = c[j] - c[i];
        const dy = c[j + 1] - c[i + 1];
        const dz = c[j + 2] - c[i + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const want = clamp(d, length * lo, length * hi);
        if (want === d) return;
        const f = (d - want) / d;
        c[i] += dx * f * share;
        c[i + 1] += dy * f * share;
        c[i + 2] += dz * f * share;
        c[j] -= dx * f * (1 - share);
        c[j + 1] -= dy * f * (1 - share);
        c[j + 2] -= dz * f * (1 - share);
    }

    /** A knee point kept its length from the waist. */
    hang(i, length) {
        const { c, t } = this;
        const a = i * 3;
        const dx = c[a] - t[a];
        const dy = c[a + 1] - t[a + 1];
        const dz = c[a + 2] - t[a + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const f = length / d;
        if (f < 1 || f > 1.015) {
            const w = f < 1 ? f : f / 1.015;
            c[a] = t[a] + dx * w;
            c[a + 1] = t[a + 1] + dy * w;
            c[a + 2] = t[a + 2] + dz * w;
        }
    }

    /** One chain of the cloth put outside the legs, along both its lengths. */
    pushOut(i) {
        const { c, t } = this;
        const a = i * 3;
        const b = (CHAINS + i) * 3;
        const [left, right] = this.rig.meets[i];
        for (let q = 0; q < 6; q++) {
            // Half way down to the knee, most of the way, the knee; half way on, the heel's height, the hem.
            const upper = q < 3;
            const heel = q === 4;
            const w = PUSH_AT[q];
            const from = upper ? t : c;
            const to = upper ? a : b;
            const x = from[a] + (c[to] - from[a]) * w;
            const y = from[a + 1] + (c[to + 1] - from[a + 1]) * w;
            const z = from[a + 2] + (c[to + 2] - from[a + 2]) * w;
            let need = 0;
            if (left) need = Math.max(need, heel ? 0 : this.deep(0, x, y, z, a), heel ? 0 : this.deep(1, x, y, z, a), upper ? 0 : this.deep(2, x, y, z, a));
            if (right) need = Math.max(need, heel ? 0 : this.deep(3, x, y, z, a), heel ? 0 : this.deep(4, x, y, z, a), upper ? 0 : this.deep(5, x, y, z, a));
            if (upper) need = Math.max(need, this.deep(6, x, y, z, a));
            if (need > 0) {
                const { outs } = this;
                if (upper || heel) need = Math.min(need / w, need + 0.12);
                else if (w < 1) {
                    c[a] += outs[a] * need;
                    c[a + 1] += outs[a + 1] * need;
                    c[a + 2] += outs[a + 2] * need;
                }
                c[to] += outs[a] * need;
                c[to + 1] += outs[a + 1] * need;
                c[to + 2] += outs[a + 2] * need;
            }
        }
    }

    /** How far a point has to go out (the way chain `o`/3 hangs) to clear one of the legs' capsules. */
    deep(s, x, y, z, o) {
        const { caps, outs } = this;
        const b = s * 7;
        const ax = caps[b];
        const ay = caps[b + 1];
        const az = caps[b + 2];
        const ex = caps[b + 3] - ax;
        const ey = caps[b + 4] - ay;
        const ez = caps[b + 5] - az;
        const u = clamp(((x - ax) * ex + (y - ay) * ey + (z - az) * ez) / (ex * ex + ey * ey + ez * ez || 1), 0, 1);
        const dx = x - (ax + ex * u);
        const dy = y - (ay + ey * u);
        const dz = z - (az + ez * u);
        const rad = caps[b + 6];
        const all = dx * dx + dy * dy + dz * dz;
        if (all > rad * rad * 11) return 0;
        // The side of the leg this fold belongs on: outward from the body where it is tied.
        const out = dx * outs[o] + dy * outs[o + 1] + dz * outs[o + 2];
        // (A shoe is narrower than the way from fold to fold: it moves the folds on both sides of it.)
        const side = (all - out * out) * (s === 2 || s === 5 ? 0.3 : 1);
        if (side >= rad * rad) return 0;
        const need = Math.sqrt(rad * rad - side);
        return out < need && out > -rad * 3.2 ? need - out : 0;
    }

    // ── Out to the shader ─────────────────────────────────────────────────────

    /**
     * Every bone as eight floats: its turn (a quaternion), then where it carries the figure's own
     * origin, and its size: a point p of the binding pose goes to q·p·size + t.
     */
    write(out, offset, k, base = null) {
        const { j } = this.rig;
        const bx = base ? base.x : 0;
        const by = base ? base.y : 0;
        const bz = base ? base.z : 0;
        for (let i = 0; i < BONE_COUNT; i++) {
            const o = offset + i * 8;
            const q = this.q[i];
            const s = this.size[i] * k;
            qrot(_v, q, j[i]);
            out[o] = q.x;
            out[o + 1] = q.y;
            out[o + 2] = q.z;
            out[o + 3] = q.w;
            out[o + 4] = this.p[i].x - _v.x * s - bx;
            out[o + 5] = this.p[i].y - _v.y * s - by;
            out[o + 6] = this.p[i].z - _v.z * s - bz;
            out[o + 7] = s;
        }
    }
}
