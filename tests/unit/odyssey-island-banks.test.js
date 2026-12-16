import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform, vec3 } from 'three/tsl';
import {
    ODYSSEY_SEA_LEVEL, ODYSSEY_TARN, odysseyTarnDistance, odysseyWorldHeight,
} from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import {
    ODYSSEY_BOULDERS, addIslandRockShade, buildBoulderGeometry, buildBoulderSites,
} from '../../src/rendering/odyssey/world/odyssey-boulders.js';
import { createIslandBanks, plantIslandBanks } from '../../src/rendering/odyssey/world/odyssey-island-banks.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

describe('the island banks', () => {
    const plants = plantIslandBanks(odysseyWorldHeight);
    it('keeps the same clumps on each visit and the reeds on the dry side of the tarn', () => {
        expect(plants).toEqual(plantIslandBanks(odysseyWorldHeight));
        expect(new Set(plants.map((p) => p.species))).toEqual(new Set(['reed', 'gold', 'oat', 'daisy', 'bell']));
        expect(plants.every(({ x, y, z }) => y === odysseyWorldHeight(x, z) && y > ODYSSEY_SEA_LEVEL)).toBe(true);
        const reeds = plants.filter((p) => p.species === 'reed');
        expect(reeds.length).toBeGreaterThan(80);
        expect(reeds.every(({ x, y, z }) => {
            const d = odysseyTarnDistance(x, z);
            return d >= 0.4 && d <= 5 && y >= ODYSSEY_TARN.waterY;
        })).toBe(true);
        expect(plants.filter((p) => p.species === 'oat').every((p) => p.y <= ODYSSEY_SEA_LEVEL + 10)).toBe(true);
    });

    it('projects stone shadows away from the sun, preserving tree shadows and the other channels', () => {
        const plate = {
            x: 0, z: -200, extent: 31, res: 31,
        };
        const data = new Uint8Array(31 * 31 * 4).fill(17);
        const at = (x) => ((15 * 31) + 15 + x) * 4;
        data[at(4)] = 251;
        const rock = {
            x: 0, z: -200, sx: 2, sy: 6, sz: 2, y: 1, ground: 0, shape: 0,
        };
        addIslandRockShade(data, plate, [rock], () => 0, [-1, 0.5, 0]);
        expect(data[at(0)]).toBe(255);
        expect(data[at(4)]).toBe(251);
        expect(data[at(6)]).toBeGreaterThan(data[at(-6)]);
        expect(data.every((n, k) => k % 4 === 0 || n === 17)).toBe(true);
    });

    it('keeps the complete rock field under budget before any tree or distance cull', () => {
        const all = buildBoulderSites(odysseyWorldHeight);
        const { lod, shapes } = ODYSSEY_BOULDERS;
        const costs = shapes.map((shape, i) => {
            const geometry = buildBoulderGeometry(i, lod.near);
            const cost = geometry.attributes.position.count / 3;
            if (shape.fixed) expect(cost).toBeLessThanOrEqual(80);
            geometry.dispose();
            return cost;
        });
        expect(all.length).toBeLessThan(90);
        expect(all.reduce((sum, rock) => sum + costs[rock.shape], 0)).toBeLessThan(25000);
    });

    it.each([THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder])('builds one bounded instanced draw with %s', (Builder) => {
        const mesh = createIslandBanks({
            heightAt: odysseyWorldHeight,
            time: uniform(0),
            centre: uniform(new THREE.Vector2()),
            gustFront: (xz) => xz.x.mul(0.01).sin(),
            lightAt: () => vec3(1),
            finish: (rgb) => rgb,
        });
        const g = mesh.geometry;
        expect(g.instanceCount).toBe(plants.length);
        expect((g.index.count / 3) * g.instanceCount).toBeLessThan(80000);
        const point = new THREE.Vector3();
        expect(plants.every((p) => g.boundingSphere.containsPoint(point.set(p.x, p.y + p.h, p.z)))).toBe(true);
        const result = build(Builder, mesh);
        expect(result.thrown).toBeUndefined();
        expect(result.heard).toEqual([]);
        expect(result.vertex).toContain('aBloom');
        if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(result.vertex)).toEqual([]);
        mesh.material.dispose();
        g.dispose();
    });
});
