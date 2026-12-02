/**
 * The records list is built as markup, and its records can come from another device
 * through Steam Cloud. A malformed record must render as numbers, never as markup
 * (audit SCORE-17).
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';

vi.mock('../../src/core/steam/steam-service.js', () => ({ default: { on: vi.fn(), isAvailable: () => false } }));

const { recordsCloudNotice, showHighScoresModal, stepRecordsTab } = await import('../../src/ui/modals.js');

function element() {
    return { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('high scores list', () => {
    it('renders hostile record fields as numbers', async () => {
        const list = element();
        const statistics = element();
        const elements = { 'high-scores-list': list, 'statistics-section': statistics };
        vi.stubGlobal('document', { getElementById: (id) => elements[id] || null });
        const hostile = '<img src=x onerror=alert(1)>';
        await showHighScoresModal({ show: vi.fn() }, {
            getTopScores: async () => [
                {
                    score: hostile, lines: hostile, level: hostile, timestamp: 1, demoId: '1" onmouseover="alert(2)',
                },
                {
                    score: 1200, lines: 1, level: 4, timestamp: 2, demoId: 9,
                },
            ],
            getStatistics: async () => ({
                totalGames: hostile, totalScore: 10, totalLines: 2, highestScore: hostile, highestLevel: hostile,
            }),
        }, () => {});
        const markup = list.innerHTML + statistics.innerHTML;
        expect(markup).not.toMatch(/<img|onerror|onmouseover/);
        expect(list.innerHTML).toContain('Level 0 · 0 lines');
        expect(list.innerHTML).toContain('Level 4 · 1 line');
        expect(list.innerHTML.match(/data-demo-id="(\d+)"/g)).toEqual(['data-demo-id="9"']);
    });
});

/** The Records sheet as modals.js meets it: six lots (tabs), their panel, and the menu behind. */
function recordsSheet({ menuMode = null, cards = {} } = {}) {
    const part = () => ({ innerHTML: '', textContent: '', classList: { toggle() {} } });
    const lots = ['single', 'infinity', 'stillfall', 'odyssey', 'sukha', 'versus'].map((mode) => {
        const attributes = {};
        const parts = { '.sk__cells': part(), '.sk__value': part(), '.sk__unit': part() };
        return {
            id: `hs-tab-${mode}`,
            dataset: { mode },
            tabIndex: -1,
            attributes,
            parts,
            classList: { toggle() {} },
            style: { setProperty() {} },
            setAttribute: (name, value) => { attributes[name] = String(value); },
            querySelector: (selector) => parts[selector] || null,
            // A lot is inside the tab bar.
            closest: (selector) => (selector === '#hs-tabs' ? {} : null),
            focus() { focused.push(mode); },
        };
    });
    const focused = [];
    const keys = [];
    const panelAttributes = {};
    const list = { ...element(), classList: { toggle() {} }, contains: () => false };
    const elements = {
        'high-scores-list': list,
        'statistics-section': element(),
        'hs-tabs': {
            dataset: {},
            addEventListener() {},
            querySelector: (selector) => lots.find((lot) => selector.includes(`"${lot.dataset.mode}"`)) || null,
            querySelectorAll: () => lots,
        },
        'hs-panel': { scrollTop: 40, setAttribute: (name, value) => { panelAttributes[name] = value; } },
        'hs-all-modes': { textContent: '' },
        'start-modal': { classList: { contains: (name) => name === 'visible' } },
        'high-scores-modal': { classList: { contains: (name) => name === 'visible' } },
        ...cards,
    };
    const page = {
        addEventListener: (type, listener) => { if (type === 'keydown') keys.push(listener); },
        getElementById: (id) => elements[id] || null,
        querySelector: (selector) => (selector === '#start-modal .sb-menu' && menuMode
            ? { dataset: { current: menuMode } } : null),
        querySelectorAll: (selector) => (selector === '#high-scores-modal .hs-tab' ? lots : []),
        activeElement: null,
    };
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', page);
    const chosen = () => lots.filter((lot) => lot.attributes['aria-selected'] === 'true').map((lot) => lot.dataset.mode);
    const keydown = (key) => keys.forEach((listener) => listener({ key, target: null, preventDefault() {} }));
    return {
        lots, list, elements, panelAttributes, chosen, page, focused, keydown,
    };
}

const manager = (scores = []) => ({
    getStatistics: vi.fn(async () => ({})),
    getTopScores: vi.fn(async (limit, { mode }) => (mode === 'single' ? scores : [])),
});

