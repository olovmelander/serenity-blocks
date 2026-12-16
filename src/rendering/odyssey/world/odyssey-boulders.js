/**
 * BOULDERS AND OUTCROPS (Act II leftovers, 2026-11-02) — the island's things for scale.
 *
 * Grass, rock and flowers are painted into the ground, so the meadows and slopes had nothing that
 * says how big they are. A few rocks do: a boulder beside a tree, an outcrop breaking a slope.
 *
 * WHERE. Each group stands on an ANCHOR scored on the real rail camera (tests/unit's camera rig,
 * p 0.16-0.50): in frame, in the lower part of it, 80-700 u from the eye, in the line of sight,
 * with no tree within 13 u, off the tarn's open meadow, the rail's track and the deer's glade.
 * The rail sees them from p ~0.16 to ~0.37 (chapters 3 and 4; the climb looks up, past them).
 * - A `field` group is a main boulder with a few smaller ones round it, on the meadow.
 * - An `outcrop` is a run of tilted slabs breaking out of a slope, along its contour.
 *
 * SIZE. The eye flies 47-90 u over the ground, and the act draws its life at about three times
 * life (the deer, the butterflies), so a main boulder is 7-11 u across and an outcrop's slabs up
 * to ~20 u long: ~15-40 px from the rail's usual 200-400 u.
 *
 * SHAPE. Three cut icospheres and a Blender erratic. The cut stones have
 * flat faces with rounded shoulders between them, a little noise, and a flattened underside.
 * The facets carry their plane's normal, the shoulders the sphere's, so the light breaks on the
 * faces as it does on the ground's crisp rock.
 *
 * TIERS. Each cut stone comes at two levels of detail (`ODYSSEY_BOULDERS.lod`): 320 triangles near,
 * 80 far. The glacial stone and its shore fragments share one 80-triangle mesh at any
 * distance. All seven batches share one material.
 *
 * SEATING. Each rock sits on the drawn ground (`odysseyWorldHeight`): its base is the lowest
 * ground under its footprint, sunk by a share of its height, and it leans a little with the slope.
 */
import * as THREE from 'three';
import { getOdysseyPathPointAt } from '../path-utils.js';
import { ERRATIC, ERRATIC_INDICES } from './odyssey-erratic-mesh.js';

/** The groups' anchors (world x, z), scored on the rail camera; `kind` by the ground's slope. */
export const ODYSSEY_BOULDERS = Object.freeze({
    anchors: Object.freeze([
        Object.freeze({
            x: -168, z: -540, kind: 'outcrop', seed: 1,
        }),
        Object.freeze({
            x: -296, z: -636, kind: 'outcrop', seed: 2,
        }),
        Object.freeze({
            x: -56, z: -730, kind: 'outcrop', seed: 3,
        }),
        Object.freeze({
            x: -216, z: -732, kind: 'outcrop', seed: 4,
        }),
        Object.freeze({
            x: -296, z: -508, kind: 'field', seed: 5,
        }),
        Object.freeze({
            x: -376, z: -380, kind: 'field', seed: 6,
        }),
        Object.freeze({
            x: -424, z: -652, kind: 'outcrop', seed: 7,
        }),
        Object.freeze({
            x: -328, z: -796, kind: 'field', seed: 8,
        }),
        Object.freeze({
            x: -40, z: -572, kind: 'outcrop', seed: 9,
        }),
        Object.freeze({
            x: -408, z: -892, kind: 'field', seed: 10,
        }),
        Object.freeze({
            x: -88, z: -364, kind: 'field', seed: 13, mainShape: 3,
        }),
        Object.freeze({
            x: -344, z: -252, kind: 'field', seed: 14,
        }),
        Object.freeze({
            x: -472, z: -300, kind: 'field', seed: 15,
        }),
        Object.freeze({
            x: -488, z: -460, kind: 'field', seed: 17,
        }),
        Object.freeze({
            x: -568, z: -572, kind: 'field', seed: 20,
        }),
    ]),
    /** A field group: the main boulder's width (u) and how many smaller ones lie round it. */
    field: Object.freeze({ main: Object.freeze([14, 22]), satellites: Object.freeze([2, 4]), spread: 24 }),
    /** An outcrop: how many slabs, their length (u), and how far the run reaches along the contour. */
    outcrop: Object.freeze({ slabs: Object.freeze([3, 5]), length: Object.freeze([18, 34]), run: 58 }),
    /** No rock nearer a tree's trunk than its own radius plus this (u). */
    treeClear: 5,
    /** No rock nearer the rail's ground track (p 0.12-0.72) than this (u). */
    railClear: 30,
    /** A rock must stand at least this share of its height over the ground at its centre. */
    standsOut: 0.35,
    /** How far the base sinks, as a share of the rock's height, under its lowest ground. */
    sink: 0.15,
    /** The share of the ground's slope a rock leans with. */
    lean: 0.6,
    /** Icosphere detail per tier, and the eye distance (u) a rock moves to the far tier at. */
    lod: Object.freeze({ near: 3, far: 1, switchAt: 360 }),
    /** Cut stones followed by the hand-modelled stone. All share the same seating rule. */
    shapes: Object.freeze([
        Object.freeze({
            seed: 11, cuts: 9, depth: Object.freeze([0.50, 0.78]), flat: 0.74, noise: 0.07,
        }),
        Object.freeze({
            seed: 29, cuts: 7, depth: Object.freeze([0.42, 0.70]), flat: 0.64, noise: 0.05,
        }),
        Object.freeze({
            seed: 47, cuts: 11, depth: Object.freeze([0.55, 0.82]), flat: 0.58, noise: 0.06,
        }),
        Object.freeze({ flat: 0.69, fixed: true }),
    ]),
});

