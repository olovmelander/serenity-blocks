import {
    afterAll, beforeAll, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { ChiralGoldWorld } from '../../src/themes/chiral-gold/chiral-gold-world.js';
import { build, stubRenderer, unassignedReads } from './helpers/tsl-node-build.js';

// High uses the planar reflector, bead glints and a braid. Minimal has an
// independent analytic reflection and omits the more expensive details.
describe.each(['High', 'Minimal'])('Chiral Gold %s shaders', (quality) => {
    let world;
    beforeAll(() => {
        world = new ChiralGoldWorld({ quality, scene: new THREE.Scene(), capture: true }).build();
        // Supply the prefilter output dimensions without rendering the six cube faces.
        world.textures.studio.mapping = THREE.CubeReflectionMapping;
        world.textures.studio.isPMREMTexture = true;
        world.textures.studio.mipmaps = [{ width: world.tier.studio / 4 }];
    });
    afterAll(() => world?.dispose());

    it.each([
        ['WGSL', THREE.WGSLNodeBuilder],
        ['GLSL', THREE.GLSLNodeBuilder],
    ])('builds the hall and the gameplay figures in %s', (backend, Builder) => {
        const renderer = stubRenderer();
        renderer.getDrawingBufferSize = (target) => target.set(1280, 720);
        const seen = new Set();
        world.root.traverse((mesh) => {
            if (!mesh.isMesh || seen.has(mesh.material)) return;
            seen.add(mesh.material);
            const shader = build(Builder, mesh, renderer);
            const label = mesh.material.name || mesh.name;
            expect(shader.thrown, label).toBeUndefined();
            expect(shader.heard, label).toEqual([]);
            for (const stage of ['vertex', 'fragment']) {
                const code = shader[stage];
                expect(code, label).toContain(backend === 'WGSL' ? `@${stage}` : 'void main()');
                expect(code, label).not.toMatch(/\bNaN\b|\bInfinity\b|\[object Object\]/);
                if (backend === 'WGSL') expect(unassignedReads(code), label).toEqual([]);
            }
        });
        expect(seen.has(world.ring.dial.material)).toBe(true);
        expect(seen.has(world.tracery.material)).toBe(true);
    }, 30000);
});
