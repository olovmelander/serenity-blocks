/**
 * What Steam Cloud's merges must not do to a player's save, with the real sync manager, the real
 * Odyssey state and the real score import over a small in-memory store.
 *
 * Every Odyssey upload merges the cloud copy first, as a union: right for progress, which only
 * grows, and wrong for what can go down. A plain spread let the older cloud copy win the charm bag
 * and the arrival mark on every save, and New Journey came back seconds later. The score merge
 * kept 100 scores overall where the store keeps 100 per mode, and rewrote the store from a list
 * with every replay link stripped.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { OdysseyStateManager } from '../../src/core/odyssey/OdysseyStateManager.js';
import { startOdysseyNewJourney } from '../../src/ui/odyssey/odyssey-new-journey.js';
import { HighScoreManager } from '../../src/ui/high-scores.js';

const steam = vi.hoisted(() => ({
    cloud: new Map(),
    getCapabilities: vi.fn(() => ({ cloud: true })),
    isAvailable: vi.fn(() => true),
    waitForInit: vi.fn(async () => true),
    cloudRead: vi.fn(),
    cloudWrite: vi.fn(),
    on: vi.fn(),
}));
vi.mock('../../src/core/steam/steam-service.js', () => ({ default: steam }));

const ODYSSEY = 'odyssey.json';
const HIGHSCORES = 'highscores.json';
const CLEAR = {
    stars: 3, score: 1000, time: 60, lines: 10, combo: 2,
};

let syncs;

/** Pass a device's `values` back in to restart it over the same storage. */
function device({ highScoreManager, values = new Map() } = {}) {
    vi.stubGlobal('localStorage', {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: (key) => values.delete(key),
    });
    const state = new OdysseyStateManager();
    const sync = new SteamCloudSyncManager({ getOdysseyState: () => state, highScoreManager });
    syncs.push(sync);
    return {
        state, sync, values, saved: () => JSON.parse(values.get('serenityBlocks_odysseyProgress')),
    };
}

const upload = (sync, file = ODYSSEY) => sync.queueUpload(file, { flush: true });
const cloudDoc = (file = ODYSSEY) => JSON.parse(steam.cloud.get(file));
const bagOf = (state) => JSON.stringify(state.getCharmBag());

function odysseyDoc(overrides = {}) {
    return {
        version: 5,
        currentChapter: 1,
        currentLevel: 1,
        unlockedLevels: [1],
        completedLevels: {},
        retiredCompletions: {},
        statistics: {},
        onboarding: { arrivalSeen: false },
        charms: {
            bag: {}, found: 0, used: 0, streak: { levelId: null, falls: 0 },
        },
        lastSaveDate: '2026-11-01T10:00:00.000Z',
        ...overrides,
    };
}

const charms = (found, used, bag = {}, falls = 0) => ({
    bag, found, used, streak: { levelId: falls ? 7 : null, falls },
});

/** A real HighScoreManager over the one transaction importHighScores runs. */
function scoreManager(rows) {
    const manager = new HighScoreManager();
    let store = rows.map((row, index) => ({ ...row, id: index + 1 }));
    manager.getAllScores = async () => store.map((row) => ({ ...row }));
    manager.db = {
        transaction: () => {
            const transaction = {
                objectStore: () => ({
                    getAll: () => {
                        const request = { result: store.map((row) => ({ ...row })) };
                        queueMicrotask(() => request.onsuccess?.());
                        return request;
                    },
                    clear: () => { store = []; },
                    add: (row) => { store.push({ ...row, id: store.length + 1 }); },
                }),
            };
            queueMicrotask(() => queueMicrotask(() => transaction.oncomplete?.()));
            return transaction;
        },
    };
    manager.rows = () => store;
    return manager;
}

const countByMode = (rows) => rows.reduce((counts, row) => {
    counts[row.mode] = (counts[row.mode] || 0) + 1;
    return counts;
}, {});

