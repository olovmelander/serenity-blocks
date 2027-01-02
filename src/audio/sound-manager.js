/**
 * @fileoverview Sound Manager for Serenity Blocks
 * Manages audio playback, music tracks, and sound effects using Web Audio API
 */

import {
    FALLBACK_SONGS,
    loadSongs,
    nameToKey,
    getSongForTheme,
    getThemeForSong,
} from './music-loader.js';
import { createSoundSets, SoundEffectPlayer } from './sound-effects.js';
import { resolveSoundSet } from '../core/constants.js';
import { AudioAnalyzer } from './audio-analyzer.js';
import { MusicPlaybackAccess } from './music-playback-access.js';
import {
    DEFAULT_MUSIC_TRACK, getThemeMusic, getThemeForMusic, resolveMusicTrackKey,
} from '../core/progression/theme-music-catalog.js';
import { random } from '../utils/helpers.js';
import { LAUNCH_SOUND_NAMES, renderLaunchSound } from './launch-sounds.js';

// The launch sounds hold nothing far above 1 kHz: they render at this fixed rate (Web Audio
// resamples on playback), which halves their cost and lets them render before any AudioContext.
const LAUNCH_SOUND_RATE = 24000;
const NOISE_CACHE_BYTES = 4 * 1024 * 1024;
const ONE_SHOT_CACHE_BYTES = 16 * 1024 * 1024;
const AUDIO_CACHE_ENTRIES = 16;
const MUSIC_PLAY_TIMEOUT_MS = 5000;

function audioBufferBytes(buffer) {
    return buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT;
}

function clampUnitVolume(value, fallback = 1.0) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
        return Math.max(0, Math.min(1, fallback));
    }
    return Math.max(0, Math.min(1, numeric));
}

// A failed start may never fire "ended". Stop earlier layers immediately and
// release only this voice's nodes, leaving the shared output and other voices alone.
function discardFailedVoice(sources, nodes, error) {
    for (const source of sources) {
        try { source?.stop(); } catch { /* Not started or already stopped. */ }
    }
    for (const node of nodes) {
        try { node?.disconnect(); } catch { /* No longer connected. */ }
    }
    console.warn('[SoundManager] Could not start sound effect:', error);
}

/**
 * Main sound manager class
 * Handles both procedural music generation and MP3 file playback
 */
export class SoundManager {
    constructor() {
        this.audioContext = null;
        this.isMuted = false;
        this.musicInterval = null;
        this.musicTrack = DEFAULT_MUSIC_TRACK;
        this.musicAccess = new MusicPlaybackAccess();
        this.collectionUnsubscribe = null;
        this.soundSet = 'Zen';
        this.musicVolume = 1.0;
        this.sfxVolume = 1.0;
        this.volumeListeners = new Set();
        this.currentTrackId = null;
        this.audioElement = null; // HTML5 Audio element for MP3 playback
        this.playPromise = null;
        this.cancelPendingPlay = null;
        this.trackNames = [];
        this.songsData = [];
        this.pendingTrackInitialization = null;
        this.themeLinkSuspended = false;
        this.autoThemeRequestToken = 0;
        this.pendingThemeLinkedTrack = null;
        this.pendingTrackKey = null;
        this.lastRequestedTrackKey = null;
        this.lastAppliedTrackKey = null;
        this.trackRequestToken = 0;
        this.audioAnalyzer = null;
        this.analysisUpdateIntervalMs = 33;
        this.hiddenAnalysisUpdateIntervalMs = 200;
        this.lastAudioAnalysisAtMs = 0;
        this.trackSwitchPromise = Promise.resolve();
        this.pendingTrackPlayback = null;
        this.trackFadeOutMs = 2500;
        this.trackFadeInMs = 2000;
        this.volumeFadeFrame = null;
        this.volumeFadeKind = null;
        this.volumeFadeResolve = null;
        this.volumeFadeToken = 0;
        this.musicGainNode = null;
        this.musicGainWired = false;
        // A low-pass after the music's gain, made on first use (setMusicMuffle).
        this.musicMuffleNode = null;
        this.sfxBusNode = null;
        this.sfxLimiterNode = null;
        this.preloadAudioElement = null;
        this.preloadedTrackKey = null;
        this.lastAnalyzerBootstrapAtMs = 0;
        this.analyzerBootstrapCooldownMs = 800;
        this._deferredAnalysisHandle = null;
        this._deferredAnalysisKind = null;
        this.audioResourceToken = 0;
        this.oneShotBuffers = new Map();
        this.oneShotLoads = new Map();
        this.launchSoundPcm = new Map();
        this.launchSoundWorker = null;
        this.noiseBuffers = new Map();
        this.activeAudioVoices = new Set();
        this.soundEffectTimers = new Set();
        this.lastAnalyzerBootstrapError = null;
        this.lastAudioAnalysis = {
            bassEnergy: 0,
            midEnergy: 0,
            trebleEnergy: 0,
            overallEnergy: 0,
            beatDetected: false,
        };

        // Gameplay can call the player before a gesture or while the device
        // is unavailable. The shared gate keeps it silent until a context exists.
        const tone = this.createTone.bind(this);
        const richTone = this.createRichTone.bind(this);
        const schedule = this.scheduleSoundEffect.bind(this);
        const canPlay = this.canPlaySoundEffect.bind(this);
        this.soundSets = createSoundSets(tone, richTone, schedule, canPlay);
        this.sfxPlayer = new SoundEffectPlayer(this.soundSets, this.soundSet, tone, richTone, schedule, canPlay);
        this.musicPlaybackPaused = false;
        this.onAudioEnded = (event) => {
            // An ended event can arrive after pause or from the outgoing
            // source during a fade. Only the selected source owns auto-advance.
            const element = this.audioElement;
            if (!element?.ended || this.musicPlaybackPaused || this.isMuted) return;
            if (event?.target && event.target !== element) return;
            if (this.pendingTrackKey && this.pendingTrackKey !== this.musicTrack) return;
            if (this.getActualTrackKey() !== this.musicTrack) return;
            this.nextTrack();
        };
        this.handleVisibilityChange = () => {
            if (document.hidden) {
                this.lastAudioAnalysisAtMs = 0;
            } else {
                this.resumeAudioContext();
            }
        };
        this.handleAudioDeviceChange = () => {
            console.log('[SoundManager] Audio device change detected; rebuilding analysis pipeline');
            this.disposeAudioAnalysis();
            if (this.isMusicPlaying()) {
                this.ensureAudioAnalysisReady({ force: true });
            }
        };
        this.runtimeAudioHooks = null;

        // References to managers (set after initialization)
        this.settingsManager = null;
        this.themeManager = null;
    }

    /**
     * Initializes the audio context and sound effects
     */
    init() {
        // AudioContext will be created on user gesture
    }

    resumeAudioContext() {
        if (!this.audioContext) {
            // Mode entry must still work when Web Audio is unavailable. Leave
            // the media element alone and let a later gesture retry the device.
            try {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
                this.musicGainNode = this.audioContext.createGain();
                this.musicGainNode.gain.value = this.getMusicVolume();
                this.ensureSfxBus();
            } catch (error) {
                this.disposeSfxBus();
                const failed = this.audioContext;
                this.audioContext = null;
                this.musicGainNode = null;
                Promise.resolve(failed?.close?.()).catch(() => {});
                const message = error?.message || String(error);
                if (this.lastAnalyzerBootstrapError !== message) {
                    console.warn('[SoundManager] Web Audio unavailable:', message);
                    this.lastAnalyzerBootstrapError = message;
                }
                return;
            }
        }
        this.bindRuntimeAudioHooks();
        if (this.audioContext.state === 'suspended' || this.audioContext.state === 'interrupted') {
            Promise.resolve(this.audioContext.resume()).catch((error) => {
                console.warn('[SoundManager] Unable to resume audio context:', error);
            });
        }
    }

    ensureSfxBus() {
        if (!this.audioContext) return null;
        if (this.sfxBusNode && this.sfxLimiterNode) {
            return this.sfxBusNode;
        }

        const sfxBus = this.audioContext.createGain();

        const limiter = this.audioContext.createDynamicsCompressor();
        limiter.threshold.value = -8;
        limiter.knee.value = 0;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.08;

        sfxBus.connect(limiter);
        limiter.connect(this.audioContext.destination);

        this.sfxBusNode = sfxBus;
        this.sfxLimiterNode = limiter;
        this.syncSfxBusMute();
        return this.sfxBusNode;
    }

    // Each voice already has its own gain. Gate the shared bus only for
    // silence so even a long effect responds to mute without scaling twice.
    syncSfxBusMute() {
        if (this.sfxBusNode) this.sfxBusNode.gain.value = this.canPlaySoundEffect() ? 1 : 0;
    }

    getToneDestination(isMusic = false) {
        if (!this.audioContext) return null;
        if (isMusic) {
            return this.audioContext.destination;
        }
        return this.ensureSfxBus() || this.audioContext.destination;
    }

    /**
     * Muffle the music, or open it again: a low-pass after its gain that Infinity's ascent closes
     * while the player looks around the tower. Only once the music runs through Web Audio (the
     * analyser's wiring, asked for here); otherwise there is nothing to filter.
     * @param {number} amount 0 open .. 1 muffled
     * @param {number} [seconds] how long the change takes (about)
     * @returns {boolean} whether the music is filtered
     */
    setMusicMuffle(amount, seconds = 0.6) {
        if (!this.audioContext || !this.musicGainNode) return false;
        if (!this.musicGainWired) this.getAnalyzer(true);
        if (!this.musicGainWired) return false;
        const open = Math.min(20000, (this.audioContext.sampleRate || 44100) / 2 - 100);
        if (!this.musicMuffleNode) {
            if (!(amount > 0)) return true;
            let filter;
            try {
                filter = this.audioContext.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.value = open;
                filter.Q.value = 0.5;
                // Keep the speaker path until both legs of the filter are ready.
                filter.connect(this.audioContext.destination);
                this.musicGainNode.connect(filter);
                this.musicGainNode.disconnect(this.audioContext.destination);
                this.musicMuffleNode = filter;
            } catch (error) {
                if (filter) {
                    try { this.musicGainNode.disconnect(filter); } catch { /* Never connected. */ }
                    try { filter.disconnect(); } catch { /* Never connected. */ }
                }
                console.warn('[SoundManager] Could not muffle the music:', error?.message || error);
                return false;
            }
        }
        const share = Math.min(1, Math.max(0, Number(amount) || 0));
        // Between open and 700 Hz on a log scale, so the change sounds even.
        const hz = open * ((700 / open) ** share);
        const { frequency } = this.musicMuffleNode;
        const now = this.audioContext.currentTime;
        frequency.cancelScheduledValues(now);
        frequency.setValueAtTime(frequency.value, now);
        frequency.setTargetAtTime(hz, now, Math.max(0.01, seconds / 3));
        return true;
    }

