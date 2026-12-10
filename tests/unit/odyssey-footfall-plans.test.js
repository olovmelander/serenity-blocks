/**
 * The hoofed animals' footfall plans, off the page's thread (perf audit 2026-12-10, step 5).
 *
 * The worker rebuilds a herd from its config and plans it there, so two things must hold: the job
 * gives the very plans the page's own planner gives (for every herd the game has), and the page
 * always ends with a plan on every animal, whatever the worker does.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    afterEach, beforeAll, describe, expect, it, vi,
} from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseOdysseyDeer } from '../../src/rendering/odyssey/composition/odyssey-deer.js';
import {
    ODYSSEY_DEER, buildHerd, createDeerRig, planFootfalls as planDeer,
} from '../../src/rendering/odyssey/composition/odyssey-deer-herd.js';
import { parseOdysseyHorse } from '../../src/rendering/odyssey/composition/odyssey-horses.js';
import {
    ODYSSEY_HORSES, buildBand, createHorseRig, planFootfalls as planHorses,
} from '../../src/rendering/odyssey/composition/odyssey-horse-band.js';
import { parseOdysseyIbex } from '../../src/rendering/odyssey/composition/odyssey-ibex.js';
import { ODYSSEY_IBEX } from '../../src/rendering/odyssey/composition/odyssey-ibex-herd.js';
import { ODYSSEY_TARN_DEER } from '../../src/rendering/odyssey/composition/odyssey-pond-life-motion.js';
import {
    FOOTFALL_HERD_KINDS, planHerdJob,
} from '../../src/rendering/odyssey/composition/odyssey-footfall-plan-core.js';
import {
    footfallJob, footfallRig, planHerdFootfalls,
} from '../../src/rendering/odyssey/composition/odyssey-footfall-plans.js';

const asset = (path) => fileURLToPath(new URL(`../../src/rendering/odyssey/assets/${path}`, import.meta.url));
const source = (name) => readFileSync(
    fileURLToPath(new URL(`../../src/rendering/odyssey/composition/${name}`, import.meta.url)),
    'utf8',
);

async function parseGlb(path) {
    const file = readFileSync(asset(path));
    return new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
}

/** What crosses to the worker and back: a structured clone each way. */
const sent = (value) => structuredClone(value);

/** The job as the worker runs it: plans by place in the herd, each as the page would receive it. */
function runJob(job) {
    const plans = [];
    const count = planHerdJob(sent(job), (index, plan, loop) => { plans[index] = sent({ plan, loop }); });
    return { plans, count };
}

let rigs;

beforeAll(async () => {
    const horses = (await parseGlb('chapter-03/horses/wild-horses.glb')).scene;
    const deer = (await parseGlb('chapter-03/deer/red-deer.glb')).scene;
    const ibex = (await parseGlb('chapter-04/ibex/alpine-ibex.glb')).scene;
    rigs = {
        horses: {
            horse: createHorseRig(parseOdysseyHorse(horses, 'horse').skeleton),
            foal: createHorseRig(parseOdysseyHorse(horses, 'foal').skeleton),
        },
        deer: createDeerRig(parseOdysseyDeer(deer).skeleton),
        ibex: createDeerRig(parseOdysseyIbex(ibex).skeleton),
    };
}, 120_000);

/** Every herd the game plans: the page's herd and planner, and the job its loader sends. */
const HERDS = [
    {
        name: 'the wild horses',
        page: () => planHorses(buildBand(ODYSSEY_HORSES), rigs.horses),
        job: () => footfallJob({
            kind: 'horses',
            cfg: ODYSSEY_HORSES,
            rigs: { horse: footfallRig(rigs.horses.horse), foal: footfallRig(rigs.horses.foal) },
        }),
    },
    {
        name: 'the red deer',
        page: () => planDeer(buildHerd(ODYSSEY_DEER), rigs.deer, ODYSSEY_DEER),
        job: () => footfallJob({ kind: 'deer', cfg: ODYSSEY_DEER, rigs: footfallRig(rigs.deer) }),
    },
    {
        name: 'the deer at the tarn',
        page: () => planDeer(buildHerd(ODYSSEY_TARN_DEER), rigs.deer, ODYSSEY_TARN_DEER),
        job: () => footfallJob({ kind: 'deer', cfg: ODYSSEY_TARN_DEER, rigs: footfallRig(rigs.deer) }),
    },
    {
        name: 'the ibex',
        page: () => {
            const cfg = /** @type {any} */ (ODYSSEY_IBEX);
            return planDeer(buildHerd(cfg), rigs.ibex, cfg);
        },
        job: () => footfallJob({ kind: 'deer', cfg: ODYSSEY_IBEX, rigs: footfallRig(rigs.ibex) }),
    },
];

