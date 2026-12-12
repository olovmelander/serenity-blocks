/**
 * Ocean — the fish and the jellies.
 *
 *   school    thousands of neighbours in the moving volume sampled by ocean-school.js.
 *             Each finds its own heading, turn and reflection on the GPU, with the
 *             visiting animals and the shock of a landing diverting the flow locally.
 *   reef fish small bright fish that keep to the coral heads, each wandering round its own
 *             colony and darting into it when something lands close by.
 *   jellies   moon jellies hanging in the blue, their bells beating; at night their rims glow.
 *
 * A fish is one small mesh (nose along +z), drawn once per fish; its body bends as it swims.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    Loop,
    abs,
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    int,
    length,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    positionWorld,
    reflect,
    sin,
    smoothstep,
    step,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    SCARE_SPREAD, TAU, mulberry32, ocBackdrop, ocFog, ocLight, ocPart, ocPow4, ocPow8, ocThrough, ocLightRead, ocLightPoint,
} from './ocean-tsl.js';
import reefLoft from './assets/reef-fish.json';
import { SECTIONS, STRIDE } from './ocean-school.js';
import { Shape } from './ocean-reef.js';

// ── The fish ────────────────────────────────────────────────────────────────────

/**
 * A fish a unit long, nose at +z: a laterally flattened body and a forked tail.
 * aShape = (along: 0 at the nose → 1 at the tail's tip, how far up the flank: −1 belly → 1 back).
 */
export function fishShape({
    deep = 0.24, wide = 0.09, rings = 7, sides = 8,
} = {}) {
    const shape = new Shape();
    const grid = [];
    for (let j = 0; j <= rings; j++) {
        const s = j / rings;
        const along = s * 0.78;
        const z = 0.5 - along;
        const body = Math.sin(Math.PI * Math.min(1, s ** 0.62)) * (s < 0.98 ? 1 : 0.15) + 0.06;
        const ring = [];
        for (let k = 0; k < sides; k++) {
            const a = (k / sides) * TAU;
            const y = Math.cos(a) * deep * 0.5 * body;
            const x = Math.sin(a) * wide * 0.5 * body;
            const n = [Math.sin(a) / wide, Math.cos(a) / deep, 0.12];
            const len = Math.hypot(n[0], n[1], n[2]);
            ring.push(shape.vert([x, y, z], [n[0] / len, n[1] / len, n[2] / len], along, Math.cos(a)));
        }
        grid.push(ring);
    }
    const nose = shape.vert([0, 0, 0.53], [0, 0, 1], 0, 0);
    for (let k = 0; k < sides; k++) {
        const k1 = (k + 1) % sides;
        shape.tri(nose, grid[0][k], grid[0][k1]);
        for (let j = 0; j < rings; j++) shape.quad(grid[j][k], grid[j][k1], grid[j + 1][k1], grid[j + 1][k]);
    }
    // The tail: two lobes, flat and upright, seen from either side.
    const root = 0.5 - 0.78;
    [1, -1].forEach((face) => {
        const n = [face, 0, 0];
        const a = shape.vert([0, 0.012, root + 0.01], n, 0.8, 0.1);
        const b = shape.vert([0, -0.012, root + 0.01], n, 0.8, -0.1);
        const top = shape.vert([0, deep * 0.62, -0.5], n, 1, 1);
        const notch = shape.vert([0, 0, -0.4], n, 0.92, 0);
        const bottom = shape.vert([0, -deep * 0.62, -0.5], n, 1, -1);
        shape.tri(a, top, notch);
        shape.tri(b, notch, bottom);
        shape.tri(a, notch, b);
    });
    return shape;
}

/**
 * A fish's place in the world from its centre, heading and local vertex, with its body bent:
 * returns { position, normal } nodes. `beat` = the swim's phase, `amp` how hard it swims.
 */
const placeFish = (centre, heading, local, normal, along, beat, amp, roll = null) => {
    // The body bends from the head back, more toward the tail.
    const bend = sin(beat.sub(along.mul(5.5))).mul(along.mul(along)).mul(amp);
    const bent = vec3(local.x.add(bend), local.y, local.z);
    const f = normalize(heading.add(vec3(0.0, 0.0, 1e-5)));
    const level = normalize(cross(vec3(0.0, 1.0, 0.0), f).add(vec3(1e-4, 0.0, 0.0)));
    const plumb = cross(f, level);
    // Rolled about its own heading: a flank turned up to the sky is a mirror full of light.
    const right = roll ? level.mul(cos(roll)).add(plumb.mul(sin(roll))) : level;
    const up = roll ? plumb.mul(cos(roll)).sub(level.mul(sin(roll))) : plumb;
    const position = centre.add(right.mul(bent.x)).add(up.mul(bent.y)).add(f.mul(bent.z));
    // (The bend turns the flank a little: enough for the glints to ripple down the body.)
    const turn = cos(beat.sub(along.mul(5.5))).mul(along).mul(amp).mul(2.5);
    const n = vec3(normal.x, normal.y, normal.z.sub(normal.x.mul(turn)));
    const world = normalize(right.mul(n.x).add(up.mul(n.y)).add(f.mul(n.z)));
    return { position, normal: world };
};

