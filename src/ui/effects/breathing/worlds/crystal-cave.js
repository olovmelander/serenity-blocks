/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Crystal Prism — what stands on the grotto's floor: outcrops of wet rock, and the druses of
 * quartz that grow out of them, as real solids.
 *
 * The floor itself is painted (crystal.js): a plane in perspective, which in the stage camera's
 * world is a plane that falls gently away from the lens. `floorAt` gives a point of it, so a mesh
 * placed there stands on the painted floor and keeps its place as the camera breathes (a painted
 * layer of depth d and a mesh at z = 6 (1 - d) move together).
 *
 * An outcrop is a low dome of rock whose rim lies on the floor, so nothing of it shows below the
 * floor line; the quartz points that grow from it are the hero crystal's own solid (crystal-gem.js),
 * stretched slender, leaning out from the middle of the druse, their lower ends inside the rock.
 * They are traced like the hero, so they are as solid as it is: they refract the grotto, catch the
 * beam's source on a facet, and where the fan passes through them they fill with its colour.
 * The rock is dark and wet, lit by the same light: the crystal's glow as a lamp at the heart of the
 * grotto, the fan's colours where its sheet of light reaches, the beam's scatter, a wet gloss, and
 * the misty light behind it lining its silhouette.
 *
 * Beyond the cave mouth the grotto is a chamber (CHAMBER, chamberHit): a tunnel of rock that runs
 * away from the lens and bends off into the haze. The backdrop paints its walls and vault where
 * each pixel's ray meets them, and paints the floor and everything on it only nearer than that.
 * Its rock is broken into plates (rockFacets), tilted each its own way and lying in ledges.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, cameraPosition, dot, exp, float, floor, fract, max, min, mix, normalWorld, normalize, positionLocal,
    positionWorld, reflect, select, smoothstep, sqrt, vec2, vec3, vec4,
} from 'three/tsl';
import { fbm, hash22 } from '../stage/breath-tsl.js';
import { prismBeam, prismFan } from './crystal-light.js';

/** The stage camera stands this far from the hero plane (stage/breath-world-host.js). */
const LENS = 6;
/** The quartz solid's own length (crystal-gem.js, its default shape), end to end, and its lower end. */
const QUARTZ_LENGTH = 0.94;
const QUARTZ_FOOT = 0.44;
/** Its prism's half-width. */
const QUARTZ_HALF = 0.16;

/**
 * The floor the backdrop paints, for a screen of half extents `ext` and hero offset `focus`: the
 * floor line's height at infinity (`horizon`) and how far the floor lies under the eye (`ground`),
 * both in hero units. The shader states the same two numbers.
 */
export function floorLines(ext) {
    return { horizon: -0.42 - (ext.y - 1) * 0.5, ground: 0.55 + (ext.y - 1) * 0.25 };
}

/**
 * A point of the painted floor in the camera's world: `across` is its screen x at its own depth as
 * a fraction of the half-width, `depth` its distance in hero distances (1: under the hero plane).
 * Writes into `out` (x, y, z) and returns how steeply the floor falls away there (radians).
 */
export function floorAt(out, across, depth, ext, focus) {
    const { horizon, ground } = floorLines(ext);
    out.set(across * ext.x * depth, (horizon + focus) * depth - ground - focus, LENS * (1 - depth));
    return Math.atan(-(horizon + focus) / LENS);
}

