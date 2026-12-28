import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { GameState, hardDrop, spawnPiece } from '../../src/core/game.js';

afterEach(() => { vi.restoreAllMocks(); });

describe('audio context resume failures', () => {
    it('contains a rejected resume when visibility or user gestures resume audio', async () => {
        const manager = new SoundManager();
        const error = new Error('audio device unavailable');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        manager.audioContext = { state: 'suspended', resume: vi.fn().mockRejectedValue(error) };
        manager.bindRuntimeAudioHooks = vi.fn();

        manager.resumeAudioContext();
        await Promise.resolve();
        expect(warn).toHaveBeenCalledWith('[SoundManager] Unable to resume audio context:', error);
    });

    it('can retry after the device becomes available', async () => {
        const manager = new SoundManager();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const resume = vi.fn().mockRejectedValueOnce(new Error('interrupted')).mockResolvedValue(undefined);
        manager.audioContext = { state: 'suspended', resume };
        manager.bindRuntimeAudioHooks = vi.fn();

        manager.resumeAudioContext();
        await Promise.resolve();
        manager.resumeAudioContext();
        await Promise.resolve();
        expect(resume).toHaveBeenCalledTimes(2);
    });

    it('can hard drop and spawn before the first audio gesture', async () => {
        const manager = new SoundManager();
        const state = new GameState();
        state.nextPieces = ['O', 'T', 'I', 'J', 'S', 'Z', 'L'];
        spawnPiece(state);
        const drop = () => manager.sfxPlayer.playDrop();
        expect(hardDrop(state, drop, {
            onHardDrop: drop, spawnPiece: () => spawnPiece(state),
        })).toBe(true);
        await state.latestPhysicsPromise;
        expect(state.lockedPieces).toHaveLength(1);
        expect(state.currentPiece.type).toBe('T');
        expect(manager.audioContext).toBeNull();
        expect(manager.soundEffectTimers.size).toBe(0);
    });

    it.each(['missing', 'constructor', 'graph'])('keeps Web Audio optional and retries (%s)', (phase) => {
        const manager = new SoundManager();
        const close = vi.fn().mockResolvedValue(undefined);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let unavailable = phase;
        class AudioContext {
            constructor() {
                if (unavailable === 'constructor') throw new Error('device unavailable');
                this.close = close;
            }

            createGain() {
                if (unavailable === 'graph') throw new Error('gain unavailable');
                return { gain: { cancelScheduledValues() {} }, connect() {}, disconnect() {} };
            }

            createDynamicsCompressor() {
                return {
                    threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, connect() {}, disconnect() {},
                };
            }
        }
        vi.stubGlobal('window', { AudioContext: phase === 'missing' ? undefined : AudioContext });
        try {
            manager.resumeAudioContext();
            expect(manager.audioContext).toBeNull();
            expect(close).toHaveBeenCalledTimes(phase === 'graph' ? 1 : 0);
            expect(warn).toHaveBeenCalledOnce();
            const player = manager.sfxPlayer;
            manager.setSoundSet('Retro');
            player.playMove();
            player.playRotate();
            player.playDrop();
            player.playLineClear();
            player.playPerfectClear();
            expect(manager.soundEffectTimers.size).toBe(0);
            unavailable = null;
            window.AudioContext = AudioContext;
            manager.resumeAudioContext();
            expect(manager.audioContext).toBeInstanceOf(window.AudioContext);
            expect(manager.sfxPlayer).toBeTruthy();
            expect(manager.sfxPlayer).toBe(player);
            expect(player.soundSet).toBe('Retro');
            player.playPerfectClear();
            expect(manager.soundEffectTimers.size).toBeGreaterThan(0);
            expect(manager.sfxBusNode).toBeTruthy();
        } finally {
            manager.cleanup();
            vi.unstubAllGlobals();
        }
    });

    it('retries an interrupted context when focus returns', async () => {
        const manager = new SoundManager();
        const doc = new EventTarget();
        doc.hidden = false;
        vi.stubGlobal('document', doc);
        const resume = vi.fn(async () => { manager.audioContext.state = 'running'; });
        manager.audioContext = { state: 'interrupted', resume };
        try {
            manager.bindRuntimeAudioHooks();
            doc.dispatchEvent(new Event('visibilitychange'));
            await Promise.resolve();
            expect(resume).toHaveBeenCalledOnce();
            expect(manager.audioContext.state).toBe('running');
            manager.cleanup();
            doc.dispatchEvent(new Event('visibilitychange'));
            expect(resume).toHaveBeenCalledOnce();
        } finally {
            vi.unstubAllGlobals();
        }
    });
});
