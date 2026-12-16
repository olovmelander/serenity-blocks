/**
 * Vesper Chrysalis — the lake.
 *
 * Still water that holds the whole evening upside down. The distance (sky, world, ranges) is
 * mirrored exactly: the lake calls the sky function along its own mirror ray, so the picture in
 * the water is as sharp as the one above it and bends with every ripple. What stands IN the
 * scene (the chrysalis, its wings, the crystal, the lilies, every light in flight) comes from a
 * planar reflector() that renders only those things, with alpha, at reduced resolution; the
 * water lays it over the mirrored sky. Lower tiers skip that pass and keep the mirrored sky.
 *
 * Gameplay writes onto it: a ring is a real ripple (it bends the mirror) and carries its colour
 * on its crest; a clear sends a swell across the whole lake from under the chrysalis.
 */

import * as THREE from 'three/webgpu';
import {
    Fn,
    If,
    atan,
    cameraPosition,
    clamp,
    dot,
    exp,
    float,
    floor,
    fract,
    length,
    max,
    mix,
    normalize,
    positionWorld,
    pow,
    reflect,
    reflector,
    screenUV,
    sin,
    smoothstep,
    step,
    vec2,
    vec3,
    vec4,
} from 'three/tsl';
import {
    RING_FADE,
    RING_REACH,
    RING_SLOTS,
    RING_TAU,
    SWELL_GAP,
    SWELL_ORIGIN,
    SWELL_SLOTS,
    SWELL_SPEED,
    EYE,
    TAU,
    GLOW_DIR,
    vcBackdrop,
    vcBell,
    vcFresnel,
    vcHash33,
    vcHaze,
    vcPart,
} from './vesper-chrysalis-tsl.js';

/**
 * The breeze on the lake: wave trains (heading in radians, wavelength in metres, the slope it adds
 * before the lake's overall scale, and whether it lives only near the eye). The long ones keep
 * the far mirror whole; the short ones break the near reflections into wavelets.
 */
/** Pixels between the sparks of the glitter lattice. */
const GLINT_PIXELS = 5;

/** How much of the fine ripple moves what the lake mirrors (the rest only turns the light). */
const FINE_IN_MIRROR = 0.22;

const BREEZE = Object.freeze([
    [0.42, 9.0, 0.06, false],
    [2.31, 5.3, 0.055, false],
    [4.07, 3.4, 0.05, false],
    [5.62, 2.2, 0.045, false],
    [1.27, 1.45, 0.05, true],
    [3.05, 0.92, 0.07, true],
    [0.71, 0.61, 0.08, true],
    [4.96, 0.41, 0.085, true],
    [2.02, 0.29, 0.08, true],
]);

/**
 * @param {object} u  shared uniforms
 * @param {object} [opts]
 * @param {number} [opts.mirrorScale=0]  reflector resolution scale (0 = no pass: mirrored sky only)
 * @param {number} [opts.samples=0]      the reflector's MSAA samples: the scene pass's own count, so
 *                                       the mirrored crystal is not a staircase and every material
 *                                       builds one pipeline for both passes
 * @param {boolean} [opts.lite=false]    the cut-down sky function in the mirror
 * @param {boolean} [opts.glitter=true]  the fine ripple that breaks bright things into sparks
 */