    disposeSfxBus() {
        if (this.sfxBusNode) {
            try {
                this.sfxBusNode.disconnect();
            } catch {
                // Already disconnected.
            }
        }
        if (this.sfxLimiterNode) {
            try {
                this.sfxLimiterNode.disconnect();
            } catch {
                // Already disconnected.
            }
        }
        this.sfxBusNode = null;
        this.sfxLimiterNode = null;
    }

    /**
     * Play a one-shot audio FILE (a sample, e.g. an .ogg) through the SFX bus, honoring
     * mute + SFX volume. Decodes once and caches the buffer. Best-effort — never throws.
     * Uses XHR (works with file:// in packaged Electron) + Web Audio so it routes through
     * the same limiter/volume as the procedural SFX.
     * @param {string} url  relative or absolute audio URL
     * @param {{volume?: number}} [options]
     * @returns {Promise<void>}
     */
    async playOneShotFile(url, options = {}) {
        if (!url || this.isMuted || this.getSfxVolume() <= 0) return;
        try {
            this.resumeAudioContext();
            if (!this.audioContext || this.isMuted) return;
            const resolved = this.normalizeAudioUrl(url) || url;

            const { audioContext } = this;
            const resourceToken = this.audioResourceToken;
            const buffer = await this.loadOneShotBuffer(resolved, audioContext);

            // Re-check after the async load/decode (mute could have flipped meanwhile).
            if (!buffer || !this.canPlaySoundEffect() || this.audioContext !== audioContext
                || this.audioResourceToken !== resourceToken) return;

            this.startOneShotBuffer(buffer, options);
        } catch (error) {
            if (error?.name !== 'AbortError') {
                console.warn('[SoundManager] one-shot file play failed:', url, error);
            }
        }
    }

    /**
     * Render the launch sounds in a module Worker ahead of the moments they play: the warp starts
     * on the boot reveal, where rendering it on this thread (tens of ms) would cost frames. Called
     * as the intro starts. Without a Worker, or if it fails, a sound renders when first played.
     */
    prewarmLaunchSounds() {
        if (this.isMuted || this.getSfxVolume() <= 0) return;
        const names = LAUNCH_SOUND_NAMES.filter((name) => !this.launchSoundPcm.has(name));
        if (!names.length || this.launchSoundWorker || typeof Worker === 'undefined') return;
        let worker = null;
        try {
            worker = new Worker(new URL('./launch-sounds.worker.js', import.meta.url), { type: 'module' });
        } catch {
            return;
        }
        this.launchSoundWorker = worker;
        let left = names.length;
        const done = () => {
            worker.terminate();
            if (this.launchSoundWorker === worker) this.launchSoundWorker = null;
        };
        worker.onmessage = (event) => {
            if (this.launchSoundWorker !== worker) return;
            const { name, rendered } = event?.data || {};
            if (rendered && !this.launchSoundPcm.has(name)) this.launchSoundPcm.set(name, rendered);
            left -= 1;
            if (left <= 0) done();
        };
        worker.onerror = done;
        names.forEach((name) => worker.postMessage({ name, sampleRate: LAUNCH_SOUND_RATE }));
    }

    /**
     * Play one of the launch sounds ('begin', 'warp'): synthesised by src/audio/launch-sounds.js,
     * rendered once (prewarmLaunchSounds, or here on first play), and played like a one-shot file
     * (SFX bus, mute, volume). Best-effort: never throws.
     * @param {string} name
     * @param {{volume?: number}} [options]
     */
    playLaunchSound(name, options = {}) {
        if (this.isMuted || this.getSfxVolume() <= 0) return;
        try {
            this.resumeAudioContext();
            if (!this.audioContext || this.isMuted) return;
            const { audioContext } = this;
            const key = `launch:${name}`;
            let buffer = this.oneShotBuffers.get(key);
            if (!buffer) {
                if (!this.launchSoundPcm.has(name)) {
                    this.launchSoundPcm.set(name, renderLaunchSound(name, LAUNCH_SOUND_RATE));
                }
                const rendered = this.launchSoundPcm.get(name);
                if (!rendered) return;
                buffer = audioContext.createBuffer(rendered.channels.length, rendered.channels[0].length, rendered.sampleRate);
                rendered.channels.forEach((data, channel) => buffer.getChannelData(channel).set(data));
                this.oneShotBuffers.set(key, buffer);
            }
            this.startOneShotBuffer(buffer, options);
        } catch (error) {
            console.warn('[SoundManager] launch sound failed:', name, error);
        }
    }

    /** Start a decoded or rendered one-shot through the SFX bus at the SFX volume. */
    startOneShotBuffer(buffer, options = {}) {
        const { audioContext } = this;
        let source;
        let gain;
        try {
            source = audioContext.createBufferSource();
            source.buffer = buffer;
            gain = audioContext.createGain();
            gain.gain.value = clampUnitVolume(options.volume ?? 1, 1) * this.getSfxVolume();
            source.connect(gain);
            gain.connect(this.getToneDestination(false) || audioContext.destination);
            source.start();
        } catch (error) {
            discardFailedVoice([source], [source, gain], error);
            return;
        }
        this.trackAudioVoice([source], [source, gain]);
    }

