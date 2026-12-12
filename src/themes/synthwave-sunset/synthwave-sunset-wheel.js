/**
 * Synthwave Sunset — the ferris wheel at the end of the pier, standing in front of the setting
 * sun so the sun shows through its spokes.
 *
 * Two draws:
 *   1. The STRUCTURE: A-frame legs and axle (static), two rims with their spokes, an inner ring,
 *      the trusses between the rims and the hub (turning), and the cabins (carried round, always
 *      hanging upright). One merged mesh; the vertex stage turns what turns, by `aWheel.x` (the
 *      kind) and the wheel's angle. Dark painted steel backlit by the sunset, warmed near the
 *      bulbs; the cabins are pastel with lit windows, and the inner ring is a neon tube.
 *   2. The BULBS: one instanced additive draw of camera-facing quads, sized in metres with a
 *      floor of about one buffer pixel, so far bulbs never vanish or shimmer, and dimmed by the
 *      area they had to grow by, so a far wheel is not brighter than a near one. Their light runs
 *      programmes (warm steady, chases, sparkle) that gameplay can colour (step 5).
 *
 * Both draw on the mirror layer as well, so the sea and the wet sand reflect them.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    atan,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    clamp,
    cos,
    dot,
    exp,
    float,
    fract,
    length,
    max,
    min,
    mix,
    modelViewMatrix,
    modelWorldMatrix,
    normalGeometry,
    normalize,
    positionGeometry,
    positionWorld,
    pow,
    screenSize,
    select,
    sin,
    smoothstep,
    step,
    uv,
    varying,
    vec2,
    vec3,
    vec4,
    pow3,
} from 'three/tsl';
import { rgb, swHash11 } from './synthwave-sunset-tsl.js';
import {
    PIER, WHEEL, pierFrame, wheelWorldPosition,
} from './synthwave-sunset-layout.js';
import {
    box, makeOut, pierProp, ringPoints, strut, toGeometry, tube,
} from './synthwave-sunset-geo.js';
import { flatVarying } from '../shared/flat-varying.js';

export { WHEEL };

/**
 * The inner neon ring's colours (scene-linear, HDR): pink and mint, and the blue-violet the ring
 * turns through between them (pink and mint stand almost opposite on the colour wheel, so the
 * way round has to be named: a straight mix is a pale grey-white, the other way round is amber).
 * The world melts the ring along them into u.wheelNeon.
 */
export const NEON_RING = Object.freeze([[0xff229e, 4.7], [0x923bff, 4.5], [0x34ffdb, 3.8]].map(([hex, k]) => {
    const c = new THREE.Color(hex);
    return Object.freeze([c.r * k, c.g * k, c.b * k]);
}));

const KIND = {
    static: 0, turning: 1, cabin: 2, neon: 3,
};

