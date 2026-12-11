// @ts-check
/**
 * @fileoverview The One World bake kept across launches (perf audit 2026-10-28).
 *
 * The boot bake (odyssey-world-bake-loader.js) is deterministic and depends only on its request
 * and on the code that runs it, yet every launch baked it again: ~3 s of CPU over four or five
 * workers on the audit's cloud runner, 37-43 MB out, on the way to the first map. This keeps the
 * landed arrays in IndexedDB under a key the loader builds from both (a production chunk's URL
 * names its content hash), so the next launch reads them instead.
 *
 * Two records in one store: `meta` (the key it was baked under, a few KB) and `data` (the arrays).
 * A read takes the meta first, so a stale copy costs a small read, not the whole copy, and the
 * loader starts its workers as soon as it knows; `data` is read only on a match. Both are written
 * in one transaction, so a reader never sees a meta without its data. Nothing here throws: any
 * failure (no IndexedDB, a full disk, another tab upgrading the database) reads as a miss or a
 * write not made, and the bake runs as it always has.
 *
 * THE FOREST IS KEPT PACKED (2026-12-11, odyssey-forest-wire.js). Its placements are 95,000 small
 * objects, and a record's read rebuilds every one on the page's thread: the read held it 85 ms
 * in a profiled launch and holds it 30 now (8 ms to read the same placements as columns, a few
 * to make the objects here, the rest the other arrays' own copy).
 * A write takes the forest in either form and keeps the packed one; a read hands back the forest
 * itself, so nothing outside this file sees the difference. A copy kept before this (the forest
 * as objects) still reads.
 */

import { isPackedZonedForest, packZonedForest, unpackZonedForest } from './odyssey-forest-wire.js';
import { BAKE_STORE as STORE, getBakeRecord as getRecord, openBakeDatabase } from './odyssey-world-bake-db.js';
import { isNoiseFieldsData } from './odyssey-world-bake-noise.js';
import { isReefData } from './odyssey-world-bake-reef.js';
import { isDrawnWaterSheets } from './odyssey-tarn-surface.js';
import { isValleyMistPlate } from './odyssey-valley-mist.js';

/**
 * Devices that report less memory keep no copy: writing one clones the whole bake once more on
 * the main thread (Chromium reports deviceMemory rounded to a power of two, capped at 8).
 */
const MIN_DEVICE_MEMORY_GB = 4;

/** @typedef {import('./odyssey-world-bake-db.js').BakeStoreOptions} BakeStoreOptions */

/**
 * Whether this page can keep a copy at all.
 * @param {{indexedDB?: unknown, deviceMemory?: unknown}} [env]
 * @returns {boolean}
 */
export function worldBakeStoreAvailable({
    indexedDB = globalThis.indexedDB,
    deviceMemory = /** @type {{deviceMemory?: number}|undefined} */ (globalThis.navigator)?.deviceMemory,
} = {}) {
    if (!indexedDB || typeof (/** @type {IDBFactory} */ (indexedDB)).open !== 'function') return false;
    return typeof deviceMemory !== 'number' || deviceMemory >= MIN_DEVICE_MEMORY_GB;
}

/** @param {unknown} value @param {number} length */
function isTyped(value, length = -1) {
    return ArrayBuffer.isView(value) && !(value instanceof DataView)
        && (length < 0 || /** @type {Uint8Array} */ (value).length === length);
}

/**
 * Whether a stored copy has the shape the board consumes for this request. The bytes are the
 * bake's; this catches a copy from an older format or a damaged record, which read as a miss.
 * @param {any} stored
 * @param {{reliefRes: number, shadowRes: number, scatter?: object|null, reef?: object|null}} request
 * @returns {boolean}
 */
