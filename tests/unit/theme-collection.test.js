import {
    beforeEach, afterEach, describe, expect, it, vi,
} from 'vitest';
import { ThemeCollectionService } from '../../src/core/progression/theme-collection-service.js';
import {
    THEME_COLLECTION_STORAGE_KEY, THEME_COLLECTION_RECOVERY_STORAGE_KEY, ODYSSEY_PROGRESS_STORAGE_KEY,
    createThemeCollectionData, mergeThemeCollections,
} from '../../src/core/progression/theme-collection-model.js';
import { THEME_REGISTRY, resolveThemeId } from '../../src/themes/theme-registry.js';
import { ODYSSEY_COLLECTION_REWARDS } from '../../src/themes/theme-collection.js';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { OdysseyStateManager, migrateOdysseyProgressData } from '../../src/core/odyssey/OdysseyStateManager.js';
import { ODYSSEY_SAVE_VERSION } from '../../src/core/odyssey/odyssey-progress-schema.js';

let storage;
let registry;
const now = () => Date.parse('2026-10-08T12:00:00.000Z');
const success = {
    stars: 1, score: 1000, time: 60, lines: 20, bonuses: [],
};

function createCollection() {
    return new ThemeCollectionService({
        catalog: THEME_REGISTRY,
        levels: registry.getAllLevels(),
        rules: ODYSSEY_COLLECTION_REWARDS,
        resolveThemeId,
        migrateProgress: migrateOdysseyProgressData,
        storage,
        now,
    });
}

