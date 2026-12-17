/**
 * Pause as a breath (src/ui/pause-plate.js, docs/MENU_UI_OVERHAUL_2026-10.md §12): the
 * settings modal's two views, the plate's words by context, Odyssey's rows, the world's
 * caption and the step-aside class.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    PAUSE_ASIDE_CLASS, PAUSE_VIEW, backToPausePlate, closePauseView, closeSettingsOutright, isPausePlate,
    odysseyWays, openPauseView, openSheetFromPlate, openingView, pauseCopy, pauseStepsAside, readPauseState,
    writePausePlate,
} from '../../src/ui/pause-plate.js';

const repoRoot = path.resolve(__dirname, '../..');
const source = (file) => readFileSync(path.join(repoRoot, file), 'utf8');

/** A stand-in for #settings-modal: attributes, and the plate's nodes by selector. */
function createModal() {
    const attrs = {};
    const node = () => {
        const own = {};
        return {
            textContent: '', hidden: false, focus: vi.fn(), own, setAttribute: (name, value) => { own[name] = value; },
        };
    };
    const buttons = ['retry', 'map', 'chapters'].map((action) => ({ hidden: true, dataset: { odysseyAction: action } }));
    const worldName = node();
    const nodes = {
        '#pause-mode': node(),
        '#pause-title': node(),
        '#settings-pause-note': node(),
        '#settings-resume-btn > span': node(),
        '#pause-settings-btn': node(),
        '.settings-tab.active': node(),
        '#pause-world': { hidden: true, querySelector: (selector) => (selector === '#pause-world-name' ? worldName : null) },
        '#pause-plate': { dataset: {}, getAnimations: vi.fn(() => []) },
    };
    return {
        attrs,
        nodes,
        buttons,
        worldName,
        modal: {
            setAttribute: (name, value) => { attrs[name] = value; },
            getAttribute: (name) => attrs[name] ?? null,
            querySelector: (selector) => nodes[selector] || null,
            querySelectorAll: (selector) => (selector === '.settings-pause__odyssey' ? buttons : []),
        },
    };
}

function createDoc() {
    const classes = new Set();
    return {
        classes,
        body: {
            classList: {
                contains: (name) => classes.has(name),
                toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
                remove: (name) => classes.delete(name),
            },
        },
    };
}

const themed = (id) => ({ serenityBlocks: { themeManager: { activeTheme: {}, activeThemeName: id } } });

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('pause plate: what it says', () => {
    it('follows the copy table, context by context', () => {
        expect(pauseCopy({ context: 'pause', modeId: 'single' })).toEqual({
            eyebrow: 'Single Player', title: 'Paused', note: 'Your game waits where you left it.', resume: 'Resume',
        });
        expect(pauseCopy({ context: 'pause', modeId: 'odyssey', orb: { id: 4, name: 'Still Water' } })).toEqual({
            eyebrow: 'Odyssey', title: 'Paused', note: 'Orb 4 · Still Water waits where you left it.', resume: 'Resume',
        });
        expect(pauseCopy({ context: 'pause', modeId: 'serenity' })).toEqual({
            eyebrow: 'Serenity',
            title: 'Paused',
            note: 'Change keys and buttons in Settings › Controls › Serenity.',
            resume: 'Resume',
        });
        expect(pauseCopy({ context: 'pause', modeId: 'online-multiplayer' })).toEqual({
            eyebrow: 'Online Versus',
            title: 'Match in progress',
            note: 'Online matches keep going while this is open.',
            resume: 'Back to the match',
        });
        expect(pauseCopy({ context: 'journey', modeId: 'odyssey', onMap: true })).toEqual({
            eyebrow: 'Odyssey', title: 'Journey map', note: '', resume: 'Back to the map',
        });
        expect(pauseCopy({ context: 'journey', modeId: 'odyssey', onMap: false })).toEqual({
            eyebrow: 'Odyssey', title: 'Journey', note: '', resume: 'Back to Odyssey',
        });
    });

    it('names every mode that can be paused, and never leaves the eyebrow empty', () => {
        const names = {
            single: 'Single Player',
            infinity: 'Infinity',
            stillfall: 'Stillfall',
            serenity: 'Serenity',
            'local-multiplayer': 'Local Versus',
            odyssey: 'Odyssey',
        };
        for (const [modeId, name] of Object.entries(names)) {
            expect(pauseCopy({ context: 'pause', modeId }).eyebrow).toBe(name);
        }
        expect(pauseCopy({ context: 'pause', modeId: null }).eyebrow).toBe('Serenity Blocks');
    });

    it('writes the words onto the plate and hides a note with nothing to say', () => {
        const { modal, nodes } = createModal();
        writePausePlate(modal, { context: 'pause', modeId: 'infinity' });
        expect(nodes['#pause-mode'].textContent).toBe('Infinity');
        expect(nodes['#pause-title'].textContent).toBe('Paused');
        expect(nodes['#settings-pause-note'].hidden).toBe(false);
        expect(nodes['#settings-resume-btn > span'].textContent).toBe('Resume');

        writePausePlate(modal, { context: 'journey', modeId: 'odyssey', onMap: false });
        expect(nodes['#pause-title'].textContent).toBe('Journey');
        expect(nodes['#settings-pause-note'].textContent).toBe('');
        expect(nodes['#settings-pause-note'].hidden).toBe(true);
    });
});

