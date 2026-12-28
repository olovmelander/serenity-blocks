import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { stillfallProgress } from '../../src/core/stillfall/stillfall-progress.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { STEAM_STORAGE_KEYS } from '../../src/core/steam/steam-config.js';
import { createEmptyStatistics, mergeStatisticsSnapshots } from '../../src/core/progression/score-statistics.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';

// One Steam Cloud shared by two devices. Writes made while offline go to SteamService's
// persisted queue unless the caller opts out, as the real service does.
const steam = vi.hoisted(() => ({
    cloud: new Map(),
    online: true,
    offlineQueue: [],
    getCapabilities: vi.fn(() => ({ cloud: true })),
    isAvailable: vi.fn(() => true),
    waitForInit: vi.fn(async () => true),
    cloudRead: vi.fn(),
    cloudWrite: vi.fn(),
    on: vi.fn(),
}));
vi.mock('../../src/core/steam/steam-service.js', () => ({ default: steam }));

let clock;
let managers;
let subscriptions;

function createDevice({ settings = {} } = {}) {
    const storage = new Map();
    const local = {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: (key) => storage.delete(key),
    };
    const state = {
        scores: [],
        stats: createEmptyStatistics(),
        settings: {
            musicVolume: 0.7,
            dasDelay: 167,
            keyBindings: { moveLeft: 'ArrowLeft' },
            player2KeyBindings: {},
            serenityKeyBindings: {},
            serenityGamepadBindings: {},
            ...settings,
        },
    };
    const highScoreManager = {
        exportHighScores: async () => state.scores.map((entry) => ({ ...entry })),
        importHighScores: async (entries) => { state.scores = entries.map((entry) => ({ ...entry })); },
        exportStatistics: async () => structuredClone(state.stats),
        importStatistics: async (incoming, { merge = true } = {}) => {
            state.stats = mergeStatisticsSnapshots(merge ? state.stats : null, incoming);
        },
    };
    const settingsManager = {
        get: () => state.settings,
        update: (next) => { state.settings = { ...next }; },
        save: () => true,
        dirtyKeys: new Set(),
        flushPendingSave: () => false,
    };
    const use = () => vi.stubGlobal('localStorage', local);
    const boot = () => {
        use();
        const manager = new SteamCloudSyncManager({ highScoreManager, settingsManager, now: () => clock });
        managers.push(manager);
        return manager;
    };
    const device = {
        state,
        storage,
        manager: boot(),
        listen() {
            use();
            device.manager._registerEventHandlers();
        },
        /** A save from the Settings screen: the settings manager names the keys it changed. */
        edit(changes) {
            use();
            state.settings = { ...state.settings, ...changes };
            eventBus.emit(EVENTS.SETTINGS_CHANGED, { dirtyKeys: Object.keys(changes) });
        },
        /** The app quits and starts again on the same disk. */
        restart() {
            clearTimeout(device.manager.flushTimer);
            device.manager = boot();
        },
        async sync() {
            clock += 60_000;
            use();
            await device.manager.syncFromCloud();
        },
        async flush() {
            use();
            await device.manager.flushPendingUploads();
        },
    };
    return device;
}

const cloudDoc = (fileName) => JSON.parse(steam.cloud.get(fileName));

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('crypto', {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    clock = Date.parse('2026-10-01T12:00:00Z');
    managers = [];
    subscriptions = [];
    steam.cloud.clear();
    steam.offlineQueue = [];
    steam.online = true;
    steam.isAvailable.mockImplementation(() => steam.online);
    steam.cloudRead.mockReset().mockImplementation(async (fileName) => (steam.online
        ? { supported: true, success: true, data: steam.cloud.get(fileName) ?? null }
        : { supported: false, data: null }));
    steam.cloudWrite.mockReset().mockImplementation(async (fileName, data, options = {}) => {
        if (!steam.online) {
            const queued = options.queueIfOffline !== false;
            if (queued) steam.offlineQueue.push({ fileName, data });
            return { supported: false, success: false, queued };
        }
        steam.cloud.set(fileName, data);
        return { supported: true, success: true };
    });
    const on = eventBus.on.bind(eventBus);
    vi.spyOn(eventBus, 'on').mockImplementation((...args) => {
        const unsubscribe = on(...args);
        subscriptions.push(unsubscribe);
        return unsubscribe;
    });
});

