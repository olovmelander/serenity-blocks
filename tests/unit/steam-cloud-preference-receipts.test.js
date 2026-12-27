import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SettingsManager } from '../../src/ui/settings.js';
import { validPreferenceReceipts, withPreferenceReceipt } from '../../src/core/cloud-preferences.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { STEAM_STORAGE_KEYS } from '../../src/core/steam/steam-config.js';

const steam = vi.hoisted(() => ({
    getCapabilities: () => ({ cloud: true }),
    isAvailable: () => true,
    cloudRead: vi.fn(),
    cloudWrite: vi.fn(),
    on: () => () => {},
}));
vi.mock('../../src/core/steam/steam-service.js', () => ({ default: steam }));

const SETTINGS = 'settings.json';
const BINDINGS = 'keybinds.json';
const INDEX = 'cloud_manifest.json';
const local = { musicVolume: 0.2, keyBindings: { moveRight: 'l' } };
const newer = { musicVolume: 0.8, keyBindings: { moveRight: 'u' } };
const remote = new Map();
const devices = new Set();

function open(disk, write = (key, value) => disk.set(key, value)) {
    vi.stubGlobal('localStorage', {
        getItem: (key) => disk.get(key) ?? null,
        setItem: vi.fn(write),
    });
    const settings = new SettingsManager();
    settings.load();
    const cloud = new SteamCloudSyncManager({ settingsManager: settings });
    cloud.initialize();
    const device = {
        settings,
        cloud,
        async sync() {
            await cloud._syncFile(SETTINGS, { files: {} });
            await cloud._syncFile(BINDINGS, { files: {} });
        },
        save(update) {
            settings.update(update);
            expect(settings.save()).toBe(true);
        },
        close() {
            devices.delete(device);
            cloud.dispose();
            settings.dispose();
        },
    };
    devices.add(device);
    return device;
}

function publish(file, json) {
    remote.set(file, json);
    return { success: true, supported: true };
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    remote.clear();
    remote.set(SETTINGS, JSON.stringify({ settings: { musicVolume: 0.4 } }));
    remote.set(BINDINGS, JSON.stringify({ keyBindings: { moveRight: 'ArrowRight' } }));
    steam.cloudRead.mockReset().mockImplementation(async (file) => ({
        supported: true, success: true, data: remote.get(file) ?? null,
    }));
    steam.cloudWrite.mockReset().mockImplementation(publish);
});

