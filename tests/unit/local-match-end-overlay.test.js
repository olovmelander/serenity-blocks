import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

// The shared viewport broadcast (src/utils/viewport.js) stands in for raw window resize
// listeners, which the architecture fitness ratchet forbids.
const bus = vi.hoisted(() => ({ subs: new Map() }));
vi.mock('../../src/events/event-bus.js', () => ({
    EVENTS: { VIEWPORT_RESIZED: 'viewportResized' },
    eventBus: {
        on(name, handler) {
            bus.subs.set(name, [...(bus.subs.get(name) || []), handler]);
            return () => bus.subs.set(name, (bus.subs.get(name) || []).filter((h) => h !== handler));
        },
    },
}));

// Just what the results overlay touches: one element, its two buttons, window listeners.
function fakeElement() {
    const classes = new Set();
    const buttons = new Map();
    return {
        id: '',
        className: '',
        innerHTML: '',
        style: { setProperty: vi.fn() },
        classList: {
            add: (...names) => names.forEach((name) => classes.add(name)),
            contains: (name) => classes.has(name),
        },
        setAttribute: vi.fn(),
        addEventListener: vi.fn(),
        querySelector(selector) {
            if (!buttons.has(selector)) buttons.set(selector, { addEventListener: vi.fn(), focus: vi.fn() });
            return buttons.get(selector);
        },
        querySelectorAll: () => [],
        remove: vi.fn(),
    };
}

function setup() {
    const listeners = new Map();
    const overlay = fakeElement();
    vi.stubGlobal('document', {
        body: { appendChild: vi.fn() },
        createElement: () => overlay,
        getElementById: () => null,
    });
    vi.stubGlobal('window', {
        addEventListener: (type, handler) => listeners.set(type, [...(listeners.get(type) || []), handler]),
        removeEventListener: (type, handler) => listeners.set(type, (listeners.get(type) || []).filter((h) => h !== handler)),
        matchMedia: () => ({ matches: true }),
    });
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const emit = (type, detail) => (listeners.get(type) || []).forEach((handler) => handler({ detail }));
    return { overlay, listeners, emit };
}

const PLAYERS = [
    {
        name: 'Ada', color: '#f5aed0', isWinner: true, score: 900, frags: 7,
    },
    {
        name: 'Bot 2', color: '#94c8ff', isWinner: false, score: 400, frags: 2,
    },
];

describe('local versus results overlay', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        bus.subs.clear();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('leaves with the results when anything else brings back the main menu', async () => {
        const { overlay, listeners, emit } = setup();
        const onMainMenu = vi.fn();
        const onPlayAgain = vi.fn();
        const { showLocalMatchEnd } = await import('../../src/ui/local-match-end-overlay.js');
        showLocalMatchEnd({
            title: 'Ada wins', winCondition: 'First to 7 frags', players: PLAYERS, onPlayAgain, onMainMenu,
        });

        // Another sheet over the results is not the menu.
        emit('modalShown', { modalName: 'settings' });
        expect(overlay.classList.contains('is-leaving')).toBe(false);

        emit('modalShown', { modalName: 'start' });
        expect(overlay.classList.contains('is-leaving')).toBe(true);
        vi.runAllTimers();
        expect(overlay.remove).toHaveBeenCalledTimes(1);
        // The menu is already up: neither choice runs again.
        expect(onMainMenu).not.toHaveBeenCalled();
        expect(onPlayAgain).not.toHaveBeenCalled();
        expect(listeners.get('modalShown')).toEqual([]);
    });

    it('says there is more below, measured on scroll and the viewport broadcast only', async () => {
        const { overlay, listeners } = setup();
        const classes = new Set();
        const area = {
            scrollTop: 0,
            clientHeight: 700,
            scrollHeight: 900,
            listeners: {},
            classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
            addEventListener(type, handler, options) { this.listeners[type] = { handler, options }; },
        };
        const query = overlay.querySelector.bind(overlay);
        overlay.querySelector = (selector) => (selector === '.match-end-scroll-area' ? area : query(selector));
        const frames = [];
        vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
        const { showLocalMatchEnd } = await import('../../src/ui/local-match-end-overlay.js');
        showLocalMatchEnd({
            title: 'Ada wins', winCondition: 'First to 7 frags', players: PLAYERS, onPlayAgain: vi.fn(), onMainMenu: vi.fn(),
        });
        expect(overlay.innerHTML).toContain('<div class="lme-more" aria-hidden="true">');
        frames.forEach((frame) => frame(0));
        expect(classes.has('has-more')).toBe(true);
        expect(area.listeners.scroll.options).toEqual({ passive: true });
        area.scrollTop = 200;
        area.listeners.scroll.handler();
        expect(classes.has('has-more')).toBe(false);
        // A smaller window makes the table run on again: the viewport broadcast re-measures.
        expect(listeners.get('resize')).toBeUndefined();
        expect(bus.subs.get('viewportResized')).toHaveLength(1);
        area.clientHeight = 500;
        bus.subs.get('viewportResized')[0]();
        expect(classes.has('has-more')).toBe(true);
        overlay.querySelector('#return-to-menu-btn').addEventListener.mock.calls[0][1]();
        expect(bus.subs.get('viewportResized')).toEqual([]);
    });

    it('stops listening once a choice on the results has been made', async () => {
        const { overlay, listeners } = setup();
        const onMainMenu = vi.fn();
        const { showLocalMatchEnd } = await import('../../src/ui/local-match-end-overlay.js');
        showLocalMatchEnd({
            title: 'Ada wins', winCondition: 'First to 7 frags', players: PLAYERS, onPlayAgain: vi.fn(), onMainMenu,
        });
        const [[, mainMenuClick]] = overlay.querySelector('#return-to-menu-btn').addEventListener.mock.calls;
        mainMenuClick();
        expect(listeners.get('modalShown')).toEqual([]);
        vi.runAllTimers();
        expect(onMainMenu).toHaveBeenCalledTimes(1);
        expect(overlay.remove).toHaveBeenCalledTimes(1);
    });
});
