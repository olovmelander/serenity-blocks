import {
    describe, expect, it, vi,
} from 'vitest';
import { FFAGameStateP2P } from '../../src/core/multiplayer/ffa-p2p-game-state.js';

function hostWithStationaryBoard() {
    const player = {
        isAlive: true,
        awaitingSpawn: false,
        frags: 0,
        garbageQueue: { entries: [], getTotalLines: () => 0 },
        gameState: {
            score: 0,
            lockedPieces: [],
            lines: 0,
            level: 1,
            piecesPlaced: 3,
            currentPiece: {
                x: 4, y: 18, type: 'T', rotation: 0,
            },
            dropCounter: 0,
        },
    };
    const game = Object.assign(Object.create(FFAGameStateP2P.prototype), {
        players: new Map([['peer', player]]),
        lastBroadcastState: new Map(),
        isHost: true,
        hostTick: 0,
        snapshotSeq: 0,
        gamePhase: 'playing',
        STATE_SYNC_RATE: 30,
        _stateBroadcastAccumulator: 0,
        network: { broadcastSnapshot: vi.fn() },
        _getDownloadJoinBlockedPeers: () => new Set(),
        _updateSyncpoint: vi.fn(),
        _processPendingResyncs: vi.fn(),
    });
    game.broadcastGameState();
    expect(game.hasSignificantStateChanges()).toBe(false);
    return { game, player };
}

describe('host snapshots between gravity steps', () => {
    it.each([
        ['rotation without a kick', (p) => { p.gameState.currentPiece.rotation = 1; }],
        ['different piece at the same coordinates', (p) => { p.gameState.currentPiece.type = 'Z'; }],
        ['another lock with identical pose and score', (p) => { p.gameState.piecesPlaced += 1; }],
        ['waiting for the next spawn', (p) => { p.awaitingSpawn = true; }],
    ])('publishes %s on the next slot, then returns to idle', (_, change) => {
        const { game, player } = hostWithStationaryBoard();
        change(player);
        game.maybeBroadcastPostPhysics(16);
        expect(game.network.broadcastSnapshot).toHaveBeenCalledTimes(1);
        game.maybeBroadcastPostPhysics(18);
        expect(game.network.broadcastSnapshot).toHaveBeenCalledTimes(2);
        const sent = game.network.broadcastSnapshot.mock.calls[1][1].players[0];
        expect(sent.currentPiece).toEqual(player.gameState.currentPiece);
        expect(sent.piecesPlaced).toBe(player.gameState.piecesPlaced);
        expect(sent.awaitingSpawn).toBe(player.awaitingSpawn);
        game.maybeBroadcastPostPhysics(34);
        expect(game.network.broadcastSnapshot).toHaveBeenCalledTimes(2);
    });
});
