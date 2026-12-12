/**
 * Shifting Sands — sand, glitter and dust. Five instanced systems, one draw each.
 * The world clock drives the motion of the grains with no per-frame particle uploads.
 *
 *  - Worm sand: curtains of sand pouring off the breaching body (each grain is born on the body
 *    at its own spawn time and falls ballistically, so the cascade trails the moving arch); the
 *    crown of sand thrown up where the maw erupts and where it strikes; the low wall of dust that
 *    races out from both; the dust boiling round the body; and the column the hole breathes out
 *    as it falls in behind the tail. Every grain reads its age off the worm's path clock, so the
 *    sand outlives the body and thins away on its own — nothing is switched off.
 *  - Gold motes: gold dust glittering in the air, drifting with the wind; the motes toward the suns
 *    flash in forward scatter. Pixel-floored so they never vanish into sub-pixel speckle.
 *  - Spindrift: veils of sand torn off the crests by the wind, seated on real crest points found
 *    on the CPU dune field, streaming downwind and glowing gold where they are backlit.
 *  - Dust geysers: columns of gold dust and sand (line clears), slot-pooled (a new column takes
 *    the slot with the least column left, so a clear never yanks a rising one away).
 *  - Grain trails follow quadratic curves along the edges of the screen. Each event updates
 *    a strip of control points in the existing buffer.
 *
 * Blending: premultiplied "over" (One, OneMinusSrcAlpha) for every system, so a grain can be
 * alpha dust and additive glow at once — rgb·a + emission, a.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    abs,
    attribute,
    cameraPosition,
    cameraProjectionMatrix,
    cameraViewMatrix,
    clamp,
    cos,
    cross,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    normalize,
    positionGeometry,
    pow,
    sin,
    smoothstep,
    sqrt,
    step,
    uniformArray,
    uv,
    vec2,
    vec3,
    vec4,
    vertexStage,
} from 'three/tsl';
import { DUNE } from './shifting-sands-terrain.js';
import { mulberry32, ssPhaseHG, ssTexNoise } from './shifting-sands-tsl.js';
import { WORM_SLOTS } from './shifting-sands-worm.js';

const TAU = Math.PI * 2;

/** Per-tier instance budgets (wormSand: per worm; a worm that is under the sand draws none). */
export const FX_TIERS = Object.freeze({
    Minimal: {
        wormSand: 350, motes: 300, spindrift: 24, blowPerSlot: 60,
    },
    Low: {
        wormSand: 600, motes: 600, spindrift: 36, blowPerSlot: 110,
    },
    Medium: {
        wormSand: 1100, motes: 1000, spindrift: 80, blowPerSlot: 170,
    },
    High: {
        wormSand: 2150, motes: 1500, spindrift: 130, blowPerSlot: 240,
    },
    Ultra: {
        wormSand: 2400, motes: 2200, spindrift: 170, blowPerSlot: 300,
    },
    Extreme: {
        wormSand: 3000, motes: 3000, spindrift: 210, blowPerSlot: 360,
    },
});

/** Geyser columns that can stand at once: a cascade's waves and a perfect clear's ring of six. */
export const BLOW_SLOTS = 6;

function quadGeometry(count, seed, extra = null) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
    ], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    const rand = mulberry32(seed);
    const seeds = new Float32Array(Math.max(1, count) * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    if (extra) {
        Object.keys(extra).forEach((k) => geometry.setAttribute(k, extra[k]));
    }
    geometry.instanceCount = count;
    return geometry;
}

export function fxMaterial(name) {
    const m = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
    });
    m.name = name;
    m.fog = false;
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor;
    m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.forceSinglePass = true;
    return m;
}

/** Clip position of a camera-facing quad corner around `center` (view-space offset). */
function billboardClip(center, offset) {
    const vp = cameraViewMatrix.mul(vec4(center, 1.0));
    return cameraProjectionMatrix.mul(vec4(vp.xy.add(offset), vp.z, 1.0));
}

/**
 * Dust lit by the twin suns: violet sky fill + forward scattering (backlit grains glow).
 * `diffuse` is the share of sunlight a thick cloud scatters back whatever the angle: without it
 * dust only shows against the suns.
 */
export function dustRadiance(shared, albedo, worldPos, forward = 1.0, diffuse = 0.0) {
    const {
        uSunA, uSunB, uSunLightA, uSunLightB, uUpper, uZenith, uMoonDir, uMoonLight, uGlowA,
    } = shared;
    const vdir = normalize(worldPos.sub(cameraPosition));
    const fwdA = ssPhaseHG(dot(vdir, uSunA), float(0.62)).mul(forward);
    const pA = fwdA.add(float(0.07).add(diffuse));
    const pB = ssPhaseHG(dot(vdir, uSunB), float(0.66)).mul(forward).add(float(0.05).add(float(diffuse).mul(0.6)));
    // By night the moons light it (silver, from over the Sentinel), and dust between the eye and
    // the place a sun went down still catches the afterglow.
    const pM = ssPhaseHG(dot(vdir, uMoonDir), float(0.55)).mul(forward).add(float(0.1).add(float(diffuse).mul(0.8)));
    const fill = uUpper.mul(0.55).add(uZenith.mul(0.4));
    return albedo.mul(uSunLightA.mul(pA).add(uSunLightB.mul(pB)).add(uGlowA.mul(fwdA.mul(0.22))).add(fill))
        .add(vec3(0.62, 0.66, 0.74).mul(uMoonLight).mul(pM));
}

/**
 * How a round puff of dust takes the light: the quad is read as the near side of a ball, and it
 * is brighter on the side the brightest light stands (the ember, the white sun once the ember has
 * set, the moons by night), with a wide wrap so a heap of puffs has one form and no puff shows
 * its own terminator. `st` is the quad's own coordinate (−0.5..0.5). Returns a factor round 1.
 */
function puffShade(shared, st) {
    const {
        uSunA, uSunB, uSunLightA, uSunLightB, uMoonDir, uMoonLight,
    } = shared;
    const r2 = clamp(dot(st, st).mul(4.0), 0.0, 1.0);
    const n = vec3(st.x.mul(2.0), st.y.mul(2.0), sqrt(float(1.0).sub(r2)));
    const wA = uSunLightA.r;
    const wB = uSunLightB.r.mul(0.8);
    const wM = uMoonLight.b.mul(1.6);
    const towards = cameraViewMatrix.mul(vec4(
        uSunA.mul(wA).add(uSunB.mul(wB)).add(uMoonDir.mul(wM)).add(vec3(0.0, 0.02, 0.0)),
        0.0,
    )).xyz;
    const L = towards.div(max(length(towards), 1e-3));
    return dot(n, L).mul(0.42).add(0.86);
}

