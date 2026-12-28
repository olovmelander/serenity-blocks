import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { AVATAR_CACHE, STEAM_STORAGE_KEYS } from '../../src/core/steam/steam-config.js';

const key = STEAM_STORAGE_KEYS.AVATAR_CACHE;
const ids = Array.from({ length: 8 }, (_, i) => String(i + 100));
const url = (id) => `portrait-${id}`;
const entry = (id) => ({ url: url(id), timestamp: Date.now() });

describe('Steam lobby avatars', () => {
    let steam;
    let stored;
    let invoke;
    let reads;

    beforeEach(async () => {
        vi.resetModules();
        stored = '{}';
        reads = 0;
        invoke = vi.fn(async (_channel, id) => url(id));
        vi.stubGlobal('localStorage', {
            getItem(name) {
                if (name !== key) return null;
                reads++;
                return stored;
            },
            setItem(name, text) { if (name === key) stored = text; },
        });
        const electronAPI = {
            on: vi.fn(),
            invoke: (channel, ...args) => (
                channel === 'steam:getAvatar' ? invoke(channel, ...args) : Promise.resolve(null)
            ),
        };
        vi.stubGlobal('window', { electronAPI });
        steam = (await import('../../src/core/steam/steam-service.js')).default;
        steam.isOnline = true;
        steam.steamId = ids[0];
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('coalesces overlapping roster and card requests and limits parallel native calls', async () => {
        let active = 0;
        let peak = 0;
        invoke.mockImplementation(async (_channel, id) => {
            active++;
            peak = Math.max(peak, active);
            await Promise.resolve();
            active--;
            return url(id);
        });
        const batch = steam.getAvatarsBatch([...ids, ids[2]]);
        const cards = ids.map((id) => steam.getAvatar(id));
        const again = steam.getAvatarsBatch(ids);
        expect([...await batch]).toEqual(ids.map((id) => [id, url(id)]));
        expect(await Promise.all(cards)).toEqual(ids.map(url));
        expect(await again).toEqual(await batch);
        expect(invoke).toHaveBeenCalledTimes(ids.length);
        expect(peak).toBe(AVATAR_CACHE.BATCH_CONCURRENCY);
        expect(active).toBe(0);
        expect(await steam.getAvatar()).toBe(url(ids[0]));
        expect(invoke).toHaveBeenCalledTimes(ids.length);
    });

    it('merges out-of-order replies with records written while Steam was busy', async () => {
        const a = Promise.withResolvers();
        const b = Promise.withResolvers();
        invoke.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
        const first = steam.getAvatar('A');
        const second = steam.getAvatar('B');
        stored = JSON.stringify({ C_medium: entry('C') });
        b.resolve(url('B'));
        expect(await second).toBe(url('B'));
        a.resolve(url('A'));
        expect(await first).toBe(url('A'));
        const cache = JSON.parse(stored);
        for (const id of ['A', 'B', 'C']) expect(cache[`${id}_medium`]?.url).toBe(url(id));
    });

    it('limits storage and memory hits, updating recency for a previously seen entry', async () => {
        const saved = {};
        for (let i = 0; i < AVATAR_CACHE.MAX_STORAGE_ENTRIES; i++) saved[`${i}_medium`] = entry(i);
        stored = JSON.stringify(saved);
        const count = AVATAR_CACHE.MAX_MEMORY_ENTRIES;
        await Promise.all(Array.from({ length: count }, (_, i) => steam.getAvatar(String(i))));
        expect(reads).toBe(1);
        await steam.getAvatar('0');
        await steam.getAvatar(String(count));
        expect(steam.avatarCache.size).toBe(count);
        expect(steam.avatarCache.has('0_medium')).toBe(true);
        expect(steam.avatarCache.has('1_medium')).toBe(false);
        expect(invoke).not.toHaveBeenCalled();
        await steam.getAvatar('new');
        expect(Object.keys(JSON.parse(stored))).toHaveLength(AVATAR_CACHE.MAX_STORAGE_ENTRIES);
        expect(steam.avatarCache.size).toBe(count);
    });

    it('rereads storage after a burst and keeps missing or failed requests retryable', async () => {
        steam.isOnline = false;
        expect([...await steam.getAvatarsBatch(ids)]).toEqual(ids.map((id) => [id, null]));
        expect(reads).toBe(1);
        expect(invoke).not.toHaveBeenCalled();
        stored = JSON.stringify({ A_small: entry('thumb') });
        expect(await steam.getAvatar('A', 'small')).toBe(url('thumb'));
        steam.isOnline = true;
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        invoke.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null);
        expect(await Promise.all([steam.getAvatar('A'), steam.getAvatar('A')])).toEqual([null, null]);
        expect(await steam.getAvatar('A')).toBeNull();
        expect(await steam.getAvatar('A')).toBe(url('A'));
        expect(invoke).toHaveBeenCalledTimes(3);
        expect(invoke).toHaveBeenLastCalledWith('steam:getAvatar', 'A', 'medium');
    });

    it('keeps sizes distinct and replaces an expired or unreadable cache', async () => {
        stored = JSON.stringify({ A_medium: { url: 'old', timestamp: Date.now() - AVATAR_CACHE.TTL_MS } });
        invoke.mockImplementation(async (_channel, id, size) => url(id + size));
        expect(await Promise.all([steam.getAvatar('A'), steam.getAvatar('A', 'small')]))
            .toEqual([url('Amedium'), url('Asmall')]);
        stored = 'null';
        expect(await steam.getAvatar('B')).toBe(url('Bmedium'));
        expect(JSON.parse(stored).B_medium.url).toBe(url('Bmedium'));
    });

    it('never overwrites other portraits when the latest stored value cannot be read', async () => {
        stored = JSON.stringify({ B_medium: entry('B') });
        const saved = stored;
        const request = Promise.withResolvers();
        invoke.mockReturnValueOnce(request.promise);
        const load = steam.getAvatar('A');
        vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('denied'); });
        request.resolve(url('A'));
        expect(await load).toBe(url('A'));
        expect(stored).toBe(saved);
        expect(await steam.getAvatar('A')).toBe(url('A'));
        expect(invoke).toHaveBeenCalledOnce();
    });

    it('releases all queued lookups without new IPC if the connection closes during a batch', async () => {
        const first = Promise.withResolvers();
        invoke.mockReturnValue(first.promise);
        const batch = steam.getAvatarsBatch(ids);
        steam.isOnline = false;
        first.resolve(null);
        expect([...await batch]).toEqual(ids.map((id) => [id, null]));
        expect(invoke).toHaveBeenCalledTimes(AVATAR_CACHE.BATCH_CONCURRENCY);
        steam.isOnline = true;
        invoke.mockImplementation(async (_channel, id) => url(id));
        expect([...await steam.getAvatarsBatch(ids)]).toEqual(ids.map((id) => [id, url(id)]));
    });
});
