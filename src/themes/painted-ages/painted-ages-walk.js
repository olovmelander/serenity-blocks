/**
 * Painted Ages — the walk to the temple, as numbers: where its deck runs, how its flights are
 * cut, where the wayside shrine stands, and the paths people take along it.
 *
 * The props build their timber from it (painted-ages-props.js) and the pilgrims plant their feet
 * on it (painted-ages-pilgrims.js), so a foot always meets the plank or the tread that is drawn.
 * Pure data: no three.js.
 *
 * The walk and the people on it are drawn at one size by the eye and grow toward the pavilion
 * (`walkScale`), which stands at nearly twice life size on its knoll: a person at its door is
 * then in proportion with the door, and is still a figure and not a dot from the overlook.
 */
import {
    EYE, clamp, lerp, smooth,
} from './painted-ages-core.js';
import { groundHeight } from './painted-ages-field.js';
import { PAVILION, SPUR } from './painted-ages-plan.js';

/**
 * The deck's measures at life size (metres): its width between the rails, how high it stands
 * over the ground, the plank's top over the deck line, a tread's top, the tallest riser, and how
 * far from the middle people walk (each keeps to their right).
 */
export const WALK = Object.freeze({
    width: 2.85, lift: 0.45, plank: 0.045, tread: 0.035, riser: 0.18, lane: 0.66, steep: 0.14,
});

/** How much larger than life the walk and its people are drawn, `s` metres along it. */
export const walkScale = (s) => 1 + 0.9 * smooth(62, 300, s);

/** The pavilion's front, in its own frame (before its scale): the steps, the floor, the door. */
export const TEMPLE = Object.freeze({
    /** Entrance steps: the near edge of the lowest, the depth of one, their count; where the deck ends before them. */
    foot: 6.085,
    stepDepth: 0.45,
    steps: 4,
    deck: 7.3,
    /** Heights over the ground at the pavilion's own scale: each step's top, then the floor. */
    tops: Object.freeze([0.235, 0.445, 0.655, 0.865]),
    floor: 0.95,
    sunk: 0.3,
    /** Where the floor begins, and the door behind it. */
    edge: 4.3,
    door: 1.18,
});

/** The wayside shrine's landing beside the deck (metres): how far out it reaches. */
export const SHRINE = Object.freeze({ depth: 3.05, at: 3.62, near: 6.6 });

/**
 * The spur's crest as found on the land: the plan's crest line, each point moved sideways to the
 * highest ground within 26 m, then smoothed. From the eye's platform out to the foot of the
 * pavilion's steps.
 */
export function findCrest(fields, step = 2.2) {
    const ground = (x, z) => groundHeight(fields, x, z, true);
    const pts = [];
    const posts = SPUR.slice(0, -1);
    for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i];
        const b = posts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.round(len / step));
        const nx = -(b.z - a.z) / len;
        const nz = (b.x - a.x) / len;
        for (let k = 0; k < n; k++) {
            const t = k / n;
            const cx = a.x + (b.x - a.x) * t;
            const cz = a.z + (b.z - a.z) * t;
            let best = -Infinity;
            let bx = cx;
            let bz = cz;
            for (let o = -26; o <= 26; o += 1) {
                const x = cx + nx * o;
                const z = cz + nz * o;
                const h = ground(x, z) - Math.abs(o) * 0.02;
                if (h > best) {
                    best = h;
                    bx = x;
                    bz = z;
                }
            }
            pts.push({ x: bx, z: bz });
        }
    }
    // Smooth the line (the crest search is jumpy across gullies), then read the ground again.
    for (let pass = 0; pass < 6; pass++) {
        for (let i = 1; i < pts.length - 1; i++) {
            pts[i].x = (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4;
            pts[i].z = (pts[i - 1].z + pts[i].z * 2 + pts[i + 1].z) / 4;
        }
    }
    // Start a few metres out from the eye (the platform is below the frame) and end on the terrace,
    // a few paces before the pavilion's own stone steps: they are climbed, not covered.
    const start = pts.findIndex((p) => Math.hypot(p.x - EYE.x, p.z - EYE.z) > 26);
    const foot = TEMPLE.deck * PAVILION.scale;
    const stop = pts.findIndex((p) => Math.hypot(p.x - PAVILION.x, p.z - PAVILION.z) < foot + 1.1);
    const run = pts.slice(Math.max(0, start), stop > 0 ? stop : pts.length);
    // Ease the last few metres onto the centre of the pavilion's entrance steps.
    const onto = (z) => PAVILION.x + ((z - PAVILION.z) / Math.cos(PAVILION.yaw)) * Math.sin(PAVILION.yaw);
    for (const p of run) {
        const along = (p.z - PAVILION.z) / Math.cos(PAVILION.yaw);
        p.x += (onto(p.z) - p.x) * clamp((38 - along) / 22, 0, 1);
    }
    const end = { x: PAVILION.x + foot * Math.sin(PAVILION.yaw), z: PAVILION.z + foot * Math.cos(PAVILION.yaw) };
    const last = run[run.length - 1];
    if (Math.hypot(last.x - end.x, last.z - end.z) < 0.8) run.pop();
    run.push(end);
    for (const p of run) p.y = ground(p.x, p.z);
    return run;
}

