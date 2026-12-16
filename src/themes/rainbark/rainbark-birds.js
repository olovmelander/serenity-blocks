/**
 * Rainbark's aviary. One indexed draw including the flowering bough. Only a
 * change of species touches the vertex data. Between arrivals, all we send
 * is one palette of joint transforms shared by WebGPU and WebGL2.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, dot, float, int, max, mix, positionGeometry, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { rbAir, rbFleck, rbPart } from './rainbark-tsl.js';
import { createPoseWriter, flightPlan, JOINTS } from './rainbark-flight.js';
import aviary from './rainbark-aviary.json';

// position, normal, linear albedo, two joint indices and weight, tuck delta
const STRIDE = 15;
const models = [];

/** Decode scripts/blender/rainbark/aviary.py's little-endian rest meshes once. */
export function birdGeometry(species = 0) {
    if (models[species]) return models[species];
    const source = aviary.birds[species] ?? aviary.perch;
    const { count, scale, name } = source;
    const bytes = Uint8Array.from(atob(source.data), (c) => c.charCodeAt(0));
    const data = new DataView(bytes.buffer);
    const vertices = new Float32Array(count * STRIDE);
    const pigment = new THREE.Color();
    for (let i = 0; i < count; i++) {
        const offset = i * 15;
        const v = i * STRIDE;
        for (let c = 0; c < 3; c++) {
            vertices[v + c] = data.getInt16(offset + 2 * c, true) * (scale / 32767);
            vertices[v + c + 3] = data.getInt8(offset + 6 + c) / 127;
        }
        pigment.setRGB(
            bytes[offset + 9] / 255,
            bytes[offset + 10] / 255,
            bytes[offset + 11] / 255,
            THREE.SRGBColorSpace,
        );
        pigment.toArray(vertices, v + 6);
        const joint = bytes[offset + 12];
        vertices[v + 9] = joint;
        vertices[v + 10] = bytes[offset + 14] ? bytes[offset + 13] : joint;
        vertices[v + 11] = bytes[offset + 14] / 255;
        if (joint === 4 || joint === 7) {
            vertices[v + 12] = (0.064 - vertices[v]) * 0.5;
            const z = vertices[v + 2];
            vertices[v + 14] = (Math.sign(z) * 0.057 - z) * (species === 2 ? 0.51 : 0.4);
        }
    }
    const index = new Uint16Array((bytes.length - count * 15) / 2);
    for (let i = 0; i < index.length; i++) index[i] = data.getUint16(count * 15 + i * 2, true);
    models[species] = {
        vertices, index, count, name,
    };
    return models[species];
}

function flightMaterial(u, matrices) {
    const bones = uniformArray(matrices, 'mat4');
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    material.name = 'RainbarkPlumage';
    material.fog = false;
    const skin = attribute('aSkin', 'vec3');
    const tint = attribute('aPigment', 'vec3');
    const tuck = attribute('aFold', 'vec3');
    const normal = attribute('normal', 'vec3');
    const col = varying(vec3(0), 'rbBirdLight');
    material.positionNode = Fn(() => {
        const a = bones.element(int(skin.x.add(0.5))).toVar();
        const b = bones.element(int(skin.y.add(0.5))).toVar();
        const p = vec4(positionGeometry.add(tuck.mul(a.element(0).w)), 1).toVar();
        const world = mix(a.mul(p).xyz, b.mul(p).xyz, skin.z).toVar();
        const n = vec4(normal, 0).toVar();
        const N = mix(a.mul(n).xyz, b.mul(n).xyz, skin.z).toVar();
        N.divAssign(max(N.length(), 0.001));
        const view = u.camPos.sub(world).normalize().toVar();
        const cosSun = dot(N, u.sunDir).toVar();
        const rim = float(1).sub(abs(dot(N, view)).min(1)).toVar();
        const fleck = rbFleck(u, world, { lod: 'fixed' }).mul(u.fleckLight);
        const light = max(fleck, u.fleckMean.mul(u.fleckLight)).toVar();
        const direct = max(cosSun, 0).mul(0.47).add(abs(cosSun).mul(0.13)).add(0.095);
        const sky = u.col.sky.mul(N.y.mul(0.23).add(0.44)).add(u.col.underglow.mul(0.17));
        const diffuse = sky.add(vec3(0.53, 0.49, 0.51).mul(float(1).sub(u.night.mul(0.68))))
            .add(u.sunCol.mul(direct.mul(light)));
        const edge = u.sunCol.mul(light).mul(rim.mul(rim)).mul(0.03);
        // Keep the wood in cool half-light beneath the bird. A thin warm
        // highlight comes and goes as the branch catches the canopy light.
        const wood = float(1).sub(skin.x.min(1));
        const grain = u.fbmLod(vec2(world.x.mul(0.39), world.y.mul(3.2)), 1).g;
        const shade = mix(float(1), grain.mul(0.4).add(0.27), wood);
        col.assign(rbAir(u, tint.mul(diffuse).mul(shade).add(edge), world, null, { billows: 0 }));
        return world;
    })();
    material.colorNode = vec4(max(col, vec3(0)), 1);
    return material;
}

