/**
 * Play through a zero-notice host loss. Seed 1630 starts with six squares,
 * so five real drops can send a clean double without editing the board.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, step,
} from './helpers/session-wire.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { HOST_GONE_MS } from '../../src/core/network/host-migration.js';

let session;
let host;
let next;
let peer;
let wire;

beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    session = await buildSession(vi);
    ({ host, peers: [next, peer], wire } = session);
    host.startMatch(1630);
    wire.drain();
    await step(vi, wire, 6000);
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const board = (game, id = 'P2') => game.players.get(id).gameState;
const queue = (game) => game.players.get('P2').garbageQueue.entries;
const cells = (game) => board(game).boardGrid.flat().filter(Boolean).length;

async function broadcast(authority, delay = 400) {
    await vi.advanceTimersByTimeAsync(delay);
    wire.drain();
    authority.broadcastGameState();
    wire.drain();
}

function sendDrop(actor, x) {
    const piece = actor.getLocalPlayer().gameState.currentPiece;
    const distance = (x ?? piece.x) - piece.x;
    for (let i = 0; i < Math.abs(distance); i++) {
        actor.sendInput('move', { direction: Math.sign(distance) });
    }
    actor.sendInput('drop', { type: 'hard' });
    actor.flushInputBatch();
    wire.drain();
}

async function drop(actor, x, authority = host, delay = 400) {
    sendDrop(actor, x);
    await broadcast(authority, delay);
}

// The next move uses the piece spawned by its predecessor.
function play(actor, columns) {
    return columns.reduce((done, x) => done.then(() => drop(actor, x)), Promise.resolve());
}

async function prepareDouble(actor) {
    await play(actor, [4, 0, 2, 6]);
    expect(board(host, actor.localPlayerId).boardGrid.flat().filter(Boolean)).toHaveLength(16);
}

async function elect() {
    wire.cut('H0');
    host.cleanup();
    await step(vi, wire, HOST_GONE_MS + 3000, 250);
    expect(next.isHost).toBe(true);
    expect(peer.network.hostSteamId).toBe('P1');
}

describe('the successor continues the match at the last broadcast', () => {
    it.each([
        [20, false], [170, false], [400, false],
        [20, true], [175, true], [300, true], [800, true],
    ])('continues a clear interrupted at %i ms, chain %s', async (delay, chain) => {
        if (chain) await play(peer, [8, 8, 6, 2, 0, 8, 5, 1, 6, 4, 4]);
        else await prepareDouble(peer);
        await drop(peer, chain ? 0 : 8, host, delay);
        const midClear = board(host).isProcessingPhysics;
        expect(midClear).toBe(delay < (chain ? 800 : 400));
        await elect();
        const copy = board(next);
        expect(copy.currentPiece?.type).toBe(chain ? 'J' : 'O');
        expect(copy.score).toBe(chain ? 1370 : 3550);
        expect(cells(next)).toBe(chain ? 28 : 0);
        expect(copy.linesUntilNextLevel).toBe(board(peer).linesUntilNextLevel);
        expect(next.getLocalPlayer().garbageQueue.getTotalLines()).toBe(chain ? 1 : 2);
        await drop(peer, null, next);
        expect(copy.score).toBe(board(peer).score);
        expect(copy.nextPieces).toEqual(board(peer).nextPieces);
        const types = (state) => state.boardGrid.map((row) => row.map((cell) => cell?.type));
        expect(types(copy)).toEqual(types(board(peer)));
    });

    it.each([
        ['leave', false, false], ['crash', false, false], ['crash', true, false],
        ['leave', false, true], ['crash', true, true],
    ])('routes a settled clear once on %s, acknowledged %s, local %s', async (reason, accepted, local) => {
        const actor = local ? next : peer;
        const target = local ? peer : next;
        await prepareDouble(actor);
        sendDrop(actor, 8);
        await vi.advanceTimersByTimeAsync(250);
        const type = MessageTypes.GAME_ATTACK_REQUEST;
        const report = wire.pending.find((e) => JSON.parse(e.serialized).msgType === type);
        const { payload } = JSON.parse(report.serialized);
        expect(payload).toMatchObject({ placement: 5, timestamp: Date.now() - 50 });
        if (!accepted) wire.pending = wire.pending.filter((e) => e !== report);
        wire.drain();
        host.network.lastKeyframeSnapshot = null;
        await broadcast(host, 0);
        const copy = next.players.get(actor.localPlayerId);
        expect(copy.gameState.score).toBe(3550);
        expect(copy.gameState.currentPiece?.type).toBe('O');
        expect(copy._interruptedClear).toBeNull();
        if (reason === 'leave') {
            host.network.leaveLobby();
            wire.drain();
        }
        await elect();
        await broadcast(next);
        const read = (game) => game.players.get(target.localPlayerId).garbageQueue.entries
            .map(({
                attackerId, attackId, lineIndex, holeMask, color,
            }) => [
                attackerId, attackId, lineIndex, holeMask, color,
            ]);
        const expected = [72, 3].map((mask, i) => [actor.localPlayerId, 'r1-a1', i, mask, copy.color]);
        expect(read(next)).toEqual(expected);
        expect(read(target)).toEqual(expected);
        if (!local) {
            peer.network.sendP2PMessage('P1', type, payload);
            wire.drain();
            expect(read(next)).toEqual(expected);
        }
        expect(next._attackSeq).toBe(1);
        // The host can only have taken the hit before departure.
        expect(copy.frags).toBe(accepted ? 1 : 0);
    });

    it.each([
        ['leave', true], ['crash', true], ['leave', false], ['crash', false],
    ])('holds simultaneous doubles for the following lock on %s, local %s', async (reason, local) => {
        if (!local) {
            disposeSession(session);
            session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
            ({ host, peers: [next, peer], wire } = session);
            host.startMatch(1630);
            wire.drain();
            await step(vi, wire, 6000);
        }
        const other = local ? next : session.peers[2];
        await prepareDouble(other);
        await prepareDouble(peer);
        sendDrop(other, 8);
        sendDrop(peer, 8);
        await broadcast(host, 20);
        if (reason === 'leave') {
            host.network.leaveLobby();
            wire.drain();
        }
        await elect();
        await broadcast(next);
        await step(vi, wire, 2000, 100);
        for (const actor of [other, peer]) {
            const id = actor.localPlayerId;
            for (const copy of [actor, next]) {
                const player = copy.players.get(id);
                expect(player.gameState.boardGrid.flat().filter(Boolean)).toHaveLength(0);
                expect(player.garbageQueue.getTotalLines()).toBe(2);
                expect(player.gameState.score).toBe(3550);
                expect(player.frags).toBe(0);
            }
        }
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        await drop(peer, 4, next);
        for (const copy of [peer, next]) {
            expect(cells(copy)).toBe(20);
            expect(queue(copy)).toHaveLength(0);
        }
    });

    it('keeps full cancellation between interrupted clears without crediting a hit on the gone host', async () => {
        for (const game of [host, next, peer]) game.matchConfig.garbageCancellation = 'full';
        await prepareDouble(next);
        await prepareDouble(peer);
        sendDrop(next, 8);
        sendDrop(peer, 8);
        await broadcast(host, 20);
        host.network.leaveLobby();
        wire.drain();
        await elect();
        await broadcast(next);
        for (const id of ['P1', 'P2']) {
            for (const copy of [next, peer]) {
                const player = copy.players.get(id);
                expect(player.frags).toBe(0);
                expect(player.gameState.boardGrid.flat().filter(Boolean)).toHaveLength(0);
                expect(player.garbageQueue.getTotalLines()).toBe(0);
            }
        }
    });

    it('delivers the successor’s own interrupted clear once', async () => {
        await prepareDouble(next);
        await drop(next, 8, host, 20);
        await elect();
        expect(next.getLocalPlayer().gameState.score).toBe(3550);
        expect(queue(next)).toHaveLength(2);
        expect(queue(peer)).toHaveLength(2);
    });

    it('preserves a full counter on a predicted board taking over as host', async () => {
        for (const game of [host, next, peer]) game.matchConfig.garbageCancellation = 'full';
        await prepareDouble(next);
        await prepareDouble(host);
        await drop(host, 8);
        expect(next.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
        const first = queue(next).map((e) => e.attackId);
        expect(first).toHaveLength(2);
        await drop(next, 8, host, 20);
        await elect();
        expect(next.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
        expect(queue(next).map((e) => e.attackId)).toEqual(first);
        expect(queue(peer).map((e) => e.attackId)).toEqual(first);
    });

    it('keeps already acknowledged movement and a hard drop through the clear', async () => {
        await prepareDouble(peer);
        await drop(peer, 8, host, 15);
        peer.sendInput('move', { direction: 1 });
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        host.network.lastKeyframeSnapshot = null;
        await broadcast(host, 75);
        expect(next.players.get('P2').lastInputSeq).toBe(19);
        await elect();
        for (const game of [peer, next]) {
            expect(board(game).score).toBe(3600);
            expect(board(game).currentPiece?.type).toBe('L');
            expect(board(game).boardGrid[23][5]?.type).toBe('O');
            expect(board(game).boardGrid[23][6]?.type).toBe('O');
        }
    });

    it('does not duplicate an attack accepted during the old host’s delayed animation', async () => {
        await prepareDouble(peer);
        for (let k = 0; k < 4; k++) peer.sendInput('move', { direction: 1 });
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        await vi.advanceTimersByTimeAsync(100);
        wire.drain();
        host.network.lastKeyframeSnapshot = null;
        await broadcast(host, 115);
        expect(board(host).isProcessingPhysics).toBe(true);
        expect(next.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
        await elect();
        expect(next.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
        expect(board(next).currentPiece?.type).toBe('O');
    });

    it('awards a frag after the incoming rows were already consumed', async () => {
        await prepareDouble(next);
        await play(peer, Array(7).fill(null));
        await drop(next, 8);
        expect(queue(host)).toHaveLength(2);
        await drop(peer);
        expect(queue(host)).toHaveLength(0);
        expect(host.players.get('P2').fragCredit.weights.get('P1')).toBe(3);
        // Both rivals received this attack. The departure itself is a KO
        // (presence.js), then the target tops out two pieces later.
        expect(host.players.get('H0').lastAttackerId).toBe('P1');
        await elect();
        expect(next.players.get('H0').isAlive).toBe(false);
        expect(next.players.get('P1').frags).toBe(1);
        expect(next.players.get('P2').fragCredit.weights.get('P1')).toBe(3);
        await drop(peer, null, next);
        await drop(peer, null, next);
        expect(next.players.get('P2').isAlive).toBe(false);
        expect(next.players.get('P1').frags).toBe(2);
    });

    it('keeps new attacks distinct when the peer has just consumed the last host burst', async () => {
        await prepareDouble(next);
        await prepareDouble(host);
        await drop(host, 8);
        await elect();
        await drop(next, 8, next, 190);
        const first = queue(next).map((entry) => entry.attackId);
        expect(first).toHaveLength(2);
        await drop(peer, 4, next, 20);
        await broadcast(next, 35);
        await broadcast(next, 35);
        const second = queue(next).map((entry) => entry.attackId);
        expect(second).toHaveLength(2);
        expect(second[0]).not.toBe(first[0]);
        expect(queue(peer).map((entry) => entry.attackId)).toEqual(second);
        await drop(peer, 4, next);
        expect(cells(next)).toBe(40);
        expect(cells(peer)).toBe(40);
    });

    it('carries the exact progress to the next level', async () => {
        for (const game of [host, next, peer]) {
            game.matchConfig.levelProgression = true;
            board(game).disableLevelProgression = false;
        }
        for (const game of [host, peer]) {
            board(game).lines = 13;
            board(game).linesUntilNextLevel = 2;
        }
        await prepareDouble(peer);
        await elect();
        await drop(peer, 8, next);
        expect(board(next).level).toBe(2);
        expect(board(next).dropInterval).toBe(board(peer).dropInterval);
        expect(board(next).score).toBe(board(peer).score);
    });
});
