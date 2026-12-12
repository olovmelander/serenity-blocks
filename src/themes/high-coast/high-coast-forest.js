/**
 * High Coast — the pine forests of the islands, the headland's crown and the far shores.
 *
 * Conifers planted by the baked forest cover: Scots pines (a bare trunk, orange-red toward the
 * top, under a rounded, clumped crown) on the rock, Norway spruces (dark spires) in the sheltered
 * hollows. Near trees are single; farther out a tree stands for a small group, and past the
 * canopy distance the land's own canopy takes over (high-coast-land.js CANOPY). They stand on
 * the land, never in the sea: a tree whose ground the rising sea uncovers was always above it.
 *
 * The nearest of them is half a kilometre from the eye (five to sixty pixels tall), so each is a
 * sprite of a tree authored in Blender (high-coast-tree-assets.js): one quad turned to the eye
 * about the vertical, cut out by the sheet's coverage, its needles and bark coloured here from the
 * sheet's shading data and lit by the hour's sun through the sheet's normals, so every crown has a
 * lit side and a shaded one. Where the sheets could not be read the trees are the simple meshes
 * built here (pineGeometry, spruceGeometry).
 *
 * Lit like the land (sun with the terrain's and the clouds' shadows, sky fill), with light through
 * the crowns' edges when the sun stands behind them, and read through the same air.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    clamp,
    dot,
    float,
    max,
    mix,
    normalWorld,
    normalize,
    positionGeometry,
    positionLocal,
    positionWorld,
    sin,
    smoothstep,
    texture,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    EYE, FIELDS, PLACES, clamp as clampJs, mulberry32,
} from './high-coast-core.js';
import { groundByte, groundHeight, inField } from './high-coast-field.js';
import { CANOPY } from './high-coast-land.js';
import { aerial, cloudShadow } from './high-coast-light.js';
import { shadowAt } from './high-coast-shadow.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

/** How far out single trees stand (metres from the eye) before the land's canopy takes over. */
export const FOREST_REACH = CANOPY.to;

/** How long a slice of the forest's build runs before it yields to the page (ms). */
const FOREST_SLICE_MS = 8;
/** The walk reads the clock every this many tries (a read per try would cost more than a try). */
const SITE_CLOCK_EVERY = 32;

/**
 * Where the trees stand: the baked forest cover, sampled by a seeded walk over the frame's sector
 * (a little wider than the widest lens), thinning with distance (far trees are drawn larger).
 */
export function treeSites(fields, count = 12000, seed = 0x7ee5) {
    return drainSteps(treeSitesSteps(fields, count, seed));
}

/**
 * `treeSites` as steps (the world's build breathes between them): the same walk drawing the same
 * numbers, yielding whenever a slice has run FOREST_SLICE_MS. In one step it held High Coast's
 * first-visit switch frame (26 of the forest's 34 ms, 2026-10-31).
 */
export function* treeSitesSteps(fields, count = 12000, seed = 0x7ee5, clock = stepClock(FOREST_SLICE_MS)) {
    const random = mulberry32(seed);
    const sites = [];
    const half = 52 * (Math.PI / 180);
    let tries = 0;
    while (sites.length < count && tries < count * 60) {
        if (tries % SITE_CLOCK_EVERY === 0 && clock.due()) {
            yield 'tree sites';
            clock.restart();
        }
        tries++;
        // Distance by area: the far sector is huge, so draw distance with a bias toward the eye.
        const d = 60 + (FOREST_REACH - 60) * random() ** 1.35;
        const a = (random() * 2 - 1) * half;
        const x = EYE.x + Math.sin(a) * d;
        const z = EYE.z - Math.cos(a) * d;
        if (!inField(FIELDS.mid, x, z)) continue;
        const forest = groundByte(fields, 'flow', x, z);
        if (forest < 0.12 || random() > forest * 1.15) continue;
        const y = groundHeight(fields, x, z, d < 1500);
        if (y < 2.5) continue;
        const hm = Math.hypot(x - PLACES.hamlet.x, z - PLACES.hamlet.z);
        if (hm < PLACES.hamlet.radius * 0.7) continue;
        // Level enough to stand on (a tree on a cliff face would hang in the air).
        const e = 2.5;
        const slope = Math.max(
            Math.abs(groundHeight(fields, x + e, z) - groundHeight(fields, x - e, z)),
            Math.abs(groundHeight(fields, x, z + e) - groundHeight(fields, x, z - e)),
        ) / (2 * e);
        if (slope > 0.95) continue;
        const group = clampJs(d / 900, 1, 3.2);
        // Pines hold the rock; spruces gather where the forest is thick.
        const spruce = random() < 0.18 + 0.22 * forest ? 1 : 0;
        sites.push({
            x,
            y,
            z,
            kind: spruce ? 1 : 0,
            height: (spruce ? 13 + random() * 9 : 10 + random() * 11) * (0.85 + 0.15 * group),
            width: (spruce ? 7 + random() * 2.5 : 8 + random() * 4) * group,
            seed: random(),
            lean: (random() - 0.5) * 0.08,
            d,
        });
    }
    return sites;
}

