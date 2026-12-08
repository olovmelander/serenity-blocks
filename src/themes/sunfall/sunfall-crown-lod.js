// @ts-check
/**
 * Sunfall — the canopy's crowns at the detail they are seen at (no three, no DOM).
 *
 * A crown is authored as 720 triangles, and the canopy is some six thousand crowns seen from 150
 * to 800 m: most of them cover a patch of the frame 20 to 40 pixels across, so their triangles
 * are two or three pixels each. Triangles that small are the dearest thing a multisampled frame
 * can draw (every one shades its pixels again along all three edges), and they were two thirds of
 * the theme's scene pass. So a crown that is seen small is drawn from fewer triangles:
 *
 * - `simplifyCrown` takes triangles out of a crown by folding one vertex onto a neighbour, the
 *   fold that moves the surface least first (the summed squared distance to the planes of the
 *   triangles round it), never one that turns a triangle over. A level is a shorter index list
 *   over the same vertices: the kept ones stand where they were authored, with their own normal
 *   and their own baked occlusion and height, so no new asset is made and nothing is resampled.
 * - `crownLevel` picks the level from how large the crown is seen: its radius over its distance
 *   from the eye, which rests in one place in this theme. The nearest crowns keep every triangle.
 *
 * Folding one crown takes 15 to 30 ms, so `simplifyCrownSteps` is written as steps
 * (shared/build-steps.js): a build that breathes yields inside it and the theme still playing
 * keeps its frames.
 */
import { drainSteps } from '../shared/build-steps.js';

export const CROWN_LOD = Object.freeze({
    /** Triangles a crown is drawn from at levels 1, 2 and 3 (level 0 is the authored crown). */
    triangles: Object.freeze([360, 180, 90]),
    /**
     * A crown seen smaller than this takes the level (radius over distance). On High, in the
     * landscape lens and a frame 1227 pixels tall, these are radii of 26, 17 and 9 pixels: a
     * level's triangles stay about as large on screen as the authored crown's are at 26.
     */
    below: Object.freeze([0.0207, 0.0135, 0.0072]),
});

/**
 * Which level a crown is drawn at: 0 the authored crown, then one per `CROWN_LOD.triangles`.
 * @param {number} radius the crown's radius, metres
 * @param {number} distance from the resting eye, metres
 * @param {number} [detail] how many pixels the tier draws to High's one (a finer frame keeps
 *   more triangles, a coarser one fewer)
 */
export function crownLevel(radius, distance, detail = 1) {
    const seen = (radius / Math.max(distance, 1e-3)) * detail;
    let level = 0;
    while (level < CROWN_LOD.below.length && seen < CROWN_LOD.below[level]) level += 1;
    return level;
}

/** A turn of a triangle's normal past this (its cosine) forbids the fold that would cause it. */
const TURN_LIMIT = 0.2;

/** Folds between two looks at a build's clock. */
const CHECK_EVERY = 8;

/**
 * Index lists that draw a closed mesh from fewer triangles, over its own vertices.
 * @param {ArrayLike<number>} positions x, y, z per vertex
 * @param {ArrayLike<number>} index three vertices per triangle
 * @param {readonly number[]} [targets] triangle counts, descending
 * @returns {Uint16Array[]} one index list per target; a target the mesh cannot reach without
 *   folding over gets the fewest triangles it could
 */
export function simplifyCrown(positions, index, targets = CROWN_LOD.triangles) {
    return drainSteps(simplifyCrownSteps(positions, index, targets));
}

/**
 * `simplifyCrown` as steps: the same lists, yielding where `clock` says a slice has run.
 * @param {ArrayLike<number>} positions
 * @param {ArrayLike<number>} index
 * @param {readonly number[]} [targets]
 * @param {{ due: () => boolean, restart: () => void } | null} [clock] a build's clock (stepClock)
 * @returns {Generator<string, Uint16Array[], void>}
 */
