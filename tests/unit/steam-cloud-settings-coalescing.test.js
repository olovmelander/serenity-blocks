import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STEAM_STORAGE_KEYS } from '../../src/core/steam/steam-config.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';
import { sanitizeCollectionThemeSetting } from '../../src/ui/theme-collection-integration.js';
import { SettingsManager } from '../../src/ui/settings.js';

const steam = vi.hoisted(() => ({
    getCapabilities: vi.fn(() => ({ cloud: true })),
    isAvailable: vi.fn(() => true),
    cloudWrite: vi.fn(async () => ({ supported: true, success: true })),
    cloudRead: vi.fn(),
    on: vi.fn(),
}));
vi.mock('../../src/core/steam/steam-service.js', () => ({ default: steam }));

let managers;
let subscriptions;
beforeEach(() => {
    vi.useFakeTimers();
    managers = [];
    subscriptions = [];
    const store = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (key) => store.get(key) || null,
        setItem: vi.fn((key, value) => store.set(key, value)),
    });
    // Use the synchronous fallback hash so deferred work is easy to inspect.
    vi.stubGlobal('crypto', {});
    steam.cloudWrite.mockReset().mockResolvedValue({ supported: true, success: true });
    steam.cloudRead.mockReset();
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
// These cover saves after the session's first cloud read. Before it, whole documents
// wait for that read (steam-cloud-first-read.test.js).
function markCloudRead(manager) {
    manager.cloudManifestSeen = { files: {} };
    ['settings.json', 'keybinds.json'].forEach((file) => manager.reconciledFiles.add(file));
}
function createManager() {
    const settings = { musicVolume: 0.5, sfxVolume: 0.4, keyBindings: { moveLeft: 'a' } };
    const manager = new SteamCloudSyncManager({ settingsManager: { get: () => settings } });
    markCloudRead(manager);
    managers.push(manager);
    return { settings, manager };
}
function settingsWrites() {
    return steam.cloudWrite.mock.calls.filter(([file]) => file === 'settings.json');
}
function acknowledgeSettings(json) {
    steam.cloudRead.mockImplementation(async (file) => ({
        supported: true,
        success: true,
        data: file === 'settings.json' ? json : null,
    }));
}

describe('Steam Cloud with unavailable profile writes', () => {
    it.each(['settings.json', 'keybinds.json'])(
        'never publishes an unsuccessful %s import as a new local edit',
        async (file) => {
            vi.stubGlobal('window', new EventTarget());
            vi.spyOn(console, 'error').mockImplementation(() => {});
            const changed = vi.fn();
            window.addEventListener('settingsChanged', changed);
            const settings = new SettingsManager();
            settings.save({ emitEvent: false });
            const original = localStorage.getItem(settings.STORAGE_KEY);
            const before = settings.get();
            const manager = new SteamCloudSyncManager({ settingsManager: settings });
            managers.push(manager);
            manager._registerEventHandlers();
            const read = (volume, key) => {
                const doc = file === 'settings.json'
                    ? { settings: { musicVolume: volume } } : { keyBindings: { moveRight: key } };
                steam.cloudRead.mockResolvedValue({ supported: true, success: true, data: JSON.stringify(doc) });
                return manager._syncFile(file, { files: {} });
            };
            const write = localStorage.setItem.getMockImplementation();
            localStorage.setItem.mockImplementation((name, value) => {
                if (name === settings.STORAGE_KEY) throw new Error('quota');
                write(name, value);
            });
            await read(0.2, 'l');
            localStorage.setItem.mockImplementation(write);
            expect(settings.flushPendingSave()).toBe(false);
            expect(settings.get()).toEqual(before);
            expect(changed).not.toHaveBeenCalled();
            expect(localStorage.getItem(settings.STORAGE_KEY)).toBe(original);
            expect(manager.reconciledFiles.has(file)).toBe(false);
            expect(manager.manifest.files[file]).toBeUndefined();
            expect(manager.pendingUploads.size).toBe(0);

            await read(0.8, 'k');
            expect(changed).toHaveBeenCalledOnce();
            expect(steam.cloudWrite).not.toHaveBeenCalled();
            const fresh = new SettingsManager();
            fresh.load();
            expect(fresh.get()).toMatchObject(file === 'settings.json'
                ? { musicVolume: 0.8 } : { keyBindings: { moveRight: 'k' } });
            expect(fresh.takeStartupEdits()).toEqual([]);
        },
    );

    it.each(['settings.json', 'keybinds.json', 'refresh'])('preserves debouncing edits during %s', async (phase) => {
        vi.stubGlobal('window', new EventTarget());
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const settings = new SettingsManager();
        settings.save({ emitEvent: false });
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager._registerEventHandlers();
        const remote = {
            'settings.json': JSON.stringify({ settings: { musicVolume: 0.4, reducedMotion: true } }),
            'keybinds.json': JSON.stringify({ keyBindings: { moveLeft: 'j', moveRight: 'k' } }),
        };
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: remote[name] ?? null }));
        steam.cloudWrite.mockImplementation(async (name, data) => {
            remote[name] = data;
            return { supported: true, success: true };
        });
        if (phase === 'refresh') {
            manager.cloudManifestSeen = { files: {} };
            manager.reconciledFiles.add('settings.json');
            manager.preferenceCopies.set('settings.json', JSON.stringify({ settings: { musicVolume: 0.6 } }));
            settings.update({ dasDelay: 99 });
            expect(settings.save()).toBe(true);
        }
        const write = localStorage.setItem.getMockImplementation();
        localStorage.setItem.mockImplementation((key, value) => {
            if (key === settings.STORAGE_KEY) throw new Error('quota');
            write(key, value);
        });
        const changes = { musicVolume: 0.2, keyBindings: { moveRight: 'l' } };
        settings.update(changes);
        settings.scheduleSave();
        if (phase === 'refresh') await manager._flushPendingUploads();
        else await manager._syncFile(phase, { files: {} });
        expect(settings.get()).toMatchObject(changes);
        expect(steam.cloudWrite).not.toHaveBeenCalled();
        if (phase === 'refresh') expect(manager.pendingUploads.has('settings.json')).toBe(true);

        localStorage.setItem.mockImplementation(write);
        settings.flushPendingSave();
        await manager._syncFile('settings.json', { files: {} });
        await manager._syncFile('keybinds.json', { files: {} });
        await manager.flushPendingUploads();
        const restored = new SettingsManager();
        restored.load();
        expect(restored.get()).toMatchObject(changes);
        expect(JSON.parse(remote['settings.json']).settings).toMatchObject({
            musicVolume: 0.2, reducedMotion: true,
        });
        expect(JSON.parse(remote['keybinds.json']).keyBindings).toMatchObject({ moveLeft: 'j', moveRight: 'l' });
        if (phase === 'refresh') expect(JSON.parse(remote['settings.json']).settings.dasDelay).toBe(99);
    });
});

