/**
 * SOLID ROWS (2026-12-06, src/core/solid-rows.js). Olov, of Odyssey's orb 8: the rubble rows
 * "behave strangely when you clear the first row". A garbage row was whole only until the next
 * clear: the first clear anywhere on the board split every rubble row into the loose runs between
 * its gaps, and each run with nothing under it fell into the row below. An Odyssey orb's starting
 * rows and its rising tide are now solid rows: one body each until cleared, in the game and in the
 * bots' simulators alike.
 */
import { describe, expect, it } from 'vitest';

import { COLS, HIDDEN_ROWS } from '../../src/core/constants.js';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { findConnectedComponents } from '../../src/core/cascade-helpers.js';
import { resolveCascade } from '../../src/core/cascade-resolver.js';
import { processPhysics } from '../../src/core/physics.js';
import { applyGarbage, GameState } from '../../src/core/game.js';
import { columnsToMask, maskArrayToBits } from '../../src/core/garbage.js';
import { SOLID_ROW_ID, isSolidRowId, solidRowId } from '../../src/core/solid-rows.js';
import { simulatePlacement } from '../../src/core/ai/cascade-simulator.js';
import { readGravityBoard } from '../../src/core/ai/gravity-search.js';
import { SOLID_ROW_LABEL, settleLabelledBoard } from '../../src/core/stillfall/stillfall-cascade.js';
import { GameplayHybridEngine } from '../../src/core/odyssey/GameplayHybridEngine.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { countRubbleRows } from '../../src/core/odyssey/odyssey-rubble.js';
import { createOdysseyTide } from '../../src/core/odyssey/odyssey-tide.js';

const isRubble = (cell) => Boolean(cell) && (cell.type === 'GARBAGE' || cell.type === 'CLEAN_GARBAGE');
const emptyGrid = (rows) => Array.from({ length: rows }, () => Array(COLS).fill(null));
const clonePieces = (pieces) => pieces.map((piece) => ({ ...piece, shape: piece.shape.map((row) => row.slice()) }));
/** The board's last `rows` rows as text: '#' rubble, a letter for a piece, '.' empty. */
const draw = (grid, rows) => grid.slice(grid.length - rows)
    .map((row) => row.map((cell) => {
        if (!cell) return '.';
        return isRubble(cell) ? '#' : String(cell.type)[0];
    }).join(''));
const occupied = (grid) => grid.map((row) => row.map((cell) => (cell ? '#' : '.')).join(''));

function startOrb(id) {
    const level = getLevelRegistry().getLevel(id);
    const engine = new GameplayHybridEngine();
    engine.configure(structuredClone(level));
    const state = engine.createGameState({ rngSeed: 7 });
    return { level, engine, state };
}

/** A garbage row entry with gaps at `holes`. */
const rowEntry = (holes, extra = {}) => ({
    type: 'line',
    attackId: 'test',
    variant: 'normal',
    holeMask: maskArrayToBits(columnsToMask(holes)),
    color: '#808080',
    ...extra,
});

describe('a solid row\'s id', () => {
    it('marks it, and nothing else is one', () => {
        expect(solidRowId('odyssey-start-8-0')).toBe(`${SOLID_ROW_ID}odyssey-start-8-0`);
        expect(isSolidRowId(solidRowId('a'))).toBe(true);
        ['garbage-0', 'odyssey-start-8-0', 'T', '', null, undefined, 7, {}].forEach((id) => {
            expect(isSolidRowId(id), String(id)).toBe(false);
        });
    });
});