/** A small deterministic generator, so a druse keeps its shape whatever else changes. */
function seeded(seed) {
    let state = seed * 0x9e3779b1;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Smooth value noise on a lattice (layout work only: the shaders have their own). */
function latticeNoise(x, y, seed) {
    const cell = (i, j) => {
        const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
        return s - Math.floor(s);
    };
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const wx = fx * fx * (3 - 2 * fx);
    const wy = fy * fy * (3 - 2 * fy);
    const low = cell(xi, yi) * (1 - wx) + cell(xi + 1, yi) * wx;
    const high = cell(xi, yi + 1) * (1 - wx) + cell(xi + 1, yi + 1) * wx;
    return low * (1 - wy) + high * wy;
}

/**
 * An outcrop: a low, lumpy dome of rock, `width` across and `deep` front to back, `height` tall,
 * its rim on the plane y = 0 (the floor). Smooth normals: the grain is the material's.
 */
export function createOutcropGeometry({
    width = 0.6, deep = 0.4, height = 0.16, seed = 1, rings = 9, segments = 30,
} = {}) {
    const positions = [];
    const indices = [];
    for (let ring = 0; ring <= rings; ring++) {
        const r = ring / rings;
        for (let seg = 0; seg < segments; seg++) {
            const angle = (seg / segments) * Math.PI * 2;
            const c = Math.cos(angle);
            const s = Math.sin(angle);
            // A ragged outline, and lumps that fade to nothing at the rim.
            const outline = 0.7 + 0.6 * latticeNoise(c * 1.9 + 5, s * 1.9 + 5, seed);
            const x = c * r * outline;
            const z = s * r * outline;
            // Crags: a broad swell, knuckles on it, and ridges where two knuckles meet.
            const knuckle = latticeNoise(x * 3.3 + 9, z * 3.3 + 9, seed + 3);
            const ridge = 1 - Math.abs(latticeNoise(x * 5.3 + 2, z * 5.3 + 2, seed + 7) * 2 - 1);
            const lumps = 0.35 + 1.0 * knuckle + 0.55 * ridge * ridge;
            const dome = (1 - r ** 2) ** 0.6;
            positions.push(x * width * 0.5, dome * lumps * height * (1 - r ** 6), z * deep * 0.5);
        }
    }
    for (let ring = 0; ring < rings; ring++) {
        for (let seg = 0; seg < segments; seg++) {
            const a = ring * segments + seg;
            const b = ring * segments + ((seg + 1) % segments);
            const c = a + segments;
            const d = b + segments;
            // Counter-clockwise seen from above (outside).
            indices.push(a, b, c, b, d, c);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
}

/**
 * Wet rock, dark, lit by what lights the grotto. `light` gives the packed fan and beam
 * (crystal-light.js); `tone` the mood's colours as nodes: `rock` (the stone itself, dark), `ice`
 * (the crystal's glow), `white` (the beam), `air` (the grotto's own dim light), `back` (the misty
 * light of the grotto behind the rock, which lines its silhouette), `fanTint`; `haze` as for the
 * quartz; `rest` (returns a node) how far the light has gathered back: the rock keeps a faint sheen.
 *
 * The rock is near black: what shows of it is its wet gloss where it turns the crystal's light
 * toward the lens, the faces that look at the crystal, and a thin bright line round its
 * silhouette where the misty light behind it grazes the edge. The fan colours it only where its
 * light really reaches: the rock near the hero plane, on the faces turned to the crystal.
 */
export function createRockMaterial({
    u, light, tone, haze = null, rest = null, octaves = 3,
}) {
    // The rim of an outcrop thins out into the wet floor it stands on.
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true });
    material.opacityNode = smoothstep(0, 0.018, positionLocal.y);
    material.colorNode = Fn(() => {
        const { fan, look, beam } = light();
        const at = positionWorld.toVar();
        const glow = u.breathSoft.mul(0.75).add(0.35).toVar();
        // The stone's own grain: pale and dark patches, and a finer speckle. Its slope roughens
        // the smooth dome into rock: the light catches every small face of it differently.
        const grainAt = at.xz.mul(7).add(at.y.mul(5)).toVar();
        const grain = fbm(grainAt, octaves).toVar();
        const rough = vec3(
            fbm(grainAt.add(vec2(0.05, 0)), octaves).sub(grain),
            0,
            fbm(grainAt.add(vec2(0, 0.05)), octaves).sub(grain),
        ).mul(9);
        const normal = normalize(normalize(normalWorld).sub(rough)).toVar();
        const albedo = tone.rock.mul(grain.mul(1.3).add(0.25)).toVar();
        // The crystal is the grotto's lamp: light from the heart of it, falling off with distance.
        const toLamp = vec3(0, 0.05, 0).sub(at).toVar();
        const far2 = dot(toLamp, toLamp).toVar();
        const lamp = toLamp.div(far2.sqrt().max(1e-3)).toVar();
        const facing = max(dot(normal, lamp), 0).toVar();
        const fall = float(1).div(far2.mul(0.3).add(1)).toVar();
        // What the lens sees at this point of the rock is what the hero plane's light shows there;
        // the fan's sheet of light reaches only the rock near that plane.
        const seenAt = at.xy.mul(float(LENS).div(float(LENS).sub(at.z).max(0.5))).toVar();
        const sheet = exp(at.z.mul(at.z).mul(-0.12));
        const fanLight = prismFan(seenAt, fan, look).mul(tone.fanTint).mul(sheet).toVar();
        const rays = prismBeam(seenAt, beam).toVar();
        const lit = tone.air.mul(1.6)
            .add(mix(tone.ice, tone.white, 0.45).mul(facing.mul(fall).mul(glow).mul(1.2)))
            .add(fanLight.mul(facing).mul(0.9))
            .add(tone.white.mul(rays.y.mul(0.4)).mul(facing.mul(0.6).add(0.4)))
            .toVar();
        // Wet stone: a gloss of the lamp where the rock turns it toward the lens.
        const view = normalize(at.sub(cameraPosition)).toVar();
        const shine = max(dot(reflect(view, normal), lamp), 0).toVar();
        const shine4 = shine.mul(shine).mul(shine).mul(shine).toVar();
        const gloss = shine4.mul(shine4).mul(grain.mul(0.8).add(0.3));
        const wet = tone.ice.mul(glow.mul(fall)).add(fanLight.mul(0.6)).mul(gloss);
        // The misty light behind grazes the silhouette: a thin bright line round the rock.
        const edgeOn = float(1).sub(max(dot(normal, view.negate()), 0)).toVar();
        const edge2 = edgeOn.mul(edgeOn);
        const rim = edge2.mul(edgeOn).mul(grain.mul(0.6).add(0.6));
        const col = albedo.mul(lit).add(wet).add(tone.back.mul(rim)).toVar();
        if (rest) col.addAssign(tone.ice.mul(float(rest()).mul(facing).mul(fall).mul(0.01)));
        if (haze) {
            const beyond = at.z.negate().max(0);
            col.assign(mix(col, haze.colour(), float(1).sub(exp(beyond.mul(-haze.per)))));
        }
        return col;
    })();
    return material;
}

/**
 * The druses that stand on the floor: where (x as a fraction of the half-width, so they frame any
 * shape of screen; depth in hero distances), the longest point, the druse's lean and spread
 * (radians), how many points, and its outcrop (width, depth front to back, height). The first
 * stands where the fan lands.
 */
export const FLOOR_DRUSES = Object.freeze([
    {
        x: 0.64, d: 1.34, size: 0.66, lean: -0.14, spread: 1.5, count: 8, seed: 23, rock: [0.8, 0.5, 0.17],
    },
    {
        x: -0.72, d: 1.72, size: 0.62, lean: 0.16, spread: 1.4, count: 7, seed: 11, rock: [0.8, 0.5, 0.18],
    },
    {
        x: -0.14, d: 2.7, size: 0.8, lean: 0.05, spread: 1.2, count: 5, seed: 37, rock: [1.0, 0.6, 0.22],
    },
]);

/**
 * The points of one druse, radiating from a shared root: the middle ones longest, the outer ones
 * shorter and leaning further out, each a little toward or away from the lens and turned about its
 * own axis.
 */
function drusePoints({
    size, lean, spread, count, seed,
}) {
    const rand = seeded(seed);
    return Array.from({ length: count }, (_, index) => {
        const t = (index + 0.2 + rand() * 0.6) / count;
        const middle = 1 - Math.abs(t - 0.5) * 2;
        const reach = size * (0.4 + 0.6 * middle ** 0.8) * (0.72 + 0.5 * rand());
        return {
            angle: lean + (t - 0.5) * spread + (rand() - 0.5) * 0.2,
            tilt: (rand() - 0.5) * 0.7 + 0.12,
            spin: rand() * Math.PI * 2,
            reach,
            half: reach * (0.085 + 0.05 * rand()) + size * 0.016,
            offset: (t - 0.5) * size * 0.46 + (rand() - 0.5) * size * 0.08,
            back: (rand() - 0.5) * size * 0.2,
        };
    });
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Crystals close to the lens, rising into the bottom corners of the frame: which side, how far
 * toward the corner (a fraction of the half-width), depth (z: toward the lens), length, lean
 * (radians, outward), tilt toward the lens, turn about its own axis. Their feet are below the frame.
 */
const NEAR_CRYSTALS = Object.freeze([
    [-1, 1.0, 2.5, 0.62, 0.34, 0.2, 0.4], [1, 1.06, 2.6, 0.5, 0.42, 0.2, 1.2],
]);

/**
 * Build the near crystals (the quartz solid in `material`); `place(ext, focus)` stands them in the
 * bottom corners of this screen.
 */
export function createNearCrystals({ quartz, material }) {
    const group = new THREE.Group();
    const axis = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const crystals = NEAR_CRYSTALS.map(([side, across, z, length, lean, tilt, spin]) => {
        const mesh = new THREE.Mesh(quartz, material);
        axis.set(Math.sin(lean * side) * Math.cos(tilt), Math.cos(lean) * Math.cos(tilt), Math.sin(tilt));
        mesh.quaternion.setFromUnitVectors(UP, axis.normalize()).multiply(turn.setFromAxisAngle(UP, spin));
        mesh.scale.set(length * 0.95, length / QUARTZ_LENGTH, length * 0.95);
        group.add(mesh);
        return {
            mesh, side, across, z, length,
        };
    });
    function place(ext, focus) {
        for (let i = 0; i < crystals.length; i++) {
            const {
                mesh, side, across, z, length,
            } = crystals[i];
            // A screen point at this depth, back in the camera's world; the crystal's middle sits a
            // little above the bottom edge, so half of it is in the frame.
            const depth = (LENS - z) / LENS;
            const screenY = -ext.y - focus + length * 0.1;
            mesh.position.set(side * across * ext.x * depth, (screenY + focus) * depth - focus, z);
        }
    }
    return { group, place };
}

/**
 * One druse: a group holding its outcrop and the quartz points that grow out of it, in the
 * druse's own frame (y the way its points grow, the outcrop's rim on y = 0).
 */
function buildDruse(spec, {
    quartz, quartzMaterial, rockMaterial, detail,
}) {
    const druse = new THREE.Group();
    const axis = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const [width, deep, height] = spec.rock;
    druse.add(new THREE.Mesh(createOutcropGeometry({
        width, deep, height, seed: spec.seed,
    }), rockMaterial));
    const points = drusePoints(spec);
    // Lighter tiers drop the shortest points of each druse.
    const keep = Math.max(4, Math.round(points.length * Math.min(1, 0.45 + detail * 0.65)));
    [...points].sort((a, b) => b.reach - a.reach).slice(0, keep).forEach((point) => {
        const mesh = new THREE.Mesh(quartz, quartzMaterial);
        axis.set(
            Math.sin(point.angle) * Math.cos(point.tilt),
            Math.cos(point.angle) * Math.cos(point.tilt),
            Math.sin(point.tilt),
        );
        mesh.quaternion.setFromUnitVectors(UP, axis).multiply(turn.setFromAxisAngle(UP, point.spin));
        const stretch = point.reach / QUARTZ_LENGTH;
        const girth = point.half / QUARTZ_HALF;
        mesh.scale.set(girth, stretch, girth);
        // A third of every point is inside the rock.
        const rise = QUARTZ_FOOT * stretch - point.reach * 0.3 + height * 0.35;
        mesh.position.set(point.offset + axis.x * rise, axis.y * rise, point.back + axis.z * rise);
        druse.add(mesh);
    });
    return druse;
}

/**
 * Build the floor's druses: for each, a group holding its outcrop and its quartz points.
 * `place(ext, focus)` stands every group on the painted floor for this screen (call it when the
 * screen's shape changes; it allocates nothing).
 * @param {object} options
 * @param {THREE.BufferGeometry} options.quartz the quartz solid's mesh (shared with the hero)
 * @param {THREE.Material} options.quartzMaterial the traced material the points take
 * @param {THREE.Material} options.rockMaterial the outcrops' material
 * @param {number} [options.detail] the tier's detail: fewer points on lighter tiers
 */
export function createFloorDruses({
    quartz, quartzMaterial, rockMaterial, detail = 1,
}) {
    const group = new THREE.Group();
    const druses = FLOOR_DRUSES.map((spec) => {
        const druse = buildDruse(spec, {
            quartz, quartzMaterial, rockMaterial, detail,
        });
        group.add(druse);
        return { druse, spec };
    });
    function place(ext, focus) {
        for (let i = 0; i < druses.length; i++) {
            const { druse, spec } = druses[i];
            const fallsAway = floorAt(druse.position, spec.x, spec.d, ext, focus);
            // Tip the druse with the floor, so the outcrop's rim lies on it.
            druse.rotation.x = -fallsAway;
        }
    }
    return { group, place };
}

/** The vault's rock is painted a little in front of the hero plane. */
export const ROCK_K = 1.25;

/**
 * The chamber beyond the cave mouth: a tunnel of rock with an elliptical section whose floor is
 * the painted floor. Its axis runs away from the lens and bends toward the screen x where the
 * passage vanishes into the haze (`bend`, a fraction of the half-width). Hero units, heights from
 * the eye line (the floor's horizon): `cy` the section's middle, `W` and `H` its half-width and
 * half-height (a tall screen's chamber is taller in proportion).
 */
export const CHAMBER = Object.freeze({
    cy: 0.35, W: 2.9, H: 1.55, bend: -0.34,
});

/**
 * Where a pixel's ray meets the chamber's wall. `q` is the pixel in backdrop units, `horizon` the
 * eye line, `ext` the screen's half extents (nodes). Returns the hit's `depth` (hero distances: 1
 * is the hero plane; at most 40, toward the passage's far end) and where it lies on the section's
 * unit circle (`across`, `up`). The ray is (sx, sy) per unit of depth from the eye line; the
 * quadratic's root is taken in the form that stays finite where the ray runs down the passage.
 */
export function chamberHit(q, horizon, ext) {
    const tall = ext.y.sub(1).mul(0.8).add(1).toVar();
    const { W } = CHAMBER;
    const H = tall.mul(CHAMBER.H).toVar();
    const cy = tall.mul(CHAMBER.cy).toVar();
    const sx = q.x.sub(ext.x.mul(CHAMBER.bend)).toVar();
    const sy = q.y.sub(horizon).toVar();
    const h2 = H.mul(H).toVar();
    const a = sx.mul(sx).div(W * W).add(sy.mul(sy).div(h2));
    const b = sy.mul(cy).div(h2).mul(-2).toVar();
    // Negative: the eye is inside the chamber.
    const c = cy.mul(cy).div(h2).sub(1).toVar();
    const root = sqrt(b.mul(b).sub(a.mul(c).mul(4)).max(0));
    const depth = c.mul(2).div(b.negate().sub(root).min(-1e-4)).clamp(0.2, 40).toVar();
    return {
        depth, across: sx.mul(depth).div(W), up: sy.mul(depth).sub(cy).div(H), W, H,
    };
}

/**
 * Broken rock: a jittered lattice's two nearest points. Each cell is a plate of rock; the caller
 * stretches the lattice so the plates lie as ledges. Returns (F1, F2, the nearest cell's offset
 * from floor(p)): F2 - F1 is about 0 on a crack between plates, and the caller takes the nearest
 * cell's own hashes (hash22 of floor(p) + offset) to tilt each plate its own way and to find its
 * middle. Pure: emitted once.
 */
export const rockFacets = /* @__PURE__ */ Fn(([p]) => {
    const n = floor(p).toVar();
    const f = fract(p).toVar();
    const f1 = float(8).toVar();
    const f2 = float(8).toVar();
    const nearest = vec2(0).toVar();
    for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
            const h = hash22(n.add(vec2(i, j))).toVar();
            const r = vec2(i, j).add(h.mul(0.8).add(0.1)).sub(f);
            const d = dot(r, r).toVar();
            const closer = d.lessThan(f1);
            f2.assign(select(closer, f1, min(f2, d)));
            nearest.assign(select(closer, vec2(i, j), nearest));
            f1.assign(min(f1, d));
        }
    }
    return vec4(sqrt(f1), sqrt(f2), nearest);
}).setLayout({ name: 'prism_rock_facets', type: 'vec4', inputs: [{ name: 'p', type: 'vec2' }] });
