import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { applyOdysseyChapterMusic } from '../../src/core/game-modes/odyssey-audio-policy.js';

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
    return { promise, resolve, reject };
}

class MusicElement {
    constructor(src = '') {
        this.src = src;
        this.paused = !src;
        this.ended = false;
        this.volume = 1;
        this.currentTime = 0;
        this.load = vi.fn();
        this.addEventListener = vi.fn();
        this.removeEventListener = vi.fn();
        this.play = vi.fn(async () => { this.paused = false; });
    }

    get currentSrc() { return this.src; }

    pause() { this.paused = true; }
}

function createManager() {
    const manager = new SoundManager();
    manager.musicAccess.collection = { isUnlocked: () => true };
    manager.trackNames = ['EchoesOfTheSoul', 'BloodMoon', 'Aurora'];
    manager.songsData = manager.trackNames.map((name) => ({ name, path: `/${name}.mp3` }));
    manager.musicTrack = 'EchoesOfTheSoul';
    manager.audioElement = new MusicElement('https://example.test/EchoesOfTheSoul.mp3');
    manager.audioContext = { currentTime: 0 };
    manager.musicGainWired = true;
    manager.musicGainNode = {
        gain: {
            value: 1,
            cancelScheduledValues: vi.fn(),
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
        },
    };
    manager.ensureAudioAnalysisReady = vi.fn();
    return manager;
}

async function flushMicrotasks() {
    for (let index = 0; index < 20; index += 1) await Promise.resolve();
}

