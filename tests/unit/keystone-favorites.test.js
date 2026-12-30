import { describe, expect, it } from 'vitest';
import { readFavorites, toggleFavorite } from '../../src/ui/serenity-hub/world-favorites.js';

describe('world bookmarks', () => {
    const worlds = [{ id: 'shore' }, { id: 'summit' }];

    function device(initial) {
        let current = initial;
        const storage = {
            localStorage: {
                getItem: () => current,
                setItem: (_key, value) => { current = value; },
            },
        };
        return { storage, saved: () => current };
    }

    it('saves only the change from a stale panel and retains hidden worlds on disk', () => {
        const { storage, saved } = device('["hidden","shore"]');
        const first = readFavorites(worlds, storage);
        const second = readFavorites(worlds, storage);
        toggleFavorite(first, 'shore', storage);
        toggleFavorite(second, 'summit', storage);
        expect(JSON.parse(saved())).toEqual(['hidden', 'summit']);
        expect([...second]).toEqual(['summit']);
    });

    it.each(['{bad', '{"v":2}', '["shore",false]', ''])('protects unreadable bookmarks %j', (raw) => {
        const { storage, saved } = device(raw);
        const ids = readFavorites(worlds, storage);
        expect(toggleFavorite(ids, 'summit', storage)).toBe(false);
        expect(ids.has('summit')).toBe(true);
        expect(saved()).toBe(raw);
    });

    it('recovers changes after denied reads without discarding existing favorites', () => {
        const { storage, saved } = device('["shore"]');
        const { getItem } = storage.localStorage;
        storage.localStorage.getItem = () => { throw new Error('denied'); };
        const ids = readFavorites(worlds, storage);
        expect(toggleFavorite(ids, 'summit', storage)).toBe(false);
        expect(saved()).toBe('["shore"]');
        storage.localStorage.getItem = getItem;
        expect(toggleFavorite(ids, 'summit', storage)).toBe(true);
        expect([...ids]).toEqual(['shore']);
        expect(saved()).toBe('["shore"]');
    });

    it('retries failed edits with the next toggle without leaking them to a new panel', () => {
        const { storage, saved } = device('["shore"]');
        const ids = readFavorites(worlds, storage);
        const { setItem } = storage.localStorage;
        storage.localStorage.setItem = () => { throw new Error('quota'); };
        expect(toggleFavorite(ids, 'shore', storage)).toBe(false);
        storage.localStorage.setItem = setItem;
        expect([...readFavorites(worlds, storage)]).toEqual(['shore']);
        expect(toggleFavorite(ids, 'summit', storage)).toBe(true);
        expect(JSON.parse(saved())).toEqual(['summit']);
    });

    it('saves the chosen world independently and ignores retired entries', () => {
        const data = new Map();
        const storage = { localStorage: { setItem: (k, v) => data.set(k, v), getItem: (k) => data.get(k) } };
        const ids = readFavorites(worlds, storage);
        expect(toggleFavorite(ids, 'shore', storage)).toBe(true);
        toggleFavorite(ids, 'retired', storage);
        expect([...readFavorites(worlds, storage)]).toEqual(['shore']);
        toggleFavorite(ids, 'shore', storage);
        expect(readFavorites(worlds, storage).size).toBe(0);
    });

    it('keeps an in-memory selection when storage is disabled', () => {
        const ids = readFavorites(worlds, {});
        expect(toggleFavorite(ids, 'summit', {})).toBe(false);
        expect(ids.has('summit')).toBe(true);
    });
});
