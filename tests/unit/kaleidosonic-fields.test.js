/**
 * Kaleidosonic — the temple in two fields (kaleidosonic-fields.js): when frames outrun a 240 Hz
 * panel each frame marches half of the picture's 2 × 2 blocks, behind a depth mask
 * (kaleidosonic-temple.js), and the scene pass keeps the other half (kaleidosonic-post.js). At 240
 * frames a second or slower every frame is whole.
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { GLSLNodeBuilder, WGSLNodeBuilder } from 'three/webgpu';
import { FIELD_PANEL_HZ, MarchFields } from '../../src/themes/kaleidosonic/kaleidosonic-fields.js';
import { KaleidosonicPost, POST_LOOK } from '../../src/themes/kaleidosonic/kaleidosonic-post.js';
import { KaleidosonicWorld } from '../../src/themes/kaleidosonic/kaleidosonic-world.js';
import { build } from './helpers/tsl-node-build.js';

/** A pace with its own clock: `run(gaps)` begins one frame after each gap (ms) and returns the wholes. */
const paced = (options = {}) => {
    let now = 1000;
    const fields = new MarchFields({ clock: () => now, ...options });
    const run = (gaps) => gaps.map((gap) => {
        now += gap;
        return fields.begin();
    });
    return { fields, run };
};
const steady = (ms, count) => new Array(count).fill(ms);

describe('kaleidosonic fields: the pace', () => {
    it('keeps every frame whole until the post chain switches it on', () => {
        const { fields, run } = paced();
        expect(fields.enabled).toBe(false);
        expect(run(steady(2, 400)).every(Boolean)).toBe(true);
        expect(fields.split).toBe(false);
        expect(fields.getState()).toMatchObject({ enabled: false, frames: 400, fieldFrames: 0 });
    });

    it.each([60, 120, 144, 165, FIELD_PANEL_HZ])('never splits a frame locked to a %i Hz panel', (hz) => {
        const { fields, run } = paced();
        fields.enabled = true;
        expect(run(steady(1000 / hz, 2000)).every(Boolean)).toBe(true);
        expect(fields.split).toBe(false);
    });

    it('never splits at 240 Hz with frames a little early and a little late', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        const frame = 1000 / 240;
        const gaps = Array.from({ length: 3000 }, (_, i) => frame + (i % 2 ? 0.5 : -0.5));
        expect(run(gaps).every(Boolean)).toBe(true);
    });

    it('splits once frames outrun the panel, and then marches the two fields in turn', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        const first = run(steady(1000 / 316, 200));
        // the first frame has nothing to keep, and the pace must show before the fields begin
        expect(first[0]).toBe(true);
        expect(first.slice(0, 20).every(Boolean)).toBe(true);
        expect(first.at(-1)).toBe(false);
        expect(fields.split).toBe(true);
        const seen = [];
        for (let i = 0; i < 6; i += 1) {
            expect(run([1000 / 480])).toEqual([false]);
            seen.push(fields.field);
        }
        expect(seen).toEqual([seen[0], 1 - seen[0], seen[0], 1 - seen[0], seen[0], 1 - seen[0]]);
        expect(fields.getState().fieldFrames).toBeGreaterThan(6);
    });

    it('judges the mean, not each frame: frames that come in bursts stay in fields', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        // half a millisecond, then four: 222 frames a second by the long gaps, 444 by the mean
        const gaps = Array.from({ length: 600 }, (_, i) => (i % 2 ? 4 : 0.5));
        const wholes = run(gaps);
        expect(fields.split).toBe(true);
        expect(wholes.slice(-200).some(Boolean)).toBe(false);
    });

    it('draws a frame whole when it comes long after the last, and keeps the fields', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        run(steady(2.2, 300));
        expect(fields.split).toBe(true);
        expect(run([fields.staleMs + 0.1])).toEqual([true]);
        expect(run([2.2, 2.2])).toEqual([false, false]);
        // a hitch is no reason to leave them either
        expect(run([120])).toEqual([true]);
        expect(fields.split).toBe(true);
        expect(run([2.2])).toEqual([false]);
    });

    it('ends the fields when the frames fall back to the panel\'s pace, and begins them again later', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        run(steady(2.2, 300));
        expect(fields.split).toBe(true);
        const slow = run(steady(1000 / 200, 400));
        expect(fields.split).toBe(false);
        expect(slow.at(-1)).toBe(true);
        expect(slow.slice(-200).every(Boolean)).toBe(true);
        run(steady(2.9, 400));
        expect(fields.split).toBe(true);
    });

    it('holds between the two limits: no flutter where the pace sits on the edge', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        // between the limits from whole frames: not yet
        run(steady((fields.fastMs + fields.lateMs) / 2, 600));
        expect(fields.split).toBe(false);
        run(steady(2.2, 300));
        // and between them from fields: still
        run(steady((fields.fastMs + fields.lateMs) / 2, 600));
        expect(fields.split).toBe(true);
    });

    it('starts over after a reset: a whole frame, and the pace to show again', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        run(steady(2.2, 300));
        fields.reset();
        expect(fields.whole).toBe(true);
        expect(fields.split).toBe(false);
        const after = run(steady(2.2, 30));
        expect(after.every(Boolean)).toBe(true);
        expect(run(steady(2.2, 300)).at(-1)).toBe(false);
    });

    it('resets when it is switched on or off, and only then', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        run(steady(2.2, 300));
        fields.enabled = true;
        expect(fields.split).toBe(true);
        fields.enabled = false;
        expect(fields.split).toBe(false);
        expect(run(steady(2.2, 300)).every(Boolean)).toBe(true);
    });

    it('holds whole or in fields for a capture, whatever the pace', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        fields.hold = 'field';
        // (the first frame has nothing to keep)
        expect(run(steady(33, 4))).toEqual([true, false, false, false]);
        fields.hold = 'whole';
        expect(run(steady(1, 300)).every(Boolean)).toBe(true);
        fields.hold = null;
        fields.reset();
        expect(run(steady(33, 50)).every(Boolean)).toBe(true);
    });

    it('draws whole when the clock stands still or runs back', () => {
        const { fields, run } = paced();
        fields.enabled = true;
        run(steady(2.2, 300));
        expect(run([0, -5])).toEqual([true, true]);
    });
});

