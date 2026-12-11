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
 * THE WHOLE RELIEF IS HANDED FROM WORKER TO WORKER (2026-12-11). The sun's fields and the forest
 * need every band's height rows. Those went to the page, which merged them and posted the two
 * jobs; but the page is making the renderer and chapter 1 just then, and the bands' messages
 * waited for it (75-112 ms in five first launches of six with three bands; the loader has the
 * measurements). A band's job can now name
 * ports (`mirror.to`) its height rows go to, and a worker that owes jobs on the whole relief is
 * given the other ends (`mirror.from`), how many bands there are (`mirror.need`) and the jobs
 * themselves (`mirror.after`): it runs them the moment the last band is in, and the page is no
 * longer in between. The page still gets every band, for its own mirror and the texture.
 *
 * THE NOISE FIELDS (`noise`, 2026-12-11): the two seeded fields the page baked itself at every
 * launch (odyssey-world-bake-noise.js). They need nothing of the relief; the loader queues them
 * behind the sun's fields, on the worker that is done soonest on every size of machine.
 *
 * THE REEF (`reef`, 2026-12-11): the island's underwater flank, planted and turned into its
 * meshes' arrays (odyssey-world-bake-reef.js), which the page did itself at every launch. It
 * reads the bed's heights, so it is a job on the whole relief; the loader queues it last on the
 * worker that has the sun's fields and the noise fields.
 *
 * THE DRAWN WATERS' SHEETS (2026-12-11): the tarn's and the north lake's flat sheets, cut to
 * their shores (odyssey-tarn-surface.js), which the page did itself at every launch. They ride
 * on the macro plate's record (`macro.sheets`), as the sea's lace rides on the detail plate's.
 *
 * THE HOLLOWS' MIST PLATE (2026-12-11, odyssey-valley-mist.js): 65,000 heights off the relief's
 * mirror, blurred wide, which the page did itself at every launch. It rides on the sun's fields'
 * record (`sunFields.mist`): that job has the same heights.
 *
 * Protocol: main → { lane, reliefRes, shadowRes, scatter, sculpt, mirror, reef }.
 *           worker → { stage: 'relief'|'reliefBand'|'sunFields'|'atlas'|'detail'|'macro'|'summit'|
 *                             'scatter'|'noise'|'reef', … , ms, began, at }
 *                    then { stage: 'done', lane, ms }, once a job (the band's, and each job that
 *                    followed it on the whole relief).
 *           errors → { stage: 'error', lane, message }.
 */

import {
    bakeReliefData, bakeReliefBand, bakeGroundSunFieldsData, bakeGroundAtlasData, bakeDetailNormalData,
    bakeMacroData, bakeSculptPlateData, bakeSeaLaceData, makeReliefSampler, mergeReliefMirror,
} from './odyssey-world-bake-data.js';
import { scatterZonedForest } from './odyssey-forest-scatter.js';
import { bakeForestShadeData } from './odyssey-forest-shade.js';
import { packZonedForest, packedForestBuffers } from './odyssey-forest-wire.js';
import { bakeNoiseFieldsData } from './odyssey-world-bake-noise.js';
import { bakeReefData, reefDataBuffers } from './odyssey-world-bake-reef.js';
import { bakeDrawnWaterSheets, drawnWaterSheetBuffers } from './odyssey-tarn-surface.js';
import { bakeValleyMistPlate } from './odyssey-valley-mist.js';
import { ODYSSEY_SEA_LEVEL } from './odyssey-world-height.js';

const now = () => performance.now();
/** A clock the page shares: when a job began and when each message left (the loader's timeline). */
const wall = () => performance.timeOrigin + performance.now();
let jobBegan = 0;

/** Time one bake and post its stage message with the buffers transferred. */
function post(stage, payload, transfer, ms) {
    self.postMessage({
        stage, ...payload, ms: +ms.toFixed(1), began: jobBegan, at: wall(),
    }, transfer);
}

/**
 * The sun's fields on a whole relief, with the hollows' mist plate riding on their record
 * (2026-12-11, odyssey-valley-mist.js): the page baked the plate itself at every launch, and
 * this job has the very heights it reads.
 */
