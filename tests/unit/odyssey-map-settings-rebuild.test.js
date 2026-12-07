// A new Graphics quality or Anti-aliasing chosen on the Odyssey map shows as Settings closes
// (owner, 2026-12-07). The map builds both in, so only a new build shows them: a change made
// while an orb plays is built under the return gate, and one made on the map is now built under
// the map's own ODYSSEY cover, framed on the selected orb, instead of waiting for an orb.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

const overlay = vi.hoisted(() => ({ presented: vi.fn(() => Promise.resolve()), dismiss: vi.fn() }));
vi.mock('../../src/ui/cinematic-loading-overlay.js', () => ({
    waitForCinematicLoadingOverlayPresented: overlay.presented,
    dismissCinematicLoadingOverlay: overlay.dismiss,
}));

const { canNavigateOdysseyMap } = await import('../../src/ui/odyssey/odyssey-map-input.js');
const {
    canRebuildOdysseyMap, rebuildOdysseyMapForSettings, watchOdysseyMapSettings,
} = await import('../../src/ui/odyssey/odyssey-map-settings-rebuild.js');

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const read = (file) => readFileSync(path.resolve(here, '../../src', file), 'utf8');

/** A mode on the map, idle, whose board was built for other settings ('tier' by default). */
function createMode(overrides = {}) {
    const calls = [];
    const note = (name, value) => (...args) => {
        calls.push(name);
        return typeof value === 'function' ? value(...args) : value;
    };
    const mode = {
        calls,
        isActive: true,
        isInBoardView: true,
        isEnteringLevel: false,
        levelCompleting: false,
        selectedLevelId: 12,
        _boardPresentationGeneration: 3,
        boardController: { needsQualityRebuild: vi.fn(() => 'tier') },
        _isOdysseyNavigatorOpen: () => false,
        _resolveRevealLevelId: vi.fn(() => 7),
        _lockOdysseyBoardForLaunch: vi.fn(note('lock')),
        _showCinematicLoadingOverlay: vi.fn(note('cover')),
        _dismissCinematicLoadingOverlay: vi.fn(note('uncover', Promise.resolve())),
        _disposeOdysseyBoard: vi.fn(note('dispose', () => { mode.boardController = null; })),
        _showBoardView: vi.fn(note('show', Promise.resolve(true))),
        ...overrides,
    };
    return mode;
}

/** A page where `id` is a shown Odyssey sheet. */
const pageWithSheet = (id) => ({
    getElementById: (asked) => (asked === id
        ? { isConnected: true, inert: false, checkVisibility: () => true } : null),
});

beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    overlay.presented.mockImplementation(() => Promise.resolve());
    overlay.dismiss.mockClear();
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Settings closed over the map with a new tier or antialiasing', () => {
    it('builds the map again under the ODYSSEY cover, framed on the selected orb', async () => {
        const mode = createMode();
        overlay.presented.mockImplementation(() => {
            mode.calls.push('presented');
            return Promise.resolve();
        });
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(true);
        // Locked first (no orb starts), covered and painted before the old map goes.
        expect(mode.calls).toEqual(['lock', 'cover', 'presented', 'dispose', 'show']);
        expect(mode._showBoardView).toHaveBeenCalledWith({ focusLevelId: 12, seatOnFocus: true });
        expect(mode._mapSettingsRebuild).toBe(false);
    });

    it('opens on the orb that waits to be played when none is selected', async () => {
        const mode = createMode({ selectedLevelId: null });
        await rebuildOdysseyMapForSettings(mode);
        expect(mode._showBoardView).toHaveBeenCalledWith({ focusLevelId: 7, seatOnFocus: true });
    });

    it('builds nothing when the map already matches the settings (a render scale or FPS change)', async () => {
        const mode = createMode({ boardController: { needsQualityRebuild: () => null } });
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(false);
        expect(mode.calls).toEqual([]);
    });

    it('also builds for antialiasing alone', async () => {
        const mode = createMode({ boardController: { needsQualityRebuild: () => 'antialiasing' } });
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(true);
        expect(mode._disposeOdysseyBoard).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['an orb is being played', { isInBoardView: false }],
        ['an orb is starting', { isEnteringLevel: true }],
        ['an orb is finishing', { levelCompleting: true }],
        ['the mode has gone', { isActive: false }],
        ['the map is not built yet', { boardController: null }],
        ['a return is under way', { _boardReturnOperation: {} }],
        ['a journey flow is under way', { _journeyFlowOperation: { cancelled: false } }],
        ['the journey ending plays', { _journeyEnding: { finish() {} } }],
        ['the opening sweep is still to fly', { _openingSweepTo: 9 }],
        ['the navigator is open', { _isOdysseyNavigatorOpen: () => true }],
        ['the first arrival welcomes', { _firstArrival: { cancel() {} } }],
        ['a rebuild is already running', { _mapSettingsRebuild: true }],
    ])('leaves the map alone while %s (the next build takes the settings)', async (_case, state) => {
        const mode = createMode(state);
        expect(canRebuildOdysseyMap(mode)).toBe(false);
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(false);
        expect(mode.calls).toEqual([]);
    });

    it.each([
        ['the finale', 'odyssey-finale-modal'],
        ['the results', 'odyssey-results-modal'],
        ['the journey screen', 'odyssey-flow-overlay'],
    ])('leaves the map alone under %s', async (_sheet, id) => {
        const mode = createMode();
        await expect(rebuildOdysseyMapForSettings(mode, pageWithSheet(id))).resolves.toBe(false);
        expect(mode.calls).toEqual([]);
    });

    it('takes no map keys while it rebuilds, and starts no second rebuild', async () => {
        let release;
        overlay.presented.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
        const mode = createMode();
        const first = rebuildOdysseyMapForSettings(mode);
        expect(canNavigateOdysseyMap(mode, null)).toBe(false);
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(false);
        release();
        await first;
        expect(mode._disposeOdysseyBoard).toHaveBeenCalledTimes(1);
        expect(canNavigateOdysseyMap(mode, null)).toBe(true);
    });

    it('stops if Odyssey is left while the cover paints (leaving removes the cover itself)', async () => {
        let release;
        overlay.presented.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
        const mode = createMode();
        const done = rebuildOdysseyMapForSettings(mode);
        mode.isActive = false;
        mode._boardPresentationGeneration += 1;
        release();
        await expect(done).resolves.toBe(false);
        expect(mode._disposeOdysseyBoard).not.toHaveBeenCalled();
        expect(mode._dismissCinematicLoadingOverlay).not.toHaveBeenCalled();
    });

    it('lifts the cover when the build fails, and is ready for the next close', async () => {
        const mode = createMode({ _showBoardView: vi.fn(() => Promise.reject(new Error('device lost'))) });
        await expect(rebuildOdysseyMapForSettings(mode)).resolves.toBe(false);
        expect(mode._dismissCinematicLoadingOverlay).toHaveBeenCalledTimes(1);
        expect(mode._mapSettingsRebuild).toBe(false);
    });
});