export function createBirds(u, count, seed = 0x6364) {
    const flight = flightPlan(count, seed);
    const branches = birdGeometry(aviary.birds.length);
    const capacity = Math.max(...aviary.birds.map((bird) => bird.count));
    const indices = Math.max(...aviary.birds.map((_, i) => birdGeometry(i).index.length));
    const matrices = Array.from({ length: 1 + count * JOINTS }, () => new THREE.Matrix4());
    const pose = createPoseWriter(matrices);
    const scale = new THREE.Vector3();
    const active = new Int8Array(count).fill(-1);
    const geometry = new THREE.BufferGeometry();
    const buffer = new THREE.InterleavedBuffer(new Float32Array((branches.count + capacity * count) * STRIDE), STRIDE);
    const index = new THREE.BufferAttribute(new Uint16Array(branches.index.length + count * indices), 1);
    buffer.setUsage(THREE.DynamicDrawUsage);
    index.setUsage(THREE.DynamicDrawUsage);
    ['position', 'normal', 'aPigment', 'aSkin', 'aFold'].forEach((key, i) => {
        geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(buffer, 3, 3 * i));
    });
    geometry.setIndex(index);
    buffer.array.set(branches.vertices);
    index.array.set(branches.index);
    geometry.setDrawRange(0, branches.index.length);
    const part = rbPart('RainbarkAviary', geometry, flightMaterial(u, matrices), 66);
    part.slots = flight.slots;
    part.reset = flight.reset;
    part.rise = flight.rise;
    part.update = (time, eye, aspect, reduced) => {
        flight.update(time, eye, aspect, reduced);
        const { branch, slots } = flight;
        matrices[0].makeRotationY(branch.yaw).scale(scale.setScalar(branch.size));
        matrices[0].setPosition(branch.x, branch.y, branch.z);
        let changed = false;
        for (let i = 0; i < count; i++) {
            const b = slots[i];
            const base = i * JOINTS + 1;
            if (b.species !== active[i]) {
                active[i] = b.species;
                changed = true;
                if (b.species >= 0) {
                    const { vertices } = birdGeometry(b.species);
                    const offset = (branches.count + capacity * i) * STRIDE;
                    buffer.array.set(vertices, offset);
                    for (let v = offset; v < offset + vertices.length; v += STRIDE) {
                        buffer.array[v + 9] += base;
                        buffer.array[v + 10] += base;
                    }
                    buffer.addUpdateRange(offset, vertices.length);
                    buffer.needsUpdate = true;
                }
            }
            if (b.species >= 0) pose(b, base);
        }
        if (changed) {
            let at = branches.index.length;
            for (let i = 0; i < count; i++) {
                if (active[i] < 0) continue;
                const src = birdGeometry(active[i]).index;
                const offset = branches.count + i * capacity;
                for (let j = 0; j < src.length; j++) index.array[at++] = offset + src[j];
            }
            geometry.setDrawRange(0, at);
            index.needsUpdate = true;
        }
    };
    return part;
}
