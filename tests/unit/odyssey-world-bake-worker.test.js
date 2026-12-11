// The boot bake's worker, lane by lane (perf audit 2026-12, step 6). The bytes are pinned by the
// golden suite through the synchronous twin; here the bakes are stand-ins, and what is pinned is
// which lane sends what: on a first launch the four plates in one worker were the last lane to
// land, so the sculpt plate can be asked for apart, and then no plate may be baked twice or left
// out.

import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

const baked = [];
const plate = (name) => () => { baked.push(name); return { data: new Uint16Array(4) }; };

vi.mock('../../src/rendering/odyssey/world/odyssey-world-bake-data.js', () => ({
    bakeReliefData: (res) => {
        baked.push('relief'); return {
            data: new Uint16Array(4), total: new Float32Array(4), res, step: 1, origin: 0,
        };
    },
    bakeReliefBand: (res, jStart, jEnd) => {
        baked.push('band'); return {
            jStart, jEnd, data: new Uint16Array(4), total: new Float32Array(4),
        };
    },
    bakeGroundSunFieldsData: () => { baked.push('sunFields'); return { data: new Uint16Array(4) }; },
    bakeGroundAtlasData: () => {
        baked.push('atlas');
        return { data: new Uint16Array(4), fields: [new Float32Array(2)] };
    },
    bakeDetailNormalData: plate('detail'),
    bakeSeaLaceData: plate('lace'),
    bakeMacroData: plate('macro'),
    bakeSculptPlateData: () => {
        baked.push('sculpt');
        return { data: new Uint16Array(4), tarn: { data: new Uint16Array(4) }, lake: { data: new Uint16Array(4) } };
    },
    makeReliefSampler: () => ({}),
    mergeReliefMirror: (parts, res) => {
        baked.push('mirror'); return {
            total: new Float32Array(4), res, step: 1, origin: 0,
        };
    },
}));

vi.mock('../../src/rendering/odyssey/world/odyssey-world-bake-noise.js', () => ({
    bakeNoiseFieldsData: () => {
        baked.push('noise');
        return { corridor: { data: new Uint8Array(4), size: 2 }, weather: { data: new Float32Array(16), size: 2 } };
    },
}));

vi.mock('../../src/rendering/odyssey/world/odyssey-world-bake-reef.js', () => ({
    bakeReefData: (request, heightAt) => {
        baked.push('reef');
        return {
            inputs: { ...request, water: new Float64Array(3) }, plan: null, rock: null, kelp: null, heightAt,
        };
    },
    reefDataBuffers: (reef) => [reef.inputs.water.buffer],
}));

vi.mock('../../src/rendering/odyssey/world/odyssey-tarn-surface.js', () => {
    const sheet = () => ({ positions: new Float32Array(9), indices: new Uint32Array(3) });
    return {
        bakeDrawnWaterSheets: () => {
            baked.push('sheets');
            return { inputs: { tarn: [1], lake: [2] }, tarn: sheet(), lake: sheet() };
        },
        drawnWaterSheetBuffers: (sheets) => [
            sheets.tarn.positions.buffer, sheets.tarn.indices.buffer, sheets.lake.positions.buffer, sheets.lake.indices.buffer,
        ],
    };
});

vi.mock('../../src/rendering/odyssey/world/odyssey-valley-mist.js', () => ({
    bakeValleyMistPlate: (heightAt, seaLevel, reliefRes) => {
        baked.push('mist');
        return {
            data: new Float32Array(16), res: 2, extent: 9000, inputs: [reliefRes, seaLevel],
        };
    },
}));

/** Run one job in a fresh worker scope; the messages it posted, with their transfer lists. */
async function runJob(job) {
    const posted = [];
    const scope = { onmessage: null, postMessage: (msg, transfer) => posted.push({ msg, transfer }) };
    vi.stubGlobal('self', scope);
    vi.resetModules();
    await import('../../src/rendering/odyssey/world/odyssey-world-bake.worker.js');
    scope.onmessage({ data: job });
    return posted;
}
const stages = (posted) => posted.map((p) => p.msg.stage);

