/**
 * Records as a skyline: the rules that turn saved data into six lots of cells
 * (docs/MENU_UI_OVERHAUL_2026-10.md §13). The model is pure, so every rule is held here
 * with awkward data: nothing saved, one game, a hundred, the best one long ago, a level
 * past the lot's height, runs with no length, and values a Steam Cloud file could carry.
 */
import { describe, expect, it } from 'vitest';
import {
    SKYLINE_COLUMNS, SKYLINE_EMPTY_ROWS, SKYLINE_LOTS, SKYLINE_ROWS, buildSkyline, formatRunLength, scaleHeights,
} from '../../src/ui/records/skyline-model.js';

const plain = (value) => String(value);
const build = (saved) => buildSkyline(saved, { formatNumber: plain });
const lot = (saved, id) => build(saved).lots.find((entry) => entry.id === id);
const heights = (entry) => entry.columns.map((cells) => cells.length);
/** The one state a column is drawn in (a game's column is all one state). */
const stateOf = (cells) => {
    expect(new Set(cells).size).toBe(1);
    return cells[0];
};
const states = (entry) => entry.columns.map(stateOf);

/** `count` games, oldest first, a minute apart; `at(i)` shapes each. */
const games = (count, at = () => ({})) => Array.from({ length: count }, (_, i) => ({
    score: 1000 + i, level: 3, lines: 10, timestamp: 1_700_000_000_000 + i * 60_000, ...at(i),
}));

describe('the skyline', () => {
    it('is six lots in tab order, each in its mode\'s menu hue', () => {
        const { lots } = build({});
        expect(lots.map((entry) => entry.id)).toEqual(['single', 'infinity', 'stillfall', 'odyssey', 'sukha', 'versus']);
        expect(lots.map((entry) => entry.name)).toEqual(['Single Player', 'Infinity', 'Stillfall', 'Odyssey', 'Sukha', 'Versus']);
        expect(lots.map((entry) => entry.hue)).toEqual(['aqua', 'lavender', 'coral', 'gold', 'mint', 'sky']);
        expect(SKYLINE_LOTS).toHaveLength(6);
    });

    it('stands five rows while every lot is empty, and twelve once anything is saved', () => {
        const fresh = build({});
        expect(fresh.empty).toBe(true);
        expect(fresh.rows).toBe(SKYLINE_EMPTY_ROWS);
        expect(SKYLINE_EMPTY_ROWS).toBe(5);
        const played = build({ sukha: { sessions: ['FIRST', 'TIDE'], counts: { TIDE: 1 } } });
        expect(played.empty).toBe(false);
        expect(played.rows).toBe(SKYLINE_ROWS);
        expect(SKYLINE_ROWS).toBe(12);
    });

    it('gives an empty lot one faint plot per column, a dash and "no games yet" or "not yet"', () => {
        const { lots } = build({
            odyssey: { chapters: Array.from({ length: 7 }, (_, i) => ({ levels: [i * 2 + 1, i * 2 + 2] })) },
            sukha: { sessions: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] },
            stillfall: { puzzles: ['a', 'b', 'c'], solved: [] },
        });
        lots.forEach((entry) => {
            expect(entry.empty, entry.id).toBe(true);
            expect(entry.value, entry.id).toBe('—');
            entry.columns.forEach((cells) => expect(cells, entry.id).toEqual(['off']));
        });
        expect(lots.map((entry) => entry.unit)).toEqual(['no games yet', 'not yet', 'not yet', 'not yet', 'not yet', 'not yet']);
        // Twelve columns where a column is a game, a run, a match or a slice of the bank;
        // one per chapter and per session, standing apart.
        expect(lots.map((entry) => entry.columns.length)).toEqual([12, 12, 12, 7, 9, 12]);
        expect(lots.map((entry) => entry.spaced)).toEqual([false, false, false, true, true, false]);
        expect(lots.map((entry) => entry.label)).toEqual([
            'Single Player: no games yet', 'Infinity: no runs yet', 'Stillfall: no puzzles solved yet',
            'Odyssey: no orbs cleared yet', 'Sukha: no sessions practised yet', 'Versus: no matches yet',
        ]);
    });

    it('survives nothing at all, and garbage where the saved data should be', () => {
        expect(() => buildSkyline()).not.toThrow();
        expect(() => buildSkyline(null)).not.toThrow();
        const junk = build({
            single: { games: 'no' },
            infinity: { games: [null, 7, 'x'] },
            stillfall: { puzzles: null, solved: {} },
            odyssey: {
                chapters: [null, { levels: 'x' }], completed: 'all', stars: null, next: {},
            },
            sukha: { sessions: [1, null], counts: [] },
            versus: { matches: {} },
        });
        expect(junk.empty).toBe(true);
        junk.lots.forEach((entry) => expect(entry.columns.length, entry.id).toBeGreaterThan(0));
    });
});

