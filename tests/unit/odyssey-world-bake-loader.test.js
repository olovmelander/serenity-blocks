/**
 * Item 2.1 (2026-08-21): the One World boot bakes run in a Worker started before the renderer;
 * the world is assembled afterwards from the landed arrays. These tests pin the contract the
 * board relies on: the loader's synchronous twin is byte-identical to the direct bakes, its
 * stages resolve lazily (the caller's prologue is not charged), `createOdysseyWorld` consumes
 * `prebaked` data without re-baking and produces the same texels, and a mismatched resolution or
 * spec slice is ignored rather than trusted.
 */

import { createHash } from 'node:crypto';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    awaitWorldBake, bakeWorldSync, defaultBandCount, forgetWorldBake, startWorldBake,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-loader.js';
import {
    bakeReliefData, bakeMacroData, makeReliefSampler,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-data.js';
import { scatterZonedForest } from '../../src/rendering/odyssey/world/odyssey-forest-scatter.js';
import { bakeDrawnWaterSheets } from '../../src/rendering/odyssey/world/odyssey-tarn-surface.js';
import { bakeValleyMistPlate } from '../../src/rendering/odyssey/world/odyssey-valley-mist.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import { ODYSSEY_WORLD_QUALITY, createOdysseyWorld } from '../../src/rendering/odyssey/world/odyssey-world-renderer.js';

const sha = (typed) => createHash('sha256')
    .update(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength))
    .digest('hex')
    .slice(0, 32);

const RAIL = Array.from({ length: 48 }, (_, i) => ({ x: -2200 + (i * 90), y: 40 + (i % 7), z: 600 - (i * 30) }));

// The loader keeps the session's bake (odyssey-world-bake-cache.test.js pins that); every test
// here asks for a bake of its own.
beforeEach(() => { forgetWorldBake(); });

describe('world bake loader — synchronous twin', () => {
    it('is byte-identical to the direct bakes and carries per-stage timings', () => {
        const out = bakeWorldSync({ reliefRes: 64, shadowRes: 32 });
        expect(sha(out.relief.data)).toBe(sha(bakeReliefData(64).data));
        expect(sha(out.textures.macro.data)).toBe(sha(bakeMacroData().data));
        expect(Object.keys(out.ms)).toEqual(['relief', 'sunFields', 'atlas', 'detail', 'macro', 'noise', 'scatter', 'reef', 'total']);
        // (No reef was asked for: the sea's scenery plants its own.)
        expect(out.textures.reef).toBeNull();
    });

    it('startWorldBake without a Worker resolves its stages lazily, on the first await', async () => {
        expect(typeof Worker).toBe('undefined'); // vitest node environment
        const handle = startWorldBake({
            reliefRes: 48, shadowRes: 24, forceSync: true,
        });
        expect(handle.viaWorker).toBe(false);
        const relief = await handle.relief;
        expect(relief.res).toBe(48);
        const all = await awaitWorldBake(handle);
        expect(all.viaWorker).toBe(false);
        expect(all.textures.sunFields.res).toBe(24);
        expect(sha(all.relief.data)).toBe(sha(relief.data)); // one bake, shared by every stage
        expect(makeReliefSampler(all.relief)(0, 0)).toBeTypeOf('number');
    });
});

describe('forest scatter lane', () => {
    it('runs the same scatter the world would have run itself (options passed through verbatim)', () => {
        const scatterOptions = {
            spacing: 24, seaLevel: 0, rail: RAIL, visibilityCull: true, forceLod: null, lodDistance: { hero: 200, mid: 520 },
        };
        const out = bakeWorldSync({
            reliefRes: 96, shadowRes: 32, scatter: scatterOptions,
        });
        const direct = scatterZonedForest(makeReliefSampler(out.relief), scatterOptions);
        expect(out.scatter.stats).toEqual(direct.stats);
        expect(out.scatter.placements.length).toBe(direct.placements.length);
        expect([...out.scatter.buckets.keys()].sort()).toEqual([...direct.buckets.keys()].sort());
        expect(out.ms.scatter).toBeGreaterThanOrEqual(0);
    });

    it('is skipped (null) when the world does not build a forest', () => {
        const out = bakeWorldSync({ reliefRes: 64, shadowRes: 24 });
        expect(out.scatter).toBeNull();
    });
});