afterEach(() => {
    subscriptions.forEach((unsubscribe) => unsubscribe());
    managers.forEach((manager) => clearTimeout(manager.flushTimer));
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Stillfall synchronization', () => {
    const key = 'serenity.stillfall.solved';
    const file = 'stillfall.json';
    const remote = { version: 1, solved: ['first-fall'] };
    beforeEach(() => {
        steam.cloud.set(file, JSON.stringify(remote));
        steam.cloud.set('cloud_manifest.json', JSON.stringify({
            schemaVersion: 1, files: { [file]: { hash: 'remote', updatedAt: clock } },
        }));
    });
    afterEach(() => stillfallProgress.restore([]));

    it('sends back the union, even without a queued event, and converges across devices', async () => {
        const a = createDevice();
        a.storage.set(key, '["retired"]');
        stillfallProgress.markSolved('second-wave');
        await a.sync();
        const all = ['first-fall', 'retired', 'second-wave'];
        expect(stillfallProgress.solvedIds().sort()).toEqual(all);
        expect(JSON.parse(a.storage.get(key)).sort()).toEqual(all);
        expect(cloudDoc(file).solved.sort()).toEqual(all);

        stillfallProgress.restore([]);
        const b = createDevice();
        b.storage.set(key, JSON.stringify([...all].reverse()));
        await b.sync();
        expect(stillfallProgress.solvedIds().sort()).toEqual(all);
        await b.sync();
        expect(steam.cloudWrite.mock.calls.filter(([name]) => name === file)).toHaveLength(1);
    });

    it('protects unreadable local data and retries against the latest solves', async () => {
        const a = createDevice();
        a.storage.set(key, 'broken');
        await a.manager.queueUpload(file, { flush: true });
        expect(a.storage.get(key)).toBe('broken');
        expect(cloudDoc(file)).toEqual(remote);
        expect(a.manager.pendingUploads.has(file)).toBe(true);
        a.storage.set(key, '["retired"]');
        await a.flush();
        expect(cloudDoc(file).solved.sort()).toEqual(['first-fall', 'retired']);
    });

    it.each([
        { schemaVersion: 2, ...remote },
        { version: 1, solved: [null] },
    ])('leaves incompatible cloud progress untouched (%j)', async (saved) => {
        const a = createDevice();
        steam.cloud.set(file, JSON.stringify(saved));
        a.storage.set(key, '["retired"]');
        await a.manager.queueUpload(file, { flush: true });
        expect(cloudDoc(file)).toEqual(saved);
        expect(a.storage.get(key)).toBe('["retired"]');
        expect(a.manager.pendingUploads.has(file)).toBe(true);
    });
});

