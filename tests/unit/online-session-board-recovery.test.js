import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
import { buildFfaBoardRepair } from '../../src/core/multiplayer/ffa/resync-payload.js';
import { advanceFrames } from './helpers/session-play.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, driveSessionRecovery, installSessionDom, startSessionMatch,
} from './helpers/session-wire.js';

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5630));
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const advance = (ms) => advanceFrames(vi, session.wire, ms);

function expectRetired(game) {
    expect(game.joinState).toBe('live');
    expect(game.resyncInputFrozen).toBe(false);
    expect(game.resyncBuffers.size).toBe(0);
    expect(game.resyncTransfers.size).toBe(0);
    expect(game.pendingInboundResyncApply).toBeNull();
    expect(game.pendingResyncs).toHaveLength(0);
    expect(game.hostResyncInputBarriers.size).toBe(0);
    expect(game.peerResyncInputBarrier).toBeNull();
    expect(game.downloadJoinInProgress).toBeNull();
    expect(game.downloadJoinPeers.size).toBe(0);
}

describe('recovering one board while another player clears', () => {
    async function room(peerIds = ['P1', 'P2']) {
        session = await buildSession(vi, { peerIds });
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const remote = host.players.get('P1');
        const other = host.players.get('P2').gameState;
        const local = peer.getLocalPlayer();
        other.isProcessingPhysics = true;
        local.gameState.score = 987;
        return {
            host, peer, wire, remote, local, other,
        };
    }

    it('releases the owner while a different board still holds the global syncpoint', async () => {
        const {
            host, peer, wire, remote, local, other,
        } = await room();
        const build = vi.spyOn(host, '_buildResyncPayload');
        const baseline = vi.spyOn(peer.network, 'setIncomingSnapshotBaseline');
        const apply = vi.spyOn(peer, '_applyResyncState');
        const opponent = peer.players.get('P2').gameState;
        opponent.score = 456;
        peer.fragTracker.deathLog.push({ victim: 'P2' });
        peer._attackSeq = 47;
        peer.hostTick = 234;
        expect(peer._requestResync()).toBe(true);
        wire.drain();
        await advance(128);
        expect(other.isProcessingPhysics).toBe(true);
        expect(host.syncpoint).toBe('busy');
        expect(build).not.toHaveBeenCalled();
        expect(apply).toHaveBeenCalledTimes(1);
        const [[state, scoped]] = apply.mock.calls;
        expect(scoped).toBe(true);
        expect(state.players.map((p) => p.steamId)).toEqual(['P1']);
        expect(state.resyncSidecar.players.map((p) => p.steamId)).toEqual(['P1']);
        expect(state.joinSyncpoint).toMatchObject({ boardId: 'P1', safe: true });
        expect(opponent.score).toBe(456);
        expect(peer.fragTracker.deathLog).toEqual([{ victim: 'P2' }]);
        expect(peer._attackSeq).toBe(47);
        expect(peer.hostTick).toBe(234);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(local.gameState.score).toBe(remote.gameState.score);
        expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
        expect(baseline).not.toHaveBeenCalled();
        expectRetired(host);
        expectRetired(peer);
        expect(peer.sendInput('move', { direction: -1 })).toBe(true);
        peer.flushInputBatch();
        await advance(96);
        expect(remote.lastInputSeq).toBe(1);
        expect(local.gameState.currentPiece.x).toBe(remote.gameState.currentPiece.x);
        other.isProcessingPhysics = false;
        expect(console.error).not.toHaveBeenCalled();
    });

    it.each(['missing', 'future', 'manual', 'own', 'fixed', 'download', 'survivor', 'hotPotato'])(
        'requires a full idle capture for %s',
        async (guard) => {
            const {
                host, peer, wire, remote, other,
            } = await room();
            const build = vi.spyOn(host, '_buildResyncPayload');
            const reason = guard === 'manual' ? 'manual' : 'desync_detected';
            expect(routeFfaResync(host, 'P1', reason)).toBe(true);
            wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
            const [first, duplicate] = wire.pending.splice(0).map(({ serialized }) => JSON.parse(serialized));
            expect(first.payload.boardRepair).toBe(1);
            expect(duplicate.payload).toEqual(first.payload);
            if (guard === 'missing') delete first.payload.boardRepair;
            if (guard === 'future') first.payload.boardRepair = 2;
            if (guard === 'own') remote.gameState.isProcessingPhysics = true;
            if (guard === 'fixed') host._fixedTickEnabled = true;
            if (guard === 'download') host._downloadJoinEnabled = true;
            if (guard === 'survivor') host.matchConfig.gameType = 'survivor';
            if (guard === 'hotPotato') host.matchConfig.hotPotato = true;
            host.network.handleMockP2PMessage(first);
            host.network.handleMockP2PMessage(duplicate);
            host._processPendingResyncs();
            expect(host.pendingResyncs).toEqual(['P1']);
            expect(host.resyncTransfers.size).toBe(0);
            expect(peer.resyncInputFrozen).toBe(true);
            remote.gameState.isProcessingPhysics = false;
            other.isProcessingPhysics = false;
            host._fixedTickEnabled = false;
            host._downloadJoinEnabled = false;
            host.matchConfig.gameType = 'ffa';
            host.matchConfig.hotPotato = false;
            await driveSessionRecovery(vi, wire, host, peer, 500);
            expect(build).toHaveBeenCalledTimes(1);
            expectRetired(host);
            expectRetired(peer);
            expect(console.error).not.toHaveBeenCalled();
        },
    );

    async function singleRepair(boardOnly) {
        const roomState = await room();
        const {
            host, wire, other,
        } = roomState;
        other.isProcessingPhysics = boardOnly;
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        const chunk = JSON.parse(wire.pending[0].serialized);
        expect(chunk.msgType).toBe(MessageTypes.GAME_STATE_RESYNC);
        expect(chunk.payload.chunkCount).toBe(1);
        const [transfer] = host.resyncTransfers.values();
        expect(transfer.boardOnly).toBe(boardOnly);
        const receipts = () => wire.pending.map(({ serialized }) => JSON.parse(serialized))
            .filter((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_ACK)
            .map((msg) => msg.payload);
        return {
            ...roomState, chunk, receipts,
        };
    }

    it.each([true, false])(
        'sends one final receipt on immediate apply and repeats it on loss (board only %s)',
        async (boardOnly) => {
            const {
                host, peer, wire, other, chunk, receipts,
            } = await singleRepair(boardOnly);
            const apply = vi.spyOn(peer, '_applyResyncState');
            const final = { resyncId: chunk.payload.resyncId, chunkIndex: null, isFinal: true };
            wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_ACK);
            expect(receipts()).toEqual([final]);
            expect(peer.resyncInputFrozen).toBe(false);
            expect(host.resyncTransfers.size).toBe(1);
            wire.pending.shift(); // Lost final receipt, so the sender repeats the chunk.
            const transfer = host.resyncTransfers.get(final.resyncId);
            host._sendResyncChunk(transfer, transfer.chunks[0]);
            wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_ACK);
            expect(receipts()).toEqual([final]);
            expect(apply).toHaveBeenCalledTimes(1);
            wire.drain();
            other.isProcessingPhysics = false;
            expectRetired(host);
            expectRetired(peer);
        },
    );

    it('sends progress while the receiver is busy and final only after applying', async () => {
        const {
            host, peer, wire, other, local, chunk, receipts,
        } = await singleRepair(true);
        const { resyncId } = chunk.payload;
        local.gameState.isProcessingPhysics = true;
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_ACK);
        expect(receipts()).toEqual([{ resyncId, chunkIndex: 0, isFinal: false }]);
        wire.drain();
        expect(peer.resyncInputFrozen).toBe(true);
        expect(host.resyncTransfers.size).toBe(1);
        expect(peer._processPendingInboundResyncApply()).toBe(false);
        expect(receipts()).toEqual([]);
        local.gameState.isProcessingPhysics = false;
        expect(peer._processPendingInboundResyncApply()).toBe(true);
        expect(receipts()).toEqual([{ resyncId, chunkIndex: null, isFinal: true }]);
        wire.drain();
        other.isProcessingPhysics = false;
        expectRetired(host);
        expectRetired(peer);
    });

    it('keeps sending decodable deltas to both peers after repairing only one board', async () => {
        const {
            host, peer, wire, other,
        } = await room();
        const { network } = host;
        network.forceNextSnapshotKeyframe('P1');
        host.broadcastGameState();
        wire.drain();
        const baseline = network.lastKeyframeSnapshot;
        expect(baseline).toBeTruthy();
        const { keyframesSent, deltasSent } = network.packetStats;
        const clients = session.peers;
        const received = clients.map((client) => client.network.packetStats.deltasReceived);

        const apply = vi.spyOn(peer, '_applyResyncState');
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain();
        await advance(64);
        expect(apply).toHaveBeenCalledWith(expect.anything(), true);
        expectRetired(host);
        expectRetired(peer);
        expect(network.lastKeyframeSnapshot).toBe(baseline);

        other.isProcessingPhysics = false;
        host.getLocalPlayer().gameState.score = 1234;
        host.broadcastGameState();
        wire.drain();
        expect(network.packetStats).toMatchObject({ keyframesSent, deltasSent: deltasSent + 2 });
        clients.forEach((client, i) => {
            expect(client.network.packetStats.deltasReceived).toBe(received[i] + 1);
            expect(client.players.get('H0').gameState.score).toBe(1234);
            expect(client.network.packetStats.decodeFailures).toBe(0);
        });

        await advance(network.fullSnapshotIntervalMs);
        host.broadcastGameState();
        wire.drain();
        expect(network.packetStats.keyframesSent).toBe(keyframesSent + 2);
    });

    // The host processes an in-flight command after issuing PREPARE. The
    // peer gets PREPARE before the first full frame acknowledging it, so
    // the same command is replayed just ahead of both copies of READY.
    async function holdReady(replayLength = 1) {
        const state = await room(['P1', 'P2', 'P3']);
        const {
            host, peer, remote, wire,
        } = state;
        for (let i = 0; i < replayLength; i++) {
            expect(peer.sendInput('move', { direction: i % 2 === 0 ? -1 : 1 })).toBe(true);
        }
        peer.flushInputBatch();
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_PREPARE);
        expect(remote.lastInputSeq).toBe(replayLength);

        await vi.advanceTimersByTimeAsync(83);
        host.network.forceNextSnapshotKeyframe('P1');
        host.broadcastGameState();
        await vi.advanceTimersByTimeAsync(125);
        wire.drain(5000, MessageTypes.GAME_INPUT_BATCH);
        expect(peer.resyncInputFrozen).toBe(true);
        const replay = JSON.parse(wire.pending[0].serialized).payload;
        expect(replay.inputs).toHaveLength(replayLength);
        expect(replay.inputs[0].seq).toBe(1);
        await vi.advanceTimersByTimeAsync(127);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
        const replies = wire.pending.splice(0);
        expect(replies.map((item) => JSON.parse(item.serialized).msgType)).toEqual([
            MessageTypes.GAME_STATE_RESYNC_READY, MessageTypes.GAME_STATE_RESYNC_READY,
        ]);
        expect(host.hostResyncInputBarriers.get('P1').status).toBe('prepare');
        expect(host.resyncTransfers.size).toBe(0);
        return { ...state, replies, replay };
    }

    // Keep both reliable replies in flight and lose the first two no-delay
    // packets. The actual host timer requests another READY after 500 ms.
    async function holdRepeatedReply(replayLength = 6) {
        const state = await holdReady(replayLength);
        const {
            host, peer, wire, replies,
        } = state;
        const first = replies.map(({ serialized }) => JSON.parse(serialized));
        expect(first.map((packet) => packet.channel)).toEqual([0, 1]);
        peer.syncFromHost(host.buildStateSnapshot());
        await vi.advanceTimersByTimeAsync(350);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
        const repeated = wire.pending.splice(0).map(({ serialized }) => JSON.parse(serialized));
        expect(repeated.map((packet) => packet.channel)).toEqual([0, 1]);
        expect(repeated[0].payload).toEqual(first[0].payload);
        expect(peer.resyncInputFrozen).toBe(true);
        const confirm = () => peer.syncFromHost(host.buildStateSnapshot());
        return { ...state, confirm, reliable: [first[0], repeated[0]] };
    }

    it('recovers after three lost fast replies before the ordered originals arrive', async () => {
        const {
            host, peer, wire, remote, confirm, reliable,
        } = await holdRepeatedReply();
        const apply = vi.spyOn(peer, '_applyResyncState');
        const fast = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
        await vi.advanceTimersByTimeAsync(124);
        confirm();
        expect(fast).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(4);
        confirm();
        confirm();
        expect(fast).toHaveBeenCalledTimes(1);
        // The third packet in the loss burst also misses the host.
        const lost = JSON.parse(wire.pending.shift().serialized);
        expect(lost.channel).toBe(1);
        expect(lost.payload).toEqual(reliable[0].payload);
        expect(lost.payload).not.toHaveProperty('dropHint');
        await vi.advanceTimersByTimeAsync(64);
        confirm();
        expect(fast).toHaveBeenCalledTimes(2);
        expect(fast).toHaveBeenLastCalledWith(host.localPlayerId, MessageTypes.GAME_STATE_RESYNC_READY, lost.payload);
        await vi.advanceTimersByTimeAsync(50);
        confirm();
        expect(fast).toHaveBeenCalledTimes(2);
        expect(peer.resyncInputFrozen).toBe(true);
        wire.drain();
        await advance(128);
        expect(peer.resyncInputFrozen).toBe(false);
        for (const packet of reliable) host.network.handleMockP2PMessage(packet);
        await advance(128);
        expect(apply).toHaveBeenCalledTimes(1);
        expect(remote.lastInputSeq).toBe(6);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(remote.gameState.currentPiece.x);
        expectRetired(peer);
        expectRetired(host);
    });

    it.each(['other host', 'incoming repair', 'expired', 'partial', 'fixed tick', 'restart', 'short replay'])(
        'suppresses extra fast replies after a repeated request with %s',
        async (scenario) => {
            const {
                peer, host, confirm, remote,
            } = await holdRepeatedReply(scenario === 'short replay' ? 5 : 6);
            const fast = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
            await vi.advanceTimersByTimeAsync(scenario === 'expired' ? 250 : 128);
            if (scenario === 'other host') peer.network.hostSteamId = 'new-host';
            if (scenario === 'incoming repair') peer.resyncBuffers.set('receiving', {});
            if (scenario === 'partial') remote.lastInputSeq = 0;
            if (scenario === 'fixed tick') peer._fixedTickEnabled = true;
            if (scenario === 'restart') peer.roundGeneration++;
            confirm();
            expect(fast).not.toHaveBeenCalled();
            expect(host.hostResyncInputBarriers.get('P1').status).toBe('prepare');
        },
    );

    it('never renews the extra reply budget for a third PREPARE', async () => {
        const { peer, wire, confirm } = await holdRepeatedReply();
        await vi.advanceTimersByTimeAsync(500);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
        const third = wire.pending.splice(0).map(({ serialized }) => JSON.parse(serialized));
        expect(third.map((packet) => packet.channel)).toEqual([0, 1]);
        const fast = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
        await vi.advanceTimersByTimeAsync(128);
        confirm();
        expect(fast).not.toHaveBeenCalled();
    });

    it('keeps the original reply valid if a paced copy fails', async () => {
        const {
            host, peer, reliable, confirm, wire,
        } = await holdRepeatedReply();
        const fast = vi.spyOn(peer.network, 'sendUnreliableNoDelay')
            .mockImplementationOnce(() => { throw new Error('unavailable'); });
        await vi.advanceTimersByTimeAsync(128);
        confirm();
        expect(fast).toHaveBeenCalledOnce();
        expect(peer.resyncInputFrozen).toBe(true);
        host.network.handleMockP2PMessage(reliable[0]);
        wire.drain();
        await advance(128);
        expectRetired(peer);
        expectRetired(host);
    });

    it('sends live deltas before READY and queues the repair before the next periodic keyframe', async () => {
        const {
            host, peer, wire, other, remote, replies,
        } = await holdReady();
        const { network } = host;
        const baseline = network.lastKeyframeSnapshot;
        const { keyframesSent, deltasSent } = network.packetStats;
        const { x } = remote.gameState.currentPiece;

        await advance(20);
        host.getLocalPlayer().gameState.score = 1234;
        host.broadcastGameState();
        wire.drain();
        expect(network.lastKeyframeSnapshot).toBe(baseline);
        expect(network.packetStats).toMatchObject({ keyframesSent, deltasSent: deltasSent + 3 });
        for (const client of session.peers) {
            expect(client.players.get('H0').gameState.score).toBe(1234);
            expect(client.network.packetStats.decodeFailures).toBe(0);
        }
        expect(peer.resyncInputFrozen).toBe(true);
        expect(remote.gameState.currentPiece.x).toBe(x);
        await advance(61);
        wire.pending.push(...replies);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        expect(host.resyncTransfers.size).toBe(1);
        host.broadcastGameState();
        expect(network.packetStats.keyframesSent).toBe(keyframesSent + 3);
        expect(JSON.parse(wire.pending[0].serialized).msgType).toBe(MessageTypes.GAME_STATE_RESYNC);
        wire.drain();
        await advance(64);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(x);
        expectRetired(host);
        expectRetired(peer);
        other.isProcessingPhysics = false;
    });

    it('does not renew the grace period on duplicate input when READY is lost', async () => {
        const {
            host, peer, wire, replay, remote,
        } = await holdReady();
        const { network } = host;
        const baseline = network.lastKeyframeSnapshot;
        await advance(50);
        host.processInputBatch('P1', replay);
        await advance(49);
        host.broadcastGameState();
        wire.drain();
        expect(network.lastKeyframeSnapshot).toBe(baseline);
        await advance(1);
        host.broadcastGameState();
        wire.drain();
        expect(network.lastKeyframeSnapshot).not.toBe(baseline);
        expect(remote.lastInputSeq).toBe(1);
        expect(host.resyncTransfers.size).toBe(0);
        expect(peer.resyncInputFrozen).toBe(true);
    });

    it('always honors an explicitly forced baseline during the reply window', async () => {
        const { host, wire } = await holdReady();
        const { network } = host;
        const { keyframesSent } = network.packetStats;
        await advance(20);
        network.forceNextSnapshotKeyframe('P1');
        host.broadcastGameState();
        wire.drain();
        expect(network.packetStats.keyframesSent).toBe(keyframesSent + 3);
        expect(host.resyncTransfers.size).toBe(0);
    });

    it('waits for the last command and applies a duplicated transfer just once', async () => {
        const {
            host, peer, remote, wire, other,
        } = await room();
        const apply = vi.spyOn(peer, '_applyResyncState');
        expect(peer.sendInput('move', { direction: -1 })).toBe(true);
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        const prepare = wire.pending.shift();
        peer.network.handleMockP2PMessage(JSON.parse(prepare.serialized));
        const ready = wire.pending.findIndex(({ serialized }) => {
            const packet = JSON.parse(serialized);
            return packet.msgType === MessageTypes.GAME_STATE_RESYNC_READY && packet.channel === 1;
        });
        expect(ready).toBeGreaterThanOrEqual(0);
        host.network.handleMockP2PMessage(JSON.parse(wire.pending.splice(ready, 1)[0].serialized));
        expect(remote.lastInputSeq).toBe(0);
        expect(host.pendingResyncs).toEqual(['P1']);
        expect(host.resyncTransfers.size).toBe(0);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        host._processPendingResyncs();
        expect(remote.lastInputSeq).toBe(1);
        expect(host.resyncTransfers.size).toBe(1);
        wire.pending.push(...wire.pending);
        wire.drain();
        await advance(128);
        expect(apply).toHaveBeenCalledTimes(1);
        expect(peer.getLocalPlayer().gameState.currentPiece.x).toBe(remote.gameState.currentPiece.x);
        expectRetired(peer);
        expectRetired(host);
        other.isProcessingPhysics = false;
        expect(console.error).not.toHaveBeenCalled();
    });

    it('keeps garbage that overtakes the repair without replaying another board', async () => {
        const {
            host, peer, wire, local, remote, other,
        } = await room();
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        expect(host.resyncTransfers.size).toBe(1);
        const line = {
            type: 'line',
            holeMask: 0b1000000001,
            attackerId: 'P2',
            color: '#123456',
            attackId: 'r1-a19',
            lineIndex: 0,
            isLastInBurst: true,
        };
        remote.garbageQueue.enqueue(line);
        host.snapshotSeq += 1;
        const live = host.buildStateSnapshot();
        peer._applySnapshotState(live, { forceLocal: false, reconcileLocal: true });
        const opponent = peer.players.get('P2').gameState;
        opponent.score = 1234;
        expect(local.garbageQueue.entries).toMatchObject([line]);
        wire.drain();
        expect(local.gameState.score).toBe(remote.gameState.score);
        expect(local.garbageQueue.entries).toMatchObject([line]);
        expect(opponent.score).toBe(1234);
        expect(peer.snapshotSeq).toBe(live.snapshotSeq);
        expectRetired(host);
        expectRetired(peer);
        other.isProcessingPhysics = false;
        expect(console.error).not.toHaveBeenCalled();
    });

    it('retires a repair overtaken by the host knockout without replaying the old board', async () => {
        const {
            host, peer, wire, local, remote, other,
        } = await room();
        const trace = vi.spyOn(host, '_recordNetEvent');
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        expect(host.resyncTransfers.size).toBe(1);
        const old = JSON.parse(wire.pending[0].serialized);
        expect(peer.resyncInputFrozen).toBe(true);

        // A live snapshot can overtake reliable delivery on a different channel.
        remote.isAlive = false;
        remote.gameState.isGameOver = true;
        remote.gameState.score = 456;
        host.snapshotSeq += 1;
        peer._applySnapshotState(host.buildStateSnapshot(), { forceLocal: false, reconcileLocal: true });
        expect(local.isAlive).toBe(false);
        expect(local.gameState.score).toBe(456);
        const apply = vi.spyOn(peer, '_applySnapshotState');
        other.isProcessingPhysics = false;
        wire.drain();
        expect(peer.resyncInputFrozen).toBe(false);
        expect(apply).not.toHaveBeenCalled();
        expect(local.isAlive).toBe(false);
        expect(local.gameState.score).toBe(456);
        expect(local.gameState.isGameOver).toBe(true);
        expectRetired(host);
        expectRetired(peer);
        expect(trace).not.toHaveBeenCalledWith('resync_retry_scheduled', expect.anything());
        expect(trace).not.toHaveBeenCalledWith('resync_retry_exhausted', expect.anything());

        // No delayed copy may resurrect that life, even after the rematch.
        host.restartFullGame();
        wire.drain();
        await advance(6500);
        const generation = peer.roundGeneration;
        expect(generation).toBeGreaterThan(old.payload.roundGeneration);
        expect(peer.gamePhase).toBe('playing');
        peer._handleResyncChunk({ from: 'H0', data: old.payload });
        wire.drain();
        expect(peer.roundGeneration).toBe(generation);
        expect(peer.getLocalPlayer().isAlive).toBe(true);
        expect(peer.getLocalPlayer().gameState.score).toBe(0);
        expect(peer.sendInput('move', { direction: -1 })).toBe(true);
        peer.flushInputBatch();
        await advance(96);
        expect(host.players.get('P1').lastInputSeq).toBe(1);
        expectRetired(host);
        expectRetired(peer);
        expect(console.error).not.toHaveBeenCalled();
    });

    it('retries a rejected repair with a fresh full capture and retires the old chunks', async () => {
        const {
            host, peer, wire, local, remote, other,
        } = await room();
        const apply = vi.spyOn(peer, '_applyResyncState');
        const build = vi.spyOn(host, '_buildResyncPayload');
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        const stale = JSON.parse(wire.pending[0].serialized);
        const first = peer.peerResyncInputBarrier.requestId;
        // The life has changed on both machines while the old repair was in flight.
        local._respawnSeq = 1;
        remote._respawnSeq = 1;
        remote.gameState.score = 123;
        wire.drain();
        expect(apply).toHaveReturnedWith(false);
        expect(local.gameState.score).toBe(987);
        expect(peer.resyncInputFrozen).toBe(true);
        expect(peer.peerResyncInputBarrier.requestId).not.toBe(first);
        expect(host.pendingResyncs).toEqual(['P1']);
        expect(build).not.toHaveBeenCalled();
        other.isProcessingPhysics = false;
        await driveSessionRecovery(vi, wire, host, peer, 500);
        expect(build).toHaveBeenCalledTimes(1);
        expect(local.gameState.score).toBe(123);
        const recovered = peer.lastAppliedResyncFence;
        peer._handleResyncChunk({ from: 'H0', data: stale.payload });
        wire.drain();
        expect(peer.lastAppliedResyncFence).toBe(recovered);
        expect(apply).toHaveBeenCalledTimes(2);
        expect(console.error).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledWith('Failed to apply resync payload:', expect.any(Error));
        expectRetired(host);
        expectRetired(peer);
    });

    it('keeps the input fence until the receiving player finishes physics', async () => {
        const {
            host, peer, wire, local, remote, other,
        } = await room();
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        local.gameState.isProcessingPhysics = true;
        wire.drain();
        await advance(64);
        expect(peer.pendingInboundResyncApply?.boardOnly).toBe(true);
        expect(peer.resyncInputFrozen).toBe(true);
        expect(local.gameState.score).toBe(987);
        local.gameState.isProcessingPhysics = false;
        await driveSessionRecovery(vi, wire, host, peer, 300);
        expect(local.gameState.score).toBe(remote.gameState.score);
        expectRetired(host);
        expectRetired(peer);
        other.isProcessingPhysics = false;
        expect(console.error).not.toHaveBeenCalled();
    });

    it('rejects capture if its owner begins a cascade during serialization', async () => {
        const {
            host, wire, remote, other,
        } = await room();
        expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
        wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
        const inputBarrier = host._getSatisfiedResyncInputRequirement('P1');
        expect(inputBarrier).toBeTruthy();
        const serialize = remote.garbageQueue.serialize.bind(remote.garbageQueue);
        vi.spyOn(remote.garbageQueue, 'serialize').mockImplementationOnce(() => {
            remote.gameState.isProcessingPhysics = true;
            return serialize();
        });
        expect(() => buildFfaBoardRepair(host, 'P1', { inputBarrier })).toThrow('syncpoint changed during capture');
        expect(remote.gameState.isProcessingPhysics).toBe(true);
        expect(host.syncpoint).toBe('busy');
        remote.gameState.isProcessingPhysics = false;
        other.isProcessingPhysics = false;
    });

    it.each(['respawn', 'migration', 'round', 'seed', 'roster', 'ack', 'old knockout', 'unconfirmed knockout'])(
        'rejects a stale or mismatched %s before touching the board',
        async (guard) => {
            const {
                host, peer, wire, local, other,
            } = await room();
            expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
            wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
            const apply = peer._applyResyncState.bind(peer);
            const previous = peer.lastAppliedResyncFence;
            let result;
            vi.spyOn(peer, '_applyResyncState').mockImplementationOnce((state, scoped) => {
                if (guard === 'respawn') local._respawnSeq = 9;
                if (guard === 'migration') peer.migrationEpoch += 1;
                if (guard === 'round') peer.roundGeneration += 1;
                if (guard === 'seed') peer.sharedSeed += 1;
                if (guard === 'roster') state.players[0].steamId = 'P2';
                if (guard === 'ack') state.resyncSidecar.players[0].wrapper.lastInputSeq += 1;
                if (guard === 'old knockout' || guard === 'unconfirmed knockout') {
                    local.isAlive = false;
                    peer._latestLiveSnapshot = guard === 'old knockout' ? {
                        ...state,
                        players: [{ steamId: 'P1', isAlive: false }],
                    } : null;
                }
                result = apply(state, scoped);
                return result;
            });
            wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_ACK);
            expect(result).toBe(false);
            expect(local.gameState.score).toBe(987);
            expect(peer.lastAppliedResyncFence).toBe(previous);
            expect(peer.resyncInputFrozen).toBe(true);
            other.isProcessingPhysics = false;
        },
    );
});
