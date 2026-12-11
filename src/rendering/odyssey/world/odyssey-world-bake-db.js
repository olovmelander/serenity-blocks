// @ts-check
/**
 * @fileoverview The kept world bake's database, bare: its name, its one store, how a connection
 * is opened and its records read. Apart from odyssey-world-bake-store.js so that the worker which
 * reads the kept arrays off the page's thread (odyssey-world-bake-store.worker.js) loads this and
 * nothing of the world.
 */

import { openDatabaseOnce } from '../../../utils/indexed-db-open.js';

export const BAKE_DB_NAME = 'serenity-blocks-odyssey-world';
export const BAKE_DB_VERSION = 1;
export const BAKE_STORE = 'bake';

/** @typedef {{db: IDBDatabase | null, _opening?: Promise<void> | null}} BakeConnection */

/**
 * One connection for this thread (the page's, or a worker's own), shared by every read and write.
 * @type {BakeConnection}
 */
const threadConnection = { db: null, _opening: null };

/**
 * @typedef {object} BakeStoreOptions
 * @property {IDBFactory} [indexedDB]
 * @property {BakeConnection} [connection] where the open connection lives (tests pass their own)
 */

/**
 * @param {BakeStoreOptions} [options]
 * @returns {Promise<IDBDatabase>}
 */
export async function openBakeDatabase({ indexedDB = globalThis.indexedDB, connection = threadConnection } = {}) {
    await openDatabaseOnce(connection, {
        name: BAKE_DB_NAME,
        version: BAKE_DB_VERSION,
        indexedDB,
        upgrade: (event) => {
            const db = /** @type {IDBOpenDBRequest} */ (event.target).result;
            if (!db.objectStoreNames.contains(BAKE_STORE)) db.createObjectStore(BAKE_STORE);
        },
    });
    if (!connection.db) throw new Error(`${BAKE_DB_NAME}: no connection`);
    return connection.db;
}

/**
 * @param {IDBDatabase} db
 * @param {string} id
 * @returns {Promise<any>}
 */
export function getBakeRecord(db, id) {
    return new Promise((resolve, reject) => {
        const request = db.transaction(BAKE_STORE, 'readonly').objectStore(BAKE_STORE).get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * The arrays kept for `key`, read in the transaction that checks the key: the `data` record when
 * the `meta` record still names `key`, null when it names another (or there is none). A copy
 * written between a reader's look at the meta and its read of the arrays is then never taken
 * for the one it asked for.
 * @param {IDBDatabase} db
 * @param {string} key
 * @returns {Promise<any>}
 */
export function getBakeDataFor(db, key) {
    return new Promise((resolve, reject) => {
        const store = db.transaction(BAKE_STORE, 'readonly').objectStore(BAKE_STORE);
        const meta = store.get('meta');
        meta.onerror = () => reject(meta.error);
        meta.onsuccess = () => {
            if (meta.result?.key !== key) {
                resolve(null);
                return;
            }
            const data = store.get('data');
            data.onerror = () => reject(data.error);
            data.onsuccess = () => resolve(data.result ?? null);
        };
    });
}

/**
 * Every buffer a value holds, each once: for a message's transfer list, so the arrays are moved
 * to the other thread and not copied. Walks plain objects, arrays, maps and sets.
 * @param {unknown} value
 * @returns {ArrayBuffer[]}
 */
export function transferableBuffers(value) {
    /** @type {Set<ArrayBuffer>} */
    const buffers = new Set();
    const seen = new Set();
    const walk = (/** @type {any} */ item) => {
        if (!item || typeof item !== 'object' || seen.has(item)) return;
        seen.add(item);
        if (ArrayBuffer.isView(item)) {
            if (item.buffer instanceof ArrayBuffer) buffers.add(item.buffer);
        } else if (item instanceof ArrayBuffer) {
            buffers.add(item);
        } else if (item instanceof Map) {
            item.forEach((v, k) => { walk(k); walk(v); });
        } else if (item instanceof Set || Array.isArray(item)) {
            item.forEach(walk);
        } else {
            Object.values(item).forEach(walk);
        }
    };
    walk(value);
    return [...buffers];
}
