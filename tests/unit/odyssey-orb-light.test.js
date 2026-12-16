import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import {
    createLevelNodesPilotTSL, createOrbStarsTSL, createOrbWindowTSL,
} from '../../src/rendering/odyssey/level-node-manager.tsl.js';
import { LevelNodeManager } from '../../src/rendering/odyssey/LevelNodeManager.js';
import { makeQuadInstancedGeometry } from '../../src/rendering/odyssey/chapter-environments/shared/odyssey-tsl-billboard.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

describe('the light meeting the current orb', () => {
    it('follows the incoming tangent at the next playable orb, even when later levels are open', () => {
        const nodes = Object.assign(Object.create(LevelNodeManager.prototype), {
            nodes: new Map([0, 0.35, 0.65].map((pathPosition, i) => [
                i + 1, { group: new THREE.Group(), pathPosition },
            ])),
            pathCurve: new THREE.CatmullRomCurve3([
                new THREE.Vector3(-3, 0, 0), new THREE.Vector3(1, 0, 4), new THREE.Vector3(3, 4, 8),
            ]),
            uApproach: uniform(new THREE.Vector3()),
        });
        nodes.updateFromProgress({ furthestLevel: 3, levelProgress: { 1: { completed: true } } });
        expect(nodes.getFrontierPathPosition()).toBe(0.65);
        expect(nodes.getCurrentPathPosition()).toBe(0.35);
        expect(nodes.uApproach.value.dot(nodes.pathCurve.getTangentAt(0.35))).toBeCloseTo(-1);
        nodes.updateFromProgress({ furthestLevel: 1, levelProgress: {} });
        expect(nodes.uApproach.value.length()).toBe(0);
    });

    it.each([['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]])('builds the glass, halo, world and award shaders for %s', (language, Builder) => {
        const pilot = createLevelNodesPilotTSL({ instanceCount: 1 });
        const [glass, halo] = pilot.group.children;
        const atlas = new THREE.DataArrayTexture(new Uint8Array(8), 1, 1, 2);
        const disc = new THREE.Mesh(makeQuadInstancedGeometry(1, {
            aWindow: { array: new Float32Array([0, 0, 0, 1]), itemSize: 4 },
            aCore: { array: new Float32Array([1.5, 0.5, 16, 32767]), itemSize: 4 },
        }), createOrbWindowTSL(atlas).material);
        const star = new THREE.InstancedMesh(new THREE.PlaneGeometry(), createOrbStarsTSL().material, 1);
        star.geometry.setAttribute('aStar', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
        for (const mesh of [glass, halo, disc, star]) {
            const shader = build(Builder, mesh);
            expect(shader.thrown).toBeUndefined();
            expect(shader.heard).toEqual([]);
            if (language === 'WGSL') expect(unassignedReads(shader.fragment)).toEqual([]);
        }
        pilot.dispose();
        atlas.dispose();
        for (const mesh of [disc, star]) {
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
    });
});
