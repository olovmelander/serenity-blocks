/** Unknown record formats are neither old milestone evidence nor damaged mirrors to replace. */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { ODYSSEY_SAVE_VERSION } from '../../src/core/odyssey/odyssey-progress-schema.js';

const steam = vi.hoisted(() => ({
    records: { owner: '123/456', flush: vi.fn() },
    cloud: new Map(),
    getCapabilities: () => ({ cloud: true }),
    isAvailable: () => true,
    cloudRead: vi.fn(),
    cloudWrite: vi.fn(),
    cloudList: vi.fn(),
}));
vi.mock('../../src/core/steam/steam-service.js', () => ({ default: steam }));

const journey = 'serenityBlocks_odysseyProgress';
const local = new Map();
const documents = [
    ['stats.json', { version: 1, stats: { totalGames: 12 } }],
    ['highscores.json', { version: 1, highScores: [{ score: 900, lines: 100 }] }],
    ['odyssey.json', { version: ODYSSEY_SAVE_VERSION, completedLevels: { 1: { stars: 1 } } }],
];
let sync;
let store;

beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('crypto', {});
    local.clear();
    local.set(journey, JSON.stringify({ version: ODYSSEY_SAVE_VERSION, completedLevels: {} }));
    vi.stubGlobal('localStorage', {
        getItem: (key) => local.get(key) ?? null,
        setItem: (key, value) => local.set(key, String(value)),
        removeItem: (key) => local.delete(key),
    });
    steam.cloud.clear();
    steam.cloudList.mockImplementation(async () => [...steam.cloud.keys()].map((name) => ({ name })));
    steam.cloudRead.mockImplementation(async (name) => ({
        supported: true, success: true, data: steam.cloud.get(name) ?? null,
    }));
    steam.cloudWrite.mockReset().mockImplementation(async (name, data) => {
        steam.cloud.set(name, data);
        return { supported: true, success: true };
    });
    store = {
        getStatistics: async () => ({}),
        exportStatistics: vi.fn(async () => ({ totalGames: 1 })),
        exportHighScores: async () => [{ score: 37 }],
        importStatistics: vi.fn(),
        importHighScores: vi.fn(),
    };
    sync = new SteamCloudSyncManager({ highScoreManager: store });
    sync.recovered = true;
    sync.recoveryReadDone = true;
});

afterEach(() => {
    sync.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe.each(documents)('preserving incompatible %s', (file, document) => {
    it.each([
        ['version', 99], ['version', 'unknown'], ['schemaVersion', 99], ['schemaVersion', 'unknown'],
        ['recordSchema', 99], ['recordSchema', 'unknown'],
    ])('leaves %s=%s alone even after restoring an older snapshot', async (key, value) => {
        const raw = JSON.stringify({ ...document, [key]: value, future: 'only copy' });
        steam.cloud.set(file, raw);
        sync.generations.restoredFiles.add(file);
        const before = local.get(journey);
        await sync._downloadAndApply(file, {});
        await sync.queueUpload(file, { flush: true });
        expect(store.importStatistics).not.toHaveBeenCalled();
        expect(store.importHighScores).not.toHaveBeenCalled();
        expect(local.get(journey)).toBe(before);
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        expect(steam.cloud.get(file)).toBe(raw);
        expect(sync.pendingUploads.has(file)).toBe(true);
        expect([...local.values()]).toContain(raw);
    });

    it.each([{}, { recordSchema: 1, schemaVersion: 1 }])('still saves known metadata %j', async (fields) => {
        steam.cloud.set(file, JSON.stringify({ ...document, ...fields }));
        await sync.queueUpload(file, { flush: true });
        expect(sync.pendingUploads.has(file)).toBe(false);
        expect(steam.cloudWrite.mock.calls.map(([name]) => name)).toContain(file);
        expect([...steam.cloud.keys()].filter((name) => name.startsWith('records_v1_'))).toHaveLength(2);
    });

    it('stops before rotating any slot when the record schema is newer', async () => {
        const slot = `records_v1_${sync.deviceId}_${file.split('.')[0]}_0.json`;
        const payload = JSON.stringify({ ...document, recordSchema: 2 });
        const digest = await sync._computeHash(payload);
        const raw = JSON.stringify({
            version: 1, generation: 9, digest, payload,
        });
        steam.cloud.set(slot, raw);
        expect(await sync.generations.restore()).toBe(false);
        await expect(sync.generations.write(file, JSON.stringify(document))).rejects.toThrow('newer');
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        expect(steam.cloud.get(slot)).toBe(raw);
    });
});

it('does not publish an incompatible nested statistics document', async () => {
    const file = 'stats.json';
    const raw = JSON.stringify({ version: 1, stats: { totalGames: 12, recordSchema: 2 } });
    steam.cloud.set(file, raw);
    sync.generations.restoredFiles.add(file);
    await sync.queueUpload(file, { flush: true });
    expect(store.importStatistics).not.toHaveBeenCalled();
    expect(steam.cloudWrite).not.toHaveBeenCalled();
    expect(sync.pendingUploads.has(file)).toBe(true);
});

it('keeps a newer local book out of recovery slots without losing the pending save', async () => {
    store.exportStatistics.mockResolvedValue({
        totalGames: 9,
        recordBook: { version: 99, runs: {} },
    });
    await sync.queueUpload('stats.json', { flush: true });
    expect(steam.cloudWrite).not.toHaveBeenCalled();
    expect(sync.pendingUploads.has('stats.json')).toBe(true);
});

it('falls back to the older valid journey when a current-format reset date is damaged', async () => {
    const journeyData = documents[2][1];
    await sync.generations.write('odyssey.json', JSON.stringify(journeyData));
    const slot = `records_v1_${sync.deviceId}_odyssey_0.json`;
    const payload = JSON.stringify({ ...journeyData, journeyStartedAt: 'invalid' });
    const digest = await sync._computeHash(payload);
    steam.cloud.set(slot, JSON.stringify({
        version: 1, generation: 2, digest, payload,
    }));
    expect(await sync.generations.restore()).toBe(true);
    expect(JSON.parse(local.get(journey)).completedLevels['1'].stars).toBe(1);
});
