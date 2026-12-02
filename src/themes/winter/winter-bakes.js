/**
 * Winter's first-visit CPU bake, off the page's thread (shared/bake-worker-client.js): the map of
 * the moon's face is drawn in a module Worker while the renderer comes up and the snow ghosts
 * are read, and the build finds it in the bake cache.
 */
import { MOON_SEED, moonFaceKey } from './winter-moon.js';
import { tierFor } from './winter-quality.js';
import { bakeInWorker } from '../shared/bake-worker-client.js';

/** The bakes a world of this quality builds from, as worker jobs. */
export function winterBakeJobs(quality) {
    return [{ kind: 'moon', args: [MOON_SEED, tierFor(quality).moon] }];
}

/** The bake cache key a job's bake keeps its result under. */
export const winterBakeKey = ({ args }) => moonFaceKey(...args);

/** Bakes on their way, by key: the theme starts them early and the world waits on the same ones. */
const underWay = new Map();

/** Start a first visit's bake; resolves when it is kept (never rejects). */
export function winterBakes(quality) {
    const jobs = winterBakeJobs(quality);
    const key = jobs.map(winterBakeKey).join('|');
    const running = underWay.get(key);
    if (running) return running;
    const baking = bakeInWorker({
        jobs,
        keyOf: winterBakeKey,
        createWorker: () => new Worker(
            new URL('./winter-bake.worker.js', import.meta.url),
            { type: 'module' },
        ),
    }).then((result) => {
        underWay.delete(key);
        return result;
    });
    underWay.set(key, baking);
    return baking;
}
