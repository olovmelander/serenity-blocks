// A disconnected host has no independent way to tell a simultaneous crash
// from a successful election. The isolated side should not award a result.
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, step,
} from './helpers/session-wire.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { MULTIPLAYER_EVENTS, onMultiplayerEvent } from '../../src/events/multiplayer-events.js';

let session;
const exits = [];
const results = [];
let unsubscribe;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    installSessionDom(vi);
    exits.length = 0;
    results.length = 0;
    unsubscribe = [
        onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, (event) => exits.push(event.reason)),
        onMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, (event) => results.push(event)),
    ];
});

afterEach(() => {
    unsubscribe.forEach((off) => off());
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

async function begin(count = 2, watcherIds = []) {
    const peerIds = Array.from({ length: count }, (_, index) => `P${index + 1}`);
    session = await buildSession(vi, { peerIds, watcherIds });
    const { host, wire } = session;
    Object.assign(host.matchConfig, {
        gameType: 'ffa', endCondition: 'points', endConditionValue: 1,
    });
    host.startMatch(1630);
    wire.drain();
    await step(vi, wire, 6000);
    return session;
}

function scoreGoal(host) {
    host.getLocalPlayer().gameState.score = 1100;
    host.fragTracker.checkMatchEnd();
    host.getLocalPlayer().gameState.score += 500;
}

function checkRetired(minority = 1) {
    const { host, peers, wire } = session;
    expect(exits).toEqual(Array(minority).fill('partition_lost'));
    expect(results).toHaveLength(0);
    expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(0);
    expect(host.isHost).toBe(false);
    expect(host.network.isHost).toBe(false);
    expect(host.attackRouter.isHost).toBe(false);
    expect(host.network.hostSteamId).toBeNull();
    expect(host.loopRunning).toBe(false);
    expect(host._disposed).toBe(true);
    const majority = peers.slice(minority - 1);
    expect(majority.filter((peer) => peer.isHost)).toHaveLength(1);
    majority.forEach((peer) => {
        expect(peer.network.hostSteamId).toBe(majority[0].localPlayerId);
        expect(peer.gamePhase).toBe('playing');
        expect(peer.winner).toBeFalsy();
    });
}

// Probe both sides of the silence detector and the successor election.
// The original host reaches its goal first, while nobody can hear it.
const goalTimes = [1000, 3200, 4900, 6800, 7500, 7900, 8000, 8100, 8200, 12500];
const cuts = ['outbound', 'both'].flatMap((link) => goalTimes.map((at) => [link, at]));

// Every possible size of the old host's side in rooms of three to eight.
// Keep the earliest candidates with H0 to exercise the later election slots.
const splits = [2, 3, 4, 5, 6, 7].flatMap((count) => (
    Array.from({ length: count }, (_, kept) => [count, kept])
));
// The release can be lost only after enough players received the result.
const releases = splits.filter(([count, missed]) => missed <= Math.floor(count / 2));

describe('losing an electable majority', () => {
    it.each(cuts)('awards only the successor after %s loss with an original goal at %ims', async (link, at) => {
        const { host, peers: [next, follower], wire } = await begin();
        if (link === 'both') wire.blackhole('H0');
        else wire.dropOutgoing = 'H0';
        await step(vi, wire, at);
        scoreGoal(host);
        await step(vi, wire, 16000 - at);
        expect(next.isHost).toBe(true);
        expect(next.gamePhase).toBe('playing');
        scoreGoal(next);
        await step(vi, wire, 9100);
        wire.dropOutgoing = null;
        wire.restore('H0');
        await step(vi, wire, 20000);

        expect(results.map((result) => result.winner?.steamId)).toEqual(['P1', 'P1']);
        expect(exits).toEqual(['partition_lost']);
        expect(host._disposed).toBe(true);
        expect(host.winner).toBeFalsy();
        expect(next.winner?.steamId).toBe('P1');
        expect(follower.winner?.steamId).toBe('P1');
        expect(follower.lastMatchResults).toEqual(next.lastMatchResults);
    });

    it('does not count replies already in flight if the result cannot leave the host', async () => {
        const { host, peers: [next, follower], wire } = await begin();
        scoreGoal(host);
        wire.drain(undefined, MessageTypes.GAME_RESULT_ACK);
        expect(wire.count(MessageTypes.GAME_RESULT_ACK)).toBe(2);
        wire.dropOutgoing = 'H0';
        wire.drain();
        await step(vi, wire, 16000);
        expect(next.isHost).toBe(true);
        scoreGoal(next);
        await step(vi, wire, 20000);
        expect(results.map((result) => result.winner?.steamId)).toEqual(['P1', 'P1']);
        expect(exits).toEqual(['partition_lost']);
        expect(host.winner).toBeFalsy();
        expect(follower.lastMatchResults).toEqual(next.lastMatchResults);
    });

    it.each(splits)('splits during delivery with %i peers and %i still with H0', async (count, kept) => {
        const { host, peers, wire } = await begin(count);
        scoreGoal(host);
        wire.drain(undefined, MessageTypes.GAME_RESULT_ACK);
        expect(wire.count(MessageTypes.GAME_RESULT_ACK)).toBe(count);
        const original = [host, ...peers.slice(0, kept)];
        const remote = peers.slice(kept);
        wire.partition = new Set(original.map((game) => game.localPlayerId));
        wire.drain();
        await step(vi, wire, 18000);
        const elect = remote.length > count / 2;
        if (elect) {
            expect(remote[0].isHost).toBe(true);
            scoreGoal(remote[0]);
        }
        await step(vi, wire, 12000);
        wire.partition = null;
        await step(vi, wire, 15000);

        const winners = elect ? remote : original;
        const expected = winners[0].localPlayerId;
        expect(results.map((result) => result.winner?.steamId)).toEqual(Array(winners.length).fill(expected));
        for (const game of winners) {
            expect(game.winner.steamId).toBe(expected);
            expect(game.lastMatchResults).toEqual(winners[0].lastMatchResults);
        }
        for (const game of elect ? original : remote) expect(game.winner).toBeFalsy();
    });

    it.each(releases)('loses the release with %i peers and %i missing the result', async (count, missed) => {
        const { host, peers, wire } = await begin(count);
        scoreGoal(host);
        wire.drain(undefined, MessageTypes.GAME_MATCH_END);
        const missing = new Set(peers.slice(0, missed).map((game) => game.localPlayerId));
        wire.pending = wire.pending.filter(({ targetId }) => !missing.has(targetId));
        wire.drain(undefined, MessageTypes.GAME_RESULT_ACK);
        expect(results).toHaveLength(0);
        wire.dropOutgoing = 'H0';
        wire.drain();
        expect(host.winner.steamId).toBe('H0');
        expect(results).toHaveLength(1);
        await step(vi, wire, 12000);
        const successor = peers[missed];
        expect(successor.isHost).toBe(true);
        scoreGoal(successor);
        await step(vi, wire, 15000);
        expect(results.map((result) => result.winner?.steamId)).toEqual(Array(count + 1).fill('H0'));
        for (const peer of peers) {
            expect(peer.network.hostSteamId).toBe(successor.localPlayerId);
            expect(peer.lastMatchResults).toEqual(host.lastMatchResults);
        }
    });

    it.each([14800, 19000, 28200])('exits without awarding the isolated host after %ims', async (ms) => {
        const { wire } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, ms);
        wire.restore('H0');
        await step(vi, wire, 33000);
        checkRetired();
    });

    it('cannot win on its own while the elected side is playing', async () => {
        const { host, wire, peers: [first] } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 6900);
        expect(first.isHost).toBe(true);
        scoreGoal(host);
        expect(results).toHaveLength(0);
        await step(vi, wire, 20000);
        checkRetired();
    });

    it('publishes the original winning tick once after a valid reunion', async () => {
        const { host, wire, peers } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 6900);
        scoreGoal(host);
        expect(results).toHaveLength(0);
        wire.restore('H0');
        await step(vi, wire, 24000);
        expect(exits).toHaveLength(0);
        expect(results).toHaveLength(3);
        results.forEach((result) => {
            expect(result.finalStats[0]).toMatchObject({ steamId: 'H0', score: 1100 });
        });
        expect(peers.map((game) => game.winner?.steamId)).toEqual(['H0', 'H0']);
    });

    it('does not treat a delayed ping or a wrong-session replay as a quorum', async () => {
        const { host, wire } = await begin();
        await vi.advanceTimersByTimeAsync(1000);
        const index = wire.pending.findIndex(({ targetId, serialized }) => {
            const message = JSON.parse(serialized);
            return targetId === 'H0' && message.from === 'P1' && message.msgType === MessageTypes.NET_PING;
        });
        expect(index).toBeGreaterThanOrEqual(0);
        const [packet] = wire.pending.splice(index, 1);
        const ping = JSON.parse(packet.serialized);
        wire.drain();
        wire.blackhole('H0');
        await step(vi, wire, 14800);
        wire.restore('H0');
        host.network.handleMockP2PMessage(ping);
        await step(vi, wire, 1200);
        host.network.handleMockP2PMessage({ ...ping, matchNonce: 'old', seq: ping.seq + 1 });
        host.network.handleMockP2PMessage(ping);
        await step(vi, wire, 19000);
        checkRetired();
    });

    it('ignores successive local relay failures as evidence that both players left', async () => {
        const { host, wire } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 2000);
        host.network._reportPeerGone('P1', 'p2p_failed');
        host.network._reportPeerGone('P2', 'p2p_failed');
        expect(host.players.get('P1').isDisconnected).toBe(false);
        await step(vi, wire, 20000);
        checkRetired();
    });

    it('keeps one winner if a voter leaves after electing a successor', async () => {
        const { host, wire, peers: [first, second] } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 6200);
        expect(first.isHost).toBe(true);
        second.network.leaveLobby();
        wire.drain();
        second.cleanup();
        wire.cut('P2');
        host.network._reportPeerGone('P2', 'lobby_left');
        await step(vi, wire, 24000);
        expect(results.map((event) => event.winner?.steamId)).toEqual(['P1']);
        expect(exits).toEqual(['partition_lost']);
        expect(host.isHost).toBe(false);
        expect(first.winner?.steamId).toBe('P1');
    });

    it('does not mistake successor probes for continued play on a one-way outage', async () => {
        const { wire } = await begin();
        wire.dropOutgoing = 'H0';
        await step(vi, wire, 17500);
        wire.dropOutgoing = null;
        await step(vi, wire, 27000);
        checkRetired();
    });

    it('ends only the original side of a long two-against-two split', async () => {
        const { wire } = await begin(3);
        wire.partition = new Set(['H0', 'P1']);
        await step(vi, wire, 22000);
        wire.partition = null;
        await step(vi, wire, 20000);
        checkRetired(2);
    });

    it('honors a late-ranked election at eight players', async () => {
        const { host, wire, peers } = await begin(7);
        wire.partition = new Set(['H0', 'P1', 'P2', 'P3']);
        await step(vi, wire, 20000);
        expect(peers[3].isHost).toBe(true);
        wire.partition = null;
        await step(vi, wire, 22000);
        expect(exits).toHaveLength(0);
        expect(host.isHost).toBe(true);
        peers.forEach((peer) => expect(peer.network.hostSteamId).toBe('H0'));
    });

    it('keeps the host when exactly half the remote players are silent', async () => {
        const { host, wire } = await begin(4);
        wire.partition = new Set(['P3', 'P4']);
        await step(vi, wire, 26000);
        expect(exits).not.toContain('partition_lost');
        expect(host.isHost).toBe(true);
        expect(host.gamePhase).toBe('playing');
    });

    it('allows queued packets after a long pause of the local clock', async () => {
        const { host, wire, peers } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 3500);
        wire.restore('H0');
        vi.setSystemTime(Date.now() + 24000);
        await step(vi, wire, 20000);
        expect(exits).toHaveLength(0);
        expect(results).toHaveLength(0);
        expect(host.isHost).toBe(true);
        peers.forEach((peer) => expect(peer.network.hostSteamId).toBe('H0'));
    });

    it('keeps the departure win in a duel', async () => {
        const { host, wire } = await begin(1);
        wire.cut('P1');
        await step(vi, wire, 20000);
        expect(host.winner?.steamId).toBe('H0');
        expect(exits).not.toContain('partition_lost');
    });
});