describe('Single Player\'s lot', () => {
    it('shows one game as one column, as tall as its level, in gold: it is the best', () => {
        const single = lot({ single: { games: [{ score: 4200, level: 5, timestamp: 1 }] } }, 'single');
        expect(single.empty).toBe(false);
        expect(single.columns).toEqual([['best', 'best', 'best', 'best', 'best']]);
        expect(single.value).toBe('4200');
        expect(single.unit).toBe('best score');
        expect(single.label).toBe('Single Player: best score 4200');
    });

    it('shows the twelve most recent of a hundred, oldest left, whatever order they arrive in', () => {
        // Saved games come best score first (the store's order), not by date.
        const saved = games(100, (i) => ({ level: (i % 9) + 1 })).reverse();
        const single = lot({ single: { games: saved } }, 'single');
        expect(single.columns).toHaveLength(SKYLINE_COLUMNS);
        // Games 88..99: levels ((i % 9) + 1).
        expect(heights(single)).toEqual([88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99].map((i) => (i % 9) + 1));
        // The newest has the best score here, so it is gold and nothing is outlined.
        expect(states(single)).toEqual([...Array(11).fill('on'), 'best']);
    });

    it('outlines the newest column, unless that game is also the best', () => {
        const single = lot({ single: { games: games(5, (i) => ({ score: i === 2 ? 9000 : 100 + i })) } }, 'single');
        expect(states(single)).toEqual(['on', 'on', 'best', 'on', 'last']);
    });

    it('always shows the best game: older than the twelve, it takes the oldest one\'s place', () => {
        const saved = games(40, (i) => ({ score: i === 3 ? 50_000 : 1000 + i, level: i === 3 ? 9 : 2 }));
        const single = lot({ single: { games: saved } }, 'single');
        expect(single.columns).toHaveLength(12);
        expect(states(single)).toEqual(['best', ...Array(10).fill('on'), 'last']);
        expect(heights(single)).toEqual([9, ...Array(11).fill(2)]);
        expect(single.value).toBe('50000');
    });

    it('takes the newer of two equal best scores', () => {
        const single = lot({ single: { games: games(4, () => ({ score: 700 })) } }, 'single');
        expect(states(single)).toEqual(['on', 'on', 'on', 'best']);
    });

    it('scales a level over twelve so the tallest stands twelve rows, and never draws a game as nothing', () => {
        const levels = [1, 6, 12, 24, 0];
        const single = lot({ single: { games: games(5, (i) => ({ level: levels[i] })) } }, 'single');
        expect(heights(single)).toEqual([1, 3, 6, 12, 1]);
        // Up to twelve, a level is its own height.
        const low = lot({ single: { games: games(4, (i) => ({ level: [1, 7, 12, 0][i] })) } }, 'single');
        expect(heights(low)).toEqual([1, 7, 12, 1]);
        expect(scaleHeights([3, 30, 300])).toEqual([1, 1, 12]);
    });

    it('reads the lifetime best where it is higher than any saved game', () => {
        const single = lot({ single: { games: games(2), bestScore: 77_000 } }, 'single');
        expect(single.value).toBe('77000');
    });

    it('coerces values from the cloud to numbers: strings count, anything else is zero', () => {
        const hostile = '<img src=x onerror=alert(1)>';
        const single = lot({
            single: {
                games: [
                    { score: '1200', level: '4', timestamp: '10' },
                    { score: NaN, level: Infinity, timestamp: 20 },
                    { score: hostile, level: hostile, timestamp: hostile },
                    { score: -5, level: -3, timestamp: 30 },
                    null,
                    'game',
                ],
                bestScore: hostile,
            },
        }, 'single');
        // The hostile game has no usable date, so it sorts first; each is at least one cell.
        expect(heights(single)).toEqual([1, 4, 1, 1]);
        expect(states(single)).toEqual(['on', 'best', 'on', 'last']);
        expect(single.value).toBe('1200');
        expect(`${single.value}${single.unit}${single.label}`).not.toMatch(/[<>]/);
        single.columns.flat().forEach((cell) => expect(['on', 'best', 'last', 'off']).toContain(cell));
    });
});

