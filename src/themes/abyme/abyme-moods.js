// @ts-check
/**
 * Abyme's moods: the one light over the wells, turning by the clock in every mode (a level is
 * one mood on top, src/themes/shared/mood-clock.js). Each is two colours set against each
 * other: the light pouring in over the open top of the boards, and the glow of the mist that
 * fills the chasms under them (`abyss`, near the light's complement), so the picture is never
 * one hue. The stone stays black in all of them; what changes is the light on its edges, the
 * air it hangs in, the sky over it and the glow in the depths.
 *
 * Colours are linear. `light` is the key (HDR), `sky` the zenith, `horizon` the band the sky
 * falls to, `haze` the light the air scatters toward the eye, `fog` the air's own dark,
 * `abyss` the mist in the chasms, `key` the keystone's beacon. `az` swings the light across the
 * wells (radians), `el` lifts or lowers it, `stars` is how much of the night shows, `mist` how
 * thick the chasms' mist lies and `seam` how hot the seams burn.
 */
import { meltPalettes, moodDrift, wheelAt } from '../shared/mood-clock.js';

export const MOOD_PERIOD = 115;
export const MOOD_HOLD = 0.4;

export const MOODS = Object.freeze([
    Object.freeze({
        name: 'moonstone',
        light: [1.5, 1.95, 3.0],
        sky: [0.008, 0.014, 0.045],
        horizon: [0.009, 0.0174, 0.0426],
        haze: [0.2, 0.28, 0.5],
        fog: [0.006, 0.009, 0.02],
        abyss: [0.13, 0.055, 0.02],
        key: [0.55, 0.78, 1.0],
        stone: [0.009, 0.0099, 0.012],
        az: -0.38,
        el: 1.15,
        stars: 1.0,
        mist: 1.0,
        seam: 0.95,
    }),
    Object.freeze({
        name: 'amber vigil',
        light: [3.5, 2.2, 1.05],
        sky: [0.012, 0.022, 0.07],
        horizon: [0.0756, 0.0354, 0.0126],
        haze: [0.55, 0.3, 0.12],
        fog: [0.008, 0.009, 0.016],
        abyss: [0.009, 0.0975, 0.1125],
        key: [1.0, 0.62, 0.26],
        stone: [0.012, 0.0102, 0.009],
        az: 0.42,
        el: 1.0,
        stars: 0.45,
        mist: 1.0,
        seam: 1.0,
    }),
    Object.freeze({
        name: 'ember dusk',
        light: [3.6, 1.0, 0.3],
        sky: [0.016, 0.012, 0.05],
        horizon: [0.1056, 0.0216, 0.009],
        haze: [0.6, 0.15, 0.055],
        fog: [0.012, 0.006, 0.009],
        abyss: [0.0105, 0.0555, 0.15],
        key: [1.0, 0.34, 0.12],
        stone: [0.012, 0.0093, 0.009],
        az: 0.72,
        el: 0.7,
        stars: 0.7,
        mist: 1.15,
        seam: 1.15,
    }),
    Object.freeze({
        name: 'black sun',
        light: [0.34, 0.4, 0.62],
        sky: [0.003, 0.004, 0.012],
        horizon: [0.0048, 0.0054, 0.0126],
        haze: [0.07, 0.08, 0.14],
        fog: [0.003, 0.003, 0.007],
        abyss: [0.12, 0.02, 0.06],
        key: [0.9, 0.82, 1.0],
        stone: [0.009, 0.009, 0.0108],
        az: -0.1,
        el: 1.3,
        stars: 1.7,
        mist: 0.85,
        seam: 1.5,
    }),
    Object.freeze({
        name: 'verdigris',
        light: [1.3, 2.5, 2.0],
        sky: [0.01, 0.02, 0.035],
        horizon: [0.0114, 0.048, 0.0378],
        haze: [0.12, 0.38, 0.31],
        fog: [0.004, 0.011, 0.012],
        abyss: [0.15, 0.027, 0.0975],
        key: [0.4, 1.0, 0.78],
        stone: [0.009, 0.0114, 0.0108],
        az: -0.62,
        el: 0.95,
        stars: 0.8,
        mist: 1.1,
        seam: 1.0,
    }),
    Object.freeze({
        name: 'rose quartz',
        light: [3.1, 1.75, 1.95],
        sky: [0.02, 0.014, 0.05],
        horizon: [0.0756, 0.0252, 0.0402],
        haze: [0.52, 0.22, 0.3],
        fog: [0.01, 0.006, 0.012],
        abyss: [0.015, 0.0675, 0.165],
        key: [1.0, 0.55, 0.72],
        stone: [0.012, 0.0099, 0.0108],
        az: 0.55,
        el: 0.85,
        stars: 0.6,
        mist: 0.95,
        seam: 1.0,
    }),
    Object.freeze({
        name: 'ultraviolet',
        light: [2.1, 1.2, 3.4],
        sky: [0.014, 0.008, 0.045],
        horizon: [0.0378, 0.015, 0.0756],
        haze: [0.36, 0.16, 0.58],
        fog: [0.01, 0.006, 0.019],
        abyss: [0.015, 0.1275, 0.0645],
        key: [0.85, 0.45, 1.0],
        stone: [0.0105, 0.009, 0.012],
        az: 0.08,
        el: 1.25,
        stars: 1.0,
        mist: 1.05,
        seam: 1.1,
    }),
]);

export const MOOD_COUNT = MOODS.length;
const COLOUR_KEYS = Object.freeze(['light', 'sky', 'horizon', 'haze', 'fog', 'abyss', 'key', 'stone']);
const NUMBER_KEYS = Object.freeze(['az', 'el', 'stars', 'mist', 'seam']);
const AT = { a: 0, b: 0, melt: 0 };

/**
 * The live mood at `phase` (a level step plus the clock's drift): colours melted round the
 * wheel, the numbers mixed. Writes and returns `out`.
 * @param {number} phase
 * @param {Record<string, any>} [out]
 */
export function moodAt(phase, out = {}) {
    meltPalettes(MOODS, COLOUR_KEYS, phase, out);
    wheelAt(phase, MOOD_COUNT, AT);
    const a = MOODS[AT.a];
    const b = MOODS[AT.b];
    const m = AT.melt;
    for (const key of NUMBER_KEYS) out[key] = a[key] + (b[key] - a[key]) * m;
    out.name = m < 0.5 ? a.name : b.name;
    return out;
}

/** The clock's turn of the moods by `time`. */
export function moodClock(time) {
    return moodDrift(time, MOOD_PERIOD, MOOD_HOLD);
}
