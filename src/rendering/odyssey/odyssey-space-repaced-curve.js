/**
 * SPACE'S LONGER RAIL (2026-12-07; the schedule: transitions/odyssey-space-stretch.js, the journey's
 * curve built on it: odyssey-path-stretch.js, whose header says how the longer rails agree).
 *
 * Today's rail RE-PACED through chapter 6: at every progress it points exactly where today's points,
 * and a unit of progress covers `spaceStretchRate` times the world. A point is today's plus the
 * stretch's extra world laid along today's own direction so far (`spaceOffsetAt`, 0 before orb 35),
 * and from the run-in on today's moved by that whole offset. Its directions, and so every frame
 * carried along it, are today's to the bit; today's rail itself stays at hand as `rawCurve`.
 */
import * as THREE from 'three/webgpu';
import {
    spaceStretchArea,
    spaceStretchRange,
    spaceStretchRate,
} from './transitions/odyssey-space-stretch.js';

/** Samples of the space stretch's offset table (uniform in progress over the stretch). */
export const SPACE_OFFSET_SAMPLES = 4096;

/**
 * Today's rail re-paced through chapter 6 (SPACE'S LONGER RAIL in the file header): today's point
 * plus `spaceOffsetAt`, today's direction. `getLength()` stays today's (the journey's scale), as on
 * the fold's curve.
 */
export class OdysseySpaceRepacedCurve extends THREE.CatmullRomCurve3 {
    /**
     * @param {THREE.Vector3[]} points the journey's control points
     * @param {string} curveType
     * @param {number} tension
     * @param {number[]} chapterPositions the layout's chapter boundaries
     */
    constructor(points, curveType, tension, chapterPositions) {
        super(points.map((v) => v.clone()), false, curveType, tension);
        this.isOdysseySpaceRepaced = true;
        this.chapterPositions = Array.isArray(chapterPositions) ? chapterPositions.slice() : null;
        /** The stretch (orb 35 to the run-in's start), or null at a rate of 1. */
        this.spaceRange = spaceStretchRange(this.chapterPositions);
        /** Today's rail, as a plain curve over the same points. */
        this.rawCurve = new THREE.CatmullRomCurve3(points.map((v) => v.clone()), false, curveType, tension);
        this._offsets = null;
        this._offset = new THREE.Vector3();
    }

    /**
     * The offset table, built on first use: the offset at even steps of progress through the
     * stretch (Simpson's rule on today's direction), and its derivative there, for a cubic
     * Hermite between them.
     * @returns {{ a: number, b: number, step: number, samples: number, positions: Float64Array,
     *   slopes: Float64Array }|null}
     */
    _offsetTable() {
        if (this._offsets || !this.spaceRange) return this._offsets;
        const { a, b } = this.spaceRange;
        const n = SPACE_OFFSET_SAMPLES;
        const step = (b - a) / n;
        const length = this.getLength();
        const positions = new Float64Array((n + 1) * 3);
        const slopes = new Float64Array((n + 1) * 3);
        const t = new THREE.Vector3();
        // d(offset)/dp = length x (rate - 1) x today's direction.
        const slopeAt = (p, out, o) => {
            this.rawCurve.getTangentAt(Math.min(1, Math.max(0, p)), t).normalize();
            const w = length * (spaceStretchRate(p, this.chapterPositions) - 1);
            out[o] = t.x * w;
            out[o + 1] = t.y * w;
            out[o + 2] = t.z * w;
        };
        const mid = new Float64Array(3);
        slopeAt(a, slopes, 0);
        for (let i = 1; i <= n; i += 1) {
            const o = i * 3;
            slopeAt(a + (i * step), slopes, o);
            slopeAt(a + ((i - 0.5) * step), mid, 0);
            for (let c = 0; c < 3; c += 1) {
                positions[o + c] = positions[o - 3 + c]
                    + ((step / 6) * (slopes[o - 3 + c] + (4 * mid[c]) + slopes[o + c]));
            }
        }
        this._offsets = {
            a, b, step, samples: n, positions, slopes,
        };
        return this._offsets;
    }

    /**
     * How far the re-paced rail is from today's at progress `u`: 0 up to the stretch, today's
     * direction times the stretch's extra world so far inside it, the whole offset after it.
     * @param {number} u progress
     * @param {THREE.Vector3} [target]
     * @returns {THREE.Vector3}
     */
    spaceOffsetAt(u, target = new THREE.Vector3()) {
        const table = this._offsetTable();
        if (!table || !(u > table.a)) return target.set(0, 0, 0);
        const { positions, slopes, samples } = table;
        if (u >= table.b) {
            const o = samples * 3;
            return target.set(positions[o], positions[o + 1], positions[o + 2]);
        }
        const x = (u - table.a) / table.step;
        const i0 = Math.min(samples - 1, Math.floor(x));
        const f = x - i0;
        const f2 = f * f;
        const f3 = f2 * f;
        const h00 = (2 * f3) - (3 * f2) + 1;
        const h10 = (f3 - (2 * f2) + f) * table.step;
        const h01 = (-2 * f3) + (3 * f2);
        const h11 = (f3 - f2) * table.step;
        const o0 = i0 * 3;
        const o1 = o0 + 3;
        return target.set(
            (h00 * positions[o0]) + (h10 * slopes[o0]) + (h01 * positions[o1]) + (h11 * slopes[o1]),
            (h00 * positions[o0 + 1]) + (h10 * slopes[o0 + 1]) + (h01 * positions[o1 + 1]) + (h11 * slopes[o1 + 1]),
            (h00 * positions[o0 + 2]) + (h10 * slopes[o0 + 2]) + (h01 * positions[o1 + 2]) + (h11 * slopes[o1 + 2]),
        );
    }

    /** The stretch's extra world up to `u`, in units of the journey's length. */
    spaceExtraAt(u) {
        return this.spaceRange ? spaceStretchArea(u, this.chapterPositions) : 0;
    }

    getPointAt(u, target = new THREE.Vector3()) {
        super.getPointAt(u, target);
        if (!this.spaceRange || !(u > this.spaceRange.a)) return target;
        return target.add(this.spaceOffsetAt(u, this._offset));
    }

    // getTangentAt: today's (the offset's derivative lies along it), so are the frames.
}