describe.each([
    ['settings.json', { settings: { reduceFlashing: true } }, { musicVolume: 0.3 }],
    ['keybinds.json', { keyBindings: { moveLeft: 'j' } }, { player2KeyBindings: { moveLeft: 'f' } }],
])('first reconciliation of %s', (file, remote, edit) => {
    const install = (data, indexed = true) => {
        steam.cloud.set(file, data);
        const files = indexed ? { [file]: { hash: 'remote', updatedAt: clock } } : {};
        steam.cloud.set('cloud_manifest.json', JSON.stringify({ schemaVersion: 1, files }));
    };
    const merged = file === 'settings.json'
        ? { settings: { reduceFlashing: true, musicVolume: 0.3 } } : { ...remote, ...edit };

    const incompatible = [
        JSON.stringify({ ...remote, version: 2 }),
        JSON.stringify({ ...remote, schemaVersion: 2 }),
        '{"broken":',
        '[]',
        file === 'settings.json' ? '{"settings":[]}' : '{"keyBindings":42}',
    ];
    const cases = incompatible.flatMap((raw) => [['before', raw], ['after', raw]]);
    it.each(cases)('protects against an edit %s sync of %s', async (when, raw) => {
        const a = createDevice();
        a.listen();
        install(raw);
        if (when === 'before') a.edit(edit);
        await a.sync();
        if (when === 'after') a.edit(edit);
        await a.flush();
        expect(steam.cloud.get(file)).toBe(raw);
        expect([...a.storage.values()]).toContain(raw);
        expect(a.manager.pendingUploads.has(file)).toBe(true);
        expect(a.manager.reconciledFiles.has(file)).toBe(false);
        install(JSON.stringify(remote));
        await a.sync();
        expect(cloudDoc(file)).toMatchObject(merged);
        expect(a.manager.pendingUploads.has(file)).toBe(false);
    });

    it('does not publish an edit while the first read is pending', async () => {
        const a = createDevice();
        a.listen();
        const raw = JSON.stringify(remote);
        install(raw);
        const read = steam.cloudRead.getMockImplementation();
        const waiting = Promise.withResolvers();
        const release = Promise.withResolvers();
        steam.cloudRead.mockImplementation(async (name) => {
            if (name === file) {
                waiting.resolve();
                await release.promise;
            }
            return read(name);
        });
        const sync = a.sync();
        await waiting.promise;
        a.edit(edit);
        await a.flush();
        const during = steam.cloud.get(file);
        release.resolve();
        await sync;
        expect(during).toBe(raw);
        expect(cloudDoc(file)).toMatchObject(merged);
    });

    it('waits for a successful read and preserves queued edits across restart', async () => {
        const a = createDevice();
        a.listen();
        const raw = JSON.stringify(remote);
        install(raw);
        const read = steam.cloudRead.getMockImplementation();
        steam.cloudRead.mockImplementation((name) => (name === file ? { supported: true, success: false } : read(name)));
        await a.sync();
        a.edit(edit);
        await a.flush();
        expect(steam.cloud.get(file)).toBe(raw);
        expect(a.manager.pendingUploads.has(file)).toBe(true);
        steam.cloudRead.mockImplementation(read);
        a.restart();
        await a.sync();
        expect(cloudDoc(file)).toMatchObject(merged);
    });

    it('checks a file missing from the index before replacing it', async () => {
        const a = createDevice();
        a.listen();
        install(JSON.stringify(remote), false);
        a.edit(edit);
        await a.sync();
        expect(cloudDoc(file)).toMatchObject(merged);
    });

    it('merges a change from another device between two refreshes', async () => {
        const a = createDevice();
        a.listen();
        await a.sync();
        a.edit(edit);
        install(JSON.stringify({ version: 1, ...remote }));
        await a.flush();
        expect(cloudDoc(file)).toMatchObject(merged);
        expect(a.manager.pendingUploads.has(file)).toBe(false);
    });

    it('keeps unsent edits while another device runs a newer version', async () => {
        const a = createDevice();
        a.listen();
        await a.sync();
        const raw = JSON.stringify({ version: 3, ...remote });
        install(raw);
        a.edit(edit);
        await a.flush();
        expect(steam.cloud.get(file)).toBe(raw);
        expect(a.manager.pendingUploads.has(file)).toBe(true);
        install(JSON.stringify({ ...remote, version: 1 }));
        await a.flush();
        expect(cloudDoc(file)).toMatchObject(merged);
        expect(a.manager.pendingUploads.has(file)).toBe(false);
    });

    it('holds a cached retry through a failed comparison and keeps newer edits', async () => {
        const a = createDevice();
        a.listen();
        await a.sync();
        a.edit(edit);
        const write = steam.cloudWrite.getMockImplementation();
        steam.cloudWrite.mockImplementation((name, ...args) => (name === file
            ? { supported: true, success: false } : write(name, ...args)));
        await a.flush();
        expect(a.manager.pendingUploads.get(file).payload).toBeTruthy();
        steam.cloudWrite.mockImplementation(write);
        const raw = JSON.stringify({ version: 1, ...remote });
        install(raw);
        const read = steam.cloudRead.getMockImplementation();
        steam.cloudRead.mockImplementation((name) => (name === file ? { supported: false } : read(name)));
        await a.flush();
        expect(steam.cloud.get(file)).toBe(raw);
        steam.cloudRead.mockImplementation(read);
        await a.flush();
        expect(cloudDoc(file)).toMatchObject(merged);
    });

    it('leaves a future copy alone after an earlier successful sync', async () => {
        const a = createDevice();
        a.listen();
        await a.sync();
        const raw = JSON.stringify({ version: 2, ...remote });
        install(raw);
        await a.sync();
        a.edit(edit);
        await a.flush();
        expect(steam.cloud.get(file)).toBe(raw);
        expect(a.manager.pendingUploads.has(file)).toBe(true);
    });
});

