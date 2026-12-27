import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    cancelSettingsCapture,
    handleGamepadBinding,
    initializeSettingsUI,
    SettingsManager,
    startKeyboardBindingCapture,
} from '../../src/ui/settings.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';

function createNode(id) {
    const node = new EventTarget();
    const classes = new Set();
    node.id = id;
    node.value = '';
    node.textContent = '';
    node.classList = {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
    };
    node.style = {};
    return node;
}

function setupDocument(nodes = []) {
    const document = new EventTarget();
    document.getElementById = (id) => nodes.find((node) => node.id === id) || null;
    document.querySelector = () => null;
    document.querySelectorAll = (selector) => (selector.includes('input[type="range"]')
        ? nodes.filter((node) => node.id === 'music-volume') : []);
    vi.stubGlobal('document', document);
    return document;
}

let managers;
beforeEach(() => {
    vi.useFakeTimers();
    managers = [];
    const store = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (key) => store.get(key) || null,
        setItem: vi.fn((key, value) => store.set(key, value)),
    });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('navigator', { getGamepads: vi.fn(() => []) });
});
afterEach(() => {
    managers.forEach((manager) => manager.dispose());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});
function managerWithBaseline() {
    const manager = new SettingsManager();
    manager.save({ emitEvent: false });
    localStorage.setItem.mockClear();
    managers.push(manager);
    return manager;
}

describe('settings read recovery', () => {
    it('retries before saving, restoring unrelated controls and reporting just the edits made offline', () => {
        const old = managerWithBaseline();
        old.update({ reduceFlashing: true, dasDelay: 99, keyBindings: { moveLeft: 'j' } }, false);
        old.save({ emitEvent: false });
        const read = vi.spyOn(localStorage, 'getItem');
        const unavailable = () => { throw new Error('profile temporarily unavailable'); };
        read.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.setItem.mockClear();
        const current = new SettingsManager();
        current.load();
        expect(current.hasPersistedSettings()).toBe(true);
        current.update({ musicVolume: 0.2 });
        current.get().keyBindings.moveRight = 'l';
        expect(current.save()).toBe(false);
        expect(localStorage.setItem).not.toHaveBeenCalled();
        const preview = vi.fn();
        window.addEventListener('settingsChanged', preview);
        expect(current.flushPendingSave()).toBe(true);
        expect(preview.mock.calls[0][0].detail.reduceFlashing).toBe(true);
        expect(current.takeStartupEdits().sort()).toEqual(['keyBindings', 'musicVolume']);
        expect(new SettingsManager().load()).toMatchObject({
            reduceFlashing: true,
            dasDelay: 99,
            musicVolume: 0.2,
            keyBindings: { moveLeft: 'j', moveRight: 'l' },
        });
    });

    it.each(['{', 'null', '[]', 'false', '{"schemaVersion":99}', '{"controllerLayoutVersion":99}'])(
        'preserves unsupported storage verbatim through silent and explicit saves (%s)',
        (raw) => {
            const manager = new SettingsManager();
            vi.spyOn(console, 'error').mockImplementation(() => {});
            localStorage.setItem(manager.STORAGE_KEY, raw);
            localStorage.setItem.mockClear();
            manager.load();
            manager.update({ musicVolume: 0.25 });
            expect(manager.save({ emitEvent: false })).toBe(false);
            expect(manager.save()).toBe(false);
            expect(localStorage.setItem).not.toHaveBeenCalled();
            expect(localStorage.getItem(manager.STORAGE_KEY)).toBe(raw);
            expect(manager.takeStartupEdits()).toEqual([]);
        },
    );
});