export function* simplifyCrownSteps(positions, index, targets = CROWN_LOD.triangles, clock = null) {
    const vertexCount = Math.floor(positions.length / 3);
    const faceCount = Math.floor(index.length / 3);
    const faces = Int32Array.from({ length: faceCount * 3 }, (_, i) => index[i]);
    const alive = new Uint8Array(faceCount).fill(1);
    const gone = new Uint8Array(vertexCount);
    /** @type {number[][]} the live triangles at each vertex */
    const around = Array.from({ length: vertexCount }, () => []);
    for (let f = 0; f < faceCount; f += 1) for (let k = 0; k < 3; k += 1) around[faces[f * 3 + k]].push(f);

    /** The triangle's normal (not unit) with vertex `swap` standing at vertex `at` (-1: as it is). */
    const normal = (f, swap, at, out) => {
        const corner = (k) => {
            const v = faces[f * 3 + k];
            return (v === swap ? at : v) * 3;
        };
        const a = corner(0);
        const b = corner(1);
        const c = corner(2);
        const ux = positions[b] - positions[a];
        const uy = positions[b + 1] - positions[a + 1];
        const uz = positions[b + 2] - positions[a + 2];
        const vx = positions[c] - positions[a];
        const vy = positions[c + 1] - positions[a + 1];
        const vz = positions[c + 2] - positions[a + 2];
        out[0] = uy * vz - uz * vy;
        out[1] = uz * vx - ux * vz;
        out[2] = ux * vy - uy * vx;
        return out;
    };

    // Each vertex's quadric: the planes of the triangles round it, weighted by their area.
    const quadric = new Float64Array(vertexCount * 10);
    const n0 = [0, 0, 0];
    const n1 = [0, 0, 0];
    for (let f = 0; f < faceCount; f += 1) {
        normal(f, -1, -1, n0);
        const twice = Math.sqrt(n0[0] * n0[0] + n0[1] * n0[1] + n0[2] * n0[2]);
        if (!(twice > 0)) continue;
        const x = n0[0] / twice;
        const y = n0[1] / twice;
        const z = n0[2] / twice;
        const a = faces[f * 3] * 3;
        const d = -(x * positions[a] + y * positions[a + 1] + z * positions[a + 2]);
        const plane = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
        for (let k = 0; k < 3; k += 1) {
            const q = faces[f * 3 + k] * 10;
            for (let i = 0; i < 10; i += 1) quadric[q + i] += plane[i] * twice;
        }
    }
    /** The squared distance of vertex `at` to the planes gathered at `u` and `v`. */
    const error = (u, v, at) => {
        const x = positions[at * 3];
        const y = positions[at * 3 + 1];
        const z = positions[at * 3 + 2];
        const q = (i) => quadric[u * 10 + i] + quadric[v * 10 + i];
        return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x
            + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y
            + q(7) * z * z + 2 * q(8) * z + q(9);
    };

    // A vertex on an open edge or a seam stays: only the closed surface is folded.
    const edgeFaces = new Map();
    for (let f = 0; f < faceCount; f += 1) {
        for (let k = 0; k < 3; k += 1) {
            const a = faces[f * 3 + k];
            const b = faces[f * 3 + ((k + 1) % 3)];
            const key = a < b ? a * vertexCount + b : b * vertexCount + a;
            edgeFaces.set(key, (edgeFaces.get(key) || 0) + 1);
        }
    }
    const locked = new Uint8Array(vertexCount);
    for (const [key, count] of edgeFaces) {
        if (count === 2) continue;
        locked[Math.floor(key / vertexCount)] = 1;
        locked[key % vertexCount] = 1;
    }

    const neighbours = (u) => {
        const set = new Set();
        for (const f of around[u]) for (let k = 0; k < 3; k += 1) if (faces[f * 3 + k] !== u) set.add(faces[f * 3 + k]);
        return set;
    };
    const has = (f, v) => faces[f * 3] === v || faces[f * 3 + 1] === v || faces[f * 3 + 2] === v;

    /** What folding `u` onto `v` costs, or Infinity where it would tear or turn the surface. */
    const cost = (u, v, ringU) => {
        let shared = 0;
        for (const f of around[u]) if (has(f, v)) shared += 1;
        if (shared !== 2) return Infinity;
        let common = 0;
        for (const w of neighbours(v)) if (ringU.has(w)) common += 1;
        if (common !== 2) return Infinity;
        for (const f of around[u]) {
            if (has(f, v)) continue;
            // A triangle that would land on one `v` already has would leave a two-sided flap.
            const [a, b] = [0, 1, 2].map((k) => faces[f * 3 + k]).filter((w) => w !== u);
            if (around[v].some((g) => !has(g, u) && has(g, a) && has(g, b))) return Infinity;
            normal(f, -1, -1, n0);
            normal(f, u, v, n1);
            const dot = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
            const l0 = n0[0] * n0[0] + n0[1] * n0[1] + n0[2] * n0[2];
            const l1 = n1[0] * n1[0] + n1[1] * n1[1] + n1[2] * n1[2];
            if (!(l1 > 0) || dot <= TURN_LIMIT * Math.sqrt(l0 * l1)) return Infinity;
        }
        return Math.max(0, error(u, v, v));
    };

    const bestTo = new Int32Array(vertexCount).fill(-1);
    const bestCost = new Float64Array(vertexCount).fill(Infinity);
    const weigh = (u) => {
        bestTo[u] = -1;
        bestCost[u] = Infinity;
        if (gone[u] || locked[u]) return;
        const ring = neighbours(u);
        // (lowest vertex first, so equal folds always fall the same way)
        for (const v of [...ring].sort((a, b) => a - b)) {
            const c = cost(u, v, ring);
            if (c < bestCost[u]) {
                bestCost[u] = c;
                bestTo[u] = v;
            }
        }
    };
    for (let u = 0; u < vertexCount; u += 1) weigh(u);

    const fold = (u, v) => {
        for (const f of around[u]) {
            if (has(f, v)) {
                alive[f] = 0;
                for (let k = 0; k < 3; k += 1) {
                    const w = faces[f * 3 + k];
                    if (w !== u) around[w] = around[w].filter((g) => g !== f);
                }
            } else {
                for (let k = 0; k < 3; k += 1) if (faces[f * 3 + k] === u) faces[f * 3 + k] = v;
                around[v].push(f);
            }
        }
        around[u] = [];
        gone[u] = 1;
        for (let i = 0; i < 10; i += 1) quadric[v * 10 + i] += quadric[u * 10 + i];
    };
    const drawn = () => {
        let count = 0;
        for (let f = 0; f < faceCount; f += 1) count += alive[f];
        const out = new Uint16Array(count * 3);
        let o = 0;
        for (let f = 0; f < faceCount; f += 1) {
            if (!alive[f]) continue;
            out[o] = faces[f * 3];
            out[o + 1] = faces[f * 3 + 1];
            out[o + 2] = faces[f * 3 + 2];
            o += 3;
        }
        return out;
    };

    const levels = [];
    let triangles = faceCount;
    let folds = 0;
    while (levels.length < targets.length) {
        if (triangles <= targets[levels.length]) {
            levels.push(drawn());
            continue;
        }
        let u = -1;
        for (let i = 0; i < vertexCount; i += 1) if (bestCost[i] < (u < 0 ? Infinity : bestCost[u])) u = i;
        if (u < 0) break;
        const v = bestTo[u];
        fold(u, v);
        triangles -= 2;
        weigh(u);
        weigh(v);
        for (const w of neighbours(v)) weigh(w);
        folds += 1;
        if (clock && folds % CHECK_EVERY === 0 && clock.due()) {
            yield 'crown levels';
            clock.restart();
        }
    }
    while (levels.length < targets.length) levels.push(drawn());
    return levels;
}