describe('the job the worker runs', () => {
    it.each(HERDS)('plans $name exactly as the page does', ({ page, job }) => {
        const herd = page();
        const { plans, count } = runJob(job());
        expect(count).toBe(herd.length);
        expect(count).toBeGreaterThan(0);
        herd.forEach((animal, i) => {
            expect(plans[i].loop).toBe(animal.loop);
            // Every step of every hoof, to the last bit (toEqual holds -0 and NaN apart from 0).
            expect(plans[i].plan).toEqual(animal.plan);
            expect(animal.plan.steps.reduce((n, list) => n + list.length, 0)).toBeGreaterThan(20);
        });
    }, 120_000);

    it('reads no more of a rig than the page sends', () => {
        // The page sends each leg's name and end and the feet's offsets: a planner that came to
        // read more of the rig would get it on the page and miss it in the worker.
        const sentRig = footfallRig(rigs.deer);
        expect(Object.keys(sentRig).sort()).toEqual(['footOffset', 'legs']);
        expect(sentRig.legs.map((leg) => Object.keys(leg).sort())).toEqual(Array(4).fill(['front', 'leg']));
        expect(sentRig.footOffset).toEqual(rigs.deer.footOffset);
        expect(() => structuredClone(sentRig)).not.toThrow();
    });

    it('sends a config as data: its functions stay on the page', () => {
        // The tarn deer's config carries the distance to the water, which only the pose reads.
        expect(typeof ODYSSEY_TARN_DEER.waterDistance).toBe('function');
        const job = footfallJob({ kind: 'deer', cfg: ODYSSEY_TARN_DEER, rigs: footfallRig(rigs.deer) });
        expect('waterDistance' in job.cfg).toBe(false);
        expect(job.cfg.members).toBe(ODYSSEY_TARN_DEER.members);
        expect(() => structuredClone(job)).not.toThrow();
        HERDS.forEach(({ job: make }) => expect(() => structuredClone(make())).not.toThrow());
    });

    it('refuses a kind it does not know', () => {
        expect(FOOTFALL_HERD_KINDS).toEqual(['horses', 'deer']);
        expect(() => planHerdJob({ kind: 'bears', cfg: {}, rigs: {} }, () => {})).toThrow(/no herd of the kind/);
        expect(() => planHerdJob(undefined, () => {})).toThrow(/no herd of the kind/);
    });
});

/**
 * A Worker for the page's side: `answer(job, post, fail)` decides what comes back, a task later as
 * a real one would.
 */
function fakeWorker(answer) {
    const worker = {
        onmessage: null,
        onerror: null,
        terminated: false,
        jobs: [],
        terminate() { worker.terminated = true; },
        postMessage(job) {
            worker.jobs.push(sent(job));
            queueMicrotask(() => {
                const post = (data) => { if (!worker.terminated) worker.onmessage?.({ data: sent(data) }); };
                const fail = () => { if (!worker.terminated) worker.onerror?.(new Error('worker failed')); };
                answer(worker.jobs.at(-1), post, fail);
            });
        },
    };
    return worker;
}

/** The whole herd, answered as the real worker answers. */
const answersAll = (job, post) => {
    const count = planHerdJob(job, (index, plan, loop) => post({ index, plan, loop }));
    post({ done: true, count });
};

