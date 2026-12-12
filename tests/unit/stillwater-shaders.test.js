/**
 * Compile the materials of both versions of the lake, including the geometry in the
 * two puppets and the normally hidden effects. This checks TSL emission only. The
 * browser captures also exercise the mirror, the device compiler and the post stack.
 */
import { readFileSync } from 'node:fs';
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { StillwaterWorld } from '../../src/themes/stillwater/stillwater-world.js';
import { build, stubRenderer, unassignedReads } from './helpers/tsl-node-build.js';
import { materialXNoiseFunctions } from './helpers/materialx-noise.js';

async function loadAsset(url) {
    const name = String(url).match(/(?:troll|spirit)-lod\d\.glb|moose\.glb/)?.[0];
    const data = readFileSync(new URL(`../../src/themes/stillwater/assets/${name}`, import.meta.url));
    return this.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
}

const backends = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

describe.each(['High', 'Minimal'])('Stillwater %s materials', (quality) => {
    it.each(backends)('builds %s', async (language, Builder) => {
        const scene = new THREE.Scene();
        const world = new StillwaterWorld({ scene, quality, capture: true }).build();
        const loader = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(loadAsset);
        try {
            expect(await world.prepare()).toBe(true);
            const meshes = new Map();
            scene.traverse((mesh) => {
                if (mesh.isMesh && mesh.material?.isNodeMaterial) meshes.set(mesh.material, mesh);
            });
            for (const id of ['water', 'sky', 'trails', 'lilies']) {
                expect(meshes.has(world.parts[id].mesh.material), id).toBe(true);
            }
            for (const mesh of meshes.values()) {
                const name = mesh.name || mesh.material.name || mesh.parent?.name;
                const shader = build(Builder, mesh, {
                    ...stubRenderer(),
                    getDrawingBufferSize: (size) => size.set(1440, 810),
                });
                expect(shader.thrown, name).toBeUndefined();
                expect(shader.heard, name).toEqual([]);
                for (const stage of [shader.vertex, shader.fragment]) {
                    expect(stage.length, name).toBeGreaterThan(100);
                    expect(stage.length, name).toBeLessThan(128 * 1024);
                    expect(stage, name).not.toMatch(/\b(?:NaN|Infinity)\b|\[object Object\]/);
                    expect(materialXNoiseFunctions(stage), name).toEqual([]);
                    if (language === 'WGSL') expect(unassignedReads(stage), name).toEqual([]);
                }
            }
        } finally {
            loader.mockRestore();
            world.dispose();
        }
    }, 60_000);
});
