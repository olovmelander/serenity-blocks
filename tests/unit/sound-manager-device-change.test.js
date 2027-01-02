/**
 * Once the music element feeds Web Audio, the analyser chain is its only way to the
 * speakers. An audio device change while the music was paused tore that chain down and
 * nothing rebuilt it on resume, so the music stayed silent until the next track
 * (audit AUDIO-01).
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { THEME_MUSIC_CATALOG, DEFAULT_MUSIC_TRACK } from '../../src/core/progression/theme-music-catalog.js';

class MusicElement {
    constructor() {
        this.src = '';
        this.paused = true;
        this.ended = false;
        this.currentTime = 0;
        this.volume = 1;
        this.load = vi.fn();
        this.addEventListener = vi.fn();
        this.removeEventListener = vi.fn();
        this.play = vi.fn(async () => { this.paused = false; this.ended = false; });
    }

    get currentSrc() { return this.src; }

    pause() { this.paused = true; }
}

function graphNode(extra = {}) {
    const outputs = new Set();
    return {
        outputs,
        connect: (target) => { outputs.add(target); return target; },
        disconnect: (target) => (target ? outputs.delete(target) : outputs.clear()),
        ...extra,
    };
}

function fakeGainNode() {
    const param = {
        value: 1,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn((value) => { param.value = value; }),
        linearRampToValueAtTime: vi.fn((value) => { param.value = value; }),
        exponentialRampToValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn((value) => { param.value = value; }),
    };
    return graphNode({ gain: param });
}

function fakeAudioContext() {
    return {
        state: 'running',
        currentTime: 0,
        sampleRate: 48000,
        destination: graphNode(),
        resume: vi.fn(async () => {}),
        createAnalyser: () => graphNode({
            fftSize: 2048, frequencyBinCount: 1024, smoothingTimeConstant: 0.8, getByteFrequencyData: () => {},
        }),
        createMediaElementSource: () => graphNode(),
    };
}

function reachesSpeakers(node, destination, seen = new Set()) {
    if (node === destination) return true;
    if (!node || seen.has(node)) return false;
    seen.add(node);
    return [...node.outputs].some((next) => reachesSpeakers(next, destination, seen));
}

function createManager() {
    const manager = new SoundManager();
    manager.songsData = THEME_MUSIC_CATALOG.map((song) => ({ ...song }));
    manager.trackNames = manager.songsData.map((song) => song.trackKey);
    manager.settingsManager = { update: vi.fn(), save: vi.fn(), get: () => ({}) };
    manager.trackFadeOutMs = 0;
    manager.trackFadeInMs = 0;
    manager.setThemeCollection({ isUnlocked: (themeId) => themeId === 'forest', subscribe: () => () => {} });
    manager.audioContext = fakeAudioContext();
    manager.musicGainNode = fakeGainNode();
    return manager;
}

beforeEach(() => {
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
        location: { href: 'https://example.test/game/index.html' },
    }));
    vi.stubGlobal('document', { getElementById: () => null });
    vi.stubGlobal('Audio', MusicElement);
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('music after an audio device change', () => {
    it('keeps focus recovery and cleanup working when device events are denied', () => {
        const doc = new EventTarget();
        vi.stubGlobal('document', Object.assign(doc, { getElementById: () => null }));
        vi.stubGlobal('navigator', {
            get mediaDevices() { throw new DOMException('Denied', 'SecurityError'); },
        });
        const manager = createManager();
        const resume = vi.spyOn(manager, 'resumeAudioContext');
        manager.bindRuntimeAudioHooks();
        manager.bindRuntimeAudioHooks();
        doc.dispatchEvent(new Event('visibilitychange'));
        expect(resume).toHaveBeenCalledOnce();
        manager.cleanup();
        doc.dispatchEvent(new Event('visibilitychange'));
        expect(resume).toHaveBeenCalledOnce();
    });

    it('detaches from the original media device list even if the browser replaces it', () => {
        vi.stubGlobal('document', Object.assign(new EventTarget(), { getElementById: () => null }));
        const list = new EventTarget();
        vi.stubGlobal('navigator', { mediaDevices: list });
        const manager = createManager();
        const change = vi.spyOn(manager, 'handleAudioDeviceChange');
        manager.bindRuntimeAudioHooks();
        list.dispatchEvent(new Event('devicechange'));
        expect(change).toHaveBeenCalledOnce();
        vi.stubGlobal('navigator', { mediaDevices: new EventTarget() });
        manager.cleanup();
        list.dispatchEvent(new Event('devicechange'));
        expect(change).toHaveBeenCalledOnce();
    });

    it.each([0, 0.2, 0.5, 0.8, 1])('applies the level %s once when the analyser attaches', (volume) => {
        const manager = createManager();
        manager.audioElement = new MusicElement();
        manager.setMusicVolume(volume);
        manager.musicGainNode.gain.value = volume;
        manager.ensureAudioAnalysisReady({ force: true });
        expect(manager.musicGainWired).toBe(true);
        expect(manager.audioElement.volume).toBe(1);
        expect(manager.musicGainNode.gain.value).toBeCloseTo(volume);
        expect(manager.audioElement.volume * manager.musicGainNode.gain.value).toBeCloseTo(volume);
    });

    it('transfers the current fade level and preserves a paused volume edit across reconnects', async () => {
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        manager.setMusicVolume(0.7);
        manager.setAudioElementVolume(0.35);
        manager.handleAudioDeviceChange();
        expect(manager._getCurrentMusicVolume()).toBeCloseTo(0.35);
        expect(manager.audioElement.volume).toBe(1);
        manager.pauseAudioElement(false);
        manager.handleAudioDeviceChange();
        manager.setMusicVolume(0.25);
        expect(await manager.resumeBackgroundMusic()).toBe(true);
        expect(manager.audioElement.volume).toBe(1);
        expect(manager.musicGainNode.gain.value).toBeCloseTo(0.25);
        expect(reachesSpeakers(manager.audioAnalyzer.mediaSourceNode, manager.audioContext.destination)).toBe(true);
    });

    it('finishes a ramp while the device is detached and resumes at the target', async () => {
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        vi.useFakeTimers();
        try {
            const fade = manager.fadeMusicVolume(0.3, 200);
            manager.audioElement.pause();
            manager.handleAudioDeviceChange();
            await vi.advanceTimersByTimeAsync(250);
            await fade;
            expect(manager.audioElement.volume).toBeCloseTo(0.3);
            expect(await manager.resumeBackgroundMusic()).toBe(true);
            expect(manager.audioElement.volume).toBe(1);
            expect(manager.musicGainNode.gain.value).toBeCloseTo(0.3);
        } finally {
            vi.useRealTimers();
        }
    });

    it('retains a direct speaker path if the gain connection fails', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        manager.audioElement = new MusicElement();
        manager.setMusicVolume(0.4);
        manager.musicGainNode.connect = () => { throw new Error('device busy'); };
        manager.ensureAudioAnalysisReady({ force: true });
        expect(manager.musicGainWired).toBe(false);
        expect(manager.audioElement.volume).toBe(0.4);
        expect(reachesSpeakers(manager.audioAnalyzer.mediaSourceNode, manager.audioContext.destination)).toBe(true);
    });

    it('reaches the speakers again when paused music resumes', async () => {
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        const source = manager.audioAnalyzer.mediaSourceNode;
        const speakers = manager.audioContext.destination;
        expect(reachesSpeakers(source, speakers)).toBe(true);

        manager.audioElement.pause();
        manager.handleAudioDeviceChange(); // say, headphones unplugged during the pause
        expect(reachesSpeakers(source, speakers)).toBe(false);

        expect(await manager.resumeBackgroundMusic()).toBe(true);
        expect(reachesSpeakers(source, speakers)).toBe(true);
    });

    it('still rebuilds at once when the change happens during playback', async () => {
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        const source = manager.audioAnalyzer.mediaSourceNode;
        manager.handleAudioDeviceChange();
        expect(reachesSpeakers(source, manager.audioContext.destination)).toBe(true);
    });

    it.each(['playing', 'paused'])('keeps %s music audible if rebuilding the analyser fails', async (state) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        const { audioContext } = manager;
        const createSource = vi.spyOn(audioContext, 'createMediaElementSource');
        const createAnalyser = vi.spyOn(audioContext, 'createAnalyser');
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        manager.setMusicVolume(0.35);
        const first = manager.audioAnalyzer;
        const source = first.mediaSourceNode;
        if (state === 'paused') manager.pauseAudioElement(false);
        createAnalyser.mockImplementation(() => { throw new Error('device busy'); });
        manager.handleAudioDeviceChange();
        if (state === 'paused') expect(await manager.resumeBackgroundMusic()).toBe(true);
        expect(manager.audioElement.paused).toBe(false);
        expect(first.disposed).toBe(true);
        expect(manager.audioAnalyzer).toBeNull();
        expect(manager.audioElement.volume).toBeCloseTo(0.35);
        expect(source.outputs).toEqual(new Set([audioContext.destination]));

        manager.ensureAudioAnalysisReady({ force: true });
        manager.setMusicVolume(0.2);
        expect(manager.audioElement.volume).toBeCloseTo(0.2);
        expect(source.outputs).toEqual(new Set([audioContext.destination]));
        createAnalyser.mockRestore();
        const restored = manager.ensureAudioAnalysisReady({ force: true });
        expect(source.outputs).toEqual(new Set([restored.analyserNode]));
        expect(createSource).toHaveBeenCalledOnce();
        expect(reachesSpeakers(source, audioContext.destination)).toBe(true);
        expect(manager.audioElement.volume).toBe(1);
        expect(manager.musicGainNode.gain.value).toBeCloseTo(0.2);
        manager.cleanup();
        expect(source.outputs.size).toBe(0);
    });

    it.each(['input', 'output'])('cleans up a broken analyser %s and keeps one audible route', (link) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        manager.audioElement = new MusicElement();
        manager.setMusicVolume(0.4);
        const { audioContext } = manager;
        const source = graphNode();
        const node = audioContext.createAnalyser();
        audioContext.createMediaElementSource = () => source;
        audioContext.createAnalyser = () => node;
        const broken = link === 'input' ? source : node;
        vi.spyOn(broken, 'connect').mockImplementationOnce(() => { throw new Error('device busy'); });
        expect(manager.ensureAudioAnalysisReady({ force: true })).toBeNull();
        expect(node.outputs.size).toBe(0);
        expect(source.outputs).toEqual(new Set([audioContext.destination]));
        expect(manager.audioElement.volume).toBeCloseTo(0.4);
        manager.cleanup();
        expect(source.outputs.size).toBe(0);
    });

    it('does not capture a native player when the analyser is unavailable on first attach', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        manager.audioElement = new MusicElement();
        manager.setMusicVolume(0.45);
        const bind = vi.spyOn(manager.audioContext, 'createMediaElementSource');
        manager.audioContext.createAnalyser = () => { throw new Error('device busy'); };
        expect(manager.ensureAudioAnalysisReady({ force: true })).toBeNull();
        expect(bind).not.toHaveBeenCalled();
        expect(manager.audioElement.volume).toBeCloseTo(0.45);
    });

    it('never doubles the output when removing a recovery route fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        const { audioContext } = manager;
        const source = manager.audioAnalyzer.mediaSourceNode;
        vi.spyOn(audioContext, 'createAnalyser').mockImplementationOnce(() => { throw new Error('device busy'); });
        manager.handleAudioDeviceChange();
        const original = source.disconnect;
        source.disconnect = (target) => {
            if (target === audioContext.destination) throw new Error('cannot disconnect');
            original(target);
        };
        expect(manager.ensureAudioAnalysisReady({ force: true })).toBeNull();
        expect(source.outputs).toEqual(new Set([audioContext.destination]));
        source.disconnect = original;
        const restored = manager.ensureAudioAnalysisReady({ force: true });
        expect(source.outputs).toEqual(new Set([restored.analyserNode]));
        expect(reachesSpeakers(source, audioContext.destination)).toBe(true);
        manager.cleanup();
        expect(source.outputs.size).toBe(0);
    });

    it.each(['gain', 'filter'])('keeps music audible when the Infinity %s link fails', async (failure) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const manager = createManager();
        manager.setTrack(DEFAULT_MUSIC_TRACK);
        await manager.trackSwitchPromise;
        const source = manager.audioAnalyzer.mediaSourceNode;
        const { destination } = manager.audioContext;
        const filter = graphNode({ frequency: fakeGainNode().gain, Q: {} });
        const broken = failure === 'filter' ? filter : manager.musicGainNode;
        const { connect } = broken;
        manager.audioContext.createBiquadFilter = () => filter;
        broken.connect = () => { throw new Error('device busy'); };
        expect(manager.setMusicMuffle(1)).toBe(false);
        expect(reachesSpeakers(source, destination)).toBe(true);
        expect(manager.musicMuffleNode).toBeNull();
        broken.connect = connect;
        expect(manager.setMusicMuffle(1)).toBe(true);
        expect(manager.musicGainNode.outputs).toEqual(new Set([filter]));
        expect(manager.setMusicMuffle(0)).toBe(true);
        manager.pauseAudioElement(false);
        expect(await manager.resumeBackgroundMusic()).toBe(true);
        expect(reachesSpeakers(source, destination)).toBe(true);
    });
});
