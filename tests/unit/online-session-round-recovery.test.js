import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { RESYNC_INBOUND_TIMEOUT_MS } from '../../src/core/multiplayer/ffa/resync-coordinator.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch,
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
        expect(host.lastMatchResults.duration).toBe(60000);
        await advance(3000);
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
