/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * THE OCEAN'S VISITORS — a whale shark and a manta on the ascent (Act I overhaul, 2026-10-20).
 *
 * Chapter 2 had fish specks and nothing that made you look up but the whales. Two visitors join
 * them, each on a clock-only loop so a camera parked at an orb still sees them pass:
 *   - a WHALE SHARK in the deep stretch, long and slow, the scale beat right after the vent;
 *   - a MANTA at the top of the climb, gliding loops just under the bright surface ahead and
 *     banking through Snell's window — the silhouette against the light that underwater film is
 *     made of.
 *
 * ONE ENCOUNTER PER STRETCH (2026-10-22). Olov: the big fishes and sea creatures in chapter 2 "do
 * not work good". Measured in the live journey: every animal circled the rail itself at 20-32 u,
 * the visitors followed the eye 44-62 u above it, and their stretches overlapped, so at orbs 8-9
 * the whale shark, the manta and both whales crowded one frame 40-75 u from the eye, over each
 * other and the orb, and the calf read as a small shark beside the nearer manta. Now each animal
 * has ONE place in the sea (a loop centre over its own orb and a fixed depth, scored on the real
 * camera so it is in frame most of a lap and never over the orb) and its own stretch of the climb
 * (eye-height windows that do not overlap), keyed to where the journey parks the eye: the whale
 * shark over orbs 6-8, the whales over orb 9 (odyssey-whale-pass.js), the manta under the bright
 * surface ahead of orb 10. It arrives and leaves by swimming, whichever way the eye goes.
 *
 * THEY ROAM (2026-10-24). From 2026-10-23 they escorted the eye (a slot each in the journey's
 * view), and Olov did not want them following the camera's movement: "i just want them to swim
 * around freely and so they can be seen when we are moving along the journey". Each now swims its
 * own route in the world, on the clock alone (odyssey-ocean-roam.js), placed where the climb sees
 * it. The camera moves past them.
 *
 * The bodies are the Ocean theme's (built in Blender from numbers), copied into Odyssey's own
 * asset by scripts/odyssey-extract-ocean-visitors.mjs — themes are islands; this file parses that
 * copy with its own reader and swims it with a contained port of the theme's ray and fish strokes
 * (src/themes/ocean/ocean-giants.js), lit as the deep sees it: the belly in shadow against the
 * bright surface, the light wrapping the wing edges, the water between it and the eye over it.
 *
 * ZERO-HITCH CONTRACT (ADR-0020; the whale pass's): nothing touches the GPU until the board says
 * so. `load()` only fetches and parses; the board compiles the group through its live-loop path
 * and only then calls `markReady()`. Until ready the group stays hidden. Any failure leaves the
 * ocean exactly as it was. BISECT LEVER: ?odysseyNoVisitors=1 (board).
 */
import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    abs,
    atan,
    attribute,
    cameraPosition,
    clamp,
    cos,
    dot,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    modelWorldMatrix,
    normalize,
    oneMinus,
    pow,
    positionGeometry,
    positionWorld,
    round,
    select,
    sin,
    smoothstep,
    uniform,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import { oceanHazeColour } from '../world/odyssey-ocean-depth.js';
import { hash21 } from '../chapter-environments/shared/odyssey-tsl-noise.js';
import { behindSteamDepth, steamVeilWeight } from './odyssey-steam-quench.js';
import {
    oceanLifeDrawn, oceanSkinLight, throughSurfaceNode, throughSurfaceShare,
} from './odyssey-through-surface.js';
import {
    OCEAN_ROAM, roamAt, roamHeading, roamPace, softLimit, stepRoamArrival,
} from './odyssey-ocean-roam.js';

export const OCEAN_VISITORS_URL = new URL('../assets/chapter-02/visitors/ocean-visitors.glb', import.meta.url).href;

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const COMPONENTS = {
    5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
};
const WIDTH = {
    SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4,
};
const UNIT = {
    5120: (q) => Math.max(q / 127, -1),
    5121: (q) => q / 255,
    5122: (q) => Math.max(q / 32767, -1),
    5123: (q) => q / 65535,
};

function readAccessor(doc, bin, index) {
    const acc = doc.accessors[index];
    const view = doc.bufferViews[acc.bufferView];
    const Type = COMPONENTS[acc.componentType];
    const width = WIDTH[acc.type];
    const bytes = Type.BYTES_PER_ELEMENT;
    const offset = (view.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = view.byteStride || width * bytes;
    const out = new Type(acc.count * width);
    const data = new DataView(bin.buffer, bin.byteOffset + offset);
    const get = {
        1: (o) => (Type === Int8Array ? data.getInt8(o) : data.getUint8(o)),
        2: (o) => (Type === Int16Array ? data.getInt16(o, true) : data.getUint16(o, true)),
        4: (o) => (Type === Float32Array ? data.getFloat32(o, true) : data.getUint32(o, true)),
    }[bytes];
    for (let i = 0; i < acc.count; i += 1) {
        for (let c = 0; c < width; c += 1) out[(i * width) + c] = get((i * stride) + (c * bytes));
    }
    return {
        array: out, width, normalized: acc.normalized === true, componentType: acc.componentType,
    };
}

function toFloats({
    array, width, normalized, componentType,
}, scale = null, offset = null) {
    const out = new Float32Array(array.length);
    const decode = normalized ? UNIT[componentType] : null;
    for (let i = 0; i < array.length; i += 1) {
        const c = i % width;
        let v = decode ? decode(array[i]) : array[i];
        if (scale) v *= scale[c];
        if (offset) v += offset[c];
        out[i] = v;
    }
    return out;
}

/**
 * Parse the visitors' GLB (the Ocean pack's layout). Each animal is one unit long (a ray: one
 * unit across its wings), nose along +z, back +y.
 * @param {ArrayBuffer|Uint8Array} source
 * @returns {Record<string, { geometry: THREE.BufferGeometry, kind: number }>}
 */
export function parseOceanVisitors(source) {
    const u8 = source instanceof Uint8Array ? source : new Uint8Array(source);
    const head = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (head.getUint32(0, true) !== GLB_MAGIC) throw new Error('not a GLB');
    let at = 12;
    let doc = null;
    let bin = null;
    while (at + 8 <= u8.byteLength) {
        const chunkLength = head.getUint32(at, true);
        const type = head.getUint32(at + 4, true);
        const body = u8.subarray(at + 8, at + 8 + chunkLength);
        if (type === CHUNK_JSON) doc = JSON.parse(new TextDecoder().decode(body));
        else if (type === CHUNK_BIN) bin = body;
        at += 8 + chunkLength;
    }
    if (!doc || !bin || !doc.scenes?.[0]?.extras?.oceanCreatures) throw new Error('not the ocean visitors pack');
    const kinds = {};
    doc.nodes.forEach((node) => {
        if (node.mesh === undefined) return;
        const prim = doc.meshes[node.mesh].primitives[0];
        const read = (name) => readAccessor(doc, bin, prim.attributes[name]);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(
            toFloats(read('POSITION'), node.scale || [1, 1, 1], node.translation || [0, 0, 0]),
            3,
        ));
        geometry.setAttribute('normal', new THREE.BufferAttribute(toFloats(read('NORMAL')), 3));
        geometry.setAttribute('aShape', new THREE.BufferAttribute(read('_SHAPE').array, 4, true));
        geometry.setAttribute('aSkin', new THREE.BufferAttribute(read('_SKIN').array, 4, true));
        geometry.setAttribute('aPivot', new THREE.BufferAttribute(read('_PIVOT').array, 4, true));
        geometry.setIndex(new THREE.BufferAttribute(readAccessor(doc, bin, prim.indices).array, 1));
        geometry.computeBoundingSphere();
        geometry.name = `OdysseyVisitor:${node.name}`;
        kinds[node.name] = { geometry, kind: node.extras?.kind ?? 0 };
    });
    return kinds;
}

/**
 * The cast. `size` is world units (a ray across its wings, a fish nose to tail); `stroke` seconds
 * per beat at full size; `ray` the manta's wing stroke (else the fish stroke); `bankMax` how far it
 * leans into a turn (rad). Where each swims is its route (odyssey-ocean-roam.js).
 */
export const OCEAN_VISITOR_CAST = Object.freeze([
    Object.freeze({
        name: 'whaleShark',
        size: 46,
        stroke: 4.4,
        ray: false,
        bankMax: 0.5,
    }),
    Object.freeze({
        name: 'manta',
        size: 24,
        stroke: 3.4,
        ray: true,
        // Its wingtips stay under the surface when it swims just beneath it.
        bankMax: 0.3,
    }),
]);

/**
 * HOW THEY STROKE (2026-11-03, docs/ODYSSEY_SEA_MOTION_2026-11.md). Each strokes with its route's
 * pace (roamPace): the whale shark's tail beats faster and a little wider as it speeds up; the manta
 * FLAPS while it gathers speed and GLIDES while it slows, wings held out with a slight lift and only
 * a slow ripple running along them, easing between the two over a few seconds. The stroke's phase
 * is integrated, so a change of rate never jumps it.
 *   glideAmp   the manta's wing stroke while it glides (share of a full stroke)
 *   glideRate  ...and its pace then (share)
 *   flapEase   how much of a change of pace (share of its largest) turns a glide to a flap
 *   paceBeat   how much the whale shark's beat follows its pace
 */
export const OCEAN_VISITOR_STROKE = Object.freeze({
    glideAmp: 0.12,
    glideRate: 0.35,
    flapEase: 0.35,
    paceBeat: 0.8,
});

/**
 * How much of its belly's light each visitor loses in its own shadow when seen from below
 * (visibility, 2026-11-03): the whale shark always, the manta as the view looks steeply up at it.
 */
export const VISITOR_LOOK = Object.freeze({ sharkShade: 0.62, mantaShade: 0.6 });

/**
 * The manta's flap (1) or glide (0) at a point of its route's pace: it flaps while it speeds up.
 * @param {{ share: number, change: number }} pace roamPace's
 * @param {{ pace: number, paceS: number }} route
 */
export function mantaFlap(pace, route) {
    const most = (route.pace * Math.PI * 2) / route.paceS;
    const x = pace.change / Math.max(most, 1e-6);
    const e = OCEAN_VISITOR_STROKE.flapEase;
    const u = Math.min(Math.max((x + e) / (2 * e), 0), 1);
    return u * u * (3 - (2 * u));
}

/**
 * Per kind, from the theme's tables (ocean-giants.js SWIM / SKINS): stroke shape and colours.
 *   swim  (amplitude, wavenumber, chord / unused, recoil)
 *   skin  back, belly (w: where the line falls on the rest normal's y), accent A, accent B
 */
const KIND_LOOK = {
    whaleShark: {
        swim: [0.075, 5.2, 0, 0.18],
        back: [0.05, 0.075, 0.105],
        belly: [0.56, 0.58, 0.58, -0.35],
        a: [0.008, 0.009, 0.011],
        b: [0.025, 0.032, 0.04],
    },
    manta: {
        swim: [0.15, 1.3, 2.4, 0.12],
        back: [0.011, 0.012, 0.016],
        belly: [0.68, 0.70, 0.70, -0.05],
        a: [0.60, 0.62, 0.63],
        b: [0.04, 0.04, 0.05],
    },
};

const rotY = (v, a) => {
    const c = cos(a).toVar();
    const s = sin(a).toVar();
    return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
};

/**
 * One material for both kinds (one pipeline): the stroke and the paint branch on the kind each
 * vertex carries (constant over a draw, so the branch is coherent); the per-animal phase, beat and
 * turn come from the object's userData through per-object uniforms.
 */
function createVisitorMaterial(uWater, uSurface, seaLevel, uTime) {
    const uPhase = uniform(0).onObjectUpdate(({ object }) => object.userData.swimPhase ?? 0);
    const uBeat = uniform(1).onObjectUpdate(({ object }) => object.userData.swimBeat ?? 1);
    const uTurn = uniform(0).onObjectUpdate(({ object }) => object.userData.swimTurn ?? 0);
    const uFade = uniform(0).onObjectUpdate(({ object }) => object.userData.fade ?? 0);
    const mt = KIND_LOOK.manta;
    const ws = KIND_LOOK.whaleShark;

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'OdysseyOceanVisitors';
    const aShape = attribute('aShape', 'vec4');
    const vNormalW = varying(vec3(0.0, 1.0, 0.0), 'vVisitorN');
    const isRay = aShape.w.mul(255.0).greaterThan(4.5); // pack kinds: whaleShark 3, manta 5

    material.positionNode = Fn(() => {
        const s = aShape.x;
        const code = round(aShape.y.mul(255.0));
        const part = floor(code.div(3.0).add(0.01));
        const isPart = (n) => oneMinus(smoothstep(0.0, 0.5, abs(part.sub(n))));
        const local = positionGeometry.toVar();
        const nrm = attribute('normal', 'vec3').toVar();
        const phase = uPhase;
        const beat = uBeat;
        If(isRay, () => {
            // ── The manta's wings fly: a wave runs out along each wing and back across its chord ──
            const span = clamp(abs(local.x).div(0.5), 0.0, 1.0);
            const wing = pow(smoothstep(0.12, 1.0, span), 1.25);
            const chord = float(0.2).sub(local.z);
            const amp = float(mt.swim[0]).mul(beat);
            const y0 = wing.mul(amp).mul(sin(phase.sub(span.mul(mt.swim[1])).sub(chord.mul(mt.swim[2]))));
            const sp1 = clamp(abs(local.x.add(0.01)).div(0.5), 0.0, 1.0);
            const y1 = pow(smoothstep(0.12, 1.0, sp1), 1.25).mul(amp)
                .mul(sin(phase.sub(sp1.mul(mt.swim[1])).sub(chord.mul(mt.swim[2]))));
            const fx = y1.sub(y0).div(0.01);
            // Gliding, its wings are held out with a slight lift toward the tips.
            const glide = oneMinus(smoothstep(float(OCEAN_VISITOR_STROKE.glideAmp), float(0.75), beat));
            const lift = glide.mul(wing).mul(0.022);
            const heave = float(mt.swim[3]).mul(amp).negate().mul(sin(phase))
                .add(lift);
            const sgn = select(local.x.greaterThanEqual(0.0), float(1.0), float(-1.0));
            const tuck = sgn.mul(y0.mul(y0)).div(max(abs(positionGeometry.x), 0.06)).mul(0.5);
            const whip = sin(phase.mul(1.3).sub(s.mul(7.0))).mul(0.04).mul(beat).mul(smoothstep(0.45, 1.0, s))
                .mul(isPart(2));
            local.addAssign(vec3(whip.sub(tuck), y0.add(heave), 0.0));
            nrm.assign(normalize(vec3(nrm.x.sub(fx.mul(nrm.y)), nrm.y, nrm.z)));
        }).Else(() => {
            // ── The whale shark: the body wave side to side, growing toward the tail ──
            const amp = float(ws.swim[0]).mul(beat.mul(0.6).add(0.4));
            const wave = (x) => {
                const env = pow(clamp(x.sub(0.12).div(0.88), 0.0, 1.0), 1.6)
                    .sub(oneMinus(smoothstep(0.0, 0.35, x)).mul(ws.swim[3]));
                return env.mul(amp).mul(sin(phase.sub(x.mul(ws.swim[1]))));
            };
            const h = wave(s);
            const h2 = wave(s.add(0.01));
            local.addAssign(vec3(h, 0.0, 0.0));
            nrm.assign(rotY(nrm, atan(h2.sub(h).div(0.01)).negate()));
        });
        // Every body bends into its turn (nose and tail toward the inside of it).
        const bend = s.sub(0.4);
        local.subAssign(vec3(uTurn.mul(0.5).mul(bend).mul(bend), 0.0, 0.0));
        nrm.assign(rotY(nrm, atan(uTurn.mul(bend))));
        vNormalW.assign(normalize(modelWorldMatrix.mul(vec4(nrm, 0.0)).xyz));
        return local;
    })();

    material.colorNode = Fn(() => {
        const N = normalize(vNormalW).toVar();
        const restUp = attribute('normal', 'vec3').y;
        const skin = attribute('aSkin', 'vec4');
        const rp = positionGeometry;
        const toEye = cameraPosition.sub(positionWorld);
        const dist = length(toEye);
        const V = toEye.div(max(dist, 1e-3));
        const albedo = vec3(0.0).toVar();
        If(isRay, () => {
            const shade = smoothstep(mt.belly[3] - 0.28, mt.belly[3] + 0.28, restUp);
            albedo.assign(mix(vec3(...mt.belly.slice(0, 3)), vec3(...mt.back), shade));
            // White shoulders on the black back; gill slits and a few dark spots on the belly.
            albedo.assign(mix(albedo, vec3(...mt.a), skin.y));
            const slits = smoothstep(0.35, 0.5, sin(rp.z.mul(260.0)).mul(0.5).add(0.5));
            albedo.assign(mix(albedo, vec3(...mt.b), skin.z.mul(slits)));
        }).Else(() => {
            const shade = smoothstep(ws.belly[3] - 0.28, ws.belly[3] + 0.28, restUp);
            albedo.assign(mix(vec3(...ws.belly.slice(0, 3)), vec3(...ws.back), shade));
            // The spot rows wrap the flank, leaving the throat unmarked.
            // Keep an integral number of rows around the body. Fade
            // the pattern as its spacing approaches a pixel.
            const around = atan(rp.x, rp.y);
            const st = vec2(rp.z.mul(45.0), around.mul(38 / (2 * Math.PI))).add(64);
            const cell = floor(st);
            const f = fract(st);
            const jitter = vec2(hash21(cell), hash21(cell.add(17.3)));
            const spot = oneMinus(smoothstep(0.12, 0.28, length(f.sub(jitter.mul(0.38).add(0.31)))));
            const stripe = oneMinus(smoothstep(0.01, 0.082, abs(fract(st.x.mul(0.25)).sub(0.5))));
            const flank = smoothstep(-0.88, 0.0, restUp).mul(smoothstep(168, 62, dist));
            const marks = max(spot, stripe.mul(0.34)).mul(flank);
            albedo.assign(mix(albedo, vec3(0.82, 0.92, 0.85), marks.mul(0.82)));
            albedo.assign(mix(albedo, vec3(...ws.a), skin.y));
        });
        // The eye.
        albedo.assign(mix(albedo, vec3(0.006, 0.006, 0.008), skin.w));
        const ao = skin.x.mul(0.7).add(0.3);
        // THE DEEP'S LIGHT: from above (the surface) and scattered round. The belly the climb sees
        // is in the animal's own shadow; the light wraps its edges where they turn up to the sky.
        const fromAbove = clamp(N.y, 0.0, 1.0);
        const facing = clamp(abs(dot(N, V)), 0.0, 1.0);
        const rim = pow(oneMinus(facing), 2.4);
        // VISIBILITY (2026-11-03): the belly the climb looks up at is in the animal's own shadow,
        // so against the brighter water above it reads as a silhouette (blue on blue before: the
        // lit belly matched the water). The whale shark, a dark animal, always; the manta as the
        // eye looks steeply up at it from far below (near and level, its white belly still shows).
        const belly = smoothstep(0.15, -0.55, N.y);
        const lookUp = smoothstep(0.45, 0.85, V.y.negate());
        const shadowed = belly.mul(select(isRay, lookUp.mul(VISITOR_LOOK.mantaShade), float(VISITOR_LOOK.sharkShade)));
        const ambient = uWater.mul(1.7).mul(oneMinus(shadowed));
        const top = vec3(0.30, 0.70, 0.74).mul(uSurface);
        // A cool bounce from below models the broad belly. Keep its
        // centre in shadow and let sunlight skim the fins and shoulders.
        const side = clamp(N.x.mul(0.55).sub(N.z.mul(0.42)).add(0.47), 0, 1);
        const sheen = oceanSkinLight(positionWorld, uTime).mul(uSurface)
            .mul(side.mul(0.52).add(fromAbove.mul(0.67)).add(0.11));
        const bounce = vec3(0.048, 0.134, 0.164).mul(side.mul(0.88).add(0.19));
        const wrap = top.mul(fromAbove.mul(0.8).add(oneMinus(shadowed).mul(0.12)));
        const edge = rim.mul(clamp(N.y.add(0.83), 0, 1)).mul(uSurface);
        const lit = albedo.mul(ambient.add(wrap).add(bounce)).mul(ao)
            .add(vec3(0.42, 0.78, 0.84).mul(edge.mul(0.51)))
            .add(vec3(0.38, 0.76, 0.79).mul(sheen).mul(albedo.add(0.13)));
        // The water between it and the eye, and the fade-in from the blue. Seen from above the
        // surface (odyssey-through-surface.js) the water is only the path under the surface, and
        // what the water leaves of it is tinted and drawn over the sea at the share that shows.
        const seen = throughSurfaceNode(positionWorld, cameraPosition, seaLevel);
        const haze = smoothstep(26.0, 300.0, dist).mul(0.86);
        return mix(lit.mul(seen.tint), uWater, max(haze, oneMinus(uFade)));
    })();
    // TRANSPARENT since 2026-10-31, drawn just after the sea (renderOrder 1.5 on each mesh): from
    // above the surface it shows through the water at `share`; under it the share is 1 and the
    // pixels are as before. It still writes depth, so the motes and rays behind it stay hidden.
    material.opacityNode = throughSurfaceNode(positionWorld, cameraPosition, seaLevel).share;
    material.transparent = true;
    material.side = THREE.FrontSide;
    material.depthWrite = true;
    // Behind the 1->2 steam while it is up: it arrives there, never through it.
    material.depthNode = behindSteamDepth(positionWorld);
    // Its own colour-with-distance: scene fog is the chapter-profile lerp (the repo's fog trap).
    material.fog = false;
    return material;
}

/**
 * @param {object} opts
 * @param {number} opts.seaLevel world Y of the sea surface
 * @param {string} [opts.url]
 * (The water they haze into is the world's depth arc's, odyssey-ocean-depth.js.)
 */
export function createOceanVisitors({ seaLevel, url = OCEAN_VISITORS_URL }) {
    const group = new THREE.Group();
    group.name = 'odyssey-ocean-visitors';
    group.visible = false;
    const uWater = uniform(new THREE.Color(...oceanHazeColour(0)));
    const uSurface = uniform(0.5);
    const uTime = uniform(0);
    const material = createVisitorMaterial(uWater, uSurface, seaLevel, uTime);
    const actors = [];
    let ready = false;
    let loaded = false;
    const hazeColour = [0, 0, 0];
    const basis = new THREE.Matrix4();
    const vF = new THREE.Vector3();
    const vS = new THREE.Vector3();
    const vU = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const velocity = new THREE.Vector3();
    const pace = { share: 1, change: 0 };

    return {
        group,
        /** Fetch + parse only; no GPU work. */
        async load() {
            if (loaded) return true;
            if (typeof fetch !== 'function') return false;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const kinds = parseOceanVisitors(await response.arrayBuffer());
            OCEAN_VISITOR_CAST.forEach((cast) => {
                const body = kinds[cast.name];
                const path = OCEAN_ROAM[cast.name];
                if (!body || !path) return;
                const mesh = new THREE.Mesh(body.geometry, material);
                mesh.name = `odyssey-visitor-${cast.name}`;
                mesh.frustumCulled = false;
                mesh.scale.setScalar(cast.size);
                mesh.visible = false;
                // After the sea (1), before the fish (2), the rays (3) and the motes (4).
                mesh.renderOrder = 1.5;
                group.add(mesh);
                actors.push({
                    cast,
                    path,
                    mesh,
                    phase: path.phase,
                    fade: 0,
                    roam: {},
                    // The heading it swam last frame (`hasHeading` false until the first).
                    heading: { x: 0, y: 0, z: 1 },
                    hasHeading: false,
                    turn: 0,
                });
            });
            loaded = actors.length > 0;
            return loaded;
        },
        /** The board calls this after its live-loop compile landed; only then may it draw. */
        markReady() { ready = loaded; },
        get isLoaded() { return loaded; },
        get isReady() { return ready; },
        /**
         * @param {number} time seconds
         * @param {number} delta seconds
         * @param {THREE.Camera} camera
         * @param {number} submerged 0..1 (kept for the board's call; the eye's own height and
         *   what still shows through the surface decide since 2026-10-31)
         * @param {boolean} inChapter
         * @param {number} [presence] ocean-life presence from the world's 1->2 carry
         */
        update(time, delta, camera, submerged, inChapter, presence = 1) {
            const camY = camera?.position?.y ?? seaLevel;
            const life = Number.isFinite(presence) ? Math.min(Math.max(presence, 0), 1) : 1;
            const dt = Math.min(Math.max(Number.isFinite(delta) ? delta : 0, 0), 0.1);
            const eye = camera?.position ?? { x: 0, y: camY, z: 0 };
            let any = false;
            const depth = seaLevel - camY;
            // The water's colour at the eye's depth, from the world's own depth arc.
            uTime.value = time;
            uWater.value.setRGB(...oceanHazeColour(depth, hazeColour));
            uSurface.value = 0.35 + (0.65 * (1 - THREE.MathUtils.clamp(depth / 200, 0, 1)));
            actors.forEach((actor) => {
                const { cast, path, mesh } = actor;
                // Its place on its own route (the clock's, never the camera's), faint as it arrives.
                roamAt(path, time, mesh.position, velocity);
                // Drawn while the eye is in the water, and after the breach while it still shows
                // through the surface (odyssey-through-surface.js): it is passed, never switched off.
                const drawn = oceanLifeDrawn({
                    ready,
                    inChapter,
                    life,
                    eyeY: camY,
                    seaLevel,
                    seen: throughSurfaceShare(eye, mesh.position, seaLevel),
                });
                if (!drawn) {
                    // Out of the water and out of sight (or the chapter): it arrives afresh next time.
                    actor.roam = {};
                    actor.hasHeading = false;
                    mesh.visible = false;
                    return;
                }
                // Under a thick veil of the 1->2 steam it is already here when the steam clears.
                if (steamVeilWeight() > 0.3) actor.roam.arrive = 1;
                actor.fade = stepRoamArrival(actor.roam, dt) * life;
                mesh.userData.fade = actor.fade;
                mesh.visible = actor.fade > 0.01;
                if (!mesh.visible) return;
                any = true;
                // The stroke follows the route's pace; its phase is integrated on the CPU (never
                // clock x a changing rate). The manta flaps while it speeds up and glides while it
                // slows; the whale shark beats harder as it goes faster.
                roamPace(path, time, pace);
                let beat;
                let rate;
                if (cast.ray) {
                    const flap = mantaFlap(pace, path);
                    const S = OCEAN_VISITOR_STROKE;
                    beat = S.glideAmp + ((1 - S.glideAmp) * flap);
                    rate = S.glideRate + ((1 - S.glideRate) * flap);
                } else {
                    const k = 1 + (OCEAN_VISITOR_STROKE.paceBeat * (pace.share - 1));
                    beat = 0.85 * (0.8 + (0.2 * k));
                    rate = 0.94 * k;
                }
                actor.phase += (dt * Math.PI * 2 * rate) / cast.stroke;
                mesh.userData.swimPhase = actor.phase;
                mesh.userData.swimBeat = beat;
                // Heading from its velocity, mostly level (orientation from WORLD up).
                roamHeading(velocity, vF, actor.hasHeading ? actor.heading : { x: 0, y: 0, z: 1 });
                vF.normalize();
                // Turn: how fast the heading swings toward its side (per half second), eased.
                if (actor.hasHeading && dt > 0) {
                    const cross = (actor.heading.x * vF.z) - (actor.heading.z * vF.x);
                    const dotH = (actor.heading.x * vF.x) + (actor.heading.z * vF.z);
                    const turnRate = (Math.atan2(cross, dotH) / dt) * 0.5;
                    actor.turn += (turnRate - actor.turn) * (1 - Math.exp(-dt * 3));
                }
                actor.heading.x = vF.x;
                actor.heading.y = vF.y;
                actor.heading.z = vF.z;
                actor.hasHeading = true;
                vS.crossVectors(up, vF).normalize();
                vU.crossVectors(vF, vS).normalize();
                // Leans into the turn, easing into its limit (a hard clamp turned a corner there).
                const bankMax = cast.bankMax ?? 0.7;
                const bank = softLimit(actor.turn * (cast.ray ? 6.0 : 2.5), bankMax);
                // Bank: the up vector leans toward the inside of the turn.
                vU.multiplyScalar(Math.cos(bank)).addScaledVector(vS, -Math.sin(bank)).normalize();
                vS.crossVectors(vU, vF).normalize();
                basis.makeBasis(vS, vU, vF);
                mesh.quaternion.setFromRotationMatrix(basis);
                mesh.userData.swimTurn = softLimit(actor.turn * 4, 0.6);
            });
            group.visible = any;
        },
        dispose() {
            material.dispose();
            actors.forEach((a) => a.mesh.geometry.dispose());
            group.removeFromParent();
        },
    };
}
