import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import {
    float, frontFacing, select, vec3,
} from 'three/tsl';
import { build } from './helpers/tsl-node-build.js';
import { createOdysseyWorld } from '../../src/rendering/odyssey/world/odyssey-world-renderer.js';
import { getOdysseySeaCrossing } from '../../src/rendering/odyssey/path-utils.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import {
    backFacePassOf, frontFacingInBothPasses, rasterFrontFacing,
} from '../../src/rendering/odyssey/world/raster-front-facing.js';

/**
 * The sea is transparent and DoubleSide, so three draws it in two passes: its back faces with
 * `material.side` set to BackSide, then its front faces with FrontSide. three's own `frontFacing`
 * writes the constant `false` into a BackSide shader, which made the two passes two shaders: the
 * game's largest fragment shader (145 KB) compiled twice, 44-47 ms each on the browser's GPU
 * thread (perf audit 2026-12-09, section 14). The sea now builds the same text in both passes
 * (the rasteriser's bit, turned over in the back-face pass by a uniform), and three shares one
 * module between them (Pipelines keeps one program per shader text).
 */
const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
const BIT = { WGSL: 'isFront', GLSL: 'gl_FrontFacing' };

/** Build `mesh` as three draws each of the two passes of a transparent DoubleSide material. */
function buildBothPasses(Builder, mesh) {
    const { material } = mesh;
    const kept = material.side;
    try {
        return [THREE.BackSide, THREE.FrontSide].map((side) => {
            material.side = side;
            return build(Builder, mesh);
        });
    } finally {
        material.side = kept;
    }
}

function plateWith(faceNode) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.colorNode = vec3(select(faceNode, float(0.25), float(0.75)));
    material.transparent = true;
    material.side = THREE.DoubleSide;
    return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
}

describe('the face of a two-pass material, from one shader', () => {
    BUILDERS.forEach(([label, Builder]) => {
        it(`${label}: both passes build the same shader, which reads the bit and the pass`, () => {
            const [back, front] = buildBothPasses(Builder, plateWith(frontFacingInBothPasses()));
            expect(back.thrown, String(back.thrown?.stack)).toBeUndefined();
            expect(front.thrown, String(front.thrown?.stack)).toBeUndefined();
            expect(back.heard).toEqual([]);
            expect(back.fragment).toBe(front.fragment);
            expect(back.vertex).toBe(front.vertex);
            // The rasteriser's bit, unequal to "this is the back-face pass" (a uniform over 0.5).
            const bit = BIT[label].replace('.', '\\.');
            expect(back.fragment).toMatch(new RegExp(`${bit}\\s*!=\\s*\\(\\s*[\\w.]+\\s*>\\s*0\\.5\\s*\\)`));
        });

        it(`${label}: three's own node bakes the side in, which is what made two shaders`, () => {
            const [back, front] = buildBothPasses(Builder, plateWith(frontFacing));
            expect(back.fragment).not.toBe(front.fragment);
            expect(back.fragment).not.toContain(BIT[label]);
            expect(front.fragment).toContain(BIT[label]);
        });
    });

    it('the pass says which it is: 1 while the material is drawn as BackSide, else 0', () => {
        expect(backFacePassOf({ side: THREE.BackSide })).toBe(1);
        expect(backFacePassOf({ side: THREE.FrontSide })).toBe(0);
        expect(backFacePassOf({ side: THREE.DoubleSide })).toBe(0);
        expect(backFacePassOf(null)).toBe(0);
    });

    it('sets that uniform per drawn object, from the material as the pass has it', () => {
        const node = frontFacingInBothPasses();
        const uniforms = [];
        node.traverse((child) => { if (child.isUniformNode) uniforms.push(child); });
        expect(uniforms).toHaveLength(1);
        const [backFacePass] = uniforms;
        // Object scope: its own value in each pass's uniform buffer, updated before each draw.
        expect(backFacePass.updateType).toBe(THREE.NodeUpdateType.OBJECT);
        expect(backFacePass.groupNode.shared).not.toBe(true);
        const material = { side: THREE.BackSide };
        backFacePass.update({ material });
        expect(backFacePass.value).toBe(1);
        material.side = THREE.FrontSide;
        backFacePass.update({ material });
        expect(backFacePass.value).toBe(0);
    });

    it('every call makes a uniform of its own (one per material)', () => {
        const own = (node) => {
            const found = [];
            node.traverse((child) => { if (child.isUniformNode) found.push(child); });
            return found[0];
        };
        expect(own(frontFacingInBothPasses())).not.toBe(own(frontFacingInBothPasses()));
    });

    it('the raw bit is true outside the fragment stage and never reads the side', () => {
        expect(rasterFrontFacing.isRasterFrontFacingNode).toBe(true);
        expect(rasterFrontFacing.generate({ shaderStage: 'vertex' })).toBe('true');
        const material = { side: THREE.BackSide };
        const builder = { shaderStage: 'fragment', getFrontFacing: () => 'isFront', material };
        expect(rasterFrontFacing.generate(builder)).toBe('isFront');
    });
});

