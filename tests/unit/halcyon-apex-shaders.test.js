/** Exercise the shared material graphs on both backends, including the no-bloom tier.
 * The driver and the post chain are checked in the playground. */
import {
    afterAll, beforeAll, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { HalcyonApexWorld } from '../../src/themes/halcyon-apex/halcyon-apex-world.js';
import { build, stubRenderer, unassignedReads } from './helpers/tsl-node-build.js';

describe.each(['High', 'Minimal'])('Halcyon Apex %s shaders', (quality) => {
    let world;
    beforeAll(() => {
        world = new HalcyonApexWorld({ scene: new THREE.Scene(), quality, capture: true }).build();
    });
    afterAll(() => world.dispose());

    it.each([
        'sky', 'water', 'ranges', 'islets', 'site', 'crystals', 'halos', 'upfall', 'beads', 'beacons',
        'wisps', 'sparks', 'orbits', 'bursts', 'visitors', 'visitorLights', 'visitorTrails',
    ])('%s builds on WebGPU and WebGL2', (part) => {
        const { mesh } = world.parts[part];
        // Three always supports depth comparison on WebGL2. Its WebGPU
        // backend also has an Android path that compares in the shader.
        for (const [Builder, compare] of [
            [THREE.WGSLNodeBuilder, true],
            [THREE.WGSLNodeBuilder, false],
            [THREE.GLSLNodeBuilder, true],
        ]) {
            const renderer = stubRenderer();
            renderer.hasCompatibility = (name) => name === THREE.Compatibility.TEXTURE_COMPARE && compare;
            renderer.getDrawingBufferSize = (target) => target.set(1600, 900);
            renderer.shadowMap.enabled = Boolean(world.sun);
            renderer.shadowMap.type = THREE.PCFShadowMap;
            const result = build(Builder, mesh, renderer);
            if (result.thrown) throw result.thrown;
            expect(result.heard).toEqual([]);
            for (const field of ['vertex', 'fragment']) {
                const code = result[field];
                const label = `${part} ${field} ${Builder.name}`;
                expect(Buffer.byteLength(code), label).toBeLessThan(48 * 1024);
                expect(code, label).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
                if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(code), label).toEqual([]);
            }
        }
    });
});
