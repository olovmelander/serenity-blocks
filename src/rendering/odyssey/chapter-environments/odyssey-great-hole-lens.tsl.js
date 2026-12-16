/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * @fileoverview ODYSSEY'S BLACK HOLE, TRACED (2026-10-31, the space masterpiece pass).
 *
 * The ask: Odyssey's black hole should look like the Black Hole theme's traced one.
 * Odyssey's hole (chapter 6's omen, chapter 7's great hole) was painted: a black sphere, a thin
 * ring mesh, two torus arcs standing in for the disk's far side, a flat band for the disk. Read
 * from up close it was a target of glowing hoops. The Black Hole theme's hole is one material that
 * traces every view ray through Schwarzschild spacetime, and everything that makes the great hole read
 * falls out of the bend: the far side of the disk arching over the shadow and tucked under it, the
 * thin photon ring, the brighter approaching side, the glowing gas round it.
 *
 * Re-derived from `src/themes/black-hole/black-hole-lens.js` (theme code is never imported into
 * Odyssey; the same physics, constants and look): the photon path x'' = -(3/2) h^2 x / |x|^5 in
 * Schwarzschild radii (exact for null geodesics), stepped symplectically inside a bounding sphere,
 * the closed-form bend outside it; the disk sheared Keplerian over a baked gas texture
 * (odyssey-great-hole-gas.js), lit by a blackbody ramp with relativistic beaming; the corona's
 * Gaussian sheet integrated in closed form along each step.
 *
 * WHAT IS DIFFERENT HERE: the theme's material IS the sky (it lenses its own galaxy). Odyssey's
 * sky is already there and the board's post lens bends it round the hole, so this draws only the
 * hole's light, on a sphere round the hole, premultiplied: its light is added and what is behind
 * is covered by what the gas in front of it takes. Where a ray falls in, it lets the chapter's own
 * black shadow sphere (and chapter 7's window into the singularity on it) show through what the
 * gas on the near side leaves. The shadow edge is the same circle: Rs = shadow radius / (3√3/2).
 */
import * as THREE from 'three/webgpu';
import {
    Break, Fn, If, Loop, abs, atan, cameraFar, cameraNear, cameraPosition, cameraViewMatrix, clamp, cross, dot,
    exp, exp2, float, floor, fract, fwidth, int, length, log2, max, min, mix, modelScale, normalize, positionLocal,
    positionWorld, pow, select, sign, sin, cos, smoothstep, sqrt, texture, uniform, uniformArray, vec2, vec3, vec4,
    viewZToPerspectiveDepth,
} from 'three/tsl';
import { GREAT_HOLE_GAS, bakeGreatHoleGasSteps } from './odyssey-great-hole-gas.js';
import {
    GREAT_HOLE_ARRIVAL,
    GREAT_HOLE_INNER_ORBIT_SECONDS,
    GREAT_HOLE_KNOTS,
    greatHoleLifeAt,
} from './odyssey-great-hole-life.js';
import { flashScale } from '../../../utils/photosensitivity.js';

const TAU = Math.PI * 2;

/** Lengths in Schwarzschild radii (the theme's HOLE). */
export const GREAT_HOLE_HOLE = Object.freeze({
    /** 3√3/2: the impact parameter of the shadow's edge. */
    CRITICAL: 2.598076,
    /** Innermost stable orbit: where the disk proper ends. */
    DISK_INNER: 3.0,
    DISK_OUTER: 10.5,
    /** Inside the stable orbit the gas only falls; it glows faintly down to here. */
    PLUNGE: 1.75,
    /** The sphere the march starts from (the mesh), and where a ray is let go again. */
    BOUND: 11.6,
    ESCAPE: 12.4,
});

/** The corona: hot gas puffed up round the disk (the theme's CORONA). */
const CORONA = Object.freeze({
    BASE: 0.16,
    FLARE: 0.085,
    FALL: 0.42,
    ABSORB: 0.08,
    GAIN: 0.055,
});

/** March budgets by the board's quality tier (the theme's Ultra / Medium). */
export const GREAT_HOLE_LENS_QUALITY = Object.freeze({
    high: Object.freeze({ steps: 72, stepScale: 0.125, detail: true }),
    low: Object.freeze({ steps: 44, stepScale: 0.19, detail: false }),
});

/**
 * THE EYE GOES IN (2026-11-02). The march starts at the eye when the eye is inside its sphere, but
 * the sphere's front faces are what carry the fragments, and from inside there are none: chapter 7
 * had to hand the hole to painted parts from ~12 deg of hole. The carrier now shrinks as the eye
 * nears, keeping its front `front` units ahead of the eye: behind the rail and the orbs (the mouth
 * orb is never more than ~80 u away) and in front of the shadow's near surface (never nearer than
 * 150 u, CH7_FALL.nearSurface), so the gas still draws over the shadow and under the rail. The
 * shader reads only each fragment's direction, so the picture does not change with it.
 * And once the eye is within the disk's own radius, the gas is cut off short of it (from `capFrom`
 * to `capTo` of the eye's distance from the hole): a disk passing under the eye is a floor across
 * half the frame (the painted band's 0.85, black-hole-transcendence.js).
 */
export const GREAT_HOLE_LENS_CARRIER = Object.freeze({
    front: 120,
    minScale: 0.01,
    capFrom: 0.7,
    capTo: 0.85,
    /** The depth each fragment writes is pulled this share nearer (see the material's depthNode). */
    depthPull: 0.985,
});

/**
 * THE HAIRLINE OF BENT STARLIGHT (GREAT_HOLE_ARRIVAL, an arriving lens only): before the hole has
 * any fire of its own, the sky's light that grazes it piles up just outside the shadow. Pale and
 * cool against the Milky Way's warm glow, and against the flame that takes the ring over.
 */
const STARLIGHT = Object.freeze({ colour: [0.78, 0.87, 1.0], skirt: 0.07 });

/** The plunge's flat band's light, against the traced disk's gas alone (see createBand). */
const BAND_GAIN = 1.35;

/** Seconds for the gas at the inner edge to circle the hole, and the shear phases' reset period. */
const INNER_ORBIT_SECONDS = GREAT_HOLE_INNER_ORBIT_SECONDS;
const FLOW_PERIOD = 2.2;
const RIGID_RATE = 0.42;
/**
 * The disk's motion: the flow's reset period, the rigid turn's rate, and `turnsWrap`, below which
 * the disk's turns are kept (seamlessly): a whole number of the rigid turn's cycles
 * (5500 x 0.42 = 2310) and of the flow's (5500 / 2.2 = 2500), so taking it off changes nothing
 * drawn. (It was 1e4, which is neither: once in a day and a half the gas's flow stepped.)
 */
export const GREAT_HOLE_DISK_MOTION = Object.freeze({
    flowPeriod: FLOW_PERIOD, rigidRate: RIGID_RATE, turnsWrap: 5500,
});
const HALF_ROOT_PI = 0.8862269;

/** erf, after Winitzki (within ~2e-4). */
const erf = (x) => {
    const x2 = x.mul(x);
    const inner = x2.mul(x2.mul(0.147).add(4 / Math.PI)).div(x2.mul(0.147).add(1));
    return sqrt(float(1).sub(exp(inner.negate()))).mul(sign(x));
};

/**
 * THE HOLE IS ALIVE (2026-11-17, odyssey-great-hole-life.js): the clock's state and how far the
 * hole has woken, shared by every lens (chapter 6's omen and chapter 7's great hole are two
 * materials round one hole, and one hands over to the other in a frame: they must agree).
 *  - `knots`: rows of (radius, turn, light, arc); `stream`: (head radius, head turn, light, length)
 *    and its spiral's `pitch`; `flare` the inner disk's swell;
 *  - `heat`, `gain`, `corona`: the waking hole's shares of its full blaze (1 = the disk as it was
 *    composed); `life`: how much of the knots, the stream and the flare show (0 = the plain disk).
 * Defaults are the plain disk at full blaze: a chapter that never drives them changes nothing.
 */
const LIFE = {
    knots: uniformArray(GREAT_HOLE_KNOTS.map(() => new THREE.Vector4(5, 0, 0, 0.1))),
    stream: uniform(new THREE.Vector4(8, 0, 0, 0.1)),
    pitch: uniform(0.66),
    flare: uniform(0),
    heat: uniform(1),
    gain: uniform(1),
    corona: uniform(1),
    life: uniform(0),
};
let lifeClock = 0;
let lifeStamp = -1;
let lifeOwner = null;
/**
 * The disk's turns (its gas's rigid turn and flow phases), on the same clock and for the same
 * reason (2026-12-07). Each lens kept its own, advanced only while it drew: chapter 7's great hole
 * took over from chapter 6's omen at the 6->7 swap with its gas a different phase round the hole
 * (0.06 against 0.49 of the rigid turn on the owner's drift), and the whole disk's pattern changed
 * in that frame. Olov: "som kind of small reshape at one certain point".
 */
let diskTurns = 0;
/** A lens that has not ticked for this long (ms) has stopped drawing: another may take the clock. */
const LIFE_OWNER_STALE_MS = 150;

/**
 * How far the hole has woken (greatHoleWakeAt), from the chapter that knows the journey's progress.
 * @param {{ heat: number, gain: number, corona: number, life: number }} wake
 */
export function setGreatHoleWake(wake) {
    LIFE.heat.value = wake.heat;
    LIFE.gain.value = wake.gain;
    LIFE.corona.value = wake.corona;
    LIFE.life.value = wake.life;
}

/** The life's clock (seconds): for tests and captures. */
export function getGreatHoleLifeClock() {
    return lifeClock;
}

/**
 * Advance the shared clock (and the disk's turns) by `dt` and write its state. Called by each
 * lens's update(). One lens owns the clock at a time, so two lenses updating in one frame (the
 * hand-over's) advance it once; when the owner stops ticking (it is hidden), the other takes the
 * clock over on its next frame: the owner's last tick is then more than half a frame old. (It
 * waited LIFE_OWNER_STALE_MS: the hole's life stood still for some frames where chapter 7's hole
 * took over from chapter 6's, and with the disk's turns on this clock its gas would have too.)
 */
function tickGreatHoleLife(dt, owner) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    const stale = Math.min(LIFE_OWNER_STALE_MS, step * 500);
    if (lifeOwner === owner || lifeOwner === null || now - lifeStamp > stale) {
        lifeOwner = owner;
        lifeStamp = now;
        lifeClock += step;
        diskTurns += step / INNER_ORBIT_SECONDS;
        if (diskTurns > GREAT_HOLE_DISK_MOTION.turnsWrap) diskTurns -= GREAT_HOLE_DISK_MOTION.turnsWrap;
    }
    const state = greatHoleLifeAt(lifeClock);
    for (let i = 0; i < state.knots.length; i += 1) {
        const k = state.knots[i];
        LIFE.knots.array[i].set(k[0], k[1], k[2], k[3]);
    }
    const st = state.stream;
    // (Its turn taken to 0..1: the shader reads it only round the disk, and so it stays exact
    // however long the session; the knots' turns already are.)
    LIFE.stream.value.set(st.radius, st.turn - Math.floor(st.turn), st.gain, Math.max(st.length, 1e-3));
    LIFE.pitch.value = st.pitch;
    // A slow swell, and still the player's choice (ADR-0021).
    LIFE.flare.value = st.flare * flashScale();
}

