import { describe, expect, it } from 'vitest';
import {
    RECORD_MODES, RECORD_MODE_CARDS, allModesLine, formatRecordDate, formatRunLength, odysseyTabHtml,
    recordModeName, recordsPageHtml, scoresTabHtml, stillfallTabHtml, sukhaTabHtml, versusTabHtml,
} from '../../src/ui/records/records-view.js';
import {
    skylineOf, stillfallRecords, sukhaRecords, versusRecords,
} from '../../src/ui/records/records-data.js';

const NOW = new Date('2026-10-17T15:00:00');
const stats = {
    totalGames: 7,
    totalLines: 831,
    byMode: {
        single: {
            totalGames: 4, totalScore: 115360, totalLines: 161, highestScore: 48210, highestLevel: 7,
        },
        infinity: {
            totalGames: 3,
            totalScore: 2054074,
            totalLines: 670,
            highestScore: 987654,
            highestLevel: 22,
            bestCascade: 11,
            longestRun: 1500,
        },
    },
};

/** The words of a page's legend line, in order. */
const legendOf = (facts) => [...facts.matchAll(/<i class="hs-legend__key is-(\w+)"[^>]*><\/i>([^<]*)/g)]
    .map((match) => [match[1], match[2]]);

describe('Records\' lots', () => {
    it('are six, one per mode that keeps records, each with the menu card its empty page plays', () => {
        expect(RECORD_MODES).toEqual(['single', 'infinity', 'stillfall', 'odyssey', 'sukha', 'versus']);
        expect(RECORD_MODES.map(recordModeName)).toEqual(['Single Player', 'Infinity', 'Stillfall', 'Odyssey', 'Sukha', 'Versus']);
        expect(Object.keys(RECORD_MODE_CARDS)).toEqual(RECORD_MODES);
        expect(RECORD_MODE_CARDS.versus).toBe('online-multiplayer-card-btn');
        expect(RECORD_MODE_CARDS.sukha).toBe('sukha-card-btn');
    });
});