/**
 * How far the startles in the water push a point (world): each spreads from where it began,
 * reaches the point, pushes it away for a breath and lets it drift back.
 */
const scarePush = (u, P, gain) => {
    const push = vec3(0.0).toVar();
    Loop({
        start: int(0), end: int(u.counts.w), type: 'int', condition: '<', name: 'sc',
    }, ({ sc }) => {
        const A = u.scares.element(sc.mul(2));
        const B = u.scares.element(sc.mul(2).add(1));
        const away = P.sub(A.xyz);
        const d = max(length(away), 0.15);
        const age = u.time.sub(A.w).sub(d.div(SCARE_SPREAD)).toVar();
        const env = float(1.0).sub(exp(max(age, 0.0).div(-0.07))).mul(exp(max(age.sub(0.35), 0.0).div(-0.8))).mul(step(0.0, age));
        const reach = float(1.0).sub(smoothstep(B.y.mul(0.3), B.y, d));
        push.addAssign(away.div(d).mul(env).mul(reach).mul(B.x)
            .mul(gain));
    });
    return push;
};

/**
 * Draft around the actual bodies of passing giants. Deflect before reaching the skin, and
 * turn into the two lanes. The displacement falls away downstream so they close up again.
 */
const avoidGiants = (u, centre, heading) => {
    Loop({
        start: int(0), end: int(u.counts2.z), type: 'int', condition: '<', name: 'visitor',
    }, ({ visitor }) => {
        const animal = u.obstacles.element(visitor.mul(2));
        const axis = u.obstacles.element(visitor.mul(2).add(1));
        const rel = centre.sub(animal.xyz).toVar();
        const along = clamp(dot(rel, axis.xyz), axis.w.negate(), axis.w);
        const delta = rel.sub(axis.xyz.mul(along)).add(vec3(0.0, 0.001, 0.0)).toVar();
        const d = max(length(delta), 0.001).toVar();
        const normal = delta.div(d).toVar();
        const pad = max(animal.w.add(1.7).sub(d), 0.0).toVar();
        const deflect = normal.mul(pad.mul(pad).div(animal.w.add(3.4))).toVar();
        heading.addAssign(deflect.mul(max(dot(heading, normal).negate(), 0.0)));
        centre.addAssign(deflect);
    });
};

// ── The silver school ───────────────────────────────────────────────────────────

/**
 * @param {object} u
 * @param {number} count
 * @param {{ glints?: boolean }} [options]
 */
