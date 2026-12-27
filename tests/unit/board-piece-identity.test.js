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
