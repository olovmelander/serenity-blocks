// @ts-check
/**
 * @fileoverview THE CLOUDS' FILE, UNPACKED (2026-12-11; the arithmetic is odyssey-cloud-data.js's
 * of 2026-11-24, moved here word for word).
 *
 * clouds.dat is one gzip file of predicted planes (clouds/pack.py). This turns its bytes back
 * into the four grids the textures are made of. It is plain arithmetic with no three in it, so
 * that a worker can run it (odyssey-cloud-data.worker.js): on the page's thread it was 45-55 ms
 * of every launch, in slices between the first compiles.
 */

import { ODYSSEY_CLOUD_VOLUMES } from './odyssey-cloud-volumes.js';

/** The grid sizes of the four textures: [x, y, z, channels]. */
export function cloudGrids() {
    const { sdf, light, noise } = ODYSSEY_CLOUD_VOLUMES;
    const n = ODYSSEY_CLOUD_VOLUMES.shapes.length;
    return {
        sdf: [sdf[0], sdf[1] * n, sdf[2], 1],
        sun: [light[0], light[1] * n, light[2], 4],
        air: [light[0], light[1] * n, light[2], 4],
        billow: [noise, noise, noise, 4],
    };
}

/** What lies between two yields of the decoder, in slices of a grid (a few milliseconds' work). */
const SLICES = 12;

/**
 * One plane out of the file (clouds/pack.py): the residuals summed back along x, y and z, and its levels spread
 * over a byte. Yields now and then, so the caller can let a frame through.
 * @param {Uint8Array} bytes
 * @param {number} from where the plane begins
 * @param {number[]} size [x, y, z]
 * @param {number} levels
 * @param {Uint8Array} out where it goes
 * @param {number} channel its place in `out`'s texels
 * @param {number} channels how many a texel has
 */
export function* unpackPlane(bytes, from, [nx, ny, nz], levels, out, channel, channels) {
    const slice = nx * ny;
    const spread = Uint8Array.from({ length: levels }, (_, v) => Math.round((v * 255) / (levels - 1)));
    let before = new Uint8Array(slice);
    let here = new Uint8Array(slice);
    for (let z = 0; z < nz; z += 1) {
        const at = from + (z * slice);
        for (let y = 0; y < ny; y += 1) {
            const row = y * nx;
            let run = 0;
            for (let x = 0; x < nx; x += 1) {
                run = (run + bytes[at + row + x]) & 255;
                here[row + x] = y > 0 ? (run + here[(row - nx) + x]) & 255 : run;
            }
        }
        for (let k = 0; k < slice; k += 1) {
            here[k] = (here[k] + before[k]) & 255;
            out[(((z * slice) + k) * channels) + channel] = spread[here[k]];
        }
        const swap = before;
        before = here;
        here = swap;
        if (z % SLICES === SLICES - 1) yield;
    }
}

/**
 * Every grid out of the file's bytes, a step at a time.
 * @param {Uint8Array} bytes
 * @returns {Generator<void, Record<string, Uint8Array>>}
 */
export function* unpackVolumes(bytes) {
    if (bytes.length !== ODYSSEY_CLOUD_VOLUMES.bytes) throw new Error(`clouds.dat is ${bytes.length} bytes, its index says ${ODYSSEY_CLOUD_VOLUMES.bytes}`);
    const grids = cloudGrids();
    /** @type {Record<string, Uint8Array>} */
    const out = {};
    let from = 0;
    for (let i = 0; i < ODYSSEY_CLOUD_VOLUMES.planes.length; i += 1) {
        const [name, kept, levels] = /** @type {[string, number, number]} */ (ODYSSEY_CLOUD_VOLUMES.planes[i]);
        const [x, y, z, channels] = grids[name];
        out[name] = new Uint8Array(x * y * z * channels);
        for (let c = 0; c < kept; c += 1) {
            yield* unpackPlane(bytes, from, [x, y, z], levels, out[name], c, channels);
            from += x * y * z;
        }
    }
    return out;
}

/**
 * Every grid out of the file's bytes, in one go: a worker's way (it has no frame to let through).
 * @param {Uint8Array} bytes
 * @returns {Record<string, Uint8Array>}
 */
export function unpackVolumesNow(bytes) {
    const work = unpackVolumes(bytes);
    for (;;) {
        const step = work.next();
        if (step.done) return step.value;
    }
}
