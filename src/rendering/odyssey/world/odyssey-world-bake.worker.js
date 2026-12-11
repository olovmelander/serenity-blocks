/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * One World boot-bake Worker (plan item 2.1, 2026-08-21). Runs the five texture bakes and the
 * forest's scatter — all deterministic typed-array work — off the main thread and posts each
 * stage as it lands (relief first: every terrain consumer hangs off its height mirror) with the
 * buffers in the transfer list. Imports 'three' CORE only (DataUtils), never
 * 'three/webgpu'. The main-thread twin is odyssey-world-bake-loader.js's synchronous fallback,
 * which runs the very same functions, so both paths are one code path (golden suite).
 *
 * ONE worker instance runs ONE lane (item 2.4, 2026-08-21): with the startup's CPU steps no
 * longer costing ~1 s of yield latency, a single serial worker (~1.8 s) became the critical path
 * and the world step waited on it. The loader now starts three lanes in parallel —
 * `terrain` (relief → sunFields, the only real dependency), `plates` (atlas, detail, macro) and
 * `scatter` — so the wall time is the longest lane, not the sum. The sculpt plate, the longest
 * bake of all, can be asked for apart (`sculpt`, with `plates` told `sculpt: false`): see the
 * loader.
 *
 * Protocol: main → { lane, reliefRes, shadowRes, scatter, sculpt }.
 *           worker → { stage: 'relief'|'reliefBand'|'sunFields'|'atlas'|'detail'|'macro'|'summit'|
 *                             'scatter', … , ms }
 *                    then { stage: 'done', lane, ms }.
 *           errors → { stage: 'error', lane, message }.
 */

import {
    bakeReliefData, bakeReliefBand, bakeGroundSunFieldsData, bakeGroundAtlasData, bakeDetailNormalData,
    bakeMacroData, bakeSculptPlateData, bakeSeaLaceData, makeReliefSampler,
} from './odyssey-world-bake-data.js';
import { scatterZonedForest } from './odyssey-forest-scatter.js';
import { bakeForestShadeData } from './odyssey-forest-shade.js';
import { packZonedForest, packedForestBuffers } from './odyssey-forest-wire.js';

const now = () => performance.now();

/** Time one bake and post its stage message with the buffers transferred. */
function post(stage, payload, transfer, ms) {
    self.postMessage({ stage, ...payload, ms: +ms.toFixed(1) }, transfer);
}

self.onmessage = (event) => {
    const {
        lane = 'all', reliefRes, shadowRes,
        jStart = 0, jEnd = 0, relief: reliefIn = null, scatter: scatterOptions = null, sculpt = true,
    } = event.data || {};
    const t0 = now();
    /** The sculpt plate, with the drawn waters' plates that ride on its record. */
    const postSculpt = (from) => {
        const summit = bakeSculptPlateData();
        const transfer = [summit.data.buffer, summit.tarn.data.buffer, summit.lake.data.buffer];
        post('summit', { summit }, transfer, now() - from);
    };
    try {
        if (lane === 'reliefBand') {
            // One horizontal band of the relief bake (the plate splits per texel).
            const band = bakeReliefBand(reliefRes, jStart, jEnd);
            post('reliefBand', { band }, [band.data.buffer, band.total.buffer], now() - t0);
        }
        if (lane === 'scatter') {
            // The forest scatter is pure arithmetic over the height mirror + the rail
            // (odyssey-forest-scatter.js imports no three), so it runs here while the main
            // thread builds clipmaps and material graphs; the geometry and InstancedMeshes it
            // feeds still happen there.
            const sampler = makeReliefSampler(reliefIn);
            const zoned = scatterZonedForest(sampler, scatterOptions);
            // ...and the forest's shade on the ground, from the same placements (Act II pass,
            // step 3): ~60 ms, off the critical path, since the world is assembled after the nodes.
            zoned.shade = bakeForestShadeData(zoned.placements, sampler);
            // The placements travel as columns (odyssey-forest-wire.js, 2026-12-11): as objects the
            // page's thread spent about 30 ms taking this message in and 84 ms writing the kept
            // copy from it. The loader unpacks them, and keeps the packed form for the copy it
            // writes. A forest that cannot be packed exactly goes as it always did.
            const wire = packZonedForest(zoned);
            const transfer = wire
                ? packedForestBuffers(wire)
                : [zoned.shade.data.buffer, zoned.floor.data.buffer];
            post('scatter', { zoned: wire ?? zoned }, transfer, now() - t0);
        }
        if (lane === 'sunFields') {
            // The sun march needs the WHOLE plate (and normalises over it), so it stays one job;
            // the main thread hands it the merged height mirror.
            const sunFields = bakeGroundSunFieldsData(makeReliefSampler(reliefIn), shadowRes);
            post('sunFields', { sunFields }, [sunFields.data.buffer], now() - t0);
        }
        if (lane === 'terrain' || lane === 'all') {
            const relief = bakeReliefData(reliefRes);
            const t1 = now();
            // `total` is needed again below (sun fields), so post a copy and keep ours.
            post('relief', {
                relief: {
                    data: relief.data,
                    total: relief.total.slice(),
                    res: relief.res,
                    step: relief.step,
                    origin: relief.origin,
                },
            }, [relief.data.buffer], t1 - t0);
            const sunFields = bakeGroundSunFieldsData(makeReliefSampler(relief), shadowRes);
            post('sunFields', { sunFields }, [sunFields.data.buffer], now() - t1);
        }
        if (lane === 'plates' || lane === 'all') {
            const t1 = now();
            const atlas = bakeGroundAtlasData();
            const t2 = now();
            post('atlas', { atlas }, [atlas.data.buffer, ...atlas.fields.map((f) => f.buffer)], t2 - t1);
            const detail = bakeDetailNormalData();
            // (The sea's lace rides on the detail record, 2026-11-21.)
            detail.lace = bakeSeaLaceData();
            const t3 = now();
            post('detail', { detail }, [detail.data.buffer, detail.lace.data.buffer], t3 - t2);
            const macro = bakeMacroData();
            const t4 = now();
            post('macro', { macro }, [macro.data.buffer], t4 - t3);
            if (sculpt) postSculpt(t4);
        }
        if (lane === 'sculpt') postSculpt(t0);
        self.postMessage({ stage: 'done', lane, ms: +(now() - t0).toFixed(1) });
    } catch (error) {
        self.postMessage({ stage: 'error', lane, message: String(error?.message || error) });
    }
};
