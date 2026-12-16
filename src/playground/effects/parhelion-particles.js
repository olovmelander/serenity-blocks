/**
 * Parhelion particles and pillars (spec §5.4 diamond dust, §5.5 glint pool, §5.6 hound pillars).
 *
 * Every layer is analytic and allocation-free per frame:
 * - Diamond dust: ONE instanced Sprite, screen-parametrised (100 % of the instances are on
 *   screen, parallax by depth), all motion from uDustClock. Gated instances get size 0, so
 *   they are never rasterised. Glitters hardest on the 22° ring and around the hounds, goes
 *   prismatic on the ring (below the horizon too) and is calm-masked over the card.
 * - Glint pool: ONE instanced Sprite of SLOTS × PER_SLOT motes driven by four uniformArrays of
 *   burst slots — zero attribute uploads; a dormant/expired mote has size 0.
 * - Hound pillars: ONE mesh of 6 static quads placed and lit from two uniformArrays; a dormant
 *   pillar collapses to zero area.
 * - Ice figures share two quads on the sundogs. Idle figures collapse in the vertex shader.
 *
 * Materials are PointsNodeMaterial / MeshBasicNodeMaterial, additive, no depth writes. The
 * PointsNodeMaterial multiplies sizeNode by the renderer DPR itself (sizes here are CSS px).
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    Loop,
    abs,
    acos,
    asin,
    atan,
    attribute,
    cameraPosition,
    clamp,
    cos,
    cross,
    dot,
    exp,
    float,
    fract,
    instanceIndex,
    int,
    inverseSqrt,
    length,
    max,
    min,
    mix,
    normalize,
    pow,
    round,
    screenUV,
    select,
    sin,
    smoothstep,
    step,
    uint,
    uniformArray,
    uv,
    vec2,
    vec3,
    vec4,
    vertexStage,
} from 'three/tsl';
import { hash21, noise2 } from '../../rendering/odyssey/chapter-environments/shared/odyssey-tsl-noise.js';
import {
    DOG_AZ, E, R, R22, S, U,
} from './parhelion-composition.js';
import { linearColor, phCalmBox, phSpectral } from './parhelion-optics.js';

const TWO_PI = 6.283185;
const round6 = (x) => Math.round(x * 1e6) / 1e6;
const S3 = [S.x, S.y, S.z].map(round6);
const R3 = [R.x, R.y, R.z].map(round6);
const U3 = [U.x, U.y, U.z].map(round6);
const R22S = round6(R22);
const DOG_AZS = round6(DOG_AZ);
const ES = round6(E);
/** What moonlight makes of light that adds (parhelion-materials.js MOON_SILVER). */
const MOON_SILVER = Object.freeze([0.66, 0.79, 1.0]);

/** Diamond-dust instance counts per tier (§9) and the near-bokeh class (Ultra and above). */
export const PARHELION_DUST_COUNTS = Object.freeze({
    Minimal: Object.freeze({ count: 800, near: 0 }),
    Low: Object.freeze({ count: 1600, near: 0 }),
    Medium: Object.freeze({ count: 2600, near: 0 }),
    High: Object.freeze({ count: 4000, near: 40 }),
    Ultra: Object.freeze({ count: 6000, near: 60 }),
    Extreme: Object.freeze({ count: 8000, near: 120 }),
});

function additive(material) {
    material.transparent = true;
    material.blending = THREE.AdditiveBlending;
    material.depthWrite = false;
    material.depthTest = true;
    material.fog = false;
    return material;
}

/** The sparkle profile both point layers share: a round core plus a soft four-point cross. */
// Fine six-ray flashes among smaller diamond chips. Use the same profile for
// drifting and kicked-up crystals, with rotation evaluated once per vertex.
function starProfile(phase) {
    const r = uv().sub(0.5);
    const axis = vertexStage(vec2(cos(phase), sin(phase)));
    const x = abs(dot(r, axis));
    const y = abs(dot(r, vec2(axis.y.negate(), axis.x)));
    const facet = float(1.0).sub(smoothstep(0.06, 0.225, x.mul(1.75).add(y)));
    const spokes = min(x, abs(x.mul(0.5).sub(y.mul(0.866))));
    const d2 = dot(r, r);
    return facet.mul(1.45).add(exp(spokes.mul(-82.0)).mul(exp(d2.mul(-15.0)))).add(exp(d2.mul(-26.0)).mul(0.42));
}

const wrapPi = (x) => x.sub(round(x.div(TWO_PI)).mul(TWO_PI));

