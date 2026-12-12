/**
 * Spring — the small tortoiseshells and blues among the flowers. One indexed Blender mesh,
 * its wings hinged along the thorax. A glide interrupts each run of wing beats. The two
 * banks of the river have separate flights, as do the two sides of a perfect clear.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, cos, mix, positionGeometry, sin, varying, vec3, vec4,
} from 'three/tsl';
import { BUTTERFLY, TRIANGLES } from './spring-butterfly-model.js';
import { smooth } from './spring-core.js';
import { AIR } from './spring-air.js';

const COATS = [[1.8, 0.39, 0.035], [0.075, 0.63, 1.65], [1.6, 1.17, 0.19], [1.55, 0.16, 0.075]];

function wingMaterial() {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = 'SpringButterflies';
    m.side = THREE.DoubleSide;
    m.fog = false;
    const colour = varying(vec3(0), 'spWing');
    m.vertexNode = Fn(() => {
        const p = positionGeometry;
        const ink = attribute('spInk', 'vec3');
        const origin = attribute('spOrigin', 'vec4');
        const pose = attribute('spPose', 'vec4');
        const dye = attribute('spCoat', 'vec3');
        // Local x is the span. Rotate the left and right wings in opposite directions.
        const beat = pose.x.mul(ink.z);
        const x = p.x.mul(cos(beat)).sub(p.z.mul(sin(beat)));
        const z = p.z.mul(cos(beat)).add(p.x.mul(sin(beat)));
        const y = p.y.mul(cos(pose.y)).sub(z.mul(sin(pose.y)));
        const body = vec3(
            x.mul(cos(pose.z)).sub(y.mul(sin(pose.z))),
            x.mul(sin(pose.z)).add(y.mul(cos(pose.z))),
            p.y.mul(sin(pose.y)).add(z.mul(cos(pose.y))),
        );
        const scales = mix(vec3(0.022, 0.011, 0.027), dye, ink.x);
        colour.assign(mix(scales, vec3(2.1, 1.9, 1.53), ink.y)
            .mul(cos(beat).mul(0.45).add(0.7)).mul(pose.w));
        return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(origin.xyz, 1))
            .add(vec4(body.mul(origin.w), 0)));
    })();
    m.colorNode = colour;
    return m;
}

export class Butterflies {
    constructor(budget) {
        this.residents = 2 + Math.floor(budget / 5);
        this.count = this.residents + budget + 8;
        const geo = new THREE.BufferGeometry();
        const data = new THREE.InterleavedBuffer(Float32Array.from(BUTTERFLY, (x) => x / 1000), 6);
        geo.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
        geo.setAttribute('spInk', new THREE.InterleavedBufferAttribute(data, 3, 3));
        geo.setIndex(TRIANGLES);
        this.flight = new THREE.InstancedInterleavedBuffer(new Float32Array(this.count * 11), 11);
        this.flight.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('spOrigin', new THREE.InterleavedBufferAttribute(this.flight, 4, 0));
        geo.setAttribute('spPose', new THREE.InterleavedBufferAttribute(this.flight, 4, 4));
        geo.setAttribute('spCoat', new THREE.InterleavedBufferAttribute(this.flight, 3, 8));
        this.mesh = new THREE.InstancedMesh(geo, wingMaterial(), this.count);
        this.mesh.name = 'SpringButterflies';
        this.mesh.frustumCulled = false;
    }

    update(world) {
        const {
            airClock: clock, time, reducedMotion, gyres, light, stir,
        } = world;
        const age = time - world.perfectAt;
        const scatter = time - world.lastLockAt;
        const canRise = !reducedMotion && age >= 0 && age < 7;
        this.mesh.count = canRise ? this.count : this.residents;
        const data = this.flight.array;
        for (let i = 0; i < this.mesh.count; i++) {
            const rising = i >= this.residents;
            const side = i % 2;
            const g = gyres[side];
            const phase = i * 2.39996;
            const t = clock * (0.61 + 0.13 * Math.sin(phase)) + phase;
            const lift = rising ? (age - 0.2 - (i % 9) * 0.18) / (4.1 + 0.75 * Math.cos(phase)) : 0;
            const wing = (reducedMotion ? clock * 0.26 : time) + phase;
            const distance = 4.65 + 1.25 * Math.sin(t * 0.78) + (rising ? 1.8 * lift : 0);
            const flee = !rising && !reducedMotion && scatter < 2 && side === +(world.lastLockU >= 0.5)
                ? smooth(0, 0.45, scatter) * (1 - smooth(0.45, 2, scatter)) : 0;
            const sweep = rising ? Math.sin(6.6 * lift + phase * 0.04) * (side ? 1 : -1) : 0;
            const x = 0.65 * Math.cos(t * 1.35) + 0.3 * Math.sin(t * 2.1) + sweep * 0.77;
            const y = 7.12 + 0.32 * Math.sin(1.63 * t) + 0.12 * Math.sin(wing * 4.6)
                + (rising ? 4.65 * lift : 0.59 * flee + 0.28 * stir);
            const size = rising ? smooth(0, 0.1, lift) * (1 - smooth(0.75, 1, lift)) : 1;
            const a = i * 11;
            data[a] = g.x * (distance / AIR.gyre.distance) + x * Math.min(1, world.aspect);
            data[a + 1] = y;
            data[a + 2] = g.z * (distance / AIR.gyre.distance);
            data[a + 3] = size * (0.059 + 0.012 * Math.cos(phase));
            const glide = smooth(0.5, 0.9, Math.sin(wing * 3.8));
            data[a + 4] = 0.36 + (1 - 0.87 * glide) * 0.91 * Math.sin(wing * (29 + 4 * Math.sin(phase)));
            data[a + 5] = -0.5 + 0.62 * Math.cos(t);
            data[a + 6] = 1.25 * Math.sin(t * 1.35) + 0.3 * Math.sin(wing * 3.3);
            data[a + 7] = rising ? 1.3 : 0.11 + 0.83 * light.day;
            data.set(COATS[(i + 2 * Math.floor(i / 4)) % COATS.length], a + 8);
        }
        this.flight.needsUpdate = true;
    }

    dispose() {
        this.mesh.dispose();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