/** Merge geometries (non-indexed) and tag each vertex with a part id. */
function merge(parts) {
    let count = 0;
    const flat = parts.map(([geo, id]) => {
        const g = geo.index ? geo.toNonIndexed() : geo;
        count += g.attributes.position.count;
        return [g, id, geo];
    });
    const pos = new Float32Array(count * 3);
    const nrm = new Float32Array(count * 3);
    const part = new Float32Array(count);
    let o = 0;
    for (const [g, id, src] of flat) {
        pos.set(g.attributes.position.array, o * 3);
        nrm.set(g.attributes.normal.array, o * 3);
        part.fill(id, o, o + g.attributes.position.count);
        o += g.attributes.position.count;
        if (g !== src) g.dispose();
        src.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    out.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    return out;
}

/** A deterministic random for geometry builds. */
const geoRandom = (seed) => mulberry32(seed);

/**
 * A Scots pine (unit height): a trunk most of the way up, a crown of flattened clumps from about
 * half its height, wider on one side (a pine on the coast leans its crown to the light). `clumps`
 * and `detail` set the cost (near: 7 clumps, far: 3).
 */
export function pineGeometry({ clumps = 7, detail = 0, seed = 0x91e } = {}) {
    const r = geoRandom(seed);
    const trunk = new THREE.CylinderGeometry(0.011, 0.024, 0.82, clumps > 4 ? 5 : 3);
    trunk.translate(0, 0.41, 0);
    const parts = [[trunk, 0]];
    for (let k = 0; k < clumps; k++) {
        const top = k === 0;
        const y = top ? 0.9 : 0.56 + 0.34 * r();
        const reach = top ? 0 : 0.08 + 0.16 * r() * (1.2 - (y - 0.56));
        const a = r() * Math.PI * 2;
        const rad = top ? 0.17 : 0.1 + 0.1 * r();
        const blob = new THREE.IcosahedronGeometry(1, detail);
        blob.scale(rad * (1.3 + 0.4 * r()), rad * (0.42 + 0.2 * r()), rad * (1.1 + 0.4 * r()));
        blob.rotateY(a);
        blob.translate(Math.cos(a) * reach + 0.03, y, Math.sin(a) * reach);
        parts.push([blob, 1]);
    }
    return merge(parts);
}

/** A Norway spruce (unit height): a narrow cone of drooping tiers on a short trunk. */
export function spruceGeometry({ tiers = 5, segments = 7 } = {}) {
    const pts = [];
    for (let k = 0; k <= tiers * 2; k++) {
        const s = k / (tiers * 2);
        // A saw-tooth profile: each tier flares out at its foot.
        const tooth = k % 2 === 0 ? 1 : 0.62;
        const rr = (1 - s) ** 1.05 * 0.24 * tooth + 0.004;
        pts.push(new THREE.Vector2(rr, 0.08 + s * 0.92));
    }
    pts.reverse();
    const crown = new THREE.LatheGeometry(pts, segments);
    crown.deleteAttribute('uv');
    crown.computeVertexNormals();
    const trunk = new THREE.CylinderGeometry(0.012, 0.02, 0.12, 4);
    trunk.translate(0, 0.06, 0);
    return merge([[trunk, 0], [crown, 1]]);
}

/** The shared conifer material: kind 0 pine, 1 spruce (by the instance attribute). */
export function conferMaterial(u, t, { instanced = true } = {}) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'HighCoastConifer';
    material.fog = false;
    const part = attribute('aPart', 'float');
    const tree = instanced ? attribute('aTree', 'vec4') : vec4(0, 0.5, 18, 0);
    // A breath of wind in the crowns (a constant rate; amplitude grows up the tree).
    material.positionNode = Fn(() => {
        const h = positionGeometry.y;
        const sway = sin(u.time.mul(0.75).add(tree.y.mul(37.0))).mul(0.012).mul(h.mul(h));
        return positionLocal.add(vec3(sway, 0.0, sway.mul(0.5)));
    })();
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const kind = tree.x;
        const n = normalize(normalWorld);
        // Needles: clumps of darker and sunlit green on the crown's own surface.
        const clump = texture(t.noise, vec2(P.x.add(P.y.mul(0.8)), P.z.sub(P.y.mul(0.6))).mul(0.42)).a;
        const pineGreen = mix(vec3(0.03, 0.055, 0.025), vec3(0.075, 0.11, 0.04), clump);
        const spruceGreen = mix(vec3(0.016, 0.034, 0.02), vec3(0.04, 0.07, 0.035), clump);
        const needles = mix(pineGreen, spruceGreen, kind).mul(tree.y.mul(0.35).add(0.82));
        // Bark: a Scots pine's trunk is grey-brown below and glows orange-red higher up.
        const up = clamp(positionGeometry.y.div(0.75), 0.0, 1.0);
        const bark = mix(vec3(0.07, 0.05, 0.04), mix(vec3(0.07, 0.05, 0.04), vec3(0.42, 0.15, 0.06), smoothstep(0.35, 0.8, up)), float(1.0).sub(kind));
        const albedo = mix(bark, needles, part);
        const L = u.sunDir;
        const wrap = clamp(dot(n, L).add(0.45).div(1.45), 0.0, 1.0);
        const shadow = shadowAt(t.shadow, P.xz);
        const clouds = cloudShadow(u, t.noise, P);
        const view = normalize(P.sub(u.eye));
        // Light through the needles at the crown's edge when the sun stands behind it.
        const rim = float(1.0).sub(clamp(dot(n, view.negate()), 0.0, 1.0));
        const through = clamp(dot(view, L), 0.0, 1.0).pow(6.0).mul(rim.mul(rim)).mul(1.4)
            .mul(part);
        const direct = u.sun.mul(wrap.mul(0.8).add(through)).mul(shadow).mul(clouds).mul(u.sunUp);
        const sky = u.fill.mul(n.y.mul(0.35).add(0.65)).mul(0.85);
        const lit = albedo.mul(direct.add(sky).add(u.bounce.mul(0.35)));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    return material;
}