// ---------------------------------------------------------------------------------------
// Diamond dust (§5.4)
// ---------------------------------------------------------------------------------------

/**
 * Builds the dust Sprite: `aSeed` (u0, v0, depth z ∈ [4, 120] ∝ z², phase) and `aKind` (size,
 * omega, hue jitter, near flag). `rng` is the playground/theme seeded RNG (never Math.random).
 */
export function buildDustSprite(material, { count, near = 0 }, rng) {
    const sprite = new THREE.Sprite(material);
    sprite.geometry = sprite.geometry.clone();
    const seed = new Float32Array(count * 4);
    const kind = new Float32Array(count * 4);
    const zMin3 = 4 ** 3;
    const zMax3 = 120 ** 3;
    for (let i = 0; i < count; i++) {
        const isNear = i < near;
        const o = i * 4;
        seed[o] = rng();
        seed[o + 1] = rng();
        seed[o + 2] = isNear ? 4 + 4 * rng() : Math.cbrt(zMin3 + rng() * (zMax3 - zMin3));
        seed[o + 3] = rng();
        kind[o] = rng();
        kind[o + 1] = rng();
        kind[o + 2] = rng();
        kind[o + 3] = isNear ? 1 : 0;
    }
    sprite.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    sprite.geometry.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 4));
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = 20;
    sprite.name = 'parhelion-diamond-dust';
    return sprite;
}

/**
 * @param {object} u shared uniforms (parhelion-materials.js)
 * @param {{ minimal?: boolean }} [options] Minimal clamps the flashes (no post / no tone map)
 */
