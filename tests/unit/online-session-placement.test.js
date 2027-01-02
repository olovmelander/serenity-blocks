import { gunzipSync } from 'node:zlib';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, installSessionDom,
} from './helpers/session-wire.js';

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5630));
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const advance = (ms) => advanceFrames(vi, session.wire, ms);

it('publishes the new board to a peer and watcher before a stalled host draws again', async () => {
    session = await buildSession(vi, { peerIds: ['P1', 'P2'], watcherIds: ['W'] });
    const { host, peers: [owner, other, watcher], wire } = session;
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 517564);
    // Hold only the host's next animation frame. Keep the actual timers,
    // input handling, settlement and serialized transport on all four seats.
    const loop = host.unifiedLoop;
    const render = vi.spyOn(loop, 'onRender');
    vi.spyOn(loop, 'loop').mockImplementationOnce(() => {});
    host.broadcastGameState();
    wire.drain();
    const seq = host.snapshotSeq;
    const cells = (game) => game.players.get('P1').gameState.boardGrid.map(
        (row) => row.map(Boolean),
    );
    expect(cells(other).flat().filter(Boolean)).toHaveLength(0);
    dropAtColumn(owner, 2);
    await advance(112);
    const placed = cells(owner);
    expect(placed.flat().filter(Boolean)).toHaveLength(4);
    expect(cells(host)).toEqual(placed);
    expect(host.snapshotSeq).toBeGreaterThan(seq);
    expect(cells(other)).toEqual(placed);
    expect(cells(watcher)).toEqual(placed);
    expect(render).not.toHaveBeenCalled();

    await advance(888);
    expect(host.snapshotSeq - seq).toBeLessThanOrEqual(host.STATE_SYNC_RATE + 1);
    expect(render).not.toHaveBeenCalled();
    loop.loop(performance.now());
    await advance(32);
    expect(render).toHaveBeenCalled();
    expect(cells(other)).toEqual(placed);
    expect(cells(watcher)).toEqual(placed);
});

function prepareGap(peer, columns) {
    return columns.reduce((previous, x) => previous.then(() => {
        dropAtColumn(peer, x);
        return advance(208);
    }), Promise.resolve());
}

it.each([
    ['H0', 0], ['P1', 0], ['H0', 1], ['P1', 1],
])('finishes a double and attacks once without browser frames (%s, cascadeV2=%i)', async (id, cascadeV2) => {
    session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W'] });
    const { host, peers: [peer, watcher] } = session;
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
    const attacker = id === 'H0' ? host : peer;
    await prepareGap(attacker, [0, 2, 6, 8]);

    // Both the loop and the browser physics pacer lose their rAF callbacks.
    // Save even canceled frames so a late callback can be replayed below.
    const held = [];
    const pending = new Set();
    const request = (cb) => {
        held.push(cb);
        pending.add(held.length);
        return held.length;
    };
    vi.stubGlobal('requestAnimationFrame', request);
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
        location: { search: `?cascadeV2=${cascadeV2}` },
        requestAnimationFrame: request,
        cancelAnimationFrame: (key) => pending.delete(key),
    }));
    await advance(32);
    const drivers = pending.size;
    dropAtColumn(attacker, 4);
    await advance(144);
    expect(attacker.getLocalPlayer().gameState.isProcessingPhysics).toBe(true);
    expect(host.players.get(id).attacksSent || 0).toBe(0);
    expect(pending.size).toBeGreaterThan(drivers);
    await advance(240);
    for (const game of [host, peer, watcher]) {
        const seat = game.players.get(id);
        expect(seat.gameState.piecesPlaced).toBe(6);
        expect(seat.gameState.currentPiece?.type).toBe('O');
        expect(seat.gameState.lines).toBe(2);
        expect(seat.attacksSent).toBe(1);
    }
    expect(pending.size).toBe(drivers);
    for (const cb of held.slice()) cb(performance.now());
    await advance(384);
    expect(host.players.get(id).attacksSent).toBe(1);
    expect(host.players.get(id).gameState.piecesPlaced).toBe(6);
});

async function setUpDouble(cascadeV2, id, config = {}) {
    session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search: `?cascadeV2=${cascadeV2}` } }));
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', ...config }, 1630);
    await prepareGap(session.peers.find((game) => game.localPlayerId === id), [0, 2, 6, 8]);
    await advance(768);
    return session;
}