describe('live settings and coalesced persistence', () => {
    const policy = { renderScale: 0.9, qualityTier: 'Medium', targetFrameRate: 120 };

    it('keeps automatic desktop adjustments local when idle', () => {
        const manager = managerWithBaseline();
        const emit = vi.spyOn(eventBus, 'emit');
        manager.persistDesktopPolicy(policy);
        expect(emit).not.toHaveBeenCalled();
        expect(new SettingsManager().load()).toMatchObject({
            renderScale: 0.9, effectQuality: 'Medium', targetFrameRate: 120,
        });
    });

    it('lets the slider finish when resolution stabilizes mid-drag', () => {
        const manager = managerWithBaseline();
        manager.update({ musicVolume: 0.1 });
        manager.scheduleSave();
        vi.advanceTimersByTime(160);
        manager.persistDesktopPolicy(policy);
        expect(localStorage.setItem).not.toHaveBeenCalled();
        manager.update({ musicVolume: 0.2 });
        vi.advanceTimersByTime(20);
        expect(localStorage.setItem).toHaveBeenCalledTimes(1);
        const next = new SettingsManager();
        expect(next.load()).toMatchObject({ musicVolume: 0.2, renderScale: 0.9 });
        expect(next.takeStartupEdits()).toEqual(['musicVolume']);
    });

    it('retains a failed input timing edit during an automatic display save', () => {
        const manager = managerWithBaseline();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        localStorage.setItem.mockImplementationOnce(() => { throw new Error('locked'); });
        manager.update({ dasDelay: 131 });
        expect(manager.save()).toBe(false);
        manager.persistDesktopPolicy(policy);
        const next = new SettingsManager();
        expect(next.load()).toMatchObject({ dasDelay: 131, renderScale: 0.9 });
        expect(next.takeStartupEdits()).toEqual(['dasDelay']);
    });

    it('shows the active accessibility, timing and sound settings without replaying input', () => {
        const manager = managerWithBaseline();
        const nodes = Object.fromEntries([
            'reduce-flashing', 'reduced-motion', 'music-volume', 'music-volume-value',
            'das-delay', 'das-delay-value', 'das-interval', 'das-interval-value', 'sfx-set', 'key-moveLeft',
        ].map((id) => [id, createNode(id)]));
        setupDocument(Object.values(nodes));
        const slider = nodes['das-delay'];
        slider.style.setProperty = vi.fn();
        slider.min = '0';
        slider.max = '300';
        const sound = vi.fn();
        initializeSettingsUI(manager, { onSoundSetChange: sound });
        manager.update({
            reduceFlashing: true,
            reducedMotion: true,
            dasDelay: 98,
            dasInterval: 23,
            soundSet: 'Retro',
            keyBindings: { moveLeft: 'j' },
        });
        expect(nodes['reduce-flashing'].checked).toBe(true);
        expect(nodes['reduced-motion'].checked).toBe(true);
        expect(nodes['sfx-set'].value).toBe('Retro');
        expect(nodes['key-moveLeft'].textContent).toBe('J');
        expect(String(slider.value)).toBe('98');
        expect(nodes['das-delay-value'].textContent).toBe('98');
        expect(slider.style.setProperty).toHaveBeenLastCalledWith('--sb-fill', '32.7%');

        manager.update({ reduceFlashing: false, reducedMotion: false, dasInterval: 0 }, false);
        window.dispatchEvent(new CustomEvent('modalShown', { detail: { modalName: 'settings' } }));
        expect(nodes['reduce-flashing'].checked).toBe(false);
        expect(nodes['reduced-motion'].checked).toBe(false);
        expect(nodes['das-interval-value'].textContent).toBe('0');
        expect(sound).not.toHaveBeenCalled();
        expect(localStorage.setItem).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps an active binding capture visible while remote controls update', () => {
        const manager = managerWithBaseline();
        const tile = createNode('key-moveLeft');
        setupDocument([tile]);
        initializeSettingsUI(manager, {});
        startKeyboardBindingCapture(tile, manager);
        const prompt = tile.textContent;
        manager.update({ keyBindings: { moveLeft: 'j' } });
        expect(tile.textContent).toBe(prompt);
        cancelSettingsCapture(manager);
        expect(tile.textContent).toBe('J');
        manager.dispose();
        manager.update({ keyBindings: { moveLeft: 'k' } });
        expect(tile.textContent).toBe('J');
    });

    it('keeps default bindings intact when a binding is mutated after resetting settings', () => {
        const manager = managerWithBaseline();
        const keyboardDefault = manager.get().keyBindings.moveLeft;
        const gamepadDefault = manager.get().gamepadBindings.moveLeft;
        manager.reset();
        const { keyBindings, gamepadBindings } = manager.get();
        try {
            keyBindings.moveLeft = 'j';
            gamepadBindings.moveLeft = 10;
            manager.save();

            const fresh = new SettingsManager();
            expect(fresh.get().keyBindings.moveLeft).toBe(keyboardDefault);
            expect(fresh.get().gamepadBindings.moveLeft).toBe(gamepadDefault);
            manager.reset();
            expect(manager.get().keyBindings.moveLeft).toBe(keyboardDefault);
            expect(manager.get().gamepadBindings.moveLeft).toBe(gamepadDefault);
        } finally {
            keyBindings.moveLeft = keyboardDefault;
            gamepadBindings.moveLeft = gamepadDefault;
        }
    });

    it('applies every preview immediately, retains binding identity, and persists one final value', () => {
        const manager = managerWithBaseline();
        const bindings = manager.get().keyBindings;
        const previews = [];
        window.addEventListener('settingsChanged', (event) => previews.push(event.detail));
        const saved = [];
        const unsubscribe = eventBus.on(EVENTS.SETTINGS_CHANGED, (event) => saved.push(event));
        for (const volume of [0.2, 0.4, 0.7]) {
            manager.update({ musicVolume: volume });
            manager.scheduleSave();
            vi.advanceTimersByTime(40);
        }
        expect(manager.get().musicVolume).toBe(0.7);
        expect(manager.get().keyBindings).toBe(bindings);
        expect(previews).toEqual([{ musicVolume: 0.2 }, { musicVolume: 0.4 }, { musicVolume: 0.7 }]);
        expect(localStorage.setItem).not.toHaveBeenCalled();
        vi.advanceTimersByTime(180);
        expect(localStorage.setItem).toHaveBeenCalledTimes(1);
        expect(saved[0].dirtyKeys).toEqual(['musicVolume']);
        expect(saved[0].categories).toEqual(['settings']);
        expect(JSON.parse(localStorage.getItem(manager.STORAGE_KEY)).musicVolume).toBe(0.7);
        manager.update({ musicVolume: 0.7 });
        manager.save();
        expect(previews).toHaveLength(3);
        expect(localStorage.setItem).toHaveBeenCalledTimes(1);
        expect(saved).toHaveLength(1);
        unsubscribe();
    });

    it('flushes the final slider value on change, modal close, pagehide and disposal without duplicate gains', () => {
        const manager = managerWithBaseline();
        const slider = createNode('music-volume');
        const value = createNode('music-volume-value');
        setupDocument([slider, value]);
        const callbacks = { onMusicVolumeChange: vi.fn() };
        initializeSettingsUI(manager, callbacks);
        slider.value = '35';
        slider.dispatchEvent(new Event('input'));
        expect(manager.get().musicVolume).toBe(0.35);
        expect(localStorage.setItem).not.toHaveBeenCalled();
        slider.dispatchEvent(new Event('change'));
        expect(JSON.parse(localStorage.getItem(manager.STORAGE_KEY)).musicVolume).toBe(0.35);
        slider.value = '48';
        slider.dispatchEvent(new Event('input'));
        window.dispatchEvent(new CustomEvent('modalHidden', { detail: { modalName: 'settings' } }));
        expect(JSON.parse(localStorage.getItem(manager.STORAGE_KEY)).musicVolume).toBe(0.48);
        slider.value = '59';
        slider.dispatchEvent(new Event('input'));
        window.dispatchEvent(new Event('pagehide'));
        expect(JSON.parse(localStorage.getItem(manager.STORAGE_KEY)).musicVolume).toBe(0.59);
        slider.value = '64';
        slider.dispatchEvent(new Event('input'));
        manager.dispose();
        expect(JSON.parse(localStorage.getItem(manager.STORAGE_KEY)).musicVolume).toBe(0.64);
        expect(callbacks.onMusicVolumeChange).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        slider.value = '70';
        slider.dispatchEvent(new Event('input'));
        expect(manager.get().musicVolume).toBe(0.64);
    });

    it('retains explicit save semantics for direct binding mutations and suppresses cloud events when requested', () => {
        const manager = managerWithBaseline();
        const emit = vi.spyOn(eventBus, 'emit');
        manager.get().keyBindings.moveLeft = 'j';
        manager.save();
        expect(emit.mock.calls[0][1].dirtyKeys).toEqual(['keyBindings']);
        manager.update({ musicVolume: 0.25 });
        manager.scheduleSave();
        manager.save({ emitEvent: false });
        expect(emit).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });
});