describe('Steam Cloud edits made before local storage returns', () => {
    it.each(['same', 'displaced', 'pad'])('keeps only explicit choices on recovery (%s)', async (kind) => {
        const manager = new SettingsManager();
        const pad = kind === 'pad';
        const key = pad ? 'gamepadBindings' : 'keyBindings';
        const action = kind === 'same' ? 'moveLeft' : 'moveRight';
        const button = pad ? 4 : 'j';
        const remoteButton = pad ? 5 : 'k';
        manager.update({ reduceFlashing: true, musicVolume: 0.4, [key]: { moveLeft: button } });
        manager.save({ emitEvent: false });
        const read = localStorage.getItem;
        let blocked = true;
        vi.spyOn(localStorage, 'getItem').mockImplementation((id) => {
            if (blocked && id === manager.STORAGE_KEY) throw new Error('busy');
            return read(id);
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const settings = new SettingsManager();
        settings.load();
        const sync = new SteamCloudSyncManager({ settingsManager: settings });
        sync._registerEventHandlers();
        managers.push(sync);
        const remote = {
            'settings.json': JSON.stringify({ settings: { reduceFlashing: false, musicVolume: 0.8, dasDelay: 117 } }),
            'keybinds.json': JSON.stringify({ [key]: { moveLeft: remoteButton } }),
        };
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: remote[name] ?? null }));
        steam.cloudWrite.mockImplementation(async (name, data) => {
            remote[name] = data;
            return { supported: true, success: true };
        });
        const selected = { reduceFlashing: true, musicVolume: 0.4, [key]: { [action]: button } };
        settings.update(selected);
        expect(settings.save()).toBe(false);
        blocked = false;
        await sync._syncFile('settings.json', { files: {} });
        await sync._syncFile('keybinds.json', { files: {} });
        await sync.flushPendingUploads();

        const controls = { moveLeft: remoteButton, [action]: button };
        const expected = { reduceFlashing: true, musicVolume: 0.4, dasDelay: 117 };
        expect(JSON.parse(remote['keybinds.json'])[key]).toMatchObject(controls);
        expect(JSON.parse(remote['settings.json']).settings).toMatchObject(expected);
        expect(new SettingsManager().load()).toMatchObject({ ...expected, [key]: controls });
        sync.dispose();
    });
});

describe('Steam Cloud uploads during a live slider drag', () => {
    it.each([0.4, 0.6])('publishes only settled values when the slider finishes at %s', async (final) => {
        const settings = new SettingsManager();
        settings.update({ musicVolume: 0.4 });
        settings.save({ emitEvent: false });
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        markCloudRead(manager);
        manager._registerEventHandlers();
        const name = 'settings.json';
        let remote = JSON.stringify(manager._exportSettings());
        manager.preferenceCopies.set(name, remote);
        steam.cloudRead.mockImplementation(async (file) => ({
            supported: true, data: file === name ? remote : null,
        }));
        steam.cloudWrite.mockImplementation(async (file, json) => {
            if (file === name) remote = json;
            return { supported: true, success: true };
        });
        settings.update({ dasDelay: 132 });
        settings.save();
        await vi.advanceTimersByTimeAsync(1440);
        settings.update({ musicVolume: 0.1 });
        settings.scheduleSave();
        await vi.advanceTimersByTimeAsync(120);
        expect(settings.get().musicVolume).toBe(0.1);
        expect(JSON.parse(localStorage.getItem(settings.STORAGE_KEY)).musicVolume).toBe(0.4);
        expect(JSON.parse(remote).settings).toMatchObject({ musicVolume: 0.4, dasDelay: 132 });
        settings.update({ musicVolume: final });
        settings.flushPendingSave();
        await vi.advanceTimersByTimeAsync(1800);
        expect(JSON.parse(remote).settings.musicVolume).toBe(final);
        expect(new SettingsManager().load().musicVolume).toBe(final);
        manager.dispose();
    });
});

describe('an acknowledgment for one binding while saving another', () => {
    it('records a partial confirmation even when the primary profile stays locked at quit', async () => {
        const settings = new SettingsManager();
        settings.update({ keyBindings: { moveLeft: 'j', moveRight: 'k', softDrop: 'l' } });
        settings.save();
        const cloud = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(cloud);
        cloud._registerEventHandlers();
        markCloudRead(cloud);
        const write = localStorage.setItem.getMockImplementation();
        steam.cloudWrite.mockImplementation(async (file) => {
            if (file === 'keybinds.json') {
                for (const moveRight of ['b', 'k']) {
                    settings.update({ keyBindings: { moveRight } });
                    settings.save();
                }
                localStorage.setItem.mockImplementation((name, json) => {
                    if (name === settings.STORAGE_KEY) throw new Error('quota');
                    write(name, json);
                });
            }
            return { supported: true, success: true };
        });
        await cloud._flushPendingUploads();
        cloud.dispose();
        localStorage.setItem.mockImplementation(write);
        const next = new SettingsManager();
        next.load();
        expect(next.mergePendingBindings('keyBindings', { moveLeft: 'o', moveRight: 'p', softDrop: 'u' }))
            .toMatchObject({ moveLeft: 'o', moveRight: 'k', softDrop: 'u' });
    });

    it.each(['moveLeft', 'moveRight'])('keeps a newer local %s, retiring only acknowledged actions', async (action) => {
        const settings = new SettingsManager();
        settings.save({ emitEvent: false });
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager._registerEventHandlers();
        markCloudRead(manager);
        const file = 'keybinds.json';
        let remote = JSON.stringify(manager._exportKeybinds());
        manager.preferenceCopies.set(file, remote);
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: name === file ? remote : null }));
        let first = true;
        steam.cloudWrite.mockImplementation(async (name, data) => {
            if (name === file) {
                remote = data;
                if (first) {
                    first = false;
                    settings.update({ keyBindings: { [action]: 'l' } });
                    settings.save();
                }
            }
            return { supported: true, success: true };
        });
        settings.update({ keyBindings: { moveLeft: 'j' } });
        settings.save();
        await manager._flushPendingUploads();
        const other = JSON.parse(remote);
        expect(other.keyBindings.moveLeft).toBe('j');
        other.keyBindings.moveLeft = 'k';
        remote = JSON.stringify(other);
        await manager.flushPendingUploads();
        const expected = action === 'moveRight' ? { moveLeft: 'k', moveRight: 'l' }
            : { moveLeft: 'l', moveRight: 'ArrowRight' };
        expect(JSON.parse(remote).keyBindings).toMatchObject(expected);
        expect(new SettingsManager().load().keyBindings).toMatchObject(expected);
        manager.dispose();
    });
});