describe('createOdysseyWorld({ prebaked })', () => {
    const q = ODYSSEY_WORLD_QUALITY.low;

    it('uses the landed arrays, bakes nothing it was given, and produces the same texels', () => {
        const baked = bakeWorldSync({
            reliefRes: q.reliefRes, shadowRes: q.shadowRes,
        });
        const opts = {
            quality: 'low', forest: false, water: true, clouds: false, railSamples: RAIL,
        };
        const direct = createOdysseyWorld(opts);
        const fromBake = createOdysseyWorld({
            ...opts,
            prebaked: {
                relief: baked.relief, textures: baked.textures, ms: baked.ms, viaWorker: true,
            },
        });
        // (The synchronous bake cuts no water sheets and makes no mist plate: the world's own.)
        expect(fromBake.stats.prebaked).toEqual({
            relief: true, textures: true, scatter: false, reef: false, sheets: false, mist: false, viaWorker: true, workerMs: baked.ms,
        });
        expect(direct.stats.prebaked).toBeNull();
        // The wrap is a few ms; a re-bake would be hundreds (the 'relief' span covers all five).
        expect(fromBake.stats.bakeMs.relief).toBeLessThan(direct.stats.bakeMs.relief / 4);
        // Same bytes uploaded either way, for every one of the five plates.
        for (const key of ['height', 'sunVis', 'atlas', 'detail', 'macro']) {
            expect(sha(fromBake.bakeTextures[key].image.data), key).toBe(sha(direct.bakeTextures[key].image.data));
        }
        expect(fromBake.heightAt(120, -80)).toBe(direct.heightAt(120, -80));
        direct.dispose();
        fromBake.dispose();
    }, 30_000); // two whole world bakes: 2.7-5.2 s on CI's runners, past the 5 s default (it checks bytes, not speed)

    it('ignores prebaked data baked for another resolution', () => {
        const baked = bakeWorldSync({ reliefRes: 64, shadowRes: 32 });
        const world = createOdysseyWorld({
            quality: 'low',
            forest: false,
            clouds: false,
            railSamples: RAIL,
            prebaked: { relief: baked.relief, textures: baked.textures },
        });
        expect(world.stats.prebaked.relief).toBe(false); // 64 ≠ low's reliefRes
        expect(world.stats.prebaked.textures).toBe(true); // atlas/detail/macro are resolution-free; sunFields checked by res
        world.dispose();
    });

    // The drawn waters' sheets (2026-12-11): the worker's ride on the macro record, and the world
    // wraps those very arrays when they were cut for its own grids; sheets cut for anything else,
    // or none (the synchronous bake's), and it cuts its own. The triangles are the same.
    it('wraps the bake\'s water sheets, and cuts its own when they are not its own', () => {
        const baked = bakeWorldSync({ reliefRes: q.reliefRes, shadowRes: q.shadowRes });
        expect(baked.textures.macro.sheets).toBeUndefined();
        const opts = {
            quality: 'low', forest: false, water: true, clouds: false, railSamples: RAIL,
        };
        const sheets = bakeDrawnWaterSheets();
        const withSheets = (value) => createOdysseyWorld({
            ...opts,
            prebaked: {
                relief: baked.relief, textures: { ...baked.textures, macro: { ...baked.textures.macro, sheets: value } },
            },
        });
        const waters = (world) => ['odyssey-world-tarn', 'odyssey-world-north-lake']
            .map((name) => world.group.getObjectByName(name).geometry);

        const taken = withSheets(sheets);
        expect(taken.stats.prebaked.sheets).toBe(true);
        const [tarn, lake] = waters(taken);
        expect(tarn.attributes.position.array).toBe(sheets.tarn.positions);
        expect(tarn.index.array).toBe(sheets.tarn.indices);
        expect(lake.attributes.position.array).toBe(sheets.lake.positions);
        expect(lake.index.array).toBe(sheets.lake.indices);

        const misfit = { ...sheets, inputs: { ...sheets.inputs, lake: sheets.inputs.lake.map((v) => v + 1) } };
        for (const world of [withSheets(misfit), withSheets(undefined)]) {
            expect(world.stats.prebaked.sheets).toBe(false);
            const [ownTarn, ownLake] = waters(world);
            expect(ownTarn.attributes.position.array).not.toBe(sheets.tarn.positions);
            expect(ownLake.attributes.position.array).not.toBe(sheets.lake.positions);
            expect(sha(ownTarn.attributes.position.array)).toBe(sha(sheets.tarn.positions));
            expect(sha(ownTarn.index.array)).toBe(sha(sheets.tarn.indices));
            expect(sha(ownLake.attributes.position.array)).toBe(sha(sheets.lake.positions));
            expect(sha(ownLake.index.array)).toBe(sha(sheets.lake.indices));
            world.dispose();
        }
        taken.dispose();
    }, 30_000); // three whole worlds from one bake

    // The hollows' mist plate (2026-12-11): the worker's rides on the sun's fields' record, and
    // the world takes it when it was made on the relief it draws; made on another relief, for
    // other numbers, or beside a relief the world did not take, and the world bakes its own.
    it('takes the bake\'s mist plate only with the relief it was made on', () => {
        const baked = bakeWorldSync({ reliefRes: q.reliefRes, shadowRes: q.shadowRes });
        expect(baked.textures.sunFields.mist).toBeUndefined();
        const opts = {
            quality: 'low', forest: false, clouds: false, railSamples: RAIL,
        };
        const mist = bakeValleyMistPlate(makeReliefSampler(baked.relief), ODYSSEY_SEA_LEVEL, q.reliefRes);
        const withMist = (plate, relief = baked.relief) => createOdysseyWorld({
            ...opts,
            prebaked: { relief, textures: { ...baked.textures, sunFields: { ...baked.textures.sunFields, mist: plate } } },
        });
        const taken = withMist(mist);
        expect(taken.stats.prebaked.mist).toBe(true);
        taken.dispose();
        const otherRelief = { ...mist, inputs: mist.inputs.map((v, i) => (i === 0 ? v * 2 : v)) };
        const small = bakeWorldSync({ reliefRes: 64, shadowRes: 32 }).relief;
        for (const world of [withMist(otherRelief), withMist(undefined), withMist(mist, small)]) {
            expect(world.stats.prebaked.mist).toBe(false);
            world.dispose();
        }
    }, 30_000); // four whole worlds
});

