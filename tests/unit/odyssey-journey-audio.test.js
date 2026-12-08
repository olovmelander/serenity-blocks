/* eslint-disable max-classes-per-file -- a small fake Web Audio graph */
/**
 * OdysseyJourneyAudio (src/audio/odyssey-journey-audio.js) plays what odyssey-sound-mix.js asks for,
 * on the effects bus: tested against a small fake Web Audio graph, with the files and renders
 * injected.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    ODYSSEY_BEDS, ODYSSEY_HOLE_TONE, ODYSSEY_ONE_SHOT_DB, OdysseyJourneyAudio, seamlessLoop,
} from '../../src/audio/odyssey-journey-audio.js';
import { createOdysseySoundMix } from '../../src/rendering/odyssey/composition/odyssey-sound-mix.js';

const dbToGain = (db) => 10 ** (db / 20);

class FakeParam {
    constructor(value) {
        this.value = value;
        this.events = [];
    }

    setTargetAtTime(value, at, tau) { this.events.push(['target', value, at, tau]); this.value = value; }

    setValueAtTime(value, at) { this.events.push(['set', value, at]); this.value = value; }

    linearRampToValueAtTime(value, at) { this.events.push(['ramp', value, at]); this.value = value; }

    cancelScheduledValues(at) { this.events.push(['cancel', at]); }
}

class FakeNode {
    constructor(context, kind) {
        this.context = context;
        this.kind = kind;
        this.outputs = new Set();
        context.nodes.push(this);
    }

    connect(node) { this.outputs.add(node); return node; }

    disconnect() { this.outputs.clear(); }
}

class FakeContext {
    constructor() {
        this.currentTime = 0;
        this.state = 'running';
        this.nodes = [];
        this.destination = new FakeNode(this, 'destination');
    }

    createGain() {
        const node = new FakeNode(this, 'gain');
        node.gain = new FakeParam(1);
        return node;
    }

    createBiquadFilter() {
        const node = new FakeNode(this, 'filter');
        node.type = 'lowpass';
        node.frequency = new FakeParam(350);
        node.Q = new FakeParam(1);
        return node;
    }

    createBufferSource() {
        const node = new FakeNode(this, 'source');
        Object.assign(node, {
            buffer: null, loop: false, started: null, stopped: null, onended: null,
        });
        node.start = (when = 0, offset = 0) => { node.started = { when, offset }; };
        node.stop = (when = 0) => { node.stopped = when; };
        return node;
    }

    sources() { return this.nodes.filter((node) => node.kind === 'source'); }
}

class FakeAudioBuffer {
    constructor({ numberOfChannels, length, sampleRate }) {
        Object.assign(this, {
            numberOfChannels, length, sampleRate, duration: length / sampleRate,
        });
        this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }

    getChannelData(channel) { return this.data[channel]; }
}

const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

function setup({ volume = 0.8 } = {}) {
    const ctx = new FakeContext();
    const bus = ctx.createGain();
    const sm = {
        audioContext: ctx,
        getToneDestination: vi.fn(() => bus),
        getSfxVolume: vi.fn(() => volume),
        canPlaySoundEffect: vi.fn(() => true),
        setMusicMuffle: vi.fn(() => true),
    };
    const files = new Map();
    const load = vi.fn(async (url) => {
        const buffer = new FakeAudioBuffer({ numberOfChannels: 2, length: 24000 * 20, sampleRate: 24000 });
        files.set(url, buffer);
        return buffer;
    });
    const render = vi.fn(async (name) => ({
        sampleRate: 16000,
        channels: [new Float32Array(1600), new Float32Array(1600)],
        loop: name.startsWith('loop:'),
    }));
    render.dispose = vi.fn();
    const audio = new OdysseyJourneyAudio(sm, { baseUrl: '/', load, render });
    return {
        ctx, bus, sm, load, render, audio, files,
    };
}

/** A mix with chapter `chapter`'s bed at `bed` (and anything else set by `more`). */
function mixWith(chapter, bed = 1, more = {}) {
    const mix = createOdysseySoundMix();
    mix.beds[chapter] = bed;
    return Object.assign(mix, more);
}

const loadedFiles = (load) => load.mock.calls.map(([url]) => url.replace('/assets/audio/odyssey/', ''));
const renderedNames = (render) => render.mock.calls.map(([name]) => name);
/** The source playing into a layer's gain (the layer by key, e.g. 'bed:1:0'). */
const layerOf = (audio, key) => [...audio.layers, audio.holeBody, audio.holeUpper].find((layer) => layer.key === key);

