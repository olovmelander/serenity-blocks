/**
 * Painted Ages — the built things: the timber boardwalk along the overlook spur, the wayside
 * shrine beside it and the pavilion on its knoll (one merged mesh, one material).
 *
 * The boardwalk is the walk's plan in timber (painted-ages-walk.js: the pilgrims' feet read the
 * same numbers): a deck where the crest is gentle, flights of steps where it climbs, posts down
 * to the ground, two rails, and a lamp every twenty-odd metres. Near the eye the left rail opens
 * onto a landing with a small roofed shrine. The pavilion stands square on its levelled terrace,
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
import { clamp as clampJs, lerp } from './painted-ages-core.js';
import { groundHeight } from './painted-ages-field.js';
import { BAY_XYZ, BAY_FACES } from './painted-ages-pavilion-model.js';
import { PAVILION } from './painted-ages-plan.js';
import {
    SHRINE, WALK, findCrest, planWalk, shrinePoint,
} from './painted-ages-walk.js';
import { aerial, cloudShadow } from './painted-ages-light.js';
import { shadowAt } from './painted-ages-shadow.js';
import { createPennants } from './painted-ages-pennants.js';
import { ORDER_STEP, lampGlow, lampLight } from './painted-ages-lamps.js';
import { pilgrimShadeAt } from './painted-ages-pilgrim-shade.js';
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

/** How long one slice of the props' build runs before it yields to the page (ms). */
const PROPS_SLICE_MS = 8;

/** How far apart the walk's lamps stand (metres). */
const LAMP_EVERY = 18;

/** The boardwalk's pieces along the walk, as steps: yields between sections once `clock` is due. */
function* boardwalkPartsSteps(fields, walk, glows = [], clock = stepClock(PROPS_SLICE_MS), rail = []) {
    const parts = [];
    const ground = (x, z) => groundHeight(fields, x, z, true);
    const { posts, spans, shrine } = walk;
    // The rail on the shrine's side is left out along its landing.
    const open = (i, side) => side < 0 && (i === shrine.i || i === shrine.i + 1);
    function railing(a, b, i, post) {
        for (const side of [-1, 1]) {
            const at = (p) => {
                const o = side * (WALK.width * 0.5 + 0.04) * p.k;
                return { x: p.x + p.sx * o, z: p.z + p.sz * o };
            };
            const pa = at(a);
            const pb = at(b);
            const { k } = a;
            if (post && !(open(i, side) && open(i - 1, side))) {
                const gy = ground(pa.x, pa.z) - 0.3;
                parts.push(beam({ ...pa, y: gy }, { ...pa, y: a.y + 1.05 * k }, 0.15 * k, 0.15 * k, KIND.darkWood));
            }
            if (open(i, side)) continue;
            parts.push(beam({ ...pa, y: a.y + a.k }, { ...pb, y: b.y + b.k }, 0.12 * k, 0.11 * k, KIND.lacquer));
            parts.push(beam({ ...pa, y: a.y + 0.55 * a.k }, { ...pb, y: b.y + 0.55 * b.k }, 0.08 * k, 0.085 * k, KIND.wood));
        }
    }

    let sinceLamp = LAMP_EVERY + 1;
    for (let i = 0; i < spans.length; i++) {
        if (clock.due()) {
            yield 'boardwalk';
            clock.restart();
        }
        const a = posts[i];
        const b = posts[i + 1];
        const { run, rise, steps } = spans[i];
        const { k } = a;
        const width = WALK.width * k;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        if (i < walk.approach) {
            // From under the eye to the crest's first post: past the lower frame edge, even on a tall display.
            parts.push(beam(a, b, width, 0.14, KIND.wood));
            railing(a, b, i, true);
            continue;
        }
        if (!steps) {
            // A deck section, sloping with the crest.
            parts.push(beam(a, b, width, WALK.plank * 2, KIND.wood));
        } else {
            // A flight: treads of equal rise.
            for (let n = 0; n < steps; n++) {
                const t0 = n / steps;
                const t1 = (n + 1) / steps;
                const y = a.y + rise * (rise > 0 ? t1 : t0);
                const x = a.x + (b.x - a.x) * (t0 + t1) * 0.5;
                const z = a.z + (b.z - a.z) * (t0 + t1) * 0.5;
                parts.push(box(width, WALK.tread * 2, (run / steps) * 1.05, x, y, z, KIND.wood, yaw));
                // Its riser, a hand back under the nosing (the hill does not show through a flight).
                const edge = rise > 0 ? t0 : t1;
                const tall = Math.abs(rise) / steps - WALK.tread * 2;
                if (tall > 0.02) {
                    const back = (rise > 0 ? 0.03 : -0.03) / run;
                    parts.push(box(width * 0.985, tall, 0.022, a.x + (b.x - a.x) * (edge + back), y - WALK.tread - tall / 2, a.z + (b.z - a.z) * (edge + back), KIND.wood, yaw));
                }
            }
            // Stringers under the flight.
            for (const side of [-1, 1]) {
                const o = side * width * 0.45;
                parts.push(beam({ x: a.x + a.sx * o, y: a.y - 0.15 * k, z: a.z + a.sz * o }, { x: b.x + b.sx * o, y: b.y - 0.15 * k, z: b.z + b.sz * o }, 0.08 * k, 0.24 * k, KIND.darkWood));
            }
        }
        const n = i - walk.approach;
        railing(a, b, i, n % 2 === 0);
        sinceLamp += run;
        const o = (WALK.width * 0.5 + 0.06) * k;
        const px = a.x + a.sx * o;
        const pz = a.z + a.sz * o;
        const lamp = sinceLamp > LAMP_EVERY;
        // The line the pennants follow: the walk's lamp side, post by post.
        rail.push({
            x: px, y: a.y, z: pz, lamp, k,
        });
        if (lamp) {
            sinceLamp = 0;
            parts.push(beam({ x: px, y: a.y, z: pz }, { x: px, y: a.y + 1.9 * k, z: pz }, 0.15 * k, 0.15 * k, KIND.lacquer));
            // How far along the walk this lamp stands (0 by the eye … just under 1 at the top).
            const order = Math.min(0.95, n / Math.max(1, spans.length - walk.approach));
            const y = a.y + 2.18 * k;
            parts.push(box(0.42 * k, 0.58 * k, 0.42 * k, px, y, pz, KIND.lamp + ORDER_STEP * order, yaw));
            glows.push([px, y, pz, 2.15 * lerp(1, k, 0.5), 1, order]);
            parts.push(box(0.55 * k, 0.12 * k, 0.55 * k, px, a.y + 1.87 * k, pz, KIND.lacquer, yaw));
            parts.push(box(0.66 * k, 0.09 * k, 0.66 * k, px, a.y + 2.5 * k, pz, KIND.darkWood, yaw));
            parts.push(box(0.38 * k, 0.13 * k, 0.38 * k, px, a.y + 2.6 * k, pz, KIND.gold, yaw));
        }
    }
    parts.push(...shrineParts(walk, ground, glows));
    return parts;
}