describe('pause plate: Odyssey\'s rows', () => {
    it('offers Retry orb and Back to map during an orb, Chapters on the settled map, nothing elsewhere', () => {
        const orb = { id: 7, name: 'Mossy Hollow' };
        expect(odysseyWays({ context: 'pause', modeId: 'odyssey', orb })).toEqual({ retry: true, map: true, chapters: false });
        expect(odysseyWays({ context: 'journey', modeId: 'odyssey', onMap: true })).toEqual({ retry: false, map: false, chapters: true });
        expect(odysseyWays({ context: 'journey', modeId: 'odyssey', onMap: false })).toEqual({ retry: false, map: false, chapters: false });
        expect(odysseyWays({ context: 'pause', modeId: 'single' })).toEqual({ retry: false, map: false, chapters: false });
    });

    it('shows only the offered rows on the plate', () => {
        const { modal, buttons } = createModal();
        writePausePlate(modal, { context: 'pause', modeId: 'odyssey', orb: { id: 2, name: 'First Light' } });
        expect(buttons.map((button) => button.hidden)).toEqual([false, false, true]);
        writePausePlate(modal, { context: 'journey', modeId: 'odyssey', onMap: true });
        expect(buttons.map((button) => button.hidden)).toEqual([true, true, false]);
        writePausePlate(modal, { context: 'pause', modeId: 'stillfall' });
        expect(buttons.map((button) => button.hidden)).toEqual([true, true, true]);
    });

    it('shows the actual frozen counters, offers Finish for a victory lap, and clears both on mode change', () => {
        const { modal, nodes, buttons } = createModal();
        const run = { progress: '4 / 10 cascades', clock: 'Elapsed · 0:28', focusMode: true };
        const mode = {
            isRunning: true,
            getModeId: () => 'odyssey',
            currentLevelConfig: { id: 30, name: 'Nimbus Veil', chapter: 5 },
            levelRegistry: { getChapter: (id) => ({ id, name: 'Sky & Atmospheric Drift' }) },
            odysseyHUD: { getPauseSummary: () => run },
        };
        const player = { serenityBlocks: { gameModeManager: { getCurrentMode: () => mode } } };
        nodes['#pause-plate'].style = { setProperty: vi.fn(), removeProperty: vi.fn() };
        nodes['#pause-odyssey-run'] = {};
        nodes['#pause-odyssey-progress'] = {};
        nodes['#pause-odyssey-time'] = {};
        nodes['#pause-odyssey-focus'] = { setAttribute: vi.fn() };
        nodes['#settings-odyssey-map-btn > span'] = {};
        const state = readPauseState(createDoc(), player);
        writePausePlate(modal, state);
        expect(nodes['#pause-plate'].dataset.odyChapter).toBe('5');
        expect(nodes['#pause-mode'].textContent).toBe('Odyssey · Sky');
        expect(nodes['#settings-pause-note'].textContent).toBe('Orb 30 · Nimbus Veil');
        expect(nodes['#pause-odyssey-progress'].textContent).toBe(run.progress);
        expect(nodes['#pause-odyssey-time'].textContent).toBe(run.clock);
        expect(nodes['#pause-odyssey-focus'].setAttribute).toHaveBeenCalledWith('aria-pressed', 'true');
        writePausePlate(modal, { ...state, run: { ...run, victoryLap: true } });
        expect(buttons.map((button) => button.hidden)).toEqual([true, false, true]);
        expect(nodes['#settings-odyssey-map-btn > span'].textContent).toBe('Finish orb');
        writePausePlate(modal, { context: 'pause', modeId: 'single' });
        expect(nodes['#pause-plate'].dataset.odyChapter).toBeUndefined();
        expect(nodes['#pause-odyssey-run'].hidden).toBe(true);
        expect(nodes['#pause-odyssey-focus'].hidden).toBe(true);
        expect(nodes['#settings-odyssey-map-btn > span'].textContent).toBe('Back to map');
    });

    it('reads the state from the running mode: an orb, the map, the main menu', () => {
        const doc = createDoc();
        const win = (mode) => ({ serenityBlocks: { gameModeManager: { getCurrentMode: () => mode } } });
        const orb = { id: 7, name: 'Mossy Hollow' };
        expect(readPauseState(doc, win({
            isRunning: true, isActive: true, getModeId: () => 'odyssey', isInBoardView: false, currentLevelConfig: orb,
        }))).toEqual({
            context: 'pause', modeId: 'odyssey', orb, onMap: false,
        });
        expect(readPauseState(doc, win({
            isRunning: false, isActive: true, getModeId: () => 'odyssey', isOnOdysseyMap: () => true,
        }))).toEqual({
            // The journey carries its flow preference (on unless turned off), for the plate's row.
            context: 'journey', modeId: 'odyssey', orb: null, onMap: true, flow: true,
        });
        expect(readPauseState(doc, win(null)).context).toBe('menu');
        doc.classes.add('start-modal-open');
        expect(readPauseState(doc, win({ isRunning: true, getModeId: () => 'single' })).context).toBe('menu');
    });
});

