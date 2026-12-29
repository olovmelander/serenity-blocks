import { gunzipSync } from 'node:zlib';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    cancelResyncInputBarriers, RESYNC_INPUT_BARRIER_COMPLETION_TIMEOUT_MS,
} from '../../src/core/multiplayer/ffa/resync-input-barrier.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { RESYNC_INBOUND_TIMEOUT_MS } from '../../src/core/multiplayer/ffa/resync-coordinator.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, startSessionMatch,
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

function expectRetired(game) {
    expect(game.joinState).toBe('live');
    expect(game.resyncInputFrozen).toBe(false);
    expect(game.resyncBuffers.size).toBe(0);
    expect(game.resyncTransfers.size).toBe(0);
    expect(game.pendingInboundResyncApply).toBeNull();
    expect(game.pendingResyncs).toHaveLength(0);
    expect(game.hostResyncInputBarriers.size).toBe(0);
    expect(game.peerResyncInputBarrier).toBeNull();
    expect(game.downloadJoinInProgress).toBeNull();
    expect(game.downloadJoinPeers.size).toBe(0);
}

describe('ending a round while a recovery snapshot is in flight', () => {
    it.each([false, true])('retires the transfer and ignores old packets (downloadJoin %s)', async (enabled) => {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        host._downloadJoinEnabled = enabled;
        peer._downloadJoinEnabled = enabled;
        host.resyncChunkSize = 1024;
        const send = vi.spyOn(host.network, 'sendP2PMessage');
        host.queueResync('P1');
        // Delay the window and deliver just its first chunk before the end.
        wire.pending.splice(0);
        const chunks = send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC);
        expect(chunks.length).toBeGreaterThan(1);
        const stale = { from: 'H0', data: chunks[0][2] };
        peer._handleResyncChunk(stale);
        expect(peer.joinState).toBe('downloading');
        expect(host.resyncTransfers.size).toBe(1);
        host.forceEndMatch();
        wire.drain();
        expectRetired(host);
        expectRetired(peer);
        peer._handleResyncChunk(stale);
        expectRetired(peer);
        host.restartFullGame();
        wire.drain();
        await advance(7000);
        expect(peer.roundGeneration).toBe(2);
        peer._handleResyncChunk(stale);
        expectRetired(peer);
        expect(console.error).not.toHaveBeenCalled();
    });

    it.each([false, true])('can request recovery after an abandoned transfer (downloadJoin %s)', async (enabled) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        host._downloadJoinEnabled = enabled;
        peer._downloadJoinEnabled = enabled;
        host.resyncChunkSize = 1024;
        const original = host.network.sendP2PMessage.bind(host.network);
        const loss = vi.spyOn(host.network, 'sendP2PMessage').mockImplementation((id, type, data, ...rest) => {
            if (type === MessageTypes.GAME_STATE_RESYNC && data.chunkIndex > 0) return true;
            return original(id, type, data, ...rest);
        });
        host.queueResync('P1');
        wire.drain();
        expect(peer.joinState).toBe('downloading');
        expect(peer._requestResync()).toBe(false);
        await advance(3000);
        expect(host.resyncTransfers.size).toBe(0);
        loss.mockRestore();
        await advance(RESYNC_INBOUND_TIMEOUT_MS);
        expect(peer.gamePhase).toBe('playing');
        expectRetired(peer);
        expect(peer._requestResync()).toBe(true);
        await advance(2000);
        expectRetired(peer);
        expect(peer.lastAppliedResyncFence).not.toBeNull();
        expect(console.error).not.toHaveBeenCalled();
    });

    it('unblocks a partial download when the end message is lost before a new welcome', async () => {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        host.resyncChunkSize = 1024;
        const send = vi.spyOn(host.network, 'sendP2PMessage');
        host.queueResync('P1');
        wire.pending.splice(0);
        const [, , first] = send.mock.calls.find(([, type]) => type === MessageTypes.GAME_STATE_RESYNC);
        peer._handleResyncChunk({ from: 'H0', data: first });
        expect(peer.joinState).toBe('downloading');
        wire.blackhole('P1');
        host.forceEndMatch();
        wire.drain();
        wire.restore('P1');
        host.restartFullGame();
        wire.drain();
        await advance(7000);
        expect(peer.roundGeneration).toBe(2);
        expect(peer.gamePhase).toBe('playing');
        expectRetired(peer);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('ignores a hard drop already in flight when the host publishes results', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { endCondition: 'never', gameType: 'ffa' });
        const seat = host.players.get('P1');
        const board = seat.gameState;
        const before = { score: board.score, piecesPlaced: board.piecesPlaced };
        const sent = vi.spyOn(peer.network, 'sendP2PMessage');
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        const [, , packet] = sent.mock.calls.find(([, type]) => type === MessageTypes.GAME_INPUT_BATCH);
        expect(packet.inputs).toMatchObject([{ type: 'drop', seq: 1 }]);
        expect(board).toMatchObject(before);

        host.forceEndMatch();
        wire.drain();
        await advance(500);
        expect(host.gamePhase).toBe('finished');
        expect(board).toMatchObject(before);
        expect(seat.lastInputSeq).toBe(0);
        expect(host.lastMatchResults.finalStats.find((row) => row.steamId === 'P1').score).toBe(board.score);

        host.restartFullGame();
        wire.drain();
        await advance(7000);
        expect(host.roundGeneration).toBe(2);
        const fresh = { score: board.score, piecesPlaced: board.piecesPlaced };
        host.processInputBatch('P1', packet, Date.now());
        await advance(200);
        expect(board).toMatchObject(fresh);
        peer.sendInput('drop', { type: 'hard' });
        await advance(400);
        expect(board.piecesPlaced).toBe(fresh.piecesPlaced + 1);
    });

    it.each(['H0', 'P1'])('freezes the published score if %s is clearing as Survivor ends', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        const [winner, loser] = id === 'H0' ? [host, peer] : [peer, host];
        await startPlaying(vi, session, { gameType: 'survivor', endCondition: 'points', endConditionValue: 1 });
        const opening = [0, 2, 6, 8];
        const place = async (i) => {
            dropAtColumn(loser, 4);
            if (i >= 6) dropAtColumn(winner, opening[i - 6]);
            await advance(300);
        };
        await Array.from({ length: 10 }).reduce((chain, _, i) => chain.then(() => place(i)), Promise.resolve());
        dropAtColumn(winner, 4);
        await advance(50);
        expect(winner.players.get(id).gameState.isProcessingPhysics).toBe(true);
        dropAtColumn(loser, 4);
        await advance(64);
        const result = host.lastMatchResults.finalStats.find((row) => row.steamId === id);
        expect(result).toMatchObject({ score: 800, lines: 2 });
        await advance(420);
        for (const game of [host, peer]) {
            expect(game.gamePhase).toBe('finished');
            expect(game.players.get(id).gameState.score).toBe(result.score);
            expect(game.players.get(id).gameState.isProcessingPhysics).toBe(false);
            expect(game.loopRunning).toBe(false);
        }
        await advance(2600);
        for (const game of [host, peer]) {
            expect(game.roundGeneration).toBe(2);
            expect(game.gamePhase).toBe('playing');
            expect(game.players.get(id).gameState.score).toBe(result.score);
        }
        expect(console.error).not.toHaveBeenCalled();
    });

    it('keeps all eight players after a last-second simultaneous clear in a timed match', async () => {
        const peerIds = Array.from({ length: 7 }, (_, i) => `P${i + 1}`);
        session = await buildSession(vi, { peerIds });
        const { host, peers } = session;
        const games = [host, ...peers];
        await startPlaying(vi, session, { endCondition: 'time', endConditionValue: 1, maxPlayers: 8 });
        games.forEach((game, i) => game.network.setNetworkImpairment({
            enabled: true, minDelayMs: 65, maxDelayMs: 65, seed: 1001 + i * 541,
        }));
        const advanceTo = (ms) => advance(ms - (Date.now() - host.matchStartTime));
        const dropAt = async (time, column) => {
            await advanceTo(time);
            for (const game of games) {
                const { currentPiece } = game.players.get(game.localPlayerId).gameState;
                expect(currentPiece.type).toBe('O');
                dropAtColumn(game, column);
            }
        };
        await dropAt(11800, 4);
        await dropAt(23600, 0);
        await dropAt(35400, 2);
        await dropAt(47200, 6);
        await dropAt(59100, 8);
        await advanceTo(60000);
        // The winning tick precedes both 65 ms each-way round trips and frame delivery.
        expect(host._resultConfirmation).toBeTruthy();
        expect(host.lastMatchResults).toBeNull();
        await advance(192);
        expect(host.lastMatchResults).toBeNull();
        await advance(160);
        expect(host.lastMatchResults.duration).toBe(60000);
        await advanceTo(63000);
        expect(host.players.size).toBe(8);
        games.forEach(expectRetired);
        peers.forEach((peer) => peer.sendRematchVote());
        host.sendRematchVote();
        await advance(10000);
        games.forEach((game) => {
            expect(game.gamePhase).toBe('playing');
            expect(game.roundGeneration).toBe(2);
            expect(game.players.size).toBe(8);
            expectRetired(game);
            game.sendInput('drop', { type: 'hard' });
        });
        await advance(1600);
        for (const game of games) {
            for (const id of peerIds) {
                const player = game.players.get(id);
                expect(player.gameState.score).toBeGreaterThan(0);
                expect(player.lastInputSeq).toBe(host.players.get(id).lastInputSeq);
            }
        }
        expect(console.error).not.toHaveBeenCalled();
    }, 30000);
});

