/**
 * Bioluminescence — the mushrooms, and the light they hold.
 *
 * Three species, each one instanced draw of a lathe (a fourth draw gives the elder a finer one):
 *
 *   parasol  the wide umbrella caps of the two courts and the elder: you stand under them and
 *            look up into the gills, which are the lamp;
 *   bell     thin stems with a hanging bell (the tufts on the islets, the fairy rings);
 *   globe    a lantern on a short foot (the drifts of accent light on the banks).
 *
 * Nothing is lit by a light and nothing is a texture. A cap is thin: the gills' light comes
 * through it, more toward the rim, where the gills themselves show as striations; it carries
 * pale spots; its skin has a velvet edge. The underside is the gills, drawn as lines of light
 * that whiten toward the stem. The stem is fibrous and takes its light from the gills above.
 *
 * The grotto is one organism and these are its fruit. A lock's swimmer reaches a mushroom's foot:
 * the light climbs the stem, the cap blooms in the piece's colour (it swells for a moment) and
 * KEEPS that colour, fading over half a minute. A clear lets everything go: as the wave passes a
 * mushroom its held colour flares out and is gone — all of it at rest; in a hot chain the caps
 * keep some of it (the `keep` uniform), so the grotto fills with the colours played. A chain
 * raises the fairy rings.
 *
 * A cap's flash never restarts: one that comes while the last still burns waits for its own
 * bloom and then adds to what is left, so the cap only ever brightens (see field.update()).
 *
 * Per-mushroom state lives in four instanced attributes (one interleaved buffer per draw) written
 * only when gameplay happens:
 *   aStore  rgb = light held at time w           → rgb · e^(−(t − w)/STORE_HOLD), void after the cut
 *   aPrev   rgb = what it held before that (as of w): shown until the swimmer arrives at w
 *   aPulse  rgb = flash colour, w = when the light starts up the stem (the cap blooms STEM_CLIMB later)
 *   aCut    when a clear's wave voids what it holds
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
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
    fwidth,
    length,
    max,
    min,
    mix,
    normalize,
    positionGeometry,
    positionWorld,
    sin,
    smoothstep,
    sqrt,
    step,
    varying,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    PULSE_FADE,
    STEM_CLIMB,
    STORE_HOLD,
    STORE_MAX,
    TAU,
    blAtmosphere,
    blBell,
    blClearLight,
    blHash22,
    blLamps,
    blLockLight,
    blMax3,
    blPart,
    blPulseAt,
    clearPassTime,
} from './bioluminescence-tsl.js';
import { BELL, GLOBE, PARASOL } from './bioluminescence-layout.js';
import { buildVeil } from './bioluminescence-veil.js';

const NEVER = 1e9;
/** The brightest a cap's flash gets (its brightest channel), however many flashes join it. */
const PULSE_MAX = 2.4;
/** Two flashes that meet are at most this much brighter than the stronger of them. */
const PULSE_JOIN = 1.25;
/** Added to an instance's rank when it belongs to a court (see the plan's `court`). */
const COURT = 4;
const STEM = 0;
const TOP = 1;
const GILLS = 2;

// ── Lathe templates ─────────────────────────────────────────────────────────────

/**
 * Spin a profile round the axis. Cap points are in cap radii (y from the stem's top); stem points
 * are (stem radii, height 0..1). Rings of different kinds are not joined (they meet in space).
 * `aPart` = (kind, v, angle 0..1): v runs apex → rim on the top, rim → stem on the gills, and is
 * the height on the stem.
 */
function lathe(points, sides) {
    const n = points.length;
    const position = [];
    const normal = [];
    const part = [];
    const index = [];
    for (let k = 0; k < n; k++) {
        const here = points[k];
        const same = (q) => (q.kind === STEM) === (here.kind === STEM);
        const a = k > 0 && same(points[k - 1]) ? points[k - 1] : here;
        const b = k < n - 1 && same(points[k + 1]) ? points[k + 1] : here;
        const dr = b.r - a.r;
        // A stem is far taller than it is wide: its flank faces outward.
        const dy = (b.y - a.y) * (here.kind === STEM ? 12 : 1);
        const len = Math.hypot(dr, dy) || 1;
        const nr = -dy / len;
        const ny = dr / len;
        for (let i = 0; i <= sides; i++) {
            const t = (i / sides) * TAU;
            position.push(Math.cos(t) * here.r, here.y, Math.sin(t) * here.r);
            normal.push(Math.cos(t) * nr, ny, Math.sin(t) * nr);
            part.push(here.kind, here.v, i / sides);
        }
    }
    const row = sides + 1;
    for (let k = 0; k < n - 1; k++) {
        if (points[k].kind !== points[k + 1].kind) continue;
        for (let i = 0; i < sides; i++) {
            const a = k * row + i;
            index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
        }
    }
    return {
        position, normal, part, index,
    };
}

const STEM_PROFILE = [
    [1.015, 0.68], [0.98, 0.72], [0.9, 0.75], [0.79, 0.65], [0.64, 0.7], [0.47, 0.87],
    [0.29, 1.02], [0.16, 1.18], [0.07, 1.52], [0.025, 1.94], [0, 2.42],
];
const stemPoints = () => STEM_PROFILE.map(([t, r]) => ({
    r, y: t, kind: STEM, v: t,
}));

function parasolProfile(topRings, gillRings) {
    const pts = [];
    for (let k = 0; k <= topRings; k++) {
        const v = k / topRings;
        pts.push({
            r: v ** 0.9, y: 0.32 * (1 - v ** 2.2) + 0.083 * Math.exp(-((v / 0.23) ** 2)) - 0.02 * v ** 8, kind: TOP, v,
        });
    }
    pts.push({
        r: 1.0, y: -0.049, kind: TOP, v: 1,
    });
    for (let k = 0; k <= gillRings; k++) {
        const w = k / gillRings;
        pts.push({
            r: 1.0 - w * 0.962,
            y: -0.049 + 0.066 * w + 0.13 * Math.sin(Math.PI * w) - 0.23 * w ** 8,
            kind: GILLS,
            v: w,
        });
    }
    return pts.concat(stemPoints());
}

function bellProfile(topRings, gillRings) {
    const pts = [];
    for (let k = 0; k <= topRings; k++) {
        const v = k / topRings;
        pts.push({
            r: v ** 0.7 * (0.9 + 0.1 * v ** 4), y: 1.15 * (1 - v ** 1.6) - 0.5, kind: TOP, v,
        });
    }
    pts.push({
        r: 1.03, y: -0.56, kind: TOP, v: 1,
    });
    for (let k = 0; k <= gillRings; k++) {
        const w = k / gillRings;
        pts.push({
            r: 1.03 - w * 0.94, y: -0.56 + 0.52 * w ** 0.6, kind: GILLS, v: w,
        });
    }
    return pts.concat(stemPoints());
}