describe('Infinity\'s lot', () => {
    it('stands each run as tall as it lasted, the longest twelve rows, and names the longest run', () => {
        const infinity = lot({
            infinity: {
                games: games(4, (i) => ({ score: [500, 900, 700, 600][i], duration: [101, 404, 202, 30][i] })),
            },
        }, 'infinity');
        expect(heights(infinity)).toEqual([3, 12, 6, 1]);
        expect(states(infinity)).toEqual(['on', 'best', 'on', 'last']);
        expect(infinity.value).toBe('6:44');
        expect(infinity.unit).toBe('longest run');
        expect(infinity.label).toBe('Infinity: longest run 6:44');
    });

    it('marks the longest run gold, not the best score, since the lot is named for the longest run', () => {
        const infinity = lot({
            infinity: {
                games: games(3, (i) => ({ score: [900, 500, 400][i], duration: [100, 300, 200][i] })),
            },
        }, 'infinity');
        expect(states(infinity)).toEqual(['on', 'best', 'last']);
        expect(infinity.value).toBe('5:00');
        // The longest run is always shown, even when it is older than the twelve most recent.
        const many = lot({
            infinity: {
                games: games(14, (i) => ({ score: 1000 - i, duration: i === 0 ? 900 : 60 + i })),
            },
        }, 'infinity');
        expect(states(many)[0]).toBe('best');
        expect(heights(many)[0]).toBe(12);
    });

    it('stands a run with no saved length by its score, against the best score shown', () => {
        const infinity = lot({
            infinity: {
                games: [
                    { score: 300_000, timestamp: 1 }, // before runs kept their length
                    { score: 600_000, timestamp: 2, duration: 'not a number' },
                    { score: 150_000, timestamp: 3, duration: 200 },
                    { score: 90_000, timestamp: 4, duration: 400 },
                ],
            },
        }, 'infinity');
        expect(heights(infinity)).toEqual([6, 12, 6, 12]);
        expect(infinity.value).toBe('6:40');
    });

    it('falls back to the best score where no run kept its length', () => {
        const infinity = lot({ infinity: { games: games(3, (i) => ({ score: (i + 1) * 1000 })) } }, 'infinity');
        expect(heights(infinity)).toEqual([4, 8, 12]);
        expect(infinity.value).toBe('3000');
        expect(infinity.unit).toBe('best score');
    });

    it('reads the lifetime longest run where it is longer than any saved run', () => {
        const infinity = lot({ infinity: { games: games(1, () => ({ duration: 60 })), longestRun: 4325 } }, 'infinity');
        expect(infinity.value).toBe('1:12:05');
        expect(formatRunLength('x')).toBe('0:00');
    });
});

