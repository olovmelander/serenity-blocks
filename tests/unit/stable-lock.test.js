import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { GameState, hardDrop, spawnPiece } from '../../src/core/game.js';
import { tryProcessNoClearSync } from '../../src/core/physics.js';
import { armCascadeShadow, settleCascadeShadow, resetCascadeShadowStats } from '../../src/core/cascade-shadow.js';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetCascadeShadowStats();
});

function freshBoard() {
    const state = new GameState();
    state.nextPieces = ['O', 'J', 'S', 'I', 'L', 'T', 'Z'];
    state.comboMultiplierEnabled = true;
    state.comboCount = 3;
    state.comboMultiplier = 2.5;
    state.b2bActive = true;
    spawnPiece(state);
    return state;
}

describe('lock with no completed row', () => {
    it.each([
        ['legacy', false, false, false],
        ['resolved', false, false, true],
        ['fixed tick', true, false, false],
        ['canonical cascade', false, true, false],
    ])('refreshes the live grid once and preserves the %s spawn boundary', async (_, fixedTick, canonical, v2) => {
        vi.stubGlobal('window', { location: { search: `?cascadeV2=${Number(v2)}` } });
        const state = freshBoard();
        const { boardGrid, boardVersion = 0 } = state;
        const resetRow = vi.spyOn(boardGrid[0], 'fill');
        const deal = vi.fn(() => spawnPiece(state));
        const wave = vi.fn();
        state.useFixedCascade = canonical;
        expect(hardDrop(state, null, {
            spawnPiece: deal,
            onCascadeComplete: wave,
            onLineClear: wave,
            onGarbageReady: wave,
        }, { fixedTick })).toBe(true);
        expect(state.isProcessingPhysics).toBe(!(fixedTick || canonical));
        expect(deal).toHaveBeenCalledTimes(fixedTick || canonical ? 1 : 0);
        expect(boardGrid.at(-1)[4]).toMatchObject({ type: 'O' });
        await state.latestPhysicsPromise;
        expect(state.boardGrid).toBe(boardGrid);
        expect(state.boardVersion).toBe(boardVersion + 2);
        expect(resetRow).toHaveBeenCalledOnce();
        expect(wave).not.toHaveBeenCalled();
        expect(deal).toHaveBeenCalledOnce();
        expect(state).toMatchObject({
            comboCount: 0,
            comboMultiplier: 1,
            b2bActive: true,
            currentPiece: { type: 'J' },
            comboState: {
                manualColumns: [4, 5],
                lockFootprint: [],
                sourcePiece: 'O',
                sourceColor: null,
            },
        });
    });

    it('keeps the lock visible to the recovery spawn if preparation failed', async () => {
        vi.stubGlobal('window', { location: { search: '?cascadeV2=1' } });
        const failure = vi.spyOn(console, 'error').mockImplementation(() => {});
        const state = freshBoard();
        // A non-serializable stat fails preparation before the first wave can be replayed.
        state.lineClearCounts.self = state.lineClearCounts;
        const deal = vi.fn(() => state.boardGrid.at(-1)[4]);
        hardDrop(state, null, { spawnPiece: deal });
        await state.latestPhysicsPromise;
        expect(failure).toHaveBeenCalledWith('[Game] Physics processing failed:', expect.any(TypeError));
        expect(deal).toHaveBeenCalledOnce();
        expect(deal.mock.results[0].value).toMatchObject({ type: 'O' });
        expect(state.isProcessingPhysics).toBe(false);
    });

    it('rebuilds a stale grid and matches the independent resolver on supplied lock metadata', () => {
        const state = freshBoard();
        hardDrop(state);
        expect(state.boardGrid.at(-1)[4]).toMatchObject({ type: 'O' });
        state.boardGrid.at(-1).fill({ type: 'stale' });
        Object.assign(state.comboState, {
            manualColumns: [], depth: 2, complexity: 1, holeMask: [[true]], sendForPerfectClear: true,
        });
        const sample = armCascadeShadow(state);
        expect(tryProcessNoClearSync(state)).toBe(true);
        expect(settleCascadeShadow(sample, state)).toEqual({ status: 'clean' });
        expect(state.comboState.manualColumns).toEqual([4, 5]);
        expect(state.comboState.manualColumns).not.toBe(state.lastPlacedPieceX);
        expect(state.comboMultiplier).toBe(1);
        expect(state.comboCount).toBe(0);
    });
});
