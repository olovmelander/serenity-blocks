import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsManager } from '../../src/ui/settings.js';

const STORAGE_KEY = 'serenityBlocksSettings';
const GAMEPLAY_ACTIONS = [
    'moveLeft',
    'moveRight',
    'rotateRight',
    'rotateLeft',
    'flip',
    'softDrop',
    'hardDrop',
];

function createLocalStorageMock() {
    const store = new Map();
    return {
        getItem(key) {
            return store.has(key) ? store.get(key) : null;
        },
        setItem(key, value) {
            store.set(key, String(value));
        },
        removeItem(key) {
            store.delete(key);
        },
        clear() {
            store.clear();
        },
    };
}

describe('SettingsManager keybinding sanitization', () => {
    beforeEach(() => {
        globalThis.localStorage = createLocalStorageMock();
    });

    afterEach(() => {
        delete globalThis.localStorage;
    });

    it('leaves every action reachable after each possible single binding conflict', () => {
        for (const [layout, defaults] of Object.entries(new SettingsManager().get())) {
            if (!layout.endsWith('Bindings')) continue;
            const actions = Object.keys(defaults);
            for (const edited of actions) {
                for (const owner of actions) {
                    if (edited === owner) continue;
                    const manager = new SettingsManager();
                    manager.update({ [layout]: { [edited]: defaults[owner] } }, false);
                    const values = Object.values(manager.get()[layout]);
                    const label = [layout, edited, owner].join(' ');
                    expect(new Set(values), label).toEqual(new Set(Object.values(defaults)));
                    for (const other of actions) {
                        if (other !== owner && other !== edited) {
                            expect(manager.get()[layout][other]).toBe(defaults[other]);
                        }
                    }
                }
            }
        }
    });

    it('reserves unaffected assignments and free defaults before filling a chain of collisions', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            keyBindings: {
                moveLeft: 'ArrowRight', moveRight: ' ', rotateRight: 'Space', flip: 'Z',
            },
            gamepadBindings: {
                moveLeft: 1, moveRight: 9, rotateRight: 8, hardDrop: 1, pause: 0,
            },
        }));
        const settings = new SettingsManager().load();
        expect(settings.keyBindings).toMatchObject({
            moveLeft: 'ArrowRight',
            moveRight: 'Space',
            rotateRight: 'ArrowUp',
            rotateLeft: 'z',
            flip: 'a',
            hardDrop: 'ArrowLeft',
        });
        expect(settings.gamepadBindings).toMatchObject({
            moveLeft: 1, moveRight: 15, rotateRight: 0, hardDrop: 14, pause: 9,
        });
        expect(new SettingsManager().load()).toEqual(settings);
    });

    it('repairs invalid repeat times from storage and updates while retaining instant repeat', () => {
        const invalid = { dasDelay: -1, dasInterval: 1e-20, softDropInterval: '0' };
        const defaults = { dasDelay: 120, dasInterval: 40, softDropInterval: 50 };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(invalid));
        const manager = new SettingsManager();
        expect(manager.load()).toMatchObject(defaults);
        expect(JSON.parse(localStorage.getItem(STORAGE_KEY))).toMatchObject(defaults);

        const instant = { dasDelay: 167, dasInterval: 0, softDropInterval: 0 };
        manager.update(instant);
        expect(manager.get()).toMatchObject(instant);
        manager.update({ dasDelay: Infinity, dasInterval: NaN, softDropInterval: 1e-20 });
        expect(manager.get()).toMatchObject(defaults);
    });

    it('sanitizes legacy Serenity keybind fields on load and persists cleaned settings', () => {
        const seeded = {
            keyBindings: {
                moveLeft: 'j',
                nextTrack: 'Shift',
                randomTheme: 'b',
                toggleFullscreen: 'f',
                togglePause: 'p',
            },
            player2KeyBindings: {
                moveRight: 'l',
                nextTrack: 'Shift',
            },
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));

        const manager = new SettingsManager();
        const loaded = manager.load();

        expect(loaded.keyBindings.moveLeft).toBe('j');
        expect(loaded.player2KeyBindings.moveRight).toBe('l');
        expect(loaded.keyBindings.nextTrack).toBeUndefined();
        expect(loaded.keyBindings.randomTheme).toBeUndefined();
        expect(loaded.keyBindings.toggleFullscreen).toBeUndefined();
        expect(loaded.keyBindings.togglePause).toBeUndefined();
        expect(loaded.player2KeyBindings.nextTrack).toBeUndefined();
        expect(Object.keys(loaded.keyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());
        expect(Object.keys(loaded.player2KeyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());

        const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY));
        expect(persisted.keyBindings.nextTrack).toBeUndefined();
        expect(persisted.keyBindings.randomTheme).toBeUndefined();
        expect(persisted.keyBindings.toggleFullscreen).toBeUndefined();
        expect(persisted.keyBindings.togglePause).toBeUndefined();
        expect(persisted.player2KeyBindings.nextTrack).toBeUndefined();
        expect(Object.keys(persisted.keyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());
        expect(Object.keys(persisted.player2KeyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());
    });

    it('sanitizes unknown keybinding fields during update', () => {
        const manager = new SettingsManager();

        manager.update({
            keyBindings: {
                moveLeft: 'j',
                nextTrack: 'Shift',
                randomTheme: 'b',
            },
            player2KeyBindings: {
                moveRight: 'l',
                toggleFullscreen: 'f',
            },
        }, false);

        const updated = manager.get();
        expect(updated.keyBindings.moveLeft).toBe('j');
        expect(updated.player2KeyBindings.moveRight).toBe('l');
        expect(updated.keyBindings.nextTrack).toBeUndefined();
        expect(updated.keyBindings.randomTheme).toBeUndefined();
        expect(updated.player2KeyBindings.toggleFullscreen).toBeUndefined();
        expect(Object.keys(updated.keyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());
        expect(Object.keys(updated.player2KeyBindings).sort()).toEqual([...GAMEPLAY_ACTIONS].sort());
    });

    it('removes stale unknown bindings even when update does not include keyBindings', () => {
        const manager = new SettingsManager();
        manager.settings.keyBindings = {
            ...manager.settings.keyBindings,
            nextTrack: 'Shift',
        };
        manager.settings.player2KeyBindings = {
            ...manager.settings.player2KeyBindings,
            randomTheme: 'b',
        };

        manager.update({ musicVolume: 0.4 }, false);
        const updated = manager.get();

        expect(updated.keyBindings.nextTrack).toBeUndefined();
        expect(updated.player2KeyBindings.randomTheme).toBeUndefined();
        expect(updated.musicVolume).toBe(0.4);
    });
});
