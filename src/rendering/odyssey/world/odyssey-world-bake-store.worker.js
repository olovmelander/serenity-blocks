/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * THE KEPT WORLD BAKE'S ARRAYS, READ OFF THE PAGE'S THREAD (2026-12-11).
 *
 * A repeat launch reads the bake it kept (odyssey-world-bake-store.js): some 40 MB of arrays.
 * IndexedDB hands a record to whoever asked by rebuilding it on that thread, and on the page that
 * held the thread 38 ms in a profiled launch, while the renderer and chapter 1 were being made.
 * So this worker asks instead: the record is rebuilt here, and its buffers are then moved to the
 * page, not copied. The page has already read the small `meta` record itself (it must know at
 * once whether to start baking), and it checks what arrives exactly as it checks its own read.
 *
 * It loads the database's bare module and nothing of the world, so it is small and starts fast.
 *
 * Protocol: page → { key }.
 *           worker → { stage: 'data', stored } (the record, or null when the copy is no longer
 *                    the one for `key`), with every buffer in the transfer list,
 *                    or { stage: 'error', message }.
 */

import { getBakeDataFor, openBakeDatabase, transferableBuffers } from './odyssey-world-bake-db.js';

self.onmessage = async (event) => {
    try {
        const db = await openBakeDatabase();
        const stored = await getBakeDataFor(db, event?.data?.key);
        self.postMessage({ stage: 'data', stored }, stored ? transferableBuffers(stored) : []);
    } catch (error) {
        self.postMessage({ stage: 'error', message: String(/** @type {Error} */ (error)?.message || error) });
    }
};
