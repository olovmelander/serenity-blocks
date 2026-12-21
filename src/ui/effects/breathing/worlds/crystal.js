/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Crystal Prism — a quartz point floating in the heart of a crystal cave, splitting one beam of
 * white light into a spectrum.
 * Inhale: the light fans into colour across the grotto, and everything it touches takes it: the
 * floating crystals, the druses, the rock of the far wall, the wet floor. Exhale: the fan gathers
 * back into white light at the crystal. Rest (four seconds with empty lungs, a third of this
 * rhythm): a quiet picture of its own. A thin ray still leaves the crystal; its heart glows on,
 * and so does every stone that drank the light, softly, from inside, mirrored in the still floor.
 *
 * The crystal is real geometry with a traced material (crystal-gem.js): it refracts the grotto,
 * splits colours at its faces, reflects light inside itself and carries a glowing heart that
 * swells with the breath. So are the crystals that float round it, the druses that stand on the
 * floor and the points that rise into the bottom corners close to the lens: the same solid in a
 * lighter trace (crystal-cave.js stands the druses on outcrops of lit, wet rock, on the painted
 * floor). The grotto itself is painted in depth: a chamber of broken rock lying in ledges, veined
 * with quartz that catches the fan's colours, its passage bending away into misty air that
 * dissolves into a band of light along the far floor; giant quartz points leaning across each
 * other far off in the haze, a distant field of small ones, a wet stone floor that mirrors the
 * light and holds the druses' glow, and near the lens the rock of the vault and of both walls:
 * one dark mass with a ragged edge, lit round that edge and on the swells of its face by the
 * light behind it, a few points of rock hanging from it, and a cleft where the beam comes in.
 * The beam and the fan are painted on the hero plane with the same functions the crystal's shader
 * sees (crystal-light.js), so stone and air always agree. Where the fan lands it paints moving
 * rainbow caustics; dust glints wherever light passes. Landscape lights the grotto from the upper
 * left and sweeps the fan to the right; a tall screen takes the light from above and pours it down.
 *
 * Moods: clear quartz in the blue grotto (the poster); an amethyst cave of violet stone where a
 * cool mist lies thick on the floor and drops fall often; citrine at the golden hour, a low warm
 * beam full of glinting dust; a frost cavern in winter, a silver beam and snow sifting down.
 * Airs (AIRS): every mood turns slowly through five states of its light and weather: the beam's
 * angle and colour (midday, a low sun, a moon), how wide the fan opens, mist rising, the floor
 * standing under water after rain, how strongly the crystals glow at rest.
 * Every mood keeps a low bank of mist on the wet floor, and two rare events: now and then a
 * drop falls from the vault into a pool and rings spread across the floor, and a bead of light
 * climbs the crystal's edges from foot to tip.
 */