/**
 * Item 2.4's parallel band lanes, driven by a Worker stub that ANSWERS (the tests above run with no
 * Worker at all). One job at a time, in arrival order, each job's stage messages then its `done` —
 * that serialisation is the point: at ?odysseyBakeBands=1 there is no band 1 to take the scatter,
 * so the scatter and the sun march queue on the SAME host worker, and a terminate() landing between
 * them is a world that never assembles. Payloads are the right shapes, not real bakes; the bytes
 * are pinned by the synchronous twin above.
 */
const spawnedWorkers = [];

function bakeWorkerReplies(job) {
    const out = [];
    if (job.lane === 'reliefBand') {
        const rows = job.jEnd - job.jStart;
        out.push({
            stage: 'reliefBand',
            band: {
                jStart: job.jStart,
                jEnd: job.jEnd,
                data: new Uint16Array(rows * job.reliefRes * 4),
                total: new Float32Array(rows * job.reliefRes),
            },
            ms: 1,
        });
    }
    if (job.lane === 'scatter') {
        out.push({ stage: 'scatter', zoned: { placements: [], stats: {} }, ms: 1 });
    }
    if (job.lane === 'sunFields') {
        out.push({ stage: 'sunFields', sunFields: { data: new Uint8Array(4), res: job.shadowRes }, ms: 1 });
    }
    if (job.lane === 'plates') {
        out.push({ stage: 'atlas', atlas: { data: new Uint8Array(4) }, ms: 1 });
        out.push({ stage: 'detail', detail: { data: new Uint8Array(4) }, ms: 1 });
        out.push({ stage: 'macro', macro: { data: new Uint8Array(4) }, ms: 1 });
        // (Told `sculpt: false`, the plates' worker leaves the sculpt plate to its own lane.)
        if (job.sculpt !== false) {
            out.push({ stage: 'summit', summit: { data: new Uint8Array(4), from: 'plates' }, ms: 1 });
        }
    }
    if (job.lane === 'sculpt') {
        out.push({ stage: 'summit', summit: { data: new Uint8Array(4), from: 'sculpt' }, ms: 1 });
    }
    if (job.lane === 'noise') {
        out.push({
            stage: 'noise',
            noise: { corridor: { data: new Uint8Array(4), size: 2 }, weather: { data: new Float32Array(16), size: 2 } },
            ms: 1,
        });
    }
    if (job.lane === 'reef') {
        out.push({
            stage: 'reef',
            reef: {
                inputs: { ...job.reef, water: new Float64Array(0) }, plan: null, rock: null, kelp: null, hadRelief: !!job.relief || 'handed over',
            },
            ms: 1,
        });
    }
    out.push({ stage: 'done', lane: job.lane, ms: 1 });
    return out;
}

