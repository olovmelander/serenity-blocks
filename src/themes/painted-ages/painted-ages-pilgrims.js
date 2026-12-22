/**
 * Painted Ages — the pilgrims: the people who walk up to the temple, pray, and come home.
 *
 * Twelve of them, modelled and dressed in Blender (scripts/blender/painted_ages_pilgrims.py): a
 * monk and his novice, a mother with a baby on her back and her girl by the hand, an old couple
 * who climb slowly with a staff and a lantern, a porter under his frame of firewood, a scholar,
 * a lady under a parasol, a herder with her basket, a wayfarer and a pathfinder. The plan
 * (painted-ages-pilgrim-plan.js) sends them out, the body (painted-ages-pilgrim-body.js) walks
 * them (every step planted on the plank or the tread that is drawn, cloth, sleeves and braids
 * carried along), and this module draws them.
 *
 * One merged mesh, one material, one draw. Bones go to the vertex stage in a small float texture
 * (a row a person: a quaternion and a place a bone); the people move on their own clock of sixty
 * ticks a second, the far ones less often, so a fast display draws most frames without touching
 * them. Which people are drawn, and in which of their two levels of detail, is a list of indices
 * rebuilt only when that changes. Their shadows are painted-ages-pilgrim-shade.js: the walk's
 * timber reads them, and so does each person for the shade of their own hat.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dot, float, floor, int, ivec2, length, max,
    mix, normalize, textureLoad, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import { flatVarying } from '../shared/flat-varying.js';
import { drainSteps } from '../shared/build-steps.js';
import { smooth } from './painted-ages-core.js';
import {
    aerial, cloudShadow, moonLight,
} from './painted-ages-light.js';
import { shadowAt } from './painted-ages-shadow.js';
import { lampGlow, lampLight } from './painted-ages-lamps.js';
import { BONE, BONE_COUNT } from './painted-ages-pilgrim-body.js';
import { FIGURE_BOX } from './painted-ages-pilgrim-model.js';
import { Crowd } from './painted-ages-pilgrim-plan.js';
import {
    REACH, SHADES, SHADE_FAR, drawShade, ownShadeAt, tileUv,
} from './painted-ages-pilgrim-shade.js';

/** The people's own clock (seconds a tick), and the most of it one frame makes up for. */
const TICK = 1 / 60;
const CATCH_UP = 0.1;
/** A row of the bone texture: two texels a bone, then the two nearest lamps, the middle, and what the row is. */
const EXTRA = BONE_COUNT * 2;
const WIDTH = EXTRA + 4;
/** A person taller than this on screen (pixels) is drawn near; a little less lets them go again. */
export const NEAR_PX = 66;
const NEAR_LET_GO = 0.88;
/** The most people drawn near at once (the nearest). */
const NEAR_MOST = 8;
/** How they take the light: the sun's wrap round cloth, the sheen of its edge, and the least width of a thin part (pixels). */
export const PILGRIM_LIGHT = Object.freeze({
    wrap: 0.18, sheen: 0.36, sky: 1.34, bounce: 1.3, stout: 0.34, through: 0.55,
});

const at = attribute('position', 'vec4');

/** A vertex's row of the bone texture. */
const rowOf = () => int(floor(at.w.mul(32767.0).add(0.5)));

/** v turned by the unit quaternion q (TSL). */
const turned = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2.0));

/** The vertex carried by its bones: { place, normal } in the world (vars; inside a vertex Fn). */
function carried(bones, row, withNormal = true) {
    const p = at.xyz.mul(FIGURE_BOX.half).add(vec3(FIGURE_BOX.x, FIGURE_BOX.y, FIGURE_BOX.z)).toVar();
    const n = attribute('aNormal', 'vec4').xyz.toVar();
    const joints = attribute('aJoints', 'vec4').mul(255.0).add(0.5).toVar();
    const weights = attribute('aWeights', 'vec4').toVar();
    const place = vec3(0.0).toVar();
    const normal = vec3(0.0).toVar();
    for (const c of ['x', 'y', 'z', 'w']) {
        const bone = int(joints[c]).mul(2).toVar();
        const q = textureLoad(bones, ivec2(bone, row), int(0)).toVar();
        const t = textureLoad(bones, ivec2(bone.add(1), row), int(0)).toVar();
        place.addAssign(turned(q, p).mul(t.w).add(t.xyz).mul(weights[c]));
        if (withNormal) normal.addAssign(turned(q, n).mul(weights[c]));
    }
    return { place, normal };
}