export function createSchool(u, count, { glints = true } = {}) {
    const n = Math.max(1, count);
    const shape = fishShape({
        deep: 0.235, wide: 0.104, rings: 4, sides: 5,
    });
    const base = shape.geometry(false);
    const geometry = new THREE.InstancedBufferGeometry();
    Object.keys(base.attributes).forEach((k) => geometry.setAttribute(k, base.attributes[k]));
    geometry.setIndex(base.index);
    const data = new Float32Array(n * 4);
    const rand = mulberry32(7307);
    for (let i = 0; i < n; i++) {
        // Stable neighbours through every change of course. A dense core with loose outriders.
        const s = (i + rand()) / n;
        const bearing = rand() * TAU;
        const r = Math.sqrt(rand()) * (0.72 + 0.54 * rand());
        data.set([s, r * Math.cos(bearing), r * Math.sin(bearing), rand()], i * 4);
    }
    geometry.setAttribute('aFish', new THREE.InstancedBufferAttribute(data, 4));
    geometry.instanceCount = n;

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'OceanSchool';
    material.fog = false;
    material.toneMapped = false;
    const aFish = attribute('aFish', 'vec4');
    const aShape = attribute('aShape', 'vec2');
    const vNormal = varying(vec3(0.0, 1.0, 0.0), 'vSchoolN');
    const vUp = varying(aShape.y, 'vSchoolUp');

    const vFlash = varying(vec4(0.0), 'vSchoolFlash');
    material.positionNode = Fn(() => {
        const seed = aFish.w;
        const slice = aFish.x.mul(SECTIONS - 0.001).toVar();
        const at = int(floor(slice)).mul(STRIDE).toVar();
        const read = (offset) => mix(
            u.spine.element(at.add(offset)),
            u.spine.element(at.add(STRIDE + offset)),
            fract(slice),
        ).toVar();
        const path = read(0);
        const forward = read(1);
        const across = read(2);
        const up = read(3);
        const t = u.drift;
        const split = smoothstep(-0.2, 0.2, aFish.z).mul(2.0).sub(1.0).mul(across.w);
        const local = aFish.yz;
        const wander = vec3(
            sin(t.mul(1.17).add(seed.mul(62.0))),
            cos(t.mul(0.89).add(seed.mul(51.0))),
            sin(t.mul(0.77).add(seed.mul(38.0))),
        ).toVar();
        const centre = path.xyz.add(across.xyz.mul(local.x)).add(up.xyz.mul(local.y))
            .add(vec3(0.0, split, split.mul(0.76))).add(wander.mul(up.w.mul(1.6).add(0.18)))
            .toVar();
        const push = scarePush(u, centre, 1.28).toVar();
        centre.addAssign(push);
        const heading = forward.xyz.add(wander.mul(0.065)).add(push.mul(0.58))
            .add(vec3(0.0, split.mul(0.1), local.x.mul(0.15))).toVar();
        avoidGiants(u, centre, heading);
        // Compress the near edge of a bank smoothly, keeping the closest fish
        // a couple of metres from the eye even under overlapping startles.
        const near = max(centre.z.sub(5.85), 0.0).toVar();
        centre.z.subAssign(near.mul(near).div(near.add(1.95)));
        const size = seed.mul(0.195).add(0.225);
        // Phase is integrated as excitement changes. Multiplying the whole clock by the
        // instantaneous rate would make the tail jump on every event late in a run.
        const beat = u.school.x.add(seed.mul(29.0)).add(local.x.mul(2.0));
        const roll = path.w.add(local.y.mul(0.21)).add(wander.y.mul(0.16)).add(push.y.mul(0.24));
        const fish = placeFish(
            centre,
            heading,
            positionGeometry.mul(size),
            attribute('normal', 'vec3'),
            aShape.x,
            beat,
            u.school.y.mul(0.052).add(0.098).mul(size),
            roll,
        );
        vNormal.assign(fish.normal);
        const bank = roll.mul(1.35).add(wander.x.mul(0.14));
        vFlash.assign(vec4(forward.w, local.y, seed, bank));
        return fish.position;
    })();
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const N = normalize(vNormal).toVar();
        const view = normalize(P.sub(cameraPosition)).toVar();
        const R = reflect(view, N).toVar();
        const back = smoothstep(0.02, 0.72, vUp);
        const flank = float(1.0).sub(smoothstep(0.22, 0.9, abs(vUp)));
        const net = ocLightRead(u, ocLightPoint(u, P));
        const glitter = net.g.mul(0.75).add(net.r.mul(0.38)).add(0.25);
        const individual = vFlash.z.mul(0.52).add(0.68);
        // Dark cobalt backs and a shaded heart to the shoal. Only the facets turned up into
        // the bright window can burn silver. A travelling bank sweeps that reflection through.
        const facing = smoothstep(0.08, 0.91, R.y);
        const silver = mix(vec3(0.055, 0.14, 0.21), vec3(0.006, 0.023, 0.048), back);
        const lamella = flank.mul(individual).mul(vFlash.y.mul(0.25).add(0.8));
        // A broad reflection down the lateral line survives when the scales are subpixel.
        const broad = smoothstep(0.32, 0.83, vFlash.w.add(vFlash.z.mul(0.27)).add(0.09));
        const line = float(1.0).sub(smoothstep(0.04, 0.36, abs(vUp.add(0.12))));
        const band = line.mul(0.22).add(broad.mul(0.85)).mul(vFlash.x.mul(0.85).add(0.36));
        const lift = facing.mul(facing).mul(vFlash.x.mul(1.65).add(0.65)).add(band)
            .mul(glitter.add(0.18))
            .mul(u.school.z.mul(0.65).add(1.0))
            .mul(u.school.w.mul(0.48).add(0.52));
        const sky = u.horizon.mul(0.72).add(u.sun.mul(0.67)).add(u.glow.mul(u.night).mul(0.5));
        const col = silver.mul(u.ambient.mul(1.55)).add(sky.mul(lamella).mul(lift)).toVar();
        if (glints) {
            const g = ocPow8(clamp(dot(R, u.sunDir), 0.0, 1.0));
            const spark = ocPow4(g).mul(4.5).add(g.mul(0.55)).mul(individual);
            const prism = cos(vec3(0.0, 2.094, 4.189).add(P.y.mul(1.65)).add(u.drift)).mul(0.48).add(0.52);
            const key = mix(u.sun, prism.mul(2.3), u.prism);
            col.addAssign(key.mul(ocPow4(broad).mul(vFlash.x).mul(line).mul(1.95)).mul(u.school.w));
            col.addAssign(key.mul(spark).mul(glitter).mul(u.school.w).mul(float(1.0).sub(back.mul(0.7))));
        }
        const tail = smoothstep(0.75, 0.88, aShape.x);
        const eye = length(vec2(aShape.x.sub(0.157), vUp.sub(0.18).mul(0.113)));
        const ring = float(1).sub(smoothstep(0.029, 0.044, eye));
        col.addAssign(sky.mul(ring.mul(0.21)));
        col.mulAssign(smoothstep(0.019, 0.028, eye).mul(0.97).add(0.03));
        col.mulAssign(float(1.0).sub(tail.mul(0.51)).mul(u.breath));
        const dist = length(P.sub(cameraPosition));
        // A broadside close to the eye still has a dark back and a silver belly.
        const near = float(1.0).sub(smoothstep(3.0, 10.0, dist));
        col.divAssign(max(col.g.sub(0.5), 0.0).mul(near).mul(0.24).add(1.0));
        return vec4(mix(ocBackdrop(u, view), col, ocThrough(u, dist.mul(0.71))), 1.0);
    })();
    const part = ocPart('OceanSchool', geometry, material, 7);
    part.count = n;
    part.triangles = shape.triangles;
    return part;
}

