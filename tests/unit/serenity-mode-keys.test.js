import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import { SerenityMode } from '../../src/core/game-modes/SerenityMode.js';
import { controlSections, serenityPrompts } from '../../src/ui/serenity-mode/serenity-controls.js';
import { SerenityModeUi } from '../../src/ui/serenity-mode/serenity-mode-ui.js';
import { REST_FADE_MS } from '../../src/ui/serenity-mode/serenity-rest.js';
import { GamepadController } from '../../src/ui/gamepad-controller.js';

vi.mock('../../src/themes/base-theme.js', () => ({ setGlobalRenderScale: vi.fn() }));
vi.mock('../../src/ui/serenity-hub/SerenityHub.js', () => ({ SerenityHub: class {} }));

/**
 * Serenity Mode's keys: ← → change the theme (or, in a practice, its breathing world), ↑ ↓ the
 * music volume, , . the song, M mute, D drift; bare keys only, held keys repeat only for the
 * volume, the open Hub keeps its own keys, and while the rest veil is down any key only
 * brings the world back.
 */

let mode;
let ui;
let guide;
let bindings;

beforeEach(() => {
    bindings = {};
    guide = { isActive: false, isExternallyControlled: false, cycleTechnique: vi.fn() };
    vi.stubGlobal('window', { breathingIndicator: guide });
    vi.stubGlobal('document', { getElementById: () => null, body: { classList: { remove: vi.fn() } } });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    mode = new SerenityMode({ settingsManager: { get: () => ({ serenityKeyBindings: bindings }), update: vi.fn() } });
    mode.isRunning = true;
    mode.isActive = true;
    ui = {
        resting: false,
        stepWorld: vi.fn(),
        nudgeVolume: vi.fn(),
        stepSong: vi.fn(),
        toggleMute: vi.fn(),
        toggleDrift: vi.fn(),
        toggleEffects: vi.fn(),
        randomWorld: vi.fn(),
        toggleFullscreen: vi.fn(),
        wakeFromRest: vi.fn(() => true),
        notice: vi.fn(),
    };
    mode.ui = ui;
    mode.serenityHub = { isOpen: false, toggle: vi.fn(), toggleButtonHints: vi.fn() };
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const press = (key, extra = {}) => {
    const event = {
        key, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...extra,
    };
    mode._onKeyPress(event);
    return event;
};

it.each([false, true])('retires the hidden board resumed for Serenity unless reused (%s)', async (reused) => {
    const board = { gameState: null, scene: { setVisible: vi.fn(), resume: vi.fn(), stop: vi.fn() } };
    const phaserGame = { scene: { getScene: (key) => (key === 'BoardScene' ? board : null) } };
    const owner = new SerenityMode({ phaserGame });
    owner.isActive = true;
    owner._showPhaserThemeOnly();
    expect(board.scene.resume).toHaveBeenCalledOnce();
    if (reused) board.gameState = {};
    await owner.onDeactivate();
    await owner.onDeactivate();
    expect(board.scene.stop).toHaveBeenCalledTimes(reused ? 0 : 1);
});

describe('music through rest', () => {
    afterEach(() => { vi.useRealTimers(); });

    it.each(['playing', 'paused', 'paused during fade', 'early wake', 'leaving'])(
        'resumes only playback that went to sleep with the world (%s)',
        (phase) => {
            vi.useFakeTimers();
            window.dispatchEvent = vi.fn();
            document.getElementById = () => ({ classList: { toggle: vi.fn(), add: vi.fn(), remove: vi.fn() } });
            let playing = phase !== 'paused';
            const soundManager = {
                isMusicPlaying: () => playing,
                pauseAudioElement: vi.fn(() => { playing = false; }),
                resumeBackgroundMusic: vi.fn(),
                fadeMusicVolume: vi.fn(),
            };
            const view = new SerenityModeUi({ isRunning: true, deps: { soundManager } });
            Object.assign(view, {
                drift: { hold: vi.fn(), release: vi.fn() },
                restVeil: { dim: vi.fn(), wake: vi.fn() },
                wakeLock: { acquire: vi.fn(), release: vi.fn() },
                syncCover: vi.fn(),
                refresh: vi.fn(),
            });
            view.beginRest();
            vi.advanceTimersByTime(REST_FADE_MS - 1);
            if (phase === 'paused during fade') playing = false;
            if (phase !== 'early wake') vi.advanceTimersByTime(1);
            expect(view.wakeFromRest({ quiet: phase === 'leaving' })).toBe(true);
            expect(view.wakeFromRest()).toBe(false);
            vi.advanceTimersByTime(REST_FADE_MS);
            expect(soundManager.pauseAudioElement).toHaveBeenCalledTimes(phase === 'early wake' ? 0 : 1);
            expect(soundManager.resumeBackgroundMusic).toHaveBeenCalledTimes(phase === 'playing' ? 1 : 0);
            expect(vi.getTimerCount()).toBe(0);
        },
    );
});

describe('Serenity keys', () => {
    it('change the theme with the arrows, and keep the page from scrolling', () => {
        const event = press('ArrowRight');
        press('ArrowLeft');
        expect(ui.stepWorld.mock.calls).toEqual([[1], [-1]]);
        expect(event.preventDefault).toHaveBeenCalled();
    });

    it('change the breathing world instead while a practice is open, and nothing in a session', () => {
        guide.isActive = true;
        press('ArrowRight');
        expect(guide.cycleTechnique).toHaveBeenCalledWith(1);
        guide.isExternallyControlled = true;
        press('ArrowLeft');
        expect(guide.cycleTechnique).toHaveBeenCalledTimes(1);
        expect(ui.stepWorld).not.toHaveBeenCalled();
    });

    it('play the music: volume, songs, mute, and drift', () => {
        press('ArrowUp');
        press('ArrowDown');
        press(',');
        press('.');
        press('m');
        press('D');
        press('b');
        expect(ui.nudgeVolume.mock.calls).toEqual([[1], [-1]]);
        expect(ui.stepSong.mock.calls).toEqual([[-1], [1]]);
        expect(ui.toggleMute).toHaveBeenCalledOnce();
        expect(ui.toggleDrift).toHaveBeenCalledOnce();
        expect(ui.randomWorld).toHaveBeenCalledOnce();
    });

    it('open and close the effects tray with E (from the keyboard, focus moves into it)', () => {
        press('e');
        press('E');
        expect(ui.toggleEffects.mock.calls).toEqual([[{ fromKey: true }], [{ fromKey: true }]]);
    });

    it('leave the effects to the Hub while it is open', () => {
        mode.serenityHub.isOpen = true;
        press('e');
        expect(ui.toggleEffects).not.toHaveBeenCalled();
    });

    it('leave Q and E to the open Hub\'s tabs, even bound to its own keys (pass 2, N4)', () => {
        bindings.toggleFullscreen = 'e';
        bindings.toggleHub = 'q';
        mode.serenityHub.isOpen = true;
        press('e');
        press('Q');
        expect(ui.toggleFullscreen).not.toHaveBeenCalled();
        expect(mode.serenityHub.toggle).not.toHaveBeenCalled();
        mode.serenityHub.isOpen = false;
        press('e');
        press('q');
        expect(ui.toggleFullscreen).toHaveBeenCalledOnce();
        expect(mode.serenityHub.toggle).toHaveBeenCalledOnce();
    });

    it('repeat while held only for the volume', () => {
        press('ArrowRight', { repeat: true });
        press('h', { repeat: true });
        press('ArrowUp', { repeat: true });
        expect(ui.stepWorld).not.toHaveBeenCalled();
        expect(mode.serenityHub.toggle).not.toHaveBeenCalled();
        expect(ui.nudgeVolume).toHaveBeenCalledOnce();
    });

    it('are bare keys: Ctrl+F, Alt+H and typing in a field belong elsewhere', () => {
        press('f', { ctrlKey: true });
        press('h', { altKey: true });
        press('d', { target: { closest: (selector) => (selector.includes('input') ? {} : null) } });
        expect(ui.toggleFullscreen).not.toHaveBeenCalled();
        expect(mode.serenityHub.toggle).not.toHaveBeenCalled();
        expect(ui.toggleDrift).not.toHaveBeenCalled();
    });

    it('leave the open Hub its arrows, but still close it and go full screen', () => {
        mode.serenityHub.isOpen = true;
        press('ArrowRight');
        press('m');
        press('h');
        press('f');
        expect(ui.stepWorld).not.toHaveBeenCalled();
        expect(ui.toggleMute).not.toHaveBeenCalled();
        expect(mode.serenityHub.toggle).toHaveBeenCalledOnce();
        expect(ui.toggleFullscreen).toHaveBeenCalledOnce();
    });

    it('only wake the world while it rests, even Escape', () => {
        ui.resting = true;
        press('Escape');
        press('ArrowRight');
        expect(ui.wakeFromRest).toHaveBeenCalledTimes(2);
        expect(ui.stepWorld).not.toHaveBeenCalled();
    });

    it('follow the player\'s own bindings', () => {
        bindings.nextTheme = 'n';
        press('n');
        press('ArrowRight');
        expect(ui.stepWorld.mock.calls).toEqual([[1]]);
    });

    it('name a breathing world chosen with the guide closed, and how to begin it', () => {
        guide.techniques = { 'ocean-tide': { name: 'Ocean Tide' } };
        guide.cycleTechnique.mockImplementation(() => { guide.currentTechnique = 'ocean-tide'; });
        press('t');
        expect(ui.notice).toHaveBeenCalledWith('Ocean Tide · Space to begin');
    });
});

describe('Serenity on a controller', () => {
    function setup({ resting = false } = {}) {
        vi.spyOn(performance, 'now').mockReturnValue(10000);
        vi.stubGlobal('window', {});
        vi.stubGlobal('document', { body: { classList: { contains: (name) => name === 'serenity-mode' } } });
        const controller = new GamepadController();
        const callbacks = {
            isHubOpen: () => false,
            stepWorld: vi.fn(),
            sessionPrimary: vi.fn(),
            toggleHub: vi.fn(),
            isResting: () => resting,
            wakeFromRest: vi.fn(),
        };
        controller.enableSerenityMode(callbacks);
        const gamepad = {
            buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
            axes: [0, 0, 0, 0],
        };
        return { controller, callbacks, gamepad };
    }

    it('enters with the stick, then gives the dock the D-pad until it releases focus', () => {
        const { controller, callbacks, gamepad } = setup();
        const poll = () => controller.processGamepadInput(gamepad, 0);
        callbacks.moveDock = vi.fn();
        callbacks.nextBreathingTechnique = vi.fn();
        gamepad.axes[0] = 0.9;
        poll();
        poll();
        callbacks.isNavigating = () => true;
        gamepad.axes[0] = 0;
        poll();
        gamepad.buttons[13].pressed = true;
        poll();
        gamepad.buttons[13].pressed = false;
        gamepad.buttons[14].pressed = true;
        poll();
        callbacks.isNavigating = () => false;
        poll();
        expect(callbacks.moveDock.mock.calls).toEqual([['right'], ['down'], ['left']]);
        expect(callbacks.stepWorld).not.toHaveBeenCalled();
        expect(callbacks.nextBreathingTechnique).not.toHaveBeenCalled();
    });

    it('keeps Start, View and X behind the controls card and consumes a held Back', () => {
        const { controller, callbacks, gamepad } = setup();
        const poll = () => controller.processGamepadInput(gamepad, 0);
        controller.toggleSettings = vi.fn();
        callbacks.toggleBreathing = vi.fn();
        callbacks.sessionBack = vi.fn();
        let card = false;
        callbacks.controlsOpen = () => card;
        callbacks.toggleHints = () => { card = !card; };
        gamepad.buttons[3].pressed = true;
        poll();
        poll();
        expect(card).toBe(true);
        gamepad.buttons[3].pressed = false;
        for (const index of [9, 8, 2, 1]) {
            gamepad.buttons[index].pressed = true;
            poll();
            poll();
            gamepad.buttons[index].pressed = false;
            poll();
        }
        expect(card).toBe(false);
        expect(callbacks.sessionBack).not.toHaveBeenCalled();
        expect(callbacks.toggleHub).not.toHaveBeenCalled();
        expect(controller.toggleSettings).not.toHaveBeenCalled();
        expect(callbacks.toggleBreathing).not.toHaveBeenCalled();
    });

    it('uses Start only to wake a sleeping screen', () => {
        const { controller, callbacks, gamepad } = setup({ resting: true });
        controller.toggleSettings = vi.fn();
        gamepad.buttons[9].pressed = true;
        controller.processGamepadInput(gamepad, 0);
        callbacks.isResting = () => false;
        controller.processGamepadInput(gamepad, 0);
        expect(callbacks.wakeFromRest).toHaveBeenCalledOnce();
        expect(controller.toggleSettings).not.toHaveBeenCalled();
    });

    it('changes the theme with the D-pad\'s left and right, once per press', () => {
        const { controller, callbacks, gamepad } = setup();
        gamepad.buttons[15].pressed = true;
        controller.processGamepadInput(gamepad, 0);
        controller.processGamepadInput(gamepad, 0);
        gamepad.buttons[15].pressed = false;
        gamepad.buttons[14].pressed = true;
        controller.processGamepadInput(gamepad, 0);
        expect(callbacks.stepWorld.mock.calls).toEqual([[1], [-1]]);
    });

    it('wakes a resting world with any button and does nothing else', () => {
        const { controller, callbacks, gamepad } = setup({ resting: true });
        gamepad.buttons[8].pressed = true; // View: the Hub's button
        controller.processGamepadInput(gamepad, 0);
        expect(callbacks.wakeFromRest).toHaveBeenCalledOnce();
        expect(callbacks.toggleHub).not.toHaveBeenCalled();
        // Awake now, the held View still does nothing until it is let go.
        callbacks.isResting = () => false;
        controller.processGamepadInput(gamepad, 0);
        expect(callbacks.toggleHub).not.toHaveBeenCalled();
        gamepad.buttons[8].pressed = false;
        controller.processGamepadInput(gamepad, 0);
        gamepad.buttons[8].pressed = true;
        controller.processGamepadInput(gamepad, 0);
        expect(callbacks.toggleHub).toHaveBeenCalledOnce();
    });
});

describe('Serenity prompts and focus', () => {
    it('follows the most recent input and re-reads both binding maps', () => {
        const settings = { serenityKeyBindings: {}, serenityGamepadBindings: {} };
        const deps = {
            settingsManager: { get: () => settings },
            gamepadController: {
                getConnectionStatus: () => ({ controller1: { connected: true } }),
                padButtonLabel: (i) => `pad-${i}`,
            },
        };
        expect(serenityPrompts(deps, 'keyboard').cap('toggleEffects')).toBe('E');
        settings.serenityKeyBindings = { toggleEffects: 'r', toggleControlHints: 'k' };
        const keys = serenityPrompts(deps, 'keyboard');
        expect(keys.cap('toggleControlHints')).toBe('K');
        expect(controlSections(keys)[0][1]).toContainEqual([['R'], 'Show or hide Effects']);
        settings.serenityGamepadBindings = { toggleBreathing: 4, confirmSelection: 3, closeHub: 0 };
        const pad = serenityPrompts(deps, 'gamepad');
        expect(pad.cap('toggleBreathing')).toBe('pad-4');
        expect(controlSections(pad)[0][1][0][0]).toEqual(['L stick', 'pad-3']);
        expect(controlSections(pad)[1][1]).toContainEqual([['pad-0'], 'End the guide']);
        window.matchMedia = () => ({ matches: true });
        expect(serenityPrompts(deps, 'pointer').cap('toggleBreathing')).toBe('');
    });

    it('never queues a covered tray during a practice over the theme', () => {
        const view = new SerenityModeUi(mode);
        guide.isActive = true;
        guide.isOverTheme = true;
        view.effectsTray = { open: vi.fn() };
        const notice = { classList: { toggle: vi.fn(), add: vi.fn() } };
        document.getElementById = () => notice;
        vi.useFakeTimers();
        try {
            view.openEffects();
            expect(view.effectsTray.open).not.toHaveBeenCalled();
            expect(notice.textContent).toMatch(/End the guide/);
        } finally {
            vi.clearAllTimers();
            vi.useRealTimers();
        }
    });

    it('keeps the same column when moving between rows of the phone dock', () => {
        const view = new SerenityModeUi(mode);
        const tile = (offsetTop) => ({ offsetTop, focus: vi.fn() });
        const buttons = [tile(0), tile(0), tile(53), tile(53)];
        view.bar = { dock: { querySelectorAll: () => buttons }, effectsChip: buttons[1], announce: vi.fn() };
        view.movePad('right');
        expect(buttons[1].focus).toHaveBeenCalledOnce();
        document.activeElement = buttons[1];
        view.movePad('down');
        expect(buttons[3].focus).toHaveBeenCalledOnce();
        document.activeElement = buttons[2];
        view.movePad('up');
        expect(buttons[0].focus).toHaveBeenCalledOnce();
    });

    it('enters the dock on Tab and keeps Tab in a standalone guide', () => {
        const view = new SerenityModeUi(mode);
        const tile = () => ({ getClientRects: () => [1], focus: vi.fn() });
        const breathe = tile();
        view.bar = { dock: { querySelectorAll: () => [breathe] }, announce: vi.fn() };
        view.activity = vi.fn();
        document.querySelector = () => null;
        const tab = { key: 'Tab', preventDefault: vi.fn() };
        view.navigateKeyboard(tab);
        expect(breathe.focus).toHaveBeenCalledOnce();
        guide.isActive = true;
        guide.placeButton = tile();
        guide.endButton = tile();
        view.navigateKeyboard(tab);
        expect(guide.placeButton.focus).toHaveBeenCalledOnce();
        document.activeElement = guide.placeButton;
        view.navigateKeyboard({ ...tab, shiftKey: true });
        expect(guide.endButton.focus).toHaveBeenCalledOnce();
    });
});
