/**
 * shared/keep-colour.js: the hue a tone curve bleaches, laid back at the curve's own brightness.
 * What a player sees of it is judged in captures; this holds the shader both backends print.
 */
import {
    describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { float, uniform, vec4 } from 'three/tsl';
import { easeGreen, keepColour, thinGlow } from '../../src/themes/shared/keep-colour.js';
import { build } from './helpers/tsl-node-build.js';

function shader(Builder) {
    const toned = uniform(new THREE.Vector3(0.9, 0.86, 0.7));
    const light = uniform(new THREE.Vector3(4, 3.4, 0.7));
    const material = new THREE.MeshBasicNodeMaterial();
    material.fragmentNode = vec4(keepColour(toned, light, float(0.9), float(0.3), float(0.5), float(0.5)), 1);
    return build(Builder, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
}

describe('keepColour', () => {
    it.each([
        ['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder],
    ])('builds clean to %s, as one function', (name, Builder) => {
        const { fragment, heard, thrown } = shader(Builder);
        expect(thrown).toBeUndefined();
        expect(heard).toEqual([]);
        expect(fragment).not.toMatch(/NaN|undefined/);
        // Defined once and called: a post that uses it twice does not carry it twice.
        expect(fragment.match(/sh_keepColour\s*\(/g)).toHaveLength(2);
    });

    it('holds an infinite light under the half-float ceiling, so its hue is never NaN', () => {
        expect(shader(THREE.WGSLNodeBuilder).fragment).toMatch(/60000/);
    });
});

describe('thinGlow', () => {
    it.each([
        ['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder],
    ])('builds clean to %s and divides by no zero where the glow is black', (name, Builder) => {
        const material = new THREE.MeshBasicNodeMaterial();
        material.fragmentNode = vec4(thinGlow(uniform(new THREE.Vector3()), uniform(0)), 1);
        const { fragment, heard, thrown } = build(Builder, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
        expect(thrown).toBeUndefined();
        expect(heard).toEqual([]);
        expect(fragment).toMatch(/0\.00001|1e-0?5/);
    });
});

describe('easeGreen', () => {
    it.each([
        ['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder],
    ])('builds clean to %s and divides by no zero where there is no light', (name, Builder) => {
        const material = new THREE.MeshBasicNodeMaterial();
        material.fragmentNode = vec4(easeGreen(uniform(new THREE.Vector3()), float(0.6)), 0, 0, 1);
        const { fragment, heard, thrown } = build(Builder, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
        expect(thrown).toBeUndefined();
        expect(heard).toEqual([]);
        expect(fragment).not.toMatch(/NaN|undefined/);
        expect(fragment).toMatch(/0\.00001|1e-0?5/);
    });
});