it.each([0, 1])('a departure during a clear cannot win on delayed points (cascadeV2=%i)', async (v2) => {
    const { host, peers: [leaver, other], wire } = await setUpDouble(v2, 'P1', {
        endCondition: 'points', endConditionValue: 3,
    });
    const seat = host.players.get('P1');
    const board = seat.gameState;
    dropAtColumn(leaver, 4);
    await advance(96);
    expect(board.isProcessingPhysics).toBe(true);
    expect(board.score).toBe(800);
    leaver.network.leaveLobby();
    leaver.cleanup();
    wire.drain();
    expect(seat.isDisconnected).toBe(true);
    expect(seat.isAlive).toBe(false);
    await advance(1200);
    expect(board.score).toBe(800);
    expect(board.isProcessingPhysics).toBe(false);
    for (const game of [host, other]) {
        expect(game.gamePhase).toBe('playing');
        expect(game.winner).toBeFalsy();
    }
});

it.each([0, 1])('a repaired start cannot submit a previous round clear (cascadeV2=%i)', async (v2) => {
    const { host, peers: [, player], wire } = await setUpDouble(v2, 'P2');
    const withhold = (type) => {
        wire.pending = wire.pending.filter((packet) => (
            packet.targetId !== 'P2' || JSON.parse(packet.serialized).msgType !== type
        ));
    };
    host.forceEndMatch();
    wire.drain(undefined, MessageTypes.GAME_MATCH_END);
    withhold(MessageTypes.GAME_MATCH_END);
    wire.drain();
    host.restartFullGame();
    withhold(MessageTypes.LOBBY_GAME_START);
    wire.drain();
    await advance(5100);
    expect(player.roundGeneration).toBe(1);
    expect(host.roundGeneration).toBe(2);
    const sent = vi.spyOn(player.network, 'sendP2PMessage');
    dropAtColumn(player, 4);
    await advance(64);
    expect(player.getLocalPlayer().gameState.isProcessingPhysics).toBe(true);
    await advance(1200);
    expect(player.roundGeneration).toBe(2);
    expect(sent.mock.calls.filter(([, type]) => type === MessageTypes.GAME_ATTACK_REQUEST)).toEqual([]);
    expect(player.getLocalPlayer().gameState.score).toBe(0);
    expect(player.resyncInputFrozen).toBe(false);
    expect(player.sendInput('move', { direction: 1 })).toBe(true);
});

it.each([
    ['P1', 0], ['P1', 1], ['P2', 0], ['P2', 1],
])('retires the temporary host clear for %s on demotion (cascadeV2=%i)', async (id, v2) => {
    const { host, peers: [successor, other], wire } = await setUpDouble(v2, id);
    wire.partition = new Set(['H0']);
    await advance(5200);
    expect(successor.isHost).toBe(true);
    await advance(900);
    dropAtColumn(id === 'P1' ? successor : other, 4);
    await advance(80);
    const board = successor.players.get(id).gameState;
    const owner = board.comboState;
    expect(board.isProcessingPhysics).toBe(true);
    wire.partition = null;
    await advance(48);
    expect(successor.isHost).toBe(false);
    expect(board.comboState).not.toBe(owner);
    expect(board.isProcessingPhysics).toBe(false);
    await advance(1500);
    const authoritative = host.players.get(id);
    expect(authoritative.attacksSent).toBe(id === 'P2' ? 1 : 0);
    for (const game of [successor, other]) {
        const seat = game.players.get(id);
        expect(seat.gameState.score).toBe(authoritative.gameState.score);
        expect(seat.gameState.lines).toBe(authoritative.gameState.lines);
        expect(seat.gameState.boardGrid.map((row) => row.map(Boolean)))
            .toEqual(authoritative.gameState.boardGrid.map((row) => row.map(Boolean)));
        expect(game.resyncInputFrozen).toBeFalsy();
        expect(game.sendInput('move', { direction: -1 })).toBe(true);
    }
});