/** 100 Single Player scores below 60 Infinity scores, each run linked to its replay. */
function twoModes() {
    const rows = [];
    for (let i = 0; i < 100; i += 1) {
        rows.push({
            score: 1000 + i, lines: 10, level: 2, timestamp: 1000 + i, mode: 'single', demoId: 500 + i,
        });
    }
    for (let i = 0; i < 60; i += 1) {
        rows.push({
            score: 90000 + i, lines: 40, level: 9, timestamp: 2000 + i, mode: 'infinity', demoId: 700 + i,
        });
    }
    return rows;
}

const OTHER_DEVICES_SCORE = {
    score: 95000, lines: 50, level: 10, timestamp: 3000, mode: 'infinity',
};

beforeEach(() => {
    syncs = [];
    steam.cloud.clear();
    steam.cloudRead.mockImplementation(async (file) => ({
        supported: true, success: true, data: steam.cloud.get(file) ?? null, missing: !steam.cloud.has(file),
    }));
    steam.cloudWrite.mockImplementation(async (file, data) => {
        steam.cloud.set(file, data);
        return { supported: true, success: true };
    });
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    syncs.forEach((sync) => clearTimeout(sync.flushTimer));
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Odyssey charms through a cloud upload', () => {
    it('keeps the charms found since the last upload', async () => {
        const { state, sync } = device();
        state.save();
        await upload(sync);

        state.completeLevel(1, CLEAR);
        state.completeLevel(2, CLEAR);
        const bag = bagOf(state);
        const stats = state.getCharmStats();
        expect(stats.found).toBeGreaterThan(0);
        await upload(sync);

        expect(bagOf(state)).toBe(bag);
        expect(state.getCharmStats()).toEqual(stats);
        expect(cloudDoc().charms.found).toBe(stats.found);
    });

    it('does not hand a spent charm back', async () => {
        const { state, sync } = device();
        state.completeLevel(1, CLEAR);
        await upload(sync);
        const [{ id }] = state.getCharmBag();
        const before = state.getCharmCount(id);

        expect(state.spendCharm(id)).toBe(true);
        await upload(sync);

        expect(state.getCharmCount(id)).toBe(before - 1);
        expect(state.getCharmStats().used).toBe(1);
    });

    it('keeps the falls that count toward a pity charm', async () => {
        const { state, sync } = device();
        state.save();
        await upload(sync);

        state.recordAttempt(15);
        await upload(sync);
        state.recordAttempt(15);
        await upload(sync);

        expect(cloudDoc().charms.streak).toEqual({ levelId: 15, falls: 2 });
    });

    it('takes the charms of a device further along, whichever side it is', () => {
        const { sync } = device();
        const behind = odysseyDoc({ charms: charms(2, 0, { tide: 2 }) });
        const ahead = odysseyDoc({ charms: charms(5, 2, { tide: 3 }), lastSaveDate: '2026-10-01T10:00:00.000Z' });

        expect(sync._mergeOdyssey(behind, ahead).charms.found).toBe(5);
        expect(sync._mergeOdyssey(ahead, behind).charms.found).toBe(5);
    });

    it('is not fooled by a merge that restamped a stale copy', () => {
        const { sync } = device();
        const stale = odysseyDoc({ charms: charms(1, 0, { tide: 1 }), lastSaveDate: '2026-12-01T10:00:00.000Z' });
        const current = odysseyDoc({ charms: charms(4, 1, { tide: 3 }), lastSaveDate: '2026-11-01T10:00:00.000Z' });

        expect(sync._mergeOdyssey(stale, current).charms.found).toBe(4);
    });

    it('goes by the later save when both have seen as many charms, as after a fall', () => {
        const { sync } = device();
        const earlier = odysseyDoc({ charms: charms(3, 1, {}, 1), lastSaveDate: '2026-11-01T10:00:00.000Z' });
        const later = odysseyDoc({ charms: charms(3, 1, {}, 2), lastSaveDate: '2026-11-02T10:00:00.000Z' });

        expect(sync._mergeOdyssey(earlier, later).charms.streak.falls).toBe(2);
        expect(sync._mergeOdyssey(later, earlier).charms.streak.falls).toBe(2);
    });

    it('survives a document without charms, from before they were saved', () => {
        const { sync } = device();
        const old = odysseyDoc();
        delete old.charms;
        const current = odysseyDoc({ charms: charms(2, 0, { tide: 2 }) });

        expect(sync._mergeOdyssey(old, current).charms.found).toBe(2);
        expect(sync._mergeOdyssey(current, old).charms.found).toBe(2);
    });
});

