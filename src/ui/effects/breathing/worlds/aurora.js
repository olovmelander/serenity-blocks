/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Aurora Dreams — an arctic night on the shore of a still lake, the northern lights over a snow range.
 * Emerald light over snow.
 *
 * The sky is seen through a painted camera standing on the shore: every pixel is a view ray
 * (azimuth and elevation tangents), so everything recedes in true perspective toward one horizon.
 * The aurora is a set of luminous vertical sheets hung at increasing distances. Each sheet bows away
 * toward the sides and folds as it runs across the sky, so its bright foot snakes in perspective;
 * where a fold turns edge-on the eye looks along the sheet and it blazes (the path through it is
 * longer). Rays run straight up each sheet (along the field lines) and each ends at its own height,
 * so a curtain's foot is a soft ragged comb with streamers under it (never a drawn line, which reads
 * as the lit crest of a dark hill); the foot burns green-white over a thin rose fringe, and the body
 * fades through green to violet and magenta at the top. Far sheets crowd down toward the horizon and
 * dim in the air; near ones hang overhead.
 *
 * Behind the curtains, stars of every brightness (aurora-sky.js) and a faint Milky Way, lost
 * wherever the aurora burns. Below them: two snow ranges, a great far one sunk in the air and a
 * lower near one. A range is a row of faces: every crest and every shoulder of its skyline runs on
 * down as a ridge that wanders as it descends, the flank turned to the curtains takes their own
 * colour and the other falls into blue shade; an eroded crag field roughens them, snow lies
 * everywhere but on the steepest ribs. A dark forested far shore; then the lake.
 *
 * The lake has water in it. A slow swell lies across the view in long bands and ripples stir the
 * near water: what a pixel can show of them bends the mirrored picture, and the rest draws the
 * mirrored lights out up and down, so the curtains lie on the water in long soft streaks that
 * lengthen toward the eye, the far water is nearly glass, and faint bands of the swell show even
 * where the lake mirrors only the dark. Spruce forest on snowy banks frames both sides, rows of
 * trees standing on the ground plane in perspective (young ones at the water's edge): each a round
 * spire whose flank toward the lake is lit, whorl by whorl, with snow on the upper face of every
 * bough, and each reflected about its own foot. Snow falls, a few flakes out of focus past the lens.
 *
 * Inhale: the curtains brighten, climb and ripple faster (a wave travels along them), and their
 * light comes up on the snow and the water. Full: they glow and shimmer in place. The long exhale
 * goes in order, so it can be followed all the way down: the crowns fade first, then the curtains
 * sink and shorten, the stars come out behind them from the top of the sky downward, and the last
 * of the light settles on the horizon and the lake.
 *
 * Moods (MOODS): the emerald night of the poster; a great storm with blood-red crowns over the
 * green; snow falling under a young crescent moon with the curtains a faint veil; the blue hour
 * before an arctic dawn. Airs (AIRS): while a practice runs every mood turns slowly through five
 * states of the display: rayed emerald curtains, a quiet low arc of teal under an open sky of
 * stars, tall curtains with rose crowns, a glow in ice haze, and deep violet tops over a cold sky.
 * Ice fog smokes on the lake and breathes with the out-breath; frost glints on the banks. Now and
 * then a meteor crosses the sky, and a patch of diffuse aurora pulses three slow times and fades
 * (both timed per visit by `u.seed`, both gone under reduced motion).
 */
import {
    Fn, If, cos, dot, exp, float, floor, fract, max, mix, sin, smoothstep, sqrt, step, vec2, vec3, vec4,
} from 'three/tsl';
import { createAirs } from '../stage/breath-airs.js';
import {
    backdropPoint, eventWindow, fadeOut, fbm, fresnel, gnoise, hash21, shootingStar, softStep,
} from '../stage/breath-tsl.js';
import { MOTE_MOTION, MOTE_SHAPE } from '../stage/breath-motes.js';
import { auroraStars } from './aurora-sky.js';

/** Focal length of the painted camera in hero units (the short half-axis is 1). */
const LENS = 1.6;
/** Eye height above the lake in metres: the perspective of the shore, the forest and the ripples. */
const EYE = 1.5;
/** Parallax of the ground: a thing this many metres away moves with the hero plane (k = 1). */
const NEAR = 8;

const LUMA = vec3(0.2126, 0.7152, 0.0722);
const MILKY = vec3(0.02, 0.023, 0.033);
const WATER_TINT = vec3(0.78, 0.9, 0.96);
const WATER_DEEP = vec3(0.0005, 0.0015, 0.003);
/** A spruce's needles in the dark, and what share of the light falling on it they and its snow give back. */
const SPRUCE = vec3(0.0006, 0.0013, 0.0018);
const NEEDLE_ALBEDO = 0.07;
const BOUGH_SNOW = 0.85;
const FAR_FOREST = vec3(0.0008, 0.0016, 0.0026);
/** A unit vector, normalised once in JS rather than in every pixel. */
const unit = (...v) => {
    const l = Math.hypot(...v);
    return vec3(v[0] / l, v[1] / l, v[2] / l);
};
/** On the ranges the aurora is the key light: high on the left and in front of them (screen axes). */
const LIGHT_DIR = unit(-0.74, 0.56, 0.38);
/** On the shore the curtains hang ahead and above: light from up, a little left and from beyond. */
const GROUND_LIGHT = unit(-0.35, 0.8, 0.49);

/**
 * The curtains, near to far. `z`: distance of the sheet straight ahead; `arch`: how fast it bows
 * away toward the sides; `base`: altitude of its lower hem (sky units, the same as `z`); `fold`:
 * two meanders in azimuth [frequency, depth, frequency, depth]; `rays` per sky unit along it;
 * `tall`: its height scale; `gain`: brightness; `solid`: how much of it survives its gaps; `lean`:
 * how much nearer (higher) its left end hangs than its right, so bands cross on a slant.
 * `overhead` sheets hang above a landscape frame and only show on tall screens; `optional` ones drop
 * out on the lightest tiers.
 */
const CURTAINS = [
    {
        z: 1.1,
        arch: 0.08,
        base: 1.25,
        seed: 1.7,
        fold: [3.1, 0.09, 7.9, 0.04],
        rays: 10,
        tall: 1.1,
        gain: 0.8,
        solid: 0.5,
        lean: 0.1,
        overhead: true,
    },
    {
        z: 1.6,
        arch: 0.16,
        base: 1.05,
        seed: 7.3,
        fold: [4.3, 0.08, 10.9, 0.04],
        rays: 12,
        tall: 1.05,
        gain: 0.85,
        solid: 0.5,
        lean: -0.15,
        overhead: true,
    },
    {
        z: 2.3,
        arch: 0.3,
        base: 1.0,
        seed: 4.3,
        fold: [5.6, 0.07, 13.7, 0.04],
        rays: 13,
        tall: 1.0,
        gain: 1.0,
        solid: 0,
        lean: 0,
    },
    {
        z: 3.8,
        arch: 0.2,
        base: 1.0,
        seed: 8.9,
        fold: [7.4, 0.08, 17.1, 0.04],
        rays: 12,
        tall: 0.9,
        gain: 0.75,
        solid: 0,
        lean: -0.32,
    },
    {
        z: 6.4,
        arch: 0.16,
        base: 0.95,
        seed: 2.6,
        fold: [10.1, 0.12, 23.3, 0.04],
        rays: 10,
        tall: 0.62,
        gain: 0.65,
        solid: 0,
        lean: 0.28,
        optional: true,
    },
    {
        z: 11,
        arch: 0.18,
        base: 0.9,
        seed: 6.2,
        fold: [13.9, 0.1, 31.7, 0.035],
        rays: 8,
        tall: 0.5,
        gain: 0.6,
        solid: 0,
        lean: -0.12,
    },
];

/**
 * Two snow ranges, far to near: parallax k, crest base and height above the horizon, skyline
 * frequency, how much air lies in front, and the scale and depth of the crags on their faces.
 * The far one is the great one (it stands over the near range, pale in the air), so the eye
 * reads two depths of mountain, not one band.
 */
const RANGES = [
    {
        k: 0.05, base: 0.05, height: 0.5, freq: 1.55, seed: 21.3, haze: 0.46, rim: 0.7, crag: 11, bump: 0.02,
    },
    {
        k: 0.11, base: -0.012, height: 0.4, freq: 1.7, seed: 4.6, haze: 0.06, rim: 1.0, crag: 12, bump: 0.024,
    },
];

/** How straight a crest's flanks run: 1 a ruled tent, 0 a hollow-sided horn. */
const FLANK = 0.6;

/** Rows of spruce on the banks, far to near: distance (m), cell width (m), seed. The near rows frame the lake. */
const ROWS = [
    { z: 80, cell: 2.8, seed: 1.3 },
    { z: 56, cell: 2.8, seed: 2.9 },
    { z: 40, cell: 2.9, seed: 4.7 },
    { z: 28, cell: 3.0, seed: 6.1 },
    { z: 20, cell: 3.1, seed: 8.3 },
    { z: 14, cell: 3.3, seed: 9.7 },
    { z: 10, cell: 3.6, seed: 12.1 },
];

/** Hoskins' hash without sine: stable on every GPU. */
const hash11 = /* @__PURE__ */ Fn(([x]) => {
    const p = fract(x.mul(0.1031)).toVar();
    p.mulAssign(p.add(33.33));
    p.mulAssign(p.add(p));
    return fract(p);
}).setLayout({ name: 'aur_hash11', type: 'float', inputs: [{ name: 'x', type: 'float' }] });

/** 1D quintic value noise in 0..1 and its derivative: (value, d value / dx). */
const noise1 = /* @__PURE__ */ Fn(([x]) => {
    const i = floor(x).toVar();
    const f = x.sub(i).toVar();
    const a = hash11(i).toVar();
    const rise = hash11(i.add(1)).sub(a).toVar();
    const w = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
    const g = f.sub(1);
    const dw = f.mul(f).mul(g.mul(g)).mul(30);
    return vec2(a.add(rise.mul(w)), rise.mul(dw));
}).setLayout({ name: 'aur_noise1', type: 'vec2', inputs: [{ name: 'x', type: 'float' }] });

/** 2D quintic value noise in 0..1 with its gradient: (value, d/dx, d/dy). */
const noise2 = /* @__PURE__ */ Fn(([p]) => {
    const i = floor(p).toVar();
    const f = p.sub(i).toVar();
    const w = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
    const dw = f.mul(f).mul(f.mul(f.sub(2)).add(1)).mul(30);
    const a = hash21(i).toVar();
    const k1 = hash21(i.add(vec2(1, 0))).sub(a).toVar();
    const k2 = hash21(i.add(vec2(0, 1))).sub(a).toVar();
    const k4 = hash21(i.add(vec2(1, 1))).sub(a).sub(k1).sub(k2)
        .toVar();
    const value = a.add(k1.mul(w.x)).add(k2.mul(w.y)).add(k4.mul(w.x).mul(w.y));
    return vec3(value, dw.mul(vec2(k1.add(k4.mul(w.y)), k2.add(k4.mul(w.x)))));
}).setLayout({ name: 'aur_noise2', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });

/**
 * Eroded crags: three octaves of value noise where each octave is damped on the slopes of the ones
 * before it (sharp ridges, smooth gullies, as in iq's terrains). `fine` (0..1) keeps the last octave:
 * the caller fades it out before it would alias. Returns (height, gradient) in the coordinates of
 * `p`, so a face can be bump-lit from it.
 */
const crags = /* @__PURE__ */ Fn(([p, fine]) => {
    const q = vec2(p).toVar();
    const height = float(0).toVar();
    const grad = vec2(0).toVar();
    const slopes = vec2(0).toVar();
    // The octave matrix M = [[1.6, -1.2], [1.2, 1.6]] (a turn and a doubling); a gradient found in
    // octave i's coordinates comes back to p's through (M^T)^i.
    const back = (g, times) => {
        let r = g;
        for (let k = 0; k < times; k++) r = vec2(r.x.mul(1.6).add(r.y.mul(1.2)), r.x.mul(-1.2).add(r.y.mul(1.6)));
        return r;
    };
    let amplitude = 0.5;
    for (let i = 0; i < 3; i++) {
        const n = noise2(q).toVar();
        slopes.addAssign(n.yz);
        const weight = i === 2 ? fine.mul(amplitude) : float(amplitude);
        const damp = float(1).div(dot(slopes, slopes).mul(0.6).add(1)).toVar();
        height.addAssign(n.x.mul(damp).mul(weight));
        grad.addAssign(back(n.yz, i).mul(damp).mul(weight));
        q.assign(vec2(q.x.mul(1.6).sub(q.y.mul(1.2)), q.x.mul(1.2).add(q.y.mul(1.6))).add(vec2(3.1, 1.7)));
        amplitude *= 0.5;
    }
    return vec3(height, grad);
}).setLayout({
    name: 'aur_crags', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }, { name: 'fine', type: 'float' }],
});

