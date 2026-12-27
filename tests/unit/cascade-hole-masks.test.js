import { describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/game.js';
import {
    calculateCascadeHoleColumns, processPhysicsLegacy, processPhysicsResolved,
} from '../../src/core/physics.js';

describe('cascade hole masks', () => {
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
