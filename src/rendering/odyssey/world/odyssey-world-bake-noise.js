// @ts-check
/**
 * @fileoverview THE NOISE FIELDS THE BAKE CARRIES FOR THE PAGE (2026-12-11).
 *
 * Two seeded noise fields used to be baked on the page's thread at every launch, each where it
 * was first asked for: the corridor sheets' haze field in the director's setup (512 x 512, four
 * 5-octave fBm reads a texel: 62-74 ms cold) and the round Earth's weather grain in the first
 * compiles, when the sky's shader is built (256 x 256 x 4: 49-52 ms). Neither reads anything
 * of the world or of the quality tier, and both come out the same every time.
 *
 * So they ride with the world's bake (odyssey-world-bake-loader.js) as its `noise` plate: a
 * first launch makes them in a worker while the page builds the renderer and chapter 1, a later
 * launch reads them from the kept copy with the rest, and the board hands them to the two
 * modules that would otherwise bake their own (`seedNoiseFields`) before the director is set up.
 * A module that is asked first, or a session with no bake at all (a test, the playground),
 * bakes its own as before: the bytes are the same either way.
 */

import {
    CORRIDOR_FBM, bakeCorridorFbmData, getCorridorFbmData, seedCorridorFbmData,
} from '../composition/odyssey-corridor-fbm-bake.js';
import {
    EARTH_WEATHER_NOISE, bakeEarthWeatherNoise, getEarthWeatherNoise, seedEarthWeatherNoise,
} from '../composition/odyssey-earth-weather-bake.js';

/**
 * @typedef {{ corridor: { data: Uint8Array, size: number }, weather: { data: Float32Array, size: number } }} NoiseFields
 */

/**
 * Both fields, baked afresh: a worker's job (the arrays leave it with the message).
 * @returns {NoiseFields}
 */
export function bakeNoiseFieldsData() {
    return {
        corridor: { data: bakeCorridorFbmData(), size: CORRIDOR_FBM.size },
        weather: { data: bakeEarthWeatherNoise(), size: EARTH_WEATHER_NOISE.size },
    };
}

/**
 * Both fields as this thread's own modules hold them, baked now if they are not there yet: the
 * synchronous twin's (the page has no worker; what it bakes here it does not bake again later).
 * @returns {NoiseFields}
 */
export function ownNoiseFieldsData() {
    return {
        corridor: { data: getCorridorFbmData(), size: CORRIDOR_FBM.size },
        weather: { data: getEarthWeatherNoise(), size: EARTH_WEATHER_NOISE.size },
    };
}

/**
 * Whether `noise` has the shape and the sizes the two modules take.
 * @param {any} noise
 * @returns {boolean}
 */
export function isNoiseFieldsData(noise) {
    const { corridor, weather } = noise || {};
    return corridor?.size === CORRIDOR_FBM.size
        && corridor.data instanceof Uint8Array
        && corridor.data.length === CORRIDOR_FBM.size * CORRIDOR_FBM.size
        && weather?.size === EARTH_WEATHER_NOISE.size
        && weather.data instanceof Float32Array
        && weather.data.length === EARTH_WEATHER_NOISE.size * EARTH_WEATHER_NOISE.size * 4;
}

/**
 * Hand a landed bake's fields to the modules that use them. A module that already has its field
 * keeps it. Anything that is not the fields (a bake without them) is left alone, and the
 * modules bake their own when asked.
 * @param {any} noise
 * @returns {{ corridor: boolean, weather: boolean }} which were taken
 */
export function seedNoiseFields(noise) {
    if (!isNoiseFieldsData(noise)) return { corridor: false, weather: false };
    return {
        corridor: seedCorridorFbmData(noise.corridor.data),
        weather: seedEarthWeatherNoise(noise.weather.data),
    };
}
