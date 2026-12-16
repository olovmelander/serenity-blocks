/**
 * Grainfields — the shelterbelts: Japanese larch, Ezo spruce and white birch.
 *
 * Trees are authored in Blender (scripts/blender/grainfields_assets.py, loaded by
 * grainfields-assets.js): within `tier.forest.near` metres of the eye every tree is its bark mesh
 * (instanced per specimen) and its sprays of needles and leaves (one instance each, in a handful of
 * shared draws); farther out the belts are sprites from the impostor sheet. The sites are the
 * plan's (treeSites): the belts along the plots and the few lone trees in the fields.
 *
 * From the low eye only what stands over the barley's crest can show, so sprays the crest hides
 * are never drawn, and the far ones are thinned (a tree a few dozen pixels tall keeps its shape
 * with a third of its sprays, each grown a little).
 *
 * Unlit, lit by the shared light: the deck's gaps throw the sun onto a crown (read once a pixel
 * at the tree's own foot), the crown's baked sky visibility and bent normals give it its dark
 * heart, and with the sun ahead the thin needles and leaves light up like glass. Then the air.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    clamp,
    color,
    dot,
    float,
    fract,
    instancedBufferAttribute,
    mix,
    normalWorld,
    normalize,
    positionLocal,
    positionWorld,
    pow,
    sin,
    smoothstep,
    texture,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { DEG, EYE, clamp01 } from './grainfields-core.js';
import { groundHeight } from './grainfields-plan.js';
import { aerial } from './grainfields-light.js';
import { windCrestAt } from './grainfields-land.js';
import { deckShadow } from './grainfields-tsl.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

/** treeSites' kinds by code, and the authored specimens of each. */
export const TREE_SPECIES = Object.freeze(['larch', 'birch', 'spruce']);
const SPECIMENS = Object.freeze({
    larch: ['larch-grove-a', 'larch-grove-b', 'larch-grove-c'],
    birch: ['birch-grove-a', 'birch-grove-b', 'birch-grove-c'],
    spruce: ['spruce-grove-a', 'spruce-grove-b', 'spruce-grove-c'],
});
const FOLIAGE_SPECIES = Object.freeze({ larch_tuft: 'larch', birch_sprig: 'birch', spruce_frond: 'spruce' });

/**
 * Foliage ramps per species (sRGB), walked by `tone` from a crown's dark heart to its sunlit
 * skin: the larch soft and light at the end of summer, its outer needles going olive toward the
 * autumn's gold; the spruce near black-green; the birch's outer leaves the first to yellow.
 */
const FOLIAGE_RAMPS = Object.freeze({
    larch: [0x14271c, 0x415525, 0xac7421, 0xffca60],
    birch: [0x10260a, 0x264a12, 0x52771f, 0x9fa23a],
    spruce: [0x071c1c, 0x123732, 0x2d5a4a, 0x789475],
});
/**
 * How sprays answer the light and the wind: flutter (amount, floor), the glow's tint, its
 * strength. Lit from behind, the needles and leaves glow warm (the harvest's light through them),
 * not lime.
 */
const FOLIAGE_LOOK = Object.freeze({
    larch: {
        flutter: [0.035, 0.008], glow: [1.45, 1.17, 0.64], through: 0.81, sun: 0.42, ambient: 1.0,
    },
    birch: {
        flutter: [0.07, 0.02], glow: [1.42, 1.38, 0.3], through: 0.72, sun: 0.28, ambient: 0.95,
    },
    spruce: {
        flutter: [0.025, 0.005], glow: [0.93, 1.24, 1.05], through: 0.51, sun: 0.48, ambient: 1.14,
    },
});

function ramp(stops, t) {
    const scaled = t.mul(stops.length - 1);
    let result = color(stops[0]);
    for (let i = 1; i < stops.length; i += 1) {
        result = mix(result, color(stops[i]), smoothstep(i - 1, i, scaled));
    }
    return result;
}

/**
 * Beyond this distance (metres) a tree's bark is its stems alone: a limb is a quarter of a pixel
 * there and stands inside the crown's sprays (its triangles cost more than anything they show).
 */
export const BARK_LIMBS_TO = 320;

/**
 * A specimen's bark without its limbs: a geometry over the same buffers, drawing only the core's
 * indices (the stems; the asset lists them first). Disposing it releases what the specimen's own
 * geometry holds too, as the world's teardown does with both.
 */
function barkStems(asset) {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(asset.bark.index);
    Object.entries(asset.bark.attributes).forEach(([name, buffer]) => geometry.setAttribute(name, buffer));
    geometry.boundingSphere = asset.bark.boundingSphere;
    geometry.setDrawRange(0, asset.barkCoreIndices);
    return geometry;
}

/**
 * A draw's instances in the order they are drawn, nearest the eye first: `distances[i]` is
 * instance i's. The depth test then turns away what stands behind before it is shaded (a belt is
 * many crowns deep, a crown many sprays). The eye stands still, so the order is made once; the
 * picture is the same in any order. Returns the instances' indices.
 */
