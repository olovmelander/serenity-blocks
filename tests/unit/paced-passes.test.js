import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { PACED_HZ, PacedPasses } from '../../src/themes/shared/paced-passes.js';

/** A post node as three's bloom is one: it draws its passes in updateBefore(). */
function fakeNode() {
    const node = {
        drawn: 0,
        frames: [],
        updateBefore(frame) {
            this.drawn += 1;
            this.frames.push(frame);
            return 'drawn';
        },
    };
    return node;
}

function fakeRenderer(width = 1920, height = 1080) {
    return {
        width,
        height,
        getDrawingBufferSize(target) {
            return target.set(this.width, this.height);
        },
    };
}

/** A paced set on a clock the test turns, with one node, a camera and a renderer. */
function setup(options = {}) {
    const state = { now: 1000 };
    const paced = new PacedPasses({ clock: () => state.now, ...options });
    const node = fakeNode();
    paced.add(node);
    const camera = new THREE.PerspectiveCamera(50, 16 / 10, 0.1, 100);
    camera.position.set(0, 3, 14);
    camera.lookAt(0, 4, -40);
    camera.updateMatrixWorld();
    const renderer = fakeRenderer();
    /** One frame: begin, then three asks the node to draw. */
    const frame = (dt) => {
        state.now += dt;
        paced.begin(camera, renderer);
        return node.updateBefore({ id: paced.frames });
    };
    return {
        state, paced, node, camera, renderer, frame,
    };
}

describe('paced passes', () => {
    it('draws the first frame, then at most 120 times a second', () => {
        const { paced, node, frame } = setup();
        expect(PACED_HZ).toBe(120);
        expect(frame(0)).toBe('drawn');
        // 400 frames a second for a second.
        for (let i = 0; i < 400; i += 1) frame(2.5);
        expect(paced.frames).toBe(401);
        expect(node.drawn).toBe(paced.draws);
        expect(node.drawn).toBeGreaterThanOrEqual(100);
        expect(node.drawn).toBeLessThanOrEqual(135);
    });

    it('draws every frame at a display rate up to its own', () => {
        for (const hz of [30, 60, 75, 100, 120]) {
            const { node, frame } = setup();
            for (let i = 0; i < 50; i += 1) frame(1000 / hz);
            expect(node.drawn, `${hz} Hz`).toBe(50);
        }
        // At 240 Hz, every other frame.
        const { node, frame } = setup();
        for (let i = 0; i < 240; i += 1) frame(1000 / 240);
        expect(node.drawn).toBe(120);
    });

    it('hands the node its frame and its own this, and leaves a frame that is not due undrawn', () => {
        const { node, frame } = setup();
        expect(frame(0)).toBe('drawn');
        expect(node.frames[0]).toEqual({ id: 1 });
        // (undefined, never false: three would ask a node that answers false again)
        expect(frame(1)).toBeUndefined();
        expect(node.drawn).toBe(1);
    });

    it('draws at once when the lens turns, moves or changes, and holds through a breath of it', () => {
        const {
            node, camera, frame,
        } = setup();
        frame(0);
        // A hundredth of a degree and a millimetre: under half a pixel, the last draw holds.
        camera.rotateY(THREE.MathUtils.degToRad(0.01));
        camera.position.x += 0.001;
        camera.updateMatrixWorld();
        frame(1);
        expect(node.drawn).toBe(1);
        // A tenth of a degree: drawn in the same frame.
        camera.rotateY(THREE.MathUtils.degToRad(0.1));
        camera.updateMatrixWorld();
        frame(1);
        expect(node.drawn).toBe(2);
        frame(1);
        expect(node.drawn).toBe(2);
        // A step to the side.
        camera.position.x += 0.02;
        camera.updateMatrixWorld();
        frame(1);
        expect(node.drawn).toBe(3);
        // Another lens.
        camera.fov = 44;
        camera.updateProjectionMatrix();
        frame(1);
        expect(node.drawn).toBe(4);
        camera.aspect = 2;
        camera.updateProjectionMatrix();
        frame(1);
        expect(node.drawn).toBe(5);
        frame(1);
        expect(node.drawn).toBe(5);
    });

    it('follows a slow drift: the small turns add up from the last frame drawn', () => {
        const {
            node, camera, frame,
        } = setup();
        frame(0);
        // 0.0045° a frame at 1000 frames a second: past 0.02° on the fifth frame, before the clock is due.
        let drawnAt = -1;
        for (let i = 1; i <= 7 && drawnAt < 0; i += 1) {
            camera.rotateY(THREE.MathUtils.degToRad(0.0045));
            camera.updateMatrixWorld();
            frame(1);
            if (node.drawn === 2) drawnAt = i;
        }
        expect(drawnAt).toBe(5);
    });

    it('draws at once when the drawing buffer changes size, and after a reset', () => {
        const {
            paced, node, renderer, frame,
        } = setup();
        frame(0);
        frame(1);
        expect(node.drawn).toBe(1);
        renderer.width = 1280;
        frame(1);
        expect(node.drawn).toBe(2);
        frame(1);
        expect(node.drawn).toBe(2);
        paced.reset();
        frame(1);
        expect(node.drawn).toBe(3);
    });

    it('paces every node it is given together, skips what is not a node and takes one only once', () => {
        const state = { now: 0 };
        const paced = new PacedPasses({ clock: () => state.now });
        const bloom = fakeNode();
        const shafts = fakeNode();
        expect(paced.add(bloom).add(null).add(undefined).add({})
            .add(shafts)
            .add(bloom)).toBe(paced);
        expect(paced.nodes).toEqual([bloom, shafts]);
        for (let i = 0; i < 30; i += 1) {
            state.now += 3;
            // Without a camera or a renderer the clock alone decides.
            paced.begin();
            bloom.updateBefore({});
            shafts.updateBefore({});
        }
        expect(bloom.drawn).toBe(shafts.drawn);
        expect(bloom.drawn).toBe(paced.draws);
        expect(bloom.drawn).toBeGreaterThan(8);
        expect(bloom.drawn).toBeLessThan(16);
    });

    it('draws again after a pause, however long', () => {
        const { node, frame } = setup();
        frame(0);
        frame(60000);
        expect(node.drawn).toBe(2);
    });
});
