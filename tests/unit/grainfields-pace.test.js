/**
 * Grainfields — the soft light at its own pace: the bloom's passes and the light in the air
 * (grainfields-post.js) are drawn at most 120 times a second and the deck's march
 * (grainfields-clouds.js) 60 times (shared/paced-passes.js), and at once when the lens turns.
 */
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { GrainfieldsPost, POST_LOOK } from '../../src/themes/grainfields/grainfields-post.js';
import { MARCH_HZ, createCloudMarch } from '../../src/themes/grainfields/grainfields-clouds.js';
import { createNoiseTexture, createUniforms } from '../../src/themes/grainfields/grainfields-tsl.js';
import { PACED_HZ } from '../../src/themes/shared/paced-passes.js';

// (No device: the chain's nodes are built here, never drawn.)
const fakeRenderer = () => ({
    getDrawingBufferSize: (size) => size.set(1280, 720),
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
});

const make = (quality) => {
    const renderer = fakeRenderer();
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
    const post = new GrainfieldsPost(renderer, new THREE.Scene(), camera, {
        look: POST_LOOK[quality], u: createUniforms(), t: { noise: createNoiseTexture() }, samples: 0,
    });
    return { post, camera, renderer };
};

describe('grainfields post: the soft light keeps its own pace', () => {
    it.each(['Extreme', 'Ultra', 'High', 'Medium'])('%s: paces the light in the air and the bloom', (quality) => {
        const { post } = make(quality);
        expect(post.airNode).toBeTruthy();
        expect(post.bloomNode).toBeTruthy();
        expect(post.paced.nodes).toEqual([post.airNode, post.bloomNode]);
        expect(post.paced.interval).toBeCloseTo(1000 / PACED_HZ, 6);
        post.dispose();
        expect(post.paced).toBeNull();
    });

    it.each(['Low', 'Minimal'])('%s: paces only what the tier has, and still renders', (quality) => {
        const { post } = make(quality);
        const has = [post.airNode, post.bloomNode].filter(Boolean);
        expect(post.paced.nodes).toEqual(has);
        post.pipeline.render = vi.fn();
        expect(() => post.render()).not.toThrow();
        expect(post.pipeline.render).toHaveBeenCalledTimes(1);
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

    it('draws on a frame that is due, skips the next of a 240 Hz display, and follows a turning lens at once', () => {
        const { post, camera } = make('High');
        let now = 1000;
        post.paced.clock = () => now;
        post.pipeline.render = vi.fn();
        const frame = () => {
            post.render();
            return post.paced.due;
        };
        camera.updateMatrixWorld();
        expect(frame()).toBe(true);
        now += 4.2;
        expect(frame()).toBe(false);
        now += 4.2;
        expect(frame()).toBe(true);
        now += 1;
        camera.rotation.y += THREE.MathUtils.degToRad(0.5);
        camera.updateMatrixWorld();
        expect(frame()).toBe(true);
        expect(post.paced.draws).toBe(3);
        expect(post.paced.frames).toBe(4);
        post.dispose();
    });
});

describe('grainfields clouds: the deck\'s march keeps its own pace', () => {
    const makeMarch = () => {
        const march = createCloudMarch(createUniforms(), { noise: createNoiseTexture() }, { steps: 8, scale: 0.5 });
        let now = 1000;
        march.pace.clock = () => now;
        // The quad's draw needs a device: count the frames that reach it.
        const draws = { n: 0 };
        const renderer = fakeRenderer();
        renderer.setRenderTarget = vi.fn((target) => {
            if (target === march.target) draws.n += 1;
            // (QuadMesh.render would need a device: stop the frame here, as a lost one would.)
            if (target === march.target) throw new Error('stop');
        });
        const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
        camera.updateMatrixWorld();
        const frame = () => {
            try {
                march.render(renderer, camera);
            } catch (error) {
                if (error.message !== 'stop') throw error;
            }
        };
        return {
            march, draws, camera, frame, tick: (ms) => { now += ms; },
        };
    };

    it('marches 60 times a second, half as often as the soft light', () => {
        expect(MARCH_HZ).toBe(60);
        expect(MARCH_HZ).toBeLessThan(PACED_HZ);
        for (const hz of [120, 240]) {
            const {
                march, draws, frame, tick,
            } = makeMarch();
            expect(march.pace.interval).toBeCloseTo(1000 / MARCH_HZ, 6);
            // One second of the display.
            for (let i = 0; i < hz; i += 1) {
                frame();
                tick(1000 / hz);
            }
            expect(draws.n, `${hz} Hz`).toBeGreaterThanOrEqual(59);
            expect(draws.n, `${hz} Hz`).toBeLessThanOrEqual(61);
            march.dispose();
        }
    });

    it('marches on every frame of a 60 Hz display', () => {
        const {
            march, draws, frame, tick,
        } = makeMarch();
        for (let i = 0; i < 60; i += 1) {
            frame();
            tick(1000 / 60);
        }
        expect(draws.n).toBe(60);
        march.dispose();
    });

    it('follows a lens that turns at once', () => {
        const {
            march, draws, camera, frame, tick,
        } = makeMarch();
        frame();
        tick(2);
        frame();
        expect(draws.n).toBe(1);
        camera.rotation.y += THREE.MathUtils.degToRad(0.5);
        camera.updateMatrixWorld();
        tick(2);
        frame();
        expect(draws.n).toBe(2);
        march.dispose();
    });

    it('with its pace taken off (the playground\'s pace=0) marches on every frame', () => {
        const {
            march, draws, frame, tick,
        } = makeMarch();
        march.pace.interval = 0;
        for (let i = 0; i < 10; i += 1) {
            frame();
            tick(1);
        }
        expect(draws.n).toBe(10);
        march.dispose();
    });
});

describe('grainfields shelterbelts: a draw\'s instances nearest the eye first', () => {
    it('orders instances by distance, and keeps the authored order between equals', async () => {
        const { nearestFirst } = await import('../../src/themes/grainfields/grainfields-forest.js');
        expect(nearestFirst([5, 1, 3, 1])).toEqual([1, 3, 2, 0]);
        expect(nearestFirst([])).toEqual([]);
        expect(nearestFirst(new Float32Array([2, 2, 1]))).toEqual([2, 0, 1]);
    });
});
