import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    GameState, move, softDrop, spawnPiece, updateGame,
} from '../../src/core/game.js';
import { LEVEL_SPEEDS } from '../../src/core/constants.js';
import { markBoardDirty, rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { beginMotionTrack, readMotionTrack } from '../../src/core/demo/motion-track.js';

afterEach(() => vi.unstubAllGlobals());

function advanceFrames(count, frame) {
    return Array.from({ length: count }, (_, i) => i + 1)
        .reduce((done, i) => done.then(() => frame(i)), Promise.resolve());
}

function stack(options) {
    const state = new GameState(options);
    state.lastTime = 1000;
    state.level = 40;
    state.dropInterval = LEVEL_SPEEDS[39];
    state.nextPieces = Array(12).fill('O');
    state.finiteSupply = true;
    spawnPiece(state);
    const demo = { sim: {}, inputs: [] };
    const stop = beginMotionTrack(state, demo);
    const callbacks = { physicsCallbacks: { spawnPiece: () => spawnPiece(state) } };
    async function frame(ms, tick) {
        updateGame(1000 + ms, state, callbacks, tick);
        if (state.isProcessingPhysics) await state.latestPhysicsPromise;
    }
    return {
        state, frame, demo, stop,
    };
}

describe('automatic locks on the variable game clock', () => {
    it.each([1, 2, 4])('retains one gravity step when leaving a ledge after %i frames', async (frames) => {
        const { state, frame, stop } = stack();
        const floor = state.boardGrid.length - 1;
        const { x } = state.currentPiece;
        state.lockedPieces.push({
            x, y: floor, pieceId: 99, shape: [[1]], color: '#666',
        });
        rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
        markBoardDirty(state);
        state.currentPiece.y = floor - 3;
        await advanceFrames(frames, (i) => frame((i * 48) / frames));
        expect(state.currentPiece.y).toBe(floor - 2);
        expect(state.lockTimer).toBe(28);
        expect(state.dropCounter).toBe(20);
        expect(move(state, 1)).toBe(true);
        await frame(49);
        expect(state.currentPiece.y).toBe(floor - 1);
        expect(state.lockTimer).toBe(1);
        stop();
    });

    it.each([[49, 45], [1000, 1000]])('records the fall and blocked step after %i ms', async (ms, lockedAt) => {
        const {
            state, frame, demo, stop,
        } = stack({ lockStyle: 'gravity' });
        state.currentPiece.y = state.boardGrid.length - 4;
        state.dropInterval = 15;
        await frame(ms);
        stop();
        const motion = readMotionTrack(demo.sim.motion, demo.inputs, state.simTickMs);
        expect(motion.gravity).toEqual([[0, lockedAt, 2], [0, lockedAt, 0]]);
        expect(motion.spawns).toEqual([0, lockedAt]);
    });

    it.each([20, 30, 60, 120, 144, 240, 400])('keeps eight deals and bonuses aligned at %i Hz', async (hz) => {
        const {
            state, frame, demo, stop,
        } = stack();
        await advanceFrames(7 * hz, (i) => (state.piecesPlaced <= 8 ? frame((1000 * i) / hz) : null));
        stop();
        // The first O falls 20 rows at 20 ms per row. Each subsequent
        // piece falls two fewer rows. Every piece has a 500 ms lock delay.
        const expected = [900, 1760, 2580, 3360, 4100, 4800, 5460, 6080];
        const motion = readMotionTrack(demo.sim.motion, demo.inputs, state.simTickMs);
        const locks = motion.gravity.filter(([, , rows]) => !rows).map(([, time]) => time);
        expect(locks).toHaveLength(8);
        expect(state.lockedPieces).toHaveLength(8);
        expected.forEach((time, index) => {
            expect(locks[index]).toBeCloseTo(time, 7);
            expect(motion.spawns[index + 1]).toBeCloseTo(time, 7);
        });
        expect(state.score).toBe(215);
    });

    it('counts only time after contact, including a frame with multiple gravity steps', async () => {
        const { state, frame, stop } = stack();
        state.currentPiece.y = state.boardGrid.length - 4;
        await frame(49);
        expect(state.lockTimer).toBe(9);
        expect(state.lockGroundedSince).toBe(1040);
        expect(move(state, 1)).toBe(true);
        expect(state.lockTimer).toBe(0);
        expect(state.lockResetCount).toBe(1);
        await advanceFrames(10, (i) => frame(49 + i * 49));
        expect(state.lockTimer).toBe(490);
        await frame(567);
        expect(state.pieceSpawnTime).toBe(549);
        const row = state.currentPiece.y;
        await frame(569);
        expect(state.currentPiece.y).toBe(row + 1);
        stop();
    });

    it.each(['stall', 'duel', 'reset limit'])('does not backdate the deal on a %s', async (kind) => {
        const { state, frame, stop } = stack({ lockResetLimit: 1 });
        state.currentPiece.y = state.boardGrid.length - 2;
        await advanceFrames(10, (i) => frame(i * 49));
        if (kind === 'reset limit') expect(move(state, 1)).toBe(true);
        await frame(kind === 'stall' ? 1000 : 520, kind === 'duel' ? 30 : undefined);
        expect(state.pieceSpawnTime).toBe(state.simTimeMs);
        expect(state.piecesPlaced).toBe(2);
        stop();
    });

    it('records a fall and lock after the last accepted input in the same frame', async () => {
        const {
            state, frame, demo, stop,
        } = stack({ lockDelay: 5 });
        state.currentPiece.y = state.boardGrid.length - 3;
        vi.stubGlobal('window', {
            inputController: {
                updateDAS() {
                    if (move(state, 1)) {
                        demo.inputs.push({
                            f: state.simFrame, t: state.simTimeMs, a: 'move', d: 1,
                        });
                    }
                },
            },
        });
        await frame(49);
        stop();
        const motion = readMotionTrack(demo.sim.motion, demo.inputs, state.simTickMs);
        expect(motion?.gravity).toEqual([[1, 49, 1], [1, 49, 0]]);
        expect(motion.spawns).toEqual([0, 49]);
    });

    it('does not reapply the previous deal remainder after a manual drop resets gravity', async () => {
        const { state, frame, stop } = stack();
        state.currentPiece.y = state.boardGrid.length - 2;
        await advanceFrames(11, (i) => frame(i * 49));
        expect(state.pieceSpawnTime).toBe(500);
        expect(softDrop(state)).toBe(true);
        const row = state.currentPiece.y;
        await frame(549);
        expect(state.currentPiece.y).toBe(row);
        expect(state.dropCounter).toBe(10);
        stop();
    });
});