describe('pause plate: the game steps aside', () => {
    it('in every paused game, but not an online match, the journey or the menu', () => {
        for (const modeId of ['single', 'infinity', 'stillfall', 'serenity', 'local-multiplayer', 'odyssey']) {
            expect(pauseStepsAside({ context: 'pause', modeId }), modeId).toBe(true);
        }
        expect(pauseStepsAside({ context: 'pause', modeId: 'online-multiplayer' })).toBe(false);
        expect(pauseStepsAside({ context: 'journey', modeId: 'odyssey' })).toBe(false);
        expect(pauseStepsAside({ context: 'menu', modeId: null })).toBe(false);
    });

    it('marks the body while the pause is open and clears it when Settings closes', () => {
        const doc = createDoc();
        const { modal } = createModal();
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} });
        expect(doc.classes.has(PAUSE_ASIDE_CLASS)).toBe(true);
        closePauseView(doc);
        expect(doc.classes.has(PAUSE_ASIDE_CLASS)).toBe(false);

        openPauseView(modal, { context: 'pause', modeId: 'online-multiplayer' }, { doc, win: {} });
        expect(doc.classes.has(PAUSE_ASIDE_CLASS)).toBe(false);
        // A class left by an earlier pause never survives an opening that does not step aside.
        doc.classes.add(PAUSE_ASIDE_CLASS);
        openPauseView(modal, { context: 'journey', modeId: 'odyssey', onMap: true }, { doc, win: {} });
        expect(doc.classes.has(PAUSE_ASIDE_CLASS)).toBe(false);
    });

    it('hides the faded layers from the worlds, and asks the world to look again both ways', () => {
        const doc = createDoc();
        const { modal, attrs } = createModal();
        const scheduleLayoutReads = vi.fn();
        const win = { serenityBlocks: { themeManager: { activeTheme: { scheduleLayoutReads }, activeThemeName: 'winter' } } };
        // A paused game: the layer goes, so the world's calm zones behind it must go too.
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win });
        expect(attrs['data-aside']).toBe('true');
        expect(scheduleLayoutReads).toHaveBeenCalledTimes(1);
        closePauseView(doc, win);
        expect(scheduleLayoutReads).toHaveBeenCalledTimes(2);
        // A second close (the class already gone) asks nothing.
        closePauseView(doc, win);
        expect(scheduleLayoutReads).toHaveBeenCalledTimes(2);
        // An online match and the journey keep their layer: no re-read, and the veil is told so.
        openPauseView(modal, { context: 'pause', modeId: 'online-multiplayer' }, { doc, win });
        expect(attrs['data-aside']).toBe('false');
        closePauseView(doc, win);
        expect(scheduleLayoutReads).toHaveBeenCalledTimes(2);
        // A world without the method (not every theme draws calm zones) is left alone.
        expect(() => openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: themed('forest') })).not.toThrow();
        // Where the layer stays, the veil is even.
        const css = source('public/styles/keystone-pause.css');
        const even = css.slice(css.indexOf("#settings-modal[data-view='plate'][data-aside='false'] {"));
        expect(even.slice(0, even.indexOf('\n}'))).toContain('background: rgba(var(--sb-night-rgb), 0.62);');
    });

    it('sets a long title smaller, so "Match in progress" keeps to one line', () => {
        const { modal, nodes } = createModal();
        writePausePlate(modal, { context: 'pause', modeId: 'online-multiplayer' });
        expect(nodes['#pause-title'].own['data-long']).toBe('true');
        writePausePlate(modal, { context: 'pause', modeId: 'single' });
        expect(nodes['#pause-title'].own['data-long']).toBe('false');
        writePausePlate(modal, { context: 'journey', modeId: 'odyssey', onMap: true });
        expect(nodes['#pause-title'].own['data-long']).toBe('false');
        const css = source('public/styles/keystone-pause.css');
        const long = css.slice(css.indexOf("#settings-modal .pb__title[data-long='true'] {"));
        expect(long.slice(0, long.indexOf('\n}'))).toContain('font-size: 1.625rem;');
    });

    it('fades one list of layers by opacity alone, and gives them back on resume', () => {
        const css = source('public/styles/keystone-pause.css').replace(/\/\*[\s\S]*?\*\//g, '');
        const aside = css.slice(css.indexOf(`body.${PAUSE_ASIDE_CLASS} :is(`));
        const rule = aside.slice(0, aside.indexOf('\n}'));
        expect(rule).toContain('opacity: 0 !important;');
        expect(rule).toContain('transition: opacity var(--sb-dur-2) var(--sb-ease-lock);');
        expect(rule).not.toMatch(/display|visibility|transform|width|height/);
        // The board cards alone are hidden, once the fade is done (a flip, 0 s, delayed by the fade):
        // the worlds skip a hidden card, so their calm zones leave with the board.
        const cards = css.slice(css.indexOf(`body.${PAUSE_ASIDE_CLASS} .player-card[data-player] {`));
        const cardRule = cards.slice(0, cards.indexOf('\n}'));
        expect(cardRule).toContain('visibility: hidden;');
        expect(cardRule).toContain('transition: visibility 0s linear var(--sb-dur-2);');
        // One list: the rule that returns the layers names the same ones.
        const list = (text) => text.slice(text.indexOf('(') + 1, text.indexOf(') {')).replace(/\s+/g, ' ');
        const rest = css.slice(css.indexOf('\n:where(.single-player-stage'));
        expect(list(rest)).toBe(list(aside));
        expect(rest.slice(0, rest.indexOf('\n}'))).toContain('transition: opacity var(--sb-dur-1) var(--sb-ease-lock);');
        for (const layer of ['.single-player-stage', '#multiplayer-container', '#sb-play-rail', '#serenity-world-bar',
            '#playback-controls', '#goal-complete-overlay']) {
            expect(list(aside)).toContain(layer);
        }
        // The class is read by these two rules and nowhere else: the layers, and the cards the worlds read.
        expect(css.match(new RegExp(`\\.${PAUSE_ASIDE_CLASS}\\b`, 'g'))).toHaveLength(2);
        // An inline !important would beat the rule: the solo stage's opacity is a plain inline value.
        const solo = source('src/core/game-modes/SinglePlayerMode.js');
        expect(solo).toContain("singlePlayerStage.style.setProperty('opacity', '1');");
        expect(solo).not.toContain("singlePlayerStage.style.setProperty('opacity', '1', 'important')");
    });
});

