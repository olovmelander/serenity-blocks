/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies */
/**
 * Ocean Tide — a tropical shoreline at golden hour, seen from a drone hanging over the beach and
 * looking out to sea, into the low sun. Inhale: a wave sweeps up the sand toward you, its white
 * bore churning. Exhale: it slides back out, leaving the sand glossy with a film that mirrors the
 * sky, laced with foam and bubbles, while the next wave breaks offshore and rolls in to meet it.
 *
 * The frame is a pitched virtual camera over one ground plane: screen points are cast onto the
 * ground, so the far sea is compressed toward the top of the frame and the near sand is large at
 * the bottom (tall screens see farther, out to a fringing reef with its surf and the open ocean).
 * Everything is shaded in ground coordinates: a beach that shelves into a lagoon, a swash front
 * driven by the breath along that slope, water coloured by Beer–Lambert absorption over its depth
 * (turquoise shallows over white sand, rich blue farther out), the bed seen through the moving
 * surface with caustics dancing on it, a Fresnel reflection of the golden-hour sky that grows
 * toward the grazing top of the frame, and the sun's glitter: chop facets near by, merging into a
 * glowing, swell-banded path far off. Foam is lace: fine, sheer threads between drifting cells,
 * brightest where they meet, that thicken where it is dense (at the bore) and, as it thins, narrow
 * and tear into ribbons.
 *
 * The water's edge is where the eye goes. A crisp band of bright bubbly foam leads the uprush and
 * thins to a sheer line on the backwash. As the water draws back it leaves the sand glazed with a
 * sheer film that mirrors the open sky; the film drains down the slope, its edge receding softly
 * with a few rivulets reaching up the sand past it, and lace and a soft damp swash mark at the
 * top of the run are left lying on the sand, fading over seconds. The shoreline's lobes and cusps reshape only while the water climbs, so
 * what the backwash leaves stays exactly where it was left.
 *
 * The dry beach takes the raking light on its berm, hummocks and wind-ripple fields; quartz grains
 * spark. Soft cloud shadows drift over it all, and every fine pattern bows out before the distance
 * would alias it.
 *
 * The beach is clean (no footprints or wrack: at game size they read as dirt); now and then a few
 * sanderlings work the water's edge, running up the sand before each wave and following it back
 * down.
 *
 * Airs (stage/breath-airs.js): every mood turns slowly through clear light, slack glassy water,
 * passing cloud, a sea breeze and a lower sun, and the tide creeps up and down the beach with
 * them. They are offsets and multipliers on the mood's own values, so one list serves all four.
 *
 * Ground units: about twelve metres each. The landscape frame spans some forty metres of beach.
 */
import { Vector2, Vector3 } from 'three/webgpu';
import {
    Fn, If, clamp, dot, exp, float, mix, normalize, pow, reflect, select, smoothstep, step, uniform, vec2, vec3,
} from 'three/tsl';
import {
    backdropPoint, eventWindow, fadeOut, fbm, fbm3, fresnel, gnoise, gnoise3, hash21, hash22, layer, voronoi,
} from '../stage/breath-tsl.js';
import { createAirs } from '../stage/breath-airs.js';

const TAU = Math.PI * 2;
/**
 * The drone's lens. HORIZON: how far above the hero the (unseen) horizon would sit on screen,
 * landscape and portrait — the lower it is, the stronger the perspective. PITCH: how steeply the
 * lens looks down through the hero, radians below the horizontal.
 */
const HORIZON = [2.4, 3.2];
const PITCH = 0.72;
const SIN_PITCH = Math.sin(PITCH);
const COS_PITCH = Math.cos(PITCH);
const FOCAL = (COS_PITCH * COS_PITCH) / SIN_PITCH;
/**
 * The beach on the ground plane (landscape, portrait): the waterline turns this far from the
 * screen's horizontal (sea to the upper right) and crosses the view's axis this far ahead of the
 * hero; it bends into a shallow bay.
 */
const SHORE_TILT = [0.2, 0.3];
const SHORE_AHEAD = [0.0, 0.28];
const BAY = 0.04;
/** The swash front, seaward of the mean waterline: lungs empty, and lungs full (landscape, portrait). */
const REACH_EMPTY = 0.3;
const REACH_FULL = [-0.6, -1.12];
/** Where the next wave breaks offshore, as the out-breath begins. */
const BREAK_LINE = 1.9;
/** The fringing reef, this far out: tall frames see it near the top, with the open ocean beyond. */
const REEF = 2.9;

const WEED = vec3(0.06, 0.09, 0.06);
const FOAM = vec3(0.91, 0.9, 0.885);
/** The lowest the key light sinks in any air (radians): never under the sea. */
export const LOWEST_SUN = 0.06;
/**
 * Sanderlings at the water's edge: each bird's place along the shore within the flock, how far up
 * the sand from the water's edge it keeps (ground units), and its own beat.
 */
const SANDERLINGS = [
    [0.0, 0.034, 0.0],
    [0.11, 0.05, 2.1],
    [0.19, 0.028, 4.4],
    [0.33, 0.058, 1.2],
    [0.47, 0.04, 3.3],
];

/**
 * How every mood turns while you breathe in it (stage/breath-airs.js): the hour, the weather and
 * the tide. `sunRise` and `sunTurn` move the key light (radians, added to the mood's own elevation
 * and azimuth), `tide` moves the waterline down (+) or up (-) the beach (ground units), `yaw`
 * turns the shore a little under the lens. The rest multiply the mood's own values: the sun's and
 * the sky's colours, the warmth toward the sun, the key light's power, the cloud shadows, the wind
 * on the water, spray, glare, the film the backwash leaves, and the lens. The first is the mood
 * as its poster shows it.
 */
const STILL_AIR = Object.freeze({
    sunRise: 0,
    sunTurn: 0,
    tide: 0,
    yaw: 0,
    sunTint: [1, 1, 1],
    skyTint: [1, 1, 1],
    glow: [1, 1, 1],
    power: 1,
    clouds: 1,
    wind: 1,
    spray: 1,
    glare: 1,
    film: 1,
    exposure: 1,
});
const AIR_OFFSETS = new Set(['sunRise', 'sunTurn', 'tide', 'yaw']);
const AIRS = [
    { id: 'clear', ...STILL_AIR },
    {
        // Slack water: the wind drops, the lagoon lies like glass and shows its bed.
        id: 'glass',
        ...STILL_AIR,
        sunRise: 0.07,
        sunTurn: 0.08,
        tide: -0.04,
        yaw: -0.02,
        skyTint: [1.0, 1.03, 1.08],
        power: 1.04,
        clouds: 0.4,
        wind: 0.36,
        spray: 0.45,
    },
    {
        // Cloud passes over: wide soft shadows cross the beach, the light cools and evens out.
        id: 'cloud',
        ...STILL_AIR,
        tide: 0.07,
        yaw: 0.03,
        sunTint: [0.96, 0.98, 1.0],
        skyTint: [1.16, 1.13, 1.06],
        glow: [0.88, 0.94, 1.0],
        power: 0.8,
        clouds: 3.3,
        wind: 0.85,
        exposure: 0.975,
    },
    {
        // A sea breeze: the lagoon ruffles, the glitter spreads, spray drifts over the surf.
        id: 'breeze',
        ...STILL_AIR,
        sunRise: -0.05,
        sunTurn: -0.06,
        tide: 0.1,
        yaw: 0.02,
        sunTint: [1.0, 0.97, 0.93],
        clouds: 1.3,
        wind: 2.0,
        spray: 2.2,
        glare: 1.15,
    },
    {
        // Later: the sun lower and further round, long shadows in the ripples, the wet sand a mirror.
        id: 'low-sun',
        ...STILL_AIR,
        sunRise: -0.16,
        sunTurn: -0.18,
        tide: -0.09,
        yaw: -0.03,
        sunTint: [1.08, 0.87, 0.67],
        skyTint: [0.94, 0.92, 1.0],
        glow: [1.24, 0.91, 0.74],
        power: 1.24,
        clouds: 0.8,
        glare: 1.5,
        film: 1.8,
        exposure: 0.955,
    },
];

/**
 * A mood's own airs: the list above, with every offset scaled by `turn` and every multiplier's
 * distance from 1 scaled by it (a mood whose sun already stands on the sea turns less far).
 */
function airsFor(turn = 1) {
    const bend = (key) => (value) => (AIR_OFFSETS.has(key) ? value * turn : 1 + (value - 1) * turn);
    return AIRS.map((entry) => Object.fromEntries(Object.entries(entry).map(([key, value]) => {
        if (key === 'id') return [key, value];
        return [key, Array.isArray(value) ? value.map(bend(key)) : bend(key)(value)];
    })));
}

/** The airs a mood turns through (the first is the mood itself). */
export const oceanAirs = (mood) => airsFor(mood?.airTurn);

/**
 * Where a mood's key light stands in an air (x to the right, y up, z straight ahead): its own
 * elevation and azimuth moved by the air, and never under the sea. Fills `out` (a Vector3).
 * @param {{sun: number[]}} mood @param {{sunRise: number, sunTurn: number}} air
 */
export function keyLight(mood, air, out) {
    const elevation = Math.max(LOWEST_SUN, mood.sun[0] + air.sunRise);
    const azimuth = mood.sun[1] + air.sunTurn;
    return out.set(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(azimuth) * Math.cos(elevation),
    );
}

