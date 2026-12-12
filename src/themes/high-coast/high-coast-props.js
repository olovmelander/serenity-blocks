/**
 * High Coast — the things near the eye: the old pine, the trail sign, boulders and heath.
 *
 *  - The old Scots pine on the knoll left of the eye (high-coast-pine.js): it stands on rock the
 *    frame shows, its crown reaching out over the top left of the view.
 *  - The trail sign beside it: a weathered post with a board carved HÖGA KUSTEN and an arrow
 *    board VÄRLDSARV pointing out over the coast (the letters a baked distance field).
 *  - Lichen-crusted granite boulders on the summit, and tufts of heather, crowberry and reindeer
 *    lichen in its hollows.
 *
 * Everything stands on the land it is drawn over (its base sunk a little into the rock), is lit
 * like the land (sun, the terrain's shadow, sky fill) and read through the same air.
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    clamp,
    dot,
    float,
    fract,
    fwidth,
    max,
    mix,
    normalWorld,
    normalize,
    positionGeometry,
    positionLocal,
    positionWorld,
    sin,
    smoothstep,
    step,
    texture,
    uv,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { EYE, PLACES, mulberry32 } from './high-coast-core.js';
import { groundHeight } from './high-coast-field.js';
import { coastalGeometry } from './high-coast-wildlife.js';
import { ROCK, hcCells, outcropRelief } from './high-coast-land.js';
import { aerial } from './high-coast-light.js';
import { shadowAt } from './high-coast-shadow.js';
import { createPineSteps } from './high-coast-pine.js';
import { createOldPineSteps } from './high-coast-old-pine.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';
import { bakeSignFieldSteps } from './high-coast-sign.js';
import { simplex } from './high-coast-plan.js';

// ── The trail sign ────────────────────────────────────────────────────────────────

/** Board sizes (metres) and their texts. */
export const SIGN = Object.freeze({
    post: { w: 0.145, h: 2.23 },
    boards: Object.freeze([
        Object.freeze({
            text: 'HÖGA KUSTEN', w: 1.68, h: 0.355, y: 1.86, arrow: 0,
        }),
        Object.freeze({
            text: 'VÄRLDSARV', w: 1.44, h: 0.295, y: 1.41, arrow: 0.205,
        }),
    ]),
    texture: { w: 512, h: 96 },
});

/** How long a slice of the lettering's bake runs before it yields to the page (ms). */
const LETTERING_SLICE_MS = 8;

/** The boards' lettering as one texture, in steps (bakeSignFieldSteps: one clock for both boards). */
function* signTextureSteps(clock = stepClock(LETTERING_SLICE_MS)) {
    const { w, h } = SIGN.texture;
    const data = new Uint8Array(w * h * 2 * 4);
    for (let k = 0; k < SIGN.boards.length; k++) {
        const field = yield* bakeSignFieldSteps(SIGN.boards[k].text, w, h, undefined, clock);
        for (let i = 0; i < w * h; i++) {
            data[(k * w * h + i) * 4] = field[i];
            data[(k * w * h + i) * 4 + 3] = 255;
        }
    }
    const tex = new THREE.DataTexture(data, w, h * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.name = 'high-coast-sign';
    tex.needsUpdate = true;
    return tex;
}

/** A board's outline (a rectangle, or with an arrow point on the right) as an extruded shape. */
function boardGeometry(board) {
    const s = new THREE.Shape();
    const { w, h, arrow } = board;
    s.moveTo(0, 0);
    s.lineTo(w - arrow, 0);
    if (arrow > 0) s.lineTo(w, h / 2);
    s.lineTo(w - arrow, h);
    s.lineTo(0, h);
    s.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.045, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1,
    });
    geo.translate(-0.08, -h / 2, 0.06);
    return geo;
}