describe('Records\' six lots', () => {
    it('opens on the lot of the mode asked for, the menu\'s mode, or the lot shown last', async () => {
        const sheet = recordsSheet({ menuMode: 'sukha' });
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'stillfall' });
        expect(sheet.chosen()).toEqual(['stillfall']);
        expect(sheet.panelAttributes['aria-labelledby']).toBe('hs-tab-stillfall');
        // Online versus is the Versus lot, whether the running mode or the menu names it.
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'online-multiplayer' });
        expect(sheet.chosen()).toEqual(['versus']);
        await showHighScoresModal({ show: vi.fn() }, manager());
        expect(sheet.chosen()).toEqual(['sukha']);
        // A mode with no lot (local versus saves nothing): the lot shown last stays.
        const again = recordsSheet({ menuMode: 'local-multiplayer' });
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'local-multiplayer' });
        expect(again.chosen()).toEqual(['sukha']);
    });

    it('reads a hundred games a mode for the skyline, once each time it opens, and draws every lot', async () => {
        const sheet = recordsSheet();
        const scores = Array.from({ length: 40 }, (_, i) => ({
            score: 5000 - i * 10, level: (i % 11) + 1, lines: 20, timestamp: 1_700_000_000_000 + i * 1000,
        }));
        const records = manager(scores);
        const modal = { show: vi.fn() };
        await showHighScoresModal(modal, records, null, { mode: 'single' });
        expect(modal.show).toHaveBeenCalledWith('highScores');
        expect(records.getTopScores.mock.calls.map(([limit, { mode }]) => [limit, mode]))
            .toEqual([[100, 'single'], [100, 'infinity']]);
        expect(sheet.elements['hs-tabs'].dataset.rows).toBe('12');
        const [single, infinity] = sheet.lots;
        expect(single.attributes['aria-label']).toBe(`Single Player: best score ${(5000).toLocaleString()}`);
        expect(single.parts['.sk__cells'].innerHTML.match(/sk__col/g)).toHaveLength(12);
        expect(single.parts['.sk__unit'].textContent).toBe('best score');
        expect(infinity.attributes['aria-label']).toBe('Infinity: no runs yet');
        // The page lists the ten best; the other lots open from what was read, without reading again.
        expect(sheet.list.innerHTML.split('<li ').slice(1)).toHaveLength(10);
        stepRecordsTab(1);
        await Promise.resolve();
        expect(sheet.chosen()).toEqual(['infinity']);
        expect(sheet.list.innerHTML).toContain('No Infinity runs yet.');
        expect(sheet.elements['hs-panel'].scrollTop).toBe(0);
        expect(records.getStatistics).toHaveBeenCalledTimes(1);
        // Opening again reads again: a game may have been played in between.
        await showHighScoresModal(modal, records, null, { mode: 'single' });
        expect(records.getStatistics).toHaveBeenCalledTimes(2);
    });

    it('walks the six lots with Q and E, round the ends', async () => {
        const sheet = recordsSheet();
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'single' });
        const walked = [];
        for (let i = 0; i < 6; i += 1) walked.push(stepRecordsTab(1).dataset.mode);
        expect(walked).toEqual(['infinity', 'stillfall', 'odyssey', 'sukha', 'versus', 'single']);
        expect(stepRecordsTab(-1).dataset.mode).toBe('versus');
        expect(sheet.chosen()).toEqual(['versus']);
        sheet.lots.forEach((lot) => expect(lot.tabIndex).toBe(lot.dataset.mode === 'versus' ? 0 : -1));
    });

    it('moves focus with Q and E while it is on a lot, and leaves it alone elsewhere', async () => {
        const sheet = recordsSheet();
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'single' });
        // Focus on the page (a Watch button, Close): the choice moves, the focus stays.
        sheet.keydown('e');
        expect(sheet.chosen()).toEqual(['infinity']);
        expect(sheet.focused).toEqual([]);
        // Focus on a lot: it follows the choice, so the ring and the marker stay on one lot.
        [sheet.page.activeElement] = sheet.lots.filter((lot) => lot.dataset.mode === 'infinity');
        sheet.keydown('E');
        sheet.keydown('q');
        sheet.keydown('q');
        expect(sheet.chosen()).toEqual(['single']);
        expect(sheet.focused).toEqual(['stillfall', 'infinity', 'single']);
    });

    it('offers an empty lot\'s mode only where the menu can play it', async () => {
        const card = (disabled) => ({ dataset: disabled ? { disabled: 'true' } : {}, classList: { contains: () => false } });
        // A new player on the menu: Single Player's empty page plays its card.
        let sheet = recordsSheet({ cards: { 'single-player-card-btn': card(false) } });
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'single' });
        expect(sheet.elements['hs-tabs'].dataset.rows).toBe('5');
        expect(sheet.list.innerHTML).toContain('Your first game lays the first column.');
        expect(sheet.list.innerHTML).toContain('data-play-card="single-player-card-btn"');
        // Online versus without Steam: the sentence, and no button.
        sheet = recordsSheet({ cards: { 'online-multiplayer-card-btn': card(true) } });
        await showHighScoresModal({ show: vi.fn() }, manager(), null, { mode: 'online-multiplayer' });
        expect(sheet.list.innerHTML).toContain('Online matches you finish land here.');
        expect(sheet.list.innerHTML).not.toContain('hs-empty__play');
    });
});

describe('Records\' Steam Cloud note (UI audit 2026-11-30)', () => {
    const desktop = { electronAPI: { invoke: vi.fn() } };
    const queued = { cloudIssue: null, pendingUploads: new Map([['stats.json', {}]]), uploadingEntries: new Map() };

    it('says nothing in a browser, where there is no Steam to sync with', () => {
        expect(recordsCloudNotice(queued, {})).toBeNull();
        const failed = { ...queued, cloudIssue: 'Steam Cloud save pending for stats.json. x' };
        expect(recordsCloudNotice(failed, {})).toBeNull();
    });

    it('keeps a pending or failed sync on the desktop, with its recovery actions', () => {
        expect(recordsCloudNotice(queued, desktop)).toBe('Steam Cloud sync pending.');
        expect(recordsCloudNotice({ ...queued, cloudIssue: 'Cloud recovery needed for stats.json' }, desktop))
            .toBe('Cloud recovery needed for stats.json');
        const settled = { cloudIssue: null, pendingUploads: new Map(), uploadingEntries: new Map() };
        expect(recordsCloudNotice(settled, desktop)).toBeNull();
        expect(recordsCloudNotice(undefined, desktop)).toBeNull();
    });
});
