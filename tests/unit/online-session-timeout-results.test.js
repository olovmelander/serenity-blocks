// A partition can leave the old host playing. A provisional successor must
// never award a match or restart a round before the host can answer.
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

async function begin(gameType = 'ffa') {
    session = await buildSession(vi);
    const { host, wire } = session;
    Object.assign(host.matchConfig, {
        gameType, endCondition: 'frags', endConditionValue: gameType === 'ffa' ? 1 : 99,
    });
    host.startMatch(1630);
    wire.drain();
    await step(vi, wire, 6000);
    return session;
}

async function attackHost() {
    const { host, wire, peers: [first] } = session;
    // Seed 1630 starts with five O pieces. Their perfect clear gives P1
    // knockout credit for the host, enough to win if the host really left.
    const drop = async (x) => {
        const distance = x - first.getLocalPlayer().gameState.currentPiece.x;
        for (let i = 0; i < Math.abs(distance); i++) first.sendInput('move', { direction: Math.sign(distance) });
        first.sendInput('drop', { type: 'hard' });
        first.flushInputBatch();
        wire.drain();
        await vi.advanceTimersByTimeAsync(400);
        wire.drain();
        host.broadcastGameState();
        wire.drain();
    };
    await [4, 0, 2, 6, 8].reduce((previous, x) => previous.then(() => drop(x)), Promise.resolve());
    await step(vi, wire, 500);
    expect(host.players.get('H0').lastAttackerId).toBe('P1');
}

function checkReunited() {
    const { host, wire, peers } = session;
    expect(host.gamePhase).toBe('playing');
    expect(host.roundGeneration).toBe(1);
    expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(0);
    expect(results).toHaveLength(0);
    expect(exits).toHaveLength(0);
    for (const peer of peers) {
        expect(peer.isHost).toBe(false);
        expect(peer.network.hostSteamId).toBe('H0');
        expect(peer.gamePhase).toBe('playing');
        expect(peer.roundGeneration).toBe(host.roundGeneration);
        expect(peer.players.get('H0')).toMatchObject({ isAlive: true, isDisconnected: false, deaths: 0 });
        expect(peer.players.get('P1').frags).toBe(0);
        expect(peer.players.get('P2').isDisconnected).toBe(false);
        expect(peer.winner).toBeFalsy();
    }
}