describe('settings saved while Steam Cloud starts', () => {
    it('defers both preference directions until a failed local read can be recovered', async () => {
        const settings = new SettingsManager();
        const original = JSON.stringify({ ...settings.get(), musicVolume: 0.22, reduceFlashing: true });
        localStorage.setItem(settings.STORAGE_KEY, original);
        const read = localStorage.getItem;
        let blocked = true;
        vi.spyOn(localStorage, 'getItem').mockImplementation((key) => {
            if (blocked && key === settings.STORAGE_KEY) throw new Error('profile locked');
            return read(key);
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        settings.load();
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager.cloudManifestSeen = { files: {} };
        const name = 'settings.json';
        const remote = JSON.stringify({ settings: { musicVolume: 0.5, dasDelay: 95 } });
        acknowledgeSettings(remote);
        manager.localEdits.set(name, new Set(['musicVolume']));
        manager.pendingUploads.set(name, { queuedAt: 101 });
        await manager._syncFile(name, { files: {} });
        expect(manager.pendingUploads.has(name)).toBe(true);
        expect(manager.reconciledFiles.has(name)).toBe(false);
        expect(read(settings.STORAGE_KEY)).toBe(original);
        expect(settingsWrites()).toHaveLength(0);
        blocked = false;
        await manager._syncFile(name, { files: {} });
        expect(settings.get()).toMatchObject({ musicVolume: 0.22, reduceFlashing: true, dasDelay: 95 });
        expect(JSON.parse(settingsWrites()[0][1]).settings.musicVolume).toBe(0.22);
    });

    it.each([
        ['fresh', 'before'], ['fresh', 'after'], ['existing', 'before'], ['existing', 'after'],
    ])('keeps only the edited slider (%s profile, %s deferred startup)', async (profile, timing) => {
        vi.stubGlobal('window', new EventTarget());
        const settings = new SettingsManager();
        if (profile === 'existing') settings.save({ emitEvent: false });
        settings.load();
        const edits = vi.fn();
        eventBus.on(EVENTS.SETTINGS_CHANGED, edits);
        const save = () => {
            settings.update({ musicVolume: 0.2 });
            settings.save();
        };
        if (timing === 'before') save();
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager.initialize();
        if (timing === 'after') save();
        expect(edits.mock.calls[0][0].dirtyKeys).toEqual(['musicVolume']);
        expect([...manager.pendingUploads.keys()]).toEqual(['settings.json']);
        const remote = {
            'settings.json': { settings: { musicVolume: 0.4, reduceFlashing: true, dasDelay: 99 } },
            'keybinds.json': { keyBindings: { moveLeft: 'j' } },
        };
        steam.cloudRead.mockImplementation(async (file) => ({ supported: true, data: JSON.stringify(remote[file]) }));
        const index = { files: { 'settings.json': { updatedAt: 123 }, 'keybinds.json': { updatedAt: 123 } } };
        await manager._syncFile('settings.json', index);
        await manager._syncFile('keybinds.json', index);
        expect(settings.get()).toMatchObject({
            musicVolume: 0.2, reduceFlashing: true, dasDelay: 99, keyBindings: { moveLeft: 'j' },
        });
        expect(steam.cloudWrite.mock.calls.map(([file]) => file)).toEqual(['settings.json']);
        expect(JSON.parse(settingsWrites()[0][1]).settings).toMatchObject({
            musicVolume: 0.2, reduceFlashing: true, dasDelay: 99,
        });
        manager.dispose();
        settings.dispose();
    });

    function startPreferences(settings) {
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager.initialize();
        return manager;
    }

    it.each([
        'fresh profile', 'existing profile', 'ledger write fails', 'profile read delayed',
    ])('recovers changes after quitting before Cloud can record them (%s)', async (kind) => {
        const first = new SettingsManager();
        if (kind !== 'fresh profile') first.save({ emitEvent: false });
        const write = localStorage.setItem.getMockImplementation();
        const early = kind === 'ledger write fails' ? startPreferences(first) : null;
        if (early) {
            localStorage.setItem.mockImplementation((key, value) => {
                if (key === STEAM_STORAGE_KEYS.CLOUD_PENDING) throw new Error('unavailable');
                write(key, value);
            });
        }
        // The loader also supplies this device-only field when absent.
        first.update({ breathingTechnique: 'coherence', musicVolume: 0.2, keyBindings: { moveRight: 'l' } });
        expect(first.save()).toBe(true);
        first.dispose();
        early?.dispose();
        localStorage.setItem.mockImplementation(write);

        const second = new SettingsManager();
        if (kind === 'profile read delayed') {
            vi.spyOn(localStorage, 'getItem').mockImplementationOnce(() => { throw new Error('busy'); });
            vi.spyOn(console, 'error').mockImplementation(() => {});
        }
        second.load();
        const manager = startPreferences(second);
        const cloud = {
            'settings.json': { settings: { musicVolume: 0.4, reduceFlashing: true } },
            'keybinds.json': { keyBindings: { moveRight: 'ArrowRight' } },
        };
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: JSON.stringify(cloud[name]) }));
        await manager._syncFile('settings.json', { files: {} });
        await manager._syncFile('keybinds.json', { files: {} });
        const expected = { musicVolume: 0.2, reduceFlashing: true, keyBindings: { moveRight: 'l' } };
        expect(second.get()).toMatchObject(expected);
        expect(Object.keys(second.get())).toEqual(Object.keys(first.get()));
        expect(second.get()).not.toHaveProperty('_pendingPreferences');
        expect(JSON.parse(settingsWrites()[0][1]).settings).not.toHaveProperty('_pendingPreferences');
        expect(JSON.parse(settingsWrites()[0][1]).settings).toMatchObject({ musicVolume: 0.2, reduceFlashing: true });
        const keys = steam.cloudWrite.mock.calls.find(([name]) => name === 'keybinds.json');
        expect(JSON.parse(keys[1]).keyBindings.moveRight).toBe('l');
        manager.dispose();
        second.dispose();

        const third = new SettingsManager();
        third.load();
        expect(third.get()).toMatchObject(expected);
        const restarted = startPreferences(third);
        expect(restarted.pendingUploads.size).toBe(0);
        restarted.dispose();
    });

    it.each(['ledger', 'profile', 'read'])('keeps a new cloud value after failed %s acknowledgments', async (kind) => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const first = new SettingsManager();
        first.update({ musicVolume: 0.2 });
        first.save();
        const manager = startPreferences(first);
        markCloudRead(manager);
        const write = localStorage.setItem.getMockImplementation();
        const unavailable = kind === 'ledger' ? STEAM_STORAGE_KEYS.CLOUD_PENDING : first.STORAGE_KEY;
        let failures = 0;
        const read = localStorage.getItem;
        vi.spyOn(localStorage, 'getItem').mockImplementation((key) => {
            if (kind === 'read' && key === first.STORAGE_KEY) {
                failures += 1;
                throw new Error('unavailable');
            }
            return read(key);
        });
        localStorage.setItem.mockImplementation((key, value) => {
            if (kind !== 'read' && key === unavailable) {
                failures += 1;
                throw new Error('busy');
            }
            write(key, value);
        });
        await manager.flushPendingUploads();
        expect(failures).toBeGreaterThan(0);
        expect(JSON.parse(settingsWrites()[0][1]).settings.musicVolume).toBe(0.2);
        manager.dispose();
        first.dispose();

        localStorage.setItem.mockImplementation(write);
        localStorage.getItem.mockRestore();
        const next = new SettingsManager();
        next.load();
        const again = startPreferences(next);
        acknowledgeSettings(JSON.stringify({ settings: { musicVolume: 0.8 } }));
        await again._syncFile('settings.json', { files: {} });
        expect(next.get().musicVolume).toBe(0.8);
        expect(settingsWrites()).toHaveLength(1);
        again.dispose();
    });

    it('scopes a fallback receipt to the confirmed keys in one saved revision', () => {
        const first = new SettingsManager();
        first.update({ musicVolume: 0.2, keyBindings: { moveLeft: 'j' } });
        first.save();
        localStorage.setItem.mockImplementationOnce(() => { throw new Error('busy'); });
        first.acknowledgePreferenceEdits(['musicVolume']);
        const next = new SettingsManager();
        next.load();
        expect(next.takeStartupEdits()).toEqual(['keyBindings']);
        expect(next.get()).not.toHaveProperty('_preferenceWriteId');

        for (const musicVolume of [0.4, 0.2]) {
            next.update({ musicVolume });
            expect(next.save()).toBe(true);
        }
        const offline = new SettingsManager();
        offline.load();
        expect(offline.takeStartupEdits().sort()).toEqual(['keyBindings', 'musicVolume']);
        expect(offline.get().musicVolume).toBe(0.2);
    });

    it('keeps a valid profile and its pending edits if a receipt is damaged', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const settings = new SettingsManager();
        settings.update({ reduceFlashing: true });
        settings.save();
        localStorage.setItem(`${settings.STORAGE_KEY}.ack`, '{');
        const next = new SettingsManager();
        next.load();
        expect(next.storageReadBlocked).toBe(false);
        expect(next.get().reduceFlashing).toBe(true);
        expect(next.takeStartupEdits()).toEqual(['reduceFlashing']);
    });

    it.each(['volume', 'binding'])('queues a separate %s save from a settings observer', async (kind) => {
        vi.stubGlobal('window', new EventTarget());
        const settings = new SettingsManager();
        settings.save({ emitEvent: false });
        const cloud = startPreferences(settings);
        cloud.reconciledFiles.add('keybinds.json');
        cloud.preferenceCopies.set('keybinds.json', null);
        const changes = kind === 'volume' ? { musicVolume: 0.2 } : { keyBindings: { moveRight: 'l' } };
        window.addEventListener('settingsChanged', () => {
            settings.update(changes);
            settings.save();
        }, { once: true });
        acknowledgeSettings(JSON.stringify({ settings: { musicVolume: 0.6, dasDelay: 99 } }));
        await cloud._syncFile('settings.json', { files: {} });
        await cloud.flushPendingUploads();
        expect(settings.get()).toMatchObject({ dasDelay: 99, ...changes });
        expect(settings.takeStartupEdits()).toEqual([]);
        if (kind === 'volume') {
            expect(JSON.parse(settingsWrites()[0][1]).settings).toMatchObject({ musicVolume: 0.2, dasDelay: 99 });
        } else {
            const keys = steam.cloudWrite.mock.calls.find(([name]) => name === 'keybinds.json');
            expect(JSON.parse(keys[1]).keyBindings.moveRight).toBe('l');
            expect(settingsWrites()).toHaveLength(0);
        }
        cloud.dispose();
    });

    it('keeps later edits across an older acknowledgment without persisting a live slider', async () => {
        const first = new SettingsManager();
        first.update({ musicVolume: 0.2, sfxVolume: 0.3 });
        first.save();
        const manager = startPreferences(first);
        markCloudRead(manager);
        steam.cloudWrite.mockImplementationOnce(async () => {
            first.update({ musicVolume: 0.6 });
            first.save();
            first.update({ sfxVolume: 0.9 });
            return { supported: true, success: true };
        });
        await manager._flushPendingUploads();
        manager.dispose();
        const restarted = new SettingsManager();
        restarted.load();
        expect(restarted.get()).toMatchObject({ musicVolume: 0.6, sfxVolume: 0.3 });
        expect(restarted.takeStartupEdits()).toEqual(['musicVolume']);
    });

    it('never acknowledges into a newer local profile from a different window', async () => {
        const first = new SettingsManager();
        first.update({ musicVolume: 0.2 });
        first.save();
        const manager = startPreferences(first);
        markCloudRead(manager);
        const newer = JSON.stringify({ schemaVersion: 12, musicVolume: 0.6 });
        steam.cloudWrite.mockImplementationOnce(async () => {
            localStorage.setItem(first.STORAGE_KEY, newer);
            return { supported: true, success: true };
        });
        await manager.flushPendingUploads();
        expect(localStorage.getItem(first.STORAGE_KEY)).toBe(newer);
        manager.dispose();
    });

    it.each([
        ['keyBindings', { moveRight: 'l' }, { moveLeft: 'k' }],
        ['player2KeyBindings', { rotateLeft: 'v' }, { moveLeft: 'k' }],
        ['serenityKeyBindings', { previousTrack: 'q' }, { nextTrack: 'j' }],
        ['gamepadBindings', { moveRight: 5 }, { moveLeft: 4 }],
        ['player4GamepadBindings', { hardDrop: 6 }, { softDrop: 7 }],
        ['serenityGamepadBindings', { toggleBreathing: 22 }, { previousTrack: 24 }],
    ])('preserves edits to separate actions inside %s after a restart', async (key, mine, theirs) => {
        const first = new SettingsManager();
        const remote = { controllerLayoutVersion: 2, [key]: { ...first.get()[key], ...theirs } };
        const original = startPreferences(first);
        first.update({ [key]: mine });
        expect(first.get()[key]).toMatchObject(mine);
        expect(first.save()).toBe(true);
        original.dispose();

        const second = new SettingsManager();
        second.load();
        const manager = startPreferences(second);
        steam.cloudRead.mockResolvedValue({ supported: true, data: JSON.stringify(remote) });
        await manager._syncFile('keybinds.json', { files: {} });
        const expected = { ...mine, ...theirs };
        expect(second.get()[key]).toMatchObject(expected);
        const sent = steam.cloudWrite.mock.calls.find(([name]) => name === 'keybinds.json');
        expect(JSON.parse(sent[1])[key]).toMatchObject(expected);
        manager.dispose();
        const third = new SettingsManager();
        third.load();
        expect(third.get()[key]).toMatchObject(expected);
        expect(third.takeStartupEdits()).toEqual([]);
    });

    it('resolves duplicate buttons in favour of explicit local actions across multiple saves', async () => {
        const settings = new SettingsManager();
        settings.update({ gamepadBindings: { moveRight: 5 } });
        settings.save();
        settings.get().gamepadBindings.softDrop = 7;
        settings.save();
        const manager = startPreferences(settings);
        const remote = { gamepadBindings: { moveLeft: 5, moveRight: 6, rotateLeft: 4 } };
        steam.cloudRead.mockResolvedValue({ supported: true, data: JSON.stringify(remote) });
        await manager._syncFile('keybinds.json', { files: {} });
        const map = settings.get().gamepadBindings;
        expect(map).toMatchObject({
            moveLeft: 14, moveRight: 5, rotateLeft: 4, softDrop: 7,
        });
        expect(new Set(Object.values(map)).size).toBe(Object.keys(map).length);
        manager.dispose();
    });

    it('migrates the old Serenity controller layout before applying local actions', async () => {
        const settings = new SettingsManager();
        settings.update({ serenityGamepadBindings: { toggleHub: 3, toggleControlHints: 8 } });
        settings.save();
        const manager = startPreferences(settings);
        const remote = { serenityGamepadBindings: { toggleHub: 3, toggleControlHints: 8, volumeDown: 21 } };
        steam.cloudRead.mockResolvedValue({ supported: true, data: JSON.stringify(remote) });
        await manager._syncFile('keybinds.json', { files: {} });
        expect(settings.get().serenityGamepadBindings).toMatchObject({
            toggleHub: 3, toggleControlHints: 8, volumeDown: 21,
        });
        manager.dispose();
    });

    it('saves a first direct binding mutation separately and does not replay acknowledged edits', async () => {
        const settings = new SettingsManager();
        settings.get().keyBindings.moveLeft = 'j';
        settings.save();
        const manager = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(manager);
        manager.initialize();
        expect([...manager.pendingUploads.keys()]).toEqual(['keybinds.json']);
        expect([...manager.localEdits.get('keybinds.json')]).toEqual(['keyBindings']);
        manager.reconciledFiles.add('keybinds.json');
        await manager.flushPendingUploads();
        manager.dispose();
        const again = new SteamCloudSyncManager({ settingsManager: settings });
        managers.push(again);
        again.initialize();
        expect(again.pendingUploads.size).toBe(0);
        again.dispose();
        settings.dispose();
    });
});

