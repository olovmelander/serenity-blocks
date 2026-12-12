/**
 * Spring — what it draws less often and filters less, with the same picture: the post chain's soft
 * light at its own pace (spring-post.js), the river's noise reads that do not show the grazing
 * filter (spring-river.js) and the meadow's air worked out at the vertices (spring-meadow.js).
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { build } from './helpers/tsl-node-build.js';
import { POST_LOOK, SpringPost } from '../../src/themes/spring/spring-post.js';
import { createRiver } from '../../src/themes/spring/spring-river.js';
import { SpringMeadow } from '../../src/themes/spring/spring-meadow.js';
import { tierFor } from '../../src/themes/spring/spring-quality.js';
import {
    bakeNoise, createLatticeTexture, createNoiseTexture, createUniforms,
} from '../../src/themes/spring/spring-tsl.js';
import { SpringWorld, valleyGround } from '../../src/themes/spring/spring-world.js';

const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

/** How often a shader samples each texture it binds: { name: reads }. */
function samplesByTexture(shader) {
    const counts = {};
    for (const [, name] of shader.matchAll(/texture(?:Sample\w*)?\(\s*(\w+)/g)) counts[name] = (counts[name] ?? 0) + 1;
    return counts;
}

describe('spring post: the soft light keeps its own pace', () => {
    const make = (quality) => {
        // (No device: the chain's nodes are built here, never drawn.)
        const renderer = { getDrawingBufferSize: (size) => size.set(1280, 720) };
        const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
        const post = new SpringPost(renderer, new THREE.Scene(), camera, { look: POST_LOOK[quality], samples: 0 });
        return { post, camera, renderer };
    };

    it('paces the bloom and the shafts\' light map where a tier has them', () => {
        const high = make('High');
        expect(high.post.bloomNode).toBeTruthy();
        expect(high.post.shaftLight).toBeTruthy();
        expect(high.post.paced.nodes).toEqual([high.post.bloomNode, high.post.shaftLight]);
        const medium = make('Medium');
        expect(medium.post.shaftLight).toBeNull();
        expect(medium.post.paced.nodes).toEqual([medium.post.bloomNode]);
        const low = make('Low');
        expect(low.post.paced.nodes).toEqual([]);
        for (const { post } of [high, medium, low]) {
            post.dispose();
            expect(post.paced).toBeNull();
        }
    });

    it('begins the pace before every frame it renders', () => {
        const { post, camera, renderer } = make('High');
        const begin = vi.spyOn(post.paced, 'begin');
        post.pipeline.render = vi.fn(() => {
            expect(begin).toHaveBeenCalledTimes(post.pipeline.render.mock.calls.length);
        });
        post.render();
        post.render();
        expect(begin).toHaveBeenCalledTimes(2);
        expect(begin).toHaveBeenLastCalledWith(camera, renderer);
        post.dispose();
    });

    it('asks for the shafts\' light only while the sun shows, as before', () => {
        const { post } = make('High');
        post.pipeline.render = vi.fn();
        post.shaftLight.textureNeedsUpdate = false;
        post.update({
            sun: {
                x: 0.3, y: 0.4, onScreen: 1, strength: 0,
            },
        });
        post.render();
        expect(post.shaftLight.textureNeedsUpdate).toBe(false);
        post.update({
            sun: {
                x: 0.3, y: 0.4, onScreen: 1, strength: 0.6,
            },
        });
        post.render();
        expect(post.shaftLight.textureNeedsUpdate).toBe(true);
        post.dispose();
    });
});

describe('spring noise: the copy without the grazing filter', () => {
    it('is the same noise, filtered through its mips only', () => {
        const data = bakeNoise();
        const fine = createNoiseTexture(data);
        const plain = createNoiseTexture(data, { plain: true });
        expect(fine.anisotropy).toBe(8);
        expect(plain.anisotropy).toBe(1);
        expect(plain.image.data).toBe(fine.image.data);
        for (const key of ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'generateMipmaps', 'colorSpace']) {
            expect(plain[key], key).toBe(fine[key]);
        }
        expect(plain.name).not.toBe(fine.name);
        fine.dispose();
        plain.dispose();
    });

    it('is made with the world and released with it', () => {
        const world = new SpringWorld({ scene: new THREE.Scene(), quality: 'Low', capture: true }).build();
        const { noise, noisePlain } = world.textures;
        expect(noisePlain.image.data).toBe(noise.image.data);
        expect(noisePlain.anisotropy).toBe(1);
        const released = vi.spyOn(noisePlain, 'dispose');
        world.dispose();
        expect(released).toHaveBeenCalledTimes(1);
    });
});

describe('spring river: which reads keep the grazing filter', () => {
    const tier = tierFor('Low');
    const textures = () => {
        const data = bakeNoise();
        return {
            noise: createNoiseTexture(data),
            noisePlain: createNoiseTexture(data, { plain: true }),
            lattice: createLatticeTexture(),
        };
    };

    it.each(BACKENDS)('%s: the rafts, the mirrored skyline and the froth read the plain copy', (_, Builder) => {
        const tex = textures();
        const river = createRiver(createUniforms(), tex, tier, valleyGround());
        const out = build(Builder, river.mesh);
        expect(out.thrown, String(out.thrown)).toBeUndefined();
        expect(out.heard).toEqual([]);
        const reads = Object.values(samplesByTexture(out.fragment)).sort((a, b) => a - b);
        // Plain: the rafts (two fields in one read per flow phase), swell and cloud shade (one each),
        // the fells' ridge (two), the banks' crowns (two), the froth (one). Filtered: the churn
        // (three a copy), the foam's lines (two a copy), the ripples (two a copy), and the boil's
        // three where the tongues land.
        expect(reads).toEqual([9, 17]);
        river.dispose();
    });

    it('reads everything from the one noise when it is handed no plain copy', () => {
        const tex = textures();
        const river = createRiver(createUniforms(), { noise: tex.noise, lattice: tex.lattice }, tier, valleyGround());
        const out = build(THREE.WGSLNodeBuilder, river.mesh);
        expect(out.thrown, String(out.thrown)).toBeUndefined();
        expect(Object.values(samplesByTexture(out.fragment))).toEqual([26]);
        river.dispose();
    });
});

describe('spring meadow: the air at the vertices', () => {
    it.each(BACKENDS)('%s: a blade and a petal take the haze as a varying and work out none of it a pixel', (
        _,
        Builder,
    ) => {
        const data = bakeNoise();
        const tex = { noise: createNoiseTexture(data), lattice: createLatticeTexture() };
        const meadow = new SpringMeadow(createUniforms(), tex, tierFor('Low'), valleyGround()).build();
        const draws = [];
        meadow.group.traverse((object) => { if (object.isInstancedMesh) draws.push(object); });
        const grass = draws.find((mesh) => mesh.material.name === 'SpringGrass');
        const flower = draws.find((mesh) => mesh.material.name === 'SpringFlowers');
        for (const [mesh, haze] of [[grass, 'springGrassHaze'], [flower, 'springFlowerHaze']]) {
            const out = build(Builder, mesh);
            expect(out.thrown, String(out.thrown)).toBeUndefined();
            expect(out.heard).toEqual([]);
            expect(out.vertex).toContain(haze);
            expect(out.fragment).toContain(haze);
            // The haze's two exponentials are the vertex stage's now.
            expect(out.vertex).toMatch(/exp\(/);
            expect(out.fragment).not.toMatch(/exp\(/);
        }
        meadow.dispose();
    });
});
