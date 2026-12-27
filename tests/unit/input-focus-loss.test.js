import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/constants.js';
import { advancePlayerInputTick, createPlayerInputState } from '../../src/core/player-input-state.js';
import { InputController, setupKeyboardControls } from '../../src/ui/controls.js';
import { installFocusPause } from '../../src/ui/focus-pause.js';
import { GamepadController } from '../../src/ui/gamepad-controller.js';

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function harness(fixed) {
    const pad = {
        index: 0,
        id: 'pad',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    let runtime;
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
        electronAPI: { onRuntimeEvent: (fn) => { runtime = fn; } },
    }));
    vi.stubGlobal('document', Object.assign(new EventTarget(), {
        hidden: false,
        hasFocus: () => true,
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { classList: { contains: () => false, add() {}, remove() {} } },
    }));
    const commands = [];
    const actions = {
        softDrop: () => commands.push('softDrop'),
        hardDrop: () => commands.push('hardDrop'),
    };
    const keyboard = new InputController();
    const controller = new GamepadController();
    setupKeyboardControls(keyboard, DEFAULT_SETTINGS, actions);
    controller.initialize();
    controller.setGameActions(actions);
    controller.enable();
    const state = { playerInput: createPlayerInputState(), simFrame: 0 };
    if (fixed) {
        const adapter = { resolveGameState: () => state, isEnabled: ({ playerIndex }) => playerIndex === 0 };
        keyboard.setFixedTickInputAdapter(adapter);
        controller.setFixedTickInputAdapter(adapter);
    }
    const openSettingsMenu = vi.fn();
    const cleanupHandlers = [];
    installFocusPause({
        inputController: keyboard,
        gamepadController: controller,
        gameModeManager: {
            getCurrentModeId: () => 'online-multiplayer',
            getCurrentMode: () => ({ isRunning: true }),
        },
        cleanupHandlers,
        openSettingsMenu,
    });
    const advance = () => {
        state.simFrame += 1;
        keyboard.updateDAS(16);
        controller.advanceGameplayInput(state.simFrame * 16);
        advancePlayerInputTick(state.playerInput, {
            tick: state.simFrame,
            emit: (command) => commands.push(command.action),
        });
    };
    const poll = (...indices) => {
        pad.buttons.forEach((button, index) => {
            button.pressed = indices.includes(index);
            button.value = button.pressed ? 1 : 0;
        });
        controller.poll();
        advance();
    };
    const focus = (focused) => runtime({ type: 'window-focus-changed', focused });
    const dispose = () => {
        cleanupHandlers.forEach((off) => off());
        controller.destroy();
        keyboard.cleanup();
    };
    return {
        commands, keyboard, poll, focus, advance, openSettingsMenu, dispose,
    };
}

describe.each([false, true])('losing focus when play continues (fixed %s)', (fixed) => {
    it.each(['visibilitychange', 'blur'])('releases the pad on %s even with no background poll', (reason) => {
        const {
            commands, poll, advance, dispose,
        } = harness(fixed);
        poll(13); // soft drop
        if (reason === 'blur') window.dispatchEvent(new Event('blur'));
        else {
            document.hidden = true;
            document.dispatchEvent(new Event('visibilitychange'));
        }
        for (let frame = 0; frame < 60; frame += 1) advance();
        expect(commands).toEqual(['softDrop']);
        document.hidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
        poll(1); // B was pressed in another window
        poll(1);
        expect(commands).toEqual(['softDrop']);
        poll();
        poll(1);
        expect(commands).toEqual(['softDrop', 'hardDrop']);
        dispose();
    });

    it('releases both devices on desktop minimize without pausing an online game', () => {
        const {
            commands, keyboard, focus, poll, openSettingsMenu, dispose,
        } = harness(fixed);
        const down = { code: 'ArrowDown', key: 'ArrowDown' };
        keyboard.handleKeyDown(down);
        poll();
        focus(false); // Electron, no browser blur or visibilitychange
        for (let frame = 0; frame < 60; frame += 1) poll(1);
        expect(commands).toEqual(['softDrop']);
        expect(openSettingsMenu).not.toHaveBeenCalled();
        focus(true);
        keyboard.handleKeyDown({ ...down, repeat: true });
        poll(1);
        poll(1);
        expect(commands).toEqual(['softDrop']);
        poll();
        keyboard.handleKeyDown(down); // keyup happened elsewhere
        poll();
        expect(commands).toEqual(['softDrop', 'softDrop']);
        dispose();
    });
});
