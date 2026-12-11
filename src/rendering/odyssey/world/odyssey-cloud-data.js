import * as THREE from 'three/webgpu';
import { ODYSSEY_CLOUD_VOLUMES } from './odyssey-cloud-volumes.js';
import { cloudGrids, unpackVolumes } from './odyssey-cloud-unpack.js';

/**
 * THE CLOUDS' VOLUMES (2026-11-24): sculpted and lit by scripts/blender/odyssey/odyssey_clouds.py, one gzip
 * file of predicted planes (clouds/pack.py). Four 3D textures come out of it:
 *   sdf     every shape's distance field, stacked along y (R8)
 *   sun     the sun's light inside each shape, for four turns of it (RGBA8)
 *   air     the sky's light, the ground's, and how deep in the body a place is (RGBA8)
 *   billow  the tiling noise that carves their skins (RGBA8)
 */

const URL_DATA = new URL('../assets/clouds/clouds.dat', import.meta.url).href;

export const CLOUD_VOLUMES = Object.freeze(ODYSSEY_CLOUD_VOLUMES);
export const CLOUD_SHAPES = Object.freeze(ODYSSEY_CLOUD_VOLUMES.shapes);

const byId = new Map(CLOUD_SHAPES.map((s, i) => [s.id, i]));
/** The shape's place in the atlas, or -1. */
export function cloudShapeIndex(id) {
    return byId.get(id) ?? -1;
}

// (The file's arithmetic lives in odyssey-cloud-unpack.js, where a worker can reach it.)
export { cloudGrids, unpackPlane, unpackVolumes } from './odyssey-cloud-unpack.js';

function volume([x, y, z, c], repeat) {
    // A one-cell placeholder until the file lands: the material is off until then.
    const tex = new THREE.Data3DTexture(new Uint8Array(c), 1, 1, 1);
    tex.format = c === 1 ? THREE.RedFormat : THREE.RGBAFormat;
    tex.type = THREE.UnsignedByteType;
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    const wrap = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    tex.wrapR = wrap;
    tex.userData.full = [x, y, z];
    tex.needsUpdate = true;
    return tex;
}

/** The file's bytes, gunzipped (the fetch and the gunzip are the browser's own threads'). */
async function readBytes(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    let bytes = new Uint8Array(await res.arrayBuffer());
    // A server may have undone the gzip on the way (Content-Encoding): the magic tells.
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return bytes;
}

/** Unpacked on this thread, a few milliseconds at a time: the way without a worker. */
async function unpackHere(bytes) {
    const work = unpackVolumes(bytes);
    for (;;) {
        const step = work.next();
        if (step.done) return step.value;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => { setTimeout(resolve, 0); });
    }
}

/** How long the worker has to answer before the page unpacks the file itself (a healthy one takes 0.1 s). */
const WORKER_PATIENCE_MS = 8000;

/**
 * THE UNPACKING HAS A WORKER (2026-12-11). Unpacking the file is 45-55 ms of arithmetic, and on
 * the page's thread it ran in slices between the map's first compiles, at every launch. A worker
 * does it now: it is started as the file is asked for, so that it is up when the bytes are, and
 * the bytes and the four grids change hands by transfer, not by copy. The page still fetches and
 * gunzips (both are the browser's own threads' work, and a page's fetch is the one known to
 * reach the file on every host the game runs on).
 * @returns {{ unpack: (bytes: Uint8Array) => Promise<Record<string, Uint8Array>>, stop: () => void } | null}
 *   null where there is no worker to be had
 */
function startUnpackWorker() {
    if (typeof Worker === 'undefined') return null;
    let worker = null;
    try {
        worker = new Worker(new URL('./odyssey-cloud-data.worker.js', import.meta.url), { type: 'module' });
    } catch {
        return null;
    }
    let up = null;
    let answer = null;
    const ready = new Promise((resolve, reject) => { up = { resolve, reject }; });
    // (It may fail before anybody waits for it: the waiter is told then, not the console.)
    ready.catch(() => {});
    worker.onmessage = (event) => {
        const msg = event?.data || {};
        if (msg.ready) { up.resolve(); return; }
        if (!answer) return;
        if (msg.volumes) answer.resolve(msg.volumes);
        else answer.reject(Object.assign(new Error(msg.error || 'the worker sent no volumes'), { bytes: msg.bytes }));
    };
    worker.onerror = (event) => {
        const error = new Error(event?.message || 'the clouds\' worker failed');
        up.reject(error);
        answer?.reject(error);
    };
    return {
        unpack(bytes) {
            let timer = null;
            const late = new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('the clouds\' worker did not answer')), WORKER_PATIENCE_MS);
            });
            const done = ready.then(() => new Promise((resolve, reject) => {
                answer = { resolve, reject };
                worker.postMessage({ bytes }, [bytes.buffer]);
            }));
            return Promise.race([done, late]).finally(() => clearTimeout(timer));
        },
        stop() {
            worker.terminate();
        },
    };
}

/**
 * The four grids out of the file: unpacked by a worker, or by the page where there is none or
 * it fails (as before the worker: the clouds then come a little later, and no less whole).
 */
async function readVolumes(url) {
    const worker = startUnpackWorker();
    try {
        let bytes = await readBytes(url);
        if (worker) {
            try {
                return await worker.unpack(bytes);
            } catch (error) {
                const why = error?.message || error;
                console.warn('[OdysseyClouds] the worker did not unpack the volumes, the page does:', why);
                // The worker hands the file back when it can. Otherwise the bytes went with it
                // (a transfer empties the sender's array) and the file is read again.
                const handedBack = error?.bytes;
                if (handedBack?.byteLength) bytes = handedBack;
                else if (!bytes.byteLength) bytes = await readBytes(url);
            }
        }
        return await unpackHere(bytes);
    } finally {
        worker?.stop();
    }
}

/**
 * The four textures, filled when the file lands. No browser (the unit tests build the world in node): no fetch.
 * @param {object} [opts]
 * @param {boolean} [opts.load]
 * @param {() => void} [opts.onReady]
 */
export function createCloudTextures({ load = true, onReady = null } = {}) {
    const grids = cloudGrids();
    const out = {
        sdf: volume(grids.sdf, false),
        sun: volume(grids.sun, false),
        air: volume(grids.air, false),
        billow: volume(grids.billow, true),
    };
    const state = {
        ready: false, disposed: false, error: null, sdf: null,
    };
    if (load && typeof fetch === 'function' && typeof DecompressionStream === 'function' && typeof document !== 'undefined') {
        readVolumes(URL_DATA).then((volumes) => {
            if (state.disposed) return;
            Object.entries(volumes).forEach(([name, data]) => {
                const tex = out[name];
                const [x, y, z] = tex.userData.full;
                tex.dispose();
                tex.image = {
                    data, width: x, height: y, depth: z,
                };
                tex.needsUpdate = true;
            });
            // (The shadows read the shapes themselves: odyssey-cloud-shadows.js.)
            state.sdf = volumes.sdf;
            state.ready = true;
            onReady?.();
        }).catch((error) => {
            state.error = error;
            console.warn('[OdysseyClouds] volumes not loaded:', error?.message || error);
        });
    }
    return {
        ...out,
        state,
        dispose() {
            state.disposed = true;
            Object.values(out).forEach((tex) => tex.dispose());
        },
    };
}
