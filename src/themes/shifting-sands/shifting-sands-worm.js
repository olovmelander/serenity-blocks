/**
 * Shifting Sands — the worm.
 *
 * The worm is ONE tube mesh animated entirely in the vertex shader: every vertex knows its body
 * coordinate σ (0 = the maw, 1 = the tail) and its angle θ around the body; the body follows the
 * head's own path, so the arch is always a single continuous motion.
 *
 * The breach path is a tall half-ellipse in the vertical plane through the breach site, along the
 * heading D:  P(φ) = O + D·(a·sin φ) + Y·(b·cos φ − k),  φ ∈ [−φ₀, φ₀],  b·cos φ₀ = k.
 * The head sweeps φ at constant rate; a body point sits at φ_head − σ·Lφ. Whatever is below the
 * sand is hidden by the opaque dunes (depth test), so the worm rises out of and plunges back into
 * the erg with no clipping logic.
 *
 * The erg is not flat, so the two feet of the arch are solved against the real sand: φ_up and
 * φ_down are where the centre line crosses the dune surface, and each foot carries its sand height
 * and local slope. The dune shader builds a well there (a bulge that bursts into a rim, then a
 * crater that fills) and the FX layer throws sand from exactly that point.
 *
 * Geometry: a short inner tube (the throat, normals inward, ringed with teeth), a flared
 * lip, then the segmented outer body tapering to a pointed tail. Skin: annular plates with dark
 * creases, a sand-dusted back, dusty ochre-grey hide, the twin-sun light, violet sky fill and a
 * strong backlit rim.
 *
 * The WormDirector (CPU) owns the schedule and the sites. A breach can happen anywhere in the
 * visible erg — any azimuth inside the lens, near or far, travelling any way across the view —
 * as long as it is clear of the rock, not hidden behind a formation and not behind the gameplay
 * board. Two worms can be live at once: slot 0 is the idle worm (a cycle of sign → breach →
 * settle), slot 1 the summoned one (a Quad), so answering a Quad never cuts a breach short.
 * Every slot is closed-form in the world clock, from the first tremor of the sign to the last
 * drifting dust of the settle: nothing switches off in a single frame.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    cross,
    dot,
    float,
    floor,
    fract,
    frontFacing,
    fwidth,
    max,
    min,
    mix,
    normalize,
    pow,
    select,
    sin,
    smoothstep,
    step,
    uniformArray,
    vec2,
    vec3,
    vec4,
    vertexStage,
} from 'three/tsl';
import { REST_RIG } from './shifting-sands-composition.js';
import { mulberry32, ssHash21, ssTexNoise } from './shifting-sands-tsl.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Worm slots: the idle worm and the summoned one can be above the sand together. */
export const WORM_SLOTS = 2;
export const SLOT_IDLE = 0;
export const SLOT_SUMMONED = 1;
/** Far worms a perfect clear calls up along the horizon: bodies only (they mark no sand here). */
export const FAR_WORMS = 3;
/** Every body the one worm mesh can draw: the two of the erg, then the far ones. */
export const WORM_BODIES = WORM_SLOTS + FAR_WORMS;

// ── The breach path (CPU twin of the vertex shader) ─────────────────────────────

/** φ₀: where the ellipse meets its nominal surface. */
export function surfaceAngle(b, k) {
    return Math.acos(Math.min(1, Math.max(-1, k / b)));
}

/** Point on the breach path at angle φ (into `out`). */
export function breachPoint(br, phi, out) {
    const s = Math.sin(phi);
    const c = Math.cos(phi);
    out.x = br.ox + br.dx * br.a * s;
    out.y = br.oy + br.b * c - br.k;
    out.z = br.oz + br.dz * br.a * s;
    return out;
}

/** Body-length in path angle: the body covers `length` world units at the arch's mean radius. */
export function bodyAngleSpan(br) {
    const mean = Math.sqrt((br.a * br.a + br.b * br.b) / 2);
    return br.length / mean;
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (e0, e1, x) => {
    const k = clamp01((x - e0) / (e1 - e0));
    return k * k * (3 - 2 * k);
};

/**
 * How a breach is drawn. dist: distance from the rest camera; lean: degrees the travel direction
 * turns toward the camera from a pure crossing (negative = away); leap: 0 a tall hoop → 1 a long
 * low leap; scale: size multiplier; lead: seconds of worm sign before the head breaks the sand.
 */
export const BREACH_STYLES = Object.freeze({
    idle: Object.freeze({
        dist: [760, 3300], lean: [-15, 67], leap: [0, 1], scale: 1, lead: 13, signSpeed: 62, departSpeed: 62,
    }),
    summoned: Object.freeze({
        dist: [820, 1250], lean: [37, 65], leap: [0, 0.55], scale: 1.45, lead: 1.6, signSpeed: 380, departSpeed: 110,
    }),
    // The far worms a perfect clear calls up: giants out by the horizon, crossing the view, quick
    // for their size so the whole chorus is over in a quarter of a minute. They leave no sign.
    far: Object.freeze({
        dist: [3300, 4900],
        lean: [-28, 28],
        leap: [0.1, 0.7],
        scale: 2.1,
        pace: 1.75,
        lead: 0,
        signSpeed: 62,
        departSpeed: 62,
    }),
});
/** Seconds between the far worms of a chorus breaking the sand. */
export const CHORUS_STAGGER = 1.5;

/** Seconds the worm sign travels before the head breaks the surface. */
export const SIGN_LEAD = Object.freeze({ idle: BREACH_STYLES.idle.lead, summoned: BREACH_STYLES.summoned.lead });
/** Idle cycle length (s): sign + breach + settle + quiet. */
export const IDLE_PERIOD = 52;
/** The first idle cycle starts this long after the scene starts (so the opening frames are calm). */
export const IDLE_OFFSET = 6;
/** Each idle breach starts up to this many seconds late, so the worm does not keep time. */
export const IDLE_JITTER = 9;
/**
 * Seconds the sand keeps moving after the tail has gone under: the wells collapse and fill, the
 * dust drifts off downwind and the sign travels on. Every envelope reaches zero inside it.
 */
export const SETTLE = 9;
/** A summons that arrives while the last summoned worm's dust still hangs fades that dust first. */
export const RESUMMON_FADE = 0.9;

/** The body is drawn from just before the maw breaks the sand until just after the tail is under. */
const SHOW_LEAD = 0.45;
const SHOW_TAIL = 0.3;
/** Path angle kept free between tail and head, so the buried head never laps the arch. */
const LOOP_MARGIN = 0.5;
/** Seconds the departing sign travels on after the dive. */
const DEPART = 6.5;
/** Site rules. */
const MIN_FOOT_DIST = 560;
const MAX_DURATION = 21;
const PICK_TRIES = 36;
const DEFAULT_HALF_AZ = 36;
const EDGE_MARGIN = 4;
/** Width in degrees for a crosswise leap. Tall screens also allow head-on passes. */
const MIN_ZONE = 7;
/** Sightline march step (world units): a third of the smallest dune that can hide a foot. */
const SIGHT_STEP = 70;

/** One breach shape from a seeded generator, at an azimuth inside [az0, az1]. */
function drawShape(style, rand, az0, az1) {
    const az = lerp(az0, az1, rand());
    const dist = style.dist[0] * (style.dist[1] / style.dist[0]) ** rand();
    const side = rand() < 0.5 ? -1 : 1;
    const lean = lerp(style.lean[0], style.lean[1], rand());
    const leap = lerp(style.leap[0], style.leap[1], rand());
    // Far worms are giants, so the arch still reads at the horizon.
    const scale = style.scale * Math.min(1.5, Math.max(0.86, (dist / 1300) ** 0.42));
    const b = lerp(252, 212, leap) * (0.92 + 0.16 * rand()) * scale;
    const a = lerp(104, 214, leap) * (0.9 + 0.2 * rand()) * scale;
    const R = (26 + 8 * rand()) * scale;
    return {
        az,
        dist,
        heading: az + side * (90 + lean),
        a,
        b,
        k: b * lerp(0.2, 0.44, leap),
        R,
        length: R * (19 + 4 * rand()),
        speed: (74 + 18 * rand()) * Math.sqrt(scale) * (style.pace ?? 1),
    };
}

/** Height of the path's centre line above the sand at angle φ. */
function clearance(br, phi, groundAt, p) {
    breachPoint(br, phi, p);
    return p.y - groundAt(p.x, p.z);
}

/**
 * Walk down the arch to the first point under the sand, then bisect. The walk starts a little
 * above the nominal foot (the dunes are far lower than the arch), or at the apex if a dune
 * already stands that high.
 */
function pierceAngle(br, dir, groundAt, p) {
    const limit = Math.PI * 0.7;
    const dPhi = 0.05;
    let hi = Math.max(0, br.phi0 - 0.55);
    if (clearance(br, dir * hi, groundAt, p) <= 0) hi = 0;
    let lo = -1;
    for (let phi = hi + dPhi; phi <= limit; phi += dPhi) {
        if (clearance(br, dir * phi, groundAt, p) <= 0) {
            lo = phi;
            break;
        }
        hi = phi;
    }
    if (lo < 0) return null;
    for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (clearance(br, dir * mid, groundAt, p) > 0) hi = mid;
        else lo = mid;
    }
    return dir * (lo + hi) * 0.5;
}

