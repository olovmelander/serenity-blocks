/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE JEWEL — the fold's sixth place (orb 55: Kaleidosonic).
 *
 * The inside of a cut gem: a table, a crown and a pavilion of eight facets each and the eight
 * between, dark glass with bright edges, turning slowly. Each facet is a window on one of the
 * worlds the journey has crossed: the lava core's glowing cracks, the deep sea's nets of light,
 * the island's shallows and sand, the mountains' snow, the Earth from orbit, the stars. A
 * different world in every facet, and they change as the gem turns.
 *
 * Met exactly, three times over. A ray runs to the facet it leaves by, lights that facet's
 * edges, and is thrown back in; after the last throw it looks out at a world.
 */
import {
    If, Loop, abs, clamp, cos, dot, float, floor, fract, int, max, mix, mod, reflect, sin, smoothstep, vec2, vec3,
} from 'three/tsl';
import { hash21 } from '../shared/odyssey-tsl-noise.js';
import {
    DEG, N, TAU, film, frameRows, pick, rot2, sq, turn,
} from './fold-tools.tsl.js';

export const JEWEL = Object.freeze({
    frame: [16, 22, -12],
    /** Where the eye sits in the gem (off its axis, so no view is a rosette). */
    eye: [0.42, -0.18, 0.1],
    bounces: 3,
    /** The gem's turn about its own axis: by the clock (rad/s) and by travel (rad per unit). */
    spin: 0.021,
    travelSpin: 0.045,
    /** What is kept of the light at each throw. */
    kept: 0.74,
});

/**
 * The journey's worlds, as a facet shows them: a field of two colours (`low`, `high`) with seams
 * of light in a third (`seam`): the lava core, the deep sea, the island, the mountains, the Earth
 * from orbit, space.
 */
export const JEWEL_WORLDS = Object.freeze({
    low: [
        [0.035, 0.003, 0.0], [0.0, 0.010, 0.050], [0.0, 0.13, 0.16],
        [0.020, 0.050, 0.16], [0.0, 0.020, 0.12], [0.005, 0.0, 0.018],
    ],
    high: [
        [0.16, 0.016, 0.0], [0.0, 0.070, 0.18], [0.15, 0.12, 0.035],
        [0.050, 0.085, 0.20], [0.008, 0.075, 0.26], [0.065, 0.010, 0.15],
    ],
    seam: [
        [1.0, 0.40, 0.04], [0.10, 0.55, 0.66], [0.34, 0.42, 0.30],
        [0.30, 0.26, 0.34], [0.26, 0.34, 0.44], [0.55, 0.44, 0.42],
    ],
});

const ROWS = frameRows(JEWEL.frame);

