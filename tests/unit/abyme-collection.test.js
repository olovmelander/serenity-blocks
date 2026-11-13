import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { ThemeCollectionService } from '../../src/core/progression/theme-collection-service.js';
import {
    THEME_COLLECTION_STORAGE_KEY, ODYSSEY_PROGRESS_STORAGE_KEY, createThemeCollectionData,
} from '../../src/core/progression/theme-collection-model.js';
import { getThemeForMusic, getThemeMusic } from '../../src/core/progression/theme-music-catalog.js';
import { MusicPlaybackAccess } from '../../src/audio/music-playback-access.js';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { OdysseyStateManager, migrateOdysseyProgressData } from '../../src/core/odyssey/OdysseyStateManager.js';
import { ODYSSEY_SAVE_VERSION } from '../../src/core/odyssey/odyssey-progress-schema.js';
import { CHAPTER_CONFIGS } from '../../src/core/odyssey/data/chapters.js';
import { getOdysseyThemePresentationPalette } from '../../src/core/odyssey/theme-presentation.js';
import { ODYSSEY_COLLECTION_REWARDS } from '../../src/themes/theme-collection.js';
import { THEME_REGISTRY, getThemeMeta, resolveThemeId } from '../../src/themes/theme-registry.js';
import {
    getCollectionCardPresentation, getRequirementShortLabel,
} from '../../src/ui/serenity-hub/ThemeCollectionView.js';

// Abyme has no orb: it is the bonus for completing every orb of Odyssey chapter 7.
const THEME = 'abyme';
const CHAPTER_SEVEN = CHAPTER_CONFIGS.find((chapter) => chapter.id === 7);
const ORBS = [49, 50, 51, 52, 53, 54, 55, 56];
const NOW = Date.parse('2026-10-31T12:00:00.000Z');
const success = {
    stars: 1, score: 1000, time: 60, lines: 20, bonuses: [],
};

let storage;
let registry;

function createCollection() {
    return new ThemeCollectionService({
        catalog: THEME_REGISTRY,
        levels: registry.getAllLevels(),
        rules: ODYSSEY_COLLECTION_REWARDS,
        resolveThemeId,
        migrateProgress: migrateOdysseyProgressData,
        storage,
        now: () => NOW,
    });
}

function complete(collection, state, levelId) {
    const result = state.completeLevel(levelId, success);
    return collection.awardCompletion({
        levelId,
        themeId: registry.getLevel(levelId).theme.primary,
        progressPersisted: result.persisted,
    });
}

