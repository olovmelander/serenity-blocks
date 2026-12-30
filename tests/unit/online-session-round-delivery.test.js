import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, joinSession, startSessionMatch, step,
} from './helpers/session-wire.js';
import { returnFfaToLobby } from '../../src/core/multiplayer/ffa-round-policy.js';
import { MessageTypes } from '../../src/core/network/message-types.js';

let session = null;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    installSessionDom(vi);
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

// Exercise complete loss of selected reliable notices, beyond normal Steam retry.
function withhold(type, to = 'P2') {
    const { wire } = session;
    // A multi-player finish first needs a round trip with the host.
    if (type === MessageTypes.GAME_MATCH_END) wire.drain(undefined, type);
    const held = [];
    wire.pending = wire.pending.filter((packet) => {
        if (packet.targetId !== to || JSON.parse(packet.serialized).msgType !== type) return true;
        held.push(packet);
        return false;
    });
    if (type === MessageTypes.GAME_RESULT_COMMIT) {
        const notices = held.map(({ serialized }) => JSON.parse(serialized));
        expect(notices.map(({ channel }) => channel)).toEqual([0, 1]);
        expect(notices[1].payload).toEqual(notices[0].payload);
    } else {
        expect(held).toHaveLength(1);
    }
    return held;
}

describe('round notices across a temporary link loss', () => {
    it('can show a prepared result while the reliable release is queued, exactly once', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [, second], wire } = session;
        const broadcast = vi.spyOn(host.network, 'broadcastToAll');
        host.forceEndMatch();
        wire.drain(undefined, MessageTypes.GAME_RESULT_COMMIT);
        const [ordered, hint] = withhold(MessageTypes.GAME_RESULT_COMMIT);
        expect(broadcast).toHaveBeenCalledWith(
            MessageTypes.GAME_RESULT_COMMIT,
            JSON.parse(ordered.serialized).payload,
            { channel: 1, delivery: 'unreliable_no_delay' },
        );
        expect(second.gamePhase).toBe('playing');
        wire.pending.push(hint);
        wire.drain();
        const shown = second.lastMatchResults;
        expect(shown).toEqual(host.lastMatchResults);
        expect(second.gamePhase).toBe('finished');
        expect(second._preparedResult).toBeNull();
        wire.pending.push(ordered, hint);
        wire.drain();
        expect(second.lastMatchResults).toBe(shown);
    });

    it('still publishes the result if the optional release cannot be sent', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers, wire } = session;
        const send = host.network.broadcastToAll.bind(host.network);
        const rejected = vi.fn();
        vi.spyOn(host.network, 'broadcastToAll').mockImplementation((type, data, options) => {
            if (type === MessageTypes.GAME_RESULT_COMMIT && options?.channel === 1) {
                rejected();
                throw new Error('no-delay send unavailable');
            }
            return send(type, data, options);
        });
        host.forceEndMatch();
        wire.drain();
        expect(rejected).toHaveBeenCalledOnce();
        expect(host.gamePhase).toBe('finished');
        for (const peer of peers) {
            expect(peer.gamePhase).toBe('finished');
            expect(peer.lastMatchResults).toEqual(host.lastMatchResults);
        }
    });

    it('ignores a release that overtakes the result, then accepts the ordered copy', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [, second], wire } = session;
        host.forceEndMatch();
        const [proposal] = withhold(MessageTypes.GAME_MATCH_END);
        wire.drain(undefined, MessageTypes.GAME_RESULT_COMMIT);
        const [ordered, hint] = withhold(MessageTypes.GAME_RESULT_COMMIT);
        wire.pending.push(hint);
        wire.drain();
        expect(second.lastMatchResults).toBeNull();
        expect(second._preparedResult).toBeNull();
        wire.pending.push(proposal);
        wire.drain();
        expect(second.gamePhase).toBe('playing');
        expect(second._preparedResult).toEqual(host.lastMatchResults);
        wire.pending.push(ordered);
        wire.drain();
        expect(second.lastMatchResults).toEqual(host.lastMatchResults);
    });

    it('repairs a missed release and ignores a replay during the next finish', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [first, second], wire } = session;
        host.forceEndMatch();
        wire.drain(undefined, MessageTypes.GAME_RESULT_COMMIT);
        const [delayed] = withhold(MessageTypes.GAME_RESULT_COMMIT);
        wire.drain();
        expect(first.lastMatchResults).toEqual(host.lastMatchResults);
        expect(second.lastMatchResults).toBeNull();
        expect(second.winner).toBeFalsy();
        expect(second._preparedResult).toEqual(host.lastMatchResults);
        await step(vi, wire, 2000);
        expect(second.lastMatchResults).toEqual(host.lastMatchResults);
        expect(second._preparedResult).toBeNull();
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        host.forceEndMatch();
        wire.drain(undefined, MessageTypes.GAME_RESULT_COMMIT);
        const [current] = withhold(MessageTypes.GAME_RESULT_COMMIT);
        const previous = JSON.parse(delayed.serialized).payload;
        const commit = JSON.parse(current.serialized).payload;
        host.network.sendP2PMessage('P2', MessageTypes.GAME_RESULT_COMMIT, previous);
        host.network.sendP2PMessage('P2', MessageTypes.GAME_RESULT_COMMIT, { ...commit, recordId: 'old' });
        first.network.sendP2PMessage('P2', MessageTypes.GAME_RESULT_COMMIT, commit);
        wire.drain();
        expect(second.gamePhase).toBe('playing');
        expect(second.lastMatchResults).toBeNull();
        host.network.sendP2PMessage('P2', MessageTypes.GAME_RESULT_COMMIT, commit);
        wire.drain();
        expect(second.gamePhase).toBe('finished');
        expect(second.lastMatchResults).toEqual(host.lastMatchResults);
        expect(second._preparedResult).toBeNull();
    });

    it('repairs a lost result once, just for the player who missed it', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [first, second], wire } = session;
        host.forceEndMatch();
        const delayed = withhold(MessageTypes.GAME_MATCH_END);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(2);
        wire.drain();
        const result = first.lastMatchResults;
        expect(result.isGameOver).toBe(true);
        expect(second.gamePhase).toBe('playing');
        await step(vi, wire, 3200);
        expect(second.lastMatchResults).toEqual(result);
        expect(second.gamePhase).toBe('finished');
        expect(second.loopRunning).toBe(false);
        const recovered = second.lastMatchResults;
        wire.pending.push(...delayed);
        wire.drain();
        await step(vi, wire, 12000);
        expect(second.lastMatchResults).toBe(recovered);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(3);
        const sendsTo = (id) => wire.count(MessageTypes.GAME_MATCH_END, (packet) => packet.to === id);
        expect(sendsTo('P1')).toBe(1);
        expect(sendsTo('P2')).toBe(2);
    });

    it.each(['P1', 'W2'])('recovers the final result when %s missed the entire last round', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W2'] });
        const { host, peers, wire } = session;
        host.matchConfig.gameType = 'survivor';
        host.matchConfig.endCondition = 'time';
        host.matchConfig.endConditionValue = 1;
        await startSessionMatch(vi, session);
        host.matchStartTime = Date.now() - 58000;
        host.fragTracker.recordDeath('P1');
        wire.drain();
        const client = peers.find((peer) => peer.localPlayerId === id);
        expect(client.lastMatchResults.isGameOver).toBe(false);
        const start = client.startGameLoop.mockClear();
        await step(vi, wire, 2300);
        await vi.advanceTimersByTimeAsync(100); // Round two starts after the time limit.
        const late = withhold(MessageTypes.GAME_ROUND_RESTART, id);
        wire.drain();
        host.forceEndMatch();
        wire.drain();
        const final = host.lastMatchResults;
        expect(final.isGameOver).toBe(true);
        await step(vi, wire, 3200);
        expect(client.roundGeneration).toBe(host.roundGeneration);
        expect(client.sharedSeed).toBe(host.sharedSeed);
        expect(client.lastMatchResults).toEqual(final);
        const received = client.lastMatchResults;
        const sends = wire.count(MessageTypes.GAME_MATCH_END);
        wire.pending.push(...late);
        wire.drain();
        await step(vi, wire, 6000);
        expect(client.lastMatchResults).toBe(received);
        expect(client.gamePhase).toBe('finished');
        expect(start).not.toHaveBeenCalled();
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(sends);
    });

    it('retires the ready fallback if the result gets through before GO', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [client], wire } = session;
        await startSessionMatch(vi, session);
        host._readyBarrierEnabled = true;
        const broadcast = host.network.broadcastToAll.bind(host.network);
        vi.spyOn(host.network, 'broadcastToAll').mockImplementation((type, ...args) => (
            type === MessageTypes.GAME_ROUND_START ? true : broadcast(type, ...args)
        ));
        host.restartMatch();
        wire.drain();
        expect(client._pendingRoundStart).toBeTypeOf('function');
        host.forceEndMatch();
        wire.drain();
        expect(client.lastMatchResults.isGameOver).toBe(true);
        await step(vi, wire, client.READY_BARRIER_TIMEOUT_MS + 2000);
        expect(client.gamePhase).toBe('finished');
        expect(client.loopRunning).toBe(false);
        expect(client._pendingRoundStart).toBeNull();
        expect(client._readyBarrierTimer).toBeNull();
    });

    it.each(['local', 'host'])('keeps the waiting room when a result follows a %s return', async (who) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        await startSessionMatch(vi, session);
        const { host, peers: [client], wire } = session;
        const { roundGeneration } = host;
        host.forceEndMatch();
        const delayed = withhold(MessageTypes.GAME_MATCH_END, 'P1');
        returnFfaToLobby(host);
        if (who === 'local') returnFfaToLobby(client);
        else host.network.broadcastToAll(MessageTypes.RETURN_TO_LOBBY, { roundGeneration });
        wire.drain();
        expect(client.gamePhase).toBe('waiting');
        expect(client.loopRunning).toBe(false);
        wire.pending.push(...delayed);
        host.network.sendP2PMessage('P1', MessageTypes.GAME_MATCH_END, host.lastMatchResults);
        wire.drain();
        await step(vi, wire, 3000);
        expect(client.gamePhase).toBe('waiting');
        expect(client.lastMatchResults).toBeNull();
        expect(client._applyResyncState({ roundGeneration, players: [] })).toBe(false);

        await startSessionMatch(vi, session);
        host.network.broadcastToAll(MessageTypes.RETURN_TO_LOBBY, { roundGeneration });
        wire.drain();
        expect(client.gamePhase).toBe('playing');
        expect(client.loopRunning).toBe(true);
        expect(client.roundGeneration).toBe(roundGeneration + 1);
        host.forceEndMatch();
        wire.drain();
        expect(client.lastMatchResults).toEqual(host.lastMatchResults);
    });

    it('repairs the ready roster after the entire return was lost', async () => {
        session = await buildSession(vi);
        const { host, peers: [first, second], wire } = session;
        await startSessionMatch(vi, session);
        wire.blackhole('P2');
        host.forceEndMatch();
        host.network.broadcastToAll(MessageTypes.RETURN_TO_LOBBY, { roundGeneration: host.roundGeneration });
        returnFfaToLobby(host);
        wire.drain();
        first.setReady(true);
        wire.drain();
        expect(first.gamePhase).toBe('waiting');
        expect(host.players.get('P1').isReady).toBe(true);
        expect(second.players.get('P1').isReady).toBe(false);
        const before = (id) => wire.count(MessageTypes.LOBBY_PLAYER_JOINED, (p) => p.to === id);
        const current = before('P1');
        const missing = before('P2');
        wire.restore('P2');
        await step(vi, wire, 4200);
        expect(second.gamePhase).toBe('waiting');
        expect(second.players.get('P1').isReady).toBe(true);
        expect(before('P2')).toBe(missing + 1);
        expect(before('P1')).toBe(current);
    });

    it('ignores an old roster that would mark the rematch opponent dead', async () => {
        session = await buildSession(vi);
        const { host, peers: [first], wire } = session;
        await startSessionMatch(vi, session);
        host.players.get('P2').isAlive = false;
        host.broadcastPlayerList();
        const [delayed] = withhold(MessageTypes.LOBBY_PLAYER_JOINED, 'P1');
        host.forceEndMatch();
        wire.drain();
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        expect(first.players.get('P2').isAlive).toBe(true);
        const old = JSON.parse(delayed.serialized).payload;
        host.network.sendP2PMessage('P1', MessageTypes.LOBBY_PLAYER_JOINED, old);
        wire.drain();
        expect(first.players.get('P2').isAlive).toBe(true);
    });

    it('keeps a duel ready when an older host roster crosses the last ready press', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [client], wire } = session;
        host.setReady(true);
        client.setReady(true);
        wire.drain();
        expect(host.allPlayersReady()).toBe(true);
        expect(client.allPlayersReady()).toBe(true);
        host.broadcastPlayerList();
        client.setReady(false);
        wire.drain();
        expect(host.players.get('P1').isReady).toBe(false);
        expect(client.getLocalPlayer().isReady).toBe(false);
    });

    it.each([false, true])('shows already ready seats on the first roster (watching=%s)', async (asSpectator) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [first], wire } = session;
        first.setReady(true);
        wire.drain();
        expect(host.players.get('P1').isReady).toBe(true);
        const late = joinSession(vi, session, 'P2', { asSpectator });
        expect(late.players.get('P1').isReady).toBe(true);
    });

    it.each(['retry', 'loss', 'inversion', 'timeout'])('handles a delayed first welcome across %s', async (action) => {
        session = await buildSession(vi, { peerIds: [] });
        const { host, wire } = session;
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(wire, 'drain').mockImplementationOnce(() => {});
        const client = joinSession(vi, session, 'P1');
        wire.drain(undefined, MessageTypes.NET_WELCOME);
        const pending = wire.pending.splice(0);
        expect(JSON.parse(pending[0].serialized).msgType).toBe(MessageTypes.NET_WELCOME);
        if (action === 'retry') client.announceJoin();
        if (action === 'timeout') await vi.advanceTimersByTimeAsync(10050);
        const starting = action === 'loss' || action === 'inversion';
        if (starting) host.startMatch(517564);
        if (action === 'inversion') wire.pending.push(...pending);
        else if (action !== 'loss') wire.pending.unshift(...pending);
        wire.drain();
        await step(vi, wire, 13000, 100);
        const timedOut = action === 'timeout';
        expect(client.joinState).toBe(timedOut ? 'rejected' : 'live');
        expect(client.network.hasNegotiatedProtocol('H0')).toBe(!timedOut);
        expect(client.gamePhase).toBe(starting ? 'playing' : 'waiting');
        if (starting) expect(client.network.matchNonce).toBe(host.network.matchNonce);
        expect(errors).not.toHaveBeenCalled();
    });

    it('sends an early ready press once the host accepts the join', async () => {
        session = await buildSession(vi, { peerIds: [] });
        const { host, wire } = session;
        vi.spyOn(wire, 'drain').mockImplementationOnce(() => {});
        const client = joinSession(vi, session, 'P1');
        expect(client.handshakeComplete).toBe(false);
        client.setReady(true);
        expect(wire.count(MessageTypes.LOBBY_PLAYER_READY)).toBe(0);
        wire.drain(undefined, MessageTypes.NET_WELCOME);
        const welcome = JSON.parse(wire.pending[0].serialized).payload;
        wire.drain();
        expect(client.handshakeComplete).toBe(true);
        expect(host.players.get('P1').isReady).toBe(true);
        expect(client.getLocalPlayer().isReady).toBe(true);
        host.network.sendP2PMessage('P1', MessageTypes.NET_WELCOME, welcome);
        wire.drain();
        expect(wire.count(MessageTypes.LOBBY_PLAYER_READY)).toBe(1);
    });

    it.each(['undo', 'retry'])('does not send an abandoned early ready press after %s', async (action) => {
        session = await buildSession(vi, { peerIds: [] });
        const { host, wire } = session;
        vi.spyOn(wire, 'drain').mockImplementationOnce(() => {});
        const client = joinSession(vi, session, 'P1');
        client.setReady(true);
        if (action === 'undo') client.setReady(false);
        else {
            // Lose the first HELLO. A fresh join must not inherit its press.
            withhold(MessageTypes.NET_HELLO, 'H0');
            client.announceJoin();
        }
        wire.drain();
        expect(client.handshakeComplete).toBe(true);
        expect(host.players.get('P1').isReady).toBe(false);
        expect(client.getLocalPlayer().isReady).toBe(false);
        expect(wire.count(MessageTypes.LOBBY_PLAYER_READY)).toBe(0);
    });

    it('shows ready and unready on all lobby seats and watchers once per change', async () => {
        session = await buildSession(vi, { watcherIds: ['W3'] });
        const { host, peers: [first, second, viewer], wire } = session;
        const roster = vi.spyOn(host, 'broadcastPlayerList');
        for (const ready of [true, false]) {
            first.setReady(ready);
            first.setReady(ready);
            wire.drain();
            for (const game of [host, second, viewer]) expect(game.players.get('P1').isReady).toBe(ready);
        }
        expect(roster).toHaveBeenCalledTimes(2);
    });

    it.each(['P1', 'W2'])('returns %s after losing the host return without clearing ready seats', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W2'] });
        await startSessionMatch(vi, session);
        const { host, peers, wire } = session;
        const client = peers.find((peer) => peer.localPlayerId === id);
        host.forceEndMatch();
        if (id === 'P1') withhold(MessageTypes.GAME_MATCH_END, id);
        wire.drain();
        expect(client.gamePhase).toBe(id === 'P1' ? 'playing' : 'finished');
        const back = { roundGeneration: host.roundGeneration };
        host.network.broadcastToAll(MessageTypes.RETURN_TO_LOBBY, back);
        withhold(MessageTypes.RETURN_TO_LOBBY, id);
        returnFfaToLobby(host);
        wire.drain();
        host.setReady(true);
        wire.drain();
        await step(vi, wire, 3200);
        expect(client.gamePhase).toBe('waiting');
        expect(client.loopRunning).toBe(false);
        expect(client.players.get('H0').isReady).toBe(true);
        const sends = () => wire.count(MessageTypes.RETURN_TO_LOBBY);
        expect(sends()).toBe(3);
        const late = joinSession(vi, session, 'P3');
        late.setReady(true);
        wire.drain();
        await step(vi, wire, 10000);
        expect(sends()).toBe(3);
        expect(late.getLocalPlayer().isReady).toBe(true);
        expect(client.players.get('P3').isReady).toBe(true);
        host.network.sendP2PMessage(id, MessageTypes.RETURN_TO_LOBBY, back);
        wire.drain();
        expect(client.players.get('H0').isReady).toBe(true);
        await startSessionMatch(vi, session);
        for (const game of [host, ...peers]) {
            expect(game.gamePhase).toBe('playing');
            expect(game.roundGeneration).toBe(2);
        }
    });

    it('stops resending old results once the host returns to the waiting room', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [client], wire } = session;
        await startSessionMatch(vi, session);
        host.forceEndMatch();
        withhold(MessageTypes.GAME_MATCH_END, 'P1');
        host.gamePhase = 'waiting';
        client.gamePhase = 'waiting';
        await step(vi, wire, 4000);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(1);
        expect(client.lastMatchResults).toBeNull();
        expect(client.gamePhase).toBe('waiting');
    });

    it('repairs a missed promotion from round win to match win', async () => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W2'] });
        const { host, peers: [first, watcher], wire } = session;
        host.matchConfig.gameType = 'survivor';
        host.matchConfig.endConditionValue = 99;
        await startSessionMatch(vi, session);
        host.fragTracker.recordDeath('P1');
        wire.drain();
        expect(watcher.lastMatchResults.isGameOver).toBe(false);
        wire.blackhole('W2');
        first.network.leaveLobby();
        wire.drain();
        expect(host._roundRestartTimer).toBeNull();
        wire.restore('W2');
        await step(vi, wire, 3000);
        expect(watcher.lastMatchResults.isGameOver).toBe(true);
        expect(watcher.lastMatchResults.winner).toBe('H0');
        expect(watcher.loopRunning).toBe(false);
    });
});

