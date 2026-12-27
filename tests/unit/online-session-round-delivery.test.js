import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { MessageTypes } from '../../src/core/network/message-types.js';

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

// Exercise complete loss of selected reliable notices, beyond normal Steam retry.
function withhold(type, to = 'P2') {
    const { wire } = session;
    const held = [];
    wire.pending = wire.pending.filter((packet) => {
        if (packet.targetId !== to || JSON.parse(packet.serialized).msgType !== type) return true;
        held.push(packet);
        return false;
    });
    expect(held).toHaveLength(1);
    return held;
}

describe('round notices across a temporary link loss', () => {
    it('repairs a lost result once, just for the player who missed it', async () => {
        session = await buildSession(vi);
        await startSessionMatch(vi, session);
        const { host, peers: [first, second], wire } = session;
        host.forceEndMatch();
        const delayed = withhold(MessageTypes.GAME_MATCH_END);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(2);
        wire.drain();
        const result = first.lastMatchResults;
        expect(result.isGameOver).toBe(true);
        expect(second.gamePhase).toBe('playing');
        await step(vi, wire, 3200);
        expect(second.lastMatchResults).toEqual(result);
        expect(second.gamePhase).toBe('finished');
        expect(second.loopRunning).toBe(false);
        const recovered = second.lastMatchResults;
        wire.pending.push(...delayed);
        wire.drain();
        await step(vi, wire, 12000);
        expect(second.lastMatchResults).toBe(recovered);
        expect(wire.count(MessageTypes.GAME_MATCH_END)).toBe(3);
        const sendsTo = (id) => wire.count(MessageTypes.GAME_MATCH_END, (packet) => packet.to === id);
        expect(sendsTo('P1')).toBe(1);
        expect(sendsTo('P2')).toBe(2);
    });

    it('repairs a missed promotion from round win to match win', async () => {
        session = await buildSession(vi, { peerIds: ['P1'], watcherIds: ['W2'] });
        const { host, peers: [first, watcher], wire } = session;
        host.matchConfig.gameType = 'survivor';
        host.matchConfig.endConditionValue = 99;
        await startSessionMatch(vi, session);
        host.fragTracker.recordDeath('P1');
        wire.drain();
        expect(watcher.lastMatchResults.isGameOver).toBe(false);
        wire.blackhole('W2');
        first.network.leaveLobby();
        wire.drain();
        expect(host._roundRestartTimer).toBeNull();
        wire.restore('W2');
        await step(vi, wire, 3000);
        expect(watcher.lastMatchResults.isGameOver).toBe(true);
        expect(watcher.lastMatchResults.winner).toBe('H0');
        expect(watcher.loopRunning).toBe(false);
    });
});
