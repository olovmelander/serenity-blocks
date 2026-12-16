/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE LATTICE — the fold's second place (orb 51).
 *
 * Beams of gold in an endless lattice that winds through itself: two lattices, each wound about
 * the way ahead, one to the right and one to the left, the second half a cell off so it runs
 * through the first's open squares. Lights sit where the first's beams cross.
 *
 * Walked: at each step the distance to the nearest beam of each. Light is summed along the ray by
 * step length (so the picture does not depend on how the steps fall), its width an angle.
 */
import {
    Break, If, Loop, clamp, dot, exp, float, floor, int, length, max, min, mix, sin, smoothstep, vec3,
} from 'three/tsl';
import {
    frameRows, gauss, glowAt, rot2, sq, turn,
} from './fold-tools.tsl.js';

export const LATTICE = Object.freeze({
    frame: [21, -13, 9],
    cell: 3.4,
    beam: 0.03,
    node: 0.12,
    /** The winding: radians per unit of depth (the second lattice winds the other way). */
    twist: 0.055,
    reach: 30,
    fog: 0.085,
    glowK: 90000,
    /** Where the eye rides in the first lattice's cell (off its beams). */
    eye: [1.7, 1.25],
    /** A beam nearer the eye than `nearTo` fades, and is gone by `nearFrom`: the lattice winds
     * slowly, so its beams do sweep through the eye's own line, and one in the lens is a flash. */
    nearFrom: 1.0,
    nearTo: 4.0,
    /** The fewest steps the walk is given: passing one beam takes three or four, so at the Low
     * tier's fourteen the lattice was four beams and the dark. */
    minSteps: 20,
});

const ROWS = frameRows(LATTICE.frame);

function inCell(p, cell) {
    const q = p.div(cell);
    return q.sub(floor(q.add(0.5))).mul(cell);
}

export function placeLattice({
    rd, tm, zEye, mood, event, eventAge, steps, jitter,
}) {
    const V = LATTICE;
    const r = turn(rd, ROWS).toVar();
    const acc = vec3(0).toVar();
    const t = float(0.79).add(jitter.mul(0.12)).toVar();
    const gold = mix(vec3(1.0, 0.56, 0.13), vec3(1.0, 0.40, 0.08), mood.x).toVar();
    const pale = mix(vec3(1.0, 0.86, 0.58), vec3(0.98, 0.74, 0.80), mood.y).toVar();
    // The happening: a bright wave of light running out along the beams.
    const waveAt = eventAge.mul(4.6).sub(6.0).toVar();
    const latSteps = Math.max(V.minSteps, Math.round(steps * 0.85));
    Loop({
        start: int(0), end: int(latSteps), type: 'int', condition: '<', name: 'latStep',
    }, ({ latStep }) => {
        const p = vec3(r.x.mul(t).add(V.eye[0]), r.y.mul(t).add(V.eye[1]), r.z.mul(t).add(zEye)).toVar();
        const wind = p.z.sub(zEye).mul(V.twist).add(tm.mul(0.011)).toVar();
        const a = rot2(p.xy, wind);
        const qa = inCell(vec3(a.x, a.y, p.z), V.cell).toVar();
        const dBeamA = min(min(length(qa.yz), length(qa.xz)), length(qa.xy)).sub(V.beam).toVar();
        const dNode = length(qa).sub(V.node).toVar();
        const b = rot2(p.xy, wind.mul(-0.8).add(0.6));
        const qb = inCell(vec3(b.x, b.y, p.z).add(V.cell / 2), V.cell).toVar();
        const dBeamB = min(min(length(qb.yz), length(qb.xz)), length(qb.xy)).sub(V.beam * 0.55).toVar();
        const d = min(min(dBeamA, dNode), dBeamB).toVar();
        const stepLen = max(d.mul(0.62), t.mul(0.012).add(0.06)).toVar();
        // A ray grazing a joint takes more short steps than its neighbour.
        // Taper the end of the walk so the last joint never cuts in half.
        const last = float(1).sub(smoothstep(latSteps - 6, latSteps, float(latStep)));
        const fog = exp(t.mul(-V.fog)).mul(last);
        // Light runs along the beams in slow pulses.
        const pulse = sin(length(p.xy).mul(0.9).add(p.z.mul(0.55)).sub(tm.mul(0.5))).mul(0.5).add(0.5);
        const surge = gauss(t.sub(waveAt).div(2.6)).mul(event);
        // Alternating warm and blue lattices. Light travels from the
        // joint into its beams in both directions as the surge passes it.
        const jump = sin(p.z.mul(1.42).sub(tm.mul(1.24)).add(p.x.mul(0.7)).add(p.y.mul(1.05)));
        const link = smoothstep(0.66, 0.98, jump);
        const gain = fog.mul(stepLen).mul(pulse.mul(0.41).add(0.33).add(surge.mul(0.91)))
            .mul(smoothstep(V.nearFrom, V.nearTo, t));
        // Integrate over part of the step where a beam is thinner
        // than the sample spacing. Conserve its line brightness.
        const span = t.mul(0.012).add(0.06);
        const radial = t.mul(0.0033).add(V.beam);
        const integrated = span.mul(0.30);
        const energy = radial.div(radial.add(integrated));
        const live = mix(gold, pale, link.mul(0.67));
        const sheath = glowAt(dBeamA, t, V.glowK * 0.074).mul(gain).mul(0.16);
        acc.addAssign(live.mul(glowAt(dBeamA.sub(integrated), t, V.glowK)).mul(gain).mul(energy).mul(link.mul(1.4).add(1.14))
            .add(gold.mul(sheath)));
        // The second helix answers between gold pulses. Cool the farther
        // crossings to keep the nearest gold intersections distinct.
        const reply = float(1).sub(pulse).mul(0.96).add(0.48);
        const farTint = mix(vec3(0.08, 0.85, 0.90), vec3(0.26, 0.29, 1.0), smoothstep(2.0, 21.0, t));
        acc.addAssign(farTint.mul(glowAt(dBeamB.sub(integrated), t, V.glowK)).mul(gain).mul(energy).mul(reply));
        const lamp = glowAt(dNode, t, V.glowK * 0.38).mul(gain).mul(link.add(1.74));
        const iris = gauss(dNode.sub(0.20).mul(17)).mul(gain).mul(link.add(surge));
        acc.addAssign(vec3(1.0, 0.93, 0.80).mul(lamp).add(gold.mul(iris).mul(0.62)));
        t.addAssign(stepLen);
        If(t.greaterThan(V.reach), () => {
            Break();
        });
    });
    // P2-F: deepen the surrounding void to obsidian-indigo so the incandescent golden beams
    // and hypercube stand out with crisp figure-ground separation instead of amber-on-amber wash.
    const warm = clamp(dot(r, vec3(-0.52, -0.38, 0.76)), 0.0, 1.0);
    const air = vec3(0.0025, 0.0035, 0.012)
        .add(vec3(0.085, 0.024, 0.008).mul(sq(sq(warm))))
        .add(vec3(0.008, 0.018, 0.052).mul(smoothstep(-0.2, 0.9, r.y)));
    return acc.add(air);
}