describe('Records, Single Player and Infinity', () => {
    it('leads Infinity with its cascade and run length, and shows each run by them', () => {
        const { facts, list } = scoresTabHtml('infinity', {
            scores: [
                {
                    score: 987654, lines: 300, level: 22, cascade: 11, duration: 404, timestamp: NOW.getTime(), mode: 'infinity',
                },
                // Saved before runs kept their cascade: shown by level and lines.
                {
                    score: 612300, lines: 210, level: 18, timestamp: 1700000000000, mode: 'infinity',
                },
            ],
            stats,
            now: NOW,
        });
        expect(facts).toContain('Best cascade');
        expect(facts).toContain('11-chain');
        expect(facts).toContain('25:00');
        expect(facts).toContain('Runs');
        expect(list).toContain('Best runs');
        expect(list).toContain('11-chain cascade · 6:44 · 300 lines');
        expect(list).toContain('Level 18 · 210 lines');
        expect(list).toMatch(/hs-date hs-date--lit"[^>]*>Today</);
    });

    it("counts Single Player's own games, not Infinity's", () => {
        const { facts } = scoresTabHtml('single', {
            scores: [{
                score: 48210, lines: 62, level: 7, timestamp: 1700000000000,
            }],
            stats,
            now: NOW,
        });
        expect(facts).toContain((48210).toLocaleString());
        expect(facts).not.toContain((987654).toLocaleString());
        expect(facts).toContain((28840).toLocaleString()); // the average: 115,360 / 4
    });

    it('says over the facts what a column and a cell of the lot mean, in the lot\'s hue', () => {
        const single = scoresTabHtml('single', { scores: [{ score: 1, level: 1 }], stats }).facts;
        expect(single.indexOf('hs-legend')).toBeLessThan(single.indexOf('hs-stats-grid'));
        expect(single).toContain('<p class="hs-legend" data-hue="aqua">');
        expect(legendOf(single)).toEqual([
            ['on', 'One column is one game, as tall as the level it reached'],
            ['best', 'Your best score'],
            ['last', 'Your latest'],
        ]);
        const infinity = scoresTabHtml('infinity', { scores: [{ score: 1 }], stats }).facts;
        expect(infinity).toContain('data-hue="lavender"');
        expect(legendOf(infinity)[0]).toEqual(['on', 'One column is one run, as tall as the time it lasted']);
    });

    it('offers to play an empty mode only from the main menu', () => {
        const fromMenu = scoresTabHtml('infinity', { scores: [], stats: {}, canStart: true });
        expect(fromMenu.facts).toBe('');
        expect(fromMenu.list).toContain('No Infinity runs yet');
        expect(fromMenu.list).toContain('data-play-card="infinity-card-btn"');
        expect(scoresTabHtml('single', { scores: [], stats: {}, canStart: false }).list)
            .not.toContain('hs-empty__play');
    });

    it('tells a new player that the first game lays the first column', () => {
        const fresh = scoresTabHtml('single', {
            scores: [], stats: {}, canStart: true, newPlayer: true,
        });
        expect(fresh.list).toContain('Your first game lays the first column.');
        expect(fresh.list).toContain('Every game you finish adds a column to the skyline, as tall as the level it reached.');
        expect(fresh.list).toContain('data-play-card="single-player-card-btn"');
        // With other lots played, an empty Single Player lot says so plainly.
        const later = scoresTabHtml('single', { scores: [], stats: {}, newPlayer: false });
        expect(later.list).toContain('No Single Player games yet.');
        expect(later.list).not.toContain('first column');
    });
});

describe('Records, Odyssey', () => {
    const chapters = [
        {
            id: 1, name: 'Earth Core', levels: [1, 2], cleared: 2, stars: 5,
        },
        {
            id: 2, name: 'Deep <Ocean>', levels: [3, 4], cleared: 1, stars: 3,
        },
        {
            id: 3, name: 'Surface World', levels: [5, 6], cleared: 0, stars: 0,
        },
    ];
    const odyssey = {
        summary: {
            completedOrbs: 3, totalOrbs: 6, stars: 8, maxStars: 18, completedChapters: 1, totalChapters: 3,
        },
        chapters,
        completedIds: new Set([1, 2, 3]),
        threeStars: 2,
        next: 4,
    };

    it('shows stars, orbs and chapters, and where the journey goes next', () => {
        const { facts, list } = odysseyTabHtml(odyssey);
        expect(facts).toContain('8 / 18');
        expect(facts).toContain('3 / 6');
        expect(facts).toContain('1 / 3');
        // The lot is the journey as cells now; the page no longer repeats it as a meter.
        expect(facts).not.toContain('sb-meter');
        expect(facts).toContain('data-hue="gold"');
        // A three-star orb is the full gold in the lot, so the legend names it once there is one.
        expect(legendOf(facts)).toEqual([
            ['on', 'One column is one chapter; each cell is an orb you cleared'],
            ['best', 'Three stars'],
            ['last', 'The next orb'],
        ]);
        expect(list).toContain('2 of 2 orbs · 5 of 6 stars');
        expect(list).toMatch(/Earth Core[\s\S]*Complete/);
        expect(list).toMatch(/Deep &lt;Ocean&gt;[\s\S]*Up next/);
        expect(list).not.toContain('<Ocean>');
        // A chapter complete wears the gold tile.
        expect(list.match(/hs-row--gold/g)).toHaveLength(1);
    });

    it('invites a new traveller to begin', () => {
        const fresh = odysseyTabHtml({ ...odyssey, summary: { ...odyssey.summary, completedOrbs: 0 } }, { canStart: true });
        expect(fresh.list).toContain('No Odyssey orbs cleared yet');
        expect(fresh.list).toContain('Begin the journey');
        // A journey that could not be read is an empty lot, not an error.
        expect(odysseyTabHtml(null).list).toContain('No Odyssey orbs cleared yet');
    });
});

describe('Records, Stillfall', () => {
    const puzzles = [
        { id: 'a1', tier: 1 }, { id: 'a2', tier: 1 }, { id: 'a3', tier: 1 },
        { id: 'b1', tier: 2 }, { id: 'b2', tier: 2 },
        { id: 'c1', tier: 3 },
    ];
    const tiers = [{ tier: 1, name: 'First <light>' }, { tier: 2, name: 'Undertow' }, { tier: 3, name: 'Deep fault' }];
    const stillfall = stillfallRecords({
        puzzles, tiers, solved: ['a1', 'a2', 'a3', 'b1', 'gone', 7], open: ['a1', 'a2', 'a3', 'b1', 'b2'],
    });

    it('reads the bank honestly: a solve it no longer has is not counted', () => {
        expect(stillfall.done).toBe(4);
        expect(stillfall.total).toBe(6);
        expect(stillfall.puzzles).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'c1']);
        expect(stillfall.tiers.map((tier) => [tier.done, tier.total, tier.open])).toEqual([
            [3, 3, true], [1, 2, true], [0, 1, false],
        ]);
    });

    it('shows what is solved and left, and each tier with its progress', () => {
        const { facts, list } = stillfallTabHtml(stillfall);
        expect(facts).toContain('data-hue="coral"');
        expect(legendOf(facts)).toEqual([['on', 'One cell is one puzzle, lit when you solve it']]);
        expect(facts).toMatch(/Solved<\/dt><dd[^>]*>4 \/ 6</);
        expect(facts).toMatch(/Remaining<\/dt><dd[^>]*>2</);
        expect(facts).toMatch(/Tiers open<\/dt><dd[^>]*>2 \/ 3</);
        expect(facts).toMatch(/Tiers complete<\/dt><dd[^>]*>1 \/ 3</);
        expect(list).toContain('Tiers');
        expect(list).toMatch(/First &lt;light&gt;[\s\S]*3 of 3 puzzles solved[\s\S]*Complete/);
        expect(list).toMatch(/Undertow[\s\S]*1 of 2 puzzles solved[\s\S]*Open/);
        expect(list).toMatch(/Deep fault[\s\S]*0 of 1 puzzle solved[\s\S]*Locked/);
        expect(list).not.toContain('<light>');
    });

    it('says so when a cell stands for several puzzles, and offers the mode while nothing is solved', () => {
        expect(legendOf(stillfallTabHtml(stillfall, { perCell: 2 }).facts)).toEqual([
            ['on', 'One cell is 2 puzzles, lit when all are solved'], ['last', 'Some solved'],
        ]);
        const empty = stillfallTabHtml(stillfallRecords({ puzzles, tiers, solved: [] }), { canStart: true });
        expect(empty.facts).toBe('');
        expect(empty.list).toContain('No Stillfall puzzles solved yet.');
        expect(empty.list).toContain('data-play-card="stillfall-card-btn"');
        expect(stillfallTabHtml(null).list).toContain('No Stillfall puzzles solved yet.');
    });
});