class ReplyingBakeWorker {
    constructor() {
        this.onmessage = null;
        this.onerror = null;
        this.jobs = [];
        this.lanesRun = [];
        this.posted = [];
        this.terminated = false;
        spawnedWorkers.push(this);
    }

    postMessage(message, transfer) {
        this.posted.push({ message, transfer });
        this.jobs.push(message);
        queueMicrotask(() => this.runNextJob());
    }

    /**
     * A terminated worker answers nothing — including a job already queued behind the last one.
     * A band's worker that owes jobs on the whole relief (`mirror.after`, 2026-12-11) runs them
     * after its band: the real one waits for the other bands' rows on its ports
     * (odyssey-world-bake-handover.test.js); the stub has no rows to wait for. So the sun's
     * fields land here BEFORE band 1's worker has answered at all, which is the order a page
     * that is slow to take the bands in will see.
     */
    runNextJob() {
        if (this.terminated) return;
        const job = this.jobs.shift();
        if (!job) return;
        for (const each of [job, ...(job.mirror?.after ?? [])]) {
            this.lanesRun.push(each.lane);
            for (const message of bakeWorkerReplies(each)) {
                if (this.terminated) return;
                this.onmessage?.({ data: message });
            }
        }
    }

    terminate() { this.terminated = true; }
}

/**
 * The finished bake, or 'stalled' if any stage is still pending. Every stub reply lands in a
 * microtask, so a bake that is going to finish HAS finished before any timer fires: the race is
 * deterministic, not a wall-clock guess.
 */
function bakeOrStall(handle) {
    return Promise.race([
        awaitWorldBake(handle),
        new Promise((resolve) => { setTimeout(() => resolve('stalled'), 0); }),
    ]);
}