describe('pause plate: two views of one modal', () => {
    it('opens on the plate in a game and on Odyssey\'s journey, on the sheet from the menu', () => {
        expect(openingView('pause')).toBe(PAUSE_VIEW.PLATE);
        expect(openingView('journey')).toBe(PAUSE_VIEW.PLATE);
        expect(openingView('menu')).toBe(PAUSE_VIEW.SHEET);

        const doc = createDoc();
        const { modal, attrs } = createModal();
        expect(openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} })).toBe('plate');
        expect(attrs['data-view']).toBe('plate');
        expect(attrs['aria-labelledby']).toBe('pause-title');
        expect(isPausePlate(modal)).toBe(true);

        expect(openPauseView(modal, { context: 'menu', modeId: null }, { doc, win: {} })).toBe('sheet');
        expect(attrs['data-view']).toBe('sheet');
        expect(attrs['aria-labelledby']).toBe('settings-title');
        expect(isPausePlate(modal)).toBe(false);
    });

    it('opens on the plate again however the sheet was left', () => {
        const doc = createDoc();
        const { modal, attrs } = createModal();
        attrs['data-context'] = 'pause';
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} });
        openSheetFromPlate(modal);
        expect(attrs['data-view']).toBe('sheet');
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} });
        expect(attrs['data-view']).toBe('plate');
    });

    it('goes from the Settings row to the sheet, focus on the current section', () => {
        const { modal, attrs, nodes } = createModal();
        attrs['data-context'] = 'pause';
        attrs['data-view'] = 'plate';
        openSheetFromPlate(modal);
        expect(attrs['data-view']).toBe('sheet');
        expect(attrs['aria-labelledby']).toBe('settings-title');
        expect(nodes['.settings-tab.active'].focus).toHaveBeenCalledWith({ preventScroll: true });
    });

    it('Close in the sheet goes back to the plate, focus on the Settings row, and does not close', () => {
        for (const context of ['pause', 'journey']) {
            const { modal, attrs, nodes } = createModal();
            attrs['data-context'] = context;
            attrs['data-view'] = 'sheet';
            expect(backToPausePlate(modal)).toBe(true);
            expect(attrs['data-view']).toBe('plate');
            expect(nodes['#pause-settings-btn'].focus).toHaveBeenCalledWith({ preventScroll: true });
        }
    });

    it('Resume, Esc and B on the plate close the modal (which resumes); so does Close from the menu', () => {
        const plate = createModal();
        plate.attrs['data-context'] = 'pause';
        plate.attrs['data-view'] = 'plate';
        expect(backToPausePlate(plate.modal)).toBe(false);
        expect(plate.attrs['data-view']).toBe('plate');

        const menu = createModal();
        menu.attrs['data-context'] = 'menu';
        menu.attrs['data-view'] = 'sheet';
        expect(backToPausePlate(menu.modal)).toBe(false);
        expect(menu.attrs['data-view']).toBe('sheet');
        expect(backToPausePlate(null)).toBe(false);
    });

    it('closes for good from the sheet when the way out is not on the plate (a pad\'s Hub button)', () => {
        const { modal, attrs } = createModal();
        attrs['data-context'] = 'pause';
        attrs['data-view'] = 'sheet';
        const wentBack = [];
        const close = { click: vi.fn(() => wentBack.push(backToPausePlate(modal))) };
        expect(closeSettingsOutright({ getElementById: (id) => (id === 'close-settings' ? close : null) })).toBe(true);
        expect(wentBack).toEqual([false]);
        expect(attrs['data-view']).toBe('sheet');
        // Afterwards Close means Back again.
        expect(backToPausePlate(modal)).toBe(true);
        expect(closeSettingsOutright({ getElementById: () => null })).toBe(false);
    });

    it('is wired where Settings closes: the Close button, Escape and the Settings row', () => {
        const modals = source('src/ui/modals.js');
        expect(modals.match(/if \(backToPausePlate\(modalManager\.modals\.settings\)\) return;/g)).toHaveLength(2);
        const settings = source('src/ui/settings.js');
        expect(settings).toMatch(/getElementById\('pause-settings-btn'\);\s*if \(openSheet\) listen\(openSheet, 'click', \(\) => openSheetFromPlate\(settingsModal\)\);/);
        expect(settings).toMatch(/applySettingsContext\(settingsModal, state\);\s*openPauseView\(settingsModal, state\);/);
        expect(settings).toMatch(/quitControl\?\.disarm\(\);\s*closePauseView\(\);/);
        // Q and E (and LB, RB) switch sections only in the sheet.
        expect(settings).toMatch(/if \(isPausePlate\(settingsModal\)\) return;/);
        expect(source('src/ui/gamepad-controller.js')).toMatch(/if \(isPausePlate\(settingsModal\)\) return;/);
        // Resume, the Hub and Odyssey's rows still close through the one Close.
        expect(settings.match(/getElementById\('close-settings'\)\?\.click\(\)/g)).toHaveLength(3);
    });

    it('keeps the arrow keys and the D-pad inside the view that shows', async () => {
        const { getSheetContainer } = await import('../../src/ui/sheet-input.js');
        const plate = { id: 'plate' };
        const panel = { id: 'panel' };
        const element = (view) => ({
            getAttribute: (name) => (name === 'data-view' ? view : null),
            querySelector: (selector) => ({ '.pb': plate, '.modal-content': panel }[selector] || null),
        });
        expect(getSheetContainer(element('plate'))).toBe(plate);
        expect(getSheetContainer(element('sheet'))).toBe(panel);
        expect(getSheetContainer(element(null))).toBe(panel);
    });
});

