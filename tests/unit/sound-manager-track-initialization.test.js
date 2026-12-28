import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { THEME_MUSIC_CATALOG } from '../../src/core/progression/theme-music-catalog.js';

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
    return { promise, resolve, reject };
}

function manifest(names) {
    return {
        ok: true,
        json: async () => names.map((name) => ({ ...THEME_MUSIC_CATALOG.find((song) => song.name === name) })),
    };
}

describe('shared music manifest and owner initialization', () => {
    let SoundManager;
    let loadSongs;
    let getAvailableSongs;
    let dropdown;
    let fetch;

    beforeEach(async () => {
        vi.resetModules();
        ({ SoundManager } = await import('../../src/audio/sound-manager.js'));
        ({ loadSongs, getAvailableSongs } = await import('../../src/audio/music-loader.js'));
        dropdown = { value: '', appendChild: vi.fn() };
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal('document', {
            getElementById: vi.fn(() => dropdown), createElement: vi.fn(() => ({})),
        });
        fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('shares overlapping boot initialization and builds the dropdown once', async () => {
        const request = deferred();
        fetch.mockReturnValue(request.promise);
        const manager = new SoundManager();
        manager.preloadDefaultTrack = vi.fn();
        const first = manager.initializeTracks();
        const second = manager.initializeTracks();
        expect(second).toBe(first);
        expect(fetch).toHaveBeenCalledOnce();
        request.resolve(manifest(['Forest', 'Blood Moon']));
        expect(await first).toBe(manager);
        expect(await second).toBe(manager);
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul', 'BloodMoon']);
        expect(manager.musicTrack).toBe('EchoesOfTheSoul');
        expect(dropdown.value).toBe('EchoesOfTheSoul');
        expect(dropdown.appendChild).toHaveBeenCalledTimes(2);
        expect(manager.preloadDefaultTrack).toHaveBeenCalledOnce();
        expect(manager.pendingTrackInitialization).toBeNull();
    });

    it('shares the manifest across separate managers but applies each live owner', async () => {
        const request = deferred();
        fetch.mockReturnValue(request.promise);
        const first = new SoundManager();
        const second = new SoundManager();
        const pending = [first.initializeTracks(), second.initializeTracks(), loadSongs()];
        expect(fetch).toHaveBeenCalledOnce();
        request.resolve(manifest(['Forest', 'Ocean']));
        await Promise.all(pending);
        expect(first.musicTrack).toBe('EchoesOfTheSoul');
        expect(second.trackNames).toEqual(first.trackNames);
        expect(getAvailableSongs()).toBe(first.songsData);
        expect(dropdown.appendChild).toHaveBeenCalledTimes(4);
    });

    it('returns the fallback after an HTTP failure and retries on a later request', async () => {
        fetch.mockResolvedValueOnce({ ok: false, status: 503 })
            .mockResolvedValueOnce(manifest(['Ocean']));
        const manager = new SoundManager();
        await manager.initializeTracks();
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul']);
        expect(manager.pendingTrackInitialization).toBeNull();
        await manager.initializeTracks();
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul', 'Ocean']);
    });

    it('retries only the failed catalog and preserves owned playback across another outage', async () => {
        fetch.mockRejectedValueOnce(new Error('offline'))
            .mockRejectedValueOnce(new Error('still offline'))
            .mockResolvedValueOnce(manifest(['Forest', 'Ocean', 'Blood Moon']));
        const manager = new SoundManager();
        manager.musicAccess.collection = { isUnlocked: (id) => id === 'ocean' };
        await manager.initializeTracks();
        manager.musicTrack = 'Ocean';
        manager.musicVolume = 0.4;
        const retry = manager.retryMusicCatalog();
        expect(manager.retryMusicCatalog()).toBe(retry);
        await retry;
        expect(manager.musicTrack).toBe('Ocean');
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul']);
        await manager.retryMusicCatalog();
        expect(manager.musicTrack).toBe('Ocean');
        expect(manager.musicVolume).toBe(0.4);
        expect(manager.getSelectableSongs().map((song) => song.name)).toEqual(['Forest', 'Ocean']);
        await manager.retryMusicCatalog();
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('distinguishes a valid single-song catalog from an offline fallback', async () => {
        fetch.mockResolvedValue(manifest(['Forest']));
        const manager = new SoundManager();
        await manager.initializeTracks();
        await manager.retryMusicCatalog();
        expect(fetch).toHaveBeenCalledOnce();
    });

    it('retires a pending catalog retry on teardown', async () => {
        const request = deferred();
        fetch.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(request.promise);
        const manager = new SoundManager();
        await manager.initializeTracks();
        const retry = manager.retryMusicCatalog();
        manager.cleanup();
        request.resolve(manifest(['Ocean']));
        await retry;
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul']);
        expect(dropdown.appendChild).toHaveBeenCalledOnce();
    });

    it('shares a failed request fallback and permits a later network retry', async () => {
        const request = deferred();
        fetch.mockReturnValueOnce(request.promise).mockResolvedValueOnce(manifest(['Aurora']));
        const first = loadSongs();
        expect(loadSongs()).toBe(first);
        request.reject(new Error('Offline'));
        expect((await first)[0].name).toBe('Forest');
        expect((await loadSongs()).map((song) => song.name)).toEqual(['Forest', 'Aurora']);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('does not populate or preload after its owner has been cleaned up', async () => {
        const request = deferred();
        fetch.mockReturnValue(request.promise);
        const manager = new SoundManager();
        manager.preloadDefaultTrack = vi.fn();
        const pending = manager.initializeTracks();
        manager.cleanup();
        request.resolve(manifest(['Blood Moon']));
        expect(await pending).toBe(manager);
        expect(manager.songsData).toEqual([]);
        expect(dropdown.appendChild).not.toHaveBeenCalled();
        expect(manager.preloadDefaultTrack).not.toHaveBeenCalled();
    });

    it('allows a replacement initialization while retiring the previous continuation', async () => {
        const request = deferred();
        fetch.mockReturnValue(request.promise);
        const manager = new SoundManager();
        const retired = manager.initializeTracks();
        manager.cleanup();
        const replacement = manager.initializeTracks();
        expect(replacement).not.toBe(retired);
        expect(fetch).toHaveBeenCalledOnce();
        request.resolve(manifest(['Ocean']));
        await Promise.all([retired, replacement]);
        expect(dropdown.appendChild).toHaveBeenCalledTimes(2);
        expect(manager.trackNames).toEqual(['EchoesOfTheSoul', 'Ocean']);
        expect(manager.pendingTrackInitialization).toBeNull();
    });

    it('can read a delivered catalog after synchronous renderer setup blocked the first turn', async () => {
        vi.useFakeTimers();
        try {
            // Every timer set before the renderer returns is already due. The
            // headers are ready but the body can only settle on the next turn.
            const schedule = setTimeout;
            let blocked = true;
            vi.spyOn(globalThis, 'setTimeout').mockImplementation((fn, ms) => schedule(fn, blocked ? 0 : ms));
            const body = deferred();
            fetch.mockResolvedValue({ ok: true, json: () => body.promise });
            const manager = new SoundManager();
            const pending = manager.initializeTracks();
            blocked = false;
            await vi.advanceTimersByTimeAsync(0);
            body.resolve(await manifest(['Forest', 'Ocean']).json());
            await pending;
            expect(manager.trackNames).toEqual(['EchoesOfTheSoul', 'Ocean']);
            expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.restoreAllMocks();
            vi.useRealTimers();
        }
    });

    it.each(['fetch', 'json'])('retires a stalled %s for all boot waiters', async (step) => {
        vi.useFakeTimers();
        try {
            const stalled = deferred();
            const slow = step === 'fetch' ? stalled.promise
                : Promise.resolve({ ok: true, json: () => stalled.promise });
            fetch.mockReturnValueOnce(slow).mockResolvedValueOnce(manifest(['Ocean']));
            const first = new SoundManager();
            const second = new SoundManager();
            const ready = vi.fn();
            const boot = Promise.all([first.initializeTracks(), second.initializeTracks()]).then(ready);
            await vi.advanceTimersByTimeAsync(5000);
            expect(ready).toHaveBeenCalledOnce();
            await boot;
            expect(fetch).toHaveBeenCalledOnce();
            expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
            expect(first.trackNames).toEqual(['EchoesOfTheSoul']);
            expect(second.trackNames).toEqual(first.trackNames);
            await first.initializeTracks();
            expect(first.trackNames).toEqual(['EchoesOfTheSoul', 'Ocean']);
            const late = manifest(['Blood Moon']);
            stalled.resolve(step === 'fetch' ? late : await late.json());
            await vi.advanceTimersByTimeAsync(0);
            expect(getAvailableSongs()).toBe(first.songsData);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});