describe('Steam Cloud coalesced settings saves', () => {
    it('exports and hashes once after the debounce, syncing only changed cloud categories', async () => {
        const { manager, settings } = createManager();
        manager._registerEventHandlers();
        const build = vi.spyOn(manager, '_buildLocalPayload');
        const hash = vi.spyOn(manager, '_computeHash');
        for (const volume of [0.2, 0.4, 0.7]) {
            settings.musicVolume = volume;
            eventBus.emit(EVENTS.SETTINGS_CHANGED, { dirtyKeys: ['musicVolume'] });
        }
        const changedAt = Date.now();
        expect(build).not.toHaveBeenCalled();
        expect(hash).not.toHaveBeenCalled();
        expect([...manager.pendingUploads.keys()]).toEqual(['settings.json']);
        await vi.advanceTimersByTimeAsync(1500);
        expect(build).toHaveBeenCalledTimes(1);
        expect(hash).toHaveBeenCalledTimes(1);
        const payload = JSON.parse(settingsWrites()[0][1]);
        expect(payload.settings.musicVolume).toBe(0.7);
        expect(payload.updatedAt).toBe(changedAt);
        expect(manager.manifest.files['settings.json'].updatedAt).toBe(changedAt);
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { dirtyKeys: ['keyBindings'] });
        expect([...manager.pendingUploads.keys()]).toEqual(['keybinds.json']);
        await vi.advanceTimersByTimeAsync(1500);
        expect(build).toHaveBeenLastCalledWith('keybinds.json', expect.any(Object));
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { dirtyKeys: ['renderScale'] });
        expect(manager.pendingUploads.size).toBe(0);
        eventBus.emit(EVENTS.SETTINGS_CHANGED, {});
        expect([...manager.pendingUploads.keys()]).toEqual(['settings.json', 'keybinds.json']);
    });

    it('retains exact failed payloads for retry and uses final values after newer edits', async () => {
        const { manager, settings } = createManager();
        steam.cloudWrite.mockImplementation(async (file) => (
            file === 'settings.json' ? { supported: true, queued: true } : { supported: true, success: true }
        ));
        await manager.queueUpload('settings.json', { flush: true });
        const firstPayload = manager.pendingUploads.get('settings.json').payload;
        const build = vi.spyOn(manager, '_buildLocalPayload');
        steam.cloudWrite.mockResolvedValue({ supported: true, success: true });
        await manager._flushPendingUploads();
        expect(build).not.toHaveBeenCalled();
        expect(settingsWrites()[1][1]).toBe(firstPayload.json);
        acknowledgeSettings(firstPayload.json);
        settings.musicVolume = 0.8;
        await manager.queueUpload('settings.json', { flush: true });
        expect(JSON.parse(settingsWrites().at(-1)[1]).settings.musicVolume).toBe(0.8);
        expect(manager.pendingUploads.size).toBe(0);
    });

    it('makes flush:true wait for newer edits queued during an asynchronous upload', async () => {
        const { manager, settings } = createManager();
        let release;
        steam.cloudWrite.mockImplementation((file) => {
            if (file === 'settings.json' && settingsWrites().length === 1) {
                return new Promise((resolve) => { release = resolve; });
            }
            return Promise.resolve({ supported: true, success: true });
        });
        settings.musicVolume = 0.2;
        const first = manager.queueUpload('settings.json', { flush: true });
        await vi.waitFor(() => expect(release).toBeTypeOf('function'));
        settings.musicVolume = 0.9;
        const second = manager.queueUpload('settings.json', { flush: true });
        acknowledgeSettings(settingsWrites()[0][1]);
        release({ supported: true, success: true });
        await Promise.all([first, second]);
        expect(settingsWrites()).toHaveLength(2);
        expect(JSON.parse(settingsWrites()[1][1]).settings.musicVolume).toBe(0.9);
        expect(manager.pendingUploads.size).toBe(0);
        expect(manager.manifest.files['settings.json'].hash).toBe(
            await manager._computeHash(settingsWrites()[1][1]),
        );
    });

    it.each(['settings.json', 'keybinds.json'])('keeps unflushed local edits made during a deferred %s read', async (fileName) => {
        const settingsManager = new SettingsManager();
        settingsManager.save({ emitEvent: false });
        const manager = new SteamCloudSyncManager({ settingsManager });
        managers.push(manager);
        let release;
        steam.cloudRead.mockImplementation((name) => (name === 'cloud_manifest.json'
            ? { supported: true, data: null } : new Promise((resolve) => { release = resolve; })));
        const download = manager._downloadAndApply(fileName, { updatedAt: 1, hash: 'cloud' });
        const update = fileName === 'settings.json'
            ? { musicVolume: 0.73 } : { keyBindings: { moveLeft: 'j' } };
        settingsManager.update(update, false);
        settingsManager.scheduleSave();
        release({ supported: true, data: JSON.stringify(fileName === 'settings.json'
            ? { settings: { musicVolume: 0.1 } } : { keyBindings: { moveLeft: 'q' } }) });
        await download;
        expect(settingsManager.get().musicVolume).toBe(fileName === 'settings.json' ? 0.73 : 1);
        if (fileName === 'keybinds.json') expect(settingsManager.get().keyBindings.moveLeft).toBe('j');
        expect(manager.manifest.files[fileName]).toBeUndefined();
        settingsManager.dispose();
        const persisted = JSON.parse(localStorage.getItem(settingsManager.STORAGE_KEY));
        if (fileName === 'settings.json') expect(persisted.musicVolume).toBe(0.73);
        else expect(persisted.keyBindings.moveLeft).toBe('j');
    });

    it('keeps a pending music save queued when unrelated downloaded keybindings are applied', async () => {
        const settingsManager = new SettingsManager();
        settingsManager.save({ emitEvent: false });
        const manager = new SteamCloudSyncManager({ settingsManager });
        markCloudRead(manager);
        managers.push(manager);
        manager._registerEventHandlers();
        let release;
        steam.cloudRead.mockImplementation((name) => (name === 'cloud_manifest.json'
            ? { supported: true, data: null } : new Promise((resolve) => { release = resolve; })));
        const download = manager._downloadAndApply('keybinds.json', { updatedAt: 1, hash: 'cloud-keys' });
        settingsManager.update({ musicVolume: 0.61 }, false);
        settingsManager.scheduleSave();
        release({ supported: true, data: JSON.stringify({ keyBindings: { moveLeft: 'j' } }) });
        await download;
        expect(settingsManager.get().keyBindings.moveLeft).toBe('j');
        expect(settingsManager.get().musicVolume).toBe(0.61);
        expect(manager.pendingUploads.has('settings.json')).toBe(true);
        expect(manager.pendingUploads.has('keybinds.json')).toBe(false);
        expect(manager.manifest.files['keybinds.json'].hash).toBeTruthy();
        await manager._flushPendingUploads();
        expect(JSON.parse(settingsWrites()[0][1]).settings.musicVolume).toBe(0.61);
        settingsManager.dispose();
    });

    it('ignores a stale cloud response after a concurrent local upload has already completed', async () => {
        const { manager, settings } = createManager();
        let release;
        steam.cloudRead.mockImplementation((name) => (name === 'cloud_manifest.json'
            ? { supported: true, data: null } : new Promise((resolve) => { release = resolve; })));
        const apply = vi.spyOn(manager, '_applyCloudData');
        const download = manager._downloadAndApply('settings.json', { updatedAt: 1, hash: 'cloud' });
        settings.musicVolume = 0.82;
        await manager.queueUpload('settings.json', { flush: true });
        const localEntry = manager.manifest.files['settings.json'];
        release({ supported: true, data: JSON.stringify({ settings: { musicVolume: 0.1 } }) });
        await download;
        expect(apply).not.toHaveBeenCalled();
        expect(manager.manifest.files['settings.json']).toBe(localEntry);
        expect(settings.musicVolume).toBe(0.82);
    });

    it('retains newer acknowledged local manifest metadata while an incoming hash is deferred', async () => {
        const { manager, settings } = createManager();
        let release;
        steam.cloudRead.mockResolvedValue({ supported: true, data: JSON.stringify({ settings: { musicVolume: 0.1 } }) });
        vi.spyOn(manager, '_computeHash').mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
        const apply = vi.spyOn(manager, '_applyCloudData');
        const download = manager._downloadAndApply('settings.json', { updatedAt: 1, hash: 'incoming' });
        await vi.waitFor(() => expect(release).toBeTypeOf('function'));
        settings.musicVolume = 0.88;
        await manager.queueUpload('settings.json', { flush: true });
        const localEntry = manager.manifest.files['settings.json'];
        release('incoming-hash');
        await download;
        expect(apply).not.toHaveBeenCalled();
        expect(manager.manifest.files['settings.json']).toBe(localEntry);
        expect(settings.musicVolume).toBe(0.88);
    });

    it('does not download cloud state over pending local values when the upload is unavailable', async () => {
        const { manager, settings } = createManager();
        manager.manifest.files['settings.json'] = { updatedAt: 1, hash: 'old' };
        steam.cloudWrite.mockResolvedValue({ supported: false });
        settings.musicVolume = 0.75;
        await manager.queueUpload('settings.json');
        const apply = vi.spyOn(manager, '_downloadAndApply');
        await manager._syncFile('settings.json', { files: {
            'settings.json': { updatedAt: Date.now() + 1000, hash: 'incoming' },
        } });
        expect(apply).not.toHaveBeenCalled();
        expect(steam.cloudRead).not.toHaveBeenCalled();
        expect(manager.pendingUploads.get('settings.json').payload).toBeTruthy();
        expect(settings.musicVolume).toBe(0.75);
    });
});

