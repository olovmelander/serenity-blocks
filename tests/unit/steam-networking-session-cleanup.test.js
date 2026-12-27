import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { INTAKE_BURST, INTAKE_PER_SECOND } from '../../src/core/network/peer-intake.js';

let network;
let invoke;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    vi.resetModules();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    invoke = vi.fn().mockResolvedValue(null);
    vi.stubGlobal('window', { electronAPI: { invoke } });
    const { SteamNetworking } = await import('../../src/core/steam/steam-networking.js');
    network = new SteamNetworking();
    network.mockMode = false;
    network.currentLobbyId = 'old-lobby';
    network._sendLeaveNotice = vi.fn();
});

afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Steam snapshot queue ownership', () => {
    it.each([-3600000, 3600000])('preserves the packet budget after a clock correction of %i ms', (jump) => {
        for (let i = 0; i < INTAKE_BURST; i++) expect(network._admitPacket('P1', 32)).toBe(true);
        expect(network._admitPacket('P1', 32)).toBe(false);
        vi.setSystemTime(Date.now() + jump);
        expect(network._admitPacket('P1', 32)).toBe(false);
        vi.advanceTimersByTime(1000 / INTAKE_PER_SECOND);
        expect(network._admitPacket('P1', 32)).toBe(true);
        expect(network._admitPacket('P1', 32)).toBe(false);
        expect(network._admitPacket('P2', 32)).toBe(true);
    });

    it.each([-3600000, 3600000])('sends the newest pending board on time after a clock jump of %i ms', (jump) => {
        network._sendMessage = vi.fn();
        const send = (tick) => network._queueSnapshot('P1', MessageTypes.GAME_STATE_FULL, { tick });
        send(100);
        expect(network._sendMessage).toHaveBeenCalledOnce();
        vi.setSystemTime(Date.now() + jump);
        send(101);
        send(102);
        vi.advanceTimersByTime(30);
        expect(network._sendMessage).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(5);
        expect(network._sendMessage.mock.calls.map((call) => call[2].tick)).toEqual([100, 102]);
        send(103);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(35);
        expect(network._sendMessage.mock.calls.map((call) => call[2].tick)).toEqual([100, 102, 103]);
    });

    it('never sends a retired delta into a new session with the same peer', () => {
        network._sendMessage = vi.fn();
        const type = MessageTypes.GAME_STATE_FULL;
        const version = network.getNegotiatedProtocolVersion();
        for (const id of ['PEER', 'WATCH']) {
            network.setNegotiatedProtocol(id, version);
            network._queueSnapshot(id, type, { tick: 1 });
            network._queueSnapshot(id, type, { tick: 2 });
        }
        expect(vi.getTimerCount()).toBe(2);
        network._sendMessage.mockClear();
        network.clearNegotiatedProtocol('PEER');
        network.setNegotiatedProtocol('PEER', version);
        vi.advanceTimersByTime(40);
        expect(network._sendMessage.mock.calls.map(([id]) => id)).toEqual(['WATCH']);
        expect(network.outgoingSnapshotState.has('PEER')).toBe(false);
        network._queueSnapshot('PEER', type, { tick: 3 });
        expect(network._sendMessage).toHaveBeenLastCalledWith('PEER', type, { tick: 3 }, expect.any(Object));
        expect(vi.getTimerCount()).toBe(0);
    });

    it('clears the baseline and recovery history only for the departing sender', () => {
        for (const id of ['PEER', 'WATCH']) {
            network.setIncomingSnapshotBaseline(id, { tick: 5 });
            network.undecodableDeltaRuns.set(id, 3);
            network.lastResyncRequestAt.set(id, 987);
        }
        network.clearNegotiatedProtocol('PEER');
        expect([...network.incomingSnapshotBaselines.keys()]).toEqual(['WATCH']);
        expect([...network.undecodableDeltaRuns]).toEqual([['WATCH', 3]]);
        expect([...network.lastResyncRequestAt]).toEqual([['WATCH', 987]]);
    });

    it.each(['resetSnapshotBaselines', 'leaveLobby', 'shutdown'])(
        '%s cancels the queued old delta and lets the next stream send immediately',
        (reset) => {
            network._sendMessage = vi.fn();
            network._queueSnapshot('PEER', MessageTypes.GAME_STATE_FULL, { tick: 1 });
            network._queueSnapshot('PEER', MessageTypes.GAME_STATE_FULL, { tick: 2 });
            expect(network._sendMessage).toHaveBeenCalledTimes(1);
            expect(vi.getTimerCount()).toBe(1);

            network[reset]();
            vi.advanceTimersByTime(100);
            expect(network._sendMessage).toHaveBeenCalledTimes(1);
            expect(network.outgoingSnapshotState.size).toBe(0);
            expect(vi.getTimerCount()).toBe(0);

            network._queueSnapshot('PEER', MessageTypes.GAME_STATE_FULL, { tick: 3 });
            expect(network._sendMessage).toHaveBeenCalledTimes(2);
            const type = MessageTypes.GAME_STATE_FULL;
            expect(network._sendMessage).toHaveBeenLastCalledWith('PEER', type, { tick: 3 }, expect.any(Object));
        },
    );
});

describe('Steam lobby best-effort IPC', () => {
    function rejectIpc() {
        const failure = new Error('Steam connection lost');
        invoke.mockImplementation(() => {
            const rejected = Promise.reject(failure);
            // Observe the rejection so a regression fails on the missing warning,
            // rather than creating unrelated global unhandled-rejection failures.
            rejected.catch(() => {});
            return rejected;
        });
        return failure;
    }

    it('handles a rejected lobby-status write without an unhandled promise', async () => {
        const failure = rejectIpc();
        network.setLobbyStatus('playing');
        await Promise.resolve();
        expect(invoke).toHaveBeenCalledWith('steam:setLobbyData', 'old-lobby', 'status', 'playing');
        expect(console.warn).toHaveBeenCalledWith('⚠️ Failed to set lobby status:', failure);
    });

    it('handles rejected peer closures and lobby leave while resetting local state', async () => {
        const failure = rejectIpc();
        network.isHost = true;
        network.connectedPeers.set('P1', {});
        network.connectedPeers.set('P2', {});
        network.leaveLobby();
        await Promise.resolve();
        // The role this player has is told to the main process as it changes
        // (steam:setP2PPeerPolicy); those calls are apart from the leave itself.
        const isRole = ([channel]) => channel === 'steam:setP2PPeerPolicy';
        expect(invoke.mock.calls.filter((call) => !isRole(call))).toEqual([
            ['steam:closeP2PSession', 'P1'],
            ['steam:closeP2PSession', 'P2'],
            ['steam:leaveLobby'],
        ]);
        expect(invoke.mock.calls.filter(isRole).at(-1)[1]).toEqual({
            isHost: false, hostSteamId: null, hostSuspected: false,
        });
        expect(network.currentLobbyId).toBeNull();
        expect(network.connectedPeers.size).toBe(0);
        expect(network.isHost).toBe(false);
        expect(console.warn).toHaveBeenCalledWith('⚠️ Failed to close P2P session:', failure);
        expect(console.warn).toHaveBeenCalledWith('⚠️ Failed to leave lobby:', failure);
    });
});
