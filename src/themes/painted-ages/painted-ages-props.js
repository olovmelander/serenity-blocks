/**
 * Painted Ages — the built things: the timber boardwalk along the overlook spur and the pavilion
 * on its knoll (one merged mesh, one material).
 *
 * The boardwalk follows the spur's real crest (found on the baked land, not on the plan): a deck
 * where the crest is gentle, flights of steps where it climbs, posts down to the ground, two
 * rails, and a lamp every twenty-odd metres. The pavilion stands square on its levelled terrace,
 * turned to the eye: a stone base with steps, red lacquered columns, a beam ring with
 * brackets, a double hip roof with upturned corners in dark tile, a gold finial and four red
 * lanterns under the eaves.
 *
 * The material lights itself like the land (sun with the land's own shadow, sky, bounce, the air)
 * and lets its lamps and lanterns glow as the light fails (`u.lamps`): one after another up the
 * stair, the lamp nearest the eye first and the pavilion's lanterns last (each lamp knows how far
 * along the walk it stands: its ORDER, carried in the fraction of its surface kind). A level-up
 * runs a flare up the same line (`u.lampRun`).
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    attribute,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    exp,
    length,
    uv,
    vec2,
    dot,
    float,
    fract,
    fwidth,
    max,
    mix,
    normalWorld,
    normalize,
    positionWorld,
    smoothstep,
    texture,
    vec3,
    vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EYE, clamp as clampJs, lerp } from './painted-ages-core.js';
import { groundHeight } from './painted-ages-field.js';
import { BAY_XYZ, BAY_FACES } from './painted-ages-pavilion-model.js';
import { PAVILION, SPUR } from './painted-ages-plan.js';
import { aerial, cloudShadow } from './painted-ages-light.js';
import { shadowAt } from './painted-ages-shadow.js';
import { createPennants } from './painted-ages-pennants.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';

/** Surface kinds (the `aKind` attribute). */
export const KIND = Object.freeze({
    wood: 0, lacquer: 1, tile: 2, gold: 3, stone: 4, lantern: 5, lamp: 6, darkWood: 7, screen: 8,
});
const KIND_COLOUR = [
    [0.38, 0.19, 0.084], // weathered timber
    [0.64, 0.055, 0.017], // red lacquer
    [0.028, 0.085, 0.092], // dark tile
    [0.78, 0.55, 0.18], // gold
    [0.46, 0.42, 0.38], // stone
    [0.75, 0.12, 0.06], // lantern paper
    [0.9, 0.7, 0.4], // lamp glass
    [0.082, 0.031, 0.022], // dark timber (undersides, brackets)
    [0.98, 0.49, 0.17], // amber paper screens
];

/**
 * A lamp's ORDER along the walk rides in the fraction of its kind: kind + ORDER_STEP × order
 * (the kinds are told apart within ±0.3, so a quarter never crosses into a neighbour).
 */
const ORDER_STEP = 0.25;

/**
 * How brightly the lamp standing `order` along the walk (0 by the eye … 1 at the pavilion)
 * burns: lit in turn as the light fails, plus a level-up's flare passing it.
 */
function lampGlow(u, order) {
    const lit = smoothstep(order.mul(0.6), order.mul(0.6).add(0.4), u.lamps);
    const d = order.sub(u.lampRun.x).div(0.11);
    const flare = exp(d.mul(d).negate()).mul(u.lampRun.y);
    const dusk = float(1.0).sub(smoothstep(0.07, 0.34, u.sunDir.y));
    return max(max(lit, dusk.mul(0.32)), flare.mul(1.6));
}

/** A box between two corners in local space, kind-tagged. */
function box(w, h, d, x, y, z, kind, rotY = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    return tag(g, kind, kind === KIND.wood && w > 1 ? 1 : 0);
}