export function createDustMaterial(u, { minimal = false } = {}) {
    const material = additive(new THREE.PointsNodeMaterial());
    material.name = 'parhelion-dust';
    material.sizeAttenuation = false;

    const seed = attribute('aSeed', 'vec4');
    const kind = attribute('aKind', 'vec4');
    const clock = u.uDustClock;
    const sVec = vec3(...S3);

    // Screen parametrisation: wind drifts left → right, crystals settle slowly; parallax by depth.
    const par = float(40.0).div(seed.z);
    const wobble = sin(clock.mul(kind.y.mul(0.2).add(0.3)).add(seed.w.mul(TWO_PI))).mul(0.004);
    const su = fract(seed.x.add(clock.mul(par).mul(0.0035)).add(wobble));
    const sv = fract(seed.y.add(clock.mul(par).mul(0.0012)));
    const ray = sVec.add(vec3(...R3).mul(su.mul(2.0).sub(1.0).mul(u.uTanHV.x)))
        .add(vec3(...U3).mul(float(1.0).sub(sv.mul(2.0)).mul(u.uTanHV.y)));
    const dir = normalize(ray);
    const cA = dot(dir, sVec);
    // Never under the snow: a crystal on a downward ray stops short of the ground.
    const groundDepth = cA.mul(23.75).div(max(dir.y.negate(), 0.001));
    const zEff = select(dir.y.lessThan(0.0), min(seed.z, groundDepth), seed.z);
    material.positionNode = u.uCamRest.add(dir.mul(zEff.div(cA)));

    // Direction terms (§5.0) for this crystal's ray.
    const a = acos(clamp(cA, -1.0, 1.0));
    const xG = a.sub(R22S);
    const ly = dot(dir, vec3(...U3));
    const inv = inverseSqrt(dir.x.mul(dir.x).add(ly.mul(ly)).add(1e-8));
    const cphi = dir.x.mul(inv);
    const sphi = ly.mul(inv);
    const az = atan(dir.x, dir.z.negate());
    const el = asin(clamp(dir.y, -1.0, 1.0));

    // Reaction arcs light the crystals on the ring: ONE loop, free while no arc is live.
    const arcs = Fn(() => {
        const acc = float(0.0).toVar();
        If(u.uArcCount.greaterThan(0), () => {
            const phiM = atan(sphi, abs(cphi));
            const phiO = atan(sphi, cphi);
            Loop(u.uArcCount, ({ i }) => {
                const slot = u.uArcs.element(i);
                const dp = wrapPi(select(slot.w.lessThan(0.5), phiM, phiO).sub(slot.x));
                const w = slot.z.mul(1.8);
                acc.addAssign(slot.y.mul(exp(dp.mul(dp).div(w.mul(w)).negate())));
            });
        });
        return acc;
    })();
    const ringBand = exp(xG.mul(xG).div(0.000324).negate());
    const ringWide = exp(xG.mul(xG).div(0.0009).negate());
    // Squares, not pow(): WGSL pow() of a negative base is undefined.
    const dAz = abs(az).sub(DOG_AZS);
    const dEl = el.sub(ES);
    const dogD = dAz.mul(dAz).add(dEl.mul(dEl));
    const dogFlare = max(u.uDogFlare.x, u.uDogFlare.y).add(1.0);
    const spokeD = wrapPi(atan(sphi, cphi).sub(u.uSpoke.x));
    const alpha = a.mul(cphi);
    const beta = a.mul(sphi);
    const pillarBand = exp(alpha.mul(alpha).div(0.0006).negate()).mul(smoothstep(0.12, 0.3, beta));
    // Forward-scatter weighted: far from the sun a flash is faint (no daytime starfield).
    const gain = float(0.03).add(exp(a.div(0.27).negate()).mul(1.8))
        .add(ringBand.mul(u.uRingFlash.mul(4.0).add(1.0)).mul(2.2))
        .add(exp(dogD.div(0.0004).negate()).mul(u.uK0.y).mul(dogFlare).mul(2.5))
        .add(arcs.mul(ringWide))
        .add(u.uSpoke.y.mul(exp(spokeD.mul(spokeD).div(0.04).negate())))
        .add(u.uCrossArm.mul(exp(alpha.mul(alpha).div(0.000144).negate())))
        // The sun pillar is plate crystals catching the sun: they glint up its column.
        .add(pillarBand.mul(u.uK1.y).mul(2.6));

    // Each plate catches the sun now and then; a top-down shower wave for Clear Sky.
    const glint = pow(sin(clock.mul(kind.y.mul(1.6).add(0.6)).add(seed.w.mul(40.0))).mul(0.5).add(0.5), 16.0);
    const wavePos = float(1.0).sub(sv).sub(fract(clock.mul(0.42)));
    const wave = exp(wavePos.mul(wavePos).div(0.004).negate());
    // The impact lifts a short fan of pale splinters from one side of the snow.
    const impact = mix(u.uChime.z, u.uChime.w, step(0.5, su));
    const spray = impact.mul(exp(abs(sv.sub(0.87)).mul(-18.0))).mul(smoothstep(0.58, 0.95, kind.z));
    const flash = max(glint, max(spray, max(u.uRingFlash.mul(ringWide), u.uShower.mul(wave))));
    // "Counting crystals": a stable hash order reveals more of them as the density rises.
    const reveal = step(hash21(vec2(float(instanceIndex).mul(0.61803), 7.1)), u.uDensity);
    const calm = phCalmBox(vec2(su, sv), u.uCalmUnion, 0.05, u.uAspect);
    const edge = pow(sin(su.mul(Math.PI)).mul(sin(sv.mul(Math.PI))), 0.3);
    const nearMul = mix(1.0, 0.25, kind.w);
    // Forward scattering: away from the sun a crystal is invisible until it flashes (no starfield).
    const ambient = exp(a.div(0.32).negate()).mul(0.03).add(0.002);
    // Diamond dust hangs in the low air: crystals thin out above ≈ 20° of elevation, so the
    // high cobalt sky never reads as a daytime starfield.
    // The halo ring and the sun pillar are exempt: their crystals glint wherever they stand.
    const lowAir = max(smoothstep(0.4, 0.14, el), max(ringWide.mul(0.8), pillarBand));
    const bright = flash.mul(gain).mul(2.2).add(ambient)
        .add(spray.mul(3.2))
        .mul(lowAir)
        .mul(u.uDustGain)
        .mul(edge)
        .mul(float(1.0).sub(calm))
        .mul(nearMul)
        .mul(minimal ? 0.6 : 1.0);
    // A glinting plate flares to a small four-point star (the cross arms need the size).
    const px = clamp(kind.x.mul(1.8).add(1.3).mul(flash.mul(4.4).add(1.0)), 1.0, 15.0).mul(mix(1.0, 2.25, kind.w));
    material.sizeNode = px.mul(reveal).mul(step(0.004, bright));

    // Warm near the sun, prismatic on the ring (more so while the prism flash runs).
    // Warm near the sun, warmer still as the Lower Sun level climbs (uWarmth).
    const warm = mix(vec3(1.0), mix(linearColor(0xFFE7B8), linearColor(0xFFCB8E), u.uWarmth), pow(max(cA, 0.0), 6.0));
    const prism = phSpectral(clamp(xG.add(0.01).div(0.03), 0.0, 1.0));
    // Single crystals refract: a flash carries a little of its own spectral hue.
    const own = mix(warm, phSpectral(kind.z), flash.mul(0.52));
    const icy = mix(own, vec3(0.33, 0.81, 1.0), spray);
    const tint = mix(icy, prism, ringWide.mul(u.uPrism.mul(0.5).add(0.5)));
    // Under the moon the dust glints silver.
    const moonlit = mix(vec3(1.0), vec3(...MOON_SILVER), u.uNight);
    // The projected centre can move away from its rest position during a
    // camera kick, especially on the nearest crystals. Clip the final rays too.
    const outside = float(1.0).sub(phCalmBox(screenUV, u.uCalmUnion, 0.024, u.uAspect));
    const profile = starProfile(seed.w.mul(TWO_PI).add(clock.mul(0.37)));
    material.colorNode = vertexStage(tint.mul(moonlit).mul(bright)).mul(profile).mul(outside);
    material.opacityNode = float(1.0);
    return material;
}

