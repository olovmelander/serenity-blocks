/**
 * How keyboard and pad players move through the menus (UI audit 2026-11-30, pass 2):
 * - N1 a focused select's Keystone list takes the pad (A opens, ▲▼ walk, A picks, B closes);
 * - N2 the first press on the main menu focuses the highlighted mode without stepping on;
 * - N7 ▼ from the last mode reaches the dock, ◀▶ walk it, ▲ goes back to the mode list;
 * - N4 the open Hub's tabs are LB / RB (and Q / E) whatever Serenity binds there;
 * - N5 the Hub opens on its tab; N8 an empty Records tab opens on its Play;
 * - item 7: B ends a breathing practice the Hub started outside Serenity Mode.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { GamepadController } from '../../src/ui/gamepad-controller.js';
import { SpatialNavigation } from '../../src/ui/spatial-navigation.js';
import { dockButtons, dockStep, firstFocusCard } from '../../src/ui/main-menu/menu-walk.js';
import { createBreathingGuidePadControls } from '../../src/ui/effects/breathing/breathing-guide-pad.js';
import { hubTabKey } from '../../src/ui/serenity-hub/hub-tab-keys.js';
import { SHEETS, getSheetInitialFocus } from '../../src/ui/sheet-input.js';

const BUTTON = {
    A: 0, B: 1, X: 2, LB: 4, RB: 5, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
};

function makePad() {
    return {
        index: 0,
        id: 'pad',
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
}

function hold(pad, ...indices) {
    pad.buttons.forEach((button, index) => {
        button.pressed = indices.includes(index);
        button.value = button.pressed ? 1 : 0;
    });
}

/** A node with what the menu code reads: classes, focus, containment, visibility. */
function node(id, classes = [], extra = {}) {
    const classSet = new Set(classes);
    const element = {
        id,
        dataset: {},
        offsetParent: {},
        classList: {
            add: (...names) => names.forEach((name) => classSet.add(name)),
            remove: (...names) => names.forEach((name) => classSet.delete(name)),
            contains: (name) => classSet.has(name),
        },
        children: [],
        getAttribute: () => null,
        setAttribute: () => {},
        matches: () => false,
        contains(other) {
            return other === element || element.children.some((child) => child === other || child.contains?.(other));
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        focus: vi.fn(() => { globalThis.document.activeElement = element; }),
        click: vi.fn(),
        scrollIntoView: vi.fn(),
        ...extra,
    };
    return element;
}

function stubPage({ activeElement = null, elements = {} } = {}) {
    const body = node('body');
    const doc = {
        body,
        activeElement: activeElement || body,
        addEventListener() {},
        removeEventListener() {},
        hasFocus: () => true,
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: (id) => elements[id] || null,
    };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
        addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    return doc;
}

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('N1: a select\'s list takes the pad', () => {
    function setup() {
        const list = {
            open: false,
            isOpen() { return this.open; },
            open_: null,
            move: vi.fn(),
            pick: vi.fn(function pick() { this.open = false; }),
            close: vi.fn(function close() { this.open = false; }),
        };
        list.open_ = vi.fn(() => { list.open = true; });
        const api = {
            isOpen: () => list.open, open: list.open_, move: list.move, pick: list.pick.bind(list), close: list.close.bind(list),
        };
        const select = node('graphics-quality', [], {
            matches: (selector) => selector === 'select',
            _cosmicSelect: api,
        });
        stubPage({ activeElement: select });
        vi.stubGlobal('navigator', { getGamepads: () => [] });
        const controller = new GamepadController();
        const pad = makePad();
        const poll = (...buttons) => {
            hold(pad, ...buttons);
            controller.processMenuNavigation(pad, 0);
        };
        return {
            controller, poll, list, api,
        };
    }

    it('opens the Keystone list on A (no slate pad overlay), walks it, picks with A and closes with B', () => {
        const { controller, poll, list, api } = setup();
        const navigate = vi.spyOn(controller, 'navigateMenu');
        const tabs = vi.spyOn(controller, 'switchMainTab');
        poll(BUTTON.A);
        expect(api.open).toHaveBeenCalledOnce();
        expect(controller.selectEditState).toBeUndefined();
        poll();
        poll(BUTTON.DOWN);
        poll();
        poll(BUTTON.UP);
        poll();
        expect(list.move.mock.calls).toEqual([[1], [-1]]);
        // Sideways and the shoulders wait while the list is open; nothing walks off it.
        poll(BUTTON.LEFT);
        poll(BUTTON.RB);
        poll();
        expect(navigate).not.toHaveBeenCalled();
        expect(tabs).not.toHaveBeenCalled();
        poll(BUTTON.B);
        expect(list.close).toHaveBeenCalledOnce();
        expect(list.open).toBe(false);
        poll();
        poll(BUTTON.A);
        poll();
        poll(BUTTON.A);
        expect(list.pick).toHaveBeenCalledOnce();
    });

    it('has no inline-styled select overlay left in the controller', () => {
        const { controller } = setup();
        for (const name of ['enterSelectEditMode', 'exitSelectEditMode', 'createSelectOverlay', 'moveSelectHighlight']) {
            expect(controller[name], name).toBeUndefined();
        }
    });
});

describe('N2 / N7: the main menu on the pad', () => {
    function menu() {
        const cards = ['single', 'infinity', 'odyssey'].map((mode) => node(`${mode}-card-btn`, ['game-mode-card']));
        cards.forEach((card) => {
            const focus = card.focus;
            card.focus = vi.fn(() => {
                cards.forEach((other) => other.classList.remove('is-current'));
                card.classList.add('is-current');
                focus();
            });
        });
        cards[1].classList.add('is-current');
        const dock = ['Serenity Hub', 'Records', 'Replays', 'Settings'].map((label) => node(label, ['sb-dock__btn']));
        const start = node('start-modal', ['modal', 'visible'], {
            querySelectorAll: (selector) => (selector === '.sb-dock .sb-dock__btn' ? dock : []),
        });
        start.children.push(...cards, ...dock);
        stubPage({ elements: { 'start-modal': start } });
        const pad = makePad();
        vi.stubGlobal('navigator', { getGamepads: () => [pad] });
        vi.spyOn(SpatialNavigation, 'findNextElement').mockImplementation((from, direction) => {
            const at = cards.indexOf(from);
            if (at < 0) return null;
            if (direction === 'down') return cards[at + 1] || null;
            if (direction === 'up') return cards[at - 1] || null;
            return null;
        });
        const controller = new GamepadController();
        controller.gameModeCards = cards;
        controller.gameModeSelectionEnabled = true;
        const press = (...buttons) => {
            hold(pad, ...buttons);
            controller.processGameModeSelection(pad, 0);
            hold(pad);
            controller.processGameModeSelection(pad, 0);
        };
        return {
            controller, cards, dock, press,
        };
    }

    it('focuses the highlighted mode on the first press and only then steps', () => {
        const { cards, press } = menu();
        press(BUTTON.DOWN);
        expect(document.activeElement).toBe(cards[1]);
        press(BUTTON.DOWN);
        expect(document.activeElement).toBe(cards[2]);
    });

    it('goes down from the last mode into the dock, along it, and back up to the mode list', () => {
        const { cards, dock, press } = menu();
        cards[2].focus();
        press(BUTTON.DOWN);
        expect(document.activeElement).toBe(dock[0]);
        press(BUTTON.LEFT);
        expect(document.activeElement).toBe(dock[0]);
        press(BUTTON.RIGHT);
        press(BUTTON.RIGHT);
        expect(document.activeElement).toBe(dock[2]);
        press(BUTTON.UP);
        expect(document.activeElement).toBe(cards[2]);
    });
});

describe('menu-walk', () => {
    it('walks the dock and stops at its ends; up goes to the mode the menu shows', () => {
        const dock = ['a', 'b', 'c'];
        expect(dockStep('a', 'left', { dock, modeCard: 'card' })).toBeNull();
        expect(dockStep('a', 'right', { dock, modeCard: 'card' })).toBe('b');
        expect(dockStep('c', 'right', { dock, modeCard: 'card' })).toBeNull();
        expect(dockStep('b', 'up', { dock, modeCard: 'card' })).toBe('card');
        expect(dockStep('b', 'down', { dock, modeCard: 'card' })).toBeNull();
        expect(dockStep('x', 'up', { dock, modeCard: 'card' })).toBeNull();
    });

    it('starts on the shown mode, or the first that can be played', () => {
        const disabled = new Set(['online']);
        const isDisabled = (card) => disabled.has(card);
        expect(firstFocusCard(['single', 'online', 'odyssey'], 'odyssey', isDisabled)).toBe('odyssey');
        expect(firstFocusCard(['online', 'single'], 'online', isDisabled)).toBe('single');
        expect(firstFocusCard(['single'], null, isDisabled)).toBe('single');
    });

    it('lists only the dock buttons that show', () => {
        const shown = { checkVisibility: () => true };
        const hidden = { checkVisibility: () => false };
        expect(dockButtons({ querySelectorAll: () => [shown, hidden] })).toEqual([shown]);
        expect(dockButtons(null)).toEqual([]);
    });
});

describe('N4: the open Hub\'s tabs are LB / RB and Q / E', () => {
    function hub(serenityGamepadBindings = {}) {
        stubPage();
        vi.stubGlobal('window', {
            addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
            settingsManager: { get: () => ({ serenityGamepadBindings }) },
        });
        vi.stubGlobal('navigator', { getGamepads: () => [] });
        const controller = new GamepadController();
        const callbacks = {
            open: true,
            isHubOpen() { return this.open; },
            switchTabLeft: vi.fn(),
            switchTabRight: vi.fn(),
            previousTrack: vi.fn(),
            nextTrack: vi.fn(),
            toggleBreathing: vi.fn(),
            navigate: vi.fn(),
            confirmSelection: vi.fn(),
            closeHub: vi.fn(),
        };
        controller.enableSerenityMode(callbacks);
        const pad = makePad();
        const press = (...buttons) => {
            hold(pad, ...buttons);
            controller.processSerenityModeInput(pad, 0);
            hold(pad);
            controller.processSerenityModeInput(pad, 0);
        };
        return { callbacks, press };
    }

    it('switch tabs on LB and RB with the default bindings, and change songs only with the Hub closed', () => {
        const { callbacks, press } = hub();
        press(BUTTON.LB);
        press(BUTTON.RB);
        expect(callbacks.switchTabLeft).toHaveBeenCalledOnce();
        expect(callbacks.switchTabRight).toHaveBeenCalledOnce();
        expect(callbacks.previousTrack).not.toHaveBeenCalled();
        callbacks.open = false;
        press(BUTTON.LB);
        expect(callbacks.previousTrack).toHaveBeenCalledOnce();
        expect(callbacks.switchTabLeft).toHaveBeenCalledOnce();
    });

    it('keep LB and RB as the tabs when the song buttons are rebound, and hold back what is bound there', () => {
        // Songs on X / Y, the breathing guide on LB: in the Hub, LB is a tab and nothing else.
        const { callbacks, press } = hub({ previousTrack: BUTTON.X, nextTrack: 3, toggleBreathing: BUTTON.LB });
        press(BUTTON.X);
        expect(callbacks.switchTabLeft).not.toHaveBeenCalled();
        expect(callbacks.previousTrack).not.toHaveBeenCalled();
        press(BUTTON.LB);
        expect(callbacks.switchTabLeft).toHaveBeenCalledOnce();
        expect(callbacks.toggleBreathing).not.toHaveBeenCalled();
    });

    it('take Q and E as tabs, but not while typing, repeating or with a modifier', () => {
        expect(hubTabKey({ key: 'e' })).toBe('ArrowRight');
        expect(hubTabKey({ key: 'Q' })).toBe('ArrowLeft');
        expect(hubTabKey({ key: 'e', repeat: true })).toBeNull();
        expect(hubTabKey({ key: 'e', ctrlKey: true })).toBeNull();
        expect(hubTabKey({ key: 'w' })).toBeNull();
        const field = { closest: (selector) => (selector.includes('input:not') ? field : null) };
        expect(hubTabKey({ key: 'e', target: field })).toBeNull();
    });
});

describe('item 7: the breathing guide on a pad outside Serenity Mode', () => {
    function guidePad({ serenity = false } = {}) {
        const guide = {
            isActive: true, backAction: vi.fn(), primaryAction: vi.fn(), cycleTechnique: vi.fn(),
        };
        const controller = {
            pollCount: 0,
            previousStates: [{}],
            waitingForStartRelease: [false],
            serenityShortcutsLive: () => serenity,
            claimMenuAction: () => true,
            isAxisNegative: () => false,
            isAxisPositive: () => false,
            toggleSettings: vi.fn(),
            getMenuHubButton: () => 8,
            processMenuHubButton: vi.fn(),
            latchAllHeld: vi.fn(),
        };
        const controls = createBreathingGuidePadControls(controller, { getGuide: () => guide });
        const pad = makePad();
        const poll = (...buttons) => {
            controller.pollCount += 1;
            hold(pad, ...buttons);
            return controls.process(pad, 0);
        };
        return {
            guide, controller, poll,
        };
    }

    it('ends a practice on B, changes its world on ◀ ▶, answers a session on A, and opens Settings on Start', () => {
        const { guide, controller, poll } = guidePad();
        expect(poll()).toBe(true); // takes the pad
        poll(BUTTON.B);
        expect(guide.backAction).toHaveBeenCalledOnce();
        poll();
        poll(BUTTON.RIGHT);
        poll(BUTTON.LEFT);
        expect(guide.cycleTechnique.mock.calls).toEqual([[1], [-1]]);
        poll(BUTTON.A);
        expect(guide.primaryAction).toHaveBeenCalledOnce();
        poll();
        poll(BUTTON.START);
        expect(controller.toggleSettings).toHaveBeenCalledOnce();
        // Whatever is held waits for its release in the next owner (the menu, the game).
        expect(controller.latchAllHeld).toHaveBeenCalled();
    });

    it('lets a button held as it takes the pad (the A that pressed Begin) wait for its release', () => {
        const { guide, controller, poll } = guidePad();
        poll(BUTTON.A, BUTTON.B);
        poll(BUTTON.A, BUTTON.B);
        expect(guide.primaryAction).not.toHaveBeenCalled();
        expect(guide.backAction).not.toHaveBeenCalled();
        // Another owner had the pad for a while (the Hub over the guide): the B that closed it waits.
        controller.pollCount += 5;
        poll(BUTTON.B);
        expect(guide.backAction).not.toHaveBeenCalled();
    });

    it('stands aside when no guide is up, and in Serenity Mode (its own bindings route there)', () => {
        const serenity = guidePad({ serenity: true });
        expect(serenity.poll(BUTTON.B)).toBe(false);
        const idle = guidePad();
        idle.guide.isActive = false;
        expect(idle.poll(BUTTON.B)).toBe(false);
        expect(idle.guide.backAction).not.toHaveBeenCalled();
    });
});

describe('N8: Records opens on an empty tab\'s Play', () => {
    it('prefers the empty state\'s primary button over Close', () => {
        const sheet = SHEETS.find((entry) => entry.name === 'highScores');
        const play = { checkVisibility: () => true };
        const close = { checkVisibility: () => true };
        const element = {
            querySelectorAll: (selector) => ({ '.hs-empty__play': [play], '#close-high-scores': [close] })[selector] || [],
        };
        expect(sheet.focus.indexOf('.hs-empty__play')).toBeLessThan(sheet.focus.indexOf('#close-high-scores'));
        expect(getSheetInitialFocus(sheet, element)).toBe(play);
    });
});