export function isUsableStoredWorldBake(stored, request) {
    const { relief, textures, scatter: zoned } = stored || {};
    const { reliefRes: res, shadowRes } = request;
    if (!relief || relief.res !== res || !isTyped(relief.data, res * res * 4) || !isTyped(relief.total, res * res)
        || !Number.isFinite(relief.step) || !Number.isFinite(relief.origin)) return false;
    const sun = textures?.sunFields;
    if (!sun || sun.res !== shadowRes || !isTyped(sun.data, shadowRes * shadowRes * 4)) return false;
    // The hollows' mist plate rides on the sun's fields' record (2026-12-11). The synchronous bake
    // makes none (the world then bakes its own), so a copy without it is whole; one whose plate
    // is not a plate is damaged, and reads as a miss.
    if (sun.mist !== undefined && !isValleyMistPlate(sun.mist)) return false;
    const platesOk = ['atlas', 'detail', 'macro', 'summit']
        .every((plate) => isTyped(textures[plate]?.data) && textures[plate].data.length > 0);
    if (!platesOk) return false;
    // The drawn waters' own plates ride on the sculpt plate's record (the tarn's 2026-11-20, the
    // north lake's 2026-11-21): a copy kept before them has none, and reads as a miss.
    const watersOk = ['tarn', 'lake']
        .every((water) => isTyped(textures.summit[water]?.data) && textures.summit[water].data.length > 0);
    if (!watersOk) return false;
    // The sea's lace rides on the detail record (2026-11-21): a copy kept before it has none.
    if (!isTyped(textures.detail.lace?.data) || textures.detail.lace.data.length === 0) return false;
    // The drawn waters' sheets ride on the macro record (2026-12-11). The synchronous bake cuts
    // none (the world then cuts its own), so a copy without them is whole; one with sheets that
    // are not sheets is damaged, and reads as a miss.
    if (textures.macro.sheets !== undefined && !isDrawnWaterSheets(textures.macro.sheets)) return false;
    // The noise fields the page no longer bakes itself (2026-12-11): a copy without them, or
    // with fields of another size, reads as a miss.
    if (!isNoiseFieldsData(textures.noise)) return false;
    // The sea's reef, when the bake was asked for it (2026-12-11): a copy without it is a miss.
    if (request.reef && !isReefData(textures.reef)) return false;
    if (request.scatter) {
        if (isPackedZonedForest(zoned)) {
            const { stats, shade, floor } = zoned.rest;
            return !!stats && isTyped(shade?.data) && isTyped(floor?.data);
        }
        return !!zoned && Array.isArray(zoned.placements) && zoned.buckets instanceof Map && !!zoned.stats
            && isTyped(zoned.shade?.data) && isTyped(zoned.floor?.data);
    }
    return zoned === null;
}

/** How long a worker may take to hand the kept arrays over before the page reads them itself. */
const OFF_THREAD_READ_MS = 4000;

/** The worker that reads the kept arrays (odyssey-world-bake-store.worker.js). */
const makeReaderWorker = () => new Worker(new URL('./odyssey-world-bake-store.worker.js', import.meta.url), { type: 'module' });

/**
 * THE KEPT ARRAYS, READ BY A WORKER (2026-12-11). IndexedDB rebuilds a record on the thread that
 * asked for it, and the copy is some 40 MB: on the page that held the thread 38 ms in a profiled
 * repeat launch. A worker asks instead and moves the buffers over. Resolves the `data` record, or
 * null whenever that did not work (no Worker, a worker that failed or said nothing in time, a
 * copy that is no longer the one for `key`): the caller then reads the record itself, as it
 * always has. Never rejects.
 * @param {string} key
 * @param {{makeWorker?: () => Worker, timeoutMs?: number}} [env] seams for tests
 * @returns {Promise<any>}
 */
export function readKeptDataOffThread(key, { makeWorker = makeReaderWorker, timeoutMs = OFF_THREAD_READ_MS } = {}) {
    return new Promise((resolve) => {
        /** @type {Worker|null} */
        let worker = null;
        /** @type {ReturnType<typeof setTimeout>|undefined} */
        let timer;
        let done = false;
        const finish = (/** @type {any} */ stored) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try { worker?.terminate(); } catch { /* already gone */ }
            resolve(stored ?? null);
        };
        try {
            worker = makeWorker();
            worker.onmessage = (event) => finish(event?.data?.stage === 'data' ? event.data.stored : null);
            worker.onerror = () => finish(null);
            timer = setTimeout(() => finish(null), timeoutMs);
            worker.postMessage({ key });
        } catch {
            finish(null);
        }
    });
}

/**
 * The copy kept for `key`, or null (none, another key's, unusable, or any failure).
 * @param {string} key
 * @param {Parameters<typeof isUsableStoredWorldBake>[1]} request
 * @param {BakeStoreOptions & {onMeta?: (match: boolean) => void, readData?: ((key: string) => Promise<any>)|null}} [options]
 *   `onMeta` hears, before the arrays are read, whether a copy for this key exists; `readData`
 *   fetches the arrays some other way (readKeptDataOffThread), and when it has nothing they are
 *   read here
 * @returns {Promise<{relief: object, textures: object, scatter: object|null}|null>}
 */
export async function readStoredWorldBake(key, request, { onMeta, readData = null, ...options } = {}) {
    let told = false;
    const tell = (/** @type {boolean} */ match) => {
        if (told) return;
        told = true;
        onMeta?.(match);
    };
    try {
        const db = await openBakeDatabase(options);
        const meta = await getRecord(db, 'meta');
        const match = meta?.key === key;
        tell(match);
        if (!match) return null;
        // (What a worker hands over is checked exactly as the page's own read is.)
        const handed = readData ? await readData(key).catch(() => null) : null;
        const stored = handed ?? await getRecord(db, 'data');
        if (!isUsableStoredWorldBake(stored, request)) {
            console.warn('[world-bake] the kept copy does not fit this bake; baking afresh');
            return null;
        }
        return {
            relief: stored.relief,
            textures: stored.textures,
            scatter: isPackedZonedForest(stored.scatter) ? unpackZonedForest(stored.scatter) : stored.scatter,
        };
    } catch (error) {
        tell(false);
        console.warn('[world-bake] could not read the kept copy:', /** @type {Error} */ (error)?.message || error);
        return null;
    }
}

