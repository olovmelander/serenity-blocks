/**
 * The broken observatory. One mesh with three nested pivots. The bearings
 * follow the braid, so a spin turns the instrument as well as the shadows.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, cross, dot, float, max, mix, modelNormalMatrix, normalGeometry, normalize,
    positionGeometry, positionWorld, pow, select, smoothstep, texture, uniform, varying, vec3, vec4,
} from 'three/tsl';
import { ORRERY_INDICES, ORRERY_VERTICES } from './sunbraid-orrery-model.js';
import {
    DEG, SUNS, haze, mist, sunLight,
} from './sunbraid-tsl.js';
import { OBSERVATORY, groundHeight } from './sunbraid-plan.js';

function bytes(data) {
    const binary = atob(data);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
}

export function observatoryGeometry() {
    const source = bytes(ORRERY_VERTICES);
    const view = new DataView(source.buffer);
    const positions = new Float32Array(source.length / 4);
    const normals = new Int8Array(positions.length);
    const finish = new Uint8Array(positions.length);
    for (let offset = 0, k = 0; offset < source.length; offset += 12) {
        for (let j = 0; j < 3; j++, k++) {
            positions[k] = view.getInt16(offset + 2 * j, true) / 128;
            normals[k] = view.getInt8(offset + 6 + j);
            finish[k] = source[offset + 9 + j];
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true));
    geometry.setAttribute('aFinish', new THREE.BufferAttribute(finish, 3, true));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(ORRERY_INDICES).buffer), 1));
    return geometry;
}

export function createOrrery(u, t) {
    const geometry = observatoryGeometry();
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    const data = attribute('aFinish', 'vec3').mul(255);
    const hoops = [0, 1, 2].map(() => uniform(new THREE.Vector4(0, 0, 0, 1)));
    const q = select(
        data.y.lessThan(1.5),
        select(data.y.lessThan(0.5), vec4(0, 0, 0, 1), hoops[0]),
        select(data.y.lessThan(2.5), hoops[1], hoops[2]),
    );
    const turn = (p) => p.add(cross(q.xyz, cross(q.xyz, p).add(p.mul(q.w))).mul(2));
    material.positionNode = turn(positionGeometry);
    const face = varying(modelNormalMatrix.mul(turn(normalGeometry)), 'vInstrumentFace');
    const light = uniform(0);
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const N = normalize(face).toVar();
        const kind = data.x;
        const V = normalize(u.eye.sub(P));
        const grit = texture(t.noise, P.xy.div(120)).g.sub(0.5).mul(0.46);
        const stone = mix(vec3(0.51, 0.37, 0.31), vec3(0.74, 0.57, 0.42), kind.min(1));
        const brass = vec3(0.77, 0.43, 0.155);
        const metal = smoothstep(1.5, 1.9, kind);
        const jade = vec3(0.14, 0.59, 0.57);
        const mineral = select(
            kind.lessThan(3.5),
            jade,
            select(
                kind.lessThan(4.5),
                vec3(...SUNS[0].rgb),
                select(kind.lessThan(5.5), vec3(...SUNS[1].rgb), vec3(...SUNS[2].rgb)),
            ),
        );
        const inlay = smoothstep(2.5, 2.9, kind);
        const surface = mix(mix(stone, brass, metal), mineral, inlay);
        const bounce = u.groundLit.mul(0.18).add(u.zenith.mul(0.42)).add(0.018);
        const vis = vec3(1);
        const key = sunLight(u, N, vis, 0.07);
        const weathering = data.z.div(255).add(grit).mul(N.y.mul(0.29).add(0.73));
        const diffuse = surface.mul(key.mul(0.48).add(bounce)).mul(weathering);
        const half = normalize(V.add(u.centre).add(vec3(0, 0.0001, 0)));
        const glint = pow(max(dot(N, half), 0), 16).mul(3.1);
        const rim = smoothstep(0.5, 0.95, float(1).sub(dot(N, V).max(0)));
        // Brass catches the sun, turquoise stays dark until the mechanism wakes.
        const hub = inlay.mul(smoothstep(2.5, 2.9, data.y));
        const fire = glint.add(rim.mul(0.52)).add(0.08).add(light).mul(weathering);
        const hot = surface.mul(fire.add(hub.mul(1.35))).mul(metal);
        return vec4(haze(u, mist(u, diffuse.add(hot), P, vis), P), 1);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Sunbraid observatory';
    const { bearing, range, axis } = OBSERVATORY;
    const a = bearing * DEG;
    const x = Math.sin(a) * range;
    const z = -Math.cos(a) * range;
    mesh.position.set(x, groundHeight(x, z) + axis, z);
    mesh.rotation.y = -a;
    mesh.renderOrder = 5;
    const ax = new THREE.Vector3(1, 0, 0);
    const ay = new THREE.Vector3(0, 1, 0);
    const az = new THREE.Vector3(0, 0, 1);
    const rotor = new THREE.Quaternion();
    const child = new THREE.Quaternion();
    return {
        mesh,
        update(time, dt, world) {
            const phase = u.braidAngle.value;
            const clock = time * (world.reducedMotion ? 0.22 : 1);
            const tilt = 0.82 * Math.sin(phase + clock * 0.104);
            rotor.setFromAxisAngle(ax, tilt);
            hoops[0].value.copy(rotor);
            rotor.multiply(child.setFromAxisAngle(ay, 1.14 * Math.cos(phase - 0.155 * clock)));
            hoops[1].value.copy(rotor);
            rotor.multiply(child.setFromAxisAngle(az, phase + clock * 0.21));
            hoops[2].value.copy(rotor);
            const wake = Math.max(0, 1 - Math.abs(u.wake.value - 2.1) / 1.6);
            light.value = 0.33 * u.arms.value + 0.21 * u.ribbon.value + 1.9 * wake + u.halo.value * 1.1;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
