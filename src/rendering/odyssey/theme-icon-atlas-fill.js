/**
 * @fileoverview The orbs' icons made into atlas layers: the page's half.
 *
 * Starts the worker of theme-icon-layers.js, hands it the icons, and passes on what comes back.
 * The page keeps its own way of making a layer (LevelNodeManager) for whatever the worker does
 * not deliver: an icon it refuses (an SVG, a file a worker cannot fetch), every icon where
 * there is no worker at all, and the rest of them if the worker fails or goes silent. Each icon
 * is told of exactly once, by `landed` or by `refused`.
 */

/** A worker that has said nothing for this long is given up on. */
export const ICON_WORKER_PATIENCE_MS = 8000;

function startLayersWorker() {
    if (typeof Worker === 'undefined') return null;
    try {
        return new Worker(new URL('./theme-icon-layers.worker.js', import.meta.url), { type: 'module' });
    } catch {
        return null;
    }
}

function absoluteUrl(url, base) {
    try {
        return new URL(url, base).href;
    } catch {
        return url;
    }
}

/**
 * @param {{ icons: Array<[string, number]>, size: number, base?: string }} job `[url, layer]`
 *   pairs, a layer's side in pixels, and the page's base URL (a worker resolves a relative URL
 *   against its own file, so each is made absolute here)
 * @param {{ landed: (layers: Array<{ layer: number, pixels: Uint8Array }>) => void,
 *   refused: (urls: string[]) => void }} to `landed` gets layers of exactly size² × 4 bytes;
 *   `refused` gets the URLs (as they were given) the page has to make itself
 * @param {{ startWorker?: () => any, setTimeout?: Function, clearTimeout?: Function }} [env]
 * @returns {{ stop: () => void } | null} null where no worker could be started: nothing has
 *   been told of, and the caller makes every icon itself
 */
export function fillIconAtlasOffThread({ icons, size, base }, { landed, refused }, env = {}) {
    const worker = (env.startWorker || startLayersWorker)();
    if (!worker) return null;
    const later = env.setTimeout || globalThis.setTimeout;
    const never = env.clearTimeout || globalThis.clearTimeout;
    const bytes = size * size * 4;
    /** layer → the icon's URL as given, for every icon not yet told of */
    const waiting = new Map(icons.map(([url, layer]) => [layer, url]));
    let stopped = false;
    let timer = null;
    const stop = () => {
        if (stopped) return;
        stopped = true;
        never(timer);
        worker.terminate();
    };
    /** The worker is done, failed or silent: whatever is left is the page's. */
    const finish = () => {
        if (stopped) return;
        stop();
        const rest = [...waiting.values()];
        waiting.clear();
        if (rest.length) refused(rest);
    };
    worker.onmessage = (event) => {
        if (stopped) return;
        never(timer);
        const message = event?.data || {};
        const good = [];
        const bad = [];
        (message.landed || []).forEach((item) => {
            const url = waiting.get(item?.layer);
            if (url === undefined) return;
            waiting.delete(item.layer);
            const pixels = item.pixels instanceof ArrayBuffer ? new Uint8Array(item.pixels) : null;
            if (pixels && pixels.length === bytes) good.push({ layer: item.layer, pixels });
            else bad.push(url);
        });
        (message.refused || []).forEach((layer) => {
            const url = waiting.get(layer);
            if (url === undefined) return;
            waiting.delete(layer);
            bad.push(url);
        });
        if (good.length) landed(good);
        if (bad.length) refused(bad);
        if (message.done || waiting.size === 0) finish();
        else timer = later(finish, ICON_WORKER_PATIENCE_MS);
    };
    worker.onerror = finish;
    worker.onmessageerror = finish;
    timer = later(finish, ICON_WORKER_PATIENCE_MS);
    try {
        worker.postMessage({ icons: icons.map(([url, layer]) => [absoluteUrl(url, base), layer]), size });
    } catch {
        finish();
    }
    return { stop };
}