describe('the first placement after an interrupted start', () => {
    it.each([
        'start', 'survivor', 'both', 'welcome', 'reordered', 'delayed', 'blackout',
    ])('repairs a missed %s without resetting anyone else', async (loss) => {
        session = await buildSession(vi);
        const { host, wire, peers: [first, second] } = session;
        if (loss === 'survivor') {
            host.matchConfig.gameType = 'survivor';
            host.matchConfig.endConditionValue = 99;
        }
        await startSessionMatch(vi, session);
        if (loss === 'survivor') {
            host.fragTracker.recordDeath('P1');
            host.fragTracker.recordDeath('P2');
        } else host.forceEndMatch();
        if (loss === 'both') withhold(MessageTypes.GAME_MATCH_END);
        wire.drain();
        if (loss === 'both') expect(second.gamePhase).toBe('playing');
        else expect(second.lastMatchResults).toBeTruthy();
        const start = vi.spyOn(first, 'startMatch');
        const restart = vi.spyOn(first, 'performRoundRestart');
        if (loss === 'survivor') {
            wire.blackhole('P2');
            await step(vi, wire, 4000);
            wire.restore('P2');
        } else {
            if (loss === 'blackout') wire.blackhole('P2');
            host.restartFullGame();
            if (['start', 'both'].includes(loss)) withhold(MessageTypes.LOBBY_GAME_START);
            const held = ['welcome', 'reordered', 'delayed'].includes(loss)
                ? withhold(MessageTypes.NET_WELCOME) : [];
            if (loss === 'reordered') wire.pending.push(...held);
            wire.drain();
            if (loss === 'blackout' || loss === 'delayed') {
                await step(vi, wire, 1100);
                wire.restore('P2');
                wire.pending.push(...held);
                wire.drain();
            }
        }
        await driveSessionRecovery(vi, wire, host, second, 8500);
        expect(host.roundGeneration).toBe(2);
        expect(second.roundGeneration).toBe(2);
        expect(second.sharedSeed).toBe(host.sharedSeed);
        expect(second.network.matchNonce).toBe(host.network.matchNonce);
        expect(second.lastMatchResults).toBeNull();
        expect(second.loopRunning).toBe(true);
        expect(second.getLocalPlayer().isAlive).toBe(true);
        expect(second.resyncInputFrozen).toBe(false);
        expect(start.mock.calls.length + restart.mock.calls.length).toBe(1);

        second.sendInput('drop', { type: 'hard' });
        second.flushInputBatch();
        wire.drain();
        await step(vi, wire, 500);
        expect(host.players.get('P2').lastInputSeq).toBe(1);
        const visible = second.getLocalPlayer().gameState;
        const { score } = visible;
        expect(score).toBeGreaterThan(0);
        expect(visible.score).toBe(host.players.get('P2').gameState.score);
        expect(visible.boardGrid).toEqual(host.players.get('P2').gameState.boardGrid);

        // A late authenticated replay of the repair cannot erase that drop.
        host.network.sendP2PMessage('P2', MessageTypes.LOBBY_GAME_START, {
            sharedSeed: host.sharedSeed,
            config: host.matchConfig,
            roundGeneration: host.roundGeneration,
            inProgress: true,
        });
        wire.drain();
        await step(vi, wire, 12000);
        expect(second.getLocalPlayer().isAlive).toBe(true);
        expect(second.inputSequence).toBe(1);
        expect(second.getLocalPlayer().gameState.score).toBe(score);
    });

    it('keeps the active session when an old welcome is sent again after a rematch', async () => {
        session = await buildSession(vi);
        const { host, wire, peers: [, second] } = session;
        host.startMatch(1630);
        const original = withhold(MessageTypes.NET_WELCOME);
        wire.pending.unshift(...original);
        wire.drain();
        await step(vi, wire, 6000);
        host.forceEndMatch();
        wire.drain();
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        const previous = JSON.parse(original[0].serialized).payload;
        expect(previous.matchNonce).not.toBe(host.network.matchNonce);
        expect(wire.count(MessageTypes.NET_WELCOME, (packet) => packet.to === 'P2')).toBe(3);

        // The original transport sequence would be rejected. Use a fresh
        // envelope so the session check itself has to reject the old data.
        host.network.sendP2PMessage('P2', MessageTypes.NET_WELCOME, previous);
        wire.drain();
        expect(second.network.matchNonce).toBe(host.network.matchNonce);
        expect(second.roundGeneration).toBe(2);
        expect(second.loopRunning).toBe(true);
    });
});