/** A current (v4) Odyssey save in the shape OdysseyStateManager.getSaveData() writes. */
function odysseySave(completedIds) {
    const completion = (levelId) => {
        const themeId = registry.getLevel(levelId).theme.primary;
        return {
            stars: 2,
            bestScore: 4200,
            bestTime: 180,
            completedBonuses: [],
            completionDate: '2026-10-01T10:00:00.000Z',
            attempts: 1,
            themeId,
            themeIds: [themeId],
        };
    };
    const last = Math.max(0, ...completedIds);
    return {
        version: ODYSSEY_SAVE_VERSION,
        currentChapter: registry.getLevel(last + 1)?.chapter ?? 1,
        currentLevel: last + 1,
        unlockedLevels: Array.from({ length: last + 1 }, (_, index) => index + 1),
        completedLevels: Object.fromEntries(completedIds.map((id) => [String(id), completion(id)])),
        retiredCompletions: {},
        statistics: {
            totalPlayTime: 900,
            totalAttempts: completedIds.length,
            totalLinesCleared: 100,
            totalScore: 4200 * completedIds.length,
            highestCombo: 3,
            maxCascadeDepth: 1,
            chaptersCompleted: 0,
            totalStars: 2 * completedIds.length,
        },
        lastSaveDate: '2026-10-01T10:05:00.000Z',
    };
}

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
    vi.spyOn(console, 'error').mockImplementation(() => {});
    registry = new LevelRegistry();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Abyme, the chapter 7 collection bonus', () => {
    it('is a registered theme with no orb and exactly one frozen chapter 7 rule', () => {
        expect(getThemeMeta(THEME)).toMatchObject({
            id: THEME, displayName: 'Abyme', group: 'abstract', performanceClass: 'heavy',
        });
        expect(registry.getAllLevels().some((level) => level.theme.primary === THEME)).toBe(false);
        const rules = ODYSSEY_COLLECTION_REWARDS.filter((rule) => rule.themeIds.includes(THEME));
        expect(rules).toEqual([{
            type: 'chapter',
            chapterId: 7,
            themeIds: [THEME],
            label: 'Complete every orb in Odyssey Chapter 7 · Black Hole & Abstract Transcendence.',
        }]);
        // Chapter 7 has no other bonus.
        expect(ODYSSEY_COLLECTION_REWARDS.filter((rule) => rule.chapterId === 7)).toEqual(rules);
        expect(Object.isFrozen(rules[0])).toBe(true);
        expect(Object.isFrozen(rules[0].themeIds)).toBe(true);
        // The label names the chapter as the campaign does, and the chapter is orbs 49-56.
        expect(rules[0].label).toContain(CHAPTER_SEVEN.name);
        expect(CHAPTER_SEVEN.levelRange).toEqual([49, 56]);
        expect(registry.getLevelsInChapter(7).map((level) => level.id)).toEqual(ORBS);
        // The chapter ends on its duel orb, which carries the bonus in campaign order.
        expect(registry.getLevel(56).isChapterEnd).toBe(true);
    });

    it('is not granted by orbs 49-55 or by other chapters, and arrives with orb 56', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (const levelId of [...ORBS.slice(0, -1), 1, 57]) {
            expect(complete(collection, state, levelId).themeIds)
                .toEqual([registry.getLevel(levelId).theme.primary]);
        }
        expect(collection.isUnlocked(THEME)).toBe(false);

        const receipt = complete(collection, state, 56);
        // Forest, orbs 49-55, 1 and 57, then orb 56 and the bonus.
        expect(receipt).toEqual({
            themeIds: ['chromatic-impasto', THEME],
            totalOwned: 12,
            totalThemes: 64,
            persisted: true,
            sourceLevelId: 56,
        });
        expect(collection.isUnlocked(THEME)).toBe(true);
        expect(collection.exportData().grants[THEME]).toEqual({
            source: 'chapter', levelId: 56, earnedAt: new Date(NOW).toISOString(),
        });
        expect(collection.getThemeStatus(THEME).isNew).toBe(true);
        // Replaying an orb of the finished chapter grants nothing twice.
        expect(complete(collection, state, 52).themeIds).toEqual([]);
        expect(createCollection().isUnlocked(THEME)).toBe(true);
    });

    it('arrives with whichever chapter 7 orb is finished last', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (const levelId of ORBS) if (levelId !== 51) complete(collection, state, levelId);
        expect(collection.isUnlocked(THEME)).toBe(false);
        expect(complete(collection, state, 51).themeIds).toEqual([registry.getLevel(51).theme.primary, THEME]);
    });

    it('is granted quietly on reconcile to a player whose save already finished chapter 7', () => {
        // The collection a player had before Abyme existed: Forest and chapter 7's eight orbs.
        const before = createThemeCollectionData();
        registry.getLevelsInChapter(7).forEach((level) => {
            before.grants[level.theme.primary] = {
                source: 'odyssey', levelId: level.id, earnedAt: '2026-10-01T10:00:00.000Z',
            };
            before.seenThemeIds.push(level.theme.primary);
        });
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, JSON.stringify(before));
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify(odysseySave(ORBS)));

        const collection = createCollection();
        expect(collection.isUnlocked(THEME)).toBe(true);
        expect(collection.exportData().grants[THEME]).toEqual({
            source: 'chapter', earnedAt: new Date(NOW).toISOString(),
        });
        expect(collection.getSummary()).toEqual({ owned: 10, total: 64, newCount: 0 });
        expect(collection.getThemeStatus(THEME)).toMatchObject({ owned: true, isNew: false });
        expect(JSON.parse(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).grants[THEME].source).toBe('chapter');
    });

    it('is not granted on reconcile while one orb of chapter 7 is unfinished', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify(odysseySave(ORBS.slice(0, -1))));
        const collection = createCollection();
        expect(collection.getOwnedThemeIds()).toHaveLength(8);
        expect(collection.isUnlocked(THEME)).toBe(false);
    });

    it('names the chapter route on its card and in its details', () => {
        const collection = createCollection();
        const status = collection.getThemeStatus(THEME);
        expect(status).toEqual({
            themeId: THEME,
            owned: false,
            isNew: false,
            requirement: {
                type: 'chapter',
                chapterId: 7,
                label: `Complete every orb in Odyssey Chapter 7 · ${CHAPTER_SEVEN.name}.`,
            },
        });
        expect(getRequirementShortLabel(status.requirement)).toBe('Odyssey Chapter 7');
        expect(getCollectionCardPresentation(getThemeMeta(THEME), collection, 'forest')).toMatchObject({
            label: 'Locked',
            requirement: status.requirement.label,
            requirementShort: 'Odyssey Chapter 7',
            requirementType: 'chapter',
            accessibleLabel: 'Abyme, locked. View theme details',
        });
    });

    it('brings its placeholder song home with the theme: Blood Moon\'s recording under a URL of its own', () => {
        expect(getThemeMusic(THEME)).toEqual({
            themeId: THEME,
            trackKey: 'Abyme',
            name: 'Abyme',
            file: 'blood-moon.mp3',
            path: './assets/music/blood-moon.mp3?song=abyme',
            placeholder: true,
            placeholderSource: 'blood-moon.mp3',
        });
        expect(getThemeForMusic('Abyme')).toBe(THEME);

        const collection = createCollection();
        const access = new MusicPlaybackAccess();
        access.collection = collection;
        expect(access.canPlay('Abyme')).toBe(false);
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (const levelId of ORBS) complete(collection, state, levelId);
        expect(access.canPlay('Abyme')).toBe(true);
    });

    it('has an Odyssey presentation palette in keystone amber', () => {
        expect(getOdysseyThemePresentationPalette(THEME)).toMatchObject({ primary: '#f0a24b' });
    });
});