function globeProfile(rings) {
    const pts = [];
    for (let k = 0; k <= rings; k++) {
        const v = k / rings;
        const phi = v * 0.88 * Math.PI;
        pts.push({
            r: Math.sin(phi) * (0.94 - 0.1 * Math.cos(phi)),
            y: 0.94 + 0.94 * Math.cos(phi) - 0.14 * Math.exp(-((v / 0.13) ** 2)),
            kind: TOP,
            v,
        });
    }
    return pts.concat(stemPoints());
}

/** What makes one species' draw differ from another's. */
const SPECIES = {
    elder: {
        profile: () => parasolProfile(14, 12),
        sides: 112,
        gills: 66,
        spots: [38, 9],
        gillGain: 4.1,
        sway: 0.004,
        lantern: false,
        spotCut: 0.3,
        veils: 17,
    },
    [PARASOL]: {
        profile: () => parasolProfile(8, 6),
        sides: 44,
        gills: 38,
        spots: [15, 5],
        gillGain: 3.65,
        sway: 0.012,
        lantern: false,
        spotCut: 0.4,
        veils: 9,
    },
    [BELL]: {
        profile: () => bellProfile(6, 3),
        sides: 22,
        gills: 12,
        spots: [9, 4],
        gillGain: 2.8,
        sway: 0.03,
        lantern: false,
        spotCut: 0.72,
    },
    [GLOBE]: {
        profile: () => globeProfile(12),
        sides: 22,
        gills: 1,
        spots: [11, 5],
        gillGain: 2.0,
        sway: 0.02,
        lantern: true,
        spotCut: 0.14,
    },
};

// ── One draw ────────────────────────────────────────────────────────────────────

const FIXED = 12;
const LIVE = 12;