describe('single settings capture session', () => {
    it.each([true, false])('retires binding capture on denied gamepad access (at open %s)', (atOpen) => {
        const manager = managerWithBaseline();
        setupDocument();
        const tile = createNode('gamepad-moveLeft');
        const initial = manager.get().gamepadBindings.moveLeft;
        const deny = () => { throw new DOMException('Denied', 'SecurityError'); };
        if (atOpen) navigator.getGamepads.mockImplementation(deny);
        const cancel = handleGamepadBinding(tile, manager);
        if (!atOpen) {
            expect(tile.classList.contains('listening')).toBe(true);
            navigator.getGamepads.mockImplementation(deny);
            vi.advanceTimersByTime(60);
        }
        expect(tile.classList.contains('listening')).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        expect(manager.get().gamepadBindings.moveLeft).toBe(initial);
        expect(() => cancel()).not.toThrow();
    });

    it('cancels replaced gamepad polling and only binds the current control', () => {
        const manager = managerWithBaseline();
        setupDocument();
        const first = createNode('gamepad-moveLeft');
        const second = createNode('gamepad-moveRight');
        handleGamepadBinding(first, manager);
        expect(vi.getTimerCount()).toBe(2);
        handleGamepadBinding(second, manager);
        expect(first.classList.contains('listening')).toBe(false);
        expect(vi.getTimerCount()).toBe(2);
        // L3: free in the defaults (Home, 16, stays a menu button and is not taken).
        navigator.getGamepads.mockReturnValue([{ buttons: Array.from({ length: 17 }, (_, index) => ({
            pressed: index === 10, value: index === 10 ? 1 : 0,
        })) }]);
        vi.advanceTimersByTime(50);
        expect(manager.get().gamepadBindings.moveRight).toBe(10);
        expect(manager.get().gamepadBindings.moveLeft).not.toBe(10);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('removes keyboard listeners on replacement, timeout, modal close and disposal', () => {
        const manager = managerWithBaseline();
        const document = setupDocument();
        initializeSettingsUI(manager, {});
        const first = createNode('key-moveLeft');
        const second = createNode('key-moveRight');
        startKeyboardBindingCapture(first, manager);
        startKeyboardBindingCapture(second, manager);
        const press = () => {
            const event = new Event('keydown', { cancelable: true });
            event.key = 'j';
            document.dispatchEvent(event);
        };
        press();
        expect(manager.get().keyBindings.moveRight).toBe('j');
        expect(manager.get().keyBindings.moveLeft).not.toBe('j');
        expect(vi.getTimerCount()).toBe(0);
        const update = vi.spyOn(manager, 'update');
        startKeyboardBindingCapture(first, manager);
        vi.advanceTimersByTime(10000);
        press();
        expect(update).not.toHaveBeenCalled();
        startKeyboardBindingCapture(first, manager);
        window.dispatchEvent(new CustomEvent('modalHidden', { detail: { modalName: 'settings' } }));
        press();
        expect(update).not.toHaveBeenCalled();
        handleGamepadBinding(first, manager);
        startKeyboardBindingCapture(second, manager);
        expect(vi.getTimerCount()).toBe(1);
        manager.dispose();
        press();
        expect(update).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
        cancelSettingsCapture(manager);
    });
});

describe('binding choices during a failed profile read', () => {
    it.each([
        ['keyBindings', 'moveLeft', 'moveRight', 'j'],
        ['keyBindings', 'moveRight', 'moveLeft', 'j'],
        ['player2KeyBindings', 'moveLeft', 'moveRight', 'j'],
        ['gamepadBindings', 'moveLeft', 'moveRight', 4],
        ['player2GamepadBindings', 'moveLeft', 'moveRight', 4],
        ['serenityKeyBindings', 'toggleHub', 'nextTheme', 'j'],
    ])('keeps the new %s assignment over the old %s action', (field, oldAction, action, value) => {
        const old = managerWithBaseline();
        old.update({ [field]: { [oldAction]: value } }, false);
        old.save({ emitEvent: false });
        const read = vi.spyOn(localStorage, 'getItem');
        const unavailable = () => { throw new Error('busy'); };
        read.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const settings = new SettingsManager();
        settings.load();
        settings.update({ [field]: { [action]: value } });
        expect(settings.save()).toBe(false);
        expect(settings.flushPendingSave()).toBe(true);
        const layout = new SettingsManager().load()[field];
        expect(layout[action]).toBe(value);
        expect(Object.values(layout).filter((button) => button === value)).toHaveLength(1);
    });
});
