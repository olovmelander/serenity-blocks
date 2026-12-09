/**
 * Kaleidosonic — the post stack's bloom at its own pace (kaleidosonic-post.js): its twelve passes
 * are drawn at most 120 times a second (shared/paced-passes.js), over a temple that is marched on
 * every frame.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { KaleidosonicPost, POST_LOOK } from '../../src/themes/kaleidosonic/kaleidosonic-post.js';
import { PACED_HZ } from '../../src/themes/shared/paced-passes.js';

const make = (quality, params = {}) => {
    // (No device: the chain's nodes are built here, never drawn.)
    const renderer = { getDrawingBufferSize: (size) => size.set(1280, 720) };
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
    const post = new KaleidosonicPost(renderer, new THREE.Scene(), camera, { look: POST_LOOK[quality], ...params });
    return { post, camera, renderer };
};

describe('kaleidosonic post: the bloom keeps its own pace', () => {
    it.each(['Extreme', 'Ultra', 'High', 'Medium'])('%s: paces the bloom', (quality) => {
        const { post } = make(quality);
        expect(post.bloomNode).toBeTruthy();
        expect(post.paced.nodes).toEqual([post.bloomNode]);
        expect(post.paced.interval).toBeCloseTo(1000 / PACED_HZ, 6);
        post.dispose();
        expect(post.paced).toBeNull();
    });

    it('paces nothing on the tiers without a bloom, and still renders', () => {
        for (const quality of ['Low', 'Minimal']) {
            const { post } = make(quality);
            expect(post.bloomNode).toBeNull();
            expect(post.paced.nodes).toEqual([]);
            post.pipeline.render = vi.fn();
            expect(() => post.render()).not.toThrow();
            post.dispose();
        }
    });

    it('begins the pace before every frame it renders, with FXAA closing the picture or not', () => {
        for (const fxaa of [false, true]) {
            const { post, camera, renderer } = make('High', { fxaa });
            const begin = vi.spyOn(post.paced, 'begin');
            post.pipeline.render = vi.fn(() => {
                expect(begin).toHaveBeenCalledTimes(post.pipeline.render.mock.calls.length);
            });
            post.render();
            post.render();
            expect(begin).toHaveBeenCalledTimes(2);
            expect(begin).toHaveBeenLastCalledWith(camera, renderer);
            post.dispose();
        }
    });

    it('leaves a frame that is not due without its bloom passes, and follows a lens that turns at once', () => {
        const { post, camera } = make('High');
        let now = 1000;
        post.paced.clock = () => now;
        post.pipeline.render = vi.fn();
        camera.updateMatrixWorld();
        post.render();
        expect(post.paced.due).toBe(true);
        now += 4.2; // the next frame of a 240 Hz display
        post.render();
        expect(post.paced.due).toBe(false);
        now += 4.2;
        post.render();
        expect(post.paced.due).toBe(true);
        now += 1;
        camera.rotation.y += THREE.MathUtils.degToRad(0.5);
        camera.updateMatrixWorld();
        post.render();
        expect(post.paced.due).toBe(true);
        expect(post.paced.draws).toBe(3);
        post.dispose();
    });
});
