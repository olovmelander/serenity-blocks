/**
 * Paced passes: the soft light a post chain lays over the scene, drawn at its own pace.
 *
 * three's bloom, god rays and blur nodes each draw their own render passes (twelve for a bloom)
 * in `updateBefore()`, once a frame. What they draw is a wide, soft light that changes far more
 * slowly than the scene under it, and on a fast display their passes cost more of the frame than
 * the picture they add: pacing Summer's bloom and sun shafts took its mean frame from 2.67 to
 * 2.2 ms (2026-12-08). Paced, they are drawn at most `hz` times a second and the frames between
 * show the last one drawn, over a scene that is itself drawn every frame.
 *
 * Nothing changes at a display rate up to `hz`: every frame is due. Above it a frame is due again
 * as soon as the lens has turned or moved more than half a pixel's worth, changed its field of
 * view or shape, or the drawing buffer has changed size, so the light never trails a camera that
 * moves. What a frame shows of them is under one interval old (8 ms at the default pace). On a
 * display whose rate is not a multiple of `hz` they fall on every other frame: 72 draws a second
 * at 144 Hz.
 *
 * Use: `const paced = new PacedPasses().add(bloomNode).add(godraysNode)`, then
 * `paced.begin(camera, renderer)` once a frame before the pipeline renders.
 */
import * as THREE from 'three/webgpu';

/** Draws a second, at most. */
export const PACED_HZ = 120;
/** A frame this close to due is due (ms): a display at `hz` must not skip every other frame. */
const EARLY_MS = 0.75;
/** The lens has turned when its quaternion's dot with the last drawn one falls under this (0.02°). */
const TURNED = Math.cos(THREE.MathUtils.degToRad(0.02) / 2);
/** ...and moved when it has travelled this far (units, squared): 5 mm. */
const MOVED_SQ = 0.005 ** 2;

export class PacedPasses {
    /**
     * @param {object} [options]
     * @param {number} [options.hz] draws a second, at most
     * @param {() => number} [options.clock] milliseconds (tests hand in their own)
     */
    constructor({ hz = PACED_HZ, clock = () => performance.now() } = {}) {
        this.interval = 1000 / Math.max(1, hz);
        this.clock = clock;
        this.nodes = [];
        /** Whether the frame begun last draws the paced passes. */
        this.due = true;
        this.drawnAt = -Infinity;
        /** Frames begun, and frames that drew (diagnostics and tests). */
        this.frames = 0;
        this.draws = 0;
        this.lens = {
            quaternion: new THREE.Quaternion(), position: new THREE.Vector3(), fov: NaN, aspect: NaN,
        };
        this.size = new THREE.Vector2(-1, -1);
        this.scratch = new THREE.Vector2();
        this.at = new THREE.Vector3();
        this.facing = new THREE.Quaternion();
    }

    /**
     * Pace a node that draws in `updateBefore()` (a null node is skipped: a tier without it). The
     * node keeps its own method; only the frames that are not due leave it uncalled.
     */
    add(node) {
        if (!node || typeof node.updateBefore !== 'function' || this.nodes.includes(node)) return this;
        const draw = node.updateBefore;
        // (undefined, not false: three takes false as "ask me again this frame")
        node.updateBefore = (frame) => (this.due ? draw.call(node, frame) : undefined);
        this.nodes.push(node);
        return this;
    }

    /** Whether the lens or the drawing buffer has changed since the last frame that drew. */
    changed(camera, renderer) {
        const {
            lens, size, scratch, at, facing,
        } = this;
        if (renderer?.getDrawingBufferSize) {
            renderer.getDrawingBufferSize(scratch);
            if (scratch.x !== size.x || scratch.y !== size.y) return true;
        }
        if (!camera?.isCamera) return false;
        camera.updateMatrixWorld();
        const position = at.setFromMatrixPosition(camera.matrixWorld);
        const quaternion = facing.setFromRotationMatrix(camera.matrixWorld);
        return Math.abs(quaternion.dot(lens.quaternion)) < TURNED
            || position.distanceToSquared(lens.position) > MOVED_SQ
            || camera.fov !== lens.fov
            || camera.aspect !== lens.aspect;
    }

    /**
     * Once a frame, before the pipeline renders: decides whether this frame draws the paced passes.
     * @param {THREE.Camera} [camera] the scene's lens
     * @param {object} [renderer] for the drawing buffer's size
     * @returns {boolean} whether the frame is due
     */
    begin(camera = null, renderer = null) {
        const now = this.clock();
        this.frames += 1;
        this.due = now - this.drawnAt >= this.interval - EARLY_MS || this.changed(camera, renderer);
        if (this.due) {
            this.drawnAt = now;
            this.draws += 1;
            const { lens } = this;
            if (camera?.isCamera) {
                lens.position.setFromMatrixPosition(camera.matrixWorld);
                lens.quaternion.setFromRotationMatrix(camera.matrixWorld);
                lens.fov = camera.fov;
                lens.aspect = camera.aspect;
            }
            if (renderer?.getDrawingBufferSize) renderer.getDrawingBufferSize(this.size);
        }
        return this.due;
    }

    /** The next frame draws, whatever the clock says (after a rebuild, or when a look is switched). */
    reset() {
        this.drawnAt = -Infinity;
        this.due = true;
    }
}