function createDraw(u, name, spec, items, renderOrder) {
    const n = items.length;
    const size = Math.max(1, n);
    const aStore = new Float32Array(size * 4);
    const aPrev = new Float32Array(size * 3);
    const aPulse = new Float32Array(size * 4);
    const aCut = new Float32Array(size).fill(NEVER);
    for (let i = 0; i < size; i++) aPulse[i * 4 + 3] = -100;
    const fixed = new Float32Array(size * FIXED);
    const live = new Float32Array(size * LIVE);
    for (let i = 0; i < n; i++) {
        const m = items[i];
        fixed.set([
            m.x, m.y, m.z, m.height,
            m.capR, m.stemR, m.yaw, m.seed,
            m.lean[0], m.lean[1], m.family, (m.kind === 'sprout' ? m.rank : -1) + (m.court ? COURT : 0),
        ], i * FIXED);
    }
    const fixedBuffer = new THREE.InstancedInterleavedBuffer(fixed, FIXED);
    const liveBuffer = new THREE.InstancedInterleavedBuffer(live, LIVE);
    liveBuffer.setUsage(THREE.DynamicDrawUsage);
    const touch = () => {
        for (let i = 0; i < size; i++) {
            const o = i * LIVE;
            live.set(aStore.subarray(i * 4, i * 4 + 4), o);
            live.set(aPrev.subarray(i * 3, i * 3 + 3), o + 4);
            live.set(aPulse.subarray(i * 4, i * 4 + 4), o + 7);
            live[o + 11] = aCut[i];
        }
        liveBuffer.needsUpdate = true;
    };
    touch();

    const shape = lathe(spec.profile(), spec.sides);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
    geometry.setAttribute('aNrm', new THREE.Float32BufferAttribute(shape.normal, 3));
    geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(shape.part, 3));
    geometry.setIndex(shape.index);
    geometry.setAttribute('aRoot', new THREE.InterleavedBufferAttribute(fixedBuffer, 4, 0));
    geometry.setAttribute('aShape', new THREE.InterleavedBufferAttribute(fixedBuffer, 4, 4));
    geometry.setAttribute('aLean', new THREE.InterleavedBufferAttribute(fixedBuffer, 4, 8));
    geometry.setAttribute('aStore', new THREE.InterleavedBufferAttribute(liveBuffer, 4, 0));
    geometry.setAttribute('aPrev', new THREE.InterleavedBufferAttribute(liveBuffer, 3, 4));
    geometry.setAttribute('aPulse', new THREE.InterleavedBufferAttribute(liveBuffer, 4, 7));
    geometry.setAttribute('aCut', new THREE.InterleavedBufferAttribute(liveBuffer, 1, 11));
    geometry.instanceCount = n;

    const root = attribute('aRoot', 'vec4');
    const form = attribute('aShape', 'vec4');
    const leanA = attribute('aLean', 'vec4');
    const store = attribute('aStore', 'vec4');
    const prev = attribute('aPrev', 'vec3');
    const pulse = attribute('aPulse', 'vec4');
    const cut = attribute('aCut', 'float');
    const part = attribute('aPart', 'vec3');
    const nrm = attribute('aNrm', 'vec3');
    const g = positionGeometry;
    const seed = form.w;

    // ── Vertex: grow, lean, sway, bloom ──
    // A sprout of rank r stands once the grotto's growth passes r (everything else has rank −1).
    const court = step(COURT - 2, leanA.w);
    const rank = leanA.w.sub(court.mul(COURT));
    const up = smoothstep(rank.sub(0.1), rank, u.sprout);
    const grow = up.mul(sin(up.mul(Math.PI)).mul(0.22).add(1.0));
    const bloomAge = u.time.sub(pulse.w).sub(STEM_CLIMB);
    const bloomEnv = exp(max(bloomAge, 0.0).div(-PULSE_FADE)).mul(step(0.0, bloomAge));
    const swell = bloomEnv.mul(0.085).mul(blMax3(pulse.rgb).min(1.5)).add(1.0);
    const tall = root.w.mul(grow);
    const capR = form.x.mul(grow).mul(swell);
    const stemR = form.y.mul(grow);
    const sway = vec2(
        sin(u.time.mul(0.6).add(seed.mul(1.3))),
        cos(u.time.mul(0.47).add(seed.mul(2.1))),
    ).mul(spec.sway).mul(u.power.mul(0.8).add(1.0));
    const lean = leanA.xy.add(sway);
    const isStem = float(1.0).sub(step(0.5, part.x));
    const t = mix(float(1.0), g.y, isStem);
    // A court is drawn nearer the middle of the pool on an upright screen, and what stood on its
    // bank stands in the water there.
    const moved = court.mul(u.squeeze.oneMinus().mul(1 / 0.54).clamp(0.0, 1.0));
    const base = vec3(root.x.mul(mix(float(1.0), u.squeeze, court)), mix(root.y, root.y.min(-0.12), moved), root.z);
    const centre = base.add(vec3(lean.x.mul(tall).mul(t).mul(t), tall.mul(t), lean.y.mul(tall).mul(t).mul(t)));
    const cy = cos(form.z);
    const sy = sin(form.z);
    const turn = (v) => vec3(v.x.mul(cy).sub(v.z.mul(sy)), v.y, v.x.mul(sy).add(v.z.mul(cy)));
    const lp = turn(g);
    const ln = turn(nrm);
    // The cap sits square on the stem's top, which leans.
    const axis = normalize(vec3(lean.x.mul(2.0), 1.0, lean.y.mul(2.0)));
    const side = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
    const fwd = cross(side, axis);
    const isGill = step(1.5, part.x);
    const isVeil = step(2.5, part.x);
    const rimness = mix(mix(part.y, float(1.0).sub(part.y), isGill), float(1.0), isVeil);
    const rim3 = rimness.mul(rimness).mul(rimness);
    // The cap's margin buckles over and under. The same angles shape every attached veil root.
    const rimAngle = part.z.mul(TAU);
    const flute = sin(rimAngle.mul(4).add(seed)).mul(0.066)
        .add(cos(rimAngle.mul(7).sub(seed.mul(0.27))).mul(0.028));
    const wave = flute.mul(smoothstep(0.26, 0.99, rimness)).add(1.0);
    const droop = rim3.mul(sin(rimAngle.mul(3).add(seed.mul(0.7))).mul(0.13)
        .add(sin(rimAngle.mul(5).sub(seed)).mul(0.057)));
    const veilHang = part.y.mul(isVeil);
    const veilDrift = sin(u.driftTime.mul(0.73).add(rimAngle.mul(2)).add(seed).sub(veilHang.mul(5)))
        .mul(veilHang).mul(veilHang).mul(u.swirl.mul(0.27).add(0.17));
    const bulbLean = spec.lantern ? lp.y.mul(lp.y).mul(sin(seed).mul(0.084)) : float(0);
    const skirt = spec === SPECIES[BELL]
        ? cos(rimAngle.mul(9)).mul(rim3).mul(0.113) : float(0);
    const capPoint = centre
        .add(side.mul(lp.x.add(bulbLean)).add(fwd.mul(lp.z)).mul(capR).mul(wave))
        .add(axis.mul(lp.y.add(droop).add(skirt).mul(capR)));
    // Basal ribs flare into the ground; the narrow stipe spirals and bends back to the gills.
    const fluteAx = rimAngle.mul(6).add(sin(part.y.mul(3.9).add(seed)).mul(0.8)).add(seed);
    const ridge = cos(fluteAx).mul(0.5).add(0.5);
    const baseFold = float(1).sub(smoothstep(0.02, 0.37, part.y));
    const ribWidth = ridge.mul(ridge).mul(baseFold.mul(0.8).add(0.14)).add(0.86);
    const bendPhase = seed.mul(0.71);
    const arch = sin(t.clamp(0, 1).mul(Math.PI)).mul(tall).mul(0.078);
    const stemBend = vec3(cos(bendPhase), 0, sin(bendPhase)).mul(arch)
        .add(vec3(sin(bendPhase), 0, cos(bendPhase).negate()).mul(arch).mul(t.mul(6).sin()).mul(0.56));
    const stemPoint = centre.add(stemBend).add(vec3(lp.x, 0.0, lp.z).mul(stemR).mul(ribWidth));

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = name;
    material.fog = false;
    material.side = THREE.DoubleSide;
    material.positionNode = mix(capPoint, stemPoint, isStem);

    const capNormal = side.mul(ln.x).add(axis.mul(ln.y)).add(fwd.mul(ln.z));
    const vNormal = varying(mix(capNormal, vec3(ln.x, ln.y.mul(0.25), ln.z), isStem), 'blShroomN');
    const vPart = varying(part, 'blShroomPart');
    /** Light held now: the new light only once its swimmer has arrived. */
    // A clear's wave voids what was held when it passed (all but what a hot chain lets a cap
    // keep): never the light of a swimmer that arrives after it.
    const uncut = max(step(u.time, cut), u.keep);
    const held = mix(prev.mul(uncut), store.rgb.mul(max(uncut, step(cut, store.w))), step(store.w, u.time))
        .mul(exp(u.time.sub(store.w).div(-STORE_HOLD)));
    const vHeld = varying(held, 'blShroomHeld');
    const climbAge = u.time.sub(pulse.w);
    const vPulse = varying(vec4(pulse.rgb, climbAge), 'blShroomPulse');
    const vFlash = varying(pulse.rgb.mul(bloomEnv), 'blShroomFlash');
    // Every living light breathes on its own, swells with the grotto's pulse and wakes with a chain.
    const breathe = sin(u.time.mul(0.62).add(seed.mul(0.71))).mul(0.16).add(0.84);
    const beat = blPulseAt(u, base).mul(u.power).mul(0.4);
    const fruit = mix(u.tide.x, u.tide.y, step(0, base.x));
    const gain = breathe.mul(u.power.mul(0.26).add(fruit.mul(0.34)).add(0.94)).add(beat).mul(u.breath).mul(up);
    const vLook = varying(vec4(leanA.z, gain, tall, fract(seed.mul(0.0731))), 'blShroomLook');
    const vRing = varying(blLockLight(u, base), 'blShroomRing');
    const vClear = varying(blClearLight(u, base), 'blShroomClear');

    material.colorNode = Fn(() => {
        const p = positionWorld;
        const toCam = normalize(cameraPosition.sub(p)).toVar();
        const face = normalize(vNormal).toVar();
        const facing = dot(face, toCam).toVar();
        const N = face.mul(step(0.0, facing).mul(2.0).sub(1.0)).toVar();
        const ndv = abs(facing).toVar();
        const kind = vPart.x;
        const v = vPart.y.clamp(0, 1).toVar();
        const th = vPart.z;
        const gill = step(1.5, kind).toVar();
        const stem = float(1.0).sub(step(0.5, kind)).toVar();
        const top = float(1.0).sub(gill).sub(stem).toVar();
        const G = vLook.y;
        const rnd = vLook.w;

        // What colour this mushroom is now: its family's, or what it was given to hold.
        const family = u.family(vLook.x);
        const tint = (spec === SPECIES[BELL]
            ? mix(vec3(0.43, 0.022, 1), u.accent, rnd.mul(0.38).add(0.14))
            : family).toVar();
        const heldMag = blMax3(vHeld).toVar();
        const holds = clamp(heldMag.mul(2.2), 0.0, 0.95).toVar();
        const hue = mix(tint, vHeld.div(max(heldMag, 1e-3)), holds).toVar();
        // Between two far hues (violet taking up amber) the mix is a grey, and lit up it is cream:
        // half of what is grey in it is taken out again, as far as the cap holds a colour.
        const hueTop = blMax3(hue).toVar();
        const hueGrey = min(min(hue.x, hue.y), hue.z).mul(holds).mul(0.5).toVar();
        hue.assign(hue.sub(hueGrey).mul(hueTop.div(max(hueTop.sub(hueGrey), 1e-3))));
        const pale = mix(hue, vec3(1.0), float(0.36).sub(holds.mul(0.18))).toVar();
        const flash = vFlash.toVar();

        // ── Gills: lines of light, with shorter ones between them toward the rim ──
        const theta = th.mul(TAU);
        // Lamellae curve toward the stipe. Shorter lamellulae join the main ribs near the rim.
        const bend = sin(theta.mul(3).add(v.mul(5.2)).add(rnd.mul(17))).mul(0.48)
            .add(sin(theta.mul(7).sub(v.mul(4.8)).add(rnd.mul(8))).mul(0.22));
        const gc = th.mul(spec.gills).add(bend).toVar();
        const ribsPerSector = sin(theta.mul(5).sub(v.mul(2.6)).add(rnd.mul(11))).mul(0.5).add(0.5);
        const grouped = sin(floor(gc).mul(2.36).add(rnd.mul(25))).mul(0.5).add(0.5);
        const g1 = blBell(fract(gc).sub(0.5).mul(grouped.mul(1.35).add(ribsPerSector.mul(0.7)).add(2.72)));
        const fork = smoothstep(0.22, 0.81, v).mul(0.43);
        const shortRib = blBell(fract(gc.add(0.5).sub(fork)).sub(0.5).mul(3.1))
            .mul(smoothstep(0.24, 0.74, v).oneMinus());
        // Far away the lines are finer than a pixel: they settle to their own average.
        const blur = clamp(fwidth(gc).mul(1.4), 0.0, 1.0);
        const lines = mix(max(g1, shortRib.mul(grouped.mul(0.52).add(0.34))), float(0.22), blur).toVar();
        // The light is at the heart: the gills burn where they meet the stem and dim to the rim,
        // in faint bands, as a cap grows.
        const vc = clamp(v, 0.0, 1.0);
        const inward = mix(float(0.27), float(1.07), vc.mul(sqrt(vc)));
        const bands = sin(v.mul(22.0).add(bend.mul(3.6)).add(rnd.mul(20.0))).mul(0.21).add(0.79);
        // A leading edge and a shadowed fold. Nutrient pulses split along the forks.
        const edge = blBell(fract(gc.sub(0.12)).sub(0.5).mul(6.6)).mul(blur.oneMinus());
        const flow = cos(v.mul(8.7).add(u.driftTime.mul(1.34)).add(bend.mul(1.65))
            .add(rnd.mul(11))
            .add(sin(theta.mul(3)).mul(1.3)));
        const run = smoothstep(0.61, 1, flow).mul(ribsPerSector.mul(0.72).add(0.28));
        // A sparse dusting of nectar along the lamellae. Fade to the vein colour
        // when individual pinpricks would be smaller than a pixel.
        const dust = vec2(th.mul(180), v.mul(26));
        const nectar = blHash22(floor(dust).add(vec2(floor(rnd.mul(53)), 8))).toVar();
        const delta = fract(dust).sub(nectar.mul(0.58).add(0.21));
        const pores = exp(dot(delta, delta).mul(-38)).mul(smoothstep(0.63, 0.96, nectar.y))
            .mul(blur.oneMinus());
        // Between the gills the cap is in shadow: the light is the lines, not a plate behind them.
        // The heart, where the gills crowd onto the stem, burns pale; the thin margin glows.
        const heartRing = exp(float(1.0).sub(vc).div(0.13).negate()).mul(0.76);
        const margin = float(1.0).sub(smoothstep(0.0, 0.064, vc)).mul(0.62)
            .mul(sin(th.mul(TAU * 7).add(rnd.mul(20.0))).mul(0.35).add(0.65));
        const marginHue = mix(u.plankton, u.accent, ribsPerSector.mul(0.76).add(0.12));
        const pearl = mix(hue, marginHue, float(1.0).sub(vc).mul(0.77));
        const gillCol = pearl.mul(lines.mul(run.mul(1.4).add(1.02)).add(0.012)).mul(inward).mul(bands)
            .mul(ribsPerSector.mul(0.52).add(0.59))
            .add(hue.mul(edge).mul(run.mul(0.85).add(0.3)))
            .add(mix(hue, pale, 0.38).mul(heartRing.mul(lines.mul(0.69).add(0.42))))
            .add(mix(pale, marginHue, 0.5).mul(margin))
            .add(mix(vec3(1, 0.51, 0.16), u.crystal, nectar.x).mul(pores).mul(run.mul(1.7).add(0.57)))
            .mul(G)
            .mul(spec.gillGain)
            // A bloom burns in the gills themselves: the lines stay lines.
            .add(flash.mul(lines.mul(1.5).add(0.1)).mul(inward.mul(0.6).add(0.4)).mul(1.25))
            .add(vClear.rgb.mul(lines.mul(0.67).add(0.016)).mul(inward.mul(0.5).add(0.5)));

        // ── The cap's skin ──
        const thin = spec.lantern ? ndv.mul(ndv).mul(0.5).add(0.05) : v.mul(v).mul(v);
        const striate = spec.lantern
            ? float(1.0)
            : mix(float(1.0), mix(g1, float(0.4), blur).mul(0.6).add(0.55), smoothstep(0.35, 0.9, v));
        // A globe is a lantern: a hot heart seen through a dim skin.
        const heart = spec.lantern ? exp(float(1.0).sub(ndv).mul(-5.0)).mul(0.85) : float(0.0);
        const through = hue.mul(thin.mul(0.4).add(0.018)).mul(striate).add(mix(hue, vec3(1.0), 0.27).mul(heart));
        const sc = vec2(th.mul(spec.spots[0]), v.mul(spec.spots[1]));
        const cell = floor(sc);
        const jit = blHash22(cell.add(vec2(floor(rnd.mul(61.0)), 3.0))).toVar();
        const sd = length(fract(sc).sub(0.5).sub(jit.sub(0.5).mul(0.5)));
        const spotSize = jit.y.mul(0.16).add(0.09);
        const spot = float(1.0).sub(smoothstep(spotSize.mul(0.55), spotSize, sd)).mul(step(spec.spotCut, jit.x))
            .mul(smoothstep(0.12, 0.26, v))
            .mul(float(1.0).sub(smoothstep(0.8, 0.95, v)));
        const velvet = float(1.0).sub(ndv).mul(float(1.0).sub(ndv));
        const lit = blLamps(u, p, N).toVar();
        // The very edge of the cap is thin enough to burn.
        const edgeGlow = spec.lantern ? float(0.0) : smoothstep(0.965, 1.0, v).mul(0.83);
        let topCol = hue.mul(hue).mul(0.008)
            .add(through.mul(G))
            .add(pale.mul(edgeGlow).mul(G))
            .add(hue.mul(velvet).mul(0.16).mul(G))
            .add(pale.mul(spot).mul(G.mul(0.4).add(heldMag.mul(0.5).mul(u.breath))))
            .add(flash.mul(thin.mul(0.9).add(spot.mul(1.2)).add(0.1)))
            .add(vClear.rgb.mul(thin.add(0.15)).mul(0.7))
            .add(lit.mul(mix(vec3(0.03), hue.mul(0.1), 0.5)));
        if (spec.lantern) {
            // The mature sac glows through mother-of-pearl skin; the younger fruit beside it
            // still has a deep, frosted coat. Isolated pinholes catch the hot interior.
            const mature = smoothstep(0.25, 0.54, vLook.z);
            const pinhole = blBell(sd.mul(4.5)).mul(step(0.31, jit.x));
            const filaments = blBell(fract(th.mul(7).add(sin(v.mul(9).add(rnd.mul(14))).mul(0.16)))
                .sub(0.5).mul(6));
            const pearlHue = mix(hue, u.crystal, velvet.mul(0.76));
            const amber = mix(vec3(1.0, 0.36, 0.075), hue, rnd.mul(0.44));
            const warmHeart = heart.mul(smoothstep(0.04, 0.45, v).mul(0.68).add(0.32));
            const seeds = smoothstep(0.74, 0.97, cos(theta.mul(11).add(v.mul(17))))
                .mul(blBell(v.sub(0.31).mul(8)));
            topCol = topCol.mul(mature.mul(0.26).add(0.085))
                .add(pearlHue.mul(velvet.mul(0.52).add(filaments.mul(0.23))).mul(G))
                .add(amber.mul(warmHeart.mul(mature.mul(2.35).add(0.34))).mul(G))
                .add(vec3(1, 0.72, 0.45).mul(pinhole.add(seeds)).mul(G).mul(2.9));
        } else {
            // Fine folded cuticle around the upper edge, and occasional milk-white scales.
            const ribs = mix(g1, float(0.35), blur);
            topCol = topCol.add(mix(hue, u.accent, 0.33).mul(ribs).mul(smoothstep(0.25, 0.78, v))
                .mul(spec === SPECIES[BELL] ? 0.82 : 0.27)
                .mul(G))
                .add(mix(hue, u.accent, 0.6).mul(pores).mul(1.8).mul(G));
            if (spec === SPECIES[BELL]) {
                topCol = topCol.add(vec3(0.31, 0.012, 0.9).mul(ndv).mul(G).mul(0.54))
                    .add(vec3(1.8, 0.58, 1).mul(spot).mul(G));
            }
        }

        // ── The stem: fibres, the gills' light on its top, the mycelium's at its foot ──
        const grain = u.noise(vec2(th.mul(3.0).add(rnd), v.mul(vLook.z).mul(0.12))).r;
        const fibre = grain.mul(0.9).add(0.45).mul(velvet.mul(0.9).add(0.55));
        const under = exp(float(1.0).sub(v).mul(-5.5));
        const foot = exp(v.mul(-9.0));
        const climb = vPulse.w.div(STEM_CLIMB);
        const front = blBell(v.sub(climb).div(0.24)).mul(step(0.0, vPulse.w)).mul(step(climb, 1.35));
        // A ring (the annulus) under the cap glows, and threads of light climb the stem in slow beads.
        const ringHeight = sin(theta.mul(4).add(rnd.mul(20))).mul(0.023).add(0.86);
        const annulus = spec.lantern ? float(0.0) : blBell(v.sub(ringHeight).div(0.017)).mul(0.32);
        const vein = blBell(u.noise(vec2(th.mul(2.0).add(rnd.mul(3.0)), v.mul(0.05).add(rnd))).g.sub(0.5).mul(20.0));
        const bead = smoothstep(0.7, 1.0, sin(v.mul(vLook.z).mul(0.9).sub(u.time.mul(1.1)).add(th.mul(TAU).add(rnd.mul(40.0)))));
        const veinLight = vein.mul(bead.mul(0.8).add(0.12)).mul(smoothstep(0.02, 0.2, v)).mul(0.55);
        // The pool throws its light up the stems: a moving net of caustics just above the water.
        const wetFoot = exp(max(p.y, 0.0).mul(-0.45)).mul(smoothstep(-0.15, 0.25, p.y));
        const cq = vec2(th.mul(5.0).add(rnd.mul(7.0)), p.y.mul(0.22));
        const cn1 = u.noise(cq.mul(vec2(1.0, 1.3)).add(vec2(u.time.mul(0.019), u.time.mul(-0.031)))).r;
        const cn2 = u.noise(cq.mul(vec2(1.3, 1.0)).sub(vec2(u.time.mul(0.023), u.time.mul(0.017)))).g;
        const causticNet = blBell(cn1.add(cn2).sub(1.0).mul(8.0)).mul(wetFoot);
        const rib = sin(theta.mul(6).add(sin(v.mul(4).add(rnd.mul(11)))).add(rnd.mul(17))).mul(0.5).add(0.5);
        const neckLine = blBell(fract(th.mul(spec.gills * 0.5).add(sin(v.mul(13).add(theta)).mul(0.24)))
            .sub(0.5).mul(3.4));
        // The elder's cap sits low over its much wider shoulder.
        const collar = spec === SPECIES.elder ? smoothstep(0.44, 0.80, v) : smoothstep(0.65, 0.91, v);
        const neckLight = spec.veils ? hue.mul(collar)
            .mul(neckLine.mul(1.36).add(collar.mul(collar).mul(1.42))).mul(G) : vec3(0);
        const stemCol = mix(pale, hue, 0.45).mul(under.mul(0.62).add(foot.mul(0.2)).add(0.047))
            .mul(fibre).mul(rib.mul(0.94).add(0.32))
            .mul(G)
            .add(neckLight)
            .add(pale.mul(annulus).mul(G).mul(1.7))
            .add(hue.mul(veinLight).mul(G).mul(1.82))
            .add(mix(hue, u.plankton, v).mul(neckLine).mul(0.17).mul(bead.add(0.25))
                .mul(G))
            .add(mix(u.accent, hue, v).mul(velvet).mul(rib.add(0.16)).mul(0.34)
                .mul(G))
            .add(u.plankton.mul(0.5).add(lit.mul(0.6)).mul(causticNet).mul(u.power.mul(0.6).add(0.45))
                .mul(u.breath)
                .mul(0.35))
            .add(lit.mul(vec3(0.05, 0.055, 0.05)).mul(fibre))
            .add(vPulse.rgb.mul(front).mul(fibre).mul(1.5))
            .add(flash.mul(under).mul(fibre).mul(0.4))
            .add(vRing.mul(foot.mul(1.6).add(0.15)))
            .add(vClear.rgb.mul(foot.add(0.1)));

        const col = topCol.mul(top).add(gillCol.mul(gill)).add(stemCol.mul(stem));
        return blAtmosphere(u, col, p);
    })();

    const draw = blPart(name, geometry, material, renderOrder);
    draw.count = n;
    // The ranked sprouts are appended in growth order. The hidden suffix costs
    // no vertices in either the main view or the mirror. Keep slot IDs stable.
    const first = items.findIndex((m) => m.kind === 'sprout');
    draw.showGrowth = (level) => {
        if (first < 0) return;
        let visible = first;
        while (visible < n && items[visible].rank - 0.1 < level) visible++;
        geometry.instanceCount = visible;
    };
    draw.showGrowth(0);
    draw.state = {
        aStore, aPrev, aPulse, aCut,
    };
    draw.touch = touch;
    if (spec.veils) {
        // Only the elder and court silhouettes carry a veil. The court heroes are the first
        // instances in the parasol bucket; share their live buffers so every attachment follows
        // the cap's tilt, rim warp, stored light and bloom exactly, including in the reflection.
        const veilShape = buildVeil(spec.veils);
        const veilGeometry = new THREE.InstancedBufferGeometry();
        veilGeometry.setAttribute('position', new THREE.Float32BufferAttribute(veilShape.positions, 3));
        veilGeometry.setAttribute('aNrm', new THREE.Float32BufferAttribute(veilShape.normals, 3));
        veilGeometry.setAttribute('aPart', new THREE.Float32BufferAttribute(veilShape.parts, 3));
        veilGeometry.setIndex(veilShape.indices);
        for (const key of ['aRoot', 'aShape', 'aLean', 'aStore', 'aPrev', 'aPulse', 'aCut']) {
            veilGeometry.setAttribute(key, geometry.getAttribute(key));
        }
        veilGeometry.instanceCount = items.filter((m) => m.kind === 'elder' || m.kind === 'hero').length;
        const veilMaterial = new THREE.MeshBasicNodeMaterial();
        veilMaterial.name = `${name}Veil`;
        veilMaterial.side = THREE.DoubleSide;
        veilMaterial.fog = false;
        veilMaterial.positionNode = capPoint.add(side.mul(veilDrift).mul(capR));
        const dew = varying(nrm.y, 'blDew');
        veilMaterial.colorNode = Fn(() => {
            const p = positionWorld;
            const life = vPart.y.clamp(0, 1);
            const tint = mix(u.family(vLook.x), u.accent, smoothstep(0.08, 0.58, life).mul(0.53));
            const face = abs(dot(normalize(vNormal), normalize(cameraPosition.sub(p))));
            const bead = blBell(fract(life.mul(5.1).sub(u.driftTime.mul(0.32)).add(vPart.z.mul(3))).sub(0.5).mul(3.8));
            const glint = mix(u.crystal, vec3(1, 0.56, 0.17), smoothstep(0.35, 0.72, life));
            const silk = tint.mul(bead.mul(2.9).add(face.mul(0.34)).add(0.47))
                .add(glint.mul(dew).mul(bead.mul(2.5).add(3.5)));
            return blAtmosphere(u, silk.mul(vLook.y).add(vHeld.mul(0.42)).add(vFlash.mul(bead.add(0.3))), p);
        })();
        draw.veil = blPart(veilMaterial.name, veilGeometry, veilMaterial, renderOrder);
    }
    return draw;
}

