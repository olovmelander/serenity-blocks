/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * Web Worker entry: unpacks the clouds' file (odyssey-cloud-unpack.js) off the page's thread
 * (odyssey-cloud-data.js starts it and falls back to the page's own unpacking if it fails).
 *
 * Says { ready: true } once it is up. Answers { bytes } (the file, gunzipped; its buffer
 * transferred) with { volumes } (the four grids, their buffers transferred), or, if the
 * unpacking threw, with { error, bytes }: the file handed back, so the page need not read it
 * again.
 */
import { unpackVolumesNow } from './odyssey-cloud-unpack.js';

self.onmessage = (event) => {
    const bytes = event?.data?.bytes;
    try {
        const volumes = unpackVolumesNow(bytes);
        self.postMessage({ volumes }, Object.values(volumes).map((grid) => grid.buffer));
    } catch (error) {
        self.postMessage(
            { error: String(error?.message || error), bytes },
            bytes?.buffer instanceof ArrayBuffer ? [bytes.buffer] : [],
        );
    }
};

self.postMessage({ ready: true });