it.each(['full', 'board'])('recovers across adjacent remote locks (%s)', async (scope) => {
    session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
    const { host, peers: [requester, other], wire } = session;
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1630);
    await prepareGap(host, [0, 2, 6, 8]);

    // Older clients advertise compression but need a full idle capture.
    if (scope === 'full') {
        const receive = host.network.handleMockP2PMessage.bind(host.network);
        vi.spyOn(host.network, 'handleMockP2PMessage').mockImplementation((packet) => {
            if (packet.msgType === MessageTypes.GAME_STATE_RESYNC_READY) delete packet.payload.boardRepair;
            receive(packet);
        });
    }
    const board = host.players.get('P2').gameState;
    other.sendInput('drop', { type: 'hard' });
    other.flushInputBatch();
    expect(requester.network.requestResync(host.localPlayerId, 'desync_detected')).toBe(true);
    wire.drain();
    expect(board.isProcessingPhysics).toBe(true);
    if (scope === 'full') {
        expect(host.pendingResyncs).toContain('P1');
        expect(requester.resyncInputFrozen).toBe(true);
    } else {
        expect(host.pendingResyncs).toHaveLength(0);
        expect(requester.resyncInputFrozen).toBe(false);
        expect(requester.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
    }
    expect(host.resyncTransfers.size).toBe(0);

    await board.latestPhysicsPromise;
    // The host can lock before the next broadcast, closing the safe window.
    dropAtColumn(host, 4);
    expect(host.getLocalPlayer().gameState.isProcessingPhysics).toBe(true);
    await advance(16);
    expect(requester.resyncInputFrozen).toBe(false);
    expect(requester.getLocalPlayer().gameState.boardGrid).toEqual(host.players.get('P1').gameState.boardGrid);
    await advance(480);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(host.resyncTransfers.size).toBe(0);
    expect(host.getLocalPlayer().gameState.lines).toBe(2);
});

it.each(['legacy', 'gzip'])('releases an eight-player recovery within one round trip (%s)', async (format) => {
    session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'] });
    const { host, peers } = session;
    const [peer] = peers;
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1630);

    // Build eight legal stacks large enough to overflow the default four 16 KiB slots.
    await Array.from({ length: 20 }, (_, i) => (i % 3) * 3).reduce((prior, x) => (
        prior.then(() => {
            for (const game of [host, ...peers]) dropAtColumn(game, x);
            return advance(224);
        })
    ), Promise.resolve());
    expect(peer.getLocalPlayer().gameState.piecesPlaced).toBe(21);
    const trace = vi.spyOn(host, '_recordNetEvent');
    const sent = vi.spyOn(host.network, 'sendP2PMessage');
    if (format === 'legacy') {
        // A pre-compression peer sends both copies of READY without the offer.
        const receive = host.network.handleMockP2PMessage.bind(host.network);
        vi.spyOn(host.network, 'handleMockP2PMessage').mockImplementation((packet) => {
            if (packet.msgType === MessageTypes.GAME_STATE_RESYNC_READY) delete packet.payload.resyncGzip;
            return receive(packet);
        });
    }
    for (const game of [host, peer]) {
        game.network.setNetworkImpairment({ enabled: true, minDelayMs: 256, maxDelayMs: 256 });
    }
    expect(peer.network.requestResync(host.localPlayerId, 'desync_detected')).toBe(true);
    await advance(512); // Request then PREPARE.
    expect(peer.resyncInputFrozen).toBe(true);
    await advance(512); // READY then all chunks.
    const [, capture] = trace.mock.calls.find(([type]) => type === 'resync_started');
    expect(peer.resyncInputFrozen).toBe(false);
    if (format === 'legacy') {
        expect(capture.bytes).toBeGreaterThan(64 * 1024);
        expect(capture.chunkCount).toBe(4);
    } else {
        const frames = sent.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC);
        expect(frames).toHaveLength(1);
        expect(capture.chunkCount).toBe(1);
        const bytes = Buffer.from(frames[0][2].data, 'base64');
        expect(bytes.length).toBe(capture.bytes);
        expect(bytes.length).toBeLessThanOrEqual(16 * 1024);
        expect(gunzipSync(bytes).length).toBeGreaterThan(64 * 1024);
    }
    expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(host.players.get('P1').gameState.boardGrid);
    expect(host.players.get('P1').lastInputSeq).toBe(peer.inputSequence);
    await advance(512);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(host.resyncTransfers.size).toBe(0);
});

