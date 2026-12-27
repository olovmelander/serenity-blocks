import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { prepareSingleLineClear } from './helpers/single-line-clear.js';
import { GameState, hardDrop, spawnPiece } from '../../src/core/game.js';
import { retirePieceOwner } from '../../src/core/active-piece.js';
import {
    createSinglePlayerFixedTickRuntime,
    runSinglePlayerFixedTicks,
    startSinglePlayerFixedTickRuntime,
    stopSinglePlayerFixedTickRuntime,
} from '../../src/core/game-modes/single-player-fixed-tick.js';

function startClear(infinity = false) {
    // Do not advance the display clock. All holds, falls and spawns must
    // finish inside the simulation, including during catch-up.
    vi.stubGlobal('window', { requestAnimationFrame: vi.fn() });
    const state = new GameState({ isInfinityMode: infinity });
    prepareSingleLineClear(state);
    const runtime = createSinglePlayerFixedTickRuntime();
    const ownership = startSinglePlayerFixedTickRuntime(runtime, state);
    const spawns = [];
    const physicsCallbacks = {
        spawnPiece: () => {
            spawns.push(state.simFrame);
            return spawnPiece(state);
        },
    };
    hardDrop(state, null, physicsCallbacks, { fixedTick: true, inputPhase: true });
    expect(state.isProcessingPhysics).toBe(true);
    const advance = (ms, live = true) => runSinglePlayerFixedTicks(runtime, ms, {
        ownership, physicsCallbacks, shouldContinue: () => live,
    });
    return {
        state, advance, runtime, spawns,
    };
}

afterEach(() => vi.unstubAllGlobals());

describe('fixed single-board clear timing', () => {
    it.each([false, true])('spawns on one tick across render rates (Infinity=%s)', (infinity) => {
        const run = (hz) => {
            const {
                state, advance, runtime, spawns,
            } = startClear(infinity);
            advance(1000, false);
            expect(state.simFrame).toBe(0);
            expect(state.isProcessingPhysics).toBe(true);
            for (let frame = 0; frame < hz; frame++) advance(1000 / hz);
            expect(state.simFrame).toBe(60);
            expect(state.lines).toBe(1);
            expect(state.isProcessingPhysics).toBe(false);
            expect(spawns).toHaveLength(1);
            expect(state.currentPiece.type).toBe('O');
            expect(window.requestAnimationFrame).not.toHaveBeenCalled();
            stopSinglePlayerFixedTickRuntime(runtime);
            expect(state.useFixedCascade).toBe(false);
            retirePieceOwner(state);
            return { spawns, score: state.score, remaining: state.dropCounter };
        };
        const reference = run(60);
        for (const hz of [30, 144, 240, 400]) expect(run(hz)).toEqual(reference);
    });

    it('drains a retired clear without a timer or another deal', async () => {
        const {
            state, advance, runtime, spawns,
        } = startClear();
        const barrier = state.latestPhysicsPromise;
        retirePieceOwner(state);
        stopSinglePlayerFixedTickRuntime(runtime);
        expect(state.isProcessingPhysics).toBe(false);
        await barrier;
        expect(state.lines).toBe(1);
        expect(state.useFixedCascade).toBe(false);
        expect(advance(1000).executedSteps).toBe(0);
        expect(spawns).toEqual([]);
    });

    it('does not publish a stale spawn when a replacement takes over during a clear', async () => {
        const {
            state, runtime, spawns, advance,
        } = startClear();
        const barrier = state.latestPhysicsPromise;
        const next = new GameState();
        startSinglePlayerFixedTickRuntime(runtime, next);
        expect(state.isProcessingPhysics).toBe(false);
        await barrier;
        expect(spawns).toEqual([]);
        expect(advance(50).executedSteps).toBe(0);
        expect(state.useFixedCascade).toBe(false);
        expect(next.useFixedCascade).toBe(true);
        expect(next.simFrame).toBe(0);
        stopSinglePlayerFixedTickRuntime(runtime);
    });
});
