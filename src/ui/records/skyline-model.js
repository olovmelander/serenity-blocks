// @ts-check

/**
 * @fileoverview Records as a skyline: the six modes are six lots on one ground line, and
 * every game is a column of cells. This file turns what the game already saves into those
 * lots. It is pure: no DOM, no storage. records-data.js reads the stores, records-view.js
 * draws the lots (docs/MENU_UI_OVERHAUL_2026-10.md §13).
 *
 * Saved values can arrive from another device through Steam Cloud, so every one is coerced
 * to a finite number here, and a lot's `value`, `unit` and `label` are text for
 * `textContent` or an escaped attribute, never markup (audit SCORE-17).
 */

/** Columns in a lot whose columns are games, runs or matches. */
export const SKYLINE_COLUMNS = 12;
/** Rows a column can stand. */
export const SKYLINE_ROWS = 12;
/** Rows the skyline keeps while every lot is empty (a new player). */
export const SKYLINE_EMPTY_ROWS = 5;

/** The lots in tab order, with the modes' menu hues (keystone-menu.css `--sb-mode`). */
export const SKYLINE_LOTS = Object.freeze([
    Object.freeze({ id: 'single', name: 'Single Player', hue: 'aqua' }),
    Object.freeze({ id: 'infinity', name: 'Infinity', hue: 'lavender' }),
    Object.freeze({ id: 'stillfall', name: 'Stillfall', hue: 'coral' }),
    Object.freeze({ id: 'odyssey', name: 'Odyssey', hue: 'gold' }),
    Object.freeze({ id: 'sukha', name: 'Sukha', hue: 'mint' }),
    Object.freeze({ id: 'versus', name: 'Versus', hue: 'sky' }),
]);

/**
 * A cell, from the floor up: `on` lit in the lot's hue, `best` gold, `last` outlined,
 * `off` a faint plot.
 * @typedef {'on' | 'best' | 'last' | 'off'} CellState
 */

/**
 * @typedef {object} SkylineLot
 * @property {string} id
 * @property {string} name
 * @property {string} hue
 * @property {string} value what the lot is proudest of ("18,420", "6:44", "23 / 138"), "—" when empty
 * @property {string} unit what the value counts ("best score")
 * @property {CellState[][]} columns left to right, each from the floor up
 * @property {boolean} empty nothing saved for this mode yet
 * @property {boolean} spaced its columns stand apart (a chapter, a session), not side by side
 * @property {string} label the lot's accessible name ("Single Player: best score 18,420")
 * @property {number} [perCell] Stillfall: puzzles one cell stands for (1 unless the bank outgrows the lot)
 */

/**
 * @typedef {object} SkylineSaved
 * @property {{ games?: unknown, bestScore?: unknown }} [single]
 * @property {{ games?: unknown, longestRun?: unknown }} [infinity]
 * @property {{ puzzles?: unknown, solved?: unknown }} [stillfall] the bank's ids in order, the solved ids
 * @property {{ chapters?: unknown, completed?: unknown, stars?: unknown, next?: unknown }} [odyssey]
 * @property {{ sessions?: unknown, counts?: unknown }} [sukha] the catalogue's ids in order, times practised by id
 * @property {{ matches?: unknown }} [versus] online matches, oldest first
 */

/** @param {unknown} value @returns {number} a finite number, never negative */
function count(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
}

/** @param {unknown} value @returns {any[]} */
const list = (value) => (Array.isArray(value) ? value : []);

/** @param {number} height @param {CellState} state @returns {CellState[]} */
const column = (height, state) => Array.from({ length: height }, () => state);

/** @param {number} columns @returns {CellState[][]} one faint plot per column */
const plots = (columns) => Array.from({ length: columns }, () => column(1, 'off'));

