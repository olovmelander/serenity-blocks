import {
    describe, expect, it, vi,
} from 'vitest';
import { COLS } from '../../src/core/constants.js';
import { markBoardDirty, rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { canPlacePiece, GameState, getGhostLandingY } from '../../src/core/game.js';

const block = { shape: [[1]] };

describe('collision snapshot', () => {
    it('matches the cells in every ten-column pattern including the hidden rows', () => {
        const state = new GameState();
        const { boardGrid } = state;
        const expected = [];
        const actual = [];
        for (let pattern = 0; pattern < 2 ** COLS; pattern++) {
            const y = pattern % boardGrid.length;
            const row = boardGrid[y];
            for (let x = 0; x < COLS; x++) {
                row[x] = Math.floor(pattern / (2 ** x)) % 2 ? { id: x, blind: 3 } : null;
            }
            markBoardDirty(state);
            for (let x = 0; x < COLS; x++) {
                expected.push(row[x] === null);
                actual.push(canPlacePiece(state, block, x + 0.1, y + 0.5));
            }
        }
        expect(actual).toEqual(expected);
    });

    it('does not read visual fields or share changes to the live grid until invalidation', () => {
        const color = vi.fn(() => 'red');
        const state = new GameState({ isInfinityMode: true, initialInfinityRows: 1000 });
        const row = state.boardGrid.at(-2);
        row[COLS - 1] = { get color() { return color(); } };
        state.currentPiece = { ...block, x: COLS - 1, y: 1 };
        expect(getGhostLandingY(state)).toBe(997);
        row[COLS - 1] = null;
        expect(canPlacePiece(state, block, COLS - 1, 998)).toBe(false);
        markBoardDirty(state);
        expect(canPlacePiece(state, block, COLS - 1, 998)).toBe(true);
        expect(getGhostLandingY(state)).toBe(999);
        expect(color).not.toHaveBeenCalled();
    });

    it('clips whole rows before reading their cells and preserves visible fragments in drawing order', () => {
        const read = vi.fn(() => 1);
        const outside = [1];
        Object.defineProperty(outside, 0, { get: read });
        const grid = [Array(COLS).fill({ id: 12 })];
        const fragments = [
            {
                x: -1, y: -0.5, pieceId: 0, shapeKey: 'T', blindTicks: 7, shape: [outside, [1, 1, 1], outside],
            },
            {
                x: 1, y: 0, shapeKey: 'Z', color: 'red', shape: [[1]],
            },
        ];
        expect(rebuildBoardGridFromPieces(fragments, grid)).toBe(grid);
        expect(grid[0]).toEqual([
            {
                id: 0, type: 'T', color: 'T', blind: 7,
            },
            { id: 'Z', type: 'Z', color: 'red' },
            ...Array(COLS - 2).fill(null),
        ]);
        expect(read).not.toHaveBeenCalled();
    });

    it('reads the empty part of a tall well once when caching a settled stack', () => {
        const state = new GameState({ isInfinityMode: true, initialInfinityRows: 1000 });
        const read = vi.fn(() => null);
        Object.defineProperty(state.boardGrid[512], 0, { get: read });
        state.lockedPieces.push({ ...block, x: 9, y: 999 });
        state.boardGrid[999][9] = { id: 0 };
        expect(canPlacePiece(state, block, 9, 999)).toBe(false);
        expect(canPlacePiece(state, block, 9, 998)).toBe(true);
        expect(read).toHaveBeenCalledOnce();
    });

    it('respects floating cells and still restores an entirely empty grid from pieces', () => {
        const state = new GameState();
        state.lockedPieces.push({ ...block, x: 0, y: 2 });
        state.boardGrid[1][3] = { id: 0 };
        expect(canPlacePiece(state, block, 3, 1)).toBe(false);
        expect(canPlacePiece(state, block, 0, 2)).toBe(true);
        state.boardGrid[1][3] = null;
        markBoardDirty(state);
        expect(canPlacePiece(state, block, 0, 2)).toBe(false);
        expect(canPlacePiece(state, block, 3, 1)).toBe(true);
    });

    it('rebuilds the derived cache when a JSON round trip strips its type', () => {
        const state = new GameState();
        state.boardGrid[1][1] = { id: 1 };
        expect(canPlacePiece(state, block, 1, 1)).toBe(false);
        state.boardCache = JSON.parse(JSON.stringify(state.boardCache));
        expect(canPlacePiece(state, block, 1, 1)).toBe(false);
        expect(canPlacePiece(state, block, 1, state.boardGrid.length)).toBe(false);
    });

    it('works from pieces alone and keeps walls, ceiling and floor distinct', () => {
        const state = { lockedPieces: [{ ...block, x: 0, y: 0 }] };
        expect(canPlacePiece(state, block, -1, -1)).toBe(false);
        expect(canPlacePiece(state, block, COLS, 0)).toBe(false);
        expect(canPlacePiece(state, block, 0, -1)).toBe(true);
        expect(canPlacePiece(state, block, 0, 0)).toBe(false);
        expect(canPlacePiece(state, block, 1, 0)).toBe(true);
        expect(canPlacePiece(state, block, 0, new GameState().boardGrid.length)).toBe(false);
    });
});
