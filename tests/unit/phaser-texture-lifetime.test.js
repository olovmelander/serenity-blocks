import {
    describe, expect, it, vi,
} from 'vitest';
import {
    ensureCircleTexture, ensureSquareTexture, ensureStreakTexture,
} from '../../src/rendering/phaser/utils/graphics.js';

// Phaser 4.2 Graphics.generateTexture saves the scene and appends every
// drawing object to a shared camera. Destroying Graphics leaves both roots.
function makeBoard() {
    function Camera() {
        this.renderList = [];
        this.destroy = vi.fn(() => {
            this.scene = null;
            this.renderList.length = 0;
        });
    }
    class Graphics {
        static TargetCamera = new Camera();

        fillStyle = vi.fn();

        fillCircle = vi.fn();

        fillRect = vi.fn();

        destroy = vi.fn();

        generateTexture(key) {
            this.used = Graphics.TargetCamera;
            this.used.scene = this.scene;
            this.used.renderList.push(this);
            if (key === 'fail') throw new Error('upload interrupted');
        }
    }
    const scene = {
        textures: { exists: () => false },
        make: { graphics: () => Object.assign(new Graphics(), { scene }) },
    };
    const made = vi.spyOn(scene.make, 'graphics');
    return { Graphics, scene, made };
}

describe('particle texture generation across Phaser board hosts', () => {
    it('never leaves scenes or graphics on the shared texture camera', () => {
        const { Graphics, scene, made } = makeBoard();
        const shared = Graphics.TargetCamera;
        const earlier = {};
        shared.renderList.push(earlier);
        ensureCircleTexture(scene, 'mote', 4);
        ensureSquareTexture(scene, 'chip', 4);
        ensureStreakTexture(scene, 'spark', 12, 4);
        expect(made).toHaveBeenCalledTimes(3);
        expect(Graphics.TargetCamera).toBe(shared);
        expect(shared.renderList).toEqual([earlier]);
        expect(shared.scene).toBeUndefined();
        for (const { value } of made.mock.results) {
            expect(value.destroy).toHaveBeenCalledTimes(1);
            expect(value.used.destroy).toHaveBeenCalledTimes(1);
        }
    });

    it('restores camera ownership and releases resources on a failed upload', () => {
        const { Graphics, scene, made } = makeBoard();
        const shared = Graphics.TargetCamera;
        expect(() => ensureCircleTexture(scene, 'fail', 4)).toThrow('upload interrupted');
        expect(Graphics.TargetCamera).toBe(shared);
        expect(shared.renderList).toHaveLength(0);
        const { value } = made.mock.results[0];
        expect(value.destroy).toHaveBeenCalledTimes(1);
        expect(value.used.destroy).toHaveBeenCalledTimes(1);
    });
});