function signMaterial(u, t, letters, k = 0) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = `HighCoastSign${k}`;
    material.fog = false;
    const board = k >= 0 ? SIGN.boards[k] : null;
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const n = normalize(normalWorld);
        // Bend the growth lines around a knot. The post is sawn along the upright.
        const cut = board ? uv() : vec2(P.y, P.x.add(P.z));
        const knot = cut.sub(vec2(0.38 + k * 0.58, 0.07)).mul(vec2(5.0, 17.0));
        const eye = dot(knot, knot).negate().exp();
        const drift = texture(t.noise, cut.mul(vec2(0.14, 0.64))).r;
        const along = cut.y.add(drift.mul(0.032)).add(eye.mul(0.023));
        const grain = texture(t.noise, vec2(cut.x.mul(0.12), along.mul(2.4))).rg;
        const plank = mix(vec3(0.072, 0.025, 0.011), vec3(0.29, 0.136, 0.056), grain.r);
        const silver = mix(plank, vec3(0.35, 0.29, 0.21), smoothstep(0.55, 0.89, grain.g).mul(0.5))
            .mul(eye.mul(-0.49).add(1.0));
        const albedo = silver.toVar();
        const paint = float(0.0).toVar();
        if (board) {
            // An extruded shape keeps its shape coordinates as uv (metres along the board, up it).
            const st = uv();
            const bu = st.x.sub(0.064).div(board.w - board.arrow - 0.064);
            const bv = st.y.div(board.h);
            const front = smoothstep(0.5, 0.8, dot(n, normalize(u.eye.sub(P))));
            const sample = texture(letters, vec2(bu, bv.clamp(0, 1).add(k).div(2.0))).r;
            const w = fwidth(sample).mul(0.55).clamp(0.006, 0.42);
            const ink = smoothstep(float(0.47).sub(w), float(0.47).add(w), sample).mul(front);
            const margin = bv.min(bv.oneMinus());
            const bevel = smoothstep(0.08, 0.0, margin).mul(0.35);
            const pin = vec2(st.x.sub(0.035), st.y.sub(board.h / 2));
            const rim = smoothstep(0.024, 0.014, pin.length()).mul(front);
            const brass = vec3(0.76, 0.43, 0.15).mul(smoothstep(-0.014, 0.012, pin.y).add(0.25));
            albedo.assign(mix(silver.mul(bevel.add(1.0)), brass, rim));
            paint.assign(ink);
        }
        const ndl = clamp(dot(n, u.sunDir), 0.0, 1.0);
        const sun = u.sun.mul(ndl).mul(shadowAt(t.shadow, P.xz)).mul(u.sunUp);
        const ambient = u.fill.mul(n.y.mul(0.3).add(0.86)).add(u.bounce.mul(0.76));
        const paintLight = u.horizon.mul(0.27).add(u.fill.mul(1.3)).add(u.bounce).add(sun.mul(0.44));
        const lit = mix(albedo.mul(sun.add(ambient)), vec3(0.96, 0.91, 0.78).mul(paintLight), paint);
        return vec4(aerial(u, P, lit), 1.0);
    })();
    return material;
}

// ── Boulders and heath ────────────────────────────────────────────────────────────