/** Build the structure in the wheel's local frame: plane = xy, axle = z, hub at the origin. */
function buildStructure() {
    const out = makeOut();
    const { radius: R, depth: D } = WHEEL;
    const zf = D / 2;
    const turning = [KIND.turning, 0, 0, 0];
    const neon = [KIND.neon, 0, 0, 0];

    // Rims, inner rings (front one is a neon tube), the hub.
    for (const z of [zf, -zf]) {
        tube(out, ringPoints(R, z, 120), 0.34, 6, true, [KIND.turning, 1, 0, 0]);
        tube(out, ringPoints(R * 0.42, z, 64), z > 0 ? 0.32 : 0.18, 6, true, z > 0 ? neon : turning);
        tube(out, ringPoints(R * 0.78, z, 96), 0.14, 5, true, turning);
    }
    // A pinstriped inner rim and a twelve-point sunburst on the axle cap.
    tube(out, ringPoints(R * 0.36, zf, 64), 0.105, 5, true, [KIND.neon, 1, 0, 0]);
    const cap = [KIND.neon, 2, 0, 0];
    const rays = ringPoints(3.55, zf + 2.45, 24);
    rays.forEach((v, i) => { if (i % 2) v.set(v.x * 0.45, v.y * 0.45, v.z); });
    tube(out, rays, 0.16, 5, true, cap);
    tube(out, ringPoints(1.05, zf + 2.46, 24), 0.28, 6, true, neon);
    strut(out, new THREE.Vector3(0, 0, -zf - 0.8), new THREE.Vector3(0, 0, zf + 0.8), 2.0, 12, turning);

    // Spokes from the hub to each rim, trusses between the rims.
    for (let k = 0; k < WHEEL.spokes; k += 1) {
        const a = (k / WHEEL.spokes) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const half = (Math.PI / WHEEL.spokes);
        for (const z of [zf, -zf]) {
            const root = new THREE.Vector3(c * 1.8, s * 1.8, z * 0.6);
            strut(out, root, new THREE.Vector3(c * R, s * R, z), 0.18, 5, turning);
        }
        strut(out, new THREE.Vector3(c * R, s * R, zf), new THREE.Vector3(c * R, s * R, -zf), 0.13, 5, turning);
        // A diagonal brace across the gap to the next spoke, alternating sides.
        const a2 = a + half * 2;
        const center = new THREE.Vector3(Math.cos(a + half) * R, Math.sin(a + half) * R, zf);
        for (const edge of [a, a2]) {
            const root = new THREE.Vector3(Math.cos(edge) * R * 0.78, Math.sin(edge) * R * 0.78, zf);
            strut(out, root, center, 0.085, 4, turning);
        }
        const zz = k % 2 ? zf : -zf;
        strut(out, new THREE.Vector3(c * R, s * R, zz), new THREE.Vector3(Math.cos(a2) * R * 0.78, Math.sin(a2) * R * 0.78, zz), 0.1, 4, turning);
    }

    // A-frame legs (static): two pairs, one each side of the wheel, splayed along the plane.
    const footY = PIER.deckY - WHEEL.hubY;
    const legStatic = [KIND.static, 0, 0, 0];
    for (const side of [1, -1]) {
        const top = new THREE.Vector3(0, 0, side * (zf + 1.6));
        for (const sx of [1, -1]) {
            const foot = new THREE.Vector3(sx * 14.5, footY, side * (zf + 4.2));
            strut(out, top, foot, 0.62, 8, legStatic);
            // Cross-bracing rungs up the leg.
            for (let r = 1; r <= 4; r += 1) {
                const f = r / 5;
                const p = top.clone().lerp(foot, f);
                const q = new THREE.Vector3(-p.x, p.y, p.z);
                if (sx > 0) strut(out, p, q, 0.22, 5, legStatic);
            }
        }
    }
    strut(out, new THREE.Vector3(0, 0, -zf - 2.2), new THREE.Vector3(0, 0, zf + 2.2), 0.9, 10, legStatic);
    // The boarding platform on the deck.
    // The boarding platform, on the pier head's deck (synthwave-sunset-pier.js builds the dock).
    box(out, new THREE.Vector3(0, footY + 0.6, 0), new THREE.Vector3(16.5, 0.6, zf + 4.5), legStatic);
    box(out, new THREE.Vector3(0, footY + 2.6, 0), new THREE.Vector3(5.5, 0.8, 2.6), legStatic);

    // Cabins: pivot on the rim's centre line, hanging below it; aWheel = (cabin, θ0, colour, paint slot).
    for (let k = 0; k < WHEEL.cabins; k += 1) {
        const a = ((k + 0.5) / WHEEL.cabins) * Math.PI * 2;
        const pivot = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0);
        pierProp(out, 'gondola', pivot, new THREE.Vector3(1, 1, 1), (slot) => [KIND.cabin, a, k % 4, slot]);
    }
    return out;
}

// ── Materials ───────────────────────────────────────────────────────────────────

const CABIN_COLORS = [0xff2978, 0x1afcdf, 0xff9a27, 0x9670ff];

/**
 * The lock chases at a rim angle `phi` (rad, in the wheel's plane): two bands of the piece's
 * colour leave a point near the bottom and run both ways round to meet at the top (π in 1.25 s).
 * Each slot is u.chase<i> = (start time, start angle, strength, 0) with its colour in
 * u.chaseCol<i>, for as many slots as the world made. Returns vec4(colour, weight): the slots'
 * hues averaged by weight, and their summed weight, so bands that meet or pile up (rapid locks,
 * a hard drop's stronger band) burn brighter instead of only recolouring the rim.
 */
