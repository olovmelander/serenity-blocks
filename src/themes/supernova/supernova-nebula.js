/**
 * Supernova — the nebula: what the star has thrown off, and what a clear sends through it.
 *
 * Everything here is a thin shell round the star, and a thin shell needs no march. A view ray
 * meets a sphere at two points in closed form; at each the gas is read from a pattern fixed in
 * DIRECTION (so a shell keeps its filaments as it grows), and the light is weighted by how long
 * the ray stays inside the shell's skin — short where it goes straight through, long where it
 * grazes the edge. That grazing is what draws a bubble's bright rim.
 *
 * One table of rows, walked by one loop, holds every shell on screen:
 *   - the standing shells, which drift outward for minutes and are replaced from the inside;
 *   - the shock fronts a clear sends out and the echoes of a lock: even skins with a thickness,
 *     solved in closed form with no read of the noise at all, so each is a ring of light with a
 *     crisp outer edge and a glow that fades inward;
 *   - the fireball of a detonation (three thick, ragged shells one inside the other).
 * The world writes the rows each frame and packs the live ones at the front, so a quiet nebula
 * pays for the standing shells only.
 *
 * A row is five vec4:
 *   A  radius, how strongly its edge outshines its face (a front: its thickness, in star
 *      radii), pattern frequency, thread sharpness
 *   B  colour one, gain
 *   C  colour two, coverage (the level of the coarse field above which there is gas)
 *   D  how much its outline wobbles, which two of four wobble fields it mixes, kind
 *      (0 = a shell of filaments, 1 = a front)
 *   E  pattern seed (a point of the noise's space), how much it hides of what is behind it
 *
 * No row's outline is a circle: the radius a ray meets is nudged by a slow field read once per
 * pixel in the direction of the ray's closest approach to the star.
 *
 * The remnant has a FORM: the star threw its gas off round an axis (u.axis, the ring's own), so
 * every shell of filaments is thick in a belt round its waist and in the walls of two lobes, and
 * open at its poles. Seen leaning back, the belts are nested ovals round the star and the caps
 * are windows onto the sky behind: an hourglass, not a ball of wool.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    cameraPosition,
    clamp,
    cross,
    dot,
    float,
    int,
    max,
    min,
    mix,
    normalize,
    positionWorld,
    smoothstep,
    sqrt,
    step,
    vec3,
    vec4,
} from 'three/tsl';
import {
    SHELL_STRIDE, snBell, snFxMaterial, snLuma, snPart, snRidge,
} from './supernova-tsl.js';

/** How much finer than the coarse read the third, finest read of a shell's gas is. */
const FINE = 6.3;

/**
 * @param {object} u shared uniforms
 * @param {{ detail?: number }} [options]  detail 2 = a second, finer read per crossing;
 *   3 = a third read on large shells, 4 = use its fourth channel for another braid
 */