describe('cross-device preference clocks', () => {
    it.each([true, false])('honors the last actual edit on a slower device (restart %s)', async (restart) => {
        const a = createDevice({ settings: { musicVolume: 0.4, reduceFlashing: false } });
        await a.sync();
        const start = clock;
        const b = createDevice();
        await b.sync();
        b.listen();
        clock = start - 1;
        const changed = {
            reduceFlashing: true, musicVolume: 0.2, keyBindings: { moveRight: 'l' },
        };
        b.edit(changed);
        await b.flush();
        expect(cloudDoc('settings.json').settings.reduceFlashing).toBe(true);
        const snapshot = ['settings.json', 'keybinds.json'].map((name) => steam.cloud.get(name));
        if (restart) a.restart();
        steam.cloudWrite.mockClear();
        await a.sync();
        expect(a.state.settings).toMatchObject(changed);
        expect(['settings.json', 'keybinds.json'].map((name) => steam.cloud.get(name))).toEqual(snapshot);
        expect(steam.cloudWrite.mock.calls.map(([name]) => name)).not.toContain('settings.json');
        expect(steam.cloudWrite.mock.calls.map(([name]) => name)).not.toContain('keybinds.json');
    });
});

describe('pending preference storage', () => {
    const key = STEAM_STORAGE_KEYS.CLOUD_PENDING;
    async function savedOffline() {
        const a = createDevice({ settings: { musicVolume: 0.4, dasDelay: 99 } });
        await a.sync();
        a.state.settings.musicVolume = 0.2;
        a.state.settings.keyBindings = { moveRight: 'l' };
        a.storage.set(key, JSON.stringify({
            version: 1,
            files: {
                'settings.json': { queuedAt: clock, edits: ['musicVolume'] },
                'keybinds.json': { queuedAt: clock, edits: ['keyBindings'] },
            },
        }));
        return a;
    }

    it('merges edits made during a disk outage with the recovered list before adopting preferences', async () => {
        const a = await savedOffline();
        const previous = a.storage.get(key);
        const read = a.storage.get.bind(a.storage);
        const blocked = vi.spyOn(a.storage, 'get').mockImplementation((name) => {
            if (name === key) throw new Error('disk busy');
            return read(name);
        });
        a.restart();
        a.listen();
        a.edit({ dasDelay: 121 });
        await a.sync();
        await a.flush();
        expect(read(key)).toBe(previous);
        expect(a.manager.cloudIssue).toMatch(/pending/i);
        expect(cloudDoc('settings.json').settings.musicVolume).toBe(0.4);
        expect(a.state.settings.musicVolume).toBe(0.2);

        blocked.mockRestore();
        await a.sync();
        expect(a.manager.cloudIssue).toBeNull();
        expect(cloudDoc('settings.json').settings).toMatchObject({ musicVolume: 0.2, dasDelay: 121 });
        expect(cloudDoc('keybinds.json').keyBindings.moveRight).toBe('l');
        expect(JSON.parse(a.storage.get(key)).files).toEqual({});
    });

    it.each([
        '{',
        '{"version":2,"files":{}}',
        '{"schemaVersion":2,"files":{}}',
        '{"version":1,"files":{"settings.json":{"edits":"musicVolume"}}}',
    ])('keeps unreadable edit metadata %s and syncs scores', async (raw) => {
        const a = await savedOffline();
        a.storage.set(key, raw);
        a.restart();
        a.state.scores.push({ score: 234, timestamp: clock });
        await a.manager.queueUpload('highscores.json');
        await a.sync();
        expect(a.storage.get(key)).toBe(raw);
        expect(a.state.settings.musicVolume).toBe(0.2);
        expect(cloudDoc('settings.json').settings.musicVolume).toBe(0.4);
        expect(cloudDoc('highscores.json').highScores[0].score).toBe(234);
        expect(a.manager.cloudIssue).toMatch(/pending/i);
    });
});