function createPilgrimMaterial(u, t, shade, bones) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PaintedAgesPilgrims';
    material.fog = false;
    material.side = THREE.FrontSide;
    const L = PILGRIM_LIGHT;
    const vPlace = varyingProperty('vec3', 'vPilgrimPlace');
    const vNormal = varyingProperty('vec3', 'vPilgrimNormal');
    const vInk = varyingProperty('vec4', 'vPilgrimInk');
    const vLamps = varyingProperty('vec3', 'vPilgrimLamps');
    const vPaper = varyingProperty('float', 'vPilgrimPaper');
    const row = rowOf();
    const vBody = flatVarying(textureLoad(bones, ivec2(int(EXTRA + 2), row), int(0)), 'vPilgrimBody');
    const vSlot = flatVarying(textureLoad(bones, ivec2(int(EXTRA + 3), row), int(0)), 'vPilgrimSlot');

    material.vertexNode = Fn(() => {
        const r = rowOf().toVar();
        const { place, normal } = carried(bones, r);
        const N = normalize(normal.add(vec3(0.0, 1e-5, 0.0))).toVar();
        const lampA = textureLoad(bones, ivec2(int(EXTRA), r), int(0)).toVar();
        const lampB = textureLoad(bones, ivec2(int(EXTRA + 1), r), int(0)).toVar();
        const self = textureLoad(bones, ivec2(int(EXTRA + 3), r), int(0)).toVar();
        // Far off, a staff is thinner than a pixel: it is drawn no thinner than one.
        const wide = max(length(place.sub(u.eye)).mul(u.pixelAngle).mul(L.stout).sub(self.y.mul(0.005)), 0.0);
        place.addAssign(N.mul(wide));
        const paint = attribute('aInk', 'vec4');
        vPlace.assign(place);
        vNormal.assign(N);
        vInk.assign(vec4(paint.xyz.mul(paint.xyz), paint.w));
        vPaper.assign(attribute('aNormal', 'vec4').w);
        vLamps.assign(lampLight(u, lampA, place, N, self.y).add(lampLight(u, lampB, place, N, self.y)));
        return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1.0)));
    })();

    material.colorNode = Fn(() => {
        const P = vPlace.toVar();
        const N = normalize(vNormal).toVar();
        // (White linen in full sun keeps its folds: the brightest dyes are held back a little.)
        const ink = vInk.xyz.mul(vInk.xyz.mul(-0.17).add(1.0)).toVar();
        // What the sky does not reach the warm deck does: a face under a brim is dim, never black.
        const sees = vInk.w.mul(0.64).add(0.36).toVar();
        const paper = vPaper.toVar();
        const view = normalize(u.eye.sub(P)).toVar();
        const lit = shadowAt(t.shadow, P.xz).mul(cloudShadow(u, t.noise, P)).toVar();
        const own = ownShadeAt(shade, u, max(vSlot.x, 0.0), vBody, P);
        lit.mulAssign(mix(float(1.0), own, vSlot.x.greaterThanEqual(0.0).select(1.0, 0.0)));
        const toward = dot(N, u.sunDir).toVar();
        const facing = clamp(toward.add(L.wrap).div(1 + L.wrap), 0.0, 1.0);
        const direct = u.sun.mul(facing).mul(lit).mul(u.sunUp);
        const sky = u.fill.mul(N.y.mul(0.42).add(0.58)).mul(L.sky);
        const bounce = u.bounce.mul(N.y.oneMinus().mul(0.5).add(0.2)).mul(L.bounce);
        // The nap of cloth catches the sky along its edge.
        const edge = abs(dot(N, view)).oneMinus().toVar();
        const nap = edge.mul(edge).mul(edge).mul(L.sheen);
        const open = sky.add(bounce).add(moonLight(u, N)).mul(sees);
        const lamps = vLamps.mul(sees.mul(0.6).add(0.4));
        const colour = ink.mul(direct.add(open).add(lamps)).toVar();
        colour.addAssign(ink.sqrt().mul(u.fill.add(u.sun.mul(lit).mul(u.sunUp).mul(0.10))).mul(nap).mul(sees));
        // Oiled paper: the sun shows through a parasol, and a lantern burns after dark.
        const parasol = clamp(paper.mul(4.0), 0.0, 1.0).mul(paper.lessThan(0.75).select(1.0, 0.0));
        const shone = clamp(toward.negate(), 0.0, 1.0).mul(L.through).mul(parasol);
        colour.addAssign(ink.mul(u.sun).mul(u.sunUp).mul(shone));
        const lantern = paper.greaterThan(0.75).select(1.0, 0.0);
        const burning = lampGlow(u, float(0.0)).mul(lantern).mul(edge.oneMinus().mul(0.5).add(0.6));
        colour.addAssign(vec3(3.6, 1.55, 0.42).mul(burning));
        return vec4(aerial(u, P, colour), 1.0);
    })();
    return material;
}