// ---------------------------------------------------------------------------------------
// Glint pool (§5.5)
// ---------------------------------------------------------------------------------------

/** Burst uniform arrays: A origin.xyz+birth, B count/life/strength/hue, C dir.xyz+speed, D mode/spread/seed/size. */
export function createBurstUniforms(slots) {
    const make = (w) => Array.from({ length: slots }, () => new THREE.Vector4(0, 0, 0, w));
    const values = {
        a: make(-1e4), b: make(1), c: make(0), d: make(0),
    };
    return {
        slots,
        values,
        uBurstA: uniformArray(values.a, 'vec4'),
        uBurstB: uniformArray(values.b, 'vec4'),
        uBurstC: uniformArray(values.c, 'vec4'),
        uBurstD: uniformArray(values.d, 'vec4'),
    };
}

export function buildGlintSprite(material, count) {
    const sprite = new THREE.Sprite(material);
    sprite.geometry = sprite.geometry.clone();
    sprite.count = count;
    sprite.frustumCulled = false;
    sprite.renderOrder = 21;
    sprite.name = 'parhelion-glint-pool';
    return sprite;
}

export function createGlintMaterial(u, bursts, perSlot) {
    const material = additive(new THREE.PointsNodeMaterial());
    material.name = 'parhelion-glints';
    material.sizeAttenuation = false;

    const per = uint(perSlot);
    const slot = instanceIndex.div(per);
    const local = float(instanceIndex.sub(slot.mul(per)));
    const a = bursts.uBurstA.element(slot);
    const b = bursts.uBurstB.element(slot);
    const c = bursts.uBurstC.element(slot);
    const d = bursts.uBurstD.element(slot);
    const age = u.uTime.sub(a.w);
    const active = step(0.0, age).mul(step(age, b.y)).mul(step(local.add(0.5), b.x));
    const h1 = hash21(vec2(local, d.z));
    const h2 = hash21(vec2(local.add(3.1), d.z));
    const h3 = hash21(vec2(local.add(7.7), d.z));
    const jitter = vec3(h1, h2, h3).sub(0.5);
    const fan = mix(1.25, 4.8, u.uMotion).mul(d.y);
    const vel0 = c.xyz.mul(c.w).add(jitter.mul(fan));
    // Spiral (mode 2): rotate the velocity about S (Rodrigues).
    const sVec = vec3(...S3);
    const th = age.mul(4.0);
    const cs = cos(th);
    const axial = sVec.mul(dot(sVec, vel0).mul(float(1.0).sub(cs)));
    const spun = vel0.mul(cs).add(cross(sVec, vel0).mul(sin(th))).add(axial);
    const vel = select(abs(d.x.sub(2.0)).lessThan(0.5), spun, vel0);
    const fall = select(abs(d.x.sub(1.0)).lessThan(0.5), vec3(0.0, age.mul(age).mul(-1.4), 0.0), vec3(0.0));
    const drift = float(1.0).sub(exp(age.mul(-2.2))).div(2.2);
    material.positionNode = a.xyz.add(vel.mul(drift)).add(vec3(1.2, -0.25, 0.4).mul(age.mul(0.3))).add(fall);

    const tn = age.div(max(b.y, 1e-3));
    const alive = smoothstep(0.0, 0.06, tn).mul(float(1.0).sub(smoothstep(0.55, 1.0, tn)));
    const flash = pow(sin(age.mul(h1.mul(6.0).add(9.0)).add(h2.mul(20.0))).mul(0.5).add(0.5), 10.0);
    const lit = alive.mul(active);
    material.sizeNode = d.w.mul(lit).mul(h3.mul(0.85).add(0.73)).mul(flash.mul(1.65).add(1.0));
    const col = phSpectral(b.w.add(h1.sub(0.5).mul(0.12))).mul(b.z.mul(flash.add(1.0)).mul(lit));
    const outside = float(1.0).sub(phCalmBox(screenUV, u.uCalmUnion, 0.05, u.uAspect));
    material.colorNode = vertexStage(col).mul(starProfile(h1.mul(TWO_PI).add(age.mul(2.2)))).mul(outside);
    material.opacityNode = float(1.0);
    return material;
}