describe('Odyssey progress reaching a device that has never opened the Odyssey', () => {
    // Audit 2026-11-18 A18-PERS-1: the first device queued an Odyssey upload it had nothing for,
    // and that entry, retried and never cleared, kept every later download from reaching it.
    it('arrives after that device first synced against an empty cloud', async () => {
        const first = device();
        await first.sync.syncFromCloud();

        const other = device();
        other.state.completeLevel(1, CLEAR);
        other.state.completeLevel(2, CLEAR);
        await other.sync.syncFromCloud();
        await upload(other.sync);
        expect(Object.keys(cloudDoc().completedLevels).sort()).toEqual(['1', '2']);

        const restarted = device({ values: first.values });
        restarted.state.load();
        await restarted.sync.syncFromCloud();

        expect(restarted.state.completedLevels.size).toBe(2);
        expect(restarted.sync.pendingUploads.has(ODYSSEY)).toBe(false);
    });

    it('leaves nothing queued when neither side has a journey', async () => {
        const { sync } = device();

        await sync.syncFromCloud();

        expect(sync.pendingUploads.has(ODYSSEY)).toBe(false);
        expect(steam.cloud.has(ODYSSEY)).toBe(false);
    });
});

describe('the Odyssey arrival mark', () => {
    it('stays seen through an upload', async () => {
        const { state, sync } = device();
        state.save();
        await upload(sync);

        state.markArrivalSeen();
        state.save(); // the mark travels with the next save
        await upload(sync);

        expect(state.hasSeenArrival()).toBe(true);
        expect(cloudDoc().onboarding.arrivalSeen).toBe(true);
    });

    it('is seen when either device has seen it', () => {
        const { sync } = device();
        const seen = odysseyDoc({ onboarding: { arrivalSeen: true } });
        const unseen = odysseyDoc();

        expect(sync._mergeOdyssey(seen, unseen).onboarding.arrivalSeen).toBe(true);
        expect(sync._mergeOdyssey(unseen, seen).onboarding.arrivalSeen).toBe(true);
    });
});