/** A foot of the arch: the point where the body pierces the sand, with the local slope. */
function footAt(br, phi, groundAt) {
    const p = breachPoint(br, phi, { x: 0, y: 0, z: 0 });
    const e = Math.max(24, br.R);
    let gx = (groundAt(p.x + e, p.z) - groundAt(p.x - e, p.z)) / (2 * e);
    let gz = (groundAt(p.x, p.z + e) - groundAt(p.x, p.z - e)) / (2 * e);
    const steep = Math.hypot(gx, gz);
    if (steep > 0.7) {
        gx *= 0.7 / steep;
        gz *= 0.7 / steep;
    }
    return {
        x: p.x, y: groundAt(p.x, p.z), z: p.z, gx, gz,
    };
}

/**
 * The plan of a breach before it is seated on the sand: the site, the heading, the arch, and its
 * two feet where they would stand on level ground (enough to test every rule about where a worm
 * may be, without sampling the dunes).
 * @param {object} shape  { az, dist, heading, a, b, k, R, length, speed } (degrees, world units)
 * @param {number} t0     time the head breaks the surface
 */
function draftBreach(shape, t0) {
    const az = shape.az * DEG;
    const ox = Math.sin(az) * shape.dist;
    const oz = -Math.cos(az) * shape.dist;
    const hd = shape.heading * DEG;
    const dx = Math.sin(hd);
    const dz = -Math.cos(hd);
    const br = {
        t0,
        az: shape.az,
        dist: shape.dist,
        ox,
        oz,
        oy: 0,
        dx,
        dz,
        a: shape.a,
        b: shape.b,
        k: shape.k,
        R: shape.R,
        length: shape.length,
        speed: shape.speed,
    };
    br.phi0 = surfaceAngle(br.b, br.k);
    const reach = br.a * Math.sin(br.phi0);
    br.up = {
        x: ox - dx * reach, y: 0, z: oz - dz * reach, gx: 0, gz: 0,
    };
    br.down = {
        x: ox + dx * reach, y: 0, z: oz + dz * reach, gx: 0, gz: 0,
    };
    br.seated = null; // not yet on the sand
    br.leadTime = 0;
    br.signSpeed = 62;
    br.departSpeed = 62;
    br.summoned = false;
    return br;
}

/** Seat a drafted breach on the real sand: solve its feet and its timing. */
function seatBreach(br, groundAt) {
    // The nominal surface sits at the mean sand height of the two feet...
    const gUp = groundAt(br.up.x, br.up.z);
    const gDown = groundAt(br.down.x, br.down.z);
    br.oy = (gUp + gDown) / 2;
    br.footDrop = Math.abs(gUp - gDown);
    // ...and the real feet are where the centre line crosses the dunes.
    const p = { x: 0, y: 0, z: 0 };
    const up = pierceAngle(br, -1, groundAt, p);
    const down = pierceAngle(br, 1, groundAt, p);
    br.seated = up !== null && down !== null;
    br.phiUp = up ?? -br.phi0;
    br.phiDown = down ?? br.phi0;
    br.up = footAt(br, br.phiUp, groundAt);
    br.down = footAt(br, br.phiDown, groundAt);

    const mean = Math.sqrt((br.a * br.a + br.b * br.b) / 2);
    const arc = br.phiDown - br.phiUp;
    br.span = Math.min(bodyAngleSpan(br), TAU - LOOP_MARGIN - arc);
    br.length = br.span * mean;
    br.omega = br.speed / mean;
    /** Seconds from the head breaking the sand to: the head diving, the tail leaving the hole. */
    br.tDown = arc / br.omega;
    br.tOut = br.span / br.omega;
    /** ...and to the tail going under. The sand settles for SETTLE seconds after that. */
    br.duration = br.tDown + br.tOut;
    return br;
}

/**
 * Builds a concrete breach (site, heading, feet, timing) from a shape.
 * @param {object} shape  { az, dist, heading, a, b, k, R, length, speed } (degrees, world units)
 * @param {number} t0     time the head breaks the surface
 * @param {(x:number, z:number) => number} groundAt
 */
export function makeBreach(shape, t0, groundAt) {
    return seatBreach(draftBreach(shape, t0), groundAt);
}

// ── One slot, resolved at time t (closed form) ──────────────────────────────────

function makeSlotState() {
    const well = () => ({
        x: 0, z: 0, radius: 1, width: 1, rim: 0, bulge: 0, crater: 0, scar: 0,
    });
    return {
        breach: null, // the live breach (sign → breach → settle) or null
        phiHead: 0, // the path clock: linear in time through the whole life of the breach
        show: 0, // 1 while any of the body can be above the sand
        open: 0,
        fade: 1,
        fx: false, // sand pools live
        sign: {
            x: 0, z: 0, dx: 1, dz: 0, wake: 1, strength: 0,
        },
        wells: [well(), well()], // 0: where it comes up, 1: where it goes down
        ring: {
            x: 0, z: 0, t0: -100, strength: 0,
        },
        rumble: 0,
    };
}

function clearSlot(st) {
    st.breach = null;
    st.show = 0;
    st.open = 0;
    st.fade = 1;
    st.fx = false;
    st.sign.strength = 0;
    st.ring.strength = 0;
    st.rumble = 0;
    for (let i = 0; i < 2; i++) {
        const w = st.wells[i];
        w.rim = 0;
        w.bulge = 0;
        w.crater = 0;
        w.scar = 0;
    }
    return st;
}

/** True while a breach owns its slot at time t (sign, breach or settle). */
export function breachLive(br, t) {
    return br !== null && t > br.t0 - br.leadTime && t < br.t0 + br.duration + SETTLE;
}

/**
 * Resolve one breach at time t into a slot state. `fade` scales everything that would otherwise
 * be cut (a re-summons over the last worm's settling dust).
 */
