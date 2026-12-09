/**
 * Kaleidosonic — the temple in two fields.
 *
 * The temple is one march at every pixel, and that march is the frame. When frames come faster
 * than a 240 Hz panel shows them, the pixels are marched in two fields, a checker of 2 × 2 blocks:
 * each frame marches one field and keeps the other from the frame before. Every pixel on screen is
 * then from this frame or the last. At 240 frames a second or slower every frame is whole and
 * nothing changes: a panel of 60, 120, 144 or 240 Hz that the frames are locked to never sees a
 * field.
 *
 * The blocks are the rasteriser's own 2 × 2 quads, so a block is marched whole or not at all and
 * the shader's derivatives never straddle the two fields. The resting field is not skipped by a
 * branch in the shader (the pixels of one quad run together, so a branch saves nothing): a mask
 * drawn first writes the depth buffer over it, and the temple's quad behind the mask fails the
 * depth test there before its shader runs (kaleidosonic-temple.js).
 *
 * This file is the pace alone: which frames are whole, and which field a split frame marches. The
 * post chain switches it on (`enabled`): only a scene pass that keeps its picture between frames
 * has a field to keep.
 *
 * The pace is judged on the mean of the last frames, not on each frame: a browser that draws as
 * fast as it can hands out its frames in bursts, half a millisecond apart and then four. One rule
 * is per frame: a frame that comes long after the last keeps nothing of it and is drawn whole.
 */

/** The fastest panel whose every frame stays whole (Hz). */
export const FIELD_PANEL_HZ = 240;
/** The fields begin when the mean frame time is under this share of that panel's (276 frames a second). */
const FAST = 0.87;
/** They end when it is over this share (253 frames a second). */
const LATE = 0.95;
/** A frame this many of the panel's frames after the last (8.3 ms) keeps no field of it. */
const STALE = 2;
/** The mean looks back over about this many frames. */
const SMOOTH = 32;

export class MarchFields {
    /**
     * @param {object} [options]
     * @param {number} [options.hz=FIELD_PANEL_HZ] the fastest panel whose every frame stays whole
     * @param {() => number} [options.clock] milliseconds (tests pass their own)
     */
    constructor({ hz = FIELD_PANEL_HZ, clock = () => performance.now() } = {}) {
        const frame = 1000 / hz;
        this.fastMs = frame * FAST;
        this.lateMs = frame * LATE;
        this.staleMs = frame * STALE;
        this.clock = clock;
        this.on = false;
        /** 'whole' or 'field': a capture's own choice, whatever the pace (the playground). */
        this.hold = null;
        /** This frame marches every pixel. */
        this.whole = true;
        /** The field a split frame marches: 0 or 1. */
        this.field = 0;
        /** Frames begun, and how many of them marched one field (diagnostics). */
        this.frames = 0;
        this.fieldFrames = 0;
        this.reset();
    }

    /** Whether frames may be split at all: set by the post chain that keeps the scene's picture. */
    get enabled() { return this.on; }

    set enabled(value) {
        const on = value === true;
        if (on === this.on) return;
        this.on = on;
        this.reset();
    }

    /** The picture kept so far is gone (a new size, a hidden temple): the next frame is whole. */
    reset() {
        this.last = null;
        /** The pace has the frames in fields. */
        this.split = false;
        /** The mean frame time (ms); it starts slow, so the fields wait for the pace to show. */
        this.mean = this.staleMs;
        this.whole = true;
    }

    /**
     * Once a frame, before the temple is drawn.
     * @returns {boolean} whether this frame marches every pixel
     */
    begin() {
        const now = this.clock();
        const dt = this.last === null ? Infinity : now - this.last;
        this.last = now;
        this.whole = this.wholeAfter(dt);
        this.frames += 1;
        if (!this.whole) {
            this.field = 1 - this.field;
            this.fieldFrames += 1;
        }
        return this.whole;
    }

    /** Whether the frame that follows the last by `dt` ms is whole. */
    wholeAfter(dt) {
        // No picture to keep a field of: none drawn yet, or the clock stood still or ran back.
        if (!this.on || !(dt > 0) || dt === Infinity) return true;
        if (this.hold) return this.hold !== 'field';
        this.mean += (Math.min(dt, this.staleMs) - this.mean) / SMOOTH;
        if (this.split) {
            if (this.mean > this.lateMs) this.split = false;
        } else if (this.mean <= this.fastMs) this.split = true;
        return !this.split || dt > this.staleMs;
    }

    getState() {
        return {
            enabled: this.on,
            split: this.split,
            meanMs: Math.round(this.mean * 1000) / 1000,
            frames: this.frames,
            fieldFrames: this.fieldFrames,
        };
    }
}
