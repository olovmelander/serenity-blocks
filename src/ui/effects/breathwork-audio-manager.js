import { cueLines } from './breathing/cue-variety.js';

/** While the voice speaks, the music dips to this share of its volume, so every word is heard. */
export const MUSIC_DUCK = 0.4;
/** How quickly the music dips as the voice begins, and comes back once it has finished. */
export const MUSIC_DUCK_FADE_MS = { down: 300, up: 900 };
/** The music waits this long after the voice before it comes back: lines often follow each other. */
export const MUSIC_DUCK_HOLD_MS = 700;
// A late cue could ask for an inhale on the way out. Introductions can wait longer.
const CUE_WAIT_MS = 500;
const VOICE_WAIT_MS = 4000;

function releaseSource(audio) {
    try {
        if (audio.removeAttribute) audio.removeAttribute('src');
        else audio.src = '';
        audio.load();
    } catch (error) {
        // A failed media reset must not block other elements or queued clips.
        console.warn('[AudioManager] Failed to release audio source', error);
    }
}

/**
 * BreathworkAudioManager - the breathing voice: stage lines, short spoken cues, and preloading
 * so a stage never waits on the network. Two elements: the voice, and cues that yield to it (a
 * cue never talks over the voice). The voice follows the game's mute and effects volume, plays at
 * full level, and the music dips under it while it speaks.
 *
 * Lines are ids from scripts/tts-script.json ('cues/breathe_in', 'base/r1_active'); the
 * recorded index (breathwork-recorded-voices.js) says which file plays for each.
 */
export class BreathworkAudioManager {
    /**
     * @param {object} [options]
     * @param {(id: string) => string|null} [options.resolveClip] the recorded file for a line,
     *   relative to assets/audio/breathwork/ (e.g. 'voices/cues/hold.mp3'), or null when it is
     *   not recorded: such a line is never requested, and a chain waiting on it moves straight on.
     * @param {(id: string) => number|null} [options.clipSeconds] how long a line's recording is,
     *   or null when it is not known
     * @param {() => any} [options.getSound] the game's sound system (mute and effects volume)
     * @param {(id: string|null) => void} [options.onVoiceChange] narration started or stopped
     */
    constructor({
        resolveClip = (id) => `voices/${id}.wav`,
        clipSeconds = () => null,
        getSound = () => globalThis.window?.__serenitySoundManager ?? null,
        onVoiceChange = null,
    } = {}) {
        this.resolveClip = resolveClip;
        this.clipSeconds = clipSeconds;
        this.getSound = getSound;
        this.onVoiceChange = onVoiceChange;
        this.voiceAudio = new Audio();
        this.cueAudio = new Audio();

        this.basePath = `${import.meta.env.BASE_URL}assets/audio/breathwork/`;
        this.isEnabled = true;
        // Full level (of the effects volume): the clips' peaks leave no room above it, so the
        // music makes room instead (MUSIC_DUCK).
        this.voiceVolume = 1;
        this.cueVolume = 1;
        this.musicDucked = false;
        this.musicReturnTimeout = null;
        this.unsubscribeVolume = null;
        this.cuePlaying = false;

        // Preloaded audio cache to prevent lag
        this.audioCache = new Map();
        this.preloadLoads = new Map();
        this.preloadQueue = [];
        this.drainingPreloads = false;
        this.activePreloadCount = 0;
        this.preloadGeneration = 0;
        this.voiceGeneration = 0;
        this.cueGeneration = 0;
        this.destroyed = false;

        // Track currently playing voice to allow clean interruption
        this.currentVoicePath = null;
        this.isVoicePlaying = false; // Track if voice is currently playing
        this.isVoicePending = false; // Track if voice is about to play (blocks cues)
        this.voicePendingTimeout = null; // Timeout reference for pending state
    }

    /** Whether a line has a recording to play. */
    isRecorded(id) {
        return Boolean(id && this.resolveClip(id));
    }