export function createLake(u, opts = {}) {
    const mirrorScale = opts.mirrorScale ?? 0;
    const samples = Math.max(0, Math.round(opts.samples ?? 0));
    const lite = opts.lite === true;
    const glitter = opts.glitter !== false;
    const reflection = mirrorScale > 0
        ? reflector({
            resolutionScale: mirrorScale, bounces: false, generateMipmaps: false, samples,
        })
        : null;
    if (reflection) {
        reflection.target.rotateX(-Math.PI / 2);
        reflection.target.name = 'VesperChrysalisReflectorTarget';
    }

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = 'VesperChrysalisLake';
    material.fog = false;
    material.toneMapped = false;

    material.fragmentNode = Fn(() => {
        const p = positionWorld;
        const rel = p.sub(cameraPosition).toVar();
        const dist = length(rel).toVar();
        const V = rel.div(dist).toVar();
        const st = p.xz.toVar();

        // ── The surface's slope: all but still, a breath of wind in patches ──
        // (The noise is never magnified far: a stretched texel shows in a mirror as a facet. The
        // longer waves are sums of sines for that reason: a slope read from a texture magnified
        // to tens of centimetres a texel draws every straight edge in the mirror as a sawtooth.)
        const w2 = u.noise(st.mul(0.15).sub(vec2(u.drift.mul(0.0105), u.drift.mul(-0.0062)))).toVar();
        const patch = u.noise(st.mul(0.009).add(vec2(u.drift.mul(0.0006), 0.37))).toVar();
        // A gust: a band of ruffled water that sets out from one shore and crosses the lake, sharp
        // at its leading edge, trailing away behind.
        const gustBehind = u.time.sub(u.gust.z).mul(24.0).sub(st.x.mul(u.gust.x).add(st.y.mul(u.gust.y)).add(230.0));
        const gust = smoothstep(0.0, 10.0, gustBehind).mul(exp(max(gustBehind, 0.0).mul(-0.026))).mul(u.gust.w)
            .mul(patch.g.mul(0.7).add(0.5))
            .toVar();
        const ruffle = clamp(smoothstep(0.42, 0.72, patch.b).add(gust.mul(1.5)), 0.0, 1.6).toVar();
        // A long, slow swell under everything.
        const swellA = sin(st.x.mul(0.05).add(st.y.mul(0.085)).add(u.drift.mul(0.21)));
        const swellB = sin(st.x.mul(-0.071).add(st.y.mul(0.043)).sub(u.drift.mul(0.17)));
        // Two slopes: the broad waves bend the mirror; the fine ripple (a few pixels from crest to
        // crest near the eye) moves it only a little — at full strength it would shift what is
        // mirrored by tens of pixels every few rows and draw every edge in the water as a
        // staircase — and mostly turns the light it catches.
        const slope = vec2(swellA.mul(0.05).sub(swellB.mul(0.07)), swellA.mul(0.085).add(swellB.mul(0.043))).mul(0.9)
            .toVar();
        const fine = w2.ba.sub(0.5).mul(ruffle.mul(0.42).add(0.1)).toVar();
        // The breeze: trains of wavelets, their crests bent by a slow warp so they never line up.
        const bendPhase = u.noise(st.mul(0.0061).add(0.21)).rg.sub(0.5).mul(5.0).toVar();
        // How much of the water one pixel covers along the line of sight: a wavelet shorter
        // than a few pixels would only shimmer, so it fades out where it no longer fits.
        const footprint = dist.mul(u.pixelAngle).div(max(V.y.negate(), 0.035)).toVar();
        BREEZE.forEach(([dir, wavelength, amp, near], i) => {
            const k = TAU / wavelength;
            const kx = Math.cos(dir) * k;
            const kz = Math.sin(dir) * k;
            const phase = st.x.mul(kx).add(st.y.mul(kz)).add(bendPhase.x.mul(1 + i * 0.37)).add(bendPhase.y.mul(i % 2 ? 1 : -1))
                .sub(u.drift.mul(Math.sqrt(9.81 / k) * 0.05))
                .add(i * 1.7);
            const fits = smoothstep(4.0, 9.0, float(wavelength).div(footprint));
            // The shortest live only near the eye, and mostly where the wind is up.
            const where = near ? float(1.0).sub(smoothstep(14.0, 48.0, dist)).mul(ruffle.mul(0.7).add(0.3)) : float(1.0);
            const add = vec2(Math.cos(dir), Math.sin(dir)).mul(sin(phase).mul(amp)).mul(fits).mul(where);
            if (near) fine.addAssign(add);
            else slope.addAssign(add);
        });
        slope.mulAssign(float(1).sub(u.weather.z.mul(0.34)));
        if (glitter) {
            const w3 = u.noise(st.mul(0.71).add(vec2(u.drift.mul(0.027), u.drift.mul(0.019))));
            fine.addAssign(w3.rg.sub(0.5).mul(ruffle.mul(0.3).add(0.04)));
        }
        const stirred = u.power.mul(0.55).add(u.surge.mul(0.5)).add(1.0).mul(0.05);
        slope.mulAssign(stirred);
        fine.mulAssign(stirred);
        slope.addAssign(fine);

        // ── Rings: a crisp front with wavelets behind it, and the slope they give the surface ──
        const ringLight = vec3(0.0).toVar();
        If(u.ringsLive.greaterThan(0.5), () => {
            for (let i = 0; i < RING_SLOTS; i++) {
                const A = u.ringA[i];
                const C = u.ringC[i];
                const age = u.time.sub(A.z);
                const radius = C.w.mul(RING_REACH).mul(float(1.0).sub(exp(age.div(-RING_TAU))));
                const o = st.sub(A.xy);
                const d = length(o);
                const x = d.sub(radius);
                const env = exp(age.mul(-RING_FADE)).mul(step(0.0, age)).mul(A.w);
                const front = vcBell(x.div(0.55)).add(vcBell(x.add(1.7).div(0.8)).mul(0.34))
                    .add(vcBell(x.add(3.6).div(1.2)).mul(0.14));
                ringLight.addAssign(C.rgb.mul(front.mul(env)));
                // A lock draws a line on the lake. Keep the mirror legible
                // where several drops overlap and fade subpixel ripples.
                const wave = sin(x.mul(2.3)).mul(exp(x.mul(x).mul(-0.1))).mul(env);
                const resolved = float(1).sub(smoothstep(0.19, 0.86, footprint));
                slope.addAssign(o.div(max(d, 1e-3)).mul(wave).mul(resolved).mul(0.068));
            }
        });

        // ── A clear's swell: one front per line, crossing the lake from under the chrysalis ──
        const swellLight = vec3(0.0).toVar();
        If(u.swellLive.greaterThan(0.5), () => {
            for (let i = 0; i < SWELL_SLOTS; i++) {
                const A = u.swellA[i];
                const o = st.sub(vec2(SWELL_ORIGIN[0], SWELL_ORIGIN[1]));
                const d = length(o);
                // Metres behind the first front.
                const x = u.time.sub(A.x).mul(SWELL_SPEED).sub(d);
                const inside = step(0.0, x).mul(step(x, A.y.mul(SWELL_GAP)));
                const fade = exp(u.time.sub(A.x).mul(-0.42)).mul(A.z);
                const phase = x.div(SWELL_GAP);
                const wave = sin(phase.mul(TAU)).mul(inside).mul(fade);
                slope.addAssign(o.div(max(d, 1e-3)).mul(wave).mul(0.16));
                const crest = vcBell(phase.fract().sub(0.25).div(0.2)).mul(inside).mul(fade);
                swellLight.addAssign(u.swellC[i].mul(crest));
            }
        });

        // ── A whirl: the chrysalis turning on its thread stirs the water under it ──
        const whirlLight = vec3(0.0).toVar();
        const whirlAge = u.time.sub(u.whirl.z).toVar();
        If(u.whirl.w.greaterThan(0.01).and(whirlAge.greaterThan(0.0)).and(whirlAge.lessThan(8.0)), () => {
            const o = st.sub(u.whirl.xy).toVar();
            const d = max(length(o), 1e-3).toVar();
            const ang = atan(o.y, o.x);
            // Three arms wound round the centre, turning as they run out.
            const phase = ang.mul(3.0).add(d.mul(0.5)).sub(whirlAge.mul(5.2));
            const wide = whirlAge.mul(7.0).add(7.0);
            const env = u.whirl.w.mul(smoothstep(0.0, 0.5, whirlAge)).mul(exp(whirlAge.mul(-0.5)))
                .mul(exp(d.div(wide).negate()))
                .mul(smoothstep(0.6, 3.0, d));
            const wave = sin(phase).mul(env);
            const out = o.div(d);
            // The water turns: the slope leans along the stream as well as across it.
            slope.addAssign(out.mul(wave.mul(0.34)).add(vec2(out.y.negate(), out.x).mul(wave.mul(0.2))));
            const crest = vcBell(phase.div(TAU).fract().sub(0.25).div(0.22)).mul(env);
            whirlLight.assign(u.whirlTint.mul(crest));
        });

        // ── A lotus of light: three whorls of petals open on the water, one after another ──
        const lotusLight = vec3(0.0).toVar();
        const lotusAge = u.time.sub(u.lotus.z).toVar();
        If(u.lotus.w.greaterThan(0.01).and(lotusAge.greaterThan(0.0)).and(lotusAge.lessThan(11.0)), () => {
            const o = st.sub(u.lotus.xy).toVar();
            const d = length(o).toVar();
            const ang = atan(o.y, o.x).toVar();
            const fade = u.lotus.w.mul(smoothstep(0.0, 0.4, lotusAge)).mul(float(1.0).sub(smoothstep(6.0, 11.0, lotusAge)));
            const sum = float(0.0).toVar();
            const line = float(0.0).toVar();
            [[9, 62, 0.0, 0.0], [9, 44, 0.5, 0.55], [6, 26, 0.0, 1.1]].forEach(([count, reach, turn, delay]) => {
                // How far this whorl has opened (it eases out), and where in it this point lies.
                const grown = float(1.0).sub(exp(max(lotusAge.sub(delay), 0.0).mul(-1.1))).mul(reach);
                const r = d.div(max(grown, 0.5));
                const cellAt = ang.div(TAU).mul(count).add(turn);
                const offAxis = fract(cellAt).sub(0.5).abs().mul(2.0);
                // A petal: widest two fifths of the way out, pointed at its tip.
                const half = sin(clamp(r, 0.0, 1.0).pow(0.75).mul(Math.PI)).mul(0.92).add(0.02);
                const inside = float(1.0).sub(smoothstep(half.sub(0.12), half, offAxis)).mul(step(r, 1.0));
                const rim = vcBell(offAxis.sub(half).add(0.06).div(0.1)).mul(step(r, 1.02));
                const vein = vcBell(offAxis.div(0.07)).mul(smoothstep(0.1, 0.5, r)).mul(inside);
                sum.addAssign(inside.mul(r.mul(0.5).add(0.14)).add(vein.mul(0.3)));
                line.addAssign(rim);
            });
            // A shimmer runs out along it.
            const shimmer = sin(d.mul(0.5).sub(lotusAge.mul(4.0))).mul(0.25).add(0.75);
            lotusLight.assign(mix(vec3(1.0, 0.56, 0.62), vec3(1.0, 0.9, 0.66), clamp(sum, 0.0, 1.0))
                .mul(sum.mul(0.7).mul(shimmer).add(line.mul(0.95)))
                .mul(fade));
            // The petals' edges stand a hair proud of the water.
            slope.addAssign(o.div(max(d, 1e-3)).mul(line.mul(fade).mul(0.12)));
        });

        // ── The mirror ──
        // What bends the mirror: the broad waves and the rings whole, a little of the fine ripple.
        const bend = slope.sub(fine.mul(1 - FINE_IN_MIRROR))
            .mul(smoothstep(0.003, 0.056, V.y.negate()).mul(0.86).add(0.06)).toVar();
        const N = normalize(vec3(slope.x.negate(), 1.0, slope.y.negate())).toVar();
        const Nm = normalize(vec3(bend.x.negate(), 1.0, bend.y.negate())).toVar();
        const cosT = clamp(dot(V, N).negate(), 0.0, 1.0);
        const fres = clamp(vcFresnel(cosT, 0.02).mul(1.12).add(0.07), 0.0, 1.0).toVar();
        const R = reflect(V, Nm).toVar();
        const Rup = normalize(vec3(R.x, max(R.y, 0.0).add(0.0015), R.z)).toVar();
        const mirror = vcBackdrop(u, Rup, { lite, soft: 2.4 }).toVar();
        /** 1 where what stands in the scene hides the distance in the mirror (no glints there). */
        const hidden = float(0.0).toVar();
        if (reflection) {
            // Far water is seen edge-on: its slopes shift the mirror less on screen.
            const reach = float(1.0).div(dist.mul(0.022).add(1.0));
            const ruv = screenUV.flipX().add(vec2(bend.x, bend.y.mul(1.7)).mul(reach).mul(0.9));
            const held = vec4(reflection.sample(ruv)).toVar();
            mirror.assign(mirror.mul(float(1.0).sub(clamp(held.a, 0.0, 1.0))).add(max(held.rgb, vec3(0.0))));
            hidden.assign(clamp(held.a, 0.0, 1.0));
        }

        // ── The lake's own colour, what little of it comes back from under the surface ──
        const body = u.deep.mul(u.breath.mul(0.4).add(0.6));
        const col = mix(body, mirror, fres).toVar();

        // ── Glints: facets of the fine ripple that turn a bright thing to the eye ──
        // The last light on the horizon toward the set sun lays a path of sparks on the water,
        // and the evening star a thinner column of them under itself; each spark twinkles as
        // its facet turns.
        const Rf = reflect(V, normalize(vec3(slope.x.negate(), 0.55, slope.y.negate()))).toVar();
        const toGlow = clamp(dot(Rf, vec3(GLOW_DIR[0], GLOW_DIR[1], GLOW_DIR[2])), 0.0, 1.0);
        const toStar = clamp(dot(Rf, u.starDir), 0.0, 1.0);
        const toHeart = clamp(dot(Rf, normalize(u.relicHeart.sub(p))), 0.0, 1.0);
        const h4 = toHeart.mul(toHeart).mul(toHeart).mul(toHeart);
        const h16 = h4.mul(h4).mul(h4).mul(h4);
        const heartPath = h16.mul(h16).mul(h16).mul(h4).toVar();
        const g2 = toGlow.mul(toGlow);
        // (The paths are read along the broad waves' mirror, so they bend with the swell.)
        const g8 = g2.mul(g2).mul(g2).mul(g2);
        const s2 = toStar.mul(toStar);
        const s8 = s2.mul(s2).mul(s2).mul(s2);
        // How likely a facet here is to hold the glow or the star: the columns they lay on the water.
        const open = float(1.0).sub(hidden).toVar();
        const glowPath = pow(g8, 16.0).mul(open).toVar();
        const starPath = pow(s8, 30.0).mul(open).toVar();
        // The sparks sit on a lattice laid out in the angles the resting eye sees the water at, so
        // a spark is a few pixels across at any distance yet fixed to the water while the view drifts.
        const fromEye = st.sub(vec2(EYE.x, EYE.z));
        const seen = vec2(fromEye.x.div(max(fromEye.y.negate(), 0.5)), float(EYE.y).div(max(length(fromEye), 0.5)));
        const cellAt = seen.div(u.pixelAngle.mul(GLINT_PIXELS)).toVar();
        const cell = floor(cellAt);
        const h = vcHash33(vec3(cell, 7.0)).toVar();
        const spot = fract(cellAt).sub(h.xy.mul(0.6).add(0.2));
        const glintShape = vec2(spot.x.mul(0.78), spot.y.mul(1.64));
        const point = exp(dot(glintShape, glintShape).mul(-25.0));
        const twinkle = sin(u.time.mul(h.y.mul(4.0).add(2.0)).add(h.x.mul(40.0))).mul(0.5).add(0.5);
        const sparks = point.mul(twinkle.mul(twinkle)).toVar();
        const sunSpark = sparks.mul(smoothstep(h.z, h.z.add(0.12), glowPath.mul(0.67)));
        const heartSpark = sparks.mul(smoothstep(h.z, h.z.add(0.12), heartPath.mul(0.48)));
        const glints = u.glow.mul(sunSpark.mul(3.2).add(glowPath.mul(0.045)))
            .add(vec3(1.0, 0.93, 0.82).mul(sparks.mul(step(h.z, starPath.mul(0.9))).mul(3.0).add(starPath.mul(0.04))))
            // …and the chrysalis its own, in whatever colour it burns.
            .add(mix(u.core, u.fed.rgb, u.fed.w.mul(0.7)).mul(heartSpark.mul(1.9).add(heartPath.mul(0.074)))
                .mul(u.wake.mul(1.6).add(0.2)).mul(open)
                .mul(float(1).sub(u.hatch.y)))
            // A gust's ruffled water glitters with the sky it breaks up.
            .add(mirror.mul(sparks).mul(step(h.z, gust.mul(0.5))).mul(1.4))
            .mul(u.breath);
        // Long, intermittent glints along a wind lane. Orient them in the lake
        // plane. Fade before subpixel wave trains would turn to noise.
        if (glitter) {
            const ripple = u.noise(st.mul(vec2(0.052, 0.26)).add(bendPhase.mul(0.041))
                .add(vec2(u.drift.mul(0.012), u.drift.mul(0.054))));
            const stripe = smoothstep(0.73, 1, ripple.g.add(w2.b.mul(0.14))).mul(ruffle.add(0.19))
                .mul(float(1).sub(smoothstep(0.42, 2.4, footprint))).mul(open);
            const pearl = mix(u.crystal, u.glow.add(0.34), glowPath);
            col.addAssign(pearl.mul(stripe).mul(glowPath.mul(0.78).add(starPath.mul(0.38)).add(0.041)).mul(u.breath));
        }
        col.addAssign(glints);
        If(u.clearBeat.z.greaterThan(0), () => {
            // Nested curves of coloured scales travel out under the cascade.
            const delay = u.time.sub(u.clearBeat.x).sub(length(p.xz.sub(u.relicHeart.xz)).mul(0.018));
            const wake = vcBell(delay.sub(0.68).div(0.48)).mul(u.clearBeat.w);
            const crest = sin(delay.mul(23)).mul(0.5).add(0.5);
            col.addAssign(mix(u.jewel, u.silk, crest).mul(crest).mul(wake).mul(sparks.add(0.072)));
        });
        // A pool of spangled light travels with the animal, even on tiers
        // without the planar reflection. Short ripples pick out each stroke.
        If(u.airborne.greaterThan(0.001), () => {
            const toWing = normalize(u.butterfly.xyz.sub(p));
            const reflected = clamp(dot(Rf, toWing), 0, 1);
            const reach = pow(reflected, 72).mul(u.airborne).mul(open).toVar();
            const flare = sparks.mul(step(h.z, reach.mul(0.69))).mul(2.5);
            col.addAssign(mix(u.silk, u.jewel, h.x).mul(flare.add(reach.mul(0.102))));
        });

        // ── Gameplay light riding the water itself ──
        col.addAssign(ringLight.mul(1.1).add(swellLight.mul(0.9)).add(whirlLight.mul(0.8)).add(lotusLight)
            .mul(u.breath));

        // Far water goes into the mist.
        const far = float(1.0).sub(exp(dist.mul(-1 / 900)));
        col.assign(mix(col, vcHaze(u, V), far.mul(far).mul(0.9)));
        const depth = smoothstep(0.12, 0.37, V.y.negate()).mul(0.26);
        col.assign(mix(col, col.mul(vec3(0.41, 0.57, 0.98)).add(u.deep), depth));
        return vec4(col, 1.0);
    })();

    const geometry = new THREE.PlaneGeometry(16000, 16000, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, -3000);
    const part = vcPart('VesperChrysalisLake', geometry, material, 30);
    part.reflection = reflection;
    part.reflectorTarget = reflection ? reflection.target : null;
    return part;
}