// ── The forest as sprites ─────────────────────────────────────────────────────────

/**
 * The sprites: from this many trees to a site on (a far site stands for a small group, treeSites)
 * a group's sprite is drawn; how far a group's sprite may be stretched from its own shape to its
 * site's width; how deep a sprite's foot is sunk in the forest floor (metres).
 */
export const FOREST_SPRITES = Object.freeze({ group: 1.45, stretch: Object.freeze([0.85, 1.35]), sink: 0.4 });

/** The sheets' tiles by what they show: single pines, single spruces, and the groups by name. */
export function spriteTiles(layout) {
    const { atlasWidth, tiles } = layout;
    const of = (tile) => ({
        asset: tile.asset,
        u0: tile.x / atlasWidth,
        span: tile.pixels / atlasWidth,
        width: tile.width,
        height: tile.height,
        trunk: tile.trunk || 0,
        // 0 a pine, 1 a spruce, between them a mixed group.
        kind: { pine: 0, spruce: 1 }[tile.species] ?? 0.5,
    });
    const single = (species) => tiles.filter((tile) => tile.trees === 1 && tile.species === species).map(of);
    const named = (asset) => tiles.filter((tile) => tile.asset === asset).map(of);
    const out = {
        pines: single('pine'),
        spruces: single('spruce'),
        pineGroups: [...named('group-pines'), ...named('group-pines'), ...named('group-mixed')],
        spruceGroups: [...named('group-spruces'), ...named('group-mixed')],
    };
    if (!out.pines.length || !out.spruces.length) throw new Error('[High Coast] The tree sprites lack a pine or a spruce.');
    // A sheet without groups draws its far sites as single trees.
    if (!out.pineGroups.length) out.pineGroups = out.pines;
    if (!out.spruceGroups.length) out.spruceGroups = out.spruces;
    return out;
}