describe('pause plate: the world\'s caption, the breath and reduced motion', () => {
    it('names the world by its display name in a game, and hides without a theme or on the journey', () => {
        const doc = createDoc();
        const { modal, nodes, worldName } = createModal();
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: themed('neon-district') });
        expect(worldName.textContent).toBe('Neon Quarter');
        expect(nodes['#pause-world'].hidden).toBe(false);

        openPauseView(modal, { context: 'pause', modeId: 'online-multiplayer' }, { doc, win: themed('fall') });
        expect(worldName.textContent).toBe('Fall');
        expect(nodes['#pause-world'].hidden).toBe(false);

        openPauseView(modal, { context: 'journey', modeId: 'odyssey', onMap: true }, { doc, win: themed('winter') });
        expect(nodes['#pause-world'].hidden).toBe(true);
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} });
        expect(nodes['#pause-world'].hidden).toBe(true);
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: themed('no-such-theme') });
        expect(nodes['#pause-world'].hidden).toBe(true);
    });

    it('starts the breath on its in-breath each time the plate opens, with no frame loop', () => {
        const doc = createDoc();
        const { modal, nodes } = createModal();
        const animations = [{ currentTime: 3100 }, { currentTime: 4200 }];
        nodes['#pause-plate'].getAnimations = vi.fn(() => animations);
        openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win: {} });
        expect(nodes['#pause-plate'].getAnimations).toHaveBeenCalledWith({ subtree: true });
        expect(animations.map((animation) => animation.currentTime)).toEqual([0, 0]);
        // From the menu there is no plate to start.
        nodes['#pause-plate'].getAnimations.mockClear();
        openPauseView(modal, { context: 'menu', modeId: null }, { doc, win: {} });
        expect(nodes['#pause-plate'].getAnimations).not.toHaveBeenCalled();
        const code = source('src/ui/pause-plate.js');
        expect(code).not.toMatch(/requestAnimationFrame|setInterval|getBoundingClientRect|offset(Width|Height)/);
    });

    it('marks the plate for the game\'s own Reduce motion, and for the system preference', () => {
        const doc = createDoc();
        const { modal, nodes } = createModal();
        const open = (win) => {
            openPauseView(modal, { context: 'pause', modeId: 'single' }, { doc, win });
            return nodes['#pause-plate'].dataset.reducedMotion;
        };
        expect(open({ settings: { reducedMotion: true } })).toBe('true');
        expect(open({ settings: { reducedMotion: false }, matchMedia: () => ({ matches: false }) })).toBe('false');
        expect(open({ settings: {}, matchMedia: () => ({ matches: true }) })).toBe('true');
        expect(open({})).toBe('false');
        // On the boot path: nothing from the themes' shared chunk, which brings three.
        expect(source('src/ui/pause-plate.js')).not.toContain("from '../themes/shared/");
    });
});
