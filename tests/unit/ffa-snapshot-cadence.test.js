import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { PROTOCOL_V1, PROTOCOL_V2 } from '../../src/core/network/protocol-version.js';
import { BinaryEncoder } from '../../src/core/network/binary-encoding.js';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';
import { FFAGameStateP2P } from '../../src/core/multiplayer/ffa-p2p-game-state.js';
import { answerPing, pulseFfaSession } from '../../src/core/multiplayer/ffa/presence.js';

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

describe('shared snapshot pressure', () => {
    afterEach(() => vi.useRealTimers());

    function session(count = 4) {
        vi.useFakeTimers();
        const { game, player } = hostWithStationaryBoard();
        Object.assign(game, {
            players: new Map(Array.from({ length: count }, (_, i) => [`P${i}`, { ...player }])),
            localPlayerId: 'P0',
            roundGeneration: 3,
            migrationEpoch: 1,
            _peerLocalSimEnabled: true,
        });
        Object.assign(game.network, {
            sendUnreliable: vi.fn(),
            lastKeyframeSnapshot: {},
            fullSnapshotIntervalMs: 250,
            lastFullSnapshotAt: 0,
        });
        game.broadcastGameState();
        const initial = game.snapshotSeq;
        const report = (from, data = {}) => answerPing(game, {
            from,
            data: {
                sentAt: 1, roundGeneration: 3, resultStage: 0, viewEpoch: 1, seenSnapshot: initial, ...data,
            },
        });
        const held = (age = 35) => {
            game.network.lastFullSnapshotAt = performance.now() - age;
            game.broadcastGameState();
            return game.network.broadcastSnapshot.mock.lastCall[2].holdDelta === true;
        };
        return { game, report, held };
    }

    it.each([
        [4, true, false, 'playing', 480],
        [4, false, false, 'playing', undefined],
        [4, true, true, 'playing', undefined],
        [4, true, false, 'finished', undefined],
        [2, true, false, 'playing', undefined],
        [8, true, false, 'playing', undefined],
    ])(
        'selects the wrapped delta budget for %i seats, prediction %s, fixed %s, %s',
        (seats, local, fixed, phase, limit) => {
            const { game, report } = session(seats);
            advanceBoards(game, 250);
            report('P1');
            if (seats > 2) report('P2');
            game.gamePhase = phase;
            game._peerLocalSimEnabled = local;
            game._fixedTickEnabled = fixed;
            game.broadcastGameState();
            expect(game.network.broadcastSnapshot.mock.lastCall[2].maxWrappedDeltaBytes).toBe(limit);
        },
    );

    it.each([80, 249, 250])('requires two reports at least a keyframe late, at %i ms', (age) => {
        const { game, report } = session();
        const budget = () => {
            game.broadcastGameState();
            return game.network.broadcastSnapshot.mock.lastCall[2].maxWrappedDeltaBytes;
        };
        expect(budget()).toBeUndefined();
        advanceBoards(game, age);
        report('P1');
        report('P1');
        report('P2', { viewEpoch: 0 });
        expect(budget()).toBeUndefined();
        report('P2');
        expect(budget()).toBe(age >= 250 ? 480 : undefined);
        vi.advanceTimersByTime(3100);
        expect(budget()).toBeUndefined();
    });

    it.each(['roundGeneration', 'migrationEpoch', 'matchNonce'])('clears the budget on a new %s', (field) => {
        const { game, report } = session();
        advanceBoards(game, 250);
        report('P1');
        report('P2');
        game.broadcastGameState();
        expect(game.network.broadcastSnapshot.mock.lastCall[2].maxWrappedDeltaBytes).toBe(480);
        if (field === 'matchNonce') game.network.matchNonce = 'next';
        else game[field] += 1;
        game.broadcastGameState();
        expect(game.network.broadcastSnapshot.mock.lastCall[2].maxWrappedDeltaBytes).toBeUndefined();
    });

    function advanceBoards(game, ms) {
        const seen = game.snapshotSeq;
        for (let n = 0; n < 2; n++) {
            vi.advanceTimersByTime(35);
            game.broadcastGameState();
        }
        vi.advanceTimersByTime(ms - 70);
        return seen;
    }

    it.each([0, 1])('keeps the first attack after a quiet second with %i newer boards', (count) => {
        const { game, report, held } = session();
        vi.advanceTimersByTime(1000);
        if (count) game.broadcastGameState();
        for (const id of ['P1', 'P2', 'P3']) report(id);
        expect(held()).toBe(false);
    });

    it('uses the existing guest ping and omits feedback outside active peer simulation', () => {
        const { game } = session();
        game.isHost = false;
        Object.assign(game.network, { hostSteamId: 'H', sessionProtocolVersion: PROTOCOL_V1 });
        const pulse = (sessionGame = game) => {
            pulseFfaSession(sessionGame, 0);
            return game.network.sendUnreliable.mock.lastCall[2];
        };
        expect(pulse()).toMatchObject({ seenSnapshot: game.snapshotSeq, viewEpoch: 1, roundGeneration: 3 });
        expect(game.network.sendUnreliable).toHaveBeenCalledTimes(1);
        for (const patch of [
            { isSpectator: true }, { _fixedTickEnabled: true }, { _peerLocalSimEnabled: false },
            { gamePhase: 'finished' }, { snapshotSeq: 0 }, { players: new Map() },
        ]) {
            expect(pulse({ ...game, ...patch })).not.toHaveProperty('seenSnapshot');
        }
    });

    it('requires a current majority of distinct guests and expires without fresh progress', () => {
        const { game, report, held } = session(8);
        advanceBoards(game, 1100);
        report('P1');
        report('P1');
        report('P0');
        report('watch');
        report('P2', { viewEpoch: 0 });
        report('P3', { roundGeneration: 4 });
        report('P4', { seenSnapshot: game.snapshotSeq + 1 });
        report('P5', { seenSnapshot: 1 });
        game.players.get('P6').isDisconnected = true;
        report('P6');
        report('P7', { seenSnapshot: undefined });
        report('P2');
        report('P3');
        expect(held()).toBe(false);
        report('P4');
        expect(held()).toBe(true);
        vi.advanceTimersByTime(2000);
        for (const id of ['P1', 'P2', 'P3', 'P4']) report(id);
        vi.advanceTimersByTime(1200);
        expect(held()).toBe(false);
    });

    it('does not turn moderate round-trip jitter into shared upload pressure', () => {
        const { game, report, held } = session();
        const previous = game.snapshotSeq;
        advanceBoards(game, 810);
        report('P2', { seenSnapshot: previous });
        report('P3', { seenSnapshot: previous });
        vi.advanceTimersByTime(270);
        expect(held(250)).toBe(false);
        report('P1', { seenSnapshot: advanceBoards(game, 540) });
        vi.advanceTimersByTime(35);
        expect(held()).toBe(false);
    });

    it('can react to a late majority in the same pulse after the first guests looked current', () => {
        const { game, report, held } = session(8);
        advanceBoards(game, 1100);
        expect(held(250)).toBe(false);
        for (const id of ['P1', 'P2', 'P3']) report(id, { seenSnapshot: game.snapshotSeq });
        for (const id of ['P4', 'P5', 'P6']) report(id);
        expect(held()).toBe(false);
        report('P7');
        expect(held()).toBe(true);
    });

    // Eight players, link 576490285. Three older replies let the first
    // delayed ping open a sampling window. Only four guests then report
    // together, while the host is preparing repairs for three peers.
    function overlappingRepairs(seats = 8) {
        const { game, report, held } = session(seats);
        const first = game.snapshotSeq;
        vi.advanceTimersByTime(300);
        game.broadcastGameState();
        const later = advanceBoards(game, 100);
        for (const id of ['P5', 'P6', 'P7']) report(id);
        vi.advanceTimersByTime(800);
        game.hostResyncInputBarriers = new Map(['P1', 'P2', 'P3'].map((id) => [
            id, { status: 'prepare', roundGeneration: game.roundGeneration },
        ]));
        expect(held(250)).toBe(false);
        report('P1');
        report('P2');
        return {
            game, report, held, first, later,
        };
    }

    it('briefly spaces intermediate boards when late replies confirm overlapping repairs', () => {
        const { report, held, later } = overlappingRepairs();
        report('P3');
        expect(held(35)).toBe(false);
        report('P4', { seenSnapshot: later });
        expect(held(35)).toBe(true);
        vi.advanceTimersByTime(124);
        expect(held(124)).toBe(true);
        vi.advanceTimersByTime(1);
        expect(held(125)).toBe(false);
        expect(held(250)).toBe(false);
        vi.advanceTimersByTime(874);
        expect(held(35)).toBe(true);
        vi.advanceTimersByTime(1);
        expect(held(35)).toBe(false);
    });

    it('never relaxes severe pacing when a fourth delayed guest reports during repairs', () => {
        const { report, held } = overlappingRepairs();
        report('P3');
        report('P4');
        vi.advanceTimersByTime(150);
        expect(held(150)).toBe(true);
        expect(held(250)).toBe(false);
    });

    it.each(['missing', 'ready', 'old round', 'duplicate', 'moderate', 'stale', 'disconnected', 'smaller'])(
        'leaves intermediate updates alone when evidence of shared repair pressure is %s',
        (kind) => {
            const {
                game, report, held, first, later,
            } = overlappingRepairs(kind === 'smaller' ? 7 : 8);
            const barriers = game.hostResyncInputBarriers;
            if (kind === 'missing') barriers.delete('P3');
            if (kind === 'ready') barriers.get('P3').status = 'requirement';
            if (kind === 'disconnected') {
                barriers.set('P5', barriers.get('P3'));
                barriers.delete('P3');
                game.players.get('P5').isDisconnected = true;
            }
            if (kind === 'old round') barriers.get('P3').roundGeneration -= 1;
            report('P3', { seenSnapshot: kind === 'moderate' ? later : first });
            if (kind === 'stale') vi.advanceTimersByTime(500);
            report(kind === 'duplicate' ? 'P3' : 'P4', { seenSnapshot: later });
            expect(held()).toBe(false);
        },
    );

    it.each(['roundGeneration', 'migrationEpoch'])('drops the brief spacing on a new %s', (key) => {
        const {
            game, report, held, later,
        } = overlappingRepairs();
        report('P3');
        report('P4', { seenSnapshot: later });
        expect(held()).toBe(true);
        game[key] += 1;
        expect(held()).toBe(false);
    });

    it('does not count staggered replies from one moderate pulse as sustained delay', () => {
        const { game, report, held } = session(8);
        advanceBoards(game, 550);
        for (const id of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']) {
            report(id);
            vi.advanceTimersByTime(15);
        }
        expect(held()).toBe(false);
    });

    it.each(['roundGeneration', 'migrationEpoch'])('forgets pressure on a new %s', (key) => {
        const { game, report, held } = session();
        advanceBoards(game, 1200);
        report('P1');
        report('P2');
        expect(held()).toBe(true);
        game[key] += 1;
        expect(held()).toBe(false);
    });

    it('requires sustained moderate delay, keeps intermediate updates and restores full cadence', () => {
        const { game, report, held } = session();
        const all = (seenSnapshot) => {
            for (const id of ['P1', 'P2', 'P3']) report(id, { seenSnapshot });
        };
        all(advanceBoards(game, 600));
        expect(held()).toBe(false);
        vi.advanceTimersByTime(200);
        expect(held()).toBe(false);
        all(advanceBoards(game, 600));
        expect(held()).toBe(true);
        vi.advanceTimersByTime(40);
        expect(held(75)).toBe(false);
        for (let i = 0; i < 6; i++) {
            vi.advanceTimersByTime(1000);
            expect(held(250)).toBe(false);
            all(game.snapshotSeq);
        }
        vi.advanceTimersByTime(35);
        expect(held()).toBe(false);
    });
});