describe('parallel band lanes', () => {
    beforeEach(() => { spawnedWorkers.length = 0; globalThis.Worker = ReplyingBakeWorker; });
    afterEach(() => { delete globalThis.Worker; vi.unstubAllGlobals(); });

    // Each way the whole relief can reach the two jobs on it: handed from worker to worker
    // (2026-12-11), and through the page as before (`handOver: false`, ?odysseyBakeViaPage=1).
    it.each([
        [true], [false],
    ])('?odysseyBakeBands=1 finishes: the host survives the scatter it also ran (handed over: %s)', async (handOver) => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 1, sculptApart: false, handOver, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled'); // retiring the host on 'scatter' terminated it mid sun march
        expect(out.viaWorker).toBe(true); // and it was the worker path, not abort()'s synchronous twin
        expect(out.textures.sunFields.res).toBe(16);
        expect(out.scatter).not.toBeNull();
        // Both follow-up jobs ran on the one band worker, in order — and it is still retired at the end.
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([
            ['reliefBand', 'scatter', 'sunFields', 'noise'], ['plates'],
        ]);
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    it.each([
        [true], [false],
    ])('two bands still hand the scatter to band 1 and the sun march to the host (handed over: %s)', async (handOver) => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 2, sculptApart: false, handOver, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled');
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([
            ['reliefBand', 'sunFields', 'noise'], ['reliefBand', 'scatter'], ['plates'],
        ]);
        expect(out.textures.summit.from).toBe('plates');
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // The four plates in one worker were the last lane to land on a first launch (1.53 s, the
    // sculpt plate 0.9 s of it, the forest in at 1.24 s): the sculpt plate has a worker of its own.
    it('the sculpt plate bakes in a worker of its own, once, and every plate still lands', async () => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 2, sculptApart: true, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled');
        expect(out.viaWorker).toBe(true);
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([
            ['reliefBand', 'sunFields', 'noise'], ['reliefBand', 'scatter'], ['plates'], ['sculpt'],
        ]);
        expect(Object.keys(out.textures).sort()).toEqual(['atlas', 'detail', 'macro', 'noise', 'reef', 'summit', 'sunFields']);
        expect(out.textures.reef).toBeNull(); // not asked for
        // The plates' worker was told to leave it out, so the plate that landed is the sculpt lane's.
        expect(out.textures.summit.from).toBe('sculpt');
        expect(out.ms.summit).toBe(1);
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // The forest's job was the last of the bake to land, and it began 53-130 ms after the last
    // band was done, when the page had the time to merge the bands and post it.
    it('hands the whole relief from worker to worker: one message a worker, its ports and its jobs in it', async () => {
        const forest = { spacing: 24, seaLevel: 0 };
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 3, sculptApart: false, scatter: forest,
        }));
        expect(out).not.toBe('stalled');
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([
            ['reliefBand', 'sunFields', 'noise'], ['reliefBand', 'scatter'], ['reliefBand'], ['plates'],
        ]);
        // The page posted each worker its band and nothing after.
        expect(spawnedWorkers.map((w) => w.posted.length)).toEqual([1, 1, 1, 1]);
        const [host, forestBand, third] = spawnedWorkers.map((w) => w.posted[0]);
        expect(host.message.mirror).toMatchObject({ need: 3, after: [{ lane: 'sunFields', shadowRes: 16 }, { lane: 'noise' }] });
        expect(forestBand.message.mirror).toMatchObject({ need: 3, after: [{ lane: 'scatter', scatter: forest }] });
        expect(third.message.mirror).toMatchObject({ need: 0, after: [] });
        // Each owing worker hears from the two others; each band sends to whoever owes but itself.
        expect([host, forestBand, third].map((p) => [p.message.mirror.to.length, p.message.mirror.from.length]))
            .toEqual([[1, 2], [1, 2], [2, 0]]);
        // ...and every port is handed over with the message (a port that is not cannot be posted).
        for (const p of [host, forestBand, third]) {
            expect(p.transfer).toEqual([...p.message.mirror.to, ...p.message.mirror.from]);
            p.transfer.forEach((port) => expect(port).toBeInstanceOf(MessagePort));
        }
        // The ports are joined as said: what a band sends, each other owing worker receives.
        const heard = [host, forestBand].map((p) => p.message.mirror.from.map((port) => new Promise((resolve) => {
            port.onmessage = (event) => resolve(event.data); // eslint-disable-line no-param-reassign
        })));
        [host, forestBand, third].forEach((p, band) => p.message.mirror.to.forEach((port) => port.postMessage(band)));
        expect((await Promise.all(heard[0])).sort()).toEqual([1, 2]);
        expect((await Promise.all(heard[1])).sort()).toEqual([0, 2]);
        [host, forestBand, third].forEach((p) => p.transfer.forEach((port) => port.close()));
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    it('through the page, as before: the bands carry no ports and the page posts the two jobs', async () => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 3, sculptApart: false, handOver: false, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled');
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([
            ['reliefBand', 'sunFields', 'noise'], ['reliefBand', 'scatter'], ['reliefBand'], ['plates'],
        ]);
        // (The host: its band, then the sun's fields, then the noise fields.)
        expect(spawnedWorkers.map((w) => w.posted.length)).toEqual([3, 2, 1, 1]);
        expect(spawnedWorkers[0].posted.map((p) => p.message.lane)).toEqual(['reliefBand', 'sunFields', 'noise']);
        expect(spawnedWorkers.slice(0, 3).every((w) => w.posted[0].message.mirror === undefined)).toBe(true);
        expect(spawnedWorkers[1].posted[1].message.relief.total).toBeInstanceOf(Float32Array);
    });

    // The two noise fields the page baked itself at every launch (odyssey-world-bake-noise.js)
    // are the host's last job, behind the sun's fields: the host is stopped by them, and a host
    // stopped by the sun's fields (as it was) would leave the bake waiting for them for ever.
    it.each([
        [true, 1], [true, 3], [false, 1], [false, 3],
    ])('the noise fields land from the host, behind the sun\'s fields (handed over: %s, %i bands)', async (handOver, bandCount) => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount, sculptApart: true, handOver, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled');
        expect(out.viaWorker).toBe(true);
        expect(out.textures.noise.corridor.data).toBeInstanceOf(Uint8Array);
        expect(out.textures.noise.weather.data).toBeInstanceOf(Float32Array);
        expect(out.ms.noise).toBe(1);
        const host = spawnedWorkers[0].lanesRun;
        expect(host.slice(-2)).toEqual(['sunFields', 'noise']);
        expect(spawnedWorkers.filter((w) => w.lanesRun.includes('noise'))).toHaveLength(1);
        spawnedWorkers.forEach((w) => w.posted[0].transfer?.forEach((port) => port.close?.()));
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // The sea's reef, which the page planted and meshed itself at every launch
    // (odyssey-world-bake-reef.js), is a job on the whole relief: the host's last, behind the
    // noise fields. The host is stopped by it, and not by the noise fields before it.
    it.each([
        [true, 1], [true, 3], [false, 1], [false, 3],
    ])('the reef lands from the host, its last job (handed over: %s, %i bands)', async (handOver, bandCount) => {
        const reef = {
            rail: RAIL, seaLevel: 0, quality: 'high', toLight: [0, 1, 0],
        };
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount, sculptApart: true, handOver, scatter: { spacing: 24, seaLevel: 0 }, reef,
        }));
        expect(out).not.toBe('stalled');
        expect(out.viaWorker).toBe(true);
        expect(out.textures.reef.inputs).toMatchObject({ quality: 'high', seaLevel: 0, toLight: [0, 1, 0] });
        expect(out.ms.reef).toBe(1);
        const host = spawnedWorkers[0];
        expect(host.lanesRun.slice(-3)).toEqual(['sunFields', 'noise', 'reef']);
        expect(spawnedWorkers.filter((w) => w.lanesRun.includes('reef'))).toHaveLength(1);
        if (handOver) {
            // With its band: the job and what it is made from, in the one message.
            expect(host.posted).toHaveLength(1);
            expect(host.posted[0].message.mirror.after.at(-1)).toEqual({ lane: 'reef', reef });
        } else {
            // Through the page: posted last, with a copy of the height mirror of its own.
            const last = host.posted.at(-1);
            expect(last.message).toMatchObject({ lane: 'reef', reef });
            expect(last.message.relief.total).toBeInstanceOf(Float32Array);
            expect(last.transfer).toEqual([last.message.relief.total.buffer]);
            const mirrors = host.posted.filter((p) => p.message.relief).map((p) => p.message.relief.total.buffer);
            expect(new Set(mirrors).size).toBe(mirrors.length);
        }
        spawnedWorkers.forEach((w) => w.posted[0].transfer?.forEach((port) => port.close?.()));
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    it('with no forest to plant, band 1 owes nothing and the bake still lands', async () => {
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 2, sculptApart: false,
        }));
        expect(out).not.toBe('stalled');
        expect(out.scatter).toBeNull();
        expect(spawnedWorkers.map((w) => w.lanesRun)).toEqual([['reliefBand', 'sunFields', 'noise'], ['reliefBand'], ['plates']]);
        expect(spawnedWorkers[1].posted[0].message.mirror).toMatchObject({ need: 0, after: [] });
        expect(spawnedWorkers[1].posted[0].message.mirror.to).toHaveLength(1);
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // Where it is worth a worker, measured 2026-12-11 with the game confined to some of the
    // machine's processors: from eight up (three relief bands) the four plates in a row were the
    // last to land and the worker more took 0.2 s off a first launch; at four and at six (two
    // bands) the forest's chain is as long as the plates in a row, and it gave nothing.
    it.each([
        [2, false], [4, false], [6, false], [8, true], [32, true],
    ])('when not told, %i processors: the sculpt plate has a worker of its own = %s', async (cores, apart) => {
        vi.stubGlobal('navigator', { hardwareConcurrency: cores });
        const out = await bakeOrStall(startWorldBake({ reliefRes: 32, shadowRes: 16, bandCount: 2 }));
        expect(out).not.toBe('stalled');
        expect(spawnedWorkers.some((w) => w.lanesRun.includes('sculpt'))).toBe(apart);
        expect(out.textures.summit.from).toBe(apart ? 'sculpt' : 'plates');
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // How many bands, measured the same day and the same way once the bands handed over to each
    // other: under twelve processors more bands gave nothing (at eight: three, four and six read
    // the same); from twelve up six took 0.06-0.12 s more off a first launch than three, and
    // eight were no better than six at 16 or at 24.
    it.each([
        [2, 2], [4, 2], [6, 2], [8, 3], [11, 3], [12, 6], [16, 6], [32, 6],
    ])('when not told, %i processors: the relief is baked in %i bands', async (cores, bandCount) => {
        expect(defaultBandCount(cores)).toBe(bandCount);
        vi.stubGlobal('navigator', { hardwareConcurrency: cores });
        const out = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, sculptApart: false, scatter: { spacing: 24, seaLevel: 0 },
        }));
        expect(out).not.toBe('stalled');
        const bandWorkers = spawnedWorkers.filter((w) => w.lanesRun.includes('reliefBand'));
        expect(bandWorkers).toHaveLength(bandCount);
        // Whatever the count: band 0's worker owes the sun's fields, band 1's the forest, and
        // each hears from every other band.
        expect(bandWorkers.map((w) => w.lanesRun.slice(1))).toEqual([
            ['sunFields', 'noise'], ['scatter'], ...Array.from({ length: bandCount - 2 }, () => []),
        ]);
        expect(bandWorkers.map((w) => w.posted[0].message.mirror.from.length)).toEqual([
            bandCount - 1, bandCount - 1, ...Array.from({ length: bandCount - 2 }, () => 0),
        ]);
        bandWorkers.forEach((w) => w.posted[0].transfer.forEach((port) => port.close()));
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    // A bench that confines the game to some of a machine's processors still reads the whole
    // machine's count in the page: the request can say the count the lanes are laid out for.
    it.each([
        [4, 2, false], [8, 3, true], [12, 6, true],
    ])('told to lay the lanes out for %i processors, it does, whatever the machine reports', async (cores, bandCount, apart) => {
        vi.stubGlobal('navigator', { hardwareConcurrency: 32 });
        const out = await bakeOrStall(startWorldBake({ reliefRes: 32, shadowRes: 16, cores }));
        expect(out).not.toBe('stalled');
        const bandWorkers = spawnedWorkers.filter((w) => w.lanesRun.includes('reliefBand'));
        expect(bandWorkers).toHaveLength(bandCount);
        expect(spawnedWorkers.some((w) => w.lanesRun.includes('sculpt'))).toBe(apart);
        bandWorkers.forEach((w) => w.posted[0].transfer.forEach((port) => port.close()));
        expect(spawnedWorkers.every((w) => w.terminated)).toBe(true);
    });

    it('asked for more bands than eight, or fewer than one, it bakes in eight, or in one', async () => {
        const many = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: 20, sculptApart: false,
        }));
        expect(many).not.toBe('stalled');
        expect(spawnedWorkers.filter((w) => w.lanesRun.includes('reliefBand'))).toHaveLength(8);
        spawnedWorkers.forEach((w) => w.posted[0].transfer?.forEach((port) => port.close()));
        spawnedWorkers.length = 0;
        forgetWorldBake();
        const none = await bakeOrStall(startWorldBake({
            reliefRes: 32, shadowRes: 16, bandCount: -3, sculptApart: false,
        }));
        expect(none).not.toBe('stalled');
        expect(spawnedWorkers.filter((w) => w.lanesRun.includes('reliefBand'))).toHaveLength(1);
    });
});