/** Half of a straight-line pass's bend accumulated from closest approach out to `s`. */
const bendTo = (b, s) => {
    const b2 = b.mul(b);
    const s2 = s.mul(s);
    return s.mul(b2.mul(3).add(s2.mul(2))).div(b.mul(2).mul(pow(b2.add(s2), 1.5)));
};

/** Turn `dir` toward the hole by `angle`; `away` is the unit vector from hole to closest approach. */
const bendToward = (dir, away, angle) => normalize(dir.mul(cos(angle)).sub(away.mul(sin(angle))));

/** Blackbody-like ramp over a normalised temperature: ember, flame, gold, white, blue-white. */
const blackbody = (heat) => {
    const a = mix(vec3(0.42, 0.03, 0.006), vec3(1.0, 0.27, 0.035), smoothstep(0.2, 0.5, heat));
    const b = mix(a, vec3(1.0, 0.6, 0.2), smoothstep(0.46, 0.82, heat));
    const c = mix(b, vec3(1.0, 0.9, 0.74), smoothstep(0.8, 1.2, heat));
    return mix(c, vec3(0.68, 0.82, 1.0), smoothstep(1.25, 1.9, heat));
};

/**
 * THE GAS UP CLOSE (2026-11-02). From inside the disk's own radius (the eye goes in, chapter 7's
 * dive) the gas is seen from a few Schwarzschild radii at a slant: its level of detail is chosen
 * for the squeezed direction, and along the other a texel of the 512 x 128 gas covers tens of
 * pixels. Bilinear filtering kinks at every texel edge, and the gas's sharp thresholds (lanes, gaps,
 * clumps) printed those kinks as stair steps along the band. Where a texel would cover more than
 * `GAS_SMOOTH_ABOVE_PX` pixels, the gas is read through a cubic B-spline instead (four bilinear
 * taps at the same level, Sigg & Hadwiger), smooth across the texel edges; elsewhere the one
 * mipmapped tap as before.
 */
