// The whole relief goes from worker to worker (perf audit 2026-12, step 6, fifth part). A first
// launch's bake waited for the forest, and the forest's job waited for the page: the relief's
// bands went to the page, which merged them and posted the job, 53-130 ms after the last band
// was done, because the page is making the renderer and chapter 1 just then. A band's worker
// now sends its height rows straight to the workers that owe a job on the whole relief, over
// ports. Here the worker's side runs for real (real bakes, small plates, real ports): the rows
// that travel are the band's rows, the job begins when the last band is in and not before, and
// what it bakes is what the page's own merge would have had it bake, byte for byte.

import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    bakeGroundSunFieldsData, bakeReliefBand, makeReliefSampler, mergeReliefBands, mergeReliefMirror,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-data.js';
import { scatterZonedForest } from '../../src/rendering/odyssey/world/odyssey-forest-scatter.js';
import { unpackZonedForest } from '../../src/rendering/odyssey/world/odyssey-forest-wire.js';
import { bakeValleyMist, valleyMistPlateFits } from '../../src/rendering/odyssey/world/odyssey-valley-mist.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';

const RES = 32;
const SHADOW = 16;
const opened = [];

/** A channel whose ports are closed after the test (an open port keeps the runner alive). */
function channel() {
    const made = new MessageChannel();
    opened.push(made.port1, made.port2);
    return made;
}

/** A fresh worker scope: what it posted to the page, and its message handler. */
async function workerScope() {
    const posted = [];
    const scope = { onmessage: null, postMessage: (msg, transfer) => posted.push({ msg, transfer }) };
    vi.stubGlobal('self', scope);
    vi.resetModules();
    await import('../../src/rendering/odyssey/world/odyssey-world-bake.worker.js');
    return { posted, run: (job) => scope.onmessage({ data: job }) };
}
const stages = (posted) => posted.map((p) => (p.msg.stage === 'done' ? `done:${p.msg.lane}` : p.msg.stage));

/** Wait until the scope has posted `stage` (a port's message arrives on a later task). */
async function until(posted, stage) {
    for (let k = 0; k < 200; k += 1) {
        if (posted.some((p) => p.msg.stage === stage)) return;
        // eslint-disable-next-line no-await-in-loop -- polling a queue of tasks, by design
        await new Promise((resolve) => { setTimeout(resolve, 5); });
    }
    throw new Error(`the worker never posted "${stage}"`);
}

/** The first message to arrive on a port. */
function received(port) {
    return new Promise((resolve) => { port.onmessage = (event) => resolve(event.data); }); // eslint-disable-line no-param-reassign
}

afterEach(() => {
    opened.splice(0).forEach((port) => port.close());
    vi.unstubAllGlobals();
});

describe('the height mirror alone', () => {
    it('is the mirror the page merges from the same bands, in any order', () => {
        const bands = [bakeReliefBand(RES, 0, 11), bakeReliefBand(RES, 11, 22), bakeReliefBand(RES, 22, 32)];
        const whole = mergeReliefBands(bands, RES);
        const parts = [bands[2], bands[0], bands[1]].map((b) => ({ jStart: b.jStart, total: b.total }));
        const mirror = mergeReliefMirror(parts, RES);
        expect(mirror.total).toEqual(whole.total);
        expect({ res: mirror.res, step: mirror.step, origin: mirror.origin })
            .toEqual({ res: whole.res, step: whole.step, origin: whole.origin });
    });

    it('refuses rows that do not cover the plate', () => {
        const band = bakeReliefBand(RES, 0, 16);
        expect(() => mergeReliefMirror([{ jStart: 0, total: band.total }], RES)).toThrow(/16 rows of 32/);
    });
});