describe('kaleidosonic fields: the temple behind its mask', () => {
    let world = null;
    afterEach(() => {
        world?.dispose();
        world = null;
    });
    const make = (quality = 'High') => {
        world = new KaleidosonicWorld({ scene: new THREE.Scene(), quality, capture: true }).build();
        const { temple } = world.parts;
        // (No device: the temple's own passes are not drawn here.)
        temple.lightMap.render = vi.fn();
        if (temple.scout) temple.scout.render = vi.fn();
        return temple;
    };
    const renderer = { backend: { isWebGPUBackend: true } };

    it.each(['Minimal', 'High', 'Extreme'])('%s: the temple is tested against a depth only the mask writes', (quality) => {
        const temple = make(quality);
        expect(temple.fields).toBeInstanceOf(MarchFields);
        expect(temple.fields.enabled).toBe(false);
        expect(temple.material.depthTest).toBe(true);
        expect(temple.material.depthWrite).toBe(false);
        const { mask } = temple;
        expect(mask.parent).toBe(temple.mesh);
        expect(mask.visible).toBe(false);
        expect(mask.frustumCulled).toBe(false);
        expect(mask.renderOrder).toBeLessThan(temple.mesh.renderOrder);
        expect(mask.geometry).toBe(temple.geometry);
        expect(mask.material.colorWrite).toBe(false);
        expect(mask.material.depthWrite).toBe(true);
        expect(mask.material.depthTest).toBe(true);
        expect(mask.material.depthFunc).toBe(THREE.AlwaysDepth);
    });

    it('shows the mask on a frame that marches one field, and only then', () => {
        const temple = make();
        const { fields, mask } = temple;
        let now = 0;
        fields.clock = () => now;
        const frame = (gap = 2) => {
            now += gap;
            temple.prerender(renderer);
            return mask.visible;
        };
        // off: whole frames at any pace
        expect([frame(), frame(), frame()]).toEqual([false, false, false]);
        fields.enabled = true;
        fields.hold = 'field';
        expect(frame()).toBe(false); // nothing kept yet
        const first = frame();
        const fieldA = fields.field;
        const second = frame();
        expect([first, second]).toEqual([true, true]);
        expect(fields.field).toBe(1 - fieldA);
        fields.hold = 'whole';
        expect(frame()).toBe(false);
    });

    it('keeps nothing across a hidden temple', () => {
        const temple = make();
        const { fields, mask } = temple;
        let now = 0;
        fields.clock = () => { now += 2; return now; };
        fields.enabled = true;
        fields.hold = 'field';
        temple.prerender(renderer);
        temple.prerender(renderer);
        expect(fields.whole).toBe(false);
        temple.mesh.visible = false;
        temple.prerender(renderer);
        expect(fields.whole).toBe(true);
        expect(temple.lightMap.render).toHaveBeenCalledTimes(2);
        temple.mesh.visible = true;
        temple.prerender(renderer);
        expect(fields.whole).toBe(true);
        expect(mask.visible).toBe(false);
    });

    it('builds the mask for WebGPU and for the WebGL2 fallback: depth alone, cut by blocks of the screen', () => {
        const temple = make();
        for (const Builder of [WGSLNodeBuilder, GLSLNodeBuilder]) {
            const out = build(Builder, temple.mask);
            expect(out.thrown).toBeUndefined();
            expect(out.heard).toEqual([]);
            expect(out.fragment).toMatch(/discard/);
            expect(out.fragment.length).toBeLessThan(6_000);
        }
    });
});