    /** Share cold fetch/decode work; late results cannot repopulate a torn-down context. */
    loadOneShotBuffer(url, audioContext) {
        const cached = this.oneShotBuffers.get(url);
        if (cached) {
            this.oneShotBuffers.delete(url);
            this.oneShotBuffers.set(url, cached);
            return Promise.resolve(cached);
        }
        const pending = this.oneShotLoads.get(url);
        if (pending) return pending.promise;

        const resourceToken = this.audioResourceToken;
        const entry = { promise: null, abort: null };
        const encodedPromise = new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            const abort = () => {
                const error = new Error('One-shot audio load cancelled');
                error.name = 'AbortError';
                reject(error);
            };
            entry.abort = () => {
                try { xhr.abort(); } finally { abort(); }
            };
            xhr.open('GET', url, true);
            xhr.responseType = 'arraybuffer';
            xhr.onload = () => {
                if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) resolve(xhr.response);
                else reject(new Error(`HTTP ${xhr.status} for ${url}`));
            };
            xhr.onerror = () => reject(new Error(`network error for ${url}`));
            xhr.onabort = abort;
            xhr.send();
        });
        entry.promise = encodedPromise.then(async (encoded) => {
            if (this.audioContext !== audioContext || this.audioResourceToken !== resourceToken) return null;
            const buffer = await audioContext.decodeAudioData(encoded);
            if (this.audioContext !== audioContext || this.audioResourceToken !== resourceToken) return null;
            this.retainAudioBuffer(this.oneShotBuffers, url, buffer, ONE_SHOT_CACHE_BYTES);
            return buffer;
        }).finally(() => {
            if (this.oneShotLoads.get(url) === entry) this.oneShotLoads.delete(url);
        });
        this.oneShotLoads.set(url, entry);
        return entry.promise;
    }

    /** Small LRU caches bound retained PCM without affecting sources already playing. */
    retainAudioBuffer(cache, key, buffer, byteBudget) {
        const bytes = audioBufferBytes(buffer);
        if (bytes > byteBudget) return;
        cache.delete(key);
        let retainedBytes = 0;
        for (const cached of cache.values()) retainedBytes += audioBufferBytes(cached);
        while (cache.size && (retainedBytes + bytes > byteBudget || cache.size >= AUDIO_CACHE_ENTRIES)) {
            const oldest = cache.keys().next().value;
            retainedBytes -= audioBufferBytes(cache.get(oldest));
            cache.delete(oldest);
        }
        cache.set(key, buffer);
    }

    /** Disconnect each finished voice, including all gains/filters it owns. */
    trackAudioVoice(sources, nodes, onended = null) {
        let remaining = sources.length;
        const voice = { stop: null };
        const connectedNodes = new Set(nodes);
        const disconnect = () => {
            for (const source of sources) source.onended = null;
            for (const node of connectedNodes) {
                try { node.disconnect(); } catch { /* already disconnected */ }
            }
            connectedNodes.clear();
            this.activeAudioVoices.delete(voice);
        };
        voice.stop = () => {
            for (const source of sources) {
                source.onended = null;
                try { source.stop(); } catch { /* already stopped */ }
            }
            disconnect();
        };
        if (!remaining) {
            disconnect();
            return;
        }
        this.activeAudioVoices.add(voice);
        sources.forEach((source) => {
            source.onended = (event) => {
                source.onended = null;
                try { source.disconnect(); } catch { /* already disconnected */ }
                connectedNodes.delete(source);
                remaining -= 1;
                if (remaining === 0) {
                    disconnect();
                    if (onended) onended(event);
                }
            };
        });
    }

    canPlaySoundEffect() {
        return Boolean(this.audioContext) && !this.isMuted && this.getSfxVolume() > 0;
    }

    /** Keep the original note delays and gain-at-play behavior under one teardown owner. */
    scheduleSoundEffect(callback, delayMs = 0) {
        if (!this.canPlaySoundEffect()) return null;
        const resourceToken = this.audioResourceToken;
        const timer = setTimeout(() => {
            this.soundEffectTimers.delete(timer);
            if (resourceToken === this.audioResourceToken && this.canPlaySoundEffect()) callback();
        }, delayMs);
        this.soundEffectTimers.add(timer);
        return timer;
    }

    bindRuntimeAudioHooks() {
        if (this.runtimeAudioHooks || typeof document === 'undefined') return;

        document.addEventListener('visibilitychange', this.handleVisibilityChange);
        this.runtimeAudioHooks = { document, devices: null };
        // Device notifications are optional. A denied getter must not block
        // context resume, and cleanup must detach from the original target.
        try {
            const devices = globalThis.navigator?.mediaDevices;
            if (devices?.addEventListener) {
                devices.addEventListener('devicechange', this.handleAudioDeviceChange);
                this.runtimeAudioHooks.devices = devices;
            }
        } catch { /* Visibility recovery still works without device events. */ }
    }

    unbindRuntimeAudioHooks() {
        const hooks = this.runtimeAudioHooks;
        if (!hooks) return;
        this.runtimeAudioHooks = null;
        hooks.document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        try {
            hooks.devices?.removeEventListener?.('devicechange', this.handleAudioDeviceChange);
        } catch { /* Device access can be revoked during teardown. */ }
    }

    disposeAudioAnalysis() {
        AudioAnalyzer.setDirectOutput(this.audioContext, this.audioElement, false);
        if (this.audioAnalyzer?.dispose) {
            try {
                this.audioAnalyzer.dispose();
            } catch (error) {
                console.warn('[SoundManager] Failed to dispose audio analyzer:', error);
            }
        }
        this.audioAnalyzer = null;
        if (this.musicGainWired && this.audioElement) {
            this.audioElement.volume = clampUnitVolume(this._getCurrentMusicVolume(), this.getMusicVolume());
        }
        this.musicGainWired = false;
        this.lastAudioAnalysis = {
            bassEnergy: 0,
            midEnergy: 0,
            trebleEnergy: 0,
            overallEnergy: 0,
            beatDetected: false,
        };
        this.lastAnalyzerBootstrapError = null;
    }

    /**
     * Attach the analyser graph at idle (creating the AudioContext then) — never on the boot
     * path. Idempotent; `?audioAnalysisSync=1` restores the synchronous attach for A/B.
     */
    scheduleDeferredAudioAnalysis() {
        if (this.audioContext || this._deferredAnalysisHandle) return;
        let sync = false;
        try {
            sync = typeof window !== 'undefined'
                && new URLSearchParams(window.location?.search || '').get('audioAnalysisSync') === '1';
        } catch { /* no window */ }
        if (sync || typeof window === 'undefined') {
            this.ensureAudioAnalysisReady({ force: true });
            return;
        }
        const run = () => {
            this._deferredAnalysisHandle = null;
            this._deferredAnalysisKind = null;
            if (!this.audioElement) return;
            this.ensureAudioAnalysisReady({ force: true });
        };
        if (typeof window.requestIdleCallback === 'function') {
            this._deferredAnalysisKind = 'idle';
            this._deferredAnalysisHandle = window.requestIdleCallback(run, { timeout: 2500 });
        } else {
            this._deferredAnalysisKind = 'timeout';
            this._deferredAnalysisHandle = setTimeout(run, 1200);
        }
    }

    ensureAudioAnalysisReady({ force = false } = {}) {
        if (typeof performance !== 'undefined' && performance.now) {
            const nowMs = performance.now();
            if (!force && nowMs - this.lastAnalyzerBootstrapAtMs < this.analyzerBootstrapCooldownMs) {
                return this.audioAnalyzer;
            }
            this.lastAnalyzerBootstrapAtMs = nowMs;
        }

        if (!this.audioElement) {
            return null;
        }

        try {
            if (!this.audioContext) {
                this.resumeAudioContext();
            }
        } catch (error) {
            const message = error?.message || String(error);
            if (this.lastAnalyzerBootstrapError !== message) {
                console.warn('[SoundManager] Unable to initialize audio context for analyzer:', message);
                this.lastAnalyzerBootstrapError = message;
            }
            return this.audioAnalyzer;
        }

        if (this.audioContext?.state === 'suspended' || this.audioContext?.state === 'interrupted') {
            this.audioContext.resume().catch((error) => {
                const message = error?.message || String(error);
                if (this.lastAnalyzerBootstrapError !== message) {
                    console.warn('[SoundManager] Unable to resume audio context for analyzer:', message);
                    this.lastAnalyzerBootstrapError = message;
                }
            });
        }

        if (!this.audioAnalyzer && this.audioContext && this.audioElement) {
            try {
                this.audioAnalyzer = new AudioAnalyzer(this.audioContext, this.audioElement);
                this.lastAnalyzerBootstrapError = null;

                // Insert musicGainNode between analyser and destination for sample-accurate volume control.
                // AudioAnalyzer wires: source -> analyser -> destination
                // We rewire to:        source -> analyser -> musicGainNode -> destination
                if (this.musicGainNode && !this.musicGainWired && this.audioAnalyzer.analyserNode) {
                    const { analyserNode } = this.audioAnalyzer;
                    try {
                        // Keep the direct path until the replacement reaches the speakers.
                        this.musicGainNode.connect(this.musicMuffleNode || this.audioContext.destination);
                        analyserNode.connect(this.musicGainNode);
                        analyserNode.disconnect(this.audioContext.destination);
                        this.musicGainWired = true;
                        // Transfer the live element volume, including an unfinished
                        // frame-based fade. A scheduled gain ramp already owns its level.
                        if (this.volumeFadeKind === 'timeout') this.audioElement.volume = 1;
                        else this.setAudioElementVolume(this.audioElement.volume);
                    } catch (e) {
                        this.musicGainWired = false;
                        try { analyserNode.disconnect(this.musicGainNode); } catch { /* Never connected. */ }
                        analyserNode.connect(this.audioContext.destination); // Idempotent if still connected.
                        console.warn('[SoundManager] Could not wire musicGainNode:', e.message);
                    }
                }
            } catch (error) {
                if (this.audioAnalyzer) this.disposeAudioAnalysis();
                AudioAnalyzer.setDirectOutput(this.audioContext, this.audioElement, true);
                const message = error?.message || String(error);
                if (this.lastAnalyzerBootstrapError !== message) {
                    console.warn('[SoundManager] Audio analyzer unavailable:', message);
                    this.lastAnalyzerBootstrapError = message;
                }
                this.audioAnalyzer = null;
            }
        }

        return this.audioAnalyzer;
    }

    /**
     * Returns shared analyzer instance for themes/visual systems.
     * This centralizes MediaElementSource ownership and avoids duplicate-node errors.
     */
    getAnalyzer(createIfMissing = true) {
        if (this.audioAnalyzer) {
            return this.audioAnalyzer;
        }

        if (!createIfMissing) {
            return null;
        }

        return this.ensureAudioAnalysisReady({ force: true });
    }

    hasAudioAnalyzer() {
        return Boolean(this.audioAnalyzer);
    }

    /**
     * Updates and returns the latest audio analysis snapshot.
     * Safe to call every frame from any theme.
     */
    getAudioAnalysis(deltaTime = 1 / 60) {
        const nowMs = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        const isHidden = typeof document !== 'undefined' ? document.hidden : false;
        const minInterval = isHidden
            ? this.hiddenAnalysisUpdateIntervalMs
            : this.analysisUpdateIntervalMs;
        if (this.lastAudioAnalysisAtMs && nowMs - this.lastAudioAnalysisAtMs < minInterval) {
            return this.lastAudioAnalysis;
        }

        let analyzer = this.getAnalyzer(false);
        if (!analyzer && this.isMusicPlaying()) {
            analyzer = this.ensureAudioAnalysisReady();
        }

        if (!analyzer) {
            this.lastAudioAnalysis = {
                bassEnergy: 0,
                midEnergy: 0,
                trebleEnergy: 0,
                overallEnergy: 0,
                beatDetected: false,
            };
            return this.lastAudioAnalysis;
        }

        // The analyser runs at most every analysisUpdateIntervalMs, so it advances by the time
        // since it last ran, not by the caller's frame: given one frame per 33 ms its clock ran at
        // ~20 % of real time at 131 Hz and ~50 % at 60 Hz, so the beat cooldown and the envelopes
        // differed by display (audit 2026-10-23). Capped like a frame step after a stall.
        const sinceLastSec = this.lastAudioAnalysisAtMs
            ? Math.min(0.25, Math.max(0, nowMs - this.lastAudioAnalysisAtMs) / 1000)
            : deltaTime;
        const snapshot = analyzer.update(sinceLastSec);
        this.lastAudioAnalysisAtMs = nowMs;
        this.lastAudioAnalysis = {
            bassEnergy: snapshot.bassEnergy,
            midEnergy: snapshot.midEnergy,
            trebleEnergy: snapshot.trebleEnergy,
            overallEnergy: snapshot.overallEnergy,
            beatDetected: snapshot.beatDetected,
        };
        return this.lastAudioAnalysis;
    }

    /**
     * Creates a tone using Web Audio API
     * @param {number} frequency - Frequency in Hz
     * @param {number} duration - Duration in seconds
     * @param {string} type - Oscillator type ('sine', 'square', 'triangle', 'sawtooth')
     * @param {number} volume - Volume (0-1)
     * @param {Function} onended - Callback when tone ends
     * @param {boolean} isMusic - Whether this is music (affects volume multiplier)
     */
    createTone(
        frequency,
        duration = 0.1,
        type = 'sine',
        volume = 0.3,
        onended = null,
        isMusic = false,
    ) {
        if (!this.audioContext || this.isMuted) return;

        const volumeMultiplier = isMusic ? this.getMusicVolume() : this.getSfxVolume();
        const adjustedVolume = volume * volumeMultiplier;
        if (adjustedVolume <= 0) return;

        let osc;
        let gain;
        try {
            osc = this.audioContext.createOscillator();
            gain = this.audioContext.createGain();
            const destination = this.getToneDestination(isMusic);

            osc.connect(gain);
            gain.connect(destination);

            osc.type = type;
            osc.frequency.setValueAtTime(frequency, this.audioContext.currentTime);

            gain.gain.setValueAtTime(adjustedVolume, this.audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, this.audioContext.currentTime + duration);

            osc.start();
            osc.stop(this.audioContext.currentTime + duration);
        } catch (error) {
            discardFailedVoice([osc], [osc, gain], error);
            return;
        }
        this.trackAudioVoice([osc], [osc, gain], onended);
    }

    /** Reuse random noise beds, retaining the existing white/pink synthesis and level. */
    getNoiseBuffer(type, duration) {
        const { sampleRate } = this.audioContext;
        const requiredFrames = Math.max(1, Math.ceil(sampleRate * duration));
        // Power-of-two lengths share work across nearby envelopes and leave room for
        // a fresh random offset on every play. No looping seam enters the envelope.
        const bufferSize = 2 ** Math.ceil(Math.log2(requiredFrames));
        const noiseType = type === 'pink' ? 'pink' : 'white';
        const key = `${sampleRate}:${noiseType}:${bufferSize}`;
        const cached = this.noiseBuffers.get(key);
        if (cached) {
            this.noiseBuffers.delete(key);
            this.noiseBuffers.set(key, cached);
            return cached;
        }
        const buffer = this.audioContext.createBuffer(1, bufferSize, sampleRate);
        const data = buffer.getChannelData(0);
        if (noiseType === 'pink') {
            let b0 = 0.0;
            let b1 = 0.0;
            let b2 = 0.0;
            let b3 = 0.0;
            let b4 = 0.0;
            let b5 = 0.0;
            let b6 = 0.0;
            for (let i = 0; i < bufferSize; i++) {
                const white = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
                b6 = white * 0.115926;
            }
        } else {
            for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        }
        this.retainAudioBuffer(this.noiseBuffers, key, buffer, NOISE_CACHE_BYTES);
        return buffer;
    }

    /**
     * Creates a rich, layered tone with multiple oscillators, noise, and filtering
     * @param {Object} params - Sound parameters
     */
    createRichTone({
        oscillators = [], // Array of { type, freq, detune, gain, delay }
        noise = null, // { type: 'white'|'pink', gain }
        envelope = {
            attack: 0.01, decay: 0.1, sustain: 0, release: 0.1,
        },
        filter = null, // { type, frequency, Q, envAmount }
        duration = 0.2,
        volume = 1.0,
        isMusic = false,
    }) {
        if (!this.audioContext || this.isMuted) return;

        const volumeMultiplier = isMusic ? this.getMusicVolume() : this.getSfxVolume();
        const masterGainValue = volume * volumeMultiplier;
        if (masterGainValue <= 0) return;

        const nodes = [];
        const sources = [];
        try {
            const now = this.audioContext.currentTime;
            const masterGain = this.audioContext.createGain();
            nodes.push(masterGain);
            masterGain.connect(this.getToneDestination(isMusic));

            // Master Envelope
            masterGain.gain.setValueAtTime(0, now);
            masterGain.gain.linearRampToValueAtTime(masterGainValue, now + envelope.attack);
            masterGain.gain.exponentialRampToValueAtTime(
                Math.max(0.001, masterGainValue * (envelope.sustain || 0)),
                now + envelope.attack + envelope.decay,
            );

            const releaseStart = now + duration;
            if (envelope.release) {
                masterGain.gain.exponentialRampToValueAtTime(0.001, releaseStart + envelope.release);
            } else {
                masterGain.gain.exponentialRampToValueAtTime(0.001, releaseStart + 0.01);
            }

            // Filter
            let destination = masterGain;
            if (filter) {
                const biquadFilter = this.audioContext.createBiquadFilter();
                nodes.push(biquadFilter);
                biquadFilter.type = filter.type || 'lowpass';
                biquadFilter.Q.value = filter.Q || 1;
                biquadFilter.frequency.setValueAtTime(filter.frequency || 1000, now);

                if (filter.envAmount) {
                    biquadFilter.frequency.linearRampToValueAtTime(
                        (filter.frequency || 1000) + filter.envAmount,
                        now + envelope.attack,
                    );
                    biquadFilter.frequency.exponentialRampToValueAtTime(
                        filter.frequency || 1000,
                        now + envelope.attack + envelope.decay,
                    );
                }

                biquadFilter.connect(masterGain);
                destination = biquadFilter;
            }

            // Oscillators
            oscillators.forEach((oscDef) => {
                const osc = this.audioContext.createOscillator();
                nodes.push(osc);
                sources.push(osc);
                const oscGain = this.audioContext.createGain();

                nodes.push(oscGain);
                osc.type = oscDef.type || 'sine';
                osc.frequency.value = oscDef.freq || 440;
                if (oscDef.detune) osc.detune.value = oscDef.detune;

                oscGain.gain.value = oscDef.gain !== undefined ? oscDef.gain : 1;

                osc.connect(oscGain);
                oscGain.connect(destination);

                const startTime = now + (oscDef.delay || 0);
                osc.start(startTime);
                osc.stop(releaseStart + (envelope.release || 0));
            });

            // Noise
            if (noise) {
                const totalDuration = duration + (envelope.release || 0);
                const buffer = this.getNoiseBuffer(noise.type, totalDuration);

                const noiseSource = this.audioContext.createBufferSource();
                nodes.push(noiseSource);
                sources.push(noiseSource);
                noiseSource.buffer = buffer;
                const noiseGain = this.audioContext.createGain();
                nodes.push(noiseGain);
                noiseGain.gain.value = noise.gain || 0.1;

                noiseSource.connect(noiseGain);
                noiseGain.connect(destination);
                const offset = Math.random() * Math.max(0, buffer.duration - totalDuration);
                noiseSource.start(now, offset);
                noiseSource.stop(now + totalDuration);
            }
        } catch (error) {
            discardFailedVoice(sources, nodes, error);
            return;
        }
        this.trackAudioVoice(sources, nodes);
    }

    /**
     * Initializes tracks from songs.json
     * @returns {Promise<SoundManager>} Returns this for chaining
     */
    initializeTracks() {
        if (this.pendingTrackInitialization) return this.pendingTrackInitialization;
        const resourceToken = this.audioResourceToken;
        const pending = loadSongs().then((songs) => {
            // Teardown retires this owner even if the shared manifest fetch is
            // still useful to another manager or a replacement initialization.
            if (resourceToken !== this.audioResourceToken) return this;
            const recovering = this.songsData === FALLBACK_SONGS;
            this.songsData = songs;
            this.trackNames = songs.map((song) => song.trackKey || nameToKey(song.name));

            // A retry must not interrupt an owned track playing from its bundled URL.
            if (!this.isTrackPlayable(this.musicTrack) || (!recovering && !this.trackNames.includes(this.musicTrack))) {
                this.musicTrack = this.musicAccess.getRestoreTrack();
            }

            // Populate the dropdown
            this.populateMusicDropdown();
            this.preloadDefaultTrack();

            return this;
        }).finally(() => {
            if (this.pendingTrackInitialization === pending) this.pendingTrackInitialization = null;
        });
        this.pendingTrackInitialization = pending;
        return pending;
    }

    retryMusicCatalog() {
        return this.songsData === FALLBACK_SONGS ? this.initializeTracks() : null;
    }

    setThemeCollection(collection) {
        if (this.musicAccess.collection === collection) return;
        this.collectionUnsubscribe?.();
        this.musicAccess.collection = collection || null;
        const refresh = () => {
            this.populateMusicDropdown();
            if (!this.isTrackPlayable(this.musicTrack)) {
                this.stopBackgroundMusic();
                this.setTrack(this.musicAccess.getRestoreTrack());
            }
            window.dispatchEvent(new CustomEvent('musicCollectionChanged'));
        };
        this.collectionUnsubscribe = collection?.subscribe?.(refresh) || null;
        refresh();
    }

    canSelectTrack(trackKey) {
        return this.musicAccess.isOwned(trackKey);
    }

    isTrackPlayable(trackKey) {
        return this.musicAccess.canPlay(trackKey);
    }

    getSelectableSongs() {
        return this.songsData.filter((song) => this.canSelectTrack(song.trackKey || nameToKey(song.name)));
    }

    getOdysseyMusicContextTrack() {
        return this.musicAccess.getActiveContext()?.token.trackKey || null;
    }

    setOdysseyMusicContext(options = {}) {
        const token = this.musicAccess.begin(options);
        if (!token) return null;
        // On a chapter reversal, setTrack must see the pending switch to
        // cancel the old fade and restore the still-playing source's level.
        if (!this.isTrackActuallyPlaying(token.trackKey)) this.invalidatePendingMusicRequest();
        this.setTrack(token.trackKey, { ...options, reason: options.reason || 'odyssey-authored-music' });
        return token;
    }

    clearOdysseyMusicContext(token, { restore = true } = {}) {
        if (!this.musicAccess.end(token)) return false;
        const wasPlaying = this.isMusicPlaying();
        this.stopBackgroundMusic();
        this.setTrack(this.musicAccess.getRestoreTrack(), { play: restore && wasPlaying, persist: false });
        return true;
    }

    async resumeBackgroundMusic() {
        if (this.isMuted || !this.isTrackPlayable(this.musicTrack)) return false;
        // A failed source keeps its address, but only a new load can clear the media error.
        if (!this.audioElement || this.audioElement.error || this.getActualTrackKey() !== this.musicTrack) {
            await this.startBackgroundMusic();
        } else {
            const requestToken = this.trackRequestToken;
            // Once Web Audio owns the element, the analyser chain is its only way to the
            // speakers, and an audio device change while paused tore it down (AUDIO-01).
            if (this.audioContext) this.ensureAudioAnalysisReady({ force: true });
            try {
                await this.playMusicElement(this.musicTrack);
            } catch (error) {
                if (error?.name === 'AbortError') return false;
                throw error;
            }
            if (requestToken !== this.trackRequestToken || !this.isTrackPlayable(this.musicTrack)) return false;
        }
        return this.isMusicPlaying();
    }

    /**
     * Populates the music track dropdown in the UI
     */
    populateMusicDropdown() {
        const dropdown = document.getElementById('music-track');
        if (!dropdown) return;

        dropdown.innerHTML = '';

        this.songsData.forEach((song) => {
            const option = document.createElement('option');
            option.value = song.trackKey || nameToKey(song.name);
            option.disabled = !this.canSelectTrack(option.value);
            option.textContent = `${song.name}${option.disabled ? ' · Locked in Odyssey' : ''}`;
            dropdown.appendChild(option);
        });

        dropdown.value = this.musicTrack;
    }

    normalizeAudioUrl(url) {
        if (!url) return null;
        try {
            return new URL(url, window.location.href).href;
        } catch {
            return String(url);
        }
    }

    resolveTrackUrl(trackKey) {
        if (!getThemeForMusic(trackKey)) return null;
        const song = this.songsData.find((entry) => (entry.trackKey || nameToKey(entry.name)) === trackKey);
        const songPath = song?.path || getThemeMusic(getThemeForMusic(trackKey))?.path;
        if (!songPath) return null;
        return this.normalizeAudioUrl(songPath);
    }

    shouldPreloadMusicTrack() {
        if (typeof window === 'undefined' || typeof Audio === 'undefined') {
            return false;
        }

        if (window.electronAPI || window.electronDisplay) {
            return false;
        }

        return window.location?.protocol !== 'file:';
    }

    preloadDefaultTrack() {
        if (!this.isTrackPlayable(this.musicTrack)) return;
        if (!this.shouldPreloadMusicTrack()) {
            return;
        }

        const trackUrl = this.resolveTrackUrl(this.musicTrack);
        if (!trackUrl || this.preloadedTrackKey === this.musicTrack) {
            return;
        }

        if (this.preloadAudioElement) {
            this.preloadAudioElement.src = '';
            this.preloadAudioElement = null;
        }

        this.preloadAudioElement = new Audio();
        this.preloadAudioElement.preload = 'auto';
        this.preloadAudioElement.src = trackUrl;
        this.preloadAudioElement.load();
        this.preloadedTrackKey = this.musicTrack;
    }

    resolveTrackKeyFromUrl(url) {
        const normalizedUrl = this.normalizeAudioUrl(url);
        if (!normalizedUrl) return null;

        // The selected song can come from the bundled catalog even when a
        // stalled or partial manifest only listed the starter. Check the same
        // URL used for playback before scanning the list for an outgoing song.
        const selected = resolveMusicTrackKey(this.musicTrack);
        if (selected && this.resolveTrackUrl(selected) === normalizedUrl) return selected;
        for (const trackKey of this.trackNames) {
            if (trackKey === selected) continue;
            const trackUrl = this.resolveTrackUrl(trackKey);
            if (trackUrl && trackUrl === normalizedUrl) {
                return trackKey;
            }
        }

        return null;
    }

    getActualTrackKey() {
        if (!this.audioElement) return null;
        const currentSrc = this.audioElement.currentSrc || this.audioElement.src;
        return this.resolveTrackKeyFromUrl(currentSrc);
    }

    isTrackActuallyPlaying(trackKey) {
        if (!trackKey || !this.audioElement) return false;
        const actualTrack = this.getActualTrackKey();
        return actualTrack === trackKey && !this.audioElement.paused && !this.audioElement.ended;
    }

    async ensureTrackPlaybackSynced(options = {}) {
        const { reason = 'manual-sync', force = false, waitForFade = true } = options;
        const selectedTrack = this.musicTrack;
        const requestToken = this.trackRequestToken;

        if (!selectedTrack || !this.isTrackPlayable(selectedTrack)) {
            return;
        }

        let actualTrack = this.getActualTrackKey();
        let isPlaying = this.isMusicPlaying();
        const isPendingSelectedTrack = this.pendingTrackKey === selectedTrack;

        this.lastRequestedTrackKey = selectedTrack;

        if (isPendingSelectedTrack) {
            // Odyssey can reveal once the requested media is playing while its
            // owned switch continues the fade. Other callers retain full-fade waits.
            await (waitForFade ? this.trackSwitchPromise
                : this.pendingTrackPlayback?.promise || this.trackSwitchPromise).catch(() => { });

            // A newer selection, stop or teardown owns playback now. Never revive
            // this captured selection after waiting for a superseded switch.
            if (requestToken !== this.trackRequestToken || selectedTrack !== this.musicTrack
                || !this.isTrackPlayable(selectedTrack)) return;

            actualTrack = this.getActualTrackKey();
            isPlaying = this.isMusicPlaying();

            const isStillMismatched = actualTrack !== selectedTrack || (!this.isMuted && !isPlaying);
            if (!isStillMismatched) {
                return;
            }
        }

        const hasMismatch = actualTrack !== selectedTrack || (!this.isMuted && !isPlaying);
        if (!hasMismatch) {
            return;
        }

        if (this.isMuted) {
            return;
        }

        const targetUrl = this.resolveTrackUrl(selectedTrack);
        if (!targetUrl) {
            return;
        }

        const switching = this.playAudioFile(targetUrl, {
            trackKey: selectedTrack,
            reason,
            forceSwitch: force && actualTrack !== selectedTrack,
        });
        await (waitForFade ? switching : this.pendingTrackPlayback?.promise || switching);
    }

    emitMusicPlaybackError(detail = {}) {
        if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
            return;
        }

        window.dispatchEvent(new CustomEvent('musicPlaybackError', {
            detail,
        }));
    }

    createSupersededRequestError() {
        const error = new Error('Track switch superseded by a newer request');
        error.name = 'AbortError';
        return error;
    }

    assertTrackRequestIsCurrent(requestToken, trackKey) {
        if (requestToken !== this.trackRequestToken || !this.isTrackPlayable(trackKey)) {
            throw this.createSupersededRequestError();
        }
    }

    markTrackPlaybackStarted(requestToken) {
        if (this.pendingTrackPlayback?.requestToken === requestToken) {
            this.pendingTrackPlayback.resolve(true);
        }
    }

    async performTrackSwitch({
        filename,
        trackKey,
        requestToken,
        useFade = true,
        forceSwitch = false,
        fadeOutMs = this.trackFadeOutMs,
        fadeInMs = this.trackFadeInMs,
    }) {
        this.assertTrackRequestIsCurrent(requestToken, trackKey);
        if (this.normalizeAudioUrl(filename) !== this.resolveTrackUrl(trackKey)) {
            throw this.createSupersededRequestError();
        }
        let ownedFadeToken = this.volumeFadeToken;

        if (!this.audioElement) {
            this.audioElement = new Audio();
            this.audioElement.addEventListener('ended', this.onAudioEnded);
        }

        const requestedUrl = this.normalizeAudioUrl(filename);
        const currentUrl = this.normalizeAudioUrl(this.audioElement.currentSrc || this.audioElement.src);
        // A source that failed to load leaves the element in error with its address still set.
        // That address is then one to load again, not "the same source": the fallback switch in
        // playAudioFile used to call play() on the failed element, which rejected at once, and
        // the orb played in silence (live site, 2026-11-27: one entry in four of one orb ended
        // "MEDIA_ELEMENT_ERROR: Format error" on a file the server serves).
        const failedToLoad = Boolean(this.audioElement.error);
        const isSameSource = Boolean(requestedUrl) && requestedUrl === currentUrl && !failedToLoad;
        const isPlaying = !this.audioElement.paused && !this.audioElement.ended;

        if (!forceSwitch && isSameSource && isPlaying) {
            this.audioElement.muted = this.isMuted;
            this.audioElement.loop = false;
            if (!this.isMuted) {
                this.setAudioElementVolume(this.getMusicVolume());
            }
            this.lastAppliedTrackKey = this.getActualTrackKey() || trackKey || null;
            this.markTrackPlaybackStarted(requestToken);
            return ownedFadeToken;
        }

        const isSourceSwitch = !isSameSource;

        // Preload new audio source during fade-out to eliminate the silence gap.
        // The browser caches the fetched data so the subsequent src swap is instant.
        let preloadElement = null;
        try {
            // The load after a failed one is a single plain load: nothing is playing to bridge.
            if (isSourceSwitch && !failedToLoad) {
                preloadElement = new Audio();
                preloadElement.preload = 'auto';
                preloadElement.src = filename;
                preloadElement.load();
            }

            if (useFade && isSourceSwitch && isPlaying && !this.isMuted) {
                const fading = this.fadeMusicVolume(0, fadeOutMs);
                ownedFadeToken = this.volumeFadeToken;
                await fading;
            } else {
                this.cancelMusicVolumeFade();
                ownedFadeToken = this.volumeFadeToken;
            }

            this.assertTrackRequestIsCurrent(requestToken, trackKey);
            await this.pauseAudioElement(true, { switching: true });
            this.assertTrackRequestIsCurrent(requestToken, trackKey);

            if (isSourceSwitch) {
                this.audioElement.src = filename;
            }

            const shouldFadeIn = useFade && isSourceSwitch && !this.isMuted;
            this.setAudioElementVolume(shouldFadeIn ? 0 : this.getMusicVolume());
            this.audioElement.muted = this.isMuted;
            this.audioElement.loop = false;

            // The analyser (music-reactive visuals) needs the AudioContext; the music does not. On a
            // cold boot `new AudioContext()` blocks the main thread while the audio service starts —
            // measured 346 ms on the menu's first track (Electron CPU profile, 2026-08-21; 60 ms in a
            // bare window, the rest is contention with the GPU process starting alongside). So the
            // FIRST context is created at idle, after the track is already playing; once it exists
            // the analyser attaches synchronously as before.
            if (this.audioContext) {
                this.ensureAudioAnalysisReady({ force: true });
            } else {
                this.scheduleDeferredAudioAnalysis();
            }

            await this.playMusicElement(trackKey);

            this.assertTrackRequestIsCurrent(requestToken, trackKey);

            this.markTrackPlaybackStarted(requestToken);

            if (shouldFadeIn) {
                const fading = this.fadeMusicVolume(this.getMusicVolume(), fadeInMs);
                ownedFadeToken = this.volumeFadeToken;
                await fading;
            }

            this.lastAppliedTrackKey = this.getActualTrackKey() || trackKey || null;
            return ownedFadeToken;
        } finally {
            // Superseded switches must release their preloader too.
            if (preloadElement) {
                preloadElement.src = '';
                preloadElement.load();
            }
        }
    }

    /**
     * Sets the active music track
     * @param {string} trackName - Track name/key
     */
    setTrack(requestedTrack, options = {}) {
        // A caller may still hold the key a retitled song used to have (a cloud copy, an old save).
        const trackName = resolveMusicTrackKey(requestedTrack);
        if (!this.isTrackPlayable(trackName) || !this.resolveTrackUrl(trackName)) return false;
        const previousTrack = this.musicTrack;
        const didSelectionChange = previousTrack !== trackName;
        const hasPendingSameRequest = this.pendingTrackKey === trackName;
        const shouldPlay = options.play !== false && !this.isMuted;
        // Selecting the audible track again needs no play(), but still
        // supersedes a queued switch or fade away from that track.
        if (this.pendingTrackKey && !hasPendingSameRequest
            && (!shouldPlay || this.isTrackActuallyPlaying(trackName))) {
            this.invalidatePendingMusicRequest();
            this.setAudioElementVolume(this.getMusicVolume());
        }

        this.pendingThemeLinkedTrack = null;
        this.musicTrack = trackName;
        this.lastRequestedTrackKey = trackName;

        // Persist the selection via the real settings manager (matches the
        // applyAutoThemeChange path below). The previous globalThis.saveSettings
        // call was a no-op — no such global exists.
        const temporary = Boolean(this.musicAccess.getActiveContext());
        if (!temporary) this.musicAccess.remember(trackName);
        if (!temporary && options.persist !== false && didSelectionChange && this.settingsManager) {
            this.settingsManager.update({ musicTrack: trackName });
            this.settingsManager.save();
        }

        const dropdown = document.getElementById('music-track');
        if (dropdown) dropdown.value = trackName;

        if (shouldPlay && !hasPendingSameRequest && !this.isTrackActuallyPlaying(trackName)) {
            this.startBackgroundMusic({
                trackKey: trackName,
                reason: options.reason || 'set-track',
                forceSwitch: options.forceSwitch,
                fadeOutMs: options.fadeOutMs,
                fadeInMs: options.fadeInMs,
            });
        }

        // Apply auto theme change if enabled
        if (didSelectionChange && !temporary) {
            this.applyAutoThemeChange(trackName);
        }

        // Dispatch track change event for UI components to listen
        window.dispatchEvent(new CustomEvent('musicTrackChanged', {
            detail: { trackName },
        }));
        return true;
    }

    /**
     * Switches to the next track
     */
    nextTrack() {
        const contextual = this.getOdysseyMusicContextTrack();
        if (contextual) return this.setTrack(contextual);
        const available = this.getSelectableSongs().map((song) => song.trackKey || nameToKey(song.name));
        if (!available.length) return false;
        const currentIndex = available.indexOf(this.musicTrack);
        return this.setTrack(available[(currentIndex + 1) % available.length]);
    }

    /**
     * Switches to the previous track
     */
    previousTrack() {
        const contextual = this.getOdysseyMusicContextTrack();
        if (contextual) return this.setTrack(contextual);
        const available = this.getSelectableSongs().map((song) => song.trackKey || nameToKey(song.name));
        if (!available.length) return false;
        const currentIndex = available.indexOf(this.musicTrack);
        return this.setTrack(available[(currentIndex - 1 + available.length) % available.length]);
    }

    /**
     * Sets the active sound set
     * @param {string} setName - Sound set name ('Retro', 'Zen', 'Pulse', or 'Nebula')
     */
    setSoundSet(setName) {
        this.soundSet = resolveSoundSet(setName);
        this.sfxPlayer?.setSoundSet(this.soundSet);
    }

    /**
     * Applies theme-linked music if enabled
     * @param {string} themeName - Theme name
     */
    applyThemeLinkedMusic(themeName) {
        if (!this.settingsManager) return;

        const settings = this.settingsManager.get();
        if (!settings.themeLinkedMode) return;

        const linkedSong = getSongForTheme(themeName, this.songsData);
        if (linkedSong) {
            if (this.themeLinkSuspended) {
                console.log(`🎵 Theme-linked music deferred (suspended): ${themeName} → ${linkedSong}`);
                this.pendingThemeLinkedTrack = linkedSong;
                return;
            }
            console.log(`🎵 Theme-linked: ${themeName} → ${linkedSong}`);
            this.setTrack(linkedSong);
        } else {
            console.log(`🎵 No theme match for ${themeName}, continuing current track`);
            this.pendingThemeLinkedTrack = null;
        }
    }

    /**
     * Applies auto theme change if enabled
     * @param {string} trackName - Track name/key
     */
    async applyAutoThemeChange(trackName) {
        const requestToken = ++this.autoThemeRequestToken;
        const resourceToken = this.audioResourceToken;
        if (!this.settingsManager || !this.themeManager) return;

        const settings = this.settingsManager.get();
        if (!settings.autoThemeChange || !settings.themeLinkedMode || this.themeLinkSuspended) return;

        const { themeManager, settingsManager } = this;
        const isCurrent = () => requestToken === this.autoThemeRequestToken
            && resourceToken === this.audioResourceToken
            && !this.themeLinkSuspended
            && themeManager === this.themeManager
            && settingsManager === this.settingsManager;
        try {
            const { THEMES } = await import('../core/constants.js');
            if (!isCurrent()) return;
            const linkedTheme = getThemeForSong(trackName, THEMES);
            if (linkedTheme) {
                if (themeManager.canSelectTheme?.(linkedTheme) === false
                    || themeManager.isThemeUnlocked?.(linkedTheme) === false) return;
                console.log(`🎨 Auto theme change: ${trackName} → ${linkedTheme}`);
                const switching = themeManager.switchTheme(linkedTheme);
                const themeIntent = themeManager.themeIntentGeneration;
                const appliedTheme = await switching;
                if (!isCurrent() || themeIntent !== themeManager.themeIntentGeneration
                    || !appliedTheme || appliedTheme !== themeManager.activeThemeName
                    || themeManager.isThemeUnlocked?.(appliedTheme) === false) return;
                settingsManager.update({ backgroundTheme: appliedTheme });
                const bgSelect = document.getElementById('background-theme');
                if (bgSelect) bgSelect.value = appliedTheme;
                settingsManager.save();
            } else {
                console.log(`🎨 No theme match for ${trackName}`);
            }
        } catch (error) {
            console.warn('[SoundManager] Automatic theme change failed:', error);
        }
    }

    // ==================== Sound Effect Wrappers ====================

    playMove() {
        if (this.sfxPlayer) this.sfxPlayer.playMove();
    }

    playRotate() {
        if (this.sfxPlayer) this.sfxPlayer.playRotate();
    }

    playDrop() {
        if (this.sfxPlayer) this.sfxPlayer.playDrop();
    }

    playLineClear() {
        if (this.sfxPlayer) this.sfxPlayer.playLineClear();
    }

    playLevelUp() {
        if (this.sfxPlayer) this.sfxPlayer.playLevelUp();
    }

    playGameOver() {
        if (this.sfxPlayer) this.sfxPlayer.playGameOver();
    }

    /**
     * PHASE 3.4: Play garbage received sound
     */
    playGarbageReceived() {
        if (this.sfxPlayer) this.sfxPlayer.playGarbageReceived();
    }

    /**
     * PHASE 3.4: Play garbage countered sound
     */
    playGarbageCountered() {
        if (this.sfxPlayer) this.sfxPlayer.playGarbageCountered();
    }

    /**
     * PHASE 3.4: Play player death sound
     */
    playPlayerDeath() {
        if (this.sfxPlayer) this.sfxPlayer.playPlayerDeath();
    }

    /**
     * Play garbage send sound (already exists in sound sets)
     */
    playGarbageSend() {
        if (this.sfxPlayer) this.sfxPlayer.playGarbageSend();
    }

    playOdysseyStinger(stingerName, options = {}) {
        if (!this.audioContext) {
            this.resumeAudioContext();
        }
        if (!this.canPlaySoundEffect()) return;

        const intensity = clampUnitVolume(options.intensity ?? 1, 1);
        const volume = 0.32 * intensity;
        const play = (params, delayMs = 0) => {
            const run = () => this.createRichTone({
                ...params,
                volume: (params.volume ?? volume) * intensity,
            });
            if (delayMs > 0) {
                this.scheduleSoundEffect(run, delayMs);
            } else {
                run();
            }
        };
        if (!this.odysseyStingerTones(stingerName, volume, play)) this.playLevelUp();
    }

    /**
     * An Odyssey stinger's tones, each handed to `play(params, delayMs)`: a seam plays them
     * (`playOdysseyStinger`), and the resting map makes their noise beds ahead
     * (`prepareOdysseyStinger`).
     * @returns {boolean} whether the stinger is one of these
     */
    odysseyStingerTones(stingerName, volume, play) {
        switch (stingerName) {
        case 'steam-quench':
            play({
                oscillators: [{
                    type: 'sine',
                    freq: 72,
                    gain: 0.45,
                }],
                noise: {
                    type: 'pink',
                    gain: 0.12,
                },
                filter: {
                    type: 'lowpass',
                    frequency: 420,
                    Q: 0.8,
                    envAmount: -240,
                },
                envelope: {
                    attack: 0.02, decay: 0.35, sustain: 0.15, release: 0.45,
                },
                duration: 0.45,
                volume,
            });
            play({
                oscillators: [{
                    type: 'triangle',
                    freq: 420,
                    gain: 0.16,
                }],
                noise: {
                    type: 'white',
                    gain: 0.08,
                },
                filter: {
                    type: 'bandpass',
                    frequency: 900,
                    Q: 1.2,
                },
                envelope: {
                    attack: 0.01, decay: 0.16, sustain: 0.02, release: 0.16,
                },
                duration: 0.16,
                volume: volume * 0.65,
            }, 110);
            break;
        case 'surface-breach':
            play({
                oscillators: [
                    {
                        type: 'sine',
                        freq: 196,
                        gain: 0.24,
                    },
                    {
                        type: 'triangle',
                        freq: 392,
                        gain: 0.16,
                        delay: 0.04,
                    },
                ],
                noise: {
                    type: 'white',
                    gain: 0.07,
                },
                filter: {
                    type: 'highpass',
                    frequency: 320,
                    Q: 0.7,
                },
                envelope: {
                    attack: 0.015, decay: 0.32, sustain: 0.1, release: 0.38,
                },
                duration: 0.42,
                volume,
            });
            break;
        case 'ridgeline-rise':
            [110, 147, 196].forEach((freq, index) => play({
                oscillators: [{
                    type: 'triangle',
                    freq,
                    gain: 0.22,
                }],
                filter: {
                    type: 'lowpass',
                    frequency: 620 + index * 180,
                    Q: 0.6,
                },
                envelope: {
                    attack: 0.08, decay: 0.25, sustain: 0.18, release: 0.55,
                },
                duration: 0.44,
                volume: volume * 0.62,
            }, index * 90));
            break;
        case 'summit-liftoff':
            play({
                oscillators: [
                    {
                        type: 'sine',
                        freq: 262,
                        gain: 0.2,
                    },
                    {
                        type: 'sine',
                        freq: 524,
                        gain: 0.12,
                        delay: 0.08,
                    },
                ],
                noise: {
                    type: 'pink',
                    gain: 0.05,
                },
                filter: {
                    type: 'highpass',
                    frequency: 260,
                    Q: 0.6,
                    envAmount: 900,
                },
                envelope: {
                    attack: 0.12, decay: 0.45, sustain: 0.2, release: 0.75,
                },
                duration: 0.62,
                volume,
            });
            break;
        case 'atmosphere-edge':
            play({
                oscillators: [
                    {
                        type: 'sine',
                        freq: 55,
                        gain: 0.34,
                    },
                    {
                        type: 'triangle',
                        freq: 220,
                        gain: 0.1,
                        delay: 0.12,
                    },
                ],
                filter: {
                    type: 'lowpass',
                    frequency: 280,
                    Q: 1.4,
                    envAmount: 360,
                },
                envelope: {
                    attack: 0.18, decay: 0.7, sustain: 0.18, release: 0.9,
                },
                duration: 0.78,
                volume: volume * 1.08,
            });
            break;
        case 'lensing-engage':
            play({
                oscillators: [
                    {
                        type: 'sine',
                        freq: 38,
                        gain: 0.5,
                    },
                    {
                        type: 'sawtooth',
                        freq: 76,
                        gain: 0.09,
                    },
                ],
                noise: {
                    type: 'pink',
                    gain: 0.05,
                },
                filter: {
                    type: 'lowpass',
                    frequency: 180,
                    Q: 2.2,
                    envAmount: -90,
                },
                envelope: {
                    attack: 0.04, decay: 0.55, sustain: 0.22, release: 0.75,
                },
                duration: 0.68,
                volume: volume * 1.1,
            });
            break;
        case 'neon-snap':
            play({
                oscillators: [
                    {
                        type: 'square',
                        freq: 440,
                        gain: 0.16,
                    },
                    {
                        type: 'sawtooth',
                        freq: 880,
                        gain: 0.1,
                        delay: 0.025,
                    },
                    {
                        type: 'sine',
                        freq: 55,
                        gain: 0.32,
                    },
                ],
                filter: {
                    type: 'bandpass',
                    frequency: 1200,
                    Q: 1.8,
                    envAmount: 500,
                },
                envelope: {
                    attack: 0.004, decay: 0.22, sustain: 0.08, release: 0.28,
                },
                duration: 0.28,
                volume: volume * 1.18,
            });
            break;
        default:
            return false;
        }
        return true;
    }

    /**
     * Make the noise beds a stinger plays over, ahead of the seam that plays it. A bed's first
     * making is 2 ms on the page's thread, and it fell in the frame that crosses into the sea,
     * the longest of a first travel (perf audit 2026-12-11). Nothing sounds, and no audio
     * context is made for it.
     * @param {string} stingerName
     * @returns {boolean} whether the beds are made (false while no sound effect may play)
     */
    prepareOdysseyStinger(stingerName) {
        if (!this.canPlaySoundEffect()) return false;
        this.odysseyStingerTones(stingerName, 0, ({ noise, duration = 0.2, envelope }) => {
            // (The length createRichTone asks for: the tone and its release.)
            if (noise) this.getNoiseBuffer(noise.type, duration + (envelope ? (envelope.release || 0) : 0.1));
        });
        return true;
    }

    cancelMusicVolumeFade() {
        this.volumeFadeToken += 1;
        if (this.volumeFadeFrame !== null) {
            if (this.volumeFadeKind === 'timeout') clearTimeout(this.volumeFadeFrame);
            else cancelAnimationFrame(this.volumeFadeFrame);
            this.volumeFadeFrame = null;
        }
        this.volumeFadeKind = null;
        const resolve = this.volumeFadeResolve;
        this.volumeFadeResolve = null;
        // Cancel any in-progress Web Audio gain ramps
        if (this.musicGainNode && this.audioContext) {
            this.musicGainNode.gain.cancelScheduledValues(this.audioContext.currentTime);
        }
        // A switch may be awaiting this fade. Cancelling the scheduler must settle
        // its Promise too, so token checks and the next queued switch can proceed.
        if (resolve) resolve();
    }

    getMusicVolume() {
        this.musicVolume = clampUnitVolume(this.musicVolume, 1.0);
        return this.musicVolume;
    }

    getSfxVolume() {
        this.sfxVolume = clampUnitVolume(this.sfxVolume, 1.0);
        return this.sfxVolume;
    }

    setAudioElementVolume(value) {
        const clamped = clampUnitVolume(value, 1.0);
        if (this.musicGainNode && this.musicGainWired) {
            // Use Web Audio gain node — sample-accurate, no clicks
            this.musicGainNode.gain.value = clamped;
            // Keep audioElement.volume at 1 so the gain node has full dynamic range
            if (this.audioElement) this.audioElement.volume = 1.0;
        } else if (this.audioElement) {
            this.audioElement.volume = clamped;
        }
    }

    _getCurrentMusicVolume() {
        if (this.musicGainNode && this.musicGainWired) {
            return this.musicGainNode.gain.value;
        }
        return this.audioElement ? this.audioElement.volume : 0;
    }

    fadeMusicVolume(targetVolume, durationMs = 0) {
        if (!this.audioElement) {
            this.cancelMusicVolumeFade();
            return Promise.resolve();
        }

        const clampedTarget = Math.max(0, Math.min(1, targetVolume));
        this.cancelMusicVolumeFade();
        if (!Number.isFinite(durationMs) || durationMs <= 0) {
            this.setAudioElementVolume(clampedTarget);
            return Promise.resolve();
        }

        const token = this.volumeFadeToken;
        const startVolume = this._getCurrentMusicVolume();

        if (Math.abs(startVolume - clampedTarget) < 0.001) {
            this.setAudioElementVolume(clampedTarget);
            return Promise.resolve();
        }

        // Prefer Web Audio API scheduling for sample-accurate, click-free fading
        if (this.musicGainNode && this.musicGainWired && this.audioContext) {
            const { gain } = this.musicGainNode;
            const now = this.audioContext.currentTime;
            gain.cancelScheduledValues(now);

            // Web Audio API exponentialRampToValueAtTime cannot start from or target exactly 0.
            // If startVolume is 0, it causes a severe click/pop. Safe floor is 0.0001.
            const safeStart = Math.max(startVolume, 0.0001);
            const safeTarget = Math.max(clampedTarget, 0.0001);

            gain.setValueAtTime(safeStart, now);
            // Use exponentialRamp for perceptual smoothness (human hearing is logarithmic).
            gain.exponentialRampToValueAtTime(safeTarget, now + durationMs / 1000);

            // Keep audioElement.volume at 1 so gain node controls everything
            this.audioElement.volume = 1.0;

            return new Promise((resolve) => {
                this.volumeFadeResolve = resolve;
                this.volumeFadeKind = 'timeout';
                const checkInterval = setTimeout(() => {
                    // Snap to exact target when done
                    if (token === this.volumeFadeToken) {
                        gain.cancelScheduledValues(this.audioContext.currentTime);
                        this.setAudioElementVolume(clampedTarget);
                        this.volumeFadeFrame = null;
                        this.volumeFadeKind = null;
                        this.volumeFadeResolve = null;
                    }
                    resolve();
                }, durationMs + 50);
                // Store so cancelMusicVolumeFade can clear it
                this.volumeFadeFrame = checkInterval;
            });
        }

        // Fallback: requestAnimationFrame with ease-out curve
        const startTime = performance.now();
        return new Promise((resolve) => {
            this.volumeFadeResolve = resolve;
            this.volumeFadeKind = 'raf';
            const tick = (now) => {
                if (token !== this.volumeFadeToken) {
                    resolve();
                    return;
                }
                if (!this.audioElement) {
                    this.volumeFadeFrame = null;
                    this.volumeFadeKind = null;
                    this.volumeFadeResolve = null;
                    resolve();
                    return;
                }

                const progress = Math.min(1, (now - startTime) / durationMs);
                const eased = 1 - (1 - progress) ** 2;
                this.setAudioElementVolume(startVolume + ((clampedTarget - startVolume) * eased));

                if (progress >= 1) {
                    this.volumeFadeFrame = null;
                    this.volumeFadeKind = null;
                    this.volumeFadeResolve = null;
                    this.setAudioElementVolume(clampedTarget);
                    resolve();
                    return;
                }

                this.volumeFadeFrame = requestAnimationFrame(tick);
            };

            this.volumeFadeFrame = requestAnimationFrame(tick);
        });
    }

    // A media element can stay pending indefinitely (including with paused=false).
    // Release the serialized switch and every readiness waiter on cancellation.
    playMusicElement(trackKey) {
        if (this.playPromise) return this.playPromise;
        const element = this.audioElement;
        const playback = element.play();
        this.musicPlaybackPaused = false;
        if (!playback) return undefined;

        let timer;
        const interrupted = new Promise((resolve, reject) => {
            this.cancelPendingPlay = () => {
                clearTimeout(timer);
                this.cancelPendingPlay = null;
                this.playPromise = null;
                reject(this.createSupersededRequestError());
                element.pause();
            };
            timer = setTimeout(() => {
                // Invalidate the token so a mode waiting for this same track
                // cannot immediately start a second unresponsive attempt.
                // A new source was set to zero for its fade-in. Restore the chosen
                // volume on pause so a direct Play retry can actually be heard.
                this.pauseAudioElement(false);
                this.emitMusicPlaybackError({
                    reason: 'playback-timeout',
                    trackKey,
                    requestedSrc: element.src,
                    message: 'Music playback did not start in time',
                });
            }, MUSIC_PLAY_TIMEOUT_MS);
        });
        const pending = Promise.race([playback, interrupted]).finally(() => {
            clearTimeout(timer);
            if (this.playPromise === pending) {
                this.cancelPendingPlay = null;
                this.playPromise = null;
            }
        });
        this.playPromise = pending;
        return pending;
    }

    pauseAudioElement(resetPosition = true, { switching = false } = {}) {
        if (!switching) {
            this.musicPlaybackPaused = true;
            this.invalidatePendingMusicRequest();
        }
        if (!this.audioElement) return;
        if (!this.audioElement.paused) this.audioElement.pause();
        if (resetPosition) this.audioElement.currentTime = 0;
        if (!switching) this.setAudioElementVolume(this.getMusicVolume());
    }

    // ==================== Music Playback ====================

    /**
     * Starts background music (MP3 file from songs folder)
     */
    startBackgroundMusic(options = {}) {
        const {
            trackKey = this.musicTrack,
            reason = 'start-background-music',
            forceSwitch = false,
            fadeOutMs = undefined,
            fadeInMs = undefined,
        } = options;
        if (this.isMuted || !this.isTrackPlayable(trackKey)) return Promise.resolve();
        const songPath = this.resolveTrackUrl(trackKey);
        if (!songPath) return Promise.resolve();

        if (this.musicInterval) {
            clearInterval(this.musicInterval);
            this.musicInterval = null;
        }

        this.lastRequestedTrackKey = trackKey;
        const switchPromise = this.playAudioFile(songPath, {
            trackKey,
            reason,
            forceSwitch,
            fadeOutMs,
            fadeInMs,
        });
        this.currentTrackId = Symbol('music-track');
        return switchPromise;
    }

    /**
     * Plays an MP3 audio file
     * @param {string} filename - Path to the audio file
     */
    playAudioFile(filename, options = {}) {
        if (!filename) return Promise.resolve();
        const requestedTrackKey = options.trackKey || this.resolveTrackKeyFromUrl(filename);
        if (!this.isTrackPlayable(requestedTrackKey)
            || this.normalizeAudioUrl(filename) !== this.resolveTrackUrl(requestedTrackKey)) return Promise.resolve();
        const reason = options.reason || 'play-audio-file';
        const forceSwitch = Boolean(options.forceSwitch);

        this.lastRequestedTrackKey = requestedTrackKey;

        if (this.pendingTrackKey === requestedTrackKey) {
            return this.trackSwitchPromise;
        }

        this.pendingTrackKey = requestedTrackKey;
        const requestToken = ++this.trackRequestToken;
        this.cancelPendingPlay?.();
        this.pendingTrackPlayback?.resolve(false);
        const playback = { requestToken, resolve: null, promise: null };
        playback.promise = new Promise((resolve) => { playback.resolve = resolve; });
        this.pendingTrackPlayback = playback;
        // Wake a superseded switch immediately instead of making the newest selection
        // wait through its old fade. The awakened switch exits at its token check.
        this.cancelMusicVolumeFade();

        this.trackSwitchPromise = this.trackSwitchPromise
            .catch(() => { })
            .then(async () => {
                // Last-request-wins: only the newest queued request is allowed to apply.
                if (requestToken !== this.trackRequestToken) {
                    playback.resolve(false);
                    return;
                }

                let completedFadeToken = null;
                try {
                    completedFadeToken = await this.performTrackSwitch({
                        filename,
                        trackKey: requestedTrackKey,
                        requestToken,
                        useFade: true,
                        forceSwitch,
                        fadeOutMs: options.fadeOutMs,
                        fadeInMs: options.fadeInMs,
                    });
                } catch (error) {
                    if (error?.name === 'AbortError') {
                        return;
                    }

                    try {
                        completedFadeToken = await this.performTrackSwitch({
                            filename,
                            trackKey: requestedTrackKey,
                            requestToken,
                            useFade: false,
                            forceSwitch: true,
                            fadeOutMs: options.fadeOutMs,
                            fadeInMs: options.fadeInMs,
                        });
                    } catch (fallbackError) {
                        if (fallbackError?.name !== 'AbortError') {
                            console.error('[SoundManager] Music switch failed:', fallbackError);
                            this.emitMusicPlaybackError({
                                reason,
                                trackKey: requestedTrackKey,
                                requestedSrc: filename,
                                message: fallbackError?.message || String(fallbackError),
                            });
                        }
                    }
                } finally {
                    // Failed, aborted and successful switches all settle readiness;
                    // only successful play() settles it before the fade completes.
                    playback.resolve(false);
                    if (this.pendingTrackPlayback === playback) this.pendingTrackPlayback = null;
                    if (requestToken === this.trackRequestToken) {
                        this.pendingTrackKey = null;
                        if (this.audioElement) this.audioElement.muted = this.isMuted;
                    }
                    // A presentation restore or user volume change can replace a
                    // track fade after playback readiness. Its newer ramp owns gain.
                    if (requestToken === this.trackRequestToken && completedFadeToken === this.volumeFadeToken) {
                        this.cancelMusicVolumeFade();
                        if (this.audioElement && !this.isMuted) this.setAudioElementVolume(this.getMusicVolume());
                    }
                }
            });

        return this.trackSwitchPromise;
    }

    /**
     * Stops all background music
     */
    stopBackgroundMusic() {
        this.currentTrackId = null;
        if (this.musicInterval) {
            clearInterval(this.musicInterval);
            this.musicInterval = null;
        }
        this.pauseAudioElement();
    }

    invalidatePendingMusicRequest() {
        this.cancelPendingPlay?.();
        this.pendingTrackKey = null;
        this.trackRequestToken += 1;
        this.pendingTrackPlayback?.resolve(false);
        this.pendingTrackPlayback = null;
        this.cancelMusicVolumeFade();
    }

    /** Let sounds with their own playback elements follow the controls while playing. */
    onVolumeChange(listener) {
        this.volumeListeners.add(listener);
        return () => this.volumeListeners.delete(listener);
    }

    /**
     * Toggles mute state
     * @returns {boolean} New mute state
     */
    toggleMute() {
        this.isMuted = !this.isMuted;
        this.syncSfxBusMute();

        if (this.audioElement) {
            this.audioElement.muted = this.isMuted;
        }

        if (this.isMuted) {
            this.stopBackgroundMusic();
        } else {
            this.startBackgroundMusic();
        }
        this.volumeListeners.forEach((listener) => listener('mute'));
        return this.isMuted;
    }

    setMusicVolume(volume) {
        this.musicVolume = clampUnitVolume(volume, 1.0);
        // An older transition ramp must never overwrite the player's new preference.
        this.cancelMusicVolumeFade();
        if (this.audioElement) {
            this.setAudioElementVolume(this.musicVolume);
        }
        this.volumeListeners.forEach((listener) => listener('music'));
    }

    setSFXVolume(volume) {
        this.sfxVolume = clampUnitVolume(volume, 1.0);
        this.syncSfxBusMute();
        this.volumeListeners.forEach((listener) => listener('sfx'));
    }

    cleanup() {
        this.volumeListeners.clear();
        this.collectionUnsubscribe?.();
        this.collectionUnsubscribe = null;
        this.musicAccess.collection = null;
        this.musicAccess.context = null;
        this.audioResourceToken += 1;
        this.pendingTrackInitialization = null;
        for (const timer of this.soundEffectTimers) clearTimeout(timer);
        this.soundEffectTimers.clear();
        this.stopBackgroundMusic();
        if (this._deferredAnalysisHandle !== null) {
            if (this._deferredAnalysisKind === 'idle') window.cancelIdleCallback?.(this._deferredAnalysisHandle);
            else clearTimeout(this._deferredAnalysisHandle);
            this._deferredAnalysisHandle = null;
            this._deferredAnalysisKind = null;
        }
        for (const load of this.oneShotLoads.values()) load.abort?.();
        this.oneShotLoads.clear();
        this.oneShotBuffers.clear();
        this.launchSoundWorker?.terminate();
        this.launchSoundWorker = null;
        this.launchSoundPcm.clear();
        this.noiseBuffers.clear();
        for (const voice of this.activeAudioVoices) voice.stop();
        this.activeAudioVoices.clear();
        this.disposeAudioAnalysis();
        this.unbindRuntimeAudioHooks();

        if (this.audioElement) {
            this.audioElement.removeEventListener('ended', this.onAudioEnded);
            this.audioElement.src = '';
            this.audioElement.load();
            this.audioElement = null;
        }

        if (this.preloadAudioElement) {
            this.preloadAudioElement.src = '';
            this.preloadAudioElement = null;
        }

        this.disposeSfxBus();

        // Explicitly close the single AudioContext on full app teardown, mirroring
        // the disposal already applied to the SFX bus and analyser. close() returns
        // a promise; fire-and-forget, then null the context and its gain node.
        // (Remediation Phase 2 — previously the context was left to GC.)
        if (this.audioContext && typeof this.audioContext.close === 'function'
            && this.audioContext.state !== 'closed') {
            this.audioContext.close().catch(() => { /* already closing/closed */ });
        }
        this.audioContext = null;
        this.musicGainNode = null;
        this.musicMuffleNode = null;

        this.playPromise = null;
        this.currentTrackId = null;
        this.pendingTrackKey = null;
        this.lastRequestedTrackKey = null;
        this.lastAppliedTrackKey = null;
        this.musicInterval = null;
        this.pendingThemeLinkedTrack = null;
        this.preloadedTrackKey = null;
    }

    /**
     * Temporarily suspend automatic theme-linked music switching
     */
    suspendThemeLinkedMusic() {
        this.themeLinkSuspended = true;
        this.autoThemeRequestToken += 1;
    }

    /**
     * Resume theme-linked music switching
     * @param {boolean} applyPending - Whether to apply any deferred track change
     */
    resumeThemeLinkedMusic(applyPending = true) {
        this.themeLinkSuspended = false;
        if (applyPending && this.pendingThemeLinkedTrack) {
            const pendingTrack = this.pendingThemeLinkedTrack;
            this.pendingThemeLinkedTrack = null;
            this.setTrack(pendingTrack);
        } else {
            this.pendingThemeLinkedTrack = null;
        }
    }

    /**
     * Checks if background music is currently playing
     * @returns {boolean} True if an audio element is actively playing
     */
    isMusicPlaying() {
        if (!this.audioElement) {
            return false;
        }
        return !this.audioElement.paused && !this.audioElement.ended;
    }

    // ==================== Procedural Music Generators ====================
    // Note: These are legacy methods kept for compatibility with older themes
    // Most music now comes from MP3 files loaded via playAudioFile

    startGongBathMusic(trackId) {
        const baseNotes = [41.2, 48.99, 55.0, 61.74]; // E1, G1, A1, B1

        const playGong = () => {
            if (this.isMuted || trackId !== this.currentTrackId) return;

            const baseFreq = baseNotes[~~(Math.random() * baseNotes.length)];
            const duration = random(15, 20);
            const mainVolume = random(0.1, 0.2);

            this.createTone(baseFreq, duration, 'sine', mainVolume, null, true);
            this.createTone(baseFreq / 2, duration * 1.1, 'sine', mainVolume * 0.6, null, true);

            for (let i = 2; i < 9; i++) {
                if (Math.random() > 0.65) {
                    const overtoneFreq = baseFreq * (i + random(-0.1, 0.1));
                    const overtoneVolume = (mainVolume / (i * 2)) * random(0.5, 1.0);
                    const overtoneDuration = duration * random(0.7, 1.1);
                    setTimeout(
                        () => {
                            if (this.isMuted || trackId !== this.currentTrackId) return;
                            this.createTone(
                                overtoneFreq,
                                overtoneDuration,
                                'sine',
                                overtoneVolume,
                                null,
                                true,
                            );
                        },
                        random(100, 400),
                    );
                }
            }

            const nextGongIn = random(10000, 18000);
            setTimeout(playGong, nextGongIn);
        };

        playGong();
    }

    startAmbientMusic(trackId) {
        const scale = [261, 311, 349, 392, 466];
        const drone = 130;

        const interval = setInterval(() => {
            if (this.isMuted || trackId !== this.currentTrackId) {
                clearInterval(interval);
                return;
            }
            this.createTone(scale[~~(Math.random() * scale.length)], 0.8, 'sine', 0.15, null, true);
            if (Math.random() > 0.7) {
                this.createTone(
                    scale[~~(Math.random() * scale.length)] / 2,
                    1.2,
                    'sine',
                    0.1,
                    null,
                    true,
                );
            }
            if (Math.random() > 0.9) {
                this.createTone(drone, 2.5, 'sine', 0.08, null, true);
            }
        }, 900);

        this.musicInterval = interval;
    }

    startZenMusic(trackId) {
        const scale = [261.63, 392.0, 440.0, 523.25];
        const drone = 110;

        const interval = setInterval(() => {
            if (this.isMuted || trackId !== this.currentTrackId) {
                clearInterval(interval);
                return;
            }
            if (Math.random() > 0.8) {
                this.createTone(drone, 10, 'sine', 0.05, null, true);
            }
            if (Math.random() > 0.7) {
                this.createTone(
                    scale[~~(Math.random() * scale.length)],
                    3,
                    'sine',
                    0.1,
                    null,
                    true,
                );
            }
        }, 4000);

        this.musicInterval = interval;
    }

    // Additional legacy music generators can be added here as needed
    // For brevity, including just a few examples above
}
