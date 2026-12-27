/**
 * Host loss, end to end: real game states over a loopback wire (helpers/session-wire.js).
 * Outside a match the lobby ends for everyone; in a match the players still present
 * elect a successor, by rank, with a step for each candidate that does not claim, and
 * nobody is left behind. Before, host loss was noticed only mid-round, an election had
 * no timeout and could pick a departed player, and a claim counted only if the
 * receiver's own monitor had fired first: survivors hung, or split into two matches.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { ELECTION_STEP_MS, HOST_GONE_IDLE_MS, HOST_GONE_MS } from '../../src/core/network/host-migration.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { MAX_P2P_PACKET_BYTES } from '../../src/core/steam/steam-networking.js';
import { COLS } from '../../src/core/constants.js';
import { MULTIPLAYER_EVENTS, onMultiplayerEvent } from '../../src/events/multiplayer-events.js';

let session = null;
const unsubscribes = [];

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    installSessionDom(vi);
});

afterEach(() => {
    unsubscribes.splice(0).forEach((off) => off());
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function exits() {
    const seen = [];
    unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, (detail) => seen.push(detail.reason)));
    return seen;
}

/** The host vanishes: nothing in or out, and its own timers stop. */
function crashHost({ wire, host }) {
    wire.cut(host.localPlayerId);
    host.cleanup();
}

const view = (state) => ({ isHost: state.isHost, host: state.network.hostSteamId, phase: state.gamePhase });

describe('host loss outside a match', () => {
    it('a host who leaves the waiting room ends it for everyone at once', async () => {
        session = await buildSession(vi);
        const left = exits();
        session.host.network.leaveLobby();
        session.wire.drain();
        expect(left).toEqual(['host_left', 'host_left']);
    });

    it('a host who crashes in the waiting room ends it after the idle limit, not before', async () => {
        session = await buildSession(vi);
        const left = exits();
        crashHost(session);
        await step(vi, session.wire, HOST_GONE_IDLE_MS - 1000, 500);
        expect(left).toEqual([]);
        await step(vi, session.wire, 2000, 500);
        expect(left).toEqual(['host_left', 'host_left']);
        expect(session.peers.every((peer) => !peer.isHost)).toBe(true); // nobody took over a lobby
    });
});