/** Pleats per sky unit along a sheet: small folds that turn edge-on to the eye. */
const PLEATS = 6;
/** How deep the bright band at a curtain's foot is (altitude, sky units). */
const HEM_DEPTH = 0.06;

/**
 * One auroral curtain seen along a view ray. `ray` = (azimuth, elevation) tangents.
 * form (distance, arch, hem altitude, seed); fold (freq, depth, freq, depth);
 * flow (travelling-wave phase, drift, shimmer clock, shimmer amount);
 * state (hem lift, height scale, brightness, one pixel per unit distance); look (ray density, tall, gain, solid);
 * manner (lean: how much nearer its left end hangs than its right; smear: how far the water it is
 * mirrored in draws it out up and down, in altitude per unit distance; rays: how strongly it is
 * striped, 0 a quiet glow; crown: how brightly its tops burn);
 * then its emission: the hem, the body, the tops in two steps, and the fringe below the hem.
 * Pure: every changing value comes in through the parameters, the colours too, so one function
 * serves every mood and its airs can turn the colours while it hangs.
 *
 * The hem is the bottom of a drapery, not a ridgeline: the sheet curls over on itself in small sharp
 * folds (where it turns edge-on it blazes in a vertical pleat and the hem jogs), the edge wavers
 * finely, the brightest rays run on below it as streamers, and the stars still show through.
 */
const curtain = /* @__PURE__ */ (() => {
    const sheet = ([ray, form, fold, flow, state, look, manner, HEM, GREEN, VIOLET, MAGENTA, ROSE]) => {
        const lean = manner.x;
        const a = ray.x.toVar();
        const b = ray.y.toVar();
        const reach = form.x;
        const seed = form.w;
        // The sheet bows away toward the sides (its apex a little off centre) and folds; the second
        // meander travels along it with the breath.
        const bow = a.sub(fract(seed).sub(0.5).mul(0.4)).toVar();
        const ph1 = a.mul(fold.x).add(seed).add(flow.y.mul(0.6)).sub(flow.x.mul(0.35))
            .toVar();
        const ph2 = a.mul(fold.z).add(seed.mul(2.3)).sub(flow.x).toVar();
        // The big meander is skewed (a long sweep, then a sharp turn), the way a curtain folds over.
        const turn = ph1.add(sin(ph1).mul(0.8)).toVar();
        // `lean` swings one end of the sheet nearer than the other, so it crosses the sky on a slant.
        const z = reach.mul(float(1).add(form.y.mul(bow).mul(bow)).add(lean.mul(a)).add(sin(turn).mul(fold.y))
            .add(sin(ph2).mul(fold.w)))
            .max(reach.mul(0.3))
            .toVar();
        // Where this ray meets the sheet: along it, and at what altitude.
        const s = a.mul(z).toVar();
        // Curtain segments come and go along the sheet, often enough that even the nearest hem never
        // runs unbroken across the frame.
        const segment = noise1(a.mul(2.2).add(s.mul(0.12)).add(seed.mul(7.7)).add(flow.y.mul(0.25))).x;
        const patch = mix(look.w, float(1), smoothstep(0.28, 0.72, segment)).toVar();
        // Between segments (patch 0) the whole sheet, finite everywhere, is multiplied by 0: skip it there.
        const result = vec3(0).toVar();
        If(patch.greaterThan(0), () => {
            const dz = reach.mul(form.y.mul(bow).mul(2).add(lean)
                .add(cos(turn).mul(cos(ph1).mul(0.8).add(1)).mul(fold.y).mul(fold.x))
                .add(cos(ph2).mul(fold.w).mul(fold.z)))
                .toVar();
            // Looking along a sheet (a fold turned edge-on) crosses more of it: the path grows as `edgeOn`,
            // and the brightness faster than that, so the folds blaze and the stretches seen face-on stay faint.
            const tx = z.add(a.mul(dz));
            const edgeOn = sqrt(tx.mul(tx).add(dz.mul(dz)).mul(a.mul(a).add(b.mul(b)).add(1))).div(z);
            const path2 = edgeOn.mul(edgeOn);
            const blaze = path2.mul(0.45).div(path2.mul(0.09).add(1)).add(0.35).toVar();
            const altitude = b.mul(z);
            const pxw = state.w.mul(z).toVar();
            // Mirrored in ruffled water a sheet is drawn out up and down: its edges go soft by this much.
            const blur = manner.y.mul(z).toVar();
            // Pleats: here and there the sheet folds toward the eye, one per cell along it at a random place
            // and strength. Seen edge-on a fold blazes in a thin vertical line, and the hem jogs up or down
            // across it (between folds it drifts back, a sawtooth that never accumulates). Pleats fade out
            // before they could alias.
            const pc = s.mul(PLEATS).add(seed.mul(13)).sub(flow.x.mul(0.6)).toVar();
            const cell = floor(pc).toVar();
            const pleatW = pxw.mul(1.6).max(0.012).mul(PLEATS).toVar();
            const pleatLod = fadeOut(0.06, 0.12, pxw.mul(PLEATS));
            const pleat = float(0).toVar();
            // The cell's own pleat (k = 0) and the hem's jog below share one hash and strength (cell + 0 is
            // cell, and the hash takes -0 and +0 alike).
            const h0 = hash11(cell).toVar();
            const strength0 = smoothstep(0.3, 0.9, fract(h0.mul(7.31)));
            [-1, 0, 1].forEach((k) => {
                const h = k === 0 ? h0 : hash11(cell.add(k)).toVar();
                const d = pc.sub(cell.add(k).add(h.mul(0.6).add(0.2))).toVar();
                const strength = k === 0 ? strength0 : smoothstep(0.3, 0.9, fract(h.mul(7.31)));
                pleat.addAssign(exp(d.mul(d).div(pleatW.mul(pleatW)).negate()).mul(strength));
            });
            pleat.mulAssign(pleatLod);
            const at = h0.mul(0.6).add(0.2).toVar();
            const t = pc.sub(cell).toVar();
            const across = smoothstep(pleatW.negate(), pleatW, t.sub(at));
            const saw = mix(t.div(at).mul(-0.5), float(1).sub(t).div(float(1).sub(at)).mul(0.5), across);
            const jog = saw.mul(strength0)
                .mul(step(0.5, fract(h0.mul(3.17))).mul(2).sub(1))
                .mul(pleatLod)
                .mul(0.03);
            // Rays: soft striations that run straight up the sheet, gathered into brighter bundles. The
            // finer ones fade out before they could alias.
            const coarseLod = fadeOut(0.22, 0.5, look.x.mul(pxw)).toVar();
            const fineLod = fadeOut(0.22, 0.5, look.x.mul(2.7).mul(pxw)).toVar();
            const bundle = noise1(s.mul(look.x.mul(0.3)).add(flow.y.mul(0.8)).add(seed.mul(5))).x.toVar();
            const ray1 = noise1(s.mul(look.x).add(flow.y.mul(1.5)).add(seed.mul(11))).x.toVar();
            const ray2 = gnoise(vec2(s.mul(look.x.mul(2.7)).sub(flow.y.mul(2.2)), flow.z.add(seed.mul(3)))).toVar();
            const striped = bundle.mul(bundle).mul(0.7).add(0.5)
                .mul(mix(float(1), ray1.mul(0.7).add(0.65), coarseLod))
                .add(ray2.sub(0.5).mul(fineLod).mul(flow.w.mul(0.35).add(0.25)));
            // A quiet display is a glow with hardly a ray in it; an active one is all rays.
            const rays = mix(float(0.85), striped, manner.z).max(0).toVar();
            // Fine ripples run along the hem like a flag's edge (smooth waves, not a jagged skyline); they
            // fade out before they could alias.
            const ripple = s.mul(11).add(sin(s.mul(3.7).add(seed.mul(2.1))).mul(1.1)).sub(flow.x.mul(1.3));
            const waver = sin(ripple).mul(0.012).mul(fadeOut(0.12, 0.3, pxw.mul(11)));
            // The hem undulates, ripples finely, jogs at the pleats and climbs with the breath.
            // (Its long undulations are slight: a foot that rolls like ground reads as a hill's crest.)
            const hem = form.z.add(state.x)
                .add(sin(s.mul(1.9).add(seed.mul(3.1)).sub(flow.x.mul(1.4))).mul(0.026))
                .add(noise1(s.mul(0.8).add(seed.mul(5.3))).x.sub(0.5).mul(0.075))
                .add(noise1(s.mul(4.3).add(seed.mul(2.9)).add(flow.y)).x.sub(0.5).mul(0.035))
                .add(waver)
                .add(jog)
                // Every ray ends at its own height: the foot of a curtain is a ragged comb of them,
                // which is what tells it from the lit crest of a hill.
                .add(ray1.sub(0.5).mul(coarseLod).mul(0.055).mul(manner.z.min(1)))
                .add(ray2.sub(0.5).mul(fineLod).mul(0.02).mul(manner.z.min(1)));
            const dh = altitude.sub(hem).toVar();
            // Tall rays, and bright bundles, reach higher than their neighbours.
            const scale = state.y.mul(look.y).mul(ray1.mul(0.45).add(bundle.mul(0.35)).add(0.55));
            const up = dh.max(0).div(scale).toVar();
            // The sheet starts at a sharp lower edge (about a pixel soft at any distance).
            const edge = pxw.mul(1.5).max(0.03).add(blur);
            const onset = smoothstep(edge.negate(), edge, dh).toVar();
            const body = exp(up.mul(-1.45)).mul(onset).mul(0.8);
            // The hem burns brightest just above that edge and fades up into the body; the rays stripe it,
            // and its brilliance gathers where they bundle.
            // The hem is the base of the rays, not a rim: a fine comb of bright ray feet with softer gaps
            // between them (where the rays are too fine to see, an even band). It is a band with some
            // depth, never a drawn line: a thin bright line under a faint body reads as the lit crest
            // of a dark hill, not as the foot of a curtain.
            const fine = mix(float(0.45), smoothstep(0.2, 0.8, ray2), fineLod);
            const combed = mix(float(0.6), fine.mul(0.7).add(smoothstep(0.35, 0.85, ray1).mul(0.35)), coarseLod);
            const comb = mix(float(0.62), combed, manner.z.min(1)).toVar();
            const hemW = pxw.mul(2).max(HEM_DEPTH).add(blur.mul(1.5)).toVar();
            const hemLine = onset.mul(exp(dh.max(0).div(hemW).negate())).mul(bundle.mul(0.5).add(0.6))
                .mul(comb.mul(1.1).add(0.22))
                .mul(float(HEM_DEPTH).div(hemW).max(0.3));
            // The body rises in the same rays from the hem, and higher up thins out into separate ones.
            // A pleat's blaze burns brightest along the hem.
            const thin = smoothstep(0.0, 0.8, up).mul(0.6).add(0.4);
            const striated = mix(mix(rays, rays.mul(rays).mul(1.25), thin), comb.mul(1.15).add(0.12), exp(up.mul(-5)));
            const blazeUp = pleat.mul(exp(up.mul(-1.2))).mul(1.3).add(1);
            const profile = body.mul(striated).mul(0.62).mul(mix(float(1), blaze, 0.55)).mul(blazeUp)
                .add(hemLine.mul(blaze).mul(pleat.mul(1.2).add(0.85)));
            // Below the edge the brightest rays run on as faint streamers, fading downward.
            const sink = dh.negate().max(0);
            const streamers = exp(sink.div(pxw.mul(4).max(0.11).add(blur.mul(2))).negate()).mul(float(1).sub(onset))
                .mul(fine.mul(fine).mul(smoothstep(0.3, 0.8, ray1).mul(0.6).add(0.4)))
                .mul(0.55);
            const roseW = pxw.mul(2).max(0.026);
            const below = dh.add(roseW.mul(1.3));
            // The rose fringe shows only along the strongest stretches of the hem, broken by the rays.
            const fringe = smoothstep(0.6, 0.95, bundle).mul(comb);
            const rose = exp(below.mul(below).div(roseW.mul(roseW)).negate()).mul(fringe).mul(0.26).mul(rays);
            // Colour by height above the hem: green-white hem, green body, violet then magenta tops.
            const tint = mix(HEM, GREEN, smoothstep(0.0, 0.3, up)).toVar();
            tint.assign(mix(tint, VIOLET, smoothstep(0.3, 1.0, up)));
            tint.assign(mix(tint, MAGENTA, smoothstep(0.8, 1.8, up)));
            // The crowns burn brighter or fainter than the body (they are the first to go on the out-breath).
            tint.mulAssign(mix(float(1), manner.w.min(2), smoothstep(0.3, 1.0, up)));
            // The air between: far sheets dim and sink into the horizon.
            const air = exp(z.mul(-0.035)).mul(smoothstep(0.0, 0.05, b));
            // A faint unstructured veil: up through the body, and well below the hem as diffuse aurora, so
            // the sky under a curtain is lit like the sky between its rays, never a dark shape.
            const veil = exp(up.mul(-0.8)).mul(smoothstep(-0.06, 0.05, dh)).mul(0.06)
                .add(exp(sink.div(0.24).negate()).mul(float(1).sub(onset)).mul(0.022));
            const light = tint.mul(profile.add(veil)).add(ROSE.mul(rose).add(HEM.mul(streamers)).mul(blaze));
            result.assign(light.mul(patch.mul(air).mul(state.z).mul(look.z)));
        });
        return result;
    };
    return Fn(sheet).setLayout({
        name: 'aur_curtain',
        type: 'vec3',
        inputs: [
            { name: 'ray', type: 'vec2' }, { name: 'form', type: 'vec4' }, { name: 'fold', type: 'vec4' },
            { name: 'flow', type: 'vec4' }, { name: 'state', type: 'vec4' }, { name: 'look', type: 'vec4' },
            { name: 'manner', type: 'vec4' }, { name: 'hemGlow', type: 'vec3' }, { name: 'bodyGlow', type: 'vec3' },
            { name: 'violetGlow', type: 'vec3' }, { name: 'magentaGlow', type: 'vec3' },
            { name: 'roseGlow', type: 'vec3' },
        ],
    });
})();