describe('Steam Cloud uploads before the desktop app quits (audit LIFE-14)', () => {
    const uploadedFiles = () => steam.cloudWrite.mock.calls
        .map(([file]) => file)
        .filter((file) => file !== 'cloud_manifest.json');

    it('sends a debounced upload at once instead of losing it with the page', async () => {
        const { manager, settings } = createManager();
        manager._registerEventHandlers();
        settings.musicVolume = 0.3;
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { dirtyKeys: ['musicVolume'] });
        expect(settingsWrites()).toHaveLength(0);
        await manager.flushPendingUploads();
        expect(settingsWrites()).toHaveLength(1);
        expect(JSON.parse(settingsWrites()[0][1]).settings.musicVolume).toBe(0.3);
        expect(manager.pendingUploads.size).toBe(0);
        expect(manager.flushTimer).toBeNull();
    });

    it('also sends what was queued while an upload was already running', async () => {
        const { manager } = createManager();
        let release;
        steam.cloudWrite.mockImplementation((file) => {
            if (file === 'settings.json' && settingsWrites().length === 1) {
                return new Promise((resolve) => { release = resolve; });
            }
            return Promise.resolve({ supported: true, success: true });
        });
        const running = manager.queueUpload('settings.json', { flush: true });
        await vi.waitFor(() => expect(release).toBeTypeOf('function'));
        manager.queueUpload('keybinds.json');
        const beforeQuit = manager.flushPendingUploads();
        release({ supported: true, success: true });
        await Promise.all([running, beforeQuit]);
        expect(uploadedFiles()).toEqual(['settings.json', 'keybinds.json']);
        expect(manager.pendingUploads.size).toBe(0);
    });
});