// Leave unrelated traffic intact. Replaying a payload through sendP2PMessage
// also gives it a new transport sequence, exercising the result checks themselves.
function takeAcks(wire) {
    wire.drain(undefined, MessageTypes.GAME_RESULT_ACK);
    const replies = new Map();
    wire.pending = wire.pending.filter(({ serialized }) => {
        const { from, msgType, payload } = JSON.parse(serialized);
        if (msgType !== MessageTypes.GAME_RESULT_ACK) return true;
        replies.set(from, payload);
        return false;
    });
    return replies;
}

function reply(game, payload) {
    game.network.sendP2PMessage('H0', MessageTypes.GAME_RESULT_ACK, payload);
}

describe('confirmation at the winning tick', () => {
    it('requires distinct player seats and separates the authority check from delivery', async () => {
        const { host, peers: [first, second, , watcher], wire } = await begin(3, ['W']);
        host.players.get('P2').isAlive = false; // Knocked out players still vote.
        scoreGoal(host);
        const checks = takeAcks(wire);
        expect([...checks.keys()]).toEqual(['P1', 'P2', 'P3']);
        const ack = checks.get('P1');
        reply(first, ack);
        reply(first, ack);
        reply(watcher, ack);
        reply(second, { ...ack, migrationEpoch: ack.migrationEpoch + 1 });
        reply(second, { ...ack, roundGeneration: ack.roundGeneration + 1 });
        wire.drain();
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(0);
        reply(second, checks.get('P2'));
        wire.drain(undefined, MessageTypes.GAME_MATCH_END);
        const delivered = takeAcks(wire);
        expect(delivered.size).toBe(3);
        expect(results).toHaveLength(0); // Nobody may display an unconfirmed outcome.
        expect(wire.count(MessageTypes.GAME_RESULT_COMMIT)).toBe(0);
        reply(first, delivered.get('P1'));
        reply(first, delivered.get('P1'));
        reply(second, ack);
        reply(watcher, delivered.get('P2'));
        wire.drain();
        expect(host.winner).toBeFalsy();
        expect(results).toHaveLength(0);
        reply(second, delivered.get('P2'));
        wire.drain();
        expect(host.winner.steamId).toBe('H0');
        expect(results).toHaveLength(5);
        for (const game of session.peers) expect(game.lastMatchResults).toEqual(host.lastMatchResults);
    });

    it('retries dropped delivery receipts without changing the first score or repeating events', async () => {
        const { host, wire } = await begin();
        scoreGoal(host);
        wire.drain(undefined, MessageTypes.GAME_MATCH_END);
        const delivered = takeAcks(wire);
        expect(delivered.size).toBe(2);
        expect(results).toHaveLength(0);
        expect(wire.count(MessageTypes.GAME_RESULT_COMMIT)).toBe(0);
        expect(host.lastMatchResults).toBeNull();
        host.fragTracker.checkMatchEnd();
        await step(vi, wire, 4000);
        expect(results).toHaveLength(3);
        expect(host.lastMatchResults.finalStats[0]).toMatchObject({ steamId: 'H0', score: 1100 });
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(4);
        expect(host._resultConfirmation).toBeNull();
    });

    it('discards the previous match replies even with a fresh transport sequence', async () => {
        const { host, peers: [first], wire } = await begin();
        scoreGoal(host);
        const old = takeAcks(wire).get('P1');
        reply(first, old);
        wire.drain(undefined, MessageTypes.GAME_MATCH_END);
        const delivered = takeAcks(wire).get('P1');
        reply(first, delivered);
        wire.drain();
        const generation = host.roundGeneration;
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        expect(host.roundGeneration).toBe(generation + 1);
        scoreGoal(host);
        const current = takeAcks(wire).get('P1');
        reply(first, old);
        wire.drain();
        expect(host.lastMatchResults).toBeNull();
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(2);
        reply(first, current);
        wire.drain(undefined, MessageTypes.GAME_MATCH_END);
        const currentDelivery = takeAcks(wire).get('P1');
        reply(first, delivered);
        wire.drain();
        expect(host.lastMatchResults).toBeNull();
        reply(first, currentDelivery);
        wire.drain();
        expect(host.lastMatchResults.roundGeneration).toBe(generation + 1);
        expect(results).toHaveLength(6);
    });

    it('bounds unanswered checks even if ordinary pings continue', async () => {
        const { host, peers, wire } = await begin();
        for (const peer of peers) {
            const channel = peer.network.broadcastChannel;
            const send = channel.postMessage;
            channel.postMessage = (packet) => {
                if (packet.msgType !== MessageTypes.GAME_RESULT_ACK) send(packet);
            };
        }
        scoreGoal(host);
        await step(vi, wire, 19000);
        expect(wire.count(MessageTypes.NET_PING)).toBeGreaterThan(15);
        expect(wire.count(MessageTypes.GAME_RESULT_CHECK)).toBeGreaterThan(2);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(0);
        expect(host._disposed).toBe(true);
        expect(host._resultConfirmation).toBeNull();
        expect(results).toHaveLength(0);
    });
});
