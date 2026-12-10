/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * Web Worker entry for the hoofed animals' footfall plans (odyssey-footfall-plans.js sends the
 * job). Pure math only: no three import. One message back per animal as its plan is done (the
 * rhythm tables transferred), then one that says the herd is finished.
 */
import { planHerdJob } from './odyssey-footfall-plan-core.js';

self.onmessage = (event) => {
    try {
        const count = planHerdJob(event?.data, (index, plan, loop) => {
            const transfer = [plan.phases, plan.speeds].filter(Boolean).map((table) => table.buffer);
            self.postMessage({ index, plan, loop }, transfer);
        });
        self.postMessage({ done: true, count });
    } catch (error) {
        self.postMessage({ done: true, error: String(error?.message || error) });
    }
};
