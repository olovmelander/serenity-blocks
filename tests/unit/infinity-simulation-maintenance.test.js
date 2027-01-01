import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { markBoardDirty } from '../../src/core/board.js';
import { bindLegacySessionRng } from '../../src/core/session-rng.js';
import { GameState, fillBag, spawnPiece } from '../../src/core/game.js';
import { maintainInfinitySimulation } from '../../src/core/infinity-simulation-maintenance.js';

function createInfinityState({ maxRows = 64, rows = 44 } = {}) {
    return new GameState({
        initialInfinityRows: rows,
        isInfinityMode: true,
        maxRows,
    });
}

function occupy(state, row, column = 0) {
    state.boardGrid[row][column] = { occupied: true };
}

describe('Infinity simulation maintenance', () => {
    it.each([null, 999, 980])('reads the empty prefix once per tick with first cell at %s', (row) => {
        const state = createInfinityState({ rows: 1000, maxRows: 1000 });
        if (row !== null) occupy(state, row, 9);
        const read = vi.fn(() => null);
        Object.defineProperty(state.boardGrid[512], 0, { get: read });
        const result = maintainInfinitySimulation(state);
        expect(result.currentTopRow).toBe(row ?? 999);
        expect(read).toHaveBeenCalledOnce();
        occupy(state, 20);
        expect(maintainInfinitySimulation(state).currentTopRow).toBe(20);
        expect(read).toHaveBeenCalledOnce();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('reuses the settled summit only for the same clean collision grid', () => {
        const state = createInfinityState({ rows: 1000, maxRows: 1000 });
        const cell = vi.fn(() => null);
        Object.defineProperty(state.boardGrid[512], 0, { get: cell });
        bindLegacySessionRng(state, 8088);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        expect(state.boardCacheDirty).toBe(false);
        cell.mockClear();
        for (let tick = 0; tick < 240; tick++) {
            expect(maintainInfinitySimulation(state).currentTopRow).toBe(999);
        }
        expect(cell).toHaveBeenCalledOnce();

        // A restore can supply a replacement grid with the same version.
        state.boardGrid = state.boardGrid.slice();
        state.board = state.boardGrid;
        occupy(state, 980);
        expect(maintainInfinitySimulation(state).currentTopRow).toBe(980);
        // A rebuild can replace just the occupancy masks.
        state.boardCache = state.boardCache.slice();
        occupy(state, 974);
        expect(maintainInfinitySimulation(state).currentTopRow).toBe(974);
        markBoardDirty(state);
        occupy(state, 900);
        expect(maintainInfinitySimulation(state).currentTopRow).toBe(900);
        occupy(state, 800);
        expect(maintainInfinitySimulation(state).currentTopRow).toBe(800);
    });

    it('expands headlessly and returns camera-offset presentation metadata', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const state = createInfinityState();
        occupy(state, 30);

        const result = maintainInfinitySimulation(state);

        expect(result).toEqual({
            previousRowCount: 44,
            rowCount: 54,
            rowsAdded: 10,
            currentTopRow: 40,
            expanded: true,
            gameOver: false,
            gameOverTransitioned: false,
        });
        expect(state.board).toBe(state.boardGrid);
        expect(state.boardGrid[40][0]).toEqual({ occupied: true });
        expect(state.infinityStats.rowsReached).toBe(54);
    });

    it('offsets piece coordinates exactly once across repeated maintenance', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const state = createInfinityState();
        occupy(state, 30);
        state.currentPiece = { y: 5 };
        state.ghostPiece = { y: 8 };
        state.lockedPieces = [{
            y: 30,
            blocks: [{ row: 30, col: 0 }],
        }];

        const first = maintainInfinitySimulation(state);
        const second = maintainInfinitySimulation(state);

        expect(first.rowsAdded).toBe(10);
        expect(second.rowsAdded).toBe(0);
        expect(state.currentPiece.y).toBe(15);
        expect(state.ghostPiece.y).toBe(18);
        expect(state.lockedPieces[0].y).toBe(40);
        expect(state.lockedPieces[0].blocks[0].row).toBe(40);
        expect(state.boardGrid[40][0]).toEqual({ occupied: true });
        expect(state.boardGrid).toHaveLength(54);
    });

    it('caps the final expansion at maxRows', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const state = createInfinityState({ maxRows: 49 });
        occupy(state, 30);

        const first = maintainInfinitySimulation(state);
        const second = maintainInfinitySimulation(state);

        expect(first).toMatchObject({
            previousRowCount: 44,
            rowCount: 49,
            rowsAdded: 5,
            expanded: true,
        });
        expect(second).toMatchObject({ rowCount: 49, rowsAdded: 0, expanded: false });
        expect(state.infinityStats.rowsReached).toBe(49);
    });

    it('transitions roof game-over once when the grid cannot expand', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const state = createInfinityState({ maxRows: 44 });
        occupy(state, 0);

        const first = maintainInfinitySimulation(state);
        const second = maintainInfinitySimulation(state);

        expect(first).toMatchObject({
            rowsAdded: 0,
            currentTopRow: 0,
            gameOver: true,
            gameOverTransitioned: true,
        });
        expect(second).toMatchObject({
            rowsAdded: 0,
            currentTopRow: 0,
            gameOver: true,
            gameOverTransitioned: false,
        });
    });
});
