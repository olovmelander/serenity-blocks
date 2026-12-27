import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { OdysseyStateManager, migrateOdysseyProgressData } from '../../src/core/odyssey/OdysseyStateManager.js';
import {
    ODYSSEY_SAVE_VERSION, migrateV3OdysseyLevelId, migrateV4OdysseyLevelId,
} from '../../src/core/odyssey/odyssey-progress-schema.js';

/** A v3 authored identity's public id today: through the v4 re-key and the v5 chapter-end rotation. */
const publicId = (oldId) => migrateV4OdysseyLevelId(migrateV3OdysseyLevelId(oldId));
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { ThemeCollectionService } from '../../src/core/progression/theme-collection-service.js';
import { THEME_REGISTRY, resolveThemeId } from '../../src/themes/theme-registry.js';
import {
    ODYSSEY_PROGRESS_STORAGE_KEY, THEME_COLLECTION_STORAGE_KEY, createThemeCollectionData, getValidCompletedLevels,
} from '../../src/core/progression/theme-collection-model.js';

let storage;
beforeEach(() => {
    const values = new Map();
    storage = {
        getItem: vi.fn((key) => values.get(key) ?? null),
        setItem: vi.fn((key, value) => values.set(key, value)),
        removeItem: vi.fn((key) => values.delete(key)),
    };
    vi.stubGlobal('localStorage', storage);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const completed = (themeId, stars = 3) => ({ stars, themeId, themeIds: [themeId] });
function collection() {
    return new ThemeCollectionService({
        catalog: THEME_REGISTRY,
        levels: new LevelRegistry().getAllLevels(),
        storage,
        resolveThemeId,
        migrateProgress: migrateOdysseyProgressData,
    });
}

describe('Odyssey v4 challenge identity migration', () => {
    it.each([1, 2, 3, 4, 5])('prefers a valid literal key before remapping v%i completions', (version) => {
        for (const alias of [null, { stars: 1 }, { stars: '3' }]) {
            const completedLevels = {
                1: { stars: 3, bestScore: 900 },
                '01': alias,
                2: null,
                '02': { stars: 0, bestScore: 800 },
            };
            storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({ version, completedLevels }));
            const state = new OdysseyStateManager();
            expect(state.getLevelCompletion(1)).toMatchObject({ stars: 3, bestScore: 900 });
            expect(state.getLevelCompletion(2)).toMatchObject({ stars: 0, bestScore: 800 });
            expect(state.completedLevels.size).toBe(2);
        }
    });

    it('derives permanent awards from the same completions as the campaign', () => {
        const first = completed('cinder-drift');
        const alias = completed('crystal-cave', 1);
        const levels = [{ id: 1 }];
        const valid = (completedLevels) => getValidCompletedLevels({ completedLevels }, levels);
        expect(valid([null, first]).size).toBe(0);
        expect(valid({ 1: first, '01': alias }).get(1)).toEqual(first);
        expect(valid(new Map([['01', alias], [1, first]])).get(1)).toEqual(first);
        expect(valid({ 1: null, '01': alias }).get(1)).toEqual(alias);
    });

    it('maps every surviving authored identity once and leaves both new orbs incomplete', () => {
        const prior = {
            version: 3,
            currentLevel: 59,
            unlockedLevels: Array.from({ length: 59 }, (_, index) => index + 1),
            completedLevels: Object.fromEntries(Array.from({ length: 59 }, (_, index) => [
                index + 1, { ...completed('cinder-drift'), bestScore: (index + 1) * 100 },
            ])),
            statistics: { totalStars: 177, chaptersCompleted: 8, totalPlayTime: 4200 },
        };
        const migrated = migrateOdysseyProgressData(prior);
        expect(migrated.version).toBe(ODYSSEY_SAVE_VERSION);
        expect(Object.keys(migrated.completedLevels)).toHaveLength(58);
        for (let oldId = 1; oldId <= 59; oldId++) {
            const newId = publicId(oldId);
            if (newId) expect(migrated.completedLevels[newId].bestScore).toBe(oldId * 100);
        }
        // The two orbs inserted in v4 (Vesper at 43, Serenity Passage now at 54) were never cleared.
        expect(migrated.completedLevels[43]).toBeUndefined();
        expect(migrated.completedLevels[54]).toBeUndefined();
        expect(migrated.retiredCompletions['v3:10'].bestScore).toBe(1000);
        expect(migrated.unlockedLevels).toEqual(Array.from({ length: 60 }, (_, index) => index + 1));
        expect(migrated.currentLevel).toBe(60);
        expect(migrated.statistics).toEqual({ totalStars: 174, chaptersCompleted: 6, totalPlayTime: 4200 });
        const once = JSON.stringify(migrated);
        expect(JSON.stringify(migrateOdysseyProgressData(migrated))).toBe(once);
    });

    it('preserves orb identity even when a prior theme snapshot matches a newly inserted theme', () => {
        const migrated = migrateOdysseyProgressData({
            version: 3, completedLevels: { 19: completed('vesper-chrysalis'), 59: completed('serenity-warp') },
        });
        expect(migrated.completedLevels[publicId(19)].themeId).toBe('vesper-chrysalis');
        expect(migrated.completedLevels[publicId(59)].themeId).toBe('serenity-warp');
        expect(migrated.completedLevels[43]).toBeUndefined();
        expect(migrated.completedLevels[54]).toBeUndefined();
    });

    it.each([[43, 43], [54, 54]])('opens inserted orb after successful preceding old orb %i', (oldId, newId) => {
        const prior = {
            version: 3, currentLevel: oldId, unlockedLevels: [oldId], completedLevels: {},
        };
        expect(migrateOdysseyProgressData(structuredClone(prior)).unlockedLevels).not.toContain(newId);
        prior.completedLevels[oldId] = completed('cinder-drift');
        expect(migrateOdysseyProgressData(prior).unlockedLevels).toContain(newId);
    });

    // Owner decision 2026-11-18 (audit A18-STARS-0): a clear an older build saved without a star
    // is a clear, in a migration as on the map.
    it.each([[43, 43], [54, 54]])('opens inserted orb after a starless clear of old orb %i', (oldId, newId) => {
        const migrated = migrateOdysseyProgressData({
            version: 3,
            currentLevel: oldId,
            unlockedLevels: [oldId],
            completedLevels: { [oldId]: completed('cinder-drift', 0) },
        });
        expect(migrated.unlockedLevels).toContain(newId);
    });

    it('counts a chapter with a starless clear in it as complete, and the clear as no stars', () => {
        const completedLevels = Object.fromEntries([1, 2, 3, 4, 5].map((id) => [id, completed('cinder-drift')]));
        completedLevels[3].stars = 0;
        const migrated = migrateOdysseyProgressData({ version: 4, completedLevels, statistics: {} });
        expect(migrated.completedLevels[3].stars).toBe(0);
        expect(migrated.statistics).toMatchObject({ chaptersCompleted: 1, totalStars: 12 });
    });

    it('moves a player at the removed reef to Stillwater without inventing a clear', () => {
        const migrated = migrateOdysseyProgressData({ version: 3, currentLevel: 10, unlockedLevels: [9, 10] });
        expect(migrated.currentLevel).toBe(10);
        expect(migrated.currentChapter).toBe(2);
        expect(migrated.unlockedLevels).toEqual([9, 10]);
        expect(migrated.completedLevels).toEqual({});
    });

    it('does not open inserted orbs from malformed out-of-range progress', () => {
        const migrated = migrateOdysseyProgressData({ version: 3, currentLevel: 999, unlockedLevels: [999, 'bad'] });
        expect(migrated.unlockedLevels).toEqual([1]);
        expect(migrated.currentLevel).toBe(1);
    });

    it('opens the next chapter for a v4 player who had already beaten its rival', () => {
        // Audit 2026-10-18: v4 cleared orbs 1-44 (orb 44 was chapter 6's duel). The duel is
        // chapter 6's last orb now (48) and stays cleared, but clearing the orbs in front of it
        // only opened 48 again: orb 49 said "clear orb 48" while 48 showed as completed.
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 4,
            currentLevel: 45,
            unlockedLevels: Array.from({ length: 45 }, (_, index) => index + 1),
            completedLevels: Object.fromEntries(Array.from({ length: 44 }, (_, index) => [
                index + 1, completed('cinder-drift'),
            ])),
        }));
        const state = new OdysseyStateManager();
        expect(state.isLevelCompleted(48)).toBe(true);
        expect(state.isLevelUnlocked(49)).toBe(true);
        // "Current" is the first open orb still to clear, not the furthest open one.
        expect(state.isLevelCompleted(state.currentLevel)).toBe(false);
        expect(state.currentLevel).toBeLessThan(48);

        for (let id = state.currentLevel; id < 48; id += 1) state.completeLevel(id, { stars: 1 });
        expect(state.isLevelUnlocked(49)).toBe(true);
        expect(state.currentLevel).toBe(49);
    });

    it('keeps a save it cannot read beside the fresh one, instead of letting the next save erase it', () => {
        // Audit 2026-10-18: the next save overwrote unreadable data with no backup and no notice.
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, '{"version":5,"completedLevels":{');
        const state = new OdysseyStateManager();
        expect(state.unreadableSaveKey).toMatch(new RegExp(`^${ODYSSEY_PROGRESS_STORAGE_KEY}\\.unreadable-`));
        expect(storage.getItem(state.unreadableSaveKey)).toBe('{"version":5,"completedLevels":{');
        state.completeLevel(1, { stars: 1 });
        expect(storage.getItem(state.unreadableSaveKey)).toBe('{"version":5,"completedLevels":{');
        expect(JSON.parse(storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY)).completedLevels['1']).toBeTruthy();
    });

    it.each([4, 9, 16, 25, 32, 44, 53, 59])('keeps the earlier orb when duel %i clears first', (duel) => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 4,
            currentLevel: duel,
            unlockedLevels: Array.from({ length: duel }, (_, i) => i + 1),
            completedLevels: Object.fromEntries(Array.from({ length: duel - 1 }, (_, i) => [i + 1, { stars: 2 }])),
        }));
        const state = new OdysseyStateManager();
        expect(state.currentLevel).toBe(duel);
        const last = Math.max(...state.unlockedLevels);
        expect(last).toBeGreaterThan(duel);
        state.completeLevel(last, { stars: 2 });
        expect(state.currentLevel).toBe(duel);
        const restarted = new OdysseyStateManager();
        expect(state.currentLevel).toBe(restarted.currentLevel);
        expect(state.currentChapter).toBe(restarted.currentChapter);
        expect(restarted.isLevelCompleted(last)).toBe(true);
    });

    it('always opens the first orb when a sparse save only names later levels', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: ODYSSEY_SAVE_VERSION, unlockedLevels: [12, 13],
        }));
        const state = new OdysseyStateManager();
        expect(state.isLevelUnlocked(1)).toBe(true);
        expect(state.isLevelUnlocked(12)).toBe(true);
        expect(state.currentLevel).toBe(1);
    });

    it('closes an unlock gap a v5 save carries', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: ODYSSEY_SAVE_VERSION,
            currentLevel: 1,
            unlockedLevels: [1],
            completedLevels: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [
                index + 1, completed('cinder-drift'),
            ])),
        }));
        const state = new OdysseyStateManager();
        for (let id = 1; id <= 11; id += 1) expect(state.isLevelUnlocked(id)).toBe(true);
        expect(state.isLevelUnlocked(12)).toBe(false);
        expect(state.currentLevel).toBe(11);
    });

    it('retains the retired completion through a later state save without counting its stars', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 3, completedLevels: { 10: completed('bioluminescence-2'), 11: completed('stillwater', 2) },
        }));
        const state = new OdysseyStateManager();
        // Tarn of Wisps (Stillwater) is orb 9 today: its chapter now ends on the Coral duel.
        expect(state.isLevelCompleted(9)).toBe(true);
        expect(state.getTotalStars()).toBe(2);
        state.completeLevel(1, { stars: 1 });
        const saved = JSON.parse(storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY));
        expect(saved.retiredCompletions['v3:10'].themeIds).toEqual(['bioluminescence-2']);
        expect(saved.completedLevels['9'].themeId).toBe('stillwater');
        expect(saved.statistics.totalStars).toBe(3);
    });

    it('recovers a genuinely played known theme from a retired v2 orb without granting its new identity', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 10: { stars: 1 } },
        }));
        const owned = collection();
        // The frozen v2 table stamps orb 10 with misty-lake, which Grainfields replaced (2026-10-18):
        // the alias grants the theme that holds its slot today, under its live id.
        expect(owned.isUnlocked('misty-lake')).toBe(true);
        expect(owned.isUnlocked('grainfields')).toBe(true);
        expect(owned.isUnlocked('stillwater')).toBe(false);
        expect(owned.isUnlocked('bioluminescence')).toBe(false);
        expect(owned.exportData().grants['misty-lake']).toBeUndefined();
        expect(owned.exportData().grants.grainfields.levelId).toBeUndefined();
    });

    it('keeps retired BioII grants as evidence without counting or replacing them', () => {
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, JSON.stringify({
            ...createThemeCollectionData(),
            grants: { 'bioluminescence-2': { source: 'odyssey', levelId: 10 } },
        }));
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 3, completedLevels: { 10: completed('bioluminescence-2') },
        }));
        const owned = collection();
        expect(owned.getSummary()).toEqual({ owned: 1, total: 63, newCount: 0 });
        expect(owned.isUnlocked('bioluminescence-2')).toBe(false);
        expect(owned.isUnlocked('bioluminescence')).toBe(false);
        expect(owned.exportData().grants['bioluminescence-2']).toEqual({ source: 'odyssey', levelId: 10 });
    });

    it.each([
        { 'future:10': completed('misty-lake') },
        { 'v3:10': { stars: 1, themeIds: [null, {}, 'bad id'] } },
    ])('does not recover unrecognized or malformed retired evidence: %j', (retiredCompletions) => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: ODYSSEY_SAVE_VERSION, retiredCompletions,
        }));
        expect(collection().getOwnedThemeIds()).toEqual(['forest']);
    });

    // Owner decision 2026-11-18 (audit A18-STARS-0): the retired orb's starless clear is a clear.
    it('recovers the played theme of a retired orb cleared without a star', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: ODYSSEY_SAVE_VERSION, retiredCompletions: { 'v3:10': completed('misty-lake', 0) },
        }));
        const owned = collection();
        expect(owned.isUnlocked('misty-lake')).toBe(true);
        expect(owned.exportData().grants.grainfields.levelId).toBeUndefined();
    });
});