const GAS_SMOOTH_ABOVE_PX = 1.5;

function sampleGasSmooth(gasTex, uv, lod) {
    const size = vec2(GREAT_HOLE_GAS.width, GREAT_HOLE_GAS.height).mul(exp2(lod.negate())).toVar();
    const st = uv.mul(size).sub(0.5).toVar();
    const cell = floor(st).toVar();
    const f = fract(st).toVar();
    const f2 = f.mul(f);
    const f3 = f2.mul(f);
    // The cubic B-spline's four weights per axis (each sums with the others to 1).
    const w0 = f3.negate().add(f2.mul(3)).sub(f.mul(3))
        .add(1)
        .div(6);
    const w1 = f3.mul(3).sub(f2.mul(6)).add(4)
        .div(6);
    const w2 = f3.mul(-3).add(f2.mul(3)).add(f.mul(3))
        .add(1)
        .div(6);
    const w3 = f3.div(6);
    const g0 = w0.add(w1).toVar();
    const g1 = w2.add(w3).toVar();
    // Where to put each bilinear tap so it weighs its two texels as the spline does.
    const h0 = w1.div(g0).sub(1).add(cell)
        .add(0.5)
        .div(size)
        .toVar();
    const h1 = w3.div(g1).add(1).add(cell)
        .add(0.5)
        .div(size)
        .toVar();
    const tap = (x, y) => texture(gasTex, vec2(x, y)).level(lod);
    return tap(h0.x, h0.y).mul(g0.x).add(tap(h1.x, h0.y).mul(g1.x)).mul(g0.y)
        .add(tap(h0.x, h1.y).mul(g0.x).add(tap(h1.x, h1.y).mul(g1.x)).mul(g1.y));
}

/**
 * The disk's gas, sheared Keplerian over the baked texture and lit by the blackbody ramp with
 * relativistic beaming: the theme's shadeDisk. Shared by the lens (where a traced ray crosses the
 * disk's plane) and the plunge's band (createGreatHoleBandMaterial), so the two are one gas.
 * Returns (p, radius, towardCamera, order, travelled, pixelAngle) -> vec4(emission, opacity), with
 * `p` in the disk's frame (+Y its normal) and lengths in Schwarzschild radii.
 */