/** How many spans carry the deck from the eye's platform to the crest's first post. */
const APPROACH = 4;

/**
 * The walk: `posts` (x, y, z of the deck line, the unit side vector toward the lamps, scale k,
 * and s, metres along from the crest's first post; the approach's are negative), `spans` between
 * them (a sloping deck, or `steps` treads), and the shrine's landing.
 */
export function planWalk(fields, crest = findCrest(fields)) {
    const ground = (x, z) => groundHeight(fields, x, z, true);
    const posts = [];
    let s = 0;
    crest.forEach((p, i) => {
        const prev = crest[Math.max(0, i - 1)];
        const next = crest[Math.min(crest.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        if (i) s += Math.hypot(p.x - prev.x, p.z - prev.z);
        posts.push({
            x: p.x, z: p.z, y: 0, sx: -dz / len, sz: dx / len, k: walkScale(s), s,
        });
    });
    const { length } = posts;
    const total = s;
    posts.forEach((p, i) => {
        // The deck runs smoothly along the crest: no lower than the ground under its edges.
        const half = WALK.width * p.k * 0.5;
        const edge = Math.max(ground(p.x + p.sx * half, p.z + p.sz * half), ground(p.x - p.sx * half, p.z - p.sz * half));
        // It comes down to the terrace at its end.
        const lift = lerp(0.1, WALK.lift * p.k, smooth(0.5, 11, total - p.s));
        p.y = Math.max(crest[i].y, edge) + lift;
    });
    // Run the deck past the lower frame edge, even on a tall display.
    const first = posts[0];
    const away = Math.hypot(first.x, first.z);
    const from = {
        x: first.x * 0.23, z: first.z * 0.23, sx: -first.z / away, sz: first.x / away,
    };
    from.y = ground(from.x, from.z) + WALK.lift;
    const approach = [];
    for (let k = 0; k < APPROACH; k++) {
        const t = k / APPROACH;
        approach.push({
            x: lerp(from.x, first.x, t),
            y: lerp(from.y, first.y, t),
            z: lerp(from.z, first.z, t),
            sx: lerp(from.sx, first.sx, t),
            sz: lerp(from.sz, first.sz, t),
            k: 1,
            s: -Math.hypot(first.x - from.x, first.z - from.z) * (1 - t),
        });
    }
    posts.unshift(...approach);
    const spans = [];
    for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i];
        const b = posts[i + 1];
        const run = Math.hypot(b.x - a.x, b.z - a.z);
        const rise = b.y - a.y;
        const flat = i < APPROACH || Math.abs(rise) / run < WALK.steep;
        spans.push({
            i, run, rise, steps: flat ? 0 : Math.max(1, Math.ceil(Math.abs(rise) / (WALK.riser * a.k))), approach: i < APPROACH,
        });
    }
    const walk = {
        crest, posts, spans, approach: APPROACH, start: posts[0].s, length: total, count: length,
    };
    walk.shrine = placeShrine(walk);
    walk.temple = placeTemple(ground);
    return walk;
}

