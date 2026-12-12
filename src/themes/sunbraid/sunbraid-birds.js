/**
 * Small fork-tailed swifts against the bright air. Two flocks in different
 * thermals. Their wings fold at the wrist on the return stroke.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cos, float, max, mix, positionGeometry, sin, smoothstep, vec3, vec4,
} from 'three/tsl';
import { TAU, mulberry32 } from './sunbraid-core.js';

export function createBirds(u, count) {
    const geometry = new THREE.InstancedBufferGeometry();
    // Beak toward +Z. One slim body, forked tail and two swept, jointed wings.
    const positions = [0, 0, 0.39, 0.081, -0.02, 0.07, 0, 0.063, -0.21, -0.081, -0.02, 0.07];
    const index = [0, 1, 2, 0, 2, 3];
    for (const sign of [-1, 1]) {
        const a = positions.length / 3;
        positions.push(...[
            0, 0, 0.17, sign * 0.42, 0.075, 0.11, sign * 0.59, 0.1, 0.025,
            sign, 0, -0.3, sign * 0.47, 0.04, -0.138, 0, 0, -0.09, sign * 0.143, 0, -0.46,
        ]);
        index.push(...[
            a, a + 1, a + 4, a, a + 4, a + 5, a + 1, a + 2, a + 4,
            a + 2, a + 3, a + 4, a + 5, a + 6, 2,
        ]);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const data = new Float32Array(count * 8);
    const rows = new THREE.InstancedInterleavedBuffer(data, 8, 1);
    rows.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aSwift', new THREE.InterleavedBufferAttribute(rows, 4, 0));
    geometry.setAttribute('aFlight', new THREE.InterleavedBufferAttribute(rows, 4, 4));
    geometry.instanceCount = count;
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const body = attribute('aSwift', 'vec4');
    const flight = attribute('aFlight', 'vec4');
    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const span = abs(p.x);
        const stroke = flight.z;
        const flap = flight.w;
        const wrist = max(span.sub(0.43), 0);
        const fold = wrist.mul(cos(stroke).add(1)).mul(flap).mul(0.28);
        const lift = sin(stroke.sub(span.mul(1.36))).mul(flap).mul(0.63).add(0.14);
        const x = p.x.mul(float(1).sub(fold)).mul(cos(flight.y));
        const y = p.y.add(lift.mul(span)).add(p.x.mul(sin(flight.y)));
        const z = p.z.sub(fold.mul(0.55));
        const co = cos(flight.x);
        const si = sin(flight.x);
        return vec3(x.mul(co).add(z.mul(si)), y, z.mul(co).sub(x.mul(si))).mul(body.w).add(body.xyz);
    })();
    material.colorNode = Fn(() => {
        const tip = smoothstep(0.6, 0.98, abs(positionGeometry.x));
        const dark = u.zenith.mul(0.22).add(vec3(0.043, 0.027, 0.044));
        return vec4(mix(dark, u.horizon.mul(0.6), tip), 1);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Sunbraid swifts';
    mesh.renderOrder = 7;
    mesh.frustumCulled = false;
    const rng = mulberry32(0xaf717);
    const birds = Array.from({ length: count }, (_, i) => ({
        side: i % 2 ? -1 : 1,
        lag: Math.floor(i / 2) * 0.072 + rng() * 0.038,
        across: (rng() - 0.5) * 66,
        rise: rng() * 27,
        phase: rng() * TAU,
        size: 6 + rng() * 4.8,
    }));
    return {
        mesh,
        update(time, dt, world) {
            const clock = (world.glideTime ?? time) * (world.reducedMotion ? 0.3 : 1);
            for (let i = 0; i < count; i++) {
                const b = birds[i];
                const near = b.side > 0;
                const a = (clock * TAU) / (near ? 42 : 57) - b.lag + (near ? -1.72 : 0.5);
                const x = (near ? 303 : -472) + (near ? 285 : 358) * Math.sin(a);
                const z = (near ? -724 : -1195) + 145 * Math.cos(a);
                const y = (near ? 196 : 229) + 44 * Math.sin(a * 2 + 0.58) + b.rise;
                const o = 8 * i;
                data[o] = x + b.across;
                data[o + 1] = y + 3.8 * Math.sin(1.8 * clock + b.phase);
                data[o + 2] = z + b.across * 0.54;
                data[o + 3] = b.size;
                data[o + 4] = Math.atan2((near ? 285 : 358) * Math.cos(a), -145 * Math.sin(a));
                data[o + 5] = 0.54 * Math.sin(a + b.phase * 0.14);
                data[o + 6] = (clock * (14 + b.phase * 0.4) + b.phase) % TAU;
                data[o + 7] = world.reducedMotion ? 0 : 0.5 + 0.5 * Math.sin(clock * 2.45 + b.phase);
            }
            rows.needsUpdate = true;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