function makeShadeDisk(gasTex, u, detail, arrival = false) {
    const H = GREAT_HOLE_HOLE;
    const A = GREAT_HOLE_ARRIVAL;
    const rowsPerRadius = GREAT_HOLE_GAS.height / (H.DISK_OUTER - H.DISK_INNER);
    return (p, radius, towardCamera, order, travelled, pixelAngle) => {
        // THE DISK CATCHES FIRE FROM THE INSIDE OUT (GREAT_HOLE_ARRIVAL, an arriving lens only):
        // how far behind the front of ignition this gas lies. Not yet reached, it is not there; at
        // the front it is an ember; `burn` radii behind it, the disk as composed.
        const past = arrival ? u.fireFront.sub(radius).toVar() : null;
        const caught = arrival ? smoothstep(0, A.catch, past).toVar() : null;
        const burning = arrival ? smoothstep(0, A.burn, past).toVar() : null;
        const turn = atan(p.z, p.x).div(TAU).toVar();
        const orbit = pow(float(H.DISK_INNER).div(radius), 1.5);
        const shear = orbit.sub(RIGID_RATE);
        const v = radius.sub(H.DISK_INNER).div(H.DISK_OUTER - H.DISK_INNER);
        const base = turn.sub(u.diskRigid);
        const uvA = vec2(base.sub(shear.mul(u.flowA)), v);
        const uvB = vec2(base.sub(shear.mul(u.flowB)).add(0.37), v.add(0.21));
        const grazing = max(abs(towardCamera.y), 0.045);
        const texels = pixelAngle.mul(travelled).mul(rowsPerRadius).div(grazing);
        const lod = max(log2(max(texels, 1)).sub(0.6).add(order.mul(1.2)), 0).toVar();
        const g0 = mix(texture(gasTex, uvA).level(lod), texture(gasTex, uvB).level(lod), u.flowMix).toVar();
        // THE GAS UP CLOSE: where a texel at this level spans more than GAS_SMOOTH_ABOVE_PX pixels
        // along its long side (the unsqueezed one: around the disk or across it, whichever is
        // denser), through the cubic B-spline (no texel kinks).
        const perPixel = pixelAngle.mul(travelled)
            .mul(max(float(rowsPerRadius), float(GREAT_HOLE_GAS.width / TAU).div(max(radius, 1)))).toVar();
        If(exp2(lod).greaterThan(perPixel.mul(GAS_SMOOTH_ABOVE_PX)), () => {
            g0.assign(mix(sampleGasSmooth(gasTex, uvA, lod), sampleGasSmooth(gasTex, uvB, lod), u.flowMix));
        });
        // A hot stream and the dark trough beside it share the two
        // Keplerian clocks. Warp both reads by the slower outer flow.
        const curl = g0.b.sub(0.5).mul(0.16);
        const filaments = vec2(3, 2);
        const warp = vec2(curl, g0.r.sub(0.5).mul(0.095));
        const fine = detail
            ? mix(
                texture(gasTex, uvA.mul(filaments).add(warp)).level(lod.add(0.66)),
                texture(gasTex, uvB.mul(filaments).add(warp)).level(lod.add(0.66)),
                u.flowMix,
            ).toVar()
            : g0;
        const lanes = g0.r;
        const streaks = mix(g0.g, fine.g, 0.35);
        const gaps = smoothstep(0.2, 0.62, g0.a.mul(0.7).add(fine.a.mul(0.3)));
        const clumps = pow(g0.b, 4).mul(0.55).add(pow(fine.b, 5).mul(0.3));
        const weave = lanes.mul(0.63).add(streaks.mul(0.37));
        const density = pow(smoothstep(0.2, 0.84, weave), 1.35)
            .mul(gaps.mul(0.72).add(0.28))
            .add(clumps)
            .add(0.04)
            .toVar();
        // THE HOLE IS ALIVE: the knots circling in the disk and the stream winding in (LIFE).
        if (detail) {
            // Let the corona carry unresolved structure. Only split a lane
            // where the angular footprint can accommodate its cooler edge.
            const resolved = smoothstep(0.5, 3.8, lod).oneMinus().toVar();
            const twist = fine.r.mul(0.48).add(fine.g.mul(0.32)).add(g0.a.mul(0.20)).toVar();
            const seam = smoothstep(0.43, 0.64, twist);
            const tendon = smoothstep(0.58, 0.77, fine.a.mul(0.6).add(fine.b.mul(0.40)));
            const ropes = seam.mul(0.84).add(0.39).add(tendon.mul(0.51));
            density.mulAssign(mix(float(1), ropes, resolved));
            const alive = float(0).toVar();
            Loop({
                start: int(0), end: int(GREAT_HOLE_KNOTS.length), type: 'int', condition: '<',
            }, ({ i }) => {
                const knot = LIFE.knots.element(i);
                // How far round from the knot's head this point is: ahead of it or behind (turns).
                const off = fract(turn.sub(knot.y).add(0.5)).sub(0.5).toVar();
                const ahead = max(off, 0).div(knot.w.mul(0.3));
                const behind = max(off.negate(), 0).toVar();
                const trail = behind.div(knot.w.mul(1.8));
                // The shear draws it out: a short bright head, a long tail lagging outward.
                const lane = knot.x.add(behind.mul(knot.x).mul(0.8));
                const across = radius.sub(lane).div(knot.x.mul(0.06).add(0.15));
                alive.addAssign(exp(ahead.mul(ahead).add(trail.mul(trail)).add(across.mul(across)).negate()).mul(knot.z));
            });
            // The stream: a thread along its spiral, brightest at the head, thinning behind it.
            const back = fract(LIFE.stream.y.sub(turn)).toVar();
            const thread = LIFE.stream.x.mul(exp(back.mul(LIFE.pitch)));
            const off = radius.sub(thread).div(radius.mul(0.035).add(0.12));
            const body = exp(back.div(LIFE.stream.w).negate())
                .mul(smoothstep(0.0, 0.015, back))
                .mul(float(1).sub(smoothstep(0.75, 0.95, back)));
            alive.addAssign(exp(off.mul(off).negate()).mul(body).mul(LIFE.stream.z));
            density.assign(max(density.add(alive.mul(LIFE.life)), 0.03));
        }
        const innerEdge = smoothstep(H.DISK_INNER * 0.975, H.DISK_INNER * 1.12, radius);
        const plunge = smoothstep(H.PLUNGE, H.DISK_INNER, radius).mul(innerEdge.oneMinus()).mul(0.3);
        const rim = radius.div(H.DISK_OUTER).add(lanes.sub(0.5).mul(0.3)).add(streaks.sub(0.5).mul(0.08));
        const envelope = innerEdge.add(plunge).mul(pow(smoothstep(0.52, 1.0, rim).oneMinus(), 1.4)).toVar();
        // Relativistic beaming: gas on a circular orbit, seen along the ray's local direction.
        const speed = sqrt(float(0.5).div(max(radius.sub(1), 0.4)));
        const tangent = vec3(p.z.negate(), 0, p.x).div(max(radius, 0.001));
        const shift = sqrt(speed.mul(speed).oneMinus())
            .div(speed.mul(dot(tangent, towardCamera)).oneMinus())
            .mul(sqrt(max(float(1).sub(float(1).div(radius)), 0.02)));
        const beaming = mix(float(1), shift.div(0.84), u.doppler);
        const warmth = pow(float(H.DISK_INNER).div(radius), 0.9);
        // (the waking hole's heat and light, and the flare's swell on the inner disk: LIFE)
        const swell = LIFE.flare.mul(LIFE.life).mul(exp(radius.sub(H.DISK_INNER).div(-1.9))).toVar();
        const lit = warmth.mul(pow(beaming, 0.9)).mul(u.diskHeat).mul(LIFE.heat).mul(swell.mul(0.22).add(1))
            .mul(density.mul(0.42).add(0.74));
        const ionized = lit.mul(streaks.sub(0.5).mul(0.45).add(1));
        const heat = arrival ? ionized.mul(mix(float(A.emberHeat), float(1), burning)) : ionized;
        const power = pow(warmth, 2.4).mul(pow(beaming, 1.7)).mul(density.mul(density.add(0.35)));
        const blaze = blackbody(heat).mul(power).mul(u.diskGain).mul(LIFE.gain)
            .mul(swell.mul(1.5).add(1))
            .mul(2.7);
        const raw = arrival ? blaze.mul(mix(float(A.emberGain), float(1), burning)) : blaze;
        // A shoulder on the brightest channel: filaments stay filaments instead of one white plate.
        const peak = max(max(raw.r, raw.g), raw.b);
        const soot = smoothstep(0.19, 0.51, streaks).oneMinus().mul(0.50);
        const emission = raw.mul(float(1.20).div(peak.div(2.45).add(1)))
            .mul(mix(vec3(1), vec3(0.75, 0.26, 0.10), soot));
        const alpha = float(1).sub(exp(density.mul(envelope).mul(-3.4).div(grazing.add(0.1))));
        if (arrival) return vec4(emission.mul(envelope), alpha).mul(caught);
        return vec4(emission.mul(envelope), alpha);
    };
}