/** The shrine's landing: beside the two gentlest spans near the eye, on the side without lamps. */
function placeShrine(walk) {
    const { posts, spans } = walk;
    let best = -1;
    let least = Infinity;
    for (let i = walk.approach + 1; i < spans.length - 1; i++) {
        const at = posts[i + 1].s;
        if (at < 4 || at > 45) continue;
        const steep = Math.max(Math.abs(spans[i].rise) / spans[i].run, Math.abs(spans[i + 1].rise) / spans[i + 1].run);
        const cost = Math.max(0, steep - 0.13) * 40 + Math.abs(at - SHRINE.near) * 0.03;
        if (cost < least) {
            least = cost;
            best = i;
        }
    }
    const i = Math.max(walk.approach, best);
    // The deck beside a landing is a deck, not a flight.
    spans[i].steps = 0;
    spans[i + 1].steps = 0;
    const p = posts[i + 1];
    const edge = WALK.width * 0.5;
    return {
        i,
        s: p.s,
        x: p.x,
        z: p.z,
        y: p.y + WALK.plank,
        // The way along the walk, and out to the side the landing lies on.
        ax: p.sz,
        az: -p.sx,
        ox: -p.sx,
        oz: -p.sz,
        back: spans[i].run,
        front: spans[i + 1].run,
        edge,
        far: edge + SHRINE.depth,
    };
}

function placeTemple(ground) {
    const y = ground(PAVILION.x, PAVILION.z);
    const sin = Math.sin(PAVILION.yaw);
    const cos = Math.cos(PAVILION.yaw);
    const k = PAVILION.scale;
    return {
        y,
        k,
        yaw: PAVILION.yaw,
        /** A point of the pavilion's own frame (x to its left as it looks out, z toward the walk). */
        at: (x, z, out = {}) => {
            out.x = PAVILION.x + (x * cos + z * sin) * k;
            out.z = PAVILION.z + (-x * sin + z * cos) * k;
            return out;
        },
        /** What a foot stands on there: the terrace, a step, or the floor. */
        height: (x, z) => {
            if (z >= TEMPLE.foot || Math.abs(x) > 1.5) {
                return Math.abs(x) <= 4.3 && Math.abs(z) <= TEMPLE.edge ? y + (TEMPLE.floor - 0) * k - TEMPLE.sunk : y;
            }
            const n = Math.floor((TEMPLE.foot - z) / TEMPLE.stepDepth);
            return y - TEMPLE.sunk + (n < TEMPLE.steps ? TEMPLE.tops[n] : TEMPLE.floor) * k;
        },
    };
}