/** The sprite a site is drawn with: its tile, its size in metres, whether it is mirrored. */
export function siteSprite(site, tiles) {
    const group = clampJs(site.d / 900, 1, 3.2);
    const grouped = group >= FOREST_SPRITES.group;
    let list = site.kind ? tiles.spruces : tiles.pines;
    if (grouped) list = site.kind ? tiles.spruceGroups : tiles.pineGroups;
    // The site's seed, read three ways: which tile, mirrored or not, and (in the shader) its tone.
    const pick = (site.seed * 977.13) % 1;
    const tile = list[Math.min(list.length - 1, Math.floor(pick * list.length))];
    const height = grouped ? site.height * 1.05 : site.height;
    const own = tile.width * (height / tile.height);
    const width = grouped ? own * clampJs(site.width / own, ...FOREST_SPRITES.stretch) : own;
    return {
        tile, width, height, flip: (site.seed * 7.31) % 1 < 0.5 ? -1 : 1,
    };
}

/** The sprites' material: `coverage` when the scene pass is multisampled (alpha to coverage). */
export function spriteMaterial(u, t, sprites, { coverage = false } = {}) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'HighCoastForestSprites';
    material.fog = false;
    material.side = THREE.DoubleSide;
    const tree = attribute('aTree', 'vec4'); // foot xyz, height
    const tile = attribute('aTile', 'vec4'); // u0, u span, width, the trunk's place (tile widths from the middle)
    const look = attribute('aLook', 'vec4'); // mirrored (-1) or not (1), pine 0 … spruce 1, seed, lean
    // The sprite's frame: it turns to the eye about the vertical.
    const frame = () => {
        const toEye = u.eye.xz.sub(tree.xz);
        const flat = normalize(vec3(toEye.x, 0.0, toEye.y).add(vec3(0.0, 0.0, 1e-4)));
        return { flat, right: vec3(flat.z, 0.0, flat.x.negate()) };
    };
    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const { right } = frame();
        // A breath of wind in the crown, and the lean the tree grew with.
        const sway = sin(u.time.mul(0.75).add(look.z.mul(37.0))).mul(0.012).mul(u.motion).mul(u.breeze.add(u.gale))
            .add(look.w)
            .mul(p.y.mul(p.y))
            .mul(tree.w);
        const across = p.x.sub(tile.w).mul(tile.z).add(sway);
        return tree.xyz.add(right.mul(across)).add(vec3(0.0, p.y.mul(tree.w).sub(FOREST_SPRITES.sink), 0.0));
    })();
    const at = () => {
        const st = uv();
        return vec2(tile.x.add(st.x.sub(0.5).mul(look.x).add(0.5).mul(tile.y)), st.y);
    };
    if (coverage) {
        material.alphaTest = 0.5;
        material.alphaToCoverage = true;
    } else {
        material.maskNode = texture(sprites.data, at()).a.greaterThan(0.5);
    }
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const st = at().toVar();
        const data = texture(sprites.data, st).toVar(); // shade, needles (1) or wood (0), hue or bark, coverage
        const bump = texture(sprites.normal, st).xyz.mul(2.0).sub(1.0).toVar();
        const { flat, right } = frame();
        const n = normalize(right.mul(bump.x.mul(look.x)).add(vec3(0.0, bump.y, 0.0)).add(flat.mul(bump.z))).toVar();
        const shade = data.r;
        const leaf = data.g;
        const kind = look.y;
        // Needles: tree by tree and spray by spray between a dark and a sunlit green, the pine's
        // warmer and lighter than the spruce's.
        const tone = clamp(shade.mul(0.8).add(data.b.sub(0.5).mul(0.3)).add(look.z.sub(0.5).mul(0.3)), 0.0, 1.0);
        const pineGreen = mix(vec3(0.022, 0.042, 0.024), vec3(0.101, 0.165, 0.059), tone);
        const spruceGreen = mix(vec3(0.012, 0.028, 0.018), vec3(0.046, 0.095, 0.06), tone);
        const needles = mix(pineGreen, spruceGreen, kind);
        // Bark: a Scots pine's trunk is grey-brown below and glows orange-red higher up; a
        // spruce's is grey, lichened where the mask says.
        const pineBark = mix(vec3(0.075, 0.055, 0.045), vec3(0.42, 0.165, 0.065), data.b);
        const spruceBark = mix(vec3(0.06, 0.047, 0.04), vec3(0.15, 0.16, 0.13), data.b);
        const bark = mix(pineBark, spruceBark, kind).mul(shade.mul(1.3).add(0.35));
        const albedo = mix(bark, needles, leaf);
        const L = u.sunDir;
        const wrap = clamp(dot(n, L).mul(0.72).add(0.28), 0.0, 1.0);
        const shadow = shadowAt(t.shadow, P.xz);
        const clouds = cloudShadow(u, t.noise, P);
        const view = normalize(P.sub(u.eye));
        // Light through the needles at the crown's edge when the sun stands behind it.
        const rim = float(1.0).sub(clamp(bump.z, 0.0, 1.0));
        const through = clamp(dot(view, L), 0.0, 1.0).pow(6.0).mul(rim.mul(rim)).mul(1.4)
            .mul(leaf);
        const direct = u.sun.mul(wrap.mul(shade.mul(0.45).add(0.55)).add(through)).mul(shadow).mul(clouds).mul(u.sunUp);
        const sky = u.fill.mul(n.y.mul(0.35).add(0.65)).mul(shade.mul(0.74).add(0.41)).mul(1.12);
        const tip = smoothstep(0.45, 0.96, uv().y).mul(shade).mul(leaf);
        const lit = albedo.mul(direct.add(sky).add(u.bounce.mul(0.38)))
            .add(u.sun.mul(u.sunUp).mul(tip).mul(clouds).mul(vec3(0.025, 0.034, 0.009)));
        // Under alpha-to-coverage the sheet's coverage is the tree's coverage of the pixel.
        return vec4(aerial(u, P, lit), coverage ? data.a.mul(1.25).min(1.0) : 1.0);
    })();
    return material;
}