function wheelChase(u, phi) {
    const one = (C) => {
        const age = u.time.sub(C.x);
        const run = age.mul(Math.PI / 1.25);
        const gap = (h) => abs(fract(phi.sub(h).div(Math.PI * 2).add(0.5)).sub(0.5)).mul(Math.PI * 2);
        const band = (h) => exp(gap(h).div(0.34).pow(2.0).negate());
        const env = smoothstep(0.0, 0.08, age).mul(float(1.0).sub(smoothstep(1.15, 1.6, age)));
        return max(band(C.y.add(run)), band(C.y.sub(run))).mul(env).mul(C.z);
    };
    let sum = float(0.0);
    let col = vec3(0.0);
    for (let i = 0; u[`chase${i}`]; i += 1) {
        const w = one(u[`chase${i}`]).toVar();
        sum = sum.add(w);
        col = col.add(u[`chaseCol${i}`].mul(w));
    }
    const total = sum.toVar();
    return vec4(col.div(max(total, 1e-3)).mul(2.4), total);
}

/** Turn a local point about the axle (z) by angle a. */
const turnZ = (p, a) => vec3(p.x.mul(cos(a)).sub(p.y.mul(sin(a))), p.x.mul(sin(a)).add(p.y.mul(cos(a))), p.z);

function createStructureMaterial(u) {
    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'SynthwaveWheel';
    material.fog = false;
    const meta = attribute('aWheel', 'vec4');
    const kind = meta.x;
    const R = float(WHEEL.radius);

    material.positionNode = Fn(() => {
        const p = positionGeometry;
        const a = u.wheelAngle;
        const turned = turnZ(p, a);
        // Cabins: move the pivot round the circle, keep the cabin upright, a little swing.
        const t0 = meta.y;
        const pivot0 = vec3(cos(t0).mul(R), sin(t0).mul(R), 0.0);
        const pivot1 = vec3(cos(t0.add(a)).mul(R), sin(t0.add(a)).mul(R), 0.0);
        const swing = sin(u.gullTime.mul(0.94).add(t0.mul(3.0))).mul(0.063).mul(u.breeze);
        const rel = p.sub(pivot0);
        const swung = turnZ(rel, swing);
        const cabin = pivot1.add(swung);
        return select(kind.lessThan(0.5), p, select(kind.greaterThan(1.5).and(kind.lessThan(2.5)), cabin, turned));
    })();
    // What turns, turns its normal too (the cabins hang upright and keep theirs).
    const turnsNormal = step(0.5, kind).mul(float(1.0).sub(step(1.5, kind).mul(step(kind, 2.5))));
    const vNormal = varying(mix(normalGeometry, turnZ(normalGeometry, u.wheelAngle), turnsNormal), 'vWheelNormal');

    material.colorNode = Fn(() => {
        const V = normalize(positionWorld.sub(cameraPosition)).toVar();
        const N = normalize(modelWorldMatrix.mul(vec4(vNormal, 0.0)).xyz).toVar();
        const facing = abs(dot(N, V));
        // Backlit steel: dark, a warm rim where the surface turns toward the sun behind it.
        const rim = pow3(float(1.0).sub(facing)).mul(max(dot(N, u.sunDir), 0.0).mul(0.8).add(0.2));
        const steel = rgb(0x100b23).add(u.sunBand.mul(rim.mul(0.35)).mul(mix(float(1.0), float(0.4), u.dusk)));
        // The bulbs light the rim and the spokes near it (cheap: by local radius).
        const local = positionGeometry;
        const r = length(vec2(local.x, local.y));
        const nearBulbs = exp(abs(r.sub(R)).mul(-0.6)).mul(step(kind, 1.5)).mul(step(0.5, kind));
        const warmed = steel.add(rgb(0xfb5891).mul(nearBulbs.mul(0.09).mul(u.wheelGlow))).toVar();
        // A lock's chase lights the rim tube itself, so it reads as a moving arc of colour.
        const rimAngle = atan(local.y, local.x).add(u.wheelAngle);
        const ch = wheelChase(u, rimAngle);
        warmed.addAssign(ch.xyz.mul(min(ch.w, 1.25)).mul(nearBulbs).mul(1.6));

        // Cabins: pastel bodies with lit windows (a band around the middle).
        const winding = cos(rimAngle.mul(3).sub(r.mul(0.19)).sub(u.time.mul(5.4)));
        const spinning = smoothstep(0.12, 1, winding).mul(u.midway.y);
        const gilt = rgb(0xffbb60, 2.3).mul(u.midway.x);
        warmed.addAssign(gilt.add(rgb(0x9bafff, 4.1).mul(spinning)).mul(step(0.5, kind)));
        const colorIdx = meta.z;
        const cabinCol = select(colorIdx.lessThan(0.5), rgb(CABIN_COLORS[0]), select(
            colorIdx.lessThan(1.5),
            rgb(CABIN_COLORS[1]),
            select(colorIdx.lessThan(2.5), rgb(CABIN_COLORS[2]), rgb(CABIN_COLORS[3])),
        ));
        const t0 = meta.y;
        const height = local.y.sub(sin(t0).mul(R));
        const reflection = smoothstep(-2.68, -1.65, height);
        const glass = mix(rgb(0xff8844), rgb(0xffeed2), reflection)
            .mul(u.wheelGlow).mul(facing.mul(1.55).add(0.42));
        const enamel = cabinCol.mul(facing.mul(0.35).add(0.16)).add(rim.mul(0.2));
        const cabin = select(meta.w.lessThan(0.5), enamel, select(
            meta.w.lessThan(1.5),
            glass,
            select(meta.w.lessThan(2.5), cabinCol.mul(u.wheelGlow).mul(2.4), steel),
        ));
        const line = select(meta.y.lessThan(0.5), u.wheelNeon, select(
            meta.y.lessThan(1.5),
            u.wheelNeon.mul(0.46),
            rgb(0xffcc66, 3.4),
        ));
        const neonCol = line.mul(u.wheelGlow).add(ch.xyz.mul(ch.w.min(1)).mul(0.48))
            .add(gilt.mul(2)).add(rgb(0x89ffef, 3.5).mul(spinning));
        return select(kind.lessThan(1.5), warmed, select(kind.lessThan(2.5), cabin, neonCol));
    })();

    return material;
}