/**
 * THE IBEX'S PERCHES (2026-11-02): three rocks set by hand on the shelf above the grey rock band at
 * the massif's foot, where the ibex live (composition/odyssey-ibex-herd.js): a broad boulder for the
 * buck, a low slab and a low step. The ibex stand on them and leap between them and the shelf. Drawn
 * and seated like every other rock (the same shapes, material and tiers), but never dropped by the
 * forest or the rail rules: they are sited clear of both (odyssey-boulders.test.js holds that), and
 * the ibex's feet need them to be there. `buildPerchTops` gives the feet their top surfaces.
 * Their `tone` runs past 1 (the shader mixes damp to dry rock by tone * 0.55): they are the scree's own
 * dry grey, with little lichen, not the meadow boulders' darker stone (too dark beside the scree until
 * 2026-11-03).
 */
export const ODYSSEY_PERCH_ROCKS = Object.freeze([
    Object.freeze({
        x: -150, z: -559, sx: 5.0, sy: 3.6, sz: 3.8, yaw: 0.4, shape: 0, tone: 1.55, moss: 0.18,
    }),
    Object.freeze({
        x: -158.5, z: -556.5, sx: 4.0, sy: 2.6, sz: 2.8, yaw: -0.3, shape: 1, tone: 1.75, moss: 0.25,
    }),
    Object.freeze({
        x: -144, z: -566.5, sx: 3.4, sy: 2.8, sz: 3.0, yaw: 1.1, shape: 2, tone: 1.65, moss: 0.2,
    }),
]);

/**
 * THE TARN'S STONES (2026-11-20): rocks set by hand on the islet, at the tip of the point and in
 * the shallows of the tarn (ODYSSEY_TARN), so the water has something standing in it and its
 * banks read as a real shore: a rock half in clear water says how clear and how shallow it is.
 * Drawn and seated like every other rock; the ones in the water are partly under it (the tarn's
 * film lies over their feet). They stand inside the tarn's open meadow on purpose
 * (odyssey-boulders.test.js exempts them), clear of the swans' route and the heron's spots.
 */
