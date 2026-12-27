/**
 * Match lifecycle end to end (helpers/session-wire.js): starting the next match from
 * the waiting room, the lobby listing across rounds, and watchers who arrive while a
 * match is on (audit 2026-10-13: NET-01, NET-05, NET-07).
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, joinSession, startSessionMatch, step,
} from './helpers/session-wire.js';
import { ROUND_OVER_BEAT_MS } from '../../src/core/multiplayer/ffa-round-policy.js';
import { MULTIPLAYER_EVENTS, onMultiplayerEvent } from '../../src/events/multiplayer-events.js';
import { rebuildBoardGridFromPieces, markBoardDirty } from '../../src/core/board.js';
import { SHAPES } from '../../src/core/constants.js';
import { MessageTypes } from '../../src/core/network/message-types.js';

let session = null;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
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

/** End the round: everyone but the winner is out, and the match goes on. */
function endRound(host, winnerId) {
    host.matchConfig.endConditionValue = 99;
    host.players.forEach((player, id) => { if (id !== winnerId) player.isAlive = false; });
    host.fragTracker.checkMatchEnd();
}

/** End the match: a one-line race the host has already won. */
function winLinesRace(host) {
    host.matchConfig.endCondition = 'lines';
    host.matchConfig.endConditionValue = 1;
    host.players.get(host.localPlayerId).gameState.lines = 1;
    host.fragTracker.checkMatchEnd();
}

/** OnlineMultiplayerMode._returnToLobbyLocal, on one client. */
function returnToLobby(state) {
    state.gamePhase = 'waiting';
    state.winner = null;
    state.resetReadyStates();
}

/** Count the match starts a client prepares its match view for. */
function countPrepared(state) {
    const prepared = { count: 0 };
    const off = onMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_PREPARING, (data) => {
        if (data?.gameState === state) prepared.count += 1;
    });
    return { prepared, off };
}

describe('the next match from the waiting room', () => {
    it.each(['lobby', 'rematch'])('starts a clean match after a frag victory via %s', async (route) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire, peers: [peer] } = session;
        host.matchConfig.endCondition = 'frags';
        host.matchConfig.endConditionValue = 1;
        await startSessionMatch(vi, session);
        const firstGeneration = host.roundGeneration;

        peer.sendInput('move', { direction: -1 });
        peer.flushInputBatch();
        wire.drain();
        host.sendGarbageAttack({
            totalLines: 3, depth: 3, comboStages: 1, holeMask: [[0], [9], [1]],
        });
        host.fragTracker.recordDeath('P1', 'H0');
        wire.drain();
        expect(host.gamePhase).toBe('finished');
        expect(host.players.get('H0').frags).toBe(1);
        expect(peer.lastMatchResults?.isGameOver).toBe(true);
        expect(host.fragTracker.deathLog.length).toBe(1);
        expect(host.getAttackStats().length).toBeGreaterThan(0);

        if (route === 'lobby') {
            returnToLobby(host);
            returnToLobby(peer);
            wire.drain();
            await startSessionMatch(vi, session);
        } else {
            host.restartFullGame();
            wire.drain();
            await step(vi, wire, 6000);
        }
        host.updateAllPlayers();
        wire.drain();
        for (const game of [host, peer]) {
            expect(game.gamePhase).toBe('playing');
            expect(game.roundGeneration).toBe(firstGeneration + 1);
            expect(game.winner).toBeNull();
            expect(game.lastMatchResults).toBeNull();
            expect(game.players.get('H0').frags).toBe(0);
            expect(game.players.get('P1').lastAttackerId).toBeNull();
            expect(game.players.get('P1').lastInputSeq).toBe(0);
            expect(game.players.get('P1').isAlive).toBe(true);
            expect(game.fragTracker.deathLog).toHaveLength(0);
            expect(game.getAttackStats()).toHaveLength(0);
        }
        peer.sendInput('move', { direction: -1 });
        peer.flushInputBatch();
        wire.drain();
        expect(host.players.get('P1').lastInputSeq).toBe(1);
    });

    it('starts on every peer after a match decided in its first round', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire, peers: [peer] } = session;
        await startSessionMatch(vi, session);
        winLinesRace(host); // no round restart, so nothing else advanced the generation
        wire.drain();
        expect(peer.lastMatchResults?.isGameOver).toBe(true);

        returnToLobby(host);
        returnToLobby(peer);
        wire.drain();
        const starts = vi.spyOn(peer, 'startMatch');
        const { prepared, off } = countPrepared(peer);
        host.startMatch();
        wire.drain();
        await step(vi, wire, 6000);
        off();

        expect(starts).toHaveBeenCalledOnce();
        expect(prepared.count).toBe(1);
        expect(peer.sharedSeed).toBe(host.sharedSeed);
        expect(peer.roundGeneration).toBe(host.roundGeneration);
        expect(peer.gamePhase).toBe('playing');
    });
});