function complete(collection, state, levelId) {
    const result = state.completeLevel(levelId, success);
    return collection.awardCompletion({
        levelId,
        themeId: registry.getLevel(levelId).theme.primary,
        odysseyState: state,
        progressPersisted: result.persisted,
    });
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

describe('durable Odyssey theme collection', () => {
    it('starts with Forest only and gives every registered theme an attainable route', () => {
        const collection = createCollection();
        expect(collection.getOwnedThemeIds()).toEqual(['forest']);
        expect(collection.getSummary()).toEqual({ owned: 1, total: 64, newCount: 0 });
        THEME_REGISTRY.forEach(({ id }) => expect(collection.getThemeStatus(id).requirement.type)
            .not.toBe('unavailable'));
        expect(collection.getThemeStatus('cinder-drift')).toMatchObject({
            owned: false, requirement: { type: 'orb', levelId: 1, chapterId: 1 },
        });
    });

    it('grants the played theme once, persists before notification, and records seen state', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const listener = vi.fn(() => {
            expect(JSON.parse(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).grants['cinder-drift']).toBeDefined();
        });
        const unsubscribe = collection.subscribe(listener);
        const receipt = complete(collection, state, 1);
        expect(receipt).toEqual({
            themeIds: ['cinder-drift'], totalOwned: 2, totalThemes: 64, persisted: true, sourceLevelId: 1,
        });
        expect(collection.getThemeStatus('cinder-drift').isNew).toBe(true);
        expect(complete(collection, state, 1).themeIds).toEqual([]);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(collection.markSeen('cinder-drift')).toBe(true);
        expect(createCollection().getThemeStatus('cinder-drift').isNew).toBe(false);
        unsubscribe();
        expect(complete(collection, state, 2).themeIds).toEqual(['crystal-cave']);
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it('grants all 64 themes over the real 60-orb campaign: one per orb, plus the chapter bonuses', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const grants = [];
        const receipts = [];
        for (let levelId = 1; levelId <= 60; levelId++) {
            const receipt = complete(collection, state, levelId);
            receipts.push(receipt);
            grants.push(...receipt.themeIds);
        }
        expect(grants).toHaveLength(63);
        expect(new Set(grants).size).toBe(63);
        receipts.forEach((receipt, index) => {
            // Orb 5 closes chapter 1, orb 26 chapter 4 and orb 56 chapter 7: their receipts also
            // carry the chapter's bonus (Thermal Bloom, Painted Ages, Abyme), after the orb's own theme.
            const bonus = { 5: ['thermal-bloom'], 26: ['painted-ages'], 56: ['abyme'] }[index + 1] || [];
            expect(receipt.themeIds).toEqual([registry.getLevel(index + 1).theme.primary, ...bonus]);
        });
        // Every chapter ends on its rival duel, so the chapter bonus arrives with the duel orb.
        expect(receipts[4].themeIds).toEqual(['pyrestorm', 'thermal-bloom']);
        expect(receipts[3].themeIds).toEqual(['bioluminescence']);
        expect(receipts[8].themeIds).toEqual(['stillwater']);
        expect(receipts[10].themeIds).toEqual(['grainfields']);
        expect(receipts[16].themeIds).toEqual(['halcyon-apex']);
        expect(receipts[42].themeIds).toEqual(['vesper-chrysalis']);
        expect(receipts[53].themeIds).toEqual(['serenity-warp']);
        expect(receipts[58].themeIds).toEqual(['neon-district']);
        expect(receipts[59].themeIds).toEqual(['synthwave-sunset']);
        expect(createCollection().getSummary().owned).toBe(64);
    });

    it('requires every Chapter 4 orb, then awards Painted Ages once with the final missing orb', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        expect(collection.getThemeStatus('painted-ages')).toMatchObject({
            owned: false,
            requirement: { type: 'chapter', chapterId: 4 },
        });
        complete(collection, state, 26);
        expect(collection.isUnlocked('painted-ages')).toBe(false);
        for (let levelId = 19; levelId < 26; levelId++) {
            if (levelId !== 21) complete(collection, state, levelId);
        }
        expect(collection.isUnlocked('painted-ages')).toBe(false);
        const receipt = complete(collection, state, 21);
        expect(receipt.themeIds).toEqual(['ice-temple', 'painted-ages']);
        expect(collection.getThemeStatus('painted-ages').isNew).toBe(true);
        expect(collection.exportData().grants['painted-ages']).toMatchObject({ source: 'chapter', levelId: 21 });
        expect(complete(collection, state, 21).themeIds).toEqual([]);
        expect(createCollection().isUnlocked('painted-ages')).toBe(true);
    });

    it('quietly backfills Painted Ages from an existing Chapter 4 save without changing its orbs', () => {
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (let levelId = 19; levelId <= 26; levelId++) state.completeLevel(levelId, success);
        const progress = storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY);
        const collection = createCollection();
        expect(collection.isUnlocked('painted-ages')).toBe(true);
        expect(collection.getThemeStatus('painted-ages').isNew).toBe(false);
        expect(collection.getSummary()).toEqual({ owned: 10, total: 64, newCount: 0 });
        expect(storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY)).toBe(progress);
        expect(collection.reconcileFromOdyssey().themeIds).toEqual([]);
    });

    it('recovers the chapter bonus quietly after its collection write was interrupted', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (let levelId = 19; levelId < 26; levelId++) complete(collection, state, levelId);
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('quota');
            originalWrite(key, value);
        });
        expect(complete(collection, state, 26).persisted).toBe(false);
        expect(collection.isUnlocked('painted-ages')).toBe(false);
        storage.setItem.mockImplementation(originalWrite);
        const recovered = createCollection();
        expect(recovered.isUnlocked('sunfall')).toBe(true);
        expect(recovered.isUnlocked('painted-ages')).toBe(true);
        expect(recovered.getThemeStatus('painted-ages').isNew).toBe(false);
    });

    it('earns former milestone themes only by completing their own orbs', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        for (let levelId = 1; levelId <= 30; levelId++) complete(collection, state, levelId);
        expect(complete(collection, state, 1).themeIds).toEqual([]);
        expect(collection.isUnlocked('vesper-chrysalis')).toBe(false);
        expect(complete(collection, state, 59).themeIds).toEqual(['neon-district']);
        expect(collection.isUnlocked('vesper-chrysalis')).toBe(false);
        expect(collection.isUnlocked('serenity-warp')).toBe(false);
        expect(complete(collection, state, 43).themeIds).toEqual(['vesper-chrysalis']);
        expect(complete(collection, state, 54).themeIds).toEqual(['serenity-warp']);
    });

    it('uses the composed orb 21 Ice Temple theme and rejects an old theme reward request', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const completion = state.completeLevel(21, success);
        expect(completion.themeId).toBe('ice-temple');
        expect(collection.awardCompletion({
            levelId: 21, themeId: 'aurora', progressPersisted: true,
        }).persisted).toBe(false);
        expect(collection.awardCompletion({ levelId: 21, themeId: 'ice-temple', progressPersisted: true }).themeIds)
            .toEqual(['ice-temple']);
    });

    it('migrates v1 completion IDs before quiet backfill and ignores unlocked-only/corrupt entries', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 1,
            unlockedLevels: Array.from({ length: 59 }, (_, index) => index + 1),
            completedLevels: {
                42: { stars: 1 }, 1: null, 2: { stars: '3' }, 3: { stars: 99 },
            },
        }));
        const collection = createCollection();
        expect(collection.getOwnedThemeIds()).toEqual(['forest', 'stellar-velocity']);
        expect(collection.getSummary().newCount).toBe(0);
        expect(collection.exportData().grants['stellar-velocity'].levelId).toBe(45);
        expect(storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY)).toContain('"version":1');
    });

    it('recovers the old composed theme without granting a remapped theme and asks for a replay', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 12: { stars: 3 }, 22: { stars: 3 } },
        }));
        const collection = createCollection();
        expect(collection.getOwnedThemeIds()).toEqual(['forest', 'aurora']);
        expect(collection.isUnlocked('grainfields')).toBe(false);
        expect(collection.isUnlocked('ice-temple')).toBe(false);
        storage.getItem.mockClear();
        expect(collection.getThemeStatus('ice-temple').requirement.label)
            .toMatch(/^Replay Odyssey orb 21 .* to collect its new theme\.$/);
        expect(collection.getThemeStatus('cinder-drift').requirement.label).toMatch(/^Complete Odyssey orb 1 /);
        expect(storage.getItem).not.toHaveBeenCalled();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        expect(complete(collection, state, 21).themeIds).toEqual(['ice-temple']);
        expect(state.getLevelCompletion(21)).toMatchObject({
            stars: 3, themeId: 'ice-temple', themeIds: ['aurora', 'ice-temple'],
        });
        expect(collection.isUnlocked('aurora')).toBe(true);
        expect(collection.awardCompletion({ levelId: 21, themeId: 'aurora', progressPersisted: true }).persisted)
            .toBe(false);
        expect(createCollection().getThemeStatus('ice-temple').requirement.label).toMatch(/^Complete Odyssey orb 21 /);
    });

    it('recovers both played themes after a replay collection write is interrupted', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 22: { stars: 1, themeId: 'aurora' } },
        }));
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('quota');
            originalWrite(key, value);
        });
        expect(complete(collection, state, 21).persisted).toBe(false);
        const saved = JSON.parse(storage.getItem(ODYSSEY_PROGRESS_STORAGE_KEY));
        expect(saved.version).toBe(ODYSSEY_SAVE_VERSION);
        expect(saved.completedLevels['21'].themeIds).toEqual(['aurora', 'ice-temple']);
        storage.setItem.mockImplementation(originalWrite);
        const recovered = createCollection();
        expect(recovered.isUnlocked('aurora')).toBe(true);
        expect(recovered.isUnlocked('ice-temple')).toBe(true);
        expect(recovered.getSummary().newCount).toBe(0);
    });

    it('does not recover a remapped reward from an unsuccessful replay save', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 22: { stars: 1, themeId: 'aurora' } },
        }));
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation(() => { throw new Error('quota'); });
        expect(complete(collection, state, 21).persisted).toBe(false);
        storage.setItem.mockImplementation(originalWrite);
        expect(createCollection().isUnlocked('ice-temple')).toBe(false);
    });

    it('does not infer current content from a current completion missing its played snapshot', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: ODYSSEY_SAVE_VERSION, completedLevels: { 21: { stars: 1 } },
        }));
        const collection = createCollection();
        expect(collection.getOwnedThemeIds()).toEqual(['forest']);
        expect(collection.awardCompletion({ levelId: 21, themeId: 'ice-temple', progressPersisted: true }).persisted)
            .toBe(false);
    });

    it('clears cached replay instructions after an explicit Odyssey reset without revoking themes', () => {
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 22: { stars: 3 } },
        }));
        const collection = createCollection();
        expect(collection.getThemeStatus('ice-temple').requirement.label).toMatch(/^Replay /);
        const state = new OdysseyStateManager({ levelRegistry: registry });
        state.reset();
        collection.reconcileFromOdyssey(undefined, { silent: true });
        expect(collection.getThemeStatus('ice-temple').requirement.label).toMatch(/^Complete /);
        expect(collection.isUnlocked('aurora')).toBe(true);
    });

    it('retains a chapter reward already collected before its theme moved onto an orb', () => {
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, JSON.stringify({
            ...createThemeCollectionData(),
            grants: { 'ice-temple': { source: 'chapter', levelId: 27 } },
        }));
        const collection = createCollection();
        expect(collection.isUnlocked('ice-temple')).toBe(true);
        expect(collection.exportData().grants['ice-temple']).toEqual({ source: 'chapter', levelId: 27 });
    });

    it('preserves former bonus ownership while showing their new orb routes', () => {
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, JSON.stringify({
            ...createThemeCollectionData(),
            grants: {
                'vesper-chrysalis': { source: 'milestone', levelId: 30 },
                'serenity-warp': { source: 'campaign', levelId: 59 },
            },
        }));
        const collection = createCollection();
        expect(collection.getSummary().owned).toBe(3);
        expect(collection.getThemeStatus('vesper-chrysalis')).toMatchObject({
            owned: true, requirement: { type: 'orb', levelId: 43, chapterId: 6 },
        });
        expect(collection.getThemeStatus('serenity-warp')).toMatchObject({
            owned: true, requirement: { type: 'orb', levelId: 54, chapterId: 7 },
        });
    });

    it('keeps retired ownership evidence without counting it or awarding the original Bioluminescence', () => {
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, JSON.stringify({
            ...createThemeCollectionData(),
            grants: { 'bioluminescence-2': { source: 'odyssey', levelId: 10 } },
        }));
        const collection = createCollection();
        expect(collection.getSummary()).toEqual({ owned: 1, total: 64, newCount: 0 });
        expect(collection.getOwnedThemeIds()).toEqual(['forest']);
        expect(collection.isUnlocked('bioluminescence-2')).toBe(false);
        expect(collection.isUnlocked('bioluminescence')).toBe(false);
        expect(collection.exportData().grants['bioluminescence-2']).toEqual({ source: 'odyssey', levelId: 10 });
    });

    it('does not grant failed or unpersisted attempts and preserves the old completion return shape', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        state.recordAttempt(1);
        expect(collection.awardCompletion({ levelId: 1, themeId: 'cinder-drift', progressPersisted: true })
            .persisted).toBe(false);
        storage.setItem.mockImplementation(() => { throw new Error('disk full'); });
        const result = state.completeLevel(1, success);
        expect(result).toMatchObject({ stars: 1, bestScore: 1000, themeId: 'cinder-drift' });
        expect(result.persisted).toBe(false);
        expect(Object.keys(result)).not.toContain('persisted');
        expect(collection.awardCompletion({ levelId: 1, themeId: 'cinder-drift', progressPersisted: false })
            .themeIds).toEqual([]);
        expect(collection.getOwnedThemeIds()).toEqual(['forest']);
    });

    it('saves completion once and recovers an interrupted collection write on restart without celebration', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        storage.setItem.mockClear();
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('quota');
            originalWrite(key, value);
        });
        const listener = vi.fn();
        collection.subscribe(listener);
        const receipt = complete(collection, state, 1);
        expect(storage.setItem.mock.calls.filter(([key]) => key === ODYSSEY_PROGRESS_STORAGE_KEY)).toHaveLength(1);
        expect(receipt.persisted).toBe(false);
        expect(receipt.themeIds).toEqual([]);
        expect(listener).not.toHaveBeenCalled();
        expect(collection.isUnlocked('cinder-drift')).toBe(false);
        storage.setItem.mockImplementation(originalWrite);
        const recovered = createCollection();
        expect(recovered.isUnlocked('cinder-drift')).toBe(true);
        expect(recovered.getSummary().newCount).toBe(0);
    });

    it('preserves collection when Odyssey is reset and resolves retired IDs', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        complete(collection, state, 5);
        state.reset();
        const reloaded = createCollection();
        expect(reloaded.isUnlocked('pyrestorm-v2')).toBe(true);
        expect(reloaded.getOwnedThemeIds()).toEqual(['forest', 'pyrestorm']);
    });

    it('preserves unsupported/corrupt collection documents and rejects future Odyssey schemas', () => {
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, '{"version":9,"future":"preserve"}');
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        expect(complete(collection, state, 1).persisted).toBe(false);
        expect(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).toContain('"version":9');
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBeNull();
        expect(collection.getPersistenceStatus()).toEqual({
            status: 'unsupported-version', readOnly: true, canRetry: false,
        });
        expect(collection.reconcileFromOdyssey({ version: 9, completedLevels: { 1: { stars: 1 } } })
            .persisted).toBe(false);
    });

    it('backs up malformed JSON before rebuilding saved orb ownership without a ceremony', () => {
        const corrupt = '{"version":1,"grants": interrupted';
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, corrupt);
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 1: { stars: 1 } },
        }));
        storage.setItem.mockClear();
        const collection = createCollection();
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBe(corrupt);
        expect(storage.setItem.mock.calls[0]).toEqual([THEME_COLLECTION_RECOVERY_STORAGE_KEY, corrupt]);
        const repaired = JSON.parse(storage.getItem(THEME_COLLECTION_STORAGE_KEY));
        expect(repaired.grants['cinder-drift']).toMatchObject({ source: 'odyssey', levelId: 1 });
        expect(collection.getSummary()).toMatchObject({ owned: 2, newCount: 0 });
        expect(collection.getPersistenceStatus().status).toBe('ready');
    });

    it('keeps fresh profiles distinct from an empty corrupted document and retries a transient read failure', () => {
        const fresh = createCollection();
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBeNull();
        expect(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).toBeNull();
        expect(fresh.getPersistenceStatus().status).toBe('ready');
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, '');
        const recovered = createCollection();
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBe('');
        expect(recovered.getOwnedThemeIds()).toEqual(['forest']);
        storage.removeItem(THEME_COLLECTION_STORAGE_KEY);
        storage.getItem.mockImplementationOnce(() => { throw new Error('temporary denial'); });
        const retrying = createCollection();
        expect(retrying.reconcileFromOdyssey().persisted).toBe(true);
        expect(retrying.getPersistenceStatus().status).toBe('ready');
    });

    it('preserves corrupt bytes when backup fails and retries quietly when the collection is reopened', () => {
        const corrupt = '{corrupt';
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, corrupt);
        storage.setItem(ODYSSEY_PROGRESS_STORAGE_KEY, JSON.stringify({
            version: 2, completedLevels: { 1: { stars: 1 } },
        }));
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_RECOVERY_STORAGE_KEY) throw new Error('backup quota');
            originalWrite(key, value);
        });
        const collection = createCollection();
        expect(collection.getPersistenceStatus().status).toBe('backup-failed');
        expect(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).toBe(corrupt);
        expect(collection.isUnlocked('cinder-drift')).toBe(false);
        const listener = vi.fn();
        collection.subscribe(listener);
        expect(collection.reconcileFromOdyssey(undefined, { silent: true }).persisted).toBe(false);
        expect(listener).not.toHaveBeenCalled();
        storage.setItem.mockImplementation(originalWrite);
        expect(collection.reconcileFromOdyssey(undefined, { silent: true }).persisted).toBe(true);
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBe(corrupt);
        expect(collection.isUnlocked('cinder-drift')).toBe(true);
        expect(collection.getSummary().newCount).toBe(0);
        expect(listener.mock.calls.map(([event]) => event.source)).toEqual(['reconcile']);
    });

    it('keeps the original corruption when replacement fails after a successful backup', () => {
        const corrupt = '{bad';
        storage.setItem(THEME_COLLECTION_STORAGE_KEY, corrupt);
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('replacement quota');
            originalWrite(key, value);
        });
        const collection = createCollection();
        expect(storage.getItem(THEME_COLLECTION_RECOVERY_STORAGE_KEY)).toBe(corrupt);
        expect(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).toBe(corrupt);
        expect(collection.getPersistenceStatus().status).toBe('write-failed');
        storage.setItem.mockImplementation(originalWrite);
        expect(collection.reconcileFromOdyssey().persisted).toBe(true);
        expect(JSON.parse(storage.getItem(THEME_COLLECTION_STORAGE_KEY)).grants).toEqual({
            forest: { source: 'starter' },
        });
        expect(collection.getPersistenceStatus().status).toBe('ready');
    });

    it('retries a two-document write failure on the same instance without a second award ceremony', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('collection quota');
            originalWrite(key, value);
        });
        expect(complete(collection, state, 1).persisted).toBe(false);
        expect(collection.getPersistenceStatus().status).toBe('write-failed');
        const listener = vi.fn();
        collection.subscribe(listener);
        storage.setItem.mockImplementation(originalWrite);
        expect(collection.reconcileFromOdyssey().persisted).toBe(true);
        expect(collection.getSummary()).toMatchObject({ owned: 2, newCount: 0 });
        expect(listener.mock.calls.map(([event]) => event.source)).toEqual(['reconcile']);
        expect(collection.reconcileFromOdyssey().themeIds).toEqual([]);
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it('puts the just-played theme first when an earlier failed grant also recovers', () => {
        const collection = createCollection();
        const state = new OdysseyStateManager({ levelRegistry: registry });
        const originalWrite = storage.setItem.getMockImplementation();
        storage.setItem.mockImplementation((key, value) => {
            if (key === THEME_COLLECTION_STORAGE_KEY) throw new Error('collection quota');
            originalWrite(key, value);
        });
        expect(complete(collection, state, 1).persisted).toBe(false);
        storage.setItem.mockImplementation(originalWrite);
        expect(complete(collection, state, 2).themeIds).toEqual(['crystal-cave', 'cinder-drift']);
    });

    it('merges ownership and seen state commutatively/idempotently without revoking either side', () => {
        const left = createThemeCollectionData();
        const right = createThemeCollectionData();
        left.grants.pyrestorm = { source: 'odyssey', levelId: 4 };
        left.updatedAt = 99999;
        right.grants.aurora = { source: 'odyssey', levelId: 22 };
        right.seenThemeIds.push('aurora');
        right.updatedAt = 1;
        const union = mergeThemeCollections(left, right, resolveThemeId);
        expect(union).toEqual(mergeThemeCollections(right, left, resolveThemeId));
        expect(mergeThemeCollections(union, left, resolveThemeId)).toEqual(union);
        expect(union.grants).toHaveProperty('pyrestorm');
        expect(union.grants).toHaveProperty('aurora');
        expect(union.seenThemeIds).toContain('aurora');
        expect(union.grants.forest).toEqual({ source: 'starter' });
    });
});