describe('host loss in a match', () => {
    it('continues the same piece stream, clusters and lock scoring after promotion', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.517564);
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [successor, remaining], wire } = session;
        const drop = async (authority) => {
            remaining.sendInput('drop', { type: 'hard' });
            remaining.flushInputBatch();
            wire.drain();
            await vi.advanceTimersByTimeAsync(400);
            authority.broadcastGameState();
            wire.drain();
        };
        await drop(host);
        await drop(host);
        const local = remaining.getLocalPlayer().gameState;
        expect(local.randomGenerator.getState()).toBe(190145);
        expect(local.score).toBe(100);
        crashHost(session);
        await step(vi, wire, HOST_GONE_MS + 6000, 250);
        expect(successor.isHost).toBe(true);
        const copy = successor.players.get('P2').gameState;
        const compareBoards = () => {
            expect(copy.randomGenerator?.getState?.()).toBe(local.randomGenerator.getState());
            expect(copy.piecesPlaced).toBe(local.piecesPlaced);
            expect(copy.nextPieces).toEqual(local.nextPieces);
            expect(copy.score).toBe(local.score);
            expect(copy.lockedPieces).toHaveLength(local.lockedPieces.length);
            const types = (state) => state.boardGrid.map((row) => row.map((cell) => cell?.type));
            expect(types(copy)).toEqual(types(local));
        };
        compareBoards();
        await drop(successor);
        expect(local.score).toBe(150);
        compareBoards();
        await drop(successor);
        await drop(successor);
        compareBoards();
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    });

    it('the first-ranked survivor takes over and everyone follows; the old host is out', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const [p1, p2] = session.peers;
        crashHost(session);
        await step(vi, session.wire, HOST_GONE_MS + 1500, 250);

        expect(view(p1)).toEqual({ isHost: true, host: 'P1', phase: 'playing' });
        expect(view(p2)).toEqual({ isHost: false, host: 'P1', phase: 'playing' });
        expect(p1.players.get('H0')).toMatchObject({ isDisconnected: true, isAlive: false });
        expect(p2.players.get('H0')?.isDisconnected).toBe(true);
        // The new host keeps the peer: it is still in after the departure limit.
        await step(vi, session.wire, HOST_GONE_MS * 2, 500);
        expect(p1.players.get('P2')).toMatchObject({ isDisconnected: false, isAlive: true });
    });

    it('a candidate that died with the host costs one election step, not the match', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        await startSessionMatch(vi, session);
        const [p1, p2, p3] = session.peers;
        session.wire.cut('P1'); // the first-ranked survivor goes down with the host
        p1.cleanup();
        crashHost(session);
        await step(vi, session.wire, HOST_GONE_MS + ELECTION_STEP_MS + 1500, 250);

        expect(view(p2)).toMatchObject({ isHost: true, host: 'P2' });
        expect(view(p3)).toMatchObject({ isHost: false, host: 'P2' });
    });

    it('a survivor whose monitor fires late still follows the successor (no split)', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const [p1, p2] = session.peers;
        p2.hostMigration.stopMonitoring(); // its own monitor never fires
        crashHost(session);
        await step(vi, session.wire, HOST_GONE_MS + 1500, 250);
        expect(view(p2)).toMatchObject({ isHost: false, host: 'P1' });
        expect(p1.isHost).toBe(true);
    });

    it('in a duel the host who leaves loses: the one who stayed wins the match', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        await startSessionMatch(vi, session);
        const [p1] = session.peers;
        const overs = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, (detail) => overs.push(detail)));
        session.host.network.leaveLobby();
        session.wire.drain();
        session.host.cleanup();
        await step(vi, session.wire, 1000, 250);

        expect(p1.isHost).toBe(true);
        expect(p1.gamePhase).toBe('finished');
        expect(p1.winner?.steamId).toBe('P1');
        expect(overs.at(-1)?.isGameOver).toBe(true);
    });

    it('a host lost during the round-over beat: the successor starts the next round', async () => {
        session = await buildSession(vi);
        session.host.matchConfig.gameType = 'survivor'; // rounds: a free-for-all has no beat
        await startSessionMatch(vi, session);
        const { host, wire } = session;
        const [p1, p2] = session.peers;
        host.matchConfig.endConditionValue = 99;
        host.players.get('P2').isAlive = false;
        host.players.get('H0').isAlive = false;
        host.fragTracker.checkMatchEnd(); // P1 takes the round; the beat begins
        wire.drain();
        expect(p1.gamePhase).toBe('finished');
        crashHost(session);
        await step(vi, wire, HOST_GONE_MS + 6000, 250);

        expect(p1.isHost).toBe(true);
        expect(p1.gamePhase).toBe('playing');
        expect(p2.gamePhase).toBe('playing');
        expect(p1.players.get('P2').isAlive).toBe(true);
        expect(p1.players.has('H0')).toBe(false); // gone between rounds: off the roster at once
    });

    it.each([
        MessageTypes.GAME_HOST_MIGRATION_CLAIM, MessageTypes.GAME_HOST_MIGRATION_SYNC,
    ])('ignores a delayed %s from a different round or authority', async (msgType) => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { wire, peers: [, recipient] } = session;
        wire.blackhole('H0');
        await step(vi, wire, 3500);
        const { network, roundGeneration } = recipient;
        const deliver = (data) => network._dispatchEnvelope({ msgType }, 'P1', {
            newHostId: 'P1', previousHostId: 'H0', roundGeneration, migrationEpoch: 1, ...data,
        });
        deliver({ roundGeneration: roundGeneration - 1 });
        expect(network.hostSteamId).toBe('H0');
        deliver({ previousHostId: 'retired' });
        expect(network.hostSteamId).toBe('H0');
        deliver({ roundGeneration: undefined });
        expect(network.hostSteamId).toBe('H0');
        deliver({});
        expect(network.hostSteamId).toBe('P1');
    });

    it('counts unique present witnesses from this ballot only', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4'] });
        await startSessionMatch(vi, session);
        const { wire, peers: [first] } = session;
        wire.blackhole('P1');
        await step(vi, wire, HOST_GONE_MS + 1000);
        const migration = first.hostMigration;
        const { ballot } = migration;
        expect(ballot).toBeGreaterThan(0);
        const reply = (from, changes = {}) => migration.handleClaim({
            from,
            data: {
                election: 'witness',
                candidate: 'P1',
                previousHostId: 'H0',
                ballot,
                roundGeneration: first.roundGeneration,
                migrationEpoch: first.migrationEpoch,
                ...changes,
            },
        });
        reply('P2');
        reply('P2');
        reply('viewer');
        reply('P3', { migrationEpoch: 100 });
        reply('P3', { ballot: ballot - 1 });
        reply('P3', { roundGeneration: first.roundGeneration - 1 });
        reply('P3', { previousHostId: 'left' });
        reply('P3', { candidate: 'P4' });
        expect(first.isHost).toBe(false);
        reply('P3');
        expect(first.isHost).toBe(true);
    });

    it('does not replace a healthy host on a single local Steam session failure', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { wire, peers: [first] } = session;
        first.network._reportPeerGone('H0', 'p2p_failed');
        await step(vi, wire, HOST_GONE_MS + 2000, 250);
        expect(view(first)).toEqual({ isHost: false, host: 'H0', phase: 'playing' });
        expect(first.winner).toBeFalsy();
    });

    it.each(['P1', 'P2'])('keeps a live host when only %s loses packets past the timeout', async (id) => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers, wire } = session;
        wire.blackhole(id);
        await step(vi, wire, HOST_GONE_MS + 3000);
        wire.restore(id);
        await step(vi, wire, 3000);
        expect(peers.map(view)).toEqual(peers.map(() => ({ isHost: false, host: 'H0', phase: 'playing' })));
        expect(host.players.get(id).isDisconnected).toBe(false);
        await step(vi, wire, 16000, 250);
        expect(peers.every((player) => player.gamePhase === 'playing' && !player.winner)).toBe(true);
    });

    it('lets an isolated first candidate follow the elected second after it reconnects', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        await startSessionMatch(vi, session);
        const { peers, wire } = session;
        wire.blackhole('P1');
        crashHost(session);
        await step(vi, wire, HOST_GONE_MS + ELECTION_STEP_MS + 700);
        expect(peers.filter((peer) => peer.isHost).map((peer) => peer.localPlayerId)).toEqual(['P2']);
        wire.restore('P1');
        await step(vi, wire, 3000);
        expect(peers.map((peer) => peer.network.hostSteamId)).toEqual(['P2', 'P2', 'P2']);
        await step(vi, wire, 12000, 250);
        expect(peers.every((peer) => peer.gamePhase === 'playing' && !peer.winner)).toBe(true);
    });

    it('elects one successor when two pairs regain contact after losing the host', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4'] });
        await startSessionMatch(vi, session);
        const { wire, peers } = session;
        crashHost(session);
        wire.partition = new Set(['P1', 'P2']);
        await step(vi, wire, 9900);
        expect(peers.some((peer) => peer.isHost)).toBe(false);
        wire.partition = null;
        await step(vi, wire, 3000);
        expect(peers.filter((peer) => peer.isHost)).toHaveLength(1);
        expect(new Set(peers.map((peer) => peer.network.hostSteamId)).size).toBe(1);
    });

    it('reaches a candidate that missed the original departure notice', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        await startSessionMatch(vi, session);
        const { host, peers, wire } = session;
        host.network.leaveLobby();
        wire.blackhole('P1');
        wire.drain();
        wire.restore('P1');
        crashHost(session);
        await step(vi, wire, 9000);
        expect(peers.filter((peer) => peer.isHost)).toHaveLength(1);
        expect(new Set(peers.map((peer) => peer.network.hostSteamId)).size).toBe(1);
    });

    it.each([
        { peers: 2, cut: ['H0'], duration: 5700 },
        { peers: 2, cut: ['H0'], duration: 7900 },
        { peers: 3, cut: ['H0', 'P1'], duration: 12600 },
        { peers: 2, outgoing: 'H0', duration: 6100 },
    ])('reunites a transient host partition %o', async ({
        peers, cut, outgoing, duration,
    }) => {
        session = await buildSession(vi, {
            peerIds: Array.from({ length: peers }, (_, i) => `P${i + 1}`),
        });
        await startSessionMatch(vi, session);
        const { wire, host } = session;
        wire.partition = cut && new Set(cut);
        wire.dropOutgoing = outgoing;
        await step(vi, wire, duration);
        const promoted = session.peers.find((peer) => peer.isHost);
        expect(promoted).toBeDefined();
        expect(host.winner).toBeFalsy();
        wire.partition = null;
        wire.dropOutgoing = null;
        await step(vi, wire, 3000);
        const assertRestored = () => {
            expect(host.gamePhase).toBe('playing');
            expect(host.isHost).toBe(true);
            for (const peer of session.peers) {
                expect(view(peer)).toEqual({ isHost: false, host: 'H0', phase: 'playing' });
                expect(peer.network.isHost).toBe(false);
                expect(peer.attackRouter.isHost).toBe(false);
                expect(peer.players.get('H0')).toMatchObject({ isAlive: true, isDisconnected: false });
                expect(peer.players.size).toBe(host.players.size);
                for (const [id, player] of host.players) {
                    const {
                        isAlive, isDisconnected, deaths, frags,
                    } = player;
                    expect(peer.players.get(id)).toMatchObject({
                        isAlive, isDisconnected, deaths, frags,
                    });
                }
            }
        };
        assertRestored();
        const board = host.players.get(promoted.localPlayerId).gameState;
        // piecesPlaced counts spawns, including the initial piece.
        expect(board.piecesPlaced).toBe(1);
        expect(board.lockedPieces).toHaveLength(0);
        promoted.sendInput('drop', { type: 'hard' });
        promoted.flushInputBatch();
        wire.drain();
        await step(vi, wire, 14000, 250);
        assertRestored();
        expect(board.piecesPlaced).toBe(2);
        expect(board.lockedPieces).toHaveLength(1);
        expect(board.score).toBe(50);
        expect(promoted.getLocalPlayer().gameState.score).toBe(board.score);
    });

    it('keeps recovery bound to the exact timeout, host and round', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { wire, peers: [first, second] } = session;
        crashHost(session);
        await step(vi, wire, HOST_GONE_MS + 800);
        const { recovery } = first.hostMigration;
        expect(recovery?.previous).toBe('H0');
        const send = (target, changes, from = 'H0') => target.hostMigration.handleContact({
            from,
            data: {
                check: false,
                newHostId: from,
                otherHostId: 'P1',
                roundGeneration: target.roundGeneration,
                recoveryId: recovery.id,
                ...changes,
            },
        });
        for (const target of [first, second]) {
            send(target, { roundGeneration: 0 });
            send(target, { recoveryId: 'old' });
            send(target, { otherHostId: 'P2' });
            send(target, {}, 'P2');
            expect(target.network.hostSteamId).toBe('P1');
        }
        await step(vi, wire, 10000);
        send(first, {});
        send(second, {});
        expect(first.isHost).toBe(true);
        expect(second.network.hostSteamId).toBe('P1');
    });

    it('reaches a follower that missed the first proof of original authority', async () => {
        session = await buildSession(vi);
        const { wire, host, peers: [first, second] } = session;
        for (const seat of [host, first, second]) seat._migrationEpochEnabled = true;
        await startSessionMatch(vi, session);
        wire.blackhole('H0');
        await step(vi, wire, 6000);
        expect(first.migrationEpoch).toBe(1);
        wire.restore('H0');
        wire.blackhole('P2');
        await step(vi, wire, 1200);
        expect(first.network.hostSteamId).toBe('H0');
        wire.restore('P2');
        await step(vi, wire, 3000);
        expect(second.network.hostSteamId).toBe('H0');
        expect(second.migrationEpoch).toBe(host.migrationEpoch);
        expect(second.players.get('H0').isDisconnected).toBe(false);
    });

    it('exits a permanently silent duel without inventing a winner', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        await startSessionMatch(vi, session);
        const left = exits();
        const { wire, peers: [peer] } = session;
        crashHost(session);
        await step(vi, wire, 18000, 250);
        expect(left).toEqual(['host_left']);
        expect(peer.isHost).toBe(false);
        expect(peer.winner).toBeFalsy();
    });

    it('does not crown two duel winners on a transient disconnection', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        await startSessionMatch(vi, session);
        const { wire, host, peers: [peer] } = session;
        wire.blackhole('P1');
        await step(vi, wire, HOST_GONE_MS + 700);
        wire.restore('P1');
        await step(vi, wire, 3000);
        expect(peer.isHost).toBe(false);
        expect(peer.winner?.steamId).not.toBe('P1');
        expect(host.isHost).toBe(true);
        expect(host.gamePhase).toBe('playing');
        expect(peer.gamePhase).toBe('playing');
    });

    it('a host quiet for less than the limit is still the host', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        session.wire.blackhole('H0');
        await step(vi, session.wire, HOST_GONE_MS - 1500, 250);
        session.wire.restore('H0');
        await step(vi, session.wire, 4000, 250);
        session.peers.forEach((peer) => expect(view(peer)).toMatchObject({ isHost: false, host: 'H0' }));
    });
});