    /**
     * Whether a cue can be said inside a breath phase of `seconds`: recorded, and no longer than
     * the phase (a recording of unknown length is taken to fit).
     */
    fits(id, seconds) {
        if (!this.isRecorded(id)) return false;
        const length = this.clipSeconds(id);
        return !(length > seconds);
    }

    /** Dip the music under the voice (and keep it down while the voice goes on). */
    _duckMusic(refresh = false) {
        if (this.musicReturnTimeout) {
            clearTimeout(this.musicReturnTimeout);
            this.musicReturnTimeout = null;
        }
        if (this.musicDucked && !refresh) return;
        const sound = this.getSound?.();
        if (typeof sound?.fadeMusicVolume !== 'function') return;
        this.musicDucked = true;
        const volume = Number(sound.getMusicVolume?.() ?? 1);
        Promise.resolve(sound.fadeMusicVolume(volume * MUSIC_DUCK, MUSIC_DUCK_FADE_MS.down)).catch(() => {});
    }

    /**
     * Bring the music back up once the voice is quiet: after `holdMs`, unless it speaks again.
     * `force`: now, whatever is held (a pause, a stop).
     */
    _returnMusic(holdMs = MUSIC_DUCK_HOLD_MS, force = false) {
        if (!this.musicDucked) return;
        if (this.musicReturnTimeout) clearTimeout(this.musicReturnTimeout);
        this.musicReturnTimeout = null;
        const lift = () => {
            this.musicReturnTimeout = null;
            if (!force && !this.destroyed && (this.isVoicePlaying || this.cuePlaying)) return;
            this.musicDucked = false;
            const sound = this.getSound?.();
            if (typeof sound?.fadeMusicVolume !== 'function') return;
            const volume = Number(sound.getMusicVolume?.() ?? 1);
            Promise.resolve(sound.fadeMusicVolume(volume, MUSIC_DUCK_FADE_MS.up)).catch(() => {});
        };
        if (holdMs > 0) this.musicReturnTimeout = setTimeout(lift, holdMs);
        else lift();
    }

    canHearVoice() {
        return this.isEnabled && this._level(this.voiceVolume) > 0;
    }

    /** Keep the clip running silently through mute, in time with the words on screen. */
    _followVolume() {
        const sync = (change) => {
            const audio = this.cuePlaying ? this.cueAudio : this.voiceAudio;
            const level = this._level(this.cuePlaying ? this.cueVolume : this.voiceVolume);
            audio.muted = level === 0;
            audio.volume = level;
            // Moving the music slider replaces any previous fade, including our dip.
            if (level > 0) this._duckMusic(change === 'music');
            else this._returnMusic(0, true);
        };
        this.unsubscribeVolume ??= this.getSound?.()?.onVolumeChange?.(sync);
        sync();
    }

    _releaseVolume() {
        this.unsubscribeVolume?.();
        this.unsubscribeVolume = null;
    }

    /** The game's mute and effects volume, applied to a base level. */
    _level(base) {
        const sound = this.getSound?.();
        if (!sound) return base;
        if (sound.isMuted) return 0;
        const volume = Number(sound.getSfxVolume?.() ?? 1);
        return Number.isFinite(volume) ? base * Math.max(0, Math.min(1, volume)) : base;
    }

