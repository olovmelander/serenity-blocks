import {
    describe, expect, it, vi,
} from 'vitest';
import {
    COLS, HIDDEN_ROWS, ROWS, SHAPES,
} from '../../src/core/constants.js';
import {
    GRAVITY_WEIGHTS, reachableTrigger, readGravityBoard, searchGravity,
} from '../../src/core/ai/gravity-search.js';
import { VERSUS_WEIGHTS, versusTrigger } from '../../src/core/ai/versus-evaluation.js';
import * as cascade from '../../src/core/stillfall/stillfall-cascade.js';

// Keep the initial rankings and the same roots after their next-piece probes.
// Stop at the second checkpoint, before the next piece is actually played.
function rootProbes(rows, play) {
    const boardGrid = Array.from({ length: ROWS + HIDDEN_ROWS }, () => Array(COLS).fill(null));
    rows.forEach((row, i) => {
        boardGrid[boardGrid.length - rows.length + i] = [...row].map((cell) => (
            cell === '.' ? null : { type: 'GARBAGE', id: i + 1 }
        ));
    });
    const state = {
        boardGrid,
        currentPiece: {
            shapeKey: 'O', shape: SHAPES.O, x: 4, y: HIDDEN_ROWS - 2, rotation: 0,
        },
        nextPieces: ['I'],
    };
    const config = {
        width: 16, previews: 1, trigger: true, versus: true, versusPlay: play,
    };
    const checkpoints = [];
    const search = searchGravity(state, config, 0, GRAVITY_WEIGHTS, ({ alternatives }) => {
        checkpoints.push(alternatives.map(({ move, quality }) => [move.x, quality]));
    });
    const settle = vi.spyOn(cascade, 'settleLabelledBoard');
    let units = 0;
    try {
        while (checkpoints.length < 2 && !search.next().done) units++;
        const [before, after] = checkpoints.map((entries) => new Map(entries));
        return { units, settles: settle.mock.calls.length, gain: after.get(4) - before.get(4) };
    } finally {
        search.return();
        settle.mockRestore();
    }
}

describe('versus bot trigger probes', () => {
    const well = Array(4).fill('#########.');

    it('stops scanning buried gaps once every column has a blocker, including hidden rows', () => {
        const grid = Array.from({ length: 100 }, (_, y) => {
            const row = Array(COLS).fill({ id: y + 1 });
            row[y < HIDDEN_ROWS ? COLS - 1 : 0] = null;
            return row;
        });
        const board = readGravityBoard(grid);
        const readBottom = vi.fn(() => board.rows.at(-1));
        const rows = Array.from(board.rows);
        Object.defineProperty(rows, rows.length - 1, { get: readBottom });
        expect(reachableTrigger({ ...board, rows }, ['I'])).toBe(0);
        expect(readBottom).not.toHaveBeenCalled();
    });

    it.each([false, true])('keeps the I payout and pacing with flat attacks set to %s', (flat) => {
        const play = { weights: VERSUS_WEIGHTS, minAttackLines: 2, flat };
        const { units, settles, gain } = rootProbes(well, play);
        expect(gain).toBeCloseTo(versusTrigger(play, 4));
        expect(units).toBe(11);
        // Seven retained roots leave the well open. One four-line shot per root
        // reaches the ceiling, even though its cells complete four separate rows.
        expect(settles).toBeLessThanOrEqual(7);
    });

    it('does no speculative settles when even the upper bound sends no rows', () => {
        const play = { weights: VERSUS_WEIGHTS, minAttackLines: 5 };
        expect(rootProbes(well, play)).toEqual({ units: 11, settles: 0, gain: 0 });
    });

    it('still tests smaller clears if custom weights make them worth more', () => {
        const play = { weights: { ...VERSUS_WEIGHTS, tLines: 10, tSquare: -4 } };
        // Four lines are possible by column counts, but the staggered holes
        // leave only the bottom two. A two-line shot beats a four-line one.
        const rows = [
            '###.#####.', '#####.###.', '###.#####.', '#####.###.', '#########.', '#########.',
        ];
        expect(rootProbes(rows, play).gain).toBeCloseTo(versusTrigger(play, 2));
    });
});