describe('changes to preferences while waiting for a collection refresh', () => {
    it('keeps a temporary Forest selection local when a saved collection is missing', () => {
        const settings = new SettingsManager();
        settings.update({ backgroundTheme: 'cinder-drift', musicTrack: 'CinderDrift' }, false);
        settings.save({ emitEvent: false });
        const themeCollection = { isUnlocked: (id) => id === 'forest' };
        sanitizeCollectionThemeSetting({ settingsManager: settings, themeCollection });
        const next = new SettingsManager();
        expect(next.load()).toMatchObject({ backgroundTheme: 'forest', musicTrack: 'EchoesOfTheSoul' });
        expect(next.takeStartupEdits()).toEqual([]);
    });

    it.each([true, false])('keeps a pending song through offline fallback and restart (owned %s)', async (grant) => {
        const settings = new SettingsManager();
        const choice = { musicTrack: 'CinderDrift', backgroundTheme: 'cinder-drift' };
        settings.update(choice);
        settings.save();
        const owned = new Set(['forest']);
        const themeCollection = {
            getThemeStatus: (themeId) => ({ themeId }),
            isUnlocked: (id) => owned.has(id),
            subscribe: () => () => {},
        };
        sanitizeCollectionThemeSetting({ settingsManager: settings, themeCollection });
        const next = new SettingsManager();
        const starter = { musicTrack: 'EchoesOfTheSoul', backgroundTheme: 'forest' };
        expect(next.load()).toMatchObject(starter);
        next.update({ musicVolume: 0.3 });
        next.save();
        if (grant) owned.add(choice.backgroundTheme);
        const manager = new SteamCloudSyncManager({ settingsManager: next, themeCollection });
        managers.push(manager);
        manager._registerEventHandlers();
        acknowledgeSettings(JSON.stringify({ settings: starter }));
        await manager._syncFile('settings.json', { files: {} });
        await manager.flushPendingUploads();
        expect(JSON.parse(settingsWrites()[0][1]).settings).toMatchObject({ ...choice, musicVolume: 0.3 });
        expect(next.get()).toMatchObject(grant ? choice : starter);
        expect(next.takeStartupEdits()).toEqual([]);
        manager.dispose();
    });

    it('uploads a deliberate music edit without replacing a world still waiting on its grant', async () => {
        const settings = new SettingsManager();
        const themeCollection = {
            getThemeStatus: (themeId) => ({ themeId }),
            isUnlocked: (id) => id === 'forest' || id === 'blood-moon',
            subscribe: () => () => {},
        };
        const manager = new SteamCloudSyncManager({ settingsManager: settings, themeCollection });
        managers.push(manager);
        const file = 'settings.json';
        manager._registerEventHandlers();
        markCloudRead(manager);
        const doc = JSON.stringify({ musicTrack: 'CinderDrift', backgroundTheme: 'cinder-drift' });
        acknowledgeSettings(doc);
        manager.preferenceCopies.set(file, doc);
        settings.update({ musicTrack: 'BloodMoon' });
        settings.save();
        await manager.flushPendingUploads();
        expect(JSON.parse(settingsWrites()[0][1]).settings).toMatchObject({
            musicTrack: 'BloodMoon', backgroundTheme: 'cinder-drift',
        });
        expect(settings.get()).toMatchObject({ musicTrack: 'BloodMoon', backgroundTheme: 'forest' });
        manager.dispose();
    });

    it.each(['before', 'after'])('keeps theme and song if unlocks arrive %s upload', async (stage) => {
        const settings = new SettingsManager();
        settings.save({ emitEvent: false });
        const original = settings.get();
        const owned = new Set(['forest']);
        const themeCollection = {
            getThemeStatus: (themeId) => ({ themeId }),
            isUnlocked: (themeId) => owned.has(themeId),
            subscribe: () => () => {},
        };
        const manager = new SteamCloudSyncManager({ settingsManager: settings, themeCollection });
        managers.push(manager);
        markCloudRead(manager);
        manager._registerEventHandlers();
        const file = 'settings.json';
        manager.preferenceCopies.set(file, JSON.stringify(manager._exportSettings()));
        const choice = { musicTrack: 'CinderDrift', backgroundTheme: 'cinder-drift' };
        let remote = JSON.stringify({ settings: choice });
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: name === file ? remote : null }));
        steam.cloudWrite.mockImplementation(async (name, data) => {
            if (name === file) remote = data;
            return { supported: true, success: true };
        });
        if (stage === 'before') owned.add(choice.backgroundTheme);
        const setVolume = async (musicVolume) => {
            settings.update({ musicVolume });
            settings.save();
            await manager.flushPendingUploads();
            if (stage === 'after') {
                expect(settings.get().musicTrack).toBe(original.musicTrack);
                expect(settings.get().backgroundTheme).toBe('forest');
            }
            expect(JSON.parse(remote).settings).toMatchObject({ ...choice, musicVolume });
        };
        await setVolume(0.2);
        await setVolume(0.3);
        owned.add(choice.backgroundTheme);
        await manager._syncFile(file, { files: { ...manager.manifest.files } });
        expect(new SettingsManager().load()).toMatchObject({ ...choice, musicVolume: 0.3 });
        manager.dispose();
    });
});