export const ODYSSEY_TARN_ROCKS = Object.freeze([
    // The islet: one broad rock and two smaller.
    Object.freeze({
        x: -213.5, z: -432.5, sx: 3.6, sy: 2.5, sz: 2.8, yaw: 0.7, shape: 0, tone: 0.9, moss: 0.45,
    }),
    Object.freeze({
        x: -208.5, z: -434.8, sx: 2.2, sy: 1.6, sz: 1.8, yaw: -0.4, shape: 2, tone: 1.1, moss: 0.3,
    }),
    Object.freeze({
        x: -217.6, z: -429.8, sx: 1.7, sy: 1.2, sz: 1.4, yaw: 1.9, shape: 1, tone: 1.0, moss: 0.35,
    }),
    // The point's tip, running out into the water.
    Object.freeze({
        x: -231.8, z: -444.2, sx: 2.6, sy: 1.8, sz: 2.0, yaw: 0.3, shape: 1, tone: 1.2, moss: 0.25,
    }),
    Object.freeze({
        x: -228.4, z: -447.2, sx: 1.6, sy: 1.1, sz: 1.3, yaw: -1.1, shape: 2, tone: 1.3, moss: 0.2,
    }),
    Object.freeze({
        x: -224.2, z: -438.6, sx: 1.2, sy: 0.9, sz: 1.0, yaw: 0.9, shape: 0, tone: 1.1, moss: 0.3,
    }),
    // The south bay's shallows.
    Object.freeze({
        x: -200.8, z: -405.2, sx: 2.0, sy: 1.4, sz: 1.6, yaw: 0.2, shape: 2, tone: 1.0, moss: 0.4,
    }),
    Object.freeze({
        x: -196.0, z: -402.6, sx: 1.3, sy: 0.9, sz: 1.1, yaw: 2.4, shape: 0, tone: 1.15, moss: 0.3,
    }),
    // The east flats by the inlet.
    Object.freeze({
        x: -150.0, z: -425.0, sx: 2.3, sy: 1.5, sz: 1.8, yaw: -0.6, shape: 1, tone: 1.05, moss: 0.35,
    }),
]);

// Stone shelves at the two ends of the landing beach and round the
// headland seen on the bank in. Long axis follows the shore. Keep the
// opening under the flight clear and let the smallest stones take wash.
// x, z, three radii, yaw, shape and tone.
const STRAND_ROCKS = [
    [-173, -196, 4.7, 4.7, 2.4, 0.1, 0, 0.73],
    [-167, -196.1, 3.1, 2.9, 1.7, -0.22, 1, 0.9],
    [-161, -194.6, 1.9, 1.7, 1, 0.38, 2, 0.76],
    [-176, -193.6, 1.6, 1.7, 1, 0.24, 0, 0.57],
    [-60, -206.5, 2.3, 2, 1.4, -0.2, 1, 0.64],
    [-52, -208.3, 5.1, 4.2, 2.6, 0.12, 0, 0.8],
    [-46, -210, 3.3, 3.1, 1.8, 0.1, 2, 0.87],
    [-48, -206.9, 1.6, 1.65, 1.1, 0.24, 1, 0.55],
    [-41, -211, 1.7, 2.1, 1.2, 0.5, 1, 1],
    [-263, -186.5, 3.2, 3, 1.9, 0.12, 0, 0.7],
    [-269, -189.2, 3.5, 3.3, 1.8, -0.25, 2, 0.87],
    [-257, -187, 1.8, 1.9, 1.2, 0.4, 0, 0.65],
    // A broad, low tongue of darker rock, with smaller weathered
    // fragments in the tide line. Leave the two bays between them open.
    [-250, -188, 2.3, 1.9, 1.1, 0.13, 3, 0.84],
    [-169, -194, 1.17, 1.4, 0.68, 0.16, 3, 0.83],
    [-159, -197.7, 0.95, 1.14, 0.67, -0.4, 3, 1.06],
    [-89, -211.6, 2.9, 2.15, 1.4, 0.08, 3, 1.14],
    [-85.5, -209.6, 1.95, 1.5, 0.79, 0.03, 3, 0.85],
    [-91, -209.4, 1.35, 1.18, 0.72, 0.36, 3, 1.25],
    [-80.3, -211.1, 0.92, 0.89, 0.51, 0.32, 3, 0.77],
    [-58, -210.8, 3.8, 2.7, 1.88, 0.15, 3, 0.8],
    [-56.4, -207.2, 1.9, 1.82, 1.1, -0.32, 3, 0.67],
    [-49.5, -205.2, 2.95, 2.65, 1.42, 0.05, 3, 1.1],
    [-45.6, -207.4, 1.31, 1.44, 1.1, 0.34, 3, 1.06],
    [-10.2, -207.7, 1.25, 1.4, 0.97, -0.01, 3, 0.85],
    [-3, -210.1, 5.85, 4.7, 2.53, -0.14, 3, 0.78],
    [1.5, -208.1, 4.42, 3.8, 1.85, -0.33, 3, 0.83],
    [6, -209.3, 3, 2.44, 1.48, 0.17, 3, 1.12],
    [4.3, -207.3, 1.6, 1.55, 1.1, -0.06, 3, 0.64],
    [12, -213, 2.4, 1.84, 1.3, 0.24, 3, 0.9],
];