/**
 * The versions of this world a visit can show (stage/breath-moods.js); the first is the poster's.
 * `sun`: the key light's elevation and azimuth (radians; azimuth 0 = straight ahead, + to the
 * right). Colours are linear RGB. `sunPower` scales the key light on the sand, `glint` the sun's
 * sparkle on the chop, `caustics` the light nets on the bed, `film` how strongly the draining sand
 * mirrors the sky (`sheen` the wet sand's gloss as a whole), `clouds` how dark the drifting
 * cloud shadows are, `spray` the sea-spray veil, `glare` the warm veil on the sun's side of the
 * view, `face` the light through the incoming wave's face. `bio`: plankton that glows blue where
 * the water is stirred (night). `gull`: a seabird's shadow may cross the sand now and then.
 */
export const MOODS = Object.freeze([
    {
        id: 'golden-hour',
        name: 'Golden Hour',
        sun: [0.36, 0.34],
        sunlight: [1.0, 0.76, 0.5],
        skylight: [0.34, 0.48, 0.7],
        skyToward: [1.15, 0.78, 0.44],
        skyAway: [0.5, 0.46, 0.62],
        skyHigh: [0.24, 0.4, 0.74],
        sand: [0.8, 0.66, 0.5],
        bed: [0.86, 0.84, 0.74],
        absorb: [3.0, 0.6, 0.33],
        deep: [0.0, 0.065, 0.23],
        haze: [0.92, 0.76, 0.6],
        face: [0.05, 0.42, 0.34],
        sunPower: 2.4,
        glint: 40,
        caustics: 1,
        film: 1,
        sheen: 1,
        clouds: 0.24,
        spray: 0.55,
        glare: 0.2,
        bio: null,
        gull: true,
        bloom: {
            strength: 0.3, radius: 0.55, threshold: 0.95, breath: 0.35,
        },
        grade: {
            shadows: [0.86, 0.99, 1.06], highlights: [1.06, 1.0, 0.9], saturation: 1.08, contrast: 1.1, vignette: 0.38,
        },
        exposure: 0.96,
    },
    {
        // A high sun off to the right: white coral sand, glass-clear turquoise, crisp caustics.
        id: 'midday-lagoon',
        name: 'Midday Lagoon',
        sun: [0.82, 1.3],
        sunlight: [1.0, 0.96, 0.88],
        skylight: [0.36, 0.52, 0.8],
        skyToward: [0.82, 0.9, 1.0],
        skyAway: [0.5, 0.7, 0.96],
        skyHigh: [0.16, 0.36, 0.82],
        sand: [0.88, 0.78, 0.62],
        bed: [0.92, 0.92, 0.84],
        absorb: [2.7, 0.42, 0.27],
        deep: [0.0, 0.1, 0.27],
        haze: [0.8, 0.9, 1.0],
        face: [0.04, 0.46, 0.42],
        sunPower: 0.95,
        glint: 34,
        caustics: 1.35,
        film: 0.35,
        sheen: 0.45,
        clouds: 0.36,
        spray: 0.4,
        glare: 0.0,
        bio: null,
        gull: true,
        bloom: {
            strength: 0.26, radius: 0.5, threshold: 0.98, breath: 0.3,
        },
        grade: {
            shadows: [0.9, 0.99, 1.06], highlights: [1.02, 1.0, 0.97], saturation: 1.1, contrast: 1.08, vignette: 0.32,
        },
        exposure: 0.9,
    },
    {
        // The sun just above the sea: rose and violet light, and the draining sand a mirror of it.
        id: 'rose-dusk',
        name: 'Rose Dusk',
        airTurn: 0.5,
        sun: [0.12, -0.2],
        sunlight: [1.0, 0.6, 0.46],
        skylight: [0.34, 0.32, 0.54],
        skyToward: [1.25, 0.58, 0.42],
        skyAway: [0.6, 0.4, 0.72],
        skyHigh: [0.24, 0.22, 0.56],
        sand: [0.74, 0.66, 0.6],
        bed: [0.84, 0.8, 0.76],
        absorb: [3.2, 0.85, 0.42],
        deep: [0.04, 0.04, 0.2],
        haze: [0.98, 0.6, 0.62],
        face: [0.2, 0.24, 0.4],
        sunPower: 3.2,
        glint: 46,
        caustics: 0.55,
        film: 2.0,
        clouds: 0.14,
        spray: 0.8,
        glare: 0.32,
        bio: null,
        gull: true,
        bloom: {
            strength: 0.36, radius: 0.6, threshold: 0.9, breath: 0.35,
        },
        grade: {
            shadows: [0.92, 0.94, 1.08],
            highlights: [1.06, 0.97, 0.96],
            saturation: 1.1,
            contrast: 1.08,
            vignette: 0.42,
        },
        exposure: 1.0,
    },
    {
        // A moonlit night: the surf, the bore and the stranded foam glow blue with plankton.
        id: 'glowing-tide',
        name: 'Glowing Tide',
        sun: [0.5, -0.38],
        sunlight: [0.12, 0.155, 0.25],
        skylight: [0.018, 0.028, 0.065],
        skyToward: [0.16, 0.2, 0.32],
        skyAway: [0.03, 0.045, 0.1],
        skyHigh: [0.014, 0.024, 0.06],
        sand: [0.42, 0.42, 0.44],
        bed: [0.7, 0.74, 0.76],
        absorb: [3.0, 0.7, 0.4],
        deep: [0.0, 0.012, 0.04],
        haze: [0.07, 0.1, 0.18],
        face: [0.0, 0.0, 0.0],
        sunPower: 1.4,
        glint: 6,
        caustics: 0.3,
        film: 1.3,
        clouds: 0.18,
        spray: 0.5,
        glare: 0.06,
        bio: [0.02, 0.42, 1.0],
        gull: false,
        bloom: {
            strength: 0.6, radius: 0.7, threshold: 0.5, breath: 0.45,
        },
        grade: {
            shadows: [0.9, 0.98, 1.1], highlights: [0.96, 1.0, 1.06], saturation: 1.12, contrast: 1.1, vignette: 0.46,
        },
        exposure: 1.12,
    },
]);

/** x² as a product: no pow() of a base that may dip below zero. */
const sq = (x) => x.mul(x);

/** A smoothstep in JS, for the per-frame white-water ramps. */
function ramp(lo, hi, v) {
    const s = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    return s * s * (3 - 2 * s);
}

/**
 * The bore's white water through each phase of the breath (only the phase's own ramp runs). It
 * meets itself at every turn of every pattern: through a pause on empty lungs it waits at the rest
 * line, still white, and the uprush carries it on from there.
 */
function boreFor(phase, at) {
    switch (phase) {
    case 0: return 1 - ramp(0.25, 0.9, at);
    case 1: return 0;
    case 2: return ramp(0.15, 0.55, at);
    case 3: return 1;
    default: return 0;
    }
}

/**
 * The swash's out-breath look through each phase of the breath: the sand draining with bubbles
 * stranded on it, the next wave rolling in from the break, humped and lit through. It comes on at
 * the top, where the white water is spent and nothing shows it, and holds through a pause on empty
 * lungs. The wave that rolled in then breaks onto the sand as the uprush gathers: its look gives
 * way over the first third of the in-breath, with the water's own motion, not all at once at the
 * turn while the water stands still.
 */
function outFor(phase, at) {
    if (phase === 0) return 1 - ramp(0, 0.35, at);
    return phase === 1 ? 0 : 1;
}

/**
 * The swash mark (the soft damp line the water leaves at the top of its run) through each phase
 * of the breath: laid down as the backwash begins, fading through it, washed away by the uprush
 * (and under water through a hold on full lungs).
 */
export function markFor(phase, at) {
    if (phase === 2) return 1 - ramp(0.3, 1, at) * 0.55;
    return phase === 3 ? 0.45 : 0;
}

/** The foam lace through each phase of the breath. */
function laceFor(phase, at) {
    switch (phase) {
    case 0: return 0.2 + ramp(0, 0.6, at) * 0.4;
    case 1: return 0.6;
    case 2: return 0.6 - ramp(0.2, 1, at) * 0.4;
    case 3: return 0.2;
    default: return 0.2;
    }
}

/**
 * A critically damped glide of `state` ({ value, velocity }) toward `target`, `rate` per second.
 * A first-order ease jumps to full speed when its target steps (at a turn of the breath), and
 * everything it drives kicks into motion in one frame; this one starts from rest, gathers pace and
 * settles, in about the same time (half way in 1.7 / rate s, nine tenths in 3.9 / rate s). With no
 * time step (a pinned frame) it lands at once.
 */
function glide(state, target, delta, rate) {
    if (!(delta > 0)) {
        state.value = target;
        state.velocity = 0;
        return state.value;
    }
    const offset = state.value - target;
    const pull = state.velocity + rate * offset;
    const decay = Math.exp(-rate * delta);
    state.value = target + (offset + pull * delta) * decay;
    state.velocity = (state.velocity - rate * pull * delta) * decay;
    return state.value;
}

/**
 * The swash as the breath drives it, frame by frame (plain numbers: the world copies them into its
 * uniforms). `bore`: how much fresh white water the wave carries. `lace`: how much older lace rides
 * the water, left by the uprush. `out`: how far the swash is in its out-breath look (see outFor).
 * `incoming`: 1 while the bore rolls in from the break on a path of its own, 0 while it rides the
 * swash front. Nothing here jumps or kicks into motion at a turn of the breath, save the spent bore
 * moving out to the break at the top, where no one sees it go.
 */