export function resolveBreach(br, t, st, fade = 1) {
    clearSlot(st);
    if (!breachLive(br, t)) return st;
    const local = t - br.t0;
    const end = br.duration + SETTLE;
    const big = br.summoned;
    const { R } = br;
    st.breach = br;
    st.fade = fade;
    st.phiHead = br.phiUp + local * br.omega;
    st.show = local > -SHOW_LEAD && local < br.duration + SHOW_TAIL ? 1 : 0;
    st.fx = local > -0.5;
    // The maw opens as it rears and closes as it dives.
    const u = local / Math.max(1e-3, br.tDown);
    st.open = ss(0.04, 0.24, u) * (1 - ss(0.54, 0.75, u));

    const sinceOut = local - br.tOut; // the tail has left the hole it came up through
    const sinceHit = local - br.tDown; // the maw has struck the sand
    const under = local - br.duration; // the tail has gone under

    // ── Worm sign: a mound racing in to the emergence, and travelling on after the dive ──
    const sg = st.sign;
    sg.dx = br.dx;
    sg.dz = br.dz;
    if (local < 0.5) {
        const run = (local + br.leadTime) * br.signSpeed;
        const togo = -local * br.signSpeed;
        sg.x = br.up.x - br.dx * togo;
        sg.z = br.up.z - br.dz * togo;
        sg.wake = Math.max(1, Math.min(520, run));
        sg.strength = Math.min(1, (local + br.leadTime) / 1.5) * clamp01((0.5 - local) / 0.7)
            * (big ? 1.25 : 0.85) * fade;
    } else if (under > -0.6 && under < DEPART - 0.6) {
        const s = under + 0.6;
        const run = s * br.departSpeed;
        sg.x = br.down.x + br.dx * run;
        sg.z = br.down.z + br.dz * run;
        sg.wake = Math.max(1, Math.min(520, run));
        sg.strength = ss(0, 1.4, s) * (1 - ss(DEPART - 2.6, DEPART, s)) * (big ? 0.85 : 0.7) * fade;
    }

    // ── The wells: the sand around each foot of the arch ──
    // Far wells are broadened so the terrain grid still resolves them.
    const width = Math.max(R * 0.6, br.dist * 0.02);
    const radius = Math.max(R * 1.5, width * 1.4);
    const lift = (R * 0.6 * (R * 0.6)) / width; // a broader mound is a lower one
    const scarFade = (1 - ss(end - 3.5, end - 0.2, local)) * fade;
    const up = st.wells[0];
    up.x = br.up.x;
    up.z = br.up.z;
    up.radius = radius;
    up.width = width;
    // The sand domes over the rising maw, bursts into a rim, slumps when the tail has left and
    // leaves a crater that fills.
    up.bulge = R * 0.5 * ss(-1.5, -0.05, local) * (1 - ss(0, 0.9, local)) * fade;
    up.rim = lift * 1.05 * ss(-0.15, 1, local) * (1 - 0.8 * ss(-0.4, 2.8, sinceOut))
        * (1 - ss(2.2, 7.5, sinceOut)) * fade;
    up.crater = R * 0.5 * ss(-0.5, 0.6, sinceOut) * (1 - ss(1, 7, sinceOut)) * fade;
    up.scar = ss(-0.2, 0.8, local) * scarFade;
    const dn = st.wells[1];
    dn.x = br.down.x;
    dn.z = br.down.z;
    dn.radius = radius;
    dn.width = width;
    // The maw strikes: a rim is thrown up, held while the body pours in, then the hole closes
    // over the tail — the rim slumps inward and the crater fills.
    dn.bulge = 0;
    dn.rim = lift * ss(-0.05, 0.9, sinceHit) * (1 - 0.8 * ss(-0.5, 2.8, under)) * (1 - ss(2.2, 7.5, under)) * fade;
    dn.crater = R * 0.55 * ss(-0.7, 0.5, under) * (1 - ss(1, 7, under)) * fade;
    dn.scar = ss(0, 0.8, sinceHit) * scarFade;

    // ── One ground wave per event: the burst, then the strike ──
    const rg = st.ring;
    const struck = local >= br.tDown;
    const foot = struck ? br.down : br.up;
    rg.x = foot.x;
    rg.z = foot.z;
    rg.t0 = br.t0 + (struck ? br.tDown : 0);
    rg.strength = (big ? 2 : 1.1) * Math.min(1.6, R / 30) * fade;

    // ── Rumble: the sign, the body grinding through the sand, the kick of the strike ──
    const near = Math.min(1.3, Math.max(0.3, 1100 / br.dist));
    const grindUp = ss(-0.3, 0.3, local) * (1 - ss(0, 2, sinceOut));
    const grindDown = ss(-0.2, 0.2, sinceHit) * (1 - ss(0, 2.5, under));
    const kick = sinceHit > 0 ? Math.exp(-sinceHit * 1.6) : 0;
    st.rumble = near * fade * Math.max(
        sg.strength * (big ? 1 : 0.25),
        (big ? 0.8 : 0.2) * Math.max(grindUp, grindDown) + (big ? 0.5 : 0.15) * kick,
    );
    return st;
}

// ── Director ────────────────────────────────────────────────────────────────────

export class WormDirector {
    /**
     * @param {(x:number, z:number) => number} groundAt  sand height
     * @param {object} [opts]
     * @param {Array<{x:number, z:number, r:number, solid:number, h:number}>} [opts.obstacles] rock
     * @param {number} [opts.salt]     varies the sequence of sites (0 = the reference sequence)
     * @param {boolean} [opts.capture] deterministic captures: re-pick as soon as the view changes
     * @param {{x:number, y:number, z:number}} [opts.eye] the rest camera: both feet of a breach
     *        must be in its sight (no dune ridge in front of them)
     */
    constructor(groundAt, {
        obstacles = [], salt = 0, capture = false, eye = null,
    } = {}) {
        this.groundAt = groundAt;
        this.obstacles = obstacles;
        this.eye = eye;
        this.salt = salt >>> 0;
        this.capture = capture;
        this.view = { halfAz: DEFAULT_HALF_AZ, bands: [] };
        this.viewEpoch = 0;
        this.pinned = null;
        this.summoned = null;
        this.summonedAt = -Infinity;
        this.summonCount = 0;
        this.fading = null; // { br, cutAt }: the last summoned worm's dust, fading under a new summons
        this.apart = null; // a worm already above the sand: the one being drawn keeps its distance
        this.apartList = null; // ...or several (the far worms of one chorus)
        this.pickStyle = null; // the style being drawn (the far worms' feet need not be in sight)
        this.skipCycle = -1;
        this._idle = null; // { cycle, epoch, br }
        this.chorus = []; // the far worms of the last perfect clear
        this.chorusCount = 0;
        this.state = {
            slots: Array.from({ length: WORM_SLOTS }, makeSlotState),
            far: Array.from({ length: FAR_WORMS }, makeSlotState),
            rumble: 0,
        };
    }

    reset() {
        this.summoned = null;
        this.summonedAt = -Infinity;
        this.summonCount = 0;
        this.fading = null;
        this.skipCycle = -1;
        this.chorus = [];
        this.chorusCount = 0;
    }

    /**
     * What the lens shows: the half-angle of the horizontal field (degrees) and the azimuth bands
     * covered by the gameplay boards and the HUD (degrees, [from, to]).
     */
    setView({ halfAz = this.view.halfAz, bands = this.view.bands } = {}) {
        const v = this.view;
        const same = Math.abs(halfAz - v.halfAz) < 0.05 && bands.length === v.bands.length
            && bands.every((b, i) => Math.abs(b[0] - v.bands[i][0]) < 0.05 && Math.abs(b[1] - v.bands[i][1]) < 0.05);
        if (same) return;
        this.view = { halfAz, bands: bands.map((b) => [b[0], b[1]]) };
        this.viewEpoch += 1;
    }

    /** Debug / captures: hold the idle breach at a site ({ az, dist, heading, leap }), or null. */
    setPinned(pin) {
        this.pinned = pin || null;
        this._idle = null;
    }

    /** Allow head-on passes beside a phone well or between multiple players. */
    get narrowLanes() {
        return this.view.halfAz < 26 || this.view.bands.length >= 3;
    }