/** Bulb layout: (radius, θ0, z, turning) + (ring id, index, count, 0). */
function bulbLayout() {
    const rows = [];
    const { radius: R, depth: D } = WHEEL;
    for (const [ring, z] of [[0, D / 2], [1, -D / 2]]) {
        for (let i = 0; i < WHEEL.rimBulbs; i += 1) {
            rows.push([R + 0.45, (i / WHEEL.rimBulbs) * Math.PI * 2, z, 1, ring, i, WHEEL.rimBulbs]);
        }
    }
    let i = 0;
    const perRay = WHEEL.spokeBulbs;
    for (let k = 0; k < WHEEL.spokes; k += 1) {
        const a = (k / WHEEL.spokes) * Math.PI * 2;
        for (let j = 1; j <= perRay; j += 1) {
            rows.push([R * (0.2 + 0.78 * (j / (perRay + 0.4))), a, D / 2 + 0.25, 1, 2, i, WHEEL.spokes * perRay]);
            i += 1;
        }
    }
    for (let k = 0; k < 24; k += 1) rows.push([2.6, (k / 24) * Math.PI * 2, D / 2 + 0.9, 1, 3, k, 24]);
    return rows;
}

function createBulbs(u) {
    const rows = bulbLayout();
    const count = rows.length;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const a = new Float32Array(count * 4);
    const b = new Float32Array(count * 4);
    rows.forEach((row, i) => {
        a.set(row.slice(0, 4), i * 4);
        b.set([row[4], row[5], row[6], 0], i * 4);
    });
    geometry.setAttribute('iBulbA', new THREE.InstancedBufferAttribute(a, 4));
    geometry.setAttribute('iBulbB', new THREE.InstancedBufferAttribute(b, 4));

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'SynthwaveWheelBulbs';
    material.transparent = true;
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
    material.premultipliedAlpha = true;
    material.fog = false;

    const A = attribute('iBulbA', 'vec4');
    // Flat: every third and fifth bulb sits exactly on a wrap of its index, which an
    // interpolated index crosses (a pink or mint bulb burning warm, flickering as the eye drifts).
    const B = flatVarying(attribute('iBulbB', 'vec4'), 'vWheelBulb');
    const WORLD_SIZE = 1.26;

    // Size in metres, floored at ~1.4 buffer pixels; the floor's extra area dims the bulb.
    const theta = A.y.add(u.wheelAngle.mul(A.w));
    const local = vec3(cos(theta).mul(A.x), sin(theta).mul(A.x), A.z);
    const mv = modelViewMatrix.mul(vec4(local, 1.0));
    const depth = max(mv.z.negate(), 0.1);
    const pxWorld = depth.mul(2.0).div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y));
    const size = max(float(WORLD_SIZE), pxWorld.mul(3.2));
    const corner = positionGeometry.xy;
    material.vertexNode = cameraProjectionMatrix.mul(vec4(mv.xyz.add(vec3(corner.mul(size), 0.0)), 1.0));
    const dim = pow(float(WORLD_SIZE).div(size), 2.0);

    material.colorNode = Fn(() => {
        const d = length(uv().sub(0.5)).mul(2.0);
        const d2 = d.mul(d);
        const shape = exp(d2.mul(-8.5)).add(exp(d2.mul(-3.8)).mul(0.09)).sub(0.002).max(0);
        const ring = B.x;
        const idx = B.y;
        const n = max(B.z, 1.0);
        const t = u.time;
        // The chase programmes run on the midway's clock, which quickens as play heats.
        const pace = u.chaseTime ?? t;
        const tw = sin(t.mul(2.3).add(swHash11(idx.add(ring.mul(311.0))).mul(40.0))).mul(0.12).add(0.88);
        const isRim = step(ring, 1.5);
        const rad = A.x.div(WHEEL.radius);
        // ── The wheel's light programmes (u.wheelShow = (the one showing, the one it is turning
        // to, how far): the world turns them by its clock, so the wheel never wears one for long.
        // 0 the classic: warm steady with a slow twinkle; every third rim bulb flamingo, every
        //   fifth mint; a soft chase runs round the rims; the spokes pulse outward.
        const third = step(fract(idx.div(3.0)), 0.2);
        const fifth = step(fract(idx.div(5.0)), 0.12);
        const rimCol = mix(mix(rgb(0xffd88a), rgb(0xff6fae), third), rgb(0x7ff0d4), fifth);
        const chase = smoothstep(0.82, 1.0, fract(idx.div(n).mul(6.0).sub(pace.mul(0.22)))).mul(0.8);
        const spokePulse = smoothstep(0.6, 1.0, fract(idx.div(WHEEL.spokeBulbs).sub(pace.mul(0.5)))).mul(0.6);
        const level = select(ring.lessThan(1.5), float(1.0).add(chase), select(ring.lessThan(2.5), float(0.8).add(spokePulse), float(0.9)));
        const filament = mix(rgb(0xffdf8d), u.wheelNeon.mul(0.38), smoothstep(0.36, 0.85, rad));
        const classic = select(ring.lessThan(1.5), rimCol, filament).mul(level);
        // 1 the pinwheel: three spiral arms of light sweep round the whole face, flamingo and mint.
        const arms = smoothstep(0.5, 1.0, cos(theta.mul(3.0).sub(pace.mul(0.9)).sub(rad.mul(2.4))));
        const pinwheel = mix(rgb(0xff6fae), rgb(0x7ff0d4), step(0.0, sin(theta.mul(1.5).sub(pace.mul(0.45)))))
            .mul(float(0.22).add(arms.mul(1.9)));
        // 2 the bloom: rings of gold open from the hub out to the rim.
        const rings = smoothstep(0.62, 1.0, fract(rad.mul(1.3).sub(pace.mul(0.32))));
        const bloom = rgb(0xffd070).mul(float(0.26).add(rings.mul(1.8)));
        // 3 the spectrum: the neon colours turn slowly round the face.
        const hue = fract(theta.div(Math.PI * 2).add(pace.mul(0.05)).add(rad.mul(0.18))).mul(5.0).toVar();
        const stop = (k) => clamp(float(1.0).sub(abs(hue.sub(k))), 0.0, 1.0);
        const spectrum = rgb(0xff6fae).mul(stop(0.0).add(stop(5.0)))
            .add(rgb(0xffe46a).mul(stop(1.0)))
            .add(rgb(0x7ff0d4).mul(stop(2.0)))
            .add(rgb(0x6fd8ff).mul(stop(3.0)))
            .add(rgb(0xc8a2ff).mul(stop(4.0)))
            .mul(1.15);
        // 4 the glitter: a dim lilac wheel on which bulbs flash white, each on its own beat.
        const beat = fract(pace.mul(0.7).add(swHash11(idx.add(ring.mul(311.0)).add(5.0)).mul(19.0)));
        const glitter = mix(rgb(0xb89cff, 0.3), rgb(0xfff4e6, 2.6), smoothstep(0.86, 0.94, beat).mul(float(1.0).sub(smoothstep(0.94, 1.0, beat))));
        const show = u.wheelShow;
        const weight = (k) => clamp(float(1.0).sub(abs(show.x.sub(k))), 0.0, 1.0).mul(float(1.0).sub(show.z))
            .add(clamp(float(1.0).sub(abs(show.y.sub(k))), 0.0, 1.0).mul(show.z));
        const baseCol = classic.mul(weight(0.0))
            .add(pinwheel.mul(weight(1.0)))
            .add(bloom.mul(weight(2.0)))
            .add(spectrum.mul(weight(3.0)))
            .add(glitter.mul(weight(4.0)))
            .mul(tw)
            .toVar();
        // The starburst (a quad, a level, the perfect clear): a ring of light bursts from the hub
        // out along the spokes to the rim, which flares as it arrives (u.wheelBurst = (start
        // time, strength, 0, 0)).
        // A visible beat per row moves out along the spokes. A charged lift
        // leaves a gold arc starting at six o'clock between clears.
        const wave = t.sub(u.echo.x).mul(1.82).sub(rad.mul(0.82));
        const waveDist = abs(fract(wave.add(0.5)).sub(0.5));
        const beats = float(1).sub(smoothstep(0.025, 0.32, waveDist))
            .mul(step(-0.4, wave)).mul(step(wave, u.echo.y.sub(0.6)));
        baseCol.addAssign(u.echoTint.mul(beats.mul(u.echo.z).mul(2.35)));
        const arc = fract(theta.div(Math.PI * 2).add(0.25));
        const meter = step(0.001, u.echo.w).mul(step(arc, u.echo.w)).mul(isRim);
        baseCol.assign(mix(baseCol, rgb(0xffc15e, 2.8), meter.mul(0.86)));
        const burstAge = t.sub(u.wheelBurst.x);
        const front = burstAge.mul(2.4);
        const gap = rad.sub(front).div(0.16);
        const flare = exp(gap.mul(gap).negate()).add(isRim.mul(smoothstep(0.38, 0.46, burstAge)).mul(exp(burstAge.sub(0.46).mul(-2.2))))
            .mul(u.wheelBurst.y).mul(step(0.0, burstAge));
        baseCol.addAssign(u.wheelBurstCol.mul(flare.mul(2.2)));
        // Lock chases (see wheelChase): the bands of the piece's colour on the rim bulbs; where
        // bands pile up (rapid locks, a hard drop) the bulbs burn brighter, not only recoloured.
        const ch = wheelChase(u, theta);
        const onRim = mix(float(0.67), float(1), isRim);
        baseCol.assign(mix(baseCol, ch.xyz.mul(1.4), clamp(ch.w, 0.0, 1.0).mul(onRim)));
        baseCol.addAssign(ch.xyz.mul(max(ch.w.sub(1.0), 0.0).mul(0.35).mul(onRim)));
        const col = baseCol;
        const back = select(ring.greaterThan(0.5).and(ring.lessThan(1.5)), float(0.46), float(1.0));
        return col.mul(shape).mul(dim).mul(back).mul(u.wheelGlow)
            .mul(5.0);
    })();
    material.outputNode = vec4(material.colorNode, 0.0);

    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = 'SynthwaveWheelBulbs';
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return mesh;
}

/**
 * @param {object} u  shared world uniforms (wheelAngle, wheelGlow, wheelNeon, time, sunDir, dusk)
 * @param {object} [opts]
 * @param {number} [opts.mirrorLayer]  also draw on this layer (the sea's reflection pass)
 * @returns {THREE.Group}
 */
export function createWheel(u, opts = {}) {
    const group = new THREE.Group();
    group.name = 'SynthwaveWheel';
    wheelWorldPosition(group.position);
    // The axle runs along the pier.
    group.rotation.y = pierFrame().heading;

    const structure = new THREE.Mesh(toGeometry(buildStructure(), 'aWheel'), createStructureMaterial(u));
    structure.name = 'SynthwaveWheelStructure';
    structure.renderOrder = -6;
    structure.frustumCulled = false;
    const bulbs = createBulbs(u);
    group.add(structure, bulbs);
    if (Number.isInteger(opts.mirrorLayer)) {
        structure.layers.enable(opts.mirrorLayer);
        bulbs.layers.enable(opts.mirrorLayer);
    }
    group.userData.meshes = [structure, bulbs];
    return group;
}
