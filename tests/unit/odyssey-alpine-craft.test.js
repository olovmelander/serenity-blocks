import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { alpineCrags, createAlpineCrags } from '../../src/rendering/odyssey/world/odyssey-alpine-crags.js';
import { plantIslandBanks } from '../../src/rendering/odyssey/world/odyssey-island-banks.js';
import { odysseyWorldHeight } from '../../src/rendering/odyssey/world/odyssey-world-height.js';

describe('alpine shelves above the tarn', () => {
    const sites = alpineCrags(odysseyWorldHeight);
    const plants = plantIslandBanks(odysseyWorldHeight, true);
    it('sinks each fracture into the local slope and leaves the ibex shelf clear', () => {
        expect(sites).toEqual(alpineCrags(odysseyWorldHeight));
        expect(sites.length).toBeGreaterThan(100);
        expect(sites.every(({
            x, z, y, sy, ground,
        }) => (
            ground === odysseyWorldHeight(x, z) && y < ground && y + sy > ground
        ))).toBe(true);
        expect([...plants, ...sites].some(({ x, z }) => (
            x > -170 && x < -134 && z < -546 && z > -581
        ))).toBe(false);
    });

    it('draws the complete broken rock in one bounded instance batch', () => {
        const material = new THREE.MeshBasicMaterial();
        const rocks = createAlpineCrags(sites, material);
        const { position, normal, aRock } = rocks.geometry.attributes;
        expect(rocks.count).toBe(sites.length);
        expect(aRock.count).toBe(rocks.count);
        expect((position.count * rocks.count) / 3).toBeLessThan(32000);
        const n = new THREE.Vector3();
        for (let i = 0; i < normal.count; i += 1) {
            expect(n.fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 4);
        }
        const transform = new THREE.Matrix4();
        for (let i = 0; i < rocks.count; i += 1) {
            rocks.getMatrixAt(i, transform);
            expect(transform.determinant()).toBeGreaterThan(0);
            expect(rocks.boundingSphere.containsPoint(n.setFromMatrixPosition(transform))).toBe(true);
        }
        rocks.dispose();
        rocks.geometry.dispose();
        material.dispose();
    });

    it('keeps alpine flowers rooted in their own elevation band', () => {
        expect(plants).toEqual(plantIslandBanks(odysseyWorldHeight, true));
        expect(new Set(plants.map((p) => p.species))).toEqual(new Set(['gentian', 'buttercup', 'saxifrage']));
        expect(plants.every(({ x, y, z }) => y === odysseyWorldHeight(x, z) && y >= 315 && y <= 405)).toBe(true);
    });
});