export function createSwash() {
    const boreGlide = { value: 0, velocity: 0 };
    const outGlide = { value: 0, velocity: 0 };
    const ashoreGlide = { value: 0, velocity: 0 };
    // Until its first update the swash holds no breath's values: that update lands on its own.
    let settled = false;
    return {
        bore: 0,
        lace: 0.2,
        out: 0,
        incoming: 0,
        /** One frame, `delta` seconds on (0 pins it: everything lands where the breath is). */
        update(delta, phase, progress) {
            const at = Math.min(1, Math.max(0, progress));
            // A fresh world starts where the breath is: nothing glides in at the start of a practice.
            const tick = settled ? delta : 0;
            settled = true;
            // White water, continuous at every turn: it builds as the next wave breaks during the
            // out-breath, rides the front up the sand and is spent before the top (so the bore can
            // move out to the break unseen). Lace gathers through the uprush and thins as it drains.
            // The out-breath look steps on only at the top, where nothing shows it. All of them
            // glide, so nothing they drive (the hump, the lit face, churn, film) kicks into motion.
            const follow = tick > 0 ? 1 - Math.exp(-tick * 3) : 1;
            this.bore = glide(boreGlide, boreFor(phase, at), tick, 5);
            this.lace += (laceFor(phase, at) - this.lace) * follow;
            this.out = glide(outGlide, outFor(phase, at), tick, 5);
            // The bore moves out to the break at once as the out-breath begins: its white water is
            // spent by then. Coming ashore it glides instead: the wave that rolled in carries on onto
            // the uprush's front (which lags the breath a little at the turn) instead of jumping there.
            if (phase >= 2) {
                ashoreGlide.value = 1;
                ashoreGlide.velocity = 0;
            } else glide(ashoreGlide, 0, tick, 6);
            this.incoming = ashoreGlide.value;
        },
    };
}

/**
 * 1 while a pattern of this wavelength (ground units) spans several pixels, fading to 0 before it
 * would shimmer: far ground is compressed, so its fine detail must bow out.
 */
const resolve = (foot, wavelength) => fadeOut(0.16, 0.38, foot.div(wavelength));

/**
 * The sky along a direction (y up), only ever seen in reflection: the mood's light toward the
 * sun (gold at golden hour, coral at dusk, a pale halo round the moon), its other colour away from
 * it, and the zenith overhead.
 */
function skyRadiance(dir, sun, pal) {
    const up = dir.y.max(0);
    const toward = dot(dir, sun).max(0).toVar();
    const t2 = sq(toward);
    const t8 = sq(sq(t2));
    const t32 = sq(sq(t8));
    const low = mix(pal.skyAway, pal.skyToward, t2);
    return mix(low, pal.skyHigh, smoothstep(0.03, 0.8, up).mul(float(1).sub(t2.mul(0.45))))
        .add(pal.sunlight.mul(t8.mul(0.45).add(t32.mul(1.5))));
}

/**
 * A ray seen from above in its own frame (f forward, s across, ground units): broad wings that
 * sweep back to their tips and beat slowly, a blunt head and a whip of a tail. Soft-edged: it is
 * seen through moving water. Returns coverage 0..1.
 */
function raySilhouette(f, s, span, beat) {
    const reach = span.mul(beat.mul(0.1).add(0.95));
    const across = s.abs().div(reach).toVar();
    // The wing tips trail back; the head is blunter than the tail end.
    const swept = f.add(sq(across).mul(span.mul(0.55)));
    const length = select(swept.greaterThan(0), span.mul(0.62), span.mul(0.5));
    const inside = float(1).sub(across).sub(swept.abs().div(length));
    const body = smoothstep(0.0, 0.28, inside);
    const tail = fadeOut(0.004, 0.012, s.abs()).mul(smoothstep(span.mul(-1.6), span.mul(-1.2), f))
        .mul(fadeOut(span.mul(-0.5), span.mul(-0.35), f));
    return body.max(tail.mul(0.6));
}

/**
 * A gull's shadow on the sand, in its own frame (f forward, s across): two narrow, swept wings
 * that beat, a short body. Its edges are soft (a sun's penumbra). Returns coverage 0..1.
 */
function gullShadow(f, s, span, beat) {
    const reach = span.mul(beat.mul(0.22).add(0.78));
    const across = s.abs().div(reach).toVar();
    // The wings' centre line: forward at the shoulder, swept back to the tips, a crook at the wrist.
    const wrist = exp(sq(across.sub(0.42).div(0.2)).negate());
    const spine = across.mul(span.mul(-0.32)).add(wrist.mul(span.mul(0.08)));
    const thick = float(1).sub(across).max(0).sqrt()
        .mul(span.mul(0.16))
        .add(span.mul(0.02));
    const wing = fadeOut(thick.mul(0.55), thick.mul(1.25), f.sub(spine).abs()).mul(fadeOut(0.9, 1.02, across));
    const body = fadeOut(0.7, 1.15, sq(f.add(span.mul(0.05)).div(span.mul(0.34))).add(sq(s.div(span.mul(0.08)))));
    return wing.max(body);
}

/**
 * Caustic threads for the lighter tiers: the zero lines of two drifting noise fields, which wind
 * into closed loops like light focused by a moving surface (and never into straight-edged cells).
 */
function causticThreads(point, time) {
    const a = gnoise(point.mul(0.62).add(vec2(time.mul(0.05), time.mul(-0.035))));
    const b = gnoise(point.mul(vec2(0.48, 0.71)).add(vec2(5.2, 1.3)).sub(vec2(time.mul(0.03), time.mul(0.045))));
    return exp(sq(a.sub(0.5)).mul(-140)).add(exp(sq(b.sub(0.5)).mul(-140))).mul(0.8);
}

/**
 * A caustic net: soft bright lines where the walls of drifting, strongly warped cells run thin.
 * It moves like light on a quiet bed, slowly: a net that hurries makes the whole lagoon flicker.
 */
function causticNet(point, time, speed) {
    const at = point.mul(0.45);
    const warp = vec2(gnoise(at.add(time.mul(0.05))), gnoise(at.add(vec2(4.3, 1.9)).sub(time.mul(0.04))));
    const cells = voronoi(point.add(warp.mul(1.6)), time.mul(speed));
    const wall = cells.y.sub(cells.x);
    return exp(sq(wall).mul(-30));
}

/**
 * Foam lace: fine threads of bubbles along the walls between drifting cells, bent so no wall runs
 * straight. A thread is sheer, not a cut-out: soft at its edges, brightest at its core and where
 * threads meet, fading toward the water's own colour along its thin runs. Dense foam thickens its
 * threads; as it thins the threads narrow and then tear, so thin lace is ribbons, not a sheet with
 * holes. `density` 0..1; `px`: one pixel in cell units. Returns coverage 0..~0.9.
 */
function foamLace(point, time, density, px) {
    const bend = vec2(gnoise(point.mul(0.5)), gnoise(point.mul(0.5).add(vec2(3.7, 8.1)))).toVar();
    const cells = voronoi(point.add(bend.sub(0.5).mul(1.1)), time).toVar();
    // How far from a cell's heart toward the wall it shares with the next (1 on the wall): the
    // holes come out rounded and the threads swell where three cells meet, as foam's do.
    const toWall = cells.x.div(cells.y.max(1e-4)).toVar();
    // The denser the foam, the smaller the holes; each hole is its own size.
    const size = hash21(vec2(cells.z.mul(37), 1.3)).mul(0.25).add(0.85);
    const soft = px.mul(5).toVar();
    const open = mix(float(0.86), float(0.56), density).mul(size).min(float(1).sub(soft.mul(2.2)))
        .toVar();
    const thread = smoothstep(open.sub(soft), open.add(soft), toWall);
    // Brightness along the thread: its core, the joins (farthest from every cell's heart) and a
    // slow swell along its run; thin runs between joins sink toward the water's colour.
    const core = smoothstep(open, open.mul(0.5).add(0.5), toWall);
    const join = smoothstep(0.34, 0.66, cells.x);
    const sheer = core.mul(0.3).add(join.mul(0.4)).add(bend.x.mul(0.3))
        .mul(0.62)
        .add(0.28);
    // Thin lace loses whole runs of thread: what is left are ribbons.
    const kept = smoothstep(0.42, 0.56, bend.y.add(density.mul(0.75)));
    // Dense foam is a sheer veil under its threads, so it reads as foam and not as a net.
    return thread.mul(kept).mul(sheer).max(smoothstep(0.4, 0.95, density).mul(0.34));
}

/**
 * Pin-holes in dense foam: a few small holes, `radius` in cells (0: none at all). Only some cells
 * hold one. Returns the foam left between them.
 */
function pinholes(point, time, radius) {
    // Warped at the scale of the cells themselves, so no hole is a circle.
    const bend = vec2(gnoise(point.mul(0.55)), gnoise(point.mul(0.55).add(vec2(3.7, 8.1)))).sub(0.5).mul(0.9);
    const cells = voronoi(point.add(bend), time).toVar();
    const pick = hash21(vec2(cells.z.mul(37), 1.3)).toVar();
    const hole = pick.mul(0.35).add(0.75).mul(radius).mul(step(0.6, pick));
    return smoothstep(hole.sub(0.05), hole, cells.x);
}

