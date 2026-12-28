import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { ROUND_OVER_BEAT_MS } from '../../src/core/multiplayer/ffa-round-policy.js';
import { performFfaRespawn } from '../../src/core/multiplayer/ffa/respawn.js';
import { buildFfaResyncPayload } from '../../src/core/multiplayer/ffa/resync-payload.js';
import { applyFfaResyncSidecar, validateFfaResyncSidecar } from '../../src/core/multiplayer/ffa/resync-sidecar.js';
import { getBinaryDecoder } from '../../src/core/network/binary-encoding.js';

let session;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0.517564);
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function result(game, id) {
    return game.fragTracker.buildFinalStats(60000).find((row) => row.steamId === id);
}

function capture(host) {
    const { sidecar, header, snapshot } = JSON.parse(JSON.stringify(buildFfaResyncPayload(host)));
    const binary = Uint8Array.from(Buffer.from(snapshot, 'base64')).buffer;
    return { sidecar, envelope: { header, packedSnapshot: getBinaryDecoder().decodeSnapshot(binary) } };
}

function attack(host) {
    host.sendGarbageAttack({
        totalLines: 3, depth: 3, comboStages: 1, holeMask: [[0], [9], [1]],
    });
}

describe('match totals outlive recent combat history', () => {
    it('can still transfer a whole match after the 513th knockout', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        host.matchConfig.endCondition = 'never';
        await startSessionMatch(vi, session);
        for (let i = 0; i < 513; i++) {
            host.fragTracker.recordDeath('P1', 'H0');
            vi.advanceTimersByTime(1100); // let the KO beat and real packet budget elapse
            wire.drain();
            performFfaRespawn(host, 'P1');
            wire.drain();
        }
        const { sidecar, envelope } = capture(host);
        const validated = validateFfaResyncSidecar(sidecar, envelope);
        expect(sidecar.match.histories.deathLog.length).toBeLessThanOrEqual(64);
        expect(result(host, 'P1').deaths).toBe(513);
        expect(result(peer, 'P1').deaths).toBe(513);
        applyFfaResyncSidecar(peer, validated);
        expect(result(peer, 'P1').deaths).toBe(513);
        expect(result(peer, 'H0').frags).toBe(513);
    });

    it('counts everyone hit by each attack beyond the last 50, including after a download', async () => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        for (let i = 0; i < 70; i++) {
            attack(host);
            host.players.forEach((p) => p.garbageQueue.clear());
        }
        wire.pending.push(...wire.pending.slice(0, 4));
        wire.drain();
        expect(host.attackRouter.attackHistory).toHaveLength(50);
        const expected = { attacksSent: 70, attackLinesSent: 280, apm: 70 };
        expect(result(host, 'H0')).toMatchObject(expected);
        expect(result(peer, 'H0')).toMatchObject(expected);
        const { sidecar, envelope } = capture(host);
        applyFfaResyncSidecar(peer, validateFfaResyncSidecar(sidecar, envelope));
        expect(result(peer, 'H0')).toMatchObject(expected);
        for (const field of ['attacksSent', 'attackLinesSent', 'deaths']) {
            const invalid = structuredClone(sidecar);
            invalid.players[0].wrapper[field] = -1;
            expect(() => validateFfaResyncSidecar(invalid, envelope)).toThrow(/non-negative safe integer/);
        }
    });

    it('keeps later reliable totals when the last chunk of an older snapshot arrives', async () => {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        host.matchConfig.endCondition = 'never';
        await startSessionMatch(vi, session);
        const { sidecar, envelope } = capture(host);
        const earlier = validateFfaResyncSidecar(sidecar, envelope);
        attack(host);
        host.fragTracker.recordDeath('P2', 'H0');
        wire.drain();
        const expected = { attacksSent: 1, attackLinesSent: 4 };
        expect(result(peer, 'H0')).toMatchObject(expected);
        expect(result(peer, 'P2').deaths).toBe(1);
        applyFfaResyncSidecar(peer, earlier);
        expect(result(peer, 'H0')).toMatchObject(expected);
        expect(result(peer, 'P2').deaths).toBe(1);
    });

    it.each(['host', 'epoch', 'round'])('trusts a replacement %s over earlier combat notices', async (change) => {
        session = await buildSession(vi);
        const { host, peers: [peer], wire } = session;
        host.matchConfig.endCondition = 'never';
        await startSessionMatch(vi, session);
        const { sidecar, envelope } = capture(host);
        attack(host);
        host.fragTracker.recordDeath('P2', 'H0');
        wire.drain();
        expect(result(peer, 'H0').attacksSent).toBe(1);
        expect(result(peer, 'P2').deaths).toBe(1);
        if (change === 'host') peer.network.hostSteamId = 'P2';
        if (change === 'epoch') {
            sidecar.capture.migrationEpoch += 1;
            envelope.header.migrationEpoch = sidecar.capture.migrationEpoch;
            envelope.packedSnapshot.migrationEpoch = sidecar.capture.migrationEpoch;
        }
        if (change === 'round') {
            sidecar.capture.roundGeneration += 1;
            const { roundGeneration } = sidecar.capture;
            sidecar.capture.joinSyncpoint.roundGeneration = roundGeneration;
            envelope.header.roundGeneration = roundGeneration;
            envelope.header.joinSyncpoint.roundGeneration = roundGeneration;
            envelope.packedSnapshot.roundGeneration = roundGeneration;
        }
        applyFfaResyncSidecar(peer, validateFfaResyncSidecar(sidecar, envelope));
        expect(result(peer, 'H0')).toMatchObject({ attacksSent: 0, attackLinesSent: 0 });
        expect(result(peer, 'P2').deaths).toBe(0);
    });

    it('counts Survivor rounds together and clears the stats on a new match', async () => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        Object.assign(host.matchConfig, { gameType: 'survivor', endCondition: 'frags', endConditionValue: 99 });
        await startSessionMatch(vi, session);
        // The count increments at spawn, including the first piece of each new round.
        host.players.get('H0').gameState.piecesPlaced = 12;
        attack(host);
        host.fragTracker.recordDeath('P1', 'H0');
        wire.drain();
        await step(vi, wire, ROUND_OVER_BEAT_MS + 6000);
        for (const game of [host, peer]) {
            expect(game.gamePhase).toBe('playing');
            expect(result(game, 'H0')).toMatchObject({
                attacksSent: 1, attackLinesSent: 2, bpm: 13, frags: 1,
            });
            expect(result(game, 'P1').deaths).toBe(1);
        }
        host.restartFullGame();
        wire.drain();
        await step(vi, wire, 6000);
        for (const game of [host, peer]) {
            // Every client now sees the first deal through the v9 placement count.
            expect(result(game, 'H0')).toMatchObject({
                attacksSent: 0, attackLinesSent: 0, bpm: 1, frags: 0,
            });
            expect(result(game, 'P1').bpm).toBe(1);
            expect(result(game, 'P1').deaths).toBe(0);
        }
    });
});