function bakeSunFieldsWithMist(relief, shadowRes) {
    const sampler = makeReliefSampler(relief);
    const sunFields = bakeGroundSunFieldsData(sampler, shadowRes);
    sunFields.mist = bakeValleyMistPlate(sampler, ODYSSEY_SEA_LEVEL, relief.res);
    return sunFields;
}

/**
 * The whole relief, being gathered for the jobs this worker owes on it: its own band's height
 * rows and the others', as their workers send them.
 * @type {?{reliefRes: number, need: number, parts: Array<{jStart: number, total: Float32Array}>, after: object[]}}
 */
let whole = null;

/** One job: a lane, its stage messages, then its `done`. */
function runJob(job) {
    jobBegan = wall();
    const {
        lane = 'all', reliefRes, shadowRes,
        jStart = 0, jEnd = 0, relief: reliefIn = null, scatter: scatterOptions = null, sculpt = true,
        mirror = null, reef: reefRequest = null,
    } = job || {};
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
            // Its height rows, to every worker that owes a job on the whole relief, and to this
            // one's own gathering: before the page's copy leaves, which empties `total` here.
            for (const port of mirror?.to ?? []) {
                const total = band.total.slice();
                port.postMessage({ jStart, total }, [total.buffer]);
            }
            if (whole) whole.parts.push({ jStart, total: band.total.slice() });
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
            // The sun march needs the WHOLE plate (and normalises over it), so it stays one job
            // on the merged height mirror.
            const sunFields = bakeSunFieldsWithMist(reliefIn, shadowRes);
            post('sunFields', { sunFields }, [sunFields.data.buffer, sunFields.mist.data.buffer], now() - t0);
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
            const sunFields = bakeSunFieldsWithMist(relief, shadowRes);
            post('sunFields', { sunFields }, [sunFields.data.buffer, sunFields.mist.data.buffer], now() - t1);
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
            // (The drawn waters' sheets ride on the macro record, 2026-12-11: this lane is done
            // long before the forest's, so they cost a first launch nothing.)
            macro.sheets = bakeDrawnWaterSheets();
            const t4 = now();
            post('macro', { macro }, [macro.data.buffer, ...drawnWaterSheetBuffers(macro.sheets)], t4 - t3);
            if (sculpt) postSculpt(t4);
        }
        if (lane === 'sculpt') postSculpt(t0);
        if (lane === 'noise' || lane === 'all') {
            const t1 = now();
            const noise = bakeNoiseFieldsData();
            post('noise', { noise }, [noise.corridor.data.buffer, noise.weather.data.buffer], now() - t1);
        }
        if (lane === 'reef') {
            // Pure arithmetic over the height mirror and the rail, like the forest's scatter.
            const reef = bakeReefData(reefRequest, makeReliefSampler(reliefIn));
            post('reef', { reef }, reefDataBuffers(reef), now() - t0);
        }
        self.postMessage({ stage: 'done', lane, ms: +(now() - t0).toFixed(1) });
    } catch (error) {
        self.postMessage({ stage: 'error', lane, message: String(error?.message || error) });
    }
}

/** Every band is in: the jobs this worker owes on the whole relief, in their order. */
function runWhenWhole() {
    if (!whole || whole.parts.length < whole.need) return;
    const { parts, reliefRes, after } = whole;
    whole = null;
    let relief = null;
    try {
        relief = mergeReliefMirror(parts, reliefRes);
    } catch (error) {
        self.postMessage({ stage: 'error', lane: 'mirror', message: String(error?.message || error) });
        return;
    }
    // (The jobs read the mirror and keep nothing of it: one merged copy serves them all.)
    for (const job of after) runJob({ ...job, relief });
}

/** Another band's height rows, from its worker. */
function takeRows(sent) {
    if (!whole) return;
    whole.parts.push(sent.data);
    runWhenWhole();
}

self.onmessage = (event) => {
    const job = event.data || {};
    const mirror = job.lane === 'reliefBand' ? job.mirror : null;
    if (mirror?.need) {
        whole = {
            reliefRes: job.reliefRes, need: mirror.need, parts: [], after: mirror.after ?? [],
        };
        for (const port of mirror.from ?? []) port.onmessage = takeRows;
    }
    runJob(job);
    // (The only band there is, or the last to be done: nothing more will arrive.)
    runWhenWhole();
};
