/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Rainbow Terraces: the world.
 *
 * The eye stands on a travertine overlook at the edge of the high country with the sun low BEHIND
 * it. Ahead, the other half of the sky; left of the card the Spring Isle's white terraces and the
 * Mother Fall pouring into the Deep; right of the HUD the Twin Isle and its broken aqueduct; far off
 * the Far Gate and an archipelago in haze; below everything the Deep, bottomless, with the isles'
 * shadows converging on the antisolar point. Everything is built here and shared with the playground
 * effect (src/playground/effects/rainbow-terraces.effect.js), so what is iterated there ships.
 *
 * Parts (showOnlyParts names): sky, sea, cumulus, isles, falls, spray, pools, gliders, fx.
 *
 * What the board does to it:
 *   lock        a light-copy of the piece melts into a thread of light-water that a pool HOLDS
 *   hard drop   a straight jet, a double crown, the pool brims; the eye dips
 *   clear       each cleared row pours off both sides of the card; one surge down every fall per
 *               line; the oldest held colours RIDE DOWN the white falls as coloured ribbons
 *               (3 per line, all on four); two lines run the broken span and bank the flock; three
 *               raise a tower of spray with a bow standing in it
 *   combo       the gliders paint the bow, one stroke per link, until from this height it closes
 *               into a full circle; the secondary follows; the bows breathe, then sing
 *   four lines  the hush (the falls thin, the spray hangs, the gliders stop dead), then the glory
 *               opens at the tip of our own shadow, one ring per line, and the great pour
 *   perfect     the full circle: eight rings, the Far Gate's spillway (for the only time) and its
 *               arch filled with light, both bows drawn whole, the seven colours down every fall,
 *               the rays deep in the air, the bell's rings across the whole sea
 *   twist       the falls are wrung and a helix of light-water winds up the Mother Fall in the
 *               colour of the piece that turned; two gliders rise in a double helix, the colours turn
 *   B2B         the bow gets its twin (the light draws the secondary round, and it holds while
 *               back-to-backs follow); the pools stay brimming; the long-wing keeps station
 *   level up    the bell tolls the hour: rings open in the air round it, every pool rings, a flight
 *               of gliders sails out, and the light turns one place round the wheel
 *   game over   the dusk falls and stands (the light sinks, the falls thin to threads, the first
 *               stars come out, the birds go home, one low toll); the next run is its dawn
 * and the clock turns the same wheel by itself (HOUR_SECONDS per hour), in every mode.
 *
 * Beside the hours the AIR turns on a wheel of its own (rainbow-terraces-weather.js: fair, beams,
 * showers, crystal, mist), so an hour is never seen in the same weather twice running; the shadows
 * of the clouds behind the eye drift over the isles and the sea; and about every half minute
 * something happens by itself (a skein of the paper birds crosses the far sky, the rays surge,
 * the plume heaves, a veil of rain brings the bow out, the storm flickers, shooting stars cross
 * the night), and the bell tells each hour as the light walks into it.
 *
 * Fast play BUILDS (src/themes/shared/gameplay-surge.js): nothing an event starts is restarted
 * by the next. A quad while the glory stands feeds it (more rings, a longer hold, a deeper
 * opposition) instead of hushing the world again; the hush itself is only as deep as play is
 * cold (a quad in a fever inhales); the late perfect clear is a crown on the clear still playing
 * (eight rings, the Far Gate's spillway, a pillar of colour out of every held pool), never a
 * second hush; a cascade's waves each pour wider and brighter fronts and only one colour a line,
 * so the terraces are not emptied by the first wave; a back-to-back sends a second front down
 * every fall behind the first and throws a tower of spray; a pool still holding a colour lets it
 * ride down the falls before it takes a new one. And the heat of play is worn by the whole
 * world, never as a flash (every flash still asks the governor, and what it holds back glows on
 * in the terraces): warm, the water swells and the bow stands brighter in the rain; hot, the
 * falls run in spate, the plume climbs, the gliders quicken and the pools burn like jewels; in a
 * fever the cataract roars, the whole bow stands in the storm's rain at full colour, the plume
 * stands as a tower with the bow in it, and the flock wheels in ribbons of the colours played.
 */
import * as THREE from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import {
    DEG, approach, bakeOpticsLut, bakePuff, bakeSeaField, bakeSkyNoise, bakeStoneNoise, clamp, clamp01, fallPoint, hexToLinear,
    pieceLight, smooth,
} from './rainbow-terraces-core.js';
import { tierFor } from './rainbow-terraces-quality.js';
import {
    REST_RIG, bowPoint, fovForAspect, frameFor, nominalLayout, project, recutStrokes, unproject,
} from './rainbow-terraces-frame.js';
import {
    COLOUR_ROWS, HOUR_SECONDS, HourWheel, hourAt,
} from './rainbow-terraces-hours.js';
import {
    HAPPENINGS, airAt, airPlace, happeningAt, leanColours,
} from './rainbow-terraces-weather.js';
import {
    createFieldTexture, createLight, createLutTexture, createNoiseTexture, createSpriteTexture, tune,
} from './rainbow-terraces-tsl.js';
import { createSky } from './rainbow-terraces-sky.js';
import { createSea } from './rainbow-terraces-sea.js';
import { createCumulus, cumulusPlan } from './rainbow-terraces-cumulus.js';
import { PLAN, placePlan } from './rainbow-terraces-plan.js';
import { createIslesSteps, entryToWorld, outletAt } from './rainbow-terraces-isles.js';
import { createPools } from './rainbow-terraces-water.js';
import { GliderFlock } from './rainbow-terraces-flock.js';
import { createGliders } from './rainbow-terraces-gliders.js';
import {
    FALL_KIND, FALL_SLOT, FALL_SLOTS, HAIRLINES, HORSETAILS, PACKET_SLOTS, clearFall, createFallTable, createFalls, createPacketTable,
    fallHalfWidth, writeFall,
} from './rainbow-terraces-falls.js';
import {
    GLOW, SPRAY_ROLE, createGlows, createSpray,
} from './rainbow-terraces-fx.js';
import { EventEffects, LOCK, SPARKS } from './rainbow-terraces-events.js';
import { FlashGovernor } from './rainbow-terraces-flash.js';
import { boardFor } from './rainbow-terraces-composition.js';
import { applyCameraBreath } from '../shared/camera-breath.js';
import { drainSteps, stepClock } from '../shared/build-steps.js';
import { GameplaySurge, Swell } from '../shared/gameplay-surge.js';
import { prefersReducedFlashing } from '../../utils/photosensitivity.js';

export { REST_RIG, fovForAspect };

/** The parts a capture can show alone. */
/** The world's default seed. */
export const RAINBOW_TERRACES_SEED = 33;

/** The world's CPU bakes' arguments, by bake (build() and the worker loader share them). */
function bakeArgs(tier, seed) {
    return {
        sky: [tier.skyNoise, seed],
        stone: [tier.stoneNoise, seed + 1],
        optics: [tier.lutWidth],
        puff: [128],
        sea: [tier.seaField ?? 256, seed + 3],
    };
}

/**
 * Every CPU bake a world of this quality and seed builds from, as worker jobs: the theme hands them
 * to the shared bake worker before the build, so the build finds them in the bake cache.
 */
export function rainbowTerracesBakeJobs(quality = 'High', seed = RAINBOW_TERRACES_SEED) {
    return Object.entries(bakeArgs(tierFor(quality), seed)).map(([kind, args]) => ({ kind, args }));
}

/** A job's bake cache key, as the core's bakes name it (`rainbow-terraces:<kind>:<args>`). */
export const rainbowTerracesBakeKey = ({ kind, args }) => `rainbow-terraces:${kind}:${args.join(':')}`;

export const RAINBOW_TERRACES_PARTS = Object.freeze(['sky', 'sea', 'cumulus', 'isles', 'falls', 'spray', 'pools', 'gliders', 'fx']);

/** The scalar rows the shaders read (HOUR_SCALARS names → uniforms). */
const SCALAR_UNIFORMS = Object.freeze([
    'keyGain', 'twilight', 'polar', 'stars', 'milky', 'bowGain', 'bowSat', 'fogbow', 'bowRest', 'bowSunset', 'hearth',
    'gliderGlow', 'cloud', 'spray', 'shadowDepth', 'albedoSat', 'coulisse', 'term', 'cloudGain',
]);

/** Strokes the chain paints (7 primary + 5 secondary) and the cap of the dial. */
export const STROKES = 12;
export const DIAL_MAX = 13;
/** Casters (isle shadows across the Deep). */
export const CASTERS = 8;

/**
 * How a stroke's ends are ramped (radians of arc, half the ramp's width): the brush's head while
 * it paints, an end left in open sky (a brushed end of ~3.5°), an end joined to a painted
 * neighbour, and how far an end the card (or the frame) hides runs on under it.
 */
export const STROKE_END = Object.freeze({
    head: 0.013, free: 0.03, tight: 0.004, calm: 0.044, edge: 0.12,
});
/** Arc (radians) a neighbour's brush must cover before the joint it leaves pulls tight. */
export const JOIN_ARC = 0.05;
/** Seconds the brush's glint lingers on a stroke once it is laid. */
export const HEAD_FADE = 1.2;

/**
 * The convex outline (counter-clockwise) of frame points [[x, y], …], drawn `shrink` of the way
 * in toward its middle: a set piece's silhouette as the stroke cut treats it (a little inside its
 * true edge, so a stroke never stops short of where the bow shows).
 */
export function hullOf(points, shrink = 0) {
    if (points.length < 3) return null;
    const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of pts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
        lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
        const p = pts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
        upper.push(p);
    }
    let hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    // Clipped to a little round the frame (a vertex near the eye's plane projects far off it).
    const clipTo = (poly, inside, cut) => {
        const kept = [];
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % poly.length];
            if (inside(a)) kept.push(a);
            if (inside(a) !== inside(b)) kept.push(cut(a, b));
        }
        return kept;
    };
    for (const [axis, bound, keepBelow] of [[0, -0.1, false], [0, 1.1, true], [1, -0.1, false], [1, 1.1, true]]) {
        if (hull.length < 3) return null;
        hull = clipTo(
            hull,
            (q) => (keepBelow ? q[axis] <= bound : q[axis] >= bound),
            (a, b) => {
                const t = (bound - a[axis]) / (b[axis] - a[axis]);
                return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            },
        );
    }
    if (hull.length < 3) return null;
    const cx = hull.reduce((sum, p) => sum + p[0], 0) / hull.length;
    const cy = hull.reduce((sum, p) => sum + p[1], 0) / hull.length;
    return hull.map(([x, y]) => [x + (cx - x) * shrink, y + (cy - y) * shrink]);
}

/** How far a hidden end runs on (radians): none, under a set piece (or a card), out of the frame. */
const RUN_ON = Object.freeze([0, STROKE_END.calm, STROKE_END.edge]);

/**
 * The great pour's bow (a four-line clear) is drawn, never switched on: the light kindles where
 * the primary starts (the leg's foot in the falls' spray, where the leg climbing and the leg
 * plunging meet; a smile's left end) and runs round it both ways, reaching its farthest end
 * `draw` s after the pour (eased in over `kindle` s). Whole, it swells to `peak` over `swell` s,
 * holds, and from `fadeAt` s after the pour fades over `fade` s, back to what the chain painted.
 */
export const REVEAL = Object.freeze({
    draw: 2.4, kindle: 0.7, swell: 0.9, peak: 1.3, fadeAt: 6.5, fade: 2.8,
});
/**
 * Fresh paint behind a moving end: the band is a white thread there, opening into its colours
 * behind the brush (tsl.js strokeMask). It reaches back `span` s of the end's travel, and opens
 * over `settle` s once the end stops (`min`, `fastest`: radians, radians per second).
 */
export const FRESH = Object.freeze({
    span: 0.2, settle: 0.6, min: 0.01, fastest: 4,
});
/** Share of a stroke over which a link's light comes in while the pour's bow is fading. */
const ONSET = 0.12;
/**
 * The twin bow (a back-to-back; a perfect clear's crown): the light runs round the secondary from
 * its foot, whole `draw` s after it kindles (eased in over `kindle` s), burning at `peak`; from
 * `fadeAt` s it fades over `fade` s, back to what the chain painted (`crownFadeAt`: a crown's holds
 * longer). While it stands it lends the optics `dial` (Alexander's band deep between the two bows).
 */
export const TWIN = Object.freeze({
    draw: 1.5, kindle: 0.4, peak: 1.1, fadeAt: 4.4, fade: 2.4, crownFadeAt: 8.5, dial: 8.5, crownDial: 11.5,
});
/**
 * The run's end: the dusk falls over `fall` s (the light sinks and cools, the falls thin to
 * threads, the birds go home, the first stars come out) and stands until the next run, whose dawn
 * lifts it over `rise` s. `dim` what the lens keeps of the light at full dusk, `flow` of the falls.
 */
export const DUSK = Object.freeze({
    fall: 2.8, rise: 2.4, dim: 0.62, flow: 0.38, key: 0.5,
});
/** The seven colours a full circle runs down the falls (scene-linear, the bow read outside in). */
const SPECTRUM = Object.freeze([
    [1.0, 0.16, 0.12], [1.0, 0.42, 0.08], [1.0, 0.82, 0.12], [0.2, 0.9, 0.3], [0.1, 0.75, 0.95], [0.16, 0.3, 1.0], [0.6, 0.22, 0.95],
].map((c) => Object.freeze(c)));

function nearPanel(x, y, panel) {
    return panel && x > panel.x0 - 0.01 && x < panel.x1 + 0.01
        && y > panel.y0 - 0.01 && y < panel.y1 + 0.01;
}

function overInterface(x, y, layout) {
    if (nearPanel(x, y, layout?.hud)) return true;
    const cards = layout?.cards;
    for (let k = 0; k < (cards?.length ?? 0); k++) if (nearPanel(x, y, cards[k])) return true;
    return false;
}

/**
 * Seconds a stroke takes to paint; withdrawal spacing on a break (a long chain's bow lets go over
 * seconds, newest stroke first, never in a blink); the B2B grace.
 */
const STROKE_SECONDS = 1.0;
export const UNWIND_SECONDS = 0.6;
/**
 * The paint's own light, in the glow layer (metres out the bow's lights stand, behind the near isles;
 * seconds a laid stroke glitters; seconds the sweep runs along a bow that has just closed).
 */
const PAINT = Object.freeze({
    depth: 1600, glitter: 1.8, sweep: 1.3, glints: 16,
});
const B2B_GRACE = 4;
/** How far in front of the eye the lock's copy and the clear's sheets are drawn (metres). */
const NEAR_DEPTH = 42;
/** Pools released per line (FINAL §2.2). */
const RELEASE_PER_LINE = 3;
/** The hush before the four-line set piece (seconds) and the perfect clear's. */
const HUSH = 0.33;
const HUSH_PERFECT = 0.4;
/** The glory: when each ring opens (seconds after the hush ends), how long it holds. */
const GLORY_HOLD = 7.6;
/** Its first ring opens this long after it does, the next ones RING_GAP apart; at most RINGS. */
const RING_FIRST = 0.07;
const RING_GAP = 0.35;
export const GLORY_RINGS = 8;
/** Seconds it sinks into the mist over once its hold is done, and rises back over when fed. */
const GLORY_FADE = 4;
const GLORY_LIFT = 0.9;
/** The falls' slots (the Mother, the span, the Twin's horsetails, the far hairlines, the spillway). */
const SLOT = FALL_SLOT;

/** A hard drop's jet time (its light lands this long after the lock). */
const LOCK_JET = LOCK.jet;

/** Where on the Spring Isle's lowest lip the Mother Fall leaves (radians, + toward the leg). */
const MOTHER_BEARING = 0.62;
/**
 * The Mother Fall: how she leaves her lip (m/s), her width there (m) and how fast it grows (m/s),
 * the glass over her lip (s), her curtain's arc (rad); her life in shares of the drop the frame
 * shows (the sheet breaks into horsetails at `breakH` of it, they go to mist at `mistH`, and what
 * is drawn runs on to `tail` times the time it takes to fall it, so she never ends hard).
 */
const MOTHER = Object.freeze({
    v0: 5.2, width: 26, spread: 3.4, lipT: 1.0, form: 0.9, breakH: 0.38, mistH: 0.8, tail: 1.22,
});
/**
 * The span's fall (sheet-lite) and the Twin's horsetails, the same way, except that a thin fall
 * goes to mist above the frame's edge (it ends in a breath of spray, never runs out of the frame
 * like a cable), and a horsetail's drop is told over at most `most` seconds (a phone's tall frame
 * would draw it as a line). Each horsetail leaves at its own speed, so no two hang parallel.
 */
const SPAN = Object.freeze({
    v0: 3.0, width: 6.5, spread: 1.6, lipT: 0.6, form: 0.45, breakH: 0.25, mistH: 0.62, tail: 1.0, most: 7.5,
});
const HORSE = Object.freeze({
    v0: Object.freeze([1.3, 2.3, 1.7]), spread: 0.9, breakH: 0.2, mistH: 0.6, tail: 0.98, most: 6.5,
});
/**
 * The spray, per fall, by role: `h` the share of the visible drop it leaves from (0 the lip, 1
 * where the frame's lower edge cuts the fall), `share` of the spray's capacity, `across` how far
 * out from the centre line it starts (half-widths) and `out` how fast it billows out (m/s), its
 * `size` (m), `rise` and wind `drift` (m/s), `life` (s), `density`, and `bow` the promise of the bow
 * it carries at rest. The Mother's plume holds most of it; the Twin's threads only end in a breath.
 * The Mother's brink throws none (a real one throws little: her glass, her crest and her torn edges
 * tell it); the span's broken masonry does, beads riding down its corners with the water (`ride`).
 * The veil keeps to the curtain's open side, where it shows against the sky, a third of it out past
 * her edge (`past`).
 */
const SPRAY = Object.freeze({
    mother: [
        {
            role: SPRAY_ROLE.veil, share: 0.24, h: [0.12, 0.75], across: [0.6, 1.0], out: 0.4, size: [8, 15], rise: 0.25, drift: 0.6, life: [5, 8], density: 0.9, bow: 0.2, past: [1.0, 1.5],
        },
        {
            role: SPRAY_ROLE.plume, share: 0.36, h: [0.68, 1.05], across: [0, 1.0], out: 0.75, size: [6, 14], rise: 1.5, drift: 2.0, life: [5, 8], density: 1.3, bow: 0.25,
        },
    ],
    span: [
        {
            role: SPRAY_ROLE.lip, share: 0.03, h: [0.01, 0.06], across: [0.7, 1.05], out: 0.4, size: [1.5, 3], rise: 0, drift: 0.5, life: [1.6, 2.4], density: 1.2, bow: 0.05, ride: 0.8,
        },
        {
            role: SPRAY_ROLE.foot, share: 0.07, h: [0.55, 0.98], across: [0, 0.8], out: 0.45, size: [6, 11], rise: -0.6, drift: 0.6, life: [4, 7], density: 1.0, bow: 0.1,
        },
    ],
    horse: [
        {
            role: SPRAY_ROLE.foot, share: 0.06, h: [0.55, 0.95], across: [0, 0.8], out: 0.35, size: [4, 8], rise: -0.6, drift: 0.6, life: [4, 7], density: 0.9, bow: 0.08,
        },
    ],
});
/** Every emitter, flat (the fall's slot and its role), built once: nothing is allocated per frame. */
const SPRAY_EMITTERS = Object.freeze(Object.entries(SPRAY).flatMap(([name, roles]) => {
    const slots = name === 'horse' ? [FALL_SLOT.horse, FALL_SLOT.horse + 1, FALL_SLOT.horse + 2] : [FALL_SLOT[name]];
    return slots.flatMap((slot) => roles.map((e) => Object.freeze({ ...e, slot, mother: slot === FALL_SLOT.mother })));
}));
/**
 * What is thrown up out of the Mother's plume: a long hard drop's `swell` (the plume heaves a
 * little as the jet lands) and a three-line clear's `tower` (a column of spray with the bow
 * standing in it): how high (m), how long it stands (s), how much bow it adds (a tower asks the
 * flash governor first). Another one while one stands carries it on, never throws it again; under
 * reduced motion nothing is thrown, the plume only thickens, slowly.
 */
const SPRAY_BURST = Object.freeze({
    swell: Object.freeze({ height: 12, length: 2.4, bow: 0 }),
    tower: Object.freeze({ height: 55, length: 4.5, bow: 0.9 }),
    /** How many may stand at once (a tower and a quick run of drops on top of it). */
    most: 16,
});
/** Colours the fever's ribbons are drawn from: the last pieces played. */
const RECENT = 7;
/**
 * The Far Gate's spillway (a perfect clear): its life (s of fall: it breaks, goes to mist, and how
 * much is drawn), and how much faster than its water it unrolls.
 */
const SPILLWAY = Object.freeze({
    breakAt: 11, mistAt: 17, duration: 24, unroll: 2.2,
});
/** Columns across the frame the falls' lower edge is kept in (fallEdge). */
const FALL_EDGE_BINS = 64;
/**
 * How long a slice of a frame's solve and placing (applyFrameSteps) runs before it may yield (ms).
 * A first layout ran 18-22 ms in one task (the falls' life, the spray's fit, the clouds placed).
 */
const LAYOUT_SLICE_MS = 6;
/**
 * How much of the frame the spray may cover (screens: every puff's quad summed, the overdraw) for
 * a capacity: a tier with more puffs makes finer ones, never a heavier fill, and a layout that
 * brings the plume near (a phone, two boards) thins and shrinks its puffs to fit.
 */
export const sprayFill = (capacity) => 0.5 + capacity / 1100;

/** How the eye breathes at rest (degrees, seconds) and the bob (metres, seconds). */
const BREATH = Object.freeze({
    yaw: 0.15, yawPeriod: 47, pitch: 0.1, pitchPeriod: 61, bob: 0.4, bobPeriod: 9,
});
/** Pointer parallax (degrees per unit of pointer). */
const PARALLAX = Object.freeze({ yaw: 0.8, pitch: 0.4 });

/** Each piece's cells in its spawn orientation (centred, y up) for locks that carry no cells. */
const SPAWN_CELLS = Object.freeze({
    I: [-1.5, 0, -0.5, 0, 0.5, 0, 1.5, 0],
    O: [-0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5],
    T: [-1, -0.5, 0, -0.5, 1, -0.5, 0, 0.5],
    S: [0, 0.5, 1, 0.5, -1, -0.5, 0, -0.5],
    Z: [-1, 0.5, 0, 0.5, 0, -0.5, 1, -0.5],
    J: [-1, 0.5, -1, -0.5, 0, -0.5, 1, -0.5],
    L: [1, 0.5, -1, -0.5, 0, -0.5, 1, -0.5],
});

/** A clear's accent for its k-th line: two lines take the warm second, three alternate. */
function lineAccent(lines, k, accentA, accentB) {
    if (lines === 3) return k % 2 ? accentB : accentA;
    return lines === 2 ? accentB : accentA;
}

const frac = (x) => x - Math.floor(x);
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);