describe('the split after a clear (findConnectedComponents)', () => {
    const row = (pieceId) => ({
        x: 0, y: 5, shape: [[1, 1, 0, 1, 1, 1, 0, 1, 1, 1]], shapeKey: 'GARBAGE', type: 'GARBAGE', color: '#808080', pieceId,
    });

    it('keeps a solid row one body across its gaps', () => {
        const pieces = findConnectedComponents(rebuildBoardGridFromPieces([row(solidRowId('r'))], emptyGrid(8)));
        expect(pieces).toHaveLength(1);
        expect(pieces[0]).toMatchObject({
            x: 0, y: 5, pieceId: solidRowId('r'), type: 'GARBAGE', shape: [[1, 1, 0, 1, 1, 1, 0, 1, 1, 1]],
        });
    });

    it('still splits any other row into the runs between its gaps', () => {
        const pieces = findConnectedComponents(rebuildBoardGridFromPieces([row('garbage-0')], emptyGrid(8)));
        expect(pieces.map((piece) => [piece.x, piece.shape[0].length])).toEqual([[0, 2], [3, 3], [7, 3]]);
    });

    it('keeps two solid rows apart, and a solid row apart from a piece it touches', () => {
        const above = { ...row(solidRowId('a')), y: 4 };
        const piece = {
            x: 2, y: 3, shape: [[1]], shapeKey: 'O', type: 'O', color: '#ff0', pieceId: 'o1',
        };
        const pieces = findConnectedComponents(rebuildBoardGridFromPieces(
            [above, row(solidRowId('b')), piece],
            emptyGrid(8),
        ));
        expect(pieces.map((p) => p.pieceId).sort()).toEqual(['o1', solidRowId('a'), solidRowId('b')].sort());
    });
});

describe('orb 8, the board in Olov\'s report', () => {
    // Six rubble rows; a white J on the left, a green T, and a cyan L whose stem fills the top
    // row's last gap. The top row clears.
    const { state } = startOrb(8);
    const height = state.boardGrid.length;
    const top = height - 6;
    const pieces = clonePieces(state.lockedPieces);
    pieces.push({
        x: 0, y: top - 3, shape: [[0, 1], [0, 1], [1, 1]], shapeKey: 'J', type: 'J', color: '#fff', pieceId: 'white',
    });
    pieces.push({
        x: 6, y: top - 1, shape: [[1, 1, 1], [0, 1, 0]], shapeKey: 'T', type: 'T', color: '#0f0', pieceId: 'green',
    });
    pieces.push({
        x: 3, y: top - 1, shape: [[1, 1, 1], [1, 0, 0]], shapeKey: 'L', type: 'L', color: '#0ff', pieceId: 'cyan',
    });

    it('starts as six solid rows', () => {
        expect(state.lockedPieces).toHaveLength(6);
        state.lockedPieces.forEach((piece) => expect(isSolidRowId(piece.pieceId)).toBe(true));
        expect(new Set(state.lockedPieces.map((piece) => piece.pieceId)).size).toBe(6);
        expect(draw(state.boardGrid, 6)).toEqual([
            '###.###.##',
            '##.###.###',
            '#.###.##.#',
            '.###.####.',
            '####.#####',
            '#####.####',
        ]);
    });

    it('clears the top row and leaves every other rubble row as it was', () => {
        const before = rebuildBoardGridFromPieces(pieces, emptyGrid(height));
        expect(draw(before, 9)).toEqual([
            '.J........',
            '.J........',
            'JJ.LLLTTT.',
            '###L###T##',
            '##.###.###',
            '#.###.##.#',
            '.###.####.',
            '####.#####',
            '#####.####',
        ]);
        const result = resolveCascade(pieces, { boardHeight: height, level: 1, lines: 0 });
        expect(result.waves).toHaveLength(1);
        // The pieces on the rubble come down the one row that went. (The white J used to sink
        // two, into the rubble, and the rows under it changed their gaps.)
        expect(draw(result.boardAfter, 9)).toEqual([
            '..........',
            '.J........',
            '.J........',
            'JJ.LLLTTT.',
            '##.###.###',
            '#.###.##.#',
            '.###.####.',
            '####.#####',
            '#####.####',
        ]);
        expect(countRubbleRows(result.boardAfter)).toBe(5);
    });

    it('does the same on the live physics, on the game state the orb itself builds', async () => {
        const live = startOrb(8).state;
        live.lockedPieces.push(...clonePieces(pieces.slice(6)));
        rebuildBoardGridFromPieces(live.lockedPieces, live.boardGrid);
        live.isSeeking = true; // the clear's delays are skipped
        const quiet = new Proxy({}, { get: (_target, name) => (typeof name === 'string' ? () => {} : undefined) });
        await processPhysics(live, quiet);
        expect(draw(live.boardGrid, 6)).toEqual([
            'JJ.LLLTTT.',
            '##.###.###',
            '#.###.##.#',
            '.###.####.',
            '####.#####',
            '#####.####',
        ]);
        expect(countRubbleRows(live.boardGrid)).toBe(5);
    });

    it('is what the bots foresee: both of their simulators give the same board', () => {
        const withoutCyan = pieces.filter((piece) => piece.pieceId !== 'cyan');
        const grid = rebuildBoardGridFromPieces(withoutCyan, emptyGrid(height));
        const cyan = pieces.find((piece) => piece.pieceId === 'cyan');
        const game = resolveCascade(pieces, { boardHeight: height, level: 1, lines: 0 });

        const foreseen = simulatePlacement({ boardGrid: grid }, {
            x: cyan.x, y: cyan.y, shape: cyan.shape, shapeKey: 'L',
        });
        expect(foreseen.totalLines).toBe(1);
        expect(occupied(foreseen.boardGrid)).toEqual(occupied(game.boardAfter));

        const labelled = readGravityBoard(rebuildBoardGridFromPieces(pieces, emptyGrid(height))).cells;
        expect([...labelled].some((id) => id <= -SOLID_ROW_LABEL)).toBe(true);
        expect(settleLabelledBoard(labelled, HIDDEN_ROWS)).toEqual([1]);
        const settled = Array.from({ length: height }, (_, y) => (
            [...labelled.subarray(y * COLS, (y + 1) * COLS)].map((id) => (id ? '#' : '.')).join('')
        ));
        expect(settled).toEqual(occupied(game.boardAfter));
    });
});

