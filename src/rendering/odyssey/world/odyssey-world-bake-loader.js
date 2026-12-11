/**
 * @fileoverview Starts the One World boot bakes as early as their inputs exist and hands each
 * stage to the board as a promise (plan item 2.1, 2026-08-21).
 *
 * WHY. The world bucket was 1.74 s of the cold Odyssey startup on every cell, 1.08–1.14 s of it
 * the five texture bakes — deterministic, input-free CPU
 * inside ONE long task, the largest frame in every cell (AGGREGATE.md r185p1live). Every input
 * (quality, flags, the 48 rail samples) is known before `renderer.init()` is awaited, and
 * `nodes` needs only the height mirror, so the bakes can run in a Worker while the renderer,
 * chapter 1, the path and the nodes are built, and the world itself (clipmaps, materials, forest)
 * is assembled afterwards from the landed arrays.
 *
 * Contract: {@link startWorldBake} returns `{ relief, textures, scatter, done, viaWorker }`
 * promises. With no Worker (vitest, a CSP that forbids it, a spawn error) the same pure functions
 * run synchronously on the caller's thread at the first await — the exact code path the goldens
 * pin — so the result is byte-identical either way.
 *
 * ONE BAKE A SESSION, AND ONE ACROSS LAUNCHES (perf audit 2026-10-28). The bake depends only on
 * its request and on the code that runs it, yet every Odyssey visit baked it again (~3 s of CPU
 * over four or five workers on the audit's cloud runner, 37-43 MB out). The session's bake is now
 * kept, in flight or landed: a request with the same inputs is handed the same promises, so a
 * re-entry (or OdysseyMode's start at activation, then the board's own request) bakes once.
 * Sharing the landed arrays is safe because nothing consumes them destructively: the world wraps
 * them as textures and attributes, and nothing is transferred once they have landed. A production
 * build also keeps a copy in IndexedDB (odyssey-world-bake-store.js) keyed by this chunk's URL, so
 * the next launch reads it instead of baking; the workers start as soon as the store says it has
 * no copy for this key, or after a short grace if it is slow to say. `cache: false` (the board's
 * `?odysseyNoBakeCache=1`) bakes afresh and keeps nothing, as before.
 */

import {
    bakeReliefData, bakeGroundSunFieldsData, bakeGroundAtlasData, bakeDetailNormalData, bakeMacroData, bakeSculptPlateData,
    makeReliefSampler, mergeReliefBands, reliefBandRanges,
} from './odyssey-world-bake-data.js';
import { scatterZonedForest } from './odyssey-forest-scatter.js';
import { bakeForestShadeData } from './odyssey-forest-shade.js';
import { isPackedZonedForest, unpackZonedForest } from './odyssey-forest-wire.js';
import { ownNoiseFieldsData } from './odyssey-world-bake-noise.js';
import { bakeReefData } from './odyssey-world-bake-reef.js';
import {
    readKeptDataOffThread, readStoredWorldBake, storeWorldBake, worldBakeStoreAvailable,
} from './odyssey-world-bake-store.js';