describe('the page\'s side', () => {
    const deerHerd = () => {
        const animals = buildHerd(ODYSSEY_DEER);
        const planOne = vi.fn((deer) => planDeer([deer], rigs.deer, ODYSSEY_DEER));
        return {
            animals,
            planOne,
            herd: {
                kind: 'deer', cfg: ODYSSEY_DEER, rigs: footfallRig(rigs.deer), animals, planOne,
            },
        };
    };
    const expected = () => planDeer(buildHerd(ODYSSEY_DEER), rigs.deer, ODYSSEY_DEER).map((deer) => deer.plan);

    afterEach(() => { vi.useRealTimers(); });

    it('puts the worker\'s plans on its own animals and plans nothing itself', async () => {
        const { animals, planOne, herd } = deerHerd();
        const worker = fakeWorker(answersAll);
        const result = await planHerdFootfalls(herd, { createWorker: () => worker, onMain: false });
        expect(result.viaWorker).toBe(true);
        expect(planOne).not.toHaveBeenCalled();
        expect(animals.map((deer) => deer.plan)).toEqual(expected());
        expect(worker.terminated).toBe(true);
        expect(worker.jobs).toHaveLength(1);
        expect(Object.keys(worker.jobs[0]).sort()).toEqual(['cfg', 'kind', 'rigs']);
    });

    it('plans on its own thread where there is no worker', async () => {
        const { animals, planOne, herd } = deerHerd();
        // (vitest has no Worker: the default maker gives none.)
        const result = await planHerdFootfalls(herd, { onMain: false });
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(animals.length);
        expect(animals.map((deer) => deer.plan)).toEqual(expected());
    });

    it('makes no worker when asked to plan on the page', async () => {
        const { animals, planOne, herd } = deerHerd();
        const createWorker = vi.fn();
        const result = await planHerdFootfalls(herd, { createWorker, onMain: true });
        expect(createWorker).not.toHaveBeenCalled();
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(animals.length);
    });

    it('plans the rest itself when the worker fails part of the way', async () => {
        const { animals, planOne, herd } = deerHerd();
        const worker = fakeWorker((job, post, fail) => {
            let n = 0;
            try {
                planHerdJob(job, (index, plan, loop) => {
                    if (n === 2) throw new Error('stop');
                    n += 1;
                    post({ index, plan, loop });
                });
            } catch { /* two plans went out */ }
            fail();
        });
        const result = await planHerdFootfalls(herd, { createWorker: () => worker, onMain: false });
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(animals.length - 2);
        expect(animals.map((deer) => deer.plan)).toEqual(expected());
        expect(worker.terminated).toBe(true);
    });

    it('plans the herd itself when the worker says it failed', async () => {
        const { animals, planOne, herd } = deerHerd();
        const worker = fakeWorker((job, post) => post({ done: true, error: 'no herd' }));
        const result = await planHerdFootfalls(herd, { createWorker: () => worker, onMain: false });
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(animals.length);
        expect(animals.every((deer) => deer.plan)).toBe(true);
    });

    it('does not take a plan for another animal', async () => {
        // A worker from another build would plan another herd: a loop of another length is refused,
        // and the page plans that animal itself.
        const { animals, planOne, herd } = deerHerd();
        const worker = fakeWorker((job, post) => {
            const count = planHerdJob(job, (index, plan, loop) => {
                post({ index, plan, loop: index === 1 ? loop + 1 : loop });
            });
            post({ index: 99, plan: { steps: [], start: [] }, loop: 1 });
            post({ done: true, count });
        });
        const result = await planHerdFootfalls(herd, { createWorker: () => worker, onMain: false });
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(1);
        expect(planOne).toHaveBeenCalledWith(animals[1]);
        expect(animals.map((deer) => deer.plan)).toEqual(expected());
    });

    it('stops waiting for a worker that never answers', async () => {
        vi.useFakeTimers();
        const { animals, planOne, herd } = deerHerd();
        const worker = fakeWorker(() => {});
        const done = planHerdFootfalls(herd, { createWorker: () => worker, onMain: false, timeoutMs: 500 });
        await vi.advanceTimersByTimeAsync(499);
        expect(worker.terminated).toBe(false);
        expect(planOne).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1 + (animals.length * 5));
        const result = await done;
        expect(worker.terminated).toBe(true);
        expect(result.viaWorker).toBe(false);
        expect(planOne).toHaveBeenCalledTimes(animals.length);
    });

    it('fails the load when the page\'s own planner throws', async () => {
        const { herd } = deerHerd();
        const planOne = () => { throw new Error('bad rig'); };
        await expect(planHerdFootfalls({ ...herd, planOne }, { onMain: true })).rejects.toThrow('bad rig');
    });
});

describe('the loaders', () => {
    it.each(['odyssey-horses.js', 'odyssey-deer.js', 'odyssey-ibex.js'])('%s plans through the worker', (name) => {
        const text = source(name);
        expect(text).toContain('await planHerdFootfalls({');
        // (A timer chain in a loader is the page planning the herd in the travel's frames again.)
        expect(text).not.toContain('setTimeout');
    });

    it('the worker imports no renderer', () => {
        const files = ['odyssey-footfall-plan.worker.js', 'odyssey-footfall-plan-core.js', 'odyssey-horse-band.js',
            'odyssey-deer-herd.js', 'odyssey-grazing.js'];
        files.forEach((name) => expect(source(name), name).not.toMatch(/from 'three/));
    });
});