/** Bake contact and short cast shadows into the forest's direct-light
 * channel before upload. Limit the cast to the sloping island ground.
 * A sample under a rock uses its foot even in the shelter of a bank. */
export function addIslandRockShade(data, plate, sites, heightAt, sun) {
    const { extent, res } = plate;
    const step = extent / res;
    const x0 = plate.x - (extent - step) / 2;
    const z0 = plate.z - (extent - step) / 2;
    const vx = -sun[0] / sun[1];
    const vz = -sun[2] / sun[1];
    const dd = (vx * vx) + (vz * vz);
    for (const rock of sites) {
        const crag = rock.kind === 'crag';
        if (!crag && (rock.z < -490 || rock.z > -145)) continue;
        const top = rock.y + (crag ? rock.sy : ODYSSEY_BOULDERS.shapes[rock.shape].flat * rock.sy);
        const rise = Math.max(0, top - rock.ground);
        const radius = Math.max(1.3, Math.sqrt(rock.sx * rock.sz));
        const reach = rise * Math.sqrt(dd) + (2 * radius);
        const i0 = Math.max(0, Math.floor((rock.x - reach - x0) / step));
        const j0 = Math.max(0, Math.floor((rock.z - reach - z0) / step));
        const i1 = Math.min(res - 1, Math.ceil((rock.x + reach - x0) / step));
        const j1 = Math.min(res - 1, Math.ceil((rock.z + reach - z0) / step));
        for (let j = j0; j <= j1; j += 1) {
            for (let i = i0; i <= i1; i += 1) {
                const x = x0 + (i * step);
                const z = z0 + (j * step);
                const dx = x - rock.x;
                const dz = z - rock.z;
                const d = Math.max(0, Math.min(rise, ((dx * vx) + (dz * vz)) / dd));
                const lateral = Math.hypot(dx - (d * vx), dz - (d * vz));
                if (lateral > radius * 2) continue;
                const foot = 1 - (Math.hypot(dx, dz) / (radius * 1.55));
                const lift = Math.min(1, (top - heightAt(x, z) - d) / (0.32 * rise));
                const shade = Math.min(1, 1.46 - lateral / radius) * Math.max(0, lift);
                const k = ((j * res) + i) * 4;
                data[k] = Math.max(data[k], Math.round(Math.max(foot, shade * 0.76) * 255));
            }
        }
    }
}

