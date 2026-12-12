/**
 * The sundial written in the air. A single patch of sky behind the towers,
 * centred on the moving braid. Collapse its quad when no marks are live,
 * retaining the pipeline warmed with the rest of the scene.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, abs, atan, cos, exp, float, fract, length, max, min, mix,
    positionGeometry, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { TAU, smooth } from './sunbraid-core.js';
import { flashScale } from '../../utils/photosensitivity.js';

const SPAN = 0.39;
const phaseAt = (age, duration) => (age < 0 ? 1 : Math.min(age / duration, 1));
const swell = (p) => smooth(0, 0.12, p) * (1 - smooth(0.39, 1, p));

/** Each stroke runs to completion even when a different clear follows it. */
export function coronaState(world, time, strokes, hours, strength, accents) {
    const single = phaseAt(time - world.singleAt, 1.14);
    const double = phaseAt(time - world.doubleAt, 1.65);
    const triple = phaseAt(time - world.tripleAt, 2.25);
    const chain = phaseAt(time - world.cascadeAt, 2.45);
    strokes.set(single, double, triple, chain);
    const spin = phaseAt(time - world.spinAt, 1.65);
    const broken = phaseAt(time - world.breakAt, 1.76);
    accents.set(spin, broken);
    const b2b = phaseAt(time - world.b2bAt, 3.8);
    const crown = phaseAt(time - world.braid.noonAt, 8.1);
    const dawn = world.braid.duskTo === 0 ? phaseAt(time - world.braid.duskAt, 5.5) : 1;
    hours.set(b2b, crown, dawn, Math.min(1, world.cascadeDepth / 6));
    const noon = smooth(0, 0.17, crown) * (1 - smooth(0.59, 1, crown));
    strength.set(world.white, swell(b2b), noon, swell(dawn));
    return Math.max(
        strength.x,
        strength.y,
        strength.z,
        strength.w,
        swell(single),
        swell(double),
        swell(triple),
        swell(chain),
        swell(spin),
        swell(broken),
    );
}

const bell = (d, width) => {
    const q = d.div(width);
    return exp(q.mul(q).negate());
};
const line = (d, width) => bell(d, width).add(bell(d, width * 4).mul(0.19));
const envelope = (age) => smoothstep(0, 0.12, age).mul(float(1).sub(smoothstep(0.39, 1, age)));