describe('timeout succession while the previous host may return', () => {
    it.each(['ffa', 'survivor'])('keeps a reversible %s outcome in the original round', async (gameType) => {
        const { host, peers: [first], wire } = await begin(gameType);
        if (gameType === 'ffa') await attackHost();
        else {
            host.fragTracker.recordDeath('P2');
            host.broadcastGameState();
            wire.drain();
            expect(first.players.get('P2').isAlive).toBe(false);
        }
        wire.blackhole('H0');
        await step(vi, wire, 6900);
        expect(first.isHost).toBe(true);
        expect(first.players.get('H0').isDisconnected).toBe(true);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(0);
        wire.restore('H0');
        await step(vi, wire, 3000);
        checkReunited();
        await step(vi, wire, 17000);
        checkReunited();
    });

    it('publishes the original winning attack once after a true crash', async () => {
        const { host, peers: [first, second], wire } = await begin();
        await attackHost();
        wire.cut('H0');
        host.cleanup();
        await step(vi, wire, 6800);
        expect(first.players.get('P1').frags).toBe(1);
        expect(results).toHaveLength(0);
        const { score } = first.getLocalPlayer().gameState;
        first.getLocalPlayer().gameState.score += 500;
        first.fragTracker.checkMatchEnd();
        await step(vi, wire, 12000);
        expect([first, second].map((game) => game.winner?.steamId)).toEqual(['P1', 'P1']);
        expect(results).toHaveLength(2);
        expect(results[0].finalStats).toEqual(results[1].finalStats);
        expect(results[0].finalStats[0]).toMatchObject({ steamId: 'P1', frags: 1, score });
        expect(first.getLocalPlayer().gameState.score).toBe(score);
    });

    async function disputedSurvivorRound(knockedOut = 'P2') {
        const { host, wire, peers: [first, second] } = await begin('survivor');
        host.fragTracker.recordDeath(knockedOut);
        host.broadcastGameState();
        wire.drain();
        wire.cut('H0');
        host.cleanup();
        await step(vi, wire, 6800);
        expect(first.hostMigration.pendingResult).toBeTruthy();
        return { first, second, wire };
    }

    it('carries the winning tick into Survivor round two after a real host crash', async () => {
        const { first, second, wire } = await disputedSurvivorRound();
        const local = first.getLocalPlayer();
        const { score, lines, piecesPlaced } = local.gameState;
        const { frags, deaths } = local;
        first.sendInput('drop', { type: 'hard' });
        await step(vi, wire, 400);
        expect(local.gameState.piecesPlaced).toBeGreaterThan(piecesPlaced);
        first.fragTracker.recordDeath('P1', 'P2');
        await step(vi, wire, 12000);
        for (const game of [first, second]) {
            expect(game.roundGeneration).toBe(2);
            expect(game.players.get('P1')).toMatchObject({
                frags,
                deaths,
                // Spawning the first piece of the new round adds one.
                gameState: { score, lines, piecesPlaced: piecesPlaced + 1 },
            });
            expect(game.players.get('P2').frags).toBe(0);
        }
    });

    it.each(['P1', 'P2'])('settles when a second player leaves after %s was knocked out', async (knockedOut) => {
        const { first, second, wire } = await disputedSurvivorRound(knockedOut);
        second.network.leaveLobby();
        wire.drain();
        await step(vi, wire, 12000);
        expect(first.gamePhase).toBe('finished');
        expect(first.roundGeneration).toBe(1);
        expect(results).toHaveLength(1);
        expect(results[0].winner.steamId).toBe('P1');
        expect(results[0].finalStats[0]).toMatchObject({ steamId: 'P1', placement: 1 });
    });

    it('honors a late lobby departure, ignoring a transient relay failure', async () => {
        const { host, wire, peers: [first] } = await begin();
        await attackHost();
        wire.cut('H0');
        host.cleanup();
        await step(vi, wire, 6800);
        first.network._reportPeerGone('H0', 'p2p_failed');
        wire.drain();
        expect(results).toHaveLength(0);
        first.network._reportPeerGone('H0', 'lobby_left');
        wire.drain();
        expect(results).toHaveLength(2);
        await step(vi, wire, 12000);
        expect(results).toHaveLength(2);
    });

    it('cancels a pending result on teardown', async () => {
        const { wire, peers: [first] } = await begin();
        await attackHost();
        wire.blackhole('H0');
        await step(vi, wire, 6900);
        expect(first.hostMigration.pendingResult).toBeTruthy();
        first.cleanup();
        expect(first.hostMigration.pendingResult).toBeNull();
        await step(vi, wire, 9600);
        expect(wire.count(MessageTypes.GAME_MATCH_END, (packet) => packet.from === 'P1')).toBe(0);
    });

    it('settles a confirmed exit without waiting for a timeout check', async () => {
        const { host, wire } = await begin();
        await attackHost();
        host.network.leaveLobby();
        wire.drain();
        expect(results).toHaveLength(2);
        expect(results[0].finalStats[0]).toMatchObject({ steamId: 'P1', frags: 1 });
    });

    it('keeps a follower who reconnects seven seconds after the successor', async () => {
        const { wire, peers: [first, second] } = await begin();
        wire.blackhole('H0');
        await step(vi, wire, 6200);
        expect(first.isHost).toBe(true);
        expect(second.network.hostSteamId).toBe('P1');
        wire.blackhole('P2');
        wire.restore('H0');
        await step(vi, wire, 7000);
        expect(first.network.hostSteamId).toBe('H0');
        wire.restore('P2');
        await step(vi, wire, 3000);
        checkReunited();
        await step(vi, wire, 17000);
        checkReunited();
    });
});