/**
 * A snow-laden spruce as a soft mask. `local` = metres from the foot of the trunk (x across, y up);
 * form = (height, seed, edge width in metres, which side the light is on: +1 the right, -1 the
 * left). Snow country grows slim spires: drooping whorls of branches every half metre or so, lumpy
 * with needle clumps and snow, under a thin leader. A spire is a round thing: its flank turned to
 * the curtains takes their light, the other falls into shade, the upper face of every whorl is lit
 * and loaded with snow, and under each whorl's overhang it is dark.
 * Returns (mask, snow on the branches, how lit this point of the tree is).
 */
const spruce = /* @__PURE__ */ Fn(([local, form]) => {
    const h = form.x;
    const seed = form.y;
    const t = local.y.div(h).toVar();
    const ax = local.x.abs().toVar();
    const taper = float(1).sub(t).max(0).toVar();
    const crown = taper.mul(float(1.3).sub(taper.mul(0.45))).mul(h).mul(0.088).toVar();
    // Whorls: tier boundaries slope down toward the tips (the branches droop under the snow);
    // their spacing wanders, so no two tiers and no two trees repeat.
    const side = local.x.sign().mul(0.5).add(0.5);
    const spacing = noise1(local.y.mul(0.55).add(seed.mul(3.7))).x.mul(1.5);
    const tc = local.y.mul(2.1).add(spacing).add(ax.mul(1.1)).add(seed)
        .toVar();
    const tf = fract(tc).toVar();
    const jitter = hash21(vec2(floor(tc).add(side.mul(57)), seed.mul(13.1))).toVar();
    const tip = float(1).sub(tf);
    // Needle clumps and snow loads make the outline lumpy; fine needles serrate it.
    const lump = noise1(local.y.mul(1.3).add(side.mul(31)).add(seed.mul(5))).x.toVar();
    const needles = noise1(local.y.mul(9.0).add(side.mul(13)).add(seed.mul(7))).x;
    const width = crown.mul(tip.mul(tip).mul(tip).mul(0.42).add(0.62)).mul(jitter.mul(0.32).add(0.82))
        .mul(lump.mul(0.4).add(0.78))
        .mul(needles.mul(0.12).add(0.94));
    const leader = h.mul(0.006).mul(taper.mul(4).saturate());
    const reach = max(width, leader).toVar();
    const mask = fadeOut(reach.sub(form.z), reach.add(form.z), ax).mul(fadeOut(0.985, 1.0, t))
        .mul(smoothstep(-0.02, 0.0, t));
    // Snow lies on the upper face of each whorl, thicker toward the tips; some boughs have shed theirs.
    const out = ax.div(reach.max(1e-3)).saturate().toVar();
    const upper = smoothstep(0.02, 0.14, tf).mul(fadeOut(0.34, 0.66, tf)).toVar();
    const snow = upper.mul(smoothstep(0.1, 0.7, out))
        .mul(smoothstep(0.18, 0.6, jitter.mul(0.6).add(lump.mul(0.5))));
    // The light: round the spire (bright toward the edge that faces the curtains, dark toward the
    // other), on the whorls' upper faces, and gone under each overhang.
    const round = smoothstep(-0.85, 0.9, local.x.sign().mul(form.w).mul(out));
    const under = fadeOut(0.72, 0.98, tf).mul(0.75).add(0.25);
    const light = round.mul(upper.mul(0.6).add(0.4)).mul(under);
    return vec3(mask, snow.mul(mask), light);
}).setLayout({
    name: 'aur_spruce', type: 'vec3', inputs: [{ name: 'local', type: 'vec2' }, { name: 'form', type: 'vec4' }],
});

/**
 * The two banks, in metres across at distance z (metres): each runs in from beyond the frame's edge,
 * closest at mid distance, and swings out again toward the horizon, so the near water fills the
 * bottom of the frame and the lake opens wide. [a, b, c, d] of b + c z + d z^2 - a / z, and a cove seed.
 */
const BANKS = { left: [13.04, 8.0, 0.155, 0.0076, 3.3], right: [15.57, 9.09, 0.114, 0.0085, 7.9] };

/** How far a bank reaches out (metres, before its coves) at distance `z`, for a screen-width `scale`. */
function bankReach(z, [a, b, c, d], scale) {
    const zc = z.max(3);
    return zc.mul(zc).mul(d).add(zc.mul(c)).add(b)
        .sub(float(a).div(zc))
        .mul(scale);
}