/** The forest as one draw of sprites: `sites` from treeSites, `sprites` the sheets and their layout. */
function spriteForest(u, t, sites, sprites, { coverage = false } = {}) {
    const tiles = spriteTiles(sprites);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.translate(0, 0.5, 0);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.attributes.position);
    geometry.setAttribute('uv', plane.attributes.uv);
    const count = Math.max(1, sites.length);
    const treeData = new Float32Array(count * 4);
    const tileData = new Float32Array(count * 4);
    const lookData = new Float32Array(count * 4);
    sites.forEach((s, i) => {
        const {
            tile, width, height, flip,
        } = siteSprite(s, tiles);
        treeData.set([s.x, s.y, s.z, height], i * 4);
        tileData.set([tile.u0, tile.span, width, tile.trunk * flip], i * 4);
        lookData.set([flip, tile.kind, s.seed, s.lean], i * 4);
    });
    geometry.setAttribute('aTree', new THREE.InstancedBufferAttribute(treeData, 4));
    geometry.setAttribute('aTile', new THREE.InstancedBufferAttribute(tileData, 4));
    geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(lookData, 4));
    geometry.instanceCount = sites.length;
    const material = spriteMaterial(u, t, sprites, { coverage });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'HighCoastForestSprites';
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    return {
        mesh,
        dispose() {
            geometry.dispose();
            plane.dispose();
            material.dispose();
        },
    };
}

