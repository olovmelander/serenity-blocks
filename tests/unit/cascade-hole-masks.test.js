import { describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/game.js';
import { CascadeHoles } from '../../src/core/cascade-helpers.js';
import {
    calculateCascadeHoleColumns, processPhysicsLegacy, processPhysicsResolved,
} from '../../src/core/physics.js';

describe('cascade hole masks', () => {
    it('expands every ten-column footprint and merges rows in column order', () => {
        const columns = Array.from({ length: 10 }, (_, x) => x);
        for (let bits = 0; bits < 1024; bits++) {
            const mask = columns.map((x) => Boolean(bits & (1 << x)));
            const footprint = columns.map((x) => ({ x, y: mask[x] ? 1 : 0 }));
            const holes = new CascadeHoles(2, footprint);
            const expected = (row) => (row.some(Boolean) ? row : columns.map((x) => x === 7));
            expect(holes.capture([1, 0], [], [7])).toEqual({
                masks: [expected(mask), expected(mask.map((cell) => !cell))],
                columns,
            });
        }
    });

    it('uses the path before a board delta, and forgets both when another fall starts', () => {
        const holes = new CascadeHoles(3, [{ x: 0, y: 1 }]);
        const board = Array.from({ length: 3 }, () => Array(10).fill(true));
        board[0][1] = false;
        board[1][3] = false;
        holes.beginFall(board);
        holes.moved[1] = 1 << 9;
        board[0][1] = true;
        board[1][3] = true;
        const capture = () => holes.capture([2, 1, 0], board, [2]);
        const mask = (column) => Array.from({ length: 10 }, (_, x) => x === column);
        expect(capture()).toEqual({ masks: [mask(5), mask(9), mask(1)], columns: [1, 5, 9] });
        holes.beginFall(board);
        expect(capture()).toEqual({ masks: [mask(5), mask(5), mask(5)], columns: [5] });
    });

    it('never folds malformed manual columns onto a playable column', () => {
        const holes = new CascadeHoles(1, []);
        expect(holes.capture([0], [], [0.5, '01', '', '3', 7, 37, -1]).columns).toEqual([3, 7]);
    });

    it('combines moved columns without reading the grid again for disabled diagnostics', () => {
        let reads = 0;
        const moved = Array.from({ length: 24 }, () => Array(10).fill(false));
        const watched = {
            get() {
                reads++;
                return true;
            },
        };
        Object.defineProperty(moved[22], 2, watched);
        Object.defineProperty(moved[23], 2, watched);
        moved[22][0] = true;
        moved[23][9] = true;
        expect(calculateCascadeHoleColumns(moved, [23, 22])).toEqual([0, 2, 9]);
        expect(reads).toBe(2);
        expect(calculateCascadeHoleColumns(moved, [12])).toEqual([5]);
    });

    it.each([processPhysicsLegacy, processPhysicsResolved])(
        'isolates display, outgoing garbage and saved masks in %s',
        async (resolve) => {
            const state = new GameState();
            state.isSeeking = true;
            state.lockedPieces = [{
                type: 'GARBAGE',
                shapeKey: 'GARBAGE',
                pieceId: 7,
                x: 0,
                y: 22,
                shape: [Array(10).fill(1), Array(10).fill(1)],
            }];
            state.comboState.lockFootprint = [{ x: 2, y: 23 }, { x: 3, y: 23 }];
            state.comboState.manualColumns = [8, 2, 8];
            const expected = [[2, 3], [2, 8]].map((cols) => Array.from({ length: 10 }, (_, x) => cols.includes(x)));
            let display;
            let outgoing;
            await resolve(state, {
                onLineClear(n, cols, masks, lines) {
                    display = {
                        n, cols, masks, lines,
                    };
                    expect(masks).toEqual(expected);
                    masks[0].fill(false);
                },
                onGarbageReady(summary) {
                    outgoing = summary.holeMask;
                    expect(outgoing).toEqual(expected);
                    outgoing[1].fill(false);
                },
            });
            expect(display).toMatchObject({ n: 2, cols: [2, 3, 8], lines: [23, 22] });
            expect(outgoing).toHaveLength(2);
            expect(state.comboState.holeMask).toEqual(expected);
        },
    );
});
