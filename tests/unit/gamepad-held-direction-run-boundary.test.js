/**
 * A held direction repeats until its release is seen, and the switch between play and the menus
 * wipes the states a release is seen against. A direction held into the results sheet went on
 * repeating through the next run with nothing held, until that direction was tapped.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GamepadController } from '../../src/ui/gamepad-controller.js';
import { advancePlayerInputTick, createPlayerInputState } from '../../src/core/player-input-state.js';

const DPAD_DOWN = 13;
const DPAD_LEFT = 14;
const FRAME_MS = 16;

function harness() {
    const pad = {
        index: 0,
        id: 'test pad',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });

    const actions = {
        move: vi.fn(() => true),
        rotate: vi.fn(),
        softDrop: vi.fn(() => true),
        hardDrop: vi.fn(),
        togglePause: vi.fn(),
    };
    const controller = new GamepadController();
    controller.enabled = true;
    controller.gamepads[0] = pad;
    controller.connected[0] = true;
    controller.setGameActions(actions);

    const hold = (...buttons) => {
        pad.buttons.forEach((button, index) => {
            button.pressed = buttons.includes(index);
            button.value = button.pressed ? 1 : 0;
        });
        controller.poll();
    };
    let now = 1000;
    const play = (ms, ...buttons) => {
        controller.advanceGameplayInput(now);
        for (let spent = 0; spent < ms; spent += FRAME_MS) {
            now += FRAME_MS;
            hold(...buttons);
            controller.advanceGameplayInput(now);
        }
    };
    return { actions, controller, pad, hold, play };
}

describe('a pad direction across the end of a run', () => {
    let sheetVisible;

    beforeEach(() => {
        sheetVisible = false;
        const sheet = {
            classList: { contains: (name) => name === 'visible' && sheetVisible },
            dataset: {},
        };
        vi.stubGlobal('requestAnimationFrame', () => 0);
        vi.stubGlobal('cancelAnimationFrame', () => {});
        vi.stubGlobal('window', {
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => {},
        });
        vi.stubGlobal('CustomEvent', class {});
        vi.stubGlobal('document', {
            addEventListener: () => {},
            removeEventListener: () => {},
            querySelector: () => null,
            querySelectorAll: () => [],
            getElementById: (id) => (id === 'game-over-modal' ? sheet : null),
            body: { classList: { contains: () => false, add() {}, remove() {} } },
            activeElement: { matches: () => false, click() {} },
            hasFocus: () => true,
        });
        vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    /** Held at the top-out, released on the sheet, then the menu and a new run from a card. */
    function endRunHolding(direction, { actions, controller, hold }) {
        hold(direction);
        sheetVisible = true;
        hold(direction);
        hold(direction);
        hold();
        sheetVisible = false;
        controller.enableMenuNavigation();
        hold();
        controller.disableGameModeSelection();
        controller.disableMenuNavigation();
        vi.clearAllMocks();
        return actions;
    }

    it.each([
        ['soft drop', DPAD_DOWN, 'softDrop'],
        ['move', DPAD_LEFT, 'move'],
    ])('leaves no %s repeating in the next run', (_name, direction, action) => {
        const pad = harness();

        const actions = endRunHolding(direction, pad);
        pad.play(2000);

        expect(actions[action]).not.toHaveBeenCalled();
    });

    it.each([false, true])('stops repeating on a missed disconnect (fixed %s)', (fixed) => {
        const { controller, hold, actions } = harness();
        const state = { simFrame: 0, playerInput: createPlayerInputState() };
        if (fixed) {
            controller.setFixedTickInputAdapter({
                resolveGameState: () => state,
                isEnabled: ({ playerIndex }) => playerIndex === 0,
            });
        }
        const advance = (frame) => {
            controller.advanceGameplayInput(frame * FRAME_MS);
            advancePlayerInputTick(state.playerInput, { tick: frame, emit: actions.softDrop });
            state.simFrame = frame;
        };
        hold(DPAD_DOWN);
        advance(1);
        expect(actions.softDrop).toHaveBeenCalledOnce();
        vi.stubGlobal('navigator', { getGamepads: () => [null] });
        for (let frame = 2; frame <= 60; frame += 1) {
            controller.poll();
            advance(frame);
        }
        expect(actions.softDrop).toHaveBeenCalledOnce();
        expect(controller.connected[0]).toBe(false);
    });

    it('frees stale slots before assigning replacements and preserves other seats', () => {
        const { controller, pad } = harness();
        const other = { ...pad, index: 1, id: 'other' };
        const replacement = { ...pad, index: 2, id: 'replacement' };
        controller.assignGamepadToSlot(other);
        vi.stubGlobal('navigator', { getGamepads: () => [null, other, replacement] });
        controller.rescan();
        expect(controller.gamepads.slice(0, 2)).toEqual([replacement, other]);
        expect(controller.connected).toEqual([true, true, false, false]);
    });

    it.each(['event', 'poll'])('waits for held buttons on index reuse via %s', (route) => {
        const {
            controller, actions, pad, hold,
        } = harness();
        hold(DPAD_LEFT);
        const replacement = { ...pad, id: 'replacement' };
        replacement.buttons[1].pressed = true;
        vi.stubGlobal('navigator', { getGamepads: () => [replacement] });
        if (route === 'event') {
            controller.onGamepadDisconnected({ gamepad: pad });
            controller.onGamepadConnected({ gamepad: replacement });
        }
        controller.poll();
        controller.poll();
        expect(actions.hardDrop).not.toHaveBeenCalled();
        expect(controller.dasState[0].left.active).toBe(false);
        controller.onGamepadDisconnected({ gamepad: pad });
        expect(controller.gamepads[0]).toBe(replacement);
        replacement.buttons[1].pressed = false;
        controller.poll();
        replacement.buttons[1].pressed = true;
        controller.poll();
        expect(actions.hardDrop).toHaveBeenCalledOnce();
    });

    it.each(['poll', 'late event', 'rescan'])('rearms the same pad model on index reuse via %s', (route) => {
        const { controller, actions, pad, hold } = harness();
        controller.enable();
        hold(DPAD_LEFT);
        expect(controller.dasState[0].left.active).toBe(true);
        pad.connected = false;
        const next = {
            ...pad, connected: true, buttons: pad.buttons.map(() => ({ pressed: false, value: 0 })),
        };
        next.buttons[1].pressed = true;
        vi.stubGlobal('navigator', { getGamepads: () => [next] });
        if (route === 'rescan') controller.checkConnectedGamepads();
        if (route === 'late event') {
            controller.onGamepadConnected({ gamepad: next });
            controller.onGamepadDisconnected({ gamepad: pad });
        }
        controller.poll();
        controller.poll();
        expect(actions.hardDrop).not.toHaveBeenCalled();
        expect(controller.connected[0]).toBe(true);
        expect(controller.pollInterval).not.toBeNull();
        expect(controller.gamepads[0]).toBe(next);
        expect(controller.dasState[0].left.active).toBe(false);
        next.buttons[1].pressed = false;
        controller.poll();
        next.buttons[1].pressed = true;
        controller.poll();
        expect(actions.hardDrop).toHaveBeenCalledOnce();
        controller.destroy();
    });

    it('keeps player two in their seat through 500 reconnects with player one absent', () => {
        const { controller, pad } = harness();
        let other = { ...pad, index: 1, connected: true };
        vi.stubGlobal('navigator', { getGamepads: () => [null, other] });
        controller.assignGamepadToSlot(other);
        controller.handleSlotDisconnect(0);
        for (let i = 0; i < 500; i++) {
            const previous = other;
            previous.connected = false;
            other = { ...previous, connected: true };
            if (i % 2 === 0) controller.onGamepadConnected({ gamepad: other });
            else controller.poll();
            controller.onGamepadDisconnected({ gamepad: previous });
            expect(controller.gamepads[0]).toBeNull();
            expect(controller.gamepads[1]).toBe(other);
            expect(controller.connected).toEqual([false, true, false, false]);
        }
        controller.destroy();
    });

    it('never applies pre-poll stall time to a newly discovered press', () => {
        const { controller, hold, actions } = harness();
        controller.dasDelay = 80;
        controller.softDropInterval = 30;
        controller.advanceGameplayInput(1000);
        const clock = vi.spyOn(performance, 'now').mockReturnValue(1294);
        hold(DPAD_LEFT, DPAD_DOWN);
        clock.mockReturnValue(1300);
        controller.advanceGameplayInput(1300);
        expect(actions.move).toHaveBeenCalledTimes(1);
        expect(actions.softDrop).toHaveBeenCalledTimes(1);
        controller.advanceGameplayInput(1324);
        expect(actions.softDrop).toHaveBeenCalledTimes(2);
        controller.advanceGameplayInput(1374);
        expect(actions.move).toHaveBeenCalledTimes(2);
    });

    it('stops repeating as soon as the results sheet is up, even while still held', () => {
        const pad = harness();
        pad.hold(DPAD_LEFT);
        pad.play(300, DPAD_LEFT);
        expect(pad.actions.move.mock.calls.length).toBeGreaterThan(1);

        sheetVisible = true;
        pad.hold(DPAD_LEFT);
        pad.actions.move.mockClear();
        pad.play(1000, DPAD_LEFT);

        expect(pad.actions.move).not.toHaveBeenCalled();
    });

    it('stops a repeat left running when a menu takes over from play', () => {
        const pad = harness();
        pad.hold(DPAD_LEFT);
        pad.controller.enableMenuNavigation();
        pad.controller.disableMenuNavigation();
        pad.actions.move.mockClear();

        pad.hold();
        pad.play(1000);

        expect(pad.actions.move).not.toHaveBeenCalled();
    });

    it('still repeats a direction the player presses in the new run', () => {
        const pad = harness();
        endRunHolding(DPAD_LEFT, pad);

        pad.play(600, DPAD_LEFT);

        expect(pad.actions.move.mock.calls.length).toBeGreaterThan(1);
    });

    it('still repeats through ordinary play', () => {
        const pad = harness();

        pad.play(600, DPAD_DOWN);

        expect(pad.actions.softDrop.mock.calls.length).toBeGreaterThan(1);
    });
});