/** Where the boulders and heath tufts lie: on the summit rock the frame shows. */
export function nearSites(fields, { boulders = 34, tufts = 240, seed = 0xb01d } = {}) {
    const random = mulberry32(seed);
    const rocks = [];
    const heath = [];
    const keepClear = (x, z, r) => Math.hypot(x - PLACES.pine.x, z - PLACES.pine.z) < 1.4 + r
        || Math.hypot(x - PLACES.sign.x, z - PLACES.sign.z) < 1.2 + r;
    let tries = 0;
    while (rocks.length < boulders && tries++ < boulders * 80) {
        const a = (random() * 2 - 1) * 46 * (Math.PI / 180);
        const d = 7 + 40 * random() ** 1.4;
        const x = EYE.x + Math.sin(a) * d;
        const z = EYE.z - Math.cos(a) * d;
        const y = groundHeight(fields, x, z, true);
        const r = 0.22 + random() ** 2.4 * 0.95;
        if (y < 138 || keepClear(x, z, r)) continue;
        if (rocks.some((b) => Math.hypot(b.x - x, b.z - z) < (b.r + r) * 1.15)) continue;
        rocks.push({
            x, y, z, r, seed: random(), yaw: random() * 6.283, squash: 0.55 + random() * 0.3,
        });
    }
    tries = 0;
    // Heath grows in drifts: pick a few centres, then tufts round them.
    const centres = [
        [-7.3, -14.1], [-5.1, -12.4], [-3.65, -12.2], [-3.8, -10.6],
        [-2.4, -13.6], [-0.8, -12.4], [1.9, -15.6], [3.65, -13.8],
        [4.6, -12.5], [6.9, -14.3], [8.6, -15.8], [-9.2, -16.3],
    ];
    while (heath.length < tufts && tries++ < tufts * 40) {
        const c = centres[Math.floor(random() * centres.length)];
        const x = c[0] + (random() - 0.5) * 1.72;
        const z = c[1] + (random() - 0.5) * 1.13;
        const y = groundHeight(fields, x, z, true);
        if (y < 138 || Math.hypot(x - PLACES.sign.x, z - PLACES.sign.z) < 0.18) continue;
        if (rocks.some((b) => Math.hypot(b.x - x, b.z - z) < b.r * 0.9)) continue;
        heath.push({
            x, y, z, r: 0.67 + random() ** 2 * 0.88, kind: random(), seed: random(),
        });
    }
    return { rocks, heath };
}

/**
 * An erratic block (unit size): glacier-rounded, but broken along a few joint planes whose edges
 * the ice only dulled, so it has faces and shoulders, not the outline of a bun.
 */
export function boulderGeometry(seed = 0xb0ad) {
    const geo = mergeVertices(new THREE.IcosahedronGeometry(1, 5));
    const p = geo.attributes.position;
    const random = mulberry32(seed);
    const planes = Array.from({ length: 7 }, () => {
        const a = random() * Math.PI * 2;
        const up = -0.2 + random() * 0.95;
        const flat = Math.sqrt(Math.max(0, 1 - up * up));
        return { n: new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat), d: 0.58 + random() * 0.26 };
    });
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        // Two scales of lumps, then the breaks (each takes off what stands proud of its plane).
        const n = 1 + 0.16 * simplex(v.x * 1.4 + 3.1, v.z * 1.4 + v.y * 0.9) + 0.06 * simplex(v.x * 3.7 - v.y * 2.1, v.z * 3.7);
        v.multiplyScalar(n);
        for (const plane of planes) {
            const over = v.dot(plane.n) - plane.d;
            if (over > 0) v.addScaledVector(plane.n, -over * 0.88);
        }
        // A flattened base: it sits in the rock, it does not balance on it.
        if (v.y < 0) v.y *= 0.55;
        p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return geo;
}

