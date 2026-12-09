/**
 * Murmuration's sky, held in a texture (rendering/nebula-volume.js, `held: true`).
 *
 * What the theme relies on: a held sky has a texture of its own and a `draw()` that fills it at the
 * drawing buffer's size through the scene's lens and hands the renderer back as it found it, and its
 * dome in the scene is drawn only while a shooting star is; a sky that is not held has no texture
 * and draws itself, as before. The shaders are gated in murmuration-shaders.test.js, the pace in
 * murmuration-theme-quality.test.js and paced-passes.test.js.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { createNebulaSky } from '../../src/themes/murmuration/rendering/nebula-volume.js';

function stubRenderer(width, height, current = null) {
    const state = { target: current, size: [width, height] };
    const calls = [];
    return {
        state,
        calls,
        getDrawingBufferSize: (size) => size.set(state.size[0], state.size[1]),
        getRenderTarget: () => state.target,
        setRenderTarget: vi.fn((target) => {
            state.target = target;
            calls.push(['target', target]);
        }),
        render: vi.fn((scene, camera) => calls.push(['render', scene, camera, state.target])),
    };
}

describe('Murmuration: the sky held in a texture', () => {
    it('is not held unless asked: one dome, no texture, nothing to draw', () => {
        const sky = createNebulaSky({ detail: 'high' });
        expect(sky.target).toBeNull();
        expect(sky.draw).toBeNull();
        expect(sky.night).toBeNull();
        expect(sky.mesh.material.colorNode).toBeTruthy();
        // Its dome is always drawn, shooting star or none.
        for (let i = 0; i < 4; i += 1) sky.sync();
        expect(sky.mesh.visible).toBe(true);
        sky.dispose();
    });

    it('held, has a texture for the post stack to add: half floats, the scene\'s filter, no mips, no depth', () => {
        const sky = createNebulaSky({ detail: 'high', held: true });
        const { target } = sky;
        expect(target.isRenderTarget).toBe(true);
        expect(target.texture.type).toBe(THREE.HalfFloatType);
        expect(target.texture.minFilter).toBe(THREE.LinearFilter);
        expect(target.texture.magFilter).toBe(THREE.LinearFilter);
        expect(target.texture.generateMipmaps).toBe(false);
        expect(target.depthBuffer).toBe(false);
        expect(target.samples).toBe(0);
        // The night is its own dome on the scene's sphere, and neither is a bloom source.
        expect(sky.night.geometry).toBe(sky.mesh.geometry);
        expect(sky.night.material).not.toBe(sky.mesh.material);
        expect(sky.night.material.side).toBe(THREE.BackSide);
        expect(sky.mesh.material.userData.emitsBloom).toBe(false);
        expect(sky.night.material.userData.emitsBloom).toBe(false);
        // One set of uniforms drives both.
        expect(Object.keys(sky.uniforms)).toContain('uMeteorCount');
        sky.dispose();
    });

    it('draws the night into the texture at the buffer\'s size, through the lens, and hands the renderer back', () => {
        const sky = createNebulaSky({ detail: 'low', held: true });
        const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 400);
        const renderer = stubRenderer(2135, 1333);
        sky.draw(renderer, camera);
        expect([sky.target.width, sky.target.height]).toEqual([2135, 1333]);
        expect(renderer.calls.map(([kind]) => kind)).toEqual(['target', 'render', 'target']);
        const [, scene, lens, into] = renderer.calls[1];
        expect(scene.children).toEqual([sky.night]);
        expect(lens).toBe(camera);
        expect(into).toBe(sky.target);
        expect(renderer.state.target).toBeNull();

        // A resized buffer resizes the texture on the next draw; an unchanged one leaves it alone.
        const resized = vi.spyOn(sky.target, 'setSize');
        sky.draw(renderer, camera);
        expect(resized).not.toHaveBeenCalled();
        renderer.state.size = [1280, 720];
        sky.draw(renderer, camera);
        expect(resized).toHaveBeenCalledWith(1280, 720);

        // Whatever target the renderer was on is the one it is handed back on.
        const other = new THREE.RenderTarget(4, 4);
        const busy = stubRenderer(640, 360, other);
        sky.draw(busy, camera);
        expect(busy.state.target).toBe(other);
        other.dispose();
        sky.dispose();
    });

    it('draws its dome in the scene only while there is a shooting star, and in the world\'s first frames', () => {
        const sky = createNebulaSky({ detail: 'high', held: true });
        // Two frames with nothing to draw, so the dome's pipeline is made when the world's are …
        sky.sync();
        expect(sky.mesh.visible).toBe(true);
        sky.sync();
        expect(sky.mesh.visible).toBe(true);
        // … then not at all …
        sky.sync();
        expect(sky.mesh.visible).toBe(false);
        // … until a shooting star falls, for as long as it does.
        sky.uniforms.uMeteorCount.value = 2;
        sky.sync();
        expect(sky.mesh.visible).toBe(true);
        sky.uniforms.uMeteorCount.value = 0;
        sky.sync();
        expect(sky.mesh.visible).toBe(false);
        sky.dispose();
    });

    it('lets its texture and both materials go', () => {
        const sky = createNebulaSky({ detail: 'low', held: true });
        const gone = [
            vi.spyOn(sky.target, 'dispose'),
            vi.spyOn(sky.mesh.material, 'dispose'),
            vi.spyOn(sky.night.material, 'dispose'),
            vi.spyOn(sky.mesh.geometry, 'dispose'),
        ];
        sky.dispose();
        gone.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    });
});
