import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as board from '../../src/core/board.js';
import { GameState } from '../../src/core/game.js';
import { COLS } from '../../src/core/constants.js';
import {
    processPhysicsLegacy, processPhysicsResolved, startFixedCascade, retireFixedCascade,
} from '../../src/core/physics.js';

afterEach(() => vi.restoreAllMocks());

function runFixed(state, callbacks) {
    const done = startFixedCascade(state, callbacks, () => {}, (error) => { throw error; });
    retireFixedCascade(state);
    return done;
}

function setUpClear() {
    const state = new GameState();
    const floor = state.boardGrid.length - 1;
    state.isSeeking = true;
    state.lockedPieces = [
        {
            pieceId: 'row', x: 0, y: floor, color: 'red', shape: [Array(COLS).fill(1)],
        },
        {
            pieceId: 'drop', x: 1, y: floor - 2, color: 'blue', shape: [[1]],
        },
    ];
    return state;
}

describe.each([
    ['legacy', processPhysicsLegacy],
    ['resolved', processPhysicsResolved],
    ['fixed', runFixed],
])('%s clear snapshots', (_, processClear) => {
    it('needs no visual grid copy for a normal clear', async () => {
        const clone = vi.spyOn(board, 'cloneBoardGrid');
        const state = setUpClear();
        const draw = vi.fn();
        await processClear(state, { draw });
        expect(state.lines).toBe(1);
        expect(state.boardGrid.at(-1)[1]).toMatchObject({ id: 'drop', color: 'blue' });
        expect(draw).toHaveBeenCalledTimes(4);
        expect(clone).not.toHaveBeenCalled();
    });

    it('isolates an optional observer before drawing the held row', async () => {
        const clone = vi.spyOn(board, 'cloneBoardGrid');
        const state = setUpClear();
        const events = [];
        await processClear(state, {
            updateBoard(snapshot) {
                events.push(snapshot.at(-1)[0].color);
                snapshot.at(-1)[0].color = 'purple';
                snapshot.at(-3).fill(null);
            },
            draw() {
                events.push(state.boardGrid.at(-1)[0]?.color ?? 'empty');
            },
        });
        expect(events).toEqual(['red', 'red', 'empty', 'empty', 'empty']);
        expect(state.boardGrid.at(-1)[1]).toMatchObject({ id: 'drop', color: 'blue' });
        expect(clone).toHaveBeenCalledOnce();
    });
});