// ── The wayside shrine ────────────────────────────────────────────────────────────

/** A four-sided shell round the y axis from rings [half width, half depth, y]; `lift(t)` raises its corners. */
function shell(rings, kind, lift = null, cuts = 8) {
    const xyz = [];
    const ring = ([w, d, y, up = 0]) => {
        const out = [];
        for (let side = 0; side < 4; side++) {
            for (let i = 0; i < cuts; i++) {
                const t = (i / cuts) * 2 - 1;
                const p = [[t * w, d], [w, -t * d], [-t * w, -d], [-w, t * d]][side];
                out.push([p[0], y + (lift ? up * lift(Math.abs(t)) : 0), p[1]]);
            }
        }
        return out;
    };
    for (let r = 0; r < rings.length - 1; r++) {
        const a = ring(rings[r]);
        const b = ring(rings[r + 1]);
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            xyz.push(...a[i], ...a[j], ...b[j], ...a[i], ...b[j], ...b[i]);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xyz), 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(xyz.length / 3).fill(kind), 1));
    g.computeVertexNormals();
    return g;
}

/**
 * Write on every piece of timber which lamp stands nearest it (its place and order), one for the
 * whole piece: the lamp's light then falls on it from there, to the pixel, and is gone where the
 * next lamp's pieces begin.
 */
function hangLamps(parts, glows) {
    const lamps = glows.filter((g) => g[4] === 1 || g[3] < 1);
    const middle = new THREE.Vector3();
    for (const g of parts) {
        g.computeBoundingBox();
        g.boundingBox.getCenter(middle);
        let best = null;
        let least = Infinity;
        for (const lamp of lamps) {
            const d = Math.hypot(lamp[0] - middle.x, lamp[1] - middle.y, lamp[2] - middle.z);
            if (d < least) {
                least = d;
                best = lamp;
            }
        }
        const n = g.attributes.position.count;
        const row = best ? [best[0], best[1], best[2], best[5]] : [0, 0, 0, -1];
        const data = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) data.set(row, i * 4);
        g.setAttribute('aLamp', new THREE.BufferAttribute(data, 4));
    }
}

/** A round thing: rings of [radius, y] turned about (x, z). */
function turned(x, z, rings, kind, sides = 10) {
    const g = new THREE.LatheGeometry(rings.map(([r, y]) => new THREE.Vector2(r, y)), sides);
    g.translate(x, 0, z);
    return tag(g, kind);
}