import * as THREE from 'three/webgpu';
import {
    Fn, If, Loop, atan, dot, exp, float, floor, fract, inverseSqrt, length, max, min, mix, normalize, sin, smoothstep,
    sqrt, step, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, fbm3, gnoise, hash21, hash22, layer, ridged,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';
import { MOTE_MOTION, MOTE_SHAPE } from '../stage/breath-motes.js';
import {
    packBeam, packFan, packLook, packSky, prismBeam, prismFan, prismHalo,
} from './crystal-light.js';
import { CLEAR_QUARTZ, createQuartzMaterial, createQuartzSolid } from './crystal-gem.js';
import {
    CHAMBER, FLOOR_DRUSES, ROCK_K, chamberHit, createFloorDruses, createNearCrystals, createRockMaterial, floorLines,
    rockFacets,
} from './crystal-cave.js';

/** Beam travel angle (radians) on a wide screen and on a tall one; the fan bends further clockwise. */
const BEAM_ANGLE = [-0.26, -1.3];
const BEND = [0.295, 0.27];
/** The fan's half-angle and reach (hero units) at empty and at full lungs. */
const SPREAD = [0.028, 0.47];
const REACH = [1.0, 4.2];
/** Width of the light bands where they leave the crystal. */
const BAND = 0.05;

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * white: the beam's light; ice: the crystal's glow on the air; air low/high: the haze by the floor
 * and in the vault; glass: painted quartz in shadow; stone, vein, rock: the floor and the walls;
 * fanTint: the spectrum's lean; mist: the floor bank's colour, how much it veils, how high it
 * lifts; glints: dust sparkling in the light; quartz: the traced crystal (crystal-gem.js).
 */
export const MOODS = Object.freeze([
    {
        id: 'blue-grotto',
        name: 'Blue Grotto',
        white: [1.0, 0.97, 0.94],
        ice: [0.5, 0.86, 1.0],
        airLow: [0.007, 0.022, 0.03],
        airHigh: [0.003, 0.005, 0.016],
        glass: [0.01, 0.026, 0.04],
        stone: [0.01, 0.013, 0.018],
        vein: [0.02, 0.035, 0.045],
        rock: [0.004, 0.006, 0.01],
        fanTint: [1, 1, 1],
        mist: { colour: [0.03, 0.07, 0.09], cover: 0.3, rise: 0.08 },
        glints: 1,
        quartz: CLEAR_QUARTZ,
        sparks: [[1.0, 0.55, 0.85], [0.45, 0.95, 1.0]],
        extraMotes: null,
        grade: {
            shadows: [0.86, 0.96, 1.1], highlights: [1.03, 1.0, 0.98], saturation: 1.12, contrast: 1.06,
        },
    },
    {
        // Violet quartz in a cave of violet stone; a cool mist lies thick on the floor.
        id: 'amethyst-cave',
        name: 'Amethyst Cave',
        white: [0.94, 0.94, 1.0],
        ice: [0.74, 0.5, 1.0],
        airLow: [0.017, 0.009, 0.034],
        airHigh: [0.005, 0.002, 0.014],
        glass: [0.03, 0.012, 0.05],
        stone: [0.014, 0.01, 0.02],
        vein: [0.05, 0.03, 0.07],
        rock: [0.006, 0.004, 0.011],
        fanTint: [1.0, 0.9, 1.1],
        mist: { colour: [0.09, 0.07, 0.15], cover: 0.72, rise: 0.13 },
        glints: 0.8,
        // A dripping cave: drops fall more often, and the geode walls glitter.
        drips: { period: 11, chance: 0.85 },
        flecks: 2.6,
        quartz: {
            core: [0.82, 0.6, 1.0],
            body: [0.46, 0.22, 0.78],
            absorb: [0.2, 0.75, 0.12],
            edge: [0.84, 0.66, 1.0],
            lamp: [0.94, 0.88, 1.0],
            veil: [0.8, 0.66, 0.96],
            env: { low: [0.019, 0.01, 0.038], high: [0.006, 0.002, 0.016], band: [0.05, 0.03, 0.075] },
            sun: [0.94, 0.94, 1.0],
            fanTint: [1.0, 0.9, 1.1],
        },
        sparks: [[0.9, 0.5, 1.0], [0.55, 0.72, 1.0]],
        extraMotes: null,
        grade: {
            shadows: [0.98, 0.9, 1.12], highlights: [1.02, 0.98, 1.03], saturation: 1.1, contrast: 1.06,
        },
    },
    {
        // Citrine at the golden hour: a warm beam full of glinting dust in an amber grotto.
        id: 'citrine-hour',
        name: 'Citrine Hour',
        white: [1.0, 0.8, 0.52],
        ice: [1.0, 0.72, 0.36],
        airLow: [0.032, 0.017, 0.007],
        airHigh: [0.008, 0.004, 0.005],
        glass: [0.045, 0.026, 0.008],
        stone: [0.018, 0.013, 0.009],
        vein: [0.07, 0.05, 0.025],
        rock: [0.009, 0.005, 0.003],
        fanTint: [1.0, 0.86, 0.66],
        mist: { colour: [0.1, 0.055, 0.022], cover: 0.38, rise: 0.08 },
        glints: 1.9,
        // The low sun comes in flatter.
        beamAngle: [-0.13, -1.16],
        quartz: {
            core: [1.0, 0.8, 0.46],
            body: [0.72, 0.45, 0.15],
            absorb: [0.05, 0.18, 0.7],
            edge: [1.0, 0.84, 0.58],
            lamp: [1.0, 0.92, 0.78],
            veil: [0.96, 0.8, 0.55],
            env: { low: [0.04, 0.022, 0.008], high: [0.01, 0.005, 0.006], band: [0.08, 0.05, 0.02] },
            sun: [1.0, 0.8, 0.52],
            fanTint: [1.0, 0.86, 0.66],
        },
        sparks: [[1.0, 0.62, 0.36], [1.0, 0.9, 0.6]],
        extraMotes: {
            // Dust turning slowly in the warm air, a little of it close to the lens.
            motion: MOTE_MOTION.wander,
            count: 80,
            size: 0.008,
            speed: 0.25,
            spread: 1,
            band: [-0.7, 1.0],
            depth: 2.2,
            bokeh: 0.2,
            colorA: [1.0, 0.84, 0.54],
            colorB: [1.0, 0.64, 0.32],
            gain: 0.4,
        },
        grade: {
            shadows: [1.02, 0.95, 0.88], highlights: [1.05, 1.0, 0.92], saturation: 1.08, contrast: 1.06,
        },
    },
    {
        // Winter: a cold silver beam into a frosted cavern, snow sifting down through it, the
        // walls glittering with rime and a white mist on the floor.
        id: 'frost-cavern',
        name: 'Frost Cavern',
        white: [0.92, 0.96, 1.0],
        ice: [0.8, 0.9, 1.0],
        airLow: [0.02, 0.025, 0.033],
        airHigh: [0.004, 0.006, 0.012],
        glass: [0.032, 0.038, 0.048],
        stone: [0.02, 0.022, 0.027],
        vein: [0.07, 0.08, 0.09],
        rock: [0.008, 0.009, 0.012],
        fanTint: [0.95, 0.98, 1.04],
        mist: { colour: [0.075, 0.085, 0.1], cover: 0.55, rise: 0.1 },
        glints: 1.2,
        flecks: 2,
        quartz: {
            core: [0.8, 0.9, 1.0],
            body: [0.45, 0.55, 0.72],
            absorb: [0.34, 0.24, 0.17],
            edge: [0.86, 0.93, 1.0],
            lamp: [0.95, 0.97, 1.0],
            veil: [0.86, 0.9, 0.98],
            env: { low: [0.022, 0.028, 0.036], high: [0.005, 0.007, 0.014], band: [0.05, 0.06, 0.072] },
            sun: [0.92, 0.96, 1.0],
            fanTint: [0.95, 0.98, 1.04],
        },
        sparks: [[0.88, 0.94, 1.0], [0.62, 0.8, 1.0]],
        extraMotes: {
            // Snow sifting down through the cavern, some of it close to the lens.
            motion: MOTE_MOTION.fall,
            shape: MOTE_SHAPE.flake,
            count: 90,
            size: 0.034,
            speed: 0.3,
            spread: 1.05,
            depth: 2.4,
            bokeh: 0.14,
            spin: 0.25,
            flutter: 0.3,
            colorA: [0.86, 0.92, 1.0],
            colorB: [0.66, 0.78, 1.0],
            gain: 0.42,
        },
        grade: {
            shadows: [0.92, 0.97, 1.08], highlights: [1.0, 1.0, 1.02], saturation: 1.0, contrast: 1.06,
        },
    },
]);

/**
 * The airs every mood passes through (stage/breath-airs.js), the mood's own look first. Each is a
 * state of the grotto's light and weather:
 *
 *   turn     the beam's angle, added to the mood's own (radians): the light's source moves
 *   white    the beam's colour (a multiplier): midday white, the gold of a low sun, a moon's silver
 *   air      the grotto's own dim light (a multiplier on its haze colours)
 *   spread   how wide the fan opens
 *   mist     how much mist lies on the floor and drifts between the crystals
 *   wet      how much of the floor stands under water (added to the pools' cover)
 *   after    how strongly the crystals glow on with the light they have drunk, at rest
 *   glints   how much dust sparkles in the light
 *   bloom    the lens's glow
 */
export const AIRS = Object.freeze([
    {
        id: 'clear',
        name: 'Clear Beam',
        turn: 0,
        white: [1, 1, 1],
        air: [1, 1, 1],
        spread: 1,
        mist: 1,
        wet: 0,
        after: 1,
        glints: 1,
        bloom: 0.3,
    },
    {
        id: 'mist',
        name: 'Rising Mist',
        turn: 0.04,
        white: [1, 1, 1],
        air: [1.3, 1.3, 1.25],
        spread: 0.9,
        mist: 2.3,
        wet: 0.05,
        after: 1.1,
        glints: 0.6,
        bloom: 0.37,
    },
    {
        id: 'low-sun',
        name: 'Low Sun',
        turn: 0.15,
        white: [1.0, 0.9, 0.72],
        air: [1.15, 0.98, 0.84],
        spread: 1.1,
        mist: 1.25,
        wet: -0.04,
        after: 0.8,
        glints: 1.6,
        bloom: 0.33,
    },
    {
        id: 'after-rain',
        name: 'After Rain',
        turn: -0.03,
        white: [0.96, 1.0, 1.02],
        air: [0.92, 1.05, 1.05],
        spread: 1.04,
        mist: 1.4,
        wet: 0.16,
        after: 1.2,
        glints: 0.8,
        bloom: 0.31,
    },
    {
        id: 'moonbeam',
        name: 'Moonbeam',
        turn: -0.1,
        white: [0.76, 0.87, 1.08],
        air: [0.74, 0.86, 1.18],
        spread: 0.86,
        mist: 0.8,
        wet: 0.03,
        after: 1.9,
        glints: 1.3,
        bloom: 0.3,
    },
]);

/**
 * The distant crystal field along the floor line: depth (hero distances), cell width (world
 * units), height range (cells), where clusters thin out (`gap`) and how long they are (`clump`).
 */
const FAR_FIELD = {
    d: 4.2, cell: 0.16, height: [0.7, 3.2], gap: 0.44, clump: 0.21, seed: 3.1,
};
/**
 * Points of rock hanging from the vault's lip: one in a cell (the near rock's units) or none
 * (`chance`: how many cells stay bare), its length and its girth at the root, all varied.
 */
const HANGING = {
    cell: 0.12, chance: 0.6, length: [0.03, 0.15], width: [0.016, 0.028], seed: 7.7,
};
/**
 * The giants: down the passage, quartz points as tall as a house lean out of the floor and across
 * each other, dim solid shapes deep in the haze. x as a fraction of the screen's half-width at
 * their depth, depth (hero distances), the longest point (world units), the cluster's lean and
 * spread (radians), how many points, seed. They stand clear of the fan, where the passage bends
 * away, the far one against the light of the chamber beyond.
 */
const GIANTS = [
    {
        x: -0.58, d: 3.9, size: 2.1, lean: 0.42, spread: 0.9, count: 3, seed: 83,
    },
    {
        x: -0.24, d: 5.8, size: 1.9, lean: -0.3, spread: 0.8, count: 2, seed: 113,
    },
];
/**
 * Floating crystals: angle and radius around the hero (ellipse units), depth z, size (the hero is
 * 1), spin (radians a second: slow enough that a facet takes seconds to pass through the light),
 * girth (1: the hero's proportions; less is a slender point, more a stout one). Five, spread in
 * depth and kept clear of the beam and of the hero's silhouette: two far and small high on either
 * side, one above the fan's upper edge, one in the fan (it fills with its colour as the fan opens),
 * and one near the lens on the left, well below the beam. Each wanders a little round its place.
 */
const SHARDS = [
    [1.08, 1.68, -2.6, 0.3, 0.03, 0.9], [0.52, 1.87, -1.3, 0.36, -0.035, 0.8], [-0.33, 0.93, 0.4, 0.4, 0.028, 1.05],
    [-2.82, 1.07, 0.9, 0.44, -0.03, 0.85], [2.16, 2.1, -3.2, 0.28, 0.04, 1.2],
];

/**
 * One quartz point as a painted silhouette: a hexagonal prism seen from the side (three faces)
 * closing to a point. `local` is (along the axis, across) in the crystal's own units; `root` is
 * where along the axis it starts to show. Returns (coverage, where across it a pixel is: -1..1 for
 * the three faces, how far up: 0 root … 1 tip, distance to the nearest face line). A real shader
 * function, emitted once and called by every point the grotto paints.
 */
const quartzShape = /* @__PURE__ */ Fn(([local, height, width, soft, root]) => {
    const along = local.x.toVar();
    // Quartz closes in a short pyramid: about as long as the prism is wide.
    const tip = width.mul(1.15);
    const y = local.y.abs();
    // Inside the prism's sides and under the two faces that close to the apex (negative past it).
    const inside = min(width.sub(y), height.sub(along).mul(width).div(tip).sub(y)).toVar();
    const half = width.mul(height.sub(along).div(tip).clamp(0, 1)).max(1e-4).toVar();
    const across = local.y.div(half).toVar();
    const cover = smoothstep(soft.negate(), soft, inside).mul(smoothstep(root.sub(0.1), root, along));
    const ridge = across.abs().sub(0.36).abs().mul(half);
    return vec4(cover, across, along.div(height).clamp(0, 1), ridge.min(inside.abs()));
}).setLayout({
    name: 'prism_quartz_shape',
    type: 'vec4',
    inputs: [
        { name: 'local', type: 'vec2' }, { name: 'height', type: 'float' }, { name: 'width', type: 'float' },
        { name: 'soft', type: 'float' }, { name: 'root', type: 'float' },
    ],
});

/**
 * Light a painted quartz point (`shape` from quartzShape). Its three faces see different things:
 * the face toward the beam catches white light and carries a specular streak, the far face takes
 * the fan's colour, and the face toward us shows the dark grotto through the glass. Dark at the
 * root, clearer toward the tip, and the termination catches the light.
 */
const quartzShade = /* @__PURE__ */ Fn(([shape, beamSide, fanLight, glow, soft, WHITE, GLASS, ICE]) => {
    const face = shape.y.mul(beamSide).toVar();
    const toBeam = smoothstep(0.3, 0.42, face);
    const toFan = smoothstep(0.3, 0.42, face.negate());
    const front = float(1).sub(toBeam).sub(toFan);
    const rise = shape.z.toVar();
    const lit = WHITE.mul(toBeam.mul(0.07).add(front.mul(0.012)).add(0.008)).mul(glow)
        .add(fanLight.mul(toFan.mul(0.75).add(front.mul(0.22)).add(toBeam.mul(0.08))));
    const body = GLASS.mul(rise.mul(rise).mul(1.4).add(0.35)).add(lit.mul(rise.mul(0.8).add(0.25)));
    const streak = exp(face.sub(0.72).pow2().mul(-70)).mul(rise.mul(0.6).add(0.3));
    const tipGlint = smoothstep(0.8, 0.97, rise);
    const edge = exp(shape.w.div(soft.mul(1.4)).pow2().negate());
    return body
        .add(WHITE.mul(streak.mul(0.05).add(tipGlint.mul(0.04))).mul(glow))
        .add(fanLight.mul(tipGlint.mul(0.6).add(streak.mul(0.3))))
        .add(ICE.mul(edge).mul(0.05).mul(glow))
        .add(fanLight.mul(edge).mul(0.5));
}).setLayout({
    name: 'prism_quartz_shade',
    type: 'vec3',
    inputs: [
        { name: 'shape', type: 'vec4' }, { name: 'beamSide', type: 'float' }, { name: 'fanLight', type: 'vec3' },
        { name: 'glow', type: 'float' }, { name: 'soft', type: 'float' }, { name: 'WHITE', type: 'vec3' },
        { name: 'GLASS', type: 'vec3' }, { name: 'ICE', type: 'vec3' },
    ],
});

/**
 * Dust glinting in the light: one mote in a few cells of `gq` (a layer's coordinates times the
 * cell count), each wandering slowly in its cell and twinkling over many seconds. Pure: emitted
 * once, called for the air's two dust layers and the rock's crystal flecks.
 */
const glintField = /* @__PURE__ */ Fn(([gq, seed, cells, px, time]) => {
    const cell = floor(gq).toVar();
    const h = hash22(cell.add(seed)).toVar();
    const wander = vec2(sin(time.mul(0.21).add(h.x.mul(40))), sin(time.mul(0.17).add(h.y.mul(50)))).mul(0.12);
    const at = h.mul(0.5).add(0.25).add(wander);
    const d = length(fract(gq).sub(at)).div(px.mul(cells)).toVar();
    const pick = smoothstep(0.88, 0.92, hash21(cell.add(seed.add(3))));
    const twinkle = sin(time.mul(h.x.mul(0.6).add(0.4)).add(h.y.mul(30))).mul(0.4).add(0.6);
    return exp(d.mul(d).mul(-0.45)).mul(pick).mul(twinkle);
}).setLayout({
    name: 'prism_glints',
    type: 'float',
    inputs: [
        { name: 'gq', type: 'vec2' }, { name: 'seed', type: 'float' }, { name: 'cells', type: 'float' },
        { name: 'px', type: 'float' }, { name: 'time', type: 'float' },
    ],
});

/**
 * One cell of a band of quartz points (a row on the floor, a fringe on the vault). Points grow
 * in clusters: a slow envelope along the band decides where a cluster stands and how tall it
 * grows, so the band reads as druses with gaps between them, never as a fence. Taller points lean
 * less, so every tip stays inside the two cells the caller draws. `wx` runs along the band in
 * cells; `wy` is the height above the band's root line in cells.
 */
function quartzCell(wx, wy, cell, spec, soft) {
    const c = cell.toVar();
    const r1 = hash21(vec2(c, spec.seed)).toVar();
    const r2 = hash21(vec2(c.mul(1.37), spec.seed + 4.1)).toVar();
    const r3 = hash21(vec2(c.mul(0.71), spec.seed + 8.3)).toVar();
    const cluster = smoothstep(spec.gap, spec.gap + 0.26, gnoise(vec2(c.mul(spec.clump), spec.seed))).toVar();
    const present = smoothstep(0.18, 0.24, r1).mul(smoothstep(0.02, 0.1, cluster));
    const giant = smoothstep(0.88, 0.92, r3).mul(0.7).add(1);
    const tall = mix(float(spec.height[0]), float(spec.height[1]), cluster.mul(r2.mul(0.6).add(0.4)))
        .mul(giant).toVar();
    const width = r3.mul(0.18).add(0.2);
    // Points in a druse fan out from its middle: lean away from where the envelope peaks.
    const slopeOut = gnoise(vec2(c.add(1).mul(spec.clump), spec.seed))
        .sub(gnoise(vec2(c.sub(1).mul(spec.clump), spec.seed)));
    const lean = slopeOut.mul(-2.2).add(r2.sub(0.5).mul(0.6));
    const tilt = lean.clamp(-1, 1).mul(float(0.42).div(tall.max(0.8)).min(0.55)).toVar();
    const rel = vec2(wx.sub(c.add(0.5).add(r1.sub(0.5).mul(0.3))), wy.add(0.15)).toVar();
    const axis = vec2(tilt.sin(), tilt.cos()).toVar();
    const local = vec2(dot(rel, axis), rel.x.mul(axis.y).sub(rel.y.mul(axis.x)));
    const shape = quartzShape(local, tall, width, soft, float(-0.5)).toVar();
    return { shape, mask: shape.x.mul(present) };
}

/**
 * The vault's hanging points at `x` along the lip: how much further down the rock reaches here.
 * A few slender cones, here and there, of different lengths and girths, each closing to a point;
 * none where the lip turns down into the walls. A point stands in the middle half of its cell and
 * is at most a quarter of a cell wide each way, so it never crosses into the next cell.
 */
function hangingPoints(x, toEdge) {
    const at = x.div(HANGING.cell).add(HANGING.seed).toVar();
    const h = hash22(vec2(floor(at), HANGING.seed)).toVar();
    const reach = mix(float(HANGING.length[0]), float(HANGING.length[1]), fract(h.x.mul(7.13)).pow2())
        .mul(step(HANGING.chance, h.x)).mul(fadeOut(0.6, 0.8, toEdge));
    const halfWidth = mix(float(HANGING.width[0]), float(HANGING.width[1]), fract(h.y.mul(5.3))).div(HANGING.cell);
    const off = float(1).sub(fract(at).sub(h.y.mul(0.5).add(0.25)).abs().div(halfWidth)).max(0).toVar();
    return reach.mul(off.mul(off.sqrt()));
}

/** A small deterministic generator, so a druse keeps its shape whatever else changes. */
function seeded(seed) {
    let state = seed * 0x9e3779b1;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * The points of one druse, radiating from a shared root: the middle ones longest, the outer ones
 * shorter and leaning further out. Sorted longest first, so shorter points are drawn in front.
 */
function drusePoints({
    size, lean, spread, count, seed,
}) {
    const rand = seeded(seed);
    return Array.from({ length: count }, (_, index) => {
        const t = (index + 0.2 + rand() * 0.6) / count;
        const middle = 1 - Math.abs(t - 0.5) * 2;
        const reach = size * (0.38 + 0.62 * middle ** 0.8) * (0.72 + 0.5 * rand());
        return {
            angle: lean + (t - 0.5) * spread + (rand() - 0.5) * 0.18,
            reach,
            width: reach * (0.12 + 0.07 * rand()) + size * 0.02,
            offset: (t - 0.5) * size * 0.42 + (rand() - 0.5) * size * 0.08,
        };
    }).sort((a, b) => b.reach - a.reach);
}

/**
 * Every point of a set of druses as two rows of records, in drawing order (druse by druse, longest
 * point first): (sin, cos of its lean, length, half-width) and (offset along the root line, the
 * druse's x as a fraction of the half-width, its depth, its haze). The shader walks them in one
 * loop, so a point's code is emitted once however many points the grotto has.
 */
function druseData(specs) {
    const lean = [];
    const place = [];
    specs.forEach((spec) => {
        const fog = spec.d ? 1 - Math.exp(-spec.d * 0.36) : 0;
        drusePoints(spec).forEach(({
            angle, reach, width, offset,
        }) => {
            lean.push(new THREE.Vector4(Math.sin(angle), Math.cos(angle), reach, width));
            place.push(new THREE.Vector4(offset, spec.x, spec.d ?? 1, fog));
        });
    });
    return { count: lean.length, lean: uniformArray(lean, 'vec4'), place: uniformArray(place, 'vec4') };
}

/**
 * The local frame of one druse point: `rel` is the pixel relative to the druse's root (y the way
 * its points grow), `lean` the point's record, `offset` where along the root line it stands. The
 * point's foot sits a little below the root line, so it grows out of the rock. Returns the pixel
 * relative to the foot (`from`) and the same turned into the point's own frame (`local`).
 */
const druseLocal = (rel, lean, offset) => {
    const from = rel.sub(vec2(offset, lean.z.mul(-0.08))).toVar();
    const local = vec2(from.x.mul(lean.x).add(from.y.mul(lean.y)), from.x.mul(lean.y).sub(from.y.mul(lean.x)));
    return { from, local };
};

/**
 * How far from its foot a druse point can paint: quartzShape (root 0) covers nothing unless the
 * pixel lies between -0.1 and length + 1.15 soft along the point and within half-width + soft
 * across it, and `local` is `from` turned. Beyond this radius the point's cover is exactly 0.
 */
const druseReach = (lean, soft) => lean.z.add(lean.w).add(0.1).add(soft.mul(2.5));

export function createCrystalWorld({ u, quality, mood = MOODS[0] }) {
    const { octaves } = quality;
    const c3 = (rgb) => vec3(...rgb);
    const airs = createAirs(AIRS.map((air) => ({ ...air })), { seconds: 64 });
    const A = airs.u;
    const WHITE = c3(mood.white).mul(A.white);
    const ICE = c3(mood.ice);
    const AIR_LOW = c3(mood.airLow).mul(A.air);
    const AIR_HIGH = c3(mood.airHigh).mul(A.air);
    const GLASS = c3(mood.glass);
    const STONE = c3(mood.stone);
    const FAN_TINT = c3(mood.fanTint);
    /** A painted quartz point, lit in this mood's colours. */
    const shadeQuartz = (shape, beamSide, fanLight, glow, soft) => {
        const tones = [WHITE, GLASS, ICE];
        return quartzShade(shape, beamSide, fanLight, glow, soft, ...tones);
    };
    // Phones (Low) and the lightest tier take fewer octaves where the eye cannot tell.
    const light2 = quality.detail < 0.6;
    // Every painted crystal point is data, walked by a loop in the shader (one copy of its code).
    const giants = druseData([...GIANTS].sort((a, b) => b.d - a.d));
    /** The chamber's rock, lit (the mood's stone, a little greyed). */
    const brightest = Math.max(...mood.stone);
    const stoneTone = mood.stone.map((channel) => channel / brightest);
    const WALL_ROCK = c3(stoneTone.map((channel) => (channel * 0.55 + 0.45 * 0.75) * 0.3));
    // The composition follows the screen's shape: set in update() from the extents.
    // A mood may bring the light in at its own angle (a low golden-hour sun comes in flatter).
    const beamAngle = mood.beamAngle ?? BEAM_ANGLE;
    const beamDir = uniform(new THREE.Vector2(Math.cos(beamAngle[0]), Math.sin(beamAngle[0])));
    const fanDir = uniform(new THREE.Vector2(Math.cos(beamAngle[0] - BEND[0]), Math.sin(beamAngle[0] - BEND[0])));

    /** The light's packed parameters, as fresh nodes for each shader that asks. */
    const light = () => {
        const b = u.breathSoft;
        const spread = mix(float(SPREAD[0]), float(SPREAD[1]), b).mul(A.spread).add(u.radiance.mul(0.13));
        const reach = mix(float(REACH[0]), float(REACH[1]), b);
        // Brighter as it fans: the in-breath feeds the light, the empty hold rests it.
        const gain = b.mul(1.0).add(0.32).add(u.crest.mul(0.095)).add(u.radiance.mul(0.28));
        return {
            fan: packFan(fanDir, spread, reach),
            look: packLook(float(BAND), float(0.012), gain),
            beam: packBeam(beamDir, float(0.011), float(0.075)),
            sky: packSky(b.mul(0.5).add(0.75), b.mul(0.8).add(0.3)),
        };
    };

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        const glow = u.breathSoft.mul(0.75).add(0.35).toVar();
        // How far the light has gathered back: 1 at rest, when the crystals' own glow is what shows.
        const after = float(1).sub(u.breathSoft).pow2().mul(A.after)
            .toVar();
        const { fan, look, beam } = light();
        const fanV = fan.toVar();
        const lookV = look.toVar();
        const beamV = beam.toVar();
        const beamSide = beamV.x.sign().negate().toVar();
        // Tall screens see more floor and more vault: the floor line sinks with the extra height.
        const horizon = float(-0.42).sub(u.ext.y.sub(1).mul(0.5)).toVar();
        const ground = float(0.55).add(u.ext.y.sub(1).mul(0.25)).toVar();
        // Where the floor passes under the hero plane: the fan's light lands here.
        const contact = horizon.sub(ground).toVar();
        const top = u.ext.y.sub(u.focus).toVar();
        const bottom = u.ext.y.negate().sub(u.focus).toVar();
        const { time } = u;

        // The hero plane: the crystal, the beam and the fan live here.
        const q = layer(p, u, 1).toVar();
        const fanLight = prismFan(q, fanV, lookV).mul(FAN_TINT).toVar();
        // The fan's light is never negative: where this is 0 there is none of it at all.
        const fanSum = fanLight.x.add(fanLight.y).add(fanLight.z).toVar();
        const rays = prismBeam(q, beamV).toVar();
        // Light scattered in the mist spreads the fan into a soft glow around its bands.
        const halo = prismHalo(q, fanV, lookV, float(6)).mul(FAN_TINT).toVar();
        const nearCrystal = exp(dot(q, q).mul(-1.6)).toVar();

        // The grotto's rock, close to the lens: the vault's lip and, down both sides of the frame,
        // the grotto's walls, one dark mass with a ragged inner edge, a few points of rock hanging
        // from the lip, and a cleft where the beam comes in. Where it stands is worked out first:
        // where it covers a pixel whole, nothing of the grotto behind it is painted.
        // The lip hangs at most 0.404 below lipBase (|fbm - 0.5| <= 0.72, ridged <= 1) and its points
        // at most HANGING.length[1] further; a wall's face stands at most 0.48 of the wall's scale
        // inside its base line. A pixel 0.1 further off than that is not rock and is too far off to
        // round the corner where vault and wall meet: its noise is not worked out there, and -1
        // stands in for how deep in the rock it is (the rock's weight comes out the same).
        const kq = layer(p, u, ROCK_K).toVar();
        const side = kq.x.abs().toVar();
        const toEdge = side.div(u.ext.x).toVar();
        const lipBase = float(0.04).add(smoothstep(0.32, 1.05, toEdge).pow(1.6).mul(0.78)).toVar();
        // A narrow screen has narrow walls.
        const wallScale = u.ext.x.div(1.78).clamp(0.5, 1).toVar();
        const wallBase = u.ext.x.mul(0.93).add(wallScale.mul(0.1)).toVar();
        const intoVault = float(-1).toVar();
        const intoWall = float(-1).toVar();
        If(top.sub(kq.y).lessThan(lipBase.add(0.504 + HANGING.length[1])), () => {
            const crests = ridged(vec2(kq.x.mul(3.2), 0.7), 3).toVar();
            const lip = lipBase.add(fbm(vec2(kq.x.mul(2.1), 3.1), light2 ? 3 : 4).mul(0.2))
                .add(crests.mul(crests).mul(crests).mul(0.16).mul(smoothstep(0.2, 0.6, toEdge)))
                .add(hangingPoints(kq.x, toEdge));
            intoVault.assign(lip.sub(top.sub(kq.y)));
        });
        If(side.greaterThan(wallBase.sub(wallScale.mul(0.48)).sub(0.1)), () => {
            // The walls bulge along their height and flare toward the floor.
            const bulge = fbm(vec2(kq.y.mul(1.6).add(kq.x.sign().mul(3.7)), 5.3), light2 ? 3 : 4);
            const foot = exp(kq.y.sub(bottom).div(0.55).pow2().negate());
            intoWall.assign(side.sub(wallBase.sub(bulge.mul(0.26).add(foot.mul(0.16)).mul(wallScale))));
        });
        // One mass: where vault and wall meet they round into each other.
        const meet = float(0.09).sub(intoVault.sub(intoWall).abs()).max(0).div(0.09);
        const intoRock = max(intoVault, intoWall).add(meet.mul(meet).mul(0.0225)).toVar();
        const cleft = float(0).toVar();
        If(intoRock.greaterThan(-0.005), () => {
            const kAlong = dot(kq, beamV.xy);
            const kAcross = kq.y.mul(beamV.x).sub(kq.x.mul(beamV.y));
            cleft.assign(fadeOut(0.05, 0.13, kAcross.abs().add(gnoise(vec2(kAlong.mul(6), 1.7)).sub(0.5).mul(0.07)))
                .mul(smoothstep(0.3, 0.7, kAlong.negate())));
        });
        const rock = smoothstep(-0.005, 0.005, intoRock).mul(float(1).sub(cleft)).toVar();

        // Dust motes glinting in a layer k (`cells` across a hero unit), and the rock's crystal flecks.
        const glints = (k, cells, seed) => glintField(layer(p, u, k).mul(cells), float(seed), float(cells), u.px, time);
        const col = vec3(0).toVar();
        If(rock.lessThan(1), () => {
            // The air: a cold teal haze down by the wet floor, deep indigo up in the vault.
            const sky = layer(p, u, 0.12).toVar();
            const lift = smoothstep(horizon.sub(0.3), top.add(0.3), sky.y).toVar();
            const hazeAt = vec3(
                sky.x.mul(0.8).add(time.mul(0.012)),
                sky.y.mul(1.5),
                time.mul(0.018).add(u.seed.mul(7.3)),
            );
            const haze = fbm3(hazeAt, 3)
                .toVar();
            const air = mix(AIR_LOW, AIR_HIGH, lift).mul(haze.mul(1.3).add(0.28)).toVar();
            // Far off, the grotto dissolves into a band of misty light along the floor line: depth.
            const farGlow = exp(sky.y.sub(horizon).sub(0.12).div(0.32).pow2()
                .negate());
            air.addAssign(AIR_LOW.mul(farGlow).mul(haze.add(0.4)).mul(0.9));
            air.addAssign(ICE.mul(nearCrystal).mul(0.05).mul(glow).mul(haze.add(0.5)));
            // With the fan gathered back the crystal's own light is what is left: a wide, quiet aura.
            air.addAssign(ICE.mul(exp(dot(q, q).mul(-0.7))).mul(after.mul(0.022)).mul(haze.add(0.6)));
            air.addAssign(WHITE.mul(rays.y).mul(0.035).mul(haze.mul(0.8).add(0.6)));
            air.addAssign(halo.mul(0.035).mul(haze.add(0.5)));
            // Where the passage vanishes, a chamber far off is lit: its light glows through the haze.
            const farOff = sky.sub(vec2(u.ext.x.mul(CHAMBER.bend), horizon.add(0.12))).div(vec2(0.5, 0.3));
            air.addAssign(AIR_LOW.mul(exp(dot(farOff, farOff).negate())).mul(haze.add(0.6)).mul(1.7));
            // What distant things dissolve into.
            const fogColor = air.toVar();

            // The chamber beyond the cave mouth (crystal-cave.js): its walls and vault where this
            // pixel's ray meets them. The floor and everything on it are painted only nearer than that.
            const wallDepth = chamberHit(p, horizon, u.ext).depth.toVar();
            // How much of this pixel the floor takes (where it lies nearer than the wall): where it takes
            // it whole, the wall is not worked out.
            const floorDepth = ground.div(horizon.sub(p.y).max(1e-3)).min(40).toVar();
            const floorCover = fadeOut(horizon.sub(u.px.mul(1.5)), horizon.add(u.px.mul(1.5)), p.y)
                .mul(smoothstep(0, 0.04, wallDepth.sub(floorDepth).div(wallDepth)))
                .toVar();
            If(floorCover.lessThan(1), () => {
                // The wall's own place, anchored to it as the camera breathes.
                const wq = layer(p, u, float(1).div(wallDepth)).toVar();
                const hit = chamberHit(wq, horizon, u.ext);
                const d = hit.depth.toVar();
                // How far behind the hero plane (world units), and where across and up the wall is.
                const beyond = d.sub(1).mul(6).toVar();
                const wx = wq.x.mul(d).toVar();
                const wy = wq.y.sub(horizon).mul(d).toVar();
                // Round the section from the top of the vault; the seam lies under the floor.
                const arc = atan(hit.across, hit.up).mul((CHAMBER.W + CHAMBER.H) / 2).toVar();
                // The crystal is the chamber's lamp: it hangs in the hero plane, above the eye line.
                const toLamp = vec3(wx.negate(), horizon.negate().sub(wy), beyond.negate()).toVar();
                const dist2 = dot(toLamp, toLamp).toVar();
                const inward = normalize(vec3(hit.across.div(hit.W).negate(), hit.up.div(hit.H).negate(), 0));
                const lambert = dot(inward, toLamp).mul(inverseSqrt(dist2)).max(0).toVar();
                const fall = float(1).div(dist2.mul(0.08).add(1)).toVar();
                // The rock's relief: it is broken into plates, longer along the passage than round it, so
                // they lie in ledges. Each plate is tilted its own way: one turned toward the lamp (the
                // crystal, nearer the hero plane) catches its light, one turned away holds the dark, and
                // the cracks between them are dark. Near the hero plane a few plates hold a short vein of
                // quartz. Far down the passage the haze has taken it all, and it is not drawn.
                const shade = float(0.62).toVar();
                const mineral = float(1).toVar();
                const vein = float(0).toVar();
                If(beyond.lessThan(26), () => {
                    // Broad swells of the rock, which also bend the cracks so no plate is a tile.
                    const swell = gnoise(vec2(arc.mul(0.9), beyond.mul(0.22)).add(2.3)).sub(0.5).toVar();
                    const plateAt = vec2(arc.mul(3.4), beyond.mul(0.3)).add(swell.mul(1.3)).add(4.1).toVar();
                    const plates = rockFacets(plateAt).toVar();
                    // The plate's own two hashes (its cell's): they tilt it and say where its middle is.
                    const plate = hash22(floor(plateAt).add(plates.zw)).toVar();
                    const tilt = fract(plate.mul(vec2(13.7, 7.9))).sub(0.5).toVar();
                    const near = fadeOut(10, 26, beyond).toVar();
                    // Close to the hero plane the stone has a grain, which chips the plates' edges.
                    const grain = float(0).toVar();
                    If(beyond.lessThan(12), () => {
                        grain.assign(gnoise(vec2(arc.mul(16), beyond.mul(4))).sub(0.5).mul(fadeOut(6, 12, beyond)));
                    });
                    const edge = plates.y.sub(plates.x).add(grain.mul(0.14)).toVar();
                    // A crack is about a pixel and a half wide wherever it lies; along it the rim of a
                    // plate leaning toward the lamp catches its light, and one leaning away is in shadow.
                    const crack = smoothstep(0, u.px.mul(d).mul(5).add(0.015), edge).toVar();
                    const rimBand = fadeOut(0, u.px.mul(d).mul(16).add(0.05), edge);
                    const lean = tilt.y.negate().add(tilt.x.mul(0.4)).toVar();
                    const facing = lean.mul(0.55).add(lean.mul(rimBand).mul(0.7)).add(swell.mul(1.1))
                        .add(grain.mul(0.7))
                        .add(0.55)
                        .saturate();
                    shade.assign(mix(shade, facing.mul(1.15).add(0.1).mul(crack.mul(0.4).add(0.6)), near));
                    // Some plates have crusted over with paler mineral.
                    mineral.assign(mix(float(1), fract(tilt.x.mul(5.3).add(tilt.y)).mul(0.5).add(0.72), near));
                    // A vein of quartz in some plates: a short streak through the plate's middle, about
                    // along its ledge, thin, and tapering to nothing at both ends well inside the plate
                    // (under a third of a cell long: a plate is about a cell). Near the hero plane only,
                    // where the light can reach it. Seen from a step back, a glint in the rock.
                    const toMiddle = plates.zw.add(plate.mul(0.8).add(0.1)).sub(fract(plateAt)).toVar();
                    const turn = plate.x.sub(0.5).mul(1.1);
                    const way = vec2(turn.sin(), turn.cos()).toVar();
                    const along = dot(toMiddle, way).div(0.15);
                    const taper = float(1).sub(along.mul(along)).max(0).toVar();
                    const across = toMiddle.x.mul(way.y).sub(toMiddle.y.mul(way.x));
                    const thin = u.px.mul(d).mul(2.2).add(0.004).mul(taper.mul(0.6).add(0.4));
                    vein.assign(exp(across.div(thin).pow2().negate()).mul(taper.mul(taper)).mul(step(0.62, plate.y))
                        .mul(crack)
                        .mul(fadeOut(5, 11, beyond)));
                });
                const lampLight = mix(ICE, WHITE, 0.35).mul(glow.add(after.mul(0.45))).toVar();
                const lit = lambert.mul(shade).toVar();
                const wall = WALL_ROCK.mul(mineral).mul(AIR_LOW.mul(2.4).add(lampLight.mul(lit.mul(fall).mul(1.5))))
                    .toVar();
                // Where the fan's sheet of light reaches the wall it lays the spectrum on the faces of the
                // rock that turn to the crystal, and its colours catch in the quartz veins.
                // (The fan's own light at this pixel stands for its light at the wall just behind.)
                const sheet = exp(beyond.mul(beyond).mul(-0.05)).toVar();
                wall.addAssign(fanLight.mul(sheet).mul(lit.mul(mineral)).mul(0.13));
                wall.addAssign(fanLight.mul(sheet).mul(0.7).add(lampLight.mul(fall).mul(0.07)).mul(vein));
                col.assign(mix(wall, fogColor, float(1).sub(exp(beyond.mul(-0.055)))));
            });

            // A rare event: a drop falls from the vault into a pool on the floor and rings spread from
            // where it lands (some six seconds in all; the visit's seed keeps its own timetable).
            const { period: dripEvery, chance: dripChance } = mood.drips ?? { period: 19, chance: 0.75 };
            const dripSalt = u.seed.mul(41.3).add(2.7);
            const drip = eventWindow(time, float(dripEvery), float(6), float(dripChance), dripSalt).toVar();
            const dripOn = drip.x.mul(u.life).toVar();
            // Where it lands: a floor point between the near druses and the far field. The rings are
            // drawn with the floor and the drop wherever it falls: each builds these for itself.
            const dripLanding = () => {
                const landDepth = mix(float(1.15), float(2.3), hash21(vec2(drip.z, 1.9))).toVar();
                const landX = hash21(vec2(drip.z, 4.4)).sub(0.5).mul(1.4).mul(u.ext.x.min(1.6))
                    .toVar();
                const landY = horizon.sub(ground.div(landDepth)).toVar();
                const fall = drip.y.div(0.3).saturate().toVar();
                const age = drip.y.sub(0.3).div(0.7).toVar();
                return {
                    landDepth, landX, landY, fall, age,
                };
            };

            // The floor: dark polished stone, wet in pools, seen in perspective. Its weight in the
            // grotto is exactly 0 from 1.5 px above the horizon up: skip it there.
            If(p.y.lessThan(horizon.add(u.px.mul(2))), () => {
                const below = horizon.sub(p.y).max(1e-3).toVar();
                const depth = floorDepth;
                const fq = layer(p, u, float(1).div(depth).min(2.2)).toVar();
                const gx = fq.x.mul(depth).toVar();
                const tone = fbm(vec2(gx.mul(1.1), depth.mul(1.1)), Math.max(3, octaves - 1)).toVar();
                const veinNoise = gnoise(vec2(gx.mul(2.3), depth.mul(2.3)).add(tone.mul(1.4))).sub(0.5);
                // Pale mineral veins, broken: they come and go with the stone's tone.
                const vein = exp(veinNoise.mul(veinNoise).mul(-700)).mul(smoothstep(0.45, 0.7, tone));
                // How much of the floor stands under water is the air's: after rain the pools join up.
                const pooled = fbm(vec2(gx.mul(0.45), depth.mul(0.6)).add(3.3), light2 ? 2 : 3).add(A.wet);
                const wet = smoothstep(0.42, 0.6, pooled).toVar();
                // A wet floor is a mirror at grazing angles (far away) and only glossy underfoot.
                const graze = float(1).sub(below.div(sqrt(below.mul(below).add(1)))).toVar();
                const graze2 = graze.mul(graze);
                // Pools are mirrors (more so at grazing angles); the dry stone between them is only glossy.
                const fresnelFloor = graze2.mul(graze2).mul(graze).toVar();
                const shine = mix(fresnelFloor.mul(0.35).add(0.03), fresnelFloor.mul(0.7).add(0.3), wet).toVar();
                // Reflections: the hero plane's light mirrored about where the floor passes beneath it,
                // the air and its glows about the horizon; ripples in the pools break them up.
                const ripple = gnoise(vec2(gx.mul(4), depth.mul(9).add(time.mul(0.15)))).sub(0.5).mul(0.035)
                    .mul(float(1).sub(wet.mul(0.6)));
                const mq = vec2(q.x.add(ripple), contact.mul(2).sub(q.y)).toVar();
                const mirrored = prismFan(mq, fanV, lookV).mul(FAN_TINT).mul(0.8)
                    .add(WHITE.mul(prismBeam(mq, beamV).x).mul(1.2))
                    .add(ICE.mul(exp(dot(mq, mq).mul(-1.6))).mul(0.1).mul(glow));
                const farMirror = vec2(q.x.add(ripple.mul(2)), horizon.mul(2).sub(q.y));
                const mirroredAir = mix(AIR_LOW, AIR_HIGH, smoothstep(horizon.sub(0.3), top.add(0.3), farMirror.y))
                    .mul(haze.mul(1.3).add(0.28))
                    .add(prismHalo(farMirror, fanV, lookV, float(6)).mul(FAN_TINT).mul(0.1))
                    .add(WHITE.mul(prismBeam(farMirror, beamV).y).mul(0.06));
                // Where the fan meets the floor it lands as moving rainbow caustics. They only carry the
                // fan's light where it lands: where either is exactly 0 they add 0, so skip them there.
                const landing = exp(depth.sub(1).pow2().mul(-1.4)).mul(smoothstep(0.35, 0.7, depth)).toVar();
                const fanFloor = vec3(0).toVar();
                If(fanSum.greaterThan(0).and(landing.greaterThan(0)), () => {
                    // Light through a slowly turning crystal lands as a web of bright, shifting ridges.
                    const cq = vec2(gx.mul(2.4), depth.mul(1.7)).toVar();
                    const warp = vec2(
                        gnoise(cq.mul(0.6).add(vec2(time.mul(0.05), 1.3))),
                        gnoise(cq.mul(0.6).add(vec2(5.2, time.mul(0.04)))),
                    ).sub(0.5).mul(1.4).toVar();
                    const crestA = ridged(cq.add(warp).add(vec2(time.mul(0.06), 0)), 2).toVar();
                    const crestB = ridged(cq.mul(1.6).sub(warp).add(vec2(3.3, time.mul(-0.05))), 2).toVar();
                    const a2 = crestA.mul(crestA);
                    const b2 = crestB.mul(crestB);
                    const caustics = a2.mul(a2).mul(1.1).add(b2.mul(b2).mul(0.7)).add(a2.mul(b2).mul(1.4))
                        .add(0.22)
                        .toVar();
                    // The wet facets keep the last colour as the fan withdraws.
                    fanFloor.assign(fanLight.mul(caustics).mul(landing).mul(u.release.mul(1.25).add(1.66)));
                });
                // The crystal lights the stone under it like a lamp: the floor's grain and veins show
                // round the middle of the grotto and are lost in the dark toward its sides.
                const lamp = glow.add(after.mul(0.4)).div(q.x.mul(q.x).add(depth.sub(1).pow2().mul(3)).mul(1.1).add(1));
                const floorBase = STONE.mul(tone.mul(1.3).add(0.35)).add(c3(mood.vein).mul(vein).mul(0.4))
                    .mul(float(1).sub(wet.mul(0.6)))
                    .mul(lamp.mul(lamp).mul(3.2).add(1))
                    .add(AIR_LOW.mul(0.25));
                // The crystal's glow pools on the floor beneath it.
                const pool = exp(q.x.mul(q.x).mul(-2.5).sub(depth.sub(1).pow2().mul(1.5))).mul(glow.add(after.mul(0.6)))
                    .mul(0.06);
                const floorColor = floorBase.add(fanFloor).add(ICE.mul(pool).mul(u.rest.mul(1.65).add(1)))
                    .add(mirrored.add(mirroredAir).mul(shine))
                    .toVar();
                // Each druse's outcrop stands on the floor: the stone is darker close under it, and
                // the wet floor on the lens's side of it holds the druse's own soft light, drawn out
                // toward us as a reflection in still water is.
                const shaded = float(0).toVar();
                const held = float(0).toVar();
                FLOOR_DRUSES.forEach((druse) => {
                    const dx = gx.sub(u.ext.x.mul(druse.x * druse.d)).div(druse.rock[0] * 0.62).toVar();
                    const dz = depth.sub(druse.d).div(druse.rock[1] * 0.16 + 0.03);
                    shaded.addAssign(exp(dx.mul(dx).add(dz.mul(dz)).negate()));
                    const nearer = float(druse.d).sub(depth).div(druse.d * 0.26);
                    held.addAssign(exp(dx.mul(dx).mul(-1.3)).mul(smoothstep(0.06, 0.3, nearer))
                        .mul(fadeOut(0.45, 1.5, nearer)));
                });
                floorColor.mulAssign(float(1).sub(shaded.min(1).mul(0.55)));
                floorColor.addAssign(ICE.mul(held).mul(shine.mul(0.7).add(0.3))
                    .mul(after.mul(0.2).add(glow.mul(0.07))));
                If(dripOn.greaterThan(0.002), () => {
                    const { landDepth, landX, age } = dripLanding();
                    // The rings, in floor units round the landing point: circles seen in perspective.
                    const rho = length(vec2(gx.sub(landX.mul(landDepth)), depth.sub(landDepth))).toVar();
                    const spread = age.max(0).mul(0.42).toVar();
                    const w = spread.mul(0.05).add(0.016).toVar();
                    const ringA = exp(rho.sub(spread).div(w).pow2().negate());
                    const ringB = exp(rho.sub(spread.mul(0.6)).div(w.mul(0.8)).pow2().negate()).mul(0.6);
                    const fade = float(1).sub(age).saturate().pow2()
                        .mul(smoothstep(0, 0.02, age));
                    floorColor.addAssign(mix(ICE, WHITE, 0.5).mul(ringA.add(ringB)).mul(fade).mul(0.16)
                        .mul(dripOn));
                });
                // Aerial perspective: the floor melts into the haze toward the horizon.
                floorColor.assign(mix(floorColor, fogColor, float(1).sub(exp(depth.mul(-0.16)))));
                // Where the ray meets the chamber's wall first, the wall stands there instead.
                col.assign(mix(col, floorColor, floorCover));
            });
            // The drop: a bead of light falling from the vault, drawn out by its speed.
            const dropGlow = vec3(0).toVar();
            If(dripOn.greaterThan(0.002), () => {
                const {
                    landX, landY, fall, age,
                } = dripLanding();
                const headY = mix(top.sub(0.1), landY, fall.mul(fall));
                const rel = p.sub(vec2(landX, headY)).toVar();
                const tail = fall.mul(0.035).add(0.006);
                const drop = exp(rel.x.div(u.px.mul(2.2)).pow2().negate())
                    .mul(exp(rel.y.max(0).div(tail).pow2().negate()))
                    .mul(exp(rel.y.min(0).div(0.004).pow2().negate()))
                    .mul(fadeOut(0.96, 1, fall));
                // A small splash of light where it lands.
                const splashAt = p.sub(vec2(landX, landY));
                const splash = exp(dot(splashAt, splashAt).div(0.00006).negate())
                    .mul(smoothstep(0, 0.05, age)).mul(fadeOut(0.1, 0.3, age));
                dropGlow.assign(mix(ICE, WHITE, 0.6).mul(drop.mul(1.3).add(splash.mul(0.9))).mul(dripOn));
            });

            // The distant crystal field, dissolving into the haze.
            {
                const row = FAR_FIELD;
                const rq = layer(p, u, 1 / row.d).toVar();
                const groundLine = horizon.sub(ground.div(row.d)).toVar();
                const wx = rq.x.mul(row.d).div(row.cell).add(row.seed).toVar();
                const wy = rq.y.sub(groundLine).mul(row.d).div(row.cell).toVar();
                const id = floor(wx).toVar();
                // A crystal may lean over its neighbour's cell: draw the nearer neighbour, then this one.
                const nearSide = fract(wx).lessThan(0.5).select(float(-1), float(1));
                const soft = u.px.mul(1.3).mul(row.d).div(row.cell).toVar();
                const fog = 1 - Math.exp(-row.d * 0.36);
                const inside = smoothstep(row.d * 0.97, row.d * 1.03, wallDepth).toVar();
                // A point is at most 5.44 cells tall and 0.38 wide and leans at most 0.53 rad, so it
                // covers only rows between -0.94 - soft / 2 and 5.48 + 1.65 soft: elsewhere its mask
                // is exactly 0, so skip both cells there.
                If(wy.greaterThan(soft.negate().sub(1.5)).and(wy.lessThan(soft.mul(2).add(6))), () => {
                    Loop(2, ({ i }) => {
                        const cell = id.add(nearSide.mul(float(1).sub(float(i))));
                        const { shape, mask } = quartzCell(wx, wy, cell, row, soft);
                        col.assign(mix(col, mix(shadeQuartz(shape, beamSide, fanLight, glow, soft), fogColor, fog), mask
                            .mul(inside)));
                    });
                });
            }
            // The giants, far to near. A point reaches at most its length and width (and a margin)
            // from its foot on the far floor: above horizon + 1.2 they paint nothing.
            If(p.y.lessThan(horizon.add(1.2)), () => {
                Loop(giants.count, ({ i }) => {
                    const lean = giants.lean.element(i).toVar();
                    const place = giants.place.element(i).toVar();
                    const dq = layer(p, u, float(1).div(place.z));
                    const root = vec2(u.ext.x.mul(place.y), horizon.sub(ground.div(place.z)));
                    const rel = dq.sub(root).mul(place.z).toVar();
                    const soft = u.px.mul(2.2).mul(place.z).toVar();
                    const { from, local } = druseLocal(rel, lean, place.x);
                    const span = druseReach(lean, soft);
                    If(dot(from, from).lessThan(span.mul(span)), () => {
                        const shape = quartzShape(local, lean.z, lean.w, soft, float(0)).toVar();
                        // So far off they are dim solid shapes, a little darker than the haze they stand
                        // in: the face toward the beam a shade lighter, a faint line of light down the
                        // edges, and a little of the light they drank glowing on at rest.
                        const toBeam = smoothstep(0.3, 0.42, shape.y.mul(beamSide));
                        const edge = exp(shape.w.div(soft.mul(1.6)).pow2().negate());
                        const solid = fogColor.mul(toBeam.mul(0.22).add(0.6))
                            .add(ICE.mul(edge.mul(glow.mul(0.006)).add(shape.z.mul(after.mul(0.008)))));
                        const inside = smoothstep(place.z.mul(0.97), place.z.mul(1.03), wallDepth);
                        col.assign(mix(col, solid, shape.x.mul(smoothstep(soft.negate(), soft, rel.y)).mul(inside)));
                    });
                });
            });
            // A low bank of mist lying on the wet floor, thickest along the far floor line: it veils
            // the far crystals and drifts slowly sideways, lit by the light that passes through it.
            // Where the bank has thinned to exactly 0 it leaves the colour as it is: skip it there.
            const rise = p.y.sub(horizon).toVar();
            const bank = exp(rise.max(0).div(mood.mist.rise).pow2().negate())
                .mul(exp(rise.min(0).div(0.3).pow2().negate()))
                .toVar();
            If(bank.greaterThan(0), () => {
                const bankQ = layer(p, u, 0.5).toVar();
                const roll = fbm3(vec3(
                    bankQ.x.mul(1.1).add(time.mul(0.035)).add(u.seed.mul(13)),
                    rise.mul(5).sub(time.mul(0.012)),
                    time.mul(0.02),
                ), light2 ? 2 : 3);
                const mist = smoothstep(0.3, 0.74, roll).mul(bank).mul(A.mist.mul(mood.mist.cover).mul(u.season.mul(0.48).add(0.78)).min(0.95)).toVar();
                const mistLight = c3(mood.mist.colour).mul(glow.mul(0.3).add(0.85)).add(halo.mul(0.25))
                    .add(WHITE.mul(rays.y).mul(0.05));
                col.assign(mix(col, mistLight, mist));
            });

            // Mist drifting between the crystals, lit by whatever light passes through it.
            const wq = layer(p, u, 0.6).toVar();
            const wispAt = vec3(wq.x.mul(1.3).add(time.mul(0.02)), wq.y.mul(2.4), time.mul(0.025).add(u.seed.mul(5.1)));
            const wisps = fbm3(wispAt, light2 ? 2 : 3);
            const veil = smoothstep(0.42, 0.78, wisps).mul(A.mist.mul(0.5).add(0.5)).toVar();
            col.addAssign(halo.mul(0.22).add(WHITE.mul(rays.y).mul(0.12)).add(ICE.mul(nearCrystal).mul(0.05).mul(glow))
                .add(AIR_LOW.mul(0.3))
                .mul(veil));
            col.addAssign(dropGlow);

            // The beam and the fan in the dusty air of the hero plane. Dust streams along the rays.
            // Below the line where the floor passes under the hero plane, the floor stands in front.
            const open = smoothstep(contact.sub(0.03), contact.add(0.03), q.y).toVar();
            // The dust only scatters the fan's light: where there is none, or the floor stands in
            // front, it adds exactly 0, so skip it there.
            If(fanSum.greaterThan(0).and(open.greaterThan(0)), () => {
                const along = dot(q, fanV.xy).toVar();
                const sideways = q.y.mul(fanV.x).sub(q.x.mul(fanV.y));
                const radius = length(q).toVar();
                const slope = sideways.div(along.max(0.05)).toVar();
                const dustAt = vec3(radius.mul(1.3).sub(time.mul(0.05)), slope.mul(9), time.mul(0.04));
                const dust = fbm3(dustAt, light2 ? 2 : 3).toVar();
                const streak = gnoise(vec2(slope.mul(48), radius.mul(0.35).sub(time.mul(0.02)))).toVar();
                const scatter = dust.mul(1.1).add(0.25).mul(streak.mul(0.7).add(0.65));
                col.addAssign(fanLight.mul(scatter).mul(0.62).mul(open));
            });
            // The same for the beam's dust: where its core and halo are both 0 it adds exactly 0.
            If(rays.x.add(rays.y).greaterThan(0), () => {
                const beamAlong = dot(q, beamV.xy);
                const beamAcross = q.y.mul(beamV.x).sub(q.x.mul(beamV.y));
                const beamDust = gnoise(vec2(beamAlong.mul(2.6).sub(time.mul(0.12)), beamAcross.mul(38))).mul(0.7)
                    .add(0.55);
                const beamGlow = u.breathSoft.mul(0.29).add(0.69).add(u.rise.mul(0.27));
                col.addAssign(WHITE.mul(rays.x.mul(1.3).add(rays.y.mul(0.07))).mul(beamDust).mul(beamGlow));
            });
            // The crystal's own glow on the air behind it (the bloom adds to this on tiers that have it).
            col.addAssign(ICE.mul(exp(dot(q, q).mul(-14))).mul(glow.mul(0.15).add(after.mul(0.07))));

            // Dust motes glinting wherever the light passes; where none passes they add exactly 0.
            If(fanSum.add(rays.x).add(rays.y).greaterThan(0).and(open.greaterThan(0)), () => {
                const sparkle = glints(1.15, 24, 1.3).add(glints(0.85, 38, 7.1).mul(0.7))
                    .mul(A.glints.mul(mood.glints));
                col.addAssign(fanLight.mul(1.6).add(WHITE.mul(rays.x.mul(1.2).add(rays.y.mul(0.4)))).mul(sparkle)
                    .mul(open));
            });
        });

        // The rock in front of it all: near black and grained. The light of the grotto comes from
        // its heart, behind this rock, so it wraps round the inner edge (and round the hanging
        // points) and lies on the swells of the rock's face that turn toward it: the vault and the
        // walls have form, and where the fan strikes the wall the rock takes its colours.
        If(rock.greaterThan(0), () => {
            const grain = fbm(kq.mul(5.5), light2 ? 2 : 3).toVar();
            const inside = intoRock.max(0).toVar();
            const reaching = halo.mul(0.12).add(WHITE.mul(rays.y.mul(0.6).add(rays.x.mul(0.25))))
                .add(ICE.mul(nearCrystal).mul(0.08).mul(glow))
                .add(ICE.mul(glow.add(after.mul(0.5))).mul(float(0.03).div(dot(kq, kq).mul(0.45).add(1))))
                .add(fanLight.mul(0.12))
                .add(AIR_LOW.mul(0.5))
                .toVar();
            // The lip is rough: light catches its bumps and misses the hollows between them.
            const rim = exp(inside.mul(-45)).mul(grain.mul(1.6).sub(0.25).saturate()).add(cleft.mul(0.7));
            // The light that wraps round the edge, and the crystal flecks that catch it, are gone
            // deeper in (under a ten-thousandth of the light there): work them out near the edge only.
            const edgeLight = float(0).toVar();
            If(inside.lessThan(0.7), () => {
                // The rock's face swells and hollows: a swell that falls away toward the heart of
                // the grotto faces its light.
                const toHeart = kq.negate().div(length(kq).max(0.2)).toVar();
                const swell = fbm(kq.mul(2.3).add(7.7), 3).toVar();
                const ahead = fbm(kq.add(toHeart.mul(0.07)).mul(2.3).add(7.7), 3);
                const facing = swell.sub(ahead).mul(9).add(0.42).saturate();
                const wrap = exp(inside.mul(-14)).mul(facing);
                const flecks = glints(ROCK_K, 64, 4.4).mul(exp(inside.mul(-12))).mul(mood.flecks ?? 1);
                edgeLight.assign(wrap.mul(0.4).add(flecks.mul(0.8)));
            });
            const rockColor = c3(mood.rock).mul(grain.mul(0.9).add(0.5))
                .add(reaching.mul(rim.mul(0.6).add(edgeLight).add(0.015)));
            col.assign(mix(col, rockColor, rock));
        });

        // The whole grotto breathes a little brighter on the in-breath.
        return col.mul(u.breathSoft.mul(0.12).add(0.94));
    })();

    // The crystal, the floating crystals and the floor's druses share one solid; all but the hero
    // take a lighter trace, and less of the beam's source, so no small facet lights all at once.
    const solid = createQuartzSolid();
    /** How far the light has gathered back: at rest the stones glow on with what they have drunk. */
    const rest = () => float(1).sub(u.breathSoft).pow2().mul(A.after);
    const sunTint = () => A.white;
    /** The grotto's air as a stone deeper in it sees it. */
    const haze = () => AIR_LOW.mul(u.breathSoft.mul(0.5).add(1.3));
    /**
     * The painted floor as a plane of the camera's world (crystal-cave.js, floorAt): its height
     * at depth z is x * (6 - z) / 6 + y. Set with the druses, when the screen's shape changes.
     */
    const floorCut = uniform(new THREE.Vector2(-0.28, -0.69));
    const crystalMaterial = createQuartzMaterial({
        u,
        solid,
        light,
        bounces: quality.detail >= 0.7 ? 3 : 2,
        dispersion: true,
        glow: 1,
        phantoms: true,
        exit: 0.3,
        stone: mood.quartz,
        glint: true,
        rest,
        sunTint,
    });
    const stoneMaterial = createQuartzMaterial({
        u,
        solid,
        light,
        bounces: 2,
        dispersion: quality.detail >= 0.7,
        glow: 0.35,
        lit: 0.5,
        stone: mood.quartz,
        source: 0.5,
        fire: { wide: 3.5, gain: 1.05 },
        edges: { width: 2.6, gain: 0.55 },
        haze: { colour: haze, per: 0.085 },
        rest,
        sunTint,
        floor: (z) => floorCut.x.mul(float(6).sub(z).div(6)).add(floorCut.y),
    });
    const rockMaterial = createRockMaterial({
        u,
        light,
        tone: {
            rock: c3(stoneTone.map((channel) => (channel * 0.4 + 0.6 * 0.75) * 0.13)),
            ice: ICE,
            white: WHITE,
            air: AIR_LOW,
            back: AIR_LOW.mul(6).add(ICE.mul(0.02)),
            fanTint: FAN_TINT,
        },
        haze: { colour: haze, per: 0.085 },
        rest,
        octaves: light2 ? 2 : 3,
    });
    const crystal = new THREE.Mesh(solid.geometry, crystalMaterial);
    const pose = new THREE.Group();
    // Leaning toward the light, the tip a little toward the viewer so its facets show.
    pose.rotation.set(0.22, 0, 0.32);
    pose.add(crystal);
    const shards = SHARDS.map(([angle, reach, z, size, , girth], index) => {
        const shard = new THREE.Mesh(solid.geometry, stoneMaterial);
        shard.scale.set(size * girth, size, size * girth);
        shard.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach, z);
        shard.rotation.set(index * 1.3, index * 0.7, index * 2.1);
        return shard;
    });
    const druses = createFloorDruses({
        quartz: solid.geometry, quartzMaterial: stoneMaterial, rockMaterial, detail: quality.detail,
    });
    // Crystals close to the lens rise into the bottom corners: the grotto has a near side.
    const nearCrystals = createNearCrystals({ quartz: solid.geometry, material: stoneMaterial });
    const group = new THREE.Group();
    group.add(pose, ...shards, druses.group, nearCrystals.group);
    // The floor's druses stand where the screen's shape puts the floor: placed when it changes.
    const placed = { x: 0, y: 0, focus: Number.NaN };

    const lens = { bloom: 0.3 };
    // Gentle rays from the crystal: the painted beam and fan carry the light; this only adds air.
    const shafts = {
        source: [0, 0, 1],
        radius: 0.3,
        strength: 0.3,
        threshold: 1.2,
        decay: 0.97,
        length: 0.7,
        tint: mood.white,
        breath: 0.6,
    };
    return {
        backdrop,
        objects: [group],
        motes: [
            {
                // Prismatic sparks around the stone: they fan out on the in-breath and gather back.
                motion: MOTE_MOTION.halo,
                count: 60,
                size: 0.014,
                spread: 0.9,
                depth: 1.6,
                bokeh: 0.12,
                colorA: mood.sparks[0],
                colorB: mood.sparks[1],
                gain: 0.55,
            },
            ...(mood.extraMotes ? [mood.extraMotes] : []),
        ],
        shafts,
        bloom: {
            strength: 0.3, radius: 0.65, threshold: 0.85, breath: 0.6,
        },
        grade: { vignette: 0.42, ...mood.grade },
        camera: { dolly: 0.04, drift: [0.03, 0.014], period: 60 },
        exposure: 1.0,
        update(frame) {
            const { time, ext, breathSoft } = frame;
            airs.update(frame.air, frame.seed);
            lens.bloom = airs.now.bloom;
            frame.tune(lens);
            const focus = u.focus.value;
            if (placed.x !== ext.x || placed.y !== ext.y || placed.focus !== focus) {
                placed.x = ext.x;
                placed.y = ext.y;
                placed.focus = focus;
                druses.place(ext, focus);
                nearCrystals.place(ext, focus);
                const lines = floorLines(ext);
                floorCut.value.set(lines.horizon + focus, -lines.ground - focus);
            }
            const tall = THREE.MathUtils.smoothstep(ext.y, 1.05, 1.9);
            // The air turns the light's source a little: the beam comes in steeper or flatter.
            const beam = THREE.MathUtils.lerp(beamAngle[0], beamAngle[1], tall) + airs.now.turn + (u.season.value - 0.5) * 0.075;
            const out = beam - THREE.MathUtils.lerp(BEND[0], BEND[1], tall);
            beamDir.value.set(Math.cos(beam), Math.sin(beam));
            fanDir.value.set(Math.cos(out), Math.sin(out));
            // Slow enough that a facet takes more than a second to pass through the light.
            crystal.rotation.y = time * 0.07;
            // The splinters keep to a ring that is wide on a wide screen and tall on a tall one; it
            // opens a little on the in-breath, as the light fans out, and gathers back on the out-breath.
            const open = 0.9 + 0.145 * breathSoft;
            const rx = (0.62 + 0.35 * (1 - tall)) * open;
            const ry = (0.5 + 0.55 * tall) * open;
            // A plain loop: this runs every frame, and a forEach with destructuring allocates.
            for (let index = 0; index < shards.length; index++) {
                const shard = shards[index];
                const row = SHARDS[index];
                const angle = row[0];
                const reach = row[1];
                const a = angle + Math.sin(time * 0.021 + index * 1.7) * 0.092;
                const bob = Math.sin(time * 0.22 + index * 2) * 0.016;
                shard.position.set(Math.cos(a) * reach * rx, Math.sin(a) * reach * ry + bob, row[2]);
                shard.rotation.y = time * row[4] + index;
            }
        },
    };
}