/** How far inland a point `x` metres across at distance `z` stands: > 0 on a bank, < 0 on the water. */
const inland = /* @__PURE__ */ Fn(([x, z, scale]) => {
    const cove = (seed) => noise1(z.mul(0.11).add(seed)).x.sub(0.5).mul(z.mul(0.22).add(1.5));
    const left = bankReach(z, BANKS.left, scale).negate().add(cove(BANKS.left[4]));
    const right = bankReach(z, BANKS.right, scale).add(cove(BANKS.right[4]));
    return max(left.sub(x), x.sub(right));
}).setLayout({
    name: 'aur_inland',
    type: 'float',
    inputs: [{ name: 'x', type: 'float' }, { name: 'z', type: 'float' }, { name: 'scale', type: 'float' }],
});

/**
 * One row of the bank forest under a pixel. `q`: the pixel in the row's own layer; `row`: (distance m,
 * cell width m, seed, -); `scene`: (horizon, bank scale, one pixel, ripple shake). Each cell holds a
 * spruce a little off the row's depth, standing only on land: young ones at the water's edge, old ones
 * further in. Its reflection is the same tree turned about its own foot. The curtains hang over the
 * lake, so a tree is lit from the side the water is on. Returns (mask, snow, upright, light).
 */
const grove = /* @__PURE__ */ Fn(([q, row, scene]) => {
    const z = row.x;
    const seed = row.z;
    const id = floor(q.x.mul(z).div(LENS).div(row.y).add(seed)).toVar();
    const r1 = hash21(vec2(id, seed)).toVar();
    const r2 = hash21(vec2(id.add(17.1), seed)).toVar();
    const r3 = hash21(vec2(id.add(41.7), seed)).toVar();
    // The trunk (screen x, from the row's depth) and the tree's own depth, a little off the row.
    const trunk = id.add(0.5).add(r1.sub(0.5).mul(0.3)).sub(seed).mul(row.y)
        .mul(LENS)
        .div(z)
        .toVar();
    const zt = r3.sub(0.5).mul(0.24).add(1).mul(z)
        .toVar();
    const metres = zt.div(LENS).toVar();
    const foot = scene.x.sub(float(LENS * EYE).div(zt));
    const ground = inland(trunk.mul(metres), zt, scene.y).toVar();
    const presence = smoothstep(0.15, 0.6, ground).mul(smoothstep(0.06, 0.1, r3)).toVar();
    const ly = q.y.sub(foot).mul(metres).toVar();
    const edge = scene.z.mul(1.3).mul(metres).toVar();
    // Where no tree stands (presence 0) the mask is 0 and the caller mixes the tree and its snow in by
    // it: grow the spruce only where one stands.
    const tree = vec3(0).toVar();
    If(presence.greaterThan(0), () => {
        const height = r2.mul(r2).mul(8).add(8).mul(smoothstep(0.0, 9.0, ground).mul(0.6).add(0.45));
        const lx = q.x.sub(trunk).add(scene.w).mul(metres);
        tree.assign(spruce(vec2(lx, ly.abs()), vec4(height, r1.mul(13).add(seed), edge, trunk.sign().negate())));
    });
    return vec4(tree.x.mul(presence), tree.y, smoothstep(edge.negate(), edge, ly), tree.z);
}).setLayout({
    name: 'aur_grove',
    type: 'vec4',
    inputs: [{ name: 'q', type: 'vec2' }, { name: 'row', type: 'vec4' }, { name: 'scene', type: 'vec4' }],
});

/**
 * A range's skyline along x (its own units): a broad massif and four ridged octaves (sharp crests at
 * random places). A crest's flanks run nearly straight (the fold r, eased by a share of its square):
 * the square alone hollows every flank into a horn.
 */
function skyline(x) {
    const ridge = (n) => float(1).sub(n.x.sub(0.5).mul(2).abs());
    const r1 = ridge(noise1(x.mul(1.1).add(3.7))).toVar();
    const r2 = ridge(noise1(x.mul(2.6).add(9.2))).toVar();
    const r3 = ridge(noise1(x.mul(6.1).add(1.9)));
    const r4 = ridge(noise1(x.mul(13.3).add(7.4)));
    // The two small octaves notch every flank into shoulders and lesser summits.
    return noise1(x.mul(0.45)).x.mul(0.36)
        .add(r1.mul(r1.mul(1 - FLANK).add(FLANK)).mul(0.3))
        .add(r2.mul(r2.mul(1 - FLANK).add(FLANK)).mul(0.2))
        .add(r3.mul(0.1))
        .add(r4.mul(0.028));
}

/**
 * The lateral slope of a range's face (d skyline / dx) at `x`, `depth` (in x units) below the crest.
 * Each crest runs on down the face as a ridge that rounds a little as it descends (a smooth |c| whose
 * softness grows with depth), and the smaller crags fade out further down.
 */
function faceSlope(x, depth) {
    const n1 = noise1(x.mul(1.1).add(3.7)).toVar();
    const n2 = noise1(x.mul(2.6).add(9.2)).toVar();
    const c1 = n1.x.sub(0.5).mul(2).toVar();
    const c2 = n2.x.sub(0.5).mul(2).toVar();
    const soft1 = depth.mul(0.5).add(0.03).toVar();
    const soft2 = depth.mul(1.2).add(0.03).toVar();
    const a1 = sqrt(c1.mul(c1).add(soft1.mul(soft1))).toVar();
    const a2 = sqrt(c2.mul(c2).add(soft2.mul(soft2))).toVar();
    const r1 = float(1).sub(a1).add(soft1);
    const r2 = float(1).sub(a2).add(soft2);
    // d(F r + (1 - F) r^2)/dx = (F + 2 (1 - F) r) dr/dx, dr/dx = -(c / |c|soft) dc/dx, dc/dx = 2 dn/dx * frequency
    const g1 = c1.div(a1).mul(n1.y).mul(r1.mul(2 * (1 - FLANK)).add(FLANK)).mul(-2 * 1.1 * 0.3);
    const g2 = c2.div(a2).mul(n2.y).mul(r2.mul(2 * (1 - FLANK)).add(FLANK)).mul(-2 * 2.6 * 0.2)
        .mul(exp(depth.mul(-6)));
    // The shoulders and lesser summits run down too, as the flutes between the great ridges: spurs
    // and gullies that begin at the skyline's own notches and die out a little way down the face.
    const n3 = noise1(x.mul(6.1).add(1.9)).toVar();
    const c3 = n3.x.sub(0.5).mul(2).toVar();
    const soft3 = depth.mul(2.4).add(0.05);
    const g3 = c3.div(sqrt(c3.mul(c3).add(soft3.mul(soft3)))).mul(n3.y).mul(-2 * 6.1 * 0.1)
        .mul(exp(depth.mul(-9)));
    return noise1(x.mul(0.45)).y.mul(0.45 * 0.36).add(g1).add(g2).add(g3);
}

/**
 * How far below a range's skyline a pixel lies (screen units; negative above it). `q`: the pixel
 * in the range's own layer; `shape`: (crest base above the horizon, height, skyline frequency,
 * seed); `scene`: (horizon, peak scale, -, -). Asked first, so that what a range hides is not
 * painted behind it.
 */
const crestDepth = /* @__PURE__ */ Fn(([q, shape, scene]) => {
    const x = q.x.mul(shape.z).add(shape.w);
    return scene.x.add(shape.x).add(skyline(x).mul(shape.y.mul(scene.y))).sub(q.y);
}).setLayout({
    name: 'aur_crestDepth',
    type: 'float',
    inputs: [{ name: 'q', type: 'vec2' }, { name: 'shape', type: 'vec4' }, { name: 'scene', type: 'vec4' }],
});

/**
 * A snow range's face under a pixel that lies `depth` below its skyline (crestDepth). `q`: the
 * pixel in the range's own layer; `shape`: (crest base above the horizon, height, skyline
 * frequency, seed); `rock`: (crag scale, bump depth, crest rim, top of the forest belt); `scene`:
 * (horizon, peak scale, aurora glow, one pixel); then the light: the key from the curtains, the
 * fill from the night sky, the rim behind the crests.
 *
 * A range is a row of great faces before it is anything else: every crest runs on down as a ridge
 * that wanders as it descends, and the face either side of it is turned to the light or away from
 * it, so each peak has a lit flank and a blue one with a soft line between them. On those faces an
 * eroded crag field stretched down the fall line cuts gullies and ribs; the snow lies everywhere
 * but on the steepest ribs under the crests, deep and smooth on the aprons at the foot, and dark
 * forest climbs the foot. The aurora is the key light (its own colour, breathing with it); the
 * night sky fills the shadows with blue. Returns the colour.
 */