describe('every orb that starts with rows', () => {
    const orbs = [];
    for (let id = 1; id <= 60; id += 1) {
        const started = startOrb(id);
        if (countRubbleRows(started.state.boardGrid) > 0) orbs.push({ id, ...started });
    }

    /** Clear a full row lying on the starting rows: what the first clear does to everything else. */
    function firstClear({ state }) {
        const height = state.boardGrid.length;
        const top = state.boardGrid.findIndex((row) => row.some(isRubble));
        const pieces = clonePieces(state.lockedPieces);
        pieces.push({
            x: 0, y: top - 1, shape: [Array(COLS).fill(1)], shapeKey: 'I', type: 'I', color: '#fff', pieceId: 'full',
        });
        const result = resolveCascade(pieces, {
            boardHeight: height, isInfinityMode: state.isInfinityMode, level: 1, lines: 0,
        });
        const before = rebuildBoardGridFromPieces(state.lockedPieces, emptyGrid(height));
        return { before: occupied(before), after: occupied(result.boardAfter), waves: result.waves.length };
    }

    it('has them on thirty-one orbs, each row a solid row', () => {
        expect(orbs).toHaveLength(31);
        orbs.forEach(({ id, state }) => {
            state.lockedPieces.forEach((piece) => expect(isSolidRowId(piece.pieceId), `orb ${id}`).toBe(true));
            const names = state.lockedPieces.map((piece) => piece.pieceId);
            expect(new Set(names).size, `orb ${id}`).toBe(names.length);
        });
    });

    it('keeps every rubble cell where it started through the first clear (it moved on 17 of them)', () => {
        orbs.filter(({ level }) => !level.mechanics?.board?.opening).forEach((orb) => {
            const { before, after, waves } = firstClear(orb);
            expect(waves, `orb ${orb.id}`).toBe(1);
            expect(after, `orb ${orb.id}`).toEqual(before);
        });
    });

    it('still drops the block orb 2\'s opening hangs in the air: that lesson is its first move', () => {
        const orb = orbs.find(({ id }) => id === 2);
        expect(orb.level.mechanics.board.opening).toEqual(['........X.', 'XXXXXXXX..', 'XXXXXXXXX.']);
        const { before, after } = firstClear(orb);
        expect(before.slice(-3)).toEqual(['........#.', '########..', '#########.']);
        expect(after.slice(-3)).toEqual(['..........', '#########.', '#########.']);
    });
});