describe('late inputs near a gravity lock', () => {
    it.each([
        ['regular drain', false, true],
        ['four buffered moves', true, false],
        ['six moves before one drain', true, true],
    ])('preserves every accepted move across back-to-back drops (%s)', async (_, batched, detour) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        await prepareGap(peer, [0, 2, 4]);
        dropAtColumn(peer, 6);
        if (batched) await vi.advanceTimersByTimeAsync(96);
        else await advance(96);
        // All six moves are made with a real falling O on the peer.
        if (detour) peer.sendInput('move', { direction: -1 });
        dropAtColumn(peer, 8);
        await vi.advanceTimersByTimeAsync(448);
        expect(local).toMatchObject({ piecesPlaced: 6, lines: 2 });
        wire.drain();
        if (batched && detour) {
            // Four moves fit. The last two and the drop stay unacknowledged
            // until the host has a piece to consume them in order.
            expect(seat.lastInputSeq).toBe(peer.inputSequence - 3);
            expect(seat.gameState.inputQueue).toHaveLength(4);
            expect(seat.attacksSent).toBe(0);
        }
        await advance(320);
        expect(seat.lastInputSeq).toBe(peer.inputSequence);
        expect(seat.gameState).toMatchObject({ piecesPlaced: 6, lines: 2 });
        expect(local.lines).toBe(2);
        // If the host missed column eight, this O repeats the clear.
        dropAtColumn(peer, 8);
        await advance(2528);
        expect(local.boardGrid).toEqual(seat.gameState.boardGrid);
        expect(local.score).toBe(seat.gameState.score);
        expect(seat.attacksSent).toBe(1);
        expect(seat.attackLinesSent).toBe(2);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    });

    it('does not send a fifth move rejected by the local clear buffer', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        await prepareGap(peer, [0, 2, 4, 6]);
        dropAtColumn(peer, 8);
        const local = peer.getLocalPlayer().gameState;
        expect(local.isProcessingPhysics).toBe(true);
        for (const direction of [-1, 1, -1, 1]) expect(peer.sendInput('move', { direction })).toBe(true);
        expect(local.inputQueue).toHaveLength(4);
        const seq = peer.inputSequence;
        expect(peer.sendInput('move', { direction: -1 })).toBe(false);
        expect(peer.sendInput('rotate', { direction: 'left' })).toBe(false);
        expect(peer.inputSequence).toBe(seq);
        expect(peer.sendInput('drop', { type: 'hard' })).toBe(true);
        await advance(1504);
        const seat = host.players.get('P1');
        expect(seat.lastInputSeq).toBe(seq + 1);
        expect(local.piecesPlaced).toBe(7);
        expect(local.boardGrid).toEqual(seat.gameState.boardGrid);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    });

    it.each([[128, 3], [144, 4]])('keeps a move and drop at +%i ms on the intended piece', async (offset, x) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1);
        const seat = host.players.get('P1');
        const boards = [seat.gameState, peer.getLocalPlayer().gameState];
        await advance(offset);
        for (const board of boards) {
            expect(board).toMatchObject({ piecesPlaced: 1, currentPiece: { type: 'O', x: 4 } });
        }
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 96, maxDelayMs: 96 });
        const send = vi.spyOn(peer.network, 'sendP2PMessage');
        peer.sendInput('move', { direction: -1 });
        peer.sendInput('drop', { type: 'hard' });
        await advance(320);
        const batches = send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_INPUT_BATCH);
        expect(batches.map(([, , data]) => data.inputs.map((i) => [i.seq, i.type, i.data.placement])))
            .toEqual([[[1, 'move', 1], [2, 'drop', 1]]]);
        expect(seat.lastInputSeq).toBe(2);
        for (const board of boards) {
            expect(board).toMatchObject({ piecesPlaced: 2, currentPiece: { type: 'Z', x: 4 } });
            expect(board.lockedPieces).toHaveLength(1);
        }
        // At +144 ms even immediate delivery to the transport misses the lock.
        expect(seat.gameState.lockedPieces[0].x).toBe(x);
        expect(peer.getLocalPlayer().gameState.lockedPieces[0].x).toBe(3);
    });

    it.each([0, 96])('one hard drop locks exactly one piece at %i ms delay', async (delay) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1);
        const seat = host.players.get('P1');
        const boards = [seat.gameState, peer.getLocalPlayer().gameState];
        await advance(144);
        for (const board of boards) {
            expect(board).toMatchObject({ piecesPlaced: 1, currentPiece: { type: 'O', y: 22 }, isGrounded: true });
        }

        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        peer.sendInput('drop', { type: 'hard' });
        await advance(608);
        expect(seat.lastInputSeq).toBe(1);
        for (const board of boards) {
            expect(board).toMatchObject({ score: 50, piecesPlaced: 2, currentPiece: { type: 'Z', x: 4 } });
            expect(board.lockedPieces).toHaveLength(1);
        }
    });

    it('accepts an older peer without a stamp and consumes a malformed stamp without moving', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1);
        const seat = host.players.get('P1');
        const { x } = seat.gameState.currentPiece;
        peer.sendInput('move', { direction: -1 });
        peer.sendInput('move', { direction: 1 });
        delete peer.pendingInputs[0].data.placement;
        peer.pendingInputs[1].data.placement = '1';
        peer.flushInputBatch();
        wire.drain();
        expect(seat.lastInputSeq).toBe(2);
        expect(seat.gameState.currentPiece.x).toBe(x - 1);
    });

    it('consumes the old drop and moves the new piece from the same batch', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1);
        await advance(144);
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 128, maxDelayMs: 128 });
        const drop = Object.freeze({ type: 'hard' });
        peer.sendInput('drop', drop);
        peer.sendInput('move', { direction: -1 });
        expect(peer.pendingInputs.map((input) => input.data.placement)).toEqual([1, 2]);
        await advance(320);
        const seat = host.players.get('P1');
        expect(seat.lastInputSeq).toBe(2);
        for (const board of [seat.gameState, peer.getLocalPlayer().gameState]) {
            expect(board.lockedPieces).toHaveLength(1);
            expect(board.currentPiece).toMatchObject({ type: 'Z', x: 3 });
        }
    });

    it('sends commands buffered through a real clear to the next spawn', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        await [0, 2, 6, 8].reduce((previous, x) => previous.then(() => {
            dropAtColumn(peer, x);
            return advance(304);
        }), Promise.resolve());
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 128, maxDelayMs: 128 });
        dropAtColumn(peer, 4);
        expect(peer.getLocalPlayer().gameState.isProcessingPhysics).toBe(true);
        peer.sendInput('move', { direction: -1 });
        peer.sendInput('drop', { type: 'hard' });
        expect(peer.pendingInputs.slice(-3).map((input) => input.data.placement)).toEqual([5, 6, 6]);
        await advance(1200);
        const seat = host.players.get('P1');
        expect(seat.lastInputSeq).toBe(peer.inputSequence);
        for (const board of [seat.gameState, peer.getLocalPlayer().gameState]) {
            expect(board.piecesPlaced).toBe(7);
            expect(board.lines).toBe(2);
            expect(board.lockedPieces).toMatchObject([{ type: 'O', x: 3 }]);
        }
    });

    it.each([
        [0, true], [128, false], [128, true],
    ])('prevents a false top-out at %i ms delay, tap %s', async (delay, tap) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, {
            gameType: 'survivor', endCondition: 'points', endConditionValue: 1, startLevel: 1,
        }, 1630);

        await Array.from({ length: 9 }).reduce((previous) => previous.then(() => {
            dropAtColumn(peer, 4);
            return advance(304);
        }), Promise.resolve());
        await advance(2544);
        const seat = host.players.get('P1');
        const seats = [seat, peer.getLocalPlayer()];
        for (const player of seats) {
            expect(player.gameState).toMatchObject({
                score: 450, piecesPlaced: 10, currentPiece: { type: 'O', x: 4, y: 5 }, isGrounded: true,
            });
        }
        expect(seat.lastInputSeq).toBe(10);

        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        if (tap) peer.sendInput('drop', { type: 'hard' });
        await advance(608);
        expect(seat.lastInputSeq).toBe(tap ? 11 : 10);
        for (const game of [host, peer]) expect(game.gamePhase).toBe('playing');
        for (const player of seats) {
            expect(player.isAlive).toBe(true);
            expect(player.gameState).toMatchObject({ score: 500, piecesPlaced: 11, currentPiece: { type: 'Z', x: 4 } });
            expect(player.gameState.lockedPieces).toHaveLength(10);
        }
    });
});

