/**
 * The worker uses the same pure functions as the synchronous fallback in waves-bakes.js.
 */
import { serveBakes } from '../shared/bake-worker-host.js';
import { bakeClouds, bakeVapour } from './waves-clouds.js';
import { bakeFoamLace, bakeWaterNoise } from './waves-core.js';

serveBakes({
    water: bakeWaterNoise, foam: bakeFoamLace, clouds: bakeClouds, vapour: bakeVapour,
});