// ── The field: every mushroom in the grotto, under one numbering ────────────────

/**
 * @param {object} u     shared grotto uniforms
 * @param {object} plan  the grotto's plan
 * @param {object} opts
 * @param {number} opts.count    planned mushrooms drawn (the plan's first N; the elder is first)
 * @param {number} opts.sprouts  fairy-ring sprouts drawn
 */
export function createMushrooms(u, plan, { count, sprouts = 0 }) {
    const list = plan.mushrooms.slice(0, Math.max(1, Math.min(count, plan.mushrooms.length)))
        .concat(plan.sprouts.slice(0, Math.max(0, Math.min(sprouts, plan.sprouts.length))));
    const buckets = {
        elder: [], [PARASOL]: [], [BELL]: [], [GLOBE]: [],
    };
    /** For every mushroom: which draw it is in, and where. */
    const where = list.map((m) => {
        const key = m.kind === 'elder' ? 'elder' : m.species;
        buckets[key].push(m);
        return { key, slot: buckets[key].length - 1 };
    });
    const draws = {
        elder: createDraw(u, 'BioluminescenceElder', SPECIES.elder, buckets.elder, -32),
        [PARASOL]: createDraw(u, 'BioluminescenceParasols', SPECIES[PARASOL], buckets[PARASOL], -31),
        [BELL]: createDraw(u, 'BioluminescenceBells', SPECIES[BELL], buckets[BELL], -30),
        [GLOBE]: createDraw(u, 'BioluminescenceGlobes', SPECIES[GLOBE], buckets[GLOBE], -30),
    };
    const batches = Object.values(draws);
    const n = list.length;
    const storeT0 = new Float32Array(n);
    const cutAt = new Float32Array(n).fill(NEVER);
    const passes = new Float32Array(n);
    const dirty = new Set();
    const flush = () => {
        dirty.forEach((key) => draws[key].touch());
        dirty.clear();
    };
    const view = (i) => {
        const { key, slot } = where[i];
        dirty.add(key);
        return {
            state: draws[key].state, o4: slot * 4, o3: slot * 3, slot,
        };
    };
    const peek = (i) => {
        const { key, slot } = where[i];
        return { state: draws[key].state, o4: slot * 4, o3: slot * 3 };
    };

    // ── Flashes that wait their turn ──
    // A cap shows one flash (aPulse). A new one used to replace it at once, so a cap still burning
    // went dark until the new light had swum over and climbed the stem, and came back weaker if
    // the new light was. Now a flash waits here (two a cap; a third joins the nearest) and is
    // written when its light starts up the stem — or, while the cap still burns, at its bloom —
    // joining what is left of the one burning (see update()).
    const pendRGB = new Float32Array(n * 2 * 3);
    const pendBloom = new Float64Array(n * 2).fill(Infinity);
    let pendCount = 0;
    /** Queue a flash of (r, g, b) in mushroom `i` that blooms at `bloom`. */
    const schedule = (i, r, g, b, bloom) => {
        if (!(i >= 0 && i < n) || !Number.isFinite(bloom)) return;
        const base = i * 2;
        let k;
        const [a, c] = [pendBloom[base], pendBloom[base + 1]];
        // (Flashes due together are one flash; with both places taken it joins the nearer.)
        if (a !== Infinity && Math.abs(a - bloom) < 0.05) k = 0;
        else if (c !== Infinity && Math.abs(c - bloom) < 0.05) k = 1;
        else if (a === Infinity) k = 0;
        else if (c === Infinity) k = 1;
        else k = Math.abs(a - bloom) <= Math.abs(c - bloom) ? 0 : 1;
        if (pendBloom[base + k] === Infinity) pendCount += 1;
        const o = (base + k) * 3;
        pendRGB[o] += r;
        pendRGB[o + 1] += g;
        pendRGB[o + 2] += b;
        pendBloom[base + k] = Math.min(pendBloom[base + k], bloom);
    };
    /**
     * Join waiting flash `e` to the flash in `out` (rgb, bloom time): what is left of it, plus the
     * new — never less than the stronger of the two, and only a little more (a cap fed on every
     * lock would otherwise burn at its brightest all chain long and light the mist white).
     */
    const join = (out, e) => {
        const at = pendBloom[e];
        const left = at >= out[3] ? Math.exp(-(at - out[3]) / PULSE_FADE) : 1;
        const o = e * 3;
        let r = pendRGB[o] + out[0] * left;
        let g = pendRGB[o + 1] + out[1] * left;
        let b = pendRGB[o + 2] + out[2] * left;
        const added = Math.max(pendRGB[o], pendRGB[o + 1], pendRGB[o + 2]);
        const stronger = Math.max(added, Math.max(out[0], out[1], out[2]) * left);
        const most = Math.min(PULSE_MAX, stronger * PULSE_JOIN);
        const peak = Math.max(r, g, b);
        if (peak > most) {
            r *= most / peak;
            g *= most / peak;
            b *= most / peak;
        }
        out[0] = r;
        out[1] = g;
        out[2] = b;
        out[3] = at;
        return out;
    };
    /** The flash burning in mushroom `i` (rgb, bloom time), into `out`. */
    const burning = (i, out) => {
        const { state, o4 } = peek(i);
        out[0] = state.aPulse[o4];
        out[1] = state.aPulse[o4 + 1];
        out[2] = state.aPulse[o4 + 2];
        out[3] = state.aPulse[o4 + 3] + STEM_CLIMB;
        return out;
    };
    const _flash = [0, 0, 0, 0];
    /** The flash of mushroom `i` at `time`, every waiting flash due by then counted (into `out`). */
    const flashOf = (i, time, out) => {
        burning(i, _flash);
        const base = i * 2;
        const [a, c] = [pendBloom[base], pendBloom[base + 1]];
        const first = a <= c ? 0 : 1;
        if (pendBloom[base + first] <= time) join(_flash, base + first);
        if (pendBloom[base + 1 - first] <= time) join(_flash, base + 1 - first);
        const age = time - _flash[3];
        const env = age >= 0 ? Math.exp(-age / PULSE_FADE) : 0;
        out[0] = _flash[0] * env;
        out[1] = _flash[1] * env;
        out[2] = _flash[2] * env;
        return out;
    };

    /**
     * How much of what mushroom `i` holds is alive at `time` (the decay factor, or the share a
     * wave left it): before the swimmer arrives it is what the cap held before, which a clear's
     * wave voids; after, it is the new light, which a wave voids only if it was already there
     * when the wave passed. What a hot chain lets a cap keep (u.keep, as it stands now) survives.
     */
    const alive = (i, time) => {
        const pending = time < storeT0[i];
        const decay = Math.exp(-(time - storeT0[i]) / STORE_HOLD);
        if (time > cutAt[i] && (pending || storeT0[i] < cutAt[i])) return u.keep.value > 0 ? decay * u.keep.value : 0;
        return decay;
    };
    const heldAt = (i, time) => {
        const k = alive(i, time);
        if (k === 0) return 0;
        const { state, o4, o3 } = peek(i);
        if (time < storeT0[i]) return Math.max(state.aPrev[o3], state.aPrev[o3 + 1], state.aPrev[o3 + 2]) * k;
        return Math.max(state.aStore[o4], state.aStore[o4 + 1], state.aStore[o4 + 2]) * k;
    };

    const field = {
        list,
        count: n,
        draws,
        /** The parts to add to the scene, in draw order. */
        parts: [
            ['elder', draws.elder], ['parasols', draws[PARASOL]], ['bells', draws[BELL]], ['globes', draws[GLOBE]],
            ['elderVeil', draws.elder.veil], ['courtVeils', draws[PARASOL].veil],
        ],
        heldAt,
        /** Everything the grotto holds at `time`. */
        totalHeld(time) {
            let sum = 0;
            for (let i = 0; i < n; i++) sum += heldAt(i, time);
            return sum;
        },
        /** The colour mushroom `i` holds at `time` (scene-linear, into `out`). */
        heldColor(i, time, out = [0, 0, 0]) {
            const { state, o4, o3 } = peek(i);
            const k = alive(i, time);
            const from = time < storeT0[i] ? state.aPrev : state.aStore;
            const o = time < storeT0[i] ? o3 : o4;
            out[0] = from[o] * k;
            out[1] = from[o + 1] * k;
            out[2] = from[o + 2] * k;
            return out;
        },
        /**
         * The bloom flash of mushroom `i` at `time`: its colour × envelope (into `out`), every
         * flash that has bloomed by then counted.
         */
        flashAt(i, time, out = [0, 0, 0]) {
            return flashOf(i, time, out);
        },
        /**
         * Light reaches the foot of mushroom `i` at `time` (which may be a moment ahead of `now`):
         * it climbs the stem, the cap blooms in `rgb` and keeps `amount` of it.
         * @returns {number} when the cap blooms
         */
        strike(i, rgb, time, amount = 1, now = time) {
            if (!(i >= 0 && i < n)) return time;
            const { state, o4, o3 } = view(i);
            const bloom = time + STEM_CLIMB;
            let carried;
            if (storeT0[i] > now) {
                // An earlier swimmer is still on its way: the cap goes on showing what it showed
                // (re-based to the new bloom), and the light on its way adds to how much.
                const rebase = Math.exp(-(bloom - storeT0[i]) / STORE_HOLD);
                for (let c = 0; c < 3; c++) state.aPrev[o3 + c] *= rebase;
                carried = Math.max(state.aStore[o4], state.aStore[o4 + 1], state.aStore[o4 + 2]);
            } else {
                // What it shows until the bloom is what it holds NOW (a wave still on its way
                // voids that when it passes, in the shader); what carries into the new light is
                // what would still be there at the bloom.
                const decay = Math.exp(-(bloom - storeT0[i]) / STORE_HOLD);
                const showing = alive(i, now) > 0 ? decay : 0;
                state.aPrev.set([0, 1, 2].map((c) => state.aStore[o4 + c] * showing), o3);
                const kept = alive(i, bloom) > 0 ? decay : 0;
                carried = Math.max(state.aStore[o4], state.aStore[o4 + 1], state.aStore[o4 + 2]) * kept;
            }
            // The newest colour wins the cap (two pieces' colours summed would only wash out);
            // what it already held adds to how much.
            const mag = Math.min(STORE_MAX, carried * 0.6 + amount * 0.75);
            state.aStore.set([rgb[0] * mag, rgb[1] * mag, rgb[2] * mag, bloom], o4);
            storeT0[i] = bloom;
            // A wave still on its way to this cap would void the new colour unseen: it keeps it.
            if (cutAt[i] > bloom) {
                cutAt[i] = NEVER;
                state.aCut[where[i].slot] = NEVER;
            }
            schedule(i, rgb[0] * amount * 1.5, rgb[1] * amount * 1.5, rgb[2] * amount * 1.5, bloom);
            flush();
            return bloom;
        },
        /**
         * A clear: a wave leaves (hx, hz) at `time` and every mushroom answers as it passes — in
         * the wave's colour and in whatever colour it was holding, which is then gone.
         * @returns {{ released: number, passes: Float32Array }}  light let go, and each pass time
         */
        release(time, hx, hz, rgb, strength = 1, { squeeze = 1 } = {}) {
            let released = 0;
            for (let i = 0; i < n; i++) {
                const m = list[i];
                const { state, o4 } = view(i);
                const pass = time + clearPassTime(Math.hypot((m.court ? m.x * squeeze : m.x) - hx, m.z - hz));
                passes[i] = pass;
                const k = alive(i, pass);
                const o3 = where[i].slot * 3;
                if (storeT0[i] > pass) {
                    // A swimmer arrives after the wave has gone by: the wave takes what the cap
                    // was showing, and the bloom on its way is left to fire.
                    released += Math.max(state.aPrev[o3], state.aPrev[o3 + 1], state.aPrev[o3 + 2]) * k;
                } else {
                    // What the cap keeps through the wave is not let go; and what an earlier wave
                    // already took (all but the share it keeps) is not let go twice.
                    const given = cutAt[i] < pass && storeT0[i] < cutAt[i];
                    const go = given ? 0 : k * (1 - Math.min(1, Math.max(0, u.keep.value)));
                    const had = [state.aStore[o4] * go, state.aStore[o4 + 1] * go, state.aStore[o4 + 2] * go];
                    released += Math.max(had[0], had[1], had[2]);
                    schedule(
                        i,
                        had[0] * 2.0 + rgb[0] * strength * 0.3,
                        had[1] * 2.0 + rgb[1] * strength * 0.3,
                        had[2] * 2.0 + rgb[2] * strength * 0.3,
                        pass,
                    );
                }
                cutAt[i] = pass;
                state.aCut[where[i].slot] = pass;
            }
            flush();
            return { released, passes };
        },
        /** Fire one mushroom's bloom at `time` without touching what it holds (the elder's Great Bloom). */
        fire(i, rgb, time, amount = 1) {
            if (!(i >= 0 && i < n)) return;
            schedule(i, rgb[0] * amount, rgb[1] * amount, rgb[2] * amount, time);
        },
        /**
         * Once a frame: every waiting flash whose light starts up the stem by `now` is written —
         * or, while the cap is still burning from the last one, at its own bloom, so the cap
         * never goes dark in between. It joins what is left of the flash burning.
         */
        update(now) {
            for (const batch of batches) batch.showGrowth(u.sprout.value);
            if (pendCount <= 0) return;
            for (let i = 0; i < n; i++) {
                const base = i * 2;
                for (;;) {
                    const k = pendBloom[base] <= pendBloom[base + 1] ? 0 : 1;
                    const at = pendBloom[base + k];
                    if (at === Infinity) break;
                    burning(i, _flash);
                    // A flash still climbing blooms first.
                    if (now < _flash[3]) break;
                    const left = Math.max(_flash[0], _flash[1], _flash[2]) * Math.exp(-(now - _flash[3]) / PULSE_FADE);
                    if (now < (left > 0.03 ? at : at - STEM_CLIMB)) break;
                    join(_flash, base + k);
                    const { state, o4 } = view(i);
                    state.aPulse.set([_flash[0], _flash[1], _flash[2], at - STEM_CLIMB], o4);
                    pendBloom[base + k] = Infinity;
                    pendRGB.fill(0, (base + k) * 3, (base + k) * 3 + 3);
                    pendCount -= 1;
                }
            }
            flush();
        },
        reset() {
            Object.keys(draws).forEach((key) => {
                draws[key].showGrowth(0);
                const { state } = draws[key];
                state.aStore.fill(0);
                state.aPrev.fill(0);
                state.aCut.fill(NEVER);
                for (let i = 0; i < state.aCut.length; i++) state.aPulse.set([0, 0, 0, -100], i * 4);
                draws[key].touch();
            });
            storeT0.fill(0);
            cutAt.fill(NEVER);
            pendRGB.fill(0);
            pendBloom.fill(Infinity);
            pendCount = 0;
        },
    };
    return field;
}
