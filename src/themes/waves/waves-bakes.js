/**
 * The sea noise, foam and cloud fields bake once per session, in a module
 * worker alongside renderer startup. A synchronous fallback uses the same maths.
 */
import { bakeInWorker } from '../shared/bake-worker-client.js';
import {
    bakeClouds, bakeVapour, CLOUD_HEIGHT, CLOUD_WIDTH, VAPOUR_SIZE,
} from './waves-clouds.js';
import { bakeFoamLace, bakeWaterNoise } from './waves-core.js';
import { tierFor } from './waves-quality.js';

const BAKES = Object.freeze({
    water: bakeWaterNoise, foam: bakeFoamLace, clouds: bakeClouds, vapour: bakeVapour,
});
const kept = new Map();
const keyOf = ({ kind, args }) => `${kind}:${args.join(':')}`;

function session(kind, ...args) {
    const key = keyOf({ kind, args });
    if (!kept.has(key)) kept.set(key, BAKES[kind](...args));
    return kept.get(key);
}

/** The water's noise field for a size, baked here on the page if still missing. */
export function sessionWaterNoise(size) {
    return session('water', size);
}

/** The field of foam cells for a size, baked here on the page if still missing. */
export function sessionFoamLace(size) {
    return session('foam', size);
}

/** All tiers use the same cloud strip. */
export function sessionCloudStrip() {
    return session('clouds');
}

/** Only tiers that march the billows need the 3D field. */
export function sessionVapour() {
    return session('vapour');
}

/** The bakes a world of this quality builds from, as worker jobs (each bake's arguments). */
export function wavesBakeJobs(quality) {
    const tier = tierFor(quality);
    const jobs = [
        { kind: 'water', args: [tier.noise] },
        { kind: 'foam', args: [tier.lace] },
        { kind: 'clouds', args: [] },
    ];
    if (tier.clouds >= 3) jobs.push({ kind: 'vapour', args: [] });
    return jobs;
}

/** Whether this session holds the job's bake (a revisit, or the worker's). */
export function hasWavesBake(job) {
    return kept.has(keyOf(job));
}

/** Keep what the bake worker posted (the same code: the page's bake, byte for byte). */
export function keepWavesBake(job, value) {
    if (!(value instanceof Uint8Array) || hasWavesBake(job)) return;
    let bytes;
    if (job.kind === 'clouds') bytes = CLOUD_WIDTH * CLOUD_HEIGHT * 4;
    else if (job.kind === 'vapour') bytes = VAPOUR_SIZE ** 3;
    else if (job.kind === 'water' || job.kind === 'foam') bytes = (job.args[0] ** 2) * 4;
    if (value.length === bytes) kept.set(keyOf(job), value);
}

/** Start a first visit's bakes; resolves when they are kept (never rejects). */
export function wavesBakes(quality) {
    return bakeInWorker({
        jobs: wavesBakeJobs(quality),
        keyOf: (job) => `waves:${keyOf(job)}`,
        isReady: hasWavesBake,
        accept: keepWavesBake,
        createWorker: () => new Worker(
            new URL('./waves-bake.worker.js', import.meta.url),
            { type: 'module' },
        ),
    });
}
