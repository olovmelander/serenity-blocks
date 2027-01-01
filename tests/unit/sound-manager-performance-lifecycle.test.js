import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { AudioAnalyzer } from '../../src/audio/audio-analyzer.js';
import { createSoundSets, SoundEffectPlayer } from '../../src/audio/sound-effects.js';

function createAudioContext() {
    const nodes = [];
    const sources = [];
    const parameter = () => ({
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
    });
    const node = () => {
        const created = { connect: vi.fn(), disconnect: vi.fn() };
        nodes.push(created);
        return created;
    };
    const source = () => {
        const created = {
            ...node(), frequency: parameter(), start: vi.fn(), stop: vi.fn(), onended: null,
        };
        sources.push(created);
        return created;
    };
    const context = {
        currentTime: 0,
        sampleRate: 48000,
        state: 'running',
        destination: {},
        close: vi.fn().mockResolvedValue(),
        createGain: vi.fn(() => ({ ...node(), gain: parameter() })),
        createOscillator: vi.fn(source),
        createBufferSource: vi.fn(source),
        createBiquadFilter: vi.fn(() => ({ ...node(), Q: {}, frequency: parameter() })),
        createBuffer: vi.fn((channels, length, sampleRate) => {
            const data = new Float32Array(length);
            return {
                length, numberOfChannels: channels, duration: length / sampleRate, sampleRate,
                getChannelData: () => data,
            };
        }),
    };
    context.decodeAudioData = vi.fn(async () => context.createBuffer(1, 480, context.sampleRate));
    return { context, nodes, sources };
}

function createManager({ gainWired = true } = {}) {
    const audio = createAudioContext();
    const manager = new SoundManager();
    manager.musicAccess.collection = { isUnlocked: () => true };
    manager.songsData = [
        { name: 'Forest', path: '/a.mp3' },
        { name: 'Blood Moon', path: '/b.mp3' },
        { name: 'Aurora', path: '/c.mp3' },
    ];
    manager.trackNames = ['EchoesOfTheSoul', 'BloodMoon', 'Aurora'];
    manager.audioContext = audio.context;
    manager.musicGainNode = audio.context.createGain();
    manager.musicGainWired = gainWired;
    manager.getToneDestination = () => audio.context.destination;
    manager.resumeAudioContext = vi.fn();
    manager.ensureAudioAnalysisReady = vi.fn();
    return { manager, ...audio };
}

function createMusicElement(src = 'https://example.test/a.mp3') {
    return {
        src,
        get currentSrc() { return this.src; },
        volume: 1,
        paused: false,
        ended: false,
        currentTime: 10,
        pause() { this.paused = true; },
        play() { this.paused = false; return Promise.resolve(); },
        load: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    };
}