export function nearestFirst(distances) {
    return Array.from(distances, (_, i) => i).sort((a, b) => distances[a] - distances[b] || a - b);
}

/** `data` (`width` numbers an instance) in `order`. */
const inOrder = (data, width, order) => {
    const out = new Array(data.length);
    order.forEach((from, to) => {
        for (let k = 0; k < width; k += 1) out[to * width + k] = data[from * width + k];
    });
    return out;
};

/**
 * The far trees' sprays. A larch tuft is some ninety triangles and a needle four centimetres wide:
 * from `from` metres on a needle is a quarter of a pixel wide and thinner, and triangles that
 * small are the dearest thing a multisampled frame draws (the shelterbelts' foliage was 0.46 ms
 * of High's scene, 2026-12-09). So a tree that far is drawn from `keep` of each spray's leaves,
 * each as much wider: the spray keeps its outline and how much of the sky it covers.
 *
 * Only where the scene is multisampled (High and up). Below, a needle that thin is seldom a pixel
 * at all, the frame is bound by its draws and not by its triangles, and the far sprays' draws of
 * their own made Minimal and Low slower: those tiers keep one draw a spray, as authored.
 */
export const SPRAY_FAR = Object.freeze({ from: 240, keep: 1 / 3 });

/** A leaf this many times longer than wide is a needle: it is widened, not grown. */
const NEEDLE_ASPECT = 3;

/**
 * A spray from a share of its leaves (grainfields-foliage.glb: `color` holds a vertex's tip weight,
 * its leaf's id, its shade and leaf (1) or wood (0)). A leaf is the triangles that share vertices.
 * Every 1/keep-th leaf stays: a needle 1/keep times as wide about its own axis (base to tip, so the
 * spray's outline stands), a broad leaf grown by the root of that about its middle (so it keeps
 * its shape); either way it covers what the leaves left out did. The twig is left out: it is a
 * twentieth of a pixel thick where this is drawn. Returns a new geometry (position, normal, color).
 * @param {THREE.BufferGeometry} geometry
 * @param {number} [keep] the share of the leaves kept, 0..1
 */