/** Which span holds `s`. */
function spanAt(walk, s) {
    const { posts } = walk;
    let lo = 0;
    let hi = posts.length - 2;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (posts[mid].s <= s) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

/** The deck line at `s`: position, side vector (unit) and scale, into `out`. */
export function walkAt(walk, s, out = {}) {
    const i = spanAt(walk, s);
    const a = walk.posts[i];
    const b = walk.posts[i + 1];
    const t = clamp((s - a.s) / (b.s - a.s), 0, 1);
    out.i = i;
    out.x = lerp(a.x, b.x, t);
    out.y = lerp(a.y, b.y, t);
    out.z = lerp(a.z, b.z, t);
    const sx = lerp(a.sx, b.sx, t);
    const sz = lerp(a.sz, b.sz, t);
    const len = Math.hypot(sx, sz) || 1;
    out.sx = sx / len;
    out.sz = sz / len;
    out.k = lerp(a.k, b.k, t);
    return out;
}

/**
 * What a foot meets at `s`: `y`, and on a flight the tread's own ends `s0`..`s1` (on a deck the
 * plank slopes and `s0 === s1`).
 */
export function footing(walk, s, out = {}) {
    const i = spanAt(walk, s);
    const span = walk.spans[i];
    const a = walk.posts[i];
    const t = clamp((s - a.s) / span.run, 0, 1);
    if (!span.steps) {
        out.y = a.y + span.rise * t + (span.approach ? 0.07 : WALK.plank);
        out.s0 = s;
        out.s1 = s;
        return out;
    }
    const n = Math.min(span.steps - 1, Math.floor(t * span.steps));
    out.y = a.y + (span.rise * (span.rise > 0 ? n + 1 : n)) / span.steps + WALK.tread;
    out.s0 = a.s + (n / span.steps) * span.run;
    out.s1 = a.s + ((n + 1) / span.steps) * span.run;
    return out;
}

// ── The paths people take ───────────────────────────────────────────────────────

/** Metres between a path's samples. */
const SAMPLE = 0.35;

/**
 * A path on the ground, `length` metres long: sampled every so often with its height, scale and
 * the treads it crosses. `at(d, out)` gives position, heading and scale; `foot(d, out)` what a
 * foot stands on there.
 */
export class Path {
    constructor() {
        this.d = [];
        this.x = [];
        this.z = [];
        this.y = [];
        this.k = [];
        this.hx = [];
        this.hz = [];
        /** Where along the walk each sample is (NaN off it). */
        this.s = [];
        /** Treads crossed: [d0, d1, y] in order. */
        this.treads = [];
        this.length = 0;
        this._i = 0;
        this._t = 0;
    }

    push(x, z, y, k, s = NaN) {
        const n = this.d.length;
        if (n) {
            const step = Math.hypot(x - this.x[n - 1], z - this.z[n - 1]);
            if (step < 1e-4) return;
            this.length += step;
        }
        this.d.push(this.length);
        this.x.push(x);
        this.z.push(z);
        this.y.push(y);
        this.k.push(k);
        this.s.push(s);
    }

    /** The headings, once every sample is in (again, when a path has been carried on). */
    finish() {
        const n = this.d.length;
        this.hx.length = 0;
        this.hz.length = 0;
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1);
            const b = Math.min(n - 1, i + 1);
            const dx = this.x[b] - this.x[a];
            const dz = this.z[b] - this.z[a];
            const len = Math.hypot(dx, dz) || 1;
            this.hx.push(dx / len);
            this.hz.push(dz / len);
        }
        return this;
    }

    index(d) {
        let i = this._i;
        const last = this.d.length - 2;
        if (i > last || this.d[i] > d + 6) i = 0;
        while (i < last && this.d[i + 1] < d) i++;
        while (i > 0 && this.d[i] > d) i--;
        this._i = i;
        return i;
    }

    at(d, out = {}) {
        const i = this.index(d);
        const t = clamp((d - this.d[i]) / (this.d[i + 1] - this.d[i]), 0, 1);
        const j = i + 1;
        out.x = lerp(this.x[i], this.x[j], t);
        out.y = lerp(this.y[i], this.y[j], t);
        out.z = lerp(this.z[i], this.z[j], t);
        out.k = lerp(this.k[i], this.k[j], t);
        out.s = lerp(this.s[i], this.s[j], t);
        const hx = lerp(this.hx[i], this.hx[j], t);
        const hz = lerp(this.hz[i], this.hz[j], t);
        const len = Math.hypot(hx, hz) || 1;
        out.hx = hx / len;
        out.hz = hz / len;
        return out;
    }

    foot(d, out = {}) {
        const { treads } = this;
        let i = this._t;
        if (i >= treads.length || (i > 0 && treads[i][0] > d)) i = 0;
        while (i < treads.length && treads[i][1] < d) i++;
        this._t = i;
        if (i < treads.length && treads[i][0] <= d) {
            [out.d0, out.d1, out.y] = treads[i];
            return out;
        }
        const a = this.index(d);
        const t = clamp((d - this.d[a]) / (this.d[a + 1] - this.d[a]), 0, 1);
        out.y = lerp(this.y[a], this.y[a + 1], t);
        out.d0 = d;
        out.d1 = d;
        return out;
    }
}

const _w = {};
const _f = {};