/** Who has been here before: flowers laid on the step, by the bowl. */
const OFFERINGS = Object.freeze([[-0.34, 0.83], [-0.21, 0.90], [0.25, 0.86], [0.38, 0.80], [0.13, 0.93]]);

/**
 * The landing beside the walk and its shrine: a roofed house of lacquer and amber paper on a
 * stone foot, an incense bowl before it, a lamp hanging at each front corner.
 */
function shrineParts(walk, ground, glows) {
    const { shrine } = walk;
    const parts = [];
    const point = (u, o, y) => ({ ...shrinePoint(shrine, u, o), y });
    const { edge, far } = shrine;
    const top = shrine.y;
    const u0 = -shrine.back;
    const u1 = shrine.front;
    const mid = (u0 + u1) / 2;
    // The boards, from the deck's edge out (they overlap it by a hand, a hair lower).
    parts.push(beam(point(mid, edge - 0.10, top - 0.046), point(mid, far, top - 0.046), u1 - u0, 0.09, KIND.wood));
    // Joists and the fascia round it.
    parts.push(beam(point(u0, far, top - 0.20), point(u1, far, top - 0.20), 0.10, 0.24, KIND.darkWood));
    for (const u of [u0, u1]) parts.push(beam(point(u, edge, top - 0.20), point(u, far, top - 0.20), 0.10, 0.24, KIND.darkWood));
    // Its rails: posts at the corners and between them, down to the ground.
    const corners = [[u0, edge + 0.04], [u0, (edge + far) / 2], [u0, far], [mid, far], [u1, far], [u1, (edge + far) / 2], [u1, edge + 0.04]];
    corners.forEach(([u, o], i) => {
        const p = point(u, o, 0);
        // On the eye's side the balustrade is a low one: whoever kneels there is not hidden.
        const tall = i === 1 ? 0.40 : 1.04;
        parts.push(beam({ ...p, y: ground(p.x, p.z) - 0.3 }, { ...p, y: top + tall }, 0.15, 0.15, KIND.darkWood));
        parts.push(box(0.21, 0.07, 0.21, p.x, top + tall + 0.03, p.z, KIND.gold, Math.atan2(shrine.ox, shrine.oz)));
        const next = corners[i + 1];
        if (!next) return;
        const q = point(next[0], next[1], 0);
        const low = i < 2;
        parts.push(beam({ ...p, y: top + (low ? 0.32 : 0.96) }, { ...q, y: top + (low ? 0.32 : 0.96) }, 0.12, 0.11, KIND.lacquer));
        if (!low) parts.push(beam({ ...p, y: top + 0.51 }, { ...q, y: top + 0.51 }, 0.08, 0.085, KIND.wood));
    });

    // The house, in its own frame: z toward the people before it.
    const house = [];
    house.push(box(1.26, 0.16, 1.02, 0, 0.08, 0, KIND.stone));
    house.push(box(1.06, 0.16, 0.84, 0, 0.24, 0, KIND.stone));
    house.push(shell([[0.30, 0.24, 0.32], [0.25, 0.20, 0.40], [0.25, 0.20, 0.62], [0.36, 0.30, 0.74], [0.42, 0.34, 0.76]], KIND.stone, null, 1));
    house.push(box(0.92, 0.07, 0.76, 0, 0.795, 0, KIND.lacquer));
    for (const x of [-0.36, 0.36]) for (const z of [-0.28, 0.28]) house.push(box(0.075, 0.68, 0.075, x, 1.17, z, KIND.lacquer));
    // Amber paper behind a lattice, on all four sides.
    house.push(shell([[0.315, 0.235, 0.83], [0.315, 0.235, 1.47]], KIND.screen, null, 1));
    for (const x of [-0.16, 0, 0.16]) house.push(box(0.022, 0.64, 0.02, x, 1.15, 0.246, KIND.darkWood));
    for (const y of [0.99, 1.16, 1.33]) house.push(box(0.64, 0.02, 0.02, 0, y, 0.247, KIND.darkWood));
    for (const x of [-0.327, 0.327]) {
        house.push(box(0.02, 0.64, 0.022, x, 1.15, 0, KIND.darkWood));
        house.push(box(0.02, 0.02, 0.48, x, 1.16, 0, KIND.darkWood));
    }
    house.push(box(0.88, 0.09, 0.72, 0, 1.52, 0, KIND.lacquer));
    house.push(box(0.98, 0.05, 0.82, 0, 1.585, 0, KIND.gold));
    // The roof: eaves swept up at the corners, a hipped fall in a slow curve, a ridge and its jewel.
    const eaves = (t) => t ** 3.2;
    house.push(shell([[0.60, 0.52, 1.60], [0.98, 0.88, 1.60, 0.17]], KIND.darkWood, eaves));
    house.push(shell([[0.98, 0.88, 1.60, 0.17], [1.00, 0.90, 1.655, 0.19]], KIND.gold, eaves));
    house.push(shell([
        [1.00, 0.90, 1.655, 0.19], [0.80, 0.70, 1.715, 0.10], [0.58, 0.47, 1.84, 0.035], [0.40, 0.27, 2.01], [0.27, 0.115, 2.19], [0.25, 0.09, 2.23],
    ], KIND.tile, eaves));
    house.push(box(0.58, 0.10, 0.13, 0, 2.26, 0, KIND.darkWood));
    for (const x of [-0.30, 0.30]) house.push(box(0.09, 0.17, 0.15, x, 2.30, 0, KIND.gold));
    house.push(turned(0, 0, [[0.001, 2.58], [0.035, 2.52], [0.075, 2.44], [0.052, 2.37], [0.07, 2.33], [0.05, 2.29]], KIND.gold));
    // The incense bowl on its foot, and flowers on the step.
    house.push(turned(0, 0.74, [[0.10, 0.60], [0.135, 0.59], [0.15, 0.52], [0.12, 0.44], [0.055, 0.38], [0.055, 0.14], [0.13, 0.08], [0.14, 0.0]], KIND.stone));
    house.push(turned(0, 0.74, [[0.001, 0.578], [0.115, 0.572]], KIND.darkWood));
    for (const [x, z] of [[-0.035, 0.75], [0.02, 0.72], [0.045, 0.76]]) house.push(box(0.009, 0.22, 0.009, x, 0.68, z, KIND.lacquer));
    OFFERINGS.forEach(([x, z], i) => house.push(turned(x, z, [[0.001, 0.075], [0.045, 0.06], [0.05, 0.035], [0.02, 0.0]], i % 2 ? KIND.gold : KIND.lantern + ORDER_STEP * 0.02, 7)));
    // A lamp at each front corner of the eaves.
    for (const x of [-0.80, 0.80]) {
        house.push(box(0.016, 0.16, 0.016, x, 1.59, 0.68, KIND.darkWood));
        house.push(turned(x, 0.68, [[0.05, 1.52], [0.105, 1.47], [0.12, 1.38], [0.105, 1.29], [0.05, 1.24]], KIND.lantern, 10));
        house.push(turned(x, 0.68, [[0.001, 1.545], [0.06, 1.535], [0.06, 1.51]], KIND.gold, 8));
        house.push(turned(x, 0.68, [[0.06, 1.25], [0.04, 1.22], [0.012, 1.10], [0.001, 1.09]], KIND.gold, 8));
    }
    const at = point(0, SHRINE.at, top);
    const place = new THREE.Matrix4().compose(
        new THREE.Vector3(at.x, at.y, at.z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-shrine.ox, -shrine.oz)),
        new THREE.Vector3(1, 1, 1),
    );
    for (const g of house) parts.push(g.applyMatrix4(place));
    for (const x of [-0.80, 0.80]) {
        const v = new THREE.Vector3(x, 1.38, 0.68).applyMatrix4(place);
        glows.push([v.x, v.y, v.z, 0.95, 0, 0]);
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
    const walk = planWalk(fields);
    const glows = [];
    const rail = [];
    const timber = yield* boardwalkPartsSteps(fields, walk, glows, clock, rail);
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
    hangLamps(timber, glows);
    hangLamps(pav, []);
    yield 'pavilion';
    clock.restart();
    const geometry = mergeGeometries([...timber, ...pav], false);
    for (const g of [...timber, ...pav]) g.dispose();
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
        // Whoever is on the walk stands in the sun's way, and a little in the sky's.
        const people = t.pilgrimShade ? pilgrimShadeAt(t.pilgrimShade, u, P, n).toVar() : vec2(1.0, 1.0);
        const shadow = shadowAt(t.shadow, P.xz).mul(people.x);
        const clouds = cloudShadow(u, t.noise, P);
        const direct = u.sun.mul(ndl).mul(shadow).mul(clouds).mul(u.sunUp);
        const skyLight = u.fill.mul(n.y.mul(0.4).add(0.6));
        const bounce = u.bounce.mul(float(1.0).sub(n.y).mul(0.5).add(0.2));
        const lamps = lampLight(u, attribute('aLamp', 'vec4'), P, n, float(1.0));
        const lit = albedo.mul(direct.add(skyLight.add(bounce).add(lamps).mul(people.y))).toVar();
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
        // (A hair is added before the fraction is taken: interpolated, a lamp of order 0 would
        // otherwise come out just under its whole kind here and there, and go dark in speckles.)
        const burning = lampGlow(u, fract(k.add(0.004)).sub(0.004).max(0.0).div(ORDER_STEP));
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
        walk,
        crest: walk.crest,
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
    clampJs, findCrest, max, uv, vec2,
};
