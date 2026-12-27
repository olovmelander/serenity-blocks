import {
    describe, expect, it, vi,
} from 'vitest';
import {
    completeFfaResyncInputBarrier,
    getFfaSatisfiedResyncInputRequirement,
    preflightFfaResyncInputBarrier,
    registerFfaResyncInputBarrierHandlers,
    drainFfaPeerResyncInputBarrier,
} from '../../src/core/multiplayer/ffa/resync-input-barrier-adapter.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
import {
    drainFfaPendingResyncs,
    queueFfaResync,
} from '../../src/core/multiplayer/ffa/join-syncpoint.js';
import { MessageTypes } from '../../src/core/network/message-types.js';

const HOST = 'HOST';
const PEER = 'PEER';

function captureRegistry() {
    const handlers = new Map();
    return {
        handlers,
        register(type, handler) { handlers.set(type, handler); },
    };
}

describe('FFA exact-resync input barrier integration', () => {
    it.each([false, true])('keeps peer and fence together when a prior request expires (in flight %s)', (busy) => {
        const barrier = (id, expiresAt) => ({
            steamId: id,
            requestId: `request-${id}`,
            status: 'requirement',
            inputFence: 4,
            inputFencePlayerId: id,
            roundGeneration: 3,
            deadlineAt: expiresAt,
            expiresAt,
        });
        const game = {
            isHost: true,
            gamePhase: 'playing',
            localPlayerId: HOST,
            roundGeneration: 3,
            pendingResyncs: ['P1', 'P2', 'spectator'],
            players: new Map([['P1', { lastInputSeq: 4 }], ['P2', { lastInputSeq: 5 }]]),
            hostResyncInputBarriers: new Map([['P1', barrier('P1', 1000)], ['P2', barrier('P2', 2000)]]),
            resyncTransfers: new Map(),
            _resyncInputBarrierNow: () => 1000,
            _getSatisfiedResyncInputRequirement: (id) => getFfaSatisfiedResyncInputRequirement(game, id),
        };
        if (busy) game.resyncTransfers.set('earlier', { resyncId: 'earlier', steamId: 'P1', timer: null });
        const send = vi.fn();
        drainFfaPendingResyncs(game, send);
        expect(send).toHaveBeenCalledExactlyOnceWith(
            'P2',
            expect.objectContaining({ safe: true }),
            expect.objectContaining({ inputFencePlayerId: 'P2', requestId: 'request-P2', inputAck: 5 }),
        );
        expect(game.pendingResyncs).toEqual(['spectator']);
        expect(game.hostResyncInputBarriers.has('P1')).toBe(false);
    });

    it('does not remove the next peer if dispatch retires its own request synchronously', () => {
        const game = { isHost: true, gamePhase: 'playing', pendingResyncs: ['P1', 'P2'] };
        const send = vi.fn((id) => {
            game.pendingResyncs = game.pendingResyncs.filter((entry) => entry !== id);
        });
        expect(drainFfaPendingResyncs(game, send)?.steamId).toBe('P1');
        expect(game.pendingResyncs).toEqual(['P2']);
    });

    it('never sends a second expired request as an unfenced download', () => {
        const game = {
            isHost: true,
            gamePhase: 'playing',
            pendingResyncs: ['P1', 'P2', 'P3'],
            hostResyncInputBarriers: new Map(['P1', 'P2', 'P3'].map((id) => [id, { expiresAt: 1000 }])),
            _resyncInputBarrierNow: () => 1000,
            _getSatisfiedResyncInputRequirement: (id) => getFfaSatisfiedResyncInputRequirement(game, id),
        };
        const send = vi.fn();
        expect(drainFfaPendingResyncs(game, send)).toBeNull();
        expect(send).not.toHaveBeenCalled();
        expect(game.pendingResyncs).toEqual([]);
    });

    it('fences, flushes, waits for authoritative catch-up, and releases only after apply', () => {
        const hostRegistry = captureRegistry();
        const peerRegistry = captureRegistry();
        const sendSnapshot = vi.fn();
        const host = {
            isHost: true,
            localPlayerId: HOST,
            gamePhase: 'playing',
            simTick: 90,
            roundGeneration: 4,
            pendingResyncs: [],
            hostResyncInputBarriers: new Map(),
            players: new Map([
                [HOST, { steamId: HOST, gameState: { isProcessingPhysics: false } }],
                [PEER, {
                    steamId: PEER,
                    isAlive: true,
                    lastInputSeq: 4,
                    gameState: { isProcessingPhysics: false },
                }],
            ]),
            _networkDispatch: { depth: 0 },
            _fixedTickApplicationDepth: 0,
            _recordNetEvent: vi.fn(),
        };
        const peer = {
            isHost: false,
            localPlayerId: PEER,
            gamePhase: 'playing',
            simTick: 89,
            roundGeneration: 4,
            inputSequence: 7,
            pendingInputs: [{ seq: 6 }, { seq: 7 }],
            inputHistory: [{ seq: 5 }, { seq: 6 }, { seq: 7 }],
            players: new Map([[
                PEER,
                { steamId: PEER, gameState: { isProcessingPhysics: false } },
            ]]),
            _networkDispatch: { depth: 0 },
            _fixedTickApplicationDepth: 0,
            _recordNetEvent: vi.fn(),
            _isFromHost: (msg) => msg.from === HOST,
        };

        peer.flushInputBatch = vi.fn(() => {
            expect(peer.resyncInputFrozen).toBe(true);
            expect(peer.pendingInputs.map(({ seq }) => seq)).toEqual([5, 6, 7]);
            peer.pendingInputs = [];
        });
        host.queueResync = (steamId) => queueFfaResync(host, steamId, sendSnapshot);
        host._getSatisfiedResyncInputRequirement = (steamId) => (
            getFfaSatisfiedResyncInputRequirement(host, steamId)
        );
        host.network = {
            sendP2PMessage: vi.fn((steamId, type, data) => {
                expect(steamId).toBe(PEER);
                peerRegistry.handlers.get(type)?.({ from: HOST, data });
            }),
        };
        peer.network = {
            hostSteamId: HOST,
            sendP2PMessage: vi.fn((steamId, type, data) => {
                expect(steamId).toBe(HOST);
                hostRegistry.handlers.get(type)?.({ from: PEER, data });
            }),
        };
        registerFfaResyncInputBarrierHandlers(host, hostRegistry);
        registerFfaResyncInputBarrierHandlers(peer, peerRegistry);

        expect(routeFfaResync(host, PEER, 'digest_mismatch')).toBe(true);
        expect(host.network.sendP2PMessage).toHaveBeenCalledWith(
            PEER,
            MessageTypes.GAME_STATE_RESYNC_PREPARE,
            expect.objectContaining({ inputFencePlayerId: PEER }),
        );
        expect(peer.flushInputBatch).toHaveBeenCalledOnce();
        expect(peer.resyncInputFrozen).toBe(true);
        expect(peer.pendingInputs).toEqual([]);
        expect(routeFfaResync(host, PEER, 'duplicate')).toBe(true);
        expect(host.network.sendP2PMessage).toHaveBeenCalledTimes(2);
        expect(peer.flushInputBatch).toHaveBeenCalledOnce();

        expect(drainFfaPeerResyncInputBarrier(peer)).not.toBeNull();
        expect(peer.network.sendP2PMessage).toHaveBeenCalledWith(
            HOST,
            MessageTypes.GAME_STATE_RESYNC_READY,
            expect.objectContaining({ inputFence: 7 }),
        );
        expect(host.pendingResyncs).toEqual([PEER]);
        expect(sendSnapshot).not.toHaveBeenCalled();

        host.players.get(PEER).lastInputSeq = 7;
        host.players.get(HOST).gameState.isProcessingPhysics = true;
        expect(drainFfaPendingResyncs(host, sendSnapshot)).toBeNull();
        host.players.get(HOST).gameState.isProcessingPhysics = false;
        expect(drainFfaPendingResyncs(host, sendSnapshot)).not.toBeNull();

        const completion = sendSnapshot.mock.calls[0][2];
        expect(completion).toMatchObject({
            roundGeneration: 4,
            inputFencePlayerId: PEER,
            inputFence: 7,
            inputAck: 7,
        });
        expect(routeFfaResync(host, PEER, 'during_transfer')).toBe(true);
        expect(host.network.sendP2PMessage).toHaveBeenCalledTimes(2);
        expect(host.pendingResyncs).toEqual([]);
        expect(preflightFfaResyncInputBarrier(peer, {
            inputBarrier: completion,
            resyncSidecar: { players: [{ steamId: PEER, wrapper: { lastInputSeq: 6 } }] },
        })).toEqual({ accepted: false, reason: 'authoritative_input_ack_unmet' });
        expect(peer.resyncInputFrozen).toBe(true);
        expect(peer.inputHistory).toHaveLength(3);

        const accepted = preflightFfaResyncInputBarrier(peer, {
            inputBarrier: completion,
            resyncSidecar: { players: [{ steamId: PEER, wrapper: { lastInputSeq: 7 } }] },
        });
        expect(accepted).toEqual({ accepted: true, completion });
        expect(completeFfaResyncInputBarrier(peer, accepted.completion)).toEqual({
            inputAck: 7,
            prunedPendingInputs: 0,
            prunedInputHistory: 3,
        });
        expect(peer.peerResyncInputBarrier).toBeNull();
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.inputHistory).toEqual([]);
    });
});