describe('preferences while Steam Cloud is switched off', () => {
    it('retains an unpublished index when cloud storage is turned off just before quit', async () => {
        const a = createDevice();
        await a.sync();
        const entry = { hash: 'unpublished', updatedAt: clock };
        a.manager.manifestUploads.set('settings.json', entry);
        steam.cloudRead.mockClear();
        steam.cloudWrite.mockClear();
        steam.getCapabilities.mockReturnValue({ cloud: false });
        try {
            await a.flush();
            expect(steam.cloudRead).not.toHaveBeenCalled();
            expect(steam.cloudWrite).not.toHaveBeenCalled();
            expect(a.manager.manifestUploads.get('settings.json')).toEqual(entry);
        } finally {
            steam.getCapabilities.mockReturnValue({ cloud: true });
        }
    });

    it('keeps choices on disk across restart without sending them until re-enabled', async () => {
        const a = createDevice({ settings: { musicVolume: 0.4, dasDelay: 99 } });
        await a.sync();
        a.listen();
        steam.cloudRead.mockClear();
        steam.cloudWrite.mockClear();
        steam.getCapabilities.mockReturnValue({ cloud: false });
        try {
            a.edit({ musicVolume: 0.2, keyBindings: { moveRight: 'l' } });
            expect(a.manager.flushTimer).toBeNull();
            await a.flush();
            await a.sync();
            expect(steam.cloudRead).not.toHaveBeenCalled();
            expect(steam.cloudWrite).not.toHaveBeenCalled();
            expect(a.manager.flushTimer).toBeNull();
            a.restart();
        } finally {
            steam.getCapabilities.mockReturnValue({ cloud: true });
        }

        const edits = { musicVolume: 0.2, dasDelay: 99, keyBindings: { moveRight: 'l' } };
        await a.sync();
        expect(a.state.settings).toMatchObject(edits);
        expect(a.manager.pendingUploads.size).toBe(0);
        expect(cloudDoc('settings.json').settings.musicVolume).toBe(0.2);
        expect(cloudDoc('keybinds.json').keyBindings.moveRight).toBe('l');
        const b = createDevice();
        await b.sync();
        expect(b.state.settings).toMatchObject(edits);
    });
});