function tag(geometry, kind, planks = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const n = g.attributes.position.count;
    const kinds = new Float32Array(n).fill(kind);
    // Reserve the low fraction of kind zero for the board coordinate along each deck.
    if (planks > 0) {
        for (let i = 0; i < n; i++) kinds[i] = (g.attributes.uv.getY(i) * planks) / 128;
    }
    g.deleteAttribute('uv');
    g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    return g;
}

/** A segment between two world points as an oriented box (width × height section). */
function beam(a, b, w, h, kind) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    const deck = w > 1 && kind === KIND.wood;
    const g = new THREE.BoxGeometry(w, h, deck ? len + 0.15 : len);
    const m = new THREE.Matrix4();
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    // Keep the cross-section level even where the stair runs almost exactly north.
    const across = Math.hypot(dx, dz) > 1e-6 ? new THREE.Vector3(dz, 0, -dx).normalize() : new THREE.Vector3(1, 0, 0);
    m.makeBasis(across, new THREE.Vector3().crossVectors(dir, across), dir);
    m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    g.applyMatrix4(m);
    return tag(g, kind, deck ? Math.min(28, Math.round(len / 0.38)) : 0);
}

// ── The pavilion ──────────────────────────────────────────────────────────────────

/** Four Blender bays round one clear entrance. Expand flat faces into the walk's shared mesh. */
function pavilionParts(glows) {
    const parts = [];
    parts.push(box(9.6, 0.55, 9.6, 0, 0.275, 0, KIND.stone));
    parts.push(box(8.6, 0.4, 8.6, 0, 0.75, 0, KIND.stone));
    for (let s = 0; s < 4; s++) parts.push(box(3, 0.23, 0.47, 0, 0.12 + s * 0.21, 4.5 + (3 - s) * 0.45, KIND.stone));

    const xyz = new Float32Array((BAY_FACES.length / 4) * 9);
    const kinds = new Float32Array(xyz.length / 3);
    for (let i = 0; i < BAY_FACES.length; i += 4) {
        const surface = BAY_FACES[i + 3];
        for (let c = 0; c < 3; c++) {
            const v = (i / 4) * 3 + c;
            const from = BAY_FACES[i + c] * 3;
            for (let j = 0; j < 3; j++) xyz[v * 3 + j] = BAY_XYZ[from + j] * 0.001;
            kinds[v] = surface === KIND.lantern ? surface + ORDER_STEP : surface;
        }
    }
    const bay = new THREE.BufferGeometry();
    bay.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
    bay.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    bay.computeVertexNormals();
    for (let i = 0; i < 4; i++) {
        const yaw = i * Math.PI * 0.5;
        parts.push(i === 0 ? bay : bay.clone().rotateY(yaw));
        const l = new THREE.Vector3(4.86, 4.36, 4.86).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        glows.push([l.x, l.y, l.z, 4.4, 0, 1]);
    }
    return parts;
}

// ── The boardwalk ─────────────────────────────────────────────────────────────────

/**
 * The spur's crest as found on the land: the plan's crest line, each point moved sideways to the
 * highest ground within 26 m, then smoothed. From the eye's platform out to the pavilion's steps.
 */