/**
 * WHY THE BIT IS TURNED OVER IN THE BACK-FACE PASS. three (0.188.0, pinned by ADR-0018) draws
 * BackSide by declaring the other winding the front and culling "back" as always, on both
 * backends: in that pass the rasteriser calls every fragment it draws front-facing. Read as it
 * is, the bit shaded the sea's underside as its top (the first cut of this change). If a three
 * upgrade draws BackSide by culling front faces instead, the uniform must go: these fail first.
 */
describe('three draws BackSide by turning the front face over (what the uniform answers)', () => {
    const read = (file) => readFileSync(`node_modules/three/src/renderers/${file}`, 'utf8');

    it('WebGPU: frontFace follows the side, cullMode is back for both single sides', () => {
        const source = read('webgpu/utils/WebGPUPipelineUtils.js');
        expect(source).toContain('let flipSided = ( material.side === BackSide );');
        expect(source).toContain('descriptor.frontFace = ( flipSided === true ) ? GPUFrontFace.CW : GPUFrontFace.CCW;');
        expect(source).toContain(
            'descriptor.cullMode = ( material.side === DoubleSide ) ? GPUCullMode.None : GPUCullMode.Back;',
        );
    });

    it('WebGL2: the same flip', () => {
        const source = read('webgl-fallback/utils/WebGLState.js');
        expect(source).toContain('let flipSided = ( material.side === BackSide );');
        expect(source).toMatch(/this\.setFlipSided\( flipSided \);/);
    });

    it('three\'s own node gives up on the bit in a BackSide draw', () => {
        const source = readFileSync('node_modules/three/src/nodes/display/FrontFacingNode.js', 'utf8');
        expect(source).toMatch(/if \( material\.side === BackSide \) \{\s*return 'false';/);
    });

    it('a transparent DoubleSide material is drawn BackSide, then FrontSide, with the side set on it', () => {
        const source = read('common/Renderer.js');
        expect(source).toMatch(
            // eslint-disable-next-line max-len
            /const isSinglePass = \( material\.forceSinglePass === true \|\| material\.isShadowPassMaterial === true \);\s*if \( material\.transparent === true && material\.side === DoubleSide && isSinglePass === false \) \{\s*material\.side = BackSide;[\s\S]{0,400}?material\.side = FrontSide;[\s\S]{0,400}?material\.side = DoubleSide;/,
        );
    });
});

describe('the sea builds one shader for its two passes (2026-12-10)', () => {
    ['high', 'low'].forEach((quality) => {
        it(`${quality}: the back-face pass and the front-face pass are the same text`, () => {
            const world = createOdysseyWorld({
                quality, forest: false, clouds: false, seaCrossing: getOdysseySeaCrossing(ODYSSEY_SEA_LEVEL),
            });
            const sea = world.group.getObjectByName('odyssey-world-water');
            expect(sea).toBeTruthy();
            // Write the near underside before the topside. A distant wave
            // cannot then overwrite it. Fish and jellyfish draw through
            // the topside after both passes and still need the depth test.
            expect(sea.material.transparent).toBe(true);
            expect(sea.material.side).toBe(THREE.DoubleSide);
            expect(sea.material.forceSinglePass).toBe(false);
            sea.material.side = THREE.BackSide;
            expect(sea.material.depthWrite).toBe(true);
            sea.material.side = THREE.FrontSide;
            expect(sea.material.depthWrite).toBe(false);
            sea.material.side = THREE.DoubleSide;
            BUILDERS.forEach(([label, Builder]) => {
                const [back, front] = buildBothPasses(Builder, sea);
                const tag = `${quality} ${label}`;
                expect(back.thrown, `${tag} ${back.thrown?.stack ?? ''}`).toBeUndefined();
                expect(front.thrown, `${tag} ${front.thrown?.stack ?? ''}`).toBeUndefined();
                expect(back.heard, tag).toEqual([]);
                expect(front.heard, tag).toEqual([]);
                expect(back.fragment === front.fragment, `${tag}: the fragment shaders differ`).toBe(true);
                expect(back.vertex === front.vertex, `${tag}: the vertex shaders differ`).toBe(true);
                // The bit is read once, and only next to the pass.
                const reads = back.fragment.split(BIT[label]).length - 1;
                expect(reads, `${tag}: reads of the bit`).toBe(label === 'WGSL' ? 2 : 1); // WGSL: + its parameter
                const bit = BIT[label].replace('.', '\\.');
                expect(back.fragment, tag).toMatch(new RegExp(`${bit}\\s*!=\\s*\\(\\s*[\\w.]+\\s*>\\s*0\\.5\\s*\\)`));
            });
            expect(sea.material.side).toBe(THREE.DoubleSide);
            world.dispose?.();
        }, 180_000);
    });

    it('rolled back, each pass builds its own shader, as before', () => {
        const world = createOdysseyWorld({
            quality: 'high', forest: false, clouds: false, seaOneShader: false,
        });
        const sea = world.group.getObjectByName('odyssey-world-water');
        const [back, front] = buildBothPasses(THREE.WGSLNodeBuilder, sea);
        expect(back.thrown, String(back.thrown?.stack)).toBeUndefined();
        expect(back.fragment === front.fragment).toBe(false);
        // One word apart: the constant in place of the rasteriser's answer.
        expect(Math.abs(back.fragment.length - front.fragment.length)).toBeLessThan(120);
        world.dispose?.();
    }, 180_000);
});
