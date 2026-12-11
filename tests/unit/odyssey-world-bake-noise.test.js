// The noise fields the world's bake carries for the page (perf audit 2026-12, step 6): the
// corridor sheets' haze field and the round Earth's weather grain were baked on the page's
// thread at every launch (0.12 s). They are baked in a worker or read from the kept copy now and
// handed to the modules that use them. What is pinned here: the bytes are what they always were,
// whoever bakes them; a module takes a handed field once, at its own size, and never swaps one
// it already has; and the textures are made of the handed bytes.

import { createHash } from 'node:crypto';
import {
    beforeEach, describe, expect, it,
} from 'vitest';
import {
    CORRIDOR_FBM, bakeCorridorFbmData, forgetCorridorFbmData, getCorridorFbmData, seedCorridorFbmData,
} from '../../src/rendering/odyssey/composition/odyssey-corridor-fbm-bake.js';
import {
    EARTH_WEATHER_NOISE, bakeEarthWeatherNoise, forgetEarthWeatherNoise, getEarthWeatherNoise, seedEarthWeatherNoise,
} from '../../src/rendering/odyssey/composition/odyssey-earth-weather-bake.js';
import {
    bakeNoiseFieldsData, isNoiseFieldsData, ownNoiseFieldsData, seedNoiseFields,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-noise.js';
import { bakeWorldSync } from '../../src/rendering/odyssey/world/odyssey-world-bake-loader.js';

const sha = (typed) => createHash('sha256')
    .update(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength))
    .digest('hex')
    .slice(0, 16);

// The fields as the page baked them before they moved (the haze field: the old module's own
// code, cut out of the commit before and run as it was). A change of either hash is a change of
// what the player sees in the corridor's haze or on the round Earth.
const HAZE_SHA = '9268e2b1ace28eca';
const GRAIN_SHA = '2b44a2afad1d3524';

beforeEach(() => {
    forgetCorridorFbmData();
    forgetEarthWeatherNoise();
});

describe('the noise fields\' bytes', () => {
    it('the haze field is the field the corridor always sampled', () => {
        const data = bakeCorridorFbmData();
        expect(data).toBeInstanceOf(Uint8Array);
        expect(data.length).toBe(CORRIDOR_FBM.size * CORRIDOR_FBM.size);
        expect(sha(data)).toBe(HAZE_SHA);
        // It tiles: the first and the last column of a row are neighbours across the wrap.
        const n = CORRIDOR_FBM.size;
        let step = 0;
        for (let j = 0; j < n; j += 1) step = Math.max(step, Math.abs(data[j * n] - data[(j * n) + n - 1]));
        expect(step).toBeLessThan(24);
    });

    it('the weather grain is the grain the round Earth always read', () => {
        const field = bakeEarthWeatherNoise();
        expect(field.length).toBe(EARTH_WEATHER_NOISE.size * EARTH_WEATHER_NOISE.size * 4);
        expect(sha(field)).toBe(GRAIN_SHA);
    });

    it('the bake\'s pair is those two, fresh arrays each time', () => {
        const a = bakeNoiseFieldsData();
        const b = bakeNoiseFieldsData();
        expect(isNoiseFieldsData(a)).toBe(true);
        expect(sha(a.corridor.data)).toBe(HAZE_SHA);
        expect(sha(a.weather.data)).toBe(GRAIN_SHA);
        expect(a.corridor.size).toBe(CORRIDOR_FBM.size);
        expect(a.weather.size).toBe(EARTH_WEATHER_NOISE.size);
        // A worker transfers them away: nothing may be shared with a module's own field.
        expect(b.corridor.data).not.toBe(a.corridor.data);
        expect(b.weather.data).not.toBe(a.weather.data);
        expect(getCorridorFbmData()).not.toBe(a.corridor.data);
    });
});