describe('upgrading with a whole keyboard layout still awaiting upload', () => {
    it.each(['before', 'after', 'restart'])('keeps prior edits when remapping %s cloud registration', async (stage) => {
        const file = 'keybinds.json';
        const old = new SettingsManager();
        old.update({ keyBindings: { moveLeft: 'j' } });
        old.save({ emitEvent: false });
        localStorage.setItem(STEAM_STORAGE_KEYS.CLOUD_PENDING, JSON.stringify({
            version: 1, files: { [file]: { queuedAt: 42, edits: ['keyBindings'] } },
        }));
        const start = (settings) => {
            const manager = new SteamCloudSyncManager({ settingsManager: settings });
            managers.push(manager);
            manager._registerEventHandlers();
            return manager;
        };
        let remote = JSON.stringify({ keyBindings: { moveLeft: 'ArrowLeft', moveRight: 'ArrowRight' } });
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: name === file ? remote : null }));
        steam.cloudWrite.mockImplementation(async (name, data) => {
            if (name === file) remote = data;
            return { supported: true, success: true };
        });
        let current = new SettingsManager();
        current.load();
        let manager = stage === 'before' ? null : start(current);
        current.update({ keyBindings: { moveRight: 'l' } });
        current.save();
        if (stage === 'restart') {
            manager.dispose();
            manager = null;
            current = new SettingsManager();
            current.load();
        }
        manager ||= start(current);
        await manager._syncFile(file, { files: {} });
        await manager.flushPendingUploads();
        const expected = { moveLeft: 'j', moveRight: 'l' };
        expect(JSON.parse(remote).keyBindings).toMatchObject(expected);
        expect(new SettingsManager().load().keyBindings).toMatchObject(expected);
        // Once the older layout is confirmed, a disjoint remote choice is safe again.
        const next = JSON.parse(remote);
        next.keyBindings.moveLeft = 'k';
        remote = JSON.stringify(next);
        current.update({ keyBindings: { moveRight: 'm' } });
        current.save();
        await manager.flushPendingUploads();
        expect(JSON.parse(remote).keyBindings).toMatchObject({ moveLeft: 'k', moveRight: 'm' });
        manager.dispose();
    });
});

