import { describe, expect, it } from 'vitest';
import { readFavorites, toggleFavorite } from '../../src/ui/serenity-hub/world-favorites.js';

describe('world bookmarks', () => {
    const worlds = [{ id: 'shore' }, { id: 'summit' }];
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