describe('Records, Sukha', () => {
    const catalogue = [
        { id: 'FIRST', name: 'Sukha First Breath' }, { id: 'TIDE', name: 'Sukha Tide' }, { id: 'ROOTS', name: 'Sukha Roots' },
    ];
    const day = 86_400_000;
    const log = {
        count: 3,
        seconds: 4320,
        last: { id: 'TIDE', at: NOW.getTime() - 3_600_000 },
        entries: [
            { id: 'FIRST', at: NOW.getTime() - 9 * day, completed: true },
            { id: 'FIRST', at: NOW.getTime() - 8 * day, completed: false },
            { id: 'FIRST', at: NOW.getTime() - 8 * day + 60_000, completed: true },
            { id: 'TIDE', at: NOW.getTime() - 3_600_000, completed: true },
            { id: 'OLD-NAME', at: NOW.getTime() - 30 * day, completed: true },
        ],
    };
    const sukha = sukhaRecords(log, catalogue);

    it('counts every sitting the log kept, by session, and the days practised', () => {
        expect(sukha.sessions.map((session) => [session.id, session.times, session.completed])).toEqual([
            ['FIRST', 3, 2], ['TIDE', 1, 1], ['ROOTS', 0, 0],
        ]);
        expect(sukha.practised).toBe(2);
        expect(sukha.days).toBe(4);
        expect(sukha.completed).toBe(3);
    });

    it('shows the practice, and each session with its count and its last sitting', () => {
        const { facts, list } = sukhaTabHtml(sukha, { now: NOW });
        expect(facts).toContain('data-hue="mint"');
        expect(legendOf(facts)).toEqual([['on', 'One column is one session, a cell for each time you practised it']]);
        expect(facts).toMatch(/Sessions practised<\/dt><dd[^>]*>2 \/ 3</);
        expect(facts).toMatch(/Days practised<\/dt><dd[^>]*>4</);
        expect(facts).toMatch(/Sessions completed<\/dt><dd[^>]*>3</);
        expect(facts).toMatch(/Time practised<\/dt><dd[^>]*>1 h 12 min</);
        expect(list).toMatch(/Sukha First Breath[\s\S]*Practised 3 times · 2 completed/);
        expect(list).toMatch(/Sukha Tide[\s\S]*Practised once[\s\S]*hs-date hs-date--lit">Today</);
        expect(list).toMatch(/Sukha Roots[\s\S]*Not practised yet/);
    });

    it('still knows the last session of a log from before sittings were kept, and offers a first one', () => {
        const old = sukhaRecords({ count: 2, seconds: 900, last: { id: 'ROOTS', at: 1_700_000_000_000 } }, catalogue);
        expect(old.sessions.map((session) => session.times)).toEqual([0, 0, 1]);
        expect(old.practised).toBe(1);
        expect(old.days).toBe(1);
        const empty = sukhaTabHtml(sukhaRecords(null, catalogue), { canStart: true });
        expect(empty.list).toContain('No Sukha sessions practised yet.');
        expect(empty.list).toMatch(/data-play-card="sukha-card-btn">Choose a session</);
    });
});

describe('Records, Versus', () => {
    const run = (win, kills, lines = 40, duration = 300) => ({
        mode: 'ffa', owner: null, win, kills, lines, duration,
    });
    const versus = versusRecords({
        recordBook: {
            runs: {
                'ffa:m1:1': run(true, 2),
                'single-run': {
                    mode: 'single', score: 100, lines: 3, level: 1,
                },
                'ffa:m2:1': run(false, 1, 12, 120),
                'ffa:m3:1': run(true, 5, 96, 660),
                'ffa:bad:1': { mode: 'ffa', kills: -4, win: true },
                'ffa:m4:1': { ...run('<b>', 0), lines: 0, duration: 0 },
            },
        },
    });

    it('reads the online matches of the record book in the order they were saved', () => {
        expect(versus.matches).toEqual([
            {
                win: true, kills: 2, lines: 40, minutes: 5,
            },
            {
                win: false, kills: 1, lines: 12, minutes: 2,
            },
            {
                win: true, kills: 5, lines: 96, minutes: 11,
            },
            {
                win: false, kills: 0, lines: 0, minutes: 0,
            },
        ]);
        expect(versus.wins).toBe(2);
        expect(versus.kills).toBe(8);
        expect(versusRecords(null).matches).toEqual([]);
    });

    it('shows matches, wins and knockouts, and the latest matches first with the best one in gold', () => {
        const { facts, list } = versusTabHtml(versus);
        expect(facts).toContain('data-hue="sky"');
        expect(legendOf(facts)).toEqual([
            ['on', 'One column is one match; a win stands a cell taller for every knockout'],
            ['best', 'Most knockouts'],
            ['last', 'A loss'],
        ]);
        expect(facts).toMatch(/Matches<\/dt><dd[^>]*>4</);
        expect(facts).toMatch(/Wins<\/dt><dd[^>]*>2</);
        expect(facts).toMatch(/Knockouts<\/dt><dd[^>]*>8</);
        const rows = list.split('<li ').slice(1);
        expect(rows).toHaveLength(4);
        expect(rows[0]).toContain('Loss');
        expect(rows[0]).toContain('0 knockouts · 0 lines');
        expect(rows[1]).toContain('Win');
        expect(rows[1]).toContain('5 knockouts · 96 lines · 11 min');
        expect(rows[1]).toContain('hs-row--gold');
        expect(rows[2]).toContain('1 knockout · 12 lines · 2 min');
        expect(list.match(/hs-row--gold/g)).toHaveLength(1);
        expect(list).not.toContain('<b>');
    });

    it('says where online matches land while there are none, with a way on only where one exists', () => {
        const none = versusTabHtml(versusRecords({}));
        expect(none.facts).toBe('');
        expect(none.list).toContain('Online matches you finish land here.');
        expect(none.list).not.toContain('hs-empty__play');
        expect(versusTabHtml(null, { canStart: true }).list).toMatch(/data-play-card="online-multiplayer-card-btn">Find a match</);
    });
});

describe('Records, a lot\'s page', () => {
    const data = {
        stats,
        scores: {
            single: Array.from({ length: 30 }, (_, i) => ({
                score: 9000 - i, level: 2, lines: 5, timestamp: 1700000000000 + i,
            })),
            infinity: [],
        },
        odyssey: null,
        stillfall: null,
        sukha: null,
        versus: null,
    };

    it('lists the ten best games of the hundred the lot may draw from', () => {
        const { list } = recordsPageHtml('single', data);
        expect(list.split('<li ').slice(1)).toHaveLength(10);
        expect(list).toContain((9000).toLocaleString());
        expect(list).not.toContain((8990).toLocaleString());
    });

    it('gives every lot a page, empty where its mode has nothing saved', () => {
        expect(recordsPageHtml('infinity', data).list).toContain('No Infinity runs yet.');
        expect(recordsPageHtml('stillfall', data).list).toContain('No Stillfall puzzles solved yet.');
        expect(recordsPageHtml('odyssey', data).list).toContain('No Odyssey orbs cleared yet.');
        expect(recordsPageHtml('sukha', data).list).toContain('No Sukha sessions practised yet.');
        expect(recordsPageHtml('versus', data).list).toContain('Online matches you finish land here.');
    });
});

describe('Records, what was read as a skyline', () => {
    it('hands each lot its own saved data, and the lifetime bests only to a lot with games', () => {
        const skyline = skylineOf({
            stats: {
                ...stats,
                recordBook: {
                    runs: {
                        'ffa:a:1': {
                            mode: 'ffa', owner: null, win: true, kills: 3, lines: 20, duration: 240,
                        },
                    },
                },
            },
            scores: {
                single: [{
                    score: 900, level: 4, lines: 12, timestamp: 1700000000000,
                }],
                infinity: [],
            },
            odyssey: {
                chapters: [{ levels: [1, 2] }, { levels: [3] }],
                completedIds: new Set([1]),
                starsById: new Map([[1, 3]]),
                next: 2,
            },
            stillfall: stillfallRecords({
                puzzles: [{ id: 'a', tier: 1 }, { id: 'b', tier: 1 }], tiers: [{ tier: 1, name: 'One' }], solved: ['b'],
            }),
            sukha: sukhaRecords(
                { count: 1, seconds: 300, entries: [{ id: 'TIDE', at: NOW.getTime(), completed: true }] },
                [{ id: 'FIRST', name: 'Sukha First Breath' }, { id: 'TIDE', name: 'Sukha Tide' }],
            ),
            versus: versusRecords({
                recordBook: {
                    runs: {
                        'ffa:a:1': {
                            mode: 'ffa', owner: null, win: true, kills: 3, lines: 20, duration: 240,
                        },
                    },
                },
            }),
        });
        const [single, infinity, stillfall, odyssey, sukha, versus] = skyline.lots;
        // The lifetime best (48,210) is higher than the one saved game.
        expect(single.label).toBe(`Single Player: best score ${(48210).toLocaleString()}`);
        expect(single.columns).toEqual([['best', 'best', 'best', 'best']]);
        // No saved run: an empty lot, whatever the lifetime statistics hold.
        expect(infinity.empty).toBe(true);
        expect(stillfall.columns.slice(0, 2)).toEqual([['off'], ['on']]);
        expect(stillfall.value).toBe('1 / 2');
        expect(odyssey.columns).toEqual([['best', 'last'], ['off']]);
        expect(sukha.columns).toEqual([['off'], ['on']]);
        expect(versus.columns).toEqual([['best', 'best', 'best', 'best']]);
        expect(skyline.rows).toBe(12);
    });

    it('stands every lot empty where nothing could be read', () => {
        const skyline = skylineOf({
            stats: {}, scores: { single: [], infinity: [] }, odyssey: null, stillfall: null, sukha: null, versus: null,
        });
        expect(skyline.empty).toBe(true);
        expect(skyline.rows).toBe(5);
    });
});

describe('Records formatting', () => {
    it('writes run lengths, today, and the all-modes line', () => {
        expect(formatRunLength(404)).toBe('6:44');
        expect(formatRunLength(4325)).toBe('1:12:05');
        expect(formatRecordDate(NOW.getTime() - 3600000, NOW)).toEqual({ text: 'Today', today: true });
        expect(formatRecordDate(1700000000000, NOW).today).toBe(false);
        expect(allModesLine(stats)).toBe('All modes · 7 games · 831 lines cleared');
        expect(allModesLine({ totalGames: 0 })).toBe('');
    });
});