/** A small deterministic generator (mulberry32). */
function rng(seed) {
    let s = (seed * 2654435761) >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Smooth value noise on the unit sphere's directions (three sines, cheap and seamless). */
function lumpAt(x, y, z, seed) {
    return (Math.sin((x * 3.1) + seed) * Math.sin((y * 2.7) + (seed * 1.7)) * 0.5)
        + (Math.sin(((x + z) * 4.3) - seed) * 0.3)
        + (Math.sin(((y - z) * 5.1) + (seed * 0.6)) * 0.2);
}

/**
 * One rock: an icosphere cut by planes, a little lumpy, flattened, its underside cut flat.
 * Non-indexed; each vertex's normal is its facet's plane where a cut made it, the sphere's elsewhere.
 * @param {number} shapeIndex index into ODYSSEY_BOULDERS.shapes
 * @param {number} detail icosphere detail (2 = 320 triangles, 1 = 80)
 * @returns {THREE.BufferGeometry}
 */
export function buildBoulderGeometry(shapeIndex, detail) {
    const shape = ODYSSEY_BOULDERS.shapes[shapeIndex];
    if (shape.fixed) {
        const points = ERRATIC.flatMap(([x, y, z]) => [x * 0.01, y * shape.flat * 0.01, z * 0.01]);
        const source = new THREE.BufferGeometry();
        source.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        source.setIndex(ERRATIC_INDICES);
        source.computeVertexNormals();
        const rock = source.toNonIndexed();
        source.dispose();
        // Keep the larger split faces, soften their weathered edges.
        const blended = rock.attributes.normal.array.slice();
        rock.computeVertexNormals();
        const { normal } = rock.attributes;
        for (let i = 0; i < blended.length; i += 1) {
            normal.array[i] = (normal.array[i] * 0.64) + (blended[i] * 0.36);
        }
        rock.normalizeNormals();
        return rock;
    }
    const r = rng(shape.seed);
    const cuts = [];
    for (let k = 0; k < shape.cuts; k += 1) {
        // Spread round the rock, never straight down (the underside has its own cut).
        const theta = r() * Math.PI * 2;
        const y = (r() * 1.5) - 0.55;
        const h = Math.sqrt(Math.max(0, 1 - (y * y)));
        const n = new THREE.Vector3(Math.cos(theta) * h, y, Math.sin(theta) * h).normalize();
        cuts.push({ n, d: shape.depth[0] + (r() * (shape.depth[1] - shape.depth[0])) });
    }
    const base = new THREE.IcosahedronGeometry(1, detail);
    const pos = base.attributes.position;
    const positions = new Float32Array(pos.count * 3);
    const normals = new Float32Array(pos.count * 3);
    const dir = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    const FLOOR = -0.42;
    for (let i = 0; i < pos.count; i += 1) {
        dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
        let rad = 1 + (lumpAt(dir.x, dir.y, dir.z, shape.seed) * shape.noise);
        let plane = null;
        cuts.forEach((c) => {
            const along = dir.dot(c.n);
            if (along > 1e-3 && c.d / along < rad) {
                rad = c.d / along;
                plane = c.n;
            }
        });
        let px = dir.x * rad;
        let py = dir.y * rad;
        let pz = dir.z * rad;
        if (py < FLOOR) {
            py = FLOOR;
            plane = null;
            nrm.set(0, -1, 0);
        } else if (plane) {
            nrm.copy(plane);
        } else {
            nrm.copy(dir);
        }
        // Flattened: the normal takes the inverse of the squash.
        py *= shape.flat;
        nrm.y /= shape.flat;
        nrm.normalize();
        px *= 1;
        pz *= 1;
        positions.set([px, py, pz], i * 3);
        normals.set([nrm.x, nrm.y, nrm.z], i * 3);
    }
    base.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.name = `OdysseyBoulder${shapeIndex}-${detail}`;
    return geo;
}

/** The ground's slope (dy/dx, dy/dz) at (x, z), by central differences over `h` u. */
function slopeAt(heightAt, x, z, h = 3) {
    return [
        (heightAt(x + h, z) - heightAt(x - h, z)) / (2 * h),
        (heightAt(x, z + h) - heightAt(x, z - h)) / (2 * h),
    ];
}

/**
 * Seat one rock on the ground: its lowest ground under the footprint, sunk by `sink` of its height,
 * leaning with the slope.
 */
function seatRock(heightAt, rock) {
    const { x, z } = rock;
    // The footprint is the rock's own ellipse, turned with it (a turn about y by `yaw`).
    const c = Math.cos(rock.yaw);
    const s = Math.sin(rock.yaw);
    let low = heightAt(x, z);
    for (let a = 0; a < 8; a += 1) {
        const th = (a / 8) * Math.PI * 2;
        const lx = Math.cos(th) * rock.sx * 0.6;
        const lz = Math.sin(th) * rock.sz * 0.6;
        low = Math.min(low, heightAt(x + (lx * c) + (lz * s), z - (lx * s) + (lz * c)));
    }
    const [gx, gz] = slopeAt(heightAt, x, z);
    // (A perch stands proud of its slope, and nearly level: something to stand on and leap to.)
    const perch = rock.kind === 'perch';
    const lean = perch ? 0.25 : ODYSSEY_BOULDERS.lean;
    const sink = perch ? 0.02 : ODYSSEY_BOULDERS.sink;
    return {
        ...rock,
        // The shape's underside sits at -0.42 of its (flattened) radius; its height spans ~1.4.
        y: low - (rock.sy * sink) + (rock.sy * 0.42 * ODYSSEY_BOULDERS.shapes[rock.shape].flat),
        ground: low,
        // Lean: rotate about x by the z-slope and about z by the x-slope (small angles).
        tiltX: Math.atan(gz) * lean,
        tiltZ: -Math.atan(gx) * lean,
    };
}

/**
 * Every rock: world position, size, turn, lean, shape and paint.
 * @param {(x: number, z: number) => number} heightAt the drawn ground
 * @param {{ trees?: Array<{x: number, z: number}> }} [opts] the forest's trunks, to keep clear of
 * @returns {Array<{x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number,
 *   tiltX: number, tiltZ: number, shape: number, tone: number, moss: number, ground: number,
 *   anchor: number, kind: string}>}
 */
export function buildBoulderSites(heightAt, { trees = [] } = {}) {
    const B = ODYSSEY_BOULDERS;
    const rocks = [];
    // The forest has tens of thousands of trunks: asked of a grid, not of every trunk for every
    // rock (2026-12-11: 23 ms of the page's thread at every launch). The answer is the same.
    const treeNear = nearPointGrid(trees);
    const clearOfTrees = (x, z, radius) => !treeNear(x, z, radius + B.treeClear);
    const track = railTrack();
    const clearOfRail = (x, z) => !track.some((p) => Math.hypot(p.x - x, p.z - z) < B.railClear);
    ODYSSEY_PERCH_ROCKS.forEach((rock) => {
        rocks.push(seatRock(heightAt, { ...rock, anchor: -1, kind: 'perch' }));
    });
    ODYSSEY_TARN_ROCKS.forEach((rock) => {
        rocks.push(seatRock(heightAt, { ...rock, anchor: -1, kind: 'tarn' }));
    });
    STRAND_ROCKS.forEach(([x, z, sx, sy, sz, yaw, shape, tone]) => {
        rocks.push(seatRock(heightAt, {
            x, z, sx, sy, sz, yaw, shape, tone, moss: 0.06, anchor: -1, kind: 'strand',
        }));
    });
    B.anchors.forEach((anchor, ai) => {
        const r = rng(anchor.seed * 7919);
        const push = (rock, shape = rock.shape) => {
            const radius = Math.max(rock.sx, rock.sz);
            // Drawn either way, so the generator's sequence never depends on which rocks are kept.
            const tone = r();
            const moss = rock.moss ?? (0.3 + (r() * 0.7));
            if (!clearOfTrees(rock.x, rock.z, radius) || !clearOfRail(rock.x, rock.z)) return;
            const seated = seatRock(heightAt, {
                ...rock, shape, tone, moss, anchor: ai, kind: anchor.kind,
            });
            const { flat } = B.shapes[shape];
            const top = seated.y + (flat * rock.sy);
            const tall = flat * rock.sy * 1.42;
            if (top - heightAt(rock.x, rock.z) < tall * B.standsOut) return;
            rocks.push(seated);
        };
        if (anchor.kind === 'field') {
            const F = B.field;
            const w = F.main[0] + (r() * (F.main[1] - F.main[0]));
            push({
                x: anchor.x,
                z: anchor.z,
                sx: w * 0.5,
                sz: w * (0.38 + (r() * 0.14)),
                sy: w * (0.55 + (r() * 0.2)),
                yaw: r() * Math.PI * 2,
                shape: Math.floor(r() * 3),
            }, anchor.mainShape);
            const n = F.satellites[0] + Math.floor(r() * (F.satellites[1] - F.satellites[0] + 1));
            for (let k = 0; k < n; k += 1) {
                const th = r() * Math.PI * 2;
                const d = (w * 0.65) + (r() * F.spread);
                const s = w * (0.2 + (r() * 0.3));
                push({
                    x: anchor.x + (Math.cos(th) * d),
                    z: anchor.z + (Math.sin(th) * d),
                    sx: s * 0.5,
                    sz: s * (0.36 + (r() * 0.16)),
                    sy: s * (0.5 + (r() * 0.2)),
                    yaw: r() * Math.PI * 2,
                    shape: Math.floor(r() * 3),
                });
            }
        } else {
            // An outcrop: slabs along the contour (across the fall line), turned to it, tilted
            // out of the slope like a ledge breaking the turf.
            const O = B.outcrop;
            const [gx, gz] = slopeAt(heightAt, anchor.x, anchor.z, 6);
            const fall = Math.atan2(gz, gx);
            const along = fall + (Math.PI / 2);
            const n = O.slabs[0] + Math.floor(r() * (O.slabs[1] - O.slabs[0] + 1));
            for (let k = 0; k < n; k += 1) {
                const t = n === 1 ? 0 : (k / (n - 1)) - 0.5;
                const d = t * O.run * (0.8 + (r() * 0.4));
                const off = (r() - 0.5) * 14;
                const len = O.length[0] + (r() * (O.length[1] - O.length[0])) * (1 - (Math.abs(t) * 0.7));
                push({
                    x: anchor.x + (Math.cos(along) * d) + (Math.cos(fall) * off),
                    z: anchor.z + (Math.sin(along) * d) + (Math.sin(fall) * off),
                    sx: len * 0.5,
                    sz: len * (0.22 + (r() * 0.12)),
                    sy: len * (0.32 + (r() * 0.14)),
                    // Long axis along the contour (the shape's x), with a little scatter.
                    yaw: -along + ((r() - 0.5) * 0.5),
                    shape: 1 + Math.floor(r() * 2),
                    moss: 0.15 + (r() * 0.4),
                });
            }
        }
    });
    return rocks;
}

/** The rail's ground track over Act II, densely sampled (once). */
let railTrackCache = null;
/**
 * "Is any of these points nearer than `reach` to (x, z)?", answered as trying every point
 * answers it (the same `Math.hypot` on the same numbers, the same strict "less than"), from a
 * grid of cells, so that a question reads only the cells its reach touches.
 * @param {ReadonlyArray<{x: number, z: number}>} points
 * @param {number} [cell] the cells' side, in world units
 * @returns {(x: number, z: number, reach: number) => boolean}
 */
export function nearPointGrid(points, cell = 16) {
    // A point that is not a finite place is near nothing (its distance is NaN or infinite).
    const kept = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
    const n = kept.length;
    if (!n) return () => false;
    let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
    for (let i = 0; i < n; i += 1) {
        const p = kept[i];
        if (p.x < x0) x0 = p.x;
        if (p.x > x1) x1 = p.x;
        if (p.z < z0) z0 = p.z;
        if (p.z > z1) z1 = p.z;
    }
    // One stray far point must not make a grid of millions of empty cells.
    const side = Math.max(cell, (x1 - x0) / 1024, (z1 - z0) / 1024);
    const cols = Math.floor((x1 - x0) / side) + 1;
    const rows = Math.floor((z1 - z0) / side) + 1;
    const start = new Uint32Array((cols * rows) + 1);
    const cellOf = new Uint32Array(n);
    for (let i = 0; i < n; i += 1) {
        const c = Math.floor((kept[i].x - x0) / side) + (Math.floor((kept[i].z - z0) / side) * cols);
        cellOf[i] = c;
        start[c + 1] += 1;
    }
    for (let c = 0; c < cols * rows; c += 1) start[c + 1] += start[c];
    const next = start.slice(0, cols * rows);
    const xs = new Float64Array(n);
    const zs = new Float64Array(n);
    for (let i = 0; i < n; i += 1) {
        const k = next[cellOf[i]];
        next[cellOf[i]] += 1;
        xs[k] = kept[i].x;
        zs[k] = kept[i].z;
    }
    return (x, z, reach) => {
        if (!(reach > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
        // One cell more than the reach on every side: nothing rides on a rounding at a cell's edge.
        const c0 = Math.max(0, Math.floor((x - reach - x0) / side) - 1);
        const c1 = Math.min(cols - 1, Math.floor((x + reach - x0) / side) + 1);
        const r0 = Math.max(0, Math.floor((z - reach - z0) / side) - 1);
        const r1 = Math.min(rows - 1, Math.floor((z + reach - z0) / side) + 1);
        for (let r = r0; r <= r1; r += 1) {
            for (let c = c0; c <= c1; c += 1) {
                const end = start[(r * cols) + c + 1];
                for (let k = start[(r * cols) + c]; k < end; k += 1) {
                    if (Math.hypot(xs[k] - x, zs[k] - z) < reach) return true;
                }
            }
        }
        return false;
    };
}

function railTrack() {
    if (!railTrackCache) {
        railTrackCache = Array.from({ length: 1500 }, (_, i) => getOdysseyPathPointAt(0.12 + ((0.6 * i) / 1499)));
    }
    return railTrackCache;
}

/** A rock's instance matrix: scale, then lean and turn, then its place. */
export function boulderMatrix(rock, out = new THREE.Matrix4()) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rock.tiltX, rock.yaw, rock.tiltZ, 'XYZ'));
    return out.compose(
        new THREE.Vector3(rock.x, rock.y, rock.z),
        q,
        new THREE.Vector3(rock.sx, rock.sy, rock.sz),
    );
}

