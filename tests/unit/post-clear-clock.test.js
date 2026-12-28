import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import {
    GameState, hardDrop, pauseGame, resumeGame, spawnPiece, updateGame,
} from '../../src/core/game.js';
import { LEVEL_SPEEDS } from '../../src/core/constants.js';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function clearWithSquare(resolved, options = {}, timing = {}, double = false, auto = false) {
    let now = 1000;
    const frames = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('window', {
        requestAnimationFrame: (cb) => frames.push(cb),
        location: { search: `?cascadeV2=${Number(resolved)}` },
    });
    const state = new GameState(options);
    state.level = 40;
    state.dropInterval = LEVEL_SPEEDS[39];
    state.lastTime = now;
    state.nextPieces = ['O', 'I', 'J', 'S', 'T', 'L', 'Z'];
    state.lockedPieces = [{
        type: 'garbage',
        color: '#666',
        pieceId: 'row',
        x: 0,
        y: state.boardGrid.length - 1,
        shape: [[1, 1, 1, 1, 0, 0, 1, 1, 1, 1]],
    }];
    if (double) {
        const [bottom] = state.lockedPieces;
        state.lockedPieces.push({ ...bottom, pieceId: 'upper', y: bottom.y - 1 });
        if (double !== 'perfect') {
            state.lockedPieces.push({
                ...bottom, pieceId: 'block', y: bottom.y - 2, shape: [[1]],
            });
        }
    }
    rebuildBoardGridFromPieces(state.lockedPieces, state.boardGrid);
    spawnPiece(state);
    let spawnY;
    const physicsCallbacks = {
        onPerfectClear() {
            state.hitStopRemaining = 110;
        },
        spawnPiece() {
            spawnY = spawnPiece(state).y;
        },
    };
    if (auto) state.hitStopRemaining = 7;
    else {
        hardDrop(state, null, physicsCallbacks, timing);
        expect(state.lines).toBe(double ? 2 : 1);
    }
    async function frame(ms, updateFirst, afterAnimation) {
        now = 1000 + ms;
        if (updateFirst) updateGame(now, state, { physicsCallbacks });
        if (frames.length) {
            for (const cb of frames.splice(0)) cb(now);
            await new Promise((resolve) => { setImmediate(resolve); });
        }
        if (afterAnimation) await afterAnimation();
        if (!updateFirst) updateGame(now, state, { physicsCallbacks });
    }
    return {
        state, frame, physicsCallbacks, fallen: () => state.currentPiece.y - spawnY,
    };
}