// ── Reef fish ───────────────────────────────────────────────────────────────────

/** Blender loft in ten-thousandths of a body length. The five fin webs are in hundredths,
 * with a pair of vertices for each fin ray. Their spare coordinates give part and flex. */
export function reefFishShape() {
    const shape = new Shape();
    const vertex = (p, n, fin = 0, flex = 0) => {
        const magnitude = Math.hypot(...n);
        return shape.vert(p, n.map((v) => v / magnitude), 0.5 - p[2], p[1] / 0.17, fin, flex);
    };
    reefLoft.vertices.forEach((v) => vertex(v.slice(0, 3).map((x) => x / 10000), v.slice(3)));
    reefLoft.faces.forEach(([a, b, c]) => shape.tri(a, b, c));
    reefLoft.fins.forEach((rays, fin) => {
        for (const sign of [-1, 1]) {
            const normal = fin < 3 ? [sign, 0, 0] : [sign * (fin === 3 ? -1 : 1), sign * 0.1, sign * 0.72];
            let prev;
            rays.forEach((ray) => {
                const a = vertex(ray.slice(0, 3).map((x) => x / 100), normal, fin + 1);
                const b = vertex(ray.slice(3).map((x) => x / 100), normal, fin + 1, 1);
                if (prev) shape.quad(prev[0], prev[1], b, a);
                prev = [a, b];
            });
        }
    });
    return shape;
}

/** Liveries: (back, belly, band) and how deep the body is. */
const LIVERIES = Object.freeze([
    {
        back: [0.95, 0.75, 0.04], belly: [1.0, 0.86, 0.2], band: [0.95, 0.75, 0.04], deep: 0.5,
    }, // tang
    {
        back: [0.03, 0.18, 0.75], belly: [0.15, 0.55, 1.0], band: [0.15, 0.55, 1.0], deep: 0.3,
    }, // chromis
    {
        back: [0.95, 0.3, 0.42], belly: [1.0, 0.55, 0.45], band: [0.95, 0.3, 0.42], deep: 0.32,
    }, // anthias
    {
        back: [1.0, 0.105, 0.006], belly: [1.0, 0.32, 0.014], band: [0.95, 0.95, 0.92], deep: 0.36,
    }, // clownfish
]);

/**
 * @param {object} u
 * @param {Array<{x:number,y:number,z:number,seed:number,hue:number,cover:number[]}>} homes
 */