async function flushMicrotasks() {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

describe('audio cancellation, cache ownership and transient graphs', () => {
    let requests;
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', { location: { href: 'https://example.test/index.html', search: '' } });
        vi.stubGlobal('requestAnimationFrame', callback => setTimeout(() => callback(performance.now()), 16));
        vi.stubGlobal('cancelAnimationFrame', id => clearTimeout(id));
        vi.stubGlobal('Audio', class {
            constructor() { Object.assign(this, createMusicElement('')); }
        });
        requests = [];
        vi.stubGlobal('XMLHttpRequest', class {
            constructor() {
                this.status = 200;
                this.response = new ArrayBuffer(12);
                this.abort = vi.fn(() => this.onabort?.());
                requests.push(this);
            }

            open() {}

            send() {}
        });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it.each([true, false])('settles cancelled fades for WebAudio=%s without orphan scheduler work', async (gainWired) => {
        const { manager } = createManager({ gainWired });
        manager.audioElement = createMusicElement();
        const finished = vi.fn();
        const fade = manager.fadeMusicVolume(0, 2500).then(finished);
        manager.cancelMusicVolumeFade();
        await fade;
        expect(finished).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
        expect(manager.volumeFadeResolve).toBeNull();
    });

    it('replacement fade settles the old caller and allows the replacement to finish', async () => {
        const { manager } = createManager();
        manager.audioElement = createMusicElement();
        const oldFinished = vi.fn();
        const old = manager.fadeMusicVolume(0, 2500).then(oldFinished);
        const next = manager.fadeMusicVolume(0.4, 500);
        await old;
        expect(oldFinished).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(550);
        await next;
        expect(manager.musicGainNode.gain.value).toBe(0.4);
        expect(manager.volumeFadeFrame).toBeNull();
        expect(manager.volumeFadeResolve).toBeNull();
    });

    it('an immediate replacement settles the old fade and cannot be overwritten by its old completion', async () => {
        const { manager } = createManager();
        manager.audioElement = createMusicElement();
        const old = manager.fadeMusicVolume(0, 2500);
        await manager.fadeMusicVolume(0.6, 0);
        await old;
        await vi.advanceTimersByTimeAsync(3000);
        expect(manager.musicGainNode.gain.value).toBe(0.6);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['mute', 'stop', 'cleanup'])('%s during fade releases the music queue and obsolete preloader', async (action) => {
        const { manager } = createManager();
        manager.audioElement = createMusicElement();
        const preloaders = [];
        vi.stubGlobal('Audio', class {
            constructor() {
                Object.assign(this, createMusicElement(''));
                preloaders.push(this);
            }
        });
        const first = manager.playAudioFile('https://example.test/b.mp3', { trackKey: 'BloodMoon', fadeInMs: 0 });
        await flushMicrotasks();
        expect(manager.volumeFadeFrame).not.toBeNull();
        if (action === 'mute') manager.toggleMute();
        else if (action === 'stop') manager.stopBackgroundMusic();
        else manager.cleanup();
        await first;
        expect(preloaders[0].src).toBe('');
        expect(vi.getTimerCount()).toBe(0);

        if (action !== 'cleanup') {
            manager.isMuted = false;
            await manager.playAudioFile('https://example.test/c.mp3', { trackKey: 'Aurora', fadeInMs: 0 });
            expect(manager.audioElement.src).toBe('https://example.test/c.mp3');
            expect(manager.pendingTrackKey).toBeNull();
        } else {
            expect(manager.audioElement).toBeNull();
        }
    });

    it('pending play completion after cleanup does not dereference a destroyed audio element', async () => {
        const { manager } = createManager();
        manager.audioElement = createMusicElement();
        let finish;
        manager.playPromise = new Promise((resolve) => { finish = resolve; });
        const pending = manager.playPromise;
        manager.cleanup();
        finish();
        await pending;
        await flushMicrotasks();
        expect(manager.audioElement).toBeNull();
    });

    it('a newer track request cancels the obsolete fade and applies without its remaining delay', async () => {
        const { manager } = createManager();
        manager.audioElement = createMusicElement();
        const old = manager.playAudioFile('https://example.test/b.mp3', { trackKey: 'BloodMoon' });
        await flushMicrotasks();
        expect(manager.volumeFadeFrame).not.toBeNull();
        const latest = manager.playAudioFile('https://example.test/c.mp3', {
            trackKey: 'Aurora', fadeOutMs: 0, fadeInMs: 0,
        });
        await Promise.all([old, latest]);
        expect(manager.audioElement.src).toBe('https://example.test/c.mp3');
        expect(manager.pendingTrackKey).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('renders a launch sound once, at its own low rate, and plays it through the SFX bus', () => {
        const { manager, context, sources } = createManager();
        manager.playLaunchSound('warp', { volume: 0.9 });
        manager.playLaunchSound('warp', { volume: 0.9 });
        expect(context.createBuffer).toHaveBeenCalledOnce();
        expect(context.createBuffer.mock.calls[0]).toEqual([2, 6 * 24000, 24000]);
        expect(sources).toHaveLength(2);
        expect(sources[0].buffer).toBe(sources[1].buffer);
        expect(sources[0].start).toHaveBeenCalled();
        manager.playLaunchSound('no-such-sound');
        expect(sources).toHaveLength(2);
        manager.isMuted = true;
        manager.playLaunchSound('begin');
        expect(sources).toHaveLength(2);
    });

    it('prerenders the launch sounds in a worker, which the first play then uses', () => {
        const posted = [];
        const workers = [];
        vi.stubGlobal('Worker', class {
            constructor(url, options) {
                this.url = String(url);
                this.options = options;
                this.terminate = vi.fn();
                workers.push(this);
            }

            postMessage(message) { posted.push(message); }
        });
        const { manager, context } = createManager();
        manager.prewarmLaunchSounds();
        manager.prewarmLaunchSounds(); // one worker at a time
        expect(workers).toHaveLength(1);
        expect(workers[0].url).toContain('launch-sounds.worker.js');
        expect(workers[0].options).toEqual({ type: 'module' });
        expect(posted).toEqual([
            { name: 'begin', sampleRate: 24000 },
            { name: 'warp', sampleRate: 24000 },
        ]);
        const pcm = (seconds) => ({
            sampleRate: 24000,
            channels: [new Float32Array(seconds * 24000), new Float32Array(seconds * 24000)],
        });
        const warp = pcm(1);
        workers[0].onmessage({ data: { name: 'warp', rendered: warp } });
        workers[0].onmessage({ data: { name: 'begin', rendered: pcm(1) } });
        expect(workers[0].terminate).toHaveBeenCalledOnce();
        expect(manager.launchSoundWorker).toBeNull();
        manager.playLaunchSound('warp');
        // The worker's samples, not a fresh render (which would be 6 s long).
        expect(context.createBuffer.mock.calls[0]).toEqual([2, 24000, 24000]);
        // Everything prerendered: no second worker.
        manager.prewarmLaunchSounds();
        expect(workers).toHaveLength(1);
    });

    it('falls back to rendering on first play when the launch-sound worker fails', () => {
        const workers = [];
        vi.stubGlobal('Worker', class {
            constructor() {
                this.terminate = vi.fn();
                workers.push(this);
            }

            postMessage() {}
        });
        const { manager, context } = createManager();
        manager.prewarmLaunchSounds();
        workers[0].onerror(new Event('error'));
        expect(workers[0].terminate).toHaveBeenCalledOnce();
        manager.playLaunchSound('begin');
        expect(context.createBuffer.mock.calls[0]).toEqual([2, Math.round(3.2 * 24000), 24000]);
    });

    it('does not retain a one-shot when the device rejects start, and retries on a fresh source', async () => {
        const { manager, context, sources, nodes } = createManager();
        const failed = context.createBufferSource();
        failed.start.mockImplementation(() => { throw new Error('device lost'); });
        context.createBufferSource.mockReturnValueOnce(failed);
        const first = manager.playOneShotFile('clip.ogg');
        requests[0].onload();
        await first;
        expect(manager.activeAudioVoices.size).toBe(0);
        expect(failed.onended).toBeNull();
        expect(failed.disconnect).toHaveBeenCalledOnce();
        expect(nodes.at(-1).disconnect).toHaveBeenCalledOnce();
        await manager.playOneShotFile('clip.ogg');
        expect(requests).toHaveLength(1);
        expect(sources[1].start).toHaveBeenCalledOnce();
        sources[1].onended();
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('releases a simple voice if scheduling its stop fails without firing completion', () => {
        const { manager, context, nodes } = createManager();
        const oscillator = context.createOscillator();
        oscillator.stop.mockImplementationOnce(() => { throw new Error('cannot schedule'); });
        context.createOscillator.mockReturnValueOnce(oscillator);
        const complete = vi.fn();
        expect(() => manager.createTone(440, 0.1, 'sine', 0.3, complete)).not.toThrow();
        expect(oscillator.stop).toHaveBeenLastCalledWith();
        expect(oscillator.disconnect).toHaveBeenCalledOnce();
        expect(nodes.at(-1).disconnect).toHaveBeenCalledOnce();
        expect(complete).not.toHaveBeenCalled();
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('tears down a partial layered effect without disturbing a different voice or the bus', () => {
        const { manager, context, nodes, sources } = createManager();
        manager.createTone(440);
        const existing = nodes.length;
        const noise = context.createBufferSource();
        noise.start.mockImplementation(() => { throw new Error('interrupted'); });
        context.createBufferSource.mockReturnValueOnce(noise);
        expect(() => manager.createRichTone({
            oscillators: [{ freq: 330 }], filter: { frequency: 800 }, noise: { type: 'white' },
        })).not.toThrow();
        for (const node of nodes.slice(existing)) expect(node.disconnect).toHaveBeenCalledOnce();
        for (const node of nodes.slice(0, existing)) expect(node.disconnect).not.toHaveBeenCalled();
        expect(sources.at(-1).stop).toHaveBeenLastCalledWith();
        expect(manager.activeAudioVoices.size).toBe(1);
        sources[0].onended();
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('releases the partial filter and master gain when routing a layered sound fails', () => {
        const { manager, context, nodes } = createManager();
        const filter = context.createBiquadFilter();
        filter.connect.mockImplementation(() => { throw new Error('routing unavailable'); });
        context.createBiquadFilter.mockReturnValueOnce(filter);
        expect(() => manager.createRichTone({ filter: { frequency: 800 } })).not.toThrow();
        expect(filter.disconnect).toHaveBeenCalledOnce();
        expect(nodes.at(-1).disconnect).toHaveBeenCalledOnce();
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('concurrent cold one-shots share fetch/decode but retain independent playback sources', async () => {
        const { manager, context, sources } = createManager();
        const first = manager.playOneShotFile('clip.ogg');
        const second = manager.playOneShotFile('clip.ogg');
        expect(requests).toHaveLength(1);
        requests[0].onload();
        await Promise.all([first, second]);
        expect(context.decodeAudioData).toHaveBeenCalledOnce();
        expect(sources).toHaveLength(2);
        expect(sources[0]).not.toBe(sources[1]);
        expect(sources[0].buffer).toBe(sources[1].buffer);
        await manager.playOneShotFile('clip.ogg');
        expect(requests).toHaveLength(1);
        expect(context.decodeAudioData).toHaveBeenCalledOnce();
        expect(manager.oneShotLoads.size).toBe(0);
        const finish = sources[0].onended;
        finish();
        expect(manager.activeAudioVoices.size).toBe(2);
        expect(sources[0].disconnect).toHaveBeenCalled();
        manager.cleanup();
        expect(manager.oneShotBuffers.size).toBe(0);
        expect(manager.activeAudioVoices.size).toBe(0);
        expect(sources[1].stop).toHaveBeenCalled();
    });

    it('teardown aborts pending shared fetches and settles every waiter', async () => {
        const { manager, context, sources } = createManager();
        const first = manager.playOneShotFile('clip.ogg');
        const second = manager.playOneShotFile('clip.ogg');
        manager.cleanup();
        await Promise.all([first, second]);
        expect(requests[0].abort).toHaveBeenCalledOnce();
        expect(context.decodeAudioData).not.toHaveBeenCalled();
        expect(sources).toHaveLength(0);
        expect(manager.oneShotLoads.size).toBe(0);
        expect(manager.oneShotBuffers.size).toBe(0);
    });

    it('a late decode cannot refill caches or play through a replacement context after cleanup', async () => {
        const { manager, context, sources } = createManager();
        let completeDecode;
        context.decodeAudioData.mockImplementation(() => new Promise((resolve) => { completeDecode = resolve; }));
        const playing = manager.playOneShotFile('clip.ogg');
        requests[0].onload();
        await flushMicrotasks();
        manager.cleanup();
        const replacement = createAudioContext().context;
        manager.audioContext = replacement;
        completeDecode(context.createBuffer(1, 480, 48000));
        await playing;
        expect(manager.oneShotBuffers.size).toBe(0);
        expect(sources).toHaveLength(0);
        expect(replacement.createBufferSource).not.toHaveBeenCalled();
    });

    it('a failed cold load is evicted so a later retry can succeed', async () => {
        const { manager, context } = createManager();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const failed = manager.playOneShotFile('clip.ogg');
        requests[0].onerror();
        await failed;
        expect(manager.oneShotLoads.size).toBe(0);
        const retry = manager.playOneShotFile('clip.ogg');
        expect(requests).toHaveLength(2);
        requests[1].onload();
        await retry;
        expect(context.decodeAudioData).toHaveBeenCalledOnce();
    });

    it('reuses noise PCM with fresh sources/offsets and disconnects the complete rich-voice graph', () => {
        const { manager, context, sources } = createManager();
        const rich = {
            noise: { type: 'pink', gain: 0.1 }, duration: 0.2,
            envelope: { attack: 0.01, decay: 0.1, sustain: 0, release: 0.1 },
            filter: { frequency: 1000 },
            oscillators: [{ freq: 220, type: 'sine' }],
        };
        manager.createRichTone(rich);
        manager.createRichTone(rich);
        expect(context.createBuffer).toHaveBeenCalledOnce();
        const noiseSources = sources.filter(source => source.buffer);
        expect(noiseSources).toHaveLength(2);
        expect(noiseSources[0].buffer).toBe(noiseSources[1].buffer);
        expect(noiseSources[0].start.mock.calls[0][1]).toBeGreaterThanOrEqual(0);
        expect(noiseSources[0].start.mock.calls[0][1]).toBeLessThanOrEqual(noiseSources[0].buffer.duration - 0.3);
        expect(noiseSources[0].stop).toHaveBeenCalledWith(0.30000000000000004);
        expect(manager.activeAudioVoices.size).toBe(2);
        sources[0].onended();
        expect(manager.activeAudioVoices.size).toBe(2);
        sources[1].onended();
        expect(manager.activeAudioVoices.size).toBe(1);
        expect(sources[0].disconnect).toHaveBeenCalled();
        expect(sources[1].disconnect).toHaveBeenCalled();
        manager.cleanup();
        expect(manager.noiseBuffers.size).toBe(0);
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('noise cache eviction respects both the entry and PCM memory limits', () => {
        const { manager, context } = createManager();
        for (let i = 0; i < 24; i += 1) {
            context.sampleRate = 48000 + i;
            manager.getNoiseBuffer('white', 0.001);
        }
        expect(manager.noiseBuffers.size).toBeLessThanOrEqual(16);
        context.sampleRate = 48000;
        for (const duration of [4, 8, 16]) manager.getNoiseBuffer('pink', duration);
        let bytes = 0;
        for (const buffer of manager.noiseBuffers.values()) bytes += buffer.length * 4;
        expect(bytes).toBeLessThanOrEqual(4 * 1024 * 1024);
    });

    it('makes an Odyssey stinger\'s noise beds ahead: nothing sounds, and the seam that plays it makes none', () => {
        // (Perf audit 2026-12-11: a bed's first making fell in the frame that crosses into the sea.)
        const beds = [
            ['steam-quench', 2], ['surface-breach', 1], ['ridgeline-rise', 0], ['summit-liftoff', 1],
            ['atmosphere-edge', 0], ['lensing-engage', 1], ['neon-snap', 0],
        ];
        for (const [name, made] of beds) {
            const { manager, context, sources } = createManager();
            const gains = context.createGain.mock.calls.length;
            expect(manager.prepareOdysseyStinger(name), name).toBe(true);
            expect(context.createBuffer.mock.calls.length, name).toBe(made);
            expect(manager.noiseBuffers.size, name).toBe(made);
            // Nothing is built to sound, now or later.
            expect(sources, name).toHaveLength(0);
            expect(context.createGain.mock.calls.length, name).toBe(gains);
            expect(vi.getTimerCount(), name).toBe(0);
            // The seam then plays it over the beds that are there.
            manager.playOdysseyStinger(name);
            vi.advanceTimersByTime(1000);
            expect(sources.length, name).toBeGreaterThan(0);
            expect(sources.filter((source) => source.buffer).length, name).toBe(made);
            expect(context.createBuffer.mock.calls.length, name).toBe(made);
            manager.cleanup();
        }
    });

    it('makes no bed while no sound effect may play, and an unknown stinger still falls back when played', () => {
        const { manager, context } = createManager();
        manager.isMuted = true;
        expect(manager.prepareOdysseyStinger('steam-quench')).toBe(false);
        manager.isMuted = false;
        manager.audioContext = null;
        expect(manager.prepareOdysseyStinger('steam-quench')).toBe(false);
        expect(context.createBuffer).not.toHaveBeenCalled();
        manager.audioContext = context;
        manager.playLevelUp = vi.fn();
        expect(manager.prepareOdysseyStinger('no-such-stinger')).toBe(true);
        expect(manager.playLevelUp).not.toHaveBeenCalled();
        expect(context.createBuffer).not.toHaveBeenCalled();
        manager.playOdysseyStinger('no-such-stinger');
        expect(manager.playLevelUp).toHaveBeenCalledOnce();
        manager.cleanup();
    });

    it('simple tones disconnect owned nodes before invoking their completion callback', () => {
        const { manager, context, sources } = createManager();
        const finished = vi.fn();
        manager.createTone(440, 0.1, 'sine', 0.2, finished);
        const gain = context.createGain.mock.results.at(-1).value;
        sources[0].onended();
        expect(gain.disconnect).toHaveBeenCalled();
        expect(sources[0].disconnect).toHaveBeenCalled();
        expect(sources[0].disconnect).toHaveBeenCalledOnce();
        expect(gain.disconnect).toHaveBeenCalledOnce();
        expect(manager.activeAudioVoices.size).toBe(0);
        expect(finished).toHaveBeenCalledOnce();
    });

    it('cleanup cancels deferred analyser startup so it cannot recreate a context later', () => {
        const { manager } = createManager();
        manager.audioContext = null;
        window.requestIdleCallback = vi.fn(() => 42);
        window.cancelIdleCallback = vi.fn();
        manager.scheduleDeferredAudioAnalysis();
        manager.cleanup();
        expect(window.cancelIdleCallback).toHaveBeenCalledWith(42);
        expect(manager._deferredAnalysisHandle).toBeNull();
    });

    it.each(['muted', 'zero-volume'])('disabled %s effects do not allocate delayed note timers', (disabled) => {
        const { manager } = createManager();
        const tone = vi.spyOn(manager, 'createTone');
        const schedule = manager.scheduleSoundEffect.bind(manager);
        const canPlay = manager.canPlaySoundEffect.bind(manager);
        const sets = createSoundSets(tone, manager.createRichTone.bind(manager), schedule, canPlay);
        const player = new SoundEffectPlayer(sets, 'Zen', tone, null, schedule, canPlay);
        if (disabled === 'muted') manager.isMuted = true;
        else manager.setSFXVolume(0);
        for (let i = 0; i < 60; i += 1) player.playLineClear();
        player.playPerfectClear();
        expect(tone).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        expect(manager.soundEffectTimers.size).toBe(0);
    });

    it('delayed notes preserve delay ordering and use live gain/mute values at playback time', async () => {
        const { manager, context } = createManager();
        const sets = createSoundSets(
            manager.createTone.bind(manager),
            manager.createRichTone.bind(manager),
            manager.scheduleSoundEffect.bind(manager),
            manager.canPlaySoundEffect.bind(manager),
        );
        sets.Zen.lineClear();
        expect(vi.getTimerCount()).toBe(3);
        manager.setSFXVolume(0.5);
        await vi.advanceTimersByTimeAsync(0);
        expect(context.createOscillator).toHaveBeenCalledOnce();
        const noteGain = context.createGain.mock.results.at(-1).value;
        expect(noteGain.gain.setValueAtTime).toHaveBeenCalledWith(0.075, 0);
        manager.isMuted = true;
        await vi.advanceTimersByTimeAsync(80);
        expect(context.createOscillator).toHaveBeenCalledOnce();
        manager.isMuted = false;
        await vi.advanceTimersByTimeAsync(80);
        expect(context.createOscillator).toHaveBeenCalledTimes(2);
        expect(manager.soundEffectTimers.size).toBe(0);
        manager.cleanup();
    });

    it('full cleanup cancels scheduled effects before a replacement audio context can receive them', async () => {
        const { manager } = createManager();
        const tone = vi.spyOn(manager, 'createTone');
        const schedule = manager.scheduleSoundEffect.bind(manager);
        const canPlay = manager.canPlaySoundEffect.bind(manager);
        const sets = createSoundSets(tone, manager.createRichTone.bind(manager), schedule, canPlay);
        const player = new SoundEffectPlayer(sets, 'Zen', tone, null, schedule, canPlay);
        player.playPerfectClear();
        player.playLineClear();
        expect(manager.soundEffectTimers.size).toBe(9);
        manager.cleanup();
        manager.audioContext = createAudioContext().context;
        await vi.advanceTimersByTimeAsync(1000);
        expect(tone).not.toHaveBeenCalled();
        expect(manager.soundEffectTimers.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('music tones retain their independent volume even when sound effects are disabled', () => {
        const { manager, context } = createManager();
        manager.setSFXVolume(0);
        manager.createTone(440, 0.1, 'sine', 0.3, null, true);
        expect(context.createOscillator).toHaveBeenCalledOnce();
        expect(context.createGain.mock.results.at(-1).value.gain.setValueAtTime).toHaveBeenCalledWith(0.3, 0);
    });

    it('releases prerendered launch data at cleanup and ignores a retired worker', () => {
        const workers = [];
        vi.stubGlobal('Worker', function Worker() {
            this.terminate = vi.fn();
            this.postMessage = vi.fn();
            workers.push(this);
        });
        const { manager } = createManager();
        manager.prewarmLaunchSounds();
        workers[0].onmessage({ data: { name: 'warp', rendered: {} } });
        expect(manager.launchSoundPcm.size).toBe(1);
        manager.cleanup();
        expect(workers[0].terminate).toHaveBeenCalledOnce();
        expect(manager.launchSoundPcm.size).toBe(0);
        manager.prewarmLaunchSounds();
        expect(workers[1].postMessage).toHaveBeenCalledTimes(2);
        workers[0].onmessage({ data: { name: 'begin', rendered: {} } });
        expect(manager.launchSoundPcm.size).toBe(0);
        manager.cleanup();
        expect(workers[1].terminate).toHaveBeenCalledOnce();
    });

    it.each(['mute', 'zero'])('silences a playing one-shot on %s and preserves gain at play', (action) => {
        const { manager, context, sources } = createManager();
        manager.getToneDestination = SoundManager.prototype.getToneDestination;
        manager.startBackgroundMusic = vi.fn();
        context.createDynamicsCompressor = () => ({
            threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect() {}, disconnect() {},
        });
        manager.setSFXVolume(0.5);
        manager.startOneShotBuffer({}, { volume: 0.8 });
        const sourceGain = sources[0].connect.mock.calls[0][0];
        const busGain = manager.sfxBusNode.gain;
        expect(sourceGain.gain.value * busGain.value).toBeCloseTo(0.4);
        if (action === 'mute') manager.toggleMute();
        else manager.setSFXVolume(0);
        expect(sourceGain.gain.value * busGain.value).toBe(0);
        if (action === 'mute') manager.toggleMute();
        else manager.setSFXVolume(0.5);
        expect(sourceGain.gain.value * busGain.value).toBeCloseTo(0.4);
        manager.cleanup();
        expect(manager.activeAudioVoices.size).toBe(0);
    });

    it('leaves silent launch and file effects idle when the effects volume is zero', async () => {
        const { manager, sources } = createManager();
        manager.setSFXVolume(0);
        vi.stubGlobal('Worker', vi.fn());
        manager.prewarmLaunchSounds();
        expect(Worker).not.toHaveBeenCalled();
        manager.oneShotBuffers.set('launch:warp', {});
        manager.playLaunchSound('warp');
        const player = manager.playOneShotFile('clip.ogg');
        expect(sources).toHaveLength(0);
        expect(requests).toHaveLength(0);
        expect(manager.resumeAudioContext).not.toHaveBeenCalled();
        await player;
    });
});

describe('AudioAnalyzer energy sampling', () => {
    it('retains frequency energy/envelope extraction without copying an unused waveform', () => {
        const analyserNode = {
            frequencyBinCount: 1024,
            connect: vi.fn(), disconnect: vi.fn(),
            getByteFrequencyData: vi.fn(data => data.fill(128)),
            getByteTimeDomainData: vi.fn(),
        };
        const context = {
            sampleRate: 48000,
            destination: {},
            createAnalyser: () => analyserNode,
            createMediaElementSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
        };
        const analyser = new AudioAnalyzer(context, { paused: false, ended: false });
        const frequencyData = analyser.frequencyData;
        const snapshot = analyser.update(1 / 60);
        const expected = (128 / 255) * (1 - Math.exp(-14 / 60));
        expect(snapshot.bassEnergy).toBeCloseTo(expected);
        expect(snapshot.overallEnergy).toBeCloseTo(expected);
        analyser.update(1 / 60);
        expect(analyser.frequencyData).toBe(frequencyData);
        expect(analyserNode.getByteFrequencyData).toHaveBeenCalledTimes(2);
        expect(analyserNode.getByteTimeDomainData).not.toHaveBeenCalled();
        analyser.dispose();
    });
});