export function coarseSpray(geometry, keep = SPRAY_FAR.keep) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const paint = geometry.getAttribute('color');
    const index = geometry.getIndex();
    const corners = index ? index.array : Array.from({ length: position.count }, (_, i) => i);
    // Leaves: the vertices joined by triangles (wood's triangles join nothing).
    const parent = Array.from({ length: position.count }, (_, i) => i);
    const find = (v) => {
        let root = v;
        while (parent[root] !== root) root = parent[root];
        let at = v;
        while (parent[at] !== root) {
            const next = parent[at];
            parent[at] = root;
            at = next;
        }
        return root;
    };
    const isLeaf = (v) => paint.getW(v) > 0.5;
    const triangles = [];
    for (let i = 0; i + 2 < corners.length; i += 3) {
        const [a, b, c] = [corners[i], corners[i + 1], corners[i + 2]];
        if (!isLeaf(a) || !isLeaf(b) || !isLeaf(c)) continue;
        parent[find(b)] = find(a);
        parent[find(c)] = find(a);
        triangles.push([a, b, c]);
    }
    // In the order the asset lists them, every 1/keep-th leaf.
    const leaves = new Map();
    triangles.forEach((triangle) => {
        const leaf = find(triangle[0]);
        if (!leaves.has(leaf)) leaves.set(leaf, { triangles: [], vertices: new Set() });
        const entry = leaves.get(leaf);
        entry.triangles.push(triangle);
        triangle.forEach((v) => entry.vertices.add(v));
    });
    const share = Math.max(1e-6, Math.min(1, keep));
    const wider = 1 / share;
    const kept = [...leaves.values()].filter((_, j) => Math.floor((j + 1) * share) > Math.floor(j * share));
    const at = new THREE.Vector3();
    const middle = new THREE.Vector3();
    const base = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const axis = new THREE.Vector3();
    const across = new THREE.Vector3();
    const outPosition = [];
    const outNormal = [];
    const outPaint = [];
    const outIndex = [];
    kept.forEach((leaf) => {
        const vertices = [...leaf.vertices];
        middle.set(0, 0, 0);
        let low = Infinity;
        let high = -Infinity;
        vertices.forEach((v) => {
            middle.add(at.fromBufferAttribute(position, v));
            low = Math.min(low, paint.getX(v));
            high = Math.max(high, paint.getX(v));
        });
        middle.divideScalar(vertices.length);
        // The leaf's axis: from its base (the least tip weight) to its tip (the most).
        base.set(0, 0, 0);
        tip.set(0, 0, 0);
        let bases = 0;
        let tips = 0;
        const span = Math.max(1e-6, high - low);
        vertices.forEach((v) => {
            const weight = (paint.getX(v) - low) / span;
            at.fromBufferAttribute(position, v);
            if (weight <= 0.25) {
                base.add(at);
                bases += 1;
            }
            if (weight >= 0.75) {
                tip.add(at);
                tips += 1;
            }
        });
        axis.copy(tip.divideScalar(Math.max(1, tips))).sub(base.divideScalar(Math.max(1, bases)));
        const hasAxis = high - low > 1e-3 && axis.lengthSq() > 1e-12;
        let needle = false;
        if (hasAxis) {
            axis.normalize();
            let along = 0;
            let wide = 0;
            vertices.forEach((v) => {
                at.fromBufferAttribute(position, v).sub(middle);
                const a = at.dot(axis);
                along = Math.max(along, Math.abs(a));
                wide = Math.max(wide, at.addScaledVector(axis, -a).length());
            });
            needle = along > wide * NEEDLE_ASPECT;
        }
        const grow = Math.sqrt(wider);
        const slot = new Map();
        vertices.forEach((v) => {
            at.fromBufferAttribute(position, v).sub(middle);
            if (needle) {
                across.copy(at).addScaledVector(axis, -at.dot(axis));
                at.addScaledVector(across, wider - 1);
            } else at.multiplyScalar(grow);
            at.add(middle);
            slot.set(v, outPosition.length / 3);
            outPosition.push(at.x, at.y, at.z);
            outNormal.push(normal.getX(v), normal.getY(v), normal.getZ(v));
            outPaint.push(paint.getX(v), paint.getY(v), paint.getZ(v), paint.getW(v));
        });
        leaf.triangles.forEach((triangle) => triangle.forEach((v) => outIndex.push(slot.get(v))));
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(outPosition, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(outNormal, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(outPaint, 4));
    out.setIndex(outIndex);
    out.computeBoundingSphere();
    return out;
}

/** The share of a tree's sprays drawn at a distance (metres): all near, a third far out. */
function sprayShare(d) {
    if (d < 320) return 1;
    return d < 650 ? 0.6 : 0.36;
}

/** Deterministic 0..1 hash for choosing which sprays a tree keeps. */
function keepHash(index, salt) {
    const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
    return x - Math.floor(x);
}

/** The bearings (degrees right of the view axis) a frame can show, with a margin. */
const BEARINGS = [-58, 58];
/** The barley's ears over the near field's ground, and how far the crest's horizon is looked for. */
const EAR_TOP = 0.95;
const CREST_REACH = 160;

/**
 * The crest's horizon by bearing (degrees of elevation from the eye, one per degree of bearing):
 * anything below it beyond the crest is behind the barley.
 */
export function crestHorizon() {
    const out = new Float32Array(BEARINGS[1] - BEARINGS[0] + 1);
    for (let k = 0; k < out.length; k++) {
        const b = (BEARINGS[0] + k) * DEG;
        let best = -90;
        for (let d = 3; d <= CREST_REACH; d += 1) {
            const x = EYE.x + Math.sin(b) * d;
            const z = EYE.z - Math.cos(b) * d;
            best = Math.max(best, Math.atan2(groundHeight(x, z) + EAR_TOP - EYE.y, d) / DEG);
        }
        out[k] = best;
    }
    return out;
}

/** Whether a point (with a size) can show over the crest, and inside the frames' bearings. */
function makeVisibilityTest() {
    const horizon = crestHorizon();
    return (x, y, z, size) => {
        const dx = x - EYE.x;
        const dz = z - EYE.z;
        const d = Math.hypot(dx, dz);
        const bearing = Math.atan2(dx, -dz) / DEG;
        if (bearing < BEARINGS[0] || bearing > BEARINGS[1]) return false;
        if (d < CREST_REACH) return true;
        const k = Math.round(bearing - BEARINGS[0]);
        const top = Math.atan2(y + size - EYE.y, d) / DEG;
        return top > horizon[k] - 0.04;
    };
}

/**
 * The wind in a crown: the whole tree leans and rocks on its own phase (more the higher up), a
 * spray or a limb on its own.
 */
function treeSway(u, {
    base, height, sway, phase,
}) {
    const treePhase = fract(base.x.mul(0.37).add(base.z.mul(0.71)));
    const up = clamp(positionLocal.y.sub(base.y).div(height.max(1.0)), 0.0, 1.2);
    const crest = windCrestAt(u, base.xz);
    // The trunk and all its sprays travel together. The short response of
    // individual boughs lags the gust, especially at the top of the crown.
    const beat = u.time.mul(1.34).add(treePhase.mul(17.0)).sub(up.mul(1.25));
    const bend = crest.mul(0.019).add(sin(beat).mul(0.0048)).add(0.002);
    const follow = sin(beat.mul(1.7).add(phase.mul(6.283))).mul(sway).mul(0.004);
    const travel = up.mul(up).mul(height).mul(u.windStrength);
    const lean = bend.add(follow).mul(travel);
    return vec3(u.windDir.x.mul(lean), follow.mul(travel).mul(-0.45), u.windDir.y.mul(lean));
}

/** The light a crown or a trunk gets: the sun through the deck's gaps at its foot, and the sky. */
function treeSun(u, t, base, height) {
    return deckShadow(u, t.noise, base.add(vec3(0.0, height.mul(0.6), 0.0))).mul(u.sunUp);
}

function barkMaterial(u, t, species, treeAttribute) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = `GrainfieldsBark-${species}`;
    const tree = instancedBufferAttribute(treeAttribute); // foot xyz, height
    const paint = attribute('color', 'vec4'); // sway, limb phase, occlusion, species mask
    material.positionNode = positionLocal.add(treeSway(u, {
        base: tree.xyz, height: tree.w, sway: paint.r, phase: paint.g,
    }));
    material.colorNode = Fn(() => {
        const P = positionWorld.toVar();
        const st = uv();
        const grain = texture(t.noise, st.mul(vec2(0.11, 0.06)));
        const fine = texture(t.noise, st.mul(vec2(0.37, 0.15)).add(grain.rg.mul(0.03)));
        let albedo;
        if (species === 'birch') {
            // Chalk-white bark banded with dark lenticels; the foot and the twigs dark and rough.
            const paper = mix(color(0xb8b2a2), color(0xf1eee6), grain.r.mul(0.6).add(fine.g.mul(0.4)));
            const dashes = texture(t.noise, st.mul(vec2(0.06, 0.55)).add(vec2(grain.b.mul(0.03), 0.0)));
            const lenticel = smoothstep(0.6, 0.7, dashes.g.mul(0.62).add(dashes.a.mul(0.38)));
            const white = mix(paper, color(0x211c18), lenticel.mul(0.7));
            const rough = mix(color(0x100c0a), color(0x4a3d33), fine.r);
            albedo = mix(white, rough, smoothstep(0.3, 0.8, paint.a.add(fine.b.sub(0.5).mul(0.3))));
        } else if (species === 'larch') {
            // Larch: thick red-brown plates low on the bole, thin flaking bark above.
            const plate = smoothstep(0.4, 0.7, fine.g.mul(0.6).add(grain.b.mul(0.4)));
            const thick = mix(color(0x2a1810), color(0x6e4630), plate);
            const thin = mix(color(0x4a2e1e), color(0x8a5a3c), fine.r);
            albedo = mix(thick, thin, paint.a);
        } else {
            // Spruce: grey-brown scales, pale lichen where the mask says so.
            const scale = smoothstep(0.36, 0.7, fine.g.mul(0.6).add(grain.b.mul(0.4)));
            const scaled = mix(color(0x1a120d), color(0x5f4a3a), scale).mul(grain.r.mul(0.5).add(0.72));
            const lichen = mix(color(0x55603c), color(0x98a07c), fine.a);
            albedo = mix(scaled, lichen, smoothstep(0.2, 0.75, paint.a.mul(fine.g.mul(0.8).add(0.6))));
        }
        const N = normalize(normalWorld);
        const V = normalize(P.sub(u.eye));
        const sunlit = treeSun(u, t, tree.xyz, tree.w);
        const facing = clamp(dot(N, u.sunDir), 0.0, 1.0);
        // The sun behind a trunk wraps a thin rim of light round its silhouette.
        const rim = pow(float(1.0).sub(clamp(dot(N, V.negate()), 0.0, 1.0)), 3.0).mul(clamp(dot(V, u.sunDir).mul(0.6).add(0.4), 0.0, 1.0));
        const occlusion = paint.b.mul(0.85).add(0.15);
        const sky = u.fill.mul(N.y.mul(0.35).add(0.65)).add(u.bounce.mul(float(1.0).sub(N.y).mul(0.3)));
        const lit = albedo.mul(u.sun).mul(facing.mul(0.6).add(rim.mul(0.5))).mul(sunlit)
            .add(albedo.mul(sky).mul(occlusion).mul(1.1));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    return material;
}

function foliageMaterial(u, t, kind, buffers) {
    const species = FOLIAGE_SPECIES[kind] || 'larch';
    const look = FOLIAGE_LOOK[species];
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    material.name = `GrainfieldsFoliage-${kind}`;
    const crown = instancedBufferAttribute(buffers.crown); // sky, sway, phase, hue
    const bent = instancedBufferAttribute(buffers.bent); // bent normal xyz, tree tone
    const tree = instancedBufferAttribute(buffers.tree); // foot xyz, height
    const paint = attribute('color', 'vec4'); // tip weight, leaf id, shade, leaf (1) or wood (0)
    const force = u.windStrength.add(0.25);
    const flutter = sin(u.time.mul(paint.g.mul(3.0).add(5.0)).add(paint.g.mul(41.0)).add(crown.z.mul(13.0)))
        .mul(paint.r).mul(paint.a).mul(force.mul(look.flutter[0]).add(look.flutter[1]));
    material.positionNode = positionLocal
        .add(treeSway(u, {
            base: tree.xyz, height: tree.w, sway: crown.y, phase: crown.z,
        }))
        .add(vec3(u.windDir.x.mul(0.5), 0.7, u.windDir.y.mul(0.5)).mul(flutter));
    material.colorNode = Fn(() => {
        const P = positionWorld.toVar();
        const V = normalize(P.sub(u.eye)).toVar();
        const blade = normalize(normalWorld);
        const normal = normalize(mix(blade, bent.xyz, 0.65));
        // Each tree sits somewhere on its species' ramp; spray by spray it varies, and the open
        // side of the crown is lighter.
        // Autumn reaches the exposed tips first. Lower tiers hold their olive
        // needles and the sheltered inner whorls stay cool through the low sun.
        const height = clamp(P.y.sub(tree.y).div(tree.w.max(1.0)), 0.0, 1.0).toVar();
        const outer = smoothstep(0.29, 0.95, crown.x).toVar();
        const sprayTone = crown.w.sub(0.5).mul(0.19).add(paint.g.sub(0.5).mul(0.13));
        const lightness = height.mul(0.21).add(outer.mul(0.21));
        const tone = clamp(bent.w.mul(0.53).add(sprayTone).add(lightness), 0.0, 1.0);
        const leaf = ramp(FOLIAGE_RAMPS[species], tone);
        const albedo = mix(color(0x1a120d), leaf, paint.a).mul(paint.b);
        // Transmitted sunlight takes the pigment of the needles or leaves.
        const glowing = pow(leaf, vec3(0.62)).mul(vec3(...look.glow));
        const sunlit = treeSun(u, t, tree.xyz, tree.w);
        const facing = dot(blade, u.sunDir);
        const wrap = clamp(dot(normal, u.sunDir).mul(0.6).add(0.4), 0.0, 1.0);
        const front = albedo.mul(wrap).mul(clamp(facing.abs().mul(2.2).add(0.45), 0.0, 1.0));
        // Only the outer sprays receive the full rim of transmitted sunlight.
        const ahead = clamp(dot(V, u.sunDir), 0.0, 1.0);
        const a2 = ahead.mul(ahead);
        const through = a2.mul(a2);
        const back = glowing.mul(paint.a).mul(paint.r.mul(0.6).add(0.4))
            .mul(through.mul(look.through).add(clamp(facing.negate(), 0.0, 1.0).mul(0.3)))
            .mul(outer.mul(0.82).add(0.18));
        const occlusion = crown.x.mul(0.8).add(0.2);
        // The outward, sky-facing tips catch a cooler highlight over the warm shaded boughs.
        const tipSky = crown.x.mul(paint.r).mul(clamp(normal.y.mul(0.55).add(0.45), 0.0, 1.0));
        const sky = u.fill.mul(normal.y.mul(0.35).add(0.65))
            .mul(vec3(1.0).add(vec3(0.06, 0.17, 0.3).mul(tipSky)))
            .add(u.bounce.mul(float(1.0).sub(normal.y).mul(0.3)));
        // Bent normals give the profile a sunward seam, with cool skylight
        // in the gaps. Keep the evergreen's lit tips blue-green even at dusk.
        const edge = clamp(dot(bent.xyz, u.sunDir).mul(0.56).add(0.53), 0.0, 1.0);
        const glaze = species === 'spruce' ? vec3(0.26, 0.69, 0.78) : vec3(1.0, 0.87, 0.62);
        const rim = u.glow.mul(glaze).mul(edge.mul(0.31).add(0.11))
            .add(vec3(0.18, 0.25, 0.46).mul(u.moon.w));
        const lit = front.mul(occlusion).add(back).mul(u.sun).mul(sunlit)
            .mul(look.sun)
            .add(albedo.mul(sky).mul(occlusion).mul(look.ambient).mul(1.64))
            .add(glowing.mul(rim).mul(tipSky).mul(paint.a));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    return material;
}

/** The far belts' sprites: one card per tree, turned to the eye, shaded from the sheet's data. */
function spriteMaterial(u, t, impostors, tile, look, coverage) {
    const material = new THREE.MeshBasicNodeMaterial({ fog: false });
    material.name = 'GrainfieldsFarBelts';
    const st = uv();
    const atlasUv = vec2(tile.x.add(st.x.mul(tile.y)), st.y);
    const data = texture(impostors.texture, atlasUv); // shade, leaf mask, hue seed, coverage
    const sway = sin(u.time.mul(0.6).add(look.x.mul(6.283))).mul(st.y.mul(st.y)).mul(look.y).mul(0.009)
        .mul(u.windStrength.add(0.3));
    material.positionNode = positionLocal.add(vec3(u.windDir.x.mul(sway), 0.0, u.windDir.y.mul(sway)));
    if (coverage) {
        material.alphaTest = 0.5;
        material.alphaToCoverage = true;
    } else {
        material.maskNode = data.a.greaterThan(0.5);
    }
    material.colorNode = Fn(() => {
        const P = positionWorld.toVar();
        const V = normalize(P.sub(u.eye));
        // tile.w is the species: 0 larch, 0.5 birch, 1 spruce.
        const tone = clamp(tile.z.mul(0.62).add(data.b.sub(0.5).mul(0.3)).add(data.r.mul(0.3)), 0.0, 1.0);
        const larchLeaf = ramp(FOLIAGE_RAMPS.larch, tone);
        const birchLeaf = ramp(FOLIAGE_RAMPS.birch, tone);
        const spruceLeaf = ramp(FOLIAGE_RAMPS.spruce, tone);
        const leaf = mix(mix(larchLeaf, birchLeaf, smoothstep(0.25, 0.3, tile.w)), spruceLeaf, smoothstep(0.7, 0.75, tile.w));
        const isBirch = smoothstep(0.25, 0.3, tile.w).mul(float(1.0).sub(smoothstep(0.7, 0.75, tile.w)));
        const bark = mix(color(0x2a1a12), color(0xcfc9ba), isBirch);
        const albedo = mix(bark, leaf, data.g).mul(data.r.mul(0.85).add(0.15));
        const tint = mix(vec3(1.48, 1.3, 0.46), vec3(...FOLIAGE_LOOK.spruce.glow), smoothstep(0.7, 0.75, tile.w));
        const glowing = pow(leaf, vec3(0.62)).mul(tint).mul(data.g).mul(data.r);
        const ahead = clamp(dot(V, u.sunDir), 0.0, 1.0);
        const a2 = ahead.mul(ahead);
        const sunlit = deckShadow(u, t.noise, P).mul(u.sunUp);
        const lit = albedo.mul(0.16).add(glowing.mul(a2.mul(a2).mul(0.7).add(0.06))).mul(u.sun).mul(sunlit)
            .add(albedo.mul(u.fill.mul(0.85).add(u.bounce.mul(0.2))).mul(1.5));
        return vec4(aerial(u, P, lit), coverage ? data.a : 1.0);
    })();
    return material;
}

/** How long one slice of the shelterbelts' build runs before it yields to the page (ms). */
const FOREST_SLICE_MS = 8;

/**
 * The shelterbelts. `sites` from grainfields-plan treeSites (x, ground y, z, height, kind, seed,
 * width, lean); `assets` from loadGrainfieldsAssets; `tier.forest` = { near, sprays, sprites }.
 * As steps: yields between sites, trees and sections once `clock` is due (the whole belt was one
 * ~27 ms piece of a first visit's build, 2026-10-31); returns the part.
 */
export function* createForestSteps(u, t, assets, sites, tier, options = {}, clock = stepClock(FOREST_SLICE_MS)) {
    const { coverage = false } = options;
    const owned = [];
    const borrowed = [];
    const own = (resource) => {
        owned.push(resource);
        return resource;
    };
    const stats = {
        trees: 0, sprites: 0, sprays: 0, culled: 0, foliageTriangles: 0, barkTriangles: 0,
    };
    const meshes = [];
    const { near, sprays, sprites } = tier.forest;
    const visible = makeVisibilityTest();
    const placements = [];
    const far = [];
    for (let i = 0; i < sites.length; i += 8) {
        if (clock.due()) {
            yield 'forest';
            clock.restart();
        }
        const species = TREE_SPECIES[sites[i + 4]] || 'larch';
        const seed = sites[i + 5];
        const x = sites[i];
        const z = sites[i + 2];
        const d = Math.hypot(x - EYE.x, z - EYE.z);
        const age = Math.sin(x * 0.035 + z * 0.05) * 0.28 + (seed - 0.5) * 0.36;
        const entry = {
            x,
            y: groundHeight(x, z) - 0.15,
            z,
            height: sites[i + 3],
            species,
            seed,
            d,
            yaw: seed * Math.PI * 14,
            lean: sites[i + 7],
            tone: clamp01(species === 'spruce' ? 0.52 + age * 0.32 : 0.5 + age),
        };
        // A tree the crest hides from crown to foot is not drawn at all.
        if (!visible(x, entry.y, z, entry.height)) continue;
        if (d < near) {
            const list = SPECIMENS[species];
            const name = list[Math.floor(seed * list.length) % list.length];
            const asset = assets.trees[name];
            if (asset) placements.push({ ...entry, name, scale: entry.height / asset.height });
        } else far.push(entry);
    }
    stats.trees = placements.length;

    // ── Bark, per specimen: the whole tree near, the stems alone beyond BARK_LIMBS_TO ──
    const byAsset = new Map();
    placements.forEach((tree) => {
        const stemsOnly = tree.d > BARK_LIMBS_TO && assets.trees[tree.name].barkCoreIndices > 0;
        const key = stemsOnly ? `${tree.name}|stems` : tree.name;
        if (!byAsset.has(key)) byAsset.set(key, []);
        byAsset.get(key).push(tree);
    });
    const dummy = new THREE.Object3D();
    byAsset.forEach((unordered, key) => {
        const trees = nearestFirst(unordered.map((tree) => tree.d)).map((i) => unordered[i]);
        const [name, stemsOnly] = key.split('|');
        const asset = assets.trees[name];
        const data = new Float32Array(trees.length * 4);
        const treeAttribute = new THREE.InstancedBufferAttribute(data, 4);
        const material = own(barkMaterial(u, t, asset.species, treeAttribute));
        // The stems alone: a view of the specimen's own buffers, drawing the core's indices only.
        const bark = stemsOnly ? own(barkStems(asset)) : asset.bark;
        const mesh = new THREE.InstancedMesh(bark, material, trees.length);
        mesh.name = `GrainfieldsBark ${key}`;
        trees.forEach((tree, index) => {
            dummy.position.set(tree.x, tree.y, tree.z);
            dummy.rotation.set(0, tree.yaw, tree.lean, 'ZYX');
            dummy.scale.setScalar(tree.scale);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
            data.set([tree.x, tree.y, tree.z, asset.height * tree.scale], index * 4);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 3;
        meshes.push(mesh);
        if (stemsOnly) {
            stats.barkTriangles += (asset.barkCoreIndices / 3) * trees.length;
            return;
        }
        // Far trees show no limbs worth their triangles: the stems alone.
        const allFar = trees.every((tree) => tree.d > near * 0.5);
        const drawn = allFar && asset.barkCoreIndices > 0 ? asset.barkCoreIndices : asset.bark.index.count;
        asset.bark.setDrawRange(0, drawn === asset.bark.index.count ? Infinity : drawn);
        borrowed.push(asset.bark);
        stats.barkTriangles += (drawn / 3) * trees.length;
    });
    if (clock.due()) {
        yield 'forest';
        clock.restart();
    }

    // ── Sprays, per kind and variant ──
    const buckets = new Map();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const casters = [];
    const bentNormal = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const matrix = new THREE.Matrix4();
    const { variants } = assets.foliage;
    for (let treeIndex = 0; treeIndex < placements.length; treeIndex++) {
        if (clock.due()) {
            yield 'forest';
            clock.restart();
        }
        const tree = placements[treeIndex];
        const asset = assets.trees[tree.name];
        const { sites: crownSites } = asset;
        // The spruce by the track has no neighbours to fill holes when
        // thinning for small screens. Preserve its profile on every tier.
        const nearField = tree.d < 180;
        const isolated = tree.species === 'spruce' && nearField;
        const keep = Math.min(1, isolated ? Math.max(0.72, sprays) : sprays * sprayShare(tree.d));
        const grow = (1 / keep) ** 0.36;
        dummy.rotation.set(0, tree.yaw, tree.lean, 'ZYX');
        const orientation = dummy.quaternion;
        // A sparse sample of the actual boughs, before quality thinning, for
        // the sun projection over the barley. Far belts shade their own floor.
        const crown = nearField ? [] : null;
        if (crown) {
            casters.push({
                x: tree.x, z: tree.z, height: tree.height, crown,
            });
        }
        for (let i = 0; i < crownSites.count; i += 1) {
            const kept = keepHash(i, treeIndex + 1) <= keep;
            const casts = crown && i % 4 === 0;
            if (!kept && !casts) continue;
            position.fromArray(crownSites.position, i * 3).multiplyScalar(tree.scale).applyQuaternion(orientation);
            position.x += tree.x;
            position.y += tree.y;
            position.z += tree.z;
            const radius = crownSites.scale[i] * tree.scale;
            if (casts) crown.push(position.x, position.y - tree.y, position.z, radius);
            if (!kept) continue;
            const size = radius * grow;
            if (!visible(position.x, position.y, position.z, size * 1.2)) {
                stats.culled += 1;
                continue;
            }
            // (A far tree's sprays are a draw of their own, from the coarser spray.)
            const spray = `${asset.foliage}_${crownSites.variant[i] % variants}`;
            const coarse = coverage && tree.d >= SPRAY_FAR.from;
            const key = coarse ? `${spray}|far` : spray;
            if (!buckets.has(key)) {
                buckets.set(key, {
                    kind: asset.foliage, spray, coarse, matrices: [], crown: [], bent: [], tree: [], distance: [],
                });
            }
            const bucket = buckets.get(key);
            rotation.fromArray(crownSites.rotation, i * 4).premultiply(orientation);
            matrix.compose(position, rotation, scale.setScalar(size));
            bucket.matrices.push(...matrix.elements);
            bucket.crown.push(crownSites.sky[i], crownSites.sway[i], crownSites.phase[i], crownSites.hue[i]);
            bentNormal.fromArray(crownSites.bent, i * 3).applyQuaternion(orientation);
            bucket.bent.push(bentNormal.x, bentNormal.y, bentNormal.z, tree.tone);
            bucket.tree.push(tree.x, tree.y, tree.z, asset.height * tree.scale);
            bucket.distance.push(Math.hypot(position.x - EYE.x, position.z - EYE.z));
        }
    }
    if (clock.due()) {
        yield 'forest';
        clock.restart();
    }
    buckets.forEach((bucket, key) => {
        const authored = assets.foliage.meshes[bucket.spray];
        if (!authored) throw new Error(`[Grainfields] Foliage mesh "${bucket.spray}" is missing from the asset pack.`);
        const geometry = bucket.coarse ? own(coarseSpray(authored)) : authored;
        const count = bucket.matrices.length / 16;
        const order = nearestFirst(bucket.distance);
        const buffers = {
            crown: new THREE.InstancedBufferAttribute(new Float32Array(inOrder(bucket.crown, 4, order)), 4),
            bent: new THREE.InstancedBufferAttribute(new Float32Array(inOrder(bucket.bent, 4, order)), 4),
            tree: new THREE.InstancedBufferAttribute(new Float32Array(inOrder(bucket.tree, 4, order)), 4),
        };
        // Variants of one spray differ only in geometry and instance data, but the instance buffers
        // are baked into the node graph, so each draw owns a material.
        const material = own(foliageMaterial(u, t, bucket.kind, buffers));
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.name = `GrainfieldsFoliage ${key}`;
        mesh.instanceMatrix.array.set(inOrder(bucket.matrices, 16, order));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 3;
        meshes.push(mesh);
        stats.sprays += count;
        stats.foliageTriangles += (geometry.index.count / 3) * count;
    });
    if (clock.due()) {
        yield 'forest';
        clock.restart();
    }

    // ── The far belts: sprites ──
    const { impostors } = assets;
    const cards = sprites && impostors?.texture && impostors.tiles?.length
        ? nearestFirst(far.map((tree) => tree.d)).map((i) => far[i]) : [];
    if (cards.length) {
        const bySpecies = {};
        impostors.tiles.forEach((tile) => {
            (bySpecies[tile.species] ||= []).push(tile);
        });
        const geometry = own(new THREE.PlaneGeometry(1, 1, 1, 2));
        geometry.translate(0, 0.5, 0);
        const tileData = new Float32Array(cards.length * 4);
        const lookData = new Float32Array(cards.length * 4);
        const tile = instancedBufferAttribute(new THREE.InstancedBufferAttribute(tileData, 4)); // u0, du, tone, species
        const look = instancedBufferAttribute(new THREE.InstancedBufferAttribute(lookData, 4)); // phase, height
        const material = own(spriteMaterial(u, t, impostors, tile, look, coverage));
        const mesh = new THREE.InstancedMesh(geometry, material, cards.length);
        mesh.name = 'GrainfieldsFarBelts';
        cards.forEach((card, index) => {
            const list = bySpecies[card.species] || impostors.tiles;
            const pick = list[Math.floor(card.seed * 7.31 * list.length) % list.length];
            const s = card.height / pick.height;
            const width = pick.width * s;
            const height = pick.height * s;
            const flip = card.seed > 0.5;
            const sign = flip ? -1 : 1;
            const face = Math.atan2(EYE.x - card.x, EYE.z - card.z);
            const shift = -pick.trunk * width * sign;
            dummy.position.set(card.x + Math.cos(face) * shift, card.y, card.z - Math.sin(face) * shift);
            dummy.rotation.set(0, face, 0);
            dummy.scale.set(width, height, 1);
            dummy.updateMatrix();
            mesh.setMatrixAt(index, dummy.matrix);
            const u0 = pick.x / impostors.atlasWidth;
            const du = pick.pixels / impostors.atlasWidth;
            tileData.set([flip ? u0 + du : u0, flip ? -du : du, card.tone, TREE_SPECIES.indexOf(card.species) / 2], index * 4);
            lookData.set([card.seed, height, 0, 0], index * 4);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = 3;
        meshes.push(mesh);
        stats.sprites = cards.length;
    }

    return {
        mesh: meshes[0] || null,
        meshes,
        casters,
        stats,
        update() {},
        dispose() {
            meshes.forEach((mesh) => {
                mesh.removeFromParent();
                mesh.dispose?.();
            });
            owned.forEach((resource) => resource.dispose());
            owned.length = 0;
            borrowed.forEach((geometry) => geometry.setDrawRange(0, Infinity));
            borrowed.length = 0;
        },
    };
}

/** createForestSteps at once. */
export function createForest(u, t, assets, sites, tier, options = {}) {
    return drainSteps(createForestSteps(u, t, assets, sites, tier, options));
}
