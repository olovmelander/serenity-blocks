import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { getBinaryDecoder, getBinaryEncoder } from '../../src/core/network/binary-encoding.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { pieceSequenceKey } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';

let session;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0.517564);
    session = await buildSession(vi, { peerIds: ['P1'] });
});

afterEach(() => {
    disposeSession(session);
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const triple = () => ({
    totalLines: 3, depth: 3, comboStages: 1, holeMask: [[0], [9], [1]],
});

async function broadcastFrames(count) {
    if (count < 1) return;
    session.host.broadcastGameState();
    session.wire.drain();
    await step(vi, session.wire, 35, 35);
    await broadcastFrames(count - 1);
}

describe('peer lock and host attack cross in flight', () => {
    it.each(['standard', 'blind'])('recovers the exact %s attack once at the same piece', async (style) => {
        const { host, peers: [peer], wire } = session;
        if (style === 'blind') {
            host.matchConfig.attackStyle = style;
            host.matchConfig.attackRules = { forceAttackType: 'blind' };
        }
        await startSessionMatch(vi, session);
        expect(host.sharedSeed).toBe(517564);
        host.sendGarbageAttack(style === 'blind' ? { ...triple(), totalLines: 2, depth: 2 } : triple());
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 400);

        const authoritative = host.players.get('P1').gameState;
        const local = peer.getLocalPlayer().gameState;
        expect(pieceSequenceKey(local)).toBe(pieceSequenceKey(authoritative));
        expect([local.score, local.lines]).toEqual([authoritative.score, authoritative.lines]);
        if (style === 'blind') {
            expect([authoritative.blind.pieceTicks, local.blind.pieceTicks]).toEqual([30, 0]);
        } else {
            expect(authoritative.boardGrid.flat().filter(Boolean)).toHaveLength(22);
            expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(4);
        }

        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(1);
        expect(wire.count(MessageTypes.PLAYER_KICKED)).toBe(0);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(authoritative.boardGrid);
        expect(peer.getLocalPlayer().gameState.blind.pieceTicks).toBe(authoritative.blind.pieceTicks);
        expect(peer.getLocalPlayer().gameState.nextPieces).toEqual(authoritative.nextPieces);
    });

    it('plays without a recovery when the pending rows arrive before the lock', async () => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        host.sendGarbageAttack(triple());
        await broadcastFrames(1);
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 400);
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        const occupied = (state) => state.boardGrid.map((row) => row.map(Boolean));
        expect(occupied(peer.getLocalPlayer().gameState)).toEqual(occupied(host.players.get('P1').gameState));
    });
});

it('keeps both attacker colours when two garbage bursts settle onto the same row', async () => {
    const { host } = session;
    await startSessionMatch(vi, session);
    const player = host.players.get('P1');
    for (const [attackId, color, holeMask] of [['a', '#3344ff', 257], ['b', '#ff1122', 513]]) {
        player.garbageQueue.enqueue({
            type: 'line', attackId, color, holeMask, isLastInBurst: true,
        });
    }
    host.insertPendingGarbage('P1');
    const before = player.gameState.boardGrid[23].map((c) => c?.color);
    expect(before).toContain('#3344ff');
    expect(before).toContain('#ff1122');
    const packed = getBinaryEncoder().encodeSnapshot(host.buildStateSnapshot());
    const after = getBinaryDecoder().decodeSnapshot(packed).players.find((p) => p.steamId === 'P1');
    expect(after.grid[23].map((c) => c?.color)).toEqual(before);
});