describe('Steam Cloud before the session has read the cloud', () => {
    it('a new device that changes one setting before its first read keeps that change and adopts the rest', async () => {
        const a = createDevice({ settings: { musicVolume: 0.2, dasDelay: 99, keyBindings: { moveLeft: 'a' } } });
        await a.sync();
        const b = createDevice();
        b.listen();
        const writesBefore = steam.cloudWrite.mock.calls.length;

        b.edit({ musicVolume: 0.9 });
        await vi.advanceTimersByTimeAsync(2000);
        await b.flush();
        // Neither the settings document nor B's manifest goes up before B has read the cloud.
        expect(steam.cloudWrite.mock.calls.slice(writesBefore)).toEqual([]);

        await b.sync();
        expect(b.state.settings).toMatchObject({ musicVolume: 0.9, dasDelay: 99 });
        expect(b.state.settings.keyBindings.moveLeft).toBe('a');
        expect(cloudDoc('settings.json').settings).toMatchObject({ musicVolume: 0.9, dasDelay: 99 });

        await a.sync();
        expect(a.state.settings).toMatchObject({ musicVolume: 0.9, dasDelay: 99 });
        expect(a.state.settings.keyBindings.moveLeft).toBe('a');
    });

    it('a change made while Steam is offline never enters SteamService\'s blind replay queue', async () => {
        const a = createDevice({ settings: { dasDelay: 99, keyBindings: { moveLeft: 'a' } } });
        await a.sync();
        steam.online = false;
        const b = createDevice();
        b.listen();
        b.edit({ musicVolume: 0.9 });
        await vi.advanceTimersByTimeAsync(2000);
        await b.flush();
        expect(steam.offlineQueue).toEqual([]);

        steam.online = true;
        await b.sync();
        await a.sync();
        expect(a.state.settings).toMatchObject({ dasDelay: 99, musicVolume: 0.9 });
        expect(a.state.settings.keyBindings.moveLeft).toBe('a');
    });

    it('a save that names no cloud keys leaves the cloud copy as it is', async () => {
        const a = createDevice({ settings: { dasDelay: 99 } });
        await a.sync();
        const b = createDevice();
        b.listen();
        b.manager.queueUpload('settings.json');
        const writesBefore = steam.cloudWrite.mock.calls.filter(([file]) => file === 'settings.json').length;
        await b.sync();
        expect(b.state.settings.dasDelay).toBe(99);
        expect(steam.cloudWrite.mock.calls.filter(([file]) => file === 'settings.json')).toHaveLength(writesBefore);
        expect(b.manager.pendingUploads.has('settings.json')).toBe(false);
    });

    it('edits and scores made offline reach the cloud after a restart', async () => {
        const a = createDevice({ settings: { dasDelay: 99 } });
        await a.sync();
        const b = createDevice();
        await b.sync();
        steam.online = false;
        b.listen();
        b.edit({ musicVolume: 0.4 });
        b.state.scores.push({ score: 99999, lines: 40, level: 9, timestamp: clock });
        eventBus.emit(EVENTS.HIGH_SCORE_SAVED, {});
        await vi.advanceTimersByTimeAsync(2000);
        await b.flush();
        expect(steam.offlineQueue).toEqual([]);

        b.restart();
        expect([...b.manager.pendingUploads.keys()].sort()).toEqual(['highscores.json', 'settings.json', 'stats.json']);
        steam.online = true;
        await b.sync();
        expect(cloudDoc('highscores.json').highScores.map((entry) => entry.score)).toContain(99999);
        expect(cloudDoc('settings.json').settings).toMatchObject({ musicVolume: 0.4, dasDelay: 99 });
        expect(JSON.parse(b.storage.get(STEAM_STORAGE_KEYS.CLOUD_PENDING)).files).toEqual({});
    });

    it.each(['settings.json', 'keybinds.json'])('keeps %s discoverable after a failed first read', async (file) => {
        const a = createDevice({ settings: { reduceFlashing: true, keyBindings: { moveLeft: 'j' } } });
        await a.sync();
        const remote = cloudDoc('cloud_manifest.json').files[file];
        const b = createDevice();
        const read = steam.cloudRead.getMockImplementation();
        let unavailable = true;
        steam.cloudRead.mockImplementation((name) => (name === file && unavailable
            ? { supported: true, success: false } : read(name)));
        await b.sync();
        b.state.scores.push({ score: 234, timestamp: clock });
        await b.manager.queueUpload('highscores.json', { flush: true });
        expect(cloudDoc('cloud_manifest.json').files[file]).toEqual(remote);
        unavailable = false;
        await b.sync();
        expect(b.state.settings).toMatchObject({ reduceFlashing: true, keyBindings: { moveLeft: 'j' } });
        expect(cloudDoc('highscores.json').highScores.map((item) => item.score)).toContain(234);
    });

    it('publishes a new score without rolling back another device’s newer settings entry', async () => {
        const a = createDevice();
        await a.sync();
        const b = createDevice();
        await b.sync();
        clock += 1000;
        a.listen();
        a.edit({ reduceFlashing: true });
        await a.flush();
        const newer = cloudDoc('cloud_manifest.json').files['settings.json'];
        b.state.scores = [{ score: 500, timestamp: clock }];
        await b.flush();
        await b.manager.queueUpload('highscores.json', { flush: true });
        expect(cloudDoc('cloud_manifest.json').files['settings.json']).toEqual(newer);
        await b.sync();
        expect(b.state.settings.reduceFlashing).toBe(true);
    });

    it('uses the newest local values when editing during a remote comparison', async () => {
        const a = createDevice();
        await a.sync();
        a.listen();
        const read = steam.cloudRead.getMockImplementation();
        const blocked = Promise.withResolvers();
        const release = Promise.withResolvers();
        steam.cloud.set('settings.json', JSON.stringify({ version: 1, settings: { reduceFlashing: true } }));
        steam.cloudRead.mockImplementation(async (file) => {
            if (file === 'settings.json') {
                blocked.resolve();
                await release.promise;
            }
            return read(file);
        });
        a.edit({ musicVolume: 0.21 });
        const flushing = a.flush();
        await blocked.promise;
        a.edit({ musicVolume: 0.34, dasDelay: 99 });
        release.resolve();
        await flushing;
        const chosen = { reduceFlashing: true, musicVolume: 0.34, dasDelay: 99 };
        expect(a.state.settings).toMatchObject(chosen);
        expect(cloudDoc('settings.json').settings).toMatchObject(chosen);
        expect(a.manager.pendingUploads.size).toBe(0);
    });

    it('publishes in order when a newer save finishes during the index write', async () => {
        const a = createDevice();
        await a.sync();
        const write = steam.cloudWrite.getMockImplementation();
        const delayed = Promise.withResolvers();
        const blocked = Promise.withResolvers();
        let held = false;
        steam.cloudWrite.mockImplementation(async (name, ...args) => {
            if (name === 'cloud_manifest.json' && !held) {
                held = true;
                blocked.resolve();
                await delayed.promise;
            }
            return write(name, ...args);
        });
        // Hold one index write and deliver a second acknowledgment before
        // the first completes. An earlier batch cannot retire the new entry.
        const first = { updatedAt: clock + 1, hash: 'first' };
        const second = { updatedAt: clock + 2, hash: 'second' };
        a.manager.manifestUploads.set('settings.json', first);
        const publishing = a.manager._uploadManifest();
        await blocked.promise;
        a.manager.manifestUploads.set('settings.json', second);
        const following = a.manager._uploadManifest();
        delayed.resolve();
        await Promise.all([publishing, following]);
        expect(cloudDoc('cloud_manifest.json').files['settings.json']).toEqual(second);
        expect(a.manager.manifestUploads.size).toBe(0);
    });

    it('retries an unconfirmed index without writing the data file twice', async () => {
        const a = createDevice();
        await a.sync();
        a.listen();
        const initial = cloudDoc('cloud_manifest.json').files['settings.json'];
        const write = steam.cloudWrite.getMockImplementation();
        let unavailable = true;
        steam.cloudWrite.mockImplementation((name, ...args) => (unavailable && name === 'cloud_manifest.json'
            ? { supported: true, success: false } : write(name, ...args)));
        clock += 1000;
        a.edit({ musicVolume: 0.3 });
        await a.flush();
        expect(cloudDoc('cloud_manifest.json').files['settings.json']).toEqual(initial);
        expect(a.manager.cloudIssue).toMatch(/index pending/);
        unavailable = false;
        steam.cloudWrite.mockClear();
        await a.flush();
        expect(steam.cloudWrite.mock.calls.map(([name]) => name)).toEqual(['cloud_manifest.json']);
        expect(cloudDoc('cloud_manifest.json').files['settings.json'].updatedAt).toBe(clock);
        expect(a.manager.cloudIssue).toBeNull();
    });

    it('a manifest uploaded later keeps the entries this device has not adopted yet', async () => {
        const a = createDevice();
        await a.sync();
        const b = createDevice();
        b.manager.cloudManifestSeen = JSON.parse(steam.cloud.get('cloud_manifest.json'));
        b.manager.manifest.files = {};
        b.manager.reconciledFiles.add('settings.json');
        await b.manager.queueUpload('settings.json', { flush: true });
        const files = Object.keys(cloudDoc('cloud_manifest.json').files);
        expect(files).toEqual(expect.arrayContaining(['settings.json', 'keybinds.json', 'highscores.json', 'stats.json']));
    });
});

describe('SteamService offline queue from an older build', () => {
    it('drops saved cloud writes, which would replay blind before the first cloud read', async () => {
        const values = new Map([[STEAM_STORAGE_KEYS.OFFLINE_QUEUE, JSON.stringify([
            { action: 'cloudWrite', data: { filename: 'settings.json', data: '{}' }, timestamp: Date.now() },
            { action: 'uploadScore', data: { leaderboardName: 'SinglePlayerHighScore_v1', score: 10 }, timestamp: Date.now() },
        ])]]);
        vi.stubGlobal('localStorage', {
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
        });
        vi.stubGlobal('window', {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const { SteamService } = await vi.importActual('../../src/core/steam/steam-service.js');
        const service = new SteamService();
        expect(service.offlineQueue).toEqual([]);
        expect(JSON.parse(values.get('steamLegacyPendingArchive'))[1].action).toBe('uploadScore');
    });
});