describe('handing a baked field to its module', () => {
    it('a module with no field takes the handed one and bakes nothing', () => {
        const noise = bakeNoiseFieldsData();
        expect(seedNoiseFields(noise)).toEqual({ corridor: true, weather: true });
        expect(getCorridorFbmData()).toBe(noise.corridor.data);
        expect(getEarthWeatherNoise()).toBe(noise.weather.data);
    });

    it('a module that already has its field keeps it', () => {
        const own = getCorridorFbmData();
        const grain = getEarthWeatherNoise();
        expect(seedNoiseFields(bakeNoiseFieldsData())).toEqual({ corridor: false, weather: false });
        expect(getCorridorFbmData()).toBe(own);
        expect(getEarthWeatherNoise()).toBe(grain);
    });

    it('a field of another size or kind is not taken, and the module bakes its own', () => {
        expect(seedCorridorFbmData(new Uint8Array(64 * 64))).toBe(false);
        expect(seedCorridorFbmData(new Float32Array(CORRIDOR_FBM.size * CORRIDOR_FBM.size))).toBe(false);
        expect(seedCorridorFbmData(null)).toBe(false);
        expect(seedEarthWeatherNoise(new Float32Array(16))).toBe(false);
        expect(seedEarthWeatherNoise(new Uint8Array(EARTH_WEATHER_NOISE.size * EARTH_WEATHER_NOISE.size * 4))).toBe(false);
        expect(sha(getCorridorFbmData())).toBe(HAZE_SHA);
        expect(sha(getEarthWeatherNoise())).toBe(GRAIN_SHA);
    });

    it('a bake without the fields, or with half of them, hands nothing over', () => {
        const noise = bakeNoiseFieldsData();
        for (const broken of [undefined, null, {}, { corridor: noise.corridor }, { ...noise, weather: { data: noise.weather.data, size: 64 } }]) {
            expect(isNoiseFieldsData(broken)).toBe(false);
            expect(seedNoiseFields(broken)).toEqual({ corridor: false, weather: false });
        }
        // Nothing was half taken: both modules still bake their own.
        expect(getCorridorFbmData()).not.toBe(noise.corridor.data);
        expect(getEarthWeatherNoise()).not.toBe(noise.weather.data);
    });
});

describe('the page\'s own fields (the synchronous twin)', () => {
    it('are the modules\' fields, baked once: what the twin bakes the page does not bake again', () => {
        const own = ownNoiseFieldsData();
        expect(isNoiseFieldsData(own)).toBe(true);
        expect(own.corridor.data).toBe(getCorridorFbmData());
        expect(own.weather.data).toBe(getEarthWeatherNoise());
        expect(ownNoiseFieldsData().corridor.data).toBe(own.corridor.data);
    });

    it('ride in the twin\'s textures, byte for byte the worker\'s', () => {
        const out = bakeWorldSync({ reliefRes: 32, shadowRes: 16 });
        expect(isNoiseFieldsData(out.textures.noise)).toBe(true);
        expect(sha(out.textures.noise.corridor.data)).toBe(HAZE_SHA);
        expect(sha(out.textures.noise.weather.data)).toBe(GRAIN_SHA);
        expect(out.ms.noise).toBeGreaterThanOrEqual(0);
        // ...and handing them to the modules afterwards is a no-op: they are the modules' own.
        expect(seedNoiseFields(out.textures.noise)).toEqual({ corridor: false, weather: false });
        expect(getCorridorFbmData()).toBe(out.textures.noise.corridor.data);
    });
});

describe('the textures are made of the handed bytes', () => {
    it('the corridor\'s haze texture and the Earth\'s grain texture', async () => {
        const noise = bakeNoiseFieldsData();
        // A marked copy: were either module to bake its own, the mark would not be there.
        noise.corridor.data[0] = noise.corridor.data[0] === 7 ? 9 : 7;
        seedNoiseFields(noise);
        const { getCorridorFbmTexture } = await import('../../src/rendering/odyssey/composition/odyssey-corridor-field.tsl.js');
        const haze = getCorridorFbmTexture();
        expect(haze.image.data).toBe(noise.corridor.data);
        expect(haze.image.width).toBe(CORRIDOR_FBM.size);
        const { getEarthWeatherTexture } = await import('../../src/rendering/odyssey/composition/odyssey-earth-weather.tsl.js');
        const grain = getEarthWeatherTexture();
        expect(grain.image.width).toBe(EARTH_WEATHER_NOISE.size);
        // (Half floats of the handed field: the first texel's four channels.)
        const THREE = await import('three/webgpu');
        for (let c = 0; c < 4; c += 1) {
            expect(grain.image.data[c]).toBe(THREE.DataUtils.toHalfFloat(noise.weather.data[c]));
        }
    });
});