describe('work in flight during a restart', () => {
    it('leaves a new match untouched when a perfect clear was still flashing', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire } = session;
        await startSessionMatch(vi, session);
        const gs = host.getLocalPlayer().gameState;
        gs.lockedPieces = [{
            shapeKey: 'T', type: 'T', shape: [[1, 1, 1, 1, 1, 1]], x: 0, y: 23, pieceId: 900, color: '#ff0000',
        }];
        rebuildBoardGridFromPieces(gs.lockedPieces, gs.boardGrid);
        markBoardDirty(gs);
        Object.assign(gs.currentPiece, {
            type: 'I', shapeKey: 'I', shape: SHAPES.I.map((row) => row.slice()), x: 6, y: 3,
        });
        host.sendInput('drop', { type: 'hard' });
        expect(gs.isProcessingPhysics).toBe(true);
        expect(gs.lines).toBe(1);

        host.restartFullGame();
        wire.drain();
        const openingPiece = gs.currentPiece;
        await step(vi, wire, 800);
        expect(gs.score).toBe(0);
        expect(gs.comboState.depth).toBe(0);
        expect(gs.currentPiece).toBe(openingPiece);
        expect(host.players.get('P1').garbageQueue.getTotalLines()).toBe(0);
    });

    it('drops buffered hard drops with the previous round', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire } = session;
        host.matchConfig.gameType = 'survivor';
        await startSessionMatch(vi, session);
        const gs = host.getLocalPlayer().gameState;
        gs.isProcessingPhysics = true;
        host.sendInput('drop', { type: 'hard' });
        expect(gs._deferredHardDrop).toBe(true);
        host.restartMatch();
        wire.drain();
        await step(vi, wire, 1000);
        host.sendInput('drop', { type: 'hard' });
        await step(vi, wire, 500);
        expect(gs.lockedPieces).toHaveLength(1);
    });
});

describe('results under delayed delivery', () => {
    it.each(['ffa', 'survivor'])('keeps %s results through late and duplicate packets', async (gameType) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire, peers: [peer] } = session;
        Object.assign(host.matchConfig, {
            gameType, endCondition: 'frags', endConditionValue: gameType === 'ffa' ? 1 : 99,
        });
        await startSessionMatch(vi, session);
        host.broadcastGameState();
        const late = wire.pending.splice(0);
        const snapshot = host.buildStateSnapshot();
        host.fragTracker.recordDeath('P1', 'H0');
        const result = wire.pending.find(
            (packet) => JSON.parse(packet.serialized).msgType === MessageTypes.GAME_MATCH_END,
        );
        expect(result).toBeDefined();
        const stopped = vi.spyOn(peer, 'stopGameLoop');
        wire.drain();
        expect(peer.gamePhase).toBe('finished');
        wire.pending.push(...late);
        wire.drain();
        expect(peer.gamePhase).toBe('finished');
        expect(peer.loopRunning).toBe(false);
        expect(peer.players.get('P1').isAlive).toBe(false);
        expect(peer.players.get('H0').frags).toBe(1);
        expect(peer._applyResyncState(snapshot)).toBe(false);
        wire.pending.push(result);
        wire.drain();
        expect(stopped).toHaveBeenCalledTimes(1);

        if (gameType === 'ffa') {
            returnToLobby(host);
            returnToLobby(peer);
            wire.pending.push(...late, result);
            wire.drain();
            expect(peer.gamePhase).toBe('waiting');
            await startSessionMatch(vi, session);
        } else {
            await step(vi, wire, ROUND_OVER_BEAT_MS + 6000);
        }
        expect(peer.gamePhase).toBe('playing');
        wire.pending.push(result);
        wire.drain();
        expect(peer.gamePhase).toBe('playing');
        expect(peer.loopRunning).toBe(true);
        expect(peer.lastMatchResults).toBeNull();
    });

    it.each([false, true])('decides once after all top-outs in the same update (both out %s)', async (both) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire, peers: [peer] } = session;
        Object.assign(host.matchConfig, { gameType: 'survivor', endConditionValue: 99 });
        await startSessionMatch(vi, session);
        host.players.get('P1').gameState.isGameOver = true;
        host.players.get('H0').gameState.isGameOver = both;
        host.updateAllPlayers();
        host.updateAllPlayers();
        wire.drain();
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(1);
        expect(peer.lastMatchResults.winner).toBe(both ? null : 'H0');
        expect(peer.lastMatchResults.finalStats.filter((stat) => !stat.isAlive)).toHaveLength(both ? 2 : 1);
    });
});

describe('rematch authority', () => {
    it('keeps the results until the host chooses a rematch even when half the room voted', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire, peers: [peer] } = session;
        await startSessionMatch(vi, session);
        winLinesRace(host);
        wire.drain();

        const generation = host.roundGeneration;
        peer.sendRematchVote();
        wire.drain();
        expect(wire.count(MessageTypes.GAME_REMATCH_VOTE)).toBe(1);
        await step(vi, wire, 1500);
        expect(host.roundGeneration).toBe(generation);
        expect(host.gamePhase).toBe('finished');
        expect(host.rematchVotes).toEqual(new Set(['P1']));

        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        expect(host.rematchVotes.size).toBe(0);
        expect(peer.roundGeneration).toBeGreaterThan(generation);
        expect(peer.roundGeneration).toBe(host.roundGeneration);
        expect(peer.gamePhase).toBe('playing');
    });
});

