/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
import * as THREE from 'three/webgpu';
import {
    Fn, attribute, length, mix, positionGeometry, sin, smoothstep, varying, vec2, vec3,
} from 'three/tsl';
import { ODYSSEY_SEA_LEVEL, ODYSSEY_TARN, odysseyTarnDistance } from './odyssey-world-height.js';
import { TUSSOCK, TUSSOCK_INDICES } from './odyssey-tussock-mesh.js';

// Broken banks along the landing, a second sweep over the rise, then
// taller plants against the dark water. The shallow centre of the field
// stays short where the horses cross. x, z, run, depth, varieties, nests.
const BANKS = [
    [-268, -199, 31, 4, 'oat', 10], [-191, -203, 21, 4, 'oat', 11],
    [-154, -206, 12, 4, 'oat', 9], [-108, -217, 26, 4, 'oat', 14],
    [-62, -221, 12, 5, 'oat', 9], [-25, -221, 22, 4, 'oat', 12],
    [-206, -227, 33, 14, 'gold', 13], [-155, -231, 21, 8, 'bell', 16],
    [-128, -242, 22, 11, 'daisy', 13], [-88, -245, 29, 15, 'gold', 15],
    [-64, -265, 22, 8, 'bell', 15], [-132, -275, 36, 16, 'gold', 16],
    [-183, -285, 23, 12, 'daisy', 14], [-123, -303, 24, 10, 'bell', 15],
    [-60, -316, 27, 8, 'daisy', 11], [-175, -354, 28, 12, 'gold', 12],
    [-118, -366, 34, 11, 'daisy', 14], [-47, -375, 39, 13, 'bell', 9],
    [-183, -399, 19, 4, 'reed', 18], [-256, -399, 14, 4, 'reed', 14],
    [-305, -421, 18, 5, 'reed', 13], [-139, -438, 11, 5, 'reed', 11],
];
// Islands of gentian and saxifrage along the open seams in the pines.
// A second batch lets the coast and the upper pasture cull independently.
const PASTURE = [
    [-246, -526, 18, 7, 'saxifrage', 9], [-205, -526, 13, 5, 'gentian', 11],
    [-191, -546, 11, 6, 'buttercup', 13], [-179, -554, 10, 4, 'saxifrage', 12],
    [-140, -541, 13, 5, 'gentian', 9], [-128, -550, 13, 4, 'buttercup', 8],
    [-274, -583, 20, 7, 'saxifrage', 9], [-258, -599, 17, 7, 'gentian', 12],
    [-286, -626, 13, 7, 'buttercup', 10], [-158, -608, 21, 6, 'gentian', 12],
    [-93, -575, 17, 8, 'saxifrage', 13], [-125, -588, 18, 6, 'saxifrage', 12],
];
const BLOOM = {
    gentian: [0.34, 0.39, 1.65],
    saxifrage: [1.32, 1.2, 1.01],
    buttercup: [1.61, 0.91, 0.08],
    oat: [0.86, 0.62, 0.22],
    reed: [0.52, 0.26, 0.09],
    daisy: [1.32, 1.24, 0.89],
    bell: [0.58, 0.37, 1.02],
    gold: [1.27, 0.74, 0.059],
};
export const BANK_REACH = 360;

/** Same scatter on each visit. Each nest follows the contour, with a few
 * long outliers. The bank heights are sampled once, never on a frame. */
export function plantIslandBanks(heightAt, alpine = false) {
    const plants = [];
    let state = 8138;
    const random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
    for (const [cx, cz, width, depth, species, count] of (alpine ? PASTURE : BANKS)) {
        const reed = species === 'reed';
        const oat = species === 'oat';
        for (let j = 0; j < count; j += 1) {
            const dx = (random() * 2 - 1) * width;
            const dz = ((random() * 2 - 1) * depth) + Math.sin(dx * 0.18) * depth * 0.52;
            const size = 0.91 + random() * 0.69;
            const run = 2.4 + random() * 4.1;
            const seedHead = reed || oat || random() < 0.19;
            for (let i = 0; i < 13; i += 1) {
                const x = cx + dx + (random() + random() - 1) * run;
                const z = cz + dz + (random() + random() - 1) * run * 0.55;
                const y = heightAt(x, z);
                if (y < ODYSSEY_SEA_LEVEL + 2.75) continue;
                if (reed) {
                    const d = odysseyTarnDistance(x, z);
                    if (d < 0.4 || d > 5 || y < ODYSSEY_TARN.waterY) continue;
                } else if (oat ? y > ODYSSEY_SEA_LEVEL + 10 : y < ODYSSEY_SEA_LEVEL + 8.5) continue;
                if (alpine && (y < 315 || y > 405 || (x > -170 && x < -134 && z < -546 && z > -581))) continue;
                const h = (alpine ? 0.86 : 1) * size * (0.63 + random() * 0.94) * (reed ? 1.64 : 1);
                const angle = random() * Math.PI * 2;
                const bloom = seedHead || random() > 0.16 ? BLOOM[species] : BLOOM.daisy;
                plants.push({
                    x, y, z, h, angle, seedHead, species, bloom, tone: random(),
                });
            }
        }
    }
    return plants;
}