const snowFace = /* @__PURE__ */ Fn(([q, depth, shape, rock, scene, KEY, FILL, RIM]) => {
    const horizon = scene.x;
    const glow = scene.z;
    const px = scene.w;
    const base = shape.y;
    const freq = shape.z;
    const seed = shape.w;
    const height = base.mul(scene.y).toVar();
    const x = q.x.mul(freq).add(seed).toVar();
    const rise = q.y.sub(horizon).toVar();
    const d = depth.max(0).toVar();
    // Ridges run down from the crests and wander as they descend.
    const dx = d.mul(freq).toVar();
    const wander = noise1(x.mul(0.8).add(dx.mul(2.5)).add(seed)).x.sub(0.5);
    const xf = x.add(dx.mul(wander).mul(1.2)).toVar();
    const slope = faceSlope(xf, dx).mul(height).mul(freq).toVar();
    // Crags: an eroded height field on the face, stretched down the fall line, bump-lights it.
    const stretch = rock.x.mul(freq).mul(0.5).toVar();
    // The finest crags (four cycles per crag unit) fade out before they would alias.
    const fine = fadeOut(0.18, 0.35, rock.x.mul(freq).mul(4).mul(px));
    const crag = crags(vec2(x.mul(rock.x), q.y.mul(stretch)).add(seed), fine).toVar();
    const bump = crag.yz.mul(vec2(rock.x.mul(freq), stretch)).mul(rock.y).toVar();
    // The faces lean back more toward the foot (aprons of snow), and stand steep under the crests.
    const apron = smoothstep(base.mul(0.2), base.mul(0.75), d).toVar();
    const normal = vec3(
        slope.negate().sub(bump.x),
        mix(float(0.34), float(0.95), apron).sub(bump.y),
        0.6,
    ).normalize().toVar();
    // A wide soft key: the curtains are a sky-wide light, so a face turns into shade over a broad
    // band, never along a ruled line.
    const facing = dot(normal, LIGHT_DIR).toVar();
    const lit = smoothstep(-0.08, 0.6, facing).toVar();
    // Bare rock only where it is too steep for snow to lie: the ribs under the crests.
    const steep = slope.abs().mul(0.2).add(bump.length().mul(0.5)).add(crag.x.mul(0.35));
    const bare = smoothstep(0.7, 1.0, steep.add(fadeOut(0.0, base.mul(0.35), d).mul(0.12)))
        .mul(float(1).sub(apron.mul(0.9)));
    // Ledges: snow dusting the tilted strata across the rock (faded out before they would alias).
    const strata = q.y.mul(freq).mul(24).add(x.mul(2.2)).add(noise1(x.mul(2.3)).x.mul(3));
    const ledgeLod = fadeOut(0.12, 0.25, freq.mul(24).mul(px));
    const ledge = smoothstep(0.6, 0.85, noise1(strata).x).mul(ledgeLod);
    const snow = float(1).sub(bare.mul(float(1).sub(ledge.mul(0.5)))).toVar();
    // Dark forest climbs the foot of the range.
    const forest = fadeOut(0.012, rock.w, rise.sub(crag.x.mul(0.03)));
    const albedo = mix(float(0.3), float(0.92), snow).mul(float(1).sub(forest.mul(0.92)));
    // Gullies sit in their own shade.
    const hollow = crag.x.mul(0.5).add(0.74).toVar();
    // The sky's fill lies on every upward face; where the key does not reach the snow is blue.
    const fill = normal.y.mul(0.5).add(0.5).mul(hollow);
    // (The curtains fill half the sky: much of their light falls on every face that looks up,
    // so a shaded flank is dimmer and bluer, never black.)
    const face = KEY.mul(glow).mul(lit).mul(hollow).mul(0.78)
        .add(KEY.mul(glow).mul(normal.y.max(0)).mul(hollow).mul(0.5))
        .add(FILL.mul(fill).mul(float(4.2).sub(lit.mul(2.2))))
        .mul(albedo)
        .toVar();
    // The crest catches the curtains burning behind the range.
    face.addAssign(RIM.mul(exp(d.div(px.mul(2.5)).negate())).mul(glow).mul(rock.z.mul(0.07)));
    return face;
}).setLayout({
    name: 'aur_snowFace',
    type: 'vec3',
    inputs: [
        { name: 'q', type: 'vec2' }, { name: 'depth', type: 'float' }, { name: 'shape', type: 'vec4' },
        { name: 'rock', type: 'vec4' }, { name: 'scene', type: 'vec4' }, { name: 'keyLight', type: 'vec3' },
        { name: 'fillLight', type: 'vec3' }, { name: 'rimLight', type: 'vec3' },
    ],
});

/** Snow falling past the lens: most of it soft points, a few flakes out of focus. */
const SNOW = {
    motion: MOTE_MOTION.fall,
    count: 150,
    size: 0.018,
    speed: 0.55,
    spread: 1.05,
    depth: 2.6,
    bokeh: 0.2,
    colorA: [0.78, 0.9, 1.0],
    colorB: [0.7, 1.0, 0.86],
    gain: 0.4,
};

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * `aurora`: the curtains' emission (hem, body, tops, fringe); `gain` their brightness and `reach`
 * their height; `sky`: zenith, horizon, the airglow the aurora scatters low, Milky Way and star
 * amounts; `light`: what falls on the snow (`key` from the curtains, or from the moon with `ambient`
 * > 0 so it does not follow the breath; `fill` from the sky; `rim` behind the crests); `fog`: ice fog
 * on the lake; `dawn`: a pale band of coming day low on one side; `moon`: a crescent in the sky
 * (azimuth and elevation in screen units over the horizon, radius, how thin, where its lit limb
 * faces); `pulse`: a patch of pulsating aurora now and then; `motes`: what falls past the lens.
 */
export const MOODS = Object.freeze([
    {
        id: 'emerald-night',
        name: 'Emerald Night',
        aurora: {
            hem: [0.62, 1.0, 0.6],
            green: [0.13, 0.88, 0.44],
            violet: [0.36, 0.2, 0.9],
            magenta: [0.7, 0.14, 0.52],
            rose: [0.95, 0.3, 0.5],
        },
        gain: 1,
        reach: 1,
        sky: {
            zenith: [0.0011, 0.0022, 0.0075],
            horizon: [0.0035, 0.0085, 0.018],
            airglow: [0.008, 0.045, 0.032],
            milky: 1,
            stars: 1,
        },
        light: {
            key: [0.075, 0.172, 0.138],
            fill: [0.0045, 0.0085, 0.02],
            rim: [0.2, 0.75, 0.5],
            ambient: 0,
        },
        mist: [0.015, 0.05, 0.048],
        fog: 0.5,
        dawn: null,
        moon: null,
        pulse: true,
        motes: SNOW,
        grade: {
            shadows: [0.86, 0.97, 1.08],
            highlights: [1.0, 1.02, 0.98],
            saturation: 1.0,
            contrast: 1.07,
            vignette: 0.42,
            chroma: 0.35,
        },
        exposure: 1.0,
    },
    {
        // A great storm: the curtains reach far higher, green below and blood-red above (the rare
        // high oxygen line), over a clear, frozen night.
        id: 'crimson-storm',
        name: 'Crimson Storm',
        aurora: {
            hem: [0.7, 1.0, 0.62],
            green: [0.16, 0.86, 0.4],
            violet: [0.75, 0.42, 0.24],
            magenta: [1.0, 0.08, 0.14],
            rose: [1.0, 0.25, 0.42],
        },
        gain: 0.88,
        reach: 1.18,
        // The high red glow of a great storm, diffuse above the curtains.
        crown: [0.12, 0.007, 0.016],
        sky: {
            zenith: [0.0016, 0.0012, 0.0055],
            horizon: [0.004, 0.007, 0.014],
            airglow: [0.016, 0.04, 0.026],
            milky: 0.5,
            stars: 0.85,
        },
        light: {
            key: [0.13, 0.15, 0.13],
            fill: [0.0045, 0.0075, 0.017],
            rim: [0.45, 0.6, 0.38],
            ambient: 0,
        },
        mist: [0.03, 0.045, 0.04],
        fog: 0.3,
        dawn: null,
        moon: null,
        pulse: true,
        motes: { ...SNOW, count: 70, gain: 0.3 },
        grade: {
            shadows: [0.9, 0.95, 1.06],
            highlights: [1.03, 1.0, 0.97],
            saturation: 1.04,
            contrast: 1.08,
            vignette: 0.44,
            chroma: 0.35,
        },
        exposure: 1.0,
    },
    {
        // Snow falling under a young crescent moon: the moon lights the range, the curtains are a
        // faint veil, and ice fog smokes on the lake.
        id: 'crescent-snowfall',
        name: 'Crescent Snowfall',
        aurora: {
            hem: [0.55, 1.0, 0.68],
            green: [0.12, 0.8, 0.5],
            violet: [0.3, 0.3, 0.9],
            magenta: [0.45, 0.22, 0.7],
            rose: [0.8, 0.35, 0.6],
        },
        gain: 0.42,
        reach: 0.85,
        sky: {
            zenith: [0.0016, 0.003, 0.0095],
            horizon: [0.006, 0.0105, 0.022],
            airglow: [0.006, 0.026, 0.024],
            milky: 0.45,
            stars: 0.6,
        },
        light: {
            key: [0.075, 0.09, 0.12],
            fill: [0.007, 0.011, 0.024],
            rim: [0.25, 0.4, 0.5],
            ambient: 0.75,
        },
        mist: [0.03, 0.045, 0.06],
        fog: 0.85,
        dawn: null,
        moon: {
            x: -0.62, el: 0.86, radius: 0.052, thin: 0.55, limb: [0.62, -0.78], color: [1.0, 0.96, 0.88],
        },
        pulse: false,
        motes: [
            {
                motion: MOTE_MOTION.fall,
                shape: MOTE_SHAPE.flake,
                count: 200,
                size: 0.022,
                speed: 0.42,
                spread: 1.08,
                depth: 2.4,
                bokeh: 0.22,
                spin: 0.5,
                flutter: 0.3,
                colorA: [0.8, 0.88, 1.0],
                colorB: [0.92, 0.95, 1.0],
                gain: 0.6,
            },
            {
                ...SNOW, count: 170, speed: 0.42, gain: 0.45,
            },
        ],
        grade: {
            shadows: [0.86, 0.95, 1.1],
            highlights: [1.0, 1.0, 1.02],
            saturation: 0.92,
            contrast: 1.06,
            vignette: 0.44,
            chroma: 0.35,
        },
        exposure: 1.05,
    },
    {
        // The blue hour before an arctic dawn: a deep blue sky with a pale band of day low on the
        // right, the snow glowing blue, the last of the aurora fading green overhead, mist on the lake.
        id: 'blue-hour',
        name: 'Blue Hour',
        aurora: {
            hem: [0.6, 1.0, 0.72],
            green: [0.18, 0.85, 0.55],
            violet: [0.32, 0.42, 0.9],
            magenta: [0.42, 0.35, 0.8],
            rose: [0.75, 0.45, 0.65],
        },
        gain: 0.36,
        reach: 0.9,
        sky: {
            zenith: [0.0045, 0.0095, 0.034],
            horizon: [0.03, 0.042, 0.08],
            airglow: [0.004, 0.02, 0.018],
            milky: 0,
            stars: 0.3,
        },
        light: {
            key: [0.11, 0.13, 0.19],
            fill: [0.03, 0.045, 0.09],
            rim: [0.6, 0.45, 0.4],
            ambient: 0.55,
        },
        mist: [0.05, 0.065, 0.1],
        fog: 1,
        dawn: {
            x: 0.9, color: [0.24, 0.115, 0.06], width: 1.2, height: 0.16,
        },
        moon: null,
        pulse: false,
        motes: {
            ...SNOW, count: 60, gain: 0.25, colorB: [0.85, 0.9, 1.0],
        },
        grade: {
            shadows: [0.88, 0.95, 1.08],
            highlights: [1.03, 1.0, 0.98],
            saturation: 0.95,
            contrast: 1.04,
            vignette: 0.4,
            chroma: 0.35,
        },
        exposure: 1.0,
    },
]);