/**
 * Keep `bake` for `key`, replacing whatever was kept. Resolves once it is on disk.
 * @param {string} key
 * @param {{relief: object, textures: object, scatter: object|null}} bake
 * @param {BakeStoreOptions} [options]
 * @returns {Promise<boolean>} whether it was kept
 */
export async function storeWorldBake(key, bake, options = {}) {
    try {
        const db = await openBakeDatabase(options);
        // Packed already when the bake's worker sent it so; packed here otherwise (the
        // synchronous twin's forest), or kept as it is when it cannot be packed exactly.
        const forest = bake.scatter && !isPackedZonedForest(bake.scatter)
            ? packZonedForest(bake.scatter) ?? bake.scatter
            : bake.scatter;
        return await new Promise((resolve) => {
            const transaction = db.transaction(STORE, 'readwrite');
            transaction.oncomplete = () => resolve(true);
            transaction.onabort = () => resolve(false);
            transaction.onerror = () => resolve(false);
            const store = transaction.objectStore(STORE);
            store.put({
                relief: bake.relief, textures: bake.textures, scatter: forest,
            }, 'data');
            store.put({ key, savedAt: Date.now() }, 'meta');
        });
    } catch (error) {
        // DataCloneError, QuotaExceededError, no IndexedDB: the next launch bakes, as before.
        console.warn('[world-bake] could not keep the bake:', /** @type {Error} */ (error)?.message || error);
        return false;
    }
}

// ── The lake's noise, kept beside the world (perf audit 2026-10-28) ─────────────────────────────
//
// Chapter 1's lava lake samples a 128^3 noise field baked in a worker (chapter-environments/shared/
// odyssey-lake-noise-bake.js) on every launch: about as much CPU as the whole world bake on the
// audit's cloud runner, beside it at startup, and nothing waits for it, so a launch fast enough
// (the world's copy kept, say) could show the lake flat until it landed. Same database, same
// rules: a meta record read first, the data only on a match, both written in one transaction.

/**
 * The lake bake kept for `key`, or null (none, another key's, the wrong size, or any failure).
 * @param {string} key
 * @param {{res: number}} expected
 * @param {BakeStoreOptions} [options]
 * @returns {Promise<{data: Uint16Array, res: number, k: number, periodP: number, crc32: number}|null>}
 */
export async function readStoredLakeBake(key, { res }, options = {}) {
    try {
        const db = await openBakeDatabase(options);
        const meta = await getRecord(db, 'lake-meta');
        if (meta?.key !== key) return null;
        const stored = await getRecord(db, 'lake-data');
        if (!(stored?.data instanceof Uint16Array) || stored.data.length !== res * res * res || stored.res !== res
            || !Number.isFinite(stored.k) || !Number.isFinite(stored.periodP) || !Number.isFinite(stored.crc32)) {
            return null;
        }
        return {
            data: stored.data, res: stored.res, k: stored.k, periodP: stored.periodP, crc32: stored.crc32,
        };
    } catch (error) {
        console.warn('[lake-bake] could not read the kept copy:', /** @type {Error} */ (error)?.message || error);
        return null;
    }
}

/**
 * Keep the lake bake for `key`. Resolves once it is on disk.
 * @param {string} key
 * @param {{data: Uint16Array, res: number, k: number, periodP: number, crc32: number}} bake
 * @param {BakeStoreOptions} [options]
 * @returns {Promise<boolean>} whether it was kept
 */
export async function storeLakeBake(key, bake, options = {}) {
    try {
        const db = await openBakeDatabase(options);
        return await new Promise((resolve) => {
            const transaction = db.transaction(STORE, 'readwrite');
            transaction.oncomplete = () => resolve(true);
            transaction.onabort = () => resolve(false);
            transaction.onerror = () => resolve(false);
            const store = transaction.objectStore(STORE);
            store.put({
                data: bake.data, res: bake.res, k: bake.k, periodP: bake.periodP, crc32: bake.crc32,
            }, 'lake-data');
            store.put({ key, savedAt: Date.now() }, 'lake-meta');
        });
    } catch (error) {
        console.warn('[lake-bake] could not keep the bake:', /** @type {Error} */ (error)?.message || error);
        return false;
    }
}