export function findCrest(fields, step = 2.2) {
    const ground = (x, z) => groundHeight(fields, x, z, true);
    const pts = [];
    const posts = SPUR.slice(0, -1);
    for (let i = 0; i < posts.length - 1; i++) {
        const a = posts[i];
        const b = posts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.round(len / step));
        const nx = -(b.z - a.z) / len;
        const nz = (b.x - a.x) / len;
        for (let k = 0; k < n; k++) {
            const t = k / n;
            const cx = a.x + (b.x - a.x) * t;
            const cz = a.z + (b.z - a.z) * t;
            let best = -Infinity;
            let bx = cx;
            let bz = cz;
            for (let o = -26; o <= 26; o += 1) {
                const x = cx + nx * o;
                const z = cz + nz * o;
                const h = ground(x, z) - Math.abs(o) * 0.02;
                if (h > best) {
                    best = h;
                    bx = x;
                    bz = z;
                }
            }
            pts.push({ x: bx, z: bz });
        }
    }
    // Smooth the line (the crest search is jumpy across gullies), then read the ground again.
    for (let pass = 0; pass < 6; pass++) {
        for (let i = 1; i < pts.length - 1; i++) {
            pts[i].x = (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4;
            pts[i].z = (pts[i - 1].z + pts[i].z * 2 + pts[i + 1].z) / 4;
        }
    }
    // Start a few metres out from the eye (the platform is below the frame) and end at the steps.
    const start = pts.findIndex((p) => Math.hypot(p.x - EYE.x, p.z - EYE.z) > 26);
    const stop = pts.findIndex((p) => Math.hypot(p.x - PAVILION.x, p.z - PAVILION.z) < 10);
    const run = pts.slice(Math.max(0, start), stop > 0 ? stop : pts.length);
    // Ease the last few metres onto the centre of the pavilion's entrance steps.
    for (const p of run) {
        const along = (p.z - PAVILION.z) / Math.cos(PAVILION.yaw);
        const target = PAVILION.x + along * Math.sin(PAVILION.yaw);
        p.x += (target - p.x) * clampJs((38 - along) / 22, 0, 1);
        p.y = ground(p.x, p.z);
    }
    return run;
}

/** How long one slice of the props' build runs before it yields to the page (ms). */
const PROPS_SLICE_MS = 8;