function deferred() {
    let resolve; let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** The clock the page shares with its workers (the bake's timeline). */
const wallNow = () => (typeof performance !== 'undefined' ? performance.timeOrigin + performance.now() : Date.now());

/** The stages a handle carries. */
const STAGE_KEYS = ['relief', 'textures', 'scatter', 'done'];

/**
 * How long the kept copy may take to say whether it has this bake before the workers start
 * anyway: a store slow to answer never holds the bake up by more than this.
 */
const STORE_GRACE_MS = 250;

/**
 * What a copy kept across launches is keyed by besides the request: in a production build, this
 * chunk's URL. It names the chunk's content hash, and the chunk embeds the hashed name of the
 * worker's bundle (`new URL("odyssey-world-bake.worker-<hash>.js", import.meta.url)`), so it
 * changes whenever any code the bake runs does. Dev servers and tests have no such name and keep
 * no copy.
 */
const STORE_FINGERPRINT = (() => {
    try {
        return import.meta.env.PROD === true ? String(import.meta.url) : null;
    } catch {
        return null; // no Vite (a plain Node import)
    }
})();

/**
 * The copy kept across launches, as the page uses it: the page reads the small record that says
 * whether there is one, and a worker reads the arrays and moves them over (2026-12-11; the store
 * has the why). Where that does not work the page reads them itself.
 */
const KEPT_COPY_STORE = {
    read: (key, request, options) => readStoredWorldBake(key, request, { ...options, readData: readKeptDataOffThread }),
    write: storeWorldBake,
};

/**
 * How many row bands the relief is baked in when the request does not say: two under eight
 * logical processors, three from eight, six from twelve (measured; see where it is read).
 * @param {number} cores `navigator.hardwareConcurrency`
 * @returns {number}
 */
export function defaultBandCount(cores) {
    if (cores >= 12) return 6;
    return cores >= 8 ? 3 : 2;
}

/**
 * The key two requests share one bake under: everything the bakes read, nothing that only
 * changes how they run (the band count, the synchronous lever, the cache lever).
 * @param {{reliefRes: number, shadowRes: number, scatter?: object|null, reef?: object|null}} request
 * @returns {string}
 */
export function worldBakeKey(request) {
    return JSON.stringify({
        reliefRes: request.reliefRes,
        shadowRes: request.shadowRes,
        scatter: request.scatter ?? null,
        reef: request.reef ?? null,
    });
}

/**
 * The session's bake, in flight or landed, and the key it was asked under. One at a time: a
 * request for other inputs replaces it (a change of quality lane), and a bake that fails is
 * forgotten. It outlives the board, as CPU memory only; the board's GPU copies go with the board.
 */
let sessionBake = null;

/** Forget the session's bake: the next request bakes (or reads the kept copy) again. */
export function forgetWorldBake() {
    sessionBake = null;
}

/**
 * Another handle on the same bake. Every stage is the source's own promise, read through it, so
 * a synchronous-twin source still bakes on the first access of a stage from either handle.
 */
function shareWorldBake(source) {
    const view = { reused: true, startedAt: now() };
    for (const key of [...STAGE_KEYS, 'viaWorker']) {
        Object.defineProperty(view, key, { enumerable: true, get: () => source[key] });
    }
    return view;
}

/** Run `task` once the page is idle (bounded), or shortly. */
function whenPageIdle(task) {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => task(), { timeout: 4000 });
    else setTimeout(task, 500);
}

/**
 * Synchronous twin of the worker (same stage order, same functions). Used as the fallback and by
 * tests; the stages resolve immediately.
 */
export function bakeWorldSync({
    reliefRes, shadowRes, scatter = null, reef: reefRequest = null,
}) {
    const t0 = now();
    const relief = bakeReliefData(reliefRes);
    const t1 = now();
    const sunFields = bakeGroundSunFieldsData(makeReliefSampler(relief), shadowRes);
    const t2 = now();
    const atlas = bakeGroundAtlasData();
    const t3 = now();
    const detail = bakeDetailNormalData();
    const t4 = now();
    const macro = bakeMacroData();
    const summit = bakeSculptPlateData();
    const t5 = now();
    // (The page's own fields: what is baked here is not baked again when they are asked for.)
    const noise = ownNoiseFieldsData();
    const t6 = now();
    const zoned = scatter ? scatterZonedForest(makeReliefSampler(relief), scatter) : null;
    if (zoned) zoned.shade = bakeForestShadeData(zoned.placements, makeReliefSampler(relief));
    const t7 = now();
    // (The reef, when it is asked for: the sea's scenery then plants none of its own.)
    const reef = reefRequest ? bakeReefData(reefRequest, makeReliefSampler(relief)) : null;
    const t8 = now();
    return {
        relief,
        textures: {
            sunFields, atlas, detail, macro, summit, noise, reef,
        },
        scatter: zoned,
        ms: {
            relief: +(t1 - t0).toFixed(1),
            sunFields: +(t2 - t1).toFixed(1),
            atlas: +(t3 - t2).toFixed(1),
            detail: +(t4 - t3).toFixed(1),
            macro: +(t5 - t4).toFixed(1),
            noise: +(t6 - t5).toFixed(1),
            scatter: +(t7 - t6).toFixed(1),
            reef: +(t8 - t7).toFixed(1),
            total: +(t8 - t0).toFixed(1),
        },
    };
}

/**
 * Start the bakes, or hand back the session's bake when it was asked for the same inputs (it may
 * still be in flight). Prefer module Workers, after the copy kept across launches if a production
 * build has one; otherwise (or on any worker failure) the synchronous twin runs on the first await
 * of any stage.
 * @param {{reliefRes: number, shadowRes: number, forceSync?: boolean, cache?: boolean, cores?: number, sculptApart?: boolean, handOver?: boolean, reef?: object|null}} request
 *   `reef` asks for the sea's reef with the bake (odyssey-world-bake-reef.js; left out: none,
 *   and the scenery plants its own);
 *   `cache: false` bakes afresh and keeps nothing; `cores` is the processor count the lanes
 *   are laid out for (left out: the machine's own); `sculptApart` gives the sculpt plate a
 *   worker of its own or not (left out: wherever there are eight processors); `handOver: false`
 *   sends the relief's bands through the page before the sun's fields and the forest begin, as
 *   before 2026-12-11 (left out: they go from worker to worker)
 * @param {{store?: {read: Function, write: Function}|null, fingerprint?: string|null, graceMs?: number, whenIdle?: Function}} [env]
 *   seams for tests: the kept copy (null for none), what it is keyed by, how long its answer is
 *   waited for, and when a fresh bake is written to it
 * @returns {{relief: Promise<object>, textures: Promise<object>, done: Promise<object>, viaWorker: boolean, startedAt: number, reused?: boolean}}
 */
export function startWorldBake(request, env = {}) {
    const key = request.cache === false ? null : worldBakeKey(request);
    if (key && sessionBake?.key === key) return shareWorldBake(sessionBake.handle);
    const handle = bakeWorld(request, key, env);
    if (key) sessionBake = { key, handle };
    return handle;
}

function bakeWorld(request, key, env) {
    const relief = deferred();
    const textures = deferred();
    const scatter = deferred();
    const done = deferred();
    const startedAt = now();
    const startedWall = wallNow();
    // [stage, the job began, its message left the worker, the page took it in], ms after the
    // bake's start on the clock the page and its workers share: what waited for whom.
    const timeline = [];
    const handle = {
        relief: relief.promise,
        textures: textures.promise,
        scatter: scatter.promise,
        done: done.promise,
        viaWorker: false,
        startedAt,
    };
    // Promises nobody awaits must not surface as unhandled rejections (the fallback re-runs).
    [relief, textures, scatter, done].forEach((d) => d.promise.catch(() => {}));
    // A bake that failed outright is not kept: the next request bakes again.
    done.promise.catch(() => { if (sessionBake?.handle === handle) sessionBake = null; });

    let settled = false;
    const runSync = () => {
        if (settled) return;
        settled = true;
        try {
            const out = bakeWorldSync(request);
            relief.resolve(out.relief);
            textures.resolve(out.textures);
            scatter.resolve(out.scatter);
            done.resolve({ ms: out.ms, viaWorker: false, source: 'sync' });
        } catch (error) {
            [relief, textures, scatter, done].forEach((d) => d.reject(error));
        }
    };

    // Workers unavailable (vitest, ?odysseyWorldBakeSync=1, a CSP that forbids them): the lanes
    // below are skipped and the synchronous twin runs on the first stage ACCESS. Each lane still
    // falls back on its own construction error (see abort()).
    if (request.forceSync || typeof Worker === 'undefined') {
        // Lazily, on the first ACCESS of any stage (`await handle.relief` reads the property):
        // the caller's synchronous prologue is not charged, and the bake runs exactly where the
        // old synchronous build did. (An overridden `.then` would not work — `await` on a native
        // promise bypasses it.)
        const stages = [
            ['relief', relief], ['textures', textures],
            ['scatter', scatter], ['done', done],
        ];
        for (const [stage, d] of stages) {
            Object.defineProperty(handle, stage, {
                enumerable: true,
                configurable: true,
                get() { runSync(); return d.promise; },
            });
        }
        return handle;
    }
    handle.viaWorker = true;
    // PARALLEL LANES (item 2.4, 2026-08-21). A single serial worker ran ~1.8 s and, once the
    // startup CPU steps stopped costing a second of yield latency, the world step waited on it.
    // The plate splits per texel, so the relief bake runs as N row BANDS at once; the sun march
    // (whole-plate, and normalised over it) follows on the merged mirror; the other three plates
    // and the cloud-field sculpt are independent lanes from the start. Wall time is the longest
    // chain (band + sunFields), not the sum of six bakes.
    const ms = {};
    const plates = {
        sunFields: null, atlas: null, detail: null, macro: null, summit: null, noise: null, reef: null,
    };
    const wantsReef = !!request.reef;
    const workers = new Set();
    // The forest as the worker sent it (odyssey-forest-wire.js), held until the kept copy is
    // written: the copy is that packed form, so writing it clones a few arrays, not the placements.
    // Held only when a copy will be written.
    let packedForest = null;
    let keepsCopy = false;
    let failed = false;
    // The kept copy landed first: every worker is stopped, and none is started after it.
    let closed = false;
    const abort = (why) => {
        if (failed || settled) return;
        failed = true;
        console.warn('[world-bake] worker failed, baking on the main thread:', why);
        workers.forEach((w) => w.terminate());
        workers.clear();
        handle.viaWorker = false;
        runSync();
    };
    const resolveTexturesWhenComplete = () => {
        if (plates.sunFields && plates.atlas && plates.detail && plates.macro && plates.summit && plates.noise
            && (plates.reef || !wantsReef)) {
            textures.resolve({ ...plates });
        }
    };
    const spawn = (message, transfer, onStage, options = {}) => {
        if (failed || closed) return null;
        let worker;
        try {
            worker = new Worker(new URL('./odyssey-world-bake.worker.js', import.meta.url), { type: 'module' });
        } catch (error) {
            abort(error?.message || error);
            return null;
        }
        workers.add(worker);
        if (options.keepAlive) worker.__odysseyKeptAlive = true;
        worker.onmessage = (event) => {
            if (closed) return;
            const msg = event?.data || {};
            if (typeof msg.at === 'number' && msg.stage !== 'done') {
                timeline.push([
                    msg.stage === 'reliefBand' ? `band:${msg.band?.jStart}` : msg.stage,
                    Math.round(msg.began - startedWall), Math.round(msg.at - startedWall),
                    Math.round(wallNow() - startedWall),
                ]);
            }
            if (msg.stage === 'error') { abort(msg.message); return; }
            if (msg.stage === 'done') {
                ms[`lane:${msg.lane}`] = msg.ms;
                // A worker kept warm has a follow-up job coming (the sun march); it is
                // terminated when that lands. Spawning a module Worker costs 0.3-0.5 s on the
                // dev server, which would otherwise sit in the middle of the critical chain.
                if (options.keepAlive && !worker.__odysseyRetired) return;
                worker.terminate();
                workers.delete(worker);
                return;
            }
            onStage(msg);
        };
        worker.onerror = (event) => abort(event?.message || event);
        worker.postMessage(message, transfer);
        return worker;
    };

    let workersStarted = false;
    const startWorkers = () => {
        if (workersStarted || settled) return;
        workersStarted = true;
        ms.spawned = Math.round(now() - startedAt);
        // Lane 1..N — relief bands, merged here, then the sun march on the merged mirror.
        // Band count. More bands shorten the relief half of the only dependency chain (bands -> sun
        // march) but each one is another module Worker to spawn, and spawning is NOT free: measured
        // 2026-08-22 on the dev server, the bake wall was 1,388 ms at 3 bands, 1,412 at 6 and 1,514 at
        // 8 — the split paid for itself and no more. Three it was (two on small machines).
        // SIX FROM TWELVE PROCESSORS UP (2026-12-11). In the built game the knee was the page's,
        // not the workers': with more bands each was done sooner (a band's work 176-227 ms at
        // three, 95-152 at six), and the forest's job still began when the page had the time to
        // post it. Now that the bands hand over to each other (below) the forest begins when the
        // last band is done, and a first launch of the built game, its window focused as a
        // player's is and the game confined to some of the dev machine's processors, read
        // (medians, three bands against six): 12 processors 2.21 s against 2.14 (four bands
        // 2.13), 16 2.01 against 1.94 (eight bands 2.00), all 32 1.93 against 1.87. With fewer
        // processors more bands give nothing: at 8 three read 2.54, two 2.61 and six 2.59; at 6
        // cores two read 2.39 and three 2.45; at 4 cores two and three read the same (2.97,
        // 2.99). ?odysseyBakeBands=N re-measures it anywhere. (The numbers first written here
        // were read with the bench's window unfocused, which this machine runs half a second
        // slower: the audit's record has both readings. The rule came out the same.)
        // `request.cores` (?odysseyBakeCores=N) stands in for the machine's count: a bench that
        // confines the game to some of a machine's processors still reads the whole machine's
        // count here, and the rules below would be another machine's.
        const cores = request.cores ?? ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4);
        const bandCount = Math.max(1, Math.min(request.bandCount ?? defaultBandCount(cores), 8));
        const ranges = reliefBandRanges(request.reliefRes, bandCount);
        const bands = [];
        let hostWorker = null;
        let scatterWorker = null;
        // THE WHOLE RELIEF GOES FROM WORKER TO WORKER (2026-12-11; the worker's header has the
        // protocol). The sun's fields and the forest are jobs on every band's height rows. The
        // page used to merge the bands and then post the two jobs, but it is making the renderer
        // and chapter 1 while the bands land. With the game's window focused the page is busy
        // from about 0.22 to 0.39 s after the bake begins: three bands are done inside that
        // (their messages waited 75-112 ms in five launches of six), six bands mostly just
        // before it (0.14-0.15 s in two launches of six), and the forest's job, the last of the
        // bake to land, began that much late.
        // Band 0's worker owes the sun's fields and band 1's the forest (band 0's both, when
        // there is one band): each is told so with its band, and is sent the other bands' rows by
        // their workers, over ports. The page posts nothing after the bands; it still merges
        // them, for its own mirror and the texture. `handOver: false` (?odysseyBakeViaPage=1)
        // is the way it was.
        const handOver = (request.handOver ?? true) && typeof MessageChannel !== 'undefined';
        const sunJob = { lane: 'sunFields', shadowRes: request.shadowRes };
        const forestJob = request.scatter ? { lane: 'scatter', scatter: request.scatter } : null;
        // THE NOISE FIELDS FOLLOW THE SUN'S FIELDS (2026-12-11; odyssey-world-bake-noise.js): two
        // seeded fields the page baked itself at every launch, 0.1 s of its thread. They need
        // nothing, so any worker could make them; they go to band 0's, behind the sun's fields,
        // because that worker is done long before the bake lands on every size of machine (the
        // sun's fields were in 0.3-0.8 s before the forest or the sculpt plate at 4, 6, 8, 12 and
        // 32 processors), where the plates' worker is the last in on some. The host is retired
        // by them, not by the sun's fields.
        const noiseJob = { lane: 'noise' };
        const onNoise = (msg) => {
            ms.noise = msg.ms;
            plates.noise = msg.noise;
            resolveTexturesWhenComplete();
        };
        // THE REEF FOLLOWS THEM (2026-12-11; odyssey-world-bake-reef.js): the island's underwater
        // flank, which the page planted and meshed itself at every launch, 0.07 s of its thread
        // while the world was made. It reads the bed, so it is a job on the whole relief, and
        // the worker that has it is this one, with time to spare: the noise fields were in 0.3 s
        // before the forest on the whole machine. The host is retired by its last job, whichever
        // that is.
        const reefJob = wantsReef ? { lane: 'reef', reef: request.reef } : null;
        const hostLast = reefJob ? 'reef' : 'noise';
        const onReef = (msg) => {
            ms.reef = msg.ms;
            plates.reef = msg.reef;
            resolveTexturesWhenComplete();
        };
        const mirrors = ranges.map(() => ({
            to: [], from: [], need: 0, after: [],
        }));
        if (handOver) {
            // (One band: the forest before the sun's fields, the order the page posted them in,
            // and the noise fields and the reef last, so the host is retired by its last job as
            // below.)
            if (forestJob) mirrors[ranges.length > 1 ? 1 : 0].after.push(forestJob);
            mirrors[0].after.push(sunJob, noiseJob, ...(reefJob ? [reefJob] : []));
            mirrors.forEach((owes, k) => {
                if (!owes.after.length) return;
                owes.need = ranges.length;
                mirrors.forEach((sends, j) => {
                    if (j === k) return;
                    const channel = new MessageChannel();
                    sends.to.push(channel.port1);
                    owes.from.push(channel.port2);
                });
            });
        }
        ranges.forEach((range, bandIndex) => {
            const mirror = handOver ? mirrors[bandIndex] : null;
            const worker = spawn({
                lane: 'reliefBand',
                reliefRes: request.reliefRes,
                jStart: range.jStart,
                jEnd: range.jEnd,
                ...(mirror ? { mirror } : {}),
            }, mirror ? [...mirror.to, ...mirror.from] : undefined, (msg) => {
                if (msg.stage === 'scatter') {
                    ms.scatter = msg.ms;
                    // Retire only a DEDICATED scatter worker. At ?odysseyBakeBands=1 there is no band 1,
                    // so the scatter ran on the HOST — which still owes the sun march queued behind it.
                    // Retiring the host here made the scatter job's own {stage:"done"} terminate it
                    // mid-march: sunFields never arrived, `textures` never resolved, and the board sat
                    // in `await awaitWorldBake(...)` forever (terminate() raises nothing, so abort() and
                    // the synchronous twin never fired either). The host is retired by its own
                    // last job's branch below (`hostLast`), which is the correct point.
                    if (scatterWorker) scatterWorker.__odysseyRetired = true;
                    if (isPackedZonedForest(msg.zoned)) {
                        if (keepsCopy) packedForest = msg.zoned;
                        scatter.resolve(unpackZonedForest(msg.zoned));
                    } else {
                        scatter.resolve(msg.zoned);
                    }
                    return;
                }
                if (msg.stage === 'sunFields') {
                    ms.sunFields = msg.ms;
                    plates.sunFields = msg.sunFields;
                    resolveTexturesWhenComplete();
                    return;
                }
                if (msg.stage === 'noise' || msg.stage === 'reef') {
                    // The host's last job: its `done` may stop the worker.
                    if (hostWorker && msg.stage === hostLast) hostWorker.__odysseyRetired = true;
                    if (msg.stage === 'reef') onReef(msg);
                    else onNoise(msg);
                    return;
                }
                if (msg.stage !== 'reliefBand') return;
                ms[`band:${msg.band.jStart}`] = msg.ms;
                bands.push(msg.band);
                if (bands.length !== ranges.length) return;
                const merged = mergeReliefBands(bands, request.reliefRes);
                relief.resolve(merged);
                if (!forestJob) scatter.resolve(null);
                // Handed over: the workers that owe the sun's fields and the forest have the
                // rows from the bands' workers, and their jobs with them.
                if (handOver) return;
                // The sun march needs its own copy: a transfer would detach the mirror the board
                // seats its level nodes against.
                const sunMirror = merged.total.slice();
                const sunPosted = {
                    ...sunJob,
                    relief: {
                        total: sunMirror, res: merged.res, step: merged.step, origin: merged.origin,
                    },
                };
                if (forestJob) {
                    // The scatter needs the same mirror; a second copy so both jobs own theirs.
                    const scatterMirror = merged.total.slice();
                    const scatterJob = {
                        ...forestJob,
                        relief: {
                            total: scatterMirror, res: merged.res, step: merged.step, origin: merged.origin,
                        },
                    };
                    const target = scatterWorker || hostWorker;
                    if (target) target.postMessage(scatterJob, [scatterMirror.buffer]);
                    else spawn(scatterJob, [scatterMirror.buffer], () => {});
                }
                // (The reef's job owns a copy of the mirror too.)
                const reefMirror = reefJob ? merged.total.slice() : null;
                const reefPosted = reefJob ? {
                    ...reefJob,
                    relief: {
                        total: reefMirror, res: merged.res, step: merged.step, origin: merged.origin,
                    },
                } : null;
                if (hostWorker) {
                    hostWorker.postMessage(sunPosted, [sunMirror.buffer]);
                    hostWorker.postMessage(noiseJob);
                    if (reefPosted) hostWorker.postMessage(reefPosted, [reefMirror.buffer]);
                } else {
                    spawn(sunPosted, [sunMirror.buffer], (sunMsg) => {
                        if (sunMsg.stage !== 'sunFields') return;
                        ms.sunFields = sunMsg.ms;
                        plates.sunFields = sunMsg.sunFields;
                        resolveTexturesWhenComplete();
                    });
                    spawn(noiseJob, undefined, (noiseMsg) => { if (noiseMsg.stage === 'noise') onNoise(noiseMsg); });
                    if (reefPosted) {
                        spawn(reefPosted, [reefMirror.buffer], (reefMsg) => { if (reefMsg.stage === 'reef') onReef(reefMsg); });
                    }
                }
            }, { keepAlive: bandIndex <= 1 });
            if (bandIndex === 0 && worker) hostWorker = worker;
            if (bandIndex === 1 && worker) scatterWorker = worker;
        });

        // Lanes N+1 and N+2 — the plates that depend on nothing. THE SCULPT PLATE HAS A WORKER OF
        // ITS OWN (2026-12-11). In one worker the four ran in a row (atlas 20 ms, detail 105,
        // macro 270, sculpt 610 on the dev machine, the game's window focused), and that lane was
        // the last to land on a first launch: 1.03-1.08 s after the bake began. Apart, the sculpt
        // plate is in at 0.7 s and the bake waits for the forest's chain instead. A first launch
        // is then 0.05 s shorter on the whole machine and 0.16 s shorter with eight processors
        // (2.54 s against 2.70). That holds from eight processors up. Below eight the relief is
        // cut in two bands, the forest's chain is then as long as the four plates in a row, and
        // the worker more gave nothing (6 cores: 2.39 s together, 2.41 apart; two cores of two
        // threads: 4.17, 4.19) or cost (4 cores: 2.97, 3.11): there they stay together. (First
        // read with the bench's window unfocused, as 0.2 s on the whole machine: see the bands'
        // note above.)
        const onPlate = (msg) => {
            if (!['atlas', 'detail', 'macro', 'summit'].includes(msg.stage)) return;
            ms[msg.stage] = msg.ms;
            plates[msg.stage] = msg[msg.stage];
            resolveTexturesWhenComplete();
        };
        const sculptApart = request.sculptApart ?? cores >= 8;
        spawn({ lane: 'plates', sculpt: !sculptApart }, undefined, onPlate);
        if (sculptApart) spawn({ lane: 'sculpt' }, undefined, onPlate);

        Promise.all([relief.promise, textures.promise, scatter.promise]).then(() => {
            if (failed || settled) return;
            settled = true;
            ms.total = Math.round(now() - startedAt);
            // A band worker kept warm for a follow-up that never came (no forest: band 1 waits
            // for a scatter job) idles until it is stopped; everything it could send has landed.
            workers.forEach((w) => {
                if (!w.__odysseyKeptAlive || w.__odysseyRetired) return;
                w.terminate();
                workers.delete(w);
            });
            done.resolve({
                ms, timeline, viaWorker: true, source: 'worker',
            });
        }).catch(() => { /* abort() already routed this to the synchronous twin */ });
    };

    // THE COPY KEPT ACROSS LAUNCHES (production builds; odyssey-world-bake-store.js). Asked first,
    // since a copy makes every worker unnecessary: the workers start the moment it says it has
    // none for this key, or after STORE_GRACE_MS if it is slow to say, in which case whichever
    // lands first wins (the bytes are the same). A fresh bake is written to it once it has landed,
    // when the page is next idle (the board is then waiting on its pipeline compiles).
    let { store } = env;
    if (store === undefined) store = worldBakeStoreAvailable() ? KEPT_COPY_STORE : null;
    const fingerprint = env.fingerprint !== undefined ? env.fingerprint : STORE_FINGERPRINT;
    const storeKey = key && store && fingerprint ? `${fingerprint}\n${key}` : null;
    if (!storeKey) {
        startWorkers();
        return handle;
    }
    keepsCopy = true;
    const grace = setTimeout(startWorkers, env.graceMs ?? STORE_GRACE_MS);
    const bakeInstead = () => {
        clearTimeout(grace);
        startWorkers();
    };
    store.read(storeKey, request, { onMeta: (match) => { if (!match) bakeInstead(); } }).then((kept) => {
        if (!kept) {
            bakeInstead();
            return;
        }
        clearTimeout(grace);
        if (settled) return; // the workers the grace started landed first
        settled = true;
        closed = true;
        workers.forEach((w) => w.terminate());
        workers.clear();
        handle.viaWorker = false;
        relief.resolve(kept.relief);
        textures.resolve(kept.textures);
        scatter.resolve(kept.scatter);
        done.resolve({ ms: { kept: Math.round(now() - startedAt) }, viaWorker: false, source: 'kept' });
    }, bakeInstead);
    done.promise.then((landed) => {
        if (landed?.source === 'kept') return;
        (env.whenIdle ?? whenPageIdle)(() => {
            // Replaced (another lane was asked for since): the bake now kept writes its own.
            if (sessionBake?.handle !== handle) {
                packedForest = null;
                return;
            }
            Promise.all([relief.promise, textures.promise, scatter.promise])
                .then(([r, t, z]) => {
                    // The worker's packed forest when this bake came from one (the sync twin's has
                    // none, and the store packs it).
                    const forest = landed?.source === 'worker' && packedForest ? packedForest : z;
                    packedForest = null;
                    return store.write(storeKey, { relief: r, textures: t, scatter: forest });
                })
                .catch(() => { /* never kept: the next launch bakes */ });
        });
    }, () => { /* failed: nothing to keep */ });
    return handle;
}

/**
 * Await every stage into the `prebaked` shape `createOdysseyWorld` accepts.
 * @param {ReturnType<typeof startWorldBake>} handle
 */
export async function awaitWorldBake(handle) {
    const [relief, textures, scatter, done] = await Promise.all([
        handle.relief, handle.textures, handle.scatter, handle.done,
    ]);
    return {
        relief,
        textures,
        scatter,
        ms: done.ms,
        timeline: done.timeline ?? null,
        viaWorker: done.viaWorker,
        source: done.source,
    };
}
