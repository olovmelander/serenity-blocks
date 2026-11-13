// @ts-check
/**
 * Abyme's moods: the one light over the wells, turning by the clock in every mode (a level is
 * one mood on top, src/themes/shared/mood-clock.js). Each is a colour of light pouring in
 * over the open top of the boards and the dark it leaves: the stone stays black in all of
 * them; what changes is the light on its edges, the air it hangs in and the glow in the seams.
 *
 * Colours are linear. `light` is the key (HDR), `sky` the fill from the open front, `haze` the
 * light the air scatters toward the eye, `fog` the air's own dark, `key` the keystone's glow.
 * `az` swings the light across the wells (radians), `el` lifts or lowers it.
 */
import { meltPalettes, moodDrift, wheelAt } from '../shared/mood-clock.js';

export const MOOD_PERIOD = 115;
export const MOOD_HOLD = 0.4;

export const MOODS = Object.freeze([
    Object.freeze({
        name: 'moonstone',
        light: [1.55, 1.95, 2.9],
        sky: [0.04, 0.05, 0.11],
        haze: [0.2, 0.27, 0.46],
        fog: [0.007, 0.009, 0.019],
        key: [0.55, 0.75, 1.0],
        stone: [0.012, 0.013, 0.015],
        az: -0.38,
        el: 1.15,
        seam: 0.85,
    }),
    Object.freeze({
        name: 'amber vigil',
        light: [3.3, 2.15, 1.15],
        sky: [0.045, 0.08, 0.15],
        haze: [0.5, 0.29, 0.13],
        fog: [0.009, 0.01, 0.017],
        key: [1.0, 0.6, 0.26],
        stone: [0.014, 0.0125, 0.0115],
        az: 0.42,
        el: 1.0,
        seam: 1.0,
    }),
    Object.freeze({
        name: 'ember dusk',
        light: [3.4, 1.05, 0.34],
        sky: [0.03, 0.045, 0.09],
        haze: [0.56, 0.15, 0.06],
        fog: [0.013, 0.006, 0.007],
        key: [1.0, 0.32, 0.12],
        stone: [0.014, 0.0115, 0.011],
        az: 0.72,
        el: 0.72,
        seam: 1.15,
    }),
    Object.freeze({
        name: 'verdigris',
        light: [1.45, 2.45, 2.05],
        sky: [0.06, 0.035, 0.07],
        haze: [0.13, 0.36, 0.31],
        fog: [0.005, 0.012, 0.012],
        key: [0.4, 1.0, 0.78],
        stone: [0.0115, 0.014, 0.0135],
        az: -0.62,
        el: 0.95,
        seam: 0.95,
    }),
    Object.freeze({
        name: 'ultraviolet',
        light: [2.2, 1.25, 3.3],
        sky: [0.02, 0.06, 0.08],
        haze: [0.36, 0.16, 0.55],
        fog: [0.011, 0.007, 0.019],
        key: [0.85, 0.45, 1.0],
        stone: [0.013, 0.0115, 0.015],
        az: 0.08,
        el: 1.25,
        seam: 1.1,
    }),
]);

export const MOOD_COUNT = MOODS.length;
const COLOUR_KEYS = Object.freeze(['light', 'sky', 'haze', 'fog', 'key', 'stone']);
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
    out.az = a.az + (b.az - a.az) * m;
    out.el = a.el + (b.el - a.el) * m;
    out.seam = a.seam + (b.seam - a.seam) * m;
    out.name = m < 0.5 ? a.name : b.name;
    return out;
}

/** The clock's turn of the moods by `time`. */
export function moodClock(time) {
    return moodDrift(time, MOOD_PERIOD, MOOD_HOLD);
}