// ---------------------------------------------------------------------------------------
// Hound pillars (§5.6)
// ---------------------------------------------------------------------------------------

/** Six static quads (12 tris): `aLane` 0..5 + quad uv; the shader places them. */
export function buildPillarGeometry(lanes = 6) {
    const positions = new Float32Array(lanes * 4 * 3);
    const uvs = new Float32Array(lanes * 4 * 2);
    const lane = new Float32Array(lanes * 4);
    const index = [];
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let k = 0; k < lanes; k++) {
        for (let c = 0; c < 4; c++) {
            uvs[(k * 4 + c) * 2] = corners[c][0];
            uvs[(k * 4 + c) * 2 + 1] = corners[c][1];
            lane[k * 4 + c] = k;
        }
        const o = k * 4;
        index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('aLane', new THREE.BufferAttribute(lane, 1));
    geometry.setIndex(index);
    return geometry;
}

/**
 * Two angular planes centred on the physical sundogs. The plane axes are
 * parallel to the camera's rest plane, so the figures stay circular at every
 * aspect. Collapse a quiet side at the vertex stage. Each live figure draws
 * from the same clock, so a cascade can leave several overlapping afterimages.
 */
export function createCrystalMaterial(u) {
    const material = additive(new THREE.MeshBasicNodeMaterial());
    material.name = 'parhelion-ice-flowers';
    const side = attribute('aLane', 'float');
    const mirror = side.mul(2.0).sub(1.0);
    const reach = 0.317;
    const c = Math.cos(E);
    const s = Math.sin(E);
    const axial = c * c * Math.cos(DOG_AZ) + s * s;
    const x = (c * Math.sin(DOG_AZ)) / axial;
    const y = (s * c * (1 - Math.cos(DOG_AZ))) / axial;
    const f = u.uFigures;
    const k = u.uCrests;
    const one = vertexStage(mix(f.x, f.y, side));
    const clockFace = max(smoothstep(0.1, 0.85, u.uChime.x).mul(0.67), u.uChime.y);
    const strength = max(max(one, clockFace), max(max(f.z, f.w), max(max(k.x, k.y), max(k.z, k.w))));
    const xy = uv().mul(2.0).sub(1.0).mul(reach)
        .mul(step(0.004, strength));
    const axis = vec3(...S3).add(vec3(...R3).mul(mirror.mul(x).add(xy.x)))
        .add(vec3(...U3).mul(xy.y.add(y)));
    material.positionNode = cameraPosition.add(axis.mul(74.0));
    material.colorNode = Fn(() => {
        const q = uv().mul(2.0).sub(1.0).mul(vec2(vertexStage(mirror), 1.0))
            .toVar();
        const r = length(q).toVar();
        const a = atan(q.y, q.x.add(1e-6)).toVar();
        const t = u.uDustClock.mul(u.uMotion).toVar();
        const aq = abs(q).toVar();
        const width = max(u.uPixAng.div(reach), 0.0026).toVar();
        // Distance in units of the plane. A fine sharp filament with its own haze.
        const line = (distance, blur = 1) => exp(abs(distance).div(width.mul(-blur)));
        const ring = (radius) => line(r.sub(radius), 1.3);
        const warm = vec3(1.0, 0.53, 0.15);
        const frost = vec3(0.24, 0.82, 1.0);
        const pearl = vec3(1.0, 0.91, 0.68);
        const light = vec3(0.0).toVar();

        // Twelve stations echo the lock count. During a chain they collect
        // slowly around both lights. Completing a circle lights all twelve.
        If(clockFace.greaterThan(0.003), () => {
            const turn = a.add(t.mul(0.087));
            const offset = abs(fract(turn.mul(6 / Math.PI).add(0.5)).sub(0.5));
            const radius = u.uChime.x.mul(0.16).add(u.uChime.y.mul(0.18)).add(0.34);
            const jewel = abs(r.sub(radius)).add(offset.mul(0.46));
            const marks = line(jewel.sub(0.05), 1.65).mul(1.7).add(exp(jewel.mul(-40.0)).mul(4.0));
            const gold = mix(frost, warm, u.uChime.y);
            light.addAssign(gold.mul(marks.add(ring(radius).mul(0.52))).mul(clockFace));
        });

        // One hound opens a kite. Two trace intersecting ice-blue orbits.
        If(one.greaterThan(0.003), () => {
            const kite = aq.x.mul(1.65).add(aq.y).sub(one.mul(0.14).add(0.18));
            light.addAssign(warm.mul(line(kite, 2.0).mul(1.6).add(line(kite.add(0.035))).mul(one)));
        });
        If(f.z.greaterThan(0.003), () => {
            const lean = sin(t.mul(1.7)).mul(0.16).add(0.62);
            const a1 = length(vec2(q.x.sub(q.y.mul(lean)).mul(1.85), q.y.add(q.x.mul(lean))));
            const a2 = length(vec2(q.x.add(q.y.mul(lean)).mul(1.85), q.y.sub(q.x.mul(lean))));
            const radius = f.z.mul(0.19).add(0.44);
            const d = min(abs(a1.sub(radius)), abs(a2.sub(radius)));
            const bead = exp(d.mul(-22.0)).mul(pow(abs(cos(a.mul(2.0).add(t.mul(2.3)))), 28.0));
            light.addAssign(frost.mul(line(d, 1.95).mul(1.5).add(bead.mul(1.9))).mul(f.z));
        });
        // Three strokes part like the barbs of a feather, away from the well.
        If(f.w.greaterThan(0.003), () => {
            const along = max(q.x, 0.0);
            const h = aq.y.sub(along.mul(along).mul(0.38));
            const wave = h.sub(sin(along.mul(5.0).sub(t.mul(2.0))).mul(0.025));
            const flight = smoothstep(0.0, 0.13, along).mul(float(1.0).sub(smoothstep(0.48, 0.95, r)));
            const plume = line(wave, 1.7).add(line(wave.sub(along.mul(0.26)), 1.6))
                .add(line(wave.sub(along.mul(0.61)), 1.4));
            const tint = mix(vec3(1.0, 0.28, 0.09), vec3(1.0, 0.74, 0.31), aq.y);
            light.addAssign(tint.mul(plume.mul(2.6).add(exp(abs(wave).mul(-9.0)).mul(0.28))).mul(flight.mul(f.w)));
        });

        // Give the larger clear priority when a chain overlaps the smaller figures.
        light.mulAssign(float(1.0).sub(max(k.x, k.y).mul(0.84)));
        If(k.x.greaterThan(0.003), () => {
            // Four lines. A solar corona with long and short lancets.
            const angle = a.add(t.mul(0.21));
            const taper = float(1.0).sub(smoothstep(0.15, 0.9, r));
            const rays = line(sin(angle.mul(8.0)).mul(r), 3.2).mul(2.2)
                .add(pow(abs(cos(angle.mul(16.0))), 9.0).mul(taper).mul(0.45));
            const saw = r.sub(abs(sin(angle.mul(8.0))).mul(-0.2)).sub(0.58);
            light.addAssign(warm.mul(rays.add(line(saw, 2.2)).mul(taper).mul(k.x).mul(1.8)));
        });
        If(k.y.greaterThan(0.003), () => {
            // The Sun Cross. A square and a diamond bracket each cardinal.
            const angle = a.add(t.mul(0.24));
            const square = abs(vec2(cos(angle), sin(angle)).mul(r));
            const radius = k.y.mul(0.23).add(0.35);
            const rim = max(square.x, square.y).sub(radius.mul(0.707));
            const diamond = square.x.add(square.y).sub(radius);
            const edge = min(abs(rim), abs(diamond));
            const points = line(min(square.x, square.y), 1.7).mul(1.35);
            light.addAssign(pearl.mul(line(edge, 1.5).add(points).mul(k.y)));
            light.addAssign(warm.mul(ring(radius).add(ring(radius.add(0.03))).mul(k.y)));
        });
        If(k.w.greaterThan(0.003), () => {
            // Counter-rotating wisps curl into the turn of the large wheel.
            const turn = a.add(u.uRays.y.mul(0.5)).add(r.mul(3.9));
            const spiral = abs(sin(turn.mul(1.5))).mul(r);
            const hook = line(spiral, 1.8).add(exp(spiral.mul(-17.0)).mul(0.43));
            light.addAssign(vec3(0.62, 0.34, 1.0).mul(hook.mul(k.w).mul(1.6)));
        });
        light.mulAssign(float(1.0).sub(k.z.mul(0.95)));
        If(k.z.greaterThan(0.003), () => {
            // A perfect clear grows a sixfold crystal. Fold into one 60 degree
            // sector and draw its spine, side branches, prismatic tips and rim.
            const angle = a.add(t.mul(0.16));
            const sector = abs(fract(angle.mul(3 / Math.PI).add(0.5)).sub(0.5)).mul(Math.PI / 3);
            const h = cos(sector).mul(r);
            const w = sin(sector).mul(r);
            const fork = h.sub(w.mul(0.64));
            const branches = min(abs(fork.sub(0.34)), abs(fork.sub(0.49)));
            const arms = line(branches, 1.5).mul(float(1.0).sub(smoothstep(0.08, 0.2, w)));
            const spine = line(w, 1.6).mul(float(1.0).sub(smoothstep(0.68, 0.86, r)));
            const tips = line(abs(h.sub(0.72)).add(w.mul(1.9)).sub(0.095), 1.7);
            const colour = mix(frost, vec3(1.0, 0.41, 0.76), sin(a.mul(2.0).add(t)).mul(0.5).add(0.5));
            light.addAssign(colour.mul(arms.add(tips).add(spine).mul(2.3).add(ring(0.46))).mul(k.z));
        });
        const outside = float(1.0).sub(phCalmBox(screenUV, u.uCalmUnion, 0.07, u.uAspect));
        const vignette = float(1.0).sub(smoothstep(0.76, 0.99, r));
        return light.mul(outside.mul(vignette)).div(max(1.0, dot(light, vec3(0.22, 0.35, 0.12))));
    })();
    material.opacityNode = float(1.0);
    return material;
}