/** The people as the sun sees them, each in their tile: how far toward the sun, the foremost kept. */
function createCasterMaterial(u, shade, bones) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'PaintedAgesPilgrimShade';
    material.fog = false;
    material.side = THREE.DoubleSide;
    material.depthTest = false;
    material.depthWrite = false;
    material.transparent = true;
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.MaxEquation;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneFactor;
    material.blendEquationAlpha = THREE.MaxEquation;
    material.blendSrcAlpha = THREE.OneFactor;
    material.blendDstAlpha = THREE.OneFactor;
    const vToward = varyingProperty('float', 'vPilgrimToward');
    material.vertexNode = Fn(() => {
        const r = rowOf().toVar();
        const { place } = carried(bones, r, false);
        const body = textureLoad(bones, ivec2(int(EXTRA + 2), r), int(0)).toVar();
        const self = textureLoad(bones, ivec2(int(EXTRA + 3), r), int(0)).toVar();
        const d = place.sub(body.xyz).div(body.w).toVar();
        const st = clamp(vec2(dot(d, shade.across), dot(d, shade.along)), vec2(-0.96), vec2(0.96));
        vToward.assign(dot(d, u.sunDir).mul(0.5).add(0.5));
        const uv = tileUv(self.x, st);
        return vec4(uv.x.mul(2.0).sub(1.0), uv.y.mul(-2.0).add(1.0), 0.5, 1.0);
    })();
    material.fragmentNode = Fn(() => vec4(vec3(clamp(vToward, 0.03, 1.0)), 1.0))();
    return material;
}

/** Something to draw when nobody could be read from the file: one triangle of no size. */
const NOBODY = Object.freeze({
    rows: [],
    vertices: 3,
    position: new Int16Array(12),
    normal: new Int8Array(12),
    joints: new Uint8Array(12),
    weights: new Uint8Array(12),
    colour: new Uint8Array(12),
    pieces: [],
});

/**
 * The pilgrims: `{ mesh, meshes, update(time, dt), prerender(renderer), seek(time), dispose() }`,
 * the plan itself (`crowd`), and what a capture needs (`stage`).
 *
 * @param {object} prepared { people, laid }: the figures read from the file and laid out for the
 *   tier's rows (painted-ages-pilgrim-model.js), or null: the walk is empty
 * @param {object} walk the walk's plan
 * @param {object[]} glows the lamps: [x, y, z, size, kind, order]
 */