export function createOceanWorld({ u, quality, mood = MOODS[0] }) {
    const { octaves, detail } = quality;
    const fine = detail >= 0.6;
    const m = { ...MOODS[0], ...mood };
    const SAND = vec3(...m.sand);
    const BED = vec3(...m.bed);
    const ABSORB = vec3(...m.absorb);
    const DEEP = vec3(...m.deep);
    const SUN_POWER = m.sunPower;
    // The mood as the air has it now (see AIRS): its uniforms, and the key light they move.
    const airs = createAirs(oceanAirs(m), { seconds: 64 });
    const air = airs.u;
    const sun = uniform(keyLight(m, STILL_AIR, new Vector3()));
    const GLINT = m.glint;
    const BIO = m.bio ? vec3(...m.bio) : null;
    // The swash as the breath drives it (see createSwash), copied in each update.
    const swash = createSwash();
    const uBore = uniform(swash.bore);
    const uLace = uniform(swash.lace);
    const uOut = uniform(swash.out);
    const uIncoming = uniform(swash.incoming);
    // The shoreline's own clock: it runs only while the water climbs (see update), so the line
    // the water reached and what the backwash leaves on the sand stay where they were left.
    const shoreClock = uniform(0);
    // The swash mark's strength (markFor, glided) and where this wave's stranded lace is scattered.
    const uMark = uniform(0);
    const strandOffset = uniform(new Vector2());

    const backdrop = Fn(() => {
        const p = backdropPoint(u).toVar();
        // The light as this air has it. It warms a little as the lungs fill: the in-breath is felt
        // in the colour of the day, not only in the water's reach.
        const SUNLIGHT = vec3(...m.sunlight).mul(air.sunTint)
            .mul(mix(vec3(1), vec3(1.14, 0.925, 0.81), u.season.mul(0.68).add(u.radiance.mul(0.32))))
            .mul(mix(vec3(0.985, 1.0, 1.02), vec3(1.045, 1.0, 0.94), u.breathSoft))
            .toVar();
        const SKYLIGHT = vec3(...m.skylight).mul(air.skyTint).toVar();
        const HAZE = vec3(...m.haze).mul(air.glow).toVar();
        const pal = {
            sunlight: SUNLIGHT,
            skyToward: vec3(...m.skyToward).mul(air.glow).toVar(),
            skyAway: vec3(...m.skyAway).mul(air.skyTint).toVar(),
            skyHigh: vec3(...m.skyHigh).mul(air.skyTint).toVar(),
        };
        const windy = air.wind.toVar();
        const portrait = u.ext.y.sub(1).div(1.16).saturate().toVar();
        const horizon = mix(float(HORIZON[0]), float(HORIZON[1]), portrait).toVar();
        // Cast the screen onto the ground. `near` is the hero's distance over this point's (1 at the
        // hero): it is also the parallax, so near sand slides past the far sea as the camera leans in.
        const near0 = horizon.sub(p.y).div(horizon).max(0.12);
        const q = layer(p, u, near0).toVar();
        const near = horizon.sub(q.y).div(horizon).max(0.12).toVar();
        const far = float(1).div(near).toVar();
        const g = vec2(q.x.mul(far), q.y.mul(far).div(SIN_PITCH)).toVar();
        // Ground units per pixel, along the view (the long axis of a pixel's footprint).
        const foot = u.px.mul(far).mul(far).div(SIN_PITCH).toVar();
        const view = normalize(vec3(q.x, q.y.sub(horizon).mul(COS_PITCH), horizon.mul(FOCAL).add(q.y.mul(SIN_PITCH))))
            .toVar();
        const toEye = view.negate().toVar();
        const mirror = vec3(view.x, toEye.y, view.z).toVar();
        const t = u.time.toVar();
        // The water's own clock runs a little faster while the wave runs in (breath-paced, no jumps).
        const tide = t.mul(0.75).add(u.breathInt.mul(0.3)).toVar();

        // The beach's own frame: c runs seaward from the mean waterline, `along` follows the shore.
        const tilt = mix(float(SHORE_TILT[0]), float(SHORE_TILT[1]), portrait).add(air.yaw).toVar();
        const cosT = tilt.cos().toVar();
        const sinT = tilt.sin().toVar();
        const rel = g.sub(vec2(0, mix(float(SHORE_AHEAD[0]), float(SHORE_AHEAD[1]), portrait))).toVar();
        const along = rel.x.mul(cosT).sub(rel.y.mul(sinT)).toVar();
        // (The tide creeps up and down the beach with the airs: the whole shore shifts under the lens.)
        const c = rel.x.mul(sinT).add(rel.y.mul(cosT)).add(sq(along).mul(BAY)).sub(air.tide)
            .toVar();
        const seaward = normalize(vec2(sinT, cosT).add(vec2(cosT, sinT.negate()).mul(along.mul(2 * BAY)))).toVar();
        const alongShore = vec2(cosT, sinT.negate()).toVar();

        // The swash front. A real swash arrives fast, slows at the top of its run and accelerates
        // back down; the breath's ease supplies most of that, this curve the rest.
        const b = u.breathSoft.toVar();
        const run = b.mul(float(1.5).sub(b.mul(0.5))).toVar();
        // Lobes and cusps: the front never runs up as a straight line, and each wave reaches a
        // little differently as the field drifts (on the shoreline's clock: only while it climbs).
        const shoreT = shoreClock.toVar();
        const lobes = fbm(vec2(along.mul(0.9).add(1.7).add(u.seed.mul(9.1)), shoreT.mul(0.03)), 3).sub(0.5).mul(0.6)
            .add(along.mul(2.6).add(shoreT.mul(0.07)).sin().mul(0.05))
            .toVar();
        const cusps = gnoise(vec2(along.mul(6), shoreT.mul(0.12))).sub(0.5).mul(0.07).toVar();
        const reachFull = mix(float(REACH_FULL[0]), float(REACH_FULL[1]), portrait).toVar();
        const front = mix(float(REACH_EMPTY), reachFull, run).add(lobes.mul(run.mul(0.6).add(0.4))).add(cusps.mul(run))
            .toVar();
        // The highest the water climbs: the wet sand ends here.
        const reachLine = reachFull.add(lobes).toVar();
        const x = c.sub(front).toVar();
        const edge = foot.mul(1.2).add(0.0015);
        const water = smoothstep(edge.negate(), edge, x).toVar();

        // Depth. Offshore the bed shelves into a lagoon past a low sandbar; up the beach the swash is
        // a thin sheet thickening behind its front; when the backwash has drawn the sea down below
        // its rest line, the sea surface sags to meet the front and recovers seaward. Far out the
        // lagoon shoals onto a reef flat, and beyond the reef the ocean drops away.
        const shelf = (cc) => {
            const s = cc.max(0);
            return s.mul(0.4).add(sq(s).mul(0.32)).min(2.2);
        };
        const bar = exp(sq(c.sub(1.2)).mul(-6)).mul(0.12);
        const sheet = x.max(0).mul(0.22);
        const sea = shelf(c).sub(bar).sub(shelf(front).mul(exp(x.max(0).mul(-1.8)))).max(0);
        const reefAt = float(REEF).add(along.mul(0.6).add(1.3).sin().mul(0.25)).add(lobes.mul(0.7));
        const toReef = c.sub(reefAt).toVar();
        const reefFlat = exp(sq(toReef.add(0.06).div(0.2)).negate());
        const lagoon = mix(sheet.max(sea), float(0.32), reefFlat.mul(0.85));
        const depth = mix(lagoon, float(7), smoothstep(0.03, 0.4, toReef)).toVar();

        // Cloud shadows: soft, slow, much larger than anything on the sand (each visit its own sky).
        const cloud = fbm(g.mul(vec2(0.16, 0.22)).add(vec2(t.mul(0.012), t.mul(-0.005)).add(2.4))
            .add(vec2(u.seed.mul(37), u.seed.mul(-11))), 2);
        // More cloud in the air: its shadows are wider as well as deeper (never black: the sky still lights them).
        const cover = air.clouds.sub(1).mul(0.06).toVar();
        const sunVis = float(1).sub(smoothstep(float(0.42).sub(cover), float(0.8).sub(cover), cloud)
            .mul(air.clouds.mul(m.clouds)).min(0.72)).toVar();

        // The bore: the white water a wave carries. While the lungs fill it is the swash's own front,
        // churning up the sand; once the out-breath begins the next wave breaks offshore and rolls in
        // to meet the backwash, arriving just as the lungs empty: it comes to rest on the very line
        // where the backwash stops (the front at empty lungs, lobes and all), so the uprush that
        // follows carries it on from where it is. It rides a hump of water whose shoreward face,
        // steep and thin, the low sun shines through.
        const restAt = float(REACH_EMPTY).add(lobes.mul(0.4));
        const breakAt = float(BREAK_LINE).add(lobes.mul(0.3)).add(cusps.mul(0.5));
        const incoming = mix(restAt, breakAt, b.mul(b));
        const boreAt = mix(front, incoming, uIncoming).toVar();
        const xb = c.sub(boreAt).toVar();
        const crest = exp(sq(xb.div(0.075)).negate()).mul(uOut).mul(fadeOut(0.82, 1.0, b)).toVar();
        const hump = seaward.mul(xb.mul(-2 / (0.075 * 0.075)).mul(crest).mul(0.011));

        // The water's surface: two trains of swell rolling in toward the beach, crossing a little so
        // no band runs straight, and chop boiling on top, rougher in drifting gusts (cat's paws).
        // On dry sand (`water` exactly 0) no sea is seen, and with no depth there it bends nothing
        // below it: the surface is skipped there. The gusts are made before the skip: they are read
        // after it too, and a value made inside a branch rounds differently where it is read past it
        // (the compiler can no longer fold the smoothsteps that read it into the noise's last step).
        const gust = fbm(g.mul(vec2(0.7, 1.1)).add(vec2(t.mul(0.03), 7.7)), 2).toVar();
        const swellA = float(0).toVar();
        const chop = vec2(0).toVar();
        const surfSlope = vec2(0).toVar();
        // 1 while the chop spans several pixels, 0 once it is finer than one.
        const chopSeen = resolve(foot, 0.03).toVar();
        If(water.greaterThan(0), () => {
            swellA.assign(c.mul(10).add(t.mul(1.1)).add(gnoise(vec2(along.mul(0.9), t.mul(0.05))).mul(3))
                .add(gust.mul(3)));
            const swellB = dot(g, vec2(-0.45, 0.89)).mul(7).add(t.mul(0.8)).add(gust.mul(5));
            // Far off the swell only shows as a sheen: at grazing angles a steep band would flip the
            // Fresnel term from sky to sea and stripe the distance.
            const swell = seaward.mul(swellA.cos().mul(0.018)).add(vec2(-0.45, 0.89).mul(swellB.cos().mul(0.012)))
                .mul(smoothstep(0.05, 0.6, depth))
                .mul(fadeOut(1.15, 2.0, far).mul(0.9).add(0.1))
                .mul(gust.mul(1.2).add(0.4));
            // Chop finer than a pixel is exactly 0: skip its noise there.
            If(chopSeen.greaterThan(0), () => {
                const chopAt = vec3(g.mul(vec2(26, 34)), tide.mul(0.24)).toVar();
                chop.assign(vec2(gnoise3(chopAt), gnoise3(chopAt.add(vec3(5.2, 1.3, 2.7)))).sub(0.5)
                    .mul(chopSeen)
                    .mul(windy.mul(0.7).add(0.3))
                    .mul(smoothstep(0.3, 0.7, gust).mul(0.8).add(0.5))
                    .mul(smoothstep(0.08, 0.6, depth).mul(0.45).add(0.55)));
            });
            surfSlope.assign(swell.add(chop).add(hump));
        });

        // Sand: one warped field draws faint wind ripples on the dry beach and wave ripples under
        // water. The bed is seen through the surface, displaced along its slope (refraction).
        const bent = g.add(surfSlope.mul(depth.mul(0.1))).toVar();
        const warp = fbm(bent.mul(4.5).add(5.3), 3).toVar();
        const tone = fbm(bent.mul(vec2(1.4, 2.2)).add(11), Math.max(3, octaves - 1)).toVar();
        const windDir = vec2(0.83, 0.56);
        const wind = dot(bent, windDir).mul(TAU / 0.022).add(warp.mul(12)).toVar();
        const waves = c.mul(TAU / 0.028).add(warp.mul(7)).add(along.mul(5).sin().mul(1.2)).toVar();
        // Saturated sand runs from the highest reach down to the sea.
        const saturated = smoothstep(-0.02, 0.12, c.sub(reachLine).add(tone.sub(0.5).mul(0.1))).toVar();
        const behind = front.sub(c).max(0).toVar();
        const toward = dot(mirror, sun).max(0).toVar();
        // The beach is seen only where the sea does not cover it: under whole water (`water` exactly 1)
        // the mix below keeps the sea, so the sea skips the sand's light, its ripples and what lies on it.
        const sand = vec3(0).toVar();
        const light = vec3(0).toVar();
        If(water.lessThan(1), () => {
            // Wind ripples lie in fields: crisp where the wind has worked the sand, faint between.
            const rippleField = smoothstep(0.5, 0.72, warp.mul(0.7).add(tone.mul(0.45)).sub(0.08));
            const windSlope = windDir.mul(wind.cos().add(wind.mul(2).add(0.6).cos().mul(0.4)))
                .mul(resolve(foot, 0.022).mul(rippleField.mul(0.1).add(0.008)));
            const waveSlope = seaward.mul(waves.cos())
                .mul(resolve(foot, 0.028).mul(smoothstep(0.45, 0.75, warp).mul(0.05).add(0.008)));
            // The beach's own form under the raking sun: the beach face tilts toward the sea (and the
            // sun) below a berm crest; above it the backshore rolls in low hummocks.
            const berm = smoothstep(-0.62, -0.38, c.sub(reachLine)).mul(0.07);
            const rollA = dot(g, vec2(0.55, 0.83)).mul(3.1).add(warp.mul(5)).cos();
            const rollB = dot(g, vec2(-0.8, 0.6)).mul(4.3).add(tone.mul(6)).cos();
            const roll = vec2(0.55, 0.83).mul(rollA.mul(0.035)).add(vec2(-0.8, 0.6).mul(rollB.mul(0.025)));
            const form = seaward.mul(berm.negate()).add(roll.mul(float(1).sub(saturated)));
            // (The beach is clean: no footprints, tracks or wrack. At game size they read as dirt.)
            const slope = mix(windSlope, waveSlope, saturated).add(form).toVar();
            const sandNormal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
            const lambert = dot(sandNormal, sun).max(0);
            light.assign(SUNLIGHT.mul(lambert.mul(air.power.mul(SUN_POWER)).mul(sunVis))
                .add(SKYLIGHT.mul(sandNormal.y.mul(0.3).add(0.3))));
            const speck = hash21(bent.mul(300).floor()).sub(0.5).mul(resolve(foot, 0.007)).mul(0.18);
            const dryAlbedo = SAND.mul(tone.mul(0.26).add(0.84)).mul(speck.add(1)).toVar();
            // Damp sand darkens and cools; the nearer the water, the wetter. Old swash marks (fine
            // lines where earlier waves stopped) stripe the wet band.
            const wetness = saturated.mul(smoothstep(-0.5, 0.0, x).mul(0.15).add(0.8)).toVar();
            const marks = fadeOut(0.0, 0.012, c.sub(reachLine).sub(0.09).abs()).mul(0.5)
                .add(fadeOut(0.0, 0.01, c.sub(reachLine).sub(0.22).add(lobes.mul(0.2)).abs()).mul(0.35))
                .mul(resolve(foot, 0.02))
                .toVar();
            // Above the reach the sand is only damp from earlier, higher waves: a soft step toward dry.
            const damp = smoothstep(-0.35, 0.0, c.sub(reachLine).add(tone.sub(0.5).mul(0.2))).mul(0.18);
            const albedo = mix(dryAlbedo.mul(float(1).sub(damp)), dryAlbedo.mul(vec3(0.53, 0.52, 0.53)), wetness)
                .mul(marks.mul(0.25).add(1));
            sand.assign(albedo.mul(light));
            // A few bleached shells and coral bits lie scattered on the dry sand.
            const bitCell = g.mul(45).floor().toVar();
            const bitAt = g.mul(45).fract().sub(hash22(bitCell).mul(0.6).add(0.2)).toVar();
            const shell = fadeOut(0.12, 0.22, bitAt.mul(vec2(1, 1.6)).length())
                .mul(step(0.993, hash21(bitCell.add(17.1))))
                .mul(resolve(foot, 0.04))
                .mul(float(1).sub(saturated));
            sand.addAssign(light.mul(vec3(0.3, 0.27, 0.24)).mul(shell));
            // Quartz grains facing the low sun: tiny sparks on the dry sand that swell and fade slowly.
            const grain = bent.mul(240).floor().toVar();
            const sparkPick = hash21(grain.add(41.7)).toVar();
            const sparkBeat = t.mul(sparkPick.mul(0.9).add(0.6)).add(sparkPick.mul(90)).sin();
            const spark = step(0.994, sparkPick).mul(sq(sq(sparkBeat
                .mul(0.5)
                .add(0.5))))
                .mul(resolve(foot, 0.008))
                .mul(float(1).sub(saturated))
                .mul(sunVis);
            sand.addAssign(SUNLIGHT.mul(spark).mul(2.2));
            // Wet sand is glossy: a little of the sky lies in it everywhere the water has been.
            const gloss = fresnel(toEye.y, 0.02).mul(2).add(0.065).mul(saturated)
                .mul(m.sheen);
            sand.assign(mix(sand, skyRadiance(mirror, sun, pal), gloss));
            sand.addAssign(SUNLIGHT.mul(sq(sq(toward)).mul(saturated.mul(0.12)).mul(sunVis)));
            // The backwash film: water still draining off the sand. Right behind the retreating edge
            // it is a whole sheet that mirrors the sky; as it drains its upper edge recedes, softly,
            // and the water runs off down the slope: long seaward rivulets of sheen reach up the sand
            // past it. Ahead of the uprush the sand is only glazed, smoothly, from the last wave;
            // right at the water's edge either way the film is fresh and glassy. Where there is no
            // film it is exactly 0: skip.
            // (Its depth swells and narrows along the shore, so it is never one even band.)
            const taper = gnoise(vec2(along.mul(1.7), u.seed.mul(9).add(2.1))).toVar();
            const filmDepth = mix(float(0.3), float(0.85), uOut).mul(taper.mul(0.8).add(0.6));
            const film = float(1).sub(behind.div(filmDepth)).max(0).mul(saturated)
                .toVar();
            If(film.greaterThan(0), () => {
                // The rills run seaward, long and narrow, between a few broad shallow troughs; the
                // ripples and the broad warp of the beach set the rest. The deepest hold water longest.
                const rills = gnoise(vec2(along.mul(26), c.mul(2.6)).add(vec2(4.4, 1.9)));
                const troughs = gnoise(vec2(along.mul(2.3), c.mul(1.5)).add(vec2(7.1, 2.6)));
                const relief = rills.sub(0.5).mul(0.9).add(troughs.sub(0.5).mul(0.7)).add(warp.sub(0.5).mul(0.3))
                    .add(waves.cos().mul(0.02))
                    .add(0.5);
                const holds = smoothstep(relief.sub(0.22), relief.add(0.22), film.mul(1.4).sub(0.16));
                // Drained sand keeps a dull sheen, only a little darker than the film beside it; a few
                // rivulets still carry water down from above the receding edge.
                const whole = sq(film).toVar();
                // (They wander as they run, and each is short.)
                const runAt = vec2(along.mul(16).add(troughs.mul(3)), c.mul(3.2)).add(vec2(1.3, 6.2));
                const runs = smoothstep(0.6, 0.72, gnoise(runAt));
                const draining = whole.mul(holds.mul(0.16).add(0.84))
                    .add(runs.mul(film).mul(sq(float(1).sub(film))).mul(1.3));
                // (Where the rivulets would be finer than a few pixels, a phone, the film drains smoothly.)
                const pool = mix(whole, draining, uOut.mul(resolve(foot, 0.06))).toVar();
                const fresh = sq(fadeOut(0, taper.mul(0.2).add(0.11), behind)).mul(saturated).toVar();
                // The film lies on the ripples: the sky in it streaks along them. Clouds drift over the
                // sky it mirrors (out of the frame, so only seen here): soft mauve shapes against the
                // glow, deeper in a cloudy air.
                const filmMirror = normalize(mirror.add(vec3(slope.x, 0, slope.y).mul(-1.6))).toVar();
                const aloft = g.add(filmMirror.xz.div(filmMirror.y.max(0.15)).mul(3))
                    .mul(vec2(0.8, 1.1))
                    .add(vec2(t.mul(0.01).add(u.seed.mul(17)), u.seed.mul(-5)));
                const cloudy = smoothstep(0.42, 0.7, fbm(aloft, 2)).mul(air.clouds.mul(0.12).add(0.6)).min(0.85);
                const cloudLight = pal.skyAway.mul(0.62).add(SUNLIGHT.mul(0.3));
                // The film is thin glass: it mirrors the open sky overhead, blue-white (the glassiest,
                // freshest part most), and it is sheer, so the sand's ripples show through it.
                const skyOver = mix(pal.skyHigh, vec3(dot(pal.skyAway, vec3(0.43))), 0.21).mul(1.25);
                const mirrored = mix(skyRadiance(filmMirror, sun, pal), cloudLight, cloudy);
                const filmSky = mix(mirrored, skyOver, fresh.mul(0.3).add(0.45));
                const mirrorGain = float(0.47 * m.film).mul(air.film).add(0.08).add(u.release.mul(0.14))
                    .min(0.87);
                const sheer = float(1).sub(fresh.mul(0.3));
                // (The sand seen through the water is a little cooler.)
                sand.mulAssign(mix(vec3(1), vec3(0.84, 0.92, 1.0), pool.mul(0.7).mul(m.sheen)));
                sand.assign(mix(sand, filmSky, pool.mul(mirrorGain).mul(sheer).min(0.69).mul(m.sheen)));
                sand.addAssign(SUNLIGHT.mul(sq(sq(toward)).mul(pool.mul(0.24).add(fresh.mul(0.19)).add(pool.mul(u.rest).mul(0.065))).mul(sunVis)));
            });
        });

        // The sea is seen only where there is water: on dry sand (`water` exactly 0) the mix below
        // keeps the sand, so the beach skips the sea's colour.
        const seaColor = vec3(0).toVar();
        If(water.greaterThan(0), () => {
            const normal = normalize(vec3(surfSlope.x.negate(), 1, surfSlope.y.negate())).toVar();
            // The bed under the water: white sand in the shallows, darker weed and rock farther out.
            const weed = smoothstep(0.6, 0.72, tone).mul(smoothstep(1.3, 2.4, c)).mul(0.6);
            const bedAlbedo = mix(BED.mul(tone.mul(0.22).add(0.86)), WEED, weed);
            const bedRipples = waves.cos().mul(resolve(foot, 0.028)).mul(smoothstep(0.4, 0.7, warp).mul(0.08).add(0.02))
                .add(1);
            // Caustics: two drifting nets, brightest in water a hand deep, fading with depth.
            const causticPoint = bent.mul(13).add(vec2(tide.mul(0.08), tide.mul(-0.055))).toVar();
            // Where the surface runs smooth the light is barely focused: the nets come and go in patches.
            const focus = smoothstep(0.25, 0.65, gust).mul(0.7).add(0.3);
            const causticGain = smoothstep(0.02, 0.15, depth).mul(exp(depth.mul(-1.1))).mul(resolve(foot, 0.07))
                .mul(sunVis)
                .mul(focus)
                .mul(m.caustics)
                .mul(u.rise.mul(0.19).add(u.crest.mul(0.11)).add(0.95))
                .toVar();
            // High tiers cross two cellular nets; lighter ones wind noise threads (no straight walls).
            // Where their gain is exactly 0 (too shallow, or finer than a pixel) the nets add nothing
            // to the sun on the bed: they are skipped there.
            const sunOnBed = sunVis.mul(0.5).toVar();
            If(causticGain.greaterThan(0), () => {
                const crossing = () => causticNet(causticPoint.mul(0.71).add(vec2(3.1, 7.7)), tide.add(9), 0.26)
                    .mul(1.3)
                    .add(0.35);
                const net = (fine
                    ? causticNet(causticPoint, tide, 0.36).mul(crossing())
                    : causticThreads(causticPoint, tide)).toVar();
                sunOnBed.assign(sunVis.mul(0.5).add(net.mul(causticGain).mul(0.72)));
            });
            const bedLit = bedAlbedo.mul(bedRipples)
                .mul(SUNLIGHT.mul(sunOnBed).add(SKYLIGHT.mul(0.5)))
                .toVar();

            // The water column: red goes first, then green; what is not absorbed scatters back blue.
            const trans = exp(ABSORB.mul(depth).negate()).toVar();
            const under = bedLit.mul(trans).mul(trans).add(DEEP.mul(float(1).sub(exp(depth.mul(-2.4))))).toVar();
            // Now and then a ray glides along the lagoon: a soft dark shape beating slowly through the
            // water, its shadow on the bed beside it. It swims in from beyond the frame and out again
            // (each visit keeps its own timetable). Between its visits it is exactly 0: skip it.
            const ray = eventWindow(u.time, float(64), float(36), float(0.8), u.seed.mul(41.3).add(5.7)).toVar();
            If(ray.x.greaterThan(0), () => {
                const rayHeading = step(0.5, hash21(vec2(ray.z, 4.4))).mul(2).sub(1).toVar();
                const rayLane = mix(float(0.6), float(1.15), hash21(vec2(ray.z, 7.7)))
                    .add(ray.y.mul(6.5).sin().mul(0.08));
                const rayAlong = mix(float(-3.4), float(3.4), ray.y).mul(rayHeading);
                const rayF = along.sub(rayAlong).mul(rayHeading).toVar();
                const rayS = c.sub(rayLane).toVar();
                const beat = t.mul(1.25).add(ray.z.mul(20)).sin().toVar();
                const raySpan = float(0.15);
                const rayGain = smoothstep(0, 0.03, ray.x).mul(u.life).mul(smoothstep(0.1, 0.35, depth)).mul(water)
                    .toVar();
                const rayBody = raySilhouette(rayF, rayS, raySpan, beat).mul(rayGain).toVar();
                // The shadow falls away from the sun, blurred by the water between.
                const shadowF = rayF.add(sun.x.mul(0.07));
                const shadowS = rayS.add(sun.z.mul(0.06));
                const rayShadow = raySilhouette(shadowF, shadowS, raySpan.mul(1.15), beat)
                    .mul(rayGain);
                under.mulAssign(float(1).sub(rayShadow.mul(0.32)));
                under.assign(mix(under, under.mul(0.3).add(DEEP.mul(0.4)), rayBody.mul(0.72)));
            });
            const facing = clamp(dot(toEye, normal), 0, 1);
            // Far off, where the chop is finer than a pixel, rough patches (cat's paws) scatter the sky
            // and read darker than the glassy water between them.
            const glassy = float(1).sub(chopSeen).mul(smoothstep(0.35, 0.7, gust)).mul(windy.min(1.6).mul(0.35));
            const reflectance = fresnel(facing, 0.02).mul(0.68).mul(float(1).sub(glassy)).toVar();
            seaColor.assign(mix(under, skyRadiance(reflect(view, normal), sun, pal), reflectance));
            // Sun glitter: chop facets that tip the low sun into the lens, along the path toward the sun.
            const path = exp(float(1).sub(toward).mul(-26)).toVar();
            // (The facets keep their own steepness in any wind: on slack water there are fewer of them,
            // never one fused mirror of the sun.)
            const facet = float(-2.2).div(windy.mul(0.7).add(0.3));
            const glitterNormal = normalize(vec3(chop.x.mul(facet), 1, chop.y.mul(facet)));
            const half = normalize(sun.add(toEye));
            // (Broad, soft facets: pin-sharp ones come and go too fast to rest the eye on.)
            // On slack, glassy water the facets are few: the glitter thins out instead of fusing into glare.
            const glint = pow(clamp(dot(glitterNormal, half), 1e-4, 1), 440).mul(GLINT * 0.6).mul(path).mul(sunVis)
                .mul(windy.min(1.4).mul(0.8).add(0.2))
                .mul(resolve(foot, 0.02));
            // Where the chop is finer than a pixel its glints merge into the sun's glitter path: a
            // glowing column toward the low sun, broken into bands by the swell. Where the chop still
            // shows in full (chopSeen 1) the path is exactly 0: skip it there.
            const tiltToSun = float(1).sub(half.y).toVar();
            const sunPath = float(0).toVar();
            If(chopSeen.lessThan(1), () => {
                // Each swell crest catches a thin streak of light, broken along its length.
                const crestLight = sq(sq(swellA.mul(1.5).add(gust.mul(9)).sin()
                    .mul(0.5)
                    .add(0.5)));
                const broken = smoothstep(0.4, 0.75, gnoise(g.mul(vec2(13, 11)).add(t.mul(0.07))));
                sunPath.assign(exp(tiltToSun.mul(-90)).mul(float(1).sub(chopSeen))
                    .mul(crestLight.mul(broken).add(0.16))
                    .mul(sunVis));
            });
            seaColor.addAssign(SUNLIGHT.mul(glint.add(path.mul(path).mul(0.16)).add(sunPath)));
            // The incoming wave's face, lit from behind: a band of glowing green-turquoise below its crest.
            const face = smoothstep(-0.16, -0.03, xb).mul(fadeOut(-0.03, 0.01, xb))
                .mul(crest.max(uOut.mul(0.6)))
                .mul(uOut)
                .mul(fadeOut(0.85, 1.0, b))
                .mul(sunVis);
            seaColor.addAssign(vec3(...m.face).mul(face).mul(0.55));
        });

        // Out at the break the wave breaks unevenly: its peaks whiten first, the shoulders follow.
        const peaks = mix(float(1), smoothstep(-0.18, 0.12, lobes.negate().add(cusps.mul(3))).mul(0.8).add(0.2), uOut);
        // (The wave rolling in from the break carries a little less white than the bore on the sand.)
        const white = uBore.mul(peaks).mul(mix(float(1), float(0.84), uIncoming)).toVar();
        // Lace and bubbles stranded on the sand as the backwash leaves: fresh at the retreating edge,
        // gone a little over two seconds after it passed (exactly 0 beyond).
        const stranded = sq(fadeOut(0, 0.5, behind)).mul(uOut).mul(saturated).toVar();
        // The swash mark: a soft damp line where the water topped out (the front at full lungs).
        const xm = c.sub(reachFull.add(lobes).add(cusps)).toVar();
        const markNear = fadeOut(0.016, 0.04, xm.abs()).mul(uMark).toVar();

        // The running bore stands a hand high against the low sun ahead: it throws a short soft
        // shadow onto the wet sand it is about to cover.
        const boreShadow = exp(sq(x.add(0.028).div(0.022)).negate()).mul(fadeOut(-0.004, 0.0, x))
            .mul(white.mul(float(1).sub(uOut)))
            .mul(sunVis);
        sand.mulAssign(float(1).sub(boreShadow.mul(0.4)));
        const col = mix(sand, seaColor, water).toVar();
        // Foam rides with the water or is left by it. Above the reach none rides (`water` 0), none
        // is stranded (`saturated` 0) and the swash mark is not near: foam and plankton are exactly
        // 0 there, so the dry beach skips them.
        If(water.greaterThan(0).or(stranded.greaterThan(0)).or(markNear.greaterThan(0)), () => {
            // Foam rides with the water: up the sand on the uprush, back down on the backwash.
            // (Not quite as far as the front itself runs: the lace lags the water's edge, and a
            // pattern that slides more slowly under the eye is easier to rest on.) What the backwash
            // leaves on the sand lies still, on the ground itself, a new scatter each wave.
            const onSand = x.lessThan(0).toVar();
            const flowing = select(
                onSand,
                vec2(along, c.mul(0.8)).add(strandOffset),
                vec2(along, c.sub(front.mul(0.68)).mul(0.8)),
            ).toVar();
            const swirl = vec2(gnoise(flowing.mul(2.5)), gnoise(flowing.mul(2.5).add(5.2))).sub(0.5).mul(0.3);
            const drifted = flowing.add(swirl).toVar();
            // Foam is densest in a narrow band at the bore; behind the running front fresh churn pulls
            // out into streamers along the flow, with clear water between. A ribbon of lace always rims
            // the water's edge; older lace from the uprush rides the water to the top of the run and
            // drains back with the backwash; older rafts drift in the shallows.
            const streams = fbm(drifted.mul(vec2(9, 3.2)).add(3.3), 3).toVar();
            const streamer = smoothstep(0.46, 0.7, streams).toVar();
            const gate = smoothstep(-0.03, 0.01, xb);
            const wet = x.max(0).toVar();
            const rafts = smoothstep(0.66, 0.84, gnoise(drifted.mul(2.6).add(vec2(9.1, t.mul(0.01)))))
                .mul(exp(wet.mul(-0.9)))
                .mul(0.45);
            const churn = exp(xb.max(0).mul(-2.2)).mul(gate).mul(streamer).mul(white.mul(0.75))
                .mul(float(1).sub(uOut));
            const afloat = exp(xb.max(0).mul(-10)).mul(gate).mul(white.mul(0.8))
                .add(churn)
                .add(exp(wet.mul(-12)).mul(smoothstep(0.3, 0.6, streams).mul(0.3).add(0.25)))
                .add(exp(wet.mul(-2.4)).mul(streamer).mul(uLace))
                .max(rafts);
            // Lace left on the sand is thinner, mostly in the streamers' lines, and thins as it ages.
            const left = stranded.mul(streamer.mul(0.47).add(0.15));
            const density = select(onSand, left, afloat).saturate().toVar();
            // Lace is stretched along the flow. Dense foam is a sheet with pin-holes; as it thins it
            // opens into threads, and the threads narrow and tear into ribbons. It drifts on the
            // shoreline's clock, so lace stranded on the sand lies still while the backwash runs.
            const weave = () => {
                const web = foamLace(drifted.mul(vec2(24, 21)), shoreT.mul(0.1), density, foot.mul(13))
                    .mul(smoothstep(0.04, 0.2, density));
                // (Only the densest foam is pricked: threads are not cut into dashes.)
                const holes = () => pinholes(
                    drifted.mul(vec2(60, 42)).add(7.7),
                    shoreT.mul(0.12),
                    smoothstep(0.6, 0.95, density).mul(0.3),
                );
                return fine ? web.mul(holes()) : web;
            };
            // Far off the lace bows out (laceSeen exactly 0): unless the plankton reads it, skip it there.
            const laceSeen = resolve(foot, 0.025).toVar();
            const lace = (BIO ? weave() : float(0)).toVar();
            if (!BIO) {
                If(laceSeen.greaterThan(0), () => {
                    lace.assign(weave());
                });
            }
            // The bore itself: solid white water, its back torn into fingers that stream seaward.
            const boreWidth = uBore.mul(0.14).add(0.025).mul(lobes.mul(1.6).add(1)).max(0.01)
                .toVar();
            const fingers = fbm(vec2(along.mul(30), xb.mul(5).sub(t.mul(0.25))), 2);
            const bore = fadeOut(
                boreWidth.mul(0.4),
                boreWidth.mul(1.4),
                xb.add(fingers.sub(0.5).mul(boreWidth.mul(1.6))),
            )
                .mul(smoothstep(-0.02, 0.0, xb))
                .mul(white);
            // The water's leading edge: a crisp band of bright foam, sharp toward the sand, its seaward
            // side broken into bubbles. It leads the uprush wide and thins to a sheer line on the
            // backwash. (It rides the front, so its bubbles do not slide along it.)
            const frontWidth = mix(float(0.03), float(0.011), uOut).toVar();
            const bubbly = gnoise(vec2(along.mul(80), x.mul(30).add(shoreT.mul(0.05)))).sub(0.5);
            const fringe = fadeOut(frontWidth.mul(0.4), frontWidth, x.add(bubbly.mul(frontWidth)))
                .mul(mix(float(0.95), float(0.66), uOut))
                .mul(resolve(foot, 0.012).mul(0.6).add(0.4));
            // Surf on the reef: a ragged white line where the swell breaks, spilling into the lagoon in
            // streaks, swelling and easing as sets come through.
            const reefNoise = gnoise(vec2(along.mul(7), toReef.mul(5).add(t.mul(0.3)))).toVar();
            const sets = smoothstep(0.0, 0.8, along.mul(1.7).add(t.mul(0.3)).sin()
                .add(reefNoise.sub(0.5).mul(1.6)));
            const surfLine = fadeOut(0.02, 0.09, toReef.add(0.03).abs().add(reefNoise.sub(0.5).mul(0.09)));
            const spill = exp(toReef.min(0).mul(6)).mul(fadeOut(-0.01, 0.02, toReef))
                .mul(smoothstep(0.5, 0.72, reefNoise));
            const reefSurf = surfLine.add(spill.mul(0.55)).mul(sets);
            // The swash mark: where the water topped out it leaves a soft damp line on the sand, a few
            // pixels wide and only a little darker, beaded with a few bubbles. It comes and goes
            // along the shore, narrowing and fading in from its ends.
            const markWave = gnoise(vec2(along.mul(9), 2.7)).sub(0.5).mul(0.012);
            const markRun = smoothstep(0.36, 0.64, gnoise(vec2(along.mul(4), shoreT.mul(0.05).add(8.3)))).toVar();
            const markWidth = markRun.mul(0.005).add(0.004).max(foot.mul(1.6));
            const mark = exp(sq(xm.add(markWave).div(markWidth)).negate()).mul(markNear).mul(markRun)
                .toVar();
            col.mulAssign(float(1).sub(mark.mul(float(1).sub(water)).mul(0.08)));
            // Bubbles: fine bright specks in the foam; on the sand only along the swash mark and in
            // the lace the backwash left (lines, never a field of specks).
            const bubbleCell = drifted.mul(vec2(150, 95)).floor().toVar();
            const bubbleAt = drifted.mul(vec2(150, 95)).fract().sub(hash22(bubbleCell).mul(0.5).add(0.25));
            const bubbleOdds = select(onSand, mark.mul(0.16).add(lace.mul(stranded).mul(0.3)), density.mul(0.5));
            const bubbles = fadeOut(0.1, 0.26, bubbleAt.length())
                .mul(step(float(1).sub(bubbleOdds), hash21(bubbleCell.add(3.7))))
                .mul(resolve(foot, 0.012))
                .mul(0.85);
            // (The lace is a little sheer: the water shows through it, so it slides under the eye more
            // softly. Left on the sand it is sheerer still: thin bubbles on wet sand.)
            // The following swell breaks in patches behind the leading edge. Its dark
            // trough and sunlit lip use the same drifting foam and shore coordinates.
            const swellLine = wet.sub(lobes.mul(0.43)).sub(streams.mul(0.19))
                .sub(u.season.mul(0.16).add(0.22)).sub(u.breathSoft.mul(0.17))
                .toVar();
            const brokenLip = exp(sq(swellLine.mul(16)).negate()).mul(streamer)
                .mul(u.crest.mul(0.21).add(u.release.mul(0.17)).add(0.38));
            const trough = exp(sq(swellLine.add(0.077).mul(10)).negate()).mul(water).mul(sunVis);
            col.mulAssign(vec3(1).sub(vec3(0.21, 0.112, 0.063).mul(trough)));
            const afloatFoam = bore.max(lace.mul(laceSeen).mul(0.9)).max(fringe).max(reefSurf).max(brokenLip);
            const leftFoam = lace.mul(laceSeen).mul(0.7);
            const foam = afloatFoam.mul(water).max(leftFoam.mul(float(1).sub(water)))
                .max(bubbles.mul(water.max(stranded).max(markNear)))
                .saturate()
                .toVar();
            // Churned foam is lumpy: sunlit tops, blue-grey hollows.
            const lumps = fingers.mul(bore).add(float(1).sub(bore).mul(0.55));
            const foamKey = BIO ? SUNLIGHT.mul(0.9) : mix(SUNLIGHT, vec3(1), 0.45);
            const foamLight = foamKey.mul(sunVis.mul(0.8)).add(SKYLIGHT.mul(0.6))
                .mul(density.mul(0.25).add(0.8))
                .mul(lumps.mul(0.5).add(0.72))
                .add(SUNLIGHT.mul(bore.mul(sq(fingers)).mul(0.5)));
            col.assign(mix(col, FOAM.mul(foamLight), foam));
            if (BIO) {
                // Plankton glows where the water is stirred: brightest in the running bore, softer along
                // the fringe and the reef surf, faintly through the lace; foam stranded by the backwash
                // keeps twinkling on the sand, and the gliding ray trails light from its wing tips.
                const stirred = bore.mul(1.5).add(fringe.mul(0.75)).add(reefSurf.mul(0.7))
                    .add(lace.mul(0.6).add(density.mul(0.2)).mul(density).mul(0.75))
                    .mul(water)
                    .add(foam.mul(0.3))
                    .add(bubbles.mul(stranded).mul(1.6));
                const beneath = exp(sq(xb.div(0.12)).negate()).mul(white).mul(water).mul(0.3);
                col.addAssign(BIO.mul(stirred.add(beneath)));
            }
        });
        if (m.gull) {
            // Now and then a few sanderlings work the water's edge: they run up the sand ahead of
            // each wave and follow it back down, so each keeps its place just above the swash front
            // wherever that goes. They come in from one end of the beach and leave by the other.
            // Between their visits they are exactly 0: skip them.
            const flock = eventWindow(u.time, float(56), float(40), float(0.75), u.seed.mul(31.7).add(8.3)).toVar();
            If(flock.x.mul(u.life).greaterThan(0), () => {
                const way = step(0.5, hash21(vec2(flock.z, 6.1))).mul(2).sub(1).toVar();
                const lead = mix(float(-3.7), float(3.7), flock.y).mul(way).toVar();
                const seen = resolve(foot, 0.02).mul(u.life).toVar();
                // A shadow lies away from the sun, as long as the bird is tall over the sun's height.
                // (No longer than three times its height, however low the sun: a longer one reads as a post.)
                const cast = sun.xz.div(sun.y.max(0.32)).mul(-0.014).toVar();
                const lay = vec2(dot(cast, alongShore), dot(cast, seaward)).toVar();
                const reach2 = dot(lay, lay).add(1e-6).toVar();
                const birds = float(0).toVar();
                const shadows = float(0).toVar();
                SANDERLINGS.forEach(([place, stand, beat]) => {
                    // Each stops to probe the sand and trots on.
                    const trot = t.mul(0.9).add(beat).sin().mul(0.035);
                    const from = vec2(along.sub(lead).sub(way.mul(place)).sub(trot), x.add(stand)).toVar();
                    birds.assign(birds.max(fadeOut(0.5, 1.2, sq(from.x.div(0.016)).add(sq(from.y.div(0.0085))))));
                    const down = dot(from, lay).div(reach2).saturate();
                    shadows.assign(shadows.max(fadeOut(0.004, 0.011, from.sub(lay.mul(down)).length())));
                });
                col.mulAssign(float(1).sub(shadows.mul(seen).mul(sunVis).mul(0.4)));
                // Pale above: from over their heads they are small light shapes on the wet sand.
                col.assign(mix(col, light.mul(vec3(0.88, 0.86, 0.82)), birds.mul(seen).mul(0.94)));
            });
            // A gull's shadow sweeps across the beach now and then, from beyond one edge of the frame
            // to beyond the other. Between its flights it is exactly 0: skip it.
            const flight = eventWindow(u.time, float(29), float(8), float(0.6), u.seed.mul(23.9).add(5.5)).toVar();
            If(flight.x.greaterThan(0), () => {
                const heading = hash21(vec2(flight.z, 1.9)).sub(0.5).mul(0.7);
                const side = step(0.5, hash21(vec2(flight.z, 3.3))).mul(2).sub(1);
                const dir = vec2(heading.cos().mul(side), heading.sin()).toVar();
                const lane = vec2(0, mix(float(-0.9), float(0.2), hash21(vec2(flight.z, 5.1))));
                const offset = g.sub(lane.add(dir.mul(flight.y.sub(0.5).mul(9)))).toVar();
                const wings = t.mul(5.2).add(flight.z.mul(30)).sin();
                const gull = gullShadow(dot(offset, dir), dot(offset, vec2(dir.y.negate(), dir.x)), float(0.1), wings)
                    .mul(smoothstep(0, 0.03, flight.x)).mul(u.life).mul(sunVis);
                col.mulAssign(float(1).sub(gull.mul(0.45)));
            });
        }
        // The far sea melts into the warm haze of the low sun.
        // Toward the sun the haze is lit gold.
        const haze = float(1).sub(exp(far.sub(1).max(0).mul(-0.3)));
        const sunward = sq(sq(dot(vec2(view.x, view.z), sun.xz).max(0)));
        col.assign(mix(col, HAZE.mul(sunward.mul(0.7).add(0.75)), haze.mul(0.2)));
        // Sea spray: a thin veil drifting over the surf, thickest out at the break and over the reef,
        // and above the wave as it spills.
        const sprayX = g.x.mul(0.8).add(t.mul(0.05)).add(u.seed.mul(13));
        const sprayAt = vec3(sprayX, c.mul(1.3).sub(t.mul(0.02)), t.mul(0.04));
        const sprayField = fbm3(sprayAt, 2);
        const sprayZone = smoothstep(0.4, 2.2, c).mul(0.7)
            .add(exp(sq(toReef.div(0.5)).negate()))
            .add(exp(sq(xb.div(0.25)).negate()).mul(uOut).mul(white).mul(0.8));
        const spray = smoothstep(0.38, 0.78, sprayField).mul(sprayZone).mul(air.spray.mul(m.spray)).saturate();
        col.assign(mix(col, HAZE.mul(sunward.mul(0.6).add(0.85)), spray.mul(0.26)));
        // The low sun just beyond the frame lays a warm veil over its side of the view.
        const glare = smoothstep(0.5, 0.9, dot(view, sun));
        if (m.glare > 0) col.addAssign(SUNLIGHT.mul(sq(glare)).mul(air.glare.mul(m.glare)));
        return col.mul(b.mul(0.075).add(0.95));
    })();

    // The lens for this frame, filled in place (the frame loop makes no garbage).
    const lens = { exposure: m.exposure };
    const markGlide = { value: 0, velocity: 0 };
    let lastTime = null;
    let lastPhase = null;
    let waves = 0;
    return {
        backdrop,
        bloom: m.bloom,
        grade: m.grade,
        camera: { dolly: 0.03, drift: [0.03, 0.015], period: 70 },
        exposure: m.exposure,
        update(frame) {
            const {
                delta, phase, progress, time,
            } = frame;
            swash.update(delta, phase, progress);
            uBore.value = swash.bore;
            uLace.value = swash.lace;
            uOut.value = swash.out;
            uIncoming.value = swash.incoming;
            // The shoreline reshapes only while the water climbs (a little faster then, to keep its
            // variety): through the backwash it holds, so what is left on the sand stays put. A
            // pinned frame (no time step) takes a steady stand-in on the scene clock.
            const live = delta > 0 && lastTime !== null;
            if (!live) shoreClock.value = time * 0.8;
            else if (phase <= 1) shoreClock.value += (time - lastTime) * 1.6;
            lastTime = time;
            // Each wave strands its own scatter of lace: a new one as the water tops out, when the
            // last wave's has long gone (it fades with `out` early in the uprush).
            if (!live) waves = Math.floor(time / 8);
            else if (phase === 2 && lastPhase !== 2) waves += 1;
            lastPhase = phase;
            strandOffset.value.set(((waves * 0.6180339) % 1) * 40, ((waves * 0.3819661) % 1) * 40);
            uMark.value = glide(markGlide, markFor(phase, Math.min(1, Math.max(0, progress))), delta, 2.2);
            // The air the practice has reached: where the key light stands, and the lens.
            airs.update(frame.air, frame.seed);
            keyLight(m, airs.now, sun.value);
            // (The lens opens a touch with the in-breath, from a little under the mood's own exposure.)
            lens.exposure = m.exposure * airs.now.exposure * (0.905 + 0.075 * (frame.breathSoft ?? 0));
            frame.tune?.(lens);
        },
    };
}
