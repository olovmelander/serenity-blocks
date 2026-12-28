// A process restart can finish before the original host notices a missing heartbeat.
// Drive both ends of the live input barrier through the first resumed placement.
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, joinSession, step,
} from './helpers/session-wire.js';
import { runFfaFixedTicks } from '../../src/core/multiplayer/ffa-fixed-tick-runner.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';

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

async function place(host, peer, distance = 0) {
    for (let i = 0; i < distance; i++) peer.sendInput('move', { direction: -1 });
    peer.sendInput('drop', { type: 'hard' });
    peer.flushInputBatch();
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(400);
    session.wire.drain();
    host.broadcastGameState();
    session.wire.drain();
}

async function begin() {
    session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
    const { host, peers: [, original], wire } = session;
    host.startMatch(1630);
    wire.drain();
    await step(vi, wire, 6000);
    await place(host, original, 2);
    expect(host.players.get('P2')).toMatchObject({ lastInputSeq: 3, gameState: { score: 50 } });
    return session;
}

function relaunch(host, peer) {
    peer.cleanup();
    session.wire.cut('P2');
    return joinSession(vi, { ...session, host }, 'P2');
}

it('continues from the last accepted input after relaunching into a held seat', async () => {
    const { host, wire, peers: [, original] } = await begin();
    original.cleanup();
    wire.cut('P2');
    await step(vi, wire, 6200);
    const seat = host.players.get('P2');
    expect(seat).toMatchObject({ isDisconnected: true, isAlive: false, lastInputSeq: 3 });

    const fresh = joinSession(vi, session, 'P2');
    await driveSessionRecovery(vi, wire, host, fresh);
    expect(fresh.waitsToRespawn()).toBe(true);
    fresh.pressToRespawn();
    wire.drain();
    await step(vi, wire, 900);
    expect(seat.isAlive).toBe(true);
    expect(fresh.inputSequence).toBe(3);
    await place(host, fresh);
    expect(seat.lastInputSeq).toBe(4);
    expect(seat.gameState.score).toBe(100);
    expect(fresh.getLocalPlayer().gameState.score).toBe(seat.gameState.score);
    expect(fresh.getLocalPlayer().gameState.boardGrid).toEqual(seat.gameState.boardGrid);
});

describe('active player relaunch before disconnect detection', () => {
    it.each(['original', 'host left', 'host crashed', 'outstanding download'])('recovers after %s', async (reason) => {
        const { host, wire, peers: [next, original] } = await begin();
        let authority = host;
        if (reason === 'host left' || reason === 'host crashed') {
            if (reason === 'host left') host.network.leaveLobby();
            wire.drain();
            wire.cut('H0');
            host.cleanup();
            await step(vi, wire, 6200);
            authority = next;
        }
        if (reason === 'outstanding download') {
            routeFfaResync(host, 'P2');
            wire.drain();
            original._processPendingResyncInputBarrier();
            wire.drain();
        }
        expect(authority.isHost).toBe(true);
        const fresh = relaunch(authority, original);
        await driveSessionRecovery(vi, session.wire, authority, fresh);
        expect(fresh.handshakeComplete).toBe(true);
        expect(fresh.roundGeneration).toBe(authority.roundGeneration);
        expect(fresh.sharedSeed).toBe(1630);
        expect(fresh.loopRunning).toBe(true);
        expect(fresh.resyncInputFrozen).toBe(false);
        expect(fresh.getLocalPlayer()).toMatchObject({ isAlive: true, gameState: { score: 50 } });
        expect(fresh.inputSequence).toBe(3);
        await place(authority, fresh);
        expect(authority.players.get('P2')).toMatchObject({ lastInputSeq: 4, gameState: { score: 100 } });
        expect(fresh.getLocalPlayer().gameState.score).toBe(100);
        expect(fresh.getLocalPlayer().gameState.boardGrid).toEqual(authority.players.get('P2').gameState.boardGrid);
    });

    it('serves rapid fresh attempts once the existing rejoin cooldown expires', async () => {
        const { host, peers: [, original] } = await begin();
        const first = relaunch(host, original);
        const fresh = relaunch(host, first);
        expect(fresh.roundGeneration).toBe(0);
        await step(vi, session.wire, 2100);
        await driveSessionRecovery(vi, session.wire, host, fresh);
        expect(fresh.roundGeneration).toBe(1);
        expect(fresh.inputSequence).toBe(3);
        await place(host, fresh);
        expect(host.players.get('P2').gameState.score).toBe(100);
        expect(fresh.getLocalPlayer().gameState.score).toBe(100);
    });
});

function fixedFrame(game) {
    runFfaFixedTicks(game, game.SIM_TICK_MS, performance.now(), Date.now());
}

function fixedDrop(host, peer, ordinal = 1) {
    // The canonical loop tick restarts at one in a new process, while host time advances.
    peer._activeFixedInputStamp = { simTick: host.simTick + 1, ordinal };
    peer.sendInput('drop', { type: 'hard' });
    peer._activeFixedInputStamp = null;
    peer.flushInputBatch();
    session.wire.drain();
}

it.each([false, true])('resumes fixed-step input with a buffered command = %s', async (buffered) => {
    session = await buildSession(vi);
    const { host, peers: [, original], wire } = session;
    host._transitionSimulationClock('fixed60-v1');
    host.startMatch(1630);
    wire.drain();
    await step(vi, wire, 6000);
    expect(original._fixedTickEnabled).toBe(true);
    clearInterval(host._sessionFrameTimer);
    host.syncUnifiedLoopPlayers();
    fixedDrop(host, original);
    for (let i = 0; i < 10; i++) fixedFrame(host);
    await step(vi, wire, 400);
    expect(host.players.get('P2').lastInputSeq).toBe(1);
    if (buffered) fixedDrop(host, original, 11);
    const fresh = relaunch(host, original);
    for (let i = 0; i < 10; i++) fixedFrame(host);
    expect(host.players.get('P2').lastInputSeq).toBe(buffered ? 2 : 1);
    await driveSessionRecovery(vi, session.wire, host, fresh);
    expect(fresh._fixedTickEnabled).toBe(true);
    expect(fresh.resyncInputFrozen).toBe(false);
    const player = host.players.get('P2');
    const ack = player.lastInputSeq;
    expect(fresh.inputSequence).toBe(ack);
    expect(fresh.getLocalPlayer().isAlive).toBe(true);
    const local = fresh.getLocalPlayer().gameState;
    expect(local.score).toBe(player.gameState.score);
    expect(local.piecesPlaced).toBe(player.gameState.piecesPlaced);
    // A capture can land in the previous drop's hit stop. SessionWire has
    // no automatic board loop, so tick the prediction to the same frame.
    fresh.unifiedLoop.clearPlayers();
    fresh.unifiedLoop.registerPlayer('P2', local, fresh.buildLocalPredictionCallbacks('P2'), null);
    const lag = player.gameState.simFrame - local.simFrame;
    for (let i = 0; i < lag; i++) fixedFrame(fresh);
    expect(local.simFrame).toBe(player.gameState.simFrame);
    host.syncUnifiedLoopPlayers();
    const before = player.gameState.piecesPlaced;
    fixedDrop(host, fresh);
    for (let i = 0; i < 10; i++) fixedFrame(host);
    expect(player.lastInputSeq).toBe(ack + 1);
    expect(player.gameState.piecesPlaced).toBe(before + 1);
    expect(player.gameState.score).toBe(fresh.getLocalPlayer().gameState.score);
});