/**
 * The perches' tops for feet (the ibex): each perch seated on `heightAt` as buildBoulderSites seats
 * it, its near-tier mesh laid into a fine height grid (the highest surface over each cell), so a
 * hoof stands on the rock the eye sees. Built once (CPU, a few ms).
 * @param {(x: number, z: number) => number} heightAt the drawn ground
 * @param {number} [cell] grid spacing (u)
 * @returns {{ rocks: object[], topAt: (x: number, z: number) => number }} topAt is -Infinity off every rock
 */
export function buildPerchTops(heightAt, cell = 0.2) {
    const rocks = ODYSSEY_PERCH_ROCKS.map((rock) => seatRock(heightAt, { ...rock, anchor: -1, kind: 'perch' }));
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const grids = rocks.map((rock) => {
        const geo = buildBoulderGeometry(rock.shape, ODYSSEY_BOULDERS.lod.near);
        const pos = geo.attributes.position;
        const m = boulderMatrix(rock);
        const pts = [];
        for (let i = 0; i < pos.count; i += 1) {
            pts.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m));
        }
        geo.dispose();
        const minX = Math.min(...pts.map((q) => q.x));
        const minZ = Math.min(...pts.map((q) => q.z));
        const nx = Math.ceil((Math.max(...pts.map((q) => q.x)) - minX) / cell) + 1;
        const nz = Math.ceil((Math.max(...pts.map((q) => q.z)) - minZ) / cell) + 1;
        const top = new Float32Array(nx * nz).fill(-Infinity);
        // Each triangle facing up, rasterised over the cells whose centre it covers.
        for (let t = 0; t < pts.length; t += 3) {
            v[0].copy(pts[t]);
            v[1].copy(pts[t + 1]);
            v[2].copy(pts[t + 2]);
            const ax = v[1].x - v[0].x;
            const az = v[1].z - v[0].z;
            const bx = v[2].x - v[0].x;
            const bz = v[2].z - v[0].z;
            const det = (ax * bz) - (az * bx);
            if (Math.abs(det) < 1e-9) continue;
            const i0 = Math.max(0, Math.floor((Math.min(v[0].x, v[1].x, v[2].x) - minX) / cell));
            const i1 = Math.min(nx - 1, Math.ceil((Math.max(v[0].x, v[1].x, v[2].x) - minX) / cell));
            const j0 = Math.max(0, Math.floor((Math.min(v[0].z, v[1].z, v[2].z) - minZ) / cell));
            const j1 = Math.min(nz - 1, Math.ceil((Math.max(v[0].z, v[1].z, v[2].z) - minZ) / cell));
            for (let j = j0; j <= j1; j += 1) {
                for (let i = i0; i <= i1; i += 1) {
                    const px = minX + (i * cell) - v[0].x;
                    const pz = minZ + (j * cell) - v[0].z;
                    const b1 = ((px * bz) - (pz * bx)) / det;
                    const b2 = ((ax * pz) - (az * px)) / det;
                    if (b1 < -1e-6 || b2 < -1e-6 || b1 + b2 > 1 + 1e-6) continue;
                    const y = v[0].y + (b1 * (v[1].y - v[0].y)) + (b2 * (v[2].y - v[0].y));
                    const k = (j * nx) + i;
                    if (y > top[k]) top[k] = y;
                }
            }
        }
        return {
            minX, minZ, nx, nz, top,
        };
    });
    const sample = (g, x, z) => {
        const fx = (x - g.minX) / cell;
        const fz = (z - g.minZ) / cell;
        const i = Math.floor(fx);
        const j = Math.floor(fz);
        if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.nz - 1) return -Infinity;
        const a = g.top[(j * g.nx) + i];
        const b = g.top[(j * g.nx) + i + 1];
        const c = g.top[((j + 1) * g.nx) + i];
        const d = g.top[((j + 1) * g.nx) + i + 1];
        // (At the rim, where a corner is off the rock, the ground takes over.)
        if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d))) return -Infinity;
        const u = fx - i;
        const w = fz - j;
        return (a * (1 - u) * (1 - w)) + (b * u * (1 - w)) + (c * (1 - u) * w) + (d * u * w);
    };
    return {
        rocks,
        topAt(x, z) {
            let best = -Infinity;
            for (const g of grids) best = Math.max(best, sample(g, x, z));
            return best;
        },
    };
}