describe('piece input when network delay falls', () => {
    async function dropOnNewSpawn(delay) {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        peer.sendInput('drop', { type: 'hard' });
        await advance(320);
        expect(seat.lastInputSeq).toBe(1);

        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 32, maxDelayMs: 32 });
        await advance(1360);
        expect(local).toMatchObject({ score: 100, piecesPlaced: 3, currentPiece: { type: 'T' } });
        if (delay >= 128) {
            expect(seat.gameState).toMatchObject({ score: 50, piecesPlaced: 2, currentPiece: { type: 'Z' } });
        }
        peer.sendInput('drop', { type: 'hard' });
        return {
            seat, local, host, peer,
        };
    }

    it.each([32, 128])('keeps a tap for the next spawn when the first delay was %i ms', async (delay) => {
        const { seat, local } = await dropOnNewSpawn(delay);
        await advance(608);
        expect(seat.lastInputSeq).toBe(2);
        for (const board of [seat.gameState, local]) {
            expect(board).toMatchObject({ score: 150, piecesPlaced: 4, currentPiece: { type: 'J' } });
            expect(board.lockedPieces).toHaveLength(3);
        }
    });

    it('drains four rapid drops in order across multiple spawn boundaries', async () => {
        const { seat, local, peer } = await dropOnNewSpawn(160);
        await Array.from({ length: 3 }).reduce((previous) => previous.then(async () => {
            await advance(48);
            peer.sendInput('drop', { type: 'hard' });
        }), Promise.resolve());
        await advance(608);
        expect(seat.lastInputSeq).toBe(5);
        for (const board of [seat.gameState, local]) {
            expect(board).toMatchObject({ score: 300, piecesPlaced: 7, currentPiece: { type: 'J' } });
            expect(board.lockedPieces).toHaveLength(6);
        }
        expect(seat.gameState.boardGrid).toEqual(local.boardGrid);
    });

    it('holds a recovery until the early drop is consumed', async () => {
        const {
            host, peer, seat, local,
        } = await dropOnNewSpawn(160);
        await advance(48);
        expect(seat.lastInputSeq).toBe(1);
        peer.network.setNetworkImpairment({ enabled: false });
        expect(peer._requestResync()).toBe(true);
        await advance(16);
        expect(peer.resyncInputFrozen).toBe(true);
        expect(host.resyncTransfers.size).toBe(0);
        await advance(640);
        expect(seat.lastInputSeq).toBe(2);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.inputHistory).toHaveLength(0);
        expect(seat.gameState.piecesPlaced).toBe(4);
        expect(local.piecesPlaced).toBe(4);
        expect(local.boardGrid.map((row) => row.map(Boolean)))
            .toEqual(seat.gameState.boardGrid.map((row) => row.map(Boolean)));
    });
});