function nearMaterial(u, t, kind) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = kind === 'rock' ? 'HighCoastBoulders' : 'HighCoastHeath';
    material.fog = false;
    const inst = attribute('aNear', 'vec4');
    if (kind === 'heath') {
        material.side = THREE.DoubleSide;
        material.positionNode = Fn(() => {
            const p = positionLocal;
            const root = inst.xy;
            const sway = sin(root.x.mul(2.4).add(u.time.mul(2.8)).add(inst.w.mul(1.7)));
            const gust = u.breeze.mul(0.022).add(u.gale.mul(0.068));
            const bend = smoothstep(0.0, 0.34, positionGeometry.y).mul(sway.add(0.68).mul(gust).mul(u.motion));
            const rise = outcropRelief(u, t, root, p.y);
            return p.add(vec3(bend, rise, bend.mul(-0.32)));
        })();
    }
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const n = normalize(normalWorld);
        let albedo;
        if (kind === 'rock') {
            // The summit's own granite (weathered grey-pink, pinker where a break is fresh), read on
            // a slanted plane so the block's sides carry it too.
            const at = P.xz.add(vec2(0.37, 0.61).mul(P.y)).toVar();
            const N1 = texture(t.noise, at.div(9.0)).toVar();
            const grain = texture(t.noise, at.div(0.8)).b.toVar();
            const base = mix(vec3(...ROCK.pink), vec3(...ROCK.granite), smoothstep(0.35, 0.65, N1.g)).toVar();
            base.assign(mix(base, vec3(...ROCK.grey), smoothstep(0.3, 0.75, N1.r.add(n.y.mul(0.3))).mul(0.55)));
            base.mulAssign(float(1.0).sub(smoothstep(0.7, 0.8, grain).mul(0.45)).add(float(1.0).sub(smoothstep(0.22, 0.32, grain)).mul(0.2)));
            // The slabs' crust lichens (round patches, each one species, darker at the rim), on
            // what faces the sky; the block's own shade below its shoulders.
            const patch = hcCells(at.div(0.36).add(N1.ba.mul(1.1))).toVar();
            const which = patch.z.toVar();
            const radius = fract(which.mul(13.7)).mul(0.34).add(0.3).add(grain.sub(0.5).mul(0.16))
                .toVar();
            const up = smoothstep(-0.25, 0.5, n.y);
            const grown = smoothstep(radius, radius.sub(0.07), patch.x).mul(step(0.3, which)).mul(up).toVar();
            const tone = mix(vec3(0.37, 0.375, 0.345), vec3(0.25, 0.28, 0.225), step(0.56, which)).toVar();
            tone.assign(mix(tone, vec3(0.15, 0.13, 0.11), step(0.72, which)));
            tone.assign(mix(tone, vec3(...ROCK.mapLichen).mul(0.95), step(0.86, which)));
            tone.assign(mix(tone, vec3(0.05, 0.05, 0.045), step(0.94, which)));
            const rim = smoothstep(radius.sub(0.2), radius.sub(0.04), patch.x);
            albedo = mix(base, tone.mul(grain.mul(0.55).add(0.7)), grown.mul(rim.mul(0.3).add(0.5)))
                .mul(float(1.0).sub(grown.mul(rim).mul(rim).mul(0.22)))
                .mul(smoothstep(-0.8, 0.2, n.y).mul(0.45).add(0.55)).mul(inst.w.mul(0.2).add(0.9));
        } else {
            const region = attribute('aRegion', 'float');
            const green = mix(vec3(0.036, 0.074, 0.018), vec3(0.156, 0.21, 0.045), inst.w);
            const straw = mix(green, vec3(0.58, 0.35, 0.097), inst.z);
            const bells = mix(vec3(0.35, 0.032, 0.18), vec3(0.86, 0.23, 0.61), inst.z);
            const blossom = mix(bells, vec3(1.0, 0.66, 0.71), smoothstep(2.2, 3.0, region));
            const flower = mix(green.mul(1.35), blossom, smoothstep(0.08, 0.62, inst.w));
            albedo = mix(mix(green, straw, step(0.5, region)), flower, step(1.5, region))
                .mul(smoothstep(-0.02, 0.21, positionGeometry.y).mul(0.9).add(0.14));
        }
        const L = u.sunDir;
        const wrap = kind === 'rock' ? clamp(dot(n, L).add(0.05).div(1.05), 0.0, 1.0)
            : dot(n, L).abs().mul(0.57).add(0.29);
        const shadow = shadowAt(t.shadow, P.xz);
        const lit = albedo.mul(u.sun.mul(wrap).mul(shadow).mul(u.sunUp).add(u.fill.mul(n.y.mul(0.4).add(0.6)))
            .add(u.bounce.mul(0.6)));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    return material;
}

// ── The part ──────────────────────────────────────────────────────────────────────

export function createProps(u, t, tier, fields, options = {}) {
    return drainSteps(createPropsSteps(u, t, tier, fields, options));
}

/**
 * `createProps` as steps (the world's build breathes between them): the pine in its own steps,
 * then the sign, then the rest. In one step the props held High Coast's first-visit switch frame
 * at 86-93 ms (the pine 71 ms, the sign's lettering 21 ms; 2026-10-31).
 */
