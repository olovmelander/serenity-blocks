import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { PROTOCOL_V1, PROTOCOL_V2 } from '../../src/core/network/protocol-version.js';
import { BinaryEncoder } from '../../src/core/network/binary-encoding.js';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';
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

describe('gravity clock traffic on a quiet link', () => {
    afterEach(() => vi.useRealTimers());

    function stableHost() {
        vi.useFakeTimers();
        const { game, player } = hostWithStationaryBoard();
        game._peerLocalSimEnabled = true;
        game.network.lastKeyframeSnapshot = game.network.broadcastSnapshot.mock.calls[0][1];
        game.network.lastFullSnapshotAt = performance.now();
        game.network.fullSnapshotIntervalMs = 250;
        const slot = () => {
            vi.advanceTimersByTime(34);
            player.gameState.dropCounter += 34;
            game.maybeBroadcastPostPhysics(34);
            return game.network.broadcastSnapshot.mock.calls.length;
        };
        expect(slot()).toBe(2);
        expect(slot()).toBe(3);
        return { game, player, slot };
    }

    it('combines only clock changes, keeps recovery polling and sends the next clock', () => {
        const { game, slot } = stableHost();
        expect(slot()).toBe(3);
        expect(game._processPendingResyncs).toHaveBeenCalledTimes(3);
        expect(game._updateSyncpoint).toHaveBeenCalledTimes(3);
        expect(slot()).toBe(4);
        expect(game.network.broadcastSnapshot.mock.calls[3][1].players[0].dropCounter).toBe(136);
        expect(slot()).toBe(4);
        expect(slot()).toBe(5);
        expect(slot()).toBe(5);
        expect(slot()).toBe(6);
    });

    it.each([
        ['a sideways move', (_, p) => { p.gameState.currentPiece.x++; }],
        ['a gravity step', (_, p) => { p.gameState.currentPiece.y++; }],
        ['a blocked input acknowledgement', (_, p) => { p.lastInputSeq = 1; }],
        ['a cascade', (_, p) => { p.gameState.isProcessingPhysics = true; }],
        ['queued garbage', (_, p) => { p.garbageQueue.entries.push({ type: 'blind' }); }],
        ['an attack', (g) => { g._attackSeq = 1; }],
        ['lock delay', (_, p) => { p.gameState.isGrounded = true; }],
        ['fixed simulation', (g) => { g._fixedTickEnabled = true; }],
        ['a pending repair', (g) => { g.pendingResyncs = ['peer']; }],
        ['a due keyframe', (g) => { g.network.fullSnapshotIntervalMs = 100; }],
        ['a missing keyframe', (g) => { g.network.lastKeyframeSnapshot = null; }],
    ])('preserves the next slot for %s', (_, change) => {
        const { game, player, slot } = stableHost();
        change(game, player);
        expect(slot()).toBe(4);
    });

    it('sends a new acknowledgement even when gravity is stopped', () => {
        const { game, player } = stableHost();
        player.lastInputSeq = 1;
        game.maybeBroadcastPostPhysics(34);
        expect(game.network.broadcastSnapshot.mock.calls[3]?.[1].players[0].lastInputSeq).toBe(1);
    });

    it('sends the first move after a quiet slot and two more samples at full rate', () => {
        const { player, slot } = stableHost();
        expect(slot()).toBe(3);
        player.gameState.currentPiece.x++;
        expect(slot()).toBe(4);
        expect(slot()).toBe(5);
        expect(slot()).toBe(6);
        expect(slot()).toBe(6);
    });
});

describe('host broadcast representations', () => {
    function populatedHost() {
        const { game, player } = hostWithStationaryBoard();
        const piece = { x: 2, y: 23, shape: [[1]], color: '#123456', shapeKey: 'garbage' };
        const grid = Array.from({ length: 24 }, () => Array(10).fill(null));
        grid[23][2] = { id: 11, type: piece.shapeKey, color: piece.color };
        Object.assign(player.gameState, { boardGrid: grid, lockedPieces: [piece], nextPieces: ['L', 'T'] });
        const network = Object.assign(new SteamNetworking(), {
            sessionProtocolVersion: PROTOCOL_V2, binaryEncoder: new BinaryEncoder(), broadcastSnapshot: vi.fn(),
        });
        game.network = network;
        const emit = () => {
            game.broadcastGameState();
            return network.broadcastSnapshot.mock.lastCall[1];
        };
        return { game, player, network, emit, piece };
    }

    it.each([PROTOCOL_V1, PROTOCOL_V2])('keeps full and delta bytes without projecting pieces for %s', (version) => {
        const { game, player, network, emit, piece } = populatedHost();
        network.sessionProtocolVersion = version;
        const { binaryEncoder } = network;
        const projection = vi.spyOn(player.gameState.lockedPieces, 'map');
        const baseline = emit();
        expect(projection).not.toHaveBeenCalled();
        const reference = game.getFullState();
        expect(reference.players[0].lockedPieces).toEqual([piece]);
        expect(reference.players[0].lockedPieces[0]).not.toBe(piece);
        expect(new Uint8Array(binaryEncoder.encodeSnapshot(baseline)))
            .toStrictEqual(new Uint8Array(binaryEncoder.encodeSnapshot(reference)));

        player.gameState.boardGrid = player.gameState.boardGrid.map((row) => row.slice());
        player.gameState.boardGrid[23][2] = { id: 12, type: 'T' };
        player.gameState.lockedPieces = [{ ...piece, shapeKey: 'T' }];
        const delta = binaryEncoder.encodeDeltaSnapshot(emit(), baseline);
        expect(delta).toBeInstanceOf(ArrayBuffer);
        expect(new Uint8Array(delta))
            .toStrictEqual(new Uint8Array(binaryEncoder.encodeDeltaSnapshot(game.buildStateSnapshot(), reference)));
    });

    it('keeps projected pieces for JSON, debug and uninitialized transports', () => {
        const { network, emit, piece } = populatedHost();
        const encoder = network.binaryEncoder;
        network.binaryEncoder = null;
        expect(emit().players[0].lockedPieces).toEqual([piece]);
        network.binaryEncoder = encoder;
        encoder.debugMode = true;
        expect(emit().players[0].lockedPieces).toEqual([piece]);
        encoder.debugMode = false;
        network.sessionProtocolVersion = PROTOCOL_V1;
        network.useBinaryEncoding = false;
        expect(emit().players[0].lockedPieces).toEqual([piece]);
    });

    it('projects pieces for a failed protocol 1 encode before queuing the JSON fallback', () => {
        const { game, network, piece } = populatedHost();
        Object.assign(network, {
            isHost: true, sessionProtocolVersion: PROTOCOL_V1,
            broadcastSnapshot: SteamNetworking.prototype.broadcastSnapshot,
            _queueSnapshot: vi.fn(),
        });
        network.connectedPeers.set('peer', {});
        network.acceptedProtocolPeers.add('peer');
        const failure = new Error('forced binary failure');
        vi.spyOn(network.binaryEncoder, 'encodeSnapshot').mockImplementation(() => { throw failure; });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            game.broadcastGameState();
            expect(warn).toHaveBeenCalledWith(expect.stringContaining('falling back to JSON'), failure);
            const [, , payload, options] = network._queueSnapshot.mock.lastCall;
            expect(options.isBinary).toBe(false);
            expect(payload.players[0].lockedPieces).toEqual([piece]);
            piece.x = 7;
            expect(payload.players[0].lockedPieces[0].x).toBe(2);
            expect(network.lastKeyframeSnapshot).toBeNull();
        } finally {
            warn.mockRestore();
        }
    });
});
