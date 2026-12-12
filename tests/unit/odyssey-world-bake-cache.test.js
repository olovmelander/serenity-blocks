/* eslint-disable max-classes-per-file */
// The One World's boot bake is kept (perf audit 2026-10-28). It depends only on its request and
// on the code that runs it, yet every Odyssey visit baked it again: ~3 s of CPU over four or five
// workers, 37-43 MB out, on the way to the first map. The session's bake is now handed to every
// request for the same inputs (a re-entry; the mode's start of it at activation, then the board's
// own request), and a production build keeps a copy in IndexedDB keyed by its own chunk URL, so
// the next launch reads it instead of baking. These tests pin both, and that the copy is asked
// before any worker is spent on a bake it already holds.

import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    awaitWorldBake, forgetWorldBake, startWorldBake, worldBakeKey,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-loader.js';
import {
    isUsableStoredWorldBake, readStoredWorldBake, storeWorldBake, worldBakeStoreAvailable,
    readStoredLakeBake, storeLakeBake, readStoredEarthCoreArrays, storeEarthCoreArrays,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-store.js';
import { isPackedZonedForest, packZonedForest } from '../../src/rendering/odyssey/world/odyssey-forest-wire.js';
import { OdysseyBoardController } from '../../src/rendering/odyssey/OdysseyBoardController.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import { ODYSSEY_WORLD_SUN } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-profile.js';
import { oceanShaftUp } from '../../src/rendering/odyssey/world/odyssey-ocean-scenery.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const read = (file) => readFileSync(path.resolve(here, '../../src', file), 'utf8');

const SMALL = { reliefRes: 32, shadowRes: 16 };

beforeEach(() => { forgetWorldBake(); });
afterEach(() => {
    forgetWorldBake();
    delete globalThis.Worker;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('the session keeps its bake', () => {
    it('hands a second request for the same inputs the same bake', async () => {
        const first = startWorldBake({ ...SMALL, forceSync: true });
        const second = startWorldBake({ ...SMALL, forceSync: true });
        expect(second.reused).toBe(true);
        const [a, b] = await Promise.all([awaitWorldBake(first), awaitWorldBake(second)]);
        // The same arrays, not an equal second bake.
        expect(b.relief.data).toBe(a.relief.data);
        expect(b.textures.sunFields.data).toBe(a.textures.sunFields.data);
        expect(b.source).toBe('sync');
    });

    it('shares across what only changes how a bake runs, not across what it reads', async () => {
        const base = startWorldBake({ ...SMALL, forceSync: true });
        const sameInputs = startWorldBake({ ...SMALL, forceSync: false, bandCount: 3 });
        expect(sameInputs.reused).toBe(true);
        expect(worldBakeKey({ ...SMALL, bandCount: 1, forceSync: true })).toBe(worldBakeKey(SMALL));
        expect(worldBakeKey({ ...SMALL, shadowRes: 24 })).not.toBe(worldBakeKey(SMALL));
        expect(worldBakeKey({ ...SMALL, scatter: { spacing: 24 } })).not.toBe(worldBakeKey(SMALL));

        const otherLane = startWorldBake({ ...SMALL, shadowRes: 24, forceSync: true });
        expect(otherLane.reused).toBeUndefined();
        expect((await otherLane.textures).sunFields.res).toBe(24);
        // One bake at a time: the lane asked for last replaced the first.
        const again = startWorldBake({ ...SMALL, forceSync: true });
        expect(again.reused).toBeUndefined();
        expect((await again.relief).data).not.toBe((await base.relief).data);
    });

    it('bakes afresh, keeping nothing, when asked not to keep it', async () => {
        const kept = startWorldBake({ ...SMALL, forceSync: true });
        const fresh = startWorldBake({ ...SMALL, forceSync: true, cache: false });
        expect(fresh.reused).toBeUndefined();
        expect((await fresh.relief).data).not.toBe((await kept.relief).data);
        // ...and the kept bake is still the session's.
        expect(startWorldBake({ ...SMALL, forceSync: true }).reused).toBe(true);
    });

    it('forgets a bake that failed, so the next request bakes again', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const broken = { ...SMALL, scatter: { rail: null }, forceSync: true };
        const failed = startWorldBake(broken);
        await expect(failed.done).rejects.toBeTruthy();
        expect(startWorldBake(broken).reused).toBeUndefined();
    });
});

/** A forest of two trees in one bucket, shaped as the scatter shapes it. */
function smallForest() {
    const placements = [{ x: 1, z: 2, lod: 'far' }, { x: 3, z: 4, lod: 'mid' }];
    return {
        placements,
        buckets: new Map([['far|0|0|0', { key: 'far|0|0|0', items: [placements[1], placements[0]] }]]),
        meadowCleared: [],
        stats: { trees: 2 },
        floor: { data: new Uint8Array(4) },
        shade: { data: new Uint8Array(4) },
    };
}
const FOREST_REQUEST = { ...SMALL, scatter: { spacing: 24 } };

/** The noise fields' shape, at the sizes the two modules take (the bytes are pinned elsewhere). */
function noiseFields() {
    return {
        corridor: { data: new Uint8Array(512 * 512), size: 512 },
        weather: { data: new Float32Array(256 * 256 * 4), size: 256 },
    };
}

/** A bake worker that answers each job with the right shapes (the bytes are pinned elsewhere). */
const spawned = [];
class ReplyingWorker {
    constructor() {
        this.terminated = false;
        this.jobs = 0;
        spawned.push(this);
    }

    postMessage(posted) {
        this.jobs += 1;
        queueMicrotask(() => {
            if (this.terminated) return;
            // (A band's worker runs the jobs it owes on the whole relief after its band,
            // 2026-12-11: odyssey-world-bake-handover.test.js has the real one.)
            for (const job of [posted, ...(posted.mirror?.after ?? [])]) this.answer(job);
        });
    }

    answer(job) {
        const reply = (msg) => { if (!this.terminated) this.onmessage?.({ data: msg }); };
        if (job.lane === 'reliefBand') {
            const rows = job.jEnd - job.jStart;
            reply({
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
        if (job.lane === 'sunFields') {
            const sunFields = { data: new Uint16Array(job.shadowRes ** 2 * 4), res: job.shadowRes };
            reply({ stage: 'sunFields', sunFields, ms: 1 });
        }
        if (job.lane === 'scatter') {
            // (The worker sends the forest packed, 2026-12-11: odyssey-forest-wire.js.)
            reply({ stage: 'scatter', zoned: packZonedForest(smallForest()), ms: 1 });
        }
        if (job.lane === 'plates') {
            for (const stage of ['atlas', 'detail', 'macro']) {
                // (The detail record carries the sea's lace, 2026-11-21.)
                const plate = stage === 'detail' ? { data: new Uint16Array(4), lace: { data: new Uint8Array(4) } } : { data: new Uint16Array(4) };
                reply({ stage, [stage]: plate, ms: 1 });
            }
        }
        // (The sculpt plate carries the tarn's own plate, 2026-11-20; it bakes in the plates'
        // worker or, told so, in a lane of its own, 2026-12-11.)
        if ((job.lane === 'plates' && job.sculpt !== false) || job.lane === 'sculpt') {
            reply({
                stage: 'summit',
                summit: { data: new Uint16Array(4), tarn: { data: new Uint16Array(4) }, lake: { data: new Uint16Array(4) } },
                ms: 1,
            });
        }
        // (The noise fields the page no longer bakes itself, 2026-12-11: the host's last job.)
        if (job.lane === 'noise') reply({ stage: 'noise', noise: noiseFields(), ms: 1 });
        reply({ stage: 'done', lane: job.lane, ms: 1 });
    }

    terminate() { this.terminated = true; }
}

/** A worker that never answers (a bake still running). */
class SilentWorker extends ReplyingWorker {
    postMessage() { this.jobs += 1; }
}

/** What a kept copy of a SMALL bake looks like. */
function keptCopy() {
    const res = SMALL.reliefRes;
    return {
        relief: {
            data: new Uint16Array(res * res * 4), total: new Float32Array(res * res), res, step: 1, origin: -16,
        },
        textures: {
            sunFields: { data: new Uint16Array(SMALL.shadowRes ** 2 * 4), res: SMALL.shadowRes },
            atlas: { data: new Uint16Array(4) },
            detail: { data: new Uint16Array(4), lace: { data: new Uint8Array(4) } },
            macro: { data: new Uint16Array(4) },
            summit: { data: new Uint16Array(4), tarn: { data: new Uint16Array(4) }, lake: { data: new Uint16Array(4) } },
            noise: noiseFields(),
        },
        scatter: null,
    };
}

function fakeStore({ answer = 'miss', copy = keptCopy() } = {}) {
    const store = {
        reads: [],
        writes: [],
        release: null,
        read: vi.fn((key, request, { onMeta } = {}) => {
            store.reads.push(key);
            if (answer === 'hang') return new Promise(() => {});
            if (answer === 'slow-hit') {
                return new Promise((resolve) => { store.release = () => { onMeta?.(true); resolve(copy); }; });
            }
            onMeta?.(answer === 'hit');
            return Promise.resolve(answer === 'hit' ? copy : null);
        }),
        write: vi.fn((key, bake) => {
            store.writes.push({ key, bake });
            return Promise.resolve(true);
        }),
    };
    return store;
}

const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('the copy kept across launches', () => {
    beforeEach(() => { spawned.length = 0; globalThis.Worker = ReplyingWorker; });

    it('is read first, and a copy for this build and these inputs means no worker at all', async () => {
        const store = fakeStore({ answer: 'hit' });
        const handle = startWorldBake(SMALL, { store, fingerprint: 'build-A', whenIdle: (task) => task() });
        const out = await awaitWorldBake(handle);
        expect(store.reads).toEqual([`build-A\n${worldBakeKey(SMALL)}`]);
        expect(spawned).toHaveLength(0);
        expect(out.source).toBe('kept');
        expect(out.viaWorker).toBe(false);
        expect(out.relief.res).toBe(SMALL.reliefRes);
        await settle();
        expect(store.writes).toHaveLength(0); // nothing new to keep
    });

    it('starts the workers as soon as it has no copy, and keeps the fresh bake once it has landed', async () => {
        const store = fakeStore({ answer: 'miss' });
        const idle = [];
        const handle = startWorldBake(SMALL, { store, fingerprint: 'build-A', whenIdle: (task) => idle.push(task) });
        expect(spawned.length).toBeGreaterThan(0); // the "no copy" answer came before any wait
        const out = await awaitWorldBake(handle);
        expect(out.source).toBe('worker');
        expect(idle).toHaveLength(1); // written when the page is idle, not as it lands
        idle[0]();
        await settle();
        expect(store.writes).toHaveLength(1);
        expect(store.writes[0].key).toBe(`build-A\n${worldBakeKey(SMALL)}`);
        expect(store.writes[0].bake.relief).toBe(out.relief);
        expect(store.writes[0].bake.textures).toBe(out.textures);
        expect(spawned.every((w) => w.terminated)).toBe(true);
    });

    it('hands the board the forest, and keeps the packed form the worker sent', async () => {
        const store = fakeStore({ answer: 'miss' });
        const idle = [];
        const env = { store, fingerprint: 'build-A', whenIdle: (task) => idle.push(task) };
        const out = await awaitWorldBake(startWorldBake(FOREST_REQUEST, env));
        expect(out.source).toBe('worker');
        // The board is handed the forest itself: its placements, and buckets that hold them.
        expect(out.scatter.placements).toEqual(smallForest().placements);
        expect(out.scatter.buckets).toBeInstanceOf(Map);
        expect(out.scatter.buckets.get('far|0|0|0').items[0]).toBe(out.scatter.placements[1]);
        idle[0]();
        await settle();
        // ...and the copy is written from the columns the worker sent, not from those objects.
        expect(store.writes).toHaveLength(1);
        expect(isPackedZonedForest(store.writes[0].bake.scatter)).toBe(true);
        expect(store.writes[0].bake.scatter.rest.shade).toBe(out.scatter.shade);
    });

    it('never holds the bake up for a store slow to answer', async () => {
        vi.useFakeTimers();
        const store = fakeStore({ answer: 'hang' });
        startWorldBake(SMALL, { store, fingerprint: 'build-A', graceMs: 250 });
        expect(spawned).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(249);
        expect(spawned).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(2);
        expect(spawned.length).toBeGreaterThan(0);
    });

    it('a copy that lands while the workers still run wins, and stops them', async () => {
        vi.useFakeTimers();
        globalThis.Worker = SilentWorker;
        const copy = keptCopy();
        const store = fakeStore({ answer: 'slow-hit', copy });
        const handle = startWorldBake(SMALL, { store, fingerprint: 'build-A', graceMs: 10 });
        await vi.advanceTimersByTimeAsync(20); // the grace ran out: the workers started
        expect(spawned.length).toBeGreaterThan(0);
        store.release();
        const out = await awaitWorldBake(handle);
        expect(out.source).toBe('kept');
        expect(out.relief).toBe(copy.relief);
        expect(spawned.every((w) => w.terminated)).toBe(true);
    });

    it('a copy that lands after the workers finished changes nothing', async () => {
        vi.useFakeTimers();
        const store = fakeStore({ answer: 'slow-hit' });
        const handle = startWorldBake(SMALL, { store, fingerprint: 'build-A', graceMs: 10 });
        await vi.advanceTimersByTimeAsync(20);
        const out = await awaitWorldBake(handle);
        expect(out.source).toBe('worker');
        store.release();
        await vi.advanceTimersByTimeAsync(1);
        expect((await handle.relief)).toBe(out.relief);
        expect(handle.viaWorker).toBe(true);
    });

    it('is never asked without a build fingerprint (dev servers, tests) or when told not to keep', async () => {
        const store = fakeStore({ answer: 'hit' });
        await awaitWorldBake(startWorldBake(SMALL, { store, fingerprint: null }));
        forgetWorldBake();
        await awaitWorldBake(startWorldBake({ ...SMALL, cache: false }, { store, fingerprint: 'build-A' }));
        expect(store.read).not.toHaveBeenCalled();
    });

    it('a bake replaced before the page was idle leaves the writing to its successor', async () => {
        const store = fakeStore({ answer: 'miss' });
        const idle = [];
        const env = { store, fingerprint: 'build-A', whenIdle: (task) => idle.push(task) };
        await awaitWorldBake(startWorldBake(SMALL, env));
        await awaitWorldBake(startWorldBake({ ...SMALL, shadowRes: 24 }, env));
        expect(idle).toHaveLength(2);
        idle.forEach((task) => task());
        await settle();
        expect(store.writes.map((w) => w.bake.textures.sunFields.res)).toEqual([24]);
    });
});

/** Just enough IndexedDB for the store: one database, out-of-line keys, values cloned at put. */
function fakeIndexedDB({ failOpen = false } = {}) {
    const stores = new Map();
    let version = 0;
    const connection = {
        objectStoreNames: { contains: (name) => stores.has(name) },
        createObjectStore: (name) => { stores.set(name, new Map()); },
        close() {},
        transaction(name) {
            const tx = {};
            let pending = 0;
            const settleTx = () => queueMicrotask(() => { if (pending === 0) tx.oncomplete?.(); });
            tx.objectStore = () => ({
                get(key) {
                    const request = {};
                    pending += 1;
                    queueMicrotask(() => {
                        request.result = structuredClone(stores.get(name).get(key));
                        pending -= 1;
                        request.onsuccess?.();
                        settleTx();
                    });
                    return request;
                },
                put(value, key) {
                    const cloned = structuredClone(value); // throws DataCloneError, as IndexedDB does
                    pending += 1;
                    queueMicrotask(() => {
                        stores.get(name).set(key, cloned);
                        pending -= 1;
                        settleTx();
                    });
                    return {};
                },
            });
            return tx;
        },
    };
    return {
        stores,
        open(_name, wanted) {
            const request = {};
            queueMicrotask(() => {
                if (failOpen) {
                    request.error = new Error('storage denied');
                    request.onerror?.();
                    return;
                }
                request.result = connection;
                if (version < wanted) {
                    version = wanted;
                    request.onupgradeneeded?.({ target: request });
                }
                request.onsuccess?.();
            });
            return request;
        },
    };
}

describe('the IndexedDB store', () => {
    const request = { ...SMALL, scatter: null };
    const options = (indexedDB) => ({ indexedDB, connection: { db: null, _opening: null } });

    it('reads back exactly what it kept, for the same key only', async () => {
        const idb = fakeIndexedDB();
        const opts = options(idb);
        const copy = keptCopy();
        copy.relief.data[5] = 4242;
        await expect(storeWorldBake('K1', copy, opts)).resolves.toBe(true);

        const metaAnswers = [];
        const back = await readStoredWorldBake('K1', request, { ...opts, onMeta: (m) => metaAnswers.push(m) });
        expect(back.relief.data[5]).toBe(4242);
        expect(back.relief.data).toBeInstanceOf(Uint16Array);
        expect(metaAnswers).toEqual([true]);

        const other = await readStoredWorldBake('K2', request, { ...opts, onMeta: (m) => metaAnswers.push(m) });
        expect(other).toBeNull();
        expect(metaAnswers).toEqual([true, false]);
    });

    it('keeps one copy: a new key replaces the old one', async () => {
        const idb = fakeIndexedDB();
        const opts = options(idb);
        await storeWorldBake('K1', keptCopy(), opts);
        await storeWorldBake('K2', keptCopy(), opts);
        expect([...idb.stores.get('bake').keys()].sort()).toEqual(['data', 'meta']);
        expect(await readStoredWorldBake('K1', request, opts)).toBeNull();
        expect(await readStoredWorldBake('K2', request, opts)).not.toBeNull();
    });

    it('reads a copy that does not fit this bake as no copy', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const idb = fakeIndexedDB();
        const opts = options(idb);
        await storeWorldBake('K1', keptCopy(), opts);
        expect(await readStoredWorldBake('K1', { ...request, shadowRes: 24 }, opts)).toBeNull();
        expect(await readStoredWorldBake('K1', { ...request, scatter: { spacing: 24 } }, opts)).toBeNull();
    });

    it('never throws: no database, a refused open or an uncloneable bake read as a miss or no write', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const onMeta = vi.fn();
        const refused = options(fakeIndexedDB({ failOpen: true }));
        await expect(readStoredWorldBake('K1', request, { ...refused, onMeta })).resolves.toBeNull();
        expect(onMeta).toHaveBeenCalledWith(false); // the loader starts its workers on this
        await expect(storeWorldBake('K1', keptCopy(), refused)).resolves.toBe(false);
        const broken = { ...keptCopy(), scatter: { placements: [], fn: () => {} } };
        await expect(storeWorldBake('K1', broken, options(fakeIndexedDB()))).resolves.toBe(false);
        await expect(readStoredWorldBake('K1', request, options(undefined))).resolves.toBeNull();
    });

    it('keeps the forest packed, and reads it back as the forest', async () => {
        const idb = fakeIndexedDB();
        const opts = options(idb);
        const forest = smallForest();
        await expect(storeWorldBake('K1', { ...keptCopy(), scatter: forest }, opts)).resolves.toBe(true);
        // On disk: columns, where the forest's placements were one object each.
        expect(isPackedZonedForest(idb.stores.get('bake').get('data').scatter)).toBe(true);
        const back = await readStoredWorldBake('K1', FOREST_REQUEST, opts);
        expect(back.scatter.placements).toEqual(forest.placements);
        expect([...back.scatter.buckets.keys()]).toEqual(['far|0|0|0']);
        expect(back.scatter.buckets.get('far|0|0|0').items[0]).toBe(back.scatter.placements[1]);
        expect(back.scatter.stats).toEqual({ trees: 2 });
        expect(back.scatter.shade.data).toBeInstanceOf(Uint8Array);
        // A forest the worker packed is kept as it came, and reads back the same.
        await storeWorldBake('K2', { ...keptCopy(), scatter: packZonedForest(forest) }, opts);
        const again = await readStoredWorldBake('K2', FOREST_REQUEST, opts);
        expect(again.scatter.placements).toEqual(forest.placements);
    });

    it('still reads a copy kept before the forest was packed, and not a damaged packed one', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const idb = fakeIndexedDB();
        const opts = options(idb);
        await storeWorldBake('K1', keptCopy(), opts); // opens the database and writes the key
        // The older record: the forest as objects.
        idb.stores.get('bake').set('data', { ...keptCopy(), scatter: smallForest() });
        const old = await readStoredWorldBake('K1', FOREST_REQUEST, opts);
        expect(old.scatter.placements).toHaveLength(2);
        expect(old.scatter.buckets).toBeInstanceOf(Map);
        // A packed forest with a column cut short reads as no copy...
        const damaged = packZonedForest(smallForest());
        damaged.columns[0].data = damaged.columns[0].data.slice(1);
        idb.stores.get('bake').set('data', { ...keptCopy(), scatter: damaged });
        expect(await readStoredWorldBake('K1', FOREST_REQUEST, opts)).toBeNull();
        // ...and so does one without the shade the board draws.
        const unshaded = packZonedForest(smallForest());
        delete unshaded.rest.shade;
        expect(isUsableStoredWorldBake({ ...keptCopy(), scatter: unshaded }, FOREST_REQUEST)).toBe(false);
        const whole = { ...keptCopy(), scatter: packZonedForest(smallForest()) };
        expect(isUsableStoredWorldBake(whole, FOREST_REQUEST)).toBe(true);
    });

    it('checks the shapes the board consumes', () => {
        const copy = keptCopy();
        expect(isUsableStoredWorldBake(copy, request)).toBe(true);
        const shortMirror = { ...copy, relief: { ...copy.relief, total: new Float32Array(3) } };
        expect(isUsableStoredWorldBake(shortMirror, request)).toBe(false);
        expect(isUsableStoredWorldBake(copy, { ...request, reliefRes: 64 })).toBe(false);
        const withForest = {
            ...copy,
            scatter: {
                placements: [], buckets: new Map(), stats: { trees: 0 }, shade: { data: new Uint8Array(4) }, floor: { data: new Uint8Array(4) },
            },
        };
        expect(isUsableStoredWorldBake(withForest, { ...request, scatter: { spacing: 24 } })).toBe(true);
        expect(isUsableStoredWorldBake(null, request)).toBe(false);
        // A copy kept before the drawn waters' plates rode on the sculpt plate's record (the tarn's
        // 2026-11-20, the north lake's 2026-11-21) reads as a miss, so the board never draws a
        // water it has no plate for.
        ['tarn', 'lake'].forEach((water) => {
            const summitWithout = { ...copy.textures.summit };
            delete summitWithout[water];
            const older = { ...copy, textures: { ...copy.textures, summit: summitWithout } };
            expect(isUsableStoredWorldBake(older, request), `no ${water} plate`).toBe(false);
        });
        // A copy without the noise fields, or with a field of another size, reads as a miss: the
        // board would otherwise hand the page nothing and say it had (2026-12-11).
        const { noise, ...platesOnly } = copy.textures;
        expect(isUsableStoredWorldBake({ ...copy, textures: platesOnly }, request), 'no noise fields').toBe(false);
        const shortHaze = { ...noise, corridor: { data: new Uint8Array(64 * 64), size: 64 } };
        expect(isUsableStoredWorldBake({ ...copy, textures: { ...platesOnly, noise: shortHaze } }, request), 'a small haze field').toBe(false);
        const bytesForFloats = { ...noise, weather: { data: new Uint8Array(256 * 256 * 4), size: 256 } };
        expect(isUsableStoredWorldBake({ ...copy, textures: { ...platesOnly, noise: bytesForFloats } }, request), 'a grain of bytes').toBe(false);
        // The sea's reef (2026-12-11): a copy kept for a bake that asked for it must have it, in
        // its shape; a bake that did not ask is not held to it.
        const withReef = {
            ...request,
            reef: {
                rail: [], seaLevel: 0, quality: 'high', toLight: [0, 1, 0],
            },
        };
        expect(isUsableStoredWorldBake(copy, withReef), 'no reef').toBe(false);
        const noWater = {
            inputs: {
                quality: 'high', seaLevel: 0, toLight: [0, 1, 0], water: new Float64Array(0),
            },
            plan: null,
            rock: null,
            kelp: null,
        };
        const reefCopy = (reef) => ({ ...copy, textures: { ...copy.textures, reef } });
        expect(isUsableStoredWorldBake(reefCopy(noWater), withReef), 'a reef plate').toBe(true);
        expect(isUsableStoredWorldBake(reefCopy({ ...noWater, inputs: null }), withReef), 'a reef made for nothing').toBe(false);
        expect(isUsableStoredWorldBake(reefCopy({ ...noWater, plan: {} }), withReef), 'a plan with no arrays').toBe(false);
        expect(isUsableStoredWorldBake(reefCopy(null), request), 'no reef, none asked for').toBe(true);
        // The drawn waters' sheets ride on the macro record (2026-12-11). The synchronous bake
        // cuts none, so a copy without them is whole (the copy above); one whose sheets are not
        // sheets is damaged.
        const sheet = () => ({ positions: new Float32Array(9), indices: new Uint32Array(3) });
        const sheets = { inputs: { tarn: [1], lake: [2] }, tarn: sheet(), lake: sheet() };
        const sheetCopy = (value) => ({ ...copy, textures: { ...copy.textures, macro: { ...copy.textures.macro, sheets: value } } });
        expect(isUsableStoredWorldBake(sheetCopy(sheets), request), 'the two sheets').toBe(true);
        expect(isUsableStoredWorldBake(sheetCopy({ ...sheets, lake: null }), request), 'a sheet missing').toBe(false);
        expect(isUsableStoredWorldBake(sheetCopy(null), request), 'sheets that are nothing').toBe(false);
        const bytes = { ...sheets, tarn: { positions: new Uint8Array(9), indices: new Uint32Array(3) } };
        expect(isUsableStoredWorldBake(sheetCopy(bytes), request), 'a sheet of bytes').toBe(false);
        // The hollows' mist plate rides on the sun's fields' record (2026-12-11), on the same
        // terms: none is whole, one that is not a plate is damaged.
        const mist = {
            data: new Float32Array(2 * 2 * 4), res: 2, extent: 9000, inputs: [1],
        };
        const mistCopy = (value) => ({ ...copy, textures: { ...copy.textures, sunFields: { ...copy.textures.sunFields, mist: value } } });
        expect(isUsableStoredWorldBake(mistCopy(mist), request), 'the mist plate').toBe(true);
        expect(isUsableStoredWorldBake(mistCopy({ ...mist, data: new Float32Array(3) }), request), 'a short plate').toBe(false);
        expect(isUsableStoredWorldBake(mistCopy(null), request), 'a plate that is nothing').toBe(false);
    });

    it('is kept only where there is IndexedDB and memory to spare', () => {
        const idb = fakeIndexedDB();
        expect(worldBakeStoreAvailable({ indexedDB: idb, deviceMemory: 8 })).toBe(true);
        expect(worldBakeStoreAvailable({ indexedDB: idb, deviceMemory: undefined })).toBe(true);
        expect(worldBakeStoreAvailable({ indexedDB: idb, deviceMemory: 2 })).toBe(false);
        expect(worldBakeStoreAvailable({ indexedDB: undefined, deviceMemory: 8 })).toBe(false);
    });
});

describe('the mode starts the bake the board will ask for', () => {
    const registry = getLevelRegistry();

    function stubPage() {
        vi.stubGlobal('window', { settings: { effectQuality: 'High' }, location: { search: '' } });
    }

    it('the board\'s own request is handed the bake the mode started', async () => {
        stubPage();
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const started = OdysseyBoardController.prestartWorldBake(registry);
        expect(started).not.toBeNull();
        expect(started.reused).toBeUndefined();

        // Run the board's initialize() up to its first await (the renderer), as the mode does.
        const board = Object.create(OdysseyBoardController.prototype);
        Object.assign(board, {
            layoutOverride: null,
            oneWorldEnabled: true,
            targetFrameRateOption: null,
            adaptiveQuality: {},
            _adaptiveCtx: {},
        });
        const stop = new Error('stop at the renderer');
        board.initRenderer = () => { throw stop; };
        await expect(board.initialize(registry.getAllLevelPresentations(), {}, registry.getPresentationLayout()))
            .rejects.toBe(stop);
        expect(board._worldBake.reused).toBe(true);
        // Not by accident of an empty request: it carries the rail and the forest.
        expect(board._worldBakeOptions.railSamples).toHaveLength(48);
        expect(board._worldBakeOptions.scatter).not.toBeNull();
        // ...and asks for the sea's reef as the world will hand it to the scenery (2026-12-11).
        expect(board._worldBakeOptions.reef).toEqual({
            rail: board._worldBakeOptions.railSamples,
            seaLevel: ODYSSEY_SEA_LEVEL,
            quality: 'high',
            toLight: oceanShaftUp(ODYSSEY_WORLD_SUN),
        });
    });

    it('never throws into the mode\'s activation', () => {
        stubPage();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const broken = { getAllLevelPresentations: () => { throw new Error('registry not ready'); } };
        expect(OdysseyBoardController.prestartWorldBake(broken)).toBeNull();
    });

    it('is the first thing the mode does when it activates', () => {
        const src = read('core/game-modes/OdysseyMode.js');
        const activate = src.indexOf('    async onActivate() {');
        const prestart = src.indexOf('OdysseyBoardController.prestartWorldBake(this.levelRegistry);', activate);
        const firstWait = src.indexOf('await this._applyBoardAudioPolicy', activate);
        expect(activate).toBeGreaterThan(-1);
        expect(prestart).toBeGreaterThan(activate);
        expect(prestart).toBeLessThan(firstWait);
    });
});

describe('the lake noise kept beside the world (perf audit 2026-10-28)', () => {
    const request = { ...SMALL, scatter: null };
    const options = (indexedDB) => ({ indexedDB, connection: { db: null, _opening: null } });
    const lake = (res = 4) => ({
        data: new Uint16Array(res ** 3).map((_, i) => i), res, k: 2, periodP: 6, crc32: 123,
    });

    it('reads back what it kept, for the same key and size only, beside the world\'s copy', async () => {
        const idb = fakeIndexedDB();
        const opts = options(idb);
        await storeWorldBake('W', keptCopy(), opts);
        await expect(storeLakeBake('L1', lake(), opts)).resolves.toBe(true);
        const back = await readStoredLakeBake('L1', { res: 4 }, opts);
        expect(back.data).toBeInstanceOf(Uint16Array);
        expect(back.data[7]).toBe(7);
        expect(back).toMatchObject({
            res: 4, k: 2, periodP: 6, crc32: 123,
        });
        expect(await readStoredLakeBake('L2', { res: 4 }, opts)).toBeNull();
        expect(await readStoredLakeBake('L1', { res: 8 }, opts)).toBeNull();
        // The world's copy is untouched by the lake's.
        expect(await readStoredWorldBake('W', request, opts)).not.toBeNull();
        expect([...idb.stores.get('bake').keys()].sort()).toEqual(['data', 'lake-data', 'lake-meta', 'meta']);
    });

    it('never throws: a refused open reads as no copy and writes nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const refused = options(fakeIndexedDB({ failOpen: true }));
        await expect(readStoredLakeBake('L1', { res: 4 }, refused)).resolves.toBeNull();
        await expect(storeLakeBake('L1', lake(), refused)).resolves.toBe(false);
    });

    it('a launch with no copy bakes and keeps it; the next launch reads it instead of baking', async () => {
        const { startLakeNoiseBake, resetLakeNoiseTextureForTests } = await import(
            '../../src/rendering/odyssey/chapter-environments/shared/odyssey-lake-noise-bake.js'
        );
        const db = options(fakeIndexedDB());
        const idle = [];
        const bake = vi.fn(async ({ res, k }) => ({ ...lake(res), k, viaWorker: true }));
        const env = (storeKey) => ({
            storeKey, bake, idle: (run) => idle.push(run), ...db,
        });
        try {
            resetLakeNoiseTextureForTests();
            const first = await startLakeNoiseBake({ res: 4, k: 2 }, env('L'));
            expect(first.kept).toBeUndefined();
            expect(bake).toHaveBeenCalledOnce();
            idle.forEach((run) => run()); // the write-back waits for an idle page
            await settle();
            resetLakeNoiseTextureForTests(); // the next launch
            const second = await startLakeNoiseBake({ res: 4, k: 2 }, env('L'));
            expect(second.kept).toBe(true);
            expect(bake).toHaveBeenCalledOnce();
            expect([...second.data]).toEqual([...first.data]);
            resetLakeNoiseTextureForTests(); // a development build keeps nothing
            await startLakeNoiseBake({ res: 4, k: 2 }, env(null));
            expect(bake).toHaveBeenCalledTimes(2);
        } finally {
            resetLakeNoiseTextureForTests();
        }
    });
});

describe('chapter 1\'s fixed arrays kept beside the world (2026-12-12)', () => {
    const request = { ...SMALL, scatter: null };
    const options = (indexedDB) => ({ indexedDB, connection: { db: null, _opening: null } });

    it('reads back the record it kept, beside the world\'s copy and the lake\'s', async () => {
        const idb = fakeIndexedDB();
        const opts = options(idb);
        await storeWorldBake('W', keptCopy(), opts);
        expect(await readStoredEarthCoreArrays(opts)).toBeNull();
        const record = {
            noise: { by: 'chunk-a', inputs: [96, 20, 1337], data: new Float32Array([0.25, 0.5]) },
            wall: { by: 'chunk-a', index: new Uint16Array([0, 1, 2]), facing: 3 },
        };
        await expect(storeEarthCoreArrays(record, opts)).resolves.toBe(true);
        const back = await readStoredEarthCoreArrays(opts);
        expect(back).toEqual(record);
        expect(back.noise.data).toBeInstanceOf(Float32Array);
        expect(back.wall.index).toBeInstanceOf(Uint16Array);
        // The world's copy is untouched, and a new world copy leaves the record where it is.
        expect(await readStoredWorldBake('W', request, opts)).not.toBeNull();
        await storeWorldBake('W2', keptCopy(), opts);
        expect(await readStoredEarthCoreArrays(opts)).toEqual(record);
        expect([...idb.stores.get('bake').keys()].sort()).toEqual(['data', 'earth-core', 'meta']);
    });

    it('never throws: a refused open reads as no record and writes nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const refused = options(fakeIndexedDB({ failOpen: true }));
        await expect(readStoredEarthCoreArrays(refused)).resolves.toBeNull();
        await expect(storeEarthCoreArrays({ noise: {} }, refused)).resolves.toBe(false);
        // What cannot be cloned is not kept.
        const opts = options(fakeIndexedDB());
        await expect(storeEarthCoreArrays({ noise: { data: () => 1 } }, opts)).resolves.toBe(false);
    });
});

describe('the board starts chapter 1\'s lake noise with the world', () => {
    it('only when chapter 1 is among the chapters built before the reveal', () => {
        const board = Object.create(OdysseyBoardController.prototype);
        Object.assign(board, {
            restrictStartupChapterLoading: false, startupChapterWindow: [6, 7, 8], backgroundChapterLoadingEnabled: true,
        });
        expect(board._startupBuildsChapter(1)).toBe(false);
        expect(board._startupBuildsChapter(7)).toBe(true);
        board.backgroundChapterLoadingEnabled = false; // no background loader: the whole journey first
        expect(board._startupBuildsChapter(1)).toBe(true);
        Object.assign(board, { restrictStartupChapterLoading: true, captureChapterIds: [1] });
        expect(board._startupBuildsChapter(1)).toBe(true);
        expect(board._startupBuildsChapter(6)).toBe(false);
    });
});