/** The gas texture the lens and the band read (one upload, mipmapped, tiled both ways). */
function createGasTexture(gas) {
    const gasTex = new THREE.DataTexture(gas, GREAT_HOLE_GAS.width, GREAT_HOLE_GAS.height, THREE.RGBAFormat);
    gasTex.wrapS = THREE.RepeatWrapping;
    gasTex.wrapT = THREE.RepeatWrapping;
    gasTex.magFilter = THREE.LinearFilter;
    gasTex.minFilter = THREE.LinearMipmapLinearFilter;
    gasTex.generateMipmaps = true;
    gasTex.colorSpace = THREE.NoColorSpace;
    gasTex.needsUpdate = true;
    return gasTex;
}

/**
 * Build the traced hole, in steps (the gas bake yields between rows).
 * @param {object} options
 * @param {number} options.shadowRadius the chapter's shadow sphere radius (group-local units)
 * @param {*} [options.uReveal] 0..1 uniform: the hole's light arriving (premultiplied fade)
 * @param {'high'|'low'} [options.quality]
 * @param {boolean} [options.arrival] build the hole's arrival into it (GREAT_HOLE_ARRIVAL: the
 *   hairline of bent starlight, the front of ignition; `uniforms.starlight`, `ringFire`,
 *   `fireFront`). Chapter 6's omen arrives; chapter 7's great hole is always whole and builds
 *   without it (a uniform at its whole value would still be paid for at every pixel).
 */