export function placeJewel({
    rd, tm, zEye, mood, event, flash,
}) {
    const V = JEWEL;
    const spin = tm.mul(V.spin).add(zEye.mul(V.travelSpin)).toVar();
    const r0 = turn(rd, ROWS).toVar();
    const rs = rot2(r0.xz, spin);
    const dir = vec3(rs.x, r0.y, rs.y).toVar();
    const pos = vec3(...V.eye).toVar();
    const acc = vec3(0).toVar();
    const kept = float(1).toVar();
    const travelled = float(0).toVar();
    const facet = float(0).toVar();
    const key = vec3(0.36, 0.80, 0.48);
    const ring = (i, tilt, turnBy) => {
        const th = float(i).mul(TAU / 8).add(turnBy);
        return vec3(cos(th).mul(Math.sin(tilt)), float(Math.cos(tilt)), sin(th).mul(Math.sin(tilt)));
    };
    Loop({
        start: int(0), end: int(V.bounces), type: 'int', condition: '<', name: 'jewelBounce',
    }, ({ jewelBounce }) => {
        const t1 = float(1e3).toVar();
        const t2 = float(1e3).toVar();
        const nHit = vec3(0, 1, 0).toVar();
        const idHit = float(0).toVar();
        const meet = (n, offset, id) => {
            const nn = n.toVar();
            const den = dot(nn, dir).toVar();
            const tt = float(offset).sub(dot(nn, pos)).div(max(den, 1e-4)).toVar();
            If(den.greaterThan(1e-4), () => {
                If(tt.lessThan(t1), () => {
                    t2.assign(t1);
                    t1.assign(tt);
                    nHit.assign(nn);
                    idHit.assign(id);
                }).ElseIf(tt.lessThan(t2), () => {
                    t2.assign(tt);
                });
            });
        };
        // The table above and the culet's small flat below.
        meet(vec3(0, 1, 0), 1.25, float(40));
        meet(vec3(0, -1, 0), 2.9, float(41));
        Loop({
            start: int(0), end: int(8), type: 'int', condition: '<', name: 'jewelFacet',
        }, ({ jewelFacet }) => {
            const i = float(jewelFacet);
            meet(ring(i, 48 * DEG, 0), 2.05, i);
            meet(ring(i, 76 * DEG, TAU / 16), 2.85, i.add(8));
            meet(ring(i, 132 * DEG, TAU / 16), 2.25, i.add(16));
            meet(ring(i, 112 * DEG, 0), 2.75, i.add(24));
        });
        travelled.addAssign(t1);
        // The facet's edge: where the next facet's plane is met almost as soon.
        const near = t2.sub(t1).div(max(travelled, 1e-4)).toVar();
        const edge = float(1).div(float(1).add(near.mul(near).mul(400000.0)));
        const next = reflect(dir, nHit).toVar();
        const glint = clamp(dot(next, key), 0.0, 1.0);
        // P2-F: lower dispersion glint from pow 256 to pow 64 with chromatic diamond fire so
        // facets catch vivid spectral flashes as you glide past.
        const g16 = sq(sq(sq(sq(glint))));
        const fire = sq(sq(g16));
        const spectrum = film(idHit.mul(0.137).add(near.mul(3.0)).add(mood.x.mul(0.5)));
        const fireTint = mix(vec3(1.0, 0.95, 0.88), film(idHit.mul(0.23).add(glint.mul(4.5)).add(mood.x)), 0.68);
        // (Each throw's edges fainter than the last, so the near facets read first.)
        acc.addAssign(spectrum.mul(0.75).add(vec3(0.25, 0.25, 0.25)).mul(edge).mul(sq(kept))
            .mul(0.28));
        // A second reflection just inside each cut. The gemstone turns
        // under the key and carries its colours across the bevel.
        const bevel = smoothstep(0.001, 0.005, near).mul(float(1).sub(smoothstep(0.005, 0.018, near)));
        const split = mix(spectrum, fireTint, glint).mul(bevel).mul(g16).mul(sq(kept));
        // A reflection in the shallow bevel runs on a different angle
        // from the face. The distant reflections lose their white light.
        const rim = float(1).sub(smoothstep(0.003, 0.071, near));
        const glancing = float(1).sub(clamp(dot(nHit, dir), 0, 1));
        const rainbow = film(near.mul(6.7).add(idHit.mul(0.29)).add(mood.y));
        acc.addAssign(rainbow.mul(rim).mul(glancing.add(0.18)).mul(sq(kept)).mul(0.14));
        acc.addAssign(fireTint.mul(fire).mul(kept).mul(0.55).add(split.mul(0.50)));
        facet.assign(facet.mul(3.7).add(idHit).add(float(jewelBounce).mul(11.0)));
        pos.assign(pos.add(dir.mul(t1)));
        dir.assign(next);
        kept.mulAssign(V.kept);
    });
    // What the last facet looks out on: one of the journey's worlds, by the facets met on the
    // way, drawn where the ray left the gem (so the world lies still on its facet).
    const fh = hash21(vec2(facet, 3.3)).toVar();
    // A slow change of mood used to replace a whole facet at once.
    // Dissolve its scene and palette together before the index wraps.
    const phase = fract(fh.add(mood.z.mul(0.5))).mul(6.0).toVar();
    const world = floor(phase).toVar();
    const following = mod(world.add(1), 6.0).toVar();
    const dissolve = smoothstep(0.56, 1.0, fract(phase)).toVar();
    // P2-F: differentiate the 6 journey-memory worlds inside facets instead of reusing one
    // generic noise weave — magma cracks (0), ocean caustics (1), banded island/alpine/orbit
    // horizons (2..4), and pinpoint starfields (5).
    const at = pos.mul(fh.mul(0.9).add(0.7)).add(vec3(fh.mul(31.0), fh.mul(17.0), tm.mul(0.03))).toVar();
    const field = N(at.mul(0.9)).toVar();
    const fine = N(at.mul(2.6).add(vec3(3.1, 7.7, 1.3))).toVar();
    const seam = sq(sq(sq(float(1).sub(abs(fine.mul(2).sub(1)))))).toVar();
    const bands = smoothstep(0.24, 0.78, sin(at.y.mul(3.4).add(field.mul(2.4))).mul(0.5).add(0.5)).toVar();
    const stars = sq(sq(smoothstep(0.68, 0.95, N(at.mul(6.8).add(vec3(7.1, 2.3, 4.9)))))).toVar();
    const isBand = (w) => smoothstep(1.4, 1.6, w).mul(float(1).sub(smoothstep(4.4, 4.6, w)));
    const isBandWorld = mix(isBand(world), isBand(following), dissolve);
    const isSpaceWorld = mix(smoothstep(4.4, 4.6, world), smoothstep(4.4, 4.6, following), dissolve);
    const recollect = (colours) => mix(pick(world, colours), pick(following, colours), dissolve);
    const pattern = mix(smoothstep(0.25, 0.75, field), bands, isBandWorld);
    const detail = mix(seam.mul(field.mul(0.9).add(0.35)), stars.mul(2.4), isSpaceWorld)
        .mul(mix(float(1.15), float(0.45), isBandWorld));
    const scene = mix(recollect(JEWEL_WORLDS.low), recollect(JEWEL_WORLDS.high), pattern)
        .add(recollect(JEWEL_WORLDS.seam).mul(detail));
    const wash = fract(mood.z.mul(3.0)).mul(6.0).toVar();
    const flood = mix(
        pick(floor(wash), JEWEL_WORLDS.seam),
        pick(mod(floor(wash).add(1), 6.0), JEWEL_WORLDS.seam),
        smoothstep(0.54, 1, fract(wash)),
    ).mul(2.4);
    const shown = scene.mul(mix(vec3(1, 1, 1), flood, event.mul(flash).mul(0.6)));
    return acc.add(shown.mul(kept).mul(0.8)).add(vec3(0.004, 0.002, 0.008));
}