    /**
     * Preload every recorded line a session can play, in the order it plays them, so the first
     * stage's lines arrive first.
     * @param {string} sessionId - e.g. 'BASE'
     * @param {object} sessionPhaseData - The detailed session phases object
     * @param {string[]} [extraVoices] - more lines: the intention you chose, the closing, the
     *   world cue words
     */
    async preloadSession(sessionId, sessionPhaseData, extraVoices = []) {
        if (this.destroyed || !this.isEnabled || !sessionPhaseData?.phases) return;

        const pathsToLoad = new Set();
        const line = (id) => {
            const path = id && this.resolveClip(id);
            if (path) pathsToLoad.add(path);
        };
        sessionPhaseData.phases.forEach((phase, index) => {
            const { audio } = phase;
            if (!audio) return;
            line(audio.sessionIntro);
            line(audio.transition);
            line(audio.voice);
            if (index === 0) extraVoices.forEach(line);
            [audio.cues?.in, audio.cues?.hold, audio.cues?.out, audio.cues?.rest, audio.release]
                .forEach((cue) => cueLines(cue).forEach(line));
            line(audio.encourage?.clip);
            (audio.fillers || []).forEach(line);
        });

        const paths = [...pathsToLoad].filter((path) => !this.audioCache.has(path));
        const generation = this.preloadGeneration;
        let next = 0;
        const loadNext = () => {
            if (this.destroyed || generation !== this.preloadGeneration || next >= paths.length) {
                return Promise.resolve();
            }
            const relativePath = paths[next++];
            return this._loadAudio(relativePath).then(loadNext);
        };
        try {
            // Session entry must not start dozens of media pipelines at once.
            await Promise.all(Array.from({ length: Math.min(4, paths.length) }, loadNext));
        } catch (err) {
            console.warn('[AudioManager] Some files failed to load', err);
        }
    }

    /**
     * Internal load helper
     */
    _loadAudio(relativePath) {
        if (this.destroyed || this.audioCache.has(relativePath)) return Promise.resolve();
        const existing = this.preloadLoads.get(relativePath);
        if (existing) return existing.promise;
        const generation = this.preloadGeneration;
        const url = this.basePath + relativePath;
        const entry = {
            audio: null, promise: null, finish: null, start: null,
        };
        let finish;
        entry.promise = new Promise((resolve) => { finish = resolve; });
        this.preloadLoads.set(relativePath, entry);
        let timeout = null;
        entry.finish = (loaded = false) => {
            if (!finish) return;
            const resolve = finish;
            finish = null;
            if (loaded && !this.destroyed && generation === this.preloadGeneration) {
                this.audioCache.set(relativePath, url);
            }
            clearTimeout(timeout);
            if (entry.audio) {
                const { audio } = entry;
                audio.oncanplaythrough = null;
                audio.onerror = null;
                try {
                    audio.pause();
                } catch (error) {
                    console.warn('[AudioManager] Failed to pause preload', error);
                }
                releaseSource(audio);
                this.activePreloadCount -= 1;
            }
            if (this.preloadLoads.get(relativePath) === entry) this.preloadLoads.delete(relativePath);
            resolve();
            this._drainPreloads();
        };
        entry.start = () => {
            const audio = new Audio();
            entry.audio = audio;
            this.activePreloadCount += 1;
            audio.oncanplaythrough = () => entry.finish(true);
            audio.onerror = () => {
                console.warn(`[AudioManager] Missing file: ${relativePath}`);
                entry.finish();
            };
            timeout = setTimeout(() => entry.finish(), 20000);
            audio.preload = 'auto';
            audio.src = url;
            audio.load();
        };
        this.preloadQueue.push(entry);
        this._drainPreloads();
        return entry.promise;
    }

    _drainPreloads() {
        // A synchronous failure calls finish while this loop still owns the queue.
        if (this.drainingPreloads) return;
        this.drainingPreloads = true;
        try {
            while (!this.destroyed && this.activePreloadCount < 4 && this.preloadQueue.length) {
                const entry = this.preloadQueue.shift();
                try {
                    entry.start();
                } catch (error) {
                    console.warn('[AudioManager] Could not start preload', error);
                    entry.finish();
                }
            }
        } finally {
            this.drainingPreloads = false;
        }
    }

    cancelPreloads() {
        this.preloadGeneration += 1;
        this.preloadQueue.length = 0;
        for (const entry of this.preloadLoads.values()) entry.finish();
        this.preloadLoads.clear();
    }

    /**
     * Play a line in the voice.
     * @param {string} id - e.g. 'base/r1_active'
     */
    playVoice(id) {
        if (this.destroyed || !this.isEnabled || !this.isRecorded(id)) return;
        this._playVoice(id);
    }