describe('New Journey with Steam Cloud on', () => {
    async function journeyInTheCloud() {
        const dev = device();
        [1, 2, 3].forEach((id) => dev.state.completeLevel(id, { ...CLEAR, stars: 2 }));
        dev.state.markArrivalSeen();
        await upload(dev.sync);
        return dev;
    }

    it.each([0, -1, -10000])('replaces an observed journey even with a %i ms clock offset', async (offset) => {
        const { state, sync, saved } = device();
        const time = Date.parse('2026-10-17T10:00:00.000Z');
        state.journeyStartedAt = new Date(time).toISOString();
        state.completeLevel(1, { ...CLEAR, stars: 2 });
        state.completeLevel(2, CLEAR);
        await upload(sync);
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(time + offset);
        state.reset();
        state.save();
        state.completeLevel(1, CLEAR);
        await upload(sync);
        expect(Object.keys(cloudDoc().completedLevels)).toEqual(['1']);
        expect(saved().completedLevels[1].stars).toBe(3);
        expect(saved().journeyStartedAt).toBe(new Date(time + 1).toISOString());
    });

    it('keeps both the prior save and the active map if New Journey cannot commit', async () => {
        const { state, saved } = device();
        state.completeLevel(1, CLEAR);
        const original = saved();
        const oldLevels = state.completedLevels;
        const remove = vi.spyOn(localStorage, 'removeItem');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('storage full'); });
        const mode = {
            odysseyState: state,
            isInBoardView: true,
            selectedLevelId: 2,
            _updateHeaderProgress: vi.fn(),
            _updateLevelSelectUI: vi.fn(),
            closeOdysseyNavigator: vi.fn(),
            _focusBoardLevelForLaunch: vi.fn(),
            _offerFirstArrival: vi.fn(),
        };
        expect(await startOdysseyNewJourney(mode)).toBe(false);
        expect(remove).not.toHaveBeenCalled();
        expect(saved()).toEqual(original);
        expect(state.completedLevels).toBe(oldLevels);
        expect(state.journeyStartedAt).toBe(original.journeyStartedAt);
        expect(mode.selectedLevelId).toBe(2);
        expect(mode._updateHeaderProgress).not.toHaveBeenCalled();
    });

    it('survives the upload that follows it', async () => {
        const { state, sync } = await journeyInTheCloud();

        state.reset();
        state.save();
        await upload(sync);

        expect(state.completedLevels.size).toBe(0);
        expect(state.currentLevel).toBe(1);
        expect([...state.unlockedLevels]).toEqual([1]);
        expect(state.getCharmStats().found).toBe(0);
        expect(state.hasSeenArrival()).toBe(false);
        expect(Object.keys(cloudDoc().completedLevels)).toEqual([]);
    });

    it('reaches the player\'s other device, however far along that device is', () => {
        const { sync } = device();
        const erased = odysseyDoc({ journeyStartedAt: '2026-11-05T09:00:00.000Z' });
        const old = odysseyDoc({
            unlockedLevels: [1, 2, 3],
            completedLevels: { 1: { stars: 3, bestScore: 1 }, 2: { stars: 3, bestScore: 1 } },
            currentLevel: 3,
            lastSaveDate: '2026-11-05T10:00:00.000Z',
        });

        [sync._mergeOdyssey(old, erased), sync._mergeOdyssey(erased, old)].forEach((merged) => {
            expect(merged.completedLevels).toEqual({});
            expect(merged.unlockedLevels).toEqual([1]);
            expect(merged.currentLevel).toBe(1);
            expect(merged.journeyStartedAt).toBe('2026-11-05T09:00:00.000Z');
        });
    });

    it.each([
        { journeyStartedAt: 'This-is-not-a-date' },
        { journeyStartedAt: '2026-02-31T12:30:00.000Z' },
        { journeyStartedAt: 1750000000000 },
        { schemaVersion: 99 },
        { recordSchema: 99 },
    ])('cannot grant reset authority to unsupported metadata %j', (metadata) => {
        const { sync, values } = device();
        const valid = odysseyDoc({ completedLevels: { 1: { stars: 2 } } });
        const unsafe = odysseyDoc({ ...metadata, completedLevels: { 2: { stars: 1 } } });
        const key = 'serenityBlocks_odysseyProgress';
        for (const [old, incoming] of [[valid, unsafe], [unsafe, valid]]) {
            const raw = JSON.stringify(old);
            values.set(key, raw);
            expect(sync._applyOdyssey(incoming)).toBe(false);
            expect(values.get(key)).toBe(raw);
            expect(sync._mergeOdyssey(old, incoming)).toBeNull();
            const state = new OdysseyStateManager();
            if (old === unsafe) {
                expect(state.save()).toBe(false);
                expect(state.reset()).toBe(false);
            }
            expect(values.get(key)).toBe(raw);
        }
    });

    it('lets the later of two new journeys stand', () => {
        const { sync } = device();
        const first = odysseyDoc({
            journeyStartedAt: '2026-11-01T09:00:00.000Z', unlockedLevels: [1, 2], currentLevel: 2,
        });
        const second = odysseyDoc({ journeyStartedAt: '2026-11-03T09:00:00.000Z' });

        expect(sync._mergeOdyssey(first, second).journeyStartedAt).toBe('2026-11-03T09:00:00.000Z');
        expect(sync._mergeOdyssey(second, first).unlockedLevels).toEqual([1]);
    });

    it('keeps live clears across a failed save, re-entry, a failed merge and a successful retry', async () => {
        const {
            state, values, saved, sync,
        } = device();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        state.completeLevel(1, CLEAR);
        const remote = odysseyDoc({ completedLevels: { 2: { stars: 1 } } });
        steam.cloud.set(ODYSSEY, JSON.stringify(remote));
        const put = localStorage.setItem;
        let blocked = true;
        vi.spyOn(localStorage, 'setItem').mockImplementation((name, raw) => {
            if (blocked && name === 'serenityBlocks_odysseyProgress') throw new Error('quota');
            put(name, raw);
        });
        expect(state.completeLevel(3, CLEAR).persisted).toBe(false);
        expect(state.completeLevel(4, CLEAR).persisted).toBe(false);
        state.load();
        expect(state.getTotalStars()).toBe(9);
        await upload(sync);
        expect(Object.keys(saved().completedLevels)).toEqual(['1']);
        expect(cloudDoc()).toEqual(remote);
        expect(sync.pendingUploads.has(ODYSSEY)).toBe(true);
        blocked = false;
        await sync.flushPendingUploads();
        expect(state.getTotalStars()).toBe(10);
        expect(Object.keys(cloudDoc().completedLevels)).toEqual(['1', '2', '3', '4']);
        expect(device({ values }).state.getTotalStars()).toBe(10);
        expect(sync.pendingUploads.has(ODYSSEY)).toBe(false);
    });

    it('retries a failed first local read instead of treating a queued campaign as missing', async () => {
        const { state, sync } = device();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        state.completeLevel(1, CLEAR);
        const read = localStorage.getItem;
        let blocked = true;
        vi.spyOn(localStorage, 'getItem').mockImplementation((key) => {
            if (blocked && key === 'serenityBlocks_odysseyProgress') throw new Error('busy');
            return read(key);
        });
        await upload(sync);
        expect(sync.pendingUploads.has(ODYSSEY)).toBe(true);
        expect(steam.cloud.has(ODYSSEY)).toBe(false);
        blocked = false;
        await sync.flushPendingUploads();
        expect(cloudDoc().completedLevels[1].stars).toBe(3);
    });

    it('continues to settings while the local Odyssey startup read is unavailable', async () => {
        const { sync, values, state } = device();
        state.completeLevel(1, CLEAR);
        await sync.syncFromCloud();
        expect(cloudDoc('cloud_manifest.json').files[ODYSSEY].updatedAt).toBeGreaterThan(0);
        state.completeLevel(2, CLEAR);
        const boot = device({ values });
        boot.sync.settingsManager = { get: () => ({ musicVolume: 0.09, keyBindings: {} }) };
        const get = localStorage.getItem;
        localStorage.getItem = (key) => {
            if (key === 'serenityBlocks_odysseyProgress') throw new Error('local unavailable');
            return get(key);
        };
        await boot.sync.syncFromCloud();
        expect(cloudDoc('settings.json').settings.musicVolume).toBe(0.09);
        expect(Object.keys(cloudDoc().completedLevels)).toEqual(['1']);

        localStorage.getItem = get;
        await boot.sync.syncFromCloud();
        expect(Object.keys(cloudDoc().completedLevels)).toEqual(['1', '2']);
    });

    it.each(['missing', 'unchanged'])('backfills a clear missed during startup with %s indexes', async (index) => {
        const { sync, values, state } = device();
        if (index === 'unchanged') {
            state.completeLevel(1, CLEAR);
            await upload(sync);
        }
        // A different category has already initialized both manifests.
        sync.settingsManager = { get: () => ({ musicVolume: 0.3, keyBindings: {} }) };
        await sync.syncFromCloud();
        expect(cloudDoc('cloud_manifest.json').files['settings.json']).toBeDefined();
        state.completeLevel(1, CLEAR);
        state.completeLevel(2, CLEAR);
        const boot = device({ values });
        await boot.sync.syncFromCloud();
        expect(Object.keys(cloudDoc().completedLevels)).toEqual(['1', '2']);
        steam.cloudWrite.mockClear();
        await device({ values }).sync.syncFromCloud();
        expect(steam.cloudWrite.mock.calls.filter(([name]) => name === ODYSSEY)).toEqual([]);
    });

    it('still unions progress within one journey, on both devices', () => {
        const { sync } = device();
        const journeyStartedAt = '2026-11-01T09:00:00.000Z';
        const here = odysseyDoc({
            journeyStartedAt, unlockedLevels: [1, 2], completedLevels: { 1: { stars: 2, bestScore: 10 } },
        });
        const there = odysseyDoc({
            journeyStartedAt, unlockedLevels: [1, 2, 3], completedLevels: { 2: { stars: 1, bestScore: 5 } },
        });

        const merged = sync._mergeOdyssey(here, there);

        expect(Object.keys(merged.completedLevels).sort()).toEqual(['1', '2']);
        expect(merged.unlockedLevels.sort()).toEqual([1, 2, 3]);
    });

    it('still unions two saves from before journeys were stamped', () => {
        const { sync } = device();
        const here = odysseyDoc({ completedLevels: { 1: { stars: 2, bestScore: 10 } } });
        const there = odysseyDoc({ completedLevels: { 2: { stars: 1, bestScore: 5 } } });

        expect(Object.keys(sync._mergeOdyssey(here, there).completedLevels).sort()).toEqual(['1', '2']);
    });

    it('keeps the stamp through a save and a load', () => {
        const { state, saved } = device();
        state.reset();
        state.save();
        const stamp = saved().journeyStartedAt;
        expect(typeof stamp).toBe('string');

        state.load();
        state.save();

        expect(saved().journeyStartedAt).toBe(stamp);
    });
});

