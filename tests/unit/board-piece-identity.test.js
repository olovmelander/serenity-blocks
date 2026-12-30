import { describe, expect, it } from 'vitest';
import {
    addPieceToGrid, createBoardGrid, rebuildBoardGridFromPieces, removePieceFromGrid, updatePiecePositionInGrid,
} from '../../src/core/board.js';
import { resolveCascade } from '../../src/core/cascade-resolver.js';

function fragment(pieceId, x, y) {
    return {
        pieceId, type: 'T', shapeKey: 'T', color: '#808', shape: [[1]], x, y,
    };
}

describe('fragment identity across board updates', () => {
    it('moves the same four cells through a 1,000-row well without aliasing them', () => {
        const grid = Array.from({ length: 1000 }, () => Array(10).fill(null));
        const piece = { ...fragment(0, 3, 0), shape: [[1, 0], [1, 1], [1, 0]], blindTicks: 7 };
        rebuildBoardGridFromPieces([piece], grid);
        const initial = grid.flat().filter(Boolean);
        const seen = new Set(initial);
        for (let y = 1; y <= 997; y++) {
            piece.y = y;
            updatePiecePositionInGrid(piece, y - 1, grid);
            seen.add(grid[y][3]);
            seen.add(grid[y + 1][3]);
            seen.add(grid[y + 1][4]);
            seen.add(grid[y + 2][3]);
        }
        expect(seen.size).toBe(4);
        expect(grid.flat().filter(Boolean)).toEqual(initial);
        expect(grid[997][3]).toBe(initial[0]);
        piece.y = 996;
        updatePiecePositionInGrid(piece, 997, grid);
        expect(grid[996][3]).toBe(initial[0]);
        expect(grid[999][3]).toBeNull();
    });

    it('rebuilds changed and newly visible cells without borrowing another fragment', () => {
        const piece = { ...fragment(0, 3, -1), shape: [[1, 0], [1, 1]], blindTicks: 2 };
        const grid = rebuildBoardGridFromPieces([piece]);
        const stale = grid[0][3];
        const other = { id: 1, type: 'T', color: piece.color };
        grid[0][4] = other;
        piece.y = 0;
        piece.blindTicks = 0;
        updatePiecePositionInGrid(piece, -1, grid);
        expect(grid[0][4]).toBe(other);
        expect(stale.blind).toBe(2);
        expect(grid[1][3]).not.toBe(stale);
        expect(grid[1][4]).not.toBe(other);
        const expected = rebuildBoardGridFromPieces([piece]);
        expected[0][4] = other;
        expect(grid).toEqual(expected);
    });

    it.each([0, '0', 1])('preserves %j through an incremental move and a full rebuild', (pieceId) => {
        const grid = createBoardGrid();
        const piece = fragment(pieceId, 3, 5);
        addPieceToGrid(piece, grid);
        expect(grid[5][3].id).toBe(pieceId);
        piece.y++;
        updatePiecePositionInGrid(piece, 5, grid);
        expect(grid[5][3]).toBeNull();
        expect(grid[6][3].id).toBe(pieceId);
        expect(rebuildBoardGridFromPieces([piece])).toEqual(grid);
        removePieceFromGrid(piece, grid);
        expect(grid).toEqual(createBoardGrid());
    });

    it('never removes a different piece that uses the shape key as its ID', () => {
        const grid = rebuildBoardGridFromPieces([fragment(undefined, 2, 4)]);
        removePieceFromGrid(fragment(0, 2, 4), grid);
        expect(grid[4][2]?.id).toBe('T');
    });

    it('keeps ID zero separate from a neighbor of the same type during a clear', () => {
        const result = resolveCascade([
            fragment(0, 0, 21),
            fragment('T', 1, 21),
            { ...fragment('row', 0, 22), shape: [Array(10).fill(1)] },
            fragment('support', 0, 23),
        ], { level: 1, lines: 0, linesUntilNextLevel: 15 });
        expect(result.linesAfter).toBe(1);
        expect(result.boardAfter[22][0].id).toBe(0);
        expect(result.boardAfter[22][1]).toBeNull();
        expect(result.boardAfter[23][1].id).toBe('T');
        expect(result.waves[0].gravitySteps).toBe(2);
    });
});