/** One indexed draw for foreground relief, over the continuous meadow paint. */
export function createIslandBanks({
    heightAt, time, centre, gustFront, lightAt, finish, alpine = false,
}) {
    const plants = plantIslandBanks(heightAt, alpine);
    const geometry = new THREE.InstancedBufferGeometry();
    const points = [];
    const detail = [];
    for (const [x, y, z, value, cap] of TUSSOCK) {
        points.push(x / 1000, y / 1000, z / 1000);
        detail.push(value / 1000, cap);
    }
    const root = [];
    const lean = [];
    const colour = [];
    const bounds = new THREE.Box3();
    const point = new THREE.Vector3();
    for (const p of plants) {
        root.push(p.x, p.y, p.z, p.h);
        lean.push(Math.cos(p.angle), Math.sin(p.angle), p.seedHead ? 1 : 0, p.tone);
        const hue = p.seedHead && p.species !== 'reed' ? BLOOM.oat : p.bloom;
        colour.push(...hue, p.species === 'oat' ? 1 : 0);
        bounds.expandByPoint(point.set(p.x, p.y, p.z));
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('aBlade', new THREE.Float32BufferAttribute(detail, 2));
    geometry.setIndex(TUSSOCK_INDICES);
    const rows = { aSite: root, aLean: lean, aBloom: colour };
    Object.entries(rows).forEach(([name, data]) => {
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), 4));
    });
    geometry.instanceCount = plants.length;
    geometry.boundingSphere = bounds.expandByScalar(6).getBoundingSphere(new THREE.Sphere());

    const material = new THREE.MeshBasicNodeMaterial();
    material.fog = false;
    material.side = THREE.DoubleSide;
    const paint = varying(vec3(0), 'vBankLight');
    material.positionNode = Fn(() => {
        const site = attribute('aSite', 'vec4');
        const turn = attribute('aLean', 'vec4');
        const bloom = attribute('aBloom', 'vec4');
        const blade = attribute('aBlade', 'vec2');
        const h = positionGeometry.y;
        const tip = h.max(0).toVar();
        const away = length(centre.sub(site.xz));
        const growth = smoothstep(195, BANK_REACH, away).oneMinus().mul(site.w);
        const head = blade.y.mul(turn.z);
        const stem = vec2(0.145, -0.09);
        const fan = mix(positionGeometry.xz, stem, head.mul(0.67));
        const up = h.add(head.mul(h.sub(1.03)).mul(1.3));
        const spread = vec2(fan.x.mul(turn.x).sub(fan.y.mul(turn.y)), fan.x.mul(turn.y).add(fan.y.mul(turn.x)));
        const wind = gustFront(site.xz).toVar();
        const sway = wind.mul(0.27).add(sin(turn.w.mul(6.28).add(time.mul(2.6))).mul(0.056));
        const offset = spread.add(vec2(0.8, 0.6).mul(sway.add(0.12)).mul(tip.mul(tip)));
        const leaf = mix(vec3(0.093, 0.25, 0.052), vec3(0.37, 0.39, 0.074), turn.w)
            .add(vec3(0.14, 0.042, 0.047).mul(bloom.w));
        const highlight = wind.mul(0.29).add(0.98).mul(turn.w.mul(0.33).add(0.77));
        paint.assign(mix(leaf, bloom.rgb, blade.y).mul(blade.x).mul(highlight).mul(lightAt(site.xz)));
        return site.xyz.add(vec3(offset.x, up, offset.y).mul(growth));
    })();
    material.colorNode = finish(paint);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = alpine ? 'odyssey-alpine-flowers' : 'odyssey-island-banks';
    return mesh;
}