describe('the watch', () => {
    function fakeWindow() {
        const target = new EventTarget();
        return target;
    }
    const hidden = (modalName) => new CustomEvent('modalHidden', { detail: { modalName } });

    it('checks a task after Settings closes (after the close\'s own resume), not after other modals', async () => {
        vi.useFakeTimers();
        const win = fakeWindow();
        const mode = createMode();
        const stop = watchOdysseyMapSettings(mode, win);
        win.dispatchEvent(hidden('highScores'));
        await vi.runAllTimersAsync();
        expect(mode.boardController.needsQualityRebuild).not.toHaveBeenCalled();

        win.dispatchEvent(hidden('settings'));
        expect(mode.boardController.needsQualityRebuild).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
        expect(mode._showBoardView).toHaveBeenCalledTimes(1);
        stop();
    });

    // Settings opens under the cover (Escape), and its Change game mode leaves Odyssey; the mode's
    // own cleanup does not remove this cover, which stayed over the main menu (real game, 12-07).
    describe('leaving Odyssey while a rebuild\'s cover is up', () => {
        function pageWithCover() {
            const page = { cover: { id: 'odyssey-cover' } };
            vi.stubGlobal('document', {
                getElementById: (id) => (id === 'cinematic-loading-overlay' ? page.cover : null),
            });
            return page;
        }
        function rebuildUnderway(mode) {
            let release;
            overlay.presented.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
            const running = rebuildOdysseyMapForSettings(mode);
            return { running, release: () => release() };
        }

        it('takes the rebuild\'s cover away, and the rebuild builds nothing more', async () => {
            pageWithCover();
            const mode = createMode();
            const stop = watchOdysseyMapSettings(mode, new EventTarget());
            const { running, release } = rebuildUnderway(mode);
            // onDeactivate stops the watch first, then the mode goes.
            stop();
            expect(overlay.dismiss).toHaveBeenCalledTimes(1);
            mode.isActive = false;
            mode._boardPresentationGeneration += 1;
            release();
            await expect(running).resolves.toBe(false);
            expect(mode._disposeOdysseyBoard).not.toHaveBeenCalled();
        });

        it('leaves a cover another mode has put up since', async () => {
            const page = pageWithCover();
            const mode = createMode();
            const stop = watchOdysseyMapSettings(mode, new EventTarget());
            const { running, release } = rebuildUnderway(mode);
            page.cover = { id: 'next-mode-cover' };
            stop();
            expect(overlay.dismiss).not.toHaveBeenCalled();
            release();
            await running;
        });

        it('takes no cover away when no rebuild is running', () => {
            pageWithCover();
            const stop = watchOdysseyMapSettings(createMode(), new EventTarget());
            stop();
            expect(overlay.dismiss).not.toHaveBeenCalled();
        });
    });

    it('stops watching when Odyssey is left', async () => {
        vi.useFakeTimers();
        const win = fakeWindow();
        const mode = createMode();
        const stop = watchOdysseyMapSettings(mode, win);
        win.dispatchEvent(hidden('settings'));
        stop(); // before the check runs
        win.dispatchEvent(hidden('settings'));
        await vi.runAllTimersAsync();
        expect(mode.calls).toEqual([]);
    });

    it('is installed with the map\'s input and removed when the mode deactivates', () => {
        const src = read('core/game-modes/OdysseyMode.js');
        const install = src.indexOf('this._disposeMapSettings = watchOdysseyMapSettings(this);');
        const mapInput = src.indexOf('this._disposeMapInput = installOdysseyMapInputWithCharmGuide(this);');
        expect(install).toBeGreaterThan(mapInput);
        expect(mapInput).toBeGreaterThan(-1);
        const deactivate = src.slice(src.indexOf('async onDeactivate()'));
        expect(deactivate.slice(0, 600)).toContain('this._disposeMapSettings?.();');
    });
});
