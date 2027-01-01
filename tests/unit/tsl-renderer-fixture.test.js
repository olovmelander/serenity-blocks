import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    atan, hash, positionLocal, vec3,
} from 'three/tsl';
import { build, stubRenderer } from './helpers/tsl-node-build.js';

function fragments(output, builders) {
    const renderer = stubRenderer();
    const geometry = new THREE.PlaneGeometry();
    const material = new THREE.NodeMaterial();
    material.fragmentNode = vec3(output);
    const mesh = new THREE.Mesh(geometry, material);
    try {
        return builders.map((Builder) => {
            const result = build(Builder, mesh, renderer);
            expect(result.thrown).toBeUndefined();
            expect(result.heard).toEqual([]);
            return result.fragment;
        });
    } finally {
        geometry.dispose();
        material.dispose();
    }
}

const wgsl = THREE.WGSLNodeBuilder;
const glsl = THREE.GLSLNodeBuilder;

describe('device-free Three.js builds', () => {
    it('uses the backend coordinate system for two-argument arctangent', () => {
        const [gpu, gl] = fragments(atan(positionLocal.y, positionLocal.x), [wgsl, glsl]);
        expect(gpu).toContain('atan2(');
        expect(gl).toContain('atan(');
        expect(gl).not.toContain('atan2(');
    });

    it.each([[wgsl, glsl], [glsl, wgsl]])('keeps cached functions in the source language of each builder', (a, b) => {
        const builders = [a, b, a, b];
        const shaders = fragments(hash(positionLocal.x.toUint()), builders);
        shaders.forEach((code, index) => {
            if (builders[index] === wgsl) {
                expect(code).toMatch(/\bfn \w+\s*\(\s*seed : u32/);
            } else {
                expect(code).not.toMatch(/\bfn \w+/);
                expect(code).toMatch(/\bfloat \w+\s*\(\s*uint seed/);
            }
        });
    });
});