/** Hound pillars. Minimal omits the noise read for fluttering facets. */
export function createPillarMaterial(u, { glitter = true } = {}) {
    const material = additive(new THREE.MeshBasicNodeMaterial());
    material.name = 'parhelion-pillars';
    material.side = THREE.FrontSide;

    const k = int(attribute('aLane', 'float'));
    const place = u.uPillarPlace.element(k);
    const st = u.uPillars.element(k);
    const age = u.uTime.sub(st.x);
    const lifeK = max(st.w, 1e-3);
    const alive = smoothstep(0.0, 0.15, age).mul(float(1.0).sub(smoothstep(lifeK.mul(0.55), lifeK, age)))
        .mul(step(0.0, age));
    const base = vec3(place.x, 0.0, place.y);
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), u.uCamRest.sub(base)));
    const q = uv();
    // A dormant pillar has zero width: nothing is rasterised.
    material.positionNode = base.add(right.mul(q.x.sub(0.5).mul(place.z).mul(step(0.001, alive))))
        .add(vec3(0.0, 1.0, 0.0).mul(q.y.mul(place.w)));

    const state = vertexStage(vec4(age, alive, st.y, st.z));
    const life = vertexStage(lifeK);
    const ax = q.x.sub(0.5).mul(2.0);
    const beadV = mix(state.w, 1.05, smoothstep(0.0, life.mul(0.7), state.x));
    const shaft = smoothstep(0.0, 0.25, q.y).mul(float(1.0).sub(smoothstep(0.75, 1.0, q.y)));
    // A light pillar is a soft column: a bright narrow core inside a wide, faint skirt of the
    // same light (the old hairline read as a scratch on the lens).
    const along = shaft.mul(0.72).add(0.28).mul(float(1.0).sub(smoothstep(0.86, 1.0, q.y)));
    const core = exp(ax.mul(ax).mul(-26.0)).mul(along);
    const skirt = exp(ax.mul(ax).mul(-3.4)).mul(0.3).mul(along);
    const bd = q.y.sub(beadV).div(0.032);
    const braid = abs(ax).sub(sin(q.y.mul(16.0).sub(state.x.mul(u.uMotion).mul(2.7))).mul(0.14).add(0.46));
    const thread = exp(abs(braid).mul(-19.0)).mul(shaft).mul(0.54);
    const bead = exp(bd.mul(bd).negate()).mul(exp(ax.mul(ax).mul(-4.0))).mul(1.8);
    const sparkle = glitter
        ? smoothstep(0.45, 0.7, noise2(vec2(attribute('aLane', 'float').mul(3.7), q.y.mul(90.0).sub(u.uDustClock.mul(1.6))))).mul(0.56)
        : float(0.0);
    const gold = mix(mix(linearColor(0xFFD98A), linearColor(0xFFF4DC), q.y), vec3(...MOON_SILVER), u.uNight);
    // The glitter rides the core only: on the skirt it tore the column's edge into flames.
    const blue = vec3(0.36, 0.63, 1.0).mul(thread.mul(sparkle.add(0.8)));
    const centre = gold.mul(core.mul(sparkle.add(0.58)).add(skirt).add(bead));
    material.colorNode = centre.add(blue).mul(state.z.mul(state.y));
    material.opacityNode = float(1.0);
    return material;
}

