// @ts-check
/**
 * @fileoverview CHAPTER 1'S FIXED ARRAYS, KEPT ACROSS LAUNCHES (2026-12-12).
 *
 * Chapter 1 is built on the page's thread, before the map, at every launch, and two pieces of it
 * come out the same every time: the noise volume its lava samples (96^3 texels of seeded noise)
 * and the shaft wall's grid (39,168 samples of the rock, its triangles and its normals). They
 * were 0.05 s of every launch, with nothing else to do on that thread meanwhile.
 *
 * So the page keeps what it made, as the lake's noise is kept (odyssey-lake-noise-bake.js): one
 * record beside the world's bake in IndexedDB, read when the board starts (it lands while the
 * renderer's device is being made) and written, some seconds after a launch that had to make
 * them, when the page is idle. No worker and no second implementation: the arrays kept are the
 * ones the page's own code made, so a launch that takes them draws the same bytes.
 *
 * WHAT KEPT ARRAYS ARE GOOD FOR. Each set is kept with the URL of the chunk whose code made it
 * (`by`: a production chunk's URL names its content hash, as the world bake's key does) and with
 * the numbers it was made from; its maker takes it only when both are its own. A development
 * build keeps nothing (its module URLs do not change with the code), nor does a page that cannot
 * keep the world's bake, nor one opened with `?odysseyNoBakeCache=1`.
 *
 * THE ARRAYS ARE SHARED. What `takeKeptEarthCoreArrays` hands out is held here for the session
 * and handed to every build of the chapter (it is built again when it comes back into the
 * window), so nothing may change those arrays in place.
 */

import {
    readStoredEarthCoreArrays, storeEarthCoreArrays, worldBakeStoreAvailable,
} from '../../world/odyssey-world-bake-store.js';

/** How long after the arrays were made the page waits before it looks for an idle moment to keep them. */
const WRITE_DELAY_MS = 4000;

let PRODUCTION = false;
try {
    PRODUCTION = import.meta.env?.PROD === true;
} catch { /* no import.meta.env: not a Vite build */ }

/** `?odysseyNoBakeCache=1` keeps nothing and reads nothing, as it does for the world's bake. */
function bakeCacheDisabled() {
    try {
        const value = new URLSearchParams(globalThis.location?.search || '').get('odysseyNoBakeCache');
        return value === '1' || value === 'true';
    } catch {
        return false;
    }
}

/** A write-back the page does well after the load, when it is idle. */
function afterTheLoad(run) {
    setTimeout(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 });
        else run();
    }, WRITE_DELAY_MS);
}

/**
 * @typedef {object} KeptArraysEnv
 * @property {(url: string) => ?string} by what a chunk's arrays are kept by (null: nothing is kept)
 * @property {() => boolean} enabled whether this page keeps and reads the arrays
 * @property {() => Promise<Record<string, any>|null>} read
 * @property {(record: Record<string, any>) => Promise<boolean>} write
 * @property {(run: () => void) => void} schedule when the write is made
 */

/** @type {KeptArraysEnv} */
const PAGE_ENV = {
    by: (url) => (PRODUCTION ? String(url) : null),
    enabled: () => PRODUCTION && worldBakeStoreAvailable() && !bakeCacheDisabled(),
    read: () => readStoredEarthCoreArrays(),
    write: (record) => storeEarthCoreArrays(record),
    schedule: afterTheLoad,
};

/** @type {KeptArraysEnv} */
let env = PAGE_ENV;

/**
 * @type {{answer: Promise<void>|null, kept: Record<string, any>|null, made: Record<string, any>, writeQueued: boolean}}
 */
const state = {
    answer: null, kept: null, made: {}, writeQueued: false,
};

/**
 * What the arrays made by the chunk at `url` are kept by, or null when this page keeps none.
 * @param {string} url the maker's `import.meta.url`
 * @returns {?string}
 */
export function keptByChunk(url) {
    return env.by(url);
}

/**
 * Begin reading the kept record (once a session). Resolves when the read has answered, with
 * whatever it found held for the makers; never rejects.
 * @returns {Promise<void>}
 */
export function startEarthCoreKeptRead() {
    if (state.answer) return state.answer;
    const { read } = env;
    state.answer = env.enabled()
        ? Promise.resolve().then(read).then((record) => {
            state.kept = record && typeof record === 'object' ? record : null;
        }, () => { /* no record: the makers make their own */ })
        : Promise.resolve();
    return state.answer;
}

/**
 * The read's answer, waited for no longer than `maxWaitMs` (a database that is slow to open must
 * not hold the chapter's build: the makers then make their own, as before). Resolves at once
 * when no read was begun.
 * @param {number} [maxWaitMs]
 * @returns {Promise<void>}
 */
export function earthCoreKeptAnswer(maxWaitMs = 250) {
    if (!state.answer) return Promise.resolve();
    /** @type {Promise<void>} */
    const longEnough = new Promise((resolve) => { setTimeout(resolve, maxWaitMs); });
    return Promise.race([state.answer, longEnough]);
}

/**
 * The arrays kept under `name`, when this page holds a set made by the same code and `fits`
 * accepts it (its shape, and the numbers it was made from); null otherwise.
 * @param {string} name
 * @param {?string} by the maker's `keptByChunk(import.meta.url)`
 * @param {(kept: Record<string, any>) => boolean} fits
 * @returns {Record<string, any>|null}
 */
export function takeKeptEarthCoreArrays(name, by, fits) {
    if (by == null) return null;
    const held = state.made[name] ?? state.kept?.[name];
    return held && typeof held === 'object' && held.by === by && fits(held) ? held : null;
}

/**
 * A maker made its arrays afresh: hold them for the session's later builds and keep them for the
 * next launch (one write for everything made in a launch, after the load). Does nothing where
 * nothing is kept.
 * @param {string} name
 * @param {?string} by the maker's `keptByChunk(import.meta.url)`
 * @param {Record<string, any>} arrays the arrays and the numbers they were made from
 */
export function noteEarthCoreArrays(name, by, arrays) {
    if (by == null || !env.enabled()) return;
    state.made[name] = { ...arrays, by };
    if (state.writeQueued) return;
    state.writeQueued = true;
    const { write } = env;
    env.schedule(() => {
        state.writeQueued = false;
        const record = { ...(state.kept ?? {}), ...state.made };
        Promise.resolve().then(() => write(record)).then((kept) => {
            if (!kept) return;
            state.kept = record;
            state.made = {};
        }, () => { /* not kept: the next launch makes them again */ });
    });
}

/**
 * Tests: forget the session's arrays, and stand in for the page (`null` restores it).
 * @param {Partial<KeptArraysEnv>|null} [testEnv]
 */
export function resetEarthCoreKeptForTests(testEnv = null) {
    state.answer = null;
    state.kept = null;
    state.made = {};
    state.writeQueued = false;
    env = testEnv ? { ...PAGE_ENV, ...testEnv } : PAGE_ENV;
}