describe('upgraded remaps confirmed while writing the old ledger is unavailable', () => {
    it.each([false, true])('retires the uploaded layout despite ledger lock %s', async (blocked) => {
        const file = 'keybinds.json';
        const ledger = STEAM_STORAGE_KEYS.CLOUD_PENDING;
        const settings = new SettingsManager();
        settings.update({ keyBindings: { moveLeft: 'j' } });
        settings.save({ emitEvent: false });
        localStorage.setItem(ledger, JSON.stringify({
            version: 1, files: { [file]: { queuedAt: 42, edits: ['keyBindings'] } },
        }));
        const start = (instance) => {
            const manager = new SteamCloudSyncManager({ settingsManager: instance });
            managers.push(manager);
            manager._registerEventHandlers();
            return manager;
        };
        const write = localStorage.setItem.getMockImplementation();
        let remote = JSON.stringify({ keyBindings: { moveLeft: 'ArrowLeft' } });
        let first = true;
        steam.cloudRead.mockImplementation(async (name) => ({ supported: true, data: name === file ? remote : null }));
        steam.cloudWrite.mockImplementation(async (name, data) => {
            if (name === file) {
                remote = data;
                if (first) {
                    first = false;
                    settings.update({ keyBindings: { moveRight: 'l' } });
                    settings.save();
                    if (blocked) {
                        localStorage.setItem.mockImplementation((key, value) => {
                            if (key === ledger) throw new Error('busy');
                            write(key, value);
                        });
                    }
                }
            }
            return { supported: true, success: true };
        });
        const manager = start(settings);
        await manager._syncFile(file, { files: {} });
        manager.dispose();
        localStorage.setItem.mockImplementation(write);
        const incoming = JSON.parse(remote);
        expect(incoming.keyBindings.moveLeft).toBe('j');
        incoming.keyBindings.moveLeft = 'k';
        remote = JSON.stringify(incoming);
        const next = new SettingsManager();
        next.load();
        const restarted = start(next);
        await restarted._syncFile(file, { files: {} });
        await restarted.flushPendingUploads();
        expect(JSON.parse(remote).keyBindings).toMatchObject({ moveLeft: 'k', moveRight: 'l' });
        restarted.dispose();
    });
});
