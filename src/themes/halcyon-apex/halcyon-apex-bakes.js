/**
 * Halcyon Apex's session bakes: the noise field and its mip chain, cloud relief and the plan.
 *
 * They depend only on their seeds, and nothing writes to them once baked (a texture and the
 * world's meshes are made over them), so each is baked once a session: the plan took ~19 ms of
 * every start, the noise ~21 ms and its mips ~5 ms of a first visit. A first visit bakes the noise
 * and its mips together with the cloud relief in a module Worker (shared/bake-worker-client.js) while the
 * renderer comes up.
 */
import { bakeInWorker } from '../shared/bake-worker-client.js';
import {
    NOISE_SIZE, bakeNoise, halfMipChain,
} from './halcyon-apex-bake-data.js';
import { CLOUD_HEIGHT, CLOUD_WIDTH, bakeCloudField } from './halcyon-apex-cloud-field.js';
import { buildPlanSteps } from './halcyon-apex-plan.js';
import { drainSteps } from '../shared/build-steps.js';

/** The seed the world bakes its noise with (bakeNoise's default). */
export const NOISE_SEED = 4471;

const kept = {
    field: null, clouds: null, mips: new WeakMap(), plans: new Map(),
};

/** The session's noise field, baked here on the page if still missing. */
export function sessionNoiseField() {
    kept.field ??= bakeNoise(NOISE_SEED, NOISE_SIZE);
    return kept.field;
}

/** Worlds share the bytes, each owns its GPU texture. */
export function sessionCloudField() {
    kept.clouds ??= bakeCloudField();
    return kept.clouds;
}

/** The half-float mip chain of a noise field, kept with it. */
export function sessionNoiseMips(field, size = NOISE_SIZE) {
    if (!kept.mips.has(field)) kept.mips.set(field, halfMipChain(field, size));
    return kept.mips.get(field);
}

/** The plan for a seed (buildPlan's default when none), kept for the session. */
export function sessionPlan(seed) {
    return drainSteps(sessionPlanSteps(seed));
}

/**
 * `sessionPlan` as steps (a world's build breathes between them, shared/build-steps.js): a plan
 * already kept is handed back at once; a first visit's is cut a slice at a time. If another world
 * kept the seed's plan meanwhile, that one is handed back: worlds share one plan.
 * @param {number} [seed]
 */
export function* sessionPlanSteps(seed) {
    const key = seed ?? 'default';
    if (!kept.plans.has(key)) {
        const plan = yield* (seed === undefined ? buildPlanSteps() : buildPlanSteps(seed));
        if (!kept.plans.has(key)) kept.plans.set(key, plan);
    }
    return kept.plans.get(key);
}

/** The bake a world builds from, as a worker job (bakeNoiseData's arguments). */
export function halcyonApexBakeJobs() {
    return [{ kind: 'noise', args: [NOISE_SEED, NOISE_SIZE] }];
}

/** Whether this session holds the job's bake (a revisit, or the worker's). */
export function hasHalcyonApexBake() {
    return kept.field !== null && kept.mips.has(kept.field) && kept.clouds !== null;
}

/** Keep what the bake worker posted (the same code: the page's bake, byte for byte). */
export function keepHalcyonApexBake(job, value) {
    const { field, mips, clouds } = value || {};
    if (field instanceof Float32Array && Array.isArray(mips) && kept.field === null) {
        kept.field = field;
        kept.mips.set(field, mips);
    }
    if (clouds instanceof Uint8Array && clouds.length === CLOUD_WIDTH * CLOUD_HEIGHT * 4) {
        kept.clouds ??= clouds;
    }
}

/** Start a first visit's bake; resolves when it is kept (never rejects). */
export function halcyonApexBakes() {
    return bakeInWorker({
        jobs: halcyonApexBakeJobs(),
        keyOf: ({ args }) => `halcyon-apex:noise:${args.join(':')}`,
        isReady: hasHalcyonApexBake,
        accept: keepHalcyonApexBake,
        createWorker: () => new Worker(
            new URL('./halcyon-apex-bake.worker.js', import.meta.url),
            { type: 'module' },
        ),
    });
}