describe('host loss at eight players', () => {
    /** Half-full boards, as one-cell fragments after clears: the heaviest common state. */
    function fillHalfBoards(state) {
        state.players.forEach((player) => {
            const gs = player.gameState;
            gs.lockedPieces = [];
            for (let y = Math.floor(gs.boardGrid.length / 2); y < gs.boardGrid.length; y += 1) {
                for (let x = 0; x < COLS; x += 1) {
                    if (x !== y % COLS) {
                        gs.lockedPieces.push({
                            x, y, shape: [[1]], color: '#00f0f0', shapeKey: 'T', pieceId: `T-${x}-${y}`, type: 'T',
                        });
                        gs.boardGrid[y][x] = { color: '#00f0f0', id: `T-${x}-${y}`, type: 'T' };
                    }
                }
            }
        });
    }

    it("the successor's announcement fits a Steam packet, and every survivor follows it", async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'] });
        await startSessionMatch(vi, session);
        const [successor, ...survivors] = session.peers;
        fillHalfBoards(successor);
        const announcements = [];
        const broadcast = successor.network.broadcastToAll.bind(successor.network);
        vi.spyOn(successor.network, 'broadcastToAll').mockImplementation((type, data, ...rest) => {
            if (type === MessageTypes.GAME_HOST_MIGRATION_SYNC) announcements.push(data);
            return broadcast(type, data, ...rest);
        });

        crashHost(session);
        await step(vi, session.wire, HOST_GONE_MS + 1500, 250);

        expect(announcements.length).toBeGreaterThan(0);
        // A JSON world snapshot here was about 100 KB: every survivor dropped it (NET-08).
        announcements.forEach((data) => expect(data).not.toHaveProperty('snapshot'));
        expect(successor.network.packetStats.sendFailures).toBe(0);
        expect(MAX_P2P_PACKET_BYTES).toBe(64 * 1024);
        expect(view(successor)).toEqual({ isHost: true, host: 'P1', phase: 'playing' });
        survivors.forEach((peer) => expect(view(peer)).toEqual({ isHost: false, host: 'P1', phase: 'playing' }));
    });
});
