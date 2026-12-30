import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    BreathworkAudioManager, MUSIC_DUCK, MUSIC_DUCK_FADE_MS, MUSIC_DUCK_HOLD_MS,
} from '../../src/ui/effects/breathwork-audio-manager.js';
import { BreathworkSessionManager } from '../../src/ui/effects/breathwork-session-manager.js';
import { SoundManager } from '../../src/audio/sound-manager.js';

let media;
async function flushMicrotasks() {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    media = [];
    vi.stubGlobal('Audio', class {
        constructor() {
            this.src = '';
            this.currentTime = 0;
            this.play = vi.fn().mockResolvedValue();
            this.pause = vi.fn();
            this.load = vi.fn();
            this.removeAttribute = vi.fn(() => { this.src = ''; });
            media.push(this);
        }
    });
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('BreathworkAudioManager ownership', () => {
    it('does not strand a shared load when the media constructor fails, and accepts a retry', async () => {
        const manager = new BreathworkAudioManager();
        const Media = globalThis.Audio;
        function FailedAudio() {
            throw new Error('no media elements available');
        }
        vi.stubGlobal('Audio', FailedAudio);
        const session = { phases: [{ audio: { voice: 'intro' } }] };
        await manager.preloadSession('first', session);
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.activePreloadCount).toBe(0);
        expect(manager.audioCache.size).toBe(0);
        vi.stubGlobal('Audio', Media);
        const retry = manager.preloadSession('retry', session);
        media.at(-1).oncanplaythrough();
        await retry;
        expect(manager.audioCache.has('voices/intro.wav')).toBe(true);
        manager.destroy();
    });

    it('continues past failed starts and resets in the queue without using up preload slots', async () => {
        const manager = new BreathworkAudioManager();
        const loads = Array.from({ length: 10 }, (_, i) => manager._loadAudio(`voice-${i}`));
        const Media = globalThis.Audio;
        let failures = 0;
        function QueuedAudio() {
            const audio = new Media();
            if (failures < 5) {
                failures += 1;
                audio.load.mockImplementation(() => { throw new Error('load unavailable'); });
            }
            return audio;
        }
        vi.stubGlobal('Audio', QueuedAudio);
        media[2].oncanplaythrough();
        expect(manager.activePreloadCount).toBe(4);
        expect(manager.preloadQueue).toHaveLength(0);
        expect(vi.getTimerCount()).toBe(4);
        expect(media.at(-1).src).toContain('voice-9');
        for (const audio of media.slice(3)) audio.oncanplaythrough?.();
        await Promise.all(loads);
        expect([...manager.audioCache.keys()]).toEqual(['voice-0', 'voice-1', 'voice-2', 'voice-3', 'voice-9']);
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.activePreloadCount).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
    });

    it('settles cancelled waiters and releases both playback elements even if media reset fails', async () => {
        const manager = new BreathworkAudioManager();
        const loading = Array.from({ length: 8 }, (_, i) => manager._loadAudio(`voice-${i}`));
        const late = media[2].oncanplaythrough;
        media[2].pause.mockImplementation(() => { throw new Error('pause unavailable'); });
        for (const audio of media) {
            audio.load.mockImplementation(() => { throw new Error('media engine stopped'); });
        }
        manager.destroy();
        await Promise.all(loading);
        late();
        manager.destroy();
        expect(media).toHaveLength(6);
        for (const audio of media) expect(audio.src).toBe('');
        expect(manager.audioCache.size).toBe(0);
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.preloadQueue).toHaveLength(0);
        expect(manager.activePreloadCount).toBe(0);
        expect(manager.voiceAudio).toBeNull();
        expect(manager.cueAudio).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('bounds concurrent media preloads to four even for overlapping session requests', async () => {
        const manager = new BreathworkAudioManager();
        const session = (prefix) => ({
            phases: Array.from({ length: 8 }, (_, i) => ({ audio: { voice: `${prefix}${i}.wav` } })),
        });
        const first = manager.preloadSession('first', session('a'));
        const second = manager.preloadSession('second', session('b'));
        expect(manager.activePreloadCount).toBe(4);
        expect(media).toHaveLength(6); // Two playback elements, four preloads.
        let peak = manager.activePreloadCount;
        for (let i = 0; i < 8; i += 1) {
            const active = [...manager.preloadLoads.values()].filter(entry => entry.audio);
            active.forEach(entry => entry.audio.oncanplaythrough?.());
            await flushMicrotasks();
            peak = Math.max(peak, manager.activePreloadCount);
            if (!manager.preloadLoads.size) break;
        }
        await Promise.all([first, second]);
        expect(peak).toBe(4);
        expect(manager.audioCache.size).toBe(16);
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.activePreloadCount).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        for (const audio of media.slice(2)) {
            expect(audio.src).toBe('');
            expect(audio.oncanplaythrough).toBeNull();
            expect(audio.pause).toHaveBeenCalledOnce();
        }
        manager.destroy();
    });

    it('duplicate cold preloads share one owner and warm entries do not create new elements', async () => {
        const manager = new BreathworkAudioManager();
        const first = manager._loadAudio('voices/a.wav');
        const second = manager._loadAudio('voices/a.wav');
        expect(first).toBe(second);
        expect(media).toHaveLength(3);
        media[2].oncanplaythrough();
        await Promise.all([first, second]);
        await manager._loadAudio('voices/a.wav');
        expect(media).toHaveLength(3);
        expect(manager.preloadLoads.size).toBe(0);
        manager.destroy();
    });

    it('stopping settles pending preload workers without loading the queued remainder or retaining late results', async () => {
        const manager = new BreathworkAudioManager();
        const loading = manager.preloadSession('all', {
            phases: Array.from({ length: 30 }, (_, i) => ({ audio: { voice: `${i}.wav` } })),
        });
        const staleReady = media[2].oncanplaythrough;
        manager.stopAll();
        await loading;
        staleReady();
        expect(media).toHaveLength(6);
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.activePreloadCount).toBe(0);
        expect(manager.audioCache.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
        manager.destroy();
    });

    it('a hung media preload has a bounded lifetime and a missing file remains retryable', async () => {
        const manager = new BreathworkAudioManager();
        const hung = manager._loadAudio('voices/hung.wav');
        await vi.advanceTimersByTimeAsync(20000);
        await hung;
        expect(manager.preloadLoads.size).toBe(0);
        expect(manager.audioCache.size).toBe(0);
        const retry = manager._loadAudio('voices/hung.wav');
        media.at(-1).oncanplaythrough();
        await retry;
        expect(manager.audioCache.size).toBe(1);
        manager.destroy();
    });

    it('replaced voice rejection and completion cannot finish the new voice or advance the old chain', async () => {
        const manager = new BreathworkAudioManager();
        let failOld;
        manager.voiceAudio.play.mockImplementationOnce(() => new Promise((resolve, reject) => { failOld = reject; }));
        const oldComplete = vi.fn();
        manager.playVoiceWithCallback('old.wav', oldComplete);
        const oldEnded = manager.voiceAudio.onended;
        manager.playVoice('new.wav');
        failOld(new Error('old playback interrupted'));
        oldEnded();
        await flushMicrotasks();
        expect(oldComplete).not.toHaveBeenCalled();
        expect(manager.isVoicePlaying).toBe(true);
        expect(manager.currentVoicePath).toBe('new.wav');
        manager.stopAll();
        expect(manager.voiceAudio.onended).toBeNull();
        manager.destroy();
    });

    it.each(['failure-first', 'ended-first'])('settles a current voice once when completion events overlap (%s)', async (order) => {
        const manager = new BreathworkAudioManager();
        let failPlayback;
        manager.voiceAudio.play.mockImplementationOnce(() => new Promise((resolve, reject) => { failPlayback = reject; }));
        const complete = vi.fn();
        manager.playVoiceWithCallback('current.wav', complete);
        const ended = manager.voiceAudio.onended;
        if (order === 'ended-first') ended();
        failPlayback(new Error('playback interrupted'));
        await flushMicrotasks();
        ended();
        ended();
        expect(complete).toHaveBeenCalledOnce();
        expect(manager.isVoicePlaying).toBe(false);
        expect(manager.voiceAudio.onended).toBeNull();
        manager.destroy();
    });

    it('abandons a stalled introduction once and lets the next cue through', async () => {
        const manager = new BreathworkAudioManager();
        const done = vi.fn();
        let reject;
        manager.voiceAudio.play.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
        manager.playVoiceWithCallback('intro', done);
        const ended = manager.voiceAudio.onended;
        await vi.advanceTimersByTimeAsync(4000);
        expect(done).toHaveBeenCalledWith(expect.any(Error));
        expect(manager.isVoicePlaying).toBe(false);
        manager.playCue('in');
        expect(manager.cueAudio.play).toHaveBeenCalledOnce();
        reject(new Error('late'));
        ended();
        await flushMicrotasks();
        expect(done).toHaveBeenCalledOnce();
        expect(manager.cuePlaying).toBe(true);
        manager.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('bounds time spent buffering, without cutting a long line or a paused line short', async () => {
        const manager = new BreathworkAudioManager();
        const done = vi.fn();
        manager.playVoiceWithCallback('intro', done);
        const audio = manager.voiceAudio;
        await flushMicrotasks();
        audio.onwaiting();
        await vi.advanceTimersByTimeAsync(2000);
        audio.onplaying();
        await vi.advanceTimersByTimeAsync(15000);
        audio.onwaiting();
        manager.pauseAll();
        await vi.advanceTimersByTimeAsync(15000);
        expect(done).not.toHaveBeenCalled();
        manager.resumeAll();
        await flushMicrotasks();
        audio.onwaiting();
        await vi.advanceTimersByTimeAsync(4000);
        expect(done).toHaveBeenCalledOnce();
        expect(audio.onwaiting).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps a new buffering deadline if play settles after playing and waiting', async () => {
        const manager = new BreathworkAudioManager();
        const done = vi.fn();
        manager.playVoiceWithCallback('intro', done);
        manager.voiceAudio.onplaying();
        manager.voiceAudio.onwaiting();
        await flushMicrotasks();
        await vi.advanceTimersByTimeAsync(4000);
        expect(done).toHaveBeenCalledWith(expect.any(Error));
        expect(manager.isVoicePlaying).toBe(false);
        expect(manager.finishVoice).toBeNull();
        manager.destroy();
    });

    it('ignores a waiting callback from before Pause even when the element is reused', async () => {
        const manager = new BreathworkAudioManager();
        const done = vi.fn();
        manager.playVoiceWithCallback('intro', done);
        const staleWait = manager.voiceAudio.onwaiting;
        manager.pauseAll();
        manager.resumeAll();
        await flushMicrotasks();
        manager.voiceAudio.pause.mockClear();
        staleWait();
        await vi.advanceTimersByTimeAsync(4100);
        expect(manager.voiceAudio.pause).not.toHaveBeenCalled();
        expect(done).not.toHaveBeenCalled();
        manager.voiceAudio.onended();
        expect(done).toHaveBeenCalledOnce();
        expect(manager.finishVoice).toBeNull();
        manager.destroy();
        staleWait();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('treats a synchronous media exception on resume as a failed voice, then accepts the next line', async () => {
        const manager = new BreathworkAudioManager();
        const failed = vi.fn();
        const error = new Error('device unavailable');
        manager.playVoiceWithCallback('intro', failed);
        manager.pauseAll();
        manager.voiceAudio.play.mockImplementationOnce(() => { throw error; });
        manager.resumeAll();
        await flushMicrotasks();
        expect(failed).toHaveBeenCalledExactlyOnceWith(error);
        expect(manager.isVoicePlaying).toBe(false);
        expect(manager.finishVoice).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
        manager.playVoice('next');
        await flushMicrotasks();
        expect(manager.isVoicePlaying).toBe(true);
        manager.destroy();
    });

    it('clears the failed cue and its volume subscription after play throws', async () => {
        const unsubscribe = vi.fn();
        const sound = { onVolumeChange: () => unsubscribe };
        const manager = new BreathworkAudioManager({ getSound: () => sound });
        manager.cueAudio.play.mockImplementationOnce(() => { throw new Error('cannot play'); });
        manager.playCue('in');
        await flushMicrotasks();
        expect(manager.cuePlaying).toBe(false);
        expect(unsubscribe).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
    });

    it('drops a late breath cue and cancels its pending play before the next breath', async () => {
        const manager = new BreathworkAudioManager();
        manager.cueAudio.play.mockImplementationOnce(() => new Promise(() => {}));
        manager.playCue('in');
        await vi.advanceTimersByTimeAsync(500);
        expect(manager.cueAudio.pause).toHaveBeenCalled();
        expect(manager.cuePlaying).toBe(false);
        manager.playCue('out');
        expect(manager.cuePlaying).toBe(true);
        manager.stopPlayback();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('scheduled voice replacement has one timer and stop/disposal removes it', async () => {
        const manager = new BreathworkAudioManager();
        manager.scheduleVoice('old.wav', 100);
        manager.scheduleVoice('new.wav', 200);
        expect(vi.getTimerCount()).toBe(1);
        await vi.advanceTimersByTimeAsync(100);
        expect(manager.voiceAudio.play).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(100);
        expect(manager.currentVoicePath).toBe('new.wav');
        manager.scheduleVoice('never.wav', 100);
        manager.destroy();
        await vi.advanceTimersByTimeAsync(500);
        manager.playVoice('after.wav');
        manager.playCue('after.wav');
        expect(manager.voiceAudio).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
    });
});

function createSessionManager() {
    const indicator = {
        setExternalControl: vi.fn(), setSessionTheme: vi.fn(), start: vi.fn(), stop: vi.fn(),
        showProgress: vi.fn(), setPrompt: vi.fn(), setTechnique: vi.fn(), overridePattern: vi.fn(),
        updateProgress: vi.fn(), resetCycle: vi.fn(),
    };
    const manager = new BreathworkSessionManager(indicator);
    // These tests time a voice chain, not which lines are recorded: their clips stand in for any.
    manager.audioManager.isRecorded = () => true;
    manager.SESSIONS.TEST = {
        id: 'test', name: 'Test', totalRounds: 1,
        phases: [{ type: 'grounding', duration: 60, prompt: 'Ground', round: 0 }],
    };
    return { manager, indicator };
}

describe('BreathworkSessionManager phase work ownership', () => {
    it('continues a chain when the last word of a line lands exactly on Pause', async () => {
        const { manager } = createSessionManager();
        manager.startSession('TEST');
        const phase = manager.SESSIONS.TEST.phases[0];
        manager._playVoiceChain(['one', 'two'], phase);
        const ended = manager.audioManager.voiceAudio.onended;
        manager.pauseSession();
        ended();
        await vi.advanceTimersByTimeAsync(3000);
        expect(manager.audioManager.currentVoicePath).toBe('one');
        manager.resumeSession();
        await vi.advanceTimersByTimeAsync(1);
        expect(manager.audioManager.currentVoicePath).toBe('two');
        expect(manager.audioManager.voiceAudio.play).toHaveBeenCalledTimes(2);
        manager.destroy();
    });

    it('repeated voice completion cannot bypass a delay in the current phase chain', async () => {
        const { manager } = createSessionManager();
        manager.startSession('TEST', vi.fn(), vi.fn());
        const phase = manager.SESSIONS.TEST.phases[0];
        phase.audio = {};
        manager._playVoiceChain(['first.wav', { delay: 1000 }, 'second.wav'], phase);
        const ended = manager.audioManager.voiceAudio.onended;
        ended();
        ended();
        expect(manager.audioManager.voiceAudio.play).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(999);
        expect(manager.audioManager.currentVoicePath).toBe('first.wav');
        await vi.advanceTimersByTimeAsync(1);
        expect(manager.audioManager.currentVoicePath).toBe('second.wav');
        expect(manager.audioManager.voiceAudio.play).toHaveBeenCalledTimes(2);
        manager.destroy();
    });

    it('keeps active progress running and retires all 100 ms work immediately on stop/restart', async () => {
        const { manager, indicator } = createSessionManager();
        const progress = vi.fn();
        manager.startSession('TEST', progress, vi.fn());
        await vi.advanceTimersByTimeAsync(1000);
        expect(progress).toHaveBeenCalledTimes(11);
        expect(indicator.updateProgress).toHaveBeenCalledTimes(11);
        manager.stopSession();
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(1000);
        expect(progress).toHaveBeenCalledTimes(11);
        expect(indicator.onPhaseChangeCallback).toBeNull();
        manager.startSession('TEST', progress, vi.fn());
        expect(vi.getTimerCount()).toBe(2);
        manager.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('replacement of the same session/phase cancels old filler and voice-chain delays', async () => {
        const { manager } = createSessionManager();
        const phase = manager.SESSIONS.TEST.phases[0];
        phase.audio = { fillers: ['old-filler.wav'], intentions: ['old-intention.wav'] };
        manager.audioManager.preloadSession = vi.fn().mockResolvedValue();
        const voice = vi.spyOn(manager.audioManager, 'playVoice').mockImplementation(() => {});
        const chain = vi.spyOn(manager.audioManager, 'playVoiceWithCallback').mockImplementation(() => {});
        manager.startSession('TEST', vi.fn(), vi.fn());
        manager._scheduleFillersAudio(phase.audio.fillers, 100, phase);
        manager._playVoiceChain([{ delay: 100 }, 'old-chain.wav'], phase);
        manager.startSession('TEST', vi.fn(), vi.fn());
        await vi.advanceTimersByTimeAsync(200);
        expect(voice).not.toHaveBeenCalled();
        expect(chain).not.toHaveBeenCalled();
        manager.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stale voice completion is rejected by phase ownership when the same session restarts', () => {
        const { manager } = createSessionManager();
        const phase = manager.SESSIONS.TEST.phases[0];
        phase.audio = { voice: 'intro.wav', fillers: ['filler.wav'] };
        manager.audioManager.preloadSession = vi.fn().mockResolvedValue();
        const completions = [];
        manager.audioManager.playVoiceWithCallback = vi.fn((path, callback) => completions.push(callback));
        manager.startSession('TEST', vi.fn(), vi.fn());
        const staleCompletion = completions[0];
        manager.startSession('TEST', vi.fn(), vi.fn());
        staleCompletion();
        expect(manager.phaseTimeouts.size).toBe(1); // Only the new phase completion.
        manager.destroy();
    });

    it('pause holds every timer and the voice, and resume re-arms each of them once', async () => {
        const { manager } = createSessionManager();
        manager.startSession('TEST', vi.fn(), vi.fn());
        const voice = manager.audioManager.voiceAudio;
        const finished = vi.fn();
        manager.audioManager.playVoiceWithCallback('guide.wav', finished);
        const later = vi.fn();
        manager._schedulePhase(later, 5000);
        await flushMicrotasks(); // playback started, no longer waiting for the first audio
        expect(vi.getTimerCount()).toBe(3); // stage end, progress, the scheduled work
        await vi.advanceTimersByTimeAsync(2000);
        manager.pauseSession();
        expect(vi.getTimerCount()).toBe(0);
        expect(manager.audioManager.isVoicePlaying).toBe(true);
        await vi.advanceTimersByTimeAsync(20000);
        expect(later).not.toHaveBeenCalled();
        manager.resumeSession();
        await flushMicrotasks();
        expect(vi.getTimerCount()).toBe(3);
        expect(voice.play).toHaveBeenCalledTimes(2);
        await vi.advanceTimersByTimeAsync(2900);
        expect(later).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        expect(later).toHaveBeenCalledOnce();
        // The held voice still completes its chain exactly once.
        voice.onended();
        expect(finished).toHaveBeenCalledOnce();
        manager.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('a voice that cannot restart after a pause settles its chain instead of stalling it', async () => {
        const manager = new BreathworkAudioManager();
        const finished = vi.fn();
        manager.playVoiceWithCallback('guide.wav', finished);
        await flushMicrotasks();
        manager.pauseAll();
        manager.voiceAudio.play.mockRejectedValueOnce(new Error('blocked'));
        manager.resumeAll();
        await flushMicrotasks();
        expect(finished).toHaveBeenCalledOnce();
        expect(manager.isVoicePlaying).toBe(false);
        manager.resumeAll();
        expect(manager.voiceAudio.play).toHaveBeenCalledTimes(2);
        manager.destroy();
    });

    it('phase advancement cancels obsolete phase audio while preserving progress for the next phase', async () => {
        const { manager } = createSessionManager();
        manager.SESSIONS.TEST.phases.push({ type: 'retention', duration: 30, prompt: 'Hold', round: 1 });
        manager.startSession('TEST', vi.fn(), vi.fn());
        const delayed = vi.fn();
        manager._schedulePhase(delayed, 10000);
        manager._nextPhase();
        await vi.advanceTimersByTimeAsync(10000);
        expect(delayed).not.toHaveBeenCalled();
        expect(manager.currentPhaseIndex).toBe(1);
        manager.destroy();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('progress percentages preserve phase sums while prior-phase reductions leave the 100 ms path', async () => {
        const { manager } = createSessionManager();
        const pattern = [1, 0, 1, 0];
        const reduce = vi.spyOn(pattern, 'reduce');
        manager.SESSIONS.TEST.phases = [
            { type: 'active', pattern, breaths: 5, prompt: 'Breathe', round: 1 },
            { type: 'grounding', duration: 20, prompt: 'Ground', round: 1 },
        ];
        const progress = vi.fn();
        manager.startSession('TEST', progress, vi.fn());
        manager._nextPhase();
        reduce.mockClear();
        await vi.advanceTimersByTimeAsync(1000);
        expect(reduce).not.toHaveBeenCalled();
        expect(progress.mock.calls.at(-1)[0].sessionProgress).toBeCloseTo(11 / 30);
        manager.destroy();
    });

    it('a progress callback can stop the session synchronously without leaving newly installed timers', () => {
        const { manager } = createSessionManager();
        manager.startSession('TEST', () => manager.stopSession(), vi.fn());
        expect(manager.activeSession).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
    });

    it('completion callbacks may start a replacement session that retains its own active timers', () => {
        const { manager } = createSessionManager();
        manager.startSession('TEST', vi.fn(), () => manager.startSession('TEST', vi.fn(), vi.fn()));
        manager._completeSession();
        expect(manager.activeSession).toBe(manager.SESSIONS.TEST);
        expect(vi.getTimerCount()).toBe(2);
        manager.destroy();
    });
});

describe('The voice over the music', () => {
    const MUSIC = 0.9;
    const game = () => ({
        isMuted: false,
        getSfxVolume: () => 1,
        getMusicVolume: () => MUSIC,
        fadeMusicVolume: vi.fn().mockResolvedValue(),
    });
    const voiceOver = (sound) => new BreathworkAudioManager({
        resolveClip: (id) => `voices/${id}.mp3`, getSound: () => sound,
    });

    it('applies game volume, mute and music changes mid-line without restarting it', () => {
        const sound = new SoundManager();
        sound.startBackgroundMusic = vi.fn();
        sound.stopBackgroundMusic = vi.fn();
        sound.fadeMusicVolume = vi.fn().mockResolvedValue();
        const manager = voiceOver(sound);
        const done = vi.fn();
        manager.playVoiceWithCallback('base/r1_active', done);
        const audio = manager.voiceAudio;
        audio.currentTime = 3.2;
        sound.toggleMute();
        expect(audio.muted).toBe(true);
        expect(audio.volume).toBe(0);
        sound.setSFXVolume(0.35);
        expect(audio.volume).toBe(0);
        sound.toggleMute();
        expect(audio.muted).toBe(false);
        expect(audio.volume).toBe(0.35);
        expect(audio.currentTime).toBe(3.2);
        expect(audio.play).toHaveBeenCalledOnce();
        expect(done).not.toHaveBeenCalled();
        sound.setMusicVolume(0.5);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(0.5 * MUSIC_DUCK, MUSIC_DUCK_FADE_MS.down);
        sound.setSFXVolume(0);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(0.5, MUSIC_DUCK_FADE_MS.up);
        manager.pauseAll();
        expect(sound.volumeListeners.size).toBe(0);
        sound.setSFXVolume(0.7);
        manager.resumeAll();
        expect(audio.volume).toBe(0.7);
        audio.onended();
        expect(done).toHaveBeenCalledOnce();
        expect(sound.volumeListeners.size).toBe(0);
        manager.playCue('out');
        sound.setSFXVolume(0.2);
        expect(manager.cueAudio.volume).toBe(0.2);
        sound.toggleMute();
        expect(manager.cueAudio.muted).toBe(true);
        manager.destroy();
        expect(sound.volumeListeners.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores a delayed rejection from the play attempt interrupted by Pause', async () => {
        const manager = voiceOver(game());
        let reject;
        manager.voiceAudio.play.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
        const done = vi.fn();
        manager.playVoiceWithCallback('base/r1_active', done);
        manager.pauseAll();
        manager.resumeAll();
        reject(new Error('interrupted'));
        await flushMicrotasks();
        expect(done).not.toHaveBeenCalled();
        expect(manager.isVoicePlaying).toBe(true);
        manager.voiceAudio.onended();
        expect(done).toHaveBeenCalledOnce();
    });

    it('clears captions and restores music on a late media error, advancing once', () => {
        const sound = game();
        const manager = voiceOver(sound);
        manager.onVoiceChange = vi.fn();
        const done = vi.fn();
        manager.playVoiceWithCallback('base/r1_active', done);
        const ended = manager.voiceAudio.onended;
        manager.voiceAudio.onerror();
        ended();
        expect(done).toHaveBeenCalledOnce();
        expect(manager.onVoiceChange.mock.calls).toEqual([['base/r1_active'], [null]]);
        vi.advanceTimersByTime(MUSIC_DUCK_HOLD_MS);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC, MUSIC_DUCK_FADE_MS.up);
    });

    it('leaves music alone when effects are muted', () => {
        const sound = { ...game(), getSfxVolume: () => 0 };
        const manager = voiceOver(sound);
        expect(manager.canHearVoice()).toBe(false);
        manager.playVoice('base/r1_active');
        manager.voiceAudio.onended();
        manager.playCue('cues_first/in');
        expect(sound.fadeMusicVolume).not.toHaveBeenCalled();
    });

    it('speaks at full level, and the music dips while it speaks and comes back after', () => {
        const sound = game();
        const manager = voiceOver(sound);
        manager.playVoiceWithCallback('base/r1_active', vi.fn());
        expect(manager.voiceAudio.volume).toBe(1);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC * MUSIC_DUCK, MUSIC_DUCK_FADE_MS.down);
        // The line ends: the music waits a moment, then comes back.
        manager.voiceAudio.onended();
        expect(sound.fadeMusicVolume).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(MUSIC_DUCK_HOLD_MS);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC, MUSIC_DUCK_FADE_MS.up);
        // A cue dips it too, and is said at full level.
        manager.playCue('cues_first/in');
        expect(manager.cueAudio.volume).toBe(1);
        expect(sound.fadeMusicVolume).toHaveBeenCalledTimes(3);
        // Words that follow each other keep the music down between them.
        manager.cueAudio.onended();
        vi.advanceTimersByTime(MUSIC_DUCK_HOLD_MS / 2);
        manager.playVoiceWithCallback('base/r1_hold', vi.fn());
        vi.advanceTimersByTime(MUSIC_DUCK_HOLD_MS * 2);
        expect(sound.fadeMusicVolume).toHaveBeenCalledTimes(3);
        // Stopping brings it straight back and leaves no timer behind.
        manager.stopAll();
        expect(sound.fadeMusicVolume).toHaveBeenCalledTimes(4);
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC, MUSIC_DUCK_FADE_MS.up);
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
    });

    it('lets the music back up during a pause, and dips it again when the voice resumes', () => {
        const sound = game();
        const manager = voiceOver(sound);
        manager.playVoiceWithCallback('base/r1_active', vi.fn());
        manager.pauseAll();
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC, MUSIC_DUCK_FADE_MS.up);
        manager.resumeAll();
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC * MUSIC_DUCK, MUSIC_DUCK_FADE_MS.down);
        manager.destroy();
        expect(sound.fadeMusicVolume).toHaveBeenLastCalledWith(MUSIC, MUSIC_DUCK_FADE_MS.up);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('is still the voice alone when the game has no music to dip', () => {
        const manager = voiceOver({ isMuted: false, getSfxVolume: () => 0.5 });
        manager.playVoiceWithCallback('base/r1_active', vi.fn());
        expect(manager.voiceAudio.volume).toBe(0.5);
        manager.voiceAudio.onended();
        expect(vi.getTimerCount()).toBe(0);
        manager.destroy();
    });
});
