import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { GameState, restoreBoardState, spawnPiece } from '../../src/core/game.js';
import { FFAGameStateP2P } from '../../src/core/multiplayer/ffa-p2p-game-state.js';
import { piecePool } from '../../src/utils/object-pool.js';

function falling(key = 'O') {
    const state = new GameState();
    state.nextPieces.push(key);
    spawnPiece(state);
    expect(piecePool.active.has(state.currentPiece)).toBe(true);
    return state;
}

afterEach(() => vi.restoreAllMocks());

describe('ownership of falling pieces', () => {
    it('returns the predicted piece only for board updates that replace it', () => {
        const state = falling();
        const own = state.currentPiece;
        const incoming = { currentPiece: null };
        restoreBoardState(state, incoming, { adoptBoard: false });
        restoreBoardState(state, incoming, { adoptBoard: true, keepCurrentPiece: true });
        expect(state.currentPiece).toBe(own);
        expect(piecePool.active.has(own)).toBe(true);
        restoreBoardState(state, incoming, { adoptBoard: true });
        expect(state.currentPiece).toBeNull();
        expect(piecePool.active.has(own)).toBe(false);
    });

    it('copies a local snapshot before returning its pooled source', () => {
        const state = falling('T');
        const own = state.currentPiece;
        const pose = structuredClone(own);
        restoreBoardState(state, { currentPiece: own }, { adoptBoard: true });
        expect(piecePool.active.has(own)).toBe(false);
        expect(state.currentPiece).toEqual(pose);
        const warning = vi.spyOn(console, 'warn');
        state.reset();
        expect(warning).not.toHaveBeenCalledWith(expect.stringContaining('active set'));
    });

    it('reclaims a replaced prediction without pooling network objects or disturbing other seats', () => {
        const peer = Object.create(FFAGameStateP2P.prototype);
        const host = falling('I');
        const prediction = falling('O');
        const baseline = piecePool.active.size;
        const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
        for (let i = 0; i < 100; i += 1) {
            peer._reconcileLocalPiece(prediction, host.currentPiece);
            expect(prediction.currentPiece).toEqual(host.currentPiece);
            expect(prediction.currentPiece).not.toBe(host.currentPiece);
            prediction.reset();
            prediction.nextPieces.unshift('O');
            spawnPiece(prediction);
        }
        expect(piecePool.active.size).toBe(baseline);
        expect(piecePool.active.has(host.currentPiece)).toBe(true);
        expect(warning).not.toHaveBeenCalledWith(expect.stringContaining('active set'));
        host.reset();
        prediction.reset();
    });
});