describe('music playback readiness without waiting for fade completion', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', {
            location: { href: 'https://example.test/index.html' }, dispatchEvent: vi.fn(),
        });
        vi.stubGlobal('Audio', MusicElement);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it.each(['natural', 'fade', 'paused', 'stopped', 'replaced', 'resumed'])(
        'accepts completion only from the selected, active source (%s)',
        async (phase) => {
            vi.stubGlobal('document', { getElementById: () => null });
            const manager = createManager();
            const advance = vi.spyOn(manager, 'nextTrack');
            const element = manager.audioElement;
            element.play.mockImplementation(async () => {
                element.ended = false;
                element.paused = false;
            });
            if (phase === 'fade') {
                manager.setTrack('BloodMoon');
                await flushMicrotasks();
                expect(manager.getActualTrackKey()).toBe('EchoesOfTheSoul');
            }
            if (phase === 'paused' || phase === 'resumed') manager.pauseAudioElement(false);
            if (phase === 'resumed') await manager.resumeBackgroundMusic();
            if (phase === 'stopped') manager.stopBackgroundMusic();
            if (phase === 'replaced') manager.audioElement = new MusicElement(element.src);
            element.paused = true;
            element.ended = true;
            manager.onAudioEnded({ target: element });
            await vi.advanceTimersByTimeAsync(6000);
            await manager.trackSwitchPromise;
            const genuine = phase === 'natural' || phase === 'resumed';
            expect(advance).toHaveBeenCalledTimes(genuine ? 1 : 0);
            const expected = genuine || phase === 'fade' ? 'BloodMoon' : 'EchoesOfTheSoul';
            expect(manager.musicTrack).toBe(expected);
            expect(manager.getActualTrackKey()).toBe(expected);
            expect(manager.isMusicPlaying()).toBe(!['paused', 'stopped'].includes(phase));
            expect(vi.getTimerCount()).toBe(0);
        },
    );

    it('keeps an already playing selected track uninterrupted', async () => {
        const manager = createManager();
        const switchTrack = vi.spyOn(manager, 'playAudioFile');
        await manager.ensureTrackPlaybackSynced({ waitForFade: false, force: true });
        expect(switchTrack).not.toHaveBeenCalled();
        expect(manager.audioElement.play).not.toHaveBeenCalled();
        expect(manager.isTrackActuallyPlaying('EchoesOfTheSoul')).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['queued', 'fading', 'element', 'silent'])(
        'cancels the obsolete switch when the latest selection needs no new playback (%s)',
        async (phase) => {
            vi.stubGlobal('document', { getElementById: () => null });
            const manager = createManager();
            if (phase === 'element') {
                manager.musicGainWired = false;
                vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(() => fn(performance.now()), 16));
                vi.stubGlobal('cancelAnimationFrame', clearTimeout);
            }
            manager.setMusicVolume(0.6);
            manager.audioElement.currentTime = 28;
            expect(manager.setTrack('BloodMoon')).toBe(true);
            const readiness = manager.ensureTrackPlaybackSynced({ waitForFade: false });
            if (phase !== 'queued') {
                await vi.advanceTimersByTimeAsync(128);
                expect(manager.volumeFadeFrame).not.toBeNull();
                if (phase === 'element') expect(manager.audioElement.volume).toBeLessThan(0.6);
                else manager.musicGainNode.gain.value = 0.45;
            }
            const name = phase === 'silent' ? 'Aurora' : 'EchoesOfTheSoul';
            expect(manager.setTrack(name, { play: phase !== 'silent' })).toBe(true);
            await vi.advanceTimersByTimeAsync(5000);
            await Promise.all([readiness, manager.trackSwitchPromise]);
            expect(manager.musicTrack).toBe(name);
            expect(manager.getActualTrackKey()).toBe('EchoesOfTheSoul');
            expect(manager.audioElement.play).not.toHaveBeenCalled();
            expect(manager.audioElement.currentTime).toBe(28);
            expect(manager._getCurrentMusicVolume()).toBeCloseTo(0.6);
            expect(manager.pendingTrackKey).toBeNull();
            expect(manager.volumeFadeFrame).toBeNull();
            expect(vi.getTimerCount()).toBe(0);
        },
    );

    it('allows readiness at playback while retaining the complete fade for default callers', async () => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        const readiness = vi.fn();
        const fadeFinished = vi.fn();
        const prepared = manager.ensureTrackPlaybackSynced({ waitForFade: false }).then(readiness);
        const full = manager.ensureTrackPlaybackSynced().then(fadeFinished);
        await flushMicrotasks();
        expect(readiness).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(2550);
        await prepared;
        expect(manager.isTrackActuallyPlaying('BloodMoon')).toBe(true);
        expect(readiness).toHaveBeenCalledOnce();
        expect(fadeFinished).not.toHaveBeenCalled();
        expect(manager.pendingTrackKey).toBe('BloodMoon');
        expect(manager.volumeFadeFrame).not.toBeNull();
        // Another readiness waiter during the fade joins the same played source.
        await manager.ensureTrackPlaybackSynced({ waitForFade: false });
        expect(manager.audioElement.play).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(2050);
        await full;
        expect(fadeFinished).toHaveBeenCalledOnce();
        expect(manager.pendingTrackKey).toBeNull();
        expect(manager.pendingTrackPlayback).toBeNull();
        expect(manager.musicGainNode.gain.value).toBe(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('does not confuse loaded media or a pending play request with playback', async () => {
        const manager = createManager();
        const play = deferred();
        manager.audioElement.play.mockImplementation(() => play.promise.then(() => {
            manager.audioElement.paused = false;
        }));
        manager.musicTrack = 'BloodMoon';
        manager.trackFadeOutMs = 0;
        const readiness = vi.fn();
        const prepared = manager.ensureTrackPlaybackSynced({ waitForFade: false }).then(readiness);
        await flushMicrotasks();
        expect(manager.audioElement.src).toBe('https://example.test/BloodMoon.mp3');
        expect(manager.audioElement.play).toHaveBeenCalledOnce();
        expect(readiness).not.toHaveBeenCalled();
        play.resolve();
        await prepared;
        expect(manager.isTrackActuallyPlaying('BloodMoon')).toBe(true);
        expect(manager.pendingTrackKey).toBe('BloodMoon');
        await vi.advanceTimersByTimeAsync(2050);
        await manager.trackSwitchPromise;
    });

    it.each([true, false])('never resurrects a superseded selection (waitForFade=%s)', async (waitForFade) => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        const oldSwitch = manager.startBackgroundMusic();
        const prepared = manager.ensureTrackPlaybackSynced({ waitForFade });
        await flushMicrotasks();
        manager.musicTrack = 'Aurora';
        const latest = manager.startBackgroundMusic({ fadeOutMs: 0, fadeInMs: 0 });
        await Promise.all([prepared, oldSwitch, latest]);
        expect(manager.isTrackActuallyPlaying('Aurora')).toBe(true);
        expect(manager.audioElement.play).toHaveBeenCalledOnce();
        expect(manager.trackRequestToken).toBe(2);
        expect(manager.pendingTrackPlayback).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['stopBackgroundMusic', 'cleanup', 'toggleMute'])('settles waiting readiness on %s without restarting audio', async (action) => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        const switching = manager.startBackgroundMusic();
        const prepared = manager.ensureTrackPlaybackSynced({ waitForFade: false });
        const element = manager.audioElement;
        await flushMicrotasks();
        manager[action]();
        await Promise.all([prepared, switching]);
        expect(element.play).not.toHaveBeenCalled();
        expect(manager.pendingTrackPlayback).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    function stallPlayback(manager) {
        const held = deferred();
        manager.trackFadeOutMs = 0;
        manager.trackFadeInMs = 0;
        const element = manager.audioElement;
        element.play.mockImplementationOnce(() => {
            // Browsers can clear paused before play() actually resolves.
            element.paused = false;
            return held.promise;
        });
        return held;
    }

    it('starts a new track without waiting for an obsolete play request to settle', async () => {
        const manager = createManager();
        const held = stallPlayback(manager);
        manager.musicTrack = 'BloodMoon';
        const first = manager.startBackgroundMusic();
        await flushMicrotasks();
        const ready = vi.fn();
        const waiting = manager.ensureTrackPlaybackSynced().then(ready);
        expect(manager.audioElement.play).toHaveBeenCalledOnce();
        manager.musicTrack = 'Aurora';
        const latest = manager.startBackgroundMusic();
        await flushMicrotasks();
        expect(ready).toHaveBeenCalledOnce();
        expect(manager.isTrackActuallyPlaying('Aurora')).toBe(true);
        held.reject(new Error('Old media failed after the switch'));
        await Promise.all([first, waiting, latest]);
        expect(manager.isTrackActuallyPlaying('Aurora')).toBe(true);
        expect(window.dispatchEvent).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    const interrupts = ['stopBackgroundMusic', 'cleanup', 'toggleMute', 'pauseAudioElement'];
    it.each(interrupts)('interrupts a stalled play request immediately on %s', async (action) => {
        const manager = createManager();
        const held = stallPlayback(manager);
        const element = manager.audioElement;
        manager.musicTrack = 'BloodMoon';
        const done = vi.fn();
        const switching = manager.startBackgroundMusic().then(done);
        await flushMicrotasks();
        expect(element.paused).toBe(false);
        const stopping = manager[action](false);
        await flushMicrotasks();
        expect(done).toHaveBeenCalledOnce();
        expect(element.paused).toBe(true);
        expect(manager.pendingTrackKey).toBeNull();
        expect(manager.playPromise).toBeNull();
        held.resolve();
        await Promise.all([switching, stopping]);
        expect(element.paused).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps an explicit pause in force through a pending selection fade', async () => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        const switching = manager.startBackgroundMusic();
        await flushMicrotasks();
        await manager.pauseAudioElement(false);
        await vi.advanceTimersByTimeAsync(5000);
        await switching;
        expect(manager.audioElement.paused).toBe(true);
        expect(manager.audioElement.play).not.toHaveBeenCalled();
        expect(manager.pendingTrackKey).toBeNull();
        manager.trackFadeInMs = 0;
        expect(await manager.resumeBackgroundMusic()).toBe(true);
        expect(manager.getActualTrackKey()).toBe('BloodMoon');
    });

    it('bounds a stalled mode start, reports once and allows a later retry', async () => {
        const manager = createManager();
        const held = stallPlayback(manager);
        const report = vi.spyOn(manager, 'emitMusicPlaybackError').mockImplementation(() => {});
        manager.musicTrack = 'BloodMoon';
        const switching = manager.startBackgroundMusic();
        await flushMicrotasks();
        const ready = vi.fn();
        const start = manager.ensureTrackPlaybackSynced({ reason: 'mode-start', force: true }).then(ready);
        await vi.advanceTimersByTimeAsync(5000);
        expect(ready).toHaveBeenCalledOnce();
        expect(manager.audioElement.paused).toBe(true);
        expect(manager.audioElement.play).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            reason: 'playback-timeout', trackKey: 'BloodMoon',
        }));
        await manager.startBackgroundMusic();
        held.resolve();
        await Promise.all([switching, start]);
        expect(manager.isTrackActuallyPlaying('BloodMoon')).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('settles a stalled resume as false when stopped', async () => {
        const manager = createManager();
        const held = stallPlayback(manager);
        const done = vi.fn();
        const resumed = manager.resumeBackgroundMusic().then(done);
        await flushMicrotasks();
        manager.stopBackgroundMusic();
        await flushMicrotasks();
        expect(done).toHaveBeenCalledExactlyOnceWith(false);
        held.resolve();
        await resumed;
        expect(manager.isMusicPlaying()).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('settles failed playback and retains the existing recovery and error reporting path', async () => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        manager.trackFadeOutMs = 0;
        manager.audioElement.play.mockRejectedValue(new Error('Unsupported media'));
        const report = vi.spyOn(manager, 'emitMusicPlaybackError').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        await manager.ensureTrackPlaybackSynced({ waitForFade: false });
        await manager.trackSwitchPromise;
        expect(manager.audioElement.play).toHaveBeenCalledTimes(2);
        expect(manager.isMusicPlaying()).toBe(false);
        expect(report).toHaveBeenCalledOnce();
        expect(manager.pendingTrackPlayback).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('reports readiness after successful fallback playback without leaking a failed first attempt', async () => {
        const manager = createManager();
        manager.musicTrack = 'BloodMoon';
        manager.trackFadeOutMs = 0;
        manager.audioElement.play.mockRejectedValueOnce(new Error('Initial playback failure'));
        await manager.ensureTrackPlaybackSynced({ waitForFade: false });
        await manager.trackSwitchPromise;
        expect(manager.audioElement.play).toHaveBeenCalledTimes(2);
        expect(manager.isTrackActuallyPlaying('BloodMoon')).toBe(true);
        expect(manager.pendingTrackPlayback).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([true, false])('restores player gain after timeout and Play (Web Audio=%s)', async (webAudio) => {
        const manager = createManager();
        manager.musicGainWired = webAudio;
        manager.setMusicVolume(0.35);
        const held = stallPlayback(manager);
        manager.musicTrack = 'BloodMoon';
        const first = manager.startBackgroundMusic();
        await vi.advanceTimersByTimeAsync(5000);
        await first;
        expect(manager.isMusicPlaying()).toBe(false);
        expect(await manager.resumeBackgroundMusic()).toBe(true);
        held.resolve();
        await flushMicrotasks();
        expect(manager.getActualTrackKey()).toBe('BloodMoon');
        expect(manager._getCurrentMusicVolume()).toBeCloseTo(0.35);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([true, false])('keeps a chapter audible on bridge reversal (Web Audio=%s)', async (webAudio) => {
        vi.stubGlobal('document', { getElementById: () => null });
        vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(() => fn(performance.now()), 16));
        vi.stubGlobal('cancelAnimationFrame', clearTimeout);
        const manager = createManager();
        const board = { isActive: true, soundManager: manager };
        manager.musicGainWired = webAudio;
        manager.setMusicVolume(0.6);
        manager.audioElement.currentTime = 28;
        expect(applyOdysseyChapterMusic(board, 'EchoesOfTheSoul')).toBe(true);
        expect(applyOdysseyChapterMusic(board, 'BloodMoon', { fadeOutMs: 1440 })).toBe(true);
        await vi.advanceTimersByTimeAsync(1280);
        // The fake AudioParam records the ramp, without simulating its progress.
        if (webAudio) manager.musicGainNode.gain.value = 0.0003;
        expect(manager._getCurrentMusicVolume()).toBeLessThan(0.01);
        expect(applyOdysseyChapterMusic(board, 'EchoesOfTheSoul')).toBe(true);
        await vi.advanceTimersByTimeAsync(5000);
        await manager.trackSwitchPromise;
        expect(manager.getActualTrackKey()).toBe('EchoesOfTheSoul');
        expect(manager.audioElement.play).not.toHaveBeenCalled();
        expect(manager.audioElement.currentTime).toBe(28);
        expect(manager._getCurrentMusicVolume()).toBeCloseTo(0.6);
        expect(vi.getTimerCount()).toBe(0);
    });
});