function createUniforms() {
    const rows = uniformArray(COLOUR_ROWS.map(() => new THREE.Vector4(0, 0, 0, 1)), 'vec4');
    const U = {
        rows,
        light: createLight(rows),
        time: uniform(0),
        key: uniform(new THREE.Vector3(0, 0.25, 0.97).normalize()),
        A: uniform(new THREE.Vector3(0, -0.25, -0.97).normalize()),
        bowDown: uniform(new THREE.Vector3(0, -1, 0)),
        bowRight: uniform(new THREE.Vector3(1, 0, 0)),
        /** R1, R2, Rfog (radians), dial (0..13, eased). */
        bow: uniform(new THREE.Vector4(42 * DEG, 51 * DEG, 39 * DEG, 0)),
        /** The storm wall: centre bearing, half width, base elevation, the core's height (rad). */
        shower: uniform(new THREE.Vector4(-0.3, 0.26, 0.17, 0.2)),
        showerAmt: uniform(0.85),
        rainfall: uniform(0),
        droplets: uniform(0),
        /**
         * The sky's calm zones, seen through the frame's own camera: its rows (screen units of the
         * frame's height, y down, centred) and two boxes (centre, half size): the cards' union and
         * the HUD. A negative half size is no box.
         */
        calmView: uniform(new THREE.Matrix3()),
        calmA: uniform(new THREE.Vector4(0, 0, -1, -1)),
        calmB: uniform(new THREE.Vector4(0, 0, -1, -1)),
        /** The sky's own numbers from the hour: the anticrepuscular rays' depth, the cirrus' cover. */
        rays: uniform(0),
        cirrus: uniform(0),
        /**
         * The Far Gate's hull in the sky (centre bearing, half width, top elevation: radians; w 1
         * when placed): the altocumulus deck keeps clear of it, so the gate stands on open sky.
         */
        gateSky: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** The light the forms are shaded in: the key turned by the hour (U.key stays −A). */
        shadeKey: uniform(new THREE.Vector3(0, 0.26, 0.97)),
        /** The Earth's shadow's terminator: A's level direction (xz), its rise, its height at the eye (m). */
        termLine: uniform(new THREE.Vector4(0, -1, 0, 0)),
        /** The widest free band of sky the altocumulus deck could lie in (frame widths): under
         * about a tenth it is not drawn at all (a deck squeezed to a cell reads as a sticker). */
        deckRoom: uniform(1),
        /**
         * 12 × (phi0, phi1, progress, fade), then 12 × (the link's r, g, b, its tint 0..1), then
         * 12 × the painted part's ends (start centre, start half width, end centre, end half
         * width: radians along the stroke from phi0), then 12 × the fresh paint behind the end
         * (how far back it reaches in radians, how live it is 0..1).
         */
        strokes: uniformArray(Array.from({ length: STROKES * 4 }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4'),
        /** The brush's head: φ, which bow (0, 1), strength, the way it paints (±1); its colour. */
        bowHead: uniform(new THREE.Vector4(0, 0, 0, 1)),
        bowHeadColour: uniform(new THREE.Vector4(1, 1, 1, 0)),
        /** The Mother Fall's spray against the Deep: bearing, half width, top, bottom elevation (rad). */
        sprayColumn: uniform(new THREE.Vector4(0, 0.05, -0.2, -0.6)),
        /**
         * How much of the chain's drops hang under the horizon: far down, and just under it (the
         * leg plan thins them toward the near Deep; the smile, all of it under the horizon, keeps them).
         */
        bowDeep: uniform(new THREE.Vector2(0.35, 0.7)),
        /** Glory: strength, reveal radius (deg), opposition boost, the opposition glow at rest. */
        glory: uniform(new THREE.Vector4(0, 0, 0, 1)),
        /** 12 × (pos.xyz, radius) (rgb, strength): held pools lighting the stone. */
        lamps: uniformArray(Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4'),
        /** 8 × (a.xyz, radius) (b.xyz, weight). */
        casters: uniformArray(Array.from({ length: CASTERS * 2 }, () => new THREE.Vector4(0, 0, 0, 0)), 'vec4'),
        falls: createFallTable(),
        packets: createPacketTable(),
        /** x packets alive, y, z, w unused. */
        counts: uniform(new THREE.Vector4(0, 0, 0, 0)),
        /** x the falls' rate, y their width (the hush thins them, the pour swells them). */
        flow: uniform(new THREE.Vector2(1, 1)),
        /** The bell's toll through every pool: x time it rang, y strength. */
        toll: uniform(new THREE.Vector2(-1e4, 0)),
        /**
         * The twists' wrings, two at once so a second never cuts the first: x water clock the
         * first began, y its strength; z, w the second's.
         */
        wring: uniform(new THREE.Vector4(-1e4, 0, -1e4, 0)),
        /** Radians per buffer pixel (things that must stay a few pixels across). */
        pixelAngle: uniform(0.001),
        drift: uniform(new THREE.Vector2(0, 0)),
        mistClock: uniform(0),
        waterClock: uniform(0),
        sprayClock: uniform(0),
        starTurn: uniform(0),
        /** The cloud sea's relief as the air leaves it (it heaves under a storm, lies flat in mist). */
        seaSwell: uniform(1),
        /** The stratus veils under the horizon as the air has them (a rising mist lifts and thickens them). */
        veilAmt: uniform(1),
        /** How deep the drifting shadows of the clouds behind the eye lie on the world (tsl.js cloudShadeAt). */
        cloudShadow: uniform(0.35),
    };
    SCALAR_UNIFORMS.forEach((name) => { U[name] = uniform(0); });
    return U;
}

export class RainbowTerracesWorld {
    /**
     * @param {object} p
     * @param {THREE.Scene} p.scene
     * @param {string} [p.quality='High']
     * @param {boolean} [p.capture=false]  deterministic capture (the eye does not breathe)
     * @param {number} [p.seed=33]
     * @param {number|null} [p.hour]       pin the wheel at a place (playground)
     * @param {number|null} [p.air]        pin the air's wheel at a place (playground)
     * @param {boolean} [p.happenings=true] let things happen by themselves (a capture may still them)
     * @param {object|null} [p.tune]       TUNE overrides (playground)
     */
    constructor({
        scene, quality = 'High', capture = false, seed = RAINBOW_TERRACES_SEED, hour = null, air = null, happenings = true,
        tune: overrides = null,
    } = {}) {
        tune(overrides);
        this.scene = scene;
        this.quality = quality;
        this.tier = tierFor(quality);
        this.capture = capture;
        this.seed = seed;
        this.U = createUniforms();
        this.root = new THREE.Group();
        this.root.name = 'rainbow-terraces-world';
        this.parts = {};
        this.textures = [];
        this.built = false;

        this.time = 0;
        this.flightClock = 0;
        this.wheel = new HourWheel();
        if (Number.isFinite(hour)) this.wheel.pin(hour);
        this.hour = hourAt(0, {});
        /**
         * The air on its own wheel (rainbow-terraces-weather.js), and what happens in it by itself:
         * the slot playing now, and the last slot whose one-shot (a flight, a heave of the plume)
         * has been fired.
         */
        this.airPin = Number.isFinite(air) ? air : null;
        this.air = airAt(this.airPin ?? 0, {});
        this.happenings = happenings !== false;
        this.happening = happeningAt(0, { night: 0, storm: 0, rays: false }, {});
        this.happenFired = -1;
        this.happenContext = { night: 0, storm: 0, rays: false };

        this.aspect = 16 / 9;
        this.viewport = { width: 1600, height: 900 };
        this.layout = null;
        this.frame = frameFor(this.aspect, null, {});
        this.placement = placePlan(this.frame, {});
        this.reduced = false;
        this.dip = { x: 0, v: 0 };

        // The chain.
        this.combo = 0;
        this.dial = 0;
        this.dialTarget = 0;
        this.links = Array.from({ length: STROKES }, () => [1, 1, 1]);
        this.linkShapes = new Array(STROKES).fill(null);
        this.lastLock = new Map(); // player → { rgb, shape }
        this.b2b = false;
        this.graceUntil = -1e4;
        /**
         * The great pour's bow (REVEAL): when it began to be drawn, when it fades, when a later
         * pour lifted it back (and the fade that was under way then), and which strokes it has laid.
         */
        this.revealAt = -1e4;
        this.revealFadeAt = -1e4;
        this.revealLiftAt = -1e4;
        this.revealLiftFrom = -1e4;
        this.revealLaid = new Uint8Array(7);
        this.trueBowAt = -1e4;
        /** The brush's head: where it last painted and when (the glint lingers a moment). */
        this.head = {
            phi: 0, bow: 0, sense: 1, rgb: [1, 1, 1], at: -1e4, dial: 0,
        };
        /** When each stroke was last laid whole (it glitters a moment), and when each bow closed. */
        this.laidAt = new Float64Array(STROKES).fill(-1e4);
        this.laid = new Float64Array(STROKES);
        /**
         * Each stroke's painting on the flight clock: when the chain began it, when it ended (laid
         * whole, or withdrawn before it was), and the progress it ended at. The glider that paints
         * it dives in from its flock at the start and flies home from the end.
         */
        this.paintFrom = new Float64Array(STROKES).fill(-1e4);
        this.paintTo = new Float64Array(STROKES).fill(-1e4);
        this.paintEnd = new Float64Array(STROKES).fill(1);
        /** 1 where the pour's light laid the stroke: it glitters in the light's colour, not a link's. */
        this.glitterKey = new Uint8Array(STROKES);
        this.closedAt = [-1e4, -1e4];
        /** Each end's last place along its stroke, when it last moved and how fast (FRESH). */
        this.fresh = {
            key: null,
            reach: new Float64Array(STROKES),
            at: new Float64Array(STROKES).fill(-1e4),
            speed: new Float64Array(STROKES),
        };

        // The set pieces.
        /** Every flare asks first (WCAG 2.3.1: at most 3 onsets a second, a luminance allowance). */
        this.flashes = new FlashGovernor();
        /**
         * The hush before a quad: when, how long, and how deep (1 from cold; the hotter play runs
         * the shallower it is, so a quad mid-fever inhales instead of stopping the world). `rings`
         * mirrors the glory's.
         */
        this.hush = {
            at: -1e4, length: HUSH, rings: 0, perfect: false, depth: 1,
        };
        /**
         * The glory standing at the tip of our shadow: when it opened, when each ring opens, until
         * when it holds (a quad or a crown while it stands feeds it: more rings, a longer hold,
         * rising back if it had begun to sink), and the governed flare it still owes.
         */
        this.glory = {
            openAt: -1e4,
            rings: 0,
            ringAt: new Float64Array(GLORY_RINGS).fill(Infinity),
            holdUntil: -1e4,
            liftAt: -1e4,
            liftFrom: -1e4,
            flareAt: Infinity,
            flareStrength: 0.8,
        };
        /** The opposition glow round the glory: every quad and crown adds to what still burns. */
        this.oppose = new Swell({
            attack: 0.3, release: 2.6, ceiling: 2.1, knee: 1.8,
        });
        this.pourAt = -1e4;
        this.spillwayAt = -1e4;
        /** Spray thrown out of the Mother's plume, waiting for the next frame (kind, when, scale). */
        this.sprayQueue = [];
        /** The broken span pours broad after a clear of two lines: every one adds to the pour. */
        this.span = new Swell({
            attack: 0.25, release: 1.6, ceiling: 1.8, knee: 1.25,
        });
        /** What the flash governor held back still lights the terraces (a glow, never a flash). */
        this.kindle = new Swell({
            attack: 0.15, release: 1.8, ceiling: 1.2, knee: 0.8,
        });
        /** The rays' surge at a set piece (a four-line clear, a crown, a new level): added to the air's. */
        this.beams = new Swell({
            attack: 0.6, release: 3.0, ceiling: 1.1, knee: 0.8,
        });
        /**
         * The twin bow (TWIN): a back-to-back draws the secondary round behind the primary, a comet
         * of light on each stroke; it holds on while back-to-backs follow, then fades to what the
         * chain had painted. A perfect clear's crown draws it too and holds it longer.
         */
        this.twinAt = -1e4;
        this.twinFadeAt = -1e4;
        this.twinLiftAt = -1e4;
        this.twinLiftFrom = -1e4;
        this.twinLaid = new Uint8Array(5);
        /** The full circle (a perfect clear's crown): when it began (the Far Gate's light, the run of colour). */
        this.fullAt = -1e4;
        this.fountainAt = -1e4;
        this.partingAt = -1e4;
        this.restartAt = -1e4;
        /**
         * The run's end and the next one's dawn (DUSK): `ended` from a game over until the next run
         * (or the mode's end), when the dusk fell, when the dawn began and how deep the dusk stood then.
         */
        this.ended = false;
        this.duskAt = -1e4;
        this.dawnAt = -1e4;
        this.duskFrom = 0;
        this.dusk = 0;
        /** Back-to-backs in a row: each throws a taller tower. */
        this.b2bRun = 0;
        /** The terraces overflowing in spate (spill): what has built up toward the next, and where. */
        this.spillDue = 0;
        this.spillNext = 0;
        this.oppRest = 1;
        /**
         * How hot play runs (src/themes/shared/gameplay-surge.js), sampled once a frame, and what
         * the world wears for it: warm, hot and fever, each 0..1 (calm is the world as it was).
         */
        this.surge = new GameplaySurge();
        this.heat = {
            punch: 0, level: 0, fever: 0, stage: 0,
        };
        this.look = {
            warm: 0, hot: 0, fever: 0, punch: 0,
        };
        /** The last pieces played (their light), for the fever's ribbons; `recentN` how many. */
        this.recent = Array.from({ length: RECENT }, () => [1, 1, 1]);
        this.recentNext = 0;
        this.recentN = 0;
        this.recentView = null;
        /** How bright the terraces' pools burn (sampleHeat). */
        this.jewel = 1;

        // What the pools hold (index = pool slot).
        this.poolSlots = [];
        this.held = [];
        /** How many packet slots have ever been written since the last seek (the shader's loop). */
        this.packetUsed = 0;
        this.fallCpu = [];

        this.post = {
            flash: 0,
            iris: 1,
            bloomBoost: 0,
            thin: 0,
            glow: 0,
            exposure: 1,
            hush: 0,
            gradeShadow: [0.93, 0.98, 1.09],
            gradeLight: [1.05, 1.01, 0.94],
            flare: [0.5, 0.5, 0.2, 0],
            flareTint: [1, 0.95, 0.85],
        };
        this.scratch = {
            a: [0, 0, 0], b: [0, 0, 0], c: [0, 0, 0], rgb: [0, 0, 0], p: { x: 0, y: 0, front: false },
        };
        this.trails = null;
    }

    /** Bake, build every part, add them to the scene. Returns this. */
    build() {
        drainSteps(this.buildSteps());
        return this;
    }

    /**
     * The build as steps, a part (an isle) to a step: run at once by build(), or with a breath
     * between steps while the theme comes in (shared/build-steps.js), so no single task holds the
     * page for the whole build. The same parts in the same order.
     */
    * buildSteps() {
        const { tier, U } = this;
        const args = bakeArgs(tier, this.seed);
        const noise = createNoiseTexture(bakeSkyNoise(...args.sky), tier.skyNoise, 'rainbow-terraces-sky-noise');
        const stone = createNoiseTexture(bakeStoneNoise(...args.stone), tier.stoneNoise, 'rainbow-terraces-stone-noise');
        const lut = createLutTexture(bakeOpticsLut(...args.optics), tier.lutWidth);
        const puff = createSpriteTexture(bakePuff(...args.puff), 128, 'rainbow-terraces-puff');
        const [seaSize] = args.sea;
        const sea = createFieldTexture(bakeSeaField(...args.sea), seaSize, 'rainbow-terraces-sea-field');
        this.textures.push(noise, stone, lut, puff, sea);
        this.tex = {
            noise, stone, lut, puff, sea,
        };
        yield 'textures';

        this.parts.sky = createSky({ tier, U, tex: this.tex });
        this.root.add(this.parts.sky.mesh);
        yield 'sky';
        this.parts.sea = createSea({ tier, U, tex: this.tex });
        this.root.add(this.parts.sea.mesh);
        this.parts.cumulus = createCumulus({ tier, U, tex: this.tex });
        this.root.add(this.parts.cumulus.mesh);
        yield 'sea and cumulus';
        this.parts.isles = yield* createIslesSteps({
            plan: PLAN, tier, U, tex: this.tex,
        });
        this.parts.isles.meshes.forEach((m) => this.root.add(m));
        yield 'isles';
        this.parts.pools = createPools({ capacity: tier.pools, U, tex: this.tex });
        this.root.add(this.parts.pools.mesh);
        this.held = Array.from({ length: tier.pools }, () => ({
            at: -1e4, rgb: [1, 1, 1], released: true, releasedAt: -1e4, silent: false,
        }));
        this.flock = new GliderFlock(tier.gliders, this.seed);
        this.parts.gliders = createGliders({ capacity: tier.gliders, U });
        this.root.add(this.parts.gliders.mesh);
        for (let i = 0; i < FALL_SLOTS; i++) clearFall(U.falls, i);
        this.parts.falls = createFalls({ tier, U, tex: this.tex });
        this.root.add(this.parts.falls.mesh);
        yield 'falls';
        this.parts.spray = createSpray({ capacity: tier.spray, U, tex: this.tex });
        this.parts.spray.meshes = [this.parts.spray.mesh];
        this.root.add(this.parts.spray.mesh);
        const glows = createGlows({ capacity: tier.glows, U });
        this.parts.fx = { glows, mesh: glows.mesh, dispose: () => glows.dispose() };
        this.root.add(glows.mesh);
        this.effects = new EventEffects({
            threads: tier.threads, droplets: tier.droplets, crowns: 16, sheets: 48,
        });
        this.trails = Array.from({ length: tier.gliders }, () => ({
            pts: new Float32Array(tier.trailSamples * 3), n: 0, head: 0,
        }));

        this.scene.add(this.root);
        yield* this.applyFrameSteps();
        this.applyHour(0);
        this.built = true;
    }

    bindCamera(camera) {
        this.camera = camera;
        camera.near = REST_RIG.near;
        camera.far = REST_RIG.far;
        camera.fov = this.frame.vfov;
        camera.updateProjectionMatrix();
    }

    /** Draw only the named parts (capture flag). */
    showOnlyParts(names) {
        const keep = new Set(names || RAINBOW_TERRACES_PARTS);
        Object.entries(this.parts).forEach(([name, part]) => {
            const on = keep.has(name);
            (part.meshes || [part.mesh]).forEach((m) => { if (m) m.visible = on; });
        });
    }

    setViewport(width, height, aspect) {
        drainSteps(this.setViewportSteps(width, height, aspect));
    }

    /**
     * `setViewport` as steps (applyFrameSteps): the theme's first layout of a build breathes
     * between them. Nothing else may touch the world until they have all run.
     */
    * setViewportSteps(width, height, aspect, clock) {
        this.viewport.width = width;
        this.viewport.height = height;
        const a = Number.isFinite(aspect) && aspect > 0 ? aspect : width / Math.max(1, height);
        this.aspect = a;
        yield* this.applyFrameSteps(clock);
    }

    /** The live layout rects (screen fractions) or null (menus, boot): the frame is re-solved. */
    setLayout(rects, aspect) {
        this.layout = rects || null;
        if (Number.isFinite(aspect) && aspect > 0) this.aspect = aspect;
        this.applyFrame();
    }

    setReducedMotion(on) {
        this.reduced = Boolean(on);
        // The governor's reduced mode (a flash becomes a glow) also serves Reduce flashing.
        this.flashes.setReducedMotion(this.reduced || prefersReducedFlashing());
    }

    /** Solve the frame and write everything that follows from it. */
    applyFrame() {
        drainSteps(this.applyFrameSteps());
    }

    /**
     * `applyFrame` as steps: the same writes in the same order, yielding between its pieces (the
     * solve, the clouds, the isles placed, the strokes' cut, the falls, the spray's fit, the pools)
     * once a slice has run LAYOUT_SLICE_MS. A world's first solves ran 18-22 ms each, in the same
     * task as the end of the build and the theme's first resize (2026-10-31).
     */
    * applyFrameSteps(clock = stepClock(LAYOUT_SLICE_MS)) {
        const f = frameFor(this.aspect, this.layout, this.frame);
        const { U } = this;
        U.A.value.set(f.A[0], f.A[1], f.A[2]);
        U.key.value.set(-f.A[0], -f.A[1], -f.A[2]);
        U.bowDown.value.set(f.basis.down[0], f.basis.down[1], f.basis.down[2]);
        U.bowRight.value.set(f.basis.right[0], f.basis.right[1], f.basis.right[2]);
        U.bow.value.x = f.R1;
        U.bow.value.y = f.R2;
        U.bow.value.z = f.Rfog;
        // In a smile frame A sits just under the card: its glow at rest is halved there.
        this.oppRest = f.plan === 'smile' ? 0.45 : 1;
        U.glory.value.w = this.oppRest;
        // The storm wall stands behind the bow's leg, its dark core between the Mother Fall and the
        // card (the bow and the white falls burn against it), its heart rising past the tower's
        // crown, its flank behind the Spring Isle lifted to a lit veil; the world's cumulus tower in
        // front of it is the storm's crown. Its heart never hides behind the card. A smile frame
        // shows only a strip of sky: there the storm stands small beside the Spring Isle (frame
        // x 0.1), its top under the frame's edge, its rain a narrow veil.
        const smile = f.plan === 'smile';
        const bearingAt = (x, y) => {
            const d = unproject(x, y, f.cam, [0, 0, -1]);
            return { bearing: Math.atan2(d[0], -d[2]), el: Math.asin(Math.max(-1, Math.min(1, d[1]))) };
        };
        if (smile) {
            // (Its body would only be a slab on the top edge: the rain falls from above the frame.)
            U.shower.value.x = bearingAt(0.1, f.horizon).bearing;
            U.shower.value.y = 0.12;
            U.shower.value.z = Math.max(0.01, bearingAt(0.1, 0.01).el);
            U.shower.value.w = 0;
        } else {
            const foot = bearingAt(Math.min(0.9, Math.max(0.05, f.foot.x)), f.horizon).bearing;
            const card = bearingAt(f.free?.left ?? 0.4, f.horizon).bearing;
            U.shower.value.x = Math.min(foot + 3 * DEG, card - 0.3 * 0.4);
            U.shower.value.y = 0.3;
            U.shower.value.z = 0.06;
            U.shower.value.w = 0.26;
        }
        this.showerScale = smile ? 0.4 : 1;
        // Where the frame stands the wall: the air walks it a little off this (applyHour).
        this.showerBase = U.shower.value.x;
        U.showerAmt.value = (this.showerHour ?? 0.85) * this.showerScale;
        if (clock.due()) {
            yield 'solve';
            clock.restart();
        }
        this.writeCalm(f);
        U.bowDeep.value.set(f.plan === 'smile' ? 0.9 : 0.35, f.plan === 'smile' ? 0.9 : 0.7);
        if (this.camera) {
            this.camera.fov = f.vfov;
            this.camera.updateProjectionMatrix();
        }
        U.pixelAngle.value = (f.vfov * DEG) / Math.max(1, this.viewport.height);
        placePlan(f, this.placement);
        this.parts.cumulus?.place(f, U.shower.value.x, this.placement);
        // ── The sky's own: the Far Gate's hull as the dome sees it ──
        {
            const g = this.placement.gate;
            const p = PLAN.gate;
            if (g) {
                const dist = Math.hypot(g.pos[0], g.pos[2]) || p.dist;
                U.gateSky.value.set(
                    g.bearing,
                    Math.atan((p.width * g.scale) / 2 / dist),
                    Math.atan((g.pos[1] + (p.height - p.sink) * g.scale) / dist),
                    1,
                );
            } else {
                U.gateSky.value.set(0, 0, 0, 0);
            }
            U.deckRoom.value = this.deckRoom(f);
        }
        if (this.parts.isles) this.parts.isles.place(this.placement);
        if (clock.due()) {
            yield 'placed';
            clock.restart();
        }
        // The strokes are cut again round what stands in front of the bows, now it is placed: no
        // link paints an arc the player cannot see (once per solve: the same screen and rects keep
        // the solve, its plan and its cut).
        if (this.cutFor !== f.solvedFor || !f.solvedFor) {
            recutStrokes(f, this.layout, this.bowHides(f));
            this.cutFor = f.solvedFor;
        }
        const rows = U.strokes.array;
        for (let i = 0; i < STROKES; i++) {
            const s = i < 7 ? f.strokes1[i] : f.strokes2[i - 7];
            rows[i].x = s ? s.phi0 : 0;
            rows[i].y = s ? s.phi1 : 0;
        }
        if (clock.due()) {
            yield 'strokes';
            clock.restart();
        }
        if (this.parts.falls) yield* this.writeStaticFallsSteps(clock);
        this.placeSprayColumn();
        if (this.parts.pools && this.parts.isles) this.placePools();
        this.flock?.setThermals(this.placement.thermals);
        this.bowInfo = {
            A: f.A,
            basis: f.basis,
            R1: f.R1,
            R2: f.R2,
            strokes: [...f.strokes1, ...f.strokes2],
            dial: 0,
            links: this.links,
            paintFrom: this.paintFrom,
            paintTo: this.paintTo,
            paintEnd: this.paintEnd,
        };
    }

    /**
     * What stands in front of the bows on screen, for the stroke cut (frame.js recutStrokes): the
     * Spring Isle and the overlook's parapet (each its outline from its own vertices, as placed),
     * and the congestus tower behind the isle (its sunlit cloud shows no bow). Frame polygons.
     */
    bowHides(f) {
        const hides = [];
        const meshes = this.parts.isles?.meshes || [];
        const p = { x: 0, y: 0, front: false };
        const d = [0, 0, 0];
        for (const name of ['rainbow-terraces-spring', 'rainbow-terraces-cornerL', 'rainbow-terraces-cornerR']) {
            const mesh = meshes.find((m) => m.name === name);
            const pos = mesh?.geometry?.attributes?.position;
            if (!pos) continue;
            const e = mesh.matrixWorld.elements;
            const step = Math.max(1, Math.floor(pos.count / 1500));
            const pts = [];
            for (let v = 0; v < pos.count; v += step) {
                const x = pos.getX(v);
                const y = pos.getY(v);
                const z = pos.getZ(v);
                d[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
                d[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
                d[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
                const l = Math.hypot(d[0], d[1], d[2]) || 1;
                d[0] /= l; d[1] /= l; d[2] /= l;
                project(d, f.cam, p);
                if (p.front) pts.push([p.x, p.y]);
            }
            const hull = hullOf(pts, 0.03);
            if (hull) hides.push(hull);
        }
        // The tower: wide at its base, narrowing to its crown (cumulus.js builds it so).
        const tower = cumulusPlan(f, this.showerBase ?? this.U.shower.value.x).find((c) => c.kind === 0);
        if (tower) {
            const len = Math.hypot(tower.x, tower.z) || 1;
            const ax = -tower.z / len;
            const az = tower.x / len;
            const pts = [];
            for (const [h, half] of [[0.05, 0.3], [0.45, 0.27], [0.85, 0.2], [1.0, 0.1]]) {
                for (const side of [-1, 1]) {
                    const u = side * half * tower.W;
                    d[0] = tower.x + ax * u; d[1] = tower.y + h * tower.H; d[2] = tower.z + az * u;
                    const l = Math.hypot(d[0], d[1], d[2]) || 1;
                    d[0] /= l; d[1] /= l; d[2] /= l;
                    project(d, f.cam, p);
                    if (p.front) pts.push([p.x, p.y]);
                }
            }
            const hull = hullOf(pts, 0.08);
            if (hull) hides.push(hull);
        }
        return hides;
    }

    /**
     * The Mother Fall's spray as the Deep sees it (U.sprayColumn): the bearing of its lower half, the
     * half width its skirt of spray spreads to at that distance, and the elevations it hangs
     * between (from half way down the fall, where the spray begins, to below its foot). The bow
     * stands in it at rest, the real drops under the horizon.
     */
    placeSprayColumn() {
        const fall = this.fallCpu[SLOT.mother];
        const v = this.U.sprayColumn.value;
        if (!fall) {
            v.set(0, 0.05, -2, -2);
            return;
        }
        const top = fallPoint(fall, 0.45 * fall.duration, this.scratch.a);
        const foot = fallPoint(fall, fall.duration, this.scratch.b);
        const mid = [(top[0] + foot[0]) / 2, (top[2] + foot[2]) / 2];
        const across = Math.hypot(mid[0], mid[1]);
        const elevation = (p) => Math.atan2(p[1], Math.hypot(p[0], p[2]));
        v.set(
            Math.atan2(mid[0], -mid[1]),
            (fall.width * 0.5 + 40) / Math.max(across, 1),
            elevation(top),
            elevation(foot) - 0.03,
        );
    }

    /**
     * Where the Mother Fall leaves the Spring Isle's lowest lip: its right shoulder, toward the
     * bow's leg; in a smile frame its outer (left) shoulder, where the margin can show it.
     */
    motherBearing() {
        if (Number.isFinite(this.motherTh)) return this.motherTh;
        return this.frame?.plan === 'smile' ? -MOTHER_BEARING : MOTHER_BEARING;
    }

    /**
     * The sky's calm zones from the live layout (none without one): the frame camera's rows and
     * the boxes of the cards' union and the HUD, in units of the frame's height round its centre.
     */
    writeCalm(f) {
        const { U } = this;
        const { r, u, f: fw } = f.cam.basis;
        const k = 0.5 / f.cam.tanY;
        U.calmView.value.set(
            r[0] * k,
            r[1] * k,
            r[2] * k,
            -u[0] * k,
            -u[1] * k,
            -u[2] * k,
            fw[0],
            fw[1],
            fw[2],
        );
        const cards = this.layout?.cards || [];
        const box = (rect, out) => {
            if (!rect) {
                out.set(0, 0, -1, -1);
                return;
            }
            const a = f.cam.aspect;
            out.set(((rect.x0 + rect.x1) / 2 - 0.5) * a, (rect.y0 + rect.y1) / 2 - 0.5, ((rect.x1 - rect.x0) / 2) * a, (rect.y1 - rect.y0) / 2);
        };
        const union = cards.length ? cards.reduce((acc, c) => ({
            x0: Math.min(acc.x0, c.x0), y0: Math.min(acc.y0, c.y0), x1: Math.max(acc.x1, c.x1), y1: Math.max(acc.y1, c.y1),
        }), {
            x0: 1, y0: 1, x1: 0, y1: 0,
        }) : null;
        box(union, U.calmA.value);
        box(this.layout?.hud || null, U.calmB.value);
    }

    /** Where a world direction lands on screen (fractions, y down), through the solved camera. */
    screenOf(dir, out = { x: 0, y: 0, front: false }) {
        return project(dir, this.frame.cam, out);
    }

    /** The world point `depth` metres out through a frame point. */
    worldAt(x, y, depth, out = [0, 0, 0]) {
        unproject(x, y, this.frame.cam, out);
        out[0] *= depth;
        out[1] *= depth;
        out[2] *= depth;
        return out;
    }

    /** A point in an isle's local space, in the world (as the placement turned and moved it). */
    isleToWorld(name, x, y, z, out = [0, 0, 0]) {
        return entryToWorld(this.placement[name], x, y, z, out);
    }

    /** A local horizontal direction (dx, dz) turned into the world. */
    isleDir(name, dx, dz, out = [0, 0]) {
        const e = this.placement[name];
        const c = Math.cos(e.yaw);
        const sn = Math.sin(e.yaw);
        out[0] = c * dx + sn * dz;
        out[1] = -sn * dx + c * dz;
        return out;
    }

    /**
     * The pools the isles hold, by screen side and height, as many as the tier draws: the basins in
     * the corners first, then the terraces from the lowest (nearest the eye's level) up.
     */
    placePools() {
        const { pools } = this.parts;
        const all = this.parts.isles.pools;
        const scr = { x: 0, y: 0, front: false };
        const layout = this.layout || nominalLayout(this.aspect);
        const rects = [...(layout.cards || []), ...(layout.hud ? [layout.hud] : [])];
        // Where each pool lands on screen, and whether a lock's thread could be seen landing there
        // (on screen, outside every card and the HUD).
        const seen = all.map((q) => {
            const d = Math.hypot(q.world[0], q.world[1], q.world[2]) || 1;
            this.screenOf([q.world[0] / d, q.world[1] / d, q.world[2] / d], scr);
            const on = scr.front && scr.x > 0.01 && scr.x < 0.99 && scr.y > 0.01 && scr.y < 0.99;
            const hidden = rects.some((r) => scr.x > r.x0 - 0.01 && scr.x < r.x1 + 0.01 && scr.y > r.y0 - 0.01 && scr.y < r.y1 + 0.01);
            return {
                q, x: scr.x, y: scr.y, visible: on && !hidden,
            };
        });
        // Visible first; within each, the lowest terraces first; the isles share the slots by
        // their pool counts (round-robin weighted), so a small tier still has pools on both sides.
        const byIsle = new Map();
        seen.forEach((s) => {
            if (!byIsle.has(s.q.isle)) byIsle.set(s.q.isle, []);
            byIsle.get(s.q.isle).push(s);
        });
        byIsle.forEach((list) => list.sort((a, b) => (Number(b.visible) - Number(a.visible)) || (b.q.level - a.q.level)));
        const queues = [...byIsle.values()];
        const total = all.length || 1;
        const order = [];
        const taken = queues.map(() => 0);
        while (order.length < all.length) {
            // The isle furthest behind its share goes next.
            let pick = -1;
            let lag = -Infinity;
            queues.forEach((list, k) => {
                if (taken[k] >= list.length) return;
                const owed = ((order.length + 1) * list.length) / total - taken[k];
                if (owed > lag) { lag = owed; pick = k; }
            });
            if (pick < 0) break;
            order.push(queues[pick][taken[pick]]);
            taken[pick] += 1;
        }
        order.sort((a, b) => Number(b.visible) - Number(a.visible));
        // Where enough pools can be seen (a phone hides half an isle), only those are handed out.
        const visible = order.filter((o) => o.visible).length;
        if (visible >= Math.min(4, order.length)) order.length = visible;
        this.poolSlots.length = 0;
        const n = Math.min(pools.capacity, order.length);
        for (let k = 0; k < n; k++) {
            const { q, x, y } = order[k];
            const e = this.placement[q.isle];
            pools.set(k, q.world, q.radius * (e?.scale ?? 1), k, e?.pitch ?? 0.21);
            this.poolSlots.push({
                slot: k,
                isle: q.isle,
                level: q.level,
                world: q.world,
                x,
                y,
                visible: order[k].visible,
                fall: q.isle === 'spring' ? SLOT.mother : SLOT.span,
            });
        }
    }

    /**
     * The frame's lower edge as the falls see it (frame y across FALL_EDGE_BINS + 1 columns): 1,
     * raised wherever the overlook's parapet stands in front, so a fall that pours behind it tells
     * its life above it. Each edge of the parapet's triangles is walked across the columns it
     * spans (a long rail has vertices only at its ends).
     */
    fallEdge() {
        const bins = this.fallEdgeBins ?? new Float32Array(FALL_EDGE_BINS + 1);
        this.fallEdgeBins = bins;
        bins.fill(1);
        const meshes = this.parts.isles?.meshes ?? [];
        const a = { x: 0, y: 0, front: false };
        const b = { x: 0, y: 0, front: false };
        const v = [0, 0, 0];
        const toScreen = (m, pos, i, out) => {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            v[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
            v[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            v[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
            const d = Math.hypot(v[0], v[1], v[2]) || 1;
            v[0] /= d;
            v[1] /= d;
            v[2] /= d;
            return this.screenOf(v, out);
        };
        for (const mesh of meshes) {
            if (!/corner[LR]$/.test(mesh.name)) continue;
            const { geometry } = mesh;
            const pos = geometry.attributes.position;
            const index = geometry.index ? geometry.index.array : null;
            const tris = index ? index.length / 3 : pos.count / 3;
            const m = mesh.matrixWorld.elements;
            // (The ivy's leaves are thousands of small triangles lying on the stone that already
            // draws the edge: they are passed over.)
            const kind = geometry.attributes.aMat ? geometry.attributes.aMat.array : null;
            for (let k = 0; k < tris * 3; k++) {
                const i0 = index ? index[k] : k;
                if (kind && kind[i0] > 4.5) continue;
                const i1 = index ? index[k - (k % 3) + ((k + 1) % 3)] : k - (k % 3) + ((k + 1) % 3);
                if (!toScreen(m, pos, i0, a).front || !toScreen(m, pos, i1, b).front) continue;
                const c0 = Math.max(0, Math.ceil(Math.min(a.x, b.x) * FALL_EDGE_BINS));
                const c1 = Math.min(FALL_EDGE_BINS, Math.floor(Math.max(a.x, b.x) * FALL_EDGE_BINS));
                for (let c = c0; c <= c1; c++) {
                    const w = Math.abs(b.x - a.x) > 1e-9 ? (c / FALL_EDGE_BINS - a.x) / (b.x - a.x) : 0;
                    bins[c] = Math.min(bins[c], a.y + (b.y - a.y) * Math.min(1, Math.max(0, w)));
                }
            }
        }
        return bins;
    }

    /** The falls' lower edge (fallEdge) at a frame x. */
    edgeAt(x) {
        const bins = this.fallEdgeBins;
        if (!bins) return 1;
        const c = Math.min(FALL_EDGE_BINS, Math.max(0, x * FALL_EDGE_BINS));
        const i = Math.min(FALL_EDGE_BINS - 1, Math.floor(c));
        return Math.min(bins[i] + (bins[i + 1] - bins[i]) * (c - i), 1);
    }

    /**
     * When (seconds of fall) a fall's centre line crosses the frame's lower edge (or the parapet in
     * front of it, fallEdge) through the solved camera (14 halvings); `hi` if it is still on screen
     * then, or never was.
     */
    frameCrossing(fall, hi = 12) {
        const p = [0, 0, 0];
        const scr = { x: 0, y: 0, front: false };
        const plain = { lip: fall.lip, dir: fall.dir, v0: fall.v0 };
        const below = (t) => {
            fallPoint(plain, t, p);
            const d = Math.hypot(p[0], p[1], p[2]) || 1;
            p[0] /= d;
            p[1] /= d;
            p[2] /= d;
            this.screenOf(p, scr);
            return !scr.front || scr.y >= this.edgeAt(scr.x);
        };
        if (below(0) || !below(hi)) return hi;
        let lo = 0;
        let top = hi;
        for (let i = 0; i < 14; i++) {
            const mid = 0.5 * (lo + top);
            if (below(mid)) top = mid;
            else lo = mid;
        }
        return 0.5 * (lo + top);
    }

    /**
     * The Mother Fall's bearing on the Spring Isle's rim. In a landscape frame her right shoulder,
     * toward the bow's leg (MOTHER_BEARING), unless the frame hides her there; in a smile frame (a
     * phone, the isle half out of the frame) wherever on the front the frame shows most of her
     * outside the card and the HUD, the front face first.
     */
    solveMotherBearing() {
        const { outlets } = this.parts.isles;
        const smile = this.frame?.plan === 'smile';
        const prefer = smile ? 0 : MOTHER_BEARING;
        const layout = this.layout || nominalLayout(this.aspect);
        const rects = [...(layout.cards || []), ...(layout.hud ? [layout.hud] : [])];
        const p = [0, 0, 0];
        const scr = { x: 0, y: 0, front: false };
        const { r: right } = this.frame.cam.basis;
        /** Whether a world point is seen: in the frame, above the parapet, outside every card and the HUD. */
        const seenAt = (q, dx = 0, dz = 0) => {
            p[0] = q[0] + dx;
            p[1] = q[1];
            p[2] = q[2] + dz;
            const d = Math.hypot(p[0], p[1], p[2]) || 1;
            p[0] /= d;
            p[1] /= d;
            p[2] /= d;
            this.screenOf(p, scr);
            const on = scr.front && scr.x > 0.02 && scr.x < 0.98 && scr.y > 0 && scr.y < this.edgeAt(scr.x);
            const hidden = rects.some((r) => scr.x > r.x0 - 0.005 && scr.x < r.x1 + 0.005 && scr.y > r.y0 - 0.005 && scr.y < r.y1 + 0.005);
            return on && !hidden;
        };
        const q = [0, 0, 0];
        const score = (th) => {
            const o = outletAt(outlets.spring, th);
            const spec = { lip: this.isleToWorld('spring', o.x, o.y, o.z), dir: this.isleDir('spring', o.nx, o.nz), v0: MOTHER.v0 };
            let seen = 0;
            for (let k = 0; k <= 6; k++) if (seenAt(fallPoint(spec, k, q))) seen += 1;
            // Her plume, where the frame's edge cuts her and downwind of it, must be seen too (on
            // two boards it would otherwise boil up behind a card).
            fallPoint(spec, clamp(this.frameCrossing(spec), 2.5, 10) * 0.85, q);
            if (seenAt(q)) seen += 2;
            if (seenAt(q, right[0] * 25, right[2] * 25)) seen += 2;
            return seen - Math.abs(o.th - prefer) * (smile ? 1.5 : 4);
        };
        let best = prefer;
        let bestScore = score(prefer);
        if (!smile && bestScore >= 9) return best;
        outlets.spring.forEach((o) => {
            if (Math.abs(o.th) > 1.2) return;
            const sc = score(o.th);
            if (sc > bestScore + 1e-9) {
                best = o.th;
                bestScore = sc;
            }
        });
        return best;
    }

    /**
     * The falls that always pour: their lips follow the isles as a layout places them, and each
     * one's life is solved against the live frame (where its lower edge cuts the fall), so the
     * sheet breaks into horsetails and goes to mist on screen in every layout.
     */
    writeStaticFalls() {
        drainSteps(this.writeStaticFallsSteps());
    }

    /** `writeStaticFalls` as steps (applyFrameSteps): a yield after the edge, the falls and before the spray's fit. */
    * writeStaticFallsSteps(clock = stepClock(LAYOUT_SLICE_MS)) {
        const { U } = this;
        const { isles } = this.parts;
        if (!isles) return;
        this.fallEdge();
        if (clock.due()) {
            yield 'fall edge';
            clock.restart();
        }
        /** Write a fall whose life is told in shares of the drop the frame shows of it. */
        const put = (slot, spec, life = null, lo = 2.5, hi = 10) => {
            const fall = { ...spec, phase: slot * 1.7 };
            let schedule = {};
            if (life) {
                // The drop grows as t², so a share h of the visible drop is reached at tFrame·√h.
                const tFrame = clamp(this.frameCrossing(fall), lo, hi);
                fall.tFrame = tFrame;
                fall.duration = tFrame * life.tail;
                schedule = { breakAt: tFrame * Math.sqrt(life.breakH), mistAt: tFrame * Math.sqrt(life.mistH) };
            } else {
                fall.tFrame = fall.duration;
            }
            writeFall(U.falls, slot, { ...fall, ...schedule });
            this.fallCpu[slot] = {
                lip: fall.lip.slice(),
                dir: fall.dir.slice(),
                v0: fall.v0,
                duration: fall.duration,
                width: fall.width,
                spread: fall.spread ?? 0.6,
                kind: fall.kind,
                phase: fall.phase,
                tFrame: fall.tFrame,
                breakAt: schedule.breakAt ?? fall.breakAt,
                mistAt: schedule.mistAt ?? fall.mistAt,
            };
        };
        // The Mother Fall: off the Spring Isle's lowest lip on its right shoulder, past the root.
        this.motherTh = this.solveMotherBearing();
        const m = outletAt(isles.outlets.spring, this.motherTh);
        put(SLOT.mother, {
            lip: this.isleToWorld('spring', m.x, m.y, m.z),
            dir: this.isleDir('spring', m.nx, m.nz),
            v0: MOTHER.v0,
            width: MOTHER.width,
            spread: MOTHER.spread,
            flow: 1,
            kind: FALL_KIND.sheet,
            lipT: MOTHER.lipT,
            form: MOTHER.form,
        }, MOTHER);
        // Which of her edges is open to the sky (the other lies over the isle's root): her veil keeps to it.
        this.fallCpu[SLOT.mother].open = this.openSide(this.fallCpu[SLOT.mother], this.isleToWorld('spring', 0, m.y, 0));
        // The broken span's fall, from the aqueduct's break toward the card: a narrow curtain.
        const sl = isles.anchors.spanLip;
        put(SLOT.span, {
            lip: this.isleToWorld('twin', sl.x, sl.y, sl.z),
            dir: this.isleDir('twin', -0.8, 0.6),
            v0: SPAN.v0,
            width: SPAN.width,
            spread: SPAN.spread,
            flow: 1,
            kind: FALL_KIND.sheet,
            lipT: SPAN.lipT,
            form: SPAN.form,
        }, SPAN, 2.5, SPAN.most);
        // The Twin Isle's horsetails, off its lowest lip: threads that fan into strands.
        [-0.45, 0.05, 0.5].slice(0, HORSETAILS).forEach((th, i) => {
            const o = outletAt(isles.outlets.twin, th);
            put(SLOT.horse + i, {
                lip: this.isleToWorld('twin', o.x, o.y, o.z),
                dir: this.isleDir('twin', o.nx, o.nz),
                v0: HORSE.v0[i],
                width: 1.3 + (i % 2) * 0.7,
                spread: HORSE.spread,
                flow: 1,
                kind: FALL_KIND.horsetail,
            }, HORSE, 2.5, HORSE.most);
        });
        if (clock.due()) {
            yield 'falls';
            clock.restart();
        }
        // Hairlines off the archipelago's nearest isles (every third is on its nearest layer).
        const hairs = Math.min(HAIRLINES, this.tier.hairlineFalls);
        for (let i = 0; i < HAIRLINES; i++) {
            const e = this.placement.archipelago?.[i * 3];
            if (i >= hairs || !e) {
                clearFall(U.falls, SLOT.hair + i);
                this.fallCpu[SLOT.hair + i] = undefined;
                continue;
            }
            const r = e.scale * 200;
            put(SLOT.hair + i, {
                lip: [e.pos[0] + Math.sin(e.bearing) * r * 0.3, e.pos[1] - e.scale * 20, e.pos[2] + Math.cos(e.bearing) * r * 0.3],
                dir: [-Math.sin(e.bearing), Math.cos(e.bearing)],
                v0: 1,
                width: 3 + e.scale * 12,
                spread: 0.6,
                duration: 9,
                breakAt: 3,
                mistAt: 7,
                flow: 1,
                kind: FALL_KIND.hairline,
            });
        }
        if (clock.due()) {
            yield 'hairlines';
            clock.restart();
        }
        yield* this.fitSpraySteps(clock);
    }

    /**
     * Which way along a fall's lip (+1 its tangent, left of its heading; −1 the other) the frame
     * shows open sky beside it rather than its isle (`axis`, the isle's axis at the lip's height).
     */
    openSide(fall, axis) {
        const scr = this.scratch.p;
        const p = [0, 0, 0];
        const at = (q) => {
            const d = Math.hypot(q[0], q[1], q[2]) || 1;
            p[0] = q[0] / d;
            p[1] = q[1] / d;
            p[2] = q[2] / d;
            return this.screenOf(p, scr).x;
        };
        const [dx, dz] = fall.dir;
        const [lx, ly, lz] = fall.lip;
        const ax = at(axis);
        const left = at([lx + dz * 20, ly, lz - dx * 20]);
        const right = at([lx - dz * 20, ly, lz + dx * 20]);
        return Math.abs(left - ax) >= Math.abs(right - ax) ? 1 : -1;
    }

    /**
     * Put the world at a moment: no event has happened yet, except the run's turn of the wheel
     * when a rebuild carries one over (`hours`, a HourWheel snapshot at the same clock).
     * @param {number} time
     * @param {{hours?: object|null}} [options]
     */
    seek(time, { hours = null } = {}) {
        this.time = time;
        this.flightClock = time;
        this.combo = 0;
        this.dial = 0;
        this.dialTarget = 0;
        this.dip.x = 0;
        this.dip.v = 0;
        this.b2b = false;
        this.graceUntil = -1e4;
        this.revealAt = -1e4;
        this.revealFadeAt = -1e4;
        this.revealLiftAt = -1e4;
        this.revealLaid.fill(0);
        this.head.at = -1e4;
        this.head.dial = 0;
        this.laidAt.fill(-1e4);
        this.laid.fill(0);
        this.glitterKey.fill(0);
        this.fresh.key = null;
        this.fresh.reach.fill(0);
        this.fresh.at.fill(-1e4);
        this.fresh.speed.fill(0);
        this.closedAt[0] = -1e4;
        this.closedAt[1] = -1e4;
        this.hush.at = -1e4;
        this.hush.depth = 1;
        this.hush.rings = 0;
        this.hush.perfect = false;
        this.glory.openAt = -1e4;
        this.glory.rings = 0;
        this.glory.ringAt.fill(Infinity);
        this.glory.holdUntil = -1e4;
        this.glory.liftAt = -1e4;
        this.glory.flareAt = Infinity;
        this.oppose.reset();
        this.pourAt = -1e4;
        this.spillwayAt = -1e4;
        this.sprayQueue.length = 0;
        if (this.sprayArms) this.sprayArms.length = 0;
        this.span.reset();
        this.kindle.reset();
        this.beams.reset();
        this.twinAt = -1e4;
        this.twinFadeAt = -1e4;
        this.twinLiftAt = -1e4;
        this.twinLaid.fill(0);
        this.fullAt = -1e4;
        this.fountainAt = -1e4;
        this.partingAt = -1e4;
        this.restartAt = -1e4;
        this.ended = false;
        this.duskAt = -1e4;
        this.dawnAt = -1e4;
        this.duskFrom = 0;
        this.dusk = 0;
        // (A slot's one-shot is armed for the happening's own start, so a seek into the middle of
        // one plays it from there: no slot counts as fired.)
        this.happenFired = -1e9;
        this.b2bRun = 0;
        this.spillDue = 0;
        this.spillNext = 0;
        this.surge.reset();
        this.heat.punch = 0;
        this.heat.level = 0;
        this.heat.fever = 0;
        this.heat.stage = 0;
        this.look.warm = 0;
        this.look.hot = 0;
        this.look.fever = 0;
        this.look.punch = 0;
        this.recentN = 0;
        this.recentNext = 0;
        this.recentView = null;
        this.jewel = 1;
        this.flock?.resetEvents();
        this.paintFrom.fill(-1e4);
        this.paintTo.fill(-1e4);
        this.paintEnd.fill(1);
        this.pourDone = false;
        this.hourRung = undefined;
        this.flickerGain = 0;
        this.wheel.reset?.(time);
        if (hours) this.wheel.restore?.(hours);
        const { U } = this;
        U.waterClock.value = time;
        U.sprayClock.value = time;
        U.mistClock.value = time;
        U.glory.value.set(0, 0, 0, this.oppRest);
        U.toll.value.set(-1e4, 0);
        U.wring.value.set(-1e4, 0, -1e4, 0);
        U.counts.value.x = 0;
        this.packetUsed = 0;
        U.packets.array.forEach((row, k) => row.set(k % 2 ? 0 : -1, 0, 0, 0));
        this.effects?.reset();
        this.flashes.reset();
        this.held.forEach((h) => { h.at = -1e4; h.released = true; });
        this.parts.pools?.clearAll();
        if (this.parts.falls) clearFall(U.falls, SLOT.spillway);
        this.trails?.forEach((t) => { t.n = 0; t.head = 0; });
        this.integrate(0);
        this.applyHour(time);
        this.writeStrokes();
    }

    resetSession() {
        // (After a game over this runs under the falling dusk: the day runs out through its night
        // to the next morning, dimmed, and the next run's dawn lifts onto that morning.)
        this.wheel.newRun?.(this.time);
        if (!this.ended) this.restartAt = this.time;
        this.onCombo(0);
        this.b2b = false;
        this.flock?.setLongWing(false, this.flightClock);
        // Held pools drain softly.
        this.held.forEach((h, i) => {
            if (!h.released) {
                h.released = true;
                h.releasedAt = this.time;
                this.parts.pools?.release(i, this.time);
            }
        });
    }

    /**
     * The run is over: the dusk falls (DUSK). The light sinks and cools, the falls thin to threads,
     * the bows let go, the birds go home, the first stars come out, and the bell tolls once, low,
     * its rings running out slowly across the darkening sea. It stands until the next run's dawn.
     */
    onGameOver() {
        this.onCombo(0);
        this.graceUntil = -1e4;
        if (this.ended) return;
        this.ended = true;
        // From wherever a dawn still rising had brought it (a run lost in its first seconds).
        const standing = this.duskLevel(this.time);
        this.duskFrom = 0;
        this.duskAt = this.time - DUSK.fall * standing;
        this.dawnAt = -1e4;
        // The pour's bow and the twin let go with the light (never switched off: they fade from now).
        this.revealFadeAt = Math.min(this.revealFadeAt, this.time);
        this.twinFadeAt = Math.min(this.twinFadeAt, this.time);
        const toll = this.U.toll.value;
        toll.set(this.time + 0.5, 0.7);
        this.tollKind = 'dusk';
        this.parts.isles?.swing(0.5);
    }

    /**
     * A new run begins. After a game over this is its dawn: the dusk lifts off the morning the day
     * ran on to, the bell rings it in, the falls come back in a surge and a flight sails out. A
     * first run (or a restart with no ending) changes nothing here.
     */
    onSessionStart() {
        if (!this.ended) return;
        this.liftDusk();
        this.surge.levelUp?.(this.time);
        const toll = this.U.toll.value;
        toll.set(this.time + 0.3, 1);
        this.tollKind = 'dawn';
        this.parts.isles?.swing(0.7);
        this.beams.hit(0.6, this.time + 0.4);
        // The falls come back as one front down every fall, in the morning's accent.
        const { accent } = this.hour.colour;
        for (let f = 0; f < SLOT.hair; f++) {
            if (this.fallCpu[f]) this.packet(f, this.U.waterClock.value + 0.5, 0.9, 1.6, accent, 1);
        }
        if (this.placement.spring) {
            const crown = this.isleToWorld('spring', 0, PLAN.spring.top + 10, PLAN.spring.radius * 0.3);
            this.flock?.launch(crown, this.flightClock + 0.6);
        }
    }

    /** The mode ended with the dusk still standing (back to the menu): it lifts quietly. */
    onSessionStop() {
        if (this.ended) this.liftDusk();
    }

    /** The dusk begins to lift from where it stands. */
    liftDusk() {
        this.duskFrom = this.duskLevel(this.time);
        this.dawnAt = this.time;
        this.ended = false;
    }

    /** How deep the dusk stands at `t` (0..1): falling since a game over, lifting since a dawn. */
    duskLevel(t) {
        if (this.dawnAt > -1e3 && this.dawnAt >= this.duskAt) {
            return this.duskFrom * (1 - smooth(0, DUSK.rise, t - this.dawnAt));
        }
        if (this.duskAt < -1e3) return 0;
        return smooth(0, DUSK.fall, t - this.duskAt);
    }

    restCamera() {
        this.dip.x = 0;
        this.dip.v = 0;
    }

    updateCamera(camera, sim) {
        this.time = sim.time;
        const f = this.frame;
        const still = this.reduced || this.capture;
        const t = sim.time;
        const breatheYaw = still ? 0 : Math.sin((t / BREATH.yawPeriod) * 2 * Math.PI) * BREATH.yaw;
        const breathePitch = still ? 0 : Math.sin((t / BREATH.pitchPeriod) * 2 * Math.PI + 1.3) * BREATH.pitch;
        const bob = still ? 0 : Math.sin((t / BREATH.bobPeriod) * 2 * Math.PI) * BREATH.bob;
        const px = this.reduced ? 0 : clamp(sim.pointerX ?? 0, -1, 1);
        const py = this.reduced ? 0 : clamp(sim.pointerY ?? 0, -1, 1);
        // The hard drop's dip: a critically damped spring on the pitch.
        const dt = Math.max(0, sim.delta ?? 0);
        if (dt > 0) {
            const w = 9;
            const a = -w * w * this.dip.x - 2 * w * this.dip.v;
            this.dip.v += a * dt;
            this.dip.x += this.dip.v * dt;
        }
        const yaw = (breatheYaw + px * PARALLAX.yaw) * DEG;
        const pitch = f.pitch + (breathePitch - py * PARALLAX.pitch - this.dip.x) * DEG;
        camera.position.set(0, bob, 0);
        camera.rotation.set(pitch, -yaw, 0, 'YXZ');
        if (Math.abs(camera.fov - f.vfov) > 1e-6) {
            camera.fov = f.vfov;
            camera.updateProjectionMatrix();
        }
        // The shared breath (shared/camera-breath.js) on top of the breathing above, after the
        // lens is set (it reads the fov): the view only turns, and holds still when that does.
        applyCameraBreath(camera, t, { scale: still ? 0 : 1 });
        camera.updateMatrixWorld();
    }

    // ── What the pools hold ──

    /** A pool on `side` ('left' | 'right') for a lock at frame height y: unlit near y first. */
    choosePool(side, y, below = false) {
        let best = -1;
        let bestScore = Infinity;
        const cardMid = this.cardMid ?? 0.5;
        for (const p of this.poolSlots) {
            const onSide = side === 'left' ? p.x < cardMid : p.x >= cardMid;
            if (!onSide) continue;
            const h = this.held[p.slot];
            const lit = !h.released && this.time - h.at < 24;
            const age = lit ? this.time - h.at : 1e3;
            // A hard drop's light goes down: pools above the row cost more.
            const up = below && p.y < y ? 0.35 : 0;
            // Every unlit pool on the side comes before a lit one (a fast hand fills the terraces
            // instead of swapping colours in the same few pools), and of lit ones the oldest.
            const score = Math.abs(p.y - y) + up + (lit ? 1.6 + 1 - Math.min(1, age / 24) : 0);
            if (score < bestScore) {
                bestScore = score;
                best = p.slot;
            }
        }
        if (best < 0 && this.poolSlots.length) best = this.poolSlots[0].slot;
        return best;
    }

    holdPool(slot, rgb, at, silent) {
        if (slot < 0 || !this.held[slot]) return;
        const h = this.held[slot];
        // A pool still holding a colour lets it ride down the falls before it takes the new one
        // (release, then refill): a held colour is never swapped out in place.
        if (!h.released && h.at > -1e3 && at - h.at < 40) this.releaseSlot(slot, at, 0, 0.4);
        h.at = at;
        h.rgb[0] = rgb[0]; h.rgb[1] = rgb[1]; h.rgb[2] = rgb[2];
        h.released = false;
        h.silent = silent;
        this.parts.pools.hold(slot, rgb, at, silent);
    }

    /** Let the n oldest held colours go down the falls (Infinity: all of them). */
    releaseOldest(n, at, stagger = 0.4) {
        const live = [];
        this.held.forEach((h, slot) => { if (!h.released && at - h.at < 40) live.push(slot); });
        live.sort((a, b) => this.held[a].at - this.held[b].at);
        const count = Math.min(live.length, n);
        for (let k = 0; k < count; k++) this.releaseSlot(live[k], at, k, stagger);
        return count;
    }

    /** Pool `slot` lets its colour go: it runs down the terraces and rides its fall (k-th of a pour). */
    releaseSlot(slot, at, k, stagger) {
        const h = this.held[slot];
        h.released = true;
        h.releasedAt = at;
        this.parts.pools.release(slot, at);
        const info = this.poolSlots.find((p) => p.slot === slot);
        const fall = info ? info.fall : SLOT.mother;
        // The colour runs down the terraces (0.4 s a hop), then rides the fall at water speed.
        const hops = info ? Math.max(1, (info.level ?? 0) + 1) : 1;
        // Spaced a band apart, so a great pour runs down as stripes of the held colours.
        this.packet(fall, this.U.waterClock.value + hops * stagger * 0.5 + k * 0.5, 0.35, 1.0, h.rgb, 0);
    }

    /**
     * A packet on a fall: colour ribbon (kind 0) or surge front (kind 1). It takes a free slot, or
     * one whose packet has run off the foot of its fall; failing that the oldest surge (a white
     * front is missed less than a colour), and only then the oldest ribbon.
     */
    packet(fall, bornWater, width, strength, rgb, kind, freeOnly = false) {
        const rows = this.U.packets.array;
        const water = this.U.waterClock.value;
        let free = -1;
        let surge = -1;
        let oldest = -1;
        for (let k = 0; k < PACKET_SLOTS; k++) {
            const a = rows[k * 2];
            const run = a.x >= 0 ? this.fallCpu[a.x]?.duration ?? 0 : -Infinity;
            if (water - a.y > run + 3 * a.z) {
                free = k;
                break;
            }
            if (rows[k * 2 + 1].w === 1 && (surge < 0 || a.y < rows[surge * 2].y)) surge = k;
            if (oldest < 0 || a.y < rows[oldest * 2].y) oldest = k;
        }
        let i = free;
        if (i < 0 && freeOnly) return;
        if (i < 0) i = surge >= 0 ? surge : oldest;
        rows[i * 2].set(fall, bornWater, width, strength);
        rows[i * 2 + 1].set(rgb[0], rgb[1], rgb[2], kind);
        this.packetUsed = Math.max(this.packetUsed, i + 1);
        this.U.counts.value.x = this.packetUsed;
    }

    /**
     * The terraces overflow in spate: the hotter play runs, the more often a held colour spills
     * over its lip and rides down its fall as a thin stripe (the pool keeps it), round the held
     * pools in turn, so in a fever the falls run striped with the colours played. Only into a
     * free packet slot: a spill never pushes out a colour a clear let go.
     */
    spill(dt) {
        const { hot, fever } = this.look;
        const rate = (0.8 * hot + 1.8 * fever) * (this.reduced ? 0.5 : 1);
        if (!(rate > 0.01) || !this.poolSlots.length) {
            this.spillDue = 0;
            return;
        }
        this.spillDue = Math.min(3, this.spillDue + rate * dt);
        const n = this.poolSlots.length;
        while (this.spillDue >= 1) {
            this.spillDue -= 1;
            for (let k = 0; k < n; k++) {
                this.spillNext = (this.spillNext + 1) % n;
                const info = this.poolSlots[this.spillNext];
                const h = this.held[info.slot];
                if (!h || h.released || !(this.time - h.at < 24)) continue;
                this.packet(info.fall, this.U.waterClock.value + 0.2, 0.26, 0.45 + 0.35 * fever, h.rgb, 0, true);
                break;
            }
        }
    }

    // ── Events ──

    /** The card a board sits in, and its board, for a player. */
    cardOf(player = 0) {
        const board = this.layout ? boardFor(this.layout, player) : null;
        const cards = this.layout?.cards || [];
        let card = null;
        if (board) {
            for (const c of cards) {
                if (board.x0 >= c.x0 - 0.01 && board.x1 <= c.x1 + 0.01) card = c;
            }
        }
        if (!card) card = cards[0] || null;
        if (!card) {
            // No layout yet: the nominal solo card.
            card = {
                x0: 0.41, x1: 0.59, y0: 0.15, y1: 0.85,
            };
        }
        const b = board || {
            x0: card.x0 + (card.x1 - card.x0) * 0.08, x1: card.x1 - (card.x1 - card.x0) * 0.08, y0: card.y0 + (card.y1 - card.y0) * 0.17, y1: card.y1 - 0.02,
        };
        this.cardMid = (card.x0 + card.x1) / 2;
        return { card, board: b };
    }

    /**
     * Where an event came from: its player's card and board, or, for a meditation click (`screen`,
     * no board), the point clicked: a card no wider than the point, every row at its height, and a
     * nominal board's width so a light-copy keeps a cell's size.
     */
    sourceOf(c) {
        if (!c.screen) return this.cardOf(c.player ?? 0);
        const x = clamp(Number(c.screen.x) || 0, 0, 1);
        const y = clamp(Number(c.screen.y) || 0, 0, 1);
        const half = 0.0756;
        this.cardMid = x;
        return {
            card: {
                x0: x, x1: x, y0: y, y1: y,
            },
            board: {
                x0: x - half, x1: x + half, y0: y, y1: y,
            },
        };
    }

    onLock(c) {
        if (!c) return;
        // A piece locking while the dusk stands means a run is on that no one announced (a restart
        // that starts no mode): it is that run's dawn.
        if (this.ended) this.onSessionStart();
        const rgb = pieceLight(c.color || '#ffffff', 0.35, [0, 0, 0]);
        this.lastLock.set(c.player ?? 0, { rgb: rgb.slice(), shape: c.shape ?? null });
        this.surge.lock(c, this.time);
        const keep = this.recent[this.recentNext];
        keep[0] = rgb[0]; keep[1] = rgb[1]; keep[2] = rgb[2];
        this.recentNext = (this.recentNext + 1) % RECENT;
        this.recentN = Math.min(RECENT, this.recentN + 1);
        this.recentView = this.recentN < RECENT ? this.recent.slice(0, this.recentN) : this.recent;
        const { card, board } = this.sourceOf(c);
        const rows = c.rows && c.rows.length ? c.rows : [10];
        let rowMid = 0;
        for (let i = 0; i < rows.length; i++) rowMid += rows[i];
        rowMid /= rows.length;
        const y = board.y0 + ((rowMid + 0.5) / 20) * (board.y1 - board.y0);
        // A click picks its side by the half of the screen it was made in.
        const side = (c.screen ? c.screen.x : c.u ?? 0.5) < 0.5 ? 'left' : 'right';
        const slot = this.choosePool(side, y, Boolean(c.hardDrop));
        if (slot < 0) return;
        if (c.silent) {
            this.holdPool(slot, rgb, this.time, true);
            return;
        }
        // The copy: just outside the card's edge, at the rows' height (in the card–HUD gap when the
        // right side's row is in the HUD's band).
        const hud = this.layout?.hud;
        let x = side === 'left' ? card.x0 - 0.025 : card.x1 + 0.025;
        let scale = 0.9;
        if (!c.screen && side === 'right' && hud && y > hud.y0 - 0.02 && y < hud.y1 + 0.02 && hud.x0 > card.x1) {
            x = (card.x1 + hud.x0) / 2;
            scale = 0.6;
        }
        const from = this.worldAt(x, y, NEAR_DEPTH, [0, 0, 0]);
        const pool = this.poolSlots.find((p) => p.slot === slot);
        const to = pool ? pool.world : from;
        const cellFrac = (board.x1 - board.x0) / 10;
        const cellSize = cellFrac * 2 * this.frame.cam.tanX * NEAR_DEPTH * scale;
        const { r: right, u: up } = this.frame.cam.basis;
        const hard = Boolean(c.hardDrop);
        const flight = (this.reduced ? 1.4 : 1) * (0.85 + Math.min(0.25, Math.hypot(to[0], to[2]) / 4000));
        const cells = c.cells || (c.shape && SPAWN_CELLS[c.shape]) || null;
        this.effects.setCamera(this.frame.cam);
        // Beside the HUD the lock's sparks keep off it: up and down in the gap, up above it, down
        // below it.
        let sparks = SPARKS.round;
        if (hud && side === 'right' && x > hud.x0 - 0.03 && x < hud.x1 + 0.03) {
            if (scale < 0.8) sparks = SPARKS.vertical;
            else if (y < hud.y0) sparks = SPARKS.up;
            else if (y > hud.y1) sparks = SPARKS.down;
        }
        // Nothing crosses the HUD: a thread bound past it goes round its nearer corner.
        let via = null;
        if (hud && pool && side === 'right' && pool.x > hud.x0 && x < hud.x1) {
            const above = y < (hud.y0 + hud.y1) / 2;
            const clearY = above ? hud.y0 - 0.05 : hud.y1 + 0.05;
            const inBand = y > hud.y0 - 0.05 && y < hud.y1 + 0.05;
            // From inside the HUD's band: along the card–HUD gap out of it first, then past its corner.
            via = inBand ? [x, clearY, hud.x1 + 0.03, clearY] : [hud.x1 + 0.03, clearY];
        }
        this.effects.lock(this.time, {
            from,
            to,
            right,
            up,
            cells,
            cellSize,
            colour: rgb,
            hardDrop: hard,
            flight,
            pool: slot,
            fromScreen: [x, y],
            toScreen: pool ? [pool.x, pool.y] : [x, y],
            viaScreen: via,
            sparks,
        });
        if (hard && !this.reduced) this.dip.v += 0.6 * 9;
        // A long drop (12 rows or more) bursts the Mother Fall's spray as it lands.
        if (hard && (c.dropRows ?? 0) >= 12) this.throwSpray(SPRAY_BURST.swell, this.time + LOCK_JET);
    }

    /** Throw spray up out of the Mother's plume (a long drop's swell, a tower) at `at`, `scale` × as high. */
    throwSpray(kind, at, scale = 1) {
        if (this.sprayQueue.length < SPRAY_BURST.most) this.sprayQueue.push({ kind, at, scale });
    }

    onClear(c) {
        if (!c) return;
        // A perfect clear settled after its clear's last wave is the crown on that clear; a
        // Twist that clears nothing still turns the falls a little. Neither is a clear.
        if (c.crown || (c.perfect && !(c.lines > 0))) {
            this.crown();
            return;
        }
        if (!(c.lines > 0)) {
            if (c.twist) this.spin(c);
            return;
        }
        const lines = Math.max(1, Math.min(4, c.lines || 1));
        const t = this.time;
        const h = this.hour;
        const accentA = h.colour.accent;
        const { accentB } = h.colour;
        // A cascade's waves (360 ms apart, each its own clear): `wave` 0 for the first, and each
        // one after builds on the last, wider and brighter.
        const wave = Math.max(0, Math.min(9, Math.round(Number(c.cascade) || 1) - 1));
        this.surge.clear(c, t);
        // The clear carries its own link number (combo(0) arrives a lock late).
        if (c.combo > 0) {
            const last = this.lastLock.get(c.player ?? 0);
            if (last) this.noteLink(c.combo, last.rgb, last.shape);
            this.onCombo(Math.max(this.combo, c.combo));
        }
        if (c.b2b) {
            this.b2b = true;
            this.b2bRun += 1;
            this.flock?.setLongWing(true, this.flightClock);
            // The back-to-back's own answer: the bow gets its twin (the light draws the secondary
            // round behind the primary, and it holds while back-to-backs follow), and the Mother
            // Fall throws a tower of spray with the bow standing in it, taller with every one in a row.
            this.drawTwinBow(t + 0.15);
            this.throwSpray(SPRAY_BURST.tower, t, 1 + 0.25 * Math.min(4, this.b2bRun - 1));
        } else if (c.b2b === false && this.b2b && wave === 0) {
            // A clear that does not continue the back-to-back ends it: the long-wing lands.
            this.b2b = false;
            this.b2bRun = 0;
            this.flock?.setLongWing(false, this.flightClock);
        }
        // ── The rows leave the card horizontally, off both sides ──
        const { card, board } = this.sourceOf(c);
        const rows = c.rows && c.rows.length ? c.rows : [19];
        const { r: right } = this.frame.cam.basis;
        const left = [-right[0], -right[1], -right[2]];
        rows.forEach((row, k) => {
            const y = board.y0 + ((row + 0.5) / 20) * (board.y1 - board.y0);
            // A ribbon per row. The three-line clear splits into cool,
            // gold and warm light, the four-line pour opens the spectrum.
            const accent = lines > 2 ? SPECTRUM[Math.round(5 * (1 - Math.min(1, k / (lines - 1))))]
                : lineAccent(lines, k, accentA, accentB);
            const col = [0.09 + accent[0] * 1.4, 0.09 + accent[1] * 1.4, 0.09 + accent[2] * 1.4];
            const leap = 8.5 + k * 1.25 + 0.75 * wave;
            const speed = 21 + lines * 1.5 + k * 1.25;
            const size = 0.56 + wave * 0.024;
            this.effects.sheet(t + k * 0.04, this.worldAt(card.x0 - 0.012, y, NEAR_DEPTH), left, col, {
                speed, length: 12, size, leap,
            });
            // Beside the HUD the right-hand pour drops straight down the card–HUD gap (no leap: it
            // would rise into the HUD).
            const hud = this.layout?.hud;
            const inBand = hud && hud.x0 > card.x1 && y > hud.y0 - 0.03 && y < hud.y1 + 0.03;
            this.effects.sheet(t + k * 0.04, this.worldAt(card.x1 + 0.012, y, NEAR_DEPTH), right, col, {
                speed: inBand ? 5 : speed, length: 12, size, leap: inBand ? 0 : leap,
            });
        });
        if (lines >= 4 || c.perfect) {
            this.beginHush(c.perfect === true, lines);
            return;
        }
        // ── One surge down every fall per line: wider and stronger with each cascade wave, and
        //    under back-to-back a second front close behind the first, in the warm accent ──
        const width = Math.min(1.0, 0.5 + 0.12 * wave);
        const surge = Math.min(2.4, 1.2 + 0.3 * wave);
        for (let k = 0; k < lines; k++) {
            const accent = lineAccent(lines, k, accentA, accentB);
            // The five standing falls (the far hairlines are too thin to carry a front).
            for (let f = 0; f < SLOT.hair; f++) {
                if (!this.fallCpu[f]) continue;
                this.packet(f, this.U.waterClock.value + 0.15 + k * 0.3, width, surge, accent, 1);
                if (!c.b2b) continue;
                this.packet(f, this.U.waterClock.value + 0.5 + k * 0.3, width * 0.8, surge * 0.85, accentB, 1);
            }
        }
        // ── Release: the oldest held colours ride down the falls (a cascade's later waves let
        //    one go a line, so its first waves never empty the terraces) ──
        const n = wave > 0 ? lines : RELEASE_PER_LINE * lines;
        const released = this.releaseOldest(this.b2b ? Math.ceil(n / 2) : n, t);
        if (!released) {
            // Nothing held: the Mother Fall and the span still carry the accent, so a clear answers.
            this.packet(SLOT.mother, this.U.waterClock.value + 0.3, 0.4, 1.0, accentA, 0);
            this.packet(SLOT.span, this.U.waterClock.value + 0.3, 0.4, 1.0, accentA, 0);
        }
        if (lines >= 2) {
            this.span.hit(1.2, t);
            this.flock?.bank(this.flightClock);
        }
        // A cascade runs the broken span broader with each wave.
        if (wave > 0) this.span.hit(0.4 + 0.2 * wave, t);
        // Three lines, or a cascade's third wave and on, throw a tower (each wave's taller); its
        // second wave swells the plume.
        if (lines >= 3 || wave >= 2) this.throwSpray(SPRAY_BURST.tower, t, 1 + 0.2 * Math.max(0, wave - 1));
        else if (wave === 1) this.throwSpray(SPRAY_BURST.swell, t + 0.05, 1.5);
        if (c.twist) this.twist(c);
        this.flare(0.27, 0.62, 0.22, 0.35 + lines * 0.12, accentA);
    }

    /** A twist: the falls are wrung, two gliders rise, the link colours turn, the bell swings. */
    twist(c) {
        this.wring(this.reduced ? 0.5 : 1);
        this.twister(c, 1 + 0.2 * Math.min(3, (c.lines || 1) - 1));
        const { card, board } = this.sourceOf(c);
        const row = c.rows && c.rows.length ? c.rows[0] : 15;
        const y = board.y0 + ((row + 0.5) / 20) * (board.y1 - board.y0);
        this.flock?.helix(this.worldAt(card.x0 - 0.06, y, 120), this.flightClock);
        this.parts.isles?.swing(0.9);
        // The colours turn: each link's colour rolls one stroke along.
        const n = Math.min(STROKES, Math.max(1, Math.ceil(this.dial)));
        if (n > 1) {
            const last = this.links[n - 1].slice();
            for (let i = n - 1; i > 0; i--) this.links[i] = this.links[i - 1].slice();
            this.links[0] = last;
            this.bowInfo.links = this.links;
        }
    }

    /**
     * The twist's own shape: a double helix of light-water wound up the Mother Fall from where the
     * frame cuts her to her lip, in the colour of the piece that turned (`strength` 1 a twist that
     * clears, more with more lines; about a half one that clears nothing: a single short strand).
     */
    twister(c, strength) {
        const fall = this.fallCpu[SLOT.mother];
        if (!fall || !this.effects) return;
        const last = this.lastLock.get(c.player ?? 0);
        const rgb = last ? last.rgb : this.hour.colour.accent;
        const tFrame = fall.tFrame ?? fall.duration;
        // Six points down her visible drop (the helix winds round this line, foot to lip).
        const axis = this.scratch.twistAxis || (this.scratch.twistAxis = new Float32Array(18));
        const p = this.scratch.a;
        const water = this.U.waterClock.value;
        for (let k = 0; k < 6; k++) {
            const h = 1 - k / 5;
            fallPoint(fall, tFrame * Math.sqrt(0.04 + 0.92 * h), p, water);
            axis[k * 3] = p[0];
            axis[k * 3 + 1] = p[1];
            axis[k * 3 + 2] = p[2];
        }
        const half = fallHalfWidth(fall, tFrame * 0.6, this.U.flow.value.y);
        const { r: right, f: ahead } = this.frame.cam.basis;
        this.effects.twister(this.time, {
            axis, radius: Math.max(9, half * 1.25), right, ahead, colour: rgb, strength: this.reduced ? strength * 0.7 : strength,
        });
    }

    /**
     * A wring down the falls of `strength`: it takes the slot whose half-turn has run furthest,
     * so a second twist never cuts the first one travelling down the sheets.
     */
    wring(strength) {
        const w = this.U.wring.value;
        const water = this.U.waterClock.value;
        if (w.x <= w.z) {
            w.x = water;
            w.y = strength;
        } else {
            w.z = water;
            w.w = strength;
        }
    }

    /** A twist that cleared nothing: a gentler wring, one helix, the bell stirs. */
    spin(c) {
        this.surge.spin(this.time);
        this.wring(this.reduced ? 0.25 : 0.5);
        this.twister(c, 0.55);
        const { card, board } = this.sourceOf(c);
        const row = c.rows && c.rows.length ? c.rows[0] : 15;
        const y = board.y0 + ((row + 0.5) / 20) * (board.y1 - board.y0);
        this.flock?.helix(this.worldAt(card.x0 - 0.06, y, 120), this.flightClock);
        this.parts.isles?.swing(0.4);
    }

    /** Is a glory standing (or still to open after its hush)? */
    gloryStands(t = this.time) {
        const g = this.glory;
        return g.openAt > -1e3 && t < g.holdUntil + GLORY_FADE;
    }

    /** The glory opens at `at` with `rings` rings (one per line; eight on a perfect clear). */
    openGlory(at, rings, perfect) {
        const g = this.glory;
        g.openAt = at;
        g.rings = Math.min(GLORY_RINGS, rings);
        for (let k = 0; k < GLORY_RINGS; k++) g.ringAt[k] = k < g.rings ? at + RING_FIRST + k * RING_GAP : Infinity;
        g.holdUntil = at + (perfect ? GLORY_HOLD + 0.4 : GLORY_HOLD);
        g.liftAt = -1e4;
        g.flareAt = at;
        g.flareStrength = 0.8;
        this.oppose.hit(1.8, at);
        this.hush.rings = g.rings;
    }

    /**
     * A quad (or a crown) while the glory stands FEEDS it, never restarts it: `add` more rings
     * open out after the ones it has (eight on a perfect clear), it holds on from now (rising
     * back if it had begun to sink), and the opposition burns deeper.
     */
    feedGlory(at, add, perfect) {
        const g = this.glory;
        const rings = Math.min(GLORY_RINGS, perfect ? GLORY_RINGS : g.rings + add);
        for (let k = g.rings; k < rings; k++) {
            g.ringAt[k] = Math.max(at + RING_FIRST, (k > 0 ? g.ringAt[k - 1] : -Infinity) + RING_GAP);
        }
        g.rings = rings;
        const hold = at + (perfect ? GLORY_HOLD + 0.4 : GLORY_HOLD);
        if (hold > g.holdUntil) {
            if (at > g.holdUntil) {
                g.liftAt = at;
                g.liftFrom = g.holdUntil;
            }
            g.holdUntil = hold;
        }
        const from = Math.max(at, g.openAt);
        this.oppose.hit(perfect ? 0.6 : 0.4, from);
        g.flareAt = from;
        g.flareStrength = 0.5;
        this.hush.rings = g.rings;
    }

    /**
     * The perfect clear's crown, layered on the clear still playing (physics settles it after the
     * clear's last wave): eight rings round the glory (opened now if none stands: never a hush),
     * the Far Gate's spillway, the pour if none is due, and every held pool crowned by a pillar
     * of its own colour, one after another across the terraces.
     */
    crown() {
        const t = this.time;
        this.surge.crown(t);
        if (this.gloryStands(t)) this.feedGlory(t, GLORY_RINGS, true);
        else this.openGlory(t, GLORY_RINGS, true);
        this.hush.perfect = true;
        if (!(t >= this.spillwayAt && t < this.spillwayAt + 13)) this.spillwayAt = t + 1.2;
        if (!(this.pourAt > t)) {
            this.pourAt = t + 1.0;
            this.drawPourBow(this.pourAt);
        }
        this.fullCircle(this.pourAt);
        let k = 0;
        for (let i = 0; i < this.poolSlots.length && k < 10; i++) {
            const info = this.poolSlots[i];
            const h = this.held[info.slot];
            if (!h || h.released || !(t - h.at < 24)) continue;
            const w = info.world;
            const size = Math.max(1.2, Math.hypot(w[0], w[1], w[2]) * 0.006);
            this.effects.crown(t + 0.06 * k, w, h.rgb, {
                count: 10, size, speed: size * 5, flash: true,
            });
            k += 1;
        }
    }

    /** The hush, then the glory and the great pour (four lines; a perfect clear is bigger). */
    beginHush(perfect, lines) {
        const t = this.time;
        if (t - this.fountainAt > 2.5) this.fountainAt = t + (perfect ? HUSH_PERFECT : HUSH);
        // A quad while the glory stands feeds it: no second hush, nothing restarted.
        if (this.gloryStands(t)) {
            this.feedGlory(t, 2, perfect);
            if (perfect && !(t >= this.spillwayAt && t < this.spillwayAt + 13)) this.spillwayAt = t + 1.6;
            if (!(this.pourAt > t)) {
                this.pourAt = t + 1.27;
                this.drawPourBow(this.pourAt);
            }
            if (perfect) this.fullCircle(this.pourAt);
            else this.beams.hit(0.45, this.pourAt);
            return;
        }
        this.hush.at = t;
        this.hush.length = perfect ? HUSH_PERFECT : HUSH;
        this.hush.perfect = perfect;
        // From cold the world holds its breath fully; the hotter play runs, the shallower (the
        // level as it stood before this clear).
        this.hush.depth = 1 - 0.8 * clamp01(this.heat.level);
        this.openGlory(t + this.hush.length, perfect ? GLORY_RINGS : Math.max(4, lines), perfect);
        this.pourAt = t + this.hush.length + 1.27;
        if (perfect) this.spillwayAt = t + this.hush.length + 1.6;
        this.drawPourBow(this.pourAt);
        // The light behind the eye flares with the pour: the rays stand deep in the air a while
        // (a perfect clear's whole full circle).
        if (perfect) this.fullCircle(this.pourAt);
        else this.beams.hit(0.8, this.pourAt);
    }

    /**
     * The pour draws the whole primary round from its foot. A clear while the last one's bow
     * still stands (or is still to be drawn) keeps it: it holds on through the new pour, rising
     * back from now if it had begun to fade.
     */
    drawPourBow(pourAt) {
        if (this.time >= this.revealFadeAt + REVEAL.fade) {
            this.revealAt = pourAt;
            this.revealFadeAt = pourAt + REVEAL.fadeAt;
            this.revealLiftAt = -1e4;
            this.revealLaid.fill(0);
        } else {
            if (this.time > this.revealFadeAt) {
                this.revealLiftAt = this.time;
                this.revealLiftFrom = this.revealFadeAt;
            }
            this.revealFadeAt = Math.max(this.revealFadeAt, pourAt + REVEAL.fadeAt);
        }
    }

    /**
     * The twin bow: the light draws the secondary round from its foot at `at` (TWIN). One standing
     * (or still to be drawn) is kept: it holds on, rising back from now if it had begun to fade.
     * `crown`: a perfect clear's, which holds longer.
     */
    drawTwinBow(at, crown = false) {
        const hold = crown ? TWIN.crownFadeAt : TWIN.fadeAt;
        if (this.time >= this.twinFadeAt + TWIN.fade) {
            this.twinAt = at;
            this.twinFadeAt = at + hold;
            this.twinLiftAt = -1e4;
            this.twinLaid.fill(0);
            this.twinCrown = crown;
        } else {
            if (this.time > this.twinFadeAt) {
                this.twinLiftAt = this.time;
                this.twinLiftFrom = this.twinFadeAt;
            }
            this.twinFadeAt = Math.max(this.twinFadeAt, at + hold);
            this.twinCrown = this.twinCrown || crown;
        }
    }

    /**
     * The twin bow now, or null when none stands: as revealNow, for the secondary's five strokes
     * (`z[k]` how much of stroke 7 + k the light has drawn, `w` how bright, `hold` its fade,
     * `dial` what it lends the optics, `K`, `reach`, `span`, `d0` its run).
     */
    twinNow() {
        const T = TWIN;
        const t = this.time;
        const age = t - this.twinAt;
        const f = this.frame;
        if (!(age >= 0) || t >= this.twinFadeAt + T.fade || !f?.strokes2?.length) return null;
        const tw = this.twinScratch || (this.twinScratch = {
            K: 0,
            reach: 0,
            age: 0,
            w: 0,
            hold: 1,
            dial: 0,
            z: new Float64Array(5),
            d0: new Float64Array(5),
            span: new Float64Array(5),
        });
        const strokes = f.strokes2;
        const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
        const senseOf = (s) => (s.phi1 < s.phi0 ? -1 : 1);
        let K = strokes[0].phi0;
        let first = 0;
        for (let i = 1; i < strokes.length && i < 5; i++) {
            const s = strokes[i];
            const back = senseOf(s) * wrap(s.phi0 - strokes[0].phi0);
            if (back < first) {
                first = back;
                K = s.phi0;
            }
        }
        let total = 0;
        for (let i = 0; i < 5; i++) {
            const s = strokes[i];
            if (!s || !(Math.abs(s.phi1 - s.phi0) > 1e-6)) {
                tw.d0[i] = 0;
                tw.span[i] = 0;
                continue;
            }
            const run = s.joins?.[1] ? 0 : RUN_ON[s.hides?.[1] || 0] || 0;
            tw.d0[i] = Math.max(0, senseOf(s) * wrap(s.phi0 - K));
            tw.span[i] = Math.abs(s.phi1 - s.phi0) + run;
            total = Math.max(total, tw.d0[i] + tw.span[i]);
        }
        const speed = total / (T.draw - T.kindle / 2);
        const reach = speed * (age < T.kindle ? (age * age) / (2 * T.kindle) : age - T.kindle / 2);
        for (let i = 0; i < 5; i++) tw.z[i] = tw.span[i] > 0 ? clamp01((reach - tw.d0[i]) / tw.span[i]) : 0;
        let hold = 1 - smooth(this.twinFadeAt, this.twinFadeAt + T.fade, t);
        const LIFT = 0.9;
        if (t < this.twinLiftAt + LIFT) {
            const before = 1 - smooth(this.twinLiftFrom, this.twinLiftFrom + T.fade, t);
            hold = Math.min(hold, Math.max(before, smooth(this.twinLiftAt, this.twinLiftAt + LIFT, t)));
        }
        tw.K = K;
        tw.reach = reach;
        tw.age = age;
        tw.hold = hold;
        tw.w = T.peak * hold;
        tw.dial = (this.twinCrown ? T.crownDial : T.dial) * smooth(0.1 * T.draw, T.draw + 0.4, age) * hold;
        return tw;
    }

    /**
     * The full circle (a perfect clear's crown, the theme's greatest moment): both bows whole (the
     * pour draws the primary, the twin the secondary, a band of light running round them), the
     * rays standing deep in the air, the bell's rings out across the whole sea, a flight from the
     * crown, the Far Gate's arch filling with light (emitGlows reads `fullAt`), and the seven
     * colours running down every fall one after another.
     */
    fullCircle(at) {
        // One still playing is fed, never started again.
        const standing = this.time < this.fullAt + 9;
        if (!standing) this.fullAt = at;
        this.drawTwinBow(at + 0.5, true);
        this.beams.hit(standing ? 0.4 : 1.0, at);
        const toll = this.U.toll.value;
        const tolling = this.time - toll.x;
        if (tolling >= 0 && tolling < 2.5) toll.y = Math.min(1.6, toll.y + 0.4);
        else toll.set(at + 0.2, 1.4);
        this.tollKind = 'full';
        this.parts.isles?.swing(1);
        if (standing) return;
        if (this.placement.spring) {
            const crown = this.isleToWorld('spring', 0, PLAN.spring.top + 10, PLAN.spring.radius * 0.3);
            this.flock?.launch(crown, this.flightClock + 0.4);
        }
        // The seven colours down every fall, outside the bow in, a band apart.
        const water = this.U.waterClock.value;
        for (let f = 0; f < SLOT.hair; f++) {
            if (!this.fallCpu[f]) continue;
            const wide = f === SLOT.mother ? 0.42 : 0.3;
            for (let k = 0; k < SPECTRUM.length; k++) {
                // (Free slots only on the thin falls: the Mother's stripes come first.)
                this.packet(f, water + 1.3 + k * 0.55, wide, 1.0, SPECTRUM[k], 0, f !== SLOT.mother);
            }
        }
    }

    /** A flare lift at a frame point (fractions), governed: never more than the post can carry. */
    flare(x, y, radius, strength, tint, kind = 'routine') {
        // The governor grants how strong it may be now; a flare it would have to queue, or one past
        // the allowance, is not played (the event's own light still is).
        const wanted = Math.min(1.2, strength);
        const area = Math.min(1, Math.PI * radius * radius);
        const grant = this.flashes.request(kind, wanted, area, 0, this.time);
        const f = this.post.flare;
        const s = grant.strength > 0 && grant.at <= this.time + 1e-3 ? Math.min(wanted, grant.strength) : 0;
        // What is not flashed (folded, queued, clipped, or under the flare still burning) still
        // lights the terraces: the pools' jewels glow on with it, rising and falling over seconds.
        const unlit = s >= f[3] ? wanted - s : wanted;
        if (unlit > 1e-3) this.kindle.hit(unlit * 0.45, this.time);
        if (!(s > 0)) return;
        if (s >= f[3]) {
            f[0] = x; f[1] = y; f[2] = radius; f[3] = s;
            this.post.flareTint[0] = 0.6 + tint[0] * 0.6;
            this.post.flareTint[1] = 0.6 + tint[1] * 0.6;
            this.post.flareTint[2] = 0.6 + tint[2] * 0.6;
        }
        this.post.iris = Math.min(this.post.iris, 1 / (1 + 0.6 * s * 0.5));
    }

    /** The colour of the lock that made link n (1-based). */
    noteLink(n, color, shape = null) {
        if (!(n >= 1 && n <= STROKES)) return;
        const rgb = Array.isArray(color) ? color : pieceLight(color, 0.35, [0, 0, 0]);
        this.links[n - 1] = rgb.slice();
        this.linkShapes[n - 1] = shape;
        if (n === 7) {
            const shapes = new Set(this.linkShapes.slice(0, 7).filter(Boolean));
            if (shapes.size === 7) this.trueBowAt = this.time;
        }
    }

    /** The longest chain on any board (0 = broken). */
    onCombo(n) {
        const combo = Math.max(0, Math.floor(Number(n) || 0));
        if (combo === 0 && this.combo >= 2) this.partingAt = this.time;
        if (combo === 0 && this.combo > 0 && this.b2b) this.graceUntil = this.time + B2B_GRACE;
        if (combo === 0) {
            this.b2b = false;
            this.b2bRun = 0;
            // The long-wing lands with the back-to-back, once its grace is over (update).
            if (!(this.time < this.graceUntil)) this.flock?.setLongWing(false, this.flightClock);
        }
        this.combo = combo;
        this.dialTarget = Math.min(DIAL_MAX, combo);
    }

    levelUp(level, { silent = false } = {}) {
        this.wheel.levelUp?.(Math.max(1, Math.round(level)), this.time, { silent });
        // (The hour the bell last told is taken up again from where the light now stands.)
        this.hourRung = undefined;
        if (silent) return;
        this.surge.levelUp(this.time);
        // A level while the bell still rings rings it louder; it never starts the rings again.
        const toll = this.U.toll.value;
        const tolling = this.time - toll.x;
        if (tolling >= 0 && tolling < 2.5) toll.y = Math.min(1.5, toll.y + 0.35);
        else toll.set(this.time, 1);
        this.tollKind = 'level';
        // The bell's voice is seen: rings of the hour's gold opening in the air round the arch.
        this.bellRings(1);
        this.beams.hit(0.4, this.time + 0.3);
        this.parts.isles?.swing(0.6);
        const crown = this.isleToWorld('spring', 0, PLAN.spring.top + 10, PLAN.spring.radius * 0.3);
        this.flock?.launch(crown, this.flightClock);
    }

    /**
     * Play one of the air's happenings from `at` in place of whatever the slot holds (a capture, a
     * test); null lets the slots play again.
     */
    stageHappening(kind, at = this.time, seed = 7) {
        this.staged = kind && HAPPENINGS[kind] ? { kind, at, slot: -100 - Math.round(seed) } : null;
    }

    /** Rings of the hour's gold opening in the air round the bell (the toll, seen); `strength` about 1. */
    bellRings(strength, at = this.time) {
        if (!this.parts.isles || !this.effects || !this.placement.spring) return;
        const a = this.parts.isles.anchors.bell;
        const p = this.isleToWorld('spring', a.x, a.y - 4, a.z, this.scratch.c);
        const { key, accent } = this.hour.colour;
        const { rgb } = this.scratch;
        rgb[0] = key[0] * 0.7 + accent[0] * 0.3;
        rgb[1] = key[1] * 0.7 + accent[1] * 0.3;
        rgb[2] = key[2] * 0.7 + accent[2] * 0.3;
        this.effects.bell(at, p, Math.max(4, Math.hypot(p[0], p[1], p[2]) * 0.011), rgb, this.reduced ? strength * 0.6 : strength);
    }

    /**
     * What happens by itself (rainbow-terraces-weather.js): a slot's one-shot, fired once as it
     * begins (the airs it changes and the lights it draws are closed forms of its age: applyHour,
     * emitAir), and the bell telling the hour as the light walks into a new one by the clock. Play
     * is the world's first voice: nothing of its own starts while a set piece stands or the run
     * has ended.
     */
    stepHappenings() {
        const t = this.time;
        // The bell tells the hour (softly: a new level's toll is the loud one).
        const hourNow = Math.floor(this.wheel.placeAt(t) + 0.5);
        if (this.hourRung === undefined || this.wheel.turning(t)) this.hourRung = hourNow;
        if (hourNow !== this.hourRung) {
            this.hourRung = hourNow;
            const toll = this.U.toll.value;
            if (this.happenings && !this.ended && !(t - toll.x < 4)) {
                // (From the moment the light crossed, not the frame that saw it: any frame rate
                // rings the same toll.)
                const at = Math.min(t, Math.max(t - 0.25, t - (this.wheel.placeAt(t) + 0.5 - hourNow) * HOUR_SECONDS));
                toll.set(at, 0.5);
                this.tollKind = 'hour';
                this.bellRings(0.55, at);
                this.parts.isles?.swing(0.35);
            }
        }
        const hap = this.happening;
        if (!this.happenings || hap.kind === null || hap.slot === this.happenFired) return;
        if (!(hap.age >= 0 && hap.age < hap.length)) return;
        this.happenFired = hap.slot;
        this.flickerGain = 0;
        if (this.ended || this.gloryStands(t)) return;
        if (hap.kind === 'plume') {
            this.throwSpray(SPRAY_BURST.tower, hap.at, 0.5 + 0.3 * hap.seed);
        } else if (hap.kind === 'flicker' && !this.reduced && !prefersReducedFlashing()) {
            // Sheet lightning far inside the storm: a twentieth of the frame, lifted a little.
            const g = this.flashes.request('routine', 0.3, 0.04, 0, hap.at, 2.5);
            this.flickerGain = g.at <= t + 1e-3 ? Math.min(1, g.strength / 0.3) : 0;
        }
    }

    /**
     * What the air itself shows, in the glow layer (closed forms of the happening's age, so a seek
     * lands on the same lights): a skein of the paper birds far out over the gulf, crossing the
     * whole frame edge to edge at one pace; shooting stars; the storm flickering from within. And
     * the Far Gate's arch filling with light at a full circle.
     */
    emitAir(push) {
        const f = this.frame;
        const cam = f?.cam;
        if (!cam) return;
        const t = this.time;
        const hap = this.happening;
        const d = this.scratch.airA || (this.scratch.airA = [0, 0, -1]);
        const e = this.scratch.airB || (this.scratch.airB = [0, 0, -1]);
        const live = this.happenings && hap.kind !== null && hap.age >= 0 && hap.age < hap.length && !this.ended;
        const sky = Math.min(0.9, f.horizon ?? 0.62);
        const glow = this.U.gliderGlow.value;
        if (live && hap.kind === 'flight') {
            // Edge to edge, never born or lost in view: from a little outside one side of the
            // frame to a little outside the other, a shallow line across the upper sky.
            const u = hap.age / hap.length;
            const leftward = hap.seed < 0.5;
            const xa = leftward ? 1.12 : -0.12;
            const xb = leftward ? -0.12 : 1.12;
            unproject(xa, sky * (0.2 + 0.25 * hash(hap.slot + 5.5)), cam, d);
            unproject(xb, sky * (0.24 + 0.25 * hash(hap.slot * 1.7 + 2.5)), cam, e);
            const D = 5200;
            const hx = (e[0] - d[0]) * D;
            const hy = (e[1] - d[1]) * D;
            const hz = (e[2] - d[2]) * D;
            const hl = Math.hypot(hx, hy, hz) || 1;
            // Across the skein, level: the heading turned a quarter on the ground.
            const sl = Math.hypot(hx, hz) || 1;
            const sx = -hz / sl;
            const sz = hx / sl;
            const birds = this.tier.gliders >= 18 ? 11 : 7;
            const { key, hearth } = this.hour.colour;
            const r = D * this.U.pixelAngle.value * 3.0;
            for (let k = 0; k < birds; k++) {
                const rank = Math.ceil(k / 2);
                const arm = Math.sign(k) * (k % 2 ? 1 : -1);
                const h0 = hash(hap.slot * 3.1 + k * 7.7);
                const back = rank * (64 + 14 * h0);
                const side = arm * rank * 44 * (0.9 + 0.2 * h0);
                // Its place in the V, breathing a little on the air.
                const bob = Math.sin(t * (0.5 + 0.3 * h0) + k * 2.1) * 9;
                const x = d[0] * D + hx * u - (hx / hl) * back + sx * side;
                const y = d[1] * D + hy * u - (hy / hl) * back + bob;
                const z = d[2] * D + hz * u - (hz / hl) * back + sz * side;
                // A far bird is a wing catching the light: it brightens on every downbeat.
                const beat = this.reduced ? 0.8 : 0.5 + 0.5 * Math.sin(t * (7.2 + 1.6 * h0) + k * 1.9);
                const b = 0.5 + 1.1 * beat * beat;
                const cr = (0.6 + 0.5 * key[0]) * (1 - glow) + hearth[0] * 1.3 * glow;
                const cg = (0.6 + 0.5 * key[1]) * (1 - glow) + hearth[1] * 1.3 * glow;
                const cb = (0.6 + 0.5 * key[2]) * (1 - glow) + hearth[2] * 1.3 * glow;
                push(x, y, z, r, cr * b, cg * b, cb * b, GLOW.glow);
            }
        }
        if (live && hap.kind === 'meteors') {
            // Shooting stars: three in the slot's seconds, each a head and the trail it leaves.
            const night = clamp01(this.U.stars.value * 1.4);
            for (let m = 0; m < 3; m++) {
                const born = m * 2.3 + 0.8 * hash(hap.slot * 5.3 + m);
                const age = hap.age - born;
                const life = 0.75 + 0.3 * hash(hap.slot + m * 3.9);
                if (age < 0 || age > life + 0.5) continue;
                const h0 = hash(hap.slot * 2.9 + m * 11.1);
                const h1 = hash(hap.slot * 7.3 + m * 5.7);
                const x0 = 0.08 + 0.84 * h0;
                const y0 = sky * (0.06 + 0.3 * h1);
                const dir = h0 < 0.5 ? 1 : -1;
                const lenX = 0.24 * dir;
                const lenY = sky * (0.16 + 0.1 * h1);
                const D = 30000;
                const steps = 14;
                const k = Math.min(1, age / life);
                const fade = night * (1 - smooth(life, life + 0.5, age)) * Math.sin(Math.PI * Math.min(1, 0.15 + 0.85 * k)) ** 0.5;
                let px = 0;
                let py = 0;
                let pz = 0;
                for (let j = steps; j >= 0; j--) {
                    // The head at k, the trail reaching back a third of its path.
                    const s = Math.max(0, k - (j / steps) * 0.34);
                    unproject(x0 + lenX * s, y0 + lenY * s, cam, d);
                    const x = d[0] * D;
                    const y = d[1] * D;
                    const z = d[2] * D;
                    if (j < steps) {
                        const b = fade * (1 - j / steps) ** 1.5 * (j === 0 ? 5.0 : 2.8);
                        const size = D * this.U.pixelAngle.value * (j === 0 ? 3.6 : 2.4);
                        const reach = Math.hypot(px - x, py - y, pz - z);
                        push(x, y, z, size, 0.9 * b, 0.95 * b, b, GLOW.streak, px - x, py - y, pz - z, (reach / size) * 1.7 + 1);
                    }
                    px = x; py = y; pz = z;
                }
            }
        }
        if (live && hap.kind === 'flicker' && this.flickerGain > 0) {
            // Sheet lightning inside the storm: two or three soft pulses lighting the cloud from
            // within, far and slow (each a quarter-second, never a strobe).
            const sh = this.U.shower.value;
            const amt = clamp01(this.U.showerAmt.value);
            let pulse = 0;
            for (let j = 0; j < 3; j++) {
                const at = 0.15 + j * (0.5 + 0.5 * hash(hap.slot * 1.3 + j)) + (j === 2 ? 0.9 : 0);
                const a = hap.age - at;
                if (a > 0) pulse = Math.max(pulse, smooth(0, 0.07, a) * (1 - smooth(0.07, 0.34, a)) * (j === 1 ? 1 : 0.65));
            }
            if (pulse > 0.01) {
                const D = 15000;
                for (let j = 0; j < 2; j++) {
                    const bearing = sh.x + (hash(hap.slot * 4.1 + j) - 0.5) * sh.y * 1.1;
                    const el = sh.z + Math.max(0.05, sh.w) * (0.25 + 0.5 * hash(hap.slot * 6.7 + j));
                    const b = pulse * this.flickerGain * amt * (j ? 1.0 : 1.7);
                    push(
                        Math.sin(bearing) * Math.cos(el) * D,
                        Math.sin(el) * D,
                        -Math.cos(bearing) * Math.cos(el) * D,
                        D * (j ? 0.06 : 0.1),
                        0.66 * b,
                        0.76 * b,
                        b,
                        GLOW.soft,
                    );
                }
            }
        }
        // Fireflies over the Spring Isle's meadow once the stars are out (the night, and the dusk of
        // a run's end): a dozen small green lights drifting at their own slow pace above the turf,
        // each breathing over seconds (few, slow and soft: never a field of sparks).
        const fireflies = clamp01((this.U.stars.value - 0.22) * 1.7);
        if (fireflies > 0.02 && this.placement.spring) {
            const count = Math.min(14, Math.max(5, Math.round(this.tier.sleepers / 8)));
            const R = PLAN.spring.radius;
            const fly = this.scratch.fly || (this.scratch.fly = [0, 0, 0]);
            for (let k = 0; k < count; k++) {
                const h0 = hash(k * 3.7 + 1.1);
                const h1 = hash(k * 5.3 + 2.9);
                const h2 = hash(k * 7.1 + 4.3);
                const a = h0 * Math.PI * 2 + t * (0.02 + 0.03 * h1) * (k % 2 ? 1 : -1);
                const rho = R * (0.18 + 0.5 * h1) + Math.sin(t * 0.21 + k * 1.7) * 2.5;
                const lx = Math.cos(a) * rho;
                // (The crown's near half: what the eye sees of the meadow.)
                const lz = Math.abs(Math.sin(a)) * rho * 0.85;
                const ground = PLAN.spring.top * 0.85 * (1 - (Math.hypot(lx, lz) / R) ** 2);
                const ly = ground + 2.5 + 7 * h2 + Math.sin(t * (0.35 + 0.25 * h0) + k * 2.1) * 1.6;
                const w = this.isleToWorld('spring', lx, ly, lz, fly);
                const breath = this.reduced ? 0.7 : 0.5 + 0.5 * Math.sin(t * (0.9 + 0.9 * h2) + k * 4.7);
                const b = fireflies * breath * breath * 1.5;
                if (b < 0.02) continue;
                push(w[0], w[1], w[2], Math.hypot(w[0], w[1], w[2]) * 0.0015, 0.62 * b, 1.0 * b, 0.3 * b, GLOW.glow);
            }
        }
        // The full circle: the Far Gate's arch fills with the light behind the eye, rays standing
        // out of it and slowly turning (far, soft: thirteen kilometres of air lie between).
        const full = t - this.fullAt;
        if (full >= 0 && full < 9 && this.placement.gate && this.parts.isles?.anchors?.weir) {
            const env = smooth(0, 1.4, full) * (1 - smooth(5.5, 9, full)) * (this.reduced ? 0.7 : 1);
            const { weir } = this.parts.isles.anchors;
            // (Inside the arch, between its piers: the masonry in front of it hides what it should.)
            const w = this.isleToWorld('gate', weir.x, weir.y * 0.4, 0, this.scratch.b);
            const dist = Math.hypot(w[0], w[1], w[2]);
            const size = dist * 0.026 * (this.placement.gate.scale ?? 1);
            const { key } = this.hour.colour;
            const kp = Math.max(key[0], key[1], key[2], 1e-3);
            const lr = 0.5 + 0.5 * (key[0] / kp);
            const lg = 0.5 + 0.5 * (key[1] / kp);
            const lb = 0.5 + 0.5 * (key[2] / kp);
            push(w[0], w[1], w[2], size * 2.6, lr * 0.75 * env, lg * 0.75 * env, lb * 0.75 * env, GLOW.soft);
            push(w[0], w[1], w[2], size * 0.9, lr * 2.4 * env, lg * 2.4 * env, lb * 2.4 * env, GLOW.glow);
            const { r: right, u: up } = cam.basis;
            const rays = 8;
            for (let j = 0; j < rays; j++) {
                const a = (j / rays) * Math.PI * 2 + full * 0.12 + 0.2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const mx = right[0] * ca + up[0] * sa;
                const my = right[1] * ca + up[1] * sa;
                const mz = right[2] * ca + up[2] * sa;
                const long = j % 2 ? 0.7 : 1;
                const reach = size * 3.4 * long * (0.6 + 0.4 * smooth(0, 2.5, full));
                const b = 0.55 * env * long;
                push(w[0] + mx * reach, w[1] + my * reach, w[2] + mz * reach, size * 0.32, lr * b, lg * b, lb * b, GLOW.streak, mx, my, mz, (reach / (size * 0.32)) * 0.9);
            }
        }
    }

    // ── Frame ──

    /** Clocks that change rate (the hush, the pour) are integrated, never time × speed. */
    integrate(dt) {
        const { U } = this;
        const t = this.time;
        const hushAge = t - this.hush.at;
        const hushing = hushAge >= 0 && hushAge < this.hush.length;
        const pourAge = t - this.pourAt;
        const pour = pourAge >= 0 && pourAge < 3 ? 1 + 1.2 * (1 - smooth(0, 3, pourAge)) : 1;
        // The hush is as deep as play is cold (a quad mid-fever only slows the world a little),
        // and the heat of play runs the water, the spray and the flight faster (motion: calmer
        // under reduced motion).
        const { depth } = this.hush;
        const {
            warm, hot, fever, punch,
        } = this.look;
        const calm = this.reduced ? 0.5 : 1;
        const waterRate = (hushing ? 1 - 0.85 * depth : 1) * (1 + (0.15 * warm + 0.15 * hot + 0.15 * fever) * calm);
        const sprayRate = (hushing ? 1 - 0.95 * depth : 1) * (1 + (0.15 * hot + 0.15 * fever) * calm);
        let flightRate = (this.reduced ? 0.6 : 1) * (1 + (0.25 * warm + 0.3 * hot + 0.3 * fever) * calm);
        if (hushing) flightRate += (0.05 - flightRate) * depth;
        U.time.value = t;
        U.waterClock.value += dt * waterRate * pour;
        U.sprayClock.value += dt * sprayRate;
        // The sky's one wind blows as the air has it (every layer drifts on the mist's clock).
        U.mistClock.value += dt * (this.air.scalar.wind ?? 1) * calm;
        this.flightClock += dt * flightRate;
        // The falls' width: thin in the hush, swollen in the pour, wide with the chain, in spate
        // with the heat of play (a fever's cataract), and kicked by each beat of it.
        const chain = 1 + 0.05 * Math.min(this.dial, 7);
        const spate = 1 + 0.1 * warm + 0.12 * hot + 0.15 * fever + 0.05 * punch;
        const poured = pourAge >= 0 && pourAge < 3 ? 1 + 0.4 * (1 - smooth(0, 3, pourAge)) : 1;
        // At the run's end the falls thin to threads; the dawn brings them back swollen a moment.
        this.dusk = this.duskLevel(t);
        const dawnAge = t - this.dawnAt;
        const dawned = dawnAge >= 0 && dawnAge < 4 ? 1 + 0.35 * smooth(0, 0.8, dawnAge) * (1 - smooth(0.8, 4, dawnAge)) : 1;
        const thinned = (1 - (1 - DUSK.flow) * this.dusk) * dawned;
        U.flow.value.y = (hushing ? 1 - 0.65 * depth : 1) * poured * chain * spate * thinned;
        U.flow.value.x = waterRate;
        U.drift.value.set(t * 0.0011, t * 0.0004);
        U.starTurn.value = t * 0.004;
        this.post.hush = hushing ? smooth(0, 0.08, hushAge) * depth : Math.max(0, this.post.hush - dt * 6);
    }

    /** The hour's colours and numbers into the uniforms. */
    applyHour(time) {
        const place = this.wheel.placeAt(time);
        const h = hourAt(place, this.hour);
        const { U } = this;
        // The air on its own wheel: it leans the hour's colours (a rising mist, washed air, rain's
        // slate) and scales the hour's numbers; and what is happening in it by itself just now.
        const air = airAt(this.airPin ?? airPlace(time), this.air).scalar;
        leanColours(h.colour, air);
        const smile = this.frame?.plan === 'smile';
        const ctx = this.happenContext;
        ctx.night = h.scalar.stars ?? 0;
        ctx.storm = (h.scalar.shower ?? 0.85) * air.shower * (this.showerScale ?? 1);
        ctx.rays = Boolean(this.tier.rays);
        const hap = happeningAt(time, ctx, this.happening);
        if (this.staged) {
            // A capture's own happening, in place of the slot's (stageHappening).
            const { kind, at } = this.staged;
            const { length } = HAPPENINGS[kind];
            const ramp = Math.min(4, length * 0.3);
            const age = time - at;
            hap.kind = kind;
            hap.at = at;
            hap.length = length;
            hap.age = age;
            hap.slot = this.staged.slot;
            hap.env = age <= 0 || age >= length ? 0 : smooth(0, ramp, age) * (1 - smooth(length - ramp, length, age));
        }
        const live = this.happenings && hap.kind !== null;
        const veil = live && hap.kind === 'veil' ? hap.env : 0;
        const surge = live && hap.kind === 'beams' ? hap.env : 0;
        const rows = U.rows.array;
        COLOUR_ROWS.forEach((name, i) => {
            const c = h.colour[name];
            rows[i].set(c[0], c[1], c[2], 1);
        });
        SCALAR_UNIFORMS.forEach((name) => {
            if (U[name] && h.scalar[name] !== undefined) U[name].value = h.scalar[name];
        });
        U.keyGain.value *= air.gain;
        U.cloud.value *= air.deck;
        U.spray.value *= air.spray;
        U.shadowDepth.value = Math.min(0.85, U.shadowDepth.value * air.wedge * (1 + 0.25 * surge));
        // A veil of rain passing behind the leg brings the bow out by itself, and takes it away.
        U.bowRest.value = clamp(U.bowRest.value + air.bow + 0.3 * veil, 0.12, 0.9);
        U.fogbow.value += air.fogbow;
        U.polar.value *= air.polar;
        U.seaSwell.value = air.swell;
        U.veilAmt.value = air.veil;
        // (The clouds behind the eye cast less as the night comes: the moon's shadows are faint.)
        U.cloudShadow.value = air.shade * (1 - 0.6 * (h.scalar.stars ?? 0));
        // The light the forms are shaded in: the key from behind the eye turned by the hour (its
        // azimuth swung, its elevation nudged), so each hour models the stone its own way; the bows
        // and the wedges keep the true antisolar geometry (U.key).
        {
            const { A } = this.frame;
            const el = Math.asin(clamp(-A[1], -1, 1)) + (h.scalar.keyNudge ?? 0) * DEG;
            const az = Math.atan2(-A[0], -A[2]) + (h.scalar.keySwing ?? 0);
            U.shadeKey.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
            const level = Math.hypot(A[0], A[2]) || 1;
            U.termLine.value.set(A[0] / level, A[2] / level, h.scalar.termRise ?? 0, (h.scalar.termY ?? 0) * 1000);
        }
        // (Never more storm than the shaders were tuned for: the heat of play adds to this.)
        this.showerHour = Math.min(1.25, (h.scalar.shower ?? 0.85) * air.shower * (1 + 0.25 * veil));
        U.showerAmt.value = this.showerHour * (this.showerScale ?? 1);
        U.rainfall.value = clamp01((air.shower - 1) / 0.45 + 0.7 * veil) * (this.showerScale ?? 1);
        U.droplets.value = clamp01(air.droplets + 0.6 * veil);
        // The shower moves across the lower flanks of the tower.
        if (this.showerBase !== undefined) U.shower.value.x = this.showerBase + (smile ? 0 : air.swing);
        // The sky's own numbers: the rays as the hour and the air have them, surging when the clouds
        // behind the eye part by themselves, and at a set piece (a four-line clear, a crown, a level).
        U.rays.value = Math.min(0.85, (h.scalar.rays ?? 0) + air.rays + 0.3 * surge + 0.45 * this.beams.valueAt(time));
        U.cirrus.value = (h.scalar.cirrus ?? 0) * air.cirrus;
        this.post.exposure = (h.scalar.exposure ?? 1) * air.expose;
        this.post.glow = Math.max(0, (h.scalar.glow ?? 0) + air.glow);
        // (The grades are the hour's own arrays, rewritten every frame: the dusk may lean on them.)
        this.post.gradeShadow = h.gradeShadow;
        this.post.gradeLight = h.gradeLight;
    }

    /**
     * The dusk of a run's end on the hour's own numbers (after applyHour and wearHeat): the key
     * sinks, the lens closes, the grade cools; the bows let go; the first stars come out and the
     * Belt of Venus rises; the birds go home (update reads `dusk` for the flock). Nothing here is
     * a flash: it falls over DUSK.fall seconds and lifts over DUSK.rise.
     */
    wearDusk() {
        const { U } = this;
        // (The full circle burns in full colour whatever the hour: even the moonbow's pale night
        // turns to the spectrum while both bows stand, and gives it back as they fade.)
        const full = this.time - this.fullAt;
        if (full >= 0 && full < 12) {
            const env = smooth(0.4, 2.4, full) * (1 - smooth(8, 12, full));
            U.bowSat.value += (Math.max(U.bowSat.value, 0.9) - U.bowSat.value) * env;
            U.bowGain.value *= 1 + 0.3 * env;
        }
        const d = this.dusk;
        if (!(d > 1e-4)) return;
        U.keyGain.value *= 1 - (1 - DUSK.key) * d;
        U.cloudGain.value *= 1 - 0.25 * d;
        U.bowGain.value *= 1 - 0.7 * d;
        U.bowRest.value *= 1 - 0.6 * d;
        U.stars.value = Math.min(1, U.stars.value + 0.45 * d);
        U.twilight.value = Math.min(1, U.twilight.value + 0.5 * d);
        U.rays.value *= 1 - 0.7 * d;
        U.gliderGlow.value = Math.min(1, U.gliderGlow.value + 0.5 * d);
        U.hearth.value = Math.min(1, U.hearth.value + 0.4 * d);
        this.post.exposure *= 1 - (1 - DUSK.dim) * d;
        const gs = this.post.gradeShadow;
        const gl = this.post.gradeLight;
        gs[0] *= 1 - 0.06 * d; gs[2] *= 1 + 0.06 * d;
        gl[0] *= 1 - 0.07 * d; gl[2] *= 1 + 0.05 * d;
    }

    /** The dial eases toward the chain; strokes paint and withdraw one by one (newest first). */
    stepDial(dt) {
        const target = this.time < this.graceUntil ? Math.max(this.dialTarget, this.dial) : this.dialTarget;
        if (this.dial < target) {
            const backlog = target - this.dial;
            const rate = Math.max(1 / STROKE_SECONDS, backlog / 0.8);
            this.dial = Math.min(target, this.dial + rate * dt);
        } else if (this.dial > target) {
            this.dial = Math.max(target, this.dial - dt / UNWIND_SECONDS);
        }
        // The great pour's bow lends the optics a long chain's dial while it stands (its
        // supernumeraries and Alexander's band come in as it is drawn, and go as it fades), and
        // so does a fever: the bows burn deeper and, from the top of it, sing (the band of light
        // running round what is painted).
        const reveal = this.revealNow();
        const twin = this.twinNow();
        this.U.bow.value.w = Math.max(this.dial, reveal ? reveal.dial : 0, twin ? twin.dial : 0, 10.2 * this.look.fever);
    }

    /**
     * The great pour's bow now (REVEAL), or null when none stands: `reach` how far round the light
     * has run from where it kindled (`K`, radians), `z[i]` how much of primary stroke i it has
     * drawn, `w` how bright what it has drawn burns, `hold` its fade (1 → 0), `dial` what it lends
     * the optics, and each stroke's distance from K to its start (`d0`) and its painted span
     * (`span`, its run-on included), read from the frame as it stands.
     */
    revealNow() {
        const R = REVEAL;
        const t = this.time;
        const age = t - this.revealAt;
        const f = this.frame;
        if (!(age >= 0) || t >= this.revealFadeAt + R.fade || !f?.strokes1?.length) return null;
        const rv = this.revealScratch || (this.revealScratch = {
            K: 0,
            reach: 0,
            age: 0,
            w: 0,
            hold: 1,
            dial: 0,
            z: new Float64Array(7),
            d0: new Float64Array(7),
            span: new Float64Array(7),
        });
        const strokes = f.strokes1;
        const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
        const senseOf = (s) => (s.phi1 < s.phi0 ? -1 : 1);
        // Where it kindles: the start every stroke runs away from (the foot, where the leg climbing
        // and the leg plunging start together; the left end of a smile).
        let K = strokes[0].phi0;
        let first = 0;
        for (let i = 1; i < strokes.length && i < 7; i++) {
            const s = strokes[i];
            const back = senseOf(s) * wrap(s.phi0 - strokes[0].phi0);
            if (back < first) {
                first = back;
                K = s.phi0;
            }
        }
        let total = 0;
        for (let i = 0; i < 7; i++) {
            const s = strokes[i];
            if (!s || !(Math.abs(s.phi1 - s.phi0) > 1e-6)) {
                rv.d0[i] = 0;
                rv.span[i] = 0;
                continue;
            }
            const run = s.joins?.[1] ? 0 : RUN_ON[s.hides?.[1] || 0] || 0;
            rv.d0[i] = Math.max(0, senseOf(s) * wrap(s.phi0 - K));
            rv.span[i] = Math.abs(s.phi1 - s.phi0) + run;
            total = Math.max(total, rv.d0[i] + rv.span[i]);
        }
        // The light's run: eased in over `kindle`, then even, reaching the farthest end at `draw`.
        const speed = total / (R.draw - R.kindle / 2);
        const reach = speed * (age < R.kindle ? (age * age) / (2 * R.kindle) : age - R.kindle / 2);
        for (let i = 0; i < 7; i++) rv.z[i] = rv.span[i] > 0 ? clamp01((reach - rv.d0[i]) / rv.span[i]) : 0;
        // Its fade, and a later pour's lift back out of a fade under way.
        let hold = 1 - smooth(this.revealFadeAt, this.revealFadeAt + R.fade, t);
        const LIFT = 0.9;
        if (t < this.revealLiftAt + LIFT) {
            const before = 1 - smooth(this.revealLiftFrom, this.revealLiftFrom + R.fade, t);
            hold = Math.min(hold, Math.max(before, smooth(this.revealLiftAt, this.revealLiftAt + LIFT, t)));
        }
        rv.K = K;
        rv.reach = reach;
        rv.age = age;
        rv.hold = hold;
        rv.w = (1 + (R.peak - 1) * smooth(R.draw, R.draw + R.swell, age)) * hold;
        rv.dial = 7 * smooth(0.1 * R.draw, R.draw + 0.4, age) * hold;
        return rv;
    }

    /**
     * The strokes into U.strokes each frame: how far each is painted (by the chain, and by the
     * great pour's light as it runs round the primary), its link's colour (melted to the spectrum
     * a while after a true bow), the ramps of its two ends, the fresh paint behind each moving end
     * (`dt`, the step just taken, measures its travel), and the brush's head.
     * An end joined to a neighbour (found by the frame) pulls tight only while the neighbour is
     * painted there, the two ramped alike about the joint so they add up to one; an end a set piece
     * or the frame hides runs on under it; an end in open sky is brushed out over ~3.5°.
     */
    writeStrokes(dt = 0) {
        const rows = this.U.strokes.array;
        const f = this.frame;
        const reveal = this.revealNow();
        const twin = this.twinNow();
        const trueBow = this.time - this.trueBowAt;
        const z = this.strokeZ || (this.strokeZ = new Float64Array(STROKES));
        const lens = this.strokeLen || (this.strokeLen = new Float64Array(STROKES));
        const reach = this.strokeReach || (this.strokeReach = new Float64Array(STROKES));
        const strokeAt = (i) => (i < 7 ? f.strokes1[i] : f.strokes2[i - 7]);
        for (let i = 0; i < STROKES; i++) {
            const progress = clamp01(this.dial - i);
            // Its glider's flight: it dives in as the chain begins the stroke, and flies home from
            // where the stroke ends (laid whole, or withdrawn before it was).
            {
                const was = this.laid[i];
                const painting = this.paintFrom[i] > this.paintTo[i];
                if (!painting && was <= 0 && progress > 0) this.paintFrom[i] = this.flightClock;
                if (this.paintFrom[i] > this.paintTo[i] && (progress >= 1 || progress < was)) {
                    this.paintTo[i] = Math.max(this.flightClock, this.paintFrom[i]);
                    this.paintEnd[i] = progress >= 1 ? 1 : was;
                }
            }
            // A stroke laid whole glitters a moment; the last of a bow closes it (the sweep).
            if (progress >= 1 && this.laid[i] < 1) {
                this.laidAt[i] = this.time;
                this.glitterKey[i] = 0;
                if (i === 6 || i === STROKES - 1) this.closeBow(i === 6 ? 0 : 1);
            }
            this.laid[i] = progress;
            let zi = progress;
            let wi = progress > 0 ? 1 : 0;
            const link = this.links[i];
            // A true bow melts its colours into the spectrum.
            let tint = trueBow >= 0 && trueBow < 60 && i < 7 ? 1 - smooth(0, 2, trueBow) : 1;
            const zr = reveal && i < 7 ? reveal.z[i] : 0;
            if (zr > 0) {
                // The pour's light, where it has run: what a link painted keeps its place, and as the
                // light fades it withdraws to that. Its own light is the spectrum (a link's colour
                // only where the link has painted), and a link coming in while it fades comes in
                // over its first strokes of paint, never all at once.
                zi = progress > 0 ? progress + Math.max(0, zr - progress) * reveal.hold : zr;
                wi = Math.max(progress > 0 ? smooth(0, ONSET, progress) : 0, reveal.w);
                tint *= smooth(0, 0.3, progress);
                // A stroke it lays glitters as one the chain lays, in the light's own colour.
                if (zr >= 1 && !this.revealLaid[i]) {
                    this.revealLaid[i] = 1;
                    if (progress < 1) {
                        this.laidAt[i] = this.time;
                        this.glitterKey[i] = 1;
                    }
                }
            }
            // The twin bow's light on the secondary, the same way (a back-to-back, a crown).
            const zt = twin && i >= 7 ? twin.z[i - 7] : 0;
            if (zt > 0) {
                zi = progress > 0 ? progress + Math.max(0, zt - progress) * twin.hold : zt;
                wi = Math.max(progress > 0 ? smooth(0, ONSET, progress) : 0, twin.w);
                tint *= smooth(0, 0.3, progress);
                if (zt >= 1 && !this.twinLaid[i - 7]) {
                    this.twinLaid[i - 7] = 1;
                    if (progress < 1) {
                        this.laidAt[i] = this.time;
                        this.glitterKey[i] = 1;
                    }
                }
            }
            rows[i].z = zi;
            rows[i].w = wi;
            z[i] = zi;
            const s = strokeAt(i);
            lens[i] = s ? Math.abs(s.phi1 - s.phi0) : 0;
            rows[STROKES + i].set(link[0], link[1], link[2], tint);
        }
        // How tight a stroke's side of a joint is: a start once its brush has left it, an end once
        // the stroke is laid.
        const side = (i, end) => {
            if (end) return z[i] >= 1 ? 1 : 0;
            return smooth(0, JOIN_ARC, z[i] * lens[i]);
        };
        const E = STROKE_END;
        for (let i = 0; i < STROKES; i++) {
            const s = strokeAt(i);
            const row = rows[STROKES * 2 + i];
            if (!s || !(z[i] > 0)) {
                row.set(0, E.free, 0, E.free);
                reach[i] = 0;
                continue;
            }
            const base = i < 7 ? 0 : 7;
            const len = lens[i];
            const joins = s.joins || [null, null];
            const hides = s.hides || [0, 0];
            const runOn = (h) => RUN_ON[h] || 0;
            // Where the brush stands along the stroke (its run-on included): FRESH reads its travel.
            reach[i] = z[i] * (len + (joins[1] ? 0 : runOn(hides[1])));
            // The start.
            let c0 = 0;
            let h0 = E.free;
            if (joins[0]) {
                const t = side(i, 0) * side(base + joins[0].k, joins[0].end);
                h0 = E.free + (E.tight - E.free) * t;
            } else if (hides[0]) {
                c0 = -runOn(hides[0]) / 2;
                h0 = runOn(hides[0]) / 2;
            }
            // The end: the brush's head while it paints (running on under a hiding card), then
            // the laid end.
            let c1;
            let h1;
            const endRun = joins[1] ? 0 : runOn(hides[1]);
            if (z[i] < 1) {
                c1 = z[i] * (len + endRun);
                h1 = E.head;
            } else if (joins[1]) {
                const t = side(i, 1) * side(base + joins[1].k, joins[1].end);
                c1 = len;
                h1 = E.free + (E.tight - E.free) * t;
            } else if (endRun > 0) {
                c1 = len + endRun / 2;
                h1 = endRun / 2;
            } else {
                c1 = len;
                h1 = E.free;
            }
            row.set(c0, h0, c1, h1);
        }
        // The fresh paint behind each end (FRESH): how far back it reaches (the end's travel over
        // FRESH.span s) and how live it is (it opens over FRESH.settle s once the end stops). A
        // seek writes without a step and measures nothing; a new cut starts the travel over.
        const { fresh } = this;
        const measure = fresh.key === f.solvedFor && dt > 0;
        for (let i = 0; i < STROKES; i++) {
            const row = rows[STROKES * 3 + i];
            if (!(z[i] > 0)) {
                fresh.reach[i] = 0;
                fresh.at[i] = -1e4;
                row.set(FRESH.min, 0, 0, 0);
                continue;
            }
            const moved = Math.abs(reach[i] - fresh.reach[i]);
            if (measure && moved > 1e-7) {
                fresh.at[i] = this.time;
                fresh.speed[i] = Math.min(FRESH.fastest, moved / dt);
            }
            fresh.reach[i] = reach[i];
            const live = 1 - smooth(0, FRESH.settle, this.time - fresh.at[i]);
            row.set(Math.max(FRESH.min, fresh.speed[i] * FRESH.span), live, 0, 0);
        }
        fresh.key = f.solvedFor;
        // The brush's head: the stroke the dial is painting now (never while it unwinds, nor while
        // the pour's light runs the bow), its glint lingering HEAD_FADE s on the stroke just laid.
        const { head } = this;
        const n = Math.floor(this.dial);
        const part = this.dial - n;
        if (part > 1e-4 && n < STROKES && this.dial > head.dial && !reveal && !(twin && n >= 7)) {
            const s = strokeAt(n);
            if (s) {
                const hides = s.hides || [0, 0];
                const sense = s.phi1 < s.phi0 ? -1 : 1;
                const endRun = s.joins?.[1] ? 0 : RUN_ON[hides[1]] || 0;
                head.phi = s.phi0 + sense * part * (lens[n] + endRun);
                head.bow = n < 7 ? 0 : 1;
                head.sense = sense;
                const link = this.links[n];
                head.rgb[0] = link[0]; head.rgb[1] = link[1]; head.rgb[2] = link[2];
                head.at = this.time;
            }
        }
        head.dial = this.dial;
        const strength = 1 - smooth(0, HEAD_FADE, this.time - head.at);
        this.U.bowHead.value.set(head.phi, head.bow, strength, head.sense);
        this.U.bowHeadColour.value.set(head.rgb[0], head.rgb[1], head.rgb[2], 0);
    }

    /**
     * The widest free band of sky right of the board's card and the HUD (with their calm fade),
     * split by the Far Gate's hull: the room the altocumulus deck has to lie in as a field.
     */
    deckRoom(f) {
        const { layout } = this;
        const cards = layout?.cards || [];
        if (!cards.length && !layout?.hud) return 1;
        let left = 0;
        for (const c of cards) left = Math.max(left, c.x1);
        if (layout.hud) left = Math.max(left, layout.hud.x1);
        left += 0.05;
        const g = this.placement.gate;
        if (!g) return Math.max(0, 0.98 - left);
        const dist = Math.hypot(g.pos[0], g.pos[2]) || PLAN.gate.dist;
        const half = Math.atan((PLAN.gate.width * g.scale) / 2 / dist);
        const d = this.scratch.roomDir || (this.scratch.roomDir = [0, 0, -1]);
        const scr = this.scratch.roomScr || (this.scratch.roomScr = { x: 0, y: 0, front: false });
        const xAt = (b) => {
            d[0] = Math.sin(b);
            d[1] = 0;
            d[2] = -Math.cos(b);
            return project(d, f.cam, scr).x;
        };
        const g0 = Math.min(xAt(g.bearing - half), xAt(g.bearing + half));
        const g1 = Math.max(xAt(g.bearing - half), xAt(g.bearing + half));
        return Math.max(0, g0 - 0.02 - left, 0.98 - Math.max(left, g1 + 0.02));
    }

    /** A bow has closed: a run of light sweeps along it, and the sky flares a little (governed). */
    closeBow(bow) {
        this.closedAt[bow] = this.time;
        const f = this.frame;
        const strokes = bow ? f.strokes2 : f.strokes1;
        if (!strokes?.length) return;
        const mid = (strokes[0].phi0 + strokes[strokes.length - 1].phi1) / 2;
        const d = this.scratch.paintDir || (this.scratch.paintDir = [0, 0, 0]);
        const scr = this.scratch.paintScr || (this.scratch.paintScr = { x: 0, y: 0, front: false });
        this.screenOf(bowPoint(f.A, f.basis, bow ? f.R2 : f.R1, mid, d), scr);
        if (scr.front) this.flare(scr.x, scr.y, 0.25, bow ? 0.4 : 0.32, this.hour.colour.key);
    }

    /**
     * The paint's own light, for the glow layer: the brush's head as a comet of its link's colour
     * on the bow where the glider paints; glitter twinkling down off each stroke just laid; and,
     * when a bow closes, a run of light sweeping along its whole arc. Only where the bow is seen
     * (never under a card or the HUD).
     */
    emitPaint(push) {
        const f = this.frame;
        if (!f?.strokes1) return;
        const D = PAINT.depth;
        const d = this.scratch.paintDir || (this.scratch.paintDir = [0, 0, 0]);
        const scr = this.scratch.paintScr || (this.scratch.paintScr = { x: 0, y: 0, front: false });
        // A light at φ on a bow, `off` radians across it: pushed if it is seen.
        const at = (bow, phi, off, drop, radius, r, g, b, shape) => {
            bowPoint(f.A, f.basis, (bow ? f.R2 : f.R1) + off, phi, d);
            d[1] -= drop;
            this.screenOf(d, scr);
            if (!scr.front || scr.x < 0 || scr.x > 1 || scr.y < 0 || scr.y > this.edgeAt(scr.x)) return;
            if (overInterface(scr.x, scr.y, this.layout)) return;
            push(d[0] * D, d[1] * D, d[2] * D, radius * D, r, g, b, shape);
        };
        const white = (c, k) => c * (1 - k) + k;
        // The brush's head, while it paints (and a moment after): a hot core in a halo of the link's
        // colour, a few glints trailing it along the arc.
        const { head } = this;
        const strength = (1 - smooth(0, HEAD_FADE, this.time - head.at)) * (this.reduced ? 0.6 : 1);
        if (strength > 0.02) {
            const [lr, lg, lb] = head.rgb;
            const peak = Math.max(lr, lg, lb, 1e-3);
            const cr = lr / peak;
            const cg = lg / peak;
            const cb = lb / peak;
            at(head.bow, head.phi, 0, 0, 0.016, cr * 1.6 * strength, cg * 1.6 * strength, cb * 1.6 * strength, GLOW.soft);
            at(head.bow, head.phi, 0, 0, 0.005, white(cr, 0.6) * 5 * strength, white(cg, 0.6) * 5 * strength, white(cb, 0.6) * 5 * strength, GLOW.glow);
            for (let k = 1; k <= 6; k++) {
                const tw = 0.55 + 0.45 * Math.sin(this.time * 23 + k * 2.7);
                const b = (1 - k / 7) * 2.6 * strength * tw;
                const across = (hash(k * 3.3 + head.at) - 0.5) * 0.012;
                at(head.bow, head.phi - head.sense * k * 0.022, across, 0, 0.0035, white(cr, 0.5) * b, white(cg, 0.5) * b, white(cb, 0.5) * b, GLOW.glint);
            }
        }
        // The great pour's light, white-gold (the hour's key, whitened): it catches first where it
        // kindles, a soft swell there, then runs round the bow as a comet at each front, a few
        // glints trailing it, until the bow is whole.
        const sun = this.hour.colour.key;
        const sunPeak = Math.max(sun[0], sun[1], sun[2], 1e-3);
        const light = this.scratch.revealLight || (this.scratch.revealLight = [1, 1, 1]);
        light[0] = white(sun[0] / sunPeak, 0.55);
        light[1] = white(sun[1] / sunPeak, 0.55);
        light[2] = white(sun[2] / sunPeak, 0.55);
        const reveal = this.revealNow();
        if (reveal) {
            const calm = this.reduced ? 0.6 : 1;
            const kindle = smooth(0, 0.25, reveal.age) * (1 - smooth(0.4, 1.4, reveal.age)) * calm;
            if (kindle > 0.02) {
                const k = 1.5 * kindle;
                at(0, reveal.K, 0, 0, 0.03, light[0] * k, light[1] * k, light[2] * k, GLOW.soft);
                at(0, reveal.K, 0, 0, 0.007, 4 * kindle, 4 * kindle, 4 * kindle, GLOW.glow);
            }
            const lit = smooth(0, 0.35, reveal.age) * calm;
            for (let i = 0; i < 7; i++) {
                const zr = reveal.z[i];
                const s = f.strokes1[i];
                if (!s || !(zr > 0 && zr < 1) || zr <= this.laid[i]) continue;
                const sense = s.phi1 < s.phi0 ? -1 : 1;
                const phi = s.phi0 + sense * zr * reveal.span[i];
                at(0, phi, 0, 0, 0.018, light[0] * 1.5 * lit, light[1] * 1.5 * lit, light[2] * 1.5 * lit, GLOW.soft);
                at(0, phi, 0, 0, 0.005, 5 * lit, 5 * lit, 5 * lit, GLOW.glow);
                for (let k = 1; k <= 6; k++) {
                    const tw = 0.55 + 0.45 * Math.sin(this.time * 23 + k * 2.7 + i);
                    const b = (1 - k / 7) * 2.4 * lit * tw;
                    const across = (hash(k * 3.3 + i * 1.7) - 0.5) * 0.012;
                    const back = phi - sense * k * 0.026;
                    at(0, back, across, 0, 0.0035, light[0] * b, light[1] * b, light[2] * b, GLOW.glint);
                }
            }
        }
        // The twin bow's light, the same comet on each front of the secondary as it is drawn.
        const twin = this.twinNow();
        if (twin) {
            const lit = smooth(0, 0.35, twin.age) * (this.reduced ? 0.6 : 1);
            for (let i = 0; i < 5; i++) {
                const zt = twin.z[i];
                const s = f.strokes2[i];
                if (!s || !(zt > 0 && zt < 1) || zt <= this.laid[7 + i]) continue;
                const sense = s.phi1 < s.phi0 ? -1 : 1;
                const phi = s.phi0 + sense * zt * twin.span[i];
                at(1, phi, 0, 0, 0.018, light[0] * 1.3 * lit, light[1] * 1.3 * lit, light[2] * 1.3 * lit, GLOW.soft);
                at(1, phi, 0, 0, 0.005, 4.4 * lit, 4.4 * lit, 4.4 * lit, GLOW.glow);
                for (let k = 1; k <= 5; k++) {
                    const tw = 0.55 + 0.45 * Math.sin(this.time * 23 + k * 2.7 + i * 1.3);
                    const b = (1 - k / 6) * 2.2 * lit * tw;
                    const across = (hash(k * 3.3 + i * 2.9 + 7) - 0.5) * 0.012;
                    at(1, phi - sense * k * 0.026, across, 0, 0.0035, light[0] * b, light[1] * b, light[2] * b, GLOW.glint);
                }
            }
        }
        // Glitter off each stroke just laid: points of its colour across the band, twinkling and
        // drifting down off the bow as they fade.
        for (let i = 0; i < STROKES; i++) {
            const age = this.time - this.laidAt[i];
            if (age < 0 || age > PAINT.glitter) continue;
            const s = i < 7 ? f.strokes1[i] : f.strokes2[i - 7];
            if (!s) continue;
            const bow = i < 7 ? 0 : 1;
            const link = this.glitterKey[i] ? light : this.links[i];
            const peak = Math.max(link[0], link[1], link[2], 1e-3);
            const fade = (1 - age / PAINT.glitter) ** 1.5;
            for (let k = 0; k < PAINT.glints; k++) {
                const h0 = hash(i * 17.3 + k * 1.618);
                const h1 = hash(i * 5.1 + k * 3.7 + 0.5);
                const phi = s.phi0 + (s.phi1 - s.phi0) * h0;
                const tw = this.reduced ? 0.8 : 0.5 + 0.5 * Math.sin(this.time * (14 + h1 * 12) + h0 * 40);
                const b = fade * tw * 2.4;
                const drop = age * age * 0.006 * (0.5 + h1);
                const lr = white(link[0] / peak, 0.45) * b;
                const lg = white(link[1] / peak, 0.45) * b;
                const lb = white(link[2] / peak, 0.45) * b;
                at(bow, phi, (h1 - 0.5) * 0.026, drop, 0.003 + h1 * 0.002, lr, lg, lb, k % 3 === 0 ? GLOW.glint : GLOW.glow);
            }
        }
        // On a break the painted arc sheds the colours of the links as
        // droplets. Use the same angular cut-outs as the moving brush.
        const parting = this.time - this.partingAt;
        if (!this.combo && parting >= 0 && parting < 2.1 && !this.reduced && !this.ended && !prefersReducedFlashing()) {
            for (let i = 0; i < 7; i++) {
                const s = f.strokes1[i];
                if (!s || this.laid[i] < 0.01) continue;
                for (let j = 0; j < 5; j++) {
                    const h = hash(31 * i + j);
                    const a = parting - h * 0.8;
                    if (a < 0 || a >= 1.3) continue;
                    const phi = s.phi0 + (s.phi1 - s.phi0) * (j + h) * (this.laid[i] / 5);
                    const gain = smooth(0, 0.22, a) * (1 - smooth(0.35, 1.3, a)) * 2.1;
                    const c = this.links[i] || SPECTRUM[i];
                    at(
                        0,
                        phi,
                        0,
                        a * a * (0.07 + 0.08 * h),
                        0.003 + h * 0.003,
                        c[0] * gain,
                        c[1] * gain,
                        c[2] * gain,
                        j % 2 ? GLOW.glow : GLOW.glint,
                    );
                }
            }
        }
        // The sweep: a bow just closed is run along end to end by a band of light and its glints.
        for (let bow = 0; bow < 2; bow++) {
            const age = this.time - this.closedAt[bow];
            if (age < 0 || age > PAINT.sweep) continue;
            const strokes = bow ? f.strokes2 : f.strokes1;
            if (!strokes?.length) continue;
            const a = strokes[0].phi0;
            const b = strokes[strokes.length - 1].phi1;
            const run = smooth(0, PAINT.sweep * 0.8, age);
            const fade = 1 - smooth(PAINT.sweep * 0.6, PAINT.sweep, age);
            const { key } = this.hour.colour;
            const kp = Math.max(key[0], key[1], key[2], 1e-3);
            const phi = a + (b - a) * run;
            at(bow, phi, 0, 0, 0.022, (key[0] / kp) * 2.2 * fade, (key[1] / kp) * 2.2 * fade, (key[2] / kp) * 2.2 * fade, GLOW.soft);
            at(bow, phi, 0, 0, 0.006, 5 * fade, 5 * fade, 5 * fade, GLOW.glow);
            for (let k = 1; k <= 10; k++) {
                const back = phi - Math.sign(b - a) * k * 0.03;
                if ((back - a) * Math.sign(b - a) < 0) break;
                const tw = 0.5 + 0.5 * Math.sin(this.time * 31 + k * 1.9 + bow);
                const bb = (1 - k / 11) * 2.8 * fade * tw;
                at(bow, back, (hash(k * 7.7 + bow) - 0.5) * 0.02, k * 0.0008, 0.0035, bb, bb, bb, GLOW.glint);
            }
        }
    }

    /**
     * The glory: one ring per line after the hush (more as quads feed it), holding, then sinking
     * into the mist; a feed while it sinks lifts it back from where it stands. Closed form in the
     * clock: rings out of their opening times, the hold out of `holdUntil` and its lift.
     */
    stepGlory() {
        const { U } = this;
        const t = this.time;
        const g = this.glory;
        const opposition = this.oppose.valueAt(t);
        const age = t - g.openAt;
        if (g.openAt < -1e3) {
            U.glory.value.set(0, 0, opposition, this.oppRest);
            return;
        }
        let rings = 0;
        for (let k = 0; k < g.rings; k++) if (t >= g.ringAt[k]) rings = k + 1;
        const opening = rings > 0 ? clamp01((t - g.ringAt[rings - 1]) / 0.5) : 0;
        const reveal = rings > 0 ? 1.2 + (rings - 1 + opening) * 1.05 : 0;
        let hold = 1 - smooth(g.holdUntil, g.holdUntil + GLORY_FADE, t);
        if (t < g.liftAt + GLORY_LIFT) {
            const before = 1 - smooth(g.liftFrom, g.liftFrom + GLORY_FADE, t);
            hold = Math.min(hold, Math.max(before, smooth(g.liftAt, g.liftAt + GLORY_LIFT, t)));
        }
        const strength = age < 0 ? 0 : hold * smooth(0, 0.3, age);
        U.glory.value.set(strength, reveal, opposition, this.oppRest);
        // The wedges deepen while it holds.
        U.shadowDepth.value = Math.min(0.85, U.shadowDepth.value + 0.35 * strength);
        // The light behind us flares as the hush ends, and as a quad or a crown feeds it (governed:
        // what the governor holds back glows on in the terraces).
        if (t >= g.flareAt) {
            g.flareAt = Infinity;
            const A = this.frame.Ascreen;
            // Kept to the glory's own neighbourhood: the payoff's light is its rings, not a lift
            // of the whole lower frame.
            this.flare(A.x, A.y, 0.2, g.flareStrength, this.hour.colour.key, 'set');
        }
        // The great pour: every held colour goes down at once.
        if (this.pourAt > -1e3 && this.time >= this.pourAt && !this.pourDone) {
            this.pourDone = true;
            this.releaseOldest(Infinity, this.time, 0.1);
        }
        if (this.time < this.pourAt) this.pourDone = false;
    }

    /** The Far Gate's spillway (perfect clear only): a curtain unrolling from its threshold. */
    stepSpillway() {
        const age = this.time - this.spillwayAt;
        const { U } = this;
        if (age < 0 || age > 16) {
            clearFall(U.falls, SLOT.spillway);
            return;
        }
        const p = PLAN.gate;
        const flow = age < 13 ? 1 : 1 - smooth(13, 16, age);
        const { weir } = this.parts.isles.anchors;
        // Sized to its notch (a fifteenth of the gate's width) at the gate's own scale in this layout.
        const scale = this.placement?.gate?.scale ?? 1;
        writeFall(U.falls, SLOT.spillway, {
            // From the attic's weir: a thread widening into a curtain through the opening, down most
            // of the arch's height (the gate is two kilometres tall), going to mist inside it.
            lip: this.isleToWorld('gate', weir.x, weir.y, weir.z),
            dir: this.isleDir('gate', 0, 1),
            v0: 9,
            width: p.width * 0.15 * scale * (0.45 + 0.5 * smooth(0, 2, age)),
            spread: 7 * scale,
            duration: SPILLWAY.duration,
            breakAt: SPILLWAY.breakAt,
            mistAt: SPILLWAY.mistAt,
            flow,
            kind: FALL_KIND.pour,
            // Thirteen kilometres off, a kilometre of fall would take the whole beat to unroll at
            // water speed: it unrolls faster than its water falls (no one can time it from here).
            bornAt: U.waterClock.value - age * SPILLWAY.unroll,
            // It hangs across its notch as a curtain (lit on its face), glass over the weir; its
            // flanks barely arc back, so they never fall behind the sill into the drape.
            form: 0.25,
            lipT: 1.2,
        });
    }

    /**
     * The bursts standing in the Mother's plume now (into `out`): how high they throw it (m), how
     * much they thicken it, and the bow a tower adds. A long drop's swell is armed for when its jet
     * lands (ahead of the clock), a three-line clear's tower at once; one armed while another
     * stands carries it on (every envelope is kept, the plume takes the most of them, so a quick
     * run of drops never throws it down and up again), and a seek forgets them. A tower's bow asks
     * the flash governor first. Under reduced motion nothing is thrown: the plume thickens slowly.
     */
    sprayBursts(out) {
        if (!this.sprayArms) this.sprayArms = [];
        const arms = this.sprayArms;
        const queue = this.sprayQueue;
        for (let q = 0; q < queue.length; q++) {
            const { kind, at, scale } = queue[q];
            let grant = null;
            if (kind.bow > 0) {
                // About a twentieth of the frame brightened by a third, held while it stands.
                const g = this.flashes.request('routine', 0.35, 0.05, 0, at, kind.length * 0.45);
                grant = { at: g.at, ramp: g.ramp, gain: Math.min(1, g.strength / 0.35) };
            }
            // Keep every one still standing (a crowd of drops lets its oldest swell go first).
            for (let i = arms.length - 1; i >= 0; i--) {
                if (this.time - arms[i].at >= arms[i].kind.length) arms.splice(i, 1);
            }
            if (arms.length >= SPRAY_BURST.most) {
                const swell = arms.findIndex((a) => a.kind === SPRAY_BURST.swell);
                arms.splice(Math.max(0, swell), 1);
            }
            arms.push({
                at, kind, grant, scale,
            });
        }
        queue.length = 0;
        out.lift = 0;
        out.thick = 0;
        out.bow = 0;
        const ramp = this.reduced ? 1.2 : 0.3;
        for (let i = 0; i < arms.length; i++) {
            const {
                at, kind, grant, scale,
            } = arms[i];
            const age = this.time - at;
            if (age < 0 || age >= kind.length) continue;
            const env = smooth(0, ramp, age) * (1 - smooth(kind.length * 0.45, kind.length, age));
            if (!this.reduced) out.lift = Math.max(out.lift, kind.height * scale * (1 - Math.exp(-age / 0.7)) * env);
            out.thick = Math.max(out.thick, env * (kind === SPRAY_BURST.tower ? 0.8 : 0.4));
            if (grant && grant.gain > 0) {
                const g = this.time - grant.at;
                const lit = g > 0 ? smooth(0, Math.max(ramp, grant.ramp), g) * (1 - smooth(kind.length * 0.45, kind.length, age)) : 0;
                out.bow = Math.max(out.bow, kind.bow * grant.gain * lit);
            }
        }
        // The heat of play keeps the plume up: hot, it climbs; in a fever it stands as a tower
        // with the bow in it (over seconds, as the heat does: never a flash). No throw under
        // reduced motion: there it only thickens.
        const { hot, fever } = this.look;
        if (!this.reduced) out.lift = Math.max(out.lift, 10 * hot + 28 * fever);
        out.thick = Math.max(out.thick, 0.25 * hot + 0.5 * fever);
        out.bow = Math.max(out.bow, 0.2 * hot + 0.5 * fever);
        return out;
    }

    /**
     * Every puff of spray at a spray clock, handed to `put` (x, y, z, radius, density, spin, tint,
     * bow, out x, out z, height, role), each in a role (SPRAY): the Mother Fall's lip (beads off her
     * corners riding down with her), the veil the wind tears off her open edge as she falls, and
     * the plume she boils into where the frame's lower edge cuts her (her life is solved against
     * it, so the plume always stands on screen); the span's break and its foot; a little at each
     * horsetail's end. `burst` (sprayBursts) throws part of the plume up as a tower.
     */
    sprayPuffs(clock, water, burst, put) {
        const { U } = this;
        const rows = U.falls.array;
        const flow = U.flow.value.y;
        const cap = this.parts.spray.capacity;
        const { warm, hot, fever } = this.look;
        const level = (this.hour.scalar.spray ?? 1) * (1 + 0.3 * Math.min(this.dial, 7))
            * (0.5 + 0.5 * Math.min(1, flow)) * (1 + 0.3 * warm + 0.3 * hot + 0.4 * fever);
        // What the layout lets it cover: fewer puffs, and smaller.
        const fit = this.sprayFit ?? 1;
        const fitN = Math.sqrt(fit);
        const fitR = Math.sqrt(fitN);
        const p = this.scratch.a;
        const { r: right, f: ahead } = this.frame.cam.basis;
        // Across the view and toward it, on the ground (a heap is wider across than it is deep).
        const al = Math.hypot(ahead[0], ahead[2]) || 1;
        const fx = ahead[0] / al;
        const fz = ahead[2] / al;
        // A small tier gives its few puffs to the plume first.
        const lean = cap < 400 ? 0.6 : 1;
        let id = 0;
        for (const e of SPRAY_EMITTERS) {
            const fall = this.fallCpu[e.slot];
            if (!fall) continue;
            // The flow its row carries now (the span runs broad after a clear): the width drawn.
            fall.flow = rows[e.slot * 3 + 2].z;
            const tFrame = fall.tFrame ?? fall.duration;
            // The lip's heading (its tangent, left of the heading, is (dz, −dx)), on the ground.
            const dx = fall.dir[0];
            const dz = fall.dir[1];
            const n = Math.floor(cap * e.share * (e.role === SPRAY_ROLE.plume ? 2 - lean : lean) * fitN);
            const thrown = e.mother && e.role === SPRAY_ROLE.plume ? burst : null;
            const heaped = e.role === SPRAY_ROLE.plume || e.role === SPRAY_ROLE.foot;
            const veil = e.role === SPRAY_ROLE.veil;
            for (let k = 0; k < n; k++, id++) {
                const h0 = hash(id + 0.13);
                const h1 = hash(id * 1.7 + 4.1);
                const h2 = hash(id * 2.3 + 9.7);
                const h3 = hash(id * 3.1 + 2.9);
                const life = e.life[0] + (e.life[1] - e.life[0]) * h1;
                const phase = frac(clock / life + h0);
                const age = phase * life;
                // Where on the fall it leaves from (a share of the drop the frame shows); a lip's
                // bead rides down with the water. (A plume heaps up from its foot: most of it low,
                // its biggest billows lowest.)
                // (Only the plume gathers low: a thread's breath spreads evenly down its last stretch.)
                const low = e.role === SPRAY_ROLE.plume ? Math.sqrt(h2) : h2;
                const hh = e.h[0] + (e.h[1] - e.h[0]) * low;
                const t = tFrame * Math.sqrt(hh) + (e.ride ?? 0) * age;
                fallPoint(fall, t, p, water);
                const half = fallHalfWidth(fall, t, flow);
                // Out from the centre line: the lip off both corners, the veil off the open edge
                // (some of it out past it), a heap all round the column, wider across the view
                // than toward it; each puff at its own pace, so the heap has no wall.
                const side = veil && fall.open ? fall.open : Math.sign(h3 - 0.5) || 1;
                const past = e.past && frac(h3 * 3.7) < 0.34;
                const [a0, a1] = past ? e.past : e.across;
                const pace = heaped ? 0.45 + 1.1 * frac(h3 * 5.9) : 1;
                const reach = (a0 + (a1 - a0) * frac(h3 * 7.3)) * half + e.out * age * pace;
                let ox;
                let oz;
                if (heaped) {
                    const ang = h1 * Math.PI * 2;
                    const ca = Math.cos(ang);
                    const sa = Math.sin(ang) * 0.5;
                    ox = right[0] * ca - fx * sa;
                    oz = right[2] * ca - fz * sa;
                } else {
                    const ang = (side < 0 ? Math.PI : 0) + (h0 - 0.5) * 0.9;
                    const ca = Math.cos(ang);
                    // The veil hangs in front of the curtain (never between it and the stone).
                    const sa = veil ? Math.abs(Math.sin(ang)) * 0.8 : Math.sin(ang) * (Math.sin(ang) < 0 ? 0.45 : 0.8);
                    // Along the tangent (dz, −dx) and the heading (dx, dz).
                    ox = dz * ca + dx * sa;
                    oz = -dx * ca + dz * sa;
                }
                const wind = e.drift * age * (heaped ? 0.6 + 0.8 * frac(h2 * 3.3) : 1);
                let lift = e.rise * age * (0.6 + 0.8 * h2);
                let size = (e.size[0] + (e.size[1] - e.size[0]) * frac(h2 * 5.3 + h1)) * (0.55 + 0.9 * phase) * (0.6 + 0.6 * low) * fitR;
                let density = e.density * Math.sin(Math.PI * Math.min(1, phase * 1.15)) * Math.min(2, level) * (0.6 + 0.4 * h1);
                let { bow } = e;
                if (thrown) {
                    density *= 1 + 0.5 * thrown.thick;
                    // The tower: half the plume is thrown up out of it, the bow standing in it; its
                    // crown tapers into wisps and the curtain still shows through it.
                    if (h0 < 0.55 && (thrown.lift > 0 || thrown.bow > 0)) {
                        const up = thrown.lift * (0.25 + 0.75 * frac(h0 * 9.1));
                        const s = up / SPRAY_BURST.tower.height;
                        lift += up;
                        size *= 1 - 0.45 * Math.min(1, s);
                        density = Math.min(density, 0.75 / Math.max(0.35, s));
                        bow += thrown.bow;
                    }
                }
                // Spray behind the curtain is seen through it.
                if (oz * dz + ox * dx < 0 && !heaped) density *= 0.5;
                const x = p[0] + ox * reach + right[0] * wind;
                const y = p[1] + lift;
                const z = p[2] + oz * reach + right[2] * wind;
                // How far up its plume (its crown takes the light from above).
                const height = clamp01(1 - (hh - e.h[0]) / Math.max(1e-3, e.h[1] - e.h[0]) + lift / Math.max(1, half * 4));
                put(x, y, z, size, density, h0 * 6.28 + phase * 0.6, h2, bow, ox, oz, height, e.role);
            }
        }
    }

    /** Spray, closed form in the spray clock (sprayPuffs), laid far to near. */
    emitSpray() {
        const { spray } = this.parts;
        if (!spray) return;
        spray.begin();
        this.sprayPuffs(this.U.sprayClock.value, this.U.waterClock.value, this.sprayBursts(this.scratch.burst ??= {}), spray.push);
        // Far to near (the eye is at the origin, give or take its breath).
        spray.sort(0, 0, 0);
        spray.end();
    }

    /**
     * How much of the frame the spray covers at rest in this layout (screens of quads, the mean of
     * a few moments), and the share of its puffs' fill the layout may keep (sprayFill): the world
     * calls this when a layout places the falls.
     */
    fitSpray() {
        return drainSteps(this.fitSpraySteps());
    }

    /** `fitSpray` as steps (writeStaticFallsSteps): a yield between its moments once a slice has run. */
    * fitSpraySteps(clock = stepClock(LAYOUT_SLICE_MS)) {
        if (!this.parts.spray) return 1;
        this.sprayFit = 1;
        const { basis: { f, r, u }, tanX, tanY } = this.frame.cam;
        const still = { lift: 0, thick: 0, bow: 0 };
        let area = 0;
        const span = (c, h) => Math.max(0, Math.min(1, c + h) - Math.max(0, c - h));
        const add = (x, y, z, radius) => {
            const zf = x * f[0] + y * f[1] + z * f[2];
            if (zf < 1) return;
            const cx = 0.5 + (0.5 * (x * r[0] + y * r[1] + z * r[2])) / (zf * tanX);
            const cy = 0.5 - (0.5 * (x * u[0] + y * u[1] + z * u[2])) / (zf * tanY);
            area += span(cx, (0.5 * radius) / (zf * tanX)) * span(cy, (0.5 * radius) / (zf * tanY));
        };
        const moments = 6;
        for (let k = 0; k < moments; k++) {
            if (k > 0 && clock.due()) {
                yield 'spray fit';
                clock.restart();
            }
            this.sprayPuffs(k * 1.618, k * 1.618, still, add);
        }
        area /= moments;
        this.sprayFit = Math.min(1, sprayFill(this.parts.spray.capacity) / Math.max(area, 1e-6));
        this.sprayArea = area * this.sprayFit;
        return this.sprayFit;
    }

    /** The newest held pools light the stone round them (the shader reads `tier.lamps` rows). */
    writeLamps() {
        const rows = this.U.lamps.array;
        const n = Math.min(12, this.tier.lamps);
        const live = [];
        this.held.forEach((h, slot) => {
            const age = this.time - h.at;
            if (age < 0 || age > 30) return;
            live.push(slot);
        });
        live.sort((a, b) => this.held[b].at - this.held[a].at);
        for (let i = 0; i < 12; i++) {
            const slot = i < n ? live[i] : undefined;
            if (slot === undefined) {
                rows[i * 2].set(0, -1e5, 0, 1);
                rows[i * 2 + 1].set(0, 0, 0, 0);
                continue;
            }
            const h = this.held[slot];
            const info = this.poolSlots.find((p) => p.slot === slot);
            const age = this.time - h.at;
            const env = smooth(0, 0.3, age) * (age < 18 ? 1 : Math.exp(-(age - 18) / 6))
                * (h.released ? Math.max(0, 1 - (this.time - h.releasedAt) / 0.8) : 1) * this.jewel;
            const w = info ? info.world : [0, -1e5, 0];
            rows[i * 2].set(w[0], w[1] - 3, w[2], 9);
            rows[i * 2 + 1].set(h.rgb[0], h.rgb[1], h.rgb[2], env);
        }
    }

    // At the front of the distant curtain individual drops catch the sun.
    // Keep them behind the near isles and give the last slots to rain only
    // after the play effects and the lights in the arch have been drawn.
    emitRain(push) {
        const strength = this.U.rainfall.value;
        if (strength < 0.01 || this.reduced || this.ended) return;
        const { x: bearing, y: width } = this.U.shower.value;
        const clock = this.U.mistClock.value;
        const count = Math.min(196, Math.floor(this.parts.fx.glows.capacity * 0.18));
        const distance = 1720;
        const r = Math.max(0.9, distance * this.U.pixelAngle.value);
        for (let i = 0; i < count; i++) {
            const seed = hash(i * 3.27);
            const t = hash(i * 5.47) + clock * (0.28 + seed * 0.31);
            const fall = t - Math.floor(t);
            const angle = bearing + width * (hash(i + 8.82) - 0.6) * 1.65 + fall * 0.095;
            const d = distance * (0.7 + seed * 0.6);
            const x = Math.sin(angle) * d;
            const z = -Math.cos(angle) * d;
            const y = (0.225 - fall * 0.51) * d;
            const pos = this.scratch.a;
            pos[0] = x;
            pos[1] = y;
            pos[2] = z;
            const screen = this.screenOf(pos, this.scratch.p);
            if (!screen.front || overInterface(screen.x, screen.y, this.layout)) continue;
            const gain = strength * (0.13 + seed * 0.51) * Math.sin(Math.PI * fall) ** 2;
            if (!push(
                x,
                y,
                z,
                r,
                0.76 * gain,
                0.89 * gain,
                gain,
                GLOW.streak,
                -0.19 * (z / d),
                -1,
                0.19 * (x / d),
                4 + seed * 9,
            )) break;
        }
    }

    // Four jets rise from the bell after the hush. The Gate answers with all
    // seven colours when the circle closes. Sample the ballistic path at
    // fixed time offsets so a replay and a slow frame see the same trails.
    emitFountain(push, isle, anchor, age, jets) {
        if (age < 0 || age > 2.7 || !anchor || !this.placement[isle]
            || this.ended || this.reduced || prefersReducedFlashing()) return;
        const origin = this.isleToWorld(isle, anchor.x, anchor.y, anchor.z, this.scratch.a);
        const { front, x, y } = this.screenOf(origin, this.scratch.p);
        if (!front || x < 0 || x > 1 || y < 0) return;
        const lift = Math.min(y * 0.86, jets === 7 ? 0.265 : 0.21);
        // On a phone or a row of boards the Gate has only a sliver of
        // headroom. Open the fan along the horizon there.
        const spread = Math.max(lift, 0.132);
        const depth = 180;
        const samples = this.parts.fx.glows.capacity < 650 ? 8 : 15;
        for (let j = 0; j < jets; j++) {
            const across = j / (jets - 1);
            const side = 2 * across - 1;
            const height = lift * (1 - 0.4 * side * side);
            const colour = SPECTRUM[Math.round(6 * across)];
            const launch = age - 0.24 * Math.abs(side);
            for (let k = 0; k < samples; k++) {
                const tail = k / samples;
                const u = (launch - tail * 0.48) / 1.94;
                if (u <= 0 || u >= 1) continue;
                const px = x + (side * 1.4 + 0.12 * u) * spread * (u / this.aspect);
                const py = y - height * 4 * u * (1 - u) + 0.055 * u;
                if (px < 0 || px > 1 || py < 0 || py > 1 || overInterface(px, py, this.layout)) continue;
                const p = this.worldAt(px, py, depth, this.scratch.b);
                const gain = (1 - tail) * smooth(0, 0.09, u) * (1 - smooth(0.58, 1, u));
                const b = (k === 0 ? 5 : 2.5) * gain;
                const radius = depth * (k === 0 ? 0.014 : 0.0055 - 0.003 * tail);
                if (!push(
                    p[0],
                    p[1],
                    p[2],
                    radius,
                    colour[0] * b,
                    colour[1] * b,
                    colour[2] * b,
                    k === 0 ? GLOW.glint : GLOW.glow,
                )) return;
            }
        }
    }

    /** The glows: event effects, trails and brush heads, the sleepers in the grotto. */
    emitGlows() {
        const { fx } = this.parts;
        if (!fx) return;
        const g = fx.glows;
        g.begin();
        const push = g.push.bind(g);
        this.effects.emit(this.time, push);
        const restart = this.time - this.restartAt;
        if (restart >= 0 && restart < 1.9 && !this.reduced && !this.ended && !prefersReducedFlashing()) {
            for (const pool of this.poolSlots) {
                if (!pool.visible) continue;
                const u = restart - pool.x;
                if (u <= 0 || u >= 0.9) continue;
                const b = Math.sin(Math.PI * (u / 0.9)) ** 2;
                const w = pool.world;
                push(w[0], w[1] + 1, w[2], Math.hypot(...w) * 0.011, b * 2, b * 3, b * 2.8, GLOW.glint);
            }
        }
        // The landed locks fill their pools.
        const landed = this.effects.landed(this.time);
        for (const r of landed) {
            if (r.pool >= 0) {
                this.holdPool(r.pool, r.colour, this.time, false);
                this.parts.pools.ring(r.pool, this.time, r.hard ? 1.7 : 1);
                const d = Math.hypot(r.to[0], r.to[1], r.to[2]);
                const size = Math.max(1.2, d * 0.006);
                this.effects.crown(this.time, r.to, r.colour, {
                    count: r.hard ? 24 : 14, size, speed: size * 5, flash: true,
                });
                // The landing flares where it lands (read even with bloom off).
                const p = this.screenOf([r.to[0] / d, r.to[1] / d, r.to[2] / d], this.scratch.p);
                this.flare(p.x, p.y, 0.035, r.hard ? 0.7 : 0.45, r.colour);
            }
        }
        // Each held pool is a jewel: a soft glow of its colour over the water, readable from here.
        for (let i = 0; i < this.poolSlots.length; i++) {
            const info = this.poolSlots[i];
            const h = this.held[info.slot];
            if (!h || h.at < -1e3) continue;
            const age = this.time - h.at;
            if (age < 0) continue;
            const env = smooth(0, h.silent ? 1.5 : 0.25, age) * (age < 18 ? 1 : Math.exp(-(age - 18) / 6))
                * (h.released ? Math.max(0, 1 - (this.time - h.releasedAt) / 0.8) : 1);
            if (env < 0.02) continue;
            const w = info.world;
            const d = Math.hypot(w[0], w[1], w[2]);
            const r = Math.max(4.5, d * 0.012);
            // A soft halo of the colour over the water and a hot heart in it, breathing slowly
            // (each pool at its own pace): a jewel set in the white stone, read from the overlook.
            const breath = this.reduced ? 1 : 0.85 + 0.15 * Math.sin(this.time * (1.3 + 0.4 * hash(info.slot)) + info.slot * 2.1);
            const b = 0.7 * env * breath * this.jewel;
            push(w[0], w[1] + 1, w[2], r, h.rgb[0] * b, h.rgb[1] * b, h.rgb[2] * b, GLOW.soft);
            const peak = Math.max(h.rgb[0], h.rgb[1], h.rgb[2], 1e-3);
            const hb = 1.6 * env * breath * this.jewel;
            push(
                w[0],
                w[1] + 0.6,
                w[2],
                Math.max(1.4, d * 0.0035),
                ((h.rgb[0] / peak) * 0.7 + 0.3) * hb,
                ((h.rgb[1] / peak) * 0.7 + 0.3) * hb,
                ((h.rgb[2] / peak) * 0.7 + 0.3) * hb,
                GLOW.glow,
            );
        }
        // The toll: a gold pulse at the bell as the hour turns.
        const tollAge = this.time - this.U.toll.value.x;
        if (tollAge >= 0 && tollAge < 1.4 && this.parts.isles) {
            const a = this.parts.isles.anchors.bell;
            const bw = this.isleToWorld('spring', a.x, a.y - 4, a.z, this.scratch.c);
            const k = (1 - tollAge / 1.4) ** 2;
            const { key } = this.hour.colour;
            push(bw[0], bw[1], bw[2], 9 + tollAge * 12, key[0] * 4 * k, key[1] * 3.6 * k, key[2] * 2.6 * k, GLOW.glow);
        }
        // The gliders' trails and the brush heads.
        const poses = this.flock?.poses || [];
        for (let i = 0; i < poses.length; i++) {
            const pz = poses[i];
            const tr = this.trails[i];
            if (!tr) continue;
            const m = tr.pts.length / 3;
            if (pz.trail > 0 && pz.scale > 0) {
                tr.pts[tr.head * 3] = pz.pos[0];
                tr.pts[tr.head * 3 + 1] = pz.pos[1];
                tr.pts[tr.head * 3 + 2] = pz.pos[2];
                tr.head = (tr.head + 1) % m;
                tr.n = Math.min(m, tr.n + 1);
                const d = Math.hypot(pz.pos[0], pz.pos[1], pz.pos[2]);
                for (let k = 0; k < tr.n; k++) {
                    const j = (tr.head - 1 - k + m * 2) % m;
                    const f = 1 - k / m;
                    const b = 2.2 * f * pz.trail;
                    push(
                        tr.pts[j * 3],
                        tr.pts[j * 3 + 1],
                        tr.pts[j * 3 + 2],
                        d * 0.0035 * (0.5 + f * 0.6),
                        pz.colour[0] * b,
                        pz.colour[1] * b,
                        pz.colour[2] * b,
                        GLOW.glow,
                    );
                }
                if (pz.mode === 1) {
                    // The painter: a small warm mark of the link's colour (the bow brightens at the
                    // brush head itself, in optics: this only marks the glider).
                    push(pz.pos[0], pz.pos[1], pz.pos[2], d * 0.006, pz.colour[0] * 1.5, pz.colour[1] * 1.5, pz.colour[2] * 1.5, GLOW.glow);
                }
            } else {
                tr.n = 0;
            }
        }
        // The paint's own light on the bows.
        this.emitPaint(push);
        const anchors = this.parts.isles?.anchors;
        this.emitFountain(push, 'spring', anchors?.bell, this.time - this.fountainAt, 4);
        this.emitFountain(push, 'gate', anchors?.weir, this.time - this.fullAt, 7);
        // What the air shows by itself, and the Far Gate's light at a full circle.
        this.emitAir(push);
        this.emitRain(push);
        // The sleepers in the grotto: a breathing warm heap behind the Mother Fall (night, dawn).
        const hearth = this.hour.scalar.hearth ?? 0;
        if (hearth > 0.02 && this.placement.spring) {
            const m = outletAt(this.parts.isles.outlets.spring, this.motherBearing());
            const n = Math.round(this.tier.sleepers * hearth);
            const base = this.isleToWorld('spring', m.x + m.nx * 3, m.y - 12, m.z + m.nz * 3, this.scratch.b);
            const warm = this.hour.colour.hearth;
            // Behind the water the falls carry the grotto's warmth themselves: the heap is only a
            // glimmer through the curtain, and the wide glow (an orange lump on the fall's head) goes.
            // (The glow layer draws over the transparent curtain, so a sprite "behind" the water
            // would sit on its face: behind the veil only the falls' own grotto glimmer shows.)
            const veiled = Boolean(this.parts.falls?.mesh?.visible);
            const through = veiled ? 0 : 1;
            for (let k = 0; k < (veiled ? 0 : n); k++) {
                const h0 = hash(k + 101);
                const h1 = hash(k * 3.1 + 7);
                const breathe = 0.7 + 0.3 * Math.sin((this.time * (0.25 + h1 * 0.2) + h0) * Math.PI * 2);
                const x = base[0] + (h0 - 0.5) * 14;
                const y = base[1] + h1 * 5 - 2;
                const z = base[2] + (hash(k * 5.7) - 0.5) * 6;
                const b = hearth * breathe * 1.6 * through;
                push(x, y, z, 1.6 + h1 * 1.2, warm[0] * b, warm[1] * b, warm[2] * b, GLOW.glow);
            }
            // The grotto's own warmth: one wide, dim glow round the heap (the night's warm note).
            if (!veiled) {
                const w = hearth * (0.55 + 0.1 * Math.sin(this.time * 0.6));
                push(base[0], base[1] + 2, base[2], 22, warm[0] * w, warm[1] * w * 0.85, warm[2] * w * 0.6, GLOW.soft);
            }
        }
        g.end();
    }

    /**
     * How hot play runs now (the surge, once a frame on the world's clock), and what the world
     * wears for it: `warm` from a quick steady hand, `hot` from a chain, `fever` once it holds;
     * casual play stays under them (the world as it always was). `jewel` is how bright the
     * terraces' pools burn (with what the flash governor held back), `punch` each beat.
     */
    sampleHeat() {
        const s = this.surge.sample(this.time);
        const { heat, look } = this;
        heat.punch = s.punch;
        heat.level = s.level;
        heat.fever = s.fever;
        heat.stage = s.stage;
        look.warm = smooth(0.15, 0.55, s.level);
        look.hot = smooth(0.45, 0.9, s.level);
        look.fever = s.fever;
        look.punch = s.punch;
        this.jewel = 1 + 0.3 * look.warm + 0.35 * look.hot + 0.45 * look.fever + 0.5 * this.kindle.valueAt(this.time)
            + 0.2 * s.punch;
    }

    /**
     * The heat of play on the hour's own numbers (after applyHour): the bow burns brighter and
     * deeper and stands ever more of itself in the real rain (in a fever, whole in the storm),
     * the storm's rain thickens behind it, the wedges darken, the sun dims to storm light, and
     * the iris closes a little so the colours stay saturated as the light grows.
     */
    wearHeat() {
        const { U } = this;
        const { warm, hot, fever } = this.look;
        U.bowGain.value *= 1 + 0.1 * hot + 0.2 * fever;
        U.bowSat.value *= 1 + 0.05 * warm + 0.1 * fever;
        U.bowRest.value = Math.min(0.92, U.bowRest.value + 0.08 * warm + 0.12 * hot + 0.3 * fever);
        U.fogbow.value += 0.01 * hot + 0.02 * fever;
        U.showerAmt.value = Math.min(1.45, U.showerAmt.value * (1 + 0.15 * hot + 0.3 * fever));
        // Storm light: the sun on the stone, the cloud and the white water dims a little as the
        // heat rises, so the light the play makes (the bow, the dye, the jewels) burns against it.
        U.keyGain.value *= 1 - 0.06 * hot - 0.1 * fever;
        U.cloudGain.value *= 1 - 0.1 * fever;
        U.shadowDepth.value = Math.min(0.85, U.shadowDepth.value + 0.08 * hot + 0.12 * fever);
        this.post.exposure *= 1 - 0.05 * hot - 0.1 * fever;
        // The bloom's faint veil clears as play heats: the halos stay, the darks between them do too.
        this.post.thin = 0.01 + 0.02 * hot + 0.05 * fever;
    }

    update(sim, camera) {
        const dt = Math.max(0, sim.delta ?? 0);
        this.time = sim.time;
        this.sampleHeat();
        this.integrate(dt);
        this.applyHour(this.time);
        this.wearHeat();
        this.wearDusk();
        this.stepHappenings();
        this.stepDial(dt);
        this.writeStrokes(dt);
        this.stepGlory();
        this.stepSpillway();
        const { hot, fever } = this.look;
        const rows = this.U.falls.array;
        // The broken span runs (two lines): it pours broad, every clear adding to the pour.
        if (this.fallCpu[SLOT.span]) {
            rows[SLOT.span * 3 + 2].z = 1 + this.span.valueAt(this.time) + 0.15 * hot + 0.2 * fever;
        }
        // The Twin's horsetails and the far threads swell with the heat (the whole archipelago runs).
        for (let f = SLOT.horse; f < SLOT.spillway; f++) {
            if (this.fallCpu[f]) rows[f * 3 + 2].z = 1 + 0.12 * hot + 0.2 * fever;
        }
        this.spill(dt);
        // The long-wing lands once the back-to-back and its grace are over.
        if (this.flock?.longWing && !this.b2b && !(this.time < this.graceUntil)) {
            this.flock.setLongWing(false, this.flightClock);
        }
        this.parts.isles?.update(dt, this.time);
        if (this.flock && this.parts.gliders) {
            this.bowInfo.dial = this.dial;
            // Hot, more of the flock takes to the air; in a fever every other one trails a
            // ribbon of the colours played.
            this.flock.ribbon = fever * (this.reduced ? 0.6 : 1);
            this.flock.ribbons = this.recentView;
            // (At a run's end the birds go home with the light.)
            const aloft = Math.min(1, (this.hour.scalar.aloft ?? 1) + 0.4 * hot + 0.6 * fever) * (1 - 0.8 * this.dusk);
            this.parts.gliders.write(this.flock.sample(this.flightClock, this.bowInfo, aloft));
        }
        this.emitSpray();
        this.emitGlows();
        this.writeLamps();
        if (camera) this.parts.sky?.follow(camera);
        // The lens recovers.
        this.post.iris += (1 - this.post.iris) * approach(1.5, dt);
        this.post.flash *= Math.exp(-dt * 4);
        this.post.bloomBoost *= Math.exp(-dt * 2);
        this.post.flare[3] *= Math.exp(-dt * 2.5);
    }

    getPostState() {
        return this.post;
    }

    getState() {
        return {
            quality: this.quality,
            plan: this.frame.plan,
            place: this.wheel.placeAt(this.time),
            hour: this.hour.from,
            combo: this.combo,
            dial: this.dial,
            held: this.held.filter((h) => !h.released).length,
            A: { x: this.frame.Ascreen.x, y: this.frame.Ascreen.y },
            sunElevation: Math.asin(clamp(-this.frame.A[1], -1, 1)) / DEG,
        };
    }

    dispose() {
        Object.values(this.parts).forEach((part) => part.dispose?.());
        this.parts = {};
        this.textures.forEach((t) => t.dispose());
        this.textures = [];
        this.scene?.remove(this.root);
        this.root.clear();
        this.built = false;
    }
}

export { hexToLinear };