export function createReefFish(u, homes) {
    const n = Math.max(1, homes.length);
    const shape = reefFishShape();
    const base = shape.geometry(true);
    const geometry = new THREE.InstancedBufferGeometry();
    Object.keys(base.attributes).forEach((k) => geometry.setAttribute(k, base.attributes[k]));
    geometry.setIndex(base.index);
    const home = new Float32Array(n * 4);
    const cover = new Float32Array(n * 4);
    homes.forEach((h, i) => {
        home.set([h.x, h.y, h.z, h.seed], i * 4);
        cover.set([h.cover[0], h.cover[1], h.cover[2], h.hue], i * 4);
    });
    if (!homes.length) home.set([0, -50, 0, 0], 0);
    geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 4));
    geometry.setAttribute('aCover', new THREE.InstancedBufferAttribute(cover, 4));
    geometry.instanceCount = n;

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'OceanReefFish';
    material.fog = false;
    material.toneMapped = false;
    const aHome = attribute('aHome', 'vec4');
    const aCover = attribute('aCover', 'vec4');
    const aShape = attribute('aShape', 'vec2');
    const vNormal = varying(vec3(0.0, 1.0, 0.0), 'vReefFishN');
    const vUp = varying(aShape.y, 'vReefFishUp');
    const vAlong = varying(aShape.x, 'vReefFishAlong');
    const vHue = varying(aCover.w, 'vReefFishHue');
    const pick = (hue, key) => {
        const c = (i) => vec3(...LIVERIES[i][key]);
        return mix(mix(mix(c(0), c(1), step(0.5, hue)), c(2), step(1.5, hue)), c(3), step(2.5, hue));
    };
    material.positionNode = Fn(() => {
        const seed = aHome.w;
        const t = u.drift;
        const rate = seed.mul(0.37).add(0.37);
        // Each wanders round its own colony on a slow figure, turning to face the way it goes.
        const ph = t.mul(rate).add(seed.mul(TAU)).toVar();
        const clown = step(2.5, aCover.w);
        const reach = seed.mul(0.64).add(0.54).mul(float(1.0).sub(clown.mul(0.38)));
        const wander = vec3(sin(ph).mul(reach), sin(ph.mul(1.7)).mul(0.22), sin(ph.mul(2.0).add(1.0)).mul(reach.mul(0.6)));
        const dWander = vec3(cos(ph).mul(reach), cos(ph.mul(1.7)).mul(0.37), cos(ph.mul(2.0).add(1.0)).mul(reach.mul(1.2)));
        const homeW = vec3(aHome.x.mul(u.squeeze), aHome.y, aHome.z);
        const coverW = vec3(aCover.x.mul(u.squeeze), aCover.y, aCover.z);
        const free = homeW.add(wander).toVar();
        // Startled: it darts into its colony, holds there, and comes out again.
        const fright = float(0.0).toVar();
        Loop({
            start: int(0), end: int(u.counts.w), type: 'int', condition: '<', name: 'rf',
        }, ({ rf }) => {
            const A = u.scares.element(rf.mul(2));
            const B = u.scares.element(rf.mul(2).add(1));
            const d = max(length(free.sub(A.xyz)), 0.15);
            const age = u.time.sub(A.w).sub(d.div(SCARE_SPREAD)).toVar();
            const env = float(1.0).sub(exp(max(age, 0.0).div(-0.06))).mul(exp(max(age.sub(0.9), 0.0).div(-1.1))).mul(step(0.0, age));
            fright.assign(max(fright, env.mul(float(1.0).sub(smoothstep(B.y.mul(0.4), B.y.mul(1.3), d))).mul(min1(B.x))));
        });
        const centre = mix(free, coverW, fright.mul(0.85));
        const heading = normalize(mix(dWander, coverW.sub(free), fright).add(vec3(1e-3, 0.0, 0.0)));
        const size = seed.mul(0.14).add(0.16).add(clown.mul(0.11));
        const deep = mix(mix(
            mix(float(LIVERIES[0].deep), float(LIVERIES[1].deep), step(0.5, aCover.w)),
            float(LIVERIES[2].deep),
            step(1.5, aCover.w),
        ), float(LIVERIES[3].deep), step(2.5, aCover.w));
        const beat = t.mul(9.0).add(seed.mul(TAU));
        const local = positionGeometry.mul(vec3(1.0, deep.div(0.34), 1.0)).toVar();
        const stroke = sin(beat.mul(0.65)).mul(uv().y).mul(step(3.5, uv().x));
        local.x.addAssign(stroke.mul(local.x).mul(0.38));
        local.z.addAssign(stroke.mul(0.044));
        const bank = sin(ph.mul(2.0)).mul(0.19).add(fright.mul(0.31));
        const amp = fright.mul(0.095).add(0.11).mul(size);
        const fish = placeFish(centre, heading, local.mul(size), attribute('normal', 'vec3'), aShape.x, beat, amp, bank);
        vNormal.assign(fish.normal);
        return fish.position;
    })();
    material.colorNode = Fn(() => {
        const P = positionWorld;
        const N = normalize(vNormal);
        const flank = clamp(vUp.mul(0.5).add(0.5), 0.0, 1.0);
        const albedo = mix(pick(vHue, 'belly'), pick(vHue, 'back'), smoothstep(0.3, 0.8, flank)).toVar();
        const fin = step(0.5, uv().x);
        const finEdge = smoothstep(0.58, 0.83, uv().y).mul(fin);
        const clown = step(2.5, vHue);
        const ink = vec3(0.009, 0.013, 0.025);
        // Unequal, ink-edged saddles. The middle bar hooks forward below the shoulder.
        const first = abs(vAlong.sub(0.236).sub(vUp.mul(0.034))).sub(0.048);
        const second = abs(vAlong.sub(0.5).add(ocPow4(float(1.0).sub(min(abs(vUp), 1.0))).mul(0.061))).sub(0.066);
        const third = abs(vAlong.sub(0.71)).sub(0.033);
        const stripe = min(min(first, second), third);
        const body = float(1.0).sub(fin);
        const border = float(1.0).sub(smoothstep(0.014, 0.032, stripe)).mul(body);
        const white = float(1.0).sub(smoothstep(-0.012, 0.005, stripe)).mul(body);
        const rays = sin(vAlong.mul(128.0).add(vUp.mul(7.0))).mul(0.1).add(0.87);
        albedo.mulAssign(mix(float(1.0), rays, fin));
        albedo.assign(mix(albedo, ink, max(border.mul(clown), finEdge.mul(clown.mul(0.65).add(0.34)))));
        albedo.assign(mix(albedo, pick(vHue, 'band'), white.mul(clown)));
        // A lemon tail on the blue fish, a rose cheek on the anthias.
        const blue = step(0.5, vHue).mul(float(1.0).sub(step(1.5, vHue)));
        albedo.assign(mix(albedo, vec3(1.0, 0.65, 0.025), blue.mul(smoothstep(0.71, 0.82, vAlong))));
        const cheek = step(1.5, vHue).sub(clown).mul(float(1.0).sub(smoothstep(0.18, 0.35, vAlong)));
        albedo.assign(mix(albedo, vec3(1.0, 0.13, 0.24), cheek));
        const pupil = vec2(vAlong.sub(0.127), vUp.sub(0.28).mul(0.17));
        const eye = length(pupil);
        albedo.assign(mix(albedo, vec3(1.0, 0.66, 0.18), float(1.0).sub(smoothstep(0.046, 0.057, eye))));
        albedo.assign(mix(albedo, ink, float(1.0).sub(smoothstep(0.03, 0.043, eye))));
        const lit = ocLight(u, { N, P, wrap: 0.54 });
        const view = normalize(P.sub(cameraPosition));
        const sheen = ocBackdrop(u, reflect(view, N)).mul(0.16).mul(smoothstep(0.042, 0.07, eye));
        // Their colour is their own: a little of it glows in the blue.
        const catchlight = float(1.0).sub(smoothstep(0.006, 0.019, length(pupil.add(vec2(0.013, -0.013)))));
        const col = albedo.mul(lit.add(0.41)).add(sheen).add(u.horizon.mul(catchlight)).mul(u.breath.mul(0.4).add(0.6));
        return vec4(ocFog(u, col, P), 1.0);
    })();
    const part = ocPart('OceanReefFish', geometry, material, 7);
    part.count = homes.length;
    return part;
}