describe('future placement deadline', () => {
    it('releases the frozen owner when a delayed hard drop loses its last steering input', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1);
        const seat = host.players.get('P1');
        const { piecesPlaced, currentPiece } = seat.gameState;
        const events = vi.spyOn(host, '_recordNetEvent');
        // One missed lock, then a later piece and a much slower hard drop.
        // Leave all three packets on the real validation and READY paths.
        const send = (type, data, lead) => {
            expect(peer.sendInput(type, data)).toBe(true);
            peer.pendingInputs.at(-1).data.placement = piecesPlaced + lead;
        };
        send('move', { direction: -1 }, 1);
        await advance(176);
        send('rotate', { direction: 'right' }, 2);
        await advance(256);
        send('drop', { type: 'hard' }, 2);
        await advance(192);
        expect(peer.resyncInputFrozen).toBe(true);
        expect(host.hostResyncInputBarriers.get('P1')).toMatchObject({
            status: 'requirement', inputFence: 3, reason: 'placement_expired',
        });
        expect(seat.lastInputSeq).toBe(1);
        await advance(176);
        expect(seat.lastInputSeq).toBe(3);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(seat.gameState.currentPiece).toBe(currentPiece);
        expect(seat.gameState.piecesPlaced).toBe(piecesPlaced);
        expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(seat.gameState.boardGrid);
        expect(events).toHaveBeenCalledWith('input_rejected', expect.objectContaining({
            seq: 3, reason: 'placement_expired', inputType: 'drop',
        }));
        expect(peer.sendInput('move', { direction: 1 })).toBe(true);
        await advance(256);
        expect(seat.lastInputSeq).toBe(4);
        expect(events.mock.calls.filter(([name]) => name === 'resync_started')).toHaveLength(1);
    });

    it.each([
        ['placement_expired', 1],
        ['placement_limit', 5],
    ])('repairs %s during an unrelated clear after acknowledging the whole batch', async (reason, lead) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1);
        const events = vi.spyOn(host, '_recordNetEvent');
        const other = host.players.get('P2').gameState;
        other.isProcessingPhysics = true;
        const seat = host.players.get('P1');
        const { x } = seat.gameState.currentPiece;
        for (let i = 0; i < 3; i++) peer.sendInput('move', { direction: -1 });
        for (const input of peer.pendingInputs) input.data.placement += lead;
        await advance(800);
        expect(other.isProcessingPhysics).toBe(true);
        expect(events).toHaveBeenCalledWith('resync_input_prepare', expect.objectContaining({ reason }));
        expect(seat.lastInputSeq).toBe(3);
        expect(peer.resyncInputFrozen).toBe(false);
        const starts = events.mock.calls.filter(([type]) => type === 'resync_started');
        expect(starts).toHaveLength(1);
        expect(starts[0][1].joinSyncpoint.boardId).toBe('P1');
        expect(seat.gameState.currentPiece.x).toBe(x);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(x);
        expect(peer.sendInput('move', { direction: 1 })).toBe(true);
        await advance(96);
        expect(seat.lastInputSeq).toBe(4);
        expect(seat.gameState.currentPiece.x).toBe(x + 1);
        other.isProcessingPhysics = false;
    });

    it('recovers once for a batch beyond the placement window', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1);
        const events = vi.spyOn(host, '_recordNetEvent');
        const seat = host.players.get('P1');
        const { x } = seat.gameState.currentPiece;
        for (let i = 0; i < 3; i++) peer.sendInput('move', { direction: -1 });
        for (const input of peer.pendingInputs) input.data.placement += 5;
        await advance(800);
        const starts = events.mock.calls.filter(([type]) => type === 'resync_input_prepare');
        expect(starts).toHaveLength(1);
        expect(seat.lastInputSeq).toBe(3);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(seat.gameState.currentPiece.x).toBe(x);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(x);
    });

    it.each([448, 576])('can play again after a burst when the first input took %i ms', async (delay) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 5 }, 1);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        peer.sendInput('drop', { type: 'hard' });
        await advance(736);
        expect(seat.lastInputSeq).toBe(1);

        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 16, maxDelayMs: 16 });
        await advance(1584);
        expect(local.currentPiece.type).toBe('T');
        expect(seat.gameState.currentPiece.type).toBe('Z');
        const events = vi.spyOn(host, '_recordNetEvent');
        await Array.from({ length: 3 }).reduce((previous) => previous.then(() => {
            peer.sendInput('drop', { type: 'hard' });
            return advance(224);
        }), Promise.resolve());
        await advance(768);
        expect(seat.lastInputSeq).toBe(4);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(seat.gameState.piecesPlaced).toBe(local.piecesPlaced);

        const starts = events.mock.calls.filter(([type]) => type === 'resync_input_prepare');
        expect(starts).toHaveLength(delay === 448 ? 0 : 1);
        const before = seat.gameState.piecesPlaced;
        peer.sendInput('move', { direction: -1 });
        peer.sendInput('drop', { type: 'hard' });
        await advance(672);
        expect(seat.lastInputSeq).toBe(6);
        expect(seat.gameState.piecesPlaced).toBe(before + 1);
        expect(seat.gameState.piecesPlaced).toBe(local.piecesPlaced);
        expect(seat.gameState.score).toBe(local.score);
        expect(seat.gameState.boardGrid.map((row) => row.map(Boolean))).toEqual(
            local.boardGrid.map((row) => row.map(Boolean)),
        );
    });
});

