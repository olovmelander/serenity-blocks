import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { UnifiedMultiplayerLoop } from '../../src/core/multiplayer/unified-game-loop.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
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

async function advance(ms) {
    const remainder = ms % 16;
    await step(vi, session.wire, ms - remainder, 16);
    if (remainder) await step(vi, session.wire, remainder, remainder);
}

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

    it('keeps all eight players after a last-second simultaneous clear in a timed match', async () => {
        const peerIds = Array.from({ length: 7 }, (_, i) => `P${i + 1}`);
        session = await buildSession(vi, { peerIds });
        const { host, peers, wire } = session;
        const games = [host, ...peers];
        // Use the production update, input, chunk, ACK and presentation clocks.
        games.forEach((game) => {
            clearInterval(game._sessionFrameTimer);
            delete game.startGameLoop;
            delete game.stopGameLoop;
            game.unifiedLoop = new UnifiedMultiplayerLoop();
        });
        Object.assign(host.matchConfig, { endCondition: 'time', endConditionValue: 1, maxPlayers: 8 });
        host.startMatch(1630);
        wire.drain();
        await advance(6200);
        games.forEach((game, i) => game.network.setNetworkImpairment({
            enabled: true, minDelayMs: 65, maxDelayMs: 65, seed: 1001 + i * 541,
        }));
        const advanceTo = (ms) => advance(ms - (Date.now() - host.matchStartTime));
        const dropAt = async (time, column) => {
            await advanceTo(time);
            for (const game of games) {
                const { currentPiece } = game.players.get(game.localPlayerId).gameState;
                expect(currentPiece.type).toBe('O');
                const dx = column - currentPiece.x;
                for (let i = 0; i < Math.abs(dx); i += 1) game.sendInput('move', { direction: Math.sign(dx) });
                game.sendInput('drop', { type: 'hard' });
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