/** The boardwalk's pieces along the crest, as steps: yields between sections once `clock` is due. */
function* boardwalkPartsSteps(fields, crest, glows = [], clock = stepClock(PROPS_SLICE_MS), rail = []) {
    const parts = [];
    const ground = (x, z) => groundHeight(fields, x, z, true);
    const width = 2.85;
    const lift = 0.45;
    // The deck's height runs smoothly along the crest: no lower than the ground under its edges.
    const deck = crest.map((p, i) => {
        const prev = crest[Math.max(0, i - 1)];
        const next = crest[Math.min(crest.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const sx = -dz / len;
        const sz = dx / len;
        const edge = Math.max(ground(p.x + sx * width * 0.5, p.z + sz * width * 0.5), ground(p.x - sx * width * 0.5, p.z - sz * width * 0.5));
        return {
            x: p.x, z: p.z, y: Math.max(p.y, edge) + lift, sx, sz,
        };
    });
    function railing(a, b, post) {
        for (const side of [-1, 1]) {
            const o = side * (width * 0.5 + 0.04);
            const pa = { x: a.x + a.sx * o, z: a.z + a.sz * o };
            const pb = { x: b.x + b.sx * o, z: b.z + b.sz * o };
            if (post) {
                const gy = ground(pa.x, pa.z) - 0.3;
                parts.push(beam({ ...pa, y: gy }, { ...pa, y: a.y + 1.05 }, 0.15, 0.15, KIND.darkWood));
            }
            parts.push(beam({ ...pa, y: a.y + 1 }, { ...pb, y: b.y + 1 }, 0.12, 0.11, KIND.lacquer));
            parts.push(beam({ ...pa, y: a.y + 0.55 }, { ...pb, y: b.y + 0.55 }, 0.08, 0.085, KIND.wood));
        }
    }

    // Run the deck and both rails past the lower frame edge, even on a tall display.
    const first = deck[0];
    const distance = Math.hypot(first.x, first.z);
    const approach = {
        x: first.x * 0.23, z: first.z * 0.23, sx: -first.z / distance, sz: first.x / distance,
    };
    approach.y = ground(approach.x, approach.z) + lift;
    // Divide the long approach into normal spans so the plank spacing matches the walk.
    let prev = approach;
    for (let k = 1; k <= 4; k++) {
        const next = {
            x: lerp(approach.x, first.x, k / 4),
            y: lerp(approach.y, first.y, k / 4),
            z: lerp(approach.z, first.z, k / 4),
            sx: lerp(approach.sx, first.sx, k / 4),
            sz: lerp(approach.sz, first.sz, k / 4),
        };
        parts.push(beam(prev, next, width, 0.14, KIND.wood));
        railing(prev, next, true);
        prev = next;
    }
    let sinceLamp = 19;
    for (let i = 0; i < deck.length - 1; i++) {
        if (clock.due()) {
            yield 'boardwalk';
            clock.restart();
        }
        const a = deck[i];
        const b = deck[i + 1];
        const run = Math.hypot(b.x - a.x, b.z - a.z);
        const rise = b.y - a.y;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        if (Math.abs(rise) / run < 0.14) {
            // A deck section, sloping with the crest.
            parts.push(beam({ x: a.x, y: a.y, z: a.z }, { x: b.x, y: b.y, z: b.z }, width, 0.09, KIND.wood));
        } else {
            // A flight: treads of equal rise.
            const steps = Math.max(1, Math.ceil(Math.abs(rise) / 0.18));
            for (let s = 0; s < steps; s++) {
                const t0 = s / steps;
                const t1 = (s + 1) / steps;
                const y = a.y + rise * (rise > 0 ? t1 : t0);
                const x = a.x + (b.x - a.x) * (t0 + t1) * 0.5;
                const z = a.z + (b.z - a.z) * (t0 + t1) * 0.5;
                parts.push(box(width, 0.07, (run / steps) * 1.05, x, y, z, KIND.wood, yaw));
            }
            // Stringers under the flight.
            for (const side of [-1, 1]) {
                const o = side * width * 0.45;
                parts.push(beam({ x: a.x + a.sx * o, y: a.y - 0.15, z: a.z + a.sz * o }, { x: b.x + b.sx * o, y: b.y - 0.15, z: b.z + b.sz * o }, 0.08, 0.24, KIND.darkWood));
            }
        }
        railing(a, b, i % 2 === 0);
        sinceLamp += run;
        const o = width * 0.5 + 0.06;
        const px = a.x + a.sx * o;
        const pz = a.z + a.sz * o;
        // The line the pennants follow: the walk's lamp side, post by post.
        rail.push({
            x: px, y: a.y, z: pz, lamp: sinceLamp > 18,
        });
        if (sinceLamp > 18) {
            sinceLamp = 0;
            parts.push(beam({ x: px, y: a.y, z: pz }, { x: px, y: a.y + 1.9, z: pz }, 0.15, 0.15, KIND.lacquer));
            // How far along the walk this lamp stands (0 by the eye … just under 1 at the top).
            const order = Math.min(0.95, i / Math.max(1, deck.length - 1));
            parts.push(box(0.42, 0.58, 0.42, px, a.y + 2.18, pz, KIND.lamp + ORDER_STEP * order, yaw));
            glows.push([px, a.y + 2.18, pz, 2.15, 1, order]);
            parts.push(box(0.55, 0.12, 0.55, px, a.y + 1.87, pz, KIND.lacquer, yaw));
            parts.push(box(0.66, 0.09, 0.66, px, a.y + 2.5, pz, KIND.darkWood, yaw));
            parts.push(box(0.38, 0.13, 0.38, px, a.y + 2.6, pz, KIND.gold, yaw));
        }
    }
    return parts;
}

// ── The mesh and its material ─────────────────────────────────────────────────────

export function createProps(u, t, tier, fields) {
    return drainSteps(createPropsSteps(u, t, tier, fields));
}

/**
 * `createProps` as steps (the world's build breathes between them): the crest, the boardwalk in
 * slices, the pavilion, then the merged mesh and its material. In one step the props were ~32 ms
 * of a first visit's build (the boardwalk ~21 ms; 2026-10-31).
 */
export function* createPropsSteps(u, t, tier, fields) {
    const clock = stepClock(PROPS_SLICE_MS);
    const crest = findCrest(fields);
    const glows = [];
    const rail = [];
    const walk = yield* boardwalkPartsSteps(fields, crest, glows, clock, rail);
    if (clock.due()) {
        yield 'boardwalk';
        clock.restart();
    }
    const pavGlows = [];
    const pav = pavilionParts(pavGlows);
    const ground = groundHeight(fields, PAVILION.x, PAVILION.z, true);
    // Leave the whole foot of the pavilion within its level terrace.
    const place = new THREE.Matrix4().compose(
        new THREE.Vector3(PAVILION.x, ground - 0.3, PAVILION.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PAVILION.yaw),
        new THREE.Vector3().setScalar(PAVILION.scale),
    );
    for (const g of pav) g.applyMatrix4(place);
    const v = new THREE.Vector3();
    for (const [x, y, z, size, kind, order] of pavGlows) {
        v.set(x, y, z).applyMatrix4(place);
        glows.push([v.x, v.y, v.z, size, kind, order]);
    }
    yield 'pavilion';
    clock.restart();
    const geometry = mergeGeometries([...walk, ...pav], false);
    for (const g of [...walk, ...pav]) g.dispose();
    geometry.computeBoundingSphere();

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PaintedAgesProps';
    material.fog = false;
    material.side = THREE.DoubleSide;
    const kindAttr = attribute('aKind', 'float');
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const k = kindAttr;
        const is = (kind) => float(1.0).sub(smoothstep(0.3, 0.5, k.sub(kind).abs()));
        const albedo = vec3(KIND_COLOUR[0][0], KIND_COLOUR[0][1], KIND_COLOUR[0][2]).toVar();
        for (let i = 1; i < KIND_COLOUR.length; i++) {
            albedo.assign(mix(albedo, vec3(KIND_COLOUR[i][0], KIND_COLOUR[i][1], KIND_COLOUR[i][2]), is(i)));
        }
        // Timber grain and weathering: planks and posts are not one flat brown.
        const plank = k.mul(128.0);
        const joint = fract(plank).sub(0.5).abs();
        const cut = smoothstep(0.37, 0.5, joint).mul(fwidth(plank).mul(1.7).oneMinus().clamp(0, 1));
        const grain = texture(t.noise, vec2(P.x.mul(0.026), P.z.mul(0.23))).g;
        albedo.mulAssign(float(1.0).sub(cut.mul(0.64).mul(is(KIND.wood))));
        albedo.mulAssign(mix(float(1.0), grain.mul(0.84).add(0.59), is(KIND.wood).add(is(KIND.darkWood))));
        // Tile courses on the roof.
        const course = fract(P.y.mul(2.4));
        albedo.mulAssign(mix(float(1.0), smoothstep(0.0, 0.25, course).mul(0.35).add(0.75), is(KIND.tile)));
        const n = normalize(normalWorld);
        const L = u.sunDir;
        const ndl = clamp(dot(n, L), 0.0, 1.0);
        const shadow = shadowAt(t.shadow, P.xz);
        const clouds = cloudShadow(u, t.noise, P);
        const direct = u.sun.mul(ndl).mul(shadow).mul(clouds).mul(u.sunUp);
        const skyLight = u.fill.mul(n.y.mul(0.4).add(0.6));
        const bounce = u.bounce.mul(float(1.0).sub(n.y).mul(0.5).add(0.2));
        const lit = albedo.mul(direct.add(skyLight).add(bounce)).toVar();
        // Gold and lacquer catch the sun.
        const view = normalize(u.eye.sub(P));
        const hv = normalize(view.add(L));
        const spec = clamp(dot(n, hv), 0.0, 1.0);
        const s4 = spec.mul(spec).mul(spec).mul(spec);
        const shine = is(KIND.gold).mul(0.9).add(is(KIND.lacquer).mul(0.25)).add(is(KIND.tile).mul(0.12));
        lit.addAssign(u.sun.mul(s4.mul(s4)).mul(shine).mul(shadow).mul(u.sunUp));
        // Lamps and lanterns glow as the light fails, in turn up the stair; a level-up's flare
        // runs the same line.
        const glowKind = is(KIND.lantern).add(is(KIND.lamp));
        const burning = lampGlow(u, fract(k).div(ORDER_STEP));
        const glow = mix(vec3(1.6, 0.42, 0.12), vec3(2.2, 1.35, 0.6), is(KIND.lamp)).mul(burning).mul(glowKind);
        lit.addAssign(glow.mul(2.45));
        lit.addAssign(vec3(1.3, 0.41, 0.08).mul(is(KIND.screen)).mul(u.lamps.add(0.3)));
        lit.addAssign(vec3(0.26, 0.14, 0.045).mul(is(KIND.gold)));
        // Catch the passing level-up flare on the tiles as it reaches the summit.
        const arrival = u.lampRun.x.sub(1.0).div(0.12);
        const fire = exp(arrival.mul(arrival).negate()).mul(u.lampRun.y);
        lit.addAssign(vec3(1.0, 0.42, 0.085).mul(fire).mul(is(KIND.gold).add(is(KIND.tile).mul(0.22))));
        return vec4(aerial(u, P, lit), 1.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PaintedAgesProps';
    mesh.renderOrder = 1;
    const halo = createHalos(u, glows);
    // Strings of pennants from lamp to lamp up the stair, along the walk's own line.
    const pennants = createPennants(u, t, rail, tier);
    return {
        mesh,
        meshes: [mesh, halo.mesh, pennants.mesh],
        pennants,
        crest,
        glows,
        update() {},
        dispose() {
            geometry.dispose();
            material.dispose();
            halo.dispose();
            pennants.dispose();
        },
    };
}

/**
 * The halos round the lanterns and lamps: one camera-facing quad each (built in clip space from
 * the centre), additive, sized in metres, lit by `u.lamps`. Lanterns glow red-orange, lamps warm.
 */
function createHalos(u, glows) {
    const n = Math.max(1, glows.length);
    const centres = new Float32Array(n * 4 * 4);
    const orders = new Float32Array(n * 4);
    const corners = new Float32Array(n * 4 * 2);
    const positions = new Float32Array(n * 4 * 3);
    const index = [];
    glows.forEach(([x, y, z, size, kind, order = 0], i) => {
        for (let c = 0; c < 4; c++) {
            const o = i * 4 + c;
            orders[o] = order;
            centres.set([x, y, z, kind ? -size : size], o * 4);
            corners.set([c === 1 || c === 2 ? 1 : -1, c >= 2 ? 1 : -1], o * 2);
            positions.set([x, y, z], o * 3);
        }
        const b = i * 4;
        index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aCentre', new THREE.BufferAttribute(centres, 4));
    geometry.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    geometry.setAttribute('aOrder', new THREE.BufferAttribute(orders, 1));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PaintedAgesHalos';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.premultipliedAlpha = true;
    material.fog = false;
    const centre = attribute('aCentre', 'vec4');
    const corner = attribute('aCorner', 'vec2');
    material.vertexNode = Fn(() => {
        const view = cameraViewMatrix.mul(vec4(centre.xyz, 1.0));
        const lifted = view.add(vec4(corner.mul(centre.w.abs()), 0.0, 0.0));
        return cameraProjectionMatrix.mul(lifted);
    })();
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    material.outputNode = Fn(() => {
        const r = length(corner);
        const fall = exp(r.mul(r).mul(-6.5)).add(exp(r.mul(r).mul(-42.0)).mul(1.4)).sub(0.002).max(0.0);
        const lamp = centre.w.lessThan(0.0).select(1.0, 0.0);
        const tint = mix(vec3(1.4, 0.32, 0.08), vec3(1.5, 0.95, 0.42), lamp);
        const order = attribute('aOrder', 'float');
        const sizeFade = smoothstep(0.0, 0.34, order).mul(0.62).add(0.23);
        return vec4(tint.mul(fall).mul(lampGlow(u, order)).mul(sizeFade), 0.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PaintedAgesHalos';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return {
        mesh,
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

export {
    clampJs, max, uv, vec2,
};
