import { expect, it } from 'vitest';
import {
    COLS, HIDDEN_ROWS, PIECE_KEYS, ROWS, SHAPES,
} from '../../src/core/constants.js';
import { rotateShapeMatrix } from '../../src/core/game.js';
import { replayGravityLock } from '../../src/core/multiplayer/ffa/gravity-lock.js';
import { seededRandom } from '../../src/utils/helpers.js';

// Use columns of known heights and a cell-by-cell fall, independent of
// the production occupancy cache, ghost landing and board rebuilding.
const floor = ROWS + HIDDEN_ROWS;

function checkShift(type, shape, heights, start, shift) {
    const fits = (x, y) => shape.every((row, dy) => row.every(
        (cell, dx) => !cell || y + dy < floor - heights[x + dx],
    ));
    const landing = (x) => {
        let y = 0;
        while (y < floor && fits(x, y + 1)) y++;
        return y;
    };
    const x = start + shift;
    const hostY = landing(start);
    const y = landing(x);
    const clears = (at, top) => shape.some((_, dy) => heights.every(
        (height, col) => top + dy >= floor - height || shape[dy][col - at],
    ));
    if (clears(x, y)) return null;

    const placed = {
        x, y, type, shape, pieceId: 20,
    };
    const prefix = heights.flatMap((height, col) => (height ? [{
        type: 'J', pieceId: col + 1, x: col, y: floor - height, shape: Array.from({ length: height }, () => [1]),
    }] : []));
    const board = {
        lockedPieces: [...prefix, placed],
        piecesPlaced: 45,
        _pieceIdCounter: 20,
        lockStyle: 'gravity',
        comboState: { sourcePiece: type, depth: 0, complexity: 0 },
    };
    const inputHistory = Array.from({ length: Math.abs(shift) }, (_, i) => ({
        type: 'move', seq: 91 + i, data: { placement: 44, direction: Math.sign(shift) },
    }));
    const path = inputHistory.every((_, i) => fits(start + (i + 1) * Math.sign(shift), hostY));
    const inputSequence = 91 + inputHistory.length;
    inputHistory.push({ type: 'drop', seq: inputSequence, data: { placement: 44, type: 'hard' } });
    const result = replayGravityLock({ inputHistory, inputSequence }, board, 90);
    const context = JSON.stringify({
        type, shape, heights, start, shift,
    });
    const legal = path && !clears(start, hostY);
    expect(Boolean(result), context).toBe(legal);
    if (legal) {
        expect(result.trial.lockedPieces.at(-1), context).toEqual({ ...placed, x: start, y: hostY });
        expect(board.lockedPieces.at(-1), context).toMatchObject({ x, y });
    }
    return legal;
}

it.each([...PIECE_KEYS])('only repairs reachable %s locks across ledges and barriers', (type) => {
    const random = seededRandom(731921 + PIECE_KEYS.indexOf(type));
    const roll = (n) => Math.floor(random() * n);
    const results = new Set();
    let shape = SHAPES[type];
    for (let turn = 0; turn < 4; turn++) {
        const columns = shape.flatMap((row) => row.flatMap((v, i) => (v ? [i] : [])));
        const min = -Math.min(...columns);
        const max = COLS - 1 - Math.max(...columns);
        for (let i = 0; i < 64; i++) {
            const heights = Array.from({ length: COLS }, () => roll(13));
            heights[roll(COLS)] = 0;
            const start = min + roll(max - min + 1);
            const left = start === max || (start > min && random() < 0.5);
            const shift = left ? -1 - roll(start - min) : 1 + roll(max - start);
            results.add(checkShift(type, shape, heights, start, shift));
        }
        shape = rotateShapeMatrix(shape, 'right');
    }
    expect(results.has(true)).toBe(true);
    expect(results.has(false)).toBe(true);
});