// ---------------------------------------------------------------------------------------
// The avenue's answer (a back-to-back): a pillar of light over stone after stone
// ---------------------------------------------------------------------------------------

/**
 * One quad a far stone, in the stones' own order: `aLane` its row in uFarStones, `aRank` its
 * place in the wave (nearest first), `aHue` its light on the spectral ramp.
 * @param {ReadonlyArray<ReadonlyArray<number>>} stones `[x, z, halfWidth, height, …]`
 */
export function buildAvenueGeometry(stones) {
    const geometry = buildPillarGeometry(stones.length);
    const order = stones.map((s, i) => [Math.hypot(s[0], s[1]), i]).sort((a, b) => a[0] - b[0]);
    const rank = new Float32Array(stones.length * 4);
    const hue = new Float32Array(stones.length * 4);
    order.forEach(([, index], place) => {
        for (let c = 0; c < 4; c++) {
            rank[index * 4 + c] = place;
            // Alternating warm and cool down the row: ember-gold, white, ice.
            hue[index * 4 + c] = [0.34, 0.62, 0.9, 0.48][place % 4];
        }
    });
    geometry.setAttribute('aRank', new THREE.BufferAttribute(rank, 1));
    geometry.setAttribute('aHue', new THREE.BufferAttribute(hue, 1));
    return geometry;
}

