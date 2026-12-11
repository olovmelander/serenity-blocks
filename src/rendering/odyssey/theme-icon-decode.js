/**
 * @fileoverview A theme icon made ready for a canvas draw, decoded off the page's thread.
 *
 * `image.decode()` resolves once the element could be painted, but a draw of that element into
 * a CPU canvas decodes the file again, synchronously: 2.7 ms for one 512 px icon, 160 ms for the
 * map's 63, in the middle of the map's start. `createImageBitmap(blob)` hands back decoded
 * pixels, so the same draw and read take 0.25 ms, and the pixels are the same, byte for byte
 * (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14, step 6). The file's format does not matter to
 * this path: whatever the browser decodes, it decodes on its own threads.
 *
 * The element stays as the second way in, for what the first cannot take: an SVG icon (no
 * bitmap can be made from an SVG blob) and a surface where the file cannot be fetched.
 */

const SVG_URL = /\.svg(?:[?#]|$)|^data:image\/svg/i;

/**
 * @param {string} url the icon's resolved URL
 * @param {{ fetch?: Function, createImageBitmap?: Function, Image?: Function }} [env] the page's
 *   globals (a test passes its own)
 * @returns {Promise<ImageBitmap | HTMLImageElement>} something `drawImage` takes. A bitmap has a
 *   `close()` the caller owes it once drawn; an element has none.
 */
export async function decodeThemeIcon(url, env = globalThis) {
    const canBitmap = typeof env.fetch === 'function' && typeof env.createImageBitmap === 'function';
    if (canBitmap && !SVG_URL.test(url)) {
        try {
            const response = await env.fetch(url);
            return await env.createImageBitmap(await response.blob());
        } catch {
            // Not a bitmap after all, or not fetchable here: the element reads both.
        }
    }
    const image = new env.Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
}