describe('a blocked local spawn while waiting for the host death event', () => {
    it('restores control when the host can play the piece that the peer thought was blocked', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        const local = peer.getLocalPlayer();
        const seat = host.players.get('P1');
        const recovery = vi.spyOn(peer, '_requestResync');
        local.gameState.isGameOver = true;
        expect(peer.sendInput('drop', { type: 'hard' })).toBe(false);
        await advance(1600);
        expect(recovery).toHaveBeenCalledTimes(1);
        expect(local.isAlive).toBe(true);
        expect(local.gameState.isGameOver).toBe(false);
        expect(local.deaths).toBe(0);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.sendInput('drop', { type: 'hard' })).toBe(true);
        await advance(384);
        expect(seat.lastInputSeq).toBe(1);
        expect(local.gameState.score).toBe(50);
        expect(local.gameState.piecesPlaced).toBe(seat.gameState.piecesPlaced);
    });

    it.each([96, 128])('restores a predicted top-out when the host has a legal spawn at %i ms', async (delay) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer();
        await Array.from({ length: 10 }).reduce((previous, _, index) => previous.then(() => {
            dropAtColumn(peer, index === 9 ? 3 : 4);
            return advance(304);
        }), Promise.resolve());
        for (let i = 0; i < 3; i += 1) peer.sendInput('move', { direction: -1 });
        await advance(1104);
        for (const player of [seat, local]) {
            expect(player.gameState).toMatchObject({ isGrounded: true, currentPiece: { type: 'Z', x: 1, y: 3 } });
        }
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        // Only the peer reaches x3 before gravity locks the Z. This blocks the next L.
        peer.sendInput('move', { direction: 1 });
        peer.sendInput('move', { direction: 1 });
        peer.sendInput('drop', { type: 'hard' });
        await advance(32);
        expect(local.gameState.isGameOver).toBe(true);
        expect(peer.sendInput('drop', { type: 'hard' })).toBe(false);
        await advance(400);
        for (const player of [seat, local]) {
            expect(player.gameState).toMatchObject({
                piecesPlaced: 12, isGameOver: false, currentPiece: { type: 'L' },
            });
            expect(player.deaths).toBe(0);
        }
        expect(peer.resyncInputFrozen).toBe(false);
        dropAtColumn(peer, 7);
        await advance(560);
        expect(seat.lastInputSeq).toBe(22);
        for (const player of [seat, local]) {
            expect(player.gameState).toMatchObject({
                score: 600, piecesPlaced: 13, isGameOver: false, currentPiece: { type: 'J' },
            });
            expect(player.gameState.lockedPieces.at(-1).x).toBe(7);
            expect(player.deaths).toBe(0);
        }
    });

    it.each([0, 160])('does not score extra locks from a live frame delayed by %i ms', async (delay) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 5 }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer();
        host.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        await Array.from({ length: 11 }).reduce((previous) => previous.then(() => {
            dropAtColumn(peer, 4);
            return advance(144);
        }), Promise.resolve());
        await advance(400);
        for (const player of [seat, local]) {
            expect(player.isAlive).toBe(false);
            expect(player.deaths).toBe(1);
            expect(player.gameState).toMatchObject({ score: 550, piecesPlaced: 12, isGameOver: true });
            expect(player.gameState.lockedPieces).toHaveLength(11);
        }
        await advance(1200);
        peer.pressToRespawn();
        await advance(256);
        for (const player of [seat, local]) {
            expect(player.isAlive).toBe(true);
            expect(player.gameState).toMatchObject({ score: 550, piecesPlaced: 13, isGameOver: false });
            expect(player.gameState.lockedPieces).toHaveLength(0);
        }
    });
});

