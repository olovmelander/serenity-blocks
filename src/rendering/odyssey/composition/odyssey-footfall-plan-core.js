/**
 * The hoofed animals' footfall plans as a job any thread can run.
 *
 * A herd's schedules are built from its config alone (buildBand, buildHerd: pure), and a plan
 * reads, of the model, only where each foot stands under the body. So a thread handed the config
 * and those offsets builds the same herd and plans the same steps the page would. The Worker
 * (odyssey-footfall-plan.worker.js) runs this; odyssey-footfall-plans.js sends the job and puts
 * each plan on the page's own animal. Pure math: no three import.
 */
import { buildBand, planFootfalls as planHorseFootfalls } from './odyssey-horse-band.js';
import { buildHerd, planFootfalls as planDeerFootfalls } from './odyssey-deer-herd.js';

/**
 * How each kind of herd is built and planned. `rigs` is what the kind's planner takes: one rig per
 * model name for the horses (the mare's and the foal's), one rig for the deer and the ibex.
 */
const HERDS = Object.freeze({
    horses: Object.freeze({
        build: buildBand,
        plan: (animal, rigs, cfg) => planHorseFootfalls([animal], rigs, cfg),
    }),
    deer: Object.freeze({
        build: buildHerd,
        plan: (animal, rigs, cfg) => planDeerFootfalls([animal], rigs, cfg),
    }),
});

/** The kinds of herd a job may name. */
export const FOOTFALL_HERD_KINDS = Object.freeze(Object.keys(HERDS));

/**
 * Run one herd's job: build the herd from its config, plan each animal in turn and hand each plan
 * to `emit` as it is done (with the animal's place in the herd and its loop's length, which the
 * page checks against its own animal).
 * @param {{kind: string, cfg: object, rigs: object}} job
 * @param {(index: number, plan: object, loop: number) => void} emit
 * @returns {number} how many animals were planned
 */
export function planHerdJob(job, emit) {
    const herd = HERDS[job?.kind];
    if (!herd) throw new Error(`[Odyssey footfalls] no herd of the kind "${job?.kind}"`);
    const animals = herd.build(job.cfg);
    animals.forEach((animal, index) => {
        herd.plan(animal, job.rigs, job.cfg);
        emit(index, animal.plan, animal.loop);
    });
    return animals.length;
}