it.each([false, true])('finishes a multi-window recovery with 1.6s ACKs (downloadJoin %s)', async (enabled) => {
    session = await buildSession(vi, { peerIds: ['P1'] });
    const { host, peers: [peer] } = session;
    await startPlaying(vi, session, { endCondition: 'never', gameType: 'ffa' });
    host.resyncChunkSize = 2048; // Force a second window on a two-player board.
    for (const game of [host, peer]) {
        game._downloadJoinEnabled = enabled;
        game.network.setNetworkImpairment({ enabled: true, reliableDelayMs: 800 });
    }
    expect(peer._requestResync()).toBe(true);
    await advance(3400);
    const [transfer] = host.resyncTransfers.values();
    expect(transfer.chunks.length).toBeGreaterThan(host.resyncWindow);
    expect(transfer.inputBarrier.requestId).toBe(peer.peerResyncInputBarrier.requestId);
    expect(peer.resyncBuffers.get(transfer.resyncId).received).toBe(host.resyncWindow);
    expect(peer.resyncInputFrozen).toBe(true);

    await advance(3600);
    expectRetired(peer);
    expectRetired(host);
    expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
    const seat = host.players.get('P1');
    const previous = seat.lastInputSeq;
    peer.sendInput('move', { direction: -1 });
    await advance(1100);
    expect(seat.lastInputSeq).toBe(previous + 1);
    expect(console.error).not.toHaveBeenCalled();
});