describe('Stillfall\'s lot', () => {
    const bank = Array.from({ length: 138 }, (_, i) => `p${i}`);

    it('draws one cell per puzzle in bank order, row by row from the floor, lit when solved', () => {
        const stillfall = lot({ stillfall: { puzzles: bank, solved: ['p0', 'p1', 'p13', 'p137', 'retired'] } }, 'stillfall');
        expect(stillfall.columns).toHaveLength(12);
        // 138 puzzles: eleven full rows, and six more cells on the twelfth.
        expect(heights(stillfall)).toEqual([12, 12, 12, 12, 12, 12, 11, 11, 11, 11, 11, 11]);
        expect(stillfall.columns[0].slice(0, 2)).toEqual(['on', 'off']); // p0, p12
        expect(stillfall.columns[1].slice(0, 2)).toEqual(['on', 'on']); // p1, p13
        expect(stillfall.columns[5][11]).toBe('on'); // p137, the last
        expect(stillfall.columns.flat().filter((cell) => cell === 'on')).toHaveLength(4);
        // A solve the bank no longer has is not counted.
        expect(stillfall.value).toBe('4 / 138');
        expect(stillfall.unit).toBe('puzzles solved');
        expect(stillfall.label).toBe('Stillfall: 4 of 138 puzzles solved');
        expect(stillfall.perCell).toBe(1);
    });

    it('lets a cell stand for several once the bank outgrows 144: lit when all are solved, outlined when some are', () => {
        const big = Array.from({ length: 200 }, (_, i) => `p${i}`);
        const stillfall = lot({ stillfall: { puzzles: big, solved: ['p0', 'p1', 'p2', 'p199'] } }, 'stillfall');
        expect(stillfall.perCell).toBe(2);
        const cells = stillfall.columns.flat();
        expect(cells).toHaveLength(100);
        expect(stillfall.columns.every((column) => column.length <= 12)).toBe(true);
        expect(stillfall.columns[0][0]).toBe('on'); // p0 + p1
        expect(stillfall.columns[1][0]).toBe('last'); // p2 of p2 + p3
        expect(stillfall.columns[2][0]).toBe('off');
        expect(stillfall.columns[3][8]).toBe('last'); // cell 99: p198 + p199
        expect(stillfall.value).toBe('4 / 200');
    });
});

describe('Odyssey\'s lot', () => {
    const chapters = [{ levels: [1, 2, 3] }, { levels: [4, 5, 6, 7] }, { levels: [8, 9] }];

    it('draws a column per chapter and a cell per orb: lit when cleared, gold on three stars, the next outlined', () => {
        const odyssey = lot({
            odyssey: {
                chapters, completed: new Set([1, 2, 3, 4]), stars: new Map([[1, 3], [2, 2], [3, '3'], [4, NaN]]), next: 5,
            },
        }, 'odyssey');
        expect(odyssey.columns).toEqual([
            ['best', 'on', 'best'],
            ['on', 'last', 'off', 'off'],
            ['off', 'off'],
        ]);
        expect(odyssey.spaced).toBe(true);
        expect(odyssey.value).toBe('4 / 9');
        expect(odyssey.unit).toBe('orbs cleared');
        expect(odyssey.label).toBe('Odyssey: 4 of 9 orbs cleared');
    });

    it('reads cleared orbs as a list and stars as a plain object too, and ignores orbs the journey lacks', () => {
        const odyssey = lot({
            odyssey: {
                chapters, completed: ['1', 2, 99], stars: { 1: 1, 2: 3 }, next: '3',
            },
        }, 'odyssey');
        expect(odyssey.columns[0]).toEqual(['on', 'best', 'last']);
        expect(odyssey.value).toBe('2 / 9');
    });

    it('keeps a chapter of more than twelve orbs inside twelve rows: its top cell stands for the rest', () => {
        // The journey's sixth chapter has fourteen orbs: eleven cells, and a twelfth for the last three.
        const long = [{ levels: Array.from({ length: 14 }, (_, i) => i + 1) }];
        const column = (completed, next, stars = {}) => lot({
            odyssey: {
                chapters: long, completed, next, stars,
            },
        }, 'odyssey').columns[0];
        const first = (n) => Array.from({ length: n }, (_, i) => i + 1);
        expect(column([1, 2, 3], 4)).toEqual(['on', 'on', 'on', 'last', ...Array(8).fill('off')]);
        // The top cell is outlined while some of its orbs are cleared or the next one is among them.
        expect(column(first(11), 12)[11]).toBe('last');
        expect(column(first(13), 14)[11]).toBe('last');
        expect(column(first(14), 15)).toEqual(Array(12).fill('on'));
        // Gold only when all three wear three stars.
        expect(column(first(14), 15, { 12: 3, 13: 3, 14: 2 })[11]).toBe('on');
        expect(column(first(14), 15, { 12: 3, 13: 3, 14: 3 })[11]).toBe('best');
    });
});