it.each([false, true])('keeps the host level when the last clear is in flight, arrived %s', async (arrived) => {
    session = await buildSession(vi, { peerIds: ['P1'] });
    const { host, peers: [peer], wire } = session;
    await startPlaying(vi, session, {
        gameType: 'ffa',
        endCondition: 'never',
        startLevel: 1,
        levelProgression: true,
        attackRules: { disableAttacks: true },
    }, 1630);
    const remote = host.players.get('P1').gameState;
    const local = peer.getLocalPlayer().gameState;
    // Real placements up to a single line below level 2, then an I that clears the 15th.
    const turns = [
        [0], [2], [4], [6], [8], [0], [2, 'flip'], [5],
        [2], [0], [4], [7, 'flip'], [0], [5, 'left'], [7, 'flip'], [7, 'left'],
        [3, 'right'], [0], [0], [2, 'left'], [1, 'left'], [6, 'left'], [2], [8, 'right'],
        [5], [5, 'left'], [8], [6, 'left'], [8, 'right'], [4, 'left'], [0, 'flip'], [4],
        [2, 'left'], [0, 'left'], [1], [6, 'flip'], [8, 'left'], [3], [6, 'left'], [5, 'left'],
        [3], [1], [3, 'left'], [6, 'left'], [7, 'left'],
    ];
    await turns.reduce((previous, [column, turn]) => previous.then(() => {
        if (turn) peer.sendInput('rotate', { direction: turn });
        dropAtColumn(peer, column);
        return local.level === 2 ? undefined : advance(1008);
    }), Promise.resolve());
    expect(remote).toMatchObject({ level: 1, lines: 14, linesUntilNextLevel: 1 });
    expect(local).toMatchObject({ level: 2, lines: 15, linesUntilNextLevel: 15 });
    if (arrived) await advance(1008);
    host.forceEndMatch();
    wire.drain();
    await advance(656);
    expect(peer.gamePhase).toBe('finished');
    expect(remote.level).toBe(arrived ? 2 : 1);
    for (const key of ['score', 'lines', 'level', 'linesUntilNextLevel', 'dropInterval']) {
        expect(local[key]).toBe(remote[key]);
    }
});

it('retires an extra local lock and blocked spawn when the host already ended play', async () => {
    session = await buildSession(vi, { peerIds: ['P1'] });
    const { host, peers: [peer] } = session;
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1630);
    const remote = host.players.get('P1');
    const local = peer.getLocalPlayer();
    await Array.from({ length: 10 }).reduce((previous) => previous.then(() => {
        dropAtColumn(peer, 4);
        return advance(304);
    }), Promise.resolve());
    expect(remote.gameState).toMatchObject({ isGameOver: false, piecesPlaced: 11, score: 500 });
    host.network.setNetworkImpairment({ enabled: true, minDelayMs: 160, maxDelayMs: 160 });
    host.forceEndMatch();
    dropAtColumn(peer, 4);
    await advance(32);
    expect(local.gameState).toMatchObject({ isGameOver: true, piecesPlaced: 12, score: 550 });
    await advance(576);
    expect(peer.gamePhase).toBe('finished');
    expect(local.isAlive).toBe(true);
    expect(local.gameState).toMatchObject({ isGameOver: false, piecesPlaced: 11, score: 500 });
});
