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

// The mock channel normally broadcasts a claim to everyone. Real Steam
// enumerates known targets. A missing watcher must be observable here.
function sendClaimsToKnownPeers(network) {
    const broadcast = network.broadcastToAll.bind(network);
    vi.spyOn(network, 'broadcastToAll').mockImplementation((type, data, options) => {
        if (network.isHost || type !== MessageTypes.GAME_HOST_MIGRATION_CLAIM) {
            broadcast(type, data, options);
            return;
        }
        network.connectedPeers.forEach((_, id) => network.sendP2PMessage(id, type, data, options));
    });
}

describe('watching through a change of host', () => {
    it.each(['leave', 'crash'])('keeps a watcher out of elections and streams to them after %s', async (loss) => {
        session = await buildSession(vi, { watcherIds: ['W3', 'W4'] });
        await startSessionMatch(vi, session);
        const { host, wire, peers: [next, other, watcher, gone] } = session;
        gone.network.leaveLobby();
        wire.drain();
        wire.cut('W4');
        gone.cleanup();
        expect(next.getSpectatorCount()).toBe(1);
        sendClaimsToKnownPeers(next.network);
        // A previous transport contact is not sufficient for admission.
        next.network.connectedPeers.set('W4', { steamId: 'W4' });
        if (loss === 'leave') host.network.leaveLobby();
        wire.drain();
        wire.cut('H0');
        host.cleanup();
        await step(vi, wire, 7000);
        expect(next.isHost).toBe(true);
        expect(next.spectators).toEqual(new Set(['W3']));
        expect(next.network.connectedPeers.has('W3')).toBe(true);
        expect(next.network.hasNegotiatedProtocol('W3')).toBe(true);
        expect(next.network.hasNegotiatedProtocol('W4')).toBe(false);
        expect(watcher.network.hostSteamId).toBe('P1');
        expect(next.players.has('W3')).toBe(false);
        expect(next.hostMigration.candidates()).not.toContain('W3');
        expect(wire.count(MessageTypes.GAME_HOST_MIGRATION_CLAIM, (packet) => packet.from === 'W3')).toBe(0);

        other.sendInput('drop', { type: 'hard' });
        other.flushInputBatch();
        wire.drain();
        await step(vi, wire, 500);
        next.broadcastGameState();
        wire.drain();
        await step(vi, wire, 15000);
        const board = next.players.get('P2').gameState;
        expect(board.score).toBeGreaterThan(0);
        expect(watcher.players.get('P2').gameState.score).toBe(board.score);
        expect(watcher.getSpectatorCount()).toBe(1);
        expect(watcher.isSpectator).toBe(true);
        expect(watcher.loopRunning).toBe(false);
        expect(watcher.players.has('W3')).toBe(false);
    });

    it('rejects malformed or overlapping watcher rosters for handoff', async () => {
        session = await buildSession(vi, { watcherIds: ['W3'] });
        const { host, wire, peers: [next] } = session;
        const players = [...host.players.keys()].map((steamId) => ({ steamId, name: steamId }));
        const oversized = Array.from({ length: 65 }, (_, index) => `W${index}`);
        for (const spectatorIds of [['P1'], ['P2'], ['W3', 'W3'], ['all'], [''], [42], oversized]) {
            host.broadcastPlayerList();
            wire.drain();
            expect(next.spectators).toEqual(new Set(['W3']));
            host.network.sendP2PMessage('P1', MessageTypes.LOBBY_PLAYER_JOINED, {
                players, spectatorCount: spectatorIds.length, spectatorIds,
            });
            wire.drain();
            expect(next.spectators.size).toBe(0);
            expect(next.players.size).toBe(3);
        }
    });
});