/** Along the walk from s0 to s1 (either way), `off` metres (at life size) to the walker's right. */
export function alongWalk(walk, path, s0, s1, off = WALK.lane) {
    const dir = s1 >= s0 ? 1 : -1;
    const base = path.length;
    const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / SAMPLE));
    for (let i = 0; i <= n; i++) {
        const s = lerp(s0, s1, i / n);
        const p = walkAt(walk, s, _w);
        const o = off * p.k * dir;
        path.push(p.x + p.sx * o, p.z + p.sz * o, p.y + WALK.plank, p.k, s);
    }
    // The treads, by the share of the way from one end to the other (a bend's inside is shorter).
    const scale = (path.length - base) / Math.abs(s1 - s0 || 1);
    const lo = Math.min(s0, s1);
    const hi = Math.max(s0, s1);
    const last = spanAt(walk, hi);
    const first = spanAt(walk, lo);
    for (let m = 0; m <= last - first; m++) {
        const i = dir > 0 ? first + m : last - m;
        const { steps, run } = walk.spans[i];
        for (let j = 0; j < steps; j++) {
            const q = dir > 0 ? j : steps - 1 - j;
            const a = clamp(walk.posts[i].s + (q / steps) * run, lo, hi);
            const b = clamp(walk.posts[i].s + ((q + 1) / steps) * run, lo, hi);
            if (b - a < 1e-6) continue;
            const { y } = footing(walk, (a + b) / 2, _f);
            path.treads.push([base + (dir > 0 ? a - s0 : s0 - b) * scale, base + (dir > 0 ? b - s0 : s0 - a) * scale, y]);
        }
    }
    return path;
}

/** A cubic from (a) to (b), each { x, z } with its control beside it, heights and scale by `ground`. */
function cubic(path, a, ca, cb, b, ground, k) {
    const len = Math.hypot(b.x - a.x, b.z - a.z) * 1.15;
    const n = Math.max(4, Math.ceil(len / (SAMPLE * 0.7)));
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const q = 1 - t;
        const x = q * q * q * a.x + 3 * q * q * t * ca.x + 3 * q * t * t * cb.x + t * t * t * b.x;
        const z = q * q * q * a.z + 3 * q * q * t * ca.z + 3 * q * t * t * cb.z + t * t * t * b.z;
        path.push(x, z, ground(x, z), k);
    }
    return path;
}

/** A point of the shrine's landing: `u` metres along the walk from its middle, `o` out from the deck's middle. */
export function shrinePoint(shrine, u, o) {
    return { x: shrine.x + shrine.ax * u + shrine.ox * o, z: shrine.z + shrine.az * u + shrine.oz * o };
}

/** What a foot stands on about the shrine: the landing, or the deck beside it. */
export function shrineGround(walk) {
    const { shrine } = walk;
    return (x, z) => {
        const dx = x - shrine.x;
        const dz = z - shrine.z;
        const u = dx * shrine.ax + dz * shrine.az;
        const o = dx * shrine.ox + dz * shrine.oz;
        if (o > shrine.edge) return shrine.y;
        const deck = footing(walk, shrine.s + u, {}).y;
        // The last hand's breadth of the deck ramps to the landing's height.
        return lerp(deck, shrine.y, smooth(shrine.edge - 0.35, shrine.edge, o));
    };
}

/** Where people stand before the shrine (metres along the walk from its middle), and how far out. */
export const SHRINE_SPOTS = Object.freeze([-0.62, 0.62]);
export const SHRINE_STAND = 2.52;
/** How far from its middle the way to the shrine leaves the walk, and the way back joins it. */
const GATE = 2.12;

/** Where the way to the shrine leaves the walk, and where the way back joins it (s). */
export const shrineGate = (walk, dir, back) => walk.shrine.s + (back ? GATE : -GATE) * dir;

/** The lane of someone going `dir`, at `s`. */
function laneOf(walk, s, dir) {
    const p = walkAt(walk, s, {});
    return { x: p.x + p.sx * WALK.lane * p.k * dir, z: p.z + p.sz * WALK.lane * p.k * dir };
}

/** That, and a point `ahead` metres on along it. */
function laneFrom(walk, s, dir, ahead) {
    const at = laneOf(walk, s, dir);
    const next = laneOf(walk, s + Math.sign(ahead) * dir * SAMPLE, dir);
    const f = Math.abs(ahead) / Math.hypot(next.x - at.x, next.z - at.z);
    return [at, { x: at.x + (next.x - at.x) * f, z: at.z + (next.z - at.z) * f }];
}