    /**
     * The stretches of azimuth the boards and the HUD leave in view (degrees). With no board on
     * screen that is the whole lens.
     */
    freeZones() {
        const narrow = this.narrowLanes;
        const lim = Math.max(1, this.view.halfAz - (narrow ? 0.6 : EDGE_MARGIN));
        let zones = [[-lim, lim]];
        const { bands } = this.view;
        for (let i = 0; i < bands.length; i++) {
            const [b0, b1] = bands[i];
            const next = [];
            for (let j = 0; j < zones.length; j++) {
                const [z0, z1] = zones[j];
                if (b1 <= z0 || b0 >= z1) {
                    next.push(zones[j]);
                } else {
                    if (b0 > z0) next.push([z0, b0]);
                    if (b1 < z1) next.push([b1, z1]);
                }
            }
            zones = next;
        }
        zones = zones.filter((z) => z[1] - z[0] >= (narrow ? 1.15 : MIN_ZONE));
        return zones.length ? zones : [[-lim, lim]];
    }

    /** Fraction of the arch (as seen from the camera) that sits behind a board or the HUD. */
    hiddenFraction(br) {
        const { bands } = this.view;
        if (!bands.length) return 0;
        const rel = (Math.atan2(br.dx, -br.dz) / DEG - br.az) * DEG;
        const half = Math.atan2(br.a * Math.sin(br.phi0) * Math.abs(Math.sin(rel)) + br.R, br.dist) / DEG;
        const a0 = br.az - half;
        const a1 = br.az + half;
        let covered = 0;
        for (let i = 0; i < bands.length; i++) {
            covered += Math.max(0, Math.min(a1, bands[i][1]) - Math.max(a0, bands[i][0]));
        }
        return Math.min(1, covered / Math.max(1e-3, a1 - a0));
    }

    /** True when no dune rises into the sightline from the eye to a point. */
    sees(x, y, z) {
        const e = this.eye;
        if (!e) return true;
        const steps = Math.max(6, Math.ceil(Math.hypot(x - e.x, z - e.z) / SIGHT_STEP));
        for (let i = 1; i < steps; i++) {
            const s = i / steps;
            if (this.groundAt(e.x + (x - e.x) * s, e.z + (z - e.z) * s) > e.y + (y - e.y) * s) return false;
        }
        return true;
    }

