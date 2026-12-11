/**
 * @fileoverview The orbs' icons made into atlas layers: the worker's half.
 *
 * Every orb's window shows its theme's icon out of one array texture, a layer an icon, all of
 * one size. An icon becomes a layer by a draw into a CPU canvas and a read of its pixels. On the
 * page that was 23 ms under the profiler for the map's 60 icons, with their fetches and decodes
 * started from the page as well, in the middle of the first compiles, where the page has no
 * idle time to give (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14, step 6, eleventh part). A
 * worker has the same canvas (`OffscreenCanvas`) and the same decoder, so it makes the same
 * bytes (checked in the game: none of the 60 layers differs by a byte), and hands them over by
 * transfer.
 *
 * This module is the work itself, with the worker's globals passed in (a test passes its own).
 * theme-icon-layers.worker.js is the entry; theme-icon-atlas-fill.js is the page's half.
 */
import { decodeThemeIcon } from './theme-icon-decode.js';

/** Layers that are ready within this long of each other travel in one message. */
export const ICON_LAYER_FLUSH_MS = 24;

/**
 * One icon drawn to `size`² and read back, on a canvas that is made once and used for all.
 * @param {number} size a layer's side in pixels
 * @param {any} env the worker's globals: fetch, createImageBitmap, OffscreenCanvas
 * @returns {(url: string) => Promise<Uint8ClampedArray>} rejects where the icon cannot be made
 *   here (an SVG, a file that cannot be fetched, no canvas): the page makes that one itself
 */
export function createIconLayerMaker(size, env = globalThis) {
    let ctx = null;
    return async function layerOf(url) {
        const image = await decodeThemeIcon(url, env);
        try {
            if (!ctx) {
                const canvas = new env.OffscreenCanvas(size, size);
                ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx) throw new Error('no 2D canvas in this worker');
            }
            // The same three calls as the page's own way (LevelNodeManager), in one turn.
            ctx.clearRect(0, 0, size, size);
            ctx.drawImage(image, 0, 0, size, size);
            return ctx.getImageData(0, 0, size, size).data;
        } finally {
            image?.close?.(); // a bitmap holds its pixels until closed
        }
    };
}

/**
 * Every icon of a list made into a layer, and each told of exactly once: as pixels, or as one
 * this worker could not make.
 * @param {{ icons: Array<[string, number]>, size: number }} job `[url, layer]` pairs (absolute
 *   URLs: a worker resolves a relative one against its own file) and a layer's side
 * @param {(message: object, transfer: ArrayBuffer[]) => void} post
 *   `{ landed: [{ layer, pixels: ArrayBuffer }], refused: [layer] }` as layers come, then
 *   `{ done: true }`
 * @param {any} [env] the worker's globals
 * @returns {Promise<void>} never rejects
 */
export async function makeIconLayers({ icons, size }, post, env = globalThis) {
    const layerOf = createIconLayerMaker(size, env);
    let landed = [];
    let refused = [];
    let timer = null;
    const flush = () => {
        timer = null;
        if (!landed.length && !refused.length) return;
        const message = { landed, refused };
        const transfer = landed.map((item) => item.pixels);
        landed = [];
        refused = [];
        post(message, transfer);
    };
    await Promise.all((icons || []).map(async ([url, layer]) => {
        try {
            const pixels = await layerOf(url);
            landed.push({ layer, pixels: pixels.buffer });
        } catch {
            refused.push(layer);
        }
        if (timer === null) timer = env.setTimeout(flush, ICON_LAYER_FLUSH_MS);
    }));
    if (timer !== null) env.clearTimeout(timer);
    flush();
    post({ done: true }, []);
}