it('lets a second player repair and move while a slow player still owes a final ACK', async () => {
    session = await buildSession(vi);
    const { host, peers: [slow, fast] } = session;
    await startPlaying(vi, session, { endCondition: 'never', gameType: 'ffa' });
    // Both READY copies must be slow for the first transfer to stay open this long.
    slow.network.setNetworkImpairment({ enabled: true, minDelayMs: 1200, maxDelayMs: 1200 });
    expect(slow._requestResync()).toBe(true);
    // PREPARE retried after 500ms. The first delayed READY started the transfer,
    // the second READY arrived at ~2.9s, the final ACK is on its way until 3.6s.
    await advance(3008);
    const [slowTransfer] = host.resyncTransfers.values();
    expect(slowTransfer.steamId).toBe('P1');
    expectRetired(slow);
    expect(host.pendingResyncs).not.toContain('P1');

    expect(fast._requestResync()).toBe(true);
    await advance(256);
    const seat = host.players.get('P2');
    const before = seat.lastInputSeq;
    fast.sendInput('move', { direction: -1 });
    await advance(160);
    expect(host.resyncTransfers.has(slowTransfer.resyncId)).toBe(true);
    expect(seat.lastInputSeq).toBe(before + 1);
    expectRetired(fast);
    expect(fast.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
    await advance(800);
    expectRetired(host);
    expect(console.error).not.toHaveBeenCalled();
});

describe('controls during an exact recovery', () => {
    async function begin(arrange) {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        arrange?.(peer);
        expect(routeFfaResync(host, 'P1')).toBe(true);
        // Deliver PREPARE, hold the reply in flight until after the tap.
        const { endpoint, serialized } = wire.pending.shift();
        expect(endpoint).toBe(peer.network);
        endpoint.handleMockP2PMessage(JSON.parse(serialized));
        expect(peer.resyncInputFrozen).toBe(true);
        return {
            host,
            peer,
            wire,
            finish: () => {
                wire.drain();
                return driveSessionRecovery(vi, wire, host, peer, 500);
            },
        };
    }

    function takeReady(wire, channel) {
        const index = wire.pending.findIndex(({ serialized }) => {
            const packet = JSON.parse(serialized);
            return packet.msgType === MessageTypes.GAME_STATE_RESYNC_READY && packet.channel === channel;
        });
        expect(index).toBeGreaterThanOrEqual(0);
        const [{ serialized }] = wire.pending.splice(index, 1);
        return JSON.parse(serialized);
    }

    it.each([true, false])('keeps the exact duel envelope with negotiated gzip set to %s', async (enabled) => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const build = vi.spyOn(host, '_buildResyncPayload');
        const sent = vi.spyOn(host.network, 'sendP2PMessage');
        const hint = takeReady(wire, 1);
        const reliable = takeReady(wire, 0);
        if (!enabled) delete hint.payload.resyncGzip;
        host.network.handleMockP2PMessage(hint);
        host.network.handleMockP2PMessage(reliable);
        await finish();

        expect(build).toHaveBeenCalledTimes(1);
        const plain = Buffer.from(JSON.stringify(build.mock.results[0].value));
        expect(plain.length).toBeLessThan(host.resyncChunkSize);
        const chunks = sent.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC);
        expect(chunks).toHaveLength(1);
        const bytes = Buffer.from(chunks[0][2].data, 'base64');
        if (enabled) {
            expect(bytes.length).toBeLessThan(plain.length / 2);
            expect(gunzipSync(bytes).equals(plain)).toBe(true);
        } else {
            expect(bytes.equals(plain)).toBe(true);
        }
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        expectRetired(host);
        expectRetired(peer);
    });

    it.each([1, undefined, 2])('uses only the first accepted READY compression offer (%s)', async (version) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const sent = vi.spyOn(host.network, 'sendP2PMessage');
        expect(routeFfaResync(host, 'P1')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
        const ready = takeReady(wire, 1);
        const duplicate = takeReady(wire, 0);
        expect(ready.payload.resyncGzip).toBe(1);
        expect(duplicate.payload).toEqual(ready.payload);
        if (version == null) delete ready.payload.resyncGzip;
        else ready.payload.resyncGzip = version;
        duplicate.payload.resyncGzip = version === 1 ? 2 : 1;
        host.network.handleMockP2PMessage(ready);
        host.network.handleMockP2PMessage(duplicate);
        await driveSessionRecovery(vi, wire, host, peer, 500);
        const frames = sent.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC);
        const first = frames[0][2];
        if (version === 1) {
            expect(first.chunkCount).toBe(1);
            expect(first.data.startsWith('H4sI')).toBe(true);
        } else {
            expect(first.chunkCount).toBeGreaterThan(1);
            expect(first.data.startsWith('eyJ')).toBe(true);
        }
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        expectRetired(host);
        expectRetired(peer);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('unfreezes a current board while reliable READY is still queued', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { endCondition: 'never', gameType: 'ffa' });
        peer.network.setNetworkImpairment({ enabled: true, reliableDelayMs: 1200 });
        expect(routeFfaResync(host, 'P1')).toBe(true);
        await advance(128);
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        expectRetired(peer);
        const first = peer.lastAppliedResyncFence;
        peer.sendInput('move', { direction: -1 });
        expect(peer.inputSequence).toBe(1);
        await advance(1600);
        expect(host.players.get('P1').lastInputSeq).toBe(1);
        expect(peer.lastAppliedResyncFence).toBe(first);
        expectRetired(host);
        expectRetired(peer);
    });

    it('can finish before a queued reliable READY arrives and ignores the late copy', async () => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const reliable = takeReady(wire, 0);
        const hint = takeReady(wire, 1);
        expect(hint.payload).toEqual(reliable.payload);
        expect(wire.pending).toHaveLength(0);
        host.network.handleMockP2PMessage(hint);
        await finish();
        expect(peer.lastAppliedResyncFence).toBeTruthy();
        expectRetired(peer);
        expectRetired(host);
        const fence = peer.lastAppliedResyncFence;
        host.network.handleMockP2PMessage(reliable);
        await finish();
        expect(peer.lastAppliedResyncFence).toBe(fence);
        expectRetired(peer);
        expectRetired(host);
    });

    it('cannot capture early if the READY hint overtakes an input batch', async () => {
        const {
            host, peer, wire, finish,
        } = await begin((game) => game.sendInput('move', { direction: -1 }));
        const hint = takeReady(wire, 1);
        expect(hint.payload.inputFence).toBe(1);
        host.network.handleMockP2PMessage(hint);
        host._processPendingResyncs();
        expect(host.players.get('P1').lastInputSeq).toBe(0);
        expect(host.pendingResyncs).toEqual(['P1']);
        expect(host.resyncTransfers.size).toBe(0);
        expect(peer.resyncInputFrozen).toBe(true);
        await finish();
        expect(host.players.get('P1').lastInputSeq).toBe(1);
        expect(peer.lastAppliedResyncFence).toBeTruthy();
        expectRetired(peer);
        expectRetired(host);
    });

    it('keeps the reliable path when the hint is lost, including a PREPARE retry', async () => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const hint = takeReady(wire, 1);
        expect(routeFfaResync(host, 'P1')).toBe(true);
        const prep = wire.pending.pop();
        expect(prep.endpoint).toBe(peer.network);
        peer.network.handleMockP2PMessage(JSON.parse(prep.serialized));
        peer._processPendingResyncInputBarrier();
        expect(takeReady(wire, 1).payload).toEqual(hint.payload);
        expect(wire.pending.map(({ serialized }) => JSON.parse(serialized))).toEqual([
            expect.objectContaining({ msgType: hint.msgType, channel: 0, payload: hint.payload }),
            expect.objectContaining({ msgType: hint.msgType, channel: 0, payload: hint.payload }),
        ]);
        await finish();
        expect(peer.lastAppliedResyncFence).toBeTruthy();
        expectRetired(peer);
        expectRetired(host);
    });

    it('keeps the reliable fence valid if the optional delivery throws', async () => {
        const {
            host, peer, wire, finish,
        } = await begin((game) => {
            vi.spyOn(game.network, 'sendUnreliableNoDelay').mockImplementation(() => {
                throw new Error('unavailable');
            });
        });
        expect(peer.network.sendUnreliableNoDelay).toHaveBeenCalledOnce();
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_READY)).toBe(1);
        await finish();
        expect(peer.lastAppliedResyncFence).toBeTruthy();
        expectRetired(peer);
        expectRetired(host);
    });

    it('issues quick taps exactly once after the host acknowledges the fence', async () => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const before = peer.inputSequence;
        const piece = peer.getLocalPlayer().gameState.currentPiece;
        const { x } = piece;
        peer.sendInput('move', { direction: -1 });
        peer.sendInput('rotate', { direction: 'right' });
        expect(peer.inputSequence).toBe(before);
        expect(peer.pendingInputs).toEqual([]);
        expect(peer.inputHistory).toEqual([]);
        expect(piece.x).toBe(x);
        await finish();
        expectRetired(peer);
        expect(peer.pendingInputs.map(({ seq, type }) => [seq, type])).toEqual([
            [before + 1, 'move'], [before + 2, 'rotate'],
        ]);
        peer.flushInputBatch();
        wire.drain();
        const remote = host.players.get('P1');
        expect(remote.lastInputSeq).toBe(before + 2);
        expect(remote.gameState.currentPiece.x).toBe(x - 1);
        expect(peer.getLocalPlayer().gameState.currentPiece).toMatchObject({
            x: x - 1, rotation: remote.gameState.currentPiece.rotation,
        });
        await finish();
        expect(peer.inputSequence).toBe(before + 2);
    });

    it.each([1, 3])('retains new taps as %i earlier commands expire during one recovery', async (count) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { endCondition: 'never', gameType: 'ffa' });
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 320, maxDelayMs: 320 });
        expect(peer._requestResync()).toBe(true);
        await advance(336);
        expect(peer.resyncInputFrozen).toBe(true);
        const { x } = peer.getLocalPlayer().gameState.currentPiece;
        for (let i = 0; i < count; i++) peer.sendInput('move', { direction: 1 });
        await advance(160);
        peer.sendInput('move', { direction: -1 });

        // Only the first group has aged out. Make room for another tap
        // without losing the one still inside its 200 ms window.
        if (count === 3) {
            await advance(48);
            peer.sendInput('move', { direction: -1 });
        }
        expect(peer.inputSequence).toBe(0);
        await advance(800);
        expectRetired(peer);
        expectRetired(host);
        const accepted = count === 3 ? 2 : 1;
        expect(host.players.get('P1').lastInputSeq).toBe(accepted);
        expect(peer.inputSequence).toBe(accepted);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(x - accepted);
        expect(host.players.get('P1').gameState.currentPiece.x).toBe(x - accepted);
    });

    it('applies the first transfer when PREPARE is retried just before the chunks arrive', async () => {
        const { host, peer, wire } = await begin();
        expect(wire.pending.map(({ serialized }) => JSON.parse(serialized).channel)).toEqual([0, 1]);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_READY)).toBe(2);
        // The retry and snapshot arrive during a clear. The pending apply
        // can wake up before the next idle tick gets to resend READY.
        const board = peer.getLocalPlayer().gameState;
        board.isProcessingPhysics = true;
        expect(routeFfaResync(host, 'P1')).toBe(true);
        wire.drain();
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(2);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_READY)).toBe(2);
        expect(peer.pendingInboundResyncApply).toBeTruthy();
        expect(peer.resyncInputFrozen).toBe(true);
        board.isProcessingPhysics = false;
        expect(peer._processPendingInboundResyncApply()).toBe(true);
        wire.drain();
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        expectRetired(peer);
        expectRetired(host);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('caps repeats and ignores a duplicate PREPARE while preserving the original taps', async () => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const before = peer.inputSequence;
        for (let i = 0; i < 100; i++) peer.sendInput('move', { direction: i % 2 ? 1 : -1 });
        expect(routeFfaResync(host, 'P1')).toBe(true);
        const duplicate = wire.pending.pop();
        expect(duplicate.endpoint).toBe(peer.network);
        duplicate.endpoint.handleMockP2PMessage(JSON.parse(duplicate.serialized));
        expect(peer.inputSequence).toBe(before);
        await finish();
        expectRetired(peer);
        expect(peer.inputSequence).toBe(before + 4);
        expect(peer.pendingInputs.map((entry) => entry.data.direction)).toEqual([-1, 1, -1, 1]);
    });

    it('cannot freeze controls again by resending a completed PREPARE on a new packet', async () => {
        const {
            host, peer, wire, finish,
        } = await begin();
        const {
            requestId, roundGeneration, deadlineAt, inputFencePlayerId,
        } = peer.peerResyncInputBarrier;
        const data = {
            requestId, roundGeneration, deadlineAt, inputFencePlayerId, appliedSequence: 0,
        };
        await finish();
        expectRetired(peer);
        const ready = wire.count(MessageTypes.GAME_STATE_RESYNC_READY);
        host.network.sendP2PMessage('P1', MessageTypes.GAME_STATE_RESYNC_PREPARE, data);
        wire.drain();
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(2);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_READY)).toBe(ready);
        expectRetired(peer);
        const sequence = peer.inputSequence;
        peer.sendInput('move', { direction: -1 });
        peer.flushInputBatch();
        wire.drain();
        expect(host.players.get('P1').lastInputSeq).toBe(sequence + 1);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('retires taps on a cancelled barrier before a replacement recovery', async () => {
        const { host, peer, finish } = await begin();
        const before = peer.inputSequence;
        peer.sendInput('move', { direction: 1 });
        cancelResyncInputBarriers(peer, 'host_changed');
        cancelResyncInputBarriers(host, 'host_changed');
        expect(peer.resyncInputFrozen).toBe(false);
        expect(routeFfaResync(host, 'P1')).toBe(true);
        await finish();
        expectRetired(peer);
        expect(peer.lastAppliedResyncFence).not.toBeNull();
        expect(peer.inputSequence).toBe(before);
    });

    it('acknowledges the accepted recovery even if deferred rendering throws', async () => {
        const { host, peer, finish } = await begin();
        peer.sendInput('move', { direction: 1 });
        vi.spyOn(peer, 'renderAllPlayers').mockImplementation(() => { throw new Error('test renderer'); });
        await finish();
        expectRetired(peer);
        expect(peer.lastAppliedResyncFence).not.toBeNull();
        expect(host.resyncTransfers.size).toBe(0);
    });

    it.each([
        'old tap', 'next piece', 'another life', 'fixed clock', 'drop',
    ])('does not replay input with %s', async (reason) => {
        const { peer, finish } = await begin();
        const before = peer.inputSequence;
        const own = peer.getLocalPlayer();
        if (reason === 'fixed clock') peer._fixedTickEnabled = true;
        if (reason === 'next piece') own.gameState.piecesPlaced += 1;
        if (reason === 'drop') peer.sendInput('drop', { type: 'hard' });
        else peer.sendInput('move', { direction: -1 });
        if (reason === 'another life') own._respawnSeq = 1;
        if (reason === 'old tap') await vi.advanceTimersByTimeAsync(350);
        await finish();
        expectRetired(peer);
        expect(peer.inputSequence).toBe(before);
        expect(peer.pendingInputs).toEqual([]);
    });
});

