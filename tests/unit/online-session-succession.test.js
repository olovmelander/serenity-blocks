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

async function drop(actor, x, authority = host, delay = 400) {
    const piece = actor.getLocalPlayer().gameState.currentPiece;
    const distance = (x ?? piece.x) - piece.x;
    for (let i = 0; i < Math.abs(distance); i++) {
        actor.sendInput('move', { direction: Math.sign(distance) });
    }
    actor.sendInput('drop', { type: 'hard' });
    actor.flushInputBatch();
    wire.drain();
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
