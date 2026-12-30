import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

// The Records navigation row contains native buttons. Inactive buttons still match
// the directional-navigation selector, but have tabIndex = -1 for roving focus.
async function setup() {
    vi.resetModules();
    const { installSheetInput, getSheetFocusables } = await import('../../src/ui/sheet-input.js');
    const listeners = {};
    const addEventListener = (name, fn) => { listeners[name] = fn; };
    const open = new Map();
    const doc = {
        addEventListener,
        getElementById: (id) => open.get(id),
        body: {},
        activeElement: null,
    };
    vi.stubGlobal('window', { addEventListener });
    installSheetInput(doc);
    const control = (options = {}) => {
        const node = {
            tabIndex: 0,
            isConnected: true,
            checkVisibility: () => true,
            focus: vi.fn(() => { doc.activeElement = node; }),
            ...options,
        };
        return node;
    };
    const show = (name, nodes, preferred = {}) => {
        const sheet = {
            classList: { contains: () => true },
            contains: (node) => nodes.includes(node),
            querySelectorAll: (selector) => preferred[selector] ?? nodes,
        };
        open.set(name, sheet);
        return sheet;
    };
    const tab = (shiftKey = false) => {
        const preventDefault = vi.fn();
        listeners.keydown({ key: 'Tab', shiftKey, preventDefault });
        return preventDefault;
    };
    return {
        doc, open, listeners, control, show, tab, getSheetFocusables,
    };
}

afterEach(() => vi.unstubAllGlobals());

describe('keyboard focus stays in the active sheet', () => {
    let ui;
    beforeEach(async () => { ui = await setup(); });

    it('wraps forward from the active Records tab when the page has no buttons', () => {
        const close = ui.control();
        const selected = ui.control();
        const other = ui.control({ tabIndex: -1 });
        const sheet = ui.show('high-scores-modal', [close, selected, other]);
        selected.focus();
        expect(ui.tab()).toHaveBeenCalledOnce();
        expect(ui.doc.activeElement).toBe(close);
        expect(ui.getSheetFocusables(sheet)).toContain(other);
    });

    it('wraps backward to the selected tab instead of an inactive sibling', () => {
        const close = ui.control();
        const selected = ui.control();
        ui.show('high-scores-modal', [close, selected, ui.control({ tabIndex: -1 })]);
        close.focus();
        expect(ui.tab(true)).toHaveBeenCalledOnce();
        expect(ui.doc.activeElement).toBe(selected);
    });

    it('keeps native Tab within a sheet and excludes disabled or inert controls from its boundaries', () => {
        const close = ui.control();
        const other = ui.control();
        const last = ui.control();
        ui.show('high-scores-modal', [
            close, other, last, ui.control({ disabled: true }),
            ui.control({ matches: (selector) => selector === ':disabled' }),
            ui.control({ closest: (selector) => (selector === '[inert]' ? {} : null) }),
        ]);
        other.focus();
        expect(ui.tab()).not.toHaveBeenCalled();
        last.focus();
        expect(ui.tab()).toHaveBeenCalledOnce();
        expect(ui.doc.activeElement).toBe(close);
    });

    it('returns from Settings to a usable Records action when the previous one became disabled', async () => {
        const play = ui.control();
        const close = ui.control();
        const resume = ui.control();
        ui.show('high-scores-modal', [close, play], { '.play-demo-btn': [play], '.hs-empty__play': [] });
        play.focus();
        const settings = ui.show('settings-modal', [resume]);
        const event = { detail: { modalName: 'settings' } };
        ui.listeners.modalShown(event);
        await Promise.resolve();
        expect(ui.doc.activeElement).toBe(resume);
        play.disabled = true;
        // Settings stays mounted when the visible class is removed.
        settings.classList.contains = () => false;
        ui.listeners.modalHidden(event);
        expect(ui.doc.activeElement).toBe(close);
    });
});
