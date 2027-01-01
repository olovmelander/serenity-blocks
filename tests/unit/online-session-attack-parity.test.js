import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { rememberLateAttack } from '../../src/core/multiplayer/ffa/late-garbage.js';
import { checkPeerBoardAgreement } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';
import { rotate } from '../../src/core/game.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, installSessionDom,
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

function dropSequence(games, columns, interval) {
    return columns.reduce((previous, x) => previous.then(() => {
        for (const game of games) dropAtColumn(game, x);
        return advance(interval);
    }), Promise.resolve());
}

describe('online attack parity with independent production loops', () => {
    it.each([
        ['future round', (data) => { data.roundGeneration += 1; }],
        ['malformed round', (data) => { data.roundGeneration = '1'; }],
        ['malformed placement', (data) => { data.placement = '1'; }],
        ['invalid placement', (data) => { data.placement = 0; }],
        ['unreachable placement', (data) => { data.placement = Number.MAX_SAFE_INTEGER; }],
    ])('rejects a bad report (%s) without losing the next genuine attack', async (_, change) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        const seat = host.players.get('P1');
        const data = {
            roundGeneration: peer.roundGeneration,
            placement: seat.gameState.piecesPlaced,
            cascadeSummary: { depth: 2, complexity: 1, holeMask: [[2], [4]] },
        };
        change(data);
        peer.network.sendP2PMessage(host.localPlayerId, MessageTypes.GAME_ATTACK_REQUEST, data);
        wire.drain();
        expect(seat.attacksSent).toBe(0);
        expect(seat._lastReportedClear).toBeFalsy();
        expect(host.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
        await dropSequence([peer], [0, 2, 6, 8, 4], 400);
        expect(seat.attacksSent).toBe(1);
        expect(seat.attackLinesSent).toBe(2);
        expect(seat._lastReportedClear.placement).toBe(5);
    });

    it.each([-1, 0, 1])('keeps consecutive clears separate with a host offset of %i', async (offset) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 6170);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        await dropSequence([peer], [0, 2, 2, 5, 8], 208);
        if (offset) {
            wire.dropOutgoing = host.localPlayerId;
            host._applyInputToPlayer('P1', 'move', { direction: offset }, host.buildRemotePlayerCallbacks('P1'));
        }
        await dropSequence([peer], [4], 208);
        // The peer finishes a single and a double before the host even
        // sees their inputs. Moving the Z changes which rows fill.
        dropAtColumn(peer, 7);
        await vi.advanceTimersByTimeAsync(480);
        dropAtColumn(peer, 0);
        await vi.advanceTimersByTimeAsync(660);
        expect(local).toMatchObject({ piecesPlaced: 9, lines: 3 });
        wire.dropOutgoing = null;
        wire.drain();
        expect(seat.gameState.piecesPlaced).toBe(7);
        expect(seat.attacksSent).toBe(0);
        await advance(1960);
        const lines = { '-1': 1, 0: 3, 1: 0 }[offset];
        expect(seat.gameState).toMatchObject({ piecesPlaced: 9, lines });
        expect(local.lines).toBe(lines);
        expect(seat.attacksSent).toBe(offset ? 0 : 1);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(offset ? 0 : 1);
        expect(host.getLocalPlayer().garbageQueue.getTotalLines()).toBe(offset ? 0 : 1);
        expect(host._attackLedgers.get('P1')).toMatchObject({ cleared: lines, claimed: lines });
        expect(seat._lastReportedClear?.placement || 0).toBe([7, 8, 0][offset + 1]);
    });

    it.each([10, 11])('checks a predicted double after a missed move on piece %i', async (placement) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        const moves = [8, 8, 6, 2, 0, 8, 5, 1, 6, 4, 4];
        await dropSequence([peer], moves.slice(0, placement - 1), 240);
        // One lateral move exists only on the host. Suppress corrections
        // until both boards have locked the same L at column zero.
        wire.dropOutgoing = host.localPlayerId;
        host._applyInputToPlayer('P1', 'move', { direction: -1 }, host.buildRemotePlayerCallbacks('P1'));
        await dropSequence([peer], moves.slice(placement - 1), 240);
        dropAtColumn(peer, 0);
        await vi.advanceTimersByTimeAsync(660);
        expect(local).toMatchObject({ piecesPlaced: 13, lines: 2 });
        wire.dropOutgoing = null;
        wire.drain();
        expect(seat.gameState).toMatchObject({ piecesPlaced: 12, lines: 1, isProcessingPhysics: true });
        expect(seat.attacksSent).toBe(0);
        await advance(1600);
        // The shifted O prevents the second wave. A shifted Z still
        // produces it, and its one garbage row must arrive exactly once.
        const lines = placement === 10 ? 1 : 2;
        expect(seat.gameState.lines).toBe(lines);
        expect(local.lines).toBe(lines);
        expect(seat.attacksSent).toBe(lines - 1);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(lines - 1);
        expect(host.getLocalPlayer().garbageQueue.getTotalLines()).toBe(lines - 1);
        expect(host._attackLedgers.get('P1')).toMatchObject({ cleared: lines, claimed: lines });
        expect(seat._lastReportedClear.placement).toBe(12);
    });

    it.each([false, true])('credits the second cascade wave when an early report misses it (%s)', async (missed) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        const seat = host.players.get('P1');
        await dropSequence([peer], [8, 8, 6, 2, 0, 8, 5, 1, 6, 4, 4], 400);
        expect(seat.gameState.lines).toBe(0);
        const send = peer.network.sendP2PMessage.bind(peer.network);
        vi.spyOn(peer.network, 'sendP2PMessage').mockImplementation((to, type, data, ...rest) => {
            if (missed && type === MessageTypes.GAME_ATTACK_REQUEST) {
                // Reproduce a peer that saw only the first line. Repeat
                // its report while the host is still running the cascade.
                const single = { ...data, cascadeSummary: { depth: 1, complexity: 1, holeMask: [[0]] } };
                send(to, type, single, ...rest);
                return send(to, type, single, ...rest);
            }
            return send(to, type, data, ...rest);
        });
        dropAtColumn(peer, 0);
        await vi.advanceTimersByTimeAsync(660);
        wire.drain();
        expect(seat.gameState).toMatchObject({ piecesPlaced: 12, lines: 1, isProcessingPhysics: true });
        expect(seat.attacksSent).toBe(missed ? 0 : 1);
        await advance(672);
        expect(seat.gameState).toMatchObject({ piecesPlaced: 13, lines: 2, isProcessingPhysics: false });
        expect(seat.attacksSent).toBe(1);
        // Column zero is the high bit of the ten-column mask.
        expect(host.getLocalPlayer().garbageQueue.entries.map((row) => row.holeMask)).toEqual([512]);
        expect(host._attackLedgers.get('P1')).toMatchObject({ cleared: 2, claimed: 2 });
        expect(seat._lastReportedClear.placement).toBe(12);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(1);
    });

    it.each([
        ['before the host starts the lock', 0, false],
        ['during the real clear', 0, true],
        ['after the host missed the clear', 900, false],
        ['just before the next spawn', 1300, false],
    ])('drains queued inputs and their attack together %s', async (_, offset, deliverFirst) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        await dropSequence([peer], [0, 2, 8], 208);
        if (offset) await advance(offset);
        dropAtColumn(peer, 6);
        if (deliverFirst) await advance(160);
        else await vi.advanceTimersByTimeAsync(160);
        dropAtColumn(peer, 4);
        await vi.advanceTimersByTimeAsync(560);
        expect(local).toMatchObject({ piecesPlaced: 6, lines: 2 });
        // The entire backlog drains before any spawn continuation runs.
        wire.drain();
        expect(seat.gameState).toMatchObject({
            piecesPlaced: offset || deliverFirst ? 5 : 4,
            isProcessingPhysics: true,
            currentPiece: null,
            lines: deliverFirst ? 2 : 0,
        });
        expect(seat.attacksSent).toBe(offset ? 0 : 1);
        expect(host.getLocalPlayer().garbageQueue.getTotalLines()).toBe(offset ? 0 : 2);
        await advance(1600);
        expect(local.lines).toBe(offset ? 0 : 2);
        expect(local.lines).toBe(seat.gameState.lines);
        expect(seat.attacksSent).toBe(offset ? 0 : 1);
    });

    it.each([0, 260, 344])('credits a host double once across recovery at %i ms', async (delay) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        await dropSequence([peer], [0, 2, 6, 8], 208);
        await advance(1344);
        expect(local).toMatchObject({ piecesPlaced: 5, currentPiece: { type: 'O', x: 4, y: 20 } });
        if (delay) peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        // The owner misses. If the move arrives too late the host's fifth O
        // completes both lines, otherwise the sixth O eventually does it.
        dropAtColumn(peer, 6);
        await advance(640);
        expect(local.lines).toBe(0);
        expect(seat.gameState.lines).toBe(delay ? 2 : 0);
        expect(seat.attacksSent).toBe(0);
        if (delay) expect(seat._pendingClears.clears.map((clear) => clear.placement)).toEqual([5]);
        const handle = host._handleResyncAck.bind(host);
        const completions = [];
        vi.spyOn(host, '_handleResyncAck').mockImplementation((msg) => {
            const before = seat.attacksSent;
            handle(msg);
            if (msg.data?.isFinal) completions.push({ msg, before, after: seat.attacksSent });
        });
        await advance(2144);
        expect(local.lines).toBe(2);
        expect(local.score).toBe(seat.gameState.score);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(seat.attacksSent).toBe(1);
        expect(seat.attackLinesSent).toBe(delay ? 2 : 1);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(1);
        expect(seat._lastReportedClear.placement).toBe(delay ? 5 : 6);
        expect(seat._pendingClears?.clears || []).toEqual([]);
        expect(host._attackLedgers.get('P1').claimed).toBe(2);
        if (delay) {
            expect(completions[0]).toMatchObject({ before: 0, after: 1 });
            handle(completions[0].msg);
        }
        await advance(2400);
        expect(seat.attacksSent).toBe(1);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(1);
    });

    it.each([
        [6, 0, true],
        [6, 96, false], [6, 164, false], [6, 260, false],
        [4, 96, true], [4, 164, true], [4, 260, true],
    ])('checks a double at column %i with %i ms outbound delay', async (gap, delay, confirmed) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 7 }, 1630);
        const seat = host.players.get('P1');
        const local = peer.getLocalPlayer().gameState;
        const remote = seat.gameState;
        // Gravity alone fills the central gap. The side gap needs the
        // last move to reach the host before the fifth O locks.
        await dropSequence([peer], [0, 2, gap === 6 ? 4 : 6, 8], 208);
        await advance(gap === 6 ? 1344 : 1504);
        expect(local).toMatchObject({ piecesPlaced: 5, currentPiece: { type: 'O', x: 4 }, isGrounded: true });
        expect(remote).toMatchObject({ piecesPlaced: 5, currentPiece: { type: 'O', x: 4 } });
        const record = vi.spyOn(host, '_recordNetEvent');
        if (delay) peer.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        dropAtColumn(peer, gap);
        expect(local.isProcessingPhysics).toBe(true);
        await advance(640);
        expect(remote.lines).toBe(confirmed ? 2 : 0);
        expect(seat.attacksSent).toBe(confirmed ? 1 : 0);
        expect(host.getLocalPlayer().garbageQueue.getTotalLines()).toBe(confirmed ? 2 : 0);
        expect(host._attackLedgers?.get('P1')?.claimed || 0).toBe(confirmed ? 2 : 0);
        const rejected = record.mock.calls.filter(([name]) => name === 'attack_request_rejected');
        expect(rejected.map(([, data]) => data.reason)).toEqual(confirmed ? [] : ['unconfirmed_clear']);
        await advance(1280);
        expect(local.lines).toBe(remote.lines);
        expect(peer.resyncInputFrozen).toBe(false);
    });

    it.each(['H0', 'P1'])('routes the clear and its garbage settle once each for %s', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers } = session;
        const games = [host, ...peers];
        const target = games.find((game) => game.localPlayerId === id);
        await startPlaying(vi, session, { endCondition: 'never', maxPlayers: 8 });

        // Seed 1630 opens with six O pieces. Leave a central well, then let
        // everyone else clear first to queue six incoming rows for this seat.
        await dropSequence(games, [0, 2, 6, 8], 400);
        for (const game of games) if (game !== target) dropAtColumn(game, 4);
        await advance(2000);
        expect(target.players.get(id).garbageQueue.getTotalLines()).toBe(6);

        dropAtColumn(target, 4);
        await advance(2000);

        // A perfect double sends two per opponent, then a settle on the
        // very same placement completes two more rows and sends one each.
        for (const game of games) {
            expect(game.players.get(id)).toMatchObject({
                gameState: { score: 4100, lines: 4 },
                attacksSent: 2,
                attackLinesSent: 9,
            });
        }
        expect(host._attackRequestDrops || 0).toBe(0);
    });

    it.each([
        ['confirmed', null],
        ['older host without rows', (data) => { delete data.lineMasks; }],
        ['wrong hole', (data) => { data.lineMasks = [0]; }],
        ['other target', (data) => { data.targets = ['P2']; }],
        ['wrong round', (data) => { data.roundGeneration -= 1; }],
        ['superseded host', (data) => { data.migrationEpoch += 1; }],
        ['different sequence', (data) => { data.attackSeq += 1; }],
        ['different mask', (data) => { data.lineMasks = [3]; }],
    ])('handles an attack consumed between snapshots (%s)', async (_, change) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers: [peer, ...others], wire } = session;
        await startPlaying(vi, session, { endCondition: 'never', maxPlayers: 8 });
        for (const game of [host, ...session.peers]) {
            game.network.setNetworkImpairment({ enabled: true, minDelayMs: 65, maxDelayMs: 65 });
        }
        await dropSequence([host, ...others], [0, 2, 6, 8, 0], 352);
        const send = host.network.broadcastToAll.bind(host.network);
        vi.spyOn(host.network, 'broadcastToAll').mockImplementation((type, payload, ...args) => {
            if (change && type === MessageTypes.GAME_GARBAGE_SENT) {
                const copy = structuredClone(payload);
                change(copy);
                return send(type, copy, ...args);
            }
            return send(type, payload, ...args);
        });
        // The peer deals its second piece before the attack arrives. The host
        // consumes the attack before a single snapshot can show it in the queue.
        dropAtColumn(host, 4);
        await advance(176);
        dropAtColumn(peer, 0);
        await advance(432);
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        const remote = host.players.get('P1').gameState;
        expect(player.garbageQueue.entries).toEqual([]);
        expect(remote.boardGrid.at(-1).filter(Boolean)).toHaveLength(8);
        expect(peer.resyncInputFrozen).toBe(Boolean(change));
        if (!change) {
            expect(local.boardGrid).toEqual(remote.boardGrid);
            const before = peer.inputSequence;
            peer.sendInput('move', { direction: -1 });
            expect(peer.inputSequence).toBe(before + 1);
            expect(local.currentPiece.x).toBe(3);
        }
        await advance(640);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE, (m) => m.to === 'P1')).toBe(change ? 1 : 0);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.currentPiece.x).toBe(remote.currentPiece.x);
    });

    it.each([
        ['two consecutive attacks', false, null],
        ['two attacks after a queued row', true, null],
        ['a missing attack number', false, (data) => { data.attackSeq += 1; }],
        ['a different attacker colour', false, (data) => { data.from = 'H0'; }],
        ['a wrong second mask', true, (data) => { data.lineMasks = [3]; }],
    ])('checks every row crossing one lock with %s', async (_, queued, change) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers: [peer, ...others], wire } = session;
        await startPlaying(vi, session, { endCondition: 'never', maxPlayers: 8 });
        for (const game of [host, ...session.peers]) {
            game.network.setNetworkImpairment({ enabled: true, minDelayMs: 65, maxDelayMs: 65 });
        }
        await dropSequence([host, ...others], [0, 2, 6, 8, 0], 352);
        const send = host.network.broadcastToAll.bind(host.network);
        vi.spyOn(host.network, 'broadcastToAll').mockImplementation((type, payload, ...args) => {
            if (change && type === MessageTypes.GAME_GARBAGE_SENT && payload.from === 'P3') {
                const copy = structuredClone(payload);
                change(copy);
                return send(type, copy, ...args);
            }
            return send(type, payload, ...args);
        });
        const events = vi.spyOn(peer, '_recordNetEvent');
        if (queued) dropAtColumn(host, 4);
        for (const actor of others) dropAtColumn(actor, 4);
        await advance(240);
        dropAtColumn(peer, 0);
        await advance(432);
        const local = peer.getLocalPlayer().gameState;
        const remote = host.players.get('P1').gameState;
        const lifts = events.mock.calls.filter(([name]) => name === 'late_garbage_applied');
        expect(host._attackSeq).toBe(queued ? 3 : 2);
        expect(peer.resyncInputFrozen).toBe(Boolean(change));
        if (change) {
            expect(lifts).toHaveLength(0);
        } else {
            expect(lifts).toEqual([['late_garbage_applied', { lines: queued ? 3 : 2, placement: 2 }]]);
            expect(local.boardGrid).toEqual(remote.boardGrid);
            peer.sendInput('move', { direction: -1 });
            expect(local.currentPiece.x).toBe(3);
        }
        await advance(1200);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE, (m) => m.to === 'P1')).toBe(change ? 1 : 0);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.currentPiece.x).toBe(remote.currentPiece.x);
    });

    it.each([
        [96, false], [160, false], [96, true],
    ])('compares a burst caught up on the next lock (delay %i ms, wrong holes %s)', async (delay, corrupt) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 1630);
        await dropSequence([host], [0, 2, 6, 8, 0], 352);
        host.network.setNetworkImpairment({ enabled: true, minDelayMs: delay, maxDelayMs: delay });
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 320, maxDelayMs: 320 });

        dropAtColumn(host, 4);
        await advance(160);
        dropAtColumn(peer, 0);
        await advance(352);
        const player = peer.getLocalPlayer();
        expect(player.garbageQueue.getTotalLines()).toBe(1);
        if (corrupt) player.garbageQueue.entries[0].holeMask = 0b0011000000;
        dropAtColumn(peer, 6);
        await advance(640);
        const remote = host.players.get('P1').gameState;
        expect(remote.boardGrid.at(-1).filter(Boolean)).toHaveLength(8);
        if (corrupt) expect(player.gameState.boardGrid).not.toEqual(remote.boardGrid);
        else expect(player.gameState.boardGrid).toEqual(remote.boardGrid);
        expect(player.gameState.score).toBe(remote.score);
        await advance(1200);
        expect(peer.network.packetStats.resyncRequestsSent).toBe(corrupt ? 1 : 0);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE, (m) => m.to === 'P1')).toBe(corrupt ? 1 : 0);
        expect(player.gameState.boardGrid).toEqual(remote.boardGrid);
    });

    async function lockBeforeGarbage() {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers: [peer] } = session;
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' });
        await dropSequence([host], [0, 2, 6, 8, 0], 352);
        host.network.setNetworkImpairment({ enabled: true, minDelayMs: 96, maxDelayMs: 96 });
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 320, maxDelayMs: 320 });

        // Both O pieces use the centre columns. P1 locks before learning
        // about the incoming row, then the host drops that O into its holes.
        dropAtColumn(host, 4);
        await advance(160);
        dropAtColumn(peer, 4);
        await advance(224);
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        const remote = host.players.get('P1').gameState;
        expect(player.garbageQueue.getTotalLines()).toBe(1);
        expect(local.lines).toBe(0);
        return {
            host, peer, player, local, remote,
        };
    }

    it('replays a late settle once without pausing the next piece', async () => {
        const {
            host, peer, player, local, remote,
        } = await lockBeforeGarbage();
        const piece = local.currentPiece;
        const cursor = local.randomGenerator.getState();
        const events = vi.spyOn(peer, '_recordNetEvent');
        await advance(352);
        expect(remote.lines).toBe(1);
        expect(local.lines).toBe(remote.lines);
        expect(local.score).toBe(remote.score);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.currentPiece).toBe(piece);
        expect(local.randomGenerator.getState()).toBe(cursor);
        expect(player.garbageQueue.entries).toEqual([]);
        expect(peer.resyncInputFrozen).toBe(false);

        const seq = peer.inputSequence;
        peer.sendInput('move', { direction: -1 });
        expect(peer.inputSequence).toBe(seq + 1);
        expect(piece.x).toBe(3);
        await advance(1200);
        expect(remote.currentPiece.x).toBe(piece.x);
        expect(local.linesUntilNextLevel).toBe(remote.linesUntilNextLevel);
        expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
        expect(local.lines).toBe(1);
        expect(local.score).toBe(remote.score);
        expect(host._attackSeq).toBe(1);
        expect(events.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
        expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE, (m) => m.to === 'P1')).toBe(0);
    });

    async function rotateBeforeCredit(direction = 'left', atWall = false, announced = false) {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers: [peer], wire } = session;
        // Seed 102 opens O, J. Hold the drop until the peer has spawned its J.
        await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' }, 102);
        if (announced) {
            host.matchConfig.garbageCancellation = 'disabled';
            peer.matchConfig.garbageCancellation = 'disabled';
        }
        const seat = host.players.get('P1');
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        const remote = seat.gameState;
        wire.dropOutgoing = host.localPlayerId;
        dropAtColumn(peer, 4);
        await vi.advanceTimersByTimeAsync(80);
        expect(local.currentPiece.type).toBe('J');
        expect(remote.currentPiece.type).toBe('O');

        // The row arrives one spawn late on the peer. On the host the O
        // drops through the two centre holes and completes the line.
        host._attackSeq = 1;
        const masks = announced ? [0b0000110000, 1] : [0b0000110000];
        if (announced) {
            const notice = {
                from: host.localPlayerId,
                data: {
                    from: 'P2',
                    targets: ['P1'],
                    targetCount: 1,
                    attackSeq: 1,
                    attackId: 'r1-a1',
                    roundGeneration: 1,
                    migrationEpoch: 0,
                    lineMasks: masks.slice(),
                    totalLines: masks.length,
                },
            };
            if (typeof announced === 'function') announced(notice);
            rememberLateAttack(peer, notice);
        }
        seat.garbageQueue.enqueue(masks.map((holeMask, lineIndex) => ({
            type: 'line',
            attackerId: 'P2',
            color: host.players.get('P2').color,
            attackId: 'r1-a1',
            attackSeq: 1,
            lineIndex,
            isLastInBurst: lineIndex === masks.length - 1,
            holeMask,
            variant: 'normal',
        })));
        const snapshot = () => {
            const state = structuredClone(host.buildStateSnapshot());
            state.snapshotSeq = Math.max(state.snapshotSeq, peer.snapshotSeq) + 1;
            return state;
        };
        peer.syncFromHost(snapshot());
        expect(player.garbageQueue.getTotalLines()).toBe(masks.length);
        wire.drain();
        await vi.advanceTimersByTimeAsync(80);
        expect(remote.lines).toBe(1);
        expect(local.lines).toBe(0);
        if (atWall) {
            // An upright J fits at x = -1. Turning it flat must kick it right.
            for (const board of [local, remote]) {
                expect(rotate(board, 'left', null, null)).toBe(true);
                board.currentPiece.x = -1;
            }
        }
        const state = snapshot();
        const view = state.players.find((p) => p.steamId === 'P1');
        peer.sendInput('rotate', { direction });
        expect(local.currentPiece.rotation).not.toBe(view.currentPiece.rotation);
        expect(peer.inputSequence).toBe(view.lastInputSeq + 1);
        return {
            host, peer, seat, player, local, remote, state, view,
        };
    }

    it.each(['left', 'right'])('keeps a pending %s rotation when a late row clears', async (direction) => {
        const {
            host, peer, seat, player, local, remote, state, view,
        } = await rotateBeforeCredit(direction);
        const { currentPiece, dropCounter } = local;
        const pose = structuredClone(currentPiece);
        const cursor = local.randomGenerator.getState();
        const tap = structuredClone(peer.inputHistory.at(-1));
        const events = vi.spyOn(peer, '_recordNetEvent');
        peer.syncFromHost(state);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.score).toBe(remote.score);
        expect(local.lines).toBe(1);
        expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
        expect(local.linesUntilNextLevel).toBe(remote.linesUntilNextLevel);
        expect(player.garbageQueue.getTotalLines()).toBe(0);
        expect(local.currentPiece).toBe(currentPiece);
        expect(currentPiece).toEqual(pose);
        expect(local.dropCounter).toBe(dropCounter);
        expect(local.randomGenerator.getState()).toBe(cursor);
        expect(view.currentPiece.rotation).toBe(0);
        expect(peer.inputSequence).toBe(tap.seq);
        expect(peer.inputHistory.at(-1)).toEqual(tap);
        peer.syncFromHost({ ...state, snapshotSeq: state.snapshotSeq + 1 });
        expect(local.lines).toBe(1);
        expect(local.score).toBe(remote.score);
        expect(events.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toEqual([
            ['late_garbage_applied', { placement: 2, lines: 1 }],
        ]);

        session.wire.dropOutgoing = null;
        await advance(192);
        expect(seat.lastInputSeq).toBe(tap.seq);
        expect(remote.currentPiece.rotation).toBe(pose.rotation);
        dropAtColumn(peer, 6);
        await advance(800);
        expect(remote.piecesPlaced).toBe(3);
        expect(seat.lastInputSeq).toBe(peer.inputSequence);
        expect(local.score).toBe(remote.score);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(host._attackSeq).toBe(1);
        expect(peer.network.packetStats.resyncRequestsSent).toBe(0);
    });

    async function turnAndSteer(direction = 'right', distance = -2, notice = true) {
        const setup = await rotateBeforeCredit(direction, false, notice);
        for (let i = 0; i < Math.abs(distance); i++) {
            setup.peer.sendInput('move', { direction: Math.sign(distance) });
        }
        expect(setup.peer.inputSequence).toBe(setup.view.lastInputSeq + 1 + Math.abs(distance));
        return setup;
    }

    it.each([['right', -2], ['left', 1]])('keeps the %s turn and moves through a late clear', async (turn, x) => {
        const {
            host, peer, seat, player, state, local, remote, view,
        } = await turnAndSteer(turn, x);
        const live = local.currentPiece;
        const read = () => [live, local.dropCounter, local.randomGenerator.getState(), peer.inputSequence];
        const preserved = structuredClone(read());
        const [drop, ...steering] = structuredClone(peer.inputHistory);
        expect(drop).toMatchObject({ type: 'drop', seq: view.lastInputSeq });
        expect(steering).toHaveLength(1 + Math.abs(x));
        const record = vi.spyOn(peer, '_recordNetEvent');
        peer.syncFromHost(state);
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.score).toBe(remote.score);
        expect(local.lines).toBe(remote.lines);
        expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
        expect(player.garbageQueue.getTotalLines()).toBe(0);
        expect(local.currentPiece).toBe(live);
        expect(read()).toEqual(preserved);
        expect(peer.inputHistory).toEqual(steering);
        state.snapshotSeq++;
        peer.syncFromHost(state);
        expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
        await advance(320);
        expect(seat.lastInputSeq).toBe(peer.inputSequence);
        expect(remote.currentPiece.x).toBe(live.x);
        expect(remote.currentPiece.rotation).toBe(live.rotation);
        dropAtColumn(peer, 6);
        await advance(800);
        expect(remote.piecesPlaced).toBe(3);
        expect(remote.boardGrid).toEqual(local.boardGrid);
        expect(remote.score).toBe(local.score);
        expect(host._attackSeq).toBe(1);
        expect(peer.network.packetStats.resyncRequestsSent).toBe(0);
    });

    function expectTurnRecovery({
        peer, player, state, local,
    }) {
        const read = () => [
            local.lines, local.score, local.lineClearCounts, local.linesUntilNextLevel,
            local.boardGrid, local.lockedPieces, local.boardVersion, local.currentPiece, local.dropCounter,
            local.randomGenerator.getState(), player.garbageQueue.entries, peer.inputHistory, peer.inputSequence,
        ];
        const preserved = structuredClone(read());
        const recover = vi.spyOn(peer, '_requestResync');
        for (let i = 0; i < 3; i++) {
            state.snapshotSeq++;
            expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
        }
        expect(recover).toHaveBeenCalledTimes(1);
        expect(read()).toEqual(preserved);
    }

    it('requires recovery when the player steers after a kick during the clear', async () => {
        const setup = await rotateBeforeCredit('right', true, true);
        expect(setup.view.currentPiece.x).toBe(-1);
        expect(setup.local.currentPiece.x).toBe(0);
        setup.peer.sendInput('move', { direction: 1 });
        expect(setup.local.currentPiece.x).toBe(1);
        expectTurnRecovery(setup);
    });

    it.each([
        ['untrusted notice', (notice) => { notice.from = 'P3'; }],
        ['different holes', (notice) => { notice.data.lineMasks[1] = 2; }],
        ['different attacker', (notice) => { notice.data.from = 'P3'; }],
        ['old authority', (notice) => { notice.data.migrationEpoch++; }],
        ['new life', null, ({ player }) => { player._respawnSeq = (player._respawnSeq || 0) + 1; }],
        ['possible cancellation', null, ({ peer }) => { peer.matchConfig.garbageCancellation = 'full'; }],
        ['missing command', null, ({ peer }) => { peer.inputHistory.splice(-2, 1); }],
        ['wrong placement', null, ({ peer }) => { peer.inputHistory.at(-2).data.placement++; }],
        ['extra turn', null, ({ peer }) => { peer.inputHistory.at(-2).type = 'rotate'; }],
        ['changed movement', null, ({ peer }) => { peer.inputHistory.at(-1).data.direction = 1; }],
        ['earlier ACK', null, ({ view }) => { view.lastInputSeq--; }],
        ['different landing', null, ({ view }) => { view.currentPiece.y++; }],
        ['different score', null, ({ view }) => { view.score += 50; }],
        ['different grid', null, ({ view }) => { view.grid.at(-1).fill(null); }],
    ])('requires exact recovery for steering across a late clear with %s', async (_, editNotice, change) => {
        const setup = await turnAndSteer('right', -2, editNotice ?? true);
        change?.(setup);
        expectTurnRecovery(setup);
    });

    it.each([
        ['missing tap', ({ peer }) => { peer.inputHistory.pop(); }],
        ['different sequence', ({ tap }) => { tap.seq++; }],
        ['previous piece', ({ tap }) => { tap.data.placement--; }],
        ['wrong direction', ({ tap }) => { tap.data.direction = 'right'; }],
        ['wrong command', ({ tap }) => { tap.type = 'move'; tap.data.direction = 1; }],
        ['second tap', ({ peer }) => { peer.sendInput('move', { direction: 1 }); }],
        ['buffered drop', ({ local }) => { local._deferredHardDrop = true; }],
        ['changed pose', ({ local }) => { local.currentPiece.x++; }],
        ['wrong sender colour', ({ row }) => { row.color = '#123456'; }],
        ['spent row', ({ peer }) => { peer._peerConsumedBursts.add('r1-a1:0'); }],
        ['different credit', ({ view }) => { view.score++; }],
        ['different cells', ({ view }) => { view.grid.at(-1)[4].type = 'L'; }],
    ])('keeps exact recovery for a late clear during a rotation with %s', async (_, change) => {
        const setup = await rotateBeforeCredit();
        const { peer, player } = setup;
        change({ ...setup, tap: peer.inputHistory.at(-1), row: player.garbageQueue.entries[0] });
        expectTurnRecovery(setup);
    });

    it('declines a late clear when the pending turn needs a wall kick', async () => {
        const {
            peer, state, view, player, local,
        } = await rotateBeforeCredit('right', true);
        expect(view.currentPiece.x).toBe(-1);
        expect(local.currentPiece.x).toBe(0);
        const before = structuredClone(local.currentPiece);
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
        expect(local.currentPiece).toEqual(before);
        expect(local.lines).toBe(0);
        expect(player.garbageQueue.getTotalLines()).toBe(1);
    });

    it('matches a four-row late settle at a fixed-level boundary even on repeat delivery', async () => {
        const {
            host, peer, player, local, remote,
        } = await lockBeforeGarbage();
        const queue = host.players.get('P1').garbageQueue;
        const first = queue.entries[0];
        // Three supporting rows under the hole stop the O after one clear.
        const rows = [first.holeMask, 1, 2, 4].map((holeMask, lineIndex) => ({
            ...first, holeMask, lineIndex, isLastInBurst: lineIndex === 3,
        }));
        queue.entries.splice(0, 1, ...rows);
        for (const board of [local, remote]) {
            // Preserve the hard-drop points P1 has earned ahead of the host.
            board.score += 6200;
            board.lines = 14;
            board.linesUntilNextLevel = 1;
            board.lineClearCounts[1] = 14;
        }
        await advance(160);
        expect(remote.lines).toBe(15);
        expect(local.lines).toBe(14);
        expect(player.garbageQueue.getTotalLines()).toBe(4);
        const state = structuredClone(host.buildStateSnapshot());
        state.snapshotSeq++;
        const before = structuredClone(state);
        const piece = local.currentPiece;
        const { dropCounter } = local;
        for (let i = 0; i < 2; i++) {
            expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('agree');
            expect(local.boardGrid).toEqual(remote.boardGrid);
            expect(local.lineClearCounts[1]).toBe(15);
            expect(local.linesUntilNextLevel).toBe(15);
            expect(local.level).toBe(1);
            expect(local.score).toBe(remote.score);
            expect(local.currentPiece).toBe(piece);
            expect(local.dropCounter).toBe(dropCounter);
        }
        expect(state).toEqual(before);
    });

    it.each([
        ['wrong score', ({ view }) => { view.score++; }],
        ['stale frame', ({ state, peer }) => { state.snapshotSeq = peer.snapshotSeq - 3; }],
        ['different host epoch', ({ state }) => { state.migrationEpoch++; }],
        ['wrong line total', ({ view }) => { view.lines++; }],
        ['wrong level progress', ({ view }) => { view.linesUntilNextLevel--; }],
        ['changed speed', ({ view }) => { view.dropInterval++; }],
        ['changed cell', ({ view }) => { view.grid.at(-1)[4].type = 'L'; }],
        ['unacknowledged input', ({ view }) => { view.lastInputSeq--; }],
        ['wrong hole', ({ row }) => { row.holeMask = 1; }],
        ['partial attack', ({ row }) => { row.lineIndex++; }],
        ['old round', ({ row }) => { row.attackId = 'r0-a1'; }],
        ['another attack', ({ state }) => { state.attackSeq++; }],
        ['cancellation', ({ peer }) => { peer.matchConfig.garbageCancellation = 'full'; }],
    ])('leaves a late settle to exact recovery with %s', async (_, change) => {
        const {
            host, peer, player, local, remote,
        } = await lockBeforeGarbage();
        // Inspect the completed lock before its snapshot reaches the peer.
        await advance(160);
        expect(remote.lines).toBe(1);
        expect(local.lines).toBe(0);
        const state = structuredClone(host.buildStateSnapshot());
        const view = state.players.find((p) => p.steamId === 'P1');
        change({
            state, view, row: player.garbageQueue.entries[0], peer,
        });
        const recover = vi.spyOn(peer, '_requestResync');
        const read = () => [
            local.lines, local.score, local.linesUntilNextLevel, local.lineClearCounts,
            local.boardGrid, local.lockedPieces, local.boardVersion, local.currentPiece,
            local.dropCounter, local.randomGenerator.getState(), player.garbageQueue.entries,
        ];
        const before = structuredClone(read());
        for (let i = 0; i < 3; i++) {
            state.snapshotSeq++;
            expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
        }
        expect(recover).toHaveBeenCalledTimes(1);
        expect(read()).toEqual(before);
    });

    it.each([2, 3])('checks the full fall past a delayed lift with an O at column %i', async (column) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4', 'P5'] });
        const { host, peers: [peer, ...others] } = session;
        await startPlaying(vi, session, {
            endCondition: 'never', gameType: 'ffa', maxPlayers: 8, startLevel: 7, boringRules: true,
        }, 1630);
        const attackers = [host, ...others];
        await [0, 2, 6, 8, 0].reduce((previous, x) => previous.then(() => {
            for (const game of attackers) dropAtColumn(game, x);
            dropAtColumn(peer, 2);
            return advance(208);
        }), Promise.resolve());

        host.network.setNetworkImpairment({ enabled: true, minDelayMs: 224, maxDelayMs: 224 });
        peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 288, maxDelayMs: 288 });
        const events = vi.spyOn(peer, '_recordNetEvent');
        for (const game of attackers) dropAtColumn(game, 4);
        await advance(208);
        dropAtColumn(peer, column);
        await advance(544);

        const remote = host.players.get('P1').gameState;
        const local = peer.getLocalPlayer().gameState;
        expect(remote.currentPiece).toMatchObject({ type: 'L', x: 4, y: 4 });
        expect(local.currentPiece).toMatchObject({ type: 'L', x: 4, y: 8 });
        expect(remote.boardGrid[7][column + 1]?.type).toBe('O');
        if (column === 3) {
            // The lifted O projects one column into the path. The L fits below it
            // at y=8 and y=9, but cannot reach either from above.
            expect(events).not.toHaveBeenCalledWith('late_garbage_applied', expect.anything());
            expect(local.boardGrid[12][4]?.type).toBe('O');
            await advance(960);
            const final = peer.getLocalPlayer();
            expect(host.players.get('P1').isAlive).toBe(false);
            expect(final.isAlive).toBe(false);
            expect(final.gameState.piecesPlaced).toBe(host.players.get('P1').gameState.piecesPlaced);
            expect(final.gameState.boardGrid[7][4]?.type).toBe('O');
        } else {
            expect(events).toHaveBeenCalledWith('late_garbage_applied', { lines: 5, placement: 7 });
            expect(local.boardGrid[7][3]?.type).toBe('O');
        }
    });

    it.each([
        ['disabled', null], ['full', null], ['disabled', 'holes'], ['full', 'colour'], ['full', 'migration'],
    ])('checks consumed rows when the host locks first (counter %s, change %s)', async (mode, change) => {
        session = await buildSession(vi, { peerIds: ['P1'] });
        const { host, peers: [peer], wire } = session;
        await startPlaying(vi, session, { endCondition: 'never', garbageCancellation: mode });
        await dropSequence([host], [4, 0, 2, 6, 8], 416);
        await advance(1000);
        const remote = host.players.get('P1');
        const local = peer.getLocalPlayer();
        expect(local.garbageQueue.getTotalLines()).toBeGreaterThan(0);
        expect(local.gameState.boardGrid).toEqual(remote.gameState.boardGrid);
        const before = local.gameState.piecesPlaced;
        const inputs = peer.inputSequence;
        const events = vi.spyOn(peer, '_recordNetEvent');
        const row = local.garbageQueue.entries[0];
        if (change === 'holes') row.holeMask ^= 1;
        if (change === 'colour') row.color = '#010203';

        // Advance the same piece on each simulation without adding player input.
        host._applyInputToPlayer('P1', 'drop', { type: 'hard' }, host.buildPhysicsCallbacks('P1'));
        await advance(160);
        expect(remote.gameState.piecesPlaced).toBe(before + 1);
        expect(local.gameState.piecesPlaced).toBe(before);
        expect(local.garbageQueue.getTotalLines()).toBe(0);
        if (change === 'migration') {
            host.migrationEpoch += 1;
            peer.migrationEpoch += 1;
        }
        peer._applyInputToPlayer('P1', 'drop', { type: 'hard' }, peer.buildLocalPredictionCallbacks('P1'));
        await advance(160);
        expect(local.gameState.piecesPlaced).toBe(before + 1);
        const lifts = events.mock.calls.filter(([name]) => name === 'late_garbage_applied');
        expect(lifts).toHaveLength(change ? 0 : 1);
        expect(peer.inputSequence).toBe(inputs);
        if (!change) {
            expect(local.gameState.boardGrid).toEqual(remote.gameState.boardGrid);
            expect(peer.resyncInputFrozen).toBe(false);
        }

        await advance(1200);
        expect(local.gameState.boardGrid).toEqual(remote.gameState.boardGrid);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(local.garbageQueue.getTotalLines()).toBe(0);
        expect(peer.network.packetStats.resyncRequestsSent).toBe(change ? 1 : 0);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(change ? 1 : 0);
    });

    it('credits a Hot Potato pass and an attack between holders without announcing garbage', async () => {
        session = await buildSession(vi);
        const { host, peers, wire } = session;
        const config = {
            endCondition: 'never', maxPlayers: 8, attackStyle: 'hot_potato', hotPotato: true,
        };
        await startPlaying(vi, session, config);
        const send = vi.spyOn(host.network, 'broadcastToAll');
        const holder = peers.find((game) => game.localPlayerId === 'P2');
        await dropSequence([holder], [4, 0, 2, 6, 8], 368);
        await advance(500);
        expect(host.hotPotatoState).toMatchObject({ holder: null, lastHolder: 'P2' });
        host.sendGarbageAttack({
            totalLines: 3, depth: 3, comboStages: 1, holeMask: [[0], [9], [1]],
        });
        wire.pending.push(...wire.pending);
        wire.drain();
        await advance(2000);
        expect(send.mock.calls.filter(([type]) => type === MessageTypes.GAME_GARBAGE_SENT)).toHaveLength(0);
        for (const game of [host, ...peers]) {
            expect(game.players.get('P2').gameState.score).toBe(3550);
            for (const id of ['H0', 'P2']) {
                expect(game.players.get(id)).toMatchObject({ attacksSent: 1, attackLinesSent: 0 });
            }
        }
    });
});