describe.each([false, true])('post-clear gravity (cascadeV2=%s)', (resolved) => {
    it.each([false, true])('starts perfect-clear hit-stop at the deal (update first=%s)', async (updateFirst) => {
        const { state, frame, fallen } = clearWithSquare(resolved, {}, {}, 'perfect');
        await frame(160, true);
        await frame(185, true);
        await frame(215, updateFirst);
        expect(state.pieceSpawnTime).toBe(200);
        expect(state.comboState.sendForPerfectClear).toBe(true);
        await frame(250, updateFirst);
        expect(state.hitStopRemaining).toBe(60);
        await frame(300, updateFirst);
        expect(state.hitStopRemaining).toBe(10);
        await frame(331, updateFirst);
        expect([state.hitStopRemaining, fallen(), state.dropCounter]).toEqual([0, 1, 1]);
    });

    it.each([false, true])('preserves both frame fractions around a natural clear (stall=%s)', async (stall) => {
        const { state, frame, fallen } = clearWithSquare(resolved, {}, {}, false, true);
        const times = Array.from({ length: 23 }, (_, i) => (i + 1) * 50);
        await times.reduce((last, ms) => last.then(() => frame(ms, true)), Promise.resolve());
        // Contact at 407, lock at 907 observed at 950. The clear has a
        // 220 ms timeline, observed complete at 1200 on a 20 Hz display.
        await frame(stall ? 1500 : 1200, true);
        expect(state.lines).toBe(1);
        expect(state.pieceSpawnTime).toBe(stall ? 1500 : 1127);
        await frame(stall ? 1550 : 1250, true);
        expect([fallen(), state.dropCounter]).toEqual(stall ? [2, 10] : [6, 3]);
    });

    it.each([30, 60, 120, 144, 240, 400])('uses the clear timeline at %i Hz', async (hz) => {
        const play = async (updateFirst) => {
            const { state, frame, fallen } = clearWithSquare(resolved);
            const times = Array.from({ length: hz / 2 }, (_, i) => (1000 * (i + 1)) / hz);
            await times.reduce((last, ms) => last.then(() => frame(ms, updateFirst)), Promise.resolve());
            // Hold 160 ms, settle 20, fall one row in 20, rest 20.
            // At 500 ms the I has had exactly 280 ms of gravity.
            const result = [state.pieceSpawnTime, fallen(), state.dropCounter];
            const { score } = state;
            hardDrop(state);
            return [...result, state.score - score];
        };
        expect([await play(false), await play(true)]).toEqual([
            [220, 14, 0, 41],
            [220, 14, 0, 41],
        ]);
    });

    it('keeps spawn times ordered through a second drop before the next update', async () => {
        const { state, frame, physicsCallbacks } = clearWithSquare(resolved);
        await frame(200, true);
        await frame(230, false, async () => {
            expect(state.pieceSpawnTime).toBe(220);
            expect(hardDrop(state, null, physicsCallbacks)).toBe(true);
            await state.latestPhysicsPromise;
        });
        expect(state.piecesPlaced).toBe(3);
        expect(state.pieceSpawnTime).toBe(220);
        expect(state.dropCounter).toBe(10);
    });

    it('excludes a pause across settlement', async () => {
        const { state, frame, fallen } = clearWithSquare(resolved);
        await frame(200, true);
        pauseGame(state);
        await frame(900, true);
        expect(state.pieceSpawnTime).toBe(200);
        resumeGame(state);
        await frame(916, false);
        expect([fallen(), state.dropCounter]).toEqual([0, 16]);
    });

    it('does not delay gravity when the clock is rebased just before the deal', async () => {
        const { state, frame, fallen } = clearWithSquare(resolved);
        await frame(180, true);
        pauseGame(state);
        await frame(210, true);
        resumeGame(state);
        await frame(230, true);
        expect(state.pieceSpawnTime).toBe(200);
        await frame(247, false);
        expect([fallen(), state.dropCounter]).toEqual([0, 17]);
    });

    it('caps the first update after a slow frame', async () => {
        const { state, frame, fallen } = clearWithSquare(resolved);
        await frame(200, true);
        await frame(231, true);
        await frame(720, false);
        expect([fallen(), state.dropCounter]).toEqual([2, 10]);
    });

    it('does not reapply the frozen part of a frame after the deal', async () => {
        const { state, frame, fallen } = clearWithSquare(resolved);
        await frame(200, true);
        await frame(230, true);
        state.hitStopRemaining = 10;
        await frame(238, false);
        await frame(243, false);
        expect([fallen(), state.dropCounter]).toEqual([0, 3]);
    });

    it('preserves both ordinary frame fragments at 30 Hz after a double', async () => {
        const { state, frame, fallen } = clearWithSquare(resolved, {}, {}, true);
        const times = Array.from({ length: 9 }, (_, i) => (1000 * (i + 1)) / 30);
        await times.reduce((last, ms) => last.then(() => frame(ms, true)), Promise.resolve());
        expect([state.pieceSpawnTime, fallen(), state.dropCounter]).toEqual([240, 3, 0]);
    });

    it('discards the pending clock on reset even if a pooled piece is reused', async () => {
        const { state, frame } = clearWithSquare(resolved);
        await frame(200, true);
        await frame(231, true);
        state.reset();
        state.lastTime = 1231;
        state.nextPieces = ['I'];
        spawnPiece(state);
        await frame(241, true);
        expect([state.pieceSpawnTime, state.dropCounter]).toEqual([0, 10]);
    });

    it.each([
        ['online', { lockBonusPolicy: 'legacy-max' }, {}],
        ['waiting gravity', { gravityWaits: true }, {}],
        ['fixed tick', {}, { fixedTick: true }],
    ])('leaves the %s clock under its existing owner', async (_, options, timing) => {
        const { state, frame } = clearWithSquare(resolved, options, timing);
        await frame(200, true);
        await frame(235, true);
        expect(state.pieceSpawnTime).toBe(235);
    });
});