/** min(x, 1) for a node (the scare's strength may exceed 1). */
function min1(x) {
    return clamp(x, 0.0, 1.0);
}

// ── Moon jellies ────────────────────────────────────────────────────────────────

/**
 * A moon jelly half a metre across: a bell with a frilled rim, four oral arms and a fringe of
 * tentacles. aShape = (part: 0 bell, 1 arm, 2 tentacle; how far down it: 0 at the crown).
 */
export function jellyShape(seed = 5) {
    const rand = mulberry32(seed);
    const shape = new Shape();
    const RINGS = 6;
    const SIDES = 28;
    const rows = [];
    for (let j = 0; j <= RINGS; j++) {
        const lat = (j / RINGS) * (Math.PI / 2) * 1.05;
        const row = [];
        for (let k = 0; k < SIDES; k++) {
            const a = (k / SIDES) * TAU;
            const frill = 1 + 0.065 * (j / RINGS) ** 4 * Math.sin(a * 8);
            const r = Math.sin(lat) * 0.5 * frill;
            const y = Math.cos(lat) * 0.3 + 0.019 * (j / RINGS) ** 5 * Math.cos(a * 8);
            row.push(shape.vert([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * Math.sin(lat), Math.cos(lat), Math.sin(a) * Math.sin(lat)], 0, j / RINGS, a / TAU, 0));
        }
        rows.push(row);
    }
    const crown = shape.vert([0, 0.3, 0], [0, 1, 0], 0, 0, 0, 0);
    for (let k = 0; k < SIDES; k++) {
        const k1 = (k + 1) % SIDES;
        shape.tri(crown, rows[0][k], rows[0][k1]);
        for (let j = 0; j < RINGS; j++) shape.quad(rows[j][k], rows[j][k1], rows[j + 1][k1], rows[j + 1][k]);
    }
    // Ribbons hanging from under the bell: four oral arms, and a fringe of fine tentacles.
    const ribbon = (x, z, drop, width, part, steps, angle) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        let prev = null;
        for (let i = 0; i <= steps; i++) {
            const f = i / steps;
            const y = -f * drop;
            const w = width * (1 - 0.7 * f);
            const a = shape.vert([x - s * w, y, z + c * w], [c, 0, s], part, f, angle / TAU, f);
            const b = shape.vert([x + s * w, y, z - c * w], [c, 0, s], part, f, angle / TAU, f);
            if (prev) {
                shape.quad(prev[0], prev[1], b, a);
            }
            prev = [a, b];
        }
    };
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        ribbon(Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.53 + rand() * 0.27, 0.065, 1, 8, a + Math.PI / 2);
    }
    for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        ribbon(Math.cos(a) * 0.49, Math.sin(a) * 0.49, 0.39 + rand() * 0.45, 0.007, 2, 5, a + Math.PI / 2);
    }
    return shape;
}