describe('kaleidosonic fields: the post chain keeps the resting field', () => {
    const make = (params = {}) => {
        const renderer = { getDrawingBufferSize: (size) => size.set(1280, 720) };
        const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
        const post = new KaleidosonicPost(renderer, new THREE.Scene(), camera, { look: POST_LOOK.High, ...params });
        post.pipeline.render = vi.fn();
        return post;
    };

    it('clears the scene on every frame when the temple has no fields to split', () => {
        const post = make();
        expect(post.fields).toBeNull();
        post.render();
        expect(post.scenePass.autoClearColor).toBe(true);
        post.dispose();
    });

    it('switches the fields on, keeps the picture on a field frame only, and switches them off', () => {
        const fields = new MarchFields();
        const post = make({ fields });
        expect(fields.enabled).toBe(true);
        const cleared = [];
        post.pipeline.render = vi.fn(() => cleared.push(post.scenePass.autoClearColor));
        fields.whole = true;
        post.render();
        fields.whole = false;
        post.render();
        fields.whole = true;
        post.render();
        expect(cleared).toEqual([true, false, true]);
        // (the depth is cleared on every frame: the mask is written anew)
        expect(post.scenePass.autoClearDepth).toBe(true);
        post.dispose();
        expect(fields.enabled).toBe(false);
        expect(post.fields).toBeNull();
    });

    it('starts the fields over when the buffer is a new size, and not when it is the same', () => {
        const fields = new MarchFields();
        const post = make({ fields });
        post.setSize(1280, 720, 1280, 720);
        const reset = vi.spyOn(fields, 'reset');
        post.setSize(1280, 720, 1280, 720);
        expect(reset).not.toHaveBeenCalled();
        post.setSize(1280, 721, 1280, 721);
        expect(reset).toHaveBeenCalledTimes(1);
        post.setSize(640, 360, 1280, 721);
        expect(reset).toHaveBeenCalledTimes(1);
        post.dispose();
    });
});