    /**
     * 0 when a breach may happen as drawn; otherwise how badly it breaks the site rules. A draft
     * (not yet seated) is judged on where it stands; a seated breach also on how it sits.
     */
    faults(br) {
        let f = 0;
        const seated = br.seated !== null;
        if (seated) {
            if (!br.seated) f += 8;
            if (br.duration > MAX_DURATION && this.pickStyle !== BREACH_STYLES.far) f += 3;
            if (br.footDrop > br.k * 0.8) f += 2;
        }
        const edge = (this.view.halfAz - 1.5) * DEG;
        const feet = [br.up, br.down];
        for (let i = 0; i < 2; i++) {
            const p = feet[i];
            if (Math.hypot(p.x, p.z) < MIN_FOOT_DIST) f += 4;
            if (Math.abs(Math.atan2(p.x, -p.z)) > edge) f += 2;
        }
        const ux = br.ox / br.dist;
        const uz = br.oz / br.dist;
        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            const reach = o.r + br.R * 2.4;
            if (Math.hypot(br.up.x - o.x, br.up.z - o.z) < reach
                || Math.hypot(br.down.x - o.x, br.down.z - o.z) < reach
                || Math.hypot(br.ox - o.x, br.oz - o.z) < reach) f += 6;
            // A tall formation between the camera and the arch hides it.
            const along = o.x * ux + o.z * uz;
            if (along > 0 && along < br.dist && o.h > (br.b - br.k) * 0.6
                && Math.abs(o.x * uz - o.z * ux) < o.solid + br.R) f += 5;
        }
        // Worms at once each get their own stretch of erg (and of the screen).
        const others = this.apartList || (this.apart ? [this.apart] : null);
        for (let i = 0; others && i < others.length; i++) {
            const other = others[i];
            if (Math.hypot(br.ox - other.ox, br.oz - other.oz) < (br.a + other.a) * 1.6 + 260) f += 3;
            const gap = Math.abs(br.az - other.az);
            if (gap < 12) f += 2;
            if (this.pickStyle === BREACH_STYLES.far && gap < 10) f += 7 * (1 - gap / 10);
        }
        // The boards and the HUD: both feet stand clear beside them, and at most half the arch
        // passes behind.
        const { bands } = this.view;
        for (let i = 0; i < 2 && bands.length; i++) {
            const p = feet[i];
            const az = Math.atan2(p.x, -p.z) / DEG;
            const pad = Math.atan2(br.R * 1.6, Math.hypot(p.x, p.z)) / DEG + 0.5;
            for (let j = 0; j < bands.length; j++) {
                if (az > bands[j][0] - pad && az < bands[j][1] + pad) f += 3;
            }
        }
        const hidden = this.hiddenFraction(br);
        if (hidden > 0.5) f += 1 + hidden * 4;
        // The sand is the show: where the worm comes up and where it goes down must be in view
        // (the sightline march is the costly rule, so it runs only on otherwise good sites).
        // (A far worm is its arch against the sky: its feet may stand behind the far dunes.)
        if (f === 0 && seated && this.pickStyle !== BREACH_STYLES.far) {
            for (let i = 0; i < 2; i++) {
                const p = feet[i];
                if (!this.sees(p.x, p.y + br.R * 0.5, p.z)) f += 1.5;
            }
        }
        return f;
    }

    /**
     * The first admissible breach from a seeded stream (or the least bad of the tries). The zone
     * is drawn first, by width, so a narrow strip of open erg beside the HUD gets its share of
     * worms instead of losing every draw to the wide side.
     */
    pick(style, rand, t0) {
        this.pickStyle = style;
        let zones = this.freeZones();
        // Keep the jaws inside the frame when a full row of wells only
        // leaves slivers at the edges. Interior gaps give the head more sky.
        if (style === BREACH_STYLES.summoned && this.view.bands.length >= 3) {
            const limit = this.view.halfAz - EDGE_MARGIN;
            const inside = zones.filter(([lo, hi]) => hi - lo >= 5 || (lo > -limit && hi < limit));
            if (inside.length) zones = inside;
        }
        const widths = zones.map((z) => z[1] - z[0]);
        const total = widths.reduce((sum, width) => sum + width, 0);
        const zoneAt = (u) => {
            let left = u * total;
            for (let i = 0; i < zones.length - 1; i++) {
                if (left < widths[i]) return zones[i];
                left -= widths[i];
            }
            return zones[zones.length - 1];
        };
        const home = zoneAt(rand());
        const dress = (br) => {
            br.leadTime = style.lead;
            br.signSpeed = style.signSpeed;
            br.departSpeed = style.departSpeed;
            br.summoned = style === BREACH_STYLES.summoned;
            return br;
        };
        const pin = style === BREACH_STYLES.idle ? this.pinned : null;
        let best = null;
        let bestFault = Infinity;
        for (let i = 0; i < PICK_TRIES; i++) {
            // Most of the tries belong to the drawn zone; the rest go wherever there is room.
            const zone = i < PICK_TRIES * 0.7 ? home : zoneAt(rand());
            const shape = drawShape(style, rand, zone[0], zone[1]);
            if (pin) {
                const leap = pin.leap ?? 0.3;
                Object.assign(shape, {
                    az: pin.az ?? shape.az,
                    dist: pin.dist ?? shape.dist,
                    heading: pin.heading ?? shape.heading,
                    a: lerp(104, 214, leap),
                    b: lerp(252, 212, leap),
                    k: lerp(252, 212, leap) * lerp(0.2, 0.44, leap),
                    R: pin.R ?? 30,
                });
                shape.length = shape.R * 20.5;
                shape.speed = 80;
                return dress(makeBreach(shape, t0, this.groundAt));
            }
            // If a crosswise leap would disappear behind a well, foreshorten
            // it instead. Keep its silhouette, including the open jaws, in the gap.
            const width = zone[1] - zone[0];
            if (width < 13 && this.narrowLanes) {
                shape.az = (zone[0] + zone[1]) * 0.5;
                const lean = Math.asin(Math.min(0.78, (width * DEG * shape.dist * 0.22) / shape.a));
                shape.heading = shape.az + 180 + Math.sign(shape.az) * (lean / DEG) * (0.72 + rand() * 0.28);
                shape.R = Math.min(shape.R, Math.max(15, shape.dist * DEG * width * 0.37));
                shape.a *= 0.8;
                // Four wells can leave less space than the spread of the jaws.
                // Let the summoned head clear the nameplates at the turn.
                if (width < 5 && this.view.bands.length >= 3 && style === BREACH_STYLES.summoned) {
                    const depth = shape.dist * Math.cos(shape.az * DEG);
                    shape.b = shape.k + REST_RIG.clearance + 0.275 * depth;
                    shape.R = Math.max(shape.R, depth * 0.026);
                }
                shape.length = Math.min(shape.length, shape.R * 27);
            }
            // Where it stands is cheap to judge; only a draft that passes is seated on the dunes.
            const br = draftBreach(shape, t0);
            let fault = this.faults(br);
            if (fault === 0) {
                fault = this.faults(seatBreach(br, this.groundAt));
                if (fault === 0) return dress(br);
            }
            if (fault < bestFault) {
                best = br;
                bestFault = fault;
            }
        }
        return dress(best.seated === null ? seatBreach(best, this.groundAt) : best);
    }

    idleBreach(cycle, t = -Infinity) {
        const e = this._idle;
        if (e && e.cycle === cycle) {
            // A view change re-picks a breach that has not begun (always, for captures).
            const begun = !this.capture && t >= e.br.t0 - e.br.leadTime;
            if (e.epoch === this.viewEpoch || begun) return e.br;
        }
        const style = BREACH_STYLES.idle;
        const rand = mulberry32((Math.imul(cycle + 1, 0x9e3779b1) ^ this.salt) >>> 0);
        const br = this.pick(style, rand, 0);
        const slack = IDLE_PERIOD - style.lead - br.duration - SETTLE - 1;
        const late = Math.max(0, Math.min(IDLE_JITTER, slack)) * rand();
        br.t0 = IDLE_OFFSET + cycle * IDLE_PERIOD + style.lead + late;
        this._idle = { cycle, epoch: this.viewEpoch, br };
        return br;
    }

    /**
     * A Quad: the worm comes for the drum. Refused only while the last summoned worm is
     * still above the sand; if its dust is still settling, that fades out under the new sign.
     */
    summon(t) {
        const cur = this.summoned;
        if (cur && t < cur.t0 + cur.duration + 1.5) return false;
        this.fading = cur && breachLive(cur, t) ? { br: cur, cutAt: t } : null;
        this.summonCount += 1;
        const style = BREACH_STYLES.summoned;
        const rand = mulberry32((Math.imul(this.summonCount, 0x85ebca6b) ^ this.salt ^ 0x5bd1e995) >>> 0);
        // The new sign starts once the old dust has faded, so the slot changes hands at zero.
        const wait = this.fading ? RESUMMON_FADE : 0;
        // If the idle worm is up (or about to be), the summoned one rises somewhere else.
        const idle = this._idle && this._idle.cycle !== this.skipCycle ? this._idle.br : null;
        this.apart = idle && t > idle.t0 - idle.leadTime && t < idle.t0 + idle.duration + 3 ? idle : null;
        this.summoned = this.pick(style, rand, t + wait + style.lead);
        this.apart = null;
        this.summonedAt = t;
        return true;
    }

    /**
     * A perfect clear: the deep erg answers. Far worms rise along the horizon one after another,
     * each in its own stretch of it. Returns their breaches (for the dust at their feet).
     */
    summonChorus(t) {
        const style = BREACH_STYLES.far;
        this.chorusCount += 1;
        const made = [];
        this.apart = null;
        for (let i = 0; i < FAR_WORMS; i++) {
            const seed = Math.imul(this.chorusCount * 7 + i + 1, 0xc2b2ae35) ^ this.salt ^ 0x27d4eb2f;
            const rand = mulberry32(seed >>> 0);
            this.apartList = made;
            made.push(this.pick(style, rand, t + 0.9 + i * CHORUS_STAGGER + rand() * 0.4));
        }
        this.apartList = null;
        this.chorus = made;
        return made;
    }

    /** Where the summoned worm will break the surface (for the dust geyser that heralds it). */
    summonedEmergence() {
        const br = this.summoned;
        return br ? br.up : { x: 0, y: 0, z: 0 };
    }

    /** Resolve both worms at time t (closed form in t and the summons timestamps). */
    update(t) {
        const { slots } = this.state;
        // ── Slot 1: the summoned worm (the last one's dust fades out under a new summons) ──
        const sm = this.summoned;
        const fd = this.fading;
        if (fd && t < fd.cutAt + RESUMMON_FADE) {
            resolveBreach(fd.br, t, slots[SLOT_SUMMONED], 1 - ss(0, RESUMMON_FADE, t - fd.cutAt));
        } else {
            resolveBreach(sm, t, slots[SLOT_SUMMONED]);
        }
        // ── Slot 0: the idle cycle ──
        let idle = null;
        if (t >= IDLE_OFFSET) {
            const cycle = Math.floor((t - IDLE_OFFSET) / IDLE_PERIOD);
            idle = this.idleBreach(cycle, t);
            // A summons that lands before an idle sign has begun keeps that cycle quiet: the
            // Quad has the erg to itself. A breach already under way always runs its course.
            const signStart = idle.t0 - idle.leadTime;
            if (cycle === this.skipCycle) {
                idle = null;
            } else if (sm && this.summonedAt < signStart && signStart < sm.t0 + sm.duration + SETTLE) {
                this.skipCycle = cycle;
                idle = null;
            }
        }
        resolveBreach(idle, t, slots[SLOT_IDLE]);
        // ── The far worms of a chorus: bodies against the sky ──
        const { far } = this.state;
        for (let i = 0; i < FAR_WORMS; i++) resolveBreach(this.chorus[i] || null, t, far[i]);
        this.state.rumble = Math.max(slots[0].rumble, slots[1].rumble);
        return this.state;
    }
}

// ── The worm mesh ───────────────────────────────────────────────────────────────

/** Armour plates down the body, the keels that run its length, the petals of the maw. */
export const WORM_SHAPE = Object.freeze({ plates: 64, keels: 9, petals: 5 });
/** How far a rim tooth stands out past the lip, in cap coordinate (the cap's own length is 1). */
const TOOTH_REACH = 0.3;
/** Turns of the hide about its axis per radian of path the head has run: the worm drives like a screw. */
const SCREW = 0.55;

/** Tube tessellation per quality tier (rings along the body, segments round it, rings of the maw). */
export const WORM_TIERS = Object.freeze({
    Minimal: Object.freeze({ rings: 128, segs: 30, capRings: 8 }),
    Low: Object.freeze({ rings: 192, segs: 40, capRings: 10 }),
    Medium: Object.freeze({ rings: 256, segs: 50, capRings: 12 }),
    High: Object.freeze({ rings: 384, segs: 60, capRings: 16 }),
    Ultra: Object.freeze({ rings: 448, segs: 70, capRings: 18 }),
    Extreme: Object.freeze({ rings: 512, segs: 80, capRings: 20 }),
});

