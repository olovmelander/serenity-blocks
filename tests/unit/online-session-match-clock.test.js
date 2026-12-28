import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { HOST_GONE_MS } from '../../src/core/network/host-migration.js';

let session;
let remaining;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    session = await buildSession(vi);
    const { host } = session;
    Object.assign(host.matchConfig, { endCondition: 'time', endConditionValue: 1 });
    await startSessionMatch(vi, session);
    remaining = host.matchStartTime + 60000 - Date.now();
    expect(remaining).toBeGreaterThan(50000);
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('the online match clock', () => {
    it.each([-3600000, 0, 3600000])('keeps sending fallback boards after a %i ms jump', async (jump) => {
        const { host, peers, wire } = session;
        host.startStateSyncLoop();
        host.broadcastGameState();
        wire.drain();
        const seq = host.snapshotSeq;
        vi.setSystemTime(Date.now() + jump);
        host.getLocalPlayer().gameState.score = 200;
        // The session harness does not run RAF. A recent frame suppresses
        // the first 500ms fallback, then both peers need a fresh board.
        await step(vi, wire, 500);
        expect(host.snapshotSeq).toBe(seq);
        await step(vi, wire, 500);
        expect(host.snapshotSeq).toBe(seq + 1);
        for (const peer of peers) expect(peer.players.get(host.localPlayerId).gameState.score).toBe(200);
    });

    it.each([-3600000, 0, 3600000])('bounds legacy prediction holds after a %i ms jump', async (jump) => {
        const { host, peers: [peer] } = session;
        peer._peerLocalSimEnabled = false;
        peer._localBoardHoldEnabled = true;
        peer._holdStatsEnabled = true;
        const local = peer.getLocalPlayer().gameState;
        const reconcile = () => peer._applySnapshotState(host.buildStateSnapshot(), {
            forceLocal: false, reconcileLocal: true,
        });
        reconcile();
        local.score = 500;
        host.players.get(peer.localPlayerId).gameState.score = 600;
        peer.createPhysicsCallbacks(peer.localPlayerId).onPieceLock(local.currentPiece);
        vi.setSystemTime(Date.now() + jump);
        await vi.advanceTimersByTimeAsync(249);
        reconcile();
        expect(local.score).toBe(500);
        await vi.advanceTimersByTimeAsync(1);
        reconcile();
        expect(local.score).toBe(600);
    });

    it('ignores malformed repair dates without disrupting a valid board transfer', () => {
        const { host, peers: [peer] } = session;
        const sentAt = Date.now();
        const snapshot = host.buildStateSnapshot();
        const age = () => {
            const { header } = peer._buildResyncPayload();
            return header.sentAt - header.matchStartTime;
        };
        const before = age();
        for (const dates of [
            { sentAt: { toString: null }, matchStartTime: sentAt - 59000 },
            { sentAt: String(sentAt), matchStartTime: sentAt - 59000 },
            { sentAt, matchStartTime: sentAt + 1 },
            { sentAt, matchStartTime: Number.MIN_SAFE_INTEGER },
        ]) {
            expect(peer._applyResyncState({ ...snapshot, ...dates })).toBe(true);
            expect(age()).toBe(before);
        }
    });

    it('never rolls a running clock back for a delayed repair', async () => {
        const { host, peers: [peer], wire } = session;
        const sentAt = Date.now() - 3600000;
        const repair = {
            ...host.buildStateSnapshot(), sentAt, matchStartTime: sentAt - 1000,
        };
        await step(vi, wire, 5000, 250);
        const before = peer._buildResyncPayload().header;
        expect(before.sentAt - before.matchStartTime).toBeGreaterThan(5000);
        expect(peer._applyResyncState(repair)).toBe(true);
        const after = peer._buildResyncPayload().header;
        expect(after.sentAt - after.matchStartTime).toBe(before.sentAt - before.matchStartTime);
    });

    it('keeps elapsed time when a peer takes over and resets it at the next GO', async () => {
        const { host, peers: [first, second], wire } = session;
        const age = (game) => {
            const { sentAt, matchStartTime } = game._buildResyncPayload().header;
            return sentAt - matchStartTime;
        };
        const previous = age(first);
        wire.cut(host.localPlayerId);
        host.cleanup();
        vi.setSystemTime(Date.now() - 3600000);
        await step(vi, wire, HOST_GONE_MS + 6000, 250);
        expect(first.isHost).toBe(true);
        expect(age(first)).toBe(previous + HOST_GONE_MS + 6000);
        first.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        for (const player of [first, second]) {
            expect(player.gamePhase).toBe('playing');
            expect(age(player)).toBeGreaterThan(0);
            expect(age(player)).toBeLessThan(6000);
            expect(player.fragTracker.checkGoal(player.matchConfig)).toBeNull();
        }
    });

    it.each([-3600000, 0, 3600000])('ends at exactly one minute after a %i ms wall correction', async (jump) => {
        const { host, wire } = session;
        const { fragTracker, matchConfig } = host;
        const winner = host.players.get('P2');
        winner.gameState.score = 500;
        vi.setSystemTime(Date.now() + jump);
        const fullSeconds = Math.floor((remaining - 1) / 1000) * 1000;
        await step(vi, wire, fullSeconds, 500);
        await vi.advanceTimersByTimeAsync(remaining - fullSeconds - 1);
        wire.drain();
        expect(fragTracker.checkGoal(matchConfig)).toBeNull();
        expect(fragTracker.checkIfGameIsOver(winner)).toBe(false);
        await step(vi, wire, 1, 1);
        expect(fragTracker.checkGoal(matchConfig)).toBe(winner);
        expect(fragTracker.checkIfGameIsOver(winner)).toBe(true);
        fragTracker.checkMatchEnd();
        expect(host._resultConfirmation.result).toMatchObject({ winner: 'P2', duration: 60000 });
    });

    it.each([-3600000, 3600000])('preserves elapsed time in a repair after a %i ms change', (jump) => {
        const { host } = session;
        vi.setSystemTime(Date.now() + jump);
        const { header } = host._buildResyncPayload();
        expect(header.sentAt).toBe(Date.now());
        expect(header.sentAt - header.matchStartTime).toBe(60000 - remaining);
    });

    it.each([-3600000, 3600000])('reads a repair by age when the host clock differs by %i ms', async (skew) => {
        const { host, peers: [peer], wire } = session;
        const sentAt = Date.now() + skew;
        const repair = {
            ...host.buildStateSnapshot(), sentAt, matchStartTime: sentAt - 59000,
        };
        expect(peer._applyResyncState(repair)).toBe(true);
        await step(vi, wire, 999, 333);
        expect(peer.fragTracker.checkGoal(host.matchConfig)).toBeNull();
        await step(vi, wire, 1, 1);
        expect(peer.fragTracker.checkGoal(host.matchConfig)).toBeTruthy();
    });
});
