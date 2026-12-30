import { describe, expect, it } from 'vitest';
import { COLS, SHAPES } from '../../src/core/constants.js';
import {
    canPlacePiece, GameState, getGhostLandingY, hardDrop, rotateShapeMatrix,
} from '../../src/core/game.js';
import { seededRandom } from '../../src/utils/helpers.js';

// Use the single-step movement rule as an independent reference for a full drop.
function stepToLanding(state, piece) {
    let { y } = piece;
    while (y < state.boardGrid.length && canPlacePiece(state, piece, piece.x, y + 1)) y++;
    return y;
}

describe('ghost and hard drop landing', () => {
    it('agrees with one-row moves for all rotations, padded walls and uneven stacks', () => {
        const random = seededRandom(0x5ba771);
        for (const height of [24, 1000]) {
            const state = new GameState({ isInfinityMode: height > 24, initialInfinityRows: height });
            for (const row of state.boardGrid.slice(-12)) {
                for (let x = 0; x < COLS; x++) {
                    if (random() < 0.4) row[x] = { id: x };
                }
            }
            for (const initial of Object.values(SHAPES)) {
                let shape = initial;
                for (let rotation = 0; rotation < 4; rotation++) {
                    for (let x = -2; x < COLS; x++) {
                        for (const y of [-3, 1, height - 14, height - 2]) {
                            const piece = { shape, x, y };
                            state.currentPiece = piece;
                            expect(getGhostLandingY(state)).toBe(stepToLanding(state, piece));
                        }
                    }
                    shape = rotateShapeMatrix(shape);
                }
            }
        }
    });

    it('keeps the lower row blocked when the entire piece must land above the grid', () => {
        const state = new GameState();
        state.boardGrid[0][7] = { id: 1 };
        state.currentPiece = { shape: rotateShapeMatrix(SHAPES.I), x: 5, y: -8 };
        expect(getGhostLandingY(state)).toBe(-4);
    });

    it('locks at the first shelf touched by the upper arm, even if the stem has room', () => {
        const state = new GameState();
        state.lockedPieces.push({ x: 4, y: 8, shape: [[1]] });
        state.currentPiece = {
            shapeKey: 'T', shape: SHAPES.T, x: 4, y: -2,
        };
        expect(getGhostLandingY(state)).toBe(6);
        expect(hardDrop(state)).toBe(true);
        expect(state.lockedPieces.at(-1)).toMatchObject({ shapeKey: 'T', x: 4, y: 6 });
    });
});