describe('an Odyssey clear saved without a star', () => {
    // Owner decision 2026-11-18 (audit A18-STARS-0): older builds saved stars: 0 when an orb's
    // one-star tier asked for more than clearing it. The map counts that as a clear, so the
    // cloud must too: dropping it on a merge erased the clear here and uploaded the erasure.
    const STARLESS = {
        stars: 0, bestScore: 450, attempts: 2, themeId: 'cinder-drift', themeIds: ['cinder-drift'],
    };
    const clearedFirstOrb = () => odysseyDoc({
        completedLevels: { 1: STARLESS }, unlockedLevels: [1, 2], currentLevel: 2,
    });
    /** Another device's copy, written after anything on this one. */
    function putInCloud(doc) {
        steam.cloud.set(ODYSSEY, JSON.stringify(doc));
        steam.cloud.set('cloud_manifest.json', JSON.stringify({
            files: { [ODYSSEY]: { hash: 'other-device', updatedAt: Date.parse('2030-01-01T00:00:00.000Z') } },
        }));
    }

    it('stays cleared through a sync with a cloud copy that lacks it, and is uploaded', async () => {
        const values = new Map([['serenityBlocks_odysseyProgress', JSON.stringify(clearedFirstOrb())]]);
        const { state, sync, saved } = device({ values });
        state.load();
        expect(state.isLevelCompleted(1)).toBe(true);
        putInCloud(odysseyDoc({ onboarding: { arrivalSeen: true } }));

        await sync.syncFromCloud();

        expect(state.isLevelCompleted(1)).toBe(true);
        expect(state.getTotalStars()).toBe(0);
        expect(saved().completedLevels[1]).toMatchObject({ stars: 0, bestScore: 450 });
        expect(cloudDoc().completedLevels[1]).toMatchObject({ stars: 0, bestScore: 450 });
        expect(cloudDoc().statistics.totalStars).toBe(0);
    });

    it('arrives from the cloud on a device that has not cleared that orb', async () => {
        const { state, sync, saved } = device();
        state.save();
        putInCloud(clearedFirstOrb());

        await sync.syncFromCloud();

        expect(state.isLevelCompleted(1)).toBe(true);
        expect(state.isLevelUnlocked(2)).toBe(true);
        expect(state.getLevelStars(1)).toBe(0);
        expect(saved().completedLevels[1]).toMatchObject({ stars: 0, bestScore: 450 });
    });

    it('combines aliases across devices once while keeping the archived reef separate', () => {
        const { sync } = device();
        const merged = sync._mergeOdyssey(
            odysseyDoc({ completedLevels: { 1: STARLESS, '01': { stars: 3 } } }),
            odysseyDoc({ completedLevels: { '01': { stars: 2 } }, retiredCompletions: { 'v3:10': STARLESS } }),
        );
        expect(Object.keys(merged.completedLevels)).toEqual(['1']);
        expect(merged.completedLevels[1]).toMatchObject({ stars: 2, bestScore: 450 });
        expect(merged.statistics.totalStars).toBe(2);
        expect(merged.retiredCompletions['v3:10']).toMatchObject(STARLESS);
    });

    it.each([false, true])('merges with a two-star clear of the same orb into two stars (reverse=%s)', (reverse) => {
        const { sync } = device();
        const sides = [
            odysseyDoc({ completedLevels: { 1: { stars: 0, bestScore: 900, attempts: 5 } } }),
            odysseyDoc({ completedLevels: { 1: { stars: 2, bestScore: 400, attempts: 1 } } }),
        ];
        if (reverse) sides.reverse();

        const merged = sync._mergeOdyssey(...sides);

        expect(merged.completedLevels[1]).toMatchObject({ stars: 2, bestScore: 900, attempts: 5 });
        expect(merged.statistics.totalStars).toBe(2);
    });
});