export function createNebula(u, { detail = 2 } = {}) {
    const geometry = new THREE.SphereGeometry(380, 24, 16);
    const material = snFxMaterial('SupernovaNebula');
    material.side = THREE.BackSide;

    material.fragmentNode = Fn(() => {
        const ro = cameraPosition.sub(u.centre).toVar();
        const rd = normalize(positionWorld.sub(cameraPosition)).toVar();
        const b = dot(ro, rd).toVar();
        const c0 = dot(ro, ro).toVar();
        // The ray's closest approach to the star: how far, and in which direction.
        const d2 = max(c0.sub(b.mul(b)), 1e-6).toVar();
        const dc = ro.sub(rd.mul(b)).div(sqrt(d2)).toVar();
        const wob = u.noise(dc.mul(0.33).add(vec3(0.27, 0.55, 0.91))).toVar();
        // One pixel at the star's distance, in star radii.
        const pixel = u.pixelAngle.mul(sqrt(c0)).toVar();

        const light = vec3(0.0).toVar();
        const veil = float(0.0).toVar();

        Loop({
            start: int(0), end: int(u.shellCount), type: 'int', condition: '<', name: 'row',
        }, ({ row }) => {
            const base = row.mul(SHELL_STRIDE);
            const A = u.shells.element(base).toVar();
            const B = u.shells.element(base.add(1)).toVar();
            const C = u.shells.element(base.add(2)).toVar();
            const D = u.shells.element(base.add(3)).toVar();
            const E = u.shells.element(base.add(4)).toVar();
            const nudge = mix(mix(wob.r, wob.g, D.y), mix(wob.b, wob.a, D.y), D.z).sub(0.5);
            const radius = A.x.mul(float(1.0).add(nudge.mul(D.x))).toVar();
            const h = b.mul(b).sub(c0).add(radius.mul(radius)).toVar();
            If(D.w.greaterThan(0.5), () => {
                // A front: a skin of some thickness, solved. The light along the ray is how far it
                // runs inside the skin: most where it grazes the skin's inner face, falling to
                // nothing at the outer one. Cubed, so the front is a ring and the film across its
                // face is next to nothing. The skin is thinner than it was asked for: a thick one
                // swept the frame as a smooth band, a lens's ghost rather than a shock.
                const inside = max(radius.sub(A.y), radius.mul(0.5)).toVar();
                const inner2 = inside.mul(inside);
                const outer2 = radius.mul(radius);
                const run = sqrt(max(outer2.sub(d2), 0.0)).sub(sqrt(max(inner2.sub(d2), 0.0)))
                    .div(sqrt(max(outer2.sub(inner2), 1e-6))).toVar();
                // Brighter and dimmer round its rim, never an even hoop; and torn: the shock
                // lights the gas it sweeps up in filaments and knots, with gaps between them.
                const ragged = mix(wob.b, wob.a, D.y).mul(1.5).add(0.25);
                const swept = u.noise(dc.mul(1.6).add(vec3(A.x.mul(0.013), 0.37, A.x.mul(0.007)))).toVar();
                const strands = snRidge(swept.r);
                const torn = strands.mul(strands).mul(strands).mul(1.7).add(0.3)
                    .mul(smoothstep(0.26, 0.56, swept.g).mul(0.75).add(0.25));
                // A hairline where the eye runs along the shock, and the faint glow of the gas
                // it has just swept, fading inward behind it.
                const run2 = run.mul(run).toVar();
                const froth = snRidge(swept.b).pow(6).mul(smoothstep(0.39, 0.64, swept.a));
                const ring = run2.mul(run2).mul(run).mul(1.85).add(run2.mul(froth.mul(1.15).add(0.13)))
                    .mul(ragged)
                    .mul(torn);
                light.addAssign(mix(B.rgb, C.rgb, run2).mul(ring.mul(B.w)));
            }).ElseIf(h.greaterThan(0.0), () => {
                const sq = sqrt(h).toVar();
                // How long the ray stays in the skin, against going straight through it.
                const cosine = sq.div(radius);
                // The skin's outer face is not a hard line: the last stretch of the graze fades, so
                // the brightest band rides just inside the edge and the edge itself dissolves (a
                // crisp rim read as a glass bubble).
                const graze = A.y.div(sqrt(cosine.mul(cosine).add(A.y.mul(A.y))))
                    .mul(smoothstep(0.0, A.y.mul(1.3), cosine)).toVar();
                // Each shell's gas is combed along an axis of its own: the pattern is read from a
                // sphere squeezed along it, so its threads run on as long strands.
                const comb = normalize(E.xyz.sub(0.5)).toVar();
                const room = float(1.0).sub(smoothstep(0.5, 1.15, pixel.div(radius).mul(A.z).mul(FINE * 64))).toVar();
                const crossing = (t, dim) => {
                    const onShell = ro.add(rd.mul(t)).div(radius).toVar();
                    // The remnant's form: a belt round the waist, the walls of two lobes, open poles.
                    const lat = dot(onShell, u.axis).toVar();
                    const high = lat.abs().toVar();
                    const belt = snBell(lat.mul(2.4));
                    const lobe = snBell(high.sub(0.6).mul(2.7));
                    const cap = float(1.0).sub(smoothstep(0.78, 0.97, high));
                    const form = mix(float(1.0), float(0.34).add(belt.mul(1.25)).add(lobe.mul(0.7))
                        .mul(cap.mul(0.9).add(0.1)), u.form).toVar();
                    // Opposite latitudes slip past one another. Keep the warp attached to
                    // the shell so the same cloud can be followed while it stretches.
                    const bend = cross(u.axis, onShell).mul(lat.mul(u.wind.w).mul(0.14));
                    const dir = onShell.sub(comb.mul(dot(onShell, comb).mul(0.67))).add(bend).toVar();
                    const n1 = u.noise(dir.mul(A.z).add(E.xyz)).toVar();
                    // Where the gas is: a wide ramp, so a cloud swells and thins instead of being
                    // cut out; its dense heart a little further up the same field.
                    const gas = smoothstep(C.w, C.w.add(0.36), n1.r).toVar();
                    const heart = smoothstep(C.w.add(0.1), C.w.add(0.46), n1.r);
                    let thread;
                    let weave;
                    let halo;
                    let knot;
                    let dust;
                    if (detail >= 2) {
                        // Warped hard by the coarse read: the threads swirl along its flow as long
                        // strands instead of closing into small loops.
                        const flow = dir.mul(A.z.mul(2.35)).add(n1.xyz.sub(0.5).mul(0.68)).add(E.zxy).toVar();
                        const n2 = u.noise(flow).toVar();
                        const ridge = snRidge(n2.r).toVar();
                        thread = ridge.pow(A.w.mul(1.66)).toVar();
                        halo = ridge.mul(ridge).mul(ridge);
                        // A sparse second family, coming and going along its length (more of it
                        // drew a tangle: every thread crossing every other).
                        // Ridges folded back on themselves, like fibres inside a veil.
                        // The close pair follows the main strand and frays in dense gas.
                        // The displaced coordinate can leave the unit interval. Keep the
                        // base non-negative for the fractional power at the two extremes.
                        const split = max(snRidge(n2.r.add(n2.b.sub(0.38).mul(0.24))), 0.0).toVar();
                        weave = split.pow(A.w.mul(2.1)).mul(smoothstep(0.36, 0.72, n2.a)).mul(0.65)
                            .add(snRidge(n2.g).pow(A.w.mul(1.7)).mul(smoothstep(0.52, 0.7, n2.b)).mul(0.31))
                            .toVar();
                        // Knots: where a thread runs through a dense spot of a second field it
                        // brightens into a clump of hot gas.
                        knot = smoothstep(0.64, 0.86, n2.g).mul(thread).mul(heart.mul(0.7).add(0.3));
                        // Dust: dark lanes across the gas, cut by the same medium-scale read.
                        dust = smoothstep(0.44, 0.76, n2.a).mul(gas).mul(float(1.0).sub(thread)).toVar();
                        if (detail >= 3) {
                            // The finest threads, only on a shell large enough on screen that a
                            // texel of this read is no smaller than a pixel (there are no mips).
                            If(room.greaterThan(0.01).and(gas.greaterThan(0.01)), () => {
                                const n3 = u.noise(
                                    dir.mul(A.z.mul(FINE)).add(n2.xyz.sub(0.5).mul(0.26)).add(E.yzx),
                                ).toVar();
                                const fine = snRidge(n3.r).pow(A.w).mul(smoothstep(0.28, 0.72, n2.g));
                                weave.addAssign(fine.mul(room).mul(0.63));
                                const mottling = n3.b.mul(1.46).add(0.26);
                                thread.mulAssign(mix(float(1.0), mottling, room));
                                dust.mulAssign(float(1.0).sub(n3.g.mul(0.5).mul(room)));
                                if (detail >= 4) {
                                    weave.addAssign(snRidge(n3.a).pow(A.w.mul(1.7))
                                        .mul(smoothstep(0.54, 0.79, n3.g)).mul(room)
                                        .mul(0.35));
                                }
                            });
                        }
                    } else {
                        const ridge = snRidge(n1.g).toVar();
                        // One read: the threads are as thin as the coarse field can draw them.
                        thread = ridge.pow(A.w.mul(0.9));
                        halo = ridge.mul(ridge).mul(ridge);
                        weave = snRidge(n1.a).pow(A.w).mul(0.25);
                        knot = float(0.0);
                        dust = smoothstep(0.6, 0.82, n1.a).mul(gas).mul(0.6);
                    }
                    // A body of glowing gas (the nebula's mass, not only its outlines), threads in
                    // their own glow running through it, brightening and fading along their way,
                    // and knots burning on them; dust lanes dim all of it.
                    const run = smoothstep(0.3, 0.7, n1.g);
                    const body = gas.mul(gas).mul(0.048).add(heart.mul(0.054));
                    const lines = gas.mul(halo.mul(0.087).add(thread.mul(run.mul(0.95).add(0.1))).add(weave.mul(0.8)))
                        .add(knot.mul(1.4));
                    const clear = float(1.0).sub(dust.mul(0.9));
                    const shown = step(0.0, t).mul(dim).mul(form);
                    // The gas hides what lies behind it a little; the dust a lot.
                    const veilHere = gas.mul(0.18).add(lines.mul(0.4)).add(dust.mul(1.1)).mul(shown);
                    // One hue over wide patches, the shell's second in others, met over a narrow
                    // band whose chroma is lifted (gold and teal mixed straight go lime); the
                    // brightest threads and the knots burn toward white.
                    const k = smoothstep(0.4, 0.6, n1.b).toVar();
                    const blend = mix(B.rgb, C.rgb, k);
                    const grey = snLuma(blend);
                    const lift = k.mul(float(1.0).sub(k)).mul(2.4).add(1.0);
                    const hue = max(blend.sub(grey).mul(lift).add(grey), vec3(0.0));
                    const hot = thread.mul(thread).mul(run).mul(gas).mul(0.22)
                        .add(knot.mul(0.7));
                    return vec4(
                        hue.mul(lines.add(body)).mul(clear).mul(shown).add(vec3(hot.mul(clear).mul(shown))),
                        veilHere,
                    );
                };
                // The far side is seen through the shell's own gas: a little dimmer.
                const near = crossing(b.negate().sub(sq), 1.0).toVar();
                const far = crossing(b.negate().add(sq), 0.62).toVar();
                // The observer sees the back wall through the front wall's dust.
                const back = float(1.0).sub(clamp(near.a.mul(E.w), 0.0, 0.88));
                const both = near.add(far.mul(back)).mul(graze).toVar();
                light.addAssign(both.rgb.mul(B.w));
                veil.addAssign(both.a.mul(E.w));
            });
        });

        // The star's own light, scattered by the thin gas that fills the nebula.
        const reach = d2.div(u.starR.mul(u.starR).add(1e-4));
        const haze = u.corona.mul(u.haze).mul(float(0.055).div(float(1.0).add(reach.mul(0.02))))
            .add(u.corona.mul(u.haze).mul(float(0.5).div(float(1.0).add(reach.mul(reach).mul(0.004)))).mul(0.12));
        light.addAssign(haze);

        const alpha = clamp(veil, 0.0, 0.7);
        return vec4(min(light.mul(u.breath), vec3(60.0)), alpha);
    })();

    return snPart('SupernovaNebula', geometry, material, 10);
}