    /**
     * Play a line, then call back when it ends (or at once when it is not recorded): the way a
     * chain of lines plays without overlapping.
     * @param {string} id - e.g. 'transitions/round1_start'
     * @param {function} onComplete - Called when the line ends, with an error if playback failed
     */
    playVoiceWithCallback(id, onComplete) {
        if (this.destroyed) return;
        if (!this.isEnabled || !this.isRecorded(id)) {
            if (onComplete) onComplete();
            return;
        }

        this._playVoice(id, onComplete);
    }

    _playVoice(id, onComplete = null) {
        const generation = ++this.voiceGeneration;
        const audio = this.voiceAudio;
        const isCurrent = () => !this.destroyed && generation === this.voiceGeneration && audio === this.voiceAudio;
        this.isVoicePending = false;
        if (this.voicePendingTimeout) {
            clearTimeout(this.voicePendingTimeout);
            this.voicePendingTimeout = null;
        }

        // Stop any currently playing cue to prevent overlap
        this.cueGeneration += 1;
        this.cueAudio.pause();
        this.cueAudio.currentTime = 0;

        // Stop current voice if any
        this.voiceAudio.pause();
        this.voiceAudio.src = this.basePath + this.resolveClip(id);

        this.currentVoicePath = id;
        this.isVoicePlaying = true;
        this.voiceHeld = false;
        this.cuePlaying = false;
        this._followVolume();
        this.onVoiceChange?.(id);

        let completed = false;
        const finish = (error = null) => {
            if (completed || !isCurrent()) return;
            completed = true;
            this.cancelPlaybackWatch?.();
            this.finishVoice = null;
            audio.onended = null;
            audio.onerror = null;
            this.isVoicePlaying = false;
            this.isVoicePending = false;
            this._releaseVolume();
            this.onVoiceChange?.(null);
            this._returnMusic();
            if (error && error.name !== 'AbortError') console.warn('[AudioManager] Play failed:', error?.message || error);
            // A chain may wait before its next voice, keeping this generation
            // current. Settle it once even if failure and ended events overlap.
            if (onComplete) onComplete(error);
        };
        this.voiceAudio.onended = () => finish();
        this.voiceAudio.onerror = () => finish(audio.error || new Error('Voice unavailable'));
        this.finishVoice = finish;
        this._startPlayback(audio, VOICE_WAIT_MS, finish);
    }

    /** Bound buffering, never the length of a line. Each play or resume owns its own attempt. */
    _startPlayback(audio, waitMs, fail) {
        this.cancelPlaybackWatch?.();
        let timeout;
        let started = false;
        const ready = () => {
            started = true;
            clearTimeout(timeout);
            timeout = null;
        };
        const cancel = () => {
            ready();
            audio.onwaiting = null;
            audio.onplaying = null;
            this.cancelPlaybackWatch = null;
        };
        this.cancelPlaybackWatch = cancel;
        const waiting = () => {
            if (this.cancelPlaybackWatch !== cancel) return;
            timeout ??= setTimeout(() => {
                if (this.cancelPlaybackWatch !== cancel) return;
                audio.pause();
                fail(new Error('Audio timed out'));
            }, waitMs);
        };
        audio.onwaiting = waiting;
        audio.onplaying = ready;
        waiting();
        let playback;
        try {
            playback = audio.play();
        } catch (error) {
            playback = Promise.reject(error);
        }
        Promise.resolve(playback).then(() => {
            // A playing event may already have cleared the initial deadline.
            // A subsequent waiting event then owns a separate stall deadline.
            if (!started) ready();
        }, (error) => {
            // Pausing while play() is starting rejects the old attempt, even after a resume.
            if (this.cancelPlaybackWatch === cancel) fail(error);
        });
    }

    /** Hold the voice where it is. Its completion callback stays armed for resumeAll(). */
    pauseAll() {
        if (this.destroyed) return;
        this.cancelPlaybackWatch?.();
        this.voiceHeld = this.isVoicePlaying;
        this.voiceAudio.pause();
        this.cueGeneration += 1;
        this.cuePlaying = false;
        this.cueAudio.pause();
        this.cueAudio.currentTime = 0;
        // Paused, nothing speaks: the music comes back at once.
        this._releaseVolume();
        this._returnMusic(0, true);
    }

