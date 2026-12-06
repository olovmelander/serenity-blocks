import {
    afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import { SettingsManager } from '../../src/ui/settings.js';
import {
    DEFAULT_MUSIC_TRACK, THEME_MUSIC_CATALOG, getThemeForMusic, getThemeMusic, resolveMusicTrackKey,
} from '../../src/core/progression/theme-music-catalog.js';
import { resolveOwnedMusicPreference } from '../../src/core/progression/music-preference.js';
import { nameToKey } from '../../src/audio/music-loader.js';

const STORAGE_KEY = 'serenityBlocksSettings';

// The owner, 2026-12-06: a song has the same title as its theme in the game.
const RETITLED = [
    // theme, old title, old key, new title, new key
    ['ocean', 'Ocean Deep', 'OceanDeep', 'Ocean', 'Ocean'],
    ['geode', 'Geode Crystalline', 'GeodeCrystalline', 'Geode', 'Geode'],
    ['parhelion', 'Ethereal Echoes', 'EtherealEchoes', 'Parhelion', 'Parhelion'],
];

function createLocalStorageMock() {
    const store = new Map();
    return {
        getItem: (key) => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => { store.set(key, String(value)); },
        removeItem: (key) => { store.delete(key); },
        clear: () => { store.clear(); },
    };
}

describe('every song took its theme’s name (2026-12-06): what a player already has still holds', () => {
    beforeEach(() => {
        globalThis.localStorage = createLocalStorageMock();
    });
    afterEach(() => {
        delete globalThis.localStorage;
    });

    it.each(RETITLED)('retitles %s’s song “%s”, keeping its old key', (themeId, oldName, oldKey, name, key) => {
        expect(getThemeMusic(themeId)).toMatchObject({ name, trackKey: key, file: `${themeId}.mp3` });
        expect(THEME_MUSIC_CATALOG.some((song) => song.name === oldName)).toBe(false);
        expect(THEME_MUSIC_CATALOG.some((song) => song.trackKey === oldKey)).toBe(false);
        expect(resolveMusicTrackKey(oldKey)).toBe(key);
        expect(resolveMusicTrackKey(key)).toBe(key);
        expect(getThemeForMusic(oldKey)).toBe(themeId);
        expect(nameToKey(name)).toBe(key);
    });

    it('titles Forest’s song Forest without touching the key every save holds', () => {
        const forest = getThemeMusic('forest');
        expect(forest).toMatchObject({ name: 'Forest', trackKey: DEFAULT_MUSIC_TRACK, file: 'forest.mp3' });
        expect(DEFAULT_MUSIC_TRACK).toBe('EchoesOfTheSoul');
        expect(THEME_MUSIC_CATALOG.some((song) => song.name === 'Echoes of the Soul')).toBe(false);
        expect(nameToKey('Forest')).toBe(DEFAULT_MUSIC_TRACK);
        expect(resolveMusicTrackKey(DEFAULT_MUSIC_TRACK)).toBe(DEFAULT_MUSIC_TRACK);
        expect(getThemeForMusic(DEFAULT_MUSIC_TRACK)).toBe('forest');
    });

    it.each(RETITLED)('heals a saved %s track and writes it back', (themeId, oldName, oldKey, name, key) => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ musicTrack: oldKey, musicVolume: 0.4 }));
        const loaded = new SettingsManager().load();
        expect(loaded.musicTrack).toBe(key);
        expect(loaded.musicVolume).toBe(0.4);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).musicTrack).toBe(key);
    });

    it('leaves a saved Forest choice exactly as it was', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ musicTrack: DEFAULT_MUSIC_TRACK }));
        expect(new SettingsManager().load().musicTrack).toBe(DEFAULT_MUSIC_TRACK);
    });

    // A cloud copy written before the retitle still names the old key.
    it.each(RETITLED)('keeps an owned %s song owned under its old key', (themeId, oldName, oldKey, name, key) => {
        const owns = (...themes) => ({ isUnlocked: (id) => themes.includes(id) });
        expect(resolveOwnedMusicPreference(oldKey, owns(themeId))).toBe(key);
        expect(resolveOwnedMusicPreference(key, owns(themeId))).toBe(key);
        // Not owned: the starter song, as for any other.
        expect(resolveOwnedMusicPreference(oldKey, owns())).toBe(DEFAULT_MUSIC_TRACK);
    });
});