/** Trees nearer than this get the detailed geometry; farther ones the cheap one. */
export const FOREST_LOD = 650;

export function createForest(u, t, tier, fields, options = {}) {
    return drainSteps(createForestSteps(u, t, tier, fields, undefined, options));
}

/**
 * `createForest` as steps (the world's build breathes between them): the planting in slices
 * (treeSitesSteps), then the trees: one draw of sprites where the sheets were read (`sprites`,
 * the scene pass multisampled or not by `coverage`), else the four pools of built meshes, a yield
 * between them once a slice has run. The same trees in the same order. In one step the forest
 * held the first-visit switch frame 38 ms.
 */
export function* createForestSteps(u, t, tier, fields, clock = stepClock(FOREST_SLICE_MS), { sprites = null, coverage = false } = {}) {
    const sites = yield* treeSitesSteps(fields, tier.trees, undefined, clock);
    // The pools' geometries in a step of their own (a few ms after a slice of the walk was one too many).
    yield 'tree sites';
    clock.restart();
    if (sprites?.data && sprites.normal) {
        const forest = spriteForest(u, t, sites, sprites, { coverage });
        return {
            mesh: forest.mesh,
            meshes: [forest.mesh],
            sites,
            sprites: true,
            update() {},
            dispose() {
                forest.dispose();
            },
        };
    }
    const material = conferMaterial(u, t);
    const meshes = [];
    const geometries = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const near = (s) => s.d < FOREST_LOD;
    const groups = [
        [sites.filter((s) => s.kind === 0 && near(s)), pineGeometry({ clumps: 7, detail: 0 }), 'HighCoastPinesNear'],
        [sites.filter((s) => s.kind === 0 && !near(s)), pineGeometry({ clumps: 3, detail: 0, seed: 0x3f1 }), 'HighCoastPinesFar'],
        [sites.filter((s) => s.kind === 1 && near(s)), spruceGeometry({ tiers: 5, segments: 7 }), 'HighCoastSprucesNear'],
        [sites.filter((s) => s.kind === 1 && !near(s)), spruceGeometry({ tiers: 3, segments: 5 }), 'HighCoastSprucesFar'],
    ];
    for (const [list, geometry, name] of groups) {
        if (clock.due()) {
            yield 'forest pool';
            clock.restart();
        }
        const data = new Float32Array(Math.max(1, list.length) * 4);
        list.forEach((s, i) => data.set([s.kind, s.seed, s.height, s.d], i * 4));
        geometry.setAttribute('aTree', new THREE.InstancedBufferAttribute(data, 4));
        const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
        mesh.name = name;
        list.forEach((s, i) => {
            e.set(s.lean, s.seed * 6.283, s.lean * 0.6);
            q.setFromEuler(e);
            sc.set(s.width, s.height, s.width * (0.85 + 0.3 * s.seed));
            pos.set(s.x, s.y - 0.4, s.z);
            m.compose(pos, q, sc);
            mesh.setMatrixAt(i, m);
        });
        // A pool may be empty on a small tier: one collapsed instance keeps the draw (and its pipeline).
        if (!list.length) {
            m.makeScale(0, 0, 0);
            mesh.setMatrixAt(0, m);
        }
        mesh.count = Math.max(1, list.length);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        meshes.push(mesh);
        geometries.push(geometry);
    }
    return {
        mesh: meshes[0],
        meshes,
        sites,
        update() {},
        dispose() {
            for (const g of geometries) g.dispose();
            material.dispose();
            for (const mesh of meshes) mesh.dispose?.();
        },
    };
}

export { max };