/** From the walk (at s, in the lane of someone going `dir`) onto the landing, to a spot before the shrine. */
export function toShrine(walk, path, spot, dir) {
    const { shrine } = walk;
    const u1 = SHRINE_SPOTS[spot];
    const [a, ca] = laneFrom(walk, shrineGate(walk, dir, false), dir, 1.25);
    const b = shrinePoint(shrine, u1, SHRINE_STAND);
    return cubic(path, a, ca, shrinePoint(shrine, u1, SHRINE_STAND - 1.25), b, shrineGround(walk), 1);
}

/** Back from a spot before the shrine into the lane of someone going `dir`. */
export function fromShrine(walk, path, spot, dir) {
    const { shrine } = walk;
    const u0 = SHRINE_SPOTS[spot];
    const a = shrinePoint(shrine, u0, SHRINE_STAND);
    const [b, cb] = laneFrom(walk, shrineGate(walk, dir, true), dir, -1.25);
    return cubic(path, a, shrinePoint(shrine, u0 + 0.75 * dir, SHRINE_STAND - 0.9), cb, b, shrineGround(walk), 1);
}

/** Where people pray at the temple, in its own frame: three before the door, four at the foot of the steps. */
export const TEMPLE_SPOTS = Object.freeze([
    Object.freeze({ x: 0, z: 2.75 }), Object.freeze({ x: 0.82, z: 2.95 }), Object.freeze({ x: -0.82, z: 2.95 }),
    Object.freeze({ x: 2.35, z: 6.62 }), Object.freeze({ x: -2.35, z: 6.62 }),
    Object.freeze({ x: 3.75, z: 6.95 }), Object.freeze({ x: -3.75, z: 6.95 }),
]);