export function createCorona(u, t) {
    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true, premultipliedAlpha: true, depthWrite: false, fog: false,
    });
    const on = uniform(0);
    const strokes = uniform(new THREE.Vector4(1, 1, 1, 1));
    const hours = uniform(new THREE.Vector4(1, 1, 1, 0));
    const power = uniform(new THREE.Vector4());
    const accents = uniform(new THREE.Vector2(1, 1));
    const motion = uniform(1);
    const gain = uniform(1);
    material.positionNode = Fn(() => {
        const p = positionGeometry.xy.mul(on).mul(SPAN);
        const dir = u.centre.add(u.east.mul(p.x)).add(u.north.mul(p.y));
        return u.eye.add(dir.mul(14500));
    })();
    material.outputNode = Fn(() => {
        const p = positionGeometry.xy.mul(SPAN).toVar();
        const r = length(p).max(0.0001).toVar();
        const theta = atan(p.y, p.x).toVar();
        const turn = theta.div(TAU).toVar();
        const rgb = vec3(0).toVar();
        const gold = vec3(1.75, 0.81, 0.24);
        const opal = vec3(0.28, 1.3, 1.42);
        const tint = cos(vec3(0, -TAU / 3, TAU / 3).add(theta.sub(u.braidAngle))).mul(0.43).add(0.57).toVar();

        // One travelling crescent, two crossing arcs or a three-lobed knot.
        If(min(strokes.x, min(strokes.y, strokes.z)).lessThan(1), () => {
            const sweep = theta.sub(strokes.x.mul(motion).mul(4.4));
            const rim = r.sub(strokes.x.mul(0.09).add(0.066));
            rgb.addAssign(gold.mul(line(rim, 0.0021)).mul(smoothstep(-0.2, 1, cos(sweep)))
                .mul(envelope(strokes.x)));
            const twist = theta.add(strokes.y.mul(motion).mul(2.2));
            const cross = cos(twist.mul(2)).mul(0.035);
            const eyes = abs(r.sub(strokes.y.mul(0.056).add(0.085))).sub(abs(cross));
            rgb.addAssign(mix(gold, opal, sin(twist).mul(0.5).add(0.5))
                .mul(line(eyes, 0.0021)).mul(envelope(strokes.y)));
            const petals = cos(theta.sub(u.braidAngle).sub(strokes.z.mul(motion)).mul(3));
            const knot = r.sub(petals.mul(0.059).add(0.12));
            const threads = line(knot, 0.0023).add(line(knot.add(0.012), 0.0016).mul(0.62));
            rgb.addAssign(tint.mul(threads).mul(envelope(strokes.z)).mul(1.75));
        });
        // A no-clear spin winds a little opal hook in toward the suns.
        If(accents.x.lessThan(1), () => {
            const turnIn = turn.add(accents.x.mul(motion).mul(0.65));
            const hook = fract(turnIn);
            const band = r.sub(hook.mul(0.105).add(0.031));
            const light = sin(hook.mul(Math.PI)).mul(line(band, 0.0026));
            rgb.addAssign(opal.mul(light).mul(envelope(accents.x)));
        });
        // When a chain lets go, a broken outer filament sheds its knots.
        If(accents.y.lessThan(1), () => {
            const at = p.add(vec2(0, accents.y.mul(accents.y).mul(0.16).mul(motion)));
            const arc = atan(at.y, at.x).mul(12);
            const split = length(at).sub(0.15).add(sin(arc).mul(accents.y).mul(0.043));
            const fall = bell(sin(arc), 0.23).mul(line(split, 0.0035));
            rgb.addAssign(mix(gold, opal, sin(theta).mul(0.5).add(0.5)).mul(fall)
                .mul(envelope(accents.y)));
        });
        // The cascade climbs out of the cluster as a widening, revolving screw.
        If(strokes.w.lessThan(1), () => {
            const q = r.sub(strokes.w.mul(0.17).add(0.049));
            const curl = q.mul(35).sub(theta).add(strokes.w.mul(7).mul(motion));
            const ridges = line(fract(curl.div(TAU).mul(3)).sub(0.5), 0.043);
            rgb.addAssign(tint.mul(ridges).mul(bell(q, 0.09)).mul(envelope(strokes.w))
                .mul(hours.w.add(0.45)));
        });
        // Four lines leave one white star. It throws a finely combed corona
        // through a wider fan of light, with colour at its outer ends.
        If(power.x.greaterThan(0.001), () => {
            const v = turn.mul(4).add(u.rayTurn);
            const fibre = texture(t.noise, vec2(v, r.mul(0.32))).level(0.85).g;
            const spoke = abs(cos(theta.mul(6).add(u.rayTurn.mul(4.0))));
            const wing = bell(float(1).sub(spoke), 0.043);
            const rays = wing.mul(0.54).add(smoothstep(0.32, 0.88, fibre).mul(0.46));
            const edge = line(r.sub(0.073), 0.00165).mul(0.84);
            const flare = rays.mul(exp(r.mul(-8.2))).mul(2.8).add(edge);
            rgb.addAssign(mix(vec3(1, 0.91, 0.61), tint, smoothstep(0.06, 0.17, r)).mul(flare).mul(power.x)
                .mul(float(1).sub(power.y.mul(0.8))));
        });
        // Back-to-back sends two opposing comets around the star.
        If(power.y.greaterThan(0.001), () => {
            const phase = turn.sub(hours.x.mul(motion).mul(1.45));
            const orbit = r.sub(0.128).sub(sin(theta.mul(2).add(hours.x.mul(3))).mul(0.038));
            const tail = fract(phase.negate().mul(2)).toVar();
            const head = min(tail, float(1).sub(tail));
            const path = bell(orbit, tail.mul(0.012).add(0.004)).mul(exp(tail.mul(-2.95))).mul(4.5);
            const star = bell(head, 0.009).mul(bell(orbit, 0.043));
            const knots = star.add(bell(head, 0.042).mul(bell(orbit, 0.015))).mul(6.8);
            rgb.addAssign(mix(
                vec3(2.4, 0.46, 0.05),
                vec3(0.05, 1.55, 2.4),
                smoothstep(-0.3, 0.3, cos(phase.mul(TAU))),
            )
                .mul(knots.add(path)).mul(power.y));
        });
        // A perfect clear opens a twelve-petal solar rose. Its engraved
        // outer rim, hinges and little bright points echo the observatory.
        If(power.z.greaterThan(0.001), () => {
            const angle = theta.sub(hours.y.mul(motion).mul(1.42));
            const rose = r.div(smoothstep(0, 0.19, hours.y).mul(0.337).add(0.323)).toVar();
            const petal = cos(angle.mul(12)).mul(0.5).add(0.5);
            const cusp = petal.mul(petal);
            const seam = rose.sub(0.098).sub(petal.mul(0.063));
            const ring = line(rose.sub(0.172), 0.0017).add(line(rose.sub(0.183), 0.0012));
            const crown = line(seam, 0.0021).add(line(seam.add(0.013), 0.00165).mul(0.52));
            const diamonds = abs(rose.sub(0.181)).add(abs(sin(angle.mul(6))).mul(0.064));
            const gems = bell(diamonds, 0.015).mul(3.1);
            const spokes = bell(abs(sin(angle.mul(12))), 0.13).mul(bell(rose.sub(0.164), 0.079));
            const vane = bell(rose.sub(0.17), 0.071).mul(cusp).mul(0.57);
            const goldwork = gold.mul(ring.mul(0.68).add(spokes).add(gems));
            rgb.addAssign(goldwork.add(tint.mul(crown.add(vane)).mul(2.9)).mul(power.z));
        });
        If(power.w.greaterThan(0.001), () => {
            const level = p.y.sub(hours.z.mul(0.13));
            const feather = bell(level, 0.04).mul(bell(p.x, 0.31));
            rgb.addAssign(gold.mul(feather).mul(power.w).mul(0.66));
        });
        const height = positionWorld.y.sub(u.eye.y).div(14500);
        const fade = smoothstep(0.005, 0.058, height).mul(float(1).sub(smoothstep(0.22, 0.368, r)));
        const energy = max(rgb.x, max(rgb.y, rgb.z));
        const rolloff = float(1).div(energy.mul(0.13).add(1));
        return vec4(rgb.mul(rolloff).mul(fade).mul(gain), 0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Sunbraid solar rose';
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    return {
        mesh,
        update(time, dt, world) {
            const live = coronaState(world, time, strokes.value, hours.value, power.value, accents.value);
            on.value = live > 0.0001 ? 1 : 0;
            motion.value = world.reducedMotion ? 0.12 : 1;
            gain.value = 0.44 + flashScale() * 0.56;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