/**
 * Light pillars over the standing stones: what diamond dust does over every lamp on a cold
 * night, here over each stone of the avenue in turn, the wave running out to the horizon. A
 * dormant pillar has zero width.
 * @param {object} u shared uniforms (uFarStones, uAvenue, uTime, uCamRest, uNight)
 */
export function createAvenueMaterial(u) {
    const material = additive(new THREE.MeshBasicNodeMaterial());
    material.name = 'parhelion-avenue';
    material.side = THREE.FrontSide;

    const k = int(attribute('aLane', 'float'));
    const stone = u.uFarStones.element(k);
    const age = u.uTime.sub(u.uAvenue.x).sub(attribute('aRank', 'float').mul(u.uAvenue.z));
    const lifeK = max(u.uAvenue.w, 1e-3);
    const alive = smoothstep(0.0, 0.22, age).mul(float(1.0).sub(smoothstep(lifeK.mul(0.4), lifeK, age)))
        .mul(step(0.0, age)).mul(u.uAvenue.y);
    const base = vec3(stone.x, stone.w.mul(0.8), stone.y);
    const right = normalize(cross(vec3(0.0, 1.0, 0.0), u.uCamRest.sub(base)));
    const q = uv();
    material.positionNode = base.add(right.mul(q.x.sub(0.5).mul(stone.z.mul(3.4)).mul(step(0.001, alive))))
        .add(vec3(0.0, 1.0, 0.0).mul(q.y.mul(stone.w.mul(6.0))));

    const state = vertexStage(vec3(age.div(lifeK), alive, attribute('aHue', 'float')));
    const ax = q.x.sub(0.5).mul(2.0);
    const column = exp(ax.mul(ax).mul(-14.0)).add(exp(ax.mul(ax).mul(-2.6)).mul(0.3));
    // Brightest over the stone, thinning upward; a knot of light climbs it once.
    const rise = exp(q.y.mul(-2.6)).mul(smoothstep(0.0, 0.03, q.y)).mul(float(1.0).sub(smoothstep(0.8, 1.0, q.y)));
    const kd = q.y.sub(state.x.mul(1.3)).div(0.07);
    const knot = exp(kd.mul(kd).negate()).mul(0.8);
    const lantern = abs(ax).mul(0.105).add(abs(q.y.sub(0.12))).sub(0.074);
    const jewel = exp(abs(lantern).mul(-115.0)).mul(smoothstep(0.12, 0.31, state.x));
    const light = mix(phSpectral(state.z), vec3(...MOON_SILVER), u.uNight);
    const tint = mix(vec3(0.14, 0.64, 1.0), light, smoothstep(0.18, 0.52, state.x));
    material.colorNode = tint.mul(column.mul(rise.add(knot))).add(vec3(1.0, 0.55, 0.21).mul(jewel)).mul(state.y);
    material.opacityNode = float(1.0);
    return material;
}