/** A point of the world in the pavilion's own frame. */
function atTemple(walk, { x, z }) {
    const { temple } = walk;
    const sin = Math.sin(temple.yaw);
    const cos = Math.cos(temple.yaw);
    const dx = (x - PAVILION.x) / temple.k;
    const dz = (z - PAVILION.z) / temple.k;
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

function templeCubic(walk, path, a, ca, cb, b) {
    const { temple } = walk;
    const base = path.length;
    const start = path.d.length;
    const local = (x, z) => atTemple(walk, { x, z });
    const end = walk.posts[walk.posts.length - 1];
    const ground = (x, z) => {
        const p = local(x, z);
        const h = temple.height(p.x, p.z);
        // Off the last plank onto the terrace.
        return Math.max(h, lerp(h, end.y + WALK.plank, smooth(TEMPLE.deck - 0.16, TEMPLE.deck - 0.02, p.z)));
    };
    cubic(path, temple.at(a.x, a.z), temple.at(ca.x, ca.z), temple.at(cb.x, cb.z), temple.at(b.x, b.z), ground, walkScale(walk.length));
    // The stone steps it crosses, as treads.
    let open = null;
    for (let d = base; d <= path.length; d += 0.03) {
        const p = path.at(d, _w);
        const q = local(p.x, p.z);
        const n = q.z < TEMPLE.foot && Math.abs(q.x) <= 1.5 ? Math.floor((TEMPLE.foot - q.z) / TEMPLE.stepDepth) : -1;
        const on = n >= 0 && n < TEMPLE.steps ? n : null;
        if (open && open.n !== on) {
            path.treads.push([open.d, d, open.y]);
            open = null;
        }
        if (on !== null && !open) open = { n: on, d, y: temple.height(0, TEMPLE.foot - (n + 0.5) * TEMPLE.stepDepth) };
    }
    if (open) path.treads.push([open.d, path.length, open.y]);
    path._i = Math.max(0, start - 1);
    return path;
}

/** Where the lane of someone going `dir` meets the terrace, in the pavilion's frame. */
const landing = (walk, dir) => atTemple(walk, laneOf(walk, walk.length, dir));

/** Up from the end of the walk to a place of prayer. */
export function toTemple(walk, path, spot) {
    const p = TEMPLE_SPOTS[spot];
    // (Going up, the right lane is the pavilion's own left: its x points the other way.)
    const a = landing(walk, 1);
    if (p.z < TEMPLE.edge) {
        return templeCubic(walk, path, a, { x: a.x, z: 5.6 }, { x: p.x, z: p.z + 1.6 }, p);
    }
    // (To an outer place, by behind whoever stands at the inner one.)
    if (Math.abs(p.x) > 3) return templeCubic(walk, path, a, { x: a.x, z: a.z - 0.55 }, { x: p.x * 0.62, z: p.z + 0.75 }, p);
    return templeCubic(walk, path, a, { x: a.x, z: a.z - 0.5 }, { x: p.x * 0.62, z: p.z + 0.08 }, p);
}

/** Down from a place of prayer to the walk. */
export function fromTemple(walk, path, spot) {
    const p = TEMPLE_SPOTS[spot];
    const b = landing(walk, -1);
    if (p.z < TEMPLE.edge) {
        return templeCubic(walk, path, p, { x: p.x + (p.x > 0 ? -0.3 : 0.12), z: p.z + 1.3 }, { x: b.x, z: 5.5 }, b);
    }
    if (Math.abs(p.x) > 3) return templeCubic(walk, path, p, { x: p.x * 0.62, z: p.z + 0.75 }, { x: b.x, z: b.z - 0.6 }, b);
    return templeCubic(walk, path, p, { x: p.x * 0.62, z: p.z - 0.02 }, { x: b.x, z: b.z - 0.55 }, b);
}

/**
 * Once round the pavilion on its terrace, the temple on the right hand, from one place at the foot
 * of the steps to another (points of the pavilion's frame).
 */
export function roundTemple(walk, path, from, to) {
    const { temple } = walk;
    const r = 2.2;
    const c = 5.6 - r;
    const k = walkScale(walk.length);
    const pts = [[from.x, from.z]];
    // (An outer place is met before the last corner is quite round.)
    const outer = to.x > 3;
    if (from.x > -1) pts.push([lerp(from.x, -2.6, 0.33), 6.62], [lerp(from.x, -2.6, 0.67), 6.6]);
    pts.push([-2.95, 6.38]);
    // The corners as they are met: front, back, back, front.
    const arcs = [
        (q, w) => [-c - r * q, c + r * w], (q, w) => [-c - r * w, -c - r * q],
        (q, w) => [c + r * q, -c - r * w], (q, w) => [c + r * w, c + r * q],
    ];
    arcs.forEach((arc, n) => {
        for (let i = n === 0 ? 1 : 0; i <= 5; i++) {
            const t = (i / 5) * Math.PI * 0.5;
            if (n === 3 && i > (outer ? 3 : 4)) break;
            const p = arc(Math.sin(t), Math.cos(t));
            // The straights are cut as fine as the corners, or the line through them would loop.
            const last = pts[pts.length - 1];
            const cuts = Math.round(Math.hypot(p[0] - last[0], p[1] - last[1]) / 0.75);
            for (let j = 1; j < cuts; j++) pts.push([lerp(last[0], p[0], j / cuts), lerp(last[1], p[1], j / cuts)]);
            pts.push(p);
        }
    });
    if (!outer) pts.push([3.15, 6.25]);
    pts.push([to.x, to.z]);
    // A smooth line through them.
    const n = pts.length;
    const w = {};
    for (let i = 0; i < n - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(n - 1, i + 2)];
        const m = Math.max(2, Math.ceil((Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) * temple.k) / 0.5));
        const through = (h, t) => 0.5 * (2 * p1[h] + (p2[h] - p0[h]) * t + (2 * p0[h] - 5 * p1[h] + 4 * p2[h] - p3[h]) * t * t
            + (3 * p1[h] - p0[h] - 3 * p2[h] + p3[h]) * t * t * t);
        for (let j = i ? 1 : 0; j <= m; j++) {
            temple.at(through(0, j / m), through(1, j / m), w);
            path.push(w.x, w.z, temple.y, k);
        }
    }
    return path;
}