/** "6:44", or "1:12:05" past an hour. @param {unknown} seconds */
export function formatRunLength(seconds) {
    const total = Math.round(count(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = String(total % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
}

/**
 * Heights in rows for values on one axis. Up to `rows` a value is its own height; once the
 * tallest is over `rows`, all scale so the tallest stands `rows`. Anything played is at
 * least one cell.
 * @param {number[]} values
 * @param {number} [rows]
 * @returns {number[]}
 */
export function scaleHeights(values, rows = SKYLINE_ROWS) {
    const tallest = Math.max(0, ...values);
    return values.map((value) => {
        const height = tallest > rows ? Math.round((value / tallest) * rows) : Math.round(value);
        return Math.min(rows, Math.max(1, height));
    });
}

/**
 * One cell standing for several things: lit when all of them are lit (gold when all are
 * gold), `last` when some are, else a plot.
 * @param {CellState[]} group
 * @returns {CellState}
 */
function together(group) {
    const lit = group.filter((state) => state === 'on' || state === 'best').length;
    if (lit === group.length) return group.every((state) => state === 'best') ? 'best' : 'on';
    return lit > 0 || group.includes('last') ? 'last' : 'off';
}

/**
 * Cells that stand for several things each once there are more than `limit` of them.
 * @param {CellState[]} states
 * @param {number} limit
 * @returns {{ cells: CellState[], per: number }}
 */
function condense(states, limit) {
    if (states.length <= limit) return { cells: states, per: 1 };
    const per = Math.ceil(states.length / limit);
    /** @type {CellState[]} */
    const cells = [];
    for (let start = 0; start < states.length; start += per) cells.push(together(states.slice(start, start + per)));
    return { cells, per };
}

/**
 * A column no taller than the lot: past `rows` cells, the top cell stands for all the rest
 * (a chapter of fourteen orbs is eleven cells and a twelfth for its last three).
 * @param {CellState[]} states
 * @param {number} [rows]
 * @returns {CellState[]}
 */
function capped(states, rows = SKYLINE_ROWS) {
    if (states.length <= rows) return states;
    return [...states.slice(0, rows - 1), together(states.slice(rows - 1))];
}

/**
 * @param {typeof SKYLINE_LOTS[number]} lot
 * @param {{ columns: number, spaced?: boolean, unit: string, none: string }} empty
 * @returns {SkylineLot}
 */
function emptyLot(lot, {
    columns, spaced = false, unit, none,
}) {
    return {
        ...lot, value: '—', unit, columns: plots(columns), empty: true, spaced, label: `${lot.name}: ${none}`,
    };
}

/**
 * The saved games a game lot shows: the twelve most recent, oldest left, with the best
 * one always among them (it takes the oldest one's place when it is older than all twelve).
 * The best is the highest `rank`: the score, unless the lot is named for something else.
 * @param {unknown} games
 * @param {(game: { score: number, level: number, duration: number }) => number} [rank]
 */
function shownGames(games, rank = (game) => game.score) {
    const played = list(games)
        .filter((game) => game && typeof game === 'object')
        .map((game, index) => ({
            score: count(game.score),
            level: count(game.level),
            duration: count(game.duration),
            at: count(game.timestamp),
            index,
        }))
        .sort((a, b) => a.at - b.at || a.index - b.index);
    // The best; of two equal ones, the newer.
    const best = played.reduce(
        (top, game) => (!top || rank(game) >= rank(top) ? game : top),
        /** @type {any} */ (null),
    );
    const shown = played.slice(-SKYLINE_COLUMNS);
    if (best && !shown.includes(best)) shown[0] = best;
    return { played, shown, best };
}

/**
 * @param {ReturnType<typeof shownGames>} games
 * @param {number[]} heights
 * @returns {CellState[][]}
 */
function gameColumns({ shown, best }, heights) {
    return shown.map((game, index) => {
        if (game === best) return column(heights[index], 'best');
        return column(heights[index], index === shown.length - 1 ? 'last' : 'on');
    });
}

/**
 * @param {SkylineSaved['single']} saved
 * @param {(value: number) => string} formatNumber
 * @returns {SkylineLot}
 */
function singleLot(saved, formatNumber) {
    const lot = SKYLINE_LOTS[0];
    const games = shownGames(saved?.games);
    if (!games.played.length) {
        return emptyLot(lot, { columns: SKYLINE_COLUMNS, unit: 'no games yet', none: 'no games yet' });
    }
    const value = formatNumber(Math.max(count(saved?.bestScore), games.best.score));
    return {
        ...lot,
        value,
        unit: 'best score',
        columns: gameColumns(games, scaleHeights(games.shown.map((game) => game.level))),
        empty: false,
        spaced: false,
        label: `${lot.name}: best score ${value}`,
    };
}

/**
 * @param {SkylineSaved['infinity']} saved
 * @param {(value: number) => string} formatNumber
 * @returns {SkylineLot}
 */
function infinityLot(saved, formatNumber) {
    const lot = SKYLINE_LOTS[1];
    // Gold marks the run the lot is named for: the longest, where runs kept their length.
    const timed = list(saved?.games).some((game) => count(game?.duration) > 0);
    const games = shownGames(saved?.games, timed ? (game) => game.duration : undefined);
    if (!games.played.length) {
        return emptyLot(lot, { columns: SKYLINE_COLUMNS, unit: 'not yet', none: 'no runs yet' });
    }
    // A run stands as tall as it lasted. One saved before runs kept their length stands by its
    // score instead, against the best score shown.
    const { shown } = games;
    const byTime = scaleHeights(shown.map((game) => game.duration));
    const byScore = scaleHeights(shown.map((game) => game.score));
    const heights = shown.map((game, index) => (game.duration > 0 ? byTime[index] : byScore[index]));
    const longest = Math.max(count(saved?.longestRun), ...games.played.map((game) => game.duration));
    const value = longest > 0 ? formatRunLength(longest) : formatNumber(games.best.score);
    const unit = longest > 0 ? 'longest run' : 'best score';
    return {
        ...lot,
        value,
        unit,
        columns: gameColumns(games, heights),
        empty: false,
        spaced: false,
        label: `${lot.name}: ${unit} ${value}`,
    };
}

/** @param {SkylineSaved['stillfall']} saved @returns {SkylineLot} */
function stillfallLot(saved) {
    const lot = SKYLINE_LOTS[2];
    const bank = [...new Set(list(saved?.puzzles).filter((id) => typeof id === 'string'))];
    const solved = new Set(list(saved?.solved).filter((id) => typeof id === 'string'));
    const done = bank.filter((id) => solved.has(id)).length;
    if (!done) {
        return emptyLot(lot, { columns: SKYLINE_COLUMNS, unit: 'not yet', none: 'no puzzles solved yet' });
    }
    // One cell per puzzle in bank order, row by row from the floor.
    const { cells, per } = condense(
        bank.map((id) => (solved.has(id) ? 'on' : 'off')),
        SKYLINE_COLUMNS * SKYLINE_ROWS,
    );
    return {
        ...lot,
        value: `${done} / ${bank.length}`,
        unit: 'puzzles solved',
        columns: Array.from(
            { length: SKYLINE_COLUMNS },
            (_, x) => cells.filter((_cell, index) => index % SKYLINE_COLUMNS === x),
        ),
        empty: false,
        spaced: false,
        label: `${lot.name}: ${done} of ${bank.length} puzzles solved`,
        perCell: per,
    };
}

/** @param {SkylineSaved['odyssey']} saved @returns {SkylineLot} */
function odysseyLot(saved) {
    const lot = SKYLINE_LOTS[3];
    const chapters = list(saved?.chapters).map((chapter) => list(chapter?.levels));
    const completedIds = saved?.completed instanceof Set || Array.isArray(saved?.completed) ? saved.completed : [];
    const completed = new Set([...completedIds].map(Number));
    const starsById = /** @type {any} */ (saved?.stars);
    const starsOf = (/** @type {unknown} */ id) => count(
        starsById instanceof Map ? starsById.get(id) : starsById?.[String(id)],
    );
    const next = Number(saved?.next);
    const total = chapters.reduce((sum, levels) => sum + levels.length, 0);
    const done = chapters.reduce((sum, levels) => sum + levels.filter((id) => completed.has(Number(id))).length, 0);
    if (!done) {
        return emptyLot(lot, {
            columns: chapters.length || SKYLINE_COLUMNS,
            spaced: chapters.length > 0,
            unit: 'not yet',
            none: 'no orbs cleared yet',
        });
    }
    return {
        ...lot,
        value: `${done} / ${total}`,
        unit: 'orbs cleared',
        // One column per chapter, a cell per orb: gold for three stars, outlined for the next to play.
        columns: chapters.map((levels) => capped(levels.map((id) => {
            if (completed.has(Number(id))) return starsOf(id) >= 3 ? 'best' : 'on';
            return Number(id) === next ? 'last' : 'off';
        }))),
        empty: false,
        spaced: true,
        label: `${lot.name}: ${done} of ${total} orbs cleared`,
    };
}

/** @param {SkylineSaved['sukha']} saved @returns {SkylineLot} */
function sukhaLot(saved) {
    const lot = SKYLINE_LOTS[4];
    const sessions = [...new Set(list(saved?.sessions).filter((id) => typeof id === 'string'))];
    const counts = /** @type {Record<string, unknown>} */ (saved?.counts && typeof saved.counts === 'object'
        ? saved.counts : {});
    const times = sessions.map((id) => (Object.hasOwn(counts, id) ? Math.round(count(counts[id])) : 0));
    const practised = times.filter((n) => n > 0).length;
    if (!practised) {
        return emptyLot(lot, {
            columns: sessions.length || SKYLINE_COLUMNS,
            spaced: sessions.length > 0,
            unit: 'not yet',
            none: 'no sessions practised yet',
        });
    }
    return {
        ...lot,
        value: `${practised} / ${sessions.length}`,
        unit: 'sessions practised',
        columns: times.map((n) => (n > 0 ? column(Math.min(SKYLINE_ROWS, n), 'on') : column(1, 'off'))),
        empty: false,
        spaced: true,
        label: `${lot.name}: ${practised} of ${sessions.length} sessions practised`,
    };
}

/** @param {SkylineSaved['versus']} saved @returns {SkylineLot} */
function versusLot(saved) {
    const lot = SKYLINE_LOTS[5];
    const matches = list(saved?.matches).map((match) => ({
        win: match?.win === true,
        kills: Math.floor(count(match?.kills)),
    }));
    if (!matches.length) {
        return emptyLot(lot, { columns: SKYLINE_COLUMNS, unit: 'not yet', none: 'no matches yet' });
    }
    const shown = matches.slice(-SKYLINE_COLUMNS);
    // A win stands a cell, and one more for each knockout. The win with the most is gold.
    const heights = scaleHeights(shown.map((match) => (match.win ? match.kills + 1 : 1)));
    const best = shown.reduce(
        (top, match) => (match.win && (!top || match.kills >= top.kills) ? match : top),
        /** @type {any} */ (null),
    );
    const wins = matches.filter((match) => match.win).length;
    const value = `${wins} ${wins === 1 ? 'win' : 'wins'}`;
    const unit = `of ${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
    return {
        ...lot,
        value,
        unit,
        columns: shown.map((match, index) => {
            // A loss is one outlined cell.
            if (!match.win) return column(1, 'last');
            return column(heights[index], match === best ? 'best' : 'on');
        }),
        empty: false,
        spaced: false,
        label: `${lot.name}: ${value} ${unit}`,
    };
}

/**
 * The skyline: six lots from the saved data.
 * @param {SkylineSaved} [saved]
 * @param {{ formatNumber?: (value: number) => string }} [options]
 * @returns {{ lots: SkylineLot[], empty: boolean, rows: number }}
 */
export function buildSkyline(saved = {}, { formatNumber = (value) => value.toLocaleString() } = {}) {
    const lots = [
        singleLot(saved?.single, formatNumber),
        infinityLot(saved?.infinity, formatNumber),
        stillfallLot(saved?.stillfall),
        odysseyLot(saved?.odyssey),
        sukhaLot(saved?.sukha),
        versusLot(saved?.versus),
    ];
    const empty = lots.every((lot) => lot.empty);
    return { lots, empty, rows: empty ? SKYLINE_EMPTY_ROWS : SKYLINE_ROWS };
}
