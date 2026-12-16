/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
import * as THREE from 'three/webgpu';
import { CRAG_FACES, CRAG_POINTS } from './odyssey-crag-mesh.js';

// Fracture fans on the outside of the turns. Leave the low shelf
// (-164..-141, -574..-553) to the ibex, their perches and landing arcs.
// Each run is a centre, length, bearing, exposed height and block count.
const RUNS = [
    [-246, -535, 36, 0.26, 4.7, 6], [-194, -547, 21, -0.61, 3.2, 4],
    [-123, -563, 25, -0.32, 5, 5], [-282, -590, 44, -0.73, 8, 6],
    [-235, -661, 87, -0.17, 19, 9], [-214, -685, 64, 0.43, 14.5, 7],
    [-165, -634, 31, -0.5, 8, 4], [-94, -648, 68, 0.32, 10, 6],
    [-332, -706, 82, 0.64, 13, 6], [-270, -718, 48, 0.48, 8, 6],
    [-158, -719, 74, -0.73, 12, 7], [-85, -764, 66, 0.51, 15, 6],
    [-265, -792, 110, 0.28, 14, 8], [-28, -827, 71, -0.64, 14, 7],
    [-355, -765, 69, 0.53, 16, 6], [-247, -684, 38, 0.71, 13, 5],
];

export function alpineCrags(heightAt) {
    const sites = [];
    let seed = 73123;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const seat = (x, z, width, rise, angle) => {
        if (x > -180 && x < -130 && z > -589 && z < -538) return;
        const ground = heightAt(x, z);
        const depth = width * (0.72 + random() * 0.46);
        // Keep the broken foot below the downhill surface even on the
        // steepest shelves. Measure the rotated footprint of the buttress.
        let low = ground;
        for (let i = 0; i < 8; i += 1) {
            const a = (i * Math.PI) / 4;
            const dx = Math.cos(a) * width * 0.91;
            const dz = Math.sin(a) * depth * 0.69;
            low = Math.min(low, heightAt(
                x + dx * Math.cos(angle) + dz * Math.sin(angle),
                z - dx * Math.sin(angle) + dz * Math.cos(angle),
            ));
        }
        const sy = Math.max(rise + width * 0.28, (ground + rise - low + 0.7) / 1.65);
        sites.push({
            kind: 'crag',
            x,
            z,
            ground,
            sy,
            angle,
            width,
            depth,
            y: ground + rise - sy,
            sx: width * 0.62,
            sz: depth * 0.51,
            tone: 0.18 + random() * 0.76,
        });
    };
    for (const [cx, cz, span, bearing, size, count] of RUNS) {
        for (let i = 0; i < count; i += 1) {
            const u = (i + random() * 0.78) / count - 0.5;
            const x = cx + Math.cos(bearing) * span * u;
            const z = cz + Math.sin(bearing) * span * u + (random() - 0.5) * size;
            const rise = size * (0.56 + random() * 0.54) * (1 - 1.12 * Math.abs(u));
            const width = (span / count) * (0.86 + random() * 1.02);
            seat(x, z, width, rise, -bearing + (random() - 0.5) * 0.81);
            // Smaller fallen pieces travel further downslope.
            for (let j = 0; j < 2; j += 1) {
                const spill = 0.8 + random() * 1.92;
                const chip = (width * 0.39) / spill;
                seat(x + (random() - 0.5) * width * 2, z + width * spill, chip, chip * 0.58, random() * 6.28);
            }
        }
    }
    return sites;
}

export function createAlpineCrags(sites, material) {
    const geometry = new THREE.BufferGeometry();
    const points = [];
    for (const index of CRAG_FACES) {
        const i = index * 3;
        points.push(CRAG_POINTS[i] / 1000, CRAG_POINTS[i + 1] / 1000, CRAG_POINTS[i + 2] / 1000);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.computeVertexNormals();
    const look = new THREE.InstancedBufferAttribute(new Float32Array(sites.length * 4), 4);
    geometry.setAttribute('aRock', look);
    const mesh = new THREE.InstancedMesh(geometry, material, sites.length);
    mesh.name = 'odyssey-alpine-crags';
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    sites.forEach((s, i) => {
        // A common dip with local variation keeps the joints related
        // without repeating a row of vertical pillars.
        matrix.makeRotationY(s.angle).scale(scale.set(s.width, s.sy, s.depth)).setPosition(s.x, s.y, s.z);
        matrix.elements[4] += (s.tone - 0.39) * 0.68 * s.sy;
        matrix.elements[6] -= (0.18 + s.tone * 0.16) * s.sy;
        mesh.setMatrixAt(i, matrix);
        look.setXYZW(i, s.tone, -0.21, s.ground, s.y + s.sy - s.ground);
    });
    mesh.computeBoundingSphere();
    return mesh;
}
