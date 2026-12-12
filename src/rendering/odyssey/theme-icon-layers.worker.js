/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * Web Worker entry: makes the orbs' icons into atlas layers (theme-icon-layers.js) off the
 * page's thread. theme-icon-atlas-fill.js starts it, and makes on the page whatever this
 * worker refuses or does not answer for.
 *
 * Takes one `{ icons: [[url, layer]…], size }`. Answers with `{ landed, refused }` messages as
 * the layers come (the pixels' buffers transferred), then `{ done: true }`.
 */
import { makeIconLayers } from './theme-icon-layers.js';

self.onmessage = (event) => {
    const { icons, size } = event?.data || {};
    makeIconLayers({ icons, size }, (message, transfer) => self.postMessage(message, transfer), self);
};