/**
 * @param {object} u
 * @param {number} count
 */
export function createJellies(u, count) {
    const n = Math.max(1, count);
    const shape = jellyShape();
    const base = shape.geometry(true);
    const geometry = new THREE.InstancedBufferGeometry();
    Object.keys(base.attributes).forEach((k) => geometry.setAttribute(k, base.attributes[k]));
    geometry.setIndex(base.index);
    const data = new Float32Array(n * 4);
    const rand = mulberry32(1203);
    let placed = 0;
    let guard = 0;
    while (placed < n && guard < 400) {
        guard += 1;
        const side = placed % 2 ? 1 : -1;
        const close = placed < 2;
        const x = side * (close ? 5.2 : 5 + rand() * 12);
        const z = close ? 1.4 - placed * 1.9 : -4 - rand() * 21;
        const y = close ? 4.7 + placed * 1.5 : 4.5 + rand() * 7;
        data.set([x, y, z, rand()], placed * 4);
        placed += 1;
    }
    if (count <= 0) data.set([0, -50, 0, 0], 0);
    geometry.setAttribute('aJelly', new THREE.InstancedBufferAttribute(data, 4));
    geometry.instanceCount = n;

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'OceanJellies';
    material.transparent = true;
    material.blending = THREE.AdditiveBlending;
    material.premultipliedAlpha = true;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.fog = false;
    material.toneMapped = false;
    material.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
    const aJelly = attribute('aJelly', 'vec4');
    const aShape = attribute('aShape', 'vec2');
    const vNormal = varying(vec3(0.0, 1.0, 0.0), 'vJellyN');
    const vPart = varying(aShape.x, 'vJellyPart');
    const vDown = varying(aShape.y, 'vJellyDown');
    const vPulse = varying(float(0.0), 'vJellyPulse');
    material.positionNode = Fn(() => {
        const seed = aJelly.w;
        const t = u.drift;
        // The bell beats: a quick squeeze, a slow open.
        const beat = fract(t.mul(seed.mul(0.15).add(0.38)).add(seed));
        const squeeze = smoothstep(0.0, 0.18, beat).mul(float(1.0).sub(smoothstep(0.25, 0.95, beat)));
        vPulse.assign(squeeze);
        const p = positionGeometry.toVar();
        const isBell = float(1.0).sub(step(0.5, aShape.x));
        const narrow = float(1.0).sub(squeeze.mul(0.25).mul(aShape.y));
        p.x.mulAssign(mix(float(1.0), narrow, isBell));
        p.z.mulAssign(mix(float(1.0), narrow, isBell));
        p.y.addAssign(squeeze.mul(0.05).mul(isBell).mul(aShape.y));
        // What hangs below trails behind the beat, swaying.
        const trail = aShape.y.mul(float(1.0).sub(isBell));
        // Tentacle roots follow the contracting rim. The squeeze travels down the fringe.
        const tuck = step(1.5, aShape.x).mul(squeeze).mul(float(1.0).sub(trail)).toVar();
        p.x.mulAssign(float(1.0).sub(tuck.mul(0.25)));
        p.z.mulAssign(float(1.0).sub(tuck.mul(0.25)));
        p.y.addAssign(tuck.mul(0.05));
        p.x.addAssign(sin(t.mul(1.3).add(uv().x.mul(TAU)).add(trail.mul(3.0))).mul(trail).mul(0.07));
        p.z.addAssign(cos(t.mul(1.1).add(uv().x.mul(TAU)).add(trail.mul(2.6))).mul(trail).mul(0.07));
        p.y.addAssign(squeeze.mul(trail).mul(0.06));
        // It drifts up on each beat and sinks between, on a long slow wander.
        const drift = vec3(
            sin(t.mul(0.05).add(seed.mul(20.0))).mul(1.5).add(u.current.mul(sin(t.mul(0.02).add(seed)).mul(2.0))),
            sin(t.mul(0.07).add(seed.mul(9.0))).mul(1.4),
            cos(t.mul(0.045).add(seed.mul(13.0))).mul(1.5),
        );
        const size = seed.mul(0.37).add(0.83);
        const tilt = sin(t.mul(0.2).add(seed.mul(7.0))).mul(0.25);
        const leaned = vec3(p.x, p.y.mul(cos(tilt)).sub(p.z.mul(sin(tilt))), p.z.mul(cos(tilt)).add(p.y.mul(sin(tilt))));
        const face = attribute('normal', 'vec3');
        vNormal.assign(vec3(
            face.x,
            face.y.mul(cos(tilt)).sub(face.z.mul(sin(tilt))),
            face.z.mul(cos(tilt)).add(face.y.mul(sin(tilt))),
        ));
        const jet = sin(beat.mul(TAU).sub(1.16)).mul(0.087);
        return vec3(aJelly.x.mul(u.squeeze), aJelly.y.add(jet), aJelly.z).add(drift).add(leaned.mul(size));
    })();
    material.outputNode = Fn(() => {
        const P = positionWorld;
        const view = normalize(P.sub(cameraPosition));
        const N = normalize(vNormal);
        const edge = float(1.0).sub(abs(dot(N, view)));
        const isBell = float(1.0).sub(step(0.5, vPart));
        // Glass: what shows is the rim, catching the light from above.
        const above = clamp(N.y.mul(0.5).add(0.5), 0.0, 1.0);
        const glass = u.shallow.mul(0.5).add(u.sun.mul(above).mul(0.18)).mul(ocPow4(edge).mul(1.6).add(0.06));
        // The four rings of the gonads, rose through the bell.
        const radial = abs(positionGeometry.xz);
        const petals = length(radial.sub(vec2(0.104)));
        const ring = exp(abs(petals.sub(0.082)).mul(-56.0)).mul(isBell);
        const spokes = ocPow8(clamp(cos(uv().x.mul(TAU * 14)), 0.0, 1.0));
        const veins = spokes.mul(isBell).mul(smoothstep(0.25, 0.9, vDown)).mul(0.42);
        const rose = vec3(1.0, 0.29, 0.54).mul(ring.add(veins)).mul(vPulse.mul(0.35).add(0.54));
        // At night the rim glows, flaring as the bell beats.
        const rim = smoothstep(0.75, 1.0, vDown).mul(isBell).add(float(1.0).sub(isBell).mul(0.4));
        const lace = smoothstep(0.78, 0.98, vDown).mul(isBell);
        const hue = mix(vec3(0.47, 0.82, 1.0), vec3(1.0, 0.3, 0.56), vPulse.mul(0.45).add(lace.mul(0.52)));
        const glow = hue.mul(rim).mul(u.night.mul(0.52).add(u.fluor.mul(0.19)).add(0.17)).mul(vPulse.mul(1.3).add(0.63));
        const parts = mix(float(0.5), float(1.0), isBell);
        const seen = exp(length(P.sub(cameraPosition)).mul(-0.045));
        const col = glass.mul(parts).add(rose).add(glow.mul(1.4));
        return vec4(col.mul(seen).mul(u.breath), 0.0);
    })();
    const part = ocPart('OceanJellies', geometry, material, 66);
    part.count = count;
    return part;
}