export function* createGreatHoleLensSteps({
    shadowRadius, uReveal = uniform(1), quality = 'high', arrival = false,
}) {
    const H = GREAT_HOLE_HOLE;
    const Q = GREAT_HOLE_LENS_QUALITY[quality] ?? GREAT_HOLE_LENS_QUALITY.high;
    const gas = yield* bakeGreatHoleGasSteps();
    const gasTex = createGasTexture(gas);
    yield 'gas';

    const u = {
        hole: uniform(new THREE.Vector3()),
        rs: uniform(1),
        /** World -> the disk's frame (+Y is the disk normal). */
        worldToDisk: uniform(new THREE.Matrix3()),
        diskRigid: uniform(0),
        flowA: uniform(0),
        flowB: uniform(0),
        flowMix: uniform(0),
        diskGain: uniform(1),
        diskHeat: uniform(1),
        doppler: uniform(0.8),
        ringGain: uniform(1),
        // 0.55 of the theme's: its haze filled a frame round a hole that IS the frame; here the hole
        // shares the sky (the galaxy, the giant), and the full haze spread a wide orange wash past
        // the disk's own edge.
        coronaGain: uniform(0.55),
        reveal: uReveal,
        /** The disk's and the corona's share of the light (the photon ring keeps `reveal` alone):
         * chapter 7 fades the gas as the disk sweeps past while the ring rides the silhouette out. */
        gas: uniform(1),
        /** THE ARRIVAL (greatHoleArrivalAt; read only by a lens built with `arrival`): the front of
         * ignition in Schwarzschild radii, the photon ring's share of flame, and the hairline of
         * bent starlight. Defaults: the hole whole. */
        fireFront: uniform(GREAT_HOLE_ARRIVAL.frontTo),
        ringFire: uniform(1),
        starlight: uniform(0),
    };

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'Odyssey great hole — lens';
    material.transparent = true;
    material.premultipliedAlpha = true;
    material.depthWrite = false;
    material.side = THREE.FrontSide;
    material.fog = false;
    material.userData.emitsBloom = true;

    const shadeDisk = makeShadeDisk(gasTex, u, Q.detail, arrival);

    material.outputNode = Fn(() => {
        const rayWorld = normalize(positionWorld.sub(cameraPosition)).toVar();
        // Radians one pixel subtends, from the ray's own screen derivative (no viewport plumbing).
        const pixelAngle = max(length(fwidth(rayWorld)), 1e-5).toVar();
        const origin = u.worldToDisk.mul(cameraPosition.sub(u.hole).div(u.rs)).toVar();
        const direction = u.worldToDisk.mul(rayWorld).toVar();
        const along = dot(origin, direction).toVar();
        const closest = origin.sub(direction.mul(along)).toVar();
        const impact = max(length(closest), 1e-4).toVar();
        const away = closest.div(impact).toVar();
        const cameraDistance = length(origin).toVar();
        // THE EYE GOES IN (GREAT_HOLE_LENS_CARRIER): no gas within reach of the eye.
        const capFrom = cameraDistance.mul(GREAT_HOLE_LENS_CARRIER.capFrom).toVar();
        const capTo = cameraDistance.mul(GREAT_HOLE_LENS_CARRIER.capTo).toVar();
        const nearCap = (ringRadius) => float(1).sub(smoothstep(capFrom, capTo, ringRadius));

        const colour = vec3(0).toVar();
        const through = float(1).toVar();
        const front = float(1).toVar();
        const haze = float(0).toVar();
        const hazeHeat = float(0).toVar();

        If(impact.lessThan(H.BOUND).and(along.lessThan(0)), () => {
            const entry = sqrt(float(H.BOUND * H.BOUND).sub(impact.mul(impact))).negate().toVar();
            const start = max(along, entry);
            const position = origin.add(direction.mul(start.sub(along))).toVar();
            const velocity = bendToward(direction, away, bendTo(impact, start).sub(bendTo(impact, along))).toVar();
            const swept = cross(position, velocity);
            const h2 = dot(swept, swept).toVar();
            const order = float(0).toVar();
            const escaped = float(0).toVar();
            // How far the light has come from the eye (the gas's level of detail: from inside the
            // disk the eye's distance to the hole is no measure of the distance to the gas it sees).
            const travelled = start.sub(along).toVar();

            Loop(Q.steps, () => {
                const r2 = dot(position, position).toVar();
                const r = sqrt(r2).toVar();
                const outward = dot(position, velocity).toVar();
                If(r.greaterThan(H.ESCAPE).and(outward.greaterThan(0)), () => {
                    escaped.assign(1);
                    Break();
                });
                If(r.lessThan(1.02), () => {
                    through.assign(0);
                    Break();
                });
                const dt = r.mul(Q.stepScale).toVar();
                velocity.addAssign(position.mul(h2.mul(-1.5).div(r2.mul(r2).mul(r))).mul(dt));
                const next = position.add(velocity.mul(dt)).toVar();
                // The corona's column along this step, exact in height (a Gaussian sheet along a chord).
                const mid = position.add(next).mul(0.5).toVar();
                const ring = length(mid.xz).toVar();
                const height = ring.mul(CORONA.FLARE).add(CORONA.BASE).toVar();
                const low = position.y.div(height);
                const high = next.y.div(height);
                const rise = high.sub(low).toVar();
                const steep = abs(rise).greaterThan(0.02);
                const level = mid.y.div(height);
                const sheet = select(
                    steep,
                    erf(high).sub(erf(low)).div(select(steep, rise, float(1))).mul(HALF_ROOT_PI),
                    exp(level.mul(level).negate()),
                );
                const reach = smoothstep(H.PLUNGE * 0.9, H.DISK_INNER * 1.15, ring)
                    .mul(exp(ring.sub(H.DISK_INNER).mul(-CORONA.FALL)))
                    .mul(smoothstep(1.6, H.DISK_INNER * 1.05, length(mid)))
                    .mul(smoothstep(H.BOUND - 0.4, H.DISK_OUTER * 0.72, length(mid)))
                    .mul(nearCap(ring));
                // (The corona is the lit gas's: it comes with the front of ignition, an arriving lens only.)
                const columnWhole = sheet.mul(length(next.sub(position))).mul(reach);
                const column = (arrival
                    ? columnWhole.mul(smoothstep(0, GREAT_HOLE_ARRIVAL.burn, u.fireFront.sub(ring)))
                    : columnWhole).toVar();
                const cSpeed = sqrt(float(0.5).div(max(ring.sub(1), 0.62)));
                const cTangent = vec3(mid.z.negate(), 0, mid.x).div(max(ring, 0.05));
                const cShift = sqrt(cSpeed.mul(cSpeed).oneMinus())
                    .div(cSpeed.mul(dot(cTangent, normalize(velocity).negate())).oneMinus())
                    .mul(sqrt(max(float(1).sub(float(1).div(max(length(mid), 1.05))), 0.02)));
                const cBeaming = min(mix(float(1), cShift.div(0.84), u.doppler), 2.4).toVar();
                const light = column.mul(cBeaming).mul(through).toVar();
                haze.addAssign(light);
                const lightHeat = pow(float(H.DISK_INNER).div(max(ring, 1.2)), 0.9).mul(pow(cBeaming, 0.6));
                hazeHeat.addAssign(light.mul(lightHeat));
                through.mulAssign(exp(column.mul(-CORONA.ABSORB)));

                If(position.y.mul(next.y).lessThan(0), () => {
                    const hit = mix(position, next, position.y.div(position.y.sub(next.y))).toVar();
                    const radius = length(hit.xz).toVar();
                    If(radius.greaterThan(H.PLUNGE).and(radius.lessThan(H.DISK_OUTER * 1.08)), () => {
                        const toEye = normalize(velocity).negate();
                        const toHit = travelled.add(length(hit.sub(position)));
                        const shaded = shadeDisk(hit, radius, toEye, order, toHit, pixelAngle);
                        const disk = shaded.mul(nearCap(radius)).toVar();
                        colour.addAssign(disk.rgb.mul(through));
                        through.mulAssign(disk.a.oneMinus());
                        // Gas in front of the hole (still on its way in where it crosses), judged at the
                        // crossing itself and eased across the closest approach: judged at the step's
                        // start, the call flipped a whole step at a time, which printed the march's
                        // steps as a sawtooth once the eye was inside the disk (THE EYE GOES IN).
                        const inbound = smoothstep(0.2, -0.2, dot(normalize(hit), normalize(velocity)));
                        front.mulAssign(disk.a.mul(inbound).oneMinus());
                    });
                    order.addAssign(1);
                });
                travelled.addAssign(length(next.sub(position)));
                position.assign(next);
            });
            // A ray still circling when the budget ran out is on the photon ring, not the sky.
            through.mulAssign(escaped);
            // A swallowed ray keeps little of the corona it crossed on the way in.
            haze.mulAssign(mix(float(0.04), float(1), escaped));
        });

        // The corona: one colour for the column, from its light-weighted temperature.
        const flared = LIFE.flare.mul(LIFE.life);
        const warmth = min(hazeHeat.div(max(haze, 1e-4)).mul(0.72).add(0.16), 1.1).mul(u.diskHeat).mul(LIFE.heat);
        const coronaGain = u.diskGain.mul(u.coronaGain).mul(LIFE.corona).mul(flared.mul(0.7).add(1))
            .mul(CORONA.GAIN * 2.7);
        colour.addAssign(blackbody(warmth).mul(haze).mul(coronaGain));
        // The gas's share (the ring, below, keeps its own).
        colour.mulAssign(u.gas);

        // The shadow's edge is exact: a ray from outside is captured iff b < 3√3/2.
        const pixel = pixelAngle.mul(cameraDistance);
        const inbound = along.lessThan(0);
        const outside = smoothstep(pixel.negate(), pixel, impact.sub(H.CRITICAL)).toVar();
        // Light that circled the hole piles up just outside the shadow: the photon ring.
        const beyond = max(impact.sub(H.CRITICAL), 0);
        const ring = exp(beyond.div(0.035).negate()).mul(0.9).add(exp(beyond.div(0.22).negate()).mul(0.12))
            .mul(select(inbound, outside, float(0)))
            .mul(front);
        const side = dot(away, vec3(direction.z, 0, direction.x.negate())).mul(0.5).mul(u.doppler).add(1);
        const ringGain = u.ringGain.mul(u.diskGain).mul(LIFE.gain).mul(flared.mul(0.5).add(1)).mul(2.4);
        const flame = blackbody(u.diskHeat.mul(LIFE.heat).mul(1.02)).mul(ring.mul(side)).mul(ringGain);
        if (arrival) {
            // THE HAIRLINE OF BENT STARLIGHT, until the ring catches fire (GREAT_HOLE_ARRIVAL).
            const hair = exp(beyond.div(0.035).negate()).add(exp(beyond.div(0.22).negate()).mul(STARLIGHT.skirt))
                .mul(select(inbound, outside, float(0)))
                .mul(front);
            colour.addAssign(flame.mul(u.ringFire).add(vec3(...STARLIGHT.colour).mul(hair).mul(u.starlight)));
        } else {
            colour.addAssign(flame);
        }

        // What is behind still shows: past the hole, what the gas leaves of the sky (`through`);
        // in the shadow, what the gas on the near side leaves of the chapter's own shadow sphere.
        const leaves = select(inbound, mix(front, through, outside), through);
        const alpha = clamp(float(1).sub(leaves), 0, 1).mul(u.gas).mul(u.reveal);
        return vec4(colour.mul(u.reveal), alpha);
    })();

    // THE HOLE'S LIGHT IS AT THE HOLE (2026-11-02). The carrier's own depth (120 u out while the eye
    // is in) put the hole's light in front of everything nearer than the hole: the gas giant hung in
    // front of the shadow but under the disk. Each fragment now writes where its light is: on the
    // shadow's surface where the ray meets the shadow (pulled a hair nearer, so the gas in front of
    // the shadow still draws over it), at the ray's closest approach to the hole elsewhere, and
    // never nearer than the carrier's front (the rail and the orbs stay over it).
    material.depthNode = Fn(() => {
        const ray = normalize(positionWorld.sub(cameraPosition)).toVar();
        const eye = cameraPosition.sub(u.hole).div(u.rs).toVar();
        const along = dot(eye, ray).toVar();
        const impact2 = max(dot(eye, eye).sub(along.mul(along)), 0).toVar();
        const crit2 = float(H.CRITICAL * H.CRITICAL);
        const onShadow = impact2.lessThan(crit2);
        const toShadow = along.negate().sub(sqrt(max(crit2.sub(impact2), 0))).toVar();
        const reach = select(onShadow, toShadow, along.negate()).mul(u.rs).mul(GREAT_HOLE_LENS_CARRIER.depthPull);
        const dist = max(reach, float(GREAT_HOLE_LENS_CARRIER.front));
        const viewZ = cameraViewMatrix.mul(vec4(cameraPosition.add(ray.mul(dist)), 1)).z;
        return viewZToPerspectiveDepth(viewZ, cameraNear, cameraFar);
    })();

    const geometry = new THREE.SphereGeometry(shadowRadius * (H.BOUND / H.CRITICAL), 64, 40);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'great-hole-lens';
    mesh.frustumCulled = false;

    /** @type {THREE.Mesh[]} */
    const bands = [];
    const _pos = new THREE.Vector3();
    const _scale = new THREE.Vector3();
    const _quat = new THREE.Quaternion();
    const _x = new THREE.Vector3();
    const _n = new THREE.Vector3();
    const _z = new THREE.Vector3();

    return {
        mesh,
        material,
        uniforms: u,
        /**
         * Per frame: the hole's place and size from the mesh's world matrix, the disk's frame from
         * `diskPivot` (its local XY plane is the disk, +Z its normal), and the gas's motion.
         * @param {THREE.Object3D} diskPivot
         * @param {number} dt seconds
         * @param {number} [shadowScale] the shadow sphere's own scale (it grows out of a point as
         *   the hole arrives): the traced shadow follows it, so the two stay one circle
         * @param {THREE.Vector3|null} [eye] the camera's world position: the carrier shrinks to stay
         *   ahead of it (GREAT_HOLE_LENS_CARRIER)
         */
        update(diskPivot, dt = 0, shadowScale = 1, eye = null) {
            mesh.scale.setScalar(1);
            mesh.updateWorldMatrix(true, false);
            mesh.matrixWorld.decompose(_pos, _quat, _scale);
            u.hole.value.copy(_pos);
            const grown = Number.isFinite(shadowScale) ? Math.max(shadowScale, 1e-3) : 1;
            u.rs.value = Math.max((shadowRadius * _scale.x * grown) / H.CRITICAL, 1e-6);
            // THE EYE GOES IN (GREAT_HOLE_LENS_CARRIER): the carrier keeps its front ahead of the eye.
            if (eye) {
                const C = GREAT_HOLE_LENS_CARRIER;
                const bound = shadowRadius * (H.BOUND / H.CRITICAL) * _scale.x;
                const carrier = THREE.MathUtils.clamp((_pos.distanceTo(eye) - C.front) / Math.max(bound, 1e-6), C.minScale, 1);
                if (carrier < 1) {
                    mesh.scale.setScalar(carrier);
                    mesh.updateWorldMatrix(false, false);
                }
            }
            if (diskPivot) {
                diskPivot.updateWorldMatrix(true, false);
                const e = diskPivot.matrixWorld.elements;
                _x.set(e[0], e[1], e[2]).normalize();
                _n.set(e[8], e[9], e[10]).normalize();
                _z.crossVectors(_x, _n).normalize();
                // Rows: the disk's X, its normal (Y) and Z, in world space.
                u.worldToDisk.value.set(_x.x, _x.y, _x.z, _n.x, _n.y, _n.z, _z.x, _z.y, _z.z);
            }
            // The disk's turns are the hole's, shared by every lens (diskTurns).
            tickGreatHoleLife(dt, mesh);
            const turns = diskTurns;
            const cycle = turns / FLOW_PERIOD;
            const a = cycle - Math.floor(cycle);
            const b = (cycle + 0.5) - Math.floor(cycle + 0.5);
            u.diskRigid.value = (turns * RIGID_RATE) % 1;
            u.flowA.value = (a - 0.5) * FLOW_PERIOD;
            u.flowB.value = (b - 0.5) * FLOW_PERIOD;
            u.flowMix.value = Math.abs((2 * a) - 1);
        },
        /**
         * The hole's place again, from where the mesh now stands: for a chapter that moves the
         * lens's group after update(). Chapter 6 draws its far scene for today's eye and then moves
         * it on by the eye's carry (cosmic-expanse.js updateCosmicExpanseEnvironment), and the rays
         * are traced from the real eye: traced to the place update() read, the omen stood the carry
         * nearer than its own shadow (8.7 degrees round a 7.1-degree shadow by orb 46), and chapter
         * 7's hole took over 18 % smaller and a tenth of the frame higher. A move changes nothing
         * else update() wrote: the size and the disk's frame are the same.
         */
        placeHole() {
            mesh.updateWorldMatrix(true, false);
            u.hole.value.setFromMatrixPosition(mesh.matrixWorld);
        },
        /**
         * The plunge's band: the same gas as the traced disk, drawn flat on a ring in `diskPivot`'s
         * local XY plane (+Z its normal), over the traced disk's own extent (the plunge to past the
         * outer edge). Chapter 7 hands the hole to it once the eye nears the march sphere, so the
         * hand-over changes the bend and nothing else: the lanes, the beaming, the colours and the
         * motion are the lens's own (it reads the lens's uniforms; keep calling update()).
         * @param {{ uFade?: *, uOpacity?: * }} [options] fades (the chapter's, the ecotone bridge)
         * @returns {{ mesh: THREE.Mesh, material: THREE.MeshBasicNodeMaterial, uniforms: object }}
         */
        createBand({ uFade = uniform(1), uOpacity = uniform(1) } = {}) {
            const toRs = H.CRITICAL / shadowRadius;
            const band = new THREE.MeshBasicNodeMaterial();
            band.name = 'Odyssey great hole — band';
            band.transparent = true;
            band.premultipliedAlpha = true;
            band.depthWrite = false;
            band.side = THREE.DoubleSide;
            band.forceSinglePass = true;
            band.fog = false;
            band.userData.emitsBloom = true;
            band.outputNode = Fn(() => {
                // The ring's local XY (pivot units) in the disk's frame: X, the normal, X x normal.
                const p = vec3(positionLocal.x, 0, positionLocal.y.negate()).mul(toRs).toVar();
                const radius = length(p.xz).toVar();
                const toEye = normalize(cameraPosition.sub(positionWorld)).toVar();
                const towardCamera = u.worldToDisk.mul(toEye).toVar();
                const pixelAngle = max(length(fwidth(toEye)), 1e-5);
                // The eye's distance in the band's own Schwarzschild radii (the pivot shrinks it in the plunge).
                const travelled = length(cameraPosition.sub(positionWorld)).div(modelScale.x.mul(1 / toRs));
                const disk = shadeDisk(p, radius, towardCamera, float(0), travelled, pixelAngle).toVar();
                const fade = uFade.mul(uOpacity);
                // The traced disk's front also carries its corona's light; without it the flat band
                // read a third dimmer at the hand-over (CH7_TRACED_HOLE).
                return vec4(disk.rgb.mul(fade).mul(BAND_GAIN), disk.a.mul(fade));
            })();
            band.uniforms = { uOpacity }; // the ecotone crossfade bridge
            const ring = new THREE.RingGeometry(
                shadowRadius * (H.PLUNGE / H.CRITICAL),
                shadowRadius * ((H.DISK_OUTER * 1.08) / H.CRITICAL),
                256,
                16,
            );
            const bandMesh = new THREE.Mesh(ring, band);
            bandMesh.name = 'great-hole-band';
            bands.push(bandMesh);
            return { mesh: bandMesh, material: band, uniforms: { uFade, uOpacity } };
        },
        dispose() {
            geometry.dispose();
            material.dispose();
            bands.forEach((band) => {
                band.geometry.dispose();
                band.material.dispose();
            });
            gasTex.dispose();
        },
    };
}