describe('clock adjustment during recovery', () => {
    const hour = 3600000;

    it('releases input on time after a lost READY and an hour backward', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const original = peer.network.sendP2PMessage.bind(peer.network);
        const loss = vi.spyOn(peer.network, 'sendP2PMessage').mockImplementation((id, type, ...args) => (
            type === MessageTypes.GAME_STATE_RESYNC_READY || original(id, type, ...args)
        ));
        const dropHint = vi.spyOn(peer.network, 'sendUnreliableNoDelay').mockReturnValue(true);
        expect(peer._requestResync()).toBe(true);
        wire.drain();
        peer._processPendingResyncInputBarrier();
        expect(peer.resyncInputFrozen).toBe(true);
        vi.setSystemTime(Date.now() - hour);
        await driveSessionRecovery(vi, wire, host, peer, RESYNC_INPUT_BARRIER_COMPLETION_TIMEOUT_MS + 6000);
        expectRetired(host);
        expectRetired(peer);
        loss.mockRestore();
        dropHint.mockRestore();
        expect(peer._requestResync()).toBe(true);
        await driveSessionRecovery(vi, wire, host, peer);
        expect(peer.lastAppliedResyncFence).not.toBeNull();
        expectRetired(peer);
    });

    it.each([0, -hour, hour])('keeps a live transfer valid after a %i ms jump', async (jump) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        expect(peer._requestResync()).toBe(true);
        // Deliver only the request and PREPARE. READY stays in flight.
        for (const game of [host, peer]) {
            const { endpoint, serialized } = wire.pending.shift();
            expect(endpoint).toBe(game.network);
            endpoint.handleMockP2PMessage(JSON.parse(serialized));
        }
        expect(peer.resyncInputFrozen).toBe(true);
        vi.setSystemTime(Date.now() + jump);
        await driveSessionRecovery(vi, wire, host, peer);
        expectRetired(host);
        expectRetired(peer);
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        const first = peer.lastAppliedResyncFence;
        expect(peer._requestResync()).toBe(true);
        await driveSessionRecovery(vi, wire, host, peer);
        expect(peer.lastAppliedResyncFence).not.toBe(first);
        expectRetired(peer);
    });
});