/**
 * The airs every mood passes through while a practice runs (stage/breath-airs.js): states of the
 * display and of the night under it, as multipliers on the mood's own constants, so one list
 * serves all four moods. The first is the mood as its poster shows it.
 *   body, tops    the curtains' colour: the hem and body, and the tops (multipliers)
 *   crown         how brightly the tops burn over the body
 *   reach, lift   how tall the curtains stand, and how much higher (or lower) their feet hang
 *   gain          how bright they are
 *   rays          how strongly they are striped: under 1 a quiet glowing arc, over 1 all rays
 *   diffuse       how much of the display's light the air scatters into a glow
 *   sky, stars    the night sky's colour and how many stars it shows
 *   fog           the ice fog on the lake
 *   ruffle        how stirred the lake is: how far it draws the mirrored lights out
 *   exposure, shadows, saturation   the lens (multipliers on the mood's grade)
 * Every air keeps the body green: this is the emerald world.
 */
export const AIRS = Object.freeze([
    {
        id: 'emerald',
        name: 'Emerald Curtains',
        body: [1, 1, 1],
        tops: [1, 1, 1],
        crown: 1,
        reach: 1,
        lift: 0,
        gain: 1,
        rays: 1,
        diffuse: 1,
        sky: [1, 1, 1],
        stars: 1,
        fog: 1,
        ruffle: 1,
        exposure: 1,
        shadows: [1, 1, 1],
        saturation: 1,
    },
    {
        // The display quietens to a low arc of teal light with hardly a ray in it, over a
        // lake gone to glass; the sky above it opens, full of stars.
        id: 'quiet-arc',
        name: 'Quiet Arc',
        body: [0.76, 1.0, 1.25],
        tops: [0.85, 1.0, 1.15],
        crown: 0.3,
        reach: 0.6,
        lift: -0.12,
        gain: 0.96,
        rays: 0.3,
        diffuse: 1.6,
        sky: [0.85, 0.98, 1.15],
        stars: 1.55,
        fog: 0.8,
        ruffle: 0.55,
        exposure: 1.03,
        shadows: [0.96, 1.0, 1.04],
        saturation: 0.96,
    },
    {
        // It wakes: tall rayed curtains climb the sky with rose crowns, and a breeze draws their
        // light out long on the water.
        id: 'rose-crowns',
        name: 'Rose Crowns',
        body: [1.06, 1.0, 0.86],
        tops: [1.5, 0.74, 0.92],
        crown: 1.9,
        reach: 1.3,
        lift: 0.05,
        gain: 0.9,
        rays: 1.15,
        diffuse: 0.9,
        sky: [1.08, 0.94, 1.0],
        stars: 0.85,
        fog: 0.9,
        ruffle: 1.3,
        exposure: 0.98,
        shadows: [1.03, 0.99, 1.0],
        saturation: 1.06,
    },
    {
        // Ice haze drifts in: the curtains soften into a glow that fills the low sky, the fog
        // thickens on the lake and the stars go dim.
        id: 'ice-haze',
        name: 'Ice Haze',
        body: [0.94, 1.0, 1.06],
        tops: [1.0, 1.0, 1.0],
        crown: 0.7,
        reach: 0.9,
        lift: -0.04,
        gain: 0.9,
        rays: 0.45,
        diffuse: 3.2,
        sky: [1.4, 1.5, 1.5],
        stars: 0.35,
        fog: 1.8,
        ruffle: 0.8,
        exposure: 1.0,
        shadows: [1, 1, 1],
        saturation: 0.9,
    },
    {
        // The haze clears to a deep, cold sky: the green cools toward blue and the tops stand
        // violet over it, among more stars than before.
        id: 'violet-deep',
        name: 'Violet Deep',
        body: [0.8, 0.95, 1.15],
        tops: [0.95, 0.9, 1.5],
        crown: 1.9,
        reach: 1.1,
        lift: 0.02,
        gain: 1.0,
        rays: 1.05,
        diffuse: 0.8,
        sky: [0.76, 0.82, 1.1],
        stars: 1.45,
        fog: 0.7,
        ruffle: 1.0,
        exposure: 0.98,
        shadows: [0.96, 0.98, 1.06],
        saturation: 1.05,
    },
]);

