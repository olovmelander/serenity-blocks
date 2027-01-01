/**
 * Departures, end to end: real game states over a loopback wire (helpers/session-wire.js).
 * A player who leaves, crashes or goes silent is noticed by the host, knocked out if a
 * round is on, held for a while and then dropped, on every roster. Nothing did any of
 * this before: a leaver stayed on every roster, alive, soaking garbage, revived each
 * round, and a duel whose other player left never ended.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, joinSession, startSessionMatch, step,
} from './helpers/session-wire.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { sessionTimeMs } from '../../src/core/network/session-time.js';
import {
    DEPARTED_AFTER_MS, DEPARTED_IDLE_AFTER_MS, DEPARTED_SEAT_HOLD_MS, adoptHostRoster, presentPlayers,
    pulseFfaSession,
} from '../../src/core/multiplayer/ffa/presence.js';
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

const rosterOf = (state) => Array.from(state.players.keys()).sort();

describe('changing the system clock during a session', () => {
    it('does not close a connected lobby when the clock jumps forward', async () => {
        session = await buildSession(vi);
        const { host, peers, wire } = session;
        const exit = vi.fn();
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, exit));
        vi.setSystemTime(Date.now() + 3600000);
        await step(vi, wire, 3000);
        expect(exit).not.toHaveBeenCalled();
        for (const game of [host, ...peers]) expect(rosterOf(game)).toEqual(['H0', 'P1', 'P2']);
    });

    it('still expires a crashed lobby peer after the clock moves back', async () => {
        session = await buildSession(vi);
        const { host, wire } = session;
        wire.cut('P2');
        vi.setSystemTime(Date.now() - 3600000);
        await step(vi, wire, DEPARTED_IDLE_AFTER_MS - 1000, 500);
        expect(rosterOf(host)).toEqual(['H0', 'P1', 'P2']);
        await step(vi, wire, 2000, 500);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
    });

    it.each([-3600000, 3600000])('elects a replacement only after real silence with a %i ms jump', async (jump) => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [first, second], wire } = session;
        wire.cut('H0');
        host.cleanup();
        vi.setSystemTime(Date.now() + jump);
        await step(vi, wire, 3500);
        expect(first.isHost).toBe(false);
        expect(second.network.hostSteamId).toBe('H0');
        await step(vi, wire, 3000);
        expect(first.isHost).toBe(true);
        expect(second.network.hostSteamId).toBe('P1');
        expect(second.hostMigration.isElectionInProgress).toBe(false);
    });
});

describe('overdue presence checks before the first playable frame', () => {
    let delay;
    const exits = [];

    beforeEach(async () => {
        exits.length = 0;
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, (event) => exits.push(event)));
        session = await buildSession(vi, { peerIds: ['P1'] });
        const now = performance.now.bind(performance);
        let blocked = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now() + blocked);
        delay = (ms) => {
            blocked += ms;
            vi.setSystemTime(Date.now() + ms);
        };
    });

    it.each([
        ['the waiting room', 0, 0],
        ['a second hitch after traffic resumes', 2650, 3000],
        ['GO firing before the overdue monitor', 4500, 0],
    ])('drains traffic before declaring a departure during %s', async (_label, countdownMs, firstHitch) => {
        const { host, peers: [peer], wire } = session;
        if (countdownMs) {
            host.startMatch(517564);
            wire.drain();
            if (firstHitch) delay(firstHitch);
            await step(vi, wire, countdownMs, 50);
        }
        delay(17000);
        // Browser timers run ahead of transport delivery on the first turn back.
        await vi.advanceTimersByTimeAsync(1000);
        expect(exits).toEqual([]);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        wire.drain();
        await step(vi, wire, 6100);
        expect(exits).toEqual([]);
        for (const game of [host, peer]) {
            expect(rosterOf(game)).toEqual(['H0', 'P1']);
            expect(game.network.hostSteamId).toBe('H0');
            expect(game.gamePhase).toBe(countdownMs ? 'playing' : 'waiting');
        }
    });

    it('renews only for seats heard from between repeated loading stalls', async () => {
        const { host, peers: [peer], wire } = session;
        const lost = joinSession(vi, session, 'P2');
        wire.blackhole('P2');
        lost.cleanup();
        // The clients exchange one pulse between consecutive long tasks.
        const stall = async (roster) => {
            delay(17000);
            await vi.advanceTimersByTimeAsync(1000);
            wire.drain();
            expect(rosterOf(host)).toEqual(roster);
            expect(rosterOf(peer)).toEqual(roster);
            expect(exits).toEqual([]);
        };
        await stall(['H0', 'P1', 'P2']);
        await stall(['H0', 'P1']);
        await stall(['H0', 'P1']);
    });

    async function stallRenderer(duration = 3500) {
        await startSessionMatch(vi, session);
        for (const game of [session.host, ...session.peers]) {
            // rAF has stopped but the heartbeat and the independent fixed
            // simulation still run. The compositor blocks the main thread next.
            game.unifiedLoop = { isRunning: true, lastTime: performance.now() };
        }
        await step(vi, session.wire, duration);
    }

    it('drains traffic when the renderer misses a pulse before its first two seconds', async () => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer(1800);
        delay(7527);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 3000);
        expect(exits).toEqual([]);
        expect(peer.network.hostSteamId).toBe('H0');
    });

    it('drains traffic when the first GPU commit blocks after GO', async () => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        delay(8650);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 4000);
        expect(exits).toEqual([]);
        expect(peer.network.hostSteamId).toBe('H0');
    });

    it('cannot award a duel to the stalled host before reading queued pings', async () => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        delay(18000);
        await vi.advanceTimersByTimeAsync(500);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 4000);
        expect([host.gamePhase, peer.gamePhase]).toEqual(['playing', 'playing']);
    });

    async function resumeFrames(duration) {
        const { host, peers, wire } = session;
        const draw = setInterval(() => {
            for (const game of [host, ...peers]) game.unifiedLoop.lastTime = performance.now();
        }, 16);
        try {
            await step(vi, wire, duration);
        } finally {
            clearInterval(draw);
        }
    }

    it('does not delay an early election when the renderer advanced at every pulse', async () => {
        const { peers: [peer], wire } = session;
        await stallRenderer(0);
        await resumeFrames(1800);
        wire.blackhole('H0');
        delay(7527);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it.each([6374, 18000])('drains traffic if the compositor blocks for %i ms just after frames resume', async (ms) => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        await resumeFrames(1350);
        delay(ms);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 4000);
        expect(exits).toEqual([]);
        expect([host.gamePhase, peer.gamePhase]).toEqual(['playing', 'playing']);
    });

    it('forgets a recovered renderer after two seconds of ordinary frames', async () => {
        const { peers: [peer], wire } = session;
        await stallRenderer();
        await resumeFrames(3300);
        wire.blackhole('H0');
        delay(6374);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it.each([11070, 18000])('keeps contact if a frame beats the monitor before another %i ms stall', async (ms) => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        delay(9251);
        // The first task on resumption can draw and refresh lastTime before
        // the overdue monitors run. Some real traffic makes it through too.
        await resumeFrames(1250);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        delay(ms);
        await vi.advanceTimersByTimeAsync(1000);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 3500);
        expect([host.gamePhase, peer.gamePhase]).toEqual(['playing', 'playing']);
        expect(exits).toEqual([]);
    });

    it.each([2100, 9251])('elects on a second stall if the host went silent before a %i ms block', async (ms) => {
        const { peers: [peer], wire } = session;
        await stallRenderer();
        wire.blackhole('H0');
        delay(ms);
        await resumeFrames(1250);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        delay(11070);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it.each([11070, 18000])('counts contacts delivered before the first timeout check across %i ms', async (ms) => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        host.network.broadcastToAll(MessageTypes.NET_HEARTBEAT, { timestamp: Date.now() });
        peer.network.sendUnreliable('H0', MessageTypes.NET_PING, { sentAt: Date.now() });
        delay(9251);
        // The backlog can run immediately on waking, just before both monitors.
        wire.drain();
        expect(peer.hostMigration.hostSilenceMs(performance.now())).toBe(0);
        expect(host.network.peerSilenceMs('P1', performance.now())).toBe(0);
        await vi.advanceTimersByTimeAsync(1000);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        delay(ms);
        await vi.advanceTimersByTimeAsync(1000);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        wire.drain();
        await step(vi, wire, 3500);
        expect(exits).toEqual([]);
        expect([host.gamePhase, peer.gamePhase]).toEqual(['playing', 'playing']);
    });

    it('does not renew the grace for a silent opponent across consecutive GPU stalls', async () => {
        const { host, wire } = session;
        await stallRenderer();
        wire.blackhole('P1');
        delay(18000);
        await vi.advanceTimersByTimeAsync(500);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        delay(18000);
        await vi.advanceTimersByTimeAsync(1000);
        expect(host.players.get('P1').isDisconnected).toBe(true);
    });

    it('does not lose a seat that sent a fresh ping between two stalled draws', async () => {
        const { host, peers: [peer], wire } = session;
        await stallRenderer();
        delay(18000);
        await vi.advanceTimersByTimeAsync(500);
        wire.drain();
        delay(18000);
        await vi.advanceTimersByTimeAsync(1000);
        expect(host.players.get('P1').isDisconnected).toBe(false);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        wire.drain();
        await step(vi, wire, 4000);
        expect([host.gamePhase, peer.gamePhase]).toEqual(['playing', 'playing']);
    });

    it('starts the election if the host is still missing after draining a stalled frame', async () => {
        const { peers: [peer], wire } = session;
        await stallRenderer();
        wire.blackhole('H0');
        delay(8650);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(false);
        await vi.advanceTimersByTimeAsync(2000);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it('does not extend a host timeout on slow frames with timely pulses', async () => {
        const { peers: [peer], wire } = session;
        await stallRenderer();
        wire.blackhole('H0');
        await step(vi, wire, 5500);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it('keeps the normal election deadline once the round is underway', async () => {
        const { peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        wire.blackhole('H0');
        delay(17000);
        await vi.advanceTimersByTimeAsync(500);
        expect(peer.hostMigration.isElectionInProgress).toBe(true);
    });

    it('does not renew the timeout indefinitely on consecutive overdue checks', async () => {
        const { host, wire } = session;
        wire.blackhole('P1');
        delay(17000);
        await vi.advanceTimersByTimeAsync(1000);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        delay(17000);
        await vi.advanceTimersByTimeAsync(1000);
        expect(rosterOf(host)).toEqual(['H0']);
        expect(exits).toContainEqual(expect.objectContaining({ reason: 'host_left', hostGone: 'timeout' }));
    });
});

describe('a loading stall during the opening countdown', () => {
    const exits = [];

    beforeEach(async () => {
        exits.length = 0;
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, (event) => exits.push(event)));
        session = await buildSession(vi, { peerIds: ['P1'] });
        session.host.startMatch(517564);
        session.wire.drain();
        expect(session.host._matchStarting).toBe(true);
        expect(session.peers[0]._matchStarting).toBe(true);
        // The real pages blocked in WebGL startup for 37 seconds. Both
        // clocks advance, but the event loop cannot deliver any traffic.
        const now = performance.now.bind(performance);
        vi.spyOn(performance, 'now').mockImplementation(() => now() + 37000);
        vi.setSystemTime(Date.now() + 37000);
    });

    it('sends fresh heartbeats and pings before inferring either player left', async () => {
        const { host, peers: [peer], wire } = session;
        await vi.advanceTimersByTimeAsync(1000);
        expect(wire.count(MessageTypes.NET_HEARTBEAT)).toBeGreaterThan(0);
        expect(wire.count(MessageTypes.NET_PING)).toBeGreaterThan(0);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(exits).toEqual([]);
        wire.drain();
        await step(vi, wire, 6000);
        expect(exits).toEqual([]);
        for (const game of [host, peer]) {
            expect(rosterOf(game)).toEqual(['H0', 'P1']);
            expect(game.gamePhase).toBe('playing');
            expect(game.network.hostSteamId).toBe('H0');
            expect(game.loopRunning).toBe(true);
        }
    });

    it('still expires a lost connection on both sides within three seconds of resuming', async () => {
        const { host, wire } = session;
        wire.blackhole('P1');
        await step(vi, wire, 1000);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(exits).toEqual([]);
        await step(vi, wire, 2000);
        expect(rosterOf(host)).toEqual(['H0']);
        expect(exits).toContainEqual(expect.objectContaining({ reason: 'host_left', hostGone: 'timeout' }));
    });

    it('never postpones an explicit departure while the countdown recovers', async () => {
        const { host, peers: [peer], wire } = session;
        await step(vi, wire, 1000);
        peer.network.leaveLobby();
        wire.drain();
        expect(rosterOf(host)).toEqual(['H0']);
    });
});

describe('departures in the waiting room', () => {
    it('a peer who leaves is gone from every roster at once', async () => {
        session = await buildSession(vi);
        const { wire, host, peers: [p1, p2] } = session;
        expect(rosterOf(host)).toEqual(['H0', 'P1', 'P2']);

        // What the Leave button does: the transport says goodbye, then the state goes.
        p2.network.leaveLobby();
        p2.cleanup();
        wire.cut('P2');
        wire.drain();

        expect(wire.count(MessageTypes.LOBBY_PLAYER_LEFT)).toBe(1);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(rosterOf(p1)).toEqual(['H0', 'P1']);
    });

    it('a peer who crashes is gone once it has been silent for the waiting-room limit', async () => {
        session = await buildSession(vi);
        const { wire, host, peers: [p1] } = session;
        wire.cut('P2');

        // Outside a round a busy peer (loading the match) must not lose its place.
        await step(vi, wire, DEPARTED_IDLE_AFTER_MS - 1000, 500);
        expect(host.players.has('P2')).toBe(true);
        await step(vi, wire, 2000, 500);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(rosterOf(p1)).toEqual(['H0', 'P1']);
    });

    it('a quiet peer is not taken for gone: it pings the host every second', async () => {
        session = await buildSession(vi);
        const { wire, host } = session;
        await step(vi, wire, 30_000, 1000);
        expect(rosterOf(host)).toEqual(['H0', 'P1', 'P2']);
        expect(wire.count(MessageTypes.NET_PING, (m) => m.from === 'P1')).toBeGreaterThanOrEqual(25);
        expect(wire.count(MessageTypes.NET_PONG, (m) => m.to === 'P1')).toBeGreaterThanOrEqual(25);
    });
});

describe('departures mid-match', () => {
    it('keeps quiet players and viewers through missed pings without extending crash timeouts', async () => {
        session = await buildSession(vi, { watcherIds: ['W1'] });
        const { host, wire, peers: [peer, , watcher] } = session;
        await startSessionMatch(vi, session);
        const reliable = vi.spyOn(watcher.network, 'sendP2PMessage');
        const sentReliablePings = () => reliable.mock.calls.filter(([, type]) => type === MessageTypes.NET_PING);
        await step(vi, wire, 6000, 100);
        expect(sentReliablePings()).toHaveLength(0);

        // Drop every outbound unreliable ping. Normal snapshots still arrive.
        const losses = [peer, watcher].map(({ network }) => {
            const send = network.sendUnreliable.bind(network);
            return vi.spyOn(network, 'sendUnreliable').mockImplementation((id, type, ...args) => (
                type === MessageTypes.NET_PING ? true : send(id, type, ...args)
            ));
        });
        const replies = () => wire.count(MessageTypes.NET_PONG, (m) => m.to === 'W1');
        const before = replies();
        await step(vi, wire, 12000, 100);
        expect(host.spectators.has('W1')).toBe(true);
        expect(host.players.get('P1').isAlive).toBe(true);
        expect(sentReliablePings().length).toBeGreaterThanOrEqual(3);
        expect(sentReliablePings().length).toBeLessThanOrEqual(6);
        expect(replies()).toBe(before); // reliable probes never become latency samples
        losses.forEach((loss) => loss.mockRestore());
        await step(vi, wire, 3000, 100);
        const recovered = sentReliablePings().length;
        await step(vi, wire, 5000, 100);
        expect(sentReliablePings()).toHaveLength(recovered);
        expect(replies()).toBeGreaterThan(before);
        host.forceEndMatch();
        wire.drain();
        expect(watcher.lastMatchResults).toEqual(host.lastMatchResults);
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 7000, 100);
        expect(watcher.roundGeneration).toBe(host.roundGeneration);
        expect(watcher.gamePhase).toBe('playing');
    });

    it('a crashed player is knocked out, held, then dropped; never revived or targeted', async () => {
        session = await buildSession(vi);
        const { wire, host, peers: [p1] } = session;
        await startSessionMatch(vi, session);
        expect(host.gamePhase).toBe('playing');
        const deaths = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, (d) => deaths.push(d)));

        wire.cut('P2');
        await step(vi, wire, DEPARTED_AFTER_MS + 1500, 500);

        const ghost = host.players.get('P2');
        expect(ghost).toMatchObject({ isDisconnected: true, isAlive: false });
        expect(deaths.map((d) => [d.steamId, d.departed])).toEqual([['P2', true]]);
        expect(p1.players.get('P2')?.isDisconnected).toBe(true);
        // Attacks go only to the players still in the match.
        const targets = presentPlayers(host).filter((p) => p.steamId !== 'P1' && p.isAlive).map((p) => p.steamId);
        expect(targets).toEqual(['H0']);
        expect(host.gamePhase).toBe('playing'); // two players are still in

        // The next round does not bring the departed player back.
        host.players.get('P1').isAlive = false;
        host.fragTracker.checkMatchEnd();
        host.restartMatch();
        wire.drain();
        expect(host.players.get('P2').isAlive).toBe(false);

        await step(vi, wire, DEPARTED_SEAT_HOLD_MS, 500);
        expect(rosterOf(host)).toEqual(['H0', 'P1']);
        expect(rosterOf(p1)).toEqual(['H0', 'P1']);
    });

    it('in a duel, the player who leaves loses the match', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { wire, host, peers: [p1] } = session;
        await startSessionMatch(vi, session);
        const ends = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, (d) => ends.push(d)));

        p1.network.leaveLobby();
        p1.cleanup();
        wire.cut('P1');
        wire.drain();

        expect(host.gamePhase).toBe('finished');
        expect(host.winner?.steamId).toBe('H0');
        expect(ends).toHaveLength(1);
        expect(ends[0].isGameOver).toBe(true);
        // No next round is coming.
        expect(host._roundRestartTimer ?? null).toBeNull();
    });

    it('a duel whose other player leaves during the round-over beat ends there', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { wire, host, peers: [p1] } = session;
        host.matchConfig.gameType = 'survivor'; // rounds: a free-for-all has no round-over beat
        await startSessionMatch(vi, session);
        host.matchConfig.endConditionValue = 99;
        const overs = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.GAME_OVER, (d) => overs.push(d)));

        host.players.get('P1').isAlive = false;
        host.fragTracker.checkMatchEnd(); // the round goes to the host; the beat begins
        wire.drain();
        expect(host.gamePhase).toBe('finished');
        expect(host._roundRestartTimer).not.toBeNull();

        p1.network.leaveLobby();
        p1.cleanup();
        wire.cut('P1');
        wire.drain();
        expect(overs).toHaveLength(1);
        expect(host._roundRestartTimer ?? null).toBeNull();
        await step(vi, wire, 5000, 500);
        expect(host.gamePhase).toBe('finished'); // no round for one player
    });

    it('a player whose packets come back after a blip has their seat back for the next round', async () => {
        session = await buildSession(vi);
        const { wire, host, peers: [, p2] } = session;
        await startSessionMatch(vi, session);
        // Host loss is its own story: keep P2 from electing itself while it hears nothing.
        p2.hostMigration.stopMonitoring();

        wire.blackhole('P2');
        await step(vi, wire, DEPARTED_AFTER_MS + 1500, 500);
        expect(host.players.get('P2')).toMatchObject({ isDisconnected: true, isAlive: false });

        wire.restore('P2');
        expect(host.network.connectedPeers.has('P2')).toBe(true);
        await step(vi, wire, 3000, 500);
        expect(host.players.get('P2')).toMatchObject({ isDisconnected: false, awaitingSpawn: true });
        await step(vi, wire, DEPARTED_SEAT_HOLD_MS, 500);
        expect(rosterOf(host)).toEqual(['H0', 'P1', 'P2']); // the hold never ran out
    });

    it.each(['leave', 'crash', 'kick'])('retires a watcher and refreshes all counts on %s', async (loss) => {
        session = await buildSession(vi, { watcherIds: ['W3', 'W4'] });
        await startSessionMatch(vi, session);
        const { host, wire, peers: [first, second, watcher, remaining] } = session;
        const counts = () => [host, first, second, remaining].map((game) => game.getSpectatorCount());
        expect(counts()).toEqual([2, 2, 2, 2]);
        host.getLocalPlayer().gameState.isProcessingPhysics = true;
        host.queueResync('W3');
        expect(host.pendingResyncs).toContain('W3');
        if (loss === 'leave') watcher.network.leaveLobby();
        if (loss === 'kick') host.kickPlayer('W3');
        wire.drain();
        watcher.cleanup();
        wire.cut('W3');
        if (loss === 'crash') await step(vi, wire, DEPARTED_AFTER_MS + 1500);
        expect(counts()).toEqual([1, 1, 1, 1]);
        expect(host.pendingResyncs).not.toContain('W3');
        expect(host.network.hasNegotiatedProtocol('W3')).toBe(false);
        expect(host.network.connectedPeers.has('W3')).toBe(false);
        expect(host.network.outgoingSnapshotState.has('W3')).toBe(false);
        expect(host.network.connectedPeers.has('W4')).toBe(true);
        expect(host._joinNonceByPeer.has('W3')).toBe(false);
        expect(host.network.hasNegotiatedProtocol('W4')).toBe(true);
        expect(host.players.size).toBe(3);
    });

    it('a watcher who crashes is dropped too', async () => {
        session = await buildSession(vi, { watcherIds: ['W9'] });
        const { wire, host } = session;
        expect(host.spectators.has('W9')).toBe(true);
        await step(vi, wire, 10_000, 1000);
        expect(host.spectators.has('W9')).toBe(true); // watching quietly is not leaving
        wire.cut('W9');
        await step(vi, wire, DEPARTED_IDLE_AFTER_MS + 1500, 500);
        expect(host.spectators.has('W9')).toBe(false);
    });
});

describe('seat holds during host succession', () => {
    async function loseSeatThenHost(departure, hostLoss) {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        await startSessionMatch(vi, session);
        const { host, peers: [first, second, third], wire } = session;
        const knockouts = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.PLAYER_TOPPED_OUT, (event) => {
            if (event.steamId === 'P3') knockouts.push(Date.now());
        }));
        if (departure === 'leave') third.network.leaveLobby();
        wire.cut('P3');
        third.cleanup();
        wire.drain();
        if (departure === 'timeout') await step(vi, wire, DEPARTED_AFTER_MS + 1200);
        expect(first.players.get('P3')?.isDisconnected).toBe(true);
        expect(knockouts).toHaveLength(1);

        // Repeating a disconnected roster must not extend the seat's life.
        await step(vi, wire, 1500);
        host.broadcastPlayerList();
        if (hostLoss === 'leave') host.network.leaveLobby();
        wire.drain();
        wire.cut('H0');
        host.cleanup();
        if (hostLoss === 'crash') await step(vi, wire, 6200);
        expect(first.isHost).toBe(true);
        expect(second.network.hostSteamId).toBe('P1');
        expect(first.players.get('P3')).toMatchObject({ isDisconnected: true, isAlive: false });
        return {
            first, second, wire, knockouts,
        };
    }

    it.each([
        ['leave', 'leave'], ['timeout', 'leave'], ['leave', 'crash'], ['timeout', 'crash'],
    ])('releases the original seat after a %s and host %s', async (departure, hostLoss) => {
        const {
            first, second, wire, knockouts,
        } = await loseSeatThenHost(departure, hostLoss);
        await step(vi, wire, knockouts[0] + DEPARTED_SEAT_HOLD_MS - Date.now() - 500);
        expect(first.players.get('P3')?.isDisconnected).toBe(true);
        await step(vi, wire, 1000);
        expect(first.players.has('P3')).toBe(false);
        expect(second.players.has('P3')).toBe(false);
        expect(knockouts).toHaveLength(1);
    });

    it('keeps a player who rejoins the successor during the hold', async () => {
        const { first, second, wire } = await loseSeatThenHost('timeout', 'leave');
        const returned = joinSession(vi, { ...session, host: first }, 'P3');
        expect(returned.handshakeComplete).toBe(true);
        expect(first.players.get('P3')).toMatchObject({ isDisconnected: false, awaitingSpawn: true });
        await step(vi, wire, DEPARTED_SEAT_HOLD_MS + 2000);
        expect(first.players.get('P3')?.isDisconnected).toBe(false);
        expect(second.players.get('P3')?.isDisconnected).toBe(false);
    });

    it('keeps one deadline across two changes of host', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4'] });
        await startSessionMatch(vi, session);
        const { host, peers: [first, second, third, fourth], wire } = session;
        const leave = (game) => {
            game.network.leaveLobby();
            wire.drain();
            game.cleanup();
            wire.cut(game.localPlayerId);
        };
        leave(fourth);
        await step(vi, wire, 2000);
        leave(host);
        expect(first.isHost).toBe(true);
        await step(vi, wire, 2000);
        leave(first);
        expect(second.isHost).toBe(true);
        await step(vi, wire, DEPARTED_SEAT_HOLD_MS - 4500);
        expect(second.players.get('P4')?.isDisconnected).toBe(true);
        await step(vi, wire, 1000);
        expect(rosterOf(second)).toEqual(['H0', 'P1', 'P2', 'P3']);
        expect(rosterOf(third)).toEqual(rosterOf(second));
    });

    it('cancels held seat timers on teardown', async () => {
        const { first } = await loseSeatThenHost('leave', 'leave');
        const held = ['H0', 'P3'].map((id) => first.players.get(id));
        held.forEach((player) => expect(player.disconnectTimeout).toBeTruthy());
        first.cleanup();
        held.forEach((player) => expect(player.disconnectTimeout).toBeNull());
    });
});

describe('the host\'s roster is the roster', () => {
    const entry = (steamId, extra = {}) => ({
        steamId, name: steamId, color: '#88aaff', isReady: false, isAlive: true, ...extra,
    });

    function peerState(localPlayerId) {
        const players = new Map();
        return {
            localPlayerId,
            isSpectator: false,
            players,
            addPlayer(steamId, name) {
                players.set(steamId, { steamId, name, isAlive: true });
                return true;
            },
        };
    }

    it('drops the players the host no longer lists and adopts its departed flags', () => {
        const game = peerState('P1');
        adoptHostRoster(game, [entry('H0'), entry('P1'), entry('P2'), entry('P3')]);
        adoptHostRoster(game, [entry('H0'), entry('P1'), entry('P2', { isDisconnected: true, isAlive: false })]);
        expect(Array.from(game.players.keys()).sort()).toEqual(['H0', 'P1', 'P2']);
        expect(game.players.get('P2')).toMatchObject({ isDisconnected: true, isAlive: false });
    });

    it('a peer the host stops listing has lost its seat and leaves', () => {
        const game = peerState('P1');
        const kicked = [];
        unsubscribes.push(onMultiplayerEvent(MULTIPLAYER_EVENTS.KICKED, (d) => kicked.push(d.reason)));
        // A roster sent before the host added us is not a lost seat.
        adoptHostRoster(game, [entry('H0')]);
        expect(kicked).toEqual([]);
        adoptHostRoster(game, [entry('H0'), entry('P1')]);
        adoptHostRoster(game, [entry('H0')]);
        expect(kicked).toEqual(['connection_lost']);
    });

    it('never marks ourselves departed', () => {
        const game = peerState('P1');
        adoptHostRoster(game, [entry('H0'), entry('P1', { isDisconnected: true })]);
        expect(game.players.get('P1').isDisconnected).toBe(false);
    });
});

describe('host pulse while a correction waits for a clear', () => {
    async function prepare(delay = 608, overlap = true) {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        Object.assign(host.matchConfig, { gameType: 'ffa', endCondition: 'never', startLevel: 1 });
        await startSessionMatch(vi, session);
        expect([host.gamePhase, peer.gamePhase, host.players.get('P1').isAlive]).toEqual(['playing', 'playing', true]);
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        // Drain just PREPARE. The immediate READY stays queued on this link.
        const preparePacket = JSON.parse(wire.pending.shift().serialized);
        expect(preparePacket.msgType).toBe(MessageTypes.GAME_STATE_RESYNC_PREPARE);
        peer.network.handleMockP2PMessage(preparePacket);
        expect(peer.resyncInputFrozen).toBe(true);
        await vi.advanceTimersByTimeAsync(delay);
        const seat = host.players.get('P1');
        seat.gameState.isProcessingPhysics = true;
        wire.drain();
        const barrier = host.hostResyncInputBarriers.get('P1');
        expect(barrier).toMatchObject({ status: 'requirement', acceptsBoard: true, inputFence: seat.lastInputSeq });
        expect(host.pendingResyncs).toContain('P1');
        expect(host.resyncTransfers.size).toBe(0);
        if (overlap) expect(routeFfaResync(host, 'P2', 'desync_detected')).toBe(true);
        const pulse = () => {
            const start = wire.pending.length;
            pulseFfaSession(host, Date.now());
            return wire.pending.splice(start).map((packet) => JSON.parse(packet.serialized))
                .filter((msg) => msg.msgType === MessageTypes.NET_HEARTBEAT)
                .map((msg) => [msg.to, msg.channel]);
        };
        return {
            host, peer, wire, seat, barrier, pulse,
        };
    }

    it('accepts a host keepalive through the packet decoder without unfreezing the waiting input', async () => {
        const { host, peer, wire } = await prepare();
        const { network } = peer;
        await vi.advanceTimersByTimeAsync(16);
        const { received } = network.packetStats;
        const start = wire.pending.length;
        pulseFfaSession(host, Date.now());
        const msg = wire.pending.slice(start).map((packet) => JSON.parse(packet.serialized))
            .find((note) => note.to === 'P1' && note.msgType === MessageTypes.NET_HEARTBEAT);
        expect(msg.channel).toBe(2);
        expect(network.peerSilenceMs('H0', sessionTimeMs())).toBeGreaterThan(0);
        network.handleP2PPacket({ steamId: 'H0', data: JSON.stringify(msg) }, msg.channel);
        expect(network.packetStats.received).toBe(received + 1);
        expect(network.peerSilenceMs('H0', sessionTimeMs())).toBe(0);
        expect(peer.resyncInputFrozen).toBe(true);
    });

    it('can lose one fast heartbeat and still recover on the ordered lane without electing a host', async () => {
        const {
            host, peer, wire, seat, pulse,
        } = await prepare();
        expect(pulse()).toEqual([['P1', 2], ['P2', 0]]);
        seat.gameState.isProcessingPhysics = false;
        await driveSessionRecovery(vi, wire, host, peer);
        const other = session.peers[1];
        await driveSessionRecovery(vi, wire, host, other);
        expect(other.resyncInputFrozen).toBe(false);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(host.resyncTransfers.size).toBe(0);
        expect(host.hostResyncInputBarriers.size).toBe(0);
        expect(peer.network.hostSteamId).toBe('H0');
        expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(seat.gameState.boardGrid);
        expect(pulse()).toEqual([['P1', 0], ['P2', 0]]);
    });

    it('can elect the waiting player after the host disappears during the clear', async () => {
        const {
            host, peer, wire, pulse,
        } = await prepare();
        const other = session.peers[1];
        expect(pulse()).toEqual([['P1', 2], ['P2', 0]]);
        wire.cut('H0');
        host.cleanup();
        await step(vi, wire, 3500);
        expect(peer.isHost).toBe(false);
        expect(other.network.hostSteamId).toBe('H0');
        await step(vi, wire, 3000);
        expect(peer.isHost).toBe(true);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.peerResyncInputBarrier).toBeNull();
        expect(other.network.hostSteamId).toBe('P1');
        expect(other.hostMigration.isElectionInProgress).toBe(false);
    });

    it.each([
        'prompt reply', 'old request', 'unconfirmed', 'old round', 'unsettled input', 'cleared',
        'gone', 'partition', 'no queued correction', 'isolated request', 'failed send',
    ])('keeps the normal reliable heartbeat on %s', async (reason) => {
        const {
            host, seat, barrier, pulse,
        } = await prepare(reason === 'prompt reply' ? 448 : 608, reason !== 'isolated request');
        if (reason === 'old request') await vi.advanceTimersByTimeAsync(392);
        if (reason === 'unconfirmed') barrier.status = 'prepare';
        if (reason === 'old round') barrier.roundGeneration--;
        if (reason === 'unsettled input') barrier.inputFence++;
        if (reason === 'cleared') seat.gameState.isProcessingPhysics = false;
        if (reason === 'gone') seat.isDisconnected = true;
        if (reason === 'partition') host._hostPartition = { round: host.roundGeneration - 1 };
        if (reason === 'no queued correction') host.pendingResyncs.length = 0;
        if (reason === 'failed send') vi.spyOn(host.network, 'sendUnreliable').mockReturnValueOnce(false);
        expect(pulse()).toEqual([['P1', 0], ['P2', 0]]);
    });
});