describe('live snapshots during a reliable transfer', () => {
    it.each([false, true])('keeps a lock that overtook an older download (watcher %s)', async (watcher) => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: watcher ? ['W'] : [] });
        const { host, peers, wire } = session;
        const client = peers.at(-1);
        await startSessionMatch(vi, session);
        host.stopStateSyncLoop();
        host.network.resetSnapshotBaselines();
        host.broadcastGameState();
        wire.drain();

        if (watcher) host.queueResync(client.localPlayerId);
        else expect(client._requestResync()).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        const held = wire.pending.splice(0);
        expect(held.length).toBeGreaterThan(0);
        dropAtColumn(host, 0);
        await vi.advanceTimersByTimeAsync(64);
        host.broadcastGameState();
        // Keep reliable notices ordered while a live delta on the other channel arrives.
        wire.pending = wire.pending.filter((packet) => {
            if (JSON.parse(packet.serialized).msgType === MessageTypes.GAME_STATE_FULL) return true;
            held.push(packet);
            return false;
        });
        wire.drain();
        const board = () => client.players.get('H0').gameState;
        const cells = () => board().boardGrid.flat().filter(Boolean).length;
        expect(cells()).toBe(4);
        const { snapshotSeq } = client;
        expect(snapshotSeq).toBe(host.snapshotSeq);
        wire.pending.push(...held);
        wire.drain();
        await driveSessionRecovery(vi, wire, host, client, 400);

        expect(client.lastAppliedResyncFence?.snapshotSeq).toBeLessThan(snapshotSeq);
        expect(cells()).toBe(4);
        expect(board().score).toBe(host.getLocalPlayer().gameState.score);
        expect(client.snapshotSeq).toBe(snapshotSeq);
        expectRetired(client);
        expect(console.error).not.toHaveBeenCalled();
    });
});

it.each(['host', 'epoch', 'round'])('does not replay a live frame across a %s change', async (change) => {
    session = await buildSession(vi);
    const { host, peers: [, client], wire } = session;
    await startSessionMatch(vi, session);
    host.stopStateSyncLoop();
    const next = structuredClone(host.buildStateSnapshot());
    const board = () => client.players.get('H0').gameState;
    const { x } = host.getLocalPlayer().gameState.currentPiece;
    host.sendInput('move', { direction: -1 });
    host.broadcastGameState();
    wire.drain();
    expect(board().currentPiece.x).toBe(x - 1);

    if (change === 'host') {
        // Even a return to the same Steam ID starts a fresh stream.
        client.hostMigration.adoptHost('P1', 'migration_sync');
        client.hostMigration.adoptHost('H0', 'migration_sync');
    }
    if (change === 'epoch') next.migrationEpoch += 1;
    if (change === 'round') next.roundGeneration += 1;
    expect(client._applyResyncState(next)).toBe(true);
    expect(board().currentPiece.x).toBe(x);
    expect(client.getLocalPlayer().isAlive).toBe(true);
    expect(console.error).not.toHaveBeenCalled();
});