describe('a band\'s worker and the workers that owe a job on the whole relief', () => {
    it('sends its height rows down every port it was given, and the page its band whole', async () => {
        const toSun = channel();
        const toForest = channel();
        const arrivals = [received(toSun.port2), received(toForest.port2)];
        const { posted, run } = await workerScope();
        run({
            lane: 'reliefBand',
            reliefRes: RES,
            jStart: 16,
            jEnd: 32,
            mirror: {
                to: [toSun.port1, toForest.port1], from: [], need: 0, after: [],
            },
        });
        const direct = bakeReliefBand(RES, 16, 32);
        const [sun, forest] = await Promise.all(arrivals);
        expect(sun.jStart).toBe(16);
        expect(sun.total).toEqual(direct.total);
        expect(forest.total).toEqual(direct.total);
        // Each a copy of its own: the page's band still has its rows.
        expect(stages(posted)).toEqual(['reliefBand', 'done:reliefBand']);
        expect(posted[0].msg.band.total).toEqual(direct.total);
        expect(posted[0].msg.band.data).toEqual(direct.data);
    });

    it('begins its job when the last band is in, not before, and bakes what the page\'s merge would', async () => {
        const fromOther = channel();
        const { posted, run } = await workerScope();
        run({
            lane: 'reliefBand',
            reliefRes: RES,
            jStart: 0,
            jEnd: 16,
            mirror: {
                to: [], from: [fromOther.port2], need: 2, after: [{ lane: 'sunFields', shadowRes: SHADOW }],
            },
        });
        // Its own band is done; the other half of the relief has not arrived.
        expect(stages(posted)).toEqual(['reliefBand', 'done:reliefBand']);
        await new Promise((resolve) => { setTimeout(resolve, 20); });
        expect(stages(posted)).toEqual(['reliefBand', 'done:reliefBand']);

        const other = bakeReliefBand(RES, 16, 32);
        fromOther.port1.postMessage({ jStart: 16, total: other.total.slice() });
        await until(posted, 'sunFields');
        expect(stages(posted)).toEqual(['reliefBand', 'done:reliefBand', 'sunFields', 'done:sunFields']);

        const merged = mergeReliefBands([bakeReliefBand(RES, 0, 16), other], RES);
        const direct = bakeGroundSunFieldsData(makeReliefSampler(merged), SHADOW);
        const sent = posted.find((p) => p.msg.stage === 'sunFields');
        expect(sent.msg.sunFields.data).toEqual(direct.data);
        // The hollows' mist plate rides on the record (2026-12-11): the plate the page would bake
        // on the same relief, texel for texel, made for that relief's side and the sea's level.
        const { mist } = sent.msg.sunFields;
        expect(mist.data).toEqual(bakeValleyMist(makeReliefSampler(merged), ODYSSEY_SEA_LEVEL).data);
        expect(valleyMistPlateFits(mist, ODYSSEY_SEA_LEVEL, RES)).toBe(true);
        expect(valleyMistPlateFits(mist, ODYSSEY_SEA_LEVEL, RES * 2)).toBe(false);
        expect(sent.transfer).toEqual([sent.msg.sunFields.data.buffer, mist.data.buffer]);
        // The loader's timeline reads these: when the job began and when its message left.
        expect(sent.msg.began).toBeGreaterThan(posted[0].msg.began);
        expect(sent.msg.at).toBeGreaterThanOrEqual(sent.msg.began);
    });

    it('with one band it owes both jobs and runs them at once: the forest, then the sun\'s fields', async () => {
        const options = { spacing: 24, seaLevel: 0 };
        const { posted, run } = await workerScope();
        run({
            lane: 'reliefBand',
            reliefRes: RES,
            jStart: 0,
            jEnd: RES,
            mirror: {
                to: [],
                from: [],
                need: 1,
                after: [{ lane: 'scatter', scatter: options }, { lane: 'sunFields', shadowRes: SHADOW }],
            },
        });
        expect(stages(posted)).toEqual([
            'reliefBand', 'done:reliefBand', 'scatter', 'done:scatter', 'sunFields', 'done:sunFields',
        ]);
        const merged = mergeReliefBands([bakeReliefBand(RES, 0, RES)], RES);
        const direct = scatterZonedForest(makeReliefSampler(merged), options);
        const forest = unpackZonedForest(posted.find((p) => p.msg.stage === 'scatter').msg.zoned);
        expect(forest.stats).toEqual(direct.stats);
        expect(forest.placements).toEqual(direct.placements);
    });

    it('rows that do not make the relief are an error the page hears of, not a job on a broken mirror', async () => {
        const fromOther = channel();
        const { posted, run } = await workerScope();
        run({
            lane: 'reliefBand',
            reliefRes: RES,
            jStart: 0,
            jEnd: 16,
            mirror: {
                to: [], from: [fromOther.port2], need: 2, after: [{ lane: 'sunFields', shadowRes: SHADOW }],
            },
        });
        fromOther.port1.postMessage({ jStart: 16, total: new Float32Array(RES * 4) });
        await until(posted, 'error');
        expect(posted.at(-1).msg).toMatchObject({ stage: 'error', lane: 'mirror' });
        expect(stages(posted)).not.toContain('sunFields');
    });

    it('a band with nothing asked of it gathers nothing and posts nothing more', async () => {
        const { posted, run } = await workerScope();
        run({
            lane: 'reliefBand', reliefRes: RES, jStart: 0, jEnd: 16,
        });
        expect(stages(posted)).toEqual(['reliefBand', 'done:reliefBand']);
    });
});
