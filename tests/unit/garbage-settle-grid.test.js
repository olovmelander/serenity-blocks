import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as board from '../../src/core/board.js';
import { COLS } from '../../src/core/constants.js';
import { insertGarbageEntries } from '../../src/core/garbage.js';

const row = (hole) => ({ type: 'line', holeMask: hole === null ? 0 : 1 << (COLS - 1 - hole) });

describe('garbage settle scratch grid', () => {
    afterEach(() => vi.restoreAllMocks());

    it.each([false, true])('uses one private grid across both falls and clears (reversed %s)', (reversed) => {
        const rebuild = vi.spyOn(board, 'rebuildBoardGridFromPieces');
        const live = Object.freeze(Array.from({ length: 1000 }, () => Object.freeze(Array(COLS).fill(null))));
        const pieces = [3, 7].map((x) => ({
            x, y: 997, shape: [[1]], pieceId: x, shapeKey: 'T', color: '#f0f',
        }));
        if (reversed) pieces.reverse();
        const result = insertGarbageEntries(pieces, [row(3), row(7)], {
            boardGrid: live, isInfinityMode: true,
        });

        expect(result.settleClearedRows).toEqual([998, 999]);
        expect(result.settledSteps).toBe(7);
        expect(result.settleWaves.map((wave) => wave.holeMasks)).toEqual([3, 7].map((column) => [
            Array.from({ length: COLS }, (_, x) => x === column),
        ]));
        expect(result.linesAfterInsertion).toEqual([]);
        expect(pieces).toEqual([]);
        const grids = new Set(rebuild.mock.calls.map(([, grid]) => grid));
        expect(grids.has(live)).toBe(false);
        expect(grids.size).toBe(1);
    });
});