describe('the boot bake worker\'s lanes', () => {
    beforeEach(() => { baked.length = 0; });
    afterEach(() => { vi.unstubAllGlobals(); });

    it('the plates lane bakes all four plates when it is the only one', async () => {
        const posted = await runJob({ lane: 'plates' });
        expect(stages(posted)).toEqual(['atlas', 'detail', 'macro', 'summit', 'done']);
        expect(baked).toEqual(['atlas', 'detail', 'lace', 'macro', 'sheets', 'sculpt']);
        // The drawn waters' sheets ride on the macro record (2026-12-11), and their four buffers
        // are handed over with the plate's own.
        const macro = posted.find((p) => p.msg.stage === 'macro');
        const { sheets } = macro.msg.macro;
        expect(sheets.inputs).toEqual({ tarn: [1], lake: [2] });
        expect(macro.transfer).toEqual([
            macro.msg.macro.data.buffer,
            sheets.tarn.positions.buffer, sheets.tarn.indices.buffer, sheets.lake.positions.buffer, sheets.lake.indices.buffer,
        ]);
        // The sculpt plate hands over its own buffer and the two waters' riding on it.
        const summit = posted.find((p) => p.msg.stage === 'summit');
        expect(summit.transfer).toEqual([
            summit.msg.summit.data.buffer, summit.msg.summit.tarn.data.buffer, summit.msg.summit.lake.data.buffer,
        ]);
        expect(posted.at(-1).msg).toMatchObject({ stage: 'done', lane: 'plates' });
    });

    it('told the sculpt plate bakes apart, the plates lane leaves it out and its own lane bakes it', async () => {
        const plates = await runJob({ lane: 'plates', sculpt: false });
        expect(stages(plates)).toEqual(['atlas', 'detail', 'macro', 'done']);
        expect(baked).toEqual(['atlas', 'detail', 'lace', 'macro', 'sheets']);

        baked.length = 0;
        const sculpt = await runJob({ lane: 'sculpt' });
        expect(stages(sculpt)).toEqual(['summit', 'done']);
        expect(baked).toEqual(['sculpt']);
        const summit = sculpt[0];
        expect(summit.msg.summit.tarn.data).toBeInstanceOf(Uint16Array);
        expect(summit.transfer).toHaveLength(3);
        expect(Number.isFinite(summit.msg.ms)).toBe(true);
        expect(sculpt.at(-1).msg).toMatchObject({ stage: 'done', lane: 'sculpt' });
    });

    // The hollows' mist plate (2026-12-11) rides on the sun's fields' record, wherever those are
    // baked: the job on the whole relief, and the one lane that bakes relief and fields together.
    it('the sun\'s fields carry the mist plate, made on the relief they were', async () => {
        const relief = {
            total: new Float32Array(4), res: 48, step: 1, origin: 0,
        };
        const posted = await runJob({ lane: 'sunFields', shadowRes: 8, relief });
        expect(stages(posted)).toEqual(['sunFields', 'done']);
        expect(baked).toEqual(['sunFields', 'mist']);
        const sent = posted[0];
        expect(sent.msg.sunFields.mist.inputs[0]).toBe(48);
        expect(sent.transfer).toEqual([sent.msg.sunFields.data.buffer, sent.msg.sunFields.mist.data.buffer]);

        baked.length = 0;
        const terrain = await runJob({ lane: 'terrain', reliefRes: 32, shadowRes: 8 });
        expect(stages(terrain)).toEqual(['relief', 'sunFields', 'done']);
        expect(baked).toEqual(['relief', 'sunFields', 'mist']);
        const fields = terrain[1];
        expect(fields.msg.sunFields.mist.inputs[0]).toBe(32);
        expect(fields.transfer).toEqual([fields.msg.sunFields.data.buffer, fields.msg.sunFields.mist.data.buffer]);
    });

    // The two noise fields the page baked itself at every launch (2026-12-11): a job of their
    // own, which the loader queues behind the sun's fields. No other lane bakes them (the lists
    // above), so they are baked once.
    it('the noise lane bakes the two fields and hands both buffers over', async () => {
        const posted = await runJob({ lane: 'noise' });
        expect(stages(posted)).toEqual(['noise', 'done']);
        expect(baked).toEqual(['noise']);
        const [{ msg, transfer }] = posted;
        expect(transfer).toEqual([msg.noise.corridor.data.buffer, msg.noise.weather.data.buffer]);
        expect(Number.isFinite(msg.ms)).toBe(true);
        expect(posted.at(-1).msg).toMatchObject({ stage: 'done', lane: 'noise' });
    });

    // The sea's reef, which the page planted itself at every launch (2026-12-11): a job on the
    // whole relief, which the loader queues last on the host. No other lane plants it.
    it('the reef lane plants the reef on the relief it is handed, and hands its buffers over', async () => {
        const reef = {
            rail: [], seaLevel: 0, quality: 'high', toLight: [0, 1, 0],
        };
        const posted = await runJob({
            lane: 'reef',
            reef,
            relief: {
                total: new Float32Array(4), res: 2, step: 1, origin: 0,
            },
        });
        expect(stages(posted)).toEqual(['reef', 'done']);
        expect(baked).toEqual(['reef']);
        const [{ msg, transfer }] = posted;
        expect(msg.reef.inputs).toMatchObject({ quality: 'high', seaLevel: 0, toLight: [0, 1, 0] });
        // (On the relief's sampler, as the forest's scatter is.)
        expect(msg.reef.heightAt).toEqual({});
        expect(transfer).toEqual([msg.reef.inputs.water.buffer]);
        expect(Number.isFinite(msg.ms)).toBe(true);
        expect(posted.at(-1).msg).toMatchObject({ stage: 'done', lane: 'reef' });
    });

    it('a band lane bakes its band and nothing else', async () => {
        const posted = await runJob({
            lane: 'reliefBand', reliefRes: 8, jStart: 2, jEnd: 4,
        });
        expect(stages(posted)).toEqual(['reliefBand', 'done']);
        expect(baked).toEqual(['band']);
    });

    it('a lane that throws says so, and sends no stage it did not bake', async () => {
        // The forest's scatter (the real one) cannot read options that are not there.
        const posted = await runJob({ lane: 'scatter', relief: null, scatter: null });
        expect(stages(posted)).toEqual(['error']);
        expect(posted[0].msg).toMatchObject({ stage: 'error', lane: 'scatter' });
        expect(typeof posted[0].msg.message).toBe('string');
    });
});