afterEach(() => {
    devices.forEach((device) => device.close());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('old uploads without profile revisions', () => {
    function legacyDisk() {
        const disk = new Map();
        const old = open(disk);
        old.settings.update(local);
        old.settings.save({ emitEvent: false });
        old.close();
        disk.set(STEAM_STORAGE_KEYS.CLOUD_PENDING, JSON.stringify({
            version: 1,
            files: {
                [SETTINGS]: { queuedAt: 123, edits: ['musicVolume'] },
                [BINDINGS]: { queuedAt: 123, edits: ['keyBindings'] },
            },
        }));
        return disk;
    }

    it('keeps an unreadable or read-only upgrade pending until storage recovers', async () => {
        const disk = legacyDisk();
        const key = STEAM_STORAGE_KEYS.CLOUD_PENDING;
        const before = disk.get(key);
        const device = open(disk, (name, value) => {
            if (name === key) throw new Error('read only');
            disk.set(name, value);
        });
        await device.sync();
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        expect(disk.get(key)).toBe(before);
        expect(device.cloud.cloudIssue).toMatch(/pending/);
        localStorage.setItem.mockImplementation((name, value) => disk.set(name, value));
        await device.sync();
        expect(JSON.parse(remote.get(SETTINGS)).settings.musicVolume).toBe(0.2);
        expect(JSON.parse(remote.get(BINDINGS)).keyBindings.moveRight).toBe('l');
        expect(JSON.parse(disk.get(key)).files).toEqual({});
        expect(device.cloud.cloudIssue).toBeNull();
    });

    it.each(['locked', 'lost response', 'offline', 'new edit'])('upgrades old upload lists when %s', async (mode) => {
        const disk = legacyDisk();
        const first = open(disk);
        if (mode === 'locked') {
            localStorage.setItem.mockImplementation(() => { throw new Error('device full'); });
        } else {
            steam.cloudWrite.mockImplementation((file, json) => {
                if (mode !== 'offline') publish(file, json);
                return { supported: true, success: false };
            });
        }
        await first.sync();
        await first.cloud.flushPendingUploads();
        first.close();
        if (mode !== 'offline') {
            expect(JSON.parse(remote.get(SETTINGS)).settings.musicVolume).toBe(0.2);
            expect(JSON.parse(remote.get(BINDINGS)).keyBindings.moveRight).toBe('l');
        }
        steam.cloudWrite.mockImplementation(publish);
        const second = open(new Map());
        await second.sync();
        second.save(newer);
        await second.cloud.flushPendingUploads();
        second.close();

        const back = open(disk);
        back.save({ dasDelay: 177, keyBindings: { moveLeft: 'j' } });
        if (mode === 'new edit') {
            back.save({ musicVolume: 0.3, keyBindings: { moveRight: 'z' } });
            back.save(local);
        }
        await back.sync();
        await back.cloud.flushPendingUploads();
        const choice = mode === 'new edit' || mode === 'offline' ? local : newer;
        const expected = { ...choice, dasDelay: 177, keyBindings: { ...choice.keyBindings, moveLeft: 'j' } };
        expect(back.settings.get()).toMatchObject(expected);
        expect(back.settings.takeStartupEdits()).toEqual([]);
        expect(JSON.parse(remote.get(SETTINGS)).settings).toMatchObject({
            musicVolume: choice.musicVolume, dasDelay: 177,
        });
        expect(JSON.parse(remote.get(BINDINGS)).keyBindings).toMatchObject(expected.keyBindings);
    });
});

describe('lost local confirmation after a preference upload', () => {
    it.each(['refresh', 'retry'])('indexes a delivered write confirmed by a %s without resending it', async (path) => {
        const device = open(new Map());
        await device.sync();
        const previous = { files: { [SETTINGS]: { hash: 'old', updatedAt: 12 } } };
        device.cloud.cloudManifestSeen = previous;
        remote.set(INDEX, JSON.stringify(previous));
        device.save(local);
        steam.cloudWrite.mockImplementation((file, json) => {
            publish(file, json);
            return { supported: true, success: false };
        });
        await device.cloud._flushPendingUploads();
        expect(JSON.parse(remote.get(INDEX))).toEqual(previous);
        steam.cloudWrite.mockClear().mockImplementation(publish);
        if (path === 'refresh') {
            device.cloud.reconciledFiles.clear();
            await device.sync();
        }
        await device.cloud.flushPendingUploads();
        const { files } = JSON.parse(remote.get(INDEX));
        await Promise.all([SETTINGS, BINDINGS].map(async (file) => {
            const json = remote.get(file);
            const entry = { hash: await device.cloud._computeHash(json), updatedAt: JSON.parse(json).updatedAt };
            expect(files[file]).toMatchObject(entry);
            expect(device.cloud.manifest.files[file]).toMatchObject(entry);
        }));
        expect(steam.cloudWrite.mock.calls.map(([file]) => file)).toEqual([INDEX]);
        expect(device.cloud.pendingUploads.size).toBe(0);
    });

    it('rechecks a deferred index against a second device and retains a still-current binding', async () => {
        const device = open(new Map());
        await device.sync();
        device.cloud.cloudManifestSeen = { files: {} };
        device.save(local);
        steam.cloudWrite.mockImplementation((file, json) => (
            file === INDEX ? { supported: true, success: false } : publish(file, json)
        ));
        await device.cloud.flushPendingUploads();
        expect(device.cloud.cloudIssue).toMatch(/index pending/);
        expect(device.cloud.manifestUploads.size).toBe(2);

        const changed = JSON.stringify({ settings: { musicVolume: 0.8 }, updatedAt: 12 });
        const second = { hash: await device.cloud._computeHash(changed), updatedAt: 12 };
        remote.set(SETTINGS, changed);
        remote.set(INDEX, JSON.stringify({ files: { [SETTINGS]: second } }));
        steam.cloudWrite.mockClear().mockImplementation(publish);
        await device.cloud.flushPendingUploads();

        const { files } = JSON.parse(remote.get(INDEX));
        expect(files[SETTINGS]).toEqual(second);
        expect(files[BINDINGS].hash).toBe(await device.cloud._computeHash(remote.get(BINDINGS)));
        expect(steam.cloudWrite.mock.calls.map(([file]) => file)).toEqual([INDEX]);
        expect(device.cloud.manifestUploads.size).toBe(0);
        expect(device.cloud.cloudIssue).toBeNull();
    });

    it('never overwrites another index update during a deferred file check', async () => {
        const device = open(new Map());
        await device.sync();
        device.cloud.cloudManifestSeen = { files: {} };
        device.save({ musicVolume: 0.2 });
        steam.cloudWrite.mockImplementation((file, json) => (
            file === INDEX ? { supported: true, success: false } : publish(file, json)
        ));
        await device.cloud.flushPendingUploads();
        steam.cloudWrite.mockClear().mockImplementation(publish);
        const read = steam.cloudRead.getMockImplementation();
        let stage = 'busy';
        const other = { hash: 'unrelated-record', updatedAt: 42 };
        steam.cloudRead.mockImplementation((file) => {
            if (file === SETTINGS) {
                if (stage === 'busy') return { supported: true, success: false };
                if (stage === 'changed') {
                    remote.set(INDEX, JSON.stringify({ files: { 'stats.json': other } }));
                    stage = 'finished';
                }
            }
            return read(file);
        });
        await device.cloud.flushPendingUploads();
        expect(device.cloud.manifestUploads.size).toBe(1);
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        stage = 'changed';
        await device.cloud.flushPendingUploads();
        expect(JSON.parse(remote.get(INDEX)).files['stats.json']).toEqual(other);
        await device.cloud.flushPendingUploads();
        expect(device.cloud.manifestUploads.size).toBe(0);
        const { files } = JSON.parse(remote.get(INDEX));
        expect(files['stats.json']).toEqual(other);
        expect(files[SETTINGS].hash).toBe(await device.cloud._computeHash(remote.get(SETTINGS)));
        expect(steam.cloudWrite.mock.calls.map(([file]) => file)).toEqual([INDEX]);
        expect(device.cloud.cloudIssue).toBeNull();
    });

    it.each([
        ['published', 0.8, 'u'],
        ['only settings', 0.8, 'l'],
        ['unpublished', 0.2, 'l'],
        ['changed back', 0.2, 'l'],
    ])('merges each preference and binding independently when %s', async (mode, musicVolume, moveRight) => {
        const disk = new Map();
        const first = open(disk);
        await first.sync();
        first.save(local);
        localStorage.setItem.mockImplementation(() => { throw new Error('device full'); });
        steam.cloudWrite.mockImplementation((file, json) => {
            if (mode === 'unpublished' || (mode === 'only settings' && file === BINDINGS)) {
                return { supported: true, success: false };
            }
            return publish(file, json);
        });
        await first.cloud.flushPendingUploads();
        first.close();
        steam.cloudWrite.mockImplementation(publish);

        const second = open(new Map());
        await second.sync();
        second.save(newer);
        await second.cloud.flushPendingUploads();
        second.close();
        expect(JSON.parse(remote.get(SETTINGS)).settings.musicVolume).toBe(0.8);
        expect(JSON.parse(remote.get(BINDINGS)).keyBindings.moveRight).toBe('u');

        const back = open(disk);
        back.save({ dasDelay: 177, keyBindings: { moveLeft: 'j' } });
        if (mode === 'changed back') {
            back.save({ musicVolume: 0.3, keyBindings: { moveRight: 'z' } });
            back.save(local);
        }
        await back.sync();
        await back.cloud.flushPendingUploads();
        const expected = { musicVolume, dasDelay: 177, keyBindings: { moveLeft: 'j', moveRight } };
        expect(back.settings.get()).toMatchObject(expected);
        expect(back.settings.takeStartupEdits()).toEqual([]);
        back.close();
        expect(open(disk).settings.get()).toMatchObject(expected);
        expect(JSON.parse(remote.get(SETTINGS)).settings).toMatchObject({ musicVolume, dasDelay: 177 });
        expect(JSON.parse(remote.get(BINDINGS)).keyBindings).toMatchObject(expected.keyBindings);
    });

    it('keeps a second device’s theme and song across an unrelated live save after storage reopens', async () => {
        const device = open(new Map());
        await device.sync();
        device.save({ musicTrack: 'CinderDrift', backgroundTheme: 'cinder-drift' });
        const write = localStorage.setItem.getMockImplementation();
        localStorage.setItem.mockImplementation(() => { throw new Error('device full'); });
        await device.cloud.flushPendingUploads();
        localStorage.setItem.mockImplementation(write);

        const doc = JSON.parse(remote.get(SETTINGS));
        expect(doc.settings.backgroundTheme).toBe('cinder-drift');
        const choice = { musicTrack: 'BloodMoon', backgroundTheme: 'blood-moon' };
        Object.assign(doc.settings, choice);
        remote.set(SETTINGS, JSON.stringify(doc));
        device.save({ dasDelay: 177 });
        await device.cloud.flushPendingUploads();

        expect(device.settings.get()).toMatchObject(choice);
        expect(JSON.parse(remote.get(SETTINGS)).settings).toMatchObject({ ...choice, dasDelay: 177 });
        expect(device.settings.takeStartupEdits()).toEqual([]);
    });

    it('checks a lost Steam response again before retrying the cached payload', async () => {
        const device = open(new Map());
        await device.sync();
        device.save(local);
        steam.cloudWrite.mockImplementation((file, json) => {
            publish(file, json);
            return { supported: true, success: false };
        });
        await device.cloud._flushPendingUploads();
        expect(device.cloud.pendingUploads.size).toBe(2);
        const doc = JSON.parse(remote.get(SETTINGS));
        doc.settings.musicVolume = 0.8;
        remote.set(SETTINGS, JSON.stringify(doc));
        steam.cloudWrite.mockClear().mockImplementation(publish);
        await device.cloud.flushPendingUploads();
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        expect(device.settings.get().musicVolume).toBe(0.8);
        expect(device.settings.takeStartupEdits()).toEqual([]);
        expect(device.cloud.pendingUploads.size).toBe(0);
    });

    it('clears the save warning only once both files are confirmed by a refresh', async () => {
        const device = open(new Map());
        await device.sync();
        device.save(local);
        steam.cloudWrite.mockImplementation((file, json) => {
            publish(file, json);
            return { supported: true, success: false };
        });
        await device.cloud._flushPendingUploads();
        expect(device.cloud.cloudIssue).toMatch(/save pending/);
        steam.cloudWrite.mockClear().mockImplementation(publish);
        device.cloud.reconciledFiles.clear(); // Start a periodic refresh.
        await device.cloud._syncFile(SETTINGS, { files: {} });
        expect(device.cloud.cloudIssue).toMatch(/save pending/);
        await device.cloud._syncFile(BINDINGS, { files: {} });
        expect(device.cloud.pendingUploads.size).toBe(0);
        expect(device.cloud.cloudIssue).toBeNull();
        expect(steam.cloudWrite).not.toHaveBeenCalled();
    });

    it('discards the pre-merge upload if hashing the combined choices fails', async () => {
        const device = open(new Map());
        await device.sync();
        device.save({ dasDelay: 177, keyBindings: { moveLeft: 'j' } });
        remote.set(SETTINGS, JSON.stringify({ settings: { musicVolume: 0.8 } }));
        remote.set(BINDINGS, JSON.stringify({ keyBindings: { moveRight: 'u' } }));
        const hash = device.cloud._computeHash.bind(device.cloud);
        const failMerged = vi.spyOn(device.cloud, '_computeHash').mockImplementation(async (json) => {
            const doc = JSON.parse(json);
            if (doc.settings?.musicVolume === 0.8 || doc.keyBindings?.moveRight === 'u') {
                throw new Error('digest unavailable');
            }
            return hash(json);
        });
        await device.cloud._flushPendingUploads();
        expect(device.cloud.pendingUploads.size).toBe(2);
        expect(device.settings.get()).toMatchObject(newer);
        expect(steam.cloudWrite).not.toHaveBeenCalled();

        failMerged.mockRestore();
        await device.cloud.flushPendingUploads();
        expect(JSON.parse(remote.get(SETTINGS)).settings).toMatchObject({ musicVolume: 0.8, dasDelay: 177 });
        expect(JSON.parse(remote.get(BINDINGS)).keyBindings).toMatchObject({ moveRight: 'u', moveLeft: 'j' });
        expect(device.settings.takeStartupEdits()).toEqual([]);
    });

    it.each(['settings', 'bindings'])('retains overlapping %s confirmations on a full disk', async (kind) => {
        const disk = new Map();
        const device = open(disk);
        await device.sync();
        const write = localStorage.setItem.getMockImplementation();
        const volume = kind === 'settings';
        device.save(volume ? { musicVolume: 0.2 } : { keyBindings: local.keyBindings });
        const secondEdit = volume ? { dasDelay: 177 } : { keyBindings: { moveLeft: 'j' } };
        const firstFile = volume ? SETTINGS : BINDINGS;
        steam.cloudWrite.mockImplementationOnce((file, json) => {
            device.save(secondEdit);
            localStorage.setItem.mockImplementation(() => { throw new Error('device full'); });
            return publish(file, json);
        });
        await device.cloud.flushPendingUploads();
        localStorage.setItem.mockImplementation(write);
        expect(device.cloud.pendingUploads.size).toBe(0);
        device.close();
        const doc = JSON.parse(remote.get(firstFile));
        if (volume) doc.settings.musicVolume = 0.8;
        else doc.keyBindings.moveRight = 'u';
        remote.set(firstFile, JSON.stringify(doc));

        const back = open(disk);
        await back.sync();
        await back.cloud.flushPendingUploads();
        const expected = volume
            ? { musicVolume: 0.8, dasDelay: 177 } : { keyBindings: { moveLeft: 'j', moveRight: 'u' } };
        expect(back.settings.get()).toMatchObject(expected);
        const result = JSON.parse(remote.get(firstFile));
        expect(volume ? result.settings : result).toMatchObject(expected);
        expect(back.settings.takeStartupEdits()).toEqual([]);
    });

    it('prioritizes new actions when a previous receipt is at capacity', () => {
        const old = Object.fromEntries(Array.from({ length: 128 }, (_, i) => [`keyBindings.action${i}`, 'old']));
        const prior = withPreferenceReceipt(null, { writer: 'device', edits: old });
        const edits = { 'keyBindings.action1': 'changed', 'keyBindings.moveLeft': 'new' };
        const next = withPreferenceReceipt(prior, { writer: 'device', edits });
        expect(validPreferenceReceipts(next, ['keyBindings'])).toBe(true);
        expect(next.writers[0].edits).toMatchObject({ ...edits, 'keyBindings.action0': 'old' });
        expect(prior.writers[0].edits).toEqual(old);
    });

    it('leaves a future receipt format untouched and keeps the local edit', async () => {
        const device = open(new Map());
        device.save({ musicVolume: 0.3 });
        const raw = JSON.stringify({ settings: { musicVolume: 0.4 }, preferenceReceipts: { version: 2 } });
        remote.set(SETTINGS, raw);
        await device.sync();
        await device.cloud.flushPendingUploads();
        expect(remote.get(SETTINGS)).toBe(raw);
        expect(device.settings.takeStartupEdits()).toContain('musicVolume');
    });
});
