// A process restart can finish before the original host notices a missing heartbeat.
// Drive both ends of the live input barrier through the first resumed placement.
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, joinSession, step,
} from './helpers/session-wire.js';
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

async function recover(host, peer) {
    for (let i = 0; i < 20; i++) {
        for (const game of [peer, host]) {
            game._updateSyncpoint();
            game._processPendingResyncInputBarrier();
            game._processPendingInboundResyncApply();
            game._processPendingResyncs();
        }
        // eslint-disable-next-line no-await-in-loop -- Process each packet before the next syncpoint.
        await step(vi, session.wire, 100);
    }
}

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
        await recover(authority, fresh);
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
        await recover(host, fresh);
        expect(fresh.roundGeneration).toBe(1);
        expect(fresh.inputSequence).toBe(3);
        await place(host, fresh);
        expect(host.players.get('P2').gameState.score).toBe(100);
        expect(fresh.getLocalPlayer().gameState.score).toBe(100);
    });
});
