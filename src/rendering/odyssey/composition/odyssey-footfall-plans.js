/**
 * Plans a herd's footfalls without holding the page's frames.
 *
 * A plan walks an animal through its whole loop (five minutes of hoof steps): 6-27 ms an animal,
 * a quarter of a second for the wild horses and the deer together. It ran on the page's thread as
 * the camera came near, one animal a task but back to back, and the travel into chapter 2 stood
 * still for eight frames of 21-67 ms while it did (perf audit 2026-12-10, §14 step 5); the ibex
 * did the same at chapter 3's first sight. It runs in a Worker now: the herd is rebuilt there from
 * its config and each plan comes back as it is done (odyssey-footfall-plan-core.js).
 *
 * The page's thread is the fallback, one animal a task as before: where there is no Worker
 * (vitest), where it fails to start, where it stops answering, and for any animal whose plan did
 * not come back. `?odysseyFootfallsOnMain=1` plans there as before, for comparisons.
 */

/** How long a herd's worker may take before the page plans the herd itself (ms). */
const WORKER_TIMEOUT_MS = 10000;

/** `?odysseyFootfallsOnMain=1`: plan on the page's thread, as before the worker. */
function plansOnMainByUrl() {
    try {
        const value = new URLSearchParams(globalThis.location?.search || '').get('odysseyFootfallsOnMain');
        return value === '1' || value === 'true';
    } catch {
        return false;
    }
}

function createPlanWorker() {
    if (typeof Worker === 'undefined') return null;
    try {
        return new Worker(new URL('./odyssey-footfall-plan.worker.js', import.meta.url), { type: 'module' });
    } catch {
        return null;
    }
}

/**
 * The part of a rig a plan reads: each leg's name and which end it is on, and where its foot
 * stands under the body. Plain numbers, so it can be sent to the worker.
 * @param {{legs: Array<{leg: string, front: boolean}>, footOffset: Record<string, number[]>}} rig
 */
export function footfallRig(rig) {
    return {
        legs: rig.legs.map(({ leg, front }) => ({ leg, front })),
        footOffset: Object.fromEntries(Object.entries(rig.footOffset).map(([leg, at]) => [leg, [at[0], at[1]]])),
    };
}

/**
 * The job the worker is sent: the herd's kind, its config as data and its rigs' feet. A config's
 * functions stay on the page: the builder and the planner read none (only the pose does, as the
 * tarn deer's distance to the water), and a function cannot be sent.
 * @param {{kind: string, cfg: object, rigs: object}} herd
 */
export function footfallJob({ kind, cfg, rigs }) {
    return {
        kind,
        cfg: Object.fromEntries(Object.entries(cfg).filter(([, value]) => typeof value !== 'function')),
        rigs,
    };
}

/**
 * @returns {Promise<boolean>} whether the worker answered for the whole herd
 */
function planInWorker(job, animals, env) {
    return new Promise((resolve) => {
        const worker = (env.createWorker ?? createPlanWorker)();
        if (!worker) {
            resolve(false);
            return;
        }
        let timer = null;
        const finish = (ok) => {
            if (timer != null) clearTimeout(timer);
            worker.onmessage = null;
            worker.onerror = null;
            worker.terminate();
            resolve(ok);
        };
        timer = setTimeout(() => finish(false), env.timeoutMs ?? WORKER_TIMEOUT_MS);
        worker.onmessage = (event) => {
            const msg = event?.data;
            if (!msg) return;
            if (msg.done) {
                finish(!msg.error);
                return;
            }
            // (The worker built the herd afresh from the config: an animal at the same place with
            // the same loop is the page's own.)
            const animal = animals[msg.index];
            if (animal && msg.plan && msg.loop === animal.loop) animal.plan = msg.plan;
        };
        worker.onerror = () => finish(false);
        try {
            worker.postMessage(job);
        } catch {
            finish(false);
        }
    });
}

/** One animal a task on the page's thread: every animal that has no plan yet. */
function planOnPage(animals, planOne) {
    return animals.filter((animal) => !animal.plan).reduce((before, animal) => before.then(() => new Promise(
        (resolve, reject) => {
            setTimeout(() => {
                try {
                    planOne(animal);
                    resolve();
                } catch (error) {
                    reject(error);
                }
            }, 0);
        },
    )), Promise.resolve());
}

/**
 * Plan every animal of a herd: `animal.plan` is set on each when the promise resolves.
 * @param {object} herd
 * @param {'horses'|'deer'} herd.kind which planner (the ibex and the tarn's deer are deer)
 * @param {object} herd.cfg the herd's config (plain data: the worker builds the herd from it)
 * @param {object} herd.rigs what the kind's planner takes, through footfallRig: one rig per model
 *   name for the horses, one rig for the deer
 * @param {Array<{plan: ?object, loop: number}>} herd.animals the page's herd, in the config's order
 * @param {(animal: object) => void} herd.planOne plans one animal on the page's thread
 * @param {{createWorker?: () => ?Worker, timeoutMs?: number, onMain?: boolean}} [env] tests
 * @returns {Promise<{viaWorker: boolean}>} whether the worker planned the whole herd
 */
export async function planHerdFootfalls({
    kind, cfg, rigs, animals, planOne,
}, env = {}) {
    const onMain = env.onMain ?? plansOnMainByUrl();
    const answered = !onMain && await planInWorker(footfallJob({ kind, cfg, rigs }), animals, env);
    const viaWorker = answered && animals.every((animal) => animal.plan);
    if (!viaWorker) await planOnPage(animals, planOne);
    return { viaWorker };
}
