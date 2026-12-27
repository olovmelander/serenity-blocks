import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { SettingsManager } from '../../src/ui/settings.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';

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
const local = { musicVolume: 0.2, keyBindings: { moveRight: 'l' } };
const newer = { musicVolume: 0.8, keyBindings: { moveRight: 'u' } };
const remote = new Map();
const devices = new Set();

function open(disk) {
    vi.stubGlobal('localStorage', {
        getItem: (key) => disk.get(key) ?? null,
        setItem: vi.fn((key, value) => disk.set(key, value)),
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

describe('lost local confirmation after a preference upload', () => {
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