/**
 * @param {object} shared world uniforms + atmosphere
 * @param {object} [opts] { rings, segs, capRings } (even segs: the rim's teeth take two each)
 */
export function createWorm(shared, { rings = 384, segs: wantSegs = 60, capRings = 16 } = {}) {
    const {
        uTime, uSunA, uSunB, uSunLightA, uSunLightB, uUpper, uZenith, uHorizonCool, atmosphere, noiseTex,
        uMoonDir, uMoonLight, uGlowA,
    } = shared;
    const { plates: PLATES, keels: KEELS, petals: PETALS } = WORM_SHAPE;
    const segs = wantSegs + (wantSegs % 2);

    // aWorm = (σ, θ, part, α): part 0 = body (σ along the body), 1 = the maw (α: 0 at the rim
    // of the body → 1 at the lip of the open maw / the apex of the closed dome; the fringe past
    // 1 is the rim's teeth: every other vertex of the last ring stands out as a tooth's point).
    const capCount = capRings + 2;
    const ringCount = (rings + 1) + capCount;
    const verts = ringCount * (segs + 1);
    const data = new Float32Array(verts * 4);
    const pos = new Float32Array(verts * 3); // unused: the vertex node builds every position
    let w = 0;
    const pushRing = (sigma, part, alphaAt) => {
        for (let j = 0; j <= segs; j++) {
            data[w * 4] = sigma;
            data[w * 4 + 1] = (j / segs) * Math.PI * 2;
            data[w * 4 + 2] = part;
            data[w * 4 + 3] = alphaAt(j);
            w++;
        }
    };
    for (let i = 0; i <= rings; i++) pushRing(i / rings, 0, () => 0);
    for (let i = 0; i <= capRings; i++) pushRing(0, 1, () => i / capRings);
    const toothRand = mulberry32(6007);
    pushRing(0, 1, (j) => (j % 2 === 1 ? 1 + TOOTH_REACH * (0.5 + 0.5 * toothRand()) : 1));
    const index = [];
    const strip = (r0, nRings) => {
        for (let i = 0; i < nRings; i++) {
            for (let j = 0; j < segs; j++) {
                const a = (r0 + i) * (segs + 1) + j;
                const b = a + segs + 1;
                index.push(a, a + 1, b, a + 1, b + 1, b);
            }
        }
    };
    strip(0, rings);
    strip(rings + 1, capCount - 1);
    // One instance per worm: the same tube, driven by that worm's path.
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(index);
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('aWorm', new THREE.BufferAttribute(data, 4));
    geometry.setAttribute('aSlot', new THREE.InstancedBufferAttribute(
        Float32Array.from({ length: WORM_BODIES }, (_, i) => i),
        1,
    ));
    geometry.instanceCount = WORM_SLOTS;

    const slotVec = (x, y, z, v) => Array.from({ length: WORM_BODIES }, () => new THREE.Vector4(x, y, z, v));
    const uB0 = uniformArray(slotVec(0, 0, 0, 0), 'vec4'); // O.xyz, φ_head
    const uB1 = uniformArray(slotVec(1, 0, 100, 200), 'vec4'); // D.xz, a, b
    const uB2 = uniformArray(slotVec(50, 0, 3, 0), 'vec4'); // k, R (0 = no breach), Lφ, open
    const uB3 = uniformArray(slotVec(0.4, -1.3, 90, 1.3), 'vec4'); // ω, φ_up, speed, φ_down
    const uB4 = uniformArray(slotVec(0, 1, 0, 0), 'vec4'); // body shown, fade

    const aW = attribute('aWorm', 'vec4');
    const slot = attribute('aSlot', 'float').toInt();
    const B0 = uB0.element(slot);
    const B1 = uB1.element(slot);
    const B2 = uB2.element(slot);
    const B4 = uB4.element(slot);
    const sigma = aW.x;
    const theta = aW.y;
    const isCap = aW.z;
    const alpha = aW.w;

    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    material.name = 'shifting-sands-worm';
    material.fog = false;

    // ── Vertex: the body on the breach path ──
    const O = B0.xyz;
    const D = vec3(B1.x, 0.0, B1.y);
    const Y = vec3(0.0, 1.0, 0.0);
    const Pn = normalize(cross(D, Y));
    // Collapsed to zero area while the whole body is under the sand.
    const R = B2.y.mul(B4.x);
    const open = B2.w;
    const phiHead = B0.w;
    /** The path's frame at body coordinate s: centre, tangent, and the outside of the arch. */
    const frameAt = (s) => {
        const phi = phiHead.sub(s.mul(B2.z));
        const centre = O.add(D.mul(B1.z.mul(sin(phi)))).add(Y.mul(B1.w.mul(cos(phi)).sub(B2.x)));
        const T = normalize(D.mul(B1.z.mul(cos(phi))).sub(Y.mul(B1.w.mul(sin(phi)))));
        return { centre, T, Bn: cross(Pn, T) };
    };
    /** The hide turns about the axis as the head runs its path: plates, keels and petals with it. */
    const turned = (th, s) => th.add(phiHead.mul(SCREW)).add(s.mul(1.7));
    /** How much of a plate stands at body coordinate s: it rises along its length to a lip at its rear. */
    // Each ring sweeps back around a keel. Keep the same scalloped seam
    // in the lighting, including when a distant mesh has few rings.
    const platePhase = (s, th) => s.mul(PLATES).add(cos(th.mul(KEELS)).mul(0.155)
        .mul(smoothstep(0.0, 0.026, s)));
    const plateAt = (s, th) => {
        const f = fract(platePhase(s, th));
        return smoothstep(0.0, 0.1, f).mul(f.mul(0.62).add(0.38)).mul(float(1.0).sub(smoothstep(0.84, 1.0, f)));
    };
    const taperAt = (s) => {
        const neck = smoothstep(0.0, 0.04, s).mul(float(1.0).sub(smoothstep(0.05, 0.17, s)));
        const tip = pow(clamp(float(1.0).sub(s).div(0.09), 0.0, 1.0), 0.55);
        return mix(float(1.0), float(0.3), smoothstep(0.32, 1.0, s)).mul(neck.mul(0.07).add(1.0)).mul(tip);
    };
    /** A point of the body: armour plates, keels that boss each plate, a slow swallow down its length. */
    const bodyPoint = (s, th) => {
        const fr = frameAt(s);
        const tw = turned(th, s);
        const ringDir = Pn.mul(cos(tw)).add(fr.Bn.mul(sin(tw)));
        const plate = plateAt(s, th);
        const keel = pow(cos(th.mul(KEELS)).mul(0.5).add(0.5), 3.0);
        const swallow = sin(s.mul(34.0).sub(phiHead.mul(7.0))).mul(0.029).add(1.0);
        // No two plates alike: each its own height, and every fourth a greater ring.
        const id = floor(platePhase(s, th));
        const own = ssHash21(vec2(id, 9.1)).mul(0.5).add(0.75)
            .add(float(1.0).sub(step(0.5, fract(id.mul(0.25)).mul(4.0))).mul(0.45));
        const relief = plate.mul(own).mul(keel.mul(1.85).add(0.68));
        // The first row is welded to the lip even at full extension.
        const shell = mix(1.0, relief.mul(0.105).add(0.932).mul(swallow), smoothstep(0, 0.012, s));
        const r = R.mul(taperAt(s)).mul(shell);
        return fr.centre.add(ringDir.mul(r));
    };
    /**
     * A point of the maw. Closed, it is a dome over the end of the body; open, five petals of
     * armour stand out and forward round the throat, deep notches between them, and the rim's
     * teeth (the fringe past α = 1) stand out along each petal's edge.
     */
    const capPoint = (al, th) => {
        const fr = frameAt(float(0.0));
        const tw = turned(th, float(0.0));
        const ringDir = Pn.mul(cos(tw)).add(fr.Bn.mul(sin(tw)));
        const petal = pow(cos(th.mul(PETALS)).mul(0.5).add(0.5), 0.6);
        const inLip = min(al, 1.0);
        const a = inLip.mul(1.5708);
        // Closed: a blunt point, the petals' seams drawn in toward it.
        const seam = float(1.0).sub(petal);
        const rClosed = R.mul(pow(max(cos(a), 0.0), 0.8)).mul(float(1.0).sub(seam.mul(sin(a)).mul(0.1)));
        const fClosed = R.mul(1.25).mul(sin(a)).mul(petal.mul(0.12).add(0.88));
        const reach = pow(inLip, 1.4);
        const rOpen = R.mul(reach.mul(petal.mul(0.56).add(0.16)).add(1.0));
        const fOpen = R.mul(inLip.mul(0.52).add(inLip.mul(inLip).mul(petal.mul(1.03).sub(0.45))));
        // The rim's teeth (past the lip): they stand forward and lean in over the throat, long on
        // a petal's point and none in the notches; folded away while the maw is shut.
        const fang = max(al.sub(1.0), 0.0).mul(pow(petal, 0.5)).mul(open);
        return fr.centre.add(ringDir.mul(mix(rClosed, rOpen, open).sub(R.mul(fang.mul(1.2)))))
            .add(fr.T.mul(mix(fClosed, fOpen, open).add(R.mul(fang.mul(1.7)))));
    };
    // Each part's point, and its two neighbours on the surface: the normal is their cross, turned
    // outward (away from the axis; for the maw, away from a point a little way down the throat).
    const E = 0.004;
    const worldPos = mix(bodyPoint(sigma, theta), capPoint(alpha, theta), isCap);
    const geomNormal = Fn(() => {
        const dS = mix(bodyPoint(sigma.add(E * 0.25), theta), capPoint(alpha.add(E * 4), theta), isCap).sub(worldPos);
        const dT = mix(bodyPoint(sigma, theta.add(E * 8)), capPoint(alpha, theta.add(E * 8)), isCap).sub(worldPos);
        const n = cross(dT, dS).toVar();
        const fr = frameAt(sigma);
        const axis = fr.centre.sub(fr.T.mul(R.mul(0.4)).mul(isCap));
        n.mulAssign(select(dot(n, worldPos.sub(axis)).lessThan(0.0), float(-1.0), float(1.0)));
        return normalize(n.add(vec3(0.0, 1e-6, 0.0)));
    })();

    // The tube's own normal, without its armour: what the silhouette is judged by.
    const tubeNormal = Fn(() => {
        const fr = frameAt(sigma);
        const tw = turned(theta, sigma);
        return mix(Pn.mul(cos(tw)).add(fr.Bn.mul(sin(tw))), geomNormal, isCap);
    })();

    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(worldPos, 1.0)));

    material.colorNode = Fn(() => {
        const wp = vertexStage(worldPos);
        const Ng = normalize(vertexStage(geomNormal));
        const Nt = normalize(vertexStage(tubeNormal));
        const vSig = vertexStage(sigma);
        const vTh = vertexStage(theta);
        const vCap = vertexStage(isCap);
        // Back faces are the inside of the worm: what the open maw reveals. The maw's rings run
        // forward from the rim while the body's run back from it, so its triangles wind the other
        // way and its front faces are the inside.
        const inside = select(frontFacing, vCap, float(1.0).sub(vCap));
        const N = Ng.mul(mix(1.0, -1.0, inside)).toVar();
        const vAlpha = vertexStage(alpha);
        const V = normalize(cameraPosition.sub(wp)).toVar();
        const tooth = smoothstep(1.0, 1.03, vAlpha).mul(vCap).toVar();

        // ── Hide: armour plates, each its own weathered tone, dark in the creases between ──
        const phase = platePhase(vSig, vTh).toVar();
        const plateF = fract(phase).toVar();
        const plate = smoothstep(0.0, 0.1, plateF).mul(plateF.mul(0.62).add(0.38))
            .mul(float(1.0).sub(smoothstep(0.84, 1.0, plateF)));
        // The crease under each plate's lip, and the lip's own bright edge above it.
        const crease = smoothstep(0.86, 0.97, plateF).add(float(1.0).sub(smoothstep(0.0, 0.07, plateF)));
        const lipEdge = smoothstep(0.7, 0.84, plateF).mul(float(1.0).sub(smoothstep(0.84, 0.9, plateF)));
        const keel = pow(cos(vTh.mul(KEELS)).mul(0.5).add(0.5), 3.0);
        const grainAt = mix(vec2(vTh.mul(3.0), vSig.mul(96.0)), vec2(vTh.mul(5.0), vAlpha.mul(7.0)), vCap);
        const n1 = ssTexNoise(noiseTex, grainAt);
        const plateId = floor(phase);
        const plateTone = mix(0.8, 1.14, ssHash21(vec2(plateId, 3.7)));
        const hide = mix(vec3(0.062, 0.046, 0.073), vec3(0.32, 0.175, 0.13), n1.x).mul(plateTone).toVar();
        // The keels are worn pale where they stand proud.
        hide.assign(mix(hide, vec3(0.46, 0.34, 0.23), keel.mul(plate).mul(0.7)));
        // Between the keels each plate is scored along its length.
        hide.mulAssign(mix(1.0, mix(0.82, 1.06, n1.w), float(1.0).sub(vCap)));
        // The maw's petals: ridged down their length, darker in the notches between them.
        const petal = pow(cos(vTh.mul(PETALS)).mul(0.5).add(0.5), 0.6);
        const ridges = sin(vTh.mul(PETALS * 6).add(n1.y.mul(1.5))).mul(0.5).add(0.5);
        const petalTone = mix(0.5, 1.05, petal).mul(mix(0.78, 1.08, ridges));
        hide.mulAssign(mix(mix(0.2, 1.0, float(1.0).sub(clamp(crease, 0.0, 1.0))), petalTone, vCap));
        // Sand lies on whatever faces up, and in the lee of every lip.
        const back = smoothstep(0.35, 0.85, N.y);
        hide.assign(mix(hide, vec3(0.72, 0.42, 0.2), back.mul(0.5).mul(n1.y.mul(0.5).add(0.5))));

        // ── Inside: ember flesh in wet folds, rows of teeth pointing down the throat, and far
        // down it the glow of whatever burns in the deep ──
        const toothShape = (around, rowCoord, count, stagger) => {
            const at = around.mul(count / 6.2831).add(stagger);
            const tx = abs(fract(at).sub(0.5)).mul(2.0);
            // Each tooth its own size: no two in a row alike.
            const size = mix(0.62, 1.0, ssHash21(vec2(floor(at), stagger.mul(7.0).add(count))));
            const along = clamp(rowCoord.sub(float(1.0).sub(size)).div(size), 0.0, 1.0);
            const edge = tx.sub(pow(along, 0.85).mul(size.mul(0.82)));
            const aw = fwidth(edge).add(1e-4);
            return float(1.0).sub(smoothstep(aw.negate(), aw, edge)).mul(smoothstep(0.04, 0.16, rowCoord));
        };
        const lipRows = clamp(vAlpha.sub(0.3).div(0.7), 0.0, 1.0).mul(3.0);
        const lipRow = floor(min(lipRows, 2.999));
        const lipAt = fract(lipRows);
        const lipTooth = toothShape(vTh, lipAt, 30.0, lipRow.mul(0.5)).mul(step(0.3, vAlpha)).mul(vCap)
            .mul(float(1.0).sub(tooth));
        const throatRows = vSig.div(0.045).mul(3.0);
        const throatRow = floor(throatRows);
        const throatAt = float(1.0).sub(fract(throatRows));
        const throatTooth = toothShape(vTh, throatAt, 26.0, throatRow.mul(0.5))
            .mul(step(throatRows, 4.0)).mul(float(1.0).sub(vCap));
        const fang = max(lipTooth, throatTooth);
        const rootward = mix(throatAt, lipAt, vCap);
        const toothTone = mix(1.0, 0.42, smoothstep(0.3, 1.0, rootward));
        const folds = sin(vTh.mul(14.0).add(n1.z.mul(2.0))).mul(0.5).add(0.5);
        const depth = smoothstep(0.0, 0.07, vSig).mul(float(1.0).sub(vCap));
        const flesh = mix(vec3(0.13, 0.03, 0.018), vec3(0.04, 0.006, 0.005), depth).mul(mix(0.6, 1.25, folds));
        const insideAlbedo = mix(flesh, vec3(0.62, 0.5, 0.36).mul(toothTone), fang.mul(0.7));
        // The rim's teeth: bone, pale at the point, stained at the root.
        const bone = mix(vec3(0.5, 0.36, 0.22), vec3(0.86, 0.76, 0.6), smoothstep(1.0, 1.0 + TOOTH_REACH, vAlpha));

        const albedo = mix(mix(hide, insideAlbedo, inside), bone, tooth);
        const nlA = dot(N, uSunA);
        const nlB = dot(N, uSunB);
        const direct = uSunLightA.mul(clamp(nlA.mul(1.5), 0.0, 1.0)).add(uSunLightB.mul(clamp(nlB.mul(1.4), 0.0, 1.0)));
        const skyFill = mix(uHorizonCool.mul(0.4), uUpper.mul(0.8).add(uZenith.mul(0.6)), N.y.mul(0.5).add(0.5));
        // The moons light it in silver by night.
        const moonlit = uMoonLight.mul(clamp(dot(N, uMoonDir).mul(1.4).add(0.08), 0.0, 1.0)).mul(vec3(0.95, 1.0, 1.12));
        const hidden = inside.mul(float(1.0).sub(tooth));
        const light = direct.add(moonlit).mul(float(1.0).sub(hidden.mul(0.9)))
            .add(skyFill.mul(float(1.0).sub(hidden.mul(0.55))));
        const col = albedo.mul(light).toVar();
        // Light from the throat leaks through the soft joints of the
        // collar and travels under the plates as the animal swallows.
        const pulse = sin(vSig.mul(34.0).sub(vertexStage(phiHead).mul(7.0))).mul(0.5).add(0.5);
        const collar = float(1.0).sub(smoothstep(0.01, 0.34, vSig));
        const sparks = smoothstep(0.28, 0.75, n1.w).mul(keel.mul(0.75).add(0.25));
        const seam = crease.mul(sparks).mul(collar.mul(1.8).add(0.34)).mul(pulse.mul(pulse).add(0.38));
        const rim = smoothstep(0.65, 1.0, vAlpha).mul(petal).mul(float(1.0).sub(tooth));
        col.addAssign(vec3(1.0, 0.245, 0.038).mul(mix(seam, rim.mul(0.86), vCap))
            .mul(float(1.0).sub(inside)).mul(vertexStage(open).mul(0.85).add(0.15)));
        // A dull sheen on the armour where a plate turns the low suns toward the eye.
        const Hh = normalize(V.add(uSunA));
        const sheen = pow(clamp(dot(N, Hh), 0.0, 1.0), 26.0).mul(plate.mul(0.75).add(0.25)).mul(float(1.0).sub(inside));
        col.addAssign(uSunLightA.mul(sheen.mul(0.16)).mul(vec3(1.0, 0.8, 0.6)));
        // Each lip's edge catches the light.
        col.addAssign(uSunLightA.mul(lipEdge.mul(0.16).mul(clamp(nlA.add(0.35), 0.0, 1.0)))
            .mul(float(1.0).sub(vCap)).mul(float(1.0).sub(inside)));
        // The throat: the deeper the eye looks, the hotter it glows; it breathes, slowly, and the
        // teeth stand dark against it.
        const breath = sin(uTime.mul(1.9).add(vSig.mul(60.0))).mul(0.14).add(0.86);
        const deep = smoothstep(0.02, 0.1, vSig).mul(float(1.0).sub(vCap)).mul(inside);
        // The folded muscle contracts inwards in waves. Break up the bright
        // centre so the mouth still has depth when it faces the eye.
        const contraction = sin(vSig.mul(159).sub(uTime.mul(3)).add(folds.mul(0.85))).mul(0.5).add(0.5);
        const throat = contraction.mul(contraction).mul(0.81).add(0.31).mul(n1.x.mul(0.64).add(0.67));
        const furnace = vec3(1.0, 0.178, 0.024).mul(deep.mul(deep).mul(2.78)).mul(breath)
            .mul(throat)
            .mul(float(1.0).sub(throatTooth.mul(0.85)))
            .mul(mix(0.6, 1.25, folds));
        col.addAssign(furnace);
        // Its light on the inside of the petals near the throat, and the teeth dark against it.
        const lit = vCap.mul(inside).mul(float(1.0).sub(tooth)).mul(float(1.0).sub(smoothstep(0.0, 1.0, vAlpha)));
        col.addAssign(vec3(1.0, 0.18, 0.028).mul(lit.mul(1.56)).mul(mix(1.0, 0.23, lipTooth)));
        col.addAssign(bone.mul(tooth).mul(vertexStage(open)).mul(0.46));
        // Backlit rim: only the true silhouette burns, and only when the suns (or their afterglow,
        // or the moons) are behind.
        const rimF = pow(float(1.0).sub(clamp(abs(dot(Nt, V)), 0.0, 1.0)), 6.0).mul(float(1.0).sub(inside));
        const behind = smoothstep(0.55, 1.0, dot(V.negate(), uSunA).mul(0.5).add(0.5));
        col.addAssign(uSunLightA.mul(0.9).add(uGlowA.mul(0.12)).mul(rimF.mul(behind)).mul(vec3(1.0, 0.72, 0.42)));
        const behindM = smoothstep(0.5, 1.0, dot(V.negate(), uMoonDir).mul(0.5).add(0.5));
        col.addAssign(uMoonLight.mul(rimF.mul(behindM).mul(1.1)));
        // Less haze than the sand: the worm stays a silhouette against the suns.
        return vec4(atmosphere.applyAerial(col, wp, 0.45), 1.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'shifting-sands-worm';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;

    return {
        mesh,
        material,
        uniforms: {
            uB0, uB1, uB2, uB3, uB4,
        },
        /**
         * Push the director's slots into the uniforms (pure writes): the two worms of the erg
         * first, then the far ones a perfect clear calls (drawn only while one of them is up).
         */
        apply(slots, far = null) {
            const write = (i, st) => {
                const br = st?.breach;
                if (!br) {
                    uB2.array[i].y = 0; // no breach: zero area, zero fill, no sand
                    uB4.array[i].x = 0;
                    return false;
                }
                uB0.array[i].set(br.ox, br.oy, br.oz, st.phiHead);
                uB1.array[i].set(br.dx, br.dz, br.a, br.b);
                uB2.array[i].set(br.k, br.R, br.span, st.open);
                uB3.array[i].set(br.omega, br.phiUp, br.speed, br.phiDown);
                uB4.array[i].set(st.show, st.fade, 0, 0);
                return st.show > 0;
            };
            for (let i = 0; i < WORM_SLOTS; i++) write(i, slots[i]);
            let farUp = false;
            for (let i = 0; i < FAR_WORMS; i++) farUp = write(WORM_SLOTS + i, far ? far[i] : null) || farUp;
            geometry.instanceCount = farUp ? WORM_BODIES : WORM_SLOTS;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