describe('OdysseyJourneyAudio', () => {
    beforeEach(() => vi.stubGlobal('AudioBuffer', FakeAudioBuffer));
    afterEach(() => vi.unstubAllGlobals());

    it('loads only what lies near the eye, then plays its chapter\'s bed on the effects bus', async () => {
        const {
            ctx, bus, load, render, audio,
        } = setup();
        audio.update(mixWith(1), { chapter: 1 });
        await flush();
        expect(loadedFiles(load).sort()).toEqual(['deep-ocean.mp3', 'earth-core-rumble.mp3', 'earth-core.mp3']);
        expect(renderedNames(render).sort()).toEqual(['journey:1', 'seam:1-2']);
        expect(audio.graph.master.outputs.has(bus)).toBe(true);
        audio.update(mixWith(1), { chapter: 1 });
        const layer = layerOf(audio, 'bed:1:0');
        expect(layer.source.loop).toBe(true);
        expect(layer.source.outputs.has(layer.gain)).toBe(true);
        expect(layer.gain.outputs.has(audio.graph.master)).toBe(true);
        expect(layer.gain.gain.value).toBeCloseTo(dbToGain(ODYSSEY_BEDS[1][0].db), 9);
        // Earth Core's lava over its deep rumble: two layers, each at its own level.
        const rumble = layerOf(audio, 'bed:1:1');
        expect(rumble.source.loop).toBe(true);
        expect(rumble.gain.gain.value).toBeCloseTo(dbToGain(ODYSSEY_BEDS[1][1].db), 9);
        expect(audio.graph.master.gain.value).toBeCloseTo(0.8, 9);
        // Chapter 2's bed is loaded but not playing: its level is 0.
        expect(layerOf(audio, 'bed:2:0').source).toBeNull();
        expect(ctx.sources()).toHaveLength(2);
    });

    it('follows the mix: the black hole\'s tone through its filter, and the music\'s muffle', async () => {
        const { sm, render, audio } = setup();
        const mix = mixWith(6, 0.4, { muffle: 0.7 });
        Object.assign(mix.hole, { body: 1, upper: 0.5, open: 1 });
        audio.update(mix, { chapter: 6 });
        await flush();
        expect(renderedNames(render))
            .toEqual(expect.arrayContaining(['loop:hole-body', 'loop:hole-upper', 'loop:space']));
        audio.update(mix, { chapter: 6 });
        const body = layerOf(audio, 'hole:body');
        expect(body.gain.outputs.has(audio.graph.filter)).toBe(true);
        expect(body.gain.gain.value).toBeCloseTo(dbToGain(ODYSSEY_HOLE_TONE.body.db), 9);
        expect(layerOf(audio, 'hole:upper').gain.gain.value).toBeCloseTo(0.5 * dbToGain(ODYSSEY_HOLE_TONE.upper.db), 9);
        expect(audio.graph.filter.frequency.value).toBeCloseTo(ODYSSEY_HOLE_TONE.filter[1], 6);
        expect(sm.setMusicMuffle).toHaveBeenLastCalledWith(0.7, 0.8);
        // The hole closes: its filter closes with it and the music opens.
        audio.update(mixWith(6, 0.4), { chapter: 6 });
        expect(audio.graph.filter.frequency.value).toBeCloseTo(ODYSSEY_HOLE_TONE.filter[0], 6);
        expect(sm.setMusicMuffle).toHaveBeenLastCalledWith(0, 0.8);
    });

    it('is silent through the scrub and the sweep, and loads nothing', async () => {
        const {
            sm, load, render, audio,
        } = setup();
        audio.update(mixWith(3, 1, { muffle: 0.6 }), { chapter: 3, silent: true });
        await flush();
        expect(load).not.toHaveBeenCalled();
        expect(render).not.toHaveBeenCalled();
        expect(audio.graph.master.gain.value).toBe(0);
        expect(sm.setMusicMuffle).not.toHaveBeenCalledWith(0.6, expect.anything());
    });

    it('with the effects muted: no bed and no loading, but the music still muffles under the sea', async () => {
        const {
            sm, load, render, audio,
        } = setup();
        sm.canPlaySoundEffect.mockReturnValue(false);
        audio.update(mixWith(2, 1, { muffle: 0.6 }), { chapter: 2 });
        await flush();
        expect(load).not.toHaveBeenCalled();
        expect(render).not.toHaveBeenCalled();
        expect(audio.graph.master.gain.value).toBe(0);
        expect(sm.setMusicMuffle).toHaveBeenLastCalledWith(0.6, 0.8);
        audio.playSeam('3-4');
        audio.playJourneyTone(2);
        await flush();
        expect(render).not.toHaveBeenCalled();
    });

    it('fades out and opens the music when the map is put away, and starts afresh after', async () => {
        const { ctx, sm, audio } = setup();
        audio.update(mixWith(1, 1, { muffle: 0.3 }), { chapter: 1 });
        await flush();
        audio.update(mixWith(1, 1, { muffle: 0.3 }), { chapter: 1 });
        const layer = layerOf(audio, 'bed:1:0');
        const { source, gain } = layer;
        expect(source.started).not.toBeNull();
        audio.pause();
        expect(sm.setMusicMuffle).toHaveBeenLastCalledWith(0, 0.5);
        expect(audio.graph.master.gain.value).toBe(0);
        expect(source.stopped).toBeGreaterThan(ctx.currentTime);
        expect(layer.source).toBeNull();
        // Paused: updates hold everything quiet.
        audio.update(mixWith(1), { chapter: 1 });
        expect(layer.source).toBeNull();
        audio.resume();
        audio.update(mixWith(1), { chapter: 1 });
        // A new source on a new gain: the one still fading keeps its own.
        expect(layer.source).not.toBe(source);
        expect(layer.gain).not.toBe(gain);
        expect(layer.gain.gain.value).toBeCloseTo(dbToGain(ODYSSEY_BEDS[1][0].db), 9);
        expect(audio.graph.master.gain.value).toBeCloseTo(0.8, 9);
    });

    it('plays a seam\'s swell and the setting-off bloom straight to the effects bus, once ready', async () => {
        const {
            ctx, bus, render, audio,
        } = setup();
        audio.playSeam('3-4', 0.5);
        await flush();
        // Not ready on the first ask (a crossing that came too fast): asked for, for next time.
        expect(renderedNames(render)).toEqual(['seam:3-4']);
        expect(ctx.sources()).toHaveLength(0);
        audio.playSeam('3-4', 0.5);
        const [source] = ctx.sources();
        const [gain] = source.outputs;
        expect(gain.outputs.has(bus)).toBe(true);
        expect(gain.gain.value).toBeCloseTo(dbToGain(ODYSSEY_ONE_SHOT_DB.seam) * 0.5 * 0.8, 9);
        expect(source.loop).toBe(false);
        // The breach and the plunge have none.
        audio.playSeam('2-3');
        audio.playSeam('6-7');
        audio.playJourneyTone(4);
        await flush();
        audio.playJourneyTone(4);
        expect(renderedNames(render)).toEqual(['seam:3-4', 'journey:4']);
        expect(ctx.sources()).toHaveLength(2);
        expect(ctx.sources()[1].outputs.values().next().value.gain.value)
            .toBeCloseTo(dbToGain(ODYSSEY_ONE_SHOT_DB.journey) * 0.8, 9);
    });

    it('lets go of what is no longer near, and stops what has been silent a while', async () => {
        const { audio } = setup();
        audio.update(mixWith(1), { chapter: 1, dt: 0.1 });
        await flush();
        audio.update(mixWith(1), { chapter: 1, dt: 0.1 });
        const layer = layerOf(audio, 'bed:1:0');
        expect(layer.source).not.toBeNull();
        // Travel on to chapter 5: chapter 1's bed falls silent, stops, and is let go.
        for (let i = 0; i < 300; i++) audio.update(mixWith(5, 0), { chapter: 5, dt: 0.1 });
        expect(layer.source).toBeNull();
        expect(audio.held.has('earth-core.mp3')).toBe(false);
        expect(audio.held.has('earth-core-rumble.mp3')).toBe(false);
        expect(audio.held.has('sky-drift.mp3')).toBe(true);
    });

    it('lets everything go when disposed', async () => {
        const { ctx, render, audio } = setup();
        audio.update(mixWith(1), { chapter: 1 });
        await flush();
        audio.update(mixWith(1), { chapter: 1 });
        const sources = ctx.sources();
        expect(sources.length).toBeGreaterThan(0);
        audio.dispose();
        sources.forEach((source) => expect(source.stopped).not.toBeNull());
        expect(render.dispose).toHaveBeenCalled();
        expect(audio.held.size).toBe(0);
        audio.update(mixWith(1), { chapter: 1 });
        audio.playSeam('1-2');
        expect(ctx.sources()).toHaveLength(sources.length);
    });

    it('stays quiet with no audio context at all', () => {
        const { sm, load, audio } = setup();
        sm.audioContext = null;
        expect(() => audio.update(mixWith(1, 1, { muffle: 0.5 }), { chapter: 1 })).not.toThrow();
        expect(load).not.toHaveBeenCalled();
        expect(audio.graph).toBeNull();
    });
});

describe('seamlessLoop', () => {
    it('crossfades a bed\'s head into its tail, so its last sample runs on into its first', () => {
        const rate = 1000;
        const signal = Float32Array.from({ length: 5000 }, (_, i) => Math.sin((2 * Math.PI * 3.7 * i) / rate));
        const [loop] = seamlessLoop([signal], 500);
        expect(loop).toHaveLength(4500);
        // The join is one ordinary step of the signal: the loop ends where the head left off.
        const step = Math.abs(loop[0] - loop[loop.length - 1]);
        expect(step).toBeLessThan(2 * Math.abs(signal[501] - signal[500]) + 1e-6);
        expect(loop[loop.length - 1]).toBeCloseTo(signal[499], 2);
        // Untouched away from the fade.
        expect(loop[1000]).toBe(signal[1500]);
    });
});
