/**
 * The world's shared uniforms (odyssey-world-uniform.js): in the block the objects of a render
 * share, not in each object's own, so a value that changes is uploaded once a render and not
 * once an object.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    objectGroup, renderGroup, uniform, vec4,
} from 'three/tsl';

import { build } from '../../../../tests/unit/helpers/tsl-node-build.js';
import { worldUniform } from './odyssey-world-uniform.js';

/** The body of the uniform struct a shader declares for a group ('render', 'object'). */
function blockOf(shader, group) {
    const at = shader.search(new RegExp(`(struct|uniform)\\s+${group}\\w*\\s*\\{`));
    return at < 0 ? '' : shader.slice(at, shader.indexOf('}', at));
}

describe('the world\'s shared uniforms', () => {
    it('sit in three\'s render group, which the objects of a render share', () => {
        const sun = worldUniform(new THREE.Color(1, 0.9, 0.8));
        expect(sun.isUniformNode).toBe(true);
        expect(sun.groupNode).toBe(renderGroup);
        expect(renderGroup.shared).toBe(true);
        // A plain uniform is each object's own: that is the difference the helper makes.
        expect(uniform(1).groupNode).toBe(objectGroup);
        expect(objectGroup.shared).toBe(false);
        // Its value is set as any uniform's.
        sun.value.setRGB(0.2, 0.3, 0.4);
        expect(sun.value.g).toBeCloseTo(0.3);
    });

    it('are declared in the shader\'s render block, a plain uniform in the object\'s, on both backends', () => {
        [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder].forEach((Builder) => {
            const shared = worldUniform(0.25).setName('uSharedProbe');
            const own = uniform(0.5).setName('uOwnProbe');
            const material = new THREE.MeshBasicNodeMaterial();
            material.colorNode = vec4(shared, own, 0, 1);
            const out = build(Builder, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
            expect(out.thrown, String(out.thrown)).toBeUndefined();
            expect(blockOf(out.fragment, 'render')).toContain('uSharedProbe');
            expect(blockOf(out.fragment, 'render')).not.toContain('uOwnProbe');
            expect(blockOf(out.fragment, 'object')).toContain('uOwnProbe');
            expect(blockOf(out.fragment, 'object')).not.toContain('uSharedProbe');
        });
    });

    it('are every uniform the world renderer declares: none is left in the objects\' blocks', () => {
        const source = readFileSync(new URL('./odyssey-world-renderer.js', import.meta.url), 'utf8');
        expect(source).not.toMatch(/[^A-Za-z.]uniform\(/);
        expect(source.match(/ = worldUniform\(/g).length).toBeGreaterThanOrEqual(73);
        expect(source).toContain("import { worldUniform } from './odyssey-world-uniform.js';");
    });
});