// ─────────────────────────────────────────────────────────────────────────────
// Worm sand: everything the body throws, drags and leaves hanging
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Share of one worm's pool per kind of grain, in kind order:
 *   0 cascade — sand pouring off the body in the air (streaks, looping)
 *   1 spray   — sand flung from a foot of the arch while the body runs through it (streaks, looping)
 *   2 burst   — the crown thrown up when the maw pierces a foot: the eruption, the strike (streaks)
 *   3 churn   — dust boiling round a foot while the body fills it (billows, looping)
 *   4 surge   — a low wall of dust racing out along the sand from the eruption / the strike (billows)
 *   5 slump   — the hole falling in behind the tail and breathing out a column of dust (billows)
 * A foot is where the body pierces the sand: 0 where the worm comes up, 1 where it goes down.
 */
const SAND_SHARES = Object.freeze([0.34, 0.16, 0.24, 0.11, 0.08, 0.07]);

/**
 * @param {object} shared world uniforms + atmosphere
 * @param {object} worm   createWorm() result (its per-slot path uniforms drive the sand)
 * @param {number} perWorm instances per worm slot
 */
export function createWormSand(shared, worm, perWorm) {
    const per = Math.max(0, perWorm | 0);
    const n = per * WORM_SLOTS;
    const rand = mulberry32(2718);
    const tags = new Float32Array(Math.max(1, n) * 4); // kind, foot, worm slot
    const seeds2 = new Float32Array(Math.max(1, n) * 4);
    for (let i = 0; i < n; i++) {
        const f = ((i % per) + 0.5) / per;
        let kind = SAND_SHARES.length - 1;
        let acc = 0;
        for (let k = 0; k < SAND_SHARES.length; k++) {
            acc += SAND_SHARES[k];
            if (f < acc) {
                kind = k;
                break;
            }
        }
        tags[i * 4] = kind;
        tags[i * 4 + 1] = rand() < 0.5 ? 0 : 1;
        tags[i * 4 + 2] = Math.floor(i / per);
    }
    for (let i = 0; i < seeds2.length; i++) seeds2[i] = rand();
    const geometry = quadGeometry(n, 4242, {
        aSand: new THREE.InstancedBufferAttribute(tags, 4),
        aSeed2: new THREE.InstancedBufferAttribute(seeds2, 4),
    });
    const material = fxMaterial('shifting-sands-worm-sand');
    const {
        uTime, atmosphere, noiseTex, uWindDir, uPxScale,
    } = shared;
    const {
        uB0, uB1, uB2, uB3, uB4,
    } = worm.uniforms;
    const FEET = WORM_SLOTS * 2;
    // Where each worm pierces the sand: the point (xyz) and the slope of the sand there (xz).
    const uFeet = uniformArray(Array.from({ length: FEET }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4');
    const uFeetSlope = uniformArray(Array.from({ length: FEET }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4');

    const seed = attribute('aSeed', 'vec4');
    const seed2 = attribute('aSeed2', 'vec4');
    const tag = attribute('aSand', 'vec4');
    const kind = tag.x;
    const site = tag.y;
    const slot = tag.z.toInt();
    const isKind = (k) => float(1.0).sub(step(0.5, abs(kind.sub(k))));
    const isCascade = isKind(0);
    const isBurst = isKind(2);
    const isChurn = isKind(3);
    const isSurge = isKind(4);
    const isSlump = isKind(5);
    const isEjecta = isKind(1).add(isBurst);
    // The heavy grains fly on parabolas. Follow selected clumps with
    // drifting fines so the jet has a continuous, translucent core.
    const fines = isEjecta.mul(step(0.74, seed.x)).add(isCascade.mul(step(0.8, seed.x)));
    const isDust = step(2.5, kind).add(fines);

    const B0 = uB0.element(slot);
    const B1 = uB1.element(slot);
    const B2 = uB2.element(slot);
    const B3 = uB3.element(slot);
    const B4 = uB4.element(slot);
    const footIndex = tag.z.mul(2.0).add(site).toInt();
    const foot = uFeet.element(footIndex).xyz;
    const slope = uFeetSlope.element(footIndex).xy;
    const footUp = uFeet.element(tag.z.mul(2.0).toInt()).xyz;
    const footDown = uFeet.element(tag.z.mul(2.0).add(1.0).toInt()).xyz;

    const O = B0.xyz;
    const phiHead = B0.w;
    const D = vec3(B1.x, 0.0, B1.y);
    const Y = vec3(0.0, 1.0, 0.0);
    const W = vec3(uWindDir.x, 0.0, uWindDir.y);
    const a = B1.z;
    const b = B1.w;
    const k = B2.x;
    const R = B2.y;
    const span = B2.z;
    const omega = B3.x;
    const phiUp = B3.y;
    const phiDown = B3.w;
    const pathAt = (phi) => O.add(D.mul(a.mul(sin(phi)))).add(Y.mul(b.mul(cos(phi)).sub(k)));
    const tangentAt = (phi) => normalize(D.mul(a.mul(cos(phi))).sub(Y.mul(b.mul(sin(phi)))));
    const g = float(26.0);
    // Speeds grow with √size, so a giant's sand hangs longer and reads as heavier.
    const sv = sqrt(max(R, 1.0).div(30.0));

    // ── Clocks (s), all read off the path clock φ_head: nothing here knows about "now" ──
    const tHead = phiHead.sub(mix(phiUp, phiDown, site)).div(omega); // since the maw pierced this foot
    const tTail = tHead.sub(span.div(omega)); // since the tail left it
    const loopAge = (life) => fract(uTime.div(life).add(seed.z)).mul(life);
    /** 1 if a looping grain was born while the body filled its foot. */
    const bornFilled = (age) => step(0.0, tHead.sub(age)).mul(step(tTail.sub(age), 0.0));
    const shotLive = (age, life) => step(0.0, age).mul(step(age, life));
    const settle = (age, rate) => float(1.0).sub(exp(max(age, 0.0).mul(rate).negate())).div(rate);

    // ── 0 · Cascade: born on the back of the body at its own spawn time, falls and drifts ──
    const lifeC = seed.y.mul(1.8).add(2.4);
    const ageC = loopAge(lifeC);
    const sigma = seed.w.mul(seed.w).mul(0.86);
    const phiS = phiHead.sub(ageC.mul(omega)).sub(sigma.mul(span));
    const Tc = tangentAt(phiS);
    const Pn = normalize(cross(D, Y));
    const Bn = cross(Pn, Tc); // the outside of the arch
    const topDir = normalize(Bn.add(Pn.mul(seed2.x.sub(0.5).mul(2.4))));
    const taperC = mix(float(1.0), float(0.3), smoothstep(0.32, 1.0, sigma));
    const v0C = Tc.mul(B3.z.mul(0.33)).add(topDir.mul(seed2.y.mul(7.0).add(3.0)));
    const bornC = pathAt(phiS).add(topDir.mul(R.mul(taperC)));
    const posC = bornC.add(v0C.mul(ageC)).sub(Y.mul(ageC.mul(ageC).mul(g.mul(0.5))))
        .add(W.mul(ageC.mul(seed.x.mul(8.0).add(4.0))));
    const velC = v0C.sub(Y.mul(ageC.mul(g)));
    const aboveC = smoothstep(0.0, 0.07, phiS.sub(phiUp)).mul(smoothstep(0.0, 0.07, phiDown.sub(phiS)));
    // The body sheds most of its load just after it has risen.
    const carried = mix(float(1.0), float(0.54), smoothstep(0.0, 1.9, phiS.sub(phiUp)));
    const runC = clamp(dot(posC.sub(footUp), D).div(max(dot(footDown.sub(footUp), D), 1.0)), 0.0, 1.0);
    const groundC = mix(footUp.y, footDown.y, runC);
    const aliveC = aboveC.mul(carried).mul(smoothstep(groundC.sub(3.0), groundC.add(6.0), posC.y));
    const fadeC = smoothstep(0.0, 0.3, ageC).mul(float(1.0).sub(smoothstep(lifeC.mul(0.6), lifeC, ageC)));
    // Fine grains with a few clods among them (the cube keeps the clods rare).
    const clod = seed2.w.mul(seed2.w).mul(seed2.w);
    const sizeC = R.mul(clod.mul(0.036).add(0.018)).add(ageC.mul(0.35));

    // ── 1 · Spray, 2 · Burst: ballistic sand from a foot (a crown: the wide grains fly low) ──
    const lifeE = mix(seed.y.mul(1.8).add(2.4), seed.y.mul(2.6).add(3.4), isBurst);
    const ageLoopE = loopAge(lifeE);
    const ageShotE = tHead.sub(seed.w.mul(seed.w).mul(1.65)); // several staggered waves
    const ageE = max(mix(ageLoopE, ageShotE, isBurst), 0.0);
    const liveE = mix(bornFilled(ageLoopE), shotLive(ageShotE, lifeE), isBurst);
    const ang = seed2.x.mul(TAU);
    const radial = vec3(cos(ang), 0.0, sin(ang));
    // The strike carries the worm's own momentum: its sand is thrown on ahead of the dive.
    const fwd = D.mul(mix(float(0.25), float(0.9), site));
    // Closely spaced grains leave together in fingers. A few outrun
    // the crown, then break away under gravity and the crosswind.
    const finger = sin(ang.mul(9.0).add(site.mul(3.3))).mul(0.5).add(0.5);
    const v0E = radial.mul(seed2.y.mul(52.0).add(18.0))
        .add(Y.mul(seed2.z.mul(39.0).add(43.0).add(finger.mul(52.0)).mul(float(1.0).sub(seed2.y.mul(0.46)))))
        .add(fwd.mul(seed2.w.mul(26.0).add(6.0)))
        .mul(mix(float(0.55), float(1.0), isBurst).mul(sv));
    const posE = foot.add(radial.mul(R.mul(seed2.w.mul(0.5).add(0.8)))).add(Y.mul(R.mul(0.15)))
        .add(v0E.mul(ageE)).sub(Y.mul(ageE.mul(ageE).mul(g.mul(0.5))))
        .add(W.mul(ageE.mul(seed.x.mul(5.0).add(3.0))));
    const velE = v0E.sub(Y.mul(ageE.mul(g)));
    const groundE = foot.y.add(dot(posE.xz.sub(foot.xz), slope));
    const aliveE = liveE.mul(smoothstep(groundE.sub(2.0), groundE.add(5.0), posE.y));
    const fadeE = smoothstep(0.0, 0.12, ageE).mul(float(1.0).sub(smoothstep(lifeE.mul(0.6), lifeE, ageE)));
    const sizeE = R.mul(clod.mul(0.052).add(0.018)).add(ageE.mul(0.3));

    // ── 3 · Churn: dust boiling up around the foot while the body runs through it ──
    const lifeH = seed.y.mul(2.6).add(3.6);
    const ageH = loopAge(lifeH);
    const posH = foot
        .add(radial.mul(R.mul(seed2.y.mul(0.55).add(1.05)).add(ageH.mul(seed2.w.mul(7.0).add(4.0)).mul(sv))))
        .add(Y.mul(R.mul(0.25).add(settle(ageH, 0.74).mul(seed2.z.mul(31.0).add(11.0)).mul(sv))))
        .add(W.mul(ageH.mul(seed.x.mul(6.0).add(5.0))));
    const sizeH = R.mul(ageH.div(lifeH).mul(1.5).add(0.98));

    // ── 4 · Surge: when the maw pierces, a low wall of dust races out along the sand ──
    const lifeU = seed.y.mul(2.6).add(3.8);
    const rawU = tHead.sub(seed.w.mul(0.55));
    const ageU = max(rawU, 0.0);
    const sizeU = R.mul(settle(ageU, 0.7).mul(1.33).add(0.55));
    const flatU = foot.add(normalize(radial.add(fwd.mul(0.6))).mul(R.mul(0.9).add(settle(ageU, 0.85)
        .mul(seed2.y.mul(44.0).add(52.0)).mul(sv)))).add(W.mul(ageU.mul(seed.x.mul(4.0).add(3.0))));
    const groundU = foot.y.add(dot(flatU.xz.sub(foot.xz), slope));
    const posU = vec3(
        flatU.x,
        groundU.add(sizeU.mul(0.28)).add(ageU.mul(seed2.z.mul(5.0).add(2.0)).mul(sv)),
        flatU.z,
    );

    // ── 5 · Slump: the hole falls in behind the tail and breathes out a slow column of dust ──
    const lifeL = seed.y.mul(3.0).add(4.4);
    const rawL = tTail.sub(seed.w.mul(1.1).sub(0.4));
    const ageL = max(rawL, 0.0);
    const posL = foot.add(radial.mul(R.mul(1.25).mul(sqrt(seed2.y)).add(ageL.mul(seed2.y.mul(6.0).add(2.0)))))
        .add(Y.mul(R.mul(0.2).add(settle(ageL, 0.6).mul(seed2.z.mul(seed2.z).mul(26.0).add(5.0)).mul(sv))))
        .add(W.mul(ageL.mul(seed.x.mul(9.0).add(5.0))));
    // The dive's is the larger: a whole worm has just gone down it.
    const sizeL = R.mul(settle(ageL, 0.5).mul(0.85).add(0.8)).mul(mix(float(0.85), float(1.15), site));

    // ── One grain out of the six ──
    const pick = (c, e, h, u, l) => {
        const grains = c.mul(isCascade).add(e.mul(isEjecta));
        return grains.add(h.mul(isChurn)).add(u.mul(isSurge)).add(l.mul(isSlump));
    };
    const center = pick(posC, posE, posH, posU, posL);
    // Grains never fall below a pixel and a half: far sand thins instead of flickering.
    const eyeDepth = max(cameraViewMatrix.mul(vec4(center, 1.0)).z.negate(), 1.0);
    const sizeFloor = eyeDepth.div(uPxScale).mul(1.68).mul(float(1.0).sub(isDust));
    const size = max(pick(sizeC, sizeE, sizeH, sizeU, sizeL), sizeFloor)
        .add(fines.mul(R).mul(seed2.w.mul(0.56).add(0.27)));
    const life = pick(lifeC, lifeE, lifeH, lifeU, lifeL);
    const age = pick(ageC, ageE, ageH, ageU, ageL);
    const fadeDust = smoothstep(float(0.0), life.mul(0.12), age)
        .mul(float(1.0).sub(smoothstep(life.mul(0.42), life, age)));
    const alpha = pick(
        aliveC.mul(fadeC).mul(0.85),
        aliveE.mul(fadeE).mul(0.82),
        bornFilled(ageH).mul(fadeDust).mul(0.42),
        shotLive(rawU, lifeU).mul(fadeDust).mul(0.5),
        shotLive(rawL, lifeL).mul(fadeDust).mul(0.32),
    ).mul(step(0.5, R)).mul(B4.y);
    const age01 = age.div(life);
    // Height of a billow's centre above the sand, in billow sizes (the fragment seats it there).
    const lift = center.y.sub(foot.y.add(dot(center.xz.sub(foot.xz), slope))).div(max(size, 1e-3));

    // Streak the grains along their flight; billows face the camera.
    const vel = velC.mul(isCascade).add(velE.mul(isEjecta));
    const dir2 = normalize(cameraViewMatrix.mul(vec4(vel, 0.0)).xy.add(vec2(1e-4, 0.0)));
    const q = positionGeometry.xy;
    const stretch = mix(float(1.3), float(4.0), clamp(length(vel).div(70.0), 0.0, 1.0));
    const streak = dir2.mul(q.x.mul(stretch)).add(vec2(dir2.y.negate(), dir2.x).mul(q.y.mul(0.8)));
    material.vertexNode = billboardClip(center, mix(streak, q, isDust).mul(size).mul(step(0.001, alpha)));

    material.colorNode = Fn(() => {
        const st = uv().sub(0.5);
        const vA = vertexStage(alpha);
        const vDust = vertexStage(isDust);
        const vC = vertexStage(center);
        const vSeed = vertexStage(seed);
        const vAge = vertexStage(age01);
        const vLift = vertexStage(lift);
        const r = length(st).mul(2.0);
        const nz = ssTexNoise(noiseTex, st.mul(3.8).add(vSeed.xy.mul(37.0)).add(vec2(0.0, vAge.mul(-0.9))));
        // A billow is lumpy at the rim, thins and tears as it ages, and thins out toward the sand
        // it stands on (zero at the surface, so the dunes never cut it along a line).
        const body = float(1.0).sub(smoothstep(0.1, 1.0, r.mul(nz.z.mul(0.5).add(0.78))));
        const tear = mix(float(-0.1), float(0.64), vAge);
        const dens = body.mul(smoothstep(tear, tear.add(0.55), nz.x.mul(0.7).add(body.mul(0.5))));
        const seat = smoothstep(0.0, 0.45, vLift.add(st.y));
        const grain = float(1.0).sub(smoothstep(0.1, 1.0, r));
        const shape = mix(grain, dens.mul(seat), vDust);
        // Airborne sand is paler than the erg: the fines are what hang in the light.
        const albedo = mix(vec3(0.6, 0.42, 0.27), vec3(0.56, 0.45, 0.36), vDust);
        // Thin dust lets the suns through: the fringes of a billow burn brighter than its heart.
        // (grains are fines the light comes through; a billow is a ball of dust with a lit side)
        const lit = dustRadiance(
            shared,
            albedo,
            vC,
            mix(float(2.4), float(0.62), vDust),
            mix(float(0.6), float(0.13), vDust),
        ).mul(mix(float(1.0), mix(float(1.3), float(0.8), dens).mul(puffShade(shared, st)), vDust));
        // Overlapping dust should still have light and dark eddies, and the
        // largest thrown grains briefly catch the light above the dark flank.
        const sculpt = mix(0.51, 1.5, nz.y).mul(mix(0.7, 1.29, vSeed.z));
        const grit = smoothstep(0.54, 0.92, vSeed.w).mul(float(1).sub(vDust));
        const spark = vec3(1.0, 0.54, 0.16).mul(grit).mul(float(1).sub(vAge).max(0.0));
        const col = atmosphere.applyAerial(lit.mul(mix(1, sculpt, vDust)).add(spark), vC, 0.6);
        const a2 = clamp(shape.mul(vA).mul(float(1.0).sub(vertexStage(fines).mul(0.52))), 0.0, 1.0);
        return vec4(col.mul(a2), a2);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'shifting-sands-worm-sand';
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    return {
        mesh,
        uFeet,
        uFeetSlope,
        /**
         * Push the director's slots (pure writes). Dormant while no worm is throwing sand: one
         * degenerate instance keeps the pipeline compiled.
         */
        apply(slots) {
            let live = false;
            for (let i = 0; i < WORM_SLOTS; i++) {
                const st = slots[i];
                const br = st.breach;
                if (!br || !st.fx) continue;
                live = true;
                uFeet.array[i * 2].set(br.up.x, br.up.y, br.up.z, 0);
                uFeet.array[i * 2 + 1].set(br.down.x, br.down.y, br.down.z, 0);
                uFeetSlope.array[i * 2].set(br.up.gx, br.up.gz, 0, 0);
                uFeetSlope.array[i * 2 + 1].set(br.down.gx, br.down.gz, 0, 0);
            }
            geometry.instanceCount = live ? n : Math.min(1, n);
            return live;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Gold motes
// ─────────────────────────────────────────────────────────────────────────────

const MOTE_BOX = Object.freeze({
    cx: 0, cz: -560, sx: 1500, sz: 1100, y0: 3, y1: 118,
});

export function createGoldMotes(shared, count) {
    const n = Math.max(1, count | 0);
    const geometry = quadGeometry(n, 9001);
    const material = fxMaterial('shifting-sands-gold-motes');
    const {
        uTime, uDrift, uSunA, uSunB, uGoldGlow, uWindDir, uPxScale, uNight,
        uSunLightA, uSunLightB, uMoonDir, uMoonLight,
    } = shared;
    const seed = attribute('aSeed', 'vec4');

    // Drift with the wind inside a box in front of the camera (wraps seamlessly).
    const speed = seed.w.mul(10.0).add(5.0);
    const base = vec2(seed.x.sub(0.5).mul(MOTE_BOX.sx), seed.y.sub(0.5).mul(MOTE_BOX.sz));
    const drift = uWindDir.mul(uDrift.mul(speed));
    const box = vec2(MOTE_BOX.sx, MOTE_BOX.sz);
    const xz = fract(base.add(drift).div(box).add(0.5)).sub(0.5).mul(box).add(vec2(MOTE_BOX.cx, MOTE_BOX.cz));
    const swirl = vec3(
        sin(uDrift.mul(0.7).add(seed.z.mul(TAU))).mul(4.0),
        sin(uDrift.mul(0.9).add(seed.w.mul(TAU))).mul(2.5),
        cos(uDrift.mul(0.6).add(seed.x.mul(TAU))).mul(4.0),
    );
    const y = mix(float(MOTE_BOX.y0), float(MOTE_BOX.y1), pow(seed.z, 1.6));
    const center = vec3(xz.x, y, xz.y).add(swirl);
    const vp = cameraViewMatrix.mul(vec4(center, 1.0));
    const depth = max(vp.z.negate(), 1.0);
    // A hair of diffraction around only the brightest, near grains.
    const facet = smoothstep(0.92, 1.0, seed.w);
    const px = seed.w.mul(0.6).add(1.28).add(facet.mul(4.0));
    const size = max(px.mul(depth).div(uPxScale), float(0.25));
    // Edge fades so the wrap never pops.
    const fx = abs(fract(base.add(drift).div(box).add(0.5)).sub(0.5)).mul(2.0);
    const edge = float(1.0).sub(smoothstep(0.8, 1.0, max(fx.x, fx.y)));
    const corner = vp.xy.add(positionGeometry.xy.mul(size).mul(2.0));
    material.vertexNode = cameraProjectionMatrix.mul(vec4(corner, vp.z, 1.0));

    material.colorNode = Fn(() => {
        const st = uv().sub(0.5);
        const r = length(st).mul(2.0);
        const vC = vertexStage(center);
        const vSeed = vertexStage(seed);
        const vEdge = vertexStage(edge);
        const vdir = normalize(vC.sub(cameraPosition));
        // A mote glints where it stands between the eye and a light: gold toward a sun that is
        // up, silver toward the moons by night. With no light to catch, it is a faint ember.
        const upA = clamp(uSunLightA.r.mul(0.6), 0.0, 1.0);
        const upB = clamp(uSunLightB.r.mul(0.9), 0.0, 1.0);
        const glintA = pow(clamp(dot(vdir, uSunA), 0.0, 1.0), 10.0).mul(5.0).mul(upA);
        const glintB = pow(clamp(dot(vdir, uSunB), 0.0, 1.0), 14.0).mul(3.0).mul(upB);
        const glintM = pow(clamp(dot(vdir, uMoonDir), 0.0, 1.0), 5.0).mul(uMoonLight.b.mul(1.4));
        const tw = sin(uTime.mul(vSeed.w.mul(2.0).add(1.0)).add(vSeed.x.mul(TAU))).mul(0.5).add(0.5);
        const point = vertexStage(facet);
        const star = exp(abs(st.x).mul(-32.0)).add(exp(abs(st.y).mul(-48.0)))
            .mul(float(1.0).sub(smoothstep(0.04, 0.94, r)));
        const core = exp(r.mul(r).mul(point.mul(-35).sub(8.0))).add(star.mul(point).mul(tw.mul(0.8)));
        const blue = smoothstep(0.82, 1.0, vSeed.y).mul(uNight.mul(0.5).add(uGoldGlow.mul(0.25)));
        const gold = mix(vec3(1.0, 0.52, 0.16), vec3(0.35, 0.62, 1.0), clamp(blue, 0.0, 1.0));
        const light = gold.mul(float(0.16).mul(max(upA, 0.35)).add(glintA).add(glintB))
            .add(vec3(0.62, 0.74, 1.0).mul(glintM));
        const intensity = tw.mul(tw).mul(0.64).add(0.09).mul(float(1.0).add(uGoldGlow.mul(1.3)))
            .mul(vEdge);
        return vec4(light.mul(core).mul(intensity), 0.0);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'shifting-sands-gold-motes';
    mesh.frustumCulled = false;
    mesh.renderOrder = 31;
    return {
        mesh,
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Spindrift: sand streaming off the crests
// ─────────────────────────────────────────────────────────────────────────────

/** Find crest points on the dune field inside the visible wedge. */
export function findCrestPoints(field, count, seed = 5150) {
    const rand = mulberry32(seed);
    const out = [];
    const s = field.scratch;
    const { wx } = field;
    const { wz } = field;
    let guard = 0;
    while (out.length < count && guard < count * 40) {
        guard++;
        const az = ((rand() * 2 - 1) * 48 * Math.PI) / 180;
        if (Math.abs(az) < (6 * Math.PI) / 180) continue; // behind the card: no fill for nothing
        const d = 140 + rand() ** 1.4 * 1700;
        let x = Math.sin(az) * d;
        let z = -Math.cos(az) * d;
        // Walk downwind/upwind to the nearest crest (two Newton steps on the phase).
        for (let it = 0; it < 3; it++) {
            field.sample(x, z, s);
            const p = s.u - Math.floor(s.u);
            let dp = DUNE.crest - p;
            if (dp > 0.5) dp -= 1;
            if (dp < -0.5) dp += 1;
            x += wx * dp * DUNE.lambda;
            z += wz * dp * DUNE.lambda;
        }
        field.sample(x, z, s);
        if (s.amp < 11 || d < 110) continue;
        // Nearby rays often converge on the very same brink. Leave room
        // downwind so a bank keeps some gaps between veils.
        if (out.some((v) => (v.x - x) ** 2 + (v.z - z) ** 2 < 15 ** 2)) continue;
        out.push({
            x, y: s.h, z, amp: s.amp,
        });
    }
    return out;
}

export function createSpindrift(shared, field, count) {
    const pts = findCrestPoints(field, Math.max(0, count | 0));
    const n = pts.length;
    const posData = new Float32Array(Math.max(1, n) * 4);
    pts.forEach((p, i) => {
        posData[i * 4] = p.x;
        posData[i * 4 + 1] = p.y;
        posData[i * 4 + 2] = p.z;
        posData[i * 4 + 3] = p.amp;
    });
    const geometry = quadGeometry(n, 6161, {
        aCrest: new THREE.InstancedBufferAttribute(posData, 4),
    });
    const material = fxMaterial('shifting-sands-spindrift');
    const {
        uTime, uWind, uGust, uWindDir, uFlow, uHeat, noiseTex, atmosphere,
    } = shared;
    const seed = attribute('aSeed', 'vec4');
    const crest = attribute('aCrest', 'vec4');

    const W = normalize(vec3(uWindDir.x, 0.024, uWindDir.y));
    const C = crest.xyz;
    // A storm tears longer veils off the crests: the crests smoke.
    const len = seed.x.mul(44.0).add(26.0).mul(crest.w.div(30.0).add(0.4)).mul(uHeat.z.mul(1.1).add(1.0));
    const hgt = seed.y.mul(3.8).add(2.7).mul(crest.w.div(30.0).add(0.5)).mul(uHeat.z.mul(0.5).add(1.0));
    const toCam = normalize(cameraPosition.sub(C));
    // Flatten the veils along the brink wherever the wind aims straight at the
    // eye. An end-on axial billboard would look like a detached puff there.
    const across = normalize(cross(vec3(0, 1, 0), toCam));
    const alignment = dot(across, W);
    // Sweep these sheets consistently across a crest. Either sign of an
    // almost edge-on wind would make neighbouring sheets cross one another.
    const spread = float(1).sub(smoothstep(0.0, 0.62, abs(alignment))).mul(-0.22);
    const q = positionGeometry.xy.add(vec2(0.5, 0.5));
    const worldPos = C.add(W.add(across.mul(spread)).mul(q.x.mul(len)))
        .add(vec3(0.0, q.y.sub(0.32).mul(hgt).sub(q.x.mul(len).mul(0.035)), 0.0));
    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(worldPos, 1.0)));

    material.colorNode = Fn(() => {
        const st = uv();
        const vSeed = vertexStage(seed);
        const vP = vertexStage(worldPos);
        const vLen = vertexStage(len);
        const facing = vertexStage(smoothstep(0.06, 0.4, abs(alignment.add(spread))));
        // The phase the world integrates (speed · dt): a gust quickens the streaks, never jumps them.
        const flow = uFlow.y;
        const n1 = ssTexNoise(noiseTex, vec2(
            st.x.mul(vLen.mul(0.035)).sub(flow.mul(1.6)),
            st.y.mul(4.0).add(vSeed.z.mul(50.0)),
        ));
        const n2 = ssTexNoise(noiseTex, vec2(
            st.x.mul(vLen.mul(0.085)).sub(flow.mul(3.1)),
            st.y.mul(16.0).add(vSeed.w.mul(30.0)).add(n1.y.mul(1.25)),
        ));
        // (when it blows the veils fill out: more of each is sand)
        const thin = uHeat.z.mul(-0.1).add(0.34);
        const streaks = smoothstep(thin, thin.add(0.43), n1.x.mul(0.6).add(n2.y.mul(0.4)));
        const root = smoothstep(0.0, 0.043, st.x).mul(float(1.0).sub(smoothstep(0.45, 1.0, st.x)));
        // Arch toward the sun off the lip, then settle back down. This
        // belongs in the fragment since the veil has only four corners.
        const arc = st.x.mul(float(1).sub(st.x));
        const rise = st.y.sub(arc.mul(0.88)).sub(0.24).add(n2.x.sub(0.5).mul(0.06));
        const vert = exp(rise.mul(rise).mul(-18.0)).mul(smoothstep(0.0, 0.22, st.y))
            .mul(float(1.0).sub(smoothstep(0.8, 1.0, st.y)));
        const gust = sin(uTime.mul(0.37).add(vSeed.x.mul(TAU))).mul(0.5).add(0.5);
        const strength = clamp(uWind.mul(0.7).add(uGust.mul(1.2)).mul(gust.mul(0.6).add(0.4)), 0.0, 1.5);
        const a = clamp(streaks.mul(0.83).add(0.17).mul(root).mul(vert)
            .mul(strength.add(0.21))
            .mul(facing)
            .mul(0.26), 0.0, 0.28);
        const col = atmosphere.applyAerial(dustRadiance(shared, vec3(0.85, 0.64, 0.49), vP, 0.85, 0.16), vP, 0.9);
        return vec4(col.mul(a), a);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'shifting-sands-spindrift';
    mesh.frustumCulled = false;
    mesh.renderOrder = 29;
    return {
        mesh,
        count: n,
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Dust geysers (line clears)
// ─────────────────────────────────────────────────────────────────────────────

/** Share of a geyser's pool that is sand in flight (bright streaks); the rest is its dust. */
const GEYSER_GRAINS = 0.56;
/** Seconds a geyser goes on throwing: its column is fed, not one puff. */
const GEYSER_FEED = 0.6;

export function createDustGeysers(shared, perSlot) {
    const n = Math.max(1, (perSlot | 0) * BLOW_SLOTS);
    const geometry = quadGeometry(n, 3131);
    const material = fxMaterial('shifting-sands-dust-geysers');
    const {
        uTime, uWindDir, atmosphere, noiseTex, uPxScale,
    } = shared;
    const uBlows = uniformArray(Array.from({ length: BLOW_SLOTS }, () => new THREE.Vector4(0, -1000, 0, -100)), 'vec4');
    const uBlowPow = uniformArray(Array.from({ length: BLOW_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4');
    const seed = attribute('aSeed', 'vec4');

    // Slot from the seed (uniform pick; stable per instance); what is left of the seed says
    // whether this one is a grain or a billow.
    const pickAt = seed.w.mul(BLOW_SLOTS);
    const slot = floor(pickAt);
    const isDust = step(GEYSER_GRAINS, fract(pickAt));
    const S0 = uBlows.element(slot.toInt());
    const S1 = uBlowPow.element(slot.toInt());
    const origin = S0.xyz;
    const strength = S1.x;
    // Each leaves the ground at its own moment while the geyser feeds (the first ones highest).
    const late = seed.z.mul(seed.z).mul(GEYSER_FEED);
    const age = uTime.sub(S0.w).sub(late);
    const life = mix(seed.y.mul(1.6).add(2.2), seed.y.mul(2.8).add(3.6), isDust);
    const live = step(0.0, age).mul(step(age, life)).mul(step(0.01, strength));
    // A hard jet that mushrooms: a narrow fast column of sand, its dust slower and wider,
    // drag-damped, falling back in a crown.
    const ang = seed.x.mul(TAU);
    // Avoid correlating the launch time with the cone angle. Early grains outline
    // the whole fan and slow dust fills the gaps. A herald bursts lower and wider.
    const spread = fract(seed.w.mul(73.7).add(seed.x.mul(4.1)));
    const herald = smoothstep(1.35, 2.45, strength);
    const lateral = mix(spread.mul(102.0).add(9.0), spread.mul(122.0).add(12.0), isDust)
        .mul(herald.mul(0.65).add(1.0));
    const fingers = sin(ang.mul(7).add(slot.mul(2.4))).mul(0.25).add(0.95);
    const lift = mix(seed.y.mul(190.0).add(120.0), seed.y.mul(110.0).add(55.0), isDust)
        .mul(fingers)
        .mul(herald.mul(-0.49).add(1.0))
        .mul(float(1.0).sub(spread.mul(0.45)))
        .mul(float(1.0).sub(late.div(GEYSER_FEED).mul(0.35)));
    const v0 = vec3(cos(ang).mul(lateral), lift, sin(ang).mul(lateral))
        .mul(strength.mul(0.35).add(0.65));
    const kd = mix(float(0.75), float(1.05), isDust);
    const damp = exp(max(age, 0.0).mul(kd).negate());
    const e = float(1.0).sub(damp).div(kd);
    const gk = float(30.0).div(kd);
    const W = vec3(uWindDir.x, 0.0, uWindDir.y);
    const tAge = max(age, 0.0);
    const ballistic = vec3(v0.x.mul(e), v0.y.add(gk).mul(e).sub(gk.mul(tAge)), v0.z.mul(e));
    const pos = origin.add(ballistic).add(W.mul(tAge.mul(tAge).mul(mix(float(1.2), float(3.4), isDust))));
    const center = vec3(pos.x, max(pos.y, origin.y.add(1.0)), pos.z);
    const vel = vec3(v0.x.mul(damp), v0.y.add(gk).mul(damp).sub(gk), v0.z.mul(damp));
    // Grains: fine streaks along their flight, never under a pixel and a half. Billows: they swell.
    const eyeDepth = max(cameraViewMatrix.mul(vec4(center, 1.0)).z.negate(), 1.0);
    const grainSize = max(seed.x.mul(1.3).add(0.7), eyeDepth.div(uPxScale).mul(1.5));
    const dustSize = float(17.0).add(tAge.mul(29.0)).mul(seed.z.mul(0.8).add(0.6))
        .mul(max(strength, 1.0).mul(0.45).add(0.55));
    const size = mix(grainSize, dustSize, isDust).mul(live);
    const dir2 = normalize(cameraViewMatrix.mul(vec4(vel, 0.0)).xy.add(vec2(1e-4, 0.0)));
    const q = positionGeometry.xy;
    const stretch = mix(float(1.7), float(5.0), clamp(length(vel).div(120.0), 0.0, 1.0));
    const streak = dir2.mul(q.x.mul(stretch)).add(vec2(dir2.y.negate(), dir2.x).mul(q.y.mul(0.8)));
    material.vertexNode = billboardClip(center, mix(streak, q, isDust).mul(size));

    material.colorNode = Fn(() => {
        const st = uv().sub(0.5);
        const r = length(st).mul(2.0);
        const vAge = vertexStage(tAge);
        const vLife = vertexStage(life);
        const vC = vertexStage(center);
        const vSeed = vertexStage(seed);
        const vDust = vertexStage(isDust);
        const nz = ssTexNoise(noiseTex, st.mul(2.5).add(vSeed.xy.mul(41.0)).add(vec2(0.0, vAge.mul(-0.5))));
        // A billow is lumpy and tears as it ages; a grain is a soft dash.
        const tear = mix(float(0.19), float(0.53), vAge.div(vLife));
        const billow = float(1.0).sub(smoothstep(0.15, 1.0, r.mul(nz.z.mul(0.64).add(0.73))))
            .mul(smoothstep(tear, tear.add(0.42), nz.x.mul(0.79).add(0.12)));
        const grain = float(1.0).sub(smoothstep(0.1, 1.0, r));
        const shape = mix(grain, billow, vDust);
        const fade = smoothstep(0.0, 0.08, vAge).mul(float(1.0).sub(smoothstep(vLife.mul(0.4), vLife, vAge)));
        const a = clamp(shape.mul(fade).mul(mix(float(0.84), float(0.34), vDust)), 0.0, 1.0);
        const lit = dustRadiance(
            shared,
            mix(vec3(0.74, 0.46, 0.24), vec3(0.66, 0.42, 0.24), vDust),
            vC,
            mix(float(1.6), float(1.0), vDust),
            mix(float(0.3), float(0.12), vDust),
        ).mul(mix(float(1.0), puffShade(shared, st), vDust));
        // Lit edges of eddies survive the overlap of translucent puffs.
        const eddy = nz.w.mul(0.93).add(0.42).mul(mix(1.47, 0.73, billow));
        const dust = atmosphere.applyAerial(lit.mul(mix(1, eddy, vDust)), vC, 0.7);
        // Hot gold in the first moments (the sand comes up out of the dark still warm with the
        // day), cooling to ember: in the grains most of all.
        const heat = exp(vAge.mul(mix(-0.96, -2.35, vDust))).mul(mix(1.96, 0.41, vDust));
        const glow = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.72, 0.36), exp(vAge.mul(-4.0)))
            .mul(heat).mul(shape.mul(fade));
        return vec4(dust.mul(a).add(glow.mul(0.6)), a);
    })();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'shifting-sands-dust-geysers';
    mesh.frustumCulled = false;
    mesh.renderOrder = 32;
    return {
        mesh,
        /** Dormant while no slot is live: one degenerate instance keeps the pipeline compiled. */
        setActive(active) {
            geometry.instanceCount = active ? n : 1;
        },
        uBlows,
        uBlowPow,
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}

/**
 * A small fixed pool of windborne grains at the edge of the frame. Each reaction writes only
 * its own strip of control points, once. The GPU follows the curve and its tangent in real
 * time, including on a seek. Coordinates run from the outer edge towards the well, y up.
 */
const TRAIL_SLOTS = 5;

export function createGrainTrails(shared, perSlot) {
    const n = perSlot * TRAIL_SLOTS;
    const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const path = attr();
    const end = attr();
    const style = attr();
    const geometry = quadGeometry(n, 826, { aPath: path, aEnd: end, aStyle: style });
    const material = fxMaterial('shifting-sands-grain-trails');
    material.depthTest = false;
    const p = attribute('aPath', 'vec4');
    const e = attribute('aEnd', 'vec4');
    const f = attribute('aStyle', 'vec4');
    const t = clamp(shared.uTime.sub(e.z).mul(e.w), 0.0, 1.0);
    const a = mix(p.xy, p.zw, t);
    const b = mix(p.zw, e.xy, t);
    const xy = mix(a, b, t);
    const aspect = cameraProjectionMatrix.element(1).y.div(cameraProjectionMatrix.element(0).x);
    const screen = vec2(aspect, 1.0);
    const velocity = b.sub(a).mul(screen);
    const dir = normalize(velocity.add(vec2(0.00001, 0.0)));
    const q = positionGeometry.xy;
    const live = smoothstep(0.0, 0.12, t).mul(float(1).sub(smoothstep(0.55, 1.0, t)));
    const size = f.y.mul(live).mul(0.00155);
    const extent = f.z.mul(clamp(length(velocity).mul(6.0), 0.0, 1.0)).add(1.0);
    const offset = dir.mul(q.x.mul(extent)).add(vec2(dir.y.negate(), dir.x).mul(q.y));
    material.vertexNode = vec4(xy.add(offset.mul(size).div(screen)).mul(2.0).sub(1.0), 0.1, 1.0);
    const cool = mix(vec3(2.7, 0.77, 0.14), vec3(3.2, 2.45, 1.12), clamp(f.x, 0, 1));
    const tint = mix(cool, vec3(0.41, 1.85, 3.2), clamp(f.x.sub(1.0), 0, 1));
    material.colorNode = Fn(() => {
        const st = uv().mul(2).sub(1);
        const head = smoothstep(-1, 0.68, st.x).mul(float(1).sub(smoothstep(0.68, 1, st.x)));
        const line = float(1).sub(smoothstep(0, 1, abs(st.y)));
        return vec4(vertexStage(tint.mul(f.w).mul(live)).mul(head.mul(line)), 0.0);
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = material.name;
    mesh.frustumCulled = false;
    mesh.renderOrder = 49;
    const until = new Float64Array(TRAIL_SLOTS);
    let turn = 0;
    geometry.instanceCount = 1;

    function emit(kind, now, gain, quiet) {
        let slot = 0;
        for (let j = 1; j < TRAIL_SLOTS && until[slot] > now; j++) {
            if (until[j] < until[slot]) slot = j;
        }
        const first = perSlot * slot;
        const rand = mulberry32(7021 + 137 * turn++);
        let density = 1;
        if (kind === 'hard') density = 0.39;
        if (kind === 'combo') density = 0.64;
        const count = Math.floor(perSlot * (quiet ? 0.32 : 1) * density);
        until[slot] = now;
        for (let j = 0; j < count; j++) {
            const i = first + j;
            const right = j % 2;
            const r = rand();
            const u = rand();
            const v = rand();
            let x;
            let y;
            let cx;
            let cy;
            let ex;
            let ey;
            let delay = 0;
            let life = 1;
            let hue = rand();
            let tail = 1 + 4 * rand() ** 3;
            if (kind === 'hard') {
                // A short, low fan kicks out of the feet of the well.
                x = 0.36 - u * 0.05;
                y = 0.085;
                cx = x - 0.14 * r;
                cy = 0.16 + v * 0.29;
                ex = x - 0.29 * r;
                ey = 0.025;
                life = 0.42 + v * 0.32;
                delay = rand() * 0.085;
            } else if (kind === 'single') {
                // A crosswind rakes the slip faces in a shallow wave.
                x = right ? 0.48 - 0.31 * r : -0.07 + 0.29 * r;
                y = 0.15 + u * 0.23;
                cx = x + (right ? -0.12 : 0.12);
                cy = y + 0.1 + v * 0.12;
                ex = x + (right ? -0.28 : 0.28);
                ey = y + 0.08;
                delay = u * 0.46;
                life = 0.64 + rand() * 0.53;
                tail *= 1.7;
            } else if (kind === 'combo') {
                // Successive waves curl higher and cool from honey to aquamarine.
                x = 0.3 + 0.05 * v;
                y = 0.08 + 0.06 * r;
                cx = 0.03 + r * 0.11;
                cy = 0.19 + u * 0.08;
                ex = 0.36 - u * 0.07;
                ey = 0.37 + 0.44 * gain + 0.11 * v;
                delay = r * 0.72;
                life = 1.04 + u * 0.33;
                hue = 0.55 + gain * 0.9 + rand() * 0.6;
            } else if (kind === 'triple') {
                // Three flights out of the sand, splitting into a sheaf at the apex.
                const sheaf = (Math.floor(j / 2) % 3) - 1;
                x = 0.18 + u * 0.03;
                y = 0.52;
                cx = x + 0.085 * sheaf;
                cy = 1.06 + v * 0.24 - Math.abs(sheaf) * 0.2;
                ex = 0.18 + 0.16 * sheaf + (r - 0.5) * 0.21;
                ey = 0.45;
                delay = u * 0.53 + (sheaf + 1) * 0.16;
                life = 1.42 + r * 0.6;
            } else if (kind === 'echo') {
                const second = j % 4 >= 2;
                x = 0.39;
                y = 0.16 + v * 0.055;
                cx = 0.16 + r * 0.12;
                cy = 0.63 - r * 0.11;
                ex = -0.06;
                ey = 0.2 + u * 0.18;
                delay = 0.25 * u + (second ? 0.32 : 0);
                life = 1.15;
                hue = second ? 0.85 : 2;
                tail *= 1.8;
            } else {
                // Perfect clear. A double rain of long, glancing stars over the far breaches.
                ex = 0.4 * r;
                ey = 0.39 + 0.17 * u;
                cx = ex - 0.095;
                cy = 0.84;
                x = ex - 0.23;
                y = 1.05 + 0.1 * v;
                delay = 0.2 + 5.1 * rand();
                life = 1.2 + 2.7 * u;
                tail = 1 + 23 * v ** 4;
                hue = 0.76 + 1.12 * rand() ** 3;
            }
            const sense = right ? -1 : 1;
            const travel = quiet ? 0.33 : 1;
            const ax = right + sense * x;
            path.setXYZW(i, ax, y, ax + sense * (cx - x) * travel, y + (cy - y) * travel);
            end.setXYZW(i, ax + sense * (ex - x) * travel, y + (ey - y) * travel, now + delay, 1 / life);
            style.setXYZW(i, hue, 1.24 + rand() * 1.76, tail * travel, (0.32 + rand() * 0.72) * gain);
            until[slot] = Math.max(until[slot], now + delay + life);
        }
        // A shorter burst can replace a longer one without inheriting any of its grains.
        style.array.fill(0, (first + count) * 4, (first + perSlot) * 4);
        for (const data of [path, end, style]) {
            data.addUpdateRange(first * 4, perSlot * 4);
            data.needsUpdate = true;
        }
    }

    return {
        mesh,
        emit,
        update(now) {
            let slots = TRAIL_SLOTS;
            while (slots && until[slots - 1] <= now) slots--;
            geometry.instanceCount = Math.max(1, slots * perSlot);
        },
        reset() {
            turn = 0;
            until.fill(0);
            style.array.fill(0);
            style.clearUpdateRanges();
            style.addUpdateRange(0, style.array.length);
            style.needsUpdate = true;
            geometry.instanceCount = 1;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
        },
    };
}