describe('the lobby listing', () => {
    it('reuses a vacant colour without changing the existing players on any client', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
        const { host, peers: [, staying], wire } = session;
        const previous = host.players.get('P1').color;
        const kept = host.players.get('P2').color;
        wire.cut('P1');
        host.removePlayer('P1');
        wire.drain();
        const joining = joinSession(vi, session, 'P3');
        for (const game of [host, staying, joining]) {
            expect(game.players.size).toBe(3);
            expect(game.players.get('P2').color).toBe(kept);
            expect(game.players.get('P3').color).toBe(previous);
            expect(new Set(Array.from(game.players.values(), (p) => p.color)).size).toBe(3);
        }
    });

    it('stays "playing" through the countdown, every round and the beats, then shows the match over', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
        const { host, wire } = session;
        const status = () => host.network.setLobbyStatus.mock.calls.at(-1)?.[0];
        host.matchConfig.gameType = 'survivor'; // rounds and the beats between them

        host.startMatch();
        wire.drain();
        expect(status()).toBe('playing'); // the start countdown
        await step(vi, wire, 6000);
        expect(host.gamePhase).toBe('playing');
        expect(status()).toBe('playing');

        endRound(host, 'H0');
        wire.drain();
        expect(status()).toBe('playing'); // the beat between rounds
        await step(vi, wire, ROUND_OVER_BEAT_MS + 6000);
        expect(host.gamePhase).toBe('playing');
        expect(host.roundGeneration).toBeGreaterThan(1);
        expect(status()).toBe('playing'); // round 2

        winLinesRace(host);
        wire.drain();
        expect(status()).toBe('finished');
        returnToLobby(host);
        expect(status()).toBe('open');
    });
});

describe('watchers who arrive while a match is on', () => {
    // The wire answers the watcher's handshake inside joinSession, so record the match
    // views prepared from before the join rather than spying on the new client.
    function watchPrepared() {
        const states = [];
        const off = onMultiplayerEvent(MULTIPLAYER_EVENTS.MATCH_PREPARING, (data) => states.push(data?.gameState));
        return { count: (state) => states.filter((prepared) => prepared === state).length, off };
    }

    it('during the start countdown: get the match start and open the watch view', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire } = session;
        host.startMatch();
        wire.drain();
        await step(vi, wire, 1000);

        const prepared = watchPrepared();
        const watcher = joinSession(vi, session, 'W1', { asSpectator: true });
        await step(vi, wire, 6000);
        prepared.off();

        expect(host.gamePhase).toBe('playing');
        expect(prepared.count(watcher)).toBe(1);
        expect(watcher.sharedSeed).toBe(host.sharedSeed);
        expect(watcher._lastLobbyStartGeneration).toBe(host.roundGeneration);
    });

    it('during the beat between rounds: get the match start and open the watch view', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, wire } = session;
        host.startMatch();
        wire.drain();
        await step(vi, wire, 6000);
        endRound(host, 'H0');
        wire.drain();
        const beatGeneration = host.roundGeneration;

        const prepared = watchPrepared();
        const watcher = joinSession(vi, session, 'W2', { asSpectator: true });
        await step(vi, wire, ROUND_OVER_BEAT_MS + 6000);
        prepared.off();

        expect(host.gamePhase).toBe('playing');
        expect(prepared.count(watcher)).toBe(1);
        expect(watcher._lastLobbyStartGeneration).toBe(beatGeneration);
        expect(watcher.roundGeneration).toBe(host.roundGeneration); // and it follows the next round
    });
});

describe('a watcher that spams resync requests', () => {
    it('gets a whole-world capture at most twice in ten seconds (audit NET-09)', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'], watcherIds: ['W1'] });
        const { host, wire } = session;
        const watcher = session.peers.find((peer) => peer.localPlayerId === 'W1');
        host.startMatch();
        wire.drain();
        await step(vi, wire, 6000);
        const captures = vi.spyOn(host, 'queueResync');

        for (let elapsed = 0; elapsed < 10000; elapsed += 50) {
            watcher.network.sendP2PMessage('H0', MessageTypes.GAME_STATE_RESYNC_ACK, { requestResync: true, reason: 'spam' });
            await vi.advanceTimersByTimeAsync(50);
            wire.drain();
        }

        // Before the back-off this was about 40 captures (80 chunks).
        const toWatcher = captures.mock.calls.filter(([steamId]) => steamId === 'W1');
        expect(toWatcher.length).toBeGreaterThan(0);
        expect(toWatcher.length).toBeLessThanOrEqual(2);
        expect(host.gamePhase).toBe('playing');
    });
});
