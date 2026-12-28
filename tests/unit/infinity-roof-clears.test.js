import { describe, expect, it } from 'vitest';
import {
    canPlacePiece, GameState, hardDrop, rotate, spawnPiece,
} from '../../src/core/game.js';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { processPhysicsLegacy, processPhysicsResolved, tryProcessNoClearSync } from '../../src/core/physics.js';
import { armCascadeShadow, settleCascadeShadow } from '../../src/core/cascade-shadow.js';

function createRoofClearState(isInfinityMode, row) {
    const state = new GameState({ isInfinityMode, initialInfinityRows: 100, maxRows: 100 });
    state.isSeeking = true; // Skip animation waits; run actual wave commits and gravity.
    state.lockedPieces = [{
        x: 0, y: row, shape: [Array(10).fill(1)], pieceId: 1, shapeKey: 'I',
    }];
    rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
    return state;
}

describe('Infinity has no hidden rows during cascade resolution', () => {
    it('keeps every surviving cell of a wall kick through the roof', async () => {
        const state = new GameState({
            isInfinityMode: true, initialInfinityRows: 40, maxRows: 40,
        });
        state.isSeeking = true;
        const block = (x, y, height, width) => ({
            x, y, shape: Array.from({ length: height }, () => Array(width).fill(1)), pieceId: x + 1, shapeKey: 'I',
        });
        // A one-cell notch allows a vertical I to lock halfway through the roof.
        state.lockedPieces = [block(0, 1, 1, 6), block(7, 1, 1, 3), block(1, 2, 38, 8)];
        state._pieceIdCounter = 10;
        rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
        const cells = () => state.boardGrid.flat().filter(Boolean).length;
        const before = cells();
        state.nextPieces.unshift('I', 'I');
        const first = spawnPiece(state);
        expect(first.y).toBe(-1);
        expect(canPlacePiece(state, first, first.x, -1)).toBe(true);
        expect(rotate(state, 'right')).toBe(true);
        hardDrop(state, null, { spawnPiece: () => spawnPiece(state) });
        await state.latestPhysicsPromise;
        expect(state.lines).toBe(1);
        expect(cells()).toBe(306);
        expect(state.lockedPieces.find((p) => p.pieceId === 11)).toMatchObject({
            x: 6, y: -1, shape: [[1], [1], [1]],
        });
        const count = state.lockedPieces.reduce((sum, p) => sum + p.shape.flat().filter(Boolean).length, 0);
        expect(count).toBe(before + 4 - state.lines * 10);
        expect(state.isGameOver).toBe(true);
        expect(hardDrop(state, null, {})).toBe(false);
        expect(state.piecesPlaced).toBe(1);
        state.reset();
    });

    it.each([true, false])('allows kicks through the roof with Infinity set to %s', (isInfinityMode) => {
        const state = new GameState({ isInfinityMode });
        const piece = { shape: [[1], [1], [1], [1]] };
        expect(canPlacePiece(state, piece, 0, -2)).toBe(true);
        expect(canPlacePiece(state, piece, -1, -2)).toBe(false);
        state.reset();
    });

    for (const resolvePhysics of [processPhysicsLegacy, processPhysicsResolved]) {
        it.each([[0, 1], [1, 2], [1, 100]])(
            `${resolvePhysics.name} keeps a vertical I across roof clear %i above support %i`,
            async (line, support) => {
                const state = createRoofClearState(true, line);
                state.lockedPieces[0].shape[0][9] = 0;
                state.lockedPieces.push({
                    x: 9, y: line - 3, shape: [[1], [1], [1], [1]], pieceId: 2, shapeKey: 'I',
                });
                if (support < 100) {
                    state.lockedPieces.push({
                        x: 9,
                        y: support,
                        shape: Array.from({ length: 100 - support }, () => [1]),
                        pieceId: 3,
                        shapeKey: 'I',
                    });
                }
                rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
                const sample = armCascadeShadow(state);
                await resolvePhysics(state, {});
                expect(state.lines).toBe(1);
                expect(state.lockedPieces.find((p) => p.pieceId === 2)).toMatchObject({
                    x: 9, y: support - 3, shape: [[1], [1], [1]],
                });
                expect(state.boardGrid).toHaveLength(100);
                expect(state.boardGrid.flat().filter((cell) => cell?.id === 2)).toHaveLength(Math.min(3, support));
                expect(settleCascadeShadow(sample, state)).toEqual({ status: 'clean' });
            },
        );

        it.each([0, 1, 2, 3])(`${resolvePhysics.name} clears playable roof row %s`, async (row) => {
            const state = createRoofClearState(true, row);
            const sample = armCascadeShadow(state);
            await resolvePhysics(state, {});
            expect(state.lines).toBe(1);
            expect(state.lockedPieces).toEqual([]);
            expect(state.boardGrid.every((cells) => cells.every((cell) => cell === null))).toBe(true);
            expect(settleCascadeShadow(sample, state)).toEqual({ status: 'clean' });
        });

        it(`${resolvePhysics.name} preserves the standard hidden-row rule`, async () => {
            const state = createRoofClearState(false, 3);
            await resolvePhysics(state, {});
            expect(state.lines).toBe(0);
            expect(state.lockedPieces).toHaveLength(1);
        });
    }

    it('does not take the no-clear shortcut when an Infinity roof row is full', () => {
        const state = createRoofClearState(true, 2);
        expect(tryProcessNoClearSync(state, {})).toBe(false);
        expect(state.lines).toBe(0);
        expect(state.lockedPieces).toHaveLength(1);
    });
});
