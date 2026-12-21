/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Ancient Forest — a cathedral of old trunks at dawn, the sun breaking through a clearing.
 * Inhale: light pours between the trunks, the pools of sun on the moss swell and the mist glows.
 * Hold: the leaves hang still. Exhale: the light sinks down the trunks and the forest settles.
 *
 * Painted in perspective: rows of trunks stand on one ground plane, each row a step deeper into
 * the mist (aerial perspective dissolves the far trunks into the haze). The near trunks are old
 * wood: furrowed bark lit across its relief, moss climbing from the roots, buttresses that flare
 * differently on each side and a round foot that sits on the ground. The floor is hummocks of moss
 * and litter under the trunks' own shadows, which fan toward the eye from the sun, with pools of
 * light in the lanes between them; ferns grow in banks between the rows and frame the foreground.
 * The canopy is three depths of foliage: far masses in the haze, then boughs whose leaves thin out
 * into single blades the sun shines through (and where the post pipeline's light shafts are born).
 * Painted rays underneath keep the light alive on the lightest tier.
 *
 * The forest turns through its airs while you breathe (stage/breath-airs.js): the sun climbs and
 * crosses the clearing, the light warms toward gold, mist rises between the rows, a green shade
 * settles, and it comes round to first light again.
 */
import {
    Fn, If, Loop, abs, asin, atan, cos, exp, float, mix, sin, smoothstep, sqrt, step, vec2, vec3,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, gnoise, hash21, hash22, hash33, layer, softStep, turn,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import { MOTE_MOTION, MOTE_SHAPE } from '../stage/breath-motes.js';
import {
    birdSilhouette, cube, fernRosette, leafGrid,
} from './forest-flora.js';

/** Light streams from the canopy band: this far below the screen's top and up. */
const RAY_REGION = 0.5;
/**
 * Far to near: depth, cell width (world units), trunk half-width (fraction of a cell), seed.
 * `clear` keeps a row out of the clearing, `edges` keeps it to the frame's sides, `bark` is how
 * many furrows cross a trunk's face.
 */
const ROWS = [
    {
        d: 9.5, cell: 0.38, width: 0.13, seed: 1.7,
    },
    {
        d: 5.8, cell: 0.5, width: 0.15, seed: 5.3,
    },
    {
        d: 3.6, cell: 0.68, width: 0.17, seed: 9.1, clear: 0.12, bark: 3.4,
    },
    {
        d: 2.25, cell: 0.92, width: 0.19, seed: 13.9, clear: 0.22, bark: 5.5,
    },
    {
        d: 1.4, cell: 1.3, width: 0.21, seed: 21.4, edges: true, bark: 9,
    },
];
/**
 * Banks of ferns, far to near: depth, the tallest fern (world units), cell width, seed, the share
 * of cells that hold one, `clear` (the sun's lane stays open), `lit` (how much sun comes through
 * the fronds), `blur` (edge width in pixels: the nearest are out of focus).
 */
const FERNS = [
    {
        d: 4.7, size: 0.44, cell: 1.0, seed: 3.3, chance: 0.62, lit: 0.8, blur: 1.2,
    },
    {
        d: 2.9, size: 0.46, cell: 1.08, seed: 8.6, chance: 0.6, lit: 1, blur: 1.2,
    },
    {
        d: 1.8, size: 0.44, cell: 1.05, seed: 15.2, chance: 0.62, clear: 0.16, lit: 1, blur: 1.3,
    },
    {
        d: 1.12, size: 0.42, cell: 1.0, seed: 27.7, chance: 0.7, clear: 0.3, lit: 0.8, blur: 2.5,
    },
    {
        d: 0.8, size: 0.44, cell: 1.05, seed: 33.1, chance: 0.75, clear: 0.46, lit: 0.5, blur: 6,
    },
    {
        d: 0.63, size: 0.5, cell: 1.25, seed: 47.9, chance: 0.9, clear: 0.6, lit: 0.22, blur: 16,
    },
];
/**
 * The canopy, far to near: parallax depth, seed, how far below the screen's top its vault hangs
 * over the clearing, and leaves per unit (0: a far mass in the haze, no single leaves).
 */
const CANOPY = [
    {
        k: 0.34, seed: 5.9, hang: 0.52, leaves: 0,
    },
    {
        k: 0.6, seed: 0.4, hang: 0.4, leaves: 26, blur: 1.3,
    },
    {
        k: 1.1, seed: 3.7, hang: 0.3, leaves: 15, blur: 2.2,
    },
];
/**
 * The fallen trunk: the depth it is painted at, its far and its near (broken) end as [hero x in
 * that layer, depth], and its radius in world units.
 */
const LOG = {
    d: 2.75, far: [-1.3, 4.6], near: [-0.15, 2.15], radius: 0.19,
};
/** Dust in the shafts, two depths: parallax, specks per unit, seed, sideways drift. */
const DUST = [[1.3, 21, 3.1, 0.004], [0.8, 33, 7.7, -0.003]];
/** A buttress widens a trunk's foot by this share of its girth, at least and at most. */
const FLARE_MIN = 0.3;
const FLARE_MAX = 0.95;
/** Leaves in a gust's flurry. */
const FLURRY = 18;
/** The hero plane (k = 1) sits at this depth: nearer rows slide past farther ones. */
const HERO_DEPTH = 2.6;

/**
 * The airs every mood turns through, as changes to the mood's own light (the first changes
 * nothing): `sun` moves it (hero units), `light` is its strength, `warm` tints it, `air` tints the
 * mist, `fog` thickens it, `lift` raises the banks between the rows, `dapple` is how much sun
 * reaches the floor, `fill` the shade's own light. `exposure`, `bloom`, `shafts` and `saturation`
 * turn the lens. Neighbours stay near each other in hue, so no melt passes through grey.
 */
const AIRS = [
    {
        id: 'first-light',
        sun: [0, 0],
        light: 1,
        warm: [1, 1, 1],
        air: [1, 1, 1],
        fog: 1,
        lift: 0,
        dapple: 1,
        fill: 1,
        exposure: 1,
        bloom: 1,
        shafts: 1,
        saturation: 1,
    },
    {
        // The sun has climbed clear of the leaves: harder, whiter light, the mist burning off.
        id: 'high-sun',
        sun: [0.16, 0.07],
        light: 1.22,
        warm: [1.0, 1.0, 0.95],
        air: [1.0, 1.02, 0.98],
        fog: 0.72,
        lift: -0.2,
        dapple: 1.45,
        fill: 1.15,
        exposure: 1.03,
        bloom: 1.05,
        shafts: 1.2,
        saturation: 1.05,
    },
    {
        // It leans over and turns gold: long warm light from the other side of the clearing.
        id: 'gold',
        sun: [0.36, -0.09],
        light: 1.1,
        warm: [1.1, 0.83, 0.56],
        air: [1.16, 0.96, 0.76],
        fog: 0.95,
        lift: 0.1,
        dapple: 1.15,
        fill: 0.95,
        exposure: 1.0,
        bloom: 1.12,
        shafts: 1.15,
        saturation: 1.06,
    },
    {
        // Mist rises between the rows and the light goes soft in it.
        id: 'rising-mist',
        sun: [0.12, -0.03],
        light: 0.86,
        warm: [1.0, 0.98, 0.92],
        air: [0.96, 1.04, 1.08],
        fog: 1.6,
        lift: 1,
        dapple: 0.55,
        fill: 1.2,
        exposure: 1.04,
        bloom: 1.2,
        shafts: 1.3,
        saturation: 0.94,
    },
    {
        // A veil passes over: the forest's own green shade, even and quiet.
        id: 'green-shade',
        sun: [-0.04, 0.02],
        light: 0.6,
        warm: [0.94, 1.03, 0.96],
        air: [0.92, 1.06, 0.98],
        fog: 1.15,
        lift: 0.4,
        dapple: 0.3,
        fill: 1.35,
        exposure: 1.08,
        bloom: 0.9,
        shafts: 0.7,
        saturation: 1.0,
    },
];

/** In the amber moods the mist and the shade keep the mood's warmth (a cool tint would grey them). */
const WARM_AIRS = {
    'rising-mist': { warm: [1.0, 0.97, 0.9], air: [1.04, 1.0, 0.94] },
    'green-shade': { warm: [0.98, 1.0, 0.92], air: [0.98, 1.02, 0.92] },
};

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * `sun`: x in hero units and how far below the screen's top (or, with `lowSun`, how far above
 * the horizon). Colours are linear RGB: `gold` the backlight on rims and dapples, `mist` the air,
 * `shade` the deep shadow, `moss`, `litter` (the floor's fallen leaves), `leafDark`, `leafLit`
 * and `leafGlint` the canopy, `cool` the tint distance takes, `bark` the wood (as a share of the
 * light that falls on it). `fog` thickens the air between the rows, `banks` the mist drifting
 * between them, `russet` how much leaf litter covers the floor (`cover` spreads it from the rises
 * into the hollows), `pathTint` the light along the path, `dapple` the pools of sun on the floor,
 * `wet` rain on the bark and puddles on the path, `light` the sun's strength. `pass`: what a
 * cloud crossing the sun does to the light (below 1 it dims; above 1 the sun breaks through a
 * grey sky). `leaves`: the falling-leaf motes, `dust` the motes hanging in the light. `airs`:
 * fields of an air this mood states for itself, by the air's id.
 */
export const MOODS = Object.freeze([
    {
        id: 'dawn-canopy',
        name: 'Dawn Canopy',
        sun: [-0.1, 0.44],
        lowSun: false,
        gold: [1.0, 0.72, 0.36],
        sunlight: [1.0, 0.92, 0.7],
        mist: [0.18, 0.31, 0.3],
        shade: [0.005, 0.014, 0.016],
        moss: [0.045, 0.085, 0.022],
        litter: [0.09, 0.05, 0.018],
        leafDark: [0.004, 0.01, 0.006],
        leafLit: [0.3, 0.42, 0.06],
        leafGlint: [0.8, 0.75, 0.3],
        fern: [0.004, 0.012, 0.006],
        cool: [0.78, 0.94, 1.3],
        bark: [0.3, 0.2, 0.14],
        fog: 1,
        banks: 0.6,
        russet: 0.7,
        cover: 0,
        pathTint: [0.025, 0.04, 0.016],
        dapple: 1,
        wet: 0,
        light: 1,
        pass: 0.6,
        leaves: {
            shape: MOTE_SHAPE.leaf, count: 22, colorA: [0.03, 0.05, 0.012], colorB: [0.34, 0.32, 0.06], size: 0.034,
        },
        shafts: { strength: 1.15, tint: [1.0, 0.86, 0.62] },
        dust: { colorA: [1.0, 0.88, 0.58], colorB: [0.86, 1.0, 0.7], gain: 0.5 },
        bloom: {
            strength: 0.3, radius: 0.75, threshold: 0.75, breath: 0.4,
        },
        grade: {
            shadows: [0.86, 0.98, 1.04],
            highlights: [1.06, 1.0, 0.86],
            saturation: 1.08,
            contrast: 1.06,
            vignette: 0.45,
        },
        exposure: 1.0,
    },
    {
        // The canopy turned amber and russet; maple leaves tumble down through the light.
        id: 'autumn-gold',
        name: 'Autumn Gold',
        sun: [0.12, 0.5],
        lowSun: false,
        gold: [1.0, 0.6, 0.24],
        sunlight: [1.0, 0.84, 0.58],
        mist: [0.27, 0.23, 0.17],
        shade: [0.016, 0.011, 0.008],
        moss: [0.07, 0.065, 0.02],
        litter: [0.15, 0.06, 0.016],
        leafDark: [0.016, 0.006, 0.002],
        leafLit: [0.62, 0.26, 0.03],
        leafGlint: [1.0, 0.66, 0.22],
        fern: [0.014, 0.007, 0.003],
        cool: [0.86, 0.9, 1.12],
        bark: [0.3, 0.19, 0.12],
        fog: 1.1,
        banks: 0.8,
        russet: 1.0,
        cover: 0.28,
        pathTint: [0.05, 0.03, 0.01],
        wet: 0,
        light: 1.05,
        pass: 0.6,
        airs: WARM_AIRS,
        leaves: {
            shape: MOTE_SHAPE.maple, count: 60, colorA: [0.2, 0.045, 0.01], colorB: [0.44, 0.18, 0.025], size: 0.04,
        },
        shafts: { strength: 1.2, tint: [1.0, 0.8, 0.52] },
        dust: { colorA: [1.0, 0.8, 0.5], colorB: [1.0, 0.92, 0.66], gain: 0.42 },
        bloom: {
            strength: 0.32, radius: 0.75, threshold: 0.72, breath: 0.4,
        },
        grade: {
            shadows: [0.92, 0.94, 1.0], highlights: [1.08, 0.98, 0.84], saturation: 1.1, contrast: 1.07, vignette: 0.45,
        },
        exposure: 1.0,
    },
    {
        // A cool morning after rain: heavy blue mist, wet bark that shines, puddles on the path,
        // and now and then the sun breaks through the grey for a while.
        id: 'after-rain',
        name: 'After the Rain',
        sun: [-0.25, 0.4],
        lowSun: false,
        gold: [0.62, 0.72, 0.8],
        sunlight: [0.78, 0.88, 0.96],
        mist: [0.24, 0.33, 0.4],
        shade: [0.012, 0.02, 0.028],
        moss: [0.035, 0.08, 0.04],
        litter: [0.05, 0.045, 0.03],
        leafDark: [0.004, 0.012, 0.011],
        leafLit: [0.14, 0.3, 0.14],
        leafGlint: [0.55, 0.7, 0.62],
        fern: [0.005, 0.014, 0.012],
        cool: [0.86, 0.96, 1.18],
        bark: [0.2, 0.17, 0.15],
        fog: 1.75,
        banks: 1.2,
        russet: 0.35,
        dapple: 0.3,
        wet: 1,
        light: 0.62,
        pass: 1.7,
        leaves: {
            shape: MOTE_SHAPE.leaf, count: 12, colorA: [0.01, 0.02, 0.015], colorB: [0.05, 0.08, 0.045], size: 0.03,
        },
        shafts: { strength: 0.75, tint: [0.82, 0.92, 1.0] },
        dust: {
            colorA: [0.75, 0.88, 1.0], colorB: [0.9, 1.0, 1.0], gain: 0.3, bokeh: 0,
        },
        bloom: {
            strength: 0.3, radius: 0.8, threshold: 0.7, breath: 0.35,
        },
        grade: {
            shadows: [0.88, 0.98, 1.08], highlights: [1.0, 1.0, 0.98], saturation: 0.94, contrast: 1.04, vignette: 0.42,
        },
        exposure: 1.06,
    },
    {
        // Late afternoon: a low sun between the trunks, long amber light streaming level through
        // the forest and every trunk edged in fire.
        id: 'amber-evening',
        name: 'Amber Evening',
        sun: [0.3, 0.3],
        lowSun: true,
        gold: [1.0, 0.5, 0.16],
        sunlight: [1.0, 0.74, 0.44],
        mist: [0.3, 0.2, 0.13],
        shade: [0.014, 0.009, 0.009],
        moss: [0.05, 0.06, 0.02],
        litter: [0.11, 0.05, 0.016],
        leafDark: [0.008, 0.005, 0.006],
        leafLit: [0.36, 0.24, 0.04],
        leafGlint: [1.0, 0.6, 0.22],
        fern: [0.006, 0.006, 0.006],
        cool: [0.92, 0.88, 1.06],
        bark: [0.3, 0.18, 0.12],
        fog: 1.15,
        banks: 1.1,
        russet: 0.8,
        cover: 0.12,
        pathTint: [0.045, 0.03, 0.012],
        wet: 0,
        light: 1.05,
        pass: 0.62,
        airs: WARM_AIRS,
        leaves: {
            shape: MOTE_SHAPE.leaf, count: 26, colorA: [0.05, 0.025, 0.012], colorB: [0.5, 0.26, 0.05], size: 0.034,
        },
        shafts: { strength: 1.3, tint: [1.0, 0.74, 0.46] },
        dust: { colorA: [1.0, 0.76, 0.46], colorB: [1.0, 0.9, 0.62], gain: 0.55 },
        bloom: {
            strength: 0.34, radius: 0.75, threshold: 0.72, breath: 0.4,
        },
        grade: {
            shadows: [0.92, 0.92, 1.04],
            highlights: [1.08, 0.97, 0.84],
            saturation: 1.1,
            contrast: 1.08,
            vignette: 0.48,
        },
        exposure: 1.08,
    },
]);

/** x⁷ by products (never pow of a value that may be a hair negative). */
const pow7 = (x) => {
    const x2 = x.mul(x).toVar();
    return x2.mul(x2).mul(x2).mul(x);
};

export function createForestWorld({ u, quality, mood = MOODS[0] }) {
    const { octaves, detail } = quality;
    const fine = detail >= 0.6;
    const rows = detail >= 0.5 ? ROWS : ROWS.filter((_, index) => index !== 1);
    const ferns = fine ? FERNS : FERNS.filter((_, index) => index !== 0);
    const m = { ...MOODS[0], ...mood };
    const SUN = m.sun;
    // A mood may restate a field of an air (a warm mood's mist rises warm, not blue).
    const airs = createAirs(AIRS.map((air) => ({ ...air, ...m.airs?.[air.id] })), { seconds: 64 });
    const A = airs.u;
    const SHADE = vec3(...m.shade);
    const MOSS = vec3(...m.moss);
    const BARK = vec3(...m.bark);
    // The floor's and the ferns' greens lit by the sun: the leaf and litter colours through gold light.
    const mossLit = m.moss.map((c, i) => c * m.gold[i] * 9);
    const litterLit = m.litter.map((c, i) => c * m.gold[i] * 5.5);

    /** Whether a cell's trunk stands (some cells are empty, the clearing stays open) and where. */
    const standing = (row, index, cell, id, centre) => {
        const empty = index < 2 ? 0.38 : 0.12;
        let stands = smoothstep(empty, empty + 0.08, cell.x);
        // The trunk's own place on screen (in its row's layer): the whole trunk stands or does not.
        const at = id.add(centre).sub(row.seed).mul(row.cell / row.d).toVar();
        if (row.clear) stands = stands.mul(smoothstep(row.clear * 0.8, row.clear, at.sub(SUN[0]).abs()));
        if (row.edges) stands = stands.mul(smoothstep(0.42, 0.5, at.abs().div(u.ext.x)));
        return { stands: stands.toVar(), at };
    };

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        const breath = u.breathSoft;
        const GOLD = vec3(...m.gold).mul(A.warm).toVar();
        const SUNLIGHT = vec3(...m.sunlight).mul(A.warm).toVar();
        const MIST = vec3(...m.mist).mul(A.air).toVar();
        const fogN = A.fog.mul(m.fog).toVar();
        // Now and then a cloud drifts across the sun and the forest dims for a while (under a grey
        // sky, the sun breaks through instead): ramps of several seconds, never a flash.
        const pass = eventWindow(u.time, float(70), float(24), float(0.6), u.seed.mul(17.3).add(4.1));
        const sunPass = mix(float(1), float(m.pass), pass.x.mul(u.life));
        const glow = breath.mul(0.74).add(0.435).add(u.radiance.mul(0.42)).mul(m.light)
            .mul(A.light)
            .mul(sunPass)
            .toVar();
        // Now and then a gust: the canopy stirs and a flurry of leaves tumbles down through the light.
        const gust = eventWindow(u.time, float(57), float(9), float(0.55), u.seed.mul(11.9).add(8.3)).toVar();
        const gustOn = gust.x.mul(u.life).toVar();
        // Tall screens see more floor and more canopy: the horizon sinks with the extra height.
        const tall = u.ext.y.sub(1).toVar();
        const horizon = float(-0.14).sub(tall.mul(0.32)).toVar();
        const ground = float(0.58).add(tall.mul(0.3)).toVar();
        const top = u.ext.y.sub(u.focus).toVar();
        // The sun hangs in the canopy's clearing, placed from the top of the screen; a low evening
        // sun stands a little above the horizon instead. The airs move it across the clearing.
        // The canopy slowly reveals another part of the clearing. Move the
        // actual light, its ground pools and the post shaft origin together.
        const sunX = A.sun.x.add(SUN[0]).add(u.season.sub(0.5).mul(0.26)).toVar();
        const sunY = (m.lowSun ? horizon.add(SUN[1]) : top.sub(SUN[1])).add(A.sun.y).toVar();
        const sky = layer(p, u, 0.15).toVar();
        const toSun = sky.sub(vec2(sunX, sunY)).toVar();
        const sunDistance = toSun.length().toVar();
        // The in-breath lifts the light up the trunks; the out-breath lets it sink to their feet.
        const reach = mix(float(1.7), float(0.5), breath).toVar();

        // The haze: deep blue-green shade, a band of mist at eye level, light scattered near the sun.
        // Two slow fields drift through each other; the mist between the rows reads them too.
        const drift = u.time.mul(0.012).toVar();
        const hazeA = gnoise(vec2(sky.x.mul(0.9).add(drift).add(u.seed.mul(7.3)), sky.y.mul(1.7).sub(drift.mul(0.4))))
            .toVar();
        const hazeB = gnoise(vec2(sky.x.mul(2.3).sub(drift.mul(1.5)).add(4.1), sky.y.mul(3.9).add(drift.mul(0.7))))
            .toVar();
        const haze = hazeA.mul(0.62).add(hazeB.mul(0.38)).toVar();
        // The band rises a little as the lungs fill and settles as they empty.
        const level = horizon.add(0.14).add(breath.mul(0.08)).add(A.lift.mul(0.12));
        const eyeLevel = exp(sky.y.sub(level).abs().mul(-2).div(fogN));
        const mist = SHADE.mul(A.fill).add(MIST.mul(eyeLevel.mul(haze.mul(0.7).add(0.45)).mul(0.26)).mul(fogN)).toVar();
        mist.addAssign(MIST.mul(exp(sunDistance.mul(-1.6))).mul(haze.mul(0.6).add(0.7)).mul(0.5).mul(glow));
        mist.addAssign(GOLD.mul(exp(sunDistance.mul(-3.6))).mul(0.45).mul(glow));
        // Away from the sun the haze cools toward blue, as distance does: warm light, cool depth.
        mist.mulAssign(mix(vec3(1.0), vec3(...m.cool), float(1).sub(exp(sunDistance.mul(-1.1)))));
        // What trunks dissolve into: the haze, never the sun's core (that would light them up).
        const fogColor = mist.toVar();
        // The light that reaches a face in shade: the mist's own, and a floor of deep shadow.
        const ambient = fogColor.mul(0.9).add(SHADE.mul(1.6).mul(A.fill)).toVar();
        const shade = ambient.x.add(ambient.y).add(ambient.z).div(3).toVar();
        const air = mist.add(SUNLIGHT.mul(exp(sunDistance.mul(-13))).mul(1.4).mul(glow)).toVar();
        // The sun itself, a white-gold core the shafts are drawn from.
        air.addAssign(SUNLIGHT.mul(exp(sunDistance.mul(sunDistance).mul(-2600))).mul(7).mul(glow));
        // Painted beams under the post shafts: they fan down from the sun, broken by slow noise, and
        // reach farther as the lungs fill. (The angle's seam points straight up, where no beam is.)
        const angle = atan(toSun.x, toSun.y.negate()).add(u.rise.mul(0.018));
        const beams = cube(gnoise(vec2(angle.mul(7), u.time.mul(0.02)))).mul(2.0)
            .add(cube(gnoise(vec2(angle.mul(19).add(4), u.time.mul(0.03)))).mul(0.8));
        const shafts = beams.mul(exp(sunDistance.mul(mix(float(-1.5), float(-1.0), breath))))
            .mul(smoothstep(0.03, 0.3, sunDistance)).mul(glow)
            .mul(smoothstep(-0.1, 0.4, toSun.y.negate()))
            .mul(u.crest.mul(0.16).add(1))
            .toVar();
        const col = air.add(SUNLIGHT.mul(shafts).mul(0.11)).toVar();

        // The forest floor: hummocks of moss with litter in the hollows, the trunks' shadows fanning
        // toward the eye from the sun and pools of light in the lanes between them.
        // It is mixed in by a weight that is exactly 0 from 1.5 pixels above the horizon up (and the
        // floor colour is finite there): skip it above the horizon.
        If(p.y.lessThan(horizon.add(u.px.mul(2))), () => {
            const below = horizon.sub(p.y).max(1e-3).toVar();
            const depth = ground.div(below).min(60).toVar();
            const gq = layer(p, u, float(HERO_DEPTH).div(depth).min(2.2)).toVar();
            const gx = gq.x.mul(depth).toVar();
            // Constant along the sun's bearing on the ground: shadows and lanes of light run along it.
            const lane = gx.sub(sunX.mul(depth)).toVar();
            const at = vec2(gx, depth).toVar();
            const hummocks = fbm(at.mul(1.25).add(u.seed.mul(3.3)), 2).toVar();
            // The same ground a step farther from the eye: where it rises away, the near face is in shade.
            const beyond = fbm(at.mul(1.25).add(vec2(0, 0.28)).add(u.seed.mul(3.3)), 2);
            const rise = beyond.sub(hummocks).mul(7).toVar();
            // What grows on it: tufts whose size on screen shrinks with distance, but only as its square
            // root (a ground texture in true perspective is a smear of streaks by mid-distance, and a
            // screen-space one does not recede at all). Still a function of the ground point alone, so
            // it stays put under the breathing camera. `crest` is each tuft's far side, which the sun
            // behind the forest catches.
            const flat = vec2(gx, ground.mul(2)).div(depth.sqrt()).toVar();
            // (Turned off the screen's axes: a noise lattice lined up with them shows as rows of tufts.)
            const growth = vec2(flat.x.mul(0.8).sub(flat.y.mul(0.6)), flat.x.mul(0.6).add(flat.y.mul(0.8))).toVar();
            const tufts = gnoise(growth.mul(13)).mul(0.65).add(gnoise(growth.mul(29).add(7.7)).mul(0.35)).toVar();
            const beyondTufts = gnoise(growth.mul(13).sub(vec2(-0.25, 0.34))).mul(0.65)
                .add(gnoise(growth.mul(29).add(7.7).sub(vec2(-0.56, 0.76))).mul(0.35));
            const crest = tufts.sub(beyondTufts).mul(2.4).toVar();
            const blades = fine ? gnoise(growth.mul(57)).sub(0.5).toVar() : float(0);
            // Moss on the hummocks, russet leaf litter in the hollows (in autumn, almost everywhere).
            const hollows = float(1.02).sub(hummocks);
            const russet = smoothstep(0.45 - m.cover, 0.75 - m.cover, hollows.add(tufts.sub(0.5).mul(0.25)))
                .mul(m.russet).toVar();
            const lush = hummocks.mul(1.4).add(tufts.mul(0.9)).sub(0.65).saturate()
                .toVar();
            const mossy = mix(vec3(0.01, 0.012, 0.007), MOSS.mul(1.5), lush);
            const floorBase = mix(mossy, vec3(...m.litter).mul(tufts.mul(0.8).add(0.5)), russet)
                .mul(blades.mul(0.9).add(1))
                .mul(crest.mul(0.55).add(0.9).max(0.3))
                .mul(hummocks.mul(0.8).add(0.55).sub(rise.max(0).mul(0.25)))
                .mul(A.fill.mul(0.5).add(0.5))
                .toVar();
            // A faint trodden way winds toward the light.
            const pathX = lane.sub(sin(depth.mul(0.7)).mul(0.3)).abs().toVar();
            const path = fadeOut(0.15, 0.8, pathX).toVar();
            floorBase.addAssign(vec3(...m.pathTint).mul(path).mul(glow).mul(0.6));
            // The trunks' shadows: each near row's trunks, carried along the sun's bearing to this ground.
            const lit = float(1).toVar();
            rows.forEach((row, index) => {
                if (index === 0) return;
                const ahead = float(row.d).sub(depth).toVar();
                If(ahead.greaterThan(0), () => {
                    const wx = gx.add(sunX.mul(ahead)).div(row.cell).add(row.seed).toVar();
                    const id = wx.floor().toVar();
                    const cell = hash33(vec3(id, row.seed, 3.1)).toVar();
                    const centre = cell.y.mul(0.5).add(0.25).toVar();
                    const girth = cell.z.mul(cell.z).mul(0.9).add(0.55).mul(row.width * 1.6);
                    const off = wx.fract().sub(centre).abs().div(girth);
                    // A shadow softens and fills with the light of the air as it runs out.
                    const soft = ahead.mul(0.2).add(0.12);
                    const shadow = fadeOut(float(1).sub(soft).max(0), soft.add(1), off)
                        .mul(standing(row, index, cell, id, centre).stands)
                        .mul(smoothstep(0, 0.2, ahead)).mul(exp(ahead.mul(-0.28)));
                    lit.mulAssign(float(1).sub(shadow.mul(0.92)));
                });
            });
            // Pools of light: where the canopy lets the sun through, long along its bearing. They
            // swell as the lungs fill and close as they empty.
            const gaps = fbm(vec2(lane.mul(1.5).add(u.seed.mul(5.7)), depth.log().mul(1.7)), 2);
            const wide = breath.mul(0.076).add(A.dapple.mul(0.03));
            // Their edges break into coins of light, as leaves' shadows do.
            const coins = gnoise(growth.mul(5.2).add(3.7)).sub(0.5).mul(0.16);
            const pools = smoothstep(float(0.5).sub(wide), float(0.58).sub(wide.mul(0.5)), gaps.add(coins)).toVar();
            const sunDx = gq.x.sub(sunX).toVar();
            const sunward = exp(sunDx.mul(sunDx).mul(-1.6)).mul(exp(depth.mul(-0.1))).toVar();
            // Brightest on the far side of each hummock and tuft, which faces the sun.
            const facesSun = float(0.6).sub(rise.mul(0.5)).add(crest.mul(0.7)).saturate();
            const sunOnFloor = sunward.mul(pools).mul(lit).mul(facesSun)
                .mul(glow)
                .mul((m.dapple ?? 1) * 0.98)
                .mul(A.dapple)
                .toVar();
            floorBase.mulAssign(lit.mul(0.3).add(0.7));
            floorBase.addAssign(mix(vec3(...mossLit), vec3(...litterLit), russet.max(path.mul(0.35)))
                .mul(A.warm).mul(tufts.mul(0.7).add(0.6)).mul(blades.mul(0.7).add(1))
                .mul(sunOnFloor));
            if (m.wet > 0) {
                // After rain the path holds puddles: still water with a crisp edge in a rim of dark wet
                // earth, mirroring the bright mist and the sun.
                const pooled = fbm(vec2(gx.mul(0.75), depth.mul(1.5)).add(4.1), 3).toVar();
                // Kept off the nearest floor, where one large pool would read as a grey stone.
                const onPath = fadeOut(0.3, 0.7, pathX).mul(smoothstep(1.1, 1.9, depth)).mul(m.wet);
                const puddle = smoothstep(0.556, 0.566, pooled).mul(onPath);
                const mud = smoothstep(0.5, 0.556, pooled).mul(onPath);
                floorBase.mulAssign(float(1).sub(mud.mul(0.45)));
                const mirrored = fogColor.mul(0.75).add(GOLD.mul(sunward).mul(0.25).mul(glow));
                floorBase.assign(mix(floorBase, mirrored, puddle.mul(0.7)));
            }
            // Aerial perspective on the floor too: it melts into the haze toward the horizon.
            const floorFog = float(1).sub(exp(depth.mul(-0.12).mul(fogN)));
            // (At the horizon it is the air behind it, so no line shows where the ground ends.)
            const far = smoothstep(5, 30, depth).toVar();
            const floorColor = mix(floorBase, mix(fogColor.mul(0.75), col, far), floorFog.mul(far.mul(0.1).add(0.9)));
            col.assign(mix(col, floorColor, fadeOut(horizon.sub(u.px.mul(1.5)), horizon.add(u.px.mul(1.5)), p.y)));
        });

        /** A row of trunks: far ones as plain backlit poles, near ones as old wood. */
        const paintTrunks = (row, index) => {
            const old = Boolean(row.bark);
            const q = layer(p, u, HERO_DEPTH / row.d).toVar();
            const groundLine = horizon.sub(ground.div(row.d)).toVar();
            const wx = q.x.mul(row.d / row.cell).add(row.seed).toVar();
            const id = wx.floor().toVar();
            const cell = hash33(vec3(id, row.seed, 3.1)).toVar();
            const centre = cell.y.mul(0.5).add(0.25).toVar();
            const girth = cell.z.mul(cell.z).mul(0.9).add(0.55).mul(row.width)
                .toVar();
            // Height above this row's ground; never negative, so no term below the ground can blow up.
            const height = q.y.sub(groundLine).max(0).toVar();
            const raw = wx.fract().sub(centre).toVar();
            // The front of an old trunk's foot stands nearer the eye than its middle, so lower on screen.
            const foot = old ? ground.mul(girth).mul((row.cell * 1.9) / (row.d * row.d)).min(0.3).toVar() : null;
            const empty = index < 2 ? 0.38 : 0.12;
            const fade = index < 3 ? [[0.5, 1.05], [0.75, 1.4], [1.15, 2.0]][index] : null;
            // Most of a row is the gaps between its trunks, the ground below it and the cells where none
            // stands. Plain tests find those places first: below the foot (and the shadow it lays on the
            // ground), an empty cell, above a far row's fades, and farther from the unbent line than the
            // trunk's widest foot plus how far the lean (at most 0.04 a unit of height) and the bend (at
            // most 0.072: gnoise stays within 0.5 ± 0.72) can move it.
            const HAIR = 1e-4;
            const lowest = old
                ? groundLine.sub(foot.mul(2)).sub(0.4 / row.d)
                : groundLine.sub(u.px.mul(1.5)).sub(HAIR);
            const tests = [q.y.greaterThan(lowest), cell.x.greaterThan(empty - HAIR)];
            if (!old) tests.push(q.y.lessThan(top.sub(0.45 - index * 0.1).add(HAIR)));
            if (fade) tests.push(q.y.lessThan(groundLine.add(fade[1]).add(HAIR)));
            const widest = old ? 1 + FLARE_MAX : 1.85;
            const edgeCells = u.px.mul((3 * row.d) / row.cell);
            const widestReach = girth.mul(widest * 1.4).add(edgeCells).add(height.mul(0.04)).add(0.0725 + HAIR);
            tests.push(raw.abs().lessThan(widestReach));
            If(tests.reduce((a, b) => a.and(b)), () => {
                const lean = cell.x.sub(0.5).mul(0.08);
                const bend = gnoise(vec2(q.y.mul(1.1).add(id.mul(3.1)), row.seed + 2)).sub(0.5).mul(0.1);
                const across = raw.sub(height.mul(lean)).sub(bend).toVar();
                const { stands, at } = standing(row, index, cell, id, centre);
                // The sun on this trunk's right or its left (one answer for the whole trunk: no seam).
                const sunRight = smoothstep(-0.1, 0.1, sunX.sub(at)).toVar();
                const dx = q.x.sub(sunX).toVar();
                const dy = q.y.sub(sunY).toVar();
                // Backlight is strongest straight in front of the sun and falls away in every direction.
                const near = exp(dx.mul(dx).mul(-2.2).sub(dy.mul(dy).mul(reach))).toVar();
                // Far trunks keep only a whisper of rim: the haze between eats it.
                const rimGain = 2.4 / (1 + row.d * 0.6);
                // The farther the row, the more of the air in front of it is lit by the sun's halo too.
                const fog = float(1).sub(exp(A.fog.mul(-row.d * 0.14))).toVar();
                const veil = mix(fogColor, air, fog.mul(fog).mul(0.85)).toVar();
                if (!old) {
                    // Roots: the trunk flares where it meets the ground.
                    const half = girth.mul(exp(height.mul(row.d * -2.6)).mul(0.85).add(1)).toVar();
                    const o = across.div(half).toVar();
                    // Edge softness: about a pixel on screen whatever the depth.
                    const edgePx = u.px.mul(1.5).div(half.mul(row.cell / row.d)).toVar();
                    // Far trunks dissolve into the sunlit haze before they reach the canopy; on a tall
                    // screen they melt into it a fixed height above their own ground (no picket of rims).
                    const mask = fadeOut(float(1).sub(edgePx).max(0), float(1).add(edgePx), o.abs())
                        .mul(softStep(groundLine, q.y, u)).mul(stands)
                        .mul(fadeOut(top.sub(0.95 - index * 0.15), top.sub(0.45 - index * 0.1), q.y))
                        .mul(fadeOut(groundLine.add(fade[0]), groundLine.add(fade[1]), q.y))
                        .toVar();
                    If(mask.greaterThan(0), () => {
                        // Clamped: a far trunk is a pixel or two wide, and its soft edge reaches |o| of 2 or
                        // 3, where edge⁷ would light it up as a hairline of pure white.
                        const edge = o.mul(sunRight.mul(2).sub(1)).saturate();
                        const roundness = sqrt(float(1).sub(o.mul(o)).max(0));
                        const tone = cell.x.mul(0.5).add(0.75);
                        const bark = BARK.mul(shade.mul(1.5)).mul(tone).mul(roundness.mul(0.5).add(0.6))
                            .add(GOLD.mul(pow7(edge)).mul(near.mul(rimGain).add(0.1)).mul(glow));
                        col.assign(mix(col, mix(bark, veil, fog), mask));
                    });
                    return;
                }
                // Old wood. Each side has its own buttress, spreading in the last stretch above the ground.
                const world = height.mul(row.d).toVar();
                const sides = hash22(vec2(id.mul(1.9), row.seed + 21)).toVar();
                const flareHeight = girth.mul(row.cell).mul(sides.x.add(sides.y).mul(0.9).add(2.0)).toVar();
                const settle = float(1).sub(world.div(flareHeight)).saturate().toVar();
                const flare = mix(sides.x, sides.y, step(0, across)).mul(FLARE_MAX - FLARE_MIN).add(FLARE_MIN);
                const half = girth.mul(flare.mul(settle.mul(settle).mul(settle)).add(1)).toVar();
                const o = across.div(half).toVar();
                const oc = o.clamp(-1, 1).toVar();
                // 1 on the face turned to the eye, 0 at the limbs; and the way round the bole, -1..1.
                const facing = sqrt(float(1).sub(oc.mul(oc))).toVar();
                const around = asin(oc).mul(2 / Math.PI).toVar();
                // Roots: lobes round the foot. Each reaches toward the eye (lower on screen) by its own
                // length, so the trunk meets the ground along a scalloped curve, not a ruled line.
                const roots = gnoise(vec2(around.mul(2.6).add(id.mul(7.1)), row.seed + 4.4)).toVar();
                const contactY = groundLine.sub(foot.mul(facing).mul(roots.mul(1.5).add(0.15))).toVar();
                const up = q.y.sub(contactY).mul(row.d).toVar();
                const edgePx = u.px.mul(1.5).div(half.mul(row.cell / row.d)).toVar();
                let cover = fadeOut(float(1).sub(edgePx).max(0), float(1).add(edgePx), o.abs())
                    .mul(smoothstep(contactY.sub(u.px.mul(2.5)), contactY.add(u.px.mul(2.5)), q.y))
                    .mul(stands);
                if (fade) cover = cover.mul(fadeOut(groundLine.add(fade[0]), groundLine.add(fade[1]), q.y));
                const mask = cover.toVar();
                // The foot's own shadow on the moss in front of it.
                // (Only below the foot: above it this would shade the air beside the bole.)
                const under = contactY.sub(q.y).toVar();
                const contact = exp(under.max(0).mul(-9 * row.d)).mul(smoothstep(0, u.px.mul(3), under))
                    .mul(fadeOut(0.8, 1.3, o.abs())).mul(stands)
                    .mul(0.55);
                col.mulAssign(float(1).sub(contact.mul(float(1).sub(mask))));
                If(mask.greaterThan(0), () => {
                    // Bark: long plates between deep fissures that wander and braid up the bole. The same
                    // field a step to the right says which way each plate's edge faces.
                    const round = around.mul(row.bark).add(id.mul(7.7)).toVar();
                    const along = up.mul(row.bark * 0.32).toVar();
                    const plate = float(0).toVar();
                    const turned = float(0).toVar();
                    // Toward the limbs the furrows crowd together as the bole turns away: there they
                    // blend into one tone (drawn, they are a comb of hairlines).
                    const crowd = smoothstep(0.7, 0.98, oc.abs()).toVar();
                    const grainOf = (n) => mix(smoothstep(0.02, 0.22, n.sub(0.5).abs().mul(2)), float(0.72), crowd);
                    if (fine) {
                        const wander = gnoise(vec2(around.mul(2.1).add(id), up.mul(1.1))).sub(0.5).mul(1.6);
                        const here = round.add(wander).toVar();
                        plate.assign(grainOf(gnoise(vec2(here, along))));
                        turned.assign(plate.sub(grainOf(gnoise(vec2(here.add(0.22), along)))));
                    } else {
                        plate.assign(grainOf(gnoise(vec2(round, along))));
                    }
                    // The buttresses run up from the roots as ridges and die away: the roots' lobes again.
                    const rootsRight = gnoise(vec2(around.mul(2.6).add(0.3).add(id.mul(7.1)), row.seed + 4.4));
                    const low = float(1).sub(up.max(0).div(flareHeight)).saturate().toVar();
                    const ridge = roots.sub(rootsRight).mul(low.mul(low));
                    // > 0: this bit of the surface is turned toward the right.
                    const tilt = turned.mul(0.6).add(ridge.mul(1.6)).toVar();
                    // Moss climbs from the roots and keeps to the side away from the sun.
                    const toSunSide = sunRight.mul(2).sub(1).toVar();
                    const mossField = gnoise(vec2(around.mul(1.7).add(id.mul(3.3)), up.mul(1.1).add(5.2))).toVar();
                    const moss = smoothstep(0.5, 0.76, mossField.add(low.mul(low).mul(0.6))
                        .sub(o.mul(toSunSide).mul(0.14))).mul(plate.mul(0.35).add(0.65)).toVar();
                    const tone = cell.x.mul(0.5).add(0.75);
                    // Wood keeps its own brown whatever the mist's colour: only the mist's brightness lights it.
                    const wood = BARK.mul(plate.mul(0.82).add(0.18)).mul(tone).mul(mossField.mul(0.5).add(0.75));
                    const green = MOSS.mul(4.2).mul(plate.mul(0.25).add(0.75));
                    const surface = mix(wood, green, moss.mul(0.9)).toVar();
                    // In shade the bole is lit by the bright mist glancing off its limbs; its face is darkest.
                    const limb = float(1).sub(facing).toVar();
                    const bark = surface.mul(shade.mul(1.5)).mul(limb.mul(limb).mul(0.7).add(0.62))
                        .mul(tilt.mul(toSunSide).mul(0.8).add(1).max(0.35))
                        // Between the roots the bole folds inward: deep creases near the ground.
                        .mul(mix(float(1), roots.mul(1.5).add(0.3).min(1.25), low.mul(low)))
                        .add(fogColor.mul(limb).mul(0.07))
                        .toVar();
                    // The sun from behind: a rim on the sunward edge, broken by the bark's relief, and a
                    // softer warm light wrapping a little way round. A trunk before the sun has both rims.
                    const right = o.add(tilt.mul(0.16)).saturate().toVar();
                    const left = o.negate().sub(tilt.mul(0.16)).saturate().toVar();
                    const rim = pow7(right).mul(sunRight).add(pow7(left).mul(float(1).sub(sunRight))).toVar();
                    const wrap = right.mul(right).mul(right).mul(sunRight)
                        .add(left.mul(left).mul(left).mul(float(1).sub(sunRight)));
                    const sunTint = mix(GOLD, GOLD.mul(vec3(0.8, 1.15, 0.45)), moss);
                    bark.addAssign(sunTint.mul(rim.mul(near.mul(rimGain).add(0.1)).add(wrap.mul(near).mul(0.19)))
                        .mul(glow).mul(plate.mul(0.6).add(0.4)));
                    if (m.wet > 0) {
                        // Rain still runs down the bark: a glossy streak on the sunward shoulder, broken
                        // where the water runs in rivulets.
                        const shoulder = o.mul(toSunSide).sub(0.5).div(0.14);
                        const runs = smoothstep(0.45, 0.75, gnoise(vec2(o.mul(14).add(id.mul(5.3)), up.mul(0.6))));
                        const gloss = exp(shoulder.mul(shoulder).negate()).mul(runs.mul(0.7).add(0.3));
                        bark.addAssign(fogColor.mul(1.6).add(GOLD.mul(near).mul(0.3)).mul(gloss).mul(0.5 * m.wet)
                            .mul(glow));
                    }
                    col.assign(mix(col, mix(bark, veil, fog), mask));
                });
            });
            // Mist pooled at the foot of each row, drifting (the haze's two fields, mixed per row).
            const wisp = (index % 2 ? hazeA.mul(0.7).add(hazeB.mul(0.3)) : hazeB.mul(0.7).add(hazeA.mul(0.3))).toVar();
            const pool = exp(q.y.sub(groundLine).abs().mul(-3.2 * Math.min(row.d, 4))).mul(wisp.mul(0.8).add(0.2));
            col.addAssign(MIST.mul(pool).mul(0.21 / (index + 1)).mul(glow.add(u.rest.mul(0.31))));
            // In the sun's lane that low mist is lit gold, and glows as the lungs fill.
            const laneDx = q.x.sub(sunX);
            col.addAssign(GOLD.mul(pool).mul(exp(laneDx.mul(laneDx).mul(-3.5))).mul(0.3 / (index + 2)).mul(glow));
            // Banks of mist drift between the rows, waist-high, thinning upward; an air can lift them.
            if (index > 0 && !row.edges) {
                const thin = float(-2.6 * Math.min(row.d, 4)).div(A.lift.mul(0.9).add(1.2).max(0.6));
                const bank = exp(height.mul(thin)).mul(smoothstep(0.42, 0.78, wisp.add(A.lift.mul(0.1))));
                const bankColor = fogColor.mul(1.25).add(MIST.mul(u.release.mul(0.23).add(0.14)).mul(glow));
                col.assign(mix(col, bankColor, bank.mul(0.26 * m.banks).mul(A.lift.mul(0.7).add(1)).min(0.6)));
            }
            if (index < 3) col.addAssign(SUNLIGHT.mul(shafts).mul(0.04 * (3 - index)));
        };

        /** A bank of ferns: one plant to a cell, some cells bare, the sun's lane left open. */
        const paintFerns = (bank) => {
            const q = layer(p, u, HERO_DEPTH / bank.d).toVar();
            const base = horizon.sub(ground.div(bank.d)).toVar();
            const tallest = bank.size / bank.d;
            // (The oldest fronds lie almost flat and droop a little below the crown.)
            If(q.y.greaterThan(base.sub(tallest * 0.56)).and(q.y.lessThan(base.add(tallest * 1.04))), () => {
                const wx = q.x.mul(bank.d / bank.cell).add(bank.seed).toVar();
                const id = wx.floor().toVar();
                const pick = hash33(vec3(id, bank.seed, 9.7)).toVar();
                const centre = pick.y.mul(0.2).add(0.4).toVar();
                const grows = step(pick.x, bank.chance).toVar();
                if (bank.clear) {
                    const at = id.add(centre).sub(bank.seed).mul(bank.cell / bank.d);
                    grows.mulAssign(step(bank.clear, at.sub(SUN[0]).abs()));
                }
                If(grows.greaterThan(0.5), () => {
                    const size = pick.z.mul(0.4).add(0.6).mul(tallest).toVar();
                    const aside = wx.fract().sub(centre).mul(bank.cell / bank.d);
                    const local = vec2(aside, q.y.sub(base).add(size.mul(0.05))).div(size).toVar();
                    // The plant's own shade on the moss under it.
                    const low = local.y.add(0.03);
                    const under = exp(local.x.mul(local.x).mul(-2.4).sub(low.mul(low).mul(110)));
                    col.mulAssign(float(1).sub(under.mul(0.5)));
                    // Each plant leans its own way; a slow stir, and a real sway when a gust comes through.
                    const lean = sin(u.time.mul(0.45).add(id.mul(2.3))).mul(0.03)
                        .add(gustOn.mul(sin(u.time.mul(1.3).add(id))).mul(0.08))
                        .add(pick.y.sub(0.5).mul(0.6))
                        .add(u.release.mul(0.071));
                    const fern = fernRosette(local, id.add(bank.seed), lean, u.px.mul(bank.blur).div(size)).toVar();
                    // A frond never crosses its cell's edge (the next plant's cell): it fades there.
                    const cover = fern.x.mul(fadeOut(0.43, 0.5, wx.fract().sub(0.5).abs())).toVar();
                    If(cover.greaterThan(0), () => {
                        const dx = q.x.sub(sunX).toVar();
                        // Sun through the leaflets, where the plant stands toward the light.
                        const sunny = exp(dx.mul(dx).mul(-0.88)).mul(glow).mul(bank.lit).toVar();
                        // Each frond its own green, dark in the crown and lighter toward its tip.
                        const tone = fern.z.mul(0.7).add(0.6);
                        const frond = mix(vec3(...m.fern).mul(1.4), MOSS.mul(1.25), fern.w.mul(0.85).add(0.05))
                            .mul(tone)
                            .mul(shade.mul(5).add(0.55)).mul(A.fill.mul(0.5).add(0.5))
                            .mul(fern.y.mul(0.68).add(0.48))
                            .add(vec3(...m.leafLit).mul(A.warm).mul(sunny).mul(fern.y)
                                .mul(fern.w.mul(0.7).add(0.3))
                                .mul(tone)
                                .mul(0.75));
                        const fog = float(1).sub(exp(A.fog.mul(-bank.d * 0.14)));
                        col.assign(mix(col, mix(frond, fogColor, fog), cover));
                    });
                });
            });
        };

        /** Now and then a bird crosses the clearing through the light, beating and gliding. */
        const paintBird = () => {
            const flight = eventWindow(u.time, float(43), float(9), float(0.65), u.seed.mul(29.7).add(6.6)).toVar();
            // Between flights the bird's weight smoothstep(0, 0.03, flight.x) is 0 (alike in every pixel).
            If(flight.x.greaterThan(0), () => {
                const bq = layer(p, u, HERO_DEPTH / 2.0).toVar();
                const heading = step(0.5, hash21(vec2(flight.z, 2.2))).mul(2).sub(1);
                const wide = u.ext.x.add(0.5);
                const lift = hash21(vec2(flight.z, 6.1)).sub(0.5).mul(0.08);
                const birdX = mix(wide.negate(), wide, flight.y).mul(heading).toVar();
                // A shallow arc through the lit mist below the sun, where the dark shape reads best.
                const fromSun = birdX.sub(sunX).div(1.4);
                const birdAt = vec2(
                    birdX,
                    sunY.sub(0.26).add(lift).sub(fromSun.mul(fromSun).mul(0.12))
                        .add(flight.y.mul(9).sin().mul(0.02)),
                );
                const local = bq.sub(birdAt).mul(vec2(heading, 1)).toVar();
                // Beats in bursts, then glides with its wings held level.
                const beating = smoothstep(-0.6, -0.1, flight.y.mul(17).sin());
                const beat = u.time.mul(9).add(flight.z.mul(20)).sin().mul(beating)
                    .add(float(0.4).mul(float(1).sub(beating)));
                const bird = birdSilhouette(local, float(0.095), beat, u.px.mul(1.2))
                    .mul(smoothstep(0, 0.03, flight.x)).mul(u.life);
                col.assign(mix(col, SHADE, bird));
            });
        };

        // The canopy: a vault of foliage, lowest at the frame's sides and open over the clearing.
        // Deep in a clump the leaves overlap into shade; toward its edge they thin out into single
        // blades against the light, and the gaps between them are where the sun glints through (and
        // where the post shafts are born).
        const paintCanopy = (part) => {
            const still = layer(p, u, part.k).toVar();
            // Boughs sway as one; a gust stirs them.
            const sway = sin(u.time.mul(0.33).add(still.y.mul(3)).add(part.seed)).mul(0.005).mul(gustOn.mul(4).add(1));
            const cq = vec2(still.x.add(sway), still.y).toVar();
            const side = cq.x.sub(SUN[0]).div(u.ext.x).toVar();
            // A tall screen sees a taller arch: the boughs hang lower at its sides, not over the clearing.
            const vault = top.sub(part.hang).sub(side.mul(side).mul(tall.mul(1.1).add(0.5))).toVar();
            // The foliage's broad shape, in layers like boughs. `mass` stays within 0.2..0.8 and the
            // density falls steeply below the vault: from 0.64 below it the rough density is more than
            // 0.5 under the opening threshold, the finer shape is not added, and nothing is drawn.
            If(cq.y.greaterThan(vault.sub(0.64)), () => {
                const mass = fbm(cq.mul(vec2(1.25, 2.7)).add(part.seed * 7.1).add(u.seed.mul(2.3)), 2)
                    .clamp(0.2, 0.8).toVar();
                const below = cq.y.sub(vault).toVar();
                const open = breath.mul(0.067).add(0.49).toVar();
                const rough = mass.sub(0.5).mul(3.0).add(0.5).add(below.mul(2.2).min(below.mul(1.1)))
                    .toVar();
                // Only near a clump's edge does its finer shape matter.
                const density = rough.toVar();
                If(rough.sub(open).abs().lessThan(0.5), () => {
                    const twigs = fbm(cq.mul(vec2(4.3, 6.9)).add(part.seed * 3.3), Math.max(2, octaves - 2));
                    density.addAssign(twigs.sub(0.5)
                        .mul(0.7));
                });
                // Backlit leaves near the sun let light through.
                const shine = exp(sunDistance.mul(sunDistance).mul(-3.0)).toVar();
                if (!part.leaves) {
                    // The far canopy sits in the haze: soft masses, no single leaves.
                    const farLeaf = mix(vec3(...m.leafDark).add(MOSS.mul(shade).mul(2.5)), fogColor, 0.6)
                        .add(vec3(...m.leafLit).mul(A.warm).mul(shine).mul(glow)
                            .mul(0.12));
                    const ragged = density.add(gnoise(cq.mul(31)).sub(0.5).mul(0.2));
                    col.assign(mix(col, farLeaf, smoothstep(open.sub(0.03), open.add(0.1), ragged).mul(0.85)));
                    return;
                }
                const sprouting = smoothstep(open.sub(0.2), open.add(0.08), density).toVar();
                If(sprouting.greaterThan(0.001), () => {
                    const leaves = float(0).toVar();
                    const layers = float(0).toVar();
                    const toneSum = float(0).toVar();
                    const ribs = float(0).toVar();
                    const soft = u.px.mul(part.leaves * part.blur);
                    const grids = fine ? 3 : 2;
                    for (let i = 0; i < grids; i++) {
                        const scale = [1, 1.37, 0.71][i];
                        const leaf = leafGrid(
                            cq.mul(part.leaves * scale).add(part.seed * 11 + i * 17.3),
                            float(part.seed + i * 2.7),
                            sprouting,
                            soft.mul(scale),
                        ).toVar();
                        leaves.assign(leaves.add(leaf.x).sub(leaves.mul(leaf.x)));
                        layers.addAssign(leaf.x);
                        toneSum.addAssign(leaf.x.mul(leaf.y));
                        ribs.assign(ribs.max(leaf.x.mul(leaf.z)));
                    }
                    // Behind the leaves, the mass they hide: shade. Its edge follows the leaves on it.
                    const leafy = density.add(leaves.sub(0.5).mul(0.24));
                    const body = smoothstep(open.add(0.02), open.add(0.2), leafy).toVar();
                    const mask = leaves.max(body).toVar();
                    If(mask.greaterThan(0), () => {
                        // One leaf alone glows; two overlapping are deeper green; the mass is shade.
                        const thick = layers.sub(1).max(0).add(body.mul(1.6));
                        const through = shine.mul(exp(thick.mul(-0.75))).mul(glow).toVar();
                        // Each leaf its own green (the mass between them is the darkest).
                        const tone = toneSum.div(layers.max(0.001)).mul(1.1).add(0.45).mul(leaves)
                            .add(float(1).sub(leaves).mul(0.5));
                        const inShade = vec3(...m.leafDark).add(MOSS.mul(shade).mul(4.5)).mul(tone);
                        const inSun = vec3(...m.leafLit).mul(A.warm).mul(tone.mul(0.5).add(0.6));
                        const leaf = mix(inShade, inSun, through.min(1)).toVar();
                        leaf.addAssign(vec3(...m.leafGlint).mul(A.warm).mul(through.mul(through)).mul(0.7)
                            .mul(float(1).sub(ribs.mul(0.4))));
                        if (part.k < 1) leaf.assign(mix(leaf, fogColor, 0.28));
                        col.assign(mix(col, leaf, mask));
                    });
                });
            });
        };

        /**
         * A fallen trunk in the moss, from behind the left-hand trees to the edge of the path, its
         * broken end nearer the eye. Moss has taken its top; the sun behind edges it with light.
         */
        const paintLog = () => {
            const q = layer(p, u, HERO_DEPTH / LOG.d).toVar();
            const t = q.x.sub(LOG.far[0]).div(LOG.near[0] - LOG.far[0]).toVar();
            // It lies away from the eye: its far end is higher on screen and thinner (perspective).
            const closeness = mix(float(1 / LOG.far[1]), float(1 / LOG.near[1]), t.saturate()).toVar();
            const lies = horizon.sub(ground.mul(closeness)).toVar();
            const girth = closeness.mul(LOG.radius).toVar();
            If(t.greaterThan(-0.02).and(t.lessThan(1.06)).and(q.y.greaterThan(lies.sub(girth.mul(2.2))))
                .and(q.y.lessThan(lies.add(girth.mul(2.4)))), () => {
                // Old wood is not a ruled cylinder: it bends, and knots swell it.
                const bend = gnoise(vec2(t.mul(2.3), 6.6)).sub(0.5).mul(0.5);
                const knots = gnoise(vec2(t.mul(11), 2.2)).sub(0.5).mul(0.3).add(1);
                const radius = girth.mul(knots).toVar();
                const middle = lies.add(girth.mul(bend.add(0.7))).toVar();
                const v = q.y.sub(middle).div(radius).toVar();
                // The broken end: splintered, not sawn; the far end sinks into the ferns and the mist.
                const snapped = gnoise(vec2(v.mul(2.7), 3.3)).sub(0.5).mul(0.05);
                const edge = u.px.mul(1.5).div(radius);
                const mask = fadeOut(float(1).sub(edge), edge.add(1), v.abs())
                    .mul(fadeOut(0.985, 1.0, t.add(snapped))).mul(smoothstep(0.0, 0.1, t)).toVar();
                // Its shade on the moss beneath.
                const under = exp(v.negate().sub(1).max(0).mul(-2.5)).mul(fadeOut(-1.0, -0.3, v));
                col.mulAssign(float(1).sub(under.mul(fadeOut(0.97, 1.03, t)).mul(smoothstep(0.0, 0.1, t)).mul(0.5)
                    .mul(float(1).sub(mask))));
                If(mask.greaterThan(0), () => {
                    const vc = v.clamp(-1, 1).toVar();
                    const around = asin(vc).mul(2 / Math.PI).toVar();
                    const along = t.div(closeness).mul(2.2).toVar();
                    const grain = gnoise(vec2(along.mul(1.6), around.mul(4.6)));
                    const plate = smoothstep(0.02, 0.22, grain.sub(0.5).abs().mul(2));
                    const mossField = fbm(vec2(along.mul(4), around.mul(1.8)).add(2.2), 2).toVar();
                    // Moss has taken the top and hangs a little way down the sides.
                    const moss = smoothstep(-0.5, 0.2, vc.add(mossField.sub(0.5).mul(1.8))).toVar();
                    const surface = mix(
                        BARK.mul(plate.mul(0.8).add(0.2)),
                        MOSS.mul(4.4).mul(mossField.mul(0.9).add(0.55)),
                        moss,
                    );
                    // Lit from above by the mist, dark underneath; the sun behind rims its top.
                    const dx = q.x.sub(sunX).toVar();
                    const top6 = vc.saturate().mul(vc.saturate()).toVar();
                    const rim = top6.mul(top6).mul(top6).mul(exp(dx.mul(dx).mul(-1.4))).mul(glow);
                    const wood = surface.mul(shade.mul(1.5)).mul(vc.mul(0.55).add(0.6))
                        .add(mix(GOLD, GOLD.mul(vec3(0.8, 1.15, 0.45)), moss).mul(rim).mul(0.5));
                    const fog = float(1).sub(exp(A.fog.mul(-0.14).div(closeness)));
                    col.assign(mix(col, mix(wood, fogColor, fog), mask));
                });
            });
        };

        // Everything that stands on the floor, far to near.
        const standingThings = [
            ...rows.map((row, index) => ({ d: row.d, paint: () => paintTrunks(row, index) })),
            ...ferns.map((bank) => ({ d: bank.d, paint: () => paintFerns(bank) })),
            { d: 2.0, paint: paintBird },
            { d: LOG.d, paint: paintLog },
            // The far foliage hangs behind the nearer trunks, which stand dark against it; the nearest
            // boughs hang in front of everything.
            ...CANOPY.map((part) => ({ d: part.k > 1 ? 0 : HERO_DEPTH / part.k, paint: () => paintCanopy(part) })),
        ].sort((a, b) => b.d - a.d);
        standingThings.forEach((thing) => thing.paint());

        // Dust drifting in the shafts: specks that light up as they cross a beam, rising a little
        // with each in-breath and hanging nearly still through a hold.
        If(shafts.greaterThan(0.1), () => {
            const dust = float(0).toVar();
            DUST.forEach(([k, cells, seed, wind]) => {
                const rising = u.breathInt.mul(-0.01 * cells).sub(u.time.mul(0.003 * cells));
                const dq = layer(p, u, k).mul(cells).add(vec2(u.time.mul(wind * cells), rising)).toVar();
                const h = hash22(dq.floor().add(seed)).toVar();
                const d = dq.fract().sub(h.mul(0.6).add(0.2)).toVar();
                const size = u.px.mul(cells).mul(h.x.mul(0.8).add(0.7));
                const turning = sin(u.time.mul(h.y.mul(0.9).add(0.4)).add(h.x.mul(40))).mul(0.35).add(0.65);
                dust.addAssign(exp(d.dot(d).div(size.mul(size)).negate()).mul(step(0.78, h.y)).mul(turning));
            });
            // Only where a beam is strong: a speck brightens as it drifts into one and fades as it leaves.
            col.addAssign(SUNLIGHT.mul(dust).mul(smoothstep(0.1, 0.6, shafts)).mul(shafts.min(1)).mul(1.22));
        });

        // The gust's flurry: a few leaves loosed together, each entering at its own moment, blown
        // sideways as they fall, spinning and turning over. Drawn only while a gust blows.
        If(gustOn.greaterThan(0.002), () => {
            const lq = layer(p, u, 1.6).toVar();
            const blow = step(0.5, hash21(vec2(gust.z, 5.5))).mul(2).sub(1).toVar();
            Loop(Math.max(8, Math.round(FLURRY * Math.min(1, detail + 0.3))), ({ i }) => {
                const pick = hash22(vec2(float(i).mul(7.13), gust.z.mul(31))).toVar();
                const pick2 = hash22(vec2(float(i).mul(3.71).add(2.1), gust.z.mul(17))).toVar();
                const along = gust.y.sub(pick2.x.mul(0.45)).div(0.55).toVar();
                const fallFrom = top.add(0.06);
                const at = vec2(
                    pick.x.mul(2.2).sub(1.1).mul(u.ext.x).add(along.mul(pick.y.mul(0.5).add(0.5)).mul(blow))
                        .add(sin(along.mul(9).add(pick.y.mul(20))).mul(0.06)),
                    mix(fallFrom, top.sub(u.ext.y.mul(2).add(0.2)), along),
                );
                const spin = u.time.mul(pick2.y.mul(3).add(2)).mul(pick.y.sub(0.5).sign()).add(pick.x.mul(6.28));
                const local = turn(lq.sub(at), spin);
                // Turning over in the air: the width swings through edge-on and back.
                const over = abs(cos(u.time.mul(pick2.x.mul(4).add(3)).add(pick.y.mul(9)))).mul(0.8).add(0.2);
                // A pointed blade: as wide as its turn allows at the middle, narrowing to both tips.
                const tip = local.y.div(0.042);
                const blade = local.x.abs().div(over.mul(0.018)).sub(float(1).sub(tip.mul(tip)));
                const leaf = fadeOut(-0.15, 0.1, blade).mul(step(0, along)).mul(step(along, 1)).mul(gustOn);
                const tone = mix(vec3(...m.leaves.colorA), vec3(...m.leaves.colorB), pick2.y);
                col.assign(mix(col, tone.mul(over.mul(0.3).add(0.85)), leaf));
            });
        });
        // The whole forest breathes a little brighter on the in-breath.
        return col.mul(breath.mul(0.16).add(0.92));
    })();

    // The light's screen position follows the top of the screen (portrait puts it higher).
    const shafts = {
        source: [SUN[0], 0.42, 0.15],
        region: 0.2,
        radius: m.lowSun ? 0.32 : 0.4,
        strength: m.shafts.strength,
        threshold: 0.8,
        decay: 0.975,
        length: 0.7,
        tint: m.shafts.tint,
        breath: 0.75,
    };
    // The lens as the airs turn it: filled in place every frame (nothing is made in update).
    const lens = {
        exposure: m.exposure,
        bloom: m.bloom.strength,
        shafts: m.shafts.strength,
        saturation: m.grade.saturation,
        shaftTint: [...m.shafts.tint],
    };
    return {
        backdrop,
        motes: [
            {
                // Dust and pollen hanging in the light.
                motion: MOTE_MOTION.wander,
                count: 130,
                size: 0.011,
                speed: 0.35,
                spread: 0.85,
                band: [-0.5, 0.8],
                depth: 2.4,
                bokeh: 0.14,
                ...m.dust,
            },
            {
                // Leaves loosed from the canopy, tumbling and see-sawing down through the light.
                motion: MOTE_MOTION.fall,
                speed: 0.8,
                spread: 1.0,
                depth: 2.6,
                bokeh: 0,
                blend: 'alpha',
                spin: 0.9,
                tumble: 0.8,
                flutter: 1,
                gain: 0.95,
                ...m.leaves,
            },
        ],
        shafts,
        bloom: m.bloom,
        // Fine leaves and fronds at the frame's edge: less of the lens's edge colour.
        grade: { chroma: 0.5, ...m.grade },
        camera: { dolly: 0.045, drift: [0.035, 0.012], period: 64 },
        exposure: m.exposure,
        // Leaves hang still through a held breath.
        hold: 0.8,
        update(frame) {
            airs.update(frame.air, frame.seed);
            const { now } = airs;
            const top = frame.ext.y - u.focus.value;
            const horizon = -0.14 - (frame.ext.y - 1) * 0.32;
            const sunY = (m.lowSun ? horizon + SUN[1] : top - SUN[1]) + now.sun[1];
            shafts.source[0] = SUN[0] + now.sun[0] + (u.season.value - 0.5) * 0.26;
            shafts.source[1] = sunY;
            // Light streams from the canopy band; a low sun's from the air around it.
            shafts.region = m.lowSun ? sunY - 0.3 : top - RAY_REGION;
            lens.exposure = m.exposure * now.exposure;
            lens.bloom = m.bloom.strength * now.bloom;
            lens.shafts = m.shafts.strength * now.shafts;
            lens.saturation = m.grade.saturation * now.saturation;
            for (let i = 0; i < 3; i++) lens.shaftTint[i] = m.shafts.tint[i] * now.warm[i];
            frame.tune?.(lens);
        },
    };
}