describe('the score merge across two devices', () => {
    it('downloads a matching run in another mode and keeps the local replay link', async () => {
        const run = { score: 1000, lines: 10, level: 2, timestamp: 1000 };
        const manager = scoreManager([{ ...run, mode: 'single', demoId: 7 }]);
        steam.cloud.set(HIGHSCORES, JSON.stringify({
            version: 1, highScores: [{ ...run, mode: 'infinity', demoId: 8 }],
        }));
        const { sync } = device({ highScoreManager: manager });
        await upload(sync, HIGHSCORES);
        expect(countByMode(manager.rows())).toEqual({ single: 1, infinity: 1 });
        expect(manager.rows().find((row) => row.mode === 'single').demoId).toBe(7);
        expect(manager.rows().find((row) => row.mode === 'infinity').demoId).toBeUndefined();
        expect(countByMode(cloudDoc(HIGHSCORES).highScores)).toEqual({ single: 1, infinity: 1 });
    });

    it('recognizes a legacy run as Single Player while keeping a matching Infinity run', () => {
        const { sync } = device();
        const run = { score: 1000, lines: 10, level: 2, timestamp: 1000 };
        expect(sync._mergeHighScores([run], [
            { ...run, mode: 'single' }, { ...run, mode: 'infinity' },
        ])).toEqual([run, { ...run, mode: 'infinity' }]);
    });

    function devices() {
        const manager = scoreManager(twoModes());
        steam.cloud.set(HIGHSCORES, JSON.stringify({ version: 1, highScores: [OTHER_DEVICES_SCORE] }));
        const { sync } = device({ highScoreManager: manager });
        return { manager, sync };
    }

    it('keeps every mode\'s scores', async () => {
        const { manager, sync } = devices();

        await upload(sync, HIGHSCORES);

        expect(countByMode(manager.rows())).toEqual({ single: 100, infinity: 61 });
    });

    it('keeps the replay links on this device\'s scores', async () => {
        const { manager, sync } = devices();

        await upload(sync, HIGHSCORES);

        expect(manager.rows().filter((row) => row.demoId).length).toBe(160);
    });

    it('takes the other device\'s score in, without a replay it does not have', async () => {
        const { manager, sync } = devices();

        await upload(sync, HIGHSCORES);

        const arrived = manager.rows().find((row) => row.score === OTHER_DEVICES_SCORE.score);
        expect(arrived).toBeTruthy();
        expect(arrived.demoId).toBeUndefined();
    });

    it('does not trim the cloud copy', async () => {
        const { sync } = devices();

        await upload(sync, HIGHSCORES);

        expect(countByMode(cloudDoc(HIGHSCORES).highScores)).toEqual({ single: 100, infinity: 61 });
    });

    it('keeps each mode\'s best hundred, not the best hundred overall', () => {
        const { sync } = device();

        const merged = sync._mergeHighScores(twoModes(), [OTHER_DEVICES_SCORE]);

        expect(countByMode(merged)).toEqual({ single: 100, infinity: 61 });
    });

    it('trims a mode past its hundred, lowest first', () => {
        const { sync } = device();
        const extra = { score: 1, lines: 1, level: 1, timestamp: 1, mode: 'single' };

        const merged = sync._mergeHighScores(twoModes(), [extra]);

        expect(countByMode(merged)).toEqual({ single: 100, infinity: 60 });
        expect(merged.some((row) => row.score === 1)).toBe(false);
    });
});
