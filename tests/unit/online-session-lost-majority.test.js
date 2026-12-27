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

async function begin(count = 2) {
    const peerIds = Array.from({ length: count }, (_, index) => `P${index + 1}`);
    session = await buildSession(vi, { peerIds });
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

describe('losing an electable majority', () => {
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