describe('a solid row moves as one row', () => {
    it('falls whole when the row under it goes, and no part of it drops into a gap further down', () => {
        const height = 12;
        const pieces = [
            // A solid row with gaps at 0 and 5, on a full row of pieces, on a row whose gaps are at 1 and 9.
            {
                x: 0, y: 9, shape: [[0, 1, 1, 1, 1, 0, 1, 1, 1, 1]], shapeKey: 'GARBAGE', type: 'GARBAGE', color: '#808080', pieceId: solidRowId('upper'),
            },
            {
                x: 0, y: 10, shape: [Array(COLS).fill(1)], shapeKey: 'I', type: 'I', color: '#fff', pieceId: 'full',
            },
            {
                x: 0, y: 11, shape: [[1, 0, 1, 1, 1, 1, 1, 1, 1, 0]], shapeKey: 'GARBAGE', type: 'GARBAGE', color: '#808080', pieceId: solidRowId('lower'),
            },
        ];
        const result = resolveCascade(pieces, {
            boardHeight: height, isInfinityMode: true, level: 1, lines: 0,
        });
        // The upper row comes down one row and stops: its cells over the lower row's gaps (columns
        // 1 and 9) stay in the row with the rest.
        expect(occupied(result.boardAfter).slice(-3)).toEqual([
            '..........',
            '.####.####',
            '#.#######.',
        ]);
        expect(result.lockedPiecesAfter.map((piece) => piece.pieceId).sort())
            .toEqual([solidRowId('lower'), solidRowId('upper')].sort());
    });
});

describe('who gets solid rows', () => {
    /** Two garbage rows, the upper one's first cell over the lower one's gap, then a clear above them. */
    function clearAbove(extraFor) {
        const state = new GameState();
        // Top to bottom: gap at column 1 (so column 0 stands alone), then gap at column 0.
        applyGarbage(state, [rowEntry([1], extraFor(0)), rowEntry([0], extraFor(1))], { settleFloatingBlocks: false });
        const height = state.boardGrid.length;
        const pieces = clonePieces(state.lockedPieces);
        pieces.push({
            x: 0, y: height - 3, shape: [Array(COLS).fill(1)], shapeKey: 'I', type: 'I', color: '#fff', pieceId: 'full',
        });
        return occupied(resolveCascade(pieces, { boardHeight: height, level: 1, lines: 0 }).boardAfter).slice(-2);
    }

    it('an entry that names one stays whole; any other row is whole only until the next clear', () => {
        expect(clearAbove((index) => ({ solidRow: `row-${index}` }))).toEqual(['#.########', '.#########']);
        // Versus attacks, Infinity and Odyssey's duels: the lone cell falls into the gap under it, and
        // completes that row.
        expect(clearAbove(() => ({}))).toEqual(['..........', '..########']);
    });

    it('a row that did not ask is never read as one, whatever its attack is called', () => {
        // An attack's id can come from another player's build.
        const state = new GameState();
        applyGarbage(state, [rowEntry([4], { attackId: 'solid-row:mine' })], { settleFloatingBlocks: false });
        applyGarbage(state, [rowEntry([4], { attackId: 'solid-row:mine' })], { joinAttackRows: true });
        // One piece for the plain row, and the joined row's two parts either side of its gap.
        expect(state.lockedPieces).toHaveLength(3);
        state.lockedPieces.forEach((piece) => expect(isSolidRowId(piece.pieceId)).toBe(false));
    });

    it('the rising tide names each of its rows, never the same name twice', () => {
        const tide = createOdysseyTide({
            startSeconds: 0, firstEverySeconds: 1, lastEverySeconds: 1, rampSeconds: 10,
        }, 5);
        const entries = [...tide.take(4), ...tide.take(9)];
        expect(entries.length).toBeGreaterThan(4);
        const names = entries.map((entry) => entry.solidRow);
        names.forEach((name) => expect(name).toMatch(/^odyssey-tide-\d+$/));
        expect(new Set(names).size).toBe(names.length);
    });
});
