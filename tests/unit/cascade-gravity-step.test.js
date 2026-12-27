import { describe, expect, it } from 'vitest';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { applyGravity } from '../../src/core/physics.js';

function fall(height, pieces) {
    const boardGrid = Array.from({ length: height }, () => Array(10).fill(null));
    rebuildBoardGridFromPieces(pieces, boardGrid);
    const state = { boardGrid, lockedPieces: pieces, isSeeking: true };
    const moved = boardGrid.map(() => Array(10).fill(false));
    const frames = [];
    const draw = () => {
        if (frames.length > height + 2) throw new Error('Gravity continued below the floor');
        frames.push(pieces.map((piece) => piece.y));
    };
    return applyGravity(state, draw, moved).then(() => ({ frames, moved, boardGrid }));
}

describe('cascade gravity steps', () => {
    it('never counts empty fragments as a falling row', async () => {
        const { frames, moved, boardGrid } = await fall(4, [
            {
                x: 2, y: 1, shape: [[0, 0]], pieceId: 7,
            },
            {
                x: 3, y: 1, shape: [[1]], pieceId: 8,
            },
        ]);
        expect(frames).toEqual([[1, 2], [1, 3]]);
        expect(moved.flat().filter(Boolean)).toHaveLength(2);
        expect(boardGrid[3][3].id).toBe(8);
    });

    it('rechecks an overhang after the fragment beneath it moves later in the same step', async () => {
        const { frames, moved, boardGrid } = await fall(7, [
            {
                x: 0, y: 3, shape: [[1, 1], [1, 0]], pieceId: 'shelf',
            },
            {
                x: 1, y: 4, shape: [[1]], pieceId: 'support',
            },
        ]);
        expect(frames).toEqual([[3, 5], [4, 6], [5, 6]]);
        expect(moved.map((row) => row.slice(0, 2))).toEqual([
            [false, false], [false, false], [false, false], [false, false],
            [true, true], [true, true], [true, true],
        ]);
        expect(boardGrid[5].slice(0, 2).map((cell) => cell.id)).toEqual(['shelf', 'shelf']);
        expect(boardGrid[6].slice(0, 2).map((cell) => cell.id)).toEqual(['shelf', 'support']);
    });

    it('marks only the visible positions of a shape that starts above the roof', async () => {
        const { frames, moved, boardGrid } = await fall(4, [
            {
                x: 9, y: -2, shape: [[1], [1], [1]], pieceId: 7,
            },
        ]);
        expect(frames).toEqual([[-1], [0], [1]]);
        expect(moved.map((row) => row[9])).toEqual([true, true, true, true]);
        expect(boardGrid.map((row) => row[9]?.id)).toEqual([undefined, 7, 7, 7]);
    });
});
