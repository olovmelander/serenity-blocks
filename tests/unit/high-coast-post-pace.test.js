/**
 * High Coast — the post stack's soft light at its own pace (high-coast-post.js): the bloom's passes
 * and the sun shafts' map are drawn at most 120 times a second (shared/paced-passes.js), and the
 * shafts are marched into a map at half the frame's size, only while the sun shows.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { HighCoastPost, POST_LOOK, SHAFT_MAP_SCALE } from '../../src/themes/high-coast/high-coast-post.js';
import { PACED_HZ } from '../../src/themes/shared/paced-passes.js';

const make = (quality) => {
    // (No device: the chain's nodes are built here, never drawn.)
    const renderer = { getDrawingBufferSize: (size) => size.set(1280, 720) };
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
    const post = new HighCoastPost(renderer, new THREE.Scene(), camera, { look: POST_LOOK[quality], samples: 0 });
    return { post, camera, renderer };
};

const sun = (strength) => ({
    sun: {
        x: 0.8, y: 0.2, onScreen: 1, strength,
    },
});

describe('high coast post: the soft light keeps its own pace', () => {
    it.each(['Extreme', 'Ultra', 'High'])('%s: paces the bloom and the shafts\' map', (quality) => {
        const { post } = make(quality);
        expect(post.bloomNode).toBeTruthy();
        expect(post.shaftMap).toBeTruthy();
        expect(post.paced.nodes).toEqual([post.bloomNode, post.shaftMap]);
        expect(post.paced.interval).toBeCloseTo(1000 / PACED_HZ, 6);
        post.dispose();
        expect(post.paced).toBeNull();
        expect(post.shaftMap).toBeNull();
    });

    it('paces what a lower tier has: the bloom alone on Medium, nothing under it', () => {
        const medium = make('Medium');
        expect(medium.post.shaftMap).toBeNull();
        expect(medium.post.paced.nodes).toEqual([medium.post.bloomNode]);
        for (const quality of ['Low', 'Minimal']) {
            const { post } = make(quality);
            expect(post.bloomNode).toBeNull();
            expect(post.shaftMap).toBeNull();
            expect(post.paced.nodes).toEqual([]);
            post.pipeline.render = vi.fn();
            expect(() => post.render()).not.toThrow();
            post.dispose();
        }
        medium.post.dispose();
    });

    it('marches the shafts at half the frame\'s size, into a map it does not redraw by itself', () => {
        const { post } = make('High');
        expect(SHAFT_MAP_SCALE).toBe(0.5);
        expect(post.shaftMap.getResolutionScale()).toBe(SHAFT_MAP_SCALE);
        expect(post.shaftMap.autoUpdate).toBe(false);
        // Half floats: what a pixel gathers on its way to the sun is not held under one.
        expect(post.shaftMap.renderTarget.texture.type).toBe(THREE.HalfFloatType);
        post.dispose();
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

    it('asks for the shafts\' map only while the sun shows', () => {
        const { post } = make('High');
        post.pipeline.render = vi.fn();
        post.shaftMap.textureNeedsUpdate = false;
        post.update(sun(0));
        post.render();
        expect(post.shaftMap.textureNeedsUpdate).toBe(false);
        post.update(sun(0.6));
        post.render();
        expect(post.shaftMap.textureNeedsUpdate).toBe(true);
        post.dispose();
    });

    it('draws the bloom and the map on a frame that is due, and neither on one that is not', () => {
        const { post, camera } = make('High');
        let now = 1000;
        post.paced.clock = () => now;
        post.pipeline.render = vi.fn();
        // The nodes' own draws, as three calls them once a frame (the pace stands in front of them).
        const drawn = { bloom: 0, map: 0 };
        const { bloomNode, shaftMap, paced } = post;
        const frame = () => {
            post.render();
            if (paced.due) {
                drawn.bloom += 1;
                drawn.map += 1;
            }
            // What three would call: the wrapped methods leave a frame that is not due alone.
            return paced.due;
        };
        expect(typeof bloomNode.updateBefore).toBe('function');
        expect(typeof shaftMap.updateBefore).toBe('function');
        camera.updateMatrixWorld();
        expect(frame()).toBe(true);
        now += 4.2; // the next frame of a 240 Hz display
        expect(frame()).toBe(false);
        now += 4.2;
        expect(frame()).toBe(true);
        // A lens that turns is followed at once.
        now += 1;
        camera.rotation.y += THREE.MathUtils.degToRad(0.5);
        camera.updateMatrixWorld();
        expect(frame()).toBe(true);
        expect(drawn).toEqual({ bloom: 3, map: 3 });
        post.dispose();
    });
});