describe('Sukha\'s lot', () => {
    it('draws a column per session of the catalogue, a cell for each time practised, twelve at most', () => {
        const sukha = lot({
            sukha: {
                sessions: ['FIRST', 'TIDE', 'ROOTS', 'UNWIND'],
                counts: {
                    FIRST: 3, TIDE: '30', ROOTS: NaN, GONE: 5,
                },
            },
        }, 'sukha');
        expect(sukha.columns).toEqual([
            ['on', 'on', 'on'],
            Array(12).fill('on'),
            ['off'],
            ['off'],
        ]);
        expect(sukha.spaced).toBe(true);
        expect(sukha.value).toBe('2 / 4');
        expect(sukha.unit).toBe('sessions practised');
        expect(sukha.label).toBe('Sukha: 2 of 4 sessions practised');
    });
});

describe('Versus\' lot', () => {
    it('stands a win one cell and one more for each knockout, a loss one outlined cell, the best win in gold', () => {
        const versus = lot({
            versus: {
                matches: [
                    { win: true, kills: 4 }, { win: false, kills: 6 }, { win: true, kills: 0 },
                    { win: true, kills: 4 }, { win: 'yes', kills: 2 }, { win: true, kills: '3' },
                ],
            },
        }, 'versus');
        expect(heights(versus)).toEqual([5, 1, 1, 5, 1, 4]);
        // Two wins with four knockouts: the newer is the best. A loss never is, whatever its knockouts.
        expect(states(versus)).toEqual(['on', 'last', 'on', 'best', 'last', 'on']);
        expect(versus.value).toBe('4 wins');
        expect(versus.unit).toBe('of 6 matches');
        expect(versus.label).toBe('Versus: 4 wins of 6 matches');
    });

    it('shows the twelve most recent matches and counts them all', () => {
        const matches = Array.from({ length: 30 }, (_, i) => ({ win: i % 2 === 0, kills: 1 }));
        const versus = lot({ versus: { matches } }, 'versus');
        expect(versus.columns).toHaveLength(12);
        expect(versus.value).toBe('15 wins');
        expect(versus.unit).toBe('of 30 matches');
    });

    it('scales a match of more than eleven knockouts to twelve rows, and says one win of one match', () => {
        const tall = lot({ versus: { matches: [{ win: true, kills: 23 }, { win: true, kills: 5 }] } }, 'versus');
        expect(heights(tall)).toEqual([12, 3]);
        const one = lot({ versus: { matches: [{ win: true, kills: 2 }] } }, 'versus');
        expect(one.value).toBe('1 win');
        expect(one.unit).toBe('of 1 match');
        const lost = lot({ versus: { matches: [{ win: false, kills: 2 }] } }, 'versus');
        expect(lost.columns).toEqual([['last']]);
        expect(lost.value).toBe('0 wins');
    });
});
