/* eslint-disable no-restricted-globals -- `self` is the Worker global scope */
/**
 * Web Worker entry: renders Odyssey's journey sounds (odyssey-sounds.js) off the page's thread, so
 * the map never waits on them (OdysseyJourneyAudio asks for each as the eye comes near where it
 * plays). Answers { name, sampleRate } with { name, rendered } (its channel buffers transferred;
 * null if unknown).
 */
import { renderOdysseySound } from './odyssey-sounds.js';

self.onmessage = (event) => {
    const { name, sampleRate } = event?.data || {};
    let rendered = null;
    try {
        rendered = renderOdysseySound(name, sampleRate);
    } catch {
        rendered = null;
    }
    self.postMessage({ name, rendered }, rendered ? rendered.channels.map((channel) => channel.buffer) : []);
};