export function createAuroraWorld({ u, quality, mood }) {
    const look = MOODS.find((m) => m.id === mood?.id) ?? MOODS[0];
    const airs = createAirs(AIRS.map((air) => ({ ...air, ...look.airs?.[air.id] })), { seconds: 64 });
    const A = airs.u;
    const SKY_ZENITH = vec3(...look.sky.zenith);
    const SKY_HORIZON = vec3(...look.sky.horizon);
    const curtains = quality.detail >= 0.6 ? CURTAINS : CURTAINS.filter((c) => !c.optional);
    const rows = quality.detail >= 0.6 ? ROWS : ROWS.filter((_, index) => index % 2 === 0 || index === ROWS.length - 1);
    const mwOctaves = Math.max(2, quality.octaves - 2);

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        // Tall screens see more sky: the horizon sinks with the extra height (29% up a phone).
        const horizon = float(-0.44).sub(u.ext.y.sub(1).mul(0.6)).toVar();
        /** A painted layer under the breathing camera, zoomed about the vanishing point. */
        const view = (q, k) => q.sub(vec2(0, horizon)).div(u.zoom.sub(1).mul(k).add(1)).add(vec2(0, horizon))
            .add(u.pan.mul(k));
        const breath = u.breathSoft.toVar();
        // A held breath: the display glows in place, steadier.
        const held = u.hold.mul(breath).toVar();
        // The air's colours: the curtains' emission, and with it the light that falls on the snow.
        const HEM = vec3(...look.aurora.hem).mul(A.body).toVar();
        const GREEN = vec3(...look.aurora.green).mul(A.body).toVar();
        const VIOLET = vec3(...look.aurora.violet).mul(A.tops).toVar();
        const MAGENTA = vec3(...look.aurora.magenta).mul(A.tops).toVar();
        const ROSE = vec3(...look.aurora.rose).mul(A.tops).toVar();
        const AIRGLOW = vec3(...look.sky.airglow).mul(A.body).mul(A.diffuse).toVar();
        // Under a moon (`ambient`) the key is moonlight and keeps its own colour.
        const AURORA_LIGHT = (look.light.ambient > 0 ? vec3(...look.light.key) : vec3(...look.light.key).mul(A.body))
            .toVar();
        const SKY_LIGHT = vec3(...look.light.fill).mul(A.sky).toVar();
        const RIM = vec3(...look.light.rim).mul(A.body).toVar();
        const MIST = vec3(...look.mist).mul(A.body).toVar();
        // How brightly the sky burns: it lights the snow, the mist and the water too.
        const glow = mix(float(0.3), float(1.1), breath).mul(A.gain).mul(look.gain).toVar();
        // What lights the snow: the curtains, and under a moon (or the coming day) a light of its own.
        // That light is steadier than the curtains', but it too lifts a little with the in-breath:
        // where the display is only a faint veil, the snow is what shows the breath.
        const lit = look.light.ambient > 0
            ? glow.add(breath.mul(0.5).add(0.7).mul(look.light.ambient)).toVar() : glow;
        // This visit's own sky: the curtains hang a little differently each time.
        const visit = u.seed.sub(0.5).toVar();
        // How tall the frame is: phones see the sheets hanging overhead.
        const tall = smoothstep(1.25, 1.9, u.ext.y).toVar();

        // ── The lake: below the horizon the eye meets the sky in the water ─────────────────────
        const below = fadeOut(horizon.sub(u.px), horizon.add(u.px), p.y).toVar();
        const drop = horizon.sub(p.y).max(0.0015).toVar();
        const zw = float(LENS * EYE).div(drop).min(400).toVar();
        const xw = p.x.mul(zw).div(LENS).toVar();
        // The water is never quite a mirror. A slow swell lies across the view in long bands and
        // rolls toward the eye; ripples stir the near water. What a pixel can show of them bends
        // the mirrored picture (`wobble`); the rest, and all of the far water's, only draws the
        // mirrored lights out up and down (`smear`, screen units): long soft streaks toward the eye.
        const wobble = vec2(0).toVar();
        const smear = float(0).toVar();
        const swell = float(0).toVar();
        // The banks: the ground under this pixel, how far, how far across, and whether it is land.
        // Narrow screens pull the banks in so the trees still frame the lake.
        const bankScale = u.ext.x.div(1.78).clamp(0.55, 1.1).toVar();
        const land = float(0).toVar();
        const landEdge = float(0).toVar();
        const ground = vec4(0).toVar();
        If(below.greaterThan(0), () => {
            const groundK = float(NEAR).mul(drop).div(LENS * EYE).min(2.2);
            const gq = view(p, groundK).toVar();
            const zg = float(LENS * EYE).div(horizon.sub(gq.y).max(0.0015)).min(600).toVar();
            const xg = gq.x.mul(zg).div(LENS).toVar();
            const metre = u.px.mul(zg).div(LENS).toVar();
            landEdge.assign(inland(xg, zg, bankScale));
            land.assign(smoothstep(metre.mul(-1.5), metre.mul(1.5), landEdge).mul(below));
            ground.assign(vec4(gq, xg, zg));
            // Open water only: a bank's own pixels show no mirror.
            If(land.lessThan(0.999), () => {
                const rolling = vec2(u.time.mul(0.012), u.time.mul(0.07));
                const windA = vec2(u.time.mul(0.05), u.time.mul(-0.12));
                const windB = vec2(u.time.mul(-0.07), u.time.mul(0.16));
                const band = gnoise(vec2(xw.mul(0.06), zw.mul(0.42)).add(rolling)).sub(0.5).toVar();
                const rippleA = gnoise(vec2(xw.mul(0.5), zw.mul(1.4)).add(windA)).sub(0.5);
                const rippleB = gnoise(vec2(xw.mul(1.2).add(7.1), zw.mul(3.1)).add(windB)).sub(0.5);
                // A band a pixel can no longer tell apart bends nothing: it only blurs.
                const shownSwell = exp(zw.mul(-1 / 70));
                const shownRipple = exp(zw.mul(-1 / 22));
                swell.assign(band.mul(shownSwell));
                wobble.assign(vec2(
                    rippleA.mul(0.3).mul(shownRipple).mul(0.03),
                    band.mul(shownSwell).mul(0.045).add(rippleB.mul(shownRipple).mul(0.03)),
                ).mul(A.ruffle));
                smear.assign(mix(float(0.003), float(0.075), smoothstep(0.0, 0.75, drop)).mul(A.ruffle));
            });
        });
        const mirrored = vec2(p.x.add(wobble.x), horizon.mul(2).sub(p.y).add(wobble.y).max(horizon));
        const v = mix(p, mirrored, below).toVar();

        // ── The sky at v ─────────────────────────────────────────────────────────────────────
        const az = v.x.div(LENS).toVar();
        const el = v.y.sub(horizon).div(LENS).max(0.0004).toVar();
        // The night air itself lifts a little with the in-breath (in the blue hour it is most of the light).
        const sky = mix(SKY_HORIZON, SKY_ZENITH, smoothstep(0.0, 0.9, el)).mul(A.sky).mul(breath.mul(0.2).add(0.9))
            .toVar();
        // Before dawn: a pale band of the coming day low on one side, warm at the horizon.
        const dawnLow = vec3(0).toVar();
        if (look.dawn) {
            const side = v.x.sub(u.ext.x.mul(look.dawn.x)).div(look.dawn.width);
            dawnLow.assign(vec3(...look.dawn.color).mul(exp(side.mul(side).negate())));
            sky.addAssign(dawnLow.mul(exp(el.div(look.dawn.height).negate())));
            sky.addAssign(dawnLow.mul(vec3(0.35, 0.5, 0.75)).mul(exp(el.div(look.dawn.height * 3).negate())).mul(0.6));
        }
        // Light the aurora scatters into the low air.
        sky.addAssign(AIRGLOW.mul(exp(el.mul(-6))).mul(glow));
        // A bright display lights the whole lower sky a little (scattered light, diffuse aurora).
        sky.addAssign(AIRGLOW.mul(exp(el.mul(-3.2))).mul(breath.mul(breath)).mul(0.16));

        // ── Two snow ranges: where they stand, before anything is painted behind them ──────────
        // Tall frames stand the ranges a little higher, so they still hold the lake's far shore.
        const peaks = mix(float(1), float(1.35), tall).toVar();
        // In the water a range is drawn out a little too: its crest goes soft and its crags smooth.
        const terrain = vec4(horizon, peaks, lit, u.px.add(smear.mul(0.35))).toVar();
        const ranges = RANGES.map((range) => {
            const q = view(v, range.k).toVar();
            const shape = vec4(range.base, range.height, range.freq, range.seed);
            const depth = float(-1).toVar();
            If(v.y.lessThan(horizon.add(range.base + 0.04).add(peaks.mul(range.height))), () => {
                depth.assign(crestDepth(q, shape, terrain));
            });
            const inside = smoothstep(terrain.w.mul(-1.5), terrain.w.mul(1.5), depth).toVar();
            return {
                range, q, shape, depth, inside,
            };
        });
        // What stands in front of the sky here: a range's face, or a bank's snow.
        const hidden = ranges.reduce((most, { inside }) => max(most, inside), land).toVar();

        // ── The curtains, the stars and the moon: only where the sky shows ──────────────────────
        const aurora = vec3(0).toVar();
        If(hidden.lessThan(0.999), () => {
            const flow = vec4(
                u.breathInt.mul(0.62).add(u.time.mul(0.04)),
                u.time.mul(0.022),
                u.time.mul(0.36),
                smoothstep(0.8, 1.0, u.breath),
            ).toVar();
            // The hem climbs and the curtains grow taller and brighter with the breath. On the long
            // out-breath they go in order: the crowns fade first, then the body sinks, and the hem
            // and its light on the water are the last to settle.
            const height = mix(float(0.42), float(1.0), breath).mul(A.reach).mul(look.reach);
            const state = vec4(breath.mul(0.24).sub(0.06).add(A.lift), height, glow, u.px.div(LENS))
                .toVar();
            const crown = mix(float(0.18), float(1), breath.mul(breath)).mul(A.crown).toVar();
            // The mirror's smear, as altitude per unit distance along a sheet.
            const drawn = smear.div(LENS).toVar();
            const ray = vec2(az, el).toVar();
            const hang = (c) => curtain(
                ray,
                vec4(c.z, c.arch, c.base, visit.mul(2.9).add(c.seed)),
                vec4(...c.fold),
                flow,
                state,
                vec4(c.rays, c.tall, c.overhead ? tall.mul(c.gain) : c.gain, c.solid),
                vec4(c.lean, drawn, A.rays, crown),
                HEM,
                GREEN,
                VIOLET,
                MAGENTA,
                ROSE,
            );
            curtains.filter((c) => !c.overhead).forEach((c) => aurora.addAssign(hang(c)));
            // Sheets overhead only enter tall frames: a landscape frame never pays for them.
            If(tall.greaterThan(0.001), () => {
                curtains.filter((c) => c.overhead).forEach((c) => aurora.addAssign(hang(c)));
            });
            if (look.pulse) {
                // Now and then a patch of diffuse aurora pulses below the curtains: it swells and fades
                // three times over about eleven seconds (every beat ramps over more than a second), and
                // is gone. The lake mirrors it.
                const ev = eventWindow(u.time, float(43), float(11), float(0.8), u.seed.mul(61.7).add(4.2)).toVar();
                const strength = ev.x.mul(u.life).toVar();
                If(strength.greaterThan(0.001), () => {
                    const centre = vec2(
                        hash21(vec2(ev.z, 3.7)).sub(0.5).mul(u.ext.x.min(1.5)),
                        horizon.add(hash21(vec2(ev.z, 8.3)).mul(0.3).add(0.5)),
                    );
                    const d = v.sub(centre).div(vec2(0.5, 0.22));
                    const blob = exp(dot(d, d).negate());
                    const lumpQ = v.mul(vec2(3.2, 5.2)).add(vec2(ev.z.mul(37), u.time.mul(0.05)));
                    const lumps = smoothstep(0.42, 0.78, gnoise(lumpQ));
                    const beat = sin(ev.y.mul(Math.PI * 3)).toVar();
                    const swelling = beat.mul(beat).mul(0.8).add(0.2);
                    aurora.addAssign(mix(GREEN, HEM, 0.3).mul(blob.mul(lumps).mul(swelling).mul(strength)
                        .mul(0.6)));
                });
            }
            const shine = dot(aurora, LUMA).toVar();
            if (look.crown) {
                // A great storm's red: a diffuse glow high overhead, above the curtains, in slow drifting patches.
                // (Its weight smoothstep(0.3, 0.85, el) is exactly 0 lower down: drawn only above.)
                If(el.greaterThan(0.3), () => {
                    const patchQ = vec2(az.mul(1.3), el.mul(2.2)).add(vec2(u.time.mul(0.01), visit.mul(7)));
                    const patches = gnoise(patchQ).mul(1.2).sub(0.1)
                        .max(0);
                    sky.addAssign(vec3(...look.crown).mul(A.tops).mul(smoothstep(0.3, 0.85, el)).mul(patches)
                        .mul(glow)
                        .mul(crown.min(1.5)));
                });
            }
            // The Milky Way: a faint band of unresolved stars with dark dust lanes.
            // It rises from the lower left through the darker middle of the sky.
            const band = vec2(0.55, 0.835);
            const rel = v.sub(vec2(-0.45, horizon.add(0.75)));
            const along = dot(rel, band);
            const across = dot(rel, vec2(-0.835, 0.55));
            const core = exp(across.mul(across).mul(-7)).toVar();
            const milky = vec3(0).toVar();
            If(core.greaterThan(look.sky.milky > 0 ? 0.004 : 2), () => {
                const clouds = fbm(vec2(along.mul(2.4), across.mul(5)).add(3.3), mwOctaves);
                const lanes = fbm(vec2(along.mul(4.6), across.mul(10)).add(9.1), mwOctaves);
                const dust = smoothstep(0.5, 0.72, lanes).mul(exp(across.mul(across).mul(-40)));
                milky.assign(MILKY.mul(core.mul(clouds.mul(1.3).sub(0.1).max(0))).mul(float(1).sub(dust.mul(0.75))));
            });
            // Stars: thicker in the band, fainter behind the bright curtains and in the air near the
            // horizon. Ruffled water mirrors none: a point of light is drawn out to nothing.
            const stars = auroraStars(v, u, core.mul(0.9).add(0.75).mul(A.stars).mul(look.sky.stars), held);
            // The curtains are translucent: the stars dim behind them but stay faintly visible.
            const clear = float(1).div(shine.mul(1.3).add(1)).mul(smoothstep(0.01, 0.12, el))
                .mul(fadeOut(0.004, 0.03, smear));
            sky.addAssign(milky.mul(look.sky.milky).mul(A.stars.min(1.2)).add(stars).mul(clear));
            if (look.moon) {
                // A young moon: a crescent lit from below the horizon, the rest of the disc in faint
                // earthshine, a soft glow in the cold air round it. The lake mirrors it.
                const m = look.moon;
                const centre = vec2(m.x, horizon.add(m.el));
                const mq = v.sub(centre).div(m.radius).toVar();
                const r = mq.length().toVar();
                const out = r.sub(1).max(0).mul(m.radius).toVar();
                const out2 = out.mul(out).toVar();
                const aureole = float(0.05).div(out2.div(0.0016).add(1)).add(float(0.012).div(out2.div(0.06).add(1)));
                sky.addAssign(vec3(...m.color).mul(aureole).mul(vec3(0.75, 0.85, 1.0)));
                // From 1.2 pixels past the rim the disc's weight is exactly 0: draw the face only on the disc.
                If(r.lessThan(u.px.mul(2 / m.radius).add(1)), () => {
                    const disc = softStep(0, float(1).sub(r).mul(m.radius), u, 1.2);
                    const toLimb = dot(mq, vec2(m.limb[0], m.limb[1]));
                    const side = dot(mq, vec2(-m.limb[1], m.limb[0]));
                    const terminator = sqrt(float(1).sub(side.mul(side)).max(0)).mul(m.thin);
                    const crescent = smoothstep(terminator.sub(0.07), terminator.add(0.07), toLimb);
                    const mottle = gnoise(mq.mul(2.6).add(7.7)).mul(0.3).add(0.82);
                    const face = vec3(...m.color).mul(crescent.mul(1.1).add(0.035)).mul(mottle);
                    sky.assign(mix(sky, face, disc));
                });
            }
            sky.addAssign(aurora);
            // Now and then a meteor; the lake mirrors it.
            sky.addAssign(shootingStar(v, u, {
                period: 23,
                duration: 1.3,
                chance: 0.6,
                salt: 2.1,
                area: [u.ext.x.mul(-0.85), horizon.add(0.55), u.ext.x.mul(0.85), horizon.add(1.15)],
                travel: 0.62,
                length: 0.34,
                color: [0.85, 0.95, 1.0],
                gain: 1.3,
            }).mul(smoothstep(0.02, 0.1, el)));
        });
        // What the far air looks like: the ranges and the far shore dissolve into it.
        const haze = SKY_HORIZON.mul(A.sky).mul(1.25).add(AIRGLOW.mul(glow).mul(0.35)).add(aurora.mul(0.02))
            .add(dawnLow.mul(0.25))
            .toVar();
        const col = sky.toVar();

        // ── The ranges' faces ────────────────────────────────────────────────────────────────
        ranges.forEach(({
            range, q, shape, depth, inside,
        }) => If(inside.greaterThan(0), () => {
            const face = snowFace(
                q,
                depth,
                shape,
                vec4(range.crag, range.bump, range.rim, 0.035 + range.k * 0.3),
                terrain,
                AURORA_LIGHT,
                SKY_LIGHT,
                RIM,
            );
            // Air between: the far range sinks into the haze, and so does every foot.
            const foot = exp(q.y.sub(horizon).max(0).mul(-34)).toVar();
            col.assign(mix(col, mix(face, haze, foot.mul(0.3).add(range.haze)), inside));
            // Mist pooled at the foot of the range.
            const mist = gnoise(vec2(q.x.mul(3), u.time.mul(0.02).add(range.seed))).mul(0.6).add(0.4);
            col.addAssign(MIST.mul(foot).mul(mist).mul(lit).mul(0.3)
                .mul(inside));
        }));

        // ── The far shore: a dark band of forest along the water, a thin snow line ──────────
        const fq = view(v, 0.2).toVar();
        const spikes = (scale, offset, lift) => {
            const cx = fq.x.mul(scale).add(offset).toVar();
            const tip = float(1).sub(fract(cx).sub(0.5).abs().mul(2));
            return tip.mul(tip).mul(hash11(floor(cx)).mul(0.7).add(0.3)).mul(lift);
        };
        const treeline = horizon.add(0.006).add(noise1(fq.x.mul(4).add(2.1)).x.mul(0.014))
            .add(max(max(spikes(95, 0, 0.013), spikes(61, 0.37, 0.019)), spikes(140, 0.71, 0.009)));
        const farShore = softStep(0, treeline.sub(fq.y), u);
        col.assign(mix(col, mix(FAR_FOREST, haze, 0.18), farShore));
        const lip = fq.y.sub(horizon).div(u.px.mul(1.6));
        col.addAssign(AURORA_LIGHT.mul(exp(lip.mul(lip).negate())).mul(lit).mul(0.05));

        // ── The water: a darker, cooler mirror with Fresnel ─────────────────────────────────
        const lookDown = drop.div(LENS);
        const slant = sqrt(p.x.div(LENS).mul(p.x.div(LENS)).add(lookDown.mul(lookDown)).add(1));
        const reflect = fresnel(lookDown.div(slant), 0.02).mul(0.85).add(0.08).toVar();
        // The swell's flanks: the one turned to the eye mirrors a darker, lower sky, the one turned
        // away a brighter, higher one. Faint bands of it lie across the whole lake, so the water
        // is there even where it mirrors nothing but the dark.
        const flank = swell.mul(A.ruffle).mul(0.9).add(1);
        const water = col.mul(WATER_TINT).mul(reflect).mul(flank).add(WATER_DEEP)
            .add(AIRGLOW.mul(glow).mul(swell.max(0)).mul(reflect).mul(0.25));
        col.assign(mix(col, water, below));

        // ── Ice fog smoking on the lake ─────────────────────────────────────────────────────
        // A low layer of frost smoke on the water: thickest toward the far shore (the eye looks
        // through more of it), broken into drifting banks over the near water, rising a little in
        // front of the far shore. It swells on the out-breath and thins as the lungs fill.
        if (look.fog > 0) {
            const dy = p.y.sub(horizon).toVar();
            If(dy.greaterThan(-0.45).and(dy.lessThan(0.16)), () => {
                // Foreshortening: banks on the far water are thin slivers, near ones broad.
                const depth = dy.negate().max(0).add(0.04).toVar();
                const fogQ = vec2(p.x.div(depth).mul(0.3), float(0.5).div(depth))
                    .add(vec2(u.time.mul(0.02).add(u.seed.mul(13.1)), u.time.mul(-0.006)));
                // (Along the far shore the banks close into one even layer: seen edge-on their gaps
                // would stand as a row of dark dashes on the waterline.)
                const banks = mix(smoothstep(0.3, 0.75, fbm(fogQ, 3)), float(0.62), exp(depth.sub(0.04).mul(-16)))
                    .toVar();
                const under = dy.min(0).toVar();
                const lay = float(1).div(under.mul(under).div(0.014).add(1));
                const rise = exp(dy.max(0).div(banks.mul(0.035).add(0.012)).negate());
                const breathe = float(1.15).sub(breath.mul(0.3));
                const density = lay.mul(rise).mul(banks.mul(0.8).add(0.2)).mul(breathe)
                    .mul(A.fog)
                    .mul(look.fog * 0.9)
                    .min(0.85);
                const fogTint = haze.mul(2.2).add(MIST.mul(lit).mul(0.7));
                col.assign(mix(col, fogTint, density));
            });
        }

        // ── Snowy banks with spruce on both sides ───────────────────────────────────────────
        If(land.greaterThan(0), () => {
            const gq = ground.xy;
            const xg = ground.z;
            const zg = ground.w;
            // Wind-packed drifts and sastrugi, bump-lit by the aurora ahead; the bank's low front
            // face stands in shadow under a snow lip.
            const drift = noise2(vec2(xg.mul(0.3), zg.mul(0.5))).toVar();
            const sastrugi = noise2(vec2(xg.mul(1.6), zg.mul(3.2)).add(4.4)).toVar();
            const groundNormal = vec3(
                drift.y.mul(0.3 * 0.7).add(sastrugi.y.mul(1.6 * 0.12)).negate(),
                1,
                drift.z.mul(0.5 * 0.7).add(sastrugi.z.mul(3.2 * 0.12)).negate(),
            ).normalize();
            const groundLit = dot(groundNormal, GROUND_LIGHT).max(0);
            const lipWidth = zg.mul(0.02).add(0.25).toVar();
            const bankFace = fadeOut(0.25, 0.7, landEdge.div(lipWidth));
            // Deeper in, the snow lies in the forest's shade.
            const forestShade = smoothstep(1.0, 7.0, landEdge).mul(0.5).add(bankFace.mul(0.75)).min(0.85)
                .toVar();
            // The open snow by the water takes the curtains' own colour: emerald light over snow.
            const snowGround = AURORA_LIGHT.mul(lit).mul(groundLit).mul(0.44).add(SKY_LIGHT.mul(2.0))
                .mul(drift.x.mul(0.3).add(0.75))
                .mul(float(1).sub(forestShade));
            col.assign(mix(col, snowGround, land));
            // Frost: here and there an ice crystal on the open snow catches the light and
            // twinkles slowly (cells of about three pixels, fixed to the ground as the lens moves).
            const frostQ = gq.div(u.px.mul(3)).toVar();
            const crystal = hash21(floor(frostQ).add(17.7)).toVar();
            const spot = fract(frostQ).sub(0.5);
            const rate = fract(crystal.mul(7)).mul(0.8).add(0.5);
            const twinkle = sin(u.time.mul(rate).add(crystal.mul(90))).mul(0.5).add(0.5);
            const frost = smoothstep(0.968, 0.99, crystal).mul(exp(dot(spot, spot).mul(-14)))
                .mul(twinkle.mul(twinkle).mul(twinkle));
            col.addAssign(vec3(0.75, 0.92, 1.0).mul(frost).mul(lit.mul(0.6).add(0.25)).mul(land)
                .mul(float(1).sub(forestShade)));
            const lipBank = landEdge.div(lipWidth).sub(0.85).mul(3);
            col.addAssign(AURORA_LIGHT.mul(exp(lipBank.mul(lipBank).negate())).mul(lit).mul(land).mul(0.06));
        });
        const open = float(1).sub(land).mul(below).toVar();

        // The bank forest, far rows first; each row only where the frame's sides can hold its trees
        // (or their reflections): beyond the nearer of its shores, less the deepest cove and a crown.
        const scene = vec4(horizon, bankScale, u.px, wobble.x.mul(below)).toVar();
        rows.forEach((row) => {
            const q = view(p, Math.min(NEAR / row.z, 2.2)).toVar();
            const z = float(row.z);
            const shoreline = bankReach(z, BANKS.left, bankScale).min(bankReach(z, BANKS.right, bankScale))
                .sub(row.z * 0.11 + 0.75 + 1.8).max(0)
                .mul(LENS / row.z);
            // A spruce stands under 16.8 m, its foot within 12% of the row's depth: farther above or below
            // the horizon than this no tree of the row (nor its reflection) reaches, and its mask is exactly 0.
            const rowBand = q.y.lessThan(horizon.add(29 / row.z)).and(q.y.greaterThan(horizon.sub(34 / row.z)));
            If(q.x.abs().greaterThan(shoreline).and(rowBand), () => {
                const tree = grove(q, vec4(row.z, row.cell, row.seed, 0), scene).toVar();
                // Needles are nearly black; the snow on the boughs is what shows the light, and it is
                // what gives a tree its tiers and its lit flank. Far rows stand in the air.
                const haziness = (1 - Math.exp(-row.z / 70)) * 0.4;
                const falling = AURORA_LIGHT.mul(lit).mul(tree.w).add(SKY_LIGHT.mul(0.6));
                const needles = SPRUCE.add(falling.mul(NEEDLE_ALBEDO));
                const shade = mix(mix(needles, falling.mul(BOUGH_SNOW), tree.y), haze, haziness).toVar();
                col.assign(mix(col, shade, tree.x.mul(tree.z)));
                col.assign(mix(col, shade.mul(reflect).add(WATER_DEEP), tree.x.mul(float(1).sub(tree.z)).mul(open)));
            });
        });
        return col;
    })();

    // The lens turns with the air: multipliers on the mood's own grade, written into arrays kept here.
    const lensLook = {
        exposure: look.exposure, saturation: look.grade.saturation, shadows: [...look.grade.shadows],
    };
    return {
        backdrop,
        motes: look.motes,
        bloom: {
            strength: 0.4, radius: 0.7, threshold: 0.55, breath: 0.6,
        },
        grade: look.grade,
        camera: { dolly: 0.04, drift: [0.035, 0.012], period: 70 },
        exposure: look.exposure,
        update(frame) {
            airs.update(frame.air, frame.seed);
            const { now } = airs;
            lensLook.exposure = look.exposure * now.exposure;
            lensLook.saturation = look.grade.saturation * now.saturation;
            for (let i = 0; i < 3; i++) lensLook.shadows[i] = look.grade.shadows[i] * now.shadows[i];
            frame.tune(lensLook);
        },
    };
}