export function* createPilgrimsSteps(u, t, tier, prepared, walk, glows, shade) {
    const laid = prepared?.laid || NOBODY;
    const { rows, pieces } = laid;
    const count = Math.max(1, rows.length);
    const data = new Float32Array(WIDTH * count * 4);
    const bones = new THREE.DataTexture(data, WIDTH, count, THREE.RGBAFormat, THREE.FloatType);
    bones.name = 'painted-ages-pilgrim-bones';
    bones.magFilter = THREE.NearestFilter;
    bones.minFilter = THREE.NearestFilter;
    bones.generateMipmaps = false;
    bones.colorSpace = THREE.NoColorSpace;
    bones.needsUpdate = true;

    const longest = (detail) => pieces.map((p) => p[detail].length).sort((a, b) => b - a);
    const room = longest('near').slice(0, NEAR_MOST).reduce((a, b) => a + b, 0) + longest('far').reduce((a, b) => a + b, 0);
    const attributes = {
        position: new THREE.BufferAttribute(laid.position, 4, true),
        aNormal: new THREE.BufferAttribute(laid.normal, 4, true),
        aJoints: new THREE.BufferAttribute(laid.joints, 4, true),
        aWeights: new THREE.BufferAttribute(laid.weights, 4, true),
        aInk: new THREE.BufferAttribute(laid.colour, 4, true),
    };
    const shape = (size, names) => {
        const geometry = new THREE.BufferGeometry();
        for (const name of names) geometry.setAttribute(name, attributes[name]);
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(Math.max(3, size)), 1));
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-70, 170, -180), 400);
        geometry.setDrawRange(0, 3);
        return geometry;
    };
    const geometry = shape(room, Object.keys(attributes));
    const material = createPilgrimMaterial(u, t, shade, bones);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'PaintedAgesPilgrims';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 1;

    const outline = shape(longest('far').reduce((a, b) => a + b, 0), ['position', 'aNormal', 'aJoints', 'aWeights']);
    const casterMaterial = createCasterMaterial(u, shade, bones);
    const caster = new THREE.Mesh(outline, casterMaterial);
    caster.name = 'PaintedAgesPilgrimShade';
    caster.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(caster);
    const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    yield 'pilgrims';

    const rigs = new Map(Array.from(prepared?.people || [], ([name, { rig }]) => [name, rig]));
    const crowd = rows.length ? new Crowd(walk, rigs, { count: rows.length, busy: tier.pilgrimsOut }) : null;
    const agents = crowd ? crowd.agents : [];
    const lamps = glows.map(([x, y, z, , , order = 0]) => ({
        x, y, z, order,
    }));
    /** Per person: since when their body has not been solved, and how they are drawn. */
    const shown = agents.map(() => ({
        owed: 0, px: 0, far: 0, near: false, drawn: false, slot: -1,
    }));
    let debt = 0;
    let stale = true;
    let shadeDue = true;
    let list = '';
    let tick = 0;
    const order = agents.map((_, i) => i);

    /** Who is in the frame, how large, and in which detail. */
    function look() {
        const {
            eye, camFwd, camRight, camUp,
        } = u;
        const tan = u.tanHalfFov.value;
        const aspect = u.aspect.value;
        agents.forEach((a, i) => {
            const s = shown[i];
            const { who } = a;
            const x = who.x - eye.value.x;
            const y = who.y + who.k - eye.value.y;
            const z = who.z - eye.value.z;
            const ahead = x * camFwd.value.x + y * camFwd.value.y + z * camFwd.value.z;
            const side = Math.abs(x * camRight.value.x + y * camRight.value.y + z * camRight.value.z);
            const rise = Math.abs(x * camUp.value.x + y * camUp.value.y + z * camUp.value.z);
            const room2 = (s.drawn ? 4.6 : 4) * who.k;
            s.far = Math.hypot(x, y, z);
            s.drawn = a.on && ahead > 1 && side < ahead * tan * aspect + room2 && rise < ahead * tan + room2;
            s.px = s.drawn ? (a.rig.height * who.k) / Math.max(1e-6, s.far * u.pixelAngle.value) : 0;
        });
        order.sort((p, q) => shown[p].far - shown[q].far);
        let near = 0;
        let slot = 0;
        for (const i of order) {
            const s = shown[i];
            s.near = s.drawn && near < NEAR_MOST && s.px > NEAR_PX * (s.near ? NEAR_LET_GO : 1);
            if (s.near) near += 1;
            s.slot = s.drawn && s.far < SHADE_FAR && slot < SHADES ? slot++ : -1;
        }
    }

    /** The list of triangles, when who is drawn (or how) has changed. */
    function deal() {
        let key = '';
        for (const i of order) if (shown[i].drawn) key += `${i}${shown[i].near ? 'n' : 'f'}${shown[i].slot >= 0 ? 's' : ''},`;
        if (key === list) return;
        list = key;
        const fill = (shapeOf, pick) => {
            const { array } = shapeOf.index;
            let n = 0;
            for (const i of order) {
                const piece = pick(shown[i], pieces[i]);
                if (piece) {
                    array.set(piece, n);
                    n += piece.length;
                }
            }
            shapeOf.index.clearUpdateRanges();
            if (n) {
                shapeOf.index.addUpdateRange(0, n);
                shapeOf.index.needsUpdate = true;
            }
            shapeOf.setDrawRange(0, n);
            return n;
        };
        fill(geometry, (s, piece) => (s.drawn ? piece[s.near ? 'near' : 'far'] : null));
        fill(outline, (s, piece) => (s.slot >= 0 ? piece.far : null));
    }

    /** One person's row: bones, the two lamps by them, their middle, their tile. */
    function write(a, i) {
        const s = shown[i];
        const { who, body } = a;
        const o = i * WIDTH * 4;
        body.write(data, o, who.k);
        const m = body.p[BONE.pelvis];
        let first = null;
        let second = null;
        let d1 = 14 * who.k;
        let d2 = d1;
        for (const lamp of lamps) {
            const d = Math.hypot(lamp.x - m.x, lamp.y - m.y, lamp.z - m.z);
            if (d < d1) {
                second = first;
                d2 = d1;
                first = lamp;
                d1 = d;
            } else if (d < d2) {
                second = lamp;
                d2 = d;
            }
        }
        const e = o + EXTRA * 4;
        const put = (q, lamp) => {
            data[q] = lamp ? lamp.x : 0;
            data[q + 1] = lamp ? lamp.y : 0;
            data[q + 2] = lamp ? lamp.z : 0;
            data[q + 3] = lamp ? lamp.order : -1;
        };
        put(e, first);
        put(e + 4, second);
        if (a.rig.traits.lantern) {
            // Their own light goes with them.
            const l = body.p[BONE.dangle1];
            data[e + 4] = l.x;
            data[e + 5] = l.y - 0.24 * who.k;
            data[e + 6] = l.z;
            data[e + 7] = 0;
        }
        data[e + 8] = m.x;
        data[e + 9] = m.y + 0.14 * who.k;
        data[e + 10] = m.z;
        data[e + 11] = REACH * who.k;
        data[e + 12] = s.slot;
        data[e + 13] = who.k;
        if (s.slot >= 0) {
            shade.table[s.slot * 2].set(data[e + 8], data[e + 9], data[e + 10], data[e + 11]);
            // The feet: between the two soles, or under the knees of someone kneeling.
            const l = body.p[BONE.footL];
            const r = body.p[BONE.footR];
            const down = a.pose.kneel;
            const fx = (l.x + r.x) / 2;
            const fz = (l.z + r.z) / 2;
            shade.table[s.slot * 2 + 1].set(fx + (m.x - fx) * down * 0.8, who.y, fz + (m.z - fz) * down * 0.8, who.k * (1 + 0.35 * down));
        }
    }

    /** Solve and write whoever is due: near people every tick, far ones every second or fourth. */
    function pose(dt, all = false) {
        crowd.hands();
        agents.forEach((a, i) => {
            const s = shown[i];
            if (!a.on) return;
            s.owed += dt;
            let every = 4;
            if (s.drawn) every = s.px > 40 ? 1 : 2;
            if (!all && every > 1 && (tick + i) % every) return;
            a.body.solve(s.owed, a.who);
            s.owed = 0;
        });
    }

    const part = {
        mesh,
        meshes: [mesh],
        caster,
        crowd,
        shown,
        bones,
        shade,
        /** The frame: the people's clock runs on in whole ticks; most frames of a fast display have none. */
        update(time, dt) {
            if (!crowd) {
                geometry.setDrawRange(0, 0);
                return;
            }
            debt = Math.min(CATCH_UP, debt + Math.max(0, dt));
            let ticks = 0;
            while (debt >= TICK) {
                debt -= TICK;
                ticks += 1;
            }
            if (!ticks && !stale) return;
            // The wind at the overlook: the weather's, in slow gusts.
            const gust = 0.75 + 0.35 * Math.sin(time * 0.61) + 0.2 * Math.sin(time * 1.7 + 1);
            const blow = Math.min(2.6, u.windSpeed.value) * 0.26 * gust;
            crowd.wind.x = 0.948 * blow;
            crowd.wind.z = -0.319 * blow;
            for (let n = 0; n < ticks; n++) {
                tick += 1;
                crowd.update(TICK);
                // A frame that makes up for several ticks solves the bodies once.
                if (n < ticks - 1) for (const s of shown) s.owed += TICK;
            }
            look();
            if (ticks) pose(TICK, stale);
            deal();
            let slots = 0;
            agents.forEach((a, i) => {
                if (a.on && shown[i].drawn) write(a, i);
                if (shown[i].slot >= 0) slots += 1;
            });
            shade.count.value = slots;
            bones.needsUpdate = true;
            stale = false;
            shadeDue = true;
        },
        /** Their shadows, before the frame that reads them. */
        prerender(renderer) {
            if (!crowd || !shadeDue) return 0;
            const up = u.sunUp.value * smooth(0.004, 0.05, u.sunDir.value.y);
            if (up <= 0 || shade.count.value === 0 || !mesh.visible) {
                shade.depth.value = 0;
                if (!mesh.visible) shade.count.value = 0;
                return 0;
            }
            shade.face(u.sunDir.value);
            const drew = drawShade(renderer, shade, scene, lens);
            // Until the figures are really in it, the map says nothing.
            shade.depth.value = drew ? up : 0;
            shadeDue = !drew;
            return drew ? 1 : 0;
        },
        /** Something to see at (x, z): those on the walk look up at it (Crowd.notice). */
        notice(x, z, pitch, options) { crowd?.notice(x, z, pitch, options); },
        /** The people as they are at `time`. */
        seek(time) {
            if (!crowd) return;
            crowd.staged = false;
            crowd.seek(Math.max(0, Number(time) || 0));
            debt = 0;
            stale = true;
        },
        /** The walk as someone set it up (a capture, a test): see Crowd.stage. */
        stage(people) {
            if (!crowd) return;
            crowd.stage(people);
            debt = 0;
            stale = true;
        },
        state() {
            return {
                people: agents.filter((a) => a.on).length,
                drawn: shown.filter((s) => s.drawn).length,
                near: shown.filter((s) => s.near).length,
                triangles: geometry.drawRange.count / 3,
                shades: shade.count.value,
            };
        },
        dispose() {
            geometry.dispose();
            outline.dispose();
            material.dispose();
            casterMaterial.dispose();
            bones.dispose();
            shade.dispose();
        },
    };
    if (crowd) {
        yield* crowd.seekSteps(0);
    }
    return part;
}

export const createPilgrims = (...args) => drainSteps(createPilgrimsSteps(...args));