    /** Continue a held voice. If playback cannot restart, settle it so its chain moves on. */
    resumeAll() {
        if (this.destroyed || !this.voiceHeld) return;
        this.voiceHeld = false;
        if (!this.isVoicePlaying) return;
        this._followVolume();
        this._startPlayback(this.voiceAudio, VOICE_WAIT_MS, this.finishVoice);
    }

    /**
     * Schedule a line after a delay (marks pending state to block cues)
     * @param {string} id - the line
     * @param {number} delayMs - Delay in milliseconds
     */
    scheduleVoice(id, delayMs) {
        if (this.destroyed || !this.isEnabled || !this.isRecorded(id)) return;
        clearTimeout(this.voicePendingTimeout);

        // Set pending state to block cues during the delay
        this.isVoicePending = true;

        this.voicePendingTimeout = setTimeout(() => {
            this.voicePendingTimeout = null;
            this.playVoice(id);
        }, delayMs);
    }

    /**
     * Play a short cue ("Breathe in…", a world's cue words). Only when the voice is quiet and
     * not about to speak.
     * @param {string} id - e.g. 'cues/breathe_in'
     */
    playCue(id) {
        if (this.destroyed || !this.isEnabled || !this.isRecorded(id)) return;

        // Don't play cue if voice is currently playing or about to play
        if (this.isVoicePlaying || this.isVoicePending) {
            return;
        }

        this.cueAudio.src = this.basePath + this.resolveClip(id);

        const generation = ++this.cueGeneration;
        const done = () => {
            if (this.destroyed || generation !== this.cueGeneration) return;
            this.cancelPlaybackWatch?.();
            this.cuePlaying = false;
            this.cueAudio.onended = null;
            this.cueAudio.onerror = null;
            this._releaseVolume();
            this._returnMusic();
        };
        this.cuePlaying = true;
        this._followVolume();
        this.cueAudio.onended = done;
        this.cueAudio.onerror = done;
        this._startPlayback(this.cueAudio, CUE_WAIT_MS, done);
    }

    /**
     * Enable/Disable audio
     */
    setEnabled(enabled) {
        this.isEnabled = enabled;
        if (!enabled) this.stopAll();
    }

    /**
     * Stop all audio
     */
    stopAll() {
        this.cancelPreloads();
        this.stopPlayback();
    }

    /** End the current words without cancelling the next stage's preloads. */
    stopPlayback() {
        this.voiceGeneration += 1;
        this.cueGeneration += 1;
        if (this.voicePendingTimeout) {
            clearTimeout(this.voicePendingTimeout);
            this.voicePendingTimeout = null;
        }
        this.isVoicePending = false;
        if (this.isVoicePlaying) this.onVoiceChange?.(null);
        this.isVoicePlaying = false;
        this.cuePlaying = false;
        this.voiceHeld = false;
        this.cancelPlaybackWatch?.();
        this.finishVoice = null;
        this.currentVoicePath = null;
        if (this.voiceAudio) {
            this.voiceAudio.onended = null;
            this.voiceAudio.onerror = null;
            this.voiceAudio.pause();
            this.voiceAudio.currentTime = 0;
        }
        if (this.cueAudio) {
            this.cueAudio.onended = null;
            this.cueAudio.onerror = null;
            this.cueAudio.pause();
            this.cueAudio.currentTime = 0;
        }
        // Everything has stopped: the music comes back at once.
        this._releaseVolume();
        this._returnMusic(0, true);
    }

    /**
     * Cleanup
     */
    destroy() {
        if (this.destroyed) return;
        this.stopAll();
        this.destroyed = true;
        this.audioCache.clear();
        releaseSource(this.voiceAudio);
        releaseSource(this.cueAudio);
        this.voiceAudio = null;
        this.cueAudio = null;
    }
}