export function* createPropsSteps(u, t, tier, fields, { coverage = false, trees = null } = {}) {
    const meshes = [];
    const disposables = [];
    const ground = (x, z) => groundHeight(fields, x, z, true);

    // The old pine (its wood, its needles and its shadow on the summit): the authored tree where
    // its assets were read (`trees`, high-coast-tree-assets.js), else the one built here.
    // `coverage`: the scene pass is multisampled, so the needles cut out by alpha-to-coverage.
    const pineGround = ground(PLACES.pine.x, PLACES.pine.z);
    const pine = trees?.pine && trees.foliage
        ? yield* createOldPineSteps(
            u,
            t,
            tier,
            ground,
            new THREE.Vector3(PLACES.pine.x, pineGround, PLACES.pine.z),
            trees,
            { coverage },
        )
        : yield* createPineSteps(
            u,
            t,
            tier,
            ground,
            new THREE.Vector3(PLACES.pine.x, pineGround - 0.6, PLACES.pine.z),
            { coverage },
        );
    meshes.push(...pine.meshes);
    disposables.push(pine);
    yield 'pine';

    // The trail sign: a post, two boards turned toward the eye (a little to the right).
    const letters = yield* signTextureSteps();
    disposables.push(letters);
    yield 'sign lettering';
    const sign = new THREE.Group();
    sign.name = 'HighCoastSign';
    const baseY = ground(PLACES.sign.x, PLACES.sign.z);
    sign.position.set(PLACES.sign.x, baseY - 0.45, PLACES.sign.z);
    sign.rotation.y = Math.atan2(EYE.x - PLACES.sign.x, EYE.z - PLACES.sign.z) - 0.3;
    const postGeo = new THREE.BoxGeometry(SIGN.post.w, SIGN.post.h, SIGN.post.w);
    postGeo.translate(0, SIGN.post.h / 2, 0);
    const postMat = signMaterial(u, t, letters, -1);
    const post = new THREE.Mesh(postGeo, postMat);
    sign.add(post);
    disposables.push(postGeo, postMat);
    SIGN.boards.forEach((b, k) => {
        const geo = boardGeometry(b);
        const mat = signMaterial(u, t, letters, k);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, b.y, 0);
        sign.add(mesh);
        disposables.push(geo, mat);
    });
    sign.traverse((o) => {
        o.frustumCulled = false;
        o.renderOrder = 3;
    });
    meshes.push(sign);

    // Boulders and heath.
    const sites = nearSites(fields, { boulders: tier.props > 0 ? 34 : 18, tufts: [34, 84, 150][tier.props] });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const groups = [
        [sites.rocks, boulderGeometry, 'rock'],
        [sites.heath, () => coastalGeometry('heath'), 'heath'],
    ];
    for (const [list, geoFn, kind] of groups) {
        const geo = geoFn();
        const data = new Float32Array(Math.max(1, list.length) * 4);
        list.forEach((s, i) => data.set([s.x, s.z, s.kind ?? 0, s.seed], i * 4));
        geo.setAttribute('aNear', new THREE.InstancedBufferAttribute(data, 4));
        const mat = nearMaterial(u, t, kind);
        const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
        mesh.name = kind === 'rock' ? 'HighCoastBoulders' : 'HighCoastHeath';
        list.forEach((s, i) => {
            e.set(0, s.yaw ?? s.seed * 6.283, 0);
            q.setFromEuler(e);
            if (kind === 'rock') {
                sc.set(s.r * 1.2, s.r * s.squash, s.r);
                pos.set(s.x, s.y - 0.32 + s.r * s.squash * 0.22, s.z);
            } else {
                sc.setScalar(s.r);
                pos.set(s.x, s.y - 0.037, s.z);
            }
            m.compose(pos, q, sc);
            mesh.setMatrixAt(i, m);
        });
        mesh.count = Math.max(1, list.length);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        meshes.push(mesh);
        disposables.push(geo, mat);
    }

    return {
        mesh: meshes[0],
        meshes,
        sites,
        update() {},
        dispose() {
            for (const d of disposables) d.dispose();
            for (const mesh of meshes) mesh.dispose?.();
        },
    };
}

export { max };
