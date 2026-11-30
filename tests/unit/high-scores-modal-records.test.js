/**
 * The records list is built as markup, and its records can come from another device
 * through Steam Cloud. A malformed record must render as numbers, never as markup
 * (audit SCORE-17).
 */
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';

vi.mock('../../src/core/steam/steam-service.js', () => ({ default: { on: vi.fn(), isAvailable: () => false } }));

const { recordsCloudNotice, showHighScoresModal } = await import('../../src/ui/modals.js');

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
