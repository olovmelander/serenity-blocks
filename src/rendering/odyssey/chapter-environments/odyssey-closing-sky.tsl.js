/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE CLOSING SKY — what the eye sees between the horizon and the fold (masterpiece pass,
 * 2026-11-17).
 *
 * Past the horizon the hole's window used to show a warp tunnel: radial streaks out of a white
 * light, the one picture of the dive that could have been any game's hyperspace. Inside a black
 * hole the light of everything outside is still falling in after the traveller, bent round until
 * the whole sky is one ring; so that is what is here now. The sky the journey came through (its
 * stars drawn out into arcs along the ring, the Milky Way's violet on one side of it, the disk's
 * amber on the other, a razor of gold on its inner edge) comes in from the frame's edges as ONE
 * RING OF STARLIGHT and closes on the middle of the view, winding faster and bluer as it
 * tightens, over the dark the eye is falling into. Where it closes to a point the fold opens
 * (the crossing's wave runs out from the same point), so the last of the old sky turns inside out
 * into the first room.
 *
 * A function of the view ray in the hole's frame, the ring's radius (`ring`, radians: the fall's
 * schedule), the ring's own clock and the drive's travel. No screen derivative: the razor's width
 * comes from the pixel's angle.
 *
 * THE SAME RING AT ANY HOUR (2026-11-17). The ring's slow turn used to be `time * turn` added to
 * its winding, and the winding is sheared across the ring (the inner lanes a little ahead): so the
 * shear grew with the chapter's clock without end. Ten minutes in it was a swirl; after half an
 * hour of play the violet and amber halves were wound into fine concentric rings, and after hours
 * into a pink moiré. The ring now runs on its OWN clock, the chapter's clock taken modulo
 * `clockPeriod` on the CPU (`closingSkyClock`, in double precision), and every term of it is
 * periodic in that period: the turn goes once round in `turnPeriod` (which divides it) and the
 * lanes' shear SWAYS (ahead and back, a sine over `clockPeriod`) instead of growing, as fast at
 * first as it used to grow. So a fresh session looks as it did, and so does every hour after it:
 * the same values at t, t + 1 h and t + 10 h. The abyss stirs on the drive's travel, whose wrap
 * (CH7_WARP_DRIVE.wrap) is a whole number of the lattice's periods at `stir`: no step at the wrap.
 */
import {
    abs, atan, clamp, cos, exp, float, length, log, max, mix, sin, smoothstep, step, vec3,
} from 'three/tsl';
import { latticeNoise3 } from './shared/odyssey-lattice-noise.js';

const TAU = Math.PI * 2;

export const CH7_CLOSING_SKY = Object.freeze({
    /** The ring's radius (rad) before it closes: matches CH7_FALL.ringOpen (> 1.05 for ultrawide). */
    open: 1.06,
    /** Its width (rad) wide open, and nearly closed. */
    widthOpen: 0.13,
    widthClosed: 0.03,
    /** How far the sky's image winds round as the ring closes (rad). */
    wind: 4.2,
    /** How much farther round the inner lanes are wound than the outer, per unit across the ring. */
    lanes: 0.06,
    /** The ring's own clock comes round every this many seconds (every term below divides it). */
    clockPeriod: 1800,
    /** The image's own slow turn: once round in this many seconds (~0.052 rad/s). */
    turnPeriod: 120,
    /** The lanes' sway at its fastest (rad/s of winding), swinging ahead and back over the period. */
    sway: 0.05,
    /** How fast the abyss stirs per unit of the drive's travel (the wrap times this is 64k). */
    stir: 0.05,
    /** Where round the ring the Milky Way and the disk's light sit (rad), on opposite sides. */
    galaxyAt: 2.5,
    diskAt: -0.5,
});

/**
 * The ring's own clock (seconds, 0..clockPeriod) for the chapter's clock `time`: written to the
 * window's uniform each frame, in double precision, so the shader never sees a large time.
 * @param {number} time the chapter's clock (seconds)
 * @returns {number}
 */
export function closingSkyClock(time) {
    const P = CH7_CLOSING_SKY.clockPeriod;
    if (!Number.isFinite(time)) return 0;
    const c = time % P;
    return c < 0 ? c + P : c;
}

/** The lanes' sway's reach (rad of winding): its fastest rate over the period's angular rate. */
const SWAY_REACH = (CH7_CLOSING_SKY.sway * CH7_CLOSING_SKY.clockPeriod) / TAU;

/**
 * How far round the sky's image is wound (rad) at one place across the ring: the CPU twin of the
 * shader's winding, for tests and probes.
 * @param {number} clock the ring's own clock (closingSkyClock; 0 under reduced motion)
 * @param {number} closed how far the ring has closed (0 open .. 1 closed)
 * @param {number} x across the ring, in its widths (0 on its line, positive outward)
 * @returns {number}
 */
export function closingSkyWind(clock, closed, x) {
    const V = CH7_CLOSING_SKY;
    const xc = Math.min(4, Math.max(-2, x));
    const turn = (clock * TAU) / V.turnPeriod;
    const sway = SWAY_REACH * Math.sin((clock * TAU) / V.clockPeriod);
    return ((closed * V.wind) * (1 - (xc * V.lanes))) + turn - (sway * xc * V.lanes);
}

const N = latticeNoise3;
const sq = (x) => x.mul(x);

/**
 * The closing sky's colour for one view ray (linear; call inside a Fn).
 * @param {object} o
 * @param {*} o.ray the view ray in the hole's frame (+Z toward the eye)
 * @param {*} o.clock the ring's own clock (closingSkyClock; times 0 under reduced motion: the caller's)
 * @param {*} o.phase the tunnel's travel (the warp drive's, held once the fold begins)
 * @param {*} o.ring the ring's radius, radians
 * @param {*} o.pix one pixel's angle, radians
 * @returns {*} vec3 node
 */
export function closingSkyColour({
    ray, clock, phase, ring, pix,
}) {
    const V = CH7_CLOSING_SKY;
    const sinT = max(length(ray.xy), 1e-4).toVar();
    const theta = atan(sinT, max(ray.z.negate(), 1e-4)).toVar();
    const closed = float(1).sub(clamp(ring.div(V.open), 0.0, 1.0)).toVar();
    const width = mix(float(V.widthOpen), float(V.widthClosed), closed).toVar();
    // Across the ring: 0 on its line, positive outward.
    const x = theta.sub(ring).div(width).toVar();
    // Round the ring: the sky's image winds as the ring tightens (the inner lanes a little ahead),
    // turns slowly, and its lanes sway ahead and back (closingSkyWind is the same on the CPU).
    const xc = clamp(x, -2.0, 4.0).toVar();
    const turn = clock.mul(TAU / V.turnPeriod);
    const sway = sin(clock.mul(TAU / V.clockPeriod)).mul(SWAY_REACH);
    const wind = closed.mul(V.wind).mul(float(1).sub(xc.mul(V.lanes)))
        .add(turn)
        .sub(sway.mul(xc).mul(V.lanes))
        .toVar();
    const cw = cos(wind);
    const sw = sin(wind);
    const cphi = ray.x.div(sinT).mul(cw).sub(ray.y.div(sinT).mul(sw)).toVar();
    const sphi = ray.y.div(sinT).mul(cw).add(ray.x.div(sinT).mul(sw)).toVar();
    // Stars drawn out along the ring: long arcs, and a finer set between them.
    const arcs = smoothstep(0.64, 0.86, N(vec3(cphi.mul(4.6), sphi.mul(4.6), x.mul(9.5).add(11.0)))).toVar();
    const fine = smoothstep(0.68, 0.90, N(vec3(cphi.mul(11.0), sphi.mul(11.0), x.mul(24.0).add(3.0)))).toVar();
    // The band: sharp against the dark inside it, trailing off outward.
    const band = exp(sq(x).mul(mix(float(0.42), float(3.2), step(x, 0.0))).negate()).toVar();
    const galaxy = sq(sq(clamp(cphi.mul(Math.cos(V.galaxyAt)).add(sphi.mul(Math.sin(V.galaxyAt))), 0.0, 1.0))).toVar();
    const disk = sq(sq(clamp(cphi.mul(Math.cos(V.diskAt)).add(sphi.mul(Math.sin(V.diskAt))), 0.0, 1.0))).toVar();
    const cloud = N(vec3(cphi.mul(2.6), sphi.mul(2.6), x.mul(1.4).add(5.0))).toVar();
    // The starlight goes from warm white to blue-white as the ring tightens (it is falling in faster).
    const starCol = mix(vec3(1.0, 0.86, 0.70), vec3(0.72, 0.84, 1.0), closed);
    const gain = closed.mul(0.8).add(0.42);
    const fromRazor = abs(x.add(0.62)).mul(width);
    const razor = float(1).sub(smoothstep(pix.mul(1.2), pix.mul(3.2).add(width.mul(0.05)), fromRazor));
    const sky = starCol.mul(arcs.mul(0.8).add(fine.mul(0.6)))
        .add(vec3(0.30, 0.20, 0.85).mul(galaxy).mul(cloud.mul(0.8).add(0.2)).mul(0.5))
        .add(vec3(1.0, 0.52, 0.16).mul(disk).mul(cloud.mul(0.5).add(0.5)).mul(0.7))
        .mul(band)
        .mul(gain)
        .add(mix(vec3(1.0, 0.80, 0.50), vec3(1.0, 0.95, 0.88), disk).mul(razor).mul(disk.mul(0.9).add(0.5)).mul(gain));
    // Outside it, what has already passed: the same arcs again, fainter and redder, dying away.
    const after = arcs.mul(exp(max(x.sub(1.5), 0.0).mul(-0.32))).mul(smoothstep(1.2, 2.4, x)).mul(0.10);
    // A final delayed image of the sky just outside the closing ring.
    // The amber disc and indigo arm wind at the same rate as the stars.
    // Keep an angular width as the primary tightens into a single point.
    const lag = x.sub(closed.mul(1.7).add(0.7)).sub(cloud.mul(0.45)).toVar();
    const grain = fine.mul(0.65).add(arcs).add(0.22);
    const thread = exp(sq(lag).mul(-11)).mul(grain);
    const spill = exp(sq(lag).mul(-0.25)).mul(cloud).mul(0.36);
    // The last light to turn the corner is the disk. Its reflection
    // stretches further round as the primary contracts, then sinks into
    // the same violet as the first room's tide.
    const amber = exp(sq(lag.sub(0.63)).mul(-4.2)).mul(cloud).mul(disk)
        .mul(smoothstep(0.3, 0.92, closed))
        .mul(grain);
    const echo = mix(vec3(0.42, 0.30, 0.95), vec3(1.0, 0.48, 0.13), disk.mul(0.75).add(0.25))
        .mul(thread.add(spill)).mul(closed).mul(smoothstep(0.0, 1.0, x));
    // Inside it the dark the eye is falling into: never dead black, a deep violet stirring slowly.
    const deep = N(vec3(cphi.mul(1.4), sphi.mul(1.4), log(theta.add(0.03)).mul(1.3).sub(phase.mul(V.stir))));
    // Light arriving by a longer path. A thin blue sheet splits from
    // the warm side first, then curls into the receding point. Use the
    // same periodic angular coordinates as the sky to avoid a cut at π.
    const sector = sq(cphi).sub(sq(sphi)).mul(cloud.sub(0.45)).toVar();
    const arc = x.sub(1.02).add(sector.mul(0.86)).sub(cloud.mul(0.21)).toVar();
    const strands = exp(sq(arc).mul(-43)).mul(arcs.add(0.18))
        .add(exp(sq(arc.sub(0.39)).mul(-26)).mul(fine.add(0.10)));
    const refraction = mix(vec3(0.10, 0.54, 1.0), vec3(1.0, 0.31, 0.08), disk)
        .mul(strands).mul(smoothstep(0.018, 0.18, ring)).mul(0.64);
    // Expand the two compressed sectors into caustics that trail the
    // contracting ring. Their radial coordinate follows the closing sky.
    const arm = cloud.mul(0.38).add(deep.mul(0.62)).toVar();
    const veil = smoothstep(0.45, 0.85, arm).mul(smoothstep(0.04, 0.26, theta))
        .mul(smoothstep(-1.0, 1.8, x)).mul(closed);
    const sweep = mix(vec3(0.036, 0.039, 0.16), vec3(0.25, 0.046, 0.022), disk)
        .mul(veil).mul(arcs.mul(0.48).add(0.44));
    // The disk and the opposite arm of the galaxy wind into the same
    // image. Bend their light round the axis in log radius so the
    // filaments shrink with the sky. Unit vectors keep the wrap invisible.
    const curl = log(theta.add(0.046)).mul(1.95).add(cloud.mul(0.25)).add(closed.mul(1.6))
        .toVar();
    const tangent = cphi.mul(cos(curl)).sub(sphi.mul(sin(curl))).toVar();
    const side = sphi.mul(cos(curl)).add(cphi.mul(sin(curl))).toVar();
    const lane = tangent.add(deep.sub(0.5).mul(0.36)).toVar();
    const trail = exp(sq(lane).mul(-30)).mul(0.32)
        .add(exp(sq(lane.sub(0.09)).mul(-510)).mul(0.72))
        .add(exp(sq(lane.add(0.18)).mul(-940)).mul(0.35));
    const filaments = mix(vec3(0.105, 0.32, 0.97), vec3(1, 0.37, 0.10), smoothstep(-0.74, 0.74, side))
        .mul(trail).mul(cloud.mul(0.84).add(0.16)).mul(arcs.mul(0.24).add(0.32))
        .mul(smoothstep(0.04, 0.31, theta))
        .mul(smoothstep(-1.6, 1.7, x))
        .mul(closed);
    const abyss = vec3(0.0035, 0.0018, 0.0090)
        .add(vec3(0.020, 0.006, 0.050).mul(smoothstep(0.45, 0.85, deep)).mul(smoothstep(0.02, 0.25, theta)));
    return sky.add(vec3(0.80, 0.26, 0.20).mul(after)).add(echo).add(vec3(0.87, 0.29, 0.08).mul(amber))
        .add(refraction)
        .add(filaments)
        .add(sweep)
        .add(abyss);
}

export default closingSkyColour;
