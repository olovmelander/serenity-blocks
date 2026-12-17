import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBoardInfoOverlay } from '../../src/ui/odyssey/BoardInfoOverlay.js';
import { readPauseState, togglePauseFlow, writePausePlate } from '../../src/ui/pause-plate.js';
import { SettingsManager } from '../../src/ui/settings.js';

let managers;

function createManager() {
    const manager = new SettingsManager();
    managers.push(manager);
    return manager;
}

beforeEach(() => {
    managers = [];
    const store = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
    });
    vi.stubGlobal('window', new EventTarget());
});

afterEach(() => {
    managers.forEach((manager) => manager.dispose());
    vi.unstubAllGlobals();
});

describe('Odyssey journey flow preference', () => {
    it('enables continuous play for new players and old saves without the preference', () => {
        const fresh = createManager();
        expect(fresh.get().odysseyAutoContinue).toBe(true);
        localStorage.setItem(fresh.STORAGE_KEY, JSON.stringify({ musicVolume: 0.3 }));
        const upgraded = createManager();
        upgraded.load();
        expect(upgraded.get().odysseyAutoContinue).toBe(true);
        expect(upgraded.get().musicVolume).toBe(0.3);
    });

    it('keeps the choice on the journey’s pause menu, off the orb’s card', () => {
        vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', querySelector: () => null }) });
        const { overlay } = createBoardInfoOverlay();
        expect(overlay.innerHTML).not.toContain('odyssey-auto-continue');
        expect(overlay.innerHTML).not.toContain('Flow to the next orb');
        // The plate's row: a labelled switch among Odyssey's ways, after Chapters.
        const page = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
        const row = page.slice(page.indexOf('id="pause-odyssey-flow"') - 80, page.indexOf('id="pause-odyssey-flow"') + 520);
        expect(row).toContain('class="pb__way pb__way--toggle" id="pause-odyssey-flow" aria-pressed="true" hidden');
        expect(row).toContain('Flow to the next orb');
        expect(row).toContain('Chapter arrivals always wait for you.');
        expect(page.indexOf('id="settings-odyssey-chapters-btn"')).toBeLessThan(page.indexOf('id="pause-odyssey-flow"'));
        expect(page.indexOf('id="pause-odyssey-flow"')).toBeLessThan(page.indexOf('id="pause-settings-btn"'));
    });

    it('shows the switch on the journey only, as the setting stands', () => {
        const flow = { hidden: true, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
        const modal = { querySelector: (selector) => (selector === '#pause-odyssey-flow' ? flow : null), querySelectorAll: () => [] };
        const journey = (odysseyAutoContinue) => ({
            serenityBlocks: {
                settingsManager: { get: () => ({ odysseyAutoContinue }) },
                gameModeManager: { getCurrentMode: () => ({ getModeId: () => 'odyssey', isActive: true, isRunning: false }) },
            },
        });
        const doc = { body: { classList: { contains: () => false } } };
        // On unless turned off: an old save without the preference flows on.
        expect(readPauseState(doc, journey(undefined))).toMatchObject({ context: 'journey', flow: true });
        expect(readPauseState(doc, journey(false))).toMatchObject({ context: 'journey', flow: false });
        writePausePlate(modal, readPauseState(doc, journey(false)));
        expect(flow).toMatchObject({ hidden: false, attributes: { 'aria-pressed': 'false' } });
        writePausePlate(modal, readPauseState(doc, journey(true)));
        expect(flow.attributes['aria-pressed']).toBe('true');
        // During an orb the plate is the pause: the switch is away, and the state carries none.
        const playing = { serenityBlocks: { gameModeManager: { getCurrentMode: () => ({ getModeId: () => 'odyssey', isRunning: true }) } } };
        expect(readPauseState(doc, playing).flow).toBeUndefined();
        writePausePlate(modal, { context: 'pause', modeId: 'odyssey' });
        expect(flow.hidden).toBe(true);
    });

    it('saves either choice at once and keeps it across reloads', () => {
        const manager = createManager();
        const button = {
            attributes: { 'aria-pressed': 'true' },
            getAttribute(name) { return this.attributes[name]; },
            setAttribute(name, value) { this.attributes[name] = value; },
        };
        for (const enabled of [false, true]) {
            expect(togglePauseFlow(button, manager)).toBe(enabled);
            expect(button.attributes['aria-pressed']).toBe(String(enabled));
            const reloaded = createManager();
            reloaded.load();
            expect(reloaded.get().odysseyAutoContinue).toBe(enabled);
        }
        // A plate with no row or no settings changes nothing and does not throw.
        expect(() => togglePauseFlow(null, null)).not.toThrow();
    });
});
