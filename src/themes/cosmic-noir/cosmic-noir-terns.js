/**
 * Terns crossing the light. One small dynamic mesh, at sea level behind
 * the station. A bank rotates the entire bird about its flight path. The
 * wrist trails the shoulder on the downstroke and straightens in a glide.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, float, normalize, positionWorld, screenUV, uniform, vec3,
} from 'three/tsl';
import { TAU, cnBeam, cnPart } from './cosmic-noir-tsl.js';

// Distance behind the leader, altitude offset, distance offshore, wingspan.
const FLOCK = [
    [0, 0, 0, 1.85], [1.73, 1.08, 2.45, 1.57], [3.41, -0.37, -1.2, 1.79],
    [4.34, 1.81, 3.2, 1.43], [6.8, 1.35, 3.9, 1.31],
];
const VERTICES = 16;
const FACES = [
    // Beak, breast and forked tail.
    0, 1, 2, 0, 3, 1, 1, 2, 4, 1, 3, 5,
    // Root, wrist, knuckle and tip of each wing.
    1, 2, 6, 2, 6, 7, 6, 7, 8, 7, 8, 9, 8, 9, 10,
    1, 3, 11, 3, 11, 12, 11, 12, 13, 12, 13, 14, 13, 14, 15,
];

export function createTerns(u) {
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.Float32BufferAttribute(new Float32Array(FLOCK.length * VERTICES * 3), 3);
    geometry.setAttribute('position', positions.setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(FLOCK.flatMap((_, i) => FACES.map((v) => i * VERTICES + v)));
    const material = new THREE.MeshBasicNodeMaterial({
        side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true, fog: false,
    });
    material.name = 'CosmicNoirTerns';
    material.colorNode = Fn(() => {
        const fog = u.smokeAt(screenUV);
        const shaft = cnBeam(normalize(positionWorld.sub(u.pulsar)), u.beam);
        return vec3(float(0.001).add(u.skyGlow.mul(0.09)).add(fog.x.mul(0.22)).add(shaft.mul(0.085)));
    })();
    const opacity = uniform(0);
    material.opacityNode = opacity;
    const part = cnPart('CosmicNoirTerns', geometry, material, -95);
    part.mesh.visible = false;
    let primed = false;
    part.update = (time, reduced) => {
        const pass = Math.floor(time / 53);
        const age = time - pass * 53 - 8.6 - 4.3 * Math.sin(pass * 3.8);
        // Feather both ends on ultrawide screens, where the crossing can
        // begin inside the frame. Compile the material once on the very
        // first frame using the zero-area geometry, before a visible pass.
        const fade = Math.max(0, Math.min(1, age, (13.4 - age) * 0.63));
        opacity.value = reduced ? 0 : fade * Math.max(0, 0.94 - u.rain.value * 1.13);
        part.mesh.visible = !primed || opacity.value > 0;
        primed = true;
        if (opacity.value === 0) return;
        const dir = pass % 2 === 0 ? 1 : -1;
        const count = 3 + ((pass + 1) % 3);
        geometry.setDrawRange(0, count * FACES.length);
        for (let i = 0; i < count; i++) {
            const [lag, rise, depth, span] = FLOCK[i];
            const t = age + i * 0.61 + pass;
            const x = dir * (age * 4.8 - 13.4 - lag) + (dir < 0 ? 22 : 0);
            const z = -36 + depth + 0.39 * x;
            const y = 6.95 + rise + Math.sin(t * 0.87) * 0.68 + Math.sin(pass * 2.41);
            const bank = Math.sin(t * 1.41) * 0.62;
            const stroke = TAU * t * (2.12 + 0.044 * i);
            const beat = Math.max(0, Math.sin(t * 2.55) - 0.12);
            const elbow = 0.37 + beat * Math.sin(stroke) * 0.81;
            const wrist = -0.26 + beat * Math.sin(stroke - 0.83) * 1.05;
            // Orthonormal frame along the diagonal course, in wingspans.
            let slot = i * VERTICES;
            const at = (forward, up, side) => {
                const f = forward * dir;
                positions.setXYZ(
                    slot++,
                    x + span * (0.932 * f - 0.363 * side),
                    y + span * up,
                    z + span * (0.363 * f + 0.932 * side),
                );
            };
            at(0.24, 0.012, 0);
            at(0.065, -0.045, 0);
            at(-0.09, 0.017, -0.05);
            at(-0.09, 0.017, 0.05);
            at(-0.24, 0.045, -0.083);
            at(-0.24, 0.045, 0.083);
            for (let sign = -1; sign <= 1; sign += 2) {
                const a = elbow + sign * bank;
                const b = wrist + sign * bank;
                const h = Math.sin(a) * 0.24;
                const r = sign * Math.cos(a) * 0.24;
                const dh = Math.sin(b) * 0.26;
                const dr = sign * Math.cos(b) * 0.26;
                at(0.148, h, r);
                at(-0.028, h - 0.017, r);
                at(0.061, h + dh * 0.57, r + dr * 0.57);
                at(-0.041, h + dh * 0.59, r + dr * 0.59);
                at(-0.091, h + dh, r + dr);
            }
        }
        positions.needsUpdate = true;
    };
    return part;
}
