import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    buildSession, disposeSession, installSessionDom, startSessionMatch, step,
} from './helpers/session-wire.js';
import { getBinaryDecoder, getBinaryEncoder } from '../../src/core/network/binary-encoding.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { MULTIPLAYER_EVENTS, onMultiplayerEvent } from '../../src/events/multiplayer-events.js';
import { checkPeerBoardAgreement, pieceSequenceKey } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';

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

    it.each([
        ['confirmed drop', null],
        ['missing input', (history) => { history.length = 0; }],
        ['old placement', (history) => { history.at(-1).data.placement -= 1; }],
        ['soft drop', (history) => { history.at(-1).data.type = 'soft'; }],
        ['wrong sequence', (history) => { history.at(-1).seq -= 1; }],
    ])('checks a burst announced one input before lock without a queue snapshot (%s)', async (_, change) => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        const preview = local.nextPieces[0];
        const placement = local.piecesPlaced;
        host.sendGarbageAttack(triple());
        wire.drain();
        expect(player.garbageQueue.entries).toEqual([]);
        expect(local.piecesPlaced).toBe(placement);
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 400);
        const authoritative = host.players.get('P1').gameState;
        expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(4);
        expect(authoritative.boardGrid.flat().filter(Boolean)).toHaveLength(22);
        expect(local.currentPiece.type).toBe(preview);
        expect(local.piecesPlaced).toBe(placement + 1);
        const history = structuredClone(peer.inputHistory);
        if (change) change(peer.inputHistory);
        const falling = local.currentPiece;
        const state = structuredClone(host.buildStateSnapshot());
        state.snapshotSeq += 1;
        const verdict = checkPeerBoardAgreement(peer, state, Date.now());
        expect(verdict).toBe(change ? 'differ' : 'agree');
        if (change) {
            expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(4);
            peer.inputHistory = history;
        }
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        expect(local.boardGrid).toEqual(authoritative.boardGrid);
        expect(local.currentPiece).toBe(falling);
        expect(player.garbageQueue.entries).toEqual([]);
    });

    it.each(['before', 'after'])('keeps the attack sequence contiguous for a single clear %s a burst', async (when) => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const single = () => host.sendGarbageAttack({
            totalLines: 1, depth: 1, comboStages: 1, holeMask: [[2]],
        });
        if (when === 'before') single();
        host.sendGarbageAttack(triple());
        if (when === 'after') single();
        wire.drain();
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(1);
        const target = host.players.get('P1');
        expect(target.garbageQueue.getTotalLines()).toBe(2);
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 400);
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        expect(host._attackSeq).toBe(1);
        expect(peer._attackSeq).toBe(1);
        expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(target.gameState.boardGrid);
    });

    async function holdDrop(peer, wire) {
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        await vi.advanceTimersByTimeAsync(160);
        return wire.pending.splice(0);
    }

    it.each([
        ['both matching frames', null],
        ['different exposed rows', (view) => { view.grid.at(-1).reverse(); }],
        ['different exposed color', (view) => { view.grid.at(-1).find(Boolean).color = '#000000'; }],
        ['no trailing drop', (_, drop) => { drop.data.type = 'soft'; }],
        ['a drop on another piece', (_, drop) => { drop.data.placement += 1; }],
        ['an acknowledged drop', (view, drop) => { view.lastInputSeq = drop.seq; }],
        ['another preview', (view) => { view.nextPieces[0] = 'other'; }],
    ])('verifies a burst spent between broadcasts against %s', async (_, change) => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const local = peer.getLocalPlayer().gameState;
        const remote = host.players.get('P1').gameState;
        const first = await holdDrop(peer, wire);
        const second = await holdDrop(peer, wire);
        const falling = local.currentPiece;
        host.sendGarbageAttack(triple());
        wire.pending.push(...first);
        wire.drain();
        await step(vi, wire, 160);
        expect(remote.piecesPlaced + 1).toBe(local.piecesPlaced);
        expect(wire.count(MessageTypes.GAME_GARBAGE_SENT)).toBe(1);

        // A reliable notice reached the peer, but no snapshot showed the queue.
        const receive = peer.syncFromHost.bind(peer);
        vi.spyOn(peer, 'syncFromHost').mockImplementationOnce((state) => {
            const copy = structuredClone(state);
            const view = copy.players.find((p) => p.steamId === 'P1');
            expect(view.garbageEntries).toEqual([]);
            if (change) change(view, peer.inputHistory.at(-1));
            receive(copy);
        });
        await broadcastFrames(1);
        expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(8);
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
        wire.pending.push(...second);
        wire.drain();
        await step(vi, wire, 160);
        expect(remote.piecesPlaced).toBe(local.piecesPlaced);
        expect(remote.boardGrid.flat().filter(Boolean)).toHaveLength(26);
        await broadcastFrames(1);
        if (change) expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(8);
        else expect(local.boardGrid).toEqual(remote.boardGrid);
        await broadcastFrames(5);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(change ? 1 : 0);
        if (!change) {
            expect(local.currentPiece).toBe(falling);
            expect(peer.resyncInputFrozen).toBe(false);
            expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
        }
        expect(local.boardGrid).toEqual(remote.boardGrid);
    });

    it.each([
        ['matching rows', null],
        ['a changed hole', (row) => { row.holeMask ^= 4; }],
        ['a changed color', (row) => { row.color = '#ffffff'; }],
        ['a different burst', (row) => { row.attackId = 'old'; }],
    ])('checks two drops in flight against %s as the host catches up', async (_, change) => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const local = peer.getLocalPlayer().gameState;
        const remote = host.players.get('P1').gameState;
        const first = await holdDrop(peer, wire);
        const second = await holdDrop(peer, wire);
        const falling = local.currentPiece;
        expect(local.piecesPlaced).toBe(remote.piecesPlaced + 2);
        host.sendGarbageAttack(triple());
        await broadcastFrames(1);
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
        if (change) change(peer.getLocalPlayer().garbageQueue.entries[0]);
        wire.pending.push(...first);
        wire.drain();
        await step(vi, wire, 160);
        await broadcastFrames(1);
        // The host has consumed the rows, but its frame is still one placement behind.
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
        expect(local.piecesPlaced).toBe(remote.piecesPlaced + 1);
        wire.pending.push(...second);
        wire.drain();
        await step(vi, wire, 160);
        expect(remote.piecesPlaced).toBe(local.piecesPlaced);
        expect(remote.boardGrid.flat().filter(Boolean)).toHaveLength(26);
        // Even a matching well cannot justify reusing an old notice after another attack.
        const later = structuredClone(host.buildStateSnapshot());
        expect(later.attackSeq).toBe(peer._attackSeq);
        later.snapshotSeq += 1;
        later.attackSeq += 1;
        expect(checkPeerBoardAgreement(peer, later, Date.now())).toBe('differ');
        expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(8);
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(change ? 1 : 0);
        if (!change) expect(local.currentPiece).toBe(falling);
        expect(local.boardGrid).toEqual(remote.boardGrid);
    });

    it.each([
        ['confirmed once', null],
        ['wrong hole', (data) => { data.lineMasks[0] ^= 4; }],
        ['other life', (_, player) => { player._respawnSeq = (player._respawnSeq || 0) + 1; }],
        ['other host epoch', (data) => { data.migrationEpoch += 1; }],
        ['different round', (data) => { data.roundGeneration += 1; }],
        ['not addressed to this player', (data) => { data.targets = ['other']; }],
        ['retained queue', (_, player) => { player.garbageQueue.entries.push({ type: 'line' }); }],
        ['interrupted comparison', (_, player, peer) => { peer._desyncCount = 0; }],
        ['intervening agreement', null, null, true],
        ['first well differs', null, (view) => {
            const row = view.grid.at(-1);
            row[row.findIndex(Boolean)] = null;
        }],
        ['preview changed', null, (view) => { view.nextPieces.reverse(); }],
    ])('requires proof when a snapshot overtakes a reliable attack (%s)', async (_, change, changeFirst, agree) => {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        // Establish a keyframe first. A delta on the snapshot channel can
        // overtake a reliable notice, a later reliable keyframe cannot.
        await broadcastFrames(1);
        host.sendGarbageAttack(triple());
        const index = wire.pending.findIndex(
            (entry) => JSON.parse(entry.serialized).msgType === MessageTypes.GAME_GARBAGE_SENT,
        );
        expect(index).toBeGreaterThanOrEqual(0);
        const [delayed] = wire.pending.splice(index, 1);
        const packet = JSON.parse(delayed.serialized);
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 120, 20);
        const remote = host.players.get('P1').gameState;
        const falling = local.currentPiece;
        const before = structuredClone(local.boardGrid);
        expect(remote.boardGrid.flat().filter(Boolean)).toHaveLength(22);
        expect(before.flat().filter(Boolean)).toHaveLength(4);
        if (changeFirst) {
            const receive = peer.syncFromHost.bind(peer);
            vi.spyOn(peer, 'syncFromHost').mockImplementationOnce((state) => {
                const copy = structuredClone(state);
                changeFirst(copy.players.find((p) => p.steamId === 'P1'));
                receive(copy);
            });
        }
        const deltas = host.network.packetStats.deltasSent;
        await broadcastFrames(1);
        expect(host.network.packetStats.deltasSent).toBe(deltas + 1);
        expect(peer._attackSeq).toBe(packet.payload.attackSeq);
        expect(local.boardGrid).toEqual(before);
        expect(player.garbageQueue.entries).toEqual([]);
        if (change) change(packet.payload, player, peer);
        delayed.serialized = JSON.stringify(packet);
        const queueBefore = structuredClone(player.garbageQueue.entries);
        const insert = vi.fn();
        const off = onMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, insert);
        try {
            wire.pending.push(delayed, delayed);
            wire.drain();
            expect(local.boardGrid).toEqual(before);
            expect(player.garbageQueue.entries).toEqual(queueBefore);
            player.garbageQueue.entries.length = 0;
            if (agree) {
                // A frame agreeing with our own board ends the mismatch.
                // A later discrepancy cannot reuse that earlier attack.
                const receive = peer.syncFromHost.bind(peer);
                vi.spyOn(peer, 'syncFromHost').mockImplementationOnce((state) => {
                    const copy = structuredClone(state);
                    copy.players.find((p) => p.steamId === 'P1').grid = structuredClone(before);
                    receive(copy);
                });
                await broadcastFrames(1);
                expect(peer._desyncCount).toBe(0);
                await broadcastFrames(1);
                expect(peer._desyncCount).toBe(1);
            }
            await broadcastFrames(1);
            expect(local.boardGrid).toEqual(change || changeFirst || agree ? before : remote.boardGrid);
            expect(local.currentPiece).toBe(falling);
            expect(player.garbageQueue.entries).toEqual([]);
            if (!change && !changeFirst && !agree) {
                await broadcastFrames(4);
                expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
                expect(insert).toHaveBeenCalledExactlyOnceWith(
                    expect.objectContaining({ steamId: 'P1', linesInserted: 2 }),
                );
            } else expect(insert).not.toHaveBeenCalled();
        } finally {
            off();
        }
    });

    async function queueCrossing() {
        const { host, peers: [peer], wire } = session;
        await startSessionMatch(vi, session);
        host.sendGarbageAttack(triple());
        host.broadcastGameState();
        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        await vi.advanceTimersByTimeAsync(200);
        wire.drain();
        await step(vi, wire, 400);
        const player = peer.getLocalPlayer();
        const local = player.gameState;
        const authoritative = host.players.get('P1').gameState;
        expect(local.piecesPlaced).toEqual(authoritative.piecesPlaced);
        expect(local.boardGrid.flat().filter(Boolean)).toHaveLength(4);
        expect(authoritative.boardGrid.flat().filter(Boolean)).toHaveLength(22);
        expect(player.garbageQueue.entries).toHaveLength(2);
        return {
            host, peer, player, local, authoritative, wire,
        };
    }

    it('keeps movement live when the last pending burst exactly accounts for the lifted well', async () => {
        const {
            peer, player, local, authoritative, wire,
        } = await queueCrossing();
        const { currentPiece, dropCounter, nextPieces } = local;
        const insert = vi.fn();
        const off = onMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, insert);
        try {
            await broadcastFrames(6);
            expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
            expect(local.boardGrid).toEqual(authoritative.boardGrid);
            expect(local.currentPiece).toBe(currentPiece);
            expect(local.nextPieces).toBe(nextPieces);
            expect(local.dropCounter).toBe(dropCounter);
            expect(player.garbageQueue.entries).toEqual([]);
            expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
                steamId: 'P1', isLocal: true, linesInserted: 2,
            }));
            peer.sendInput('move', { direction: -1 });
            expect(local.currentPiece.x).toBe(authoritative.currentPiece.x - 1);
        } finally {
            off();
        }
    });

    it.each([
        ['a move and a rotation', null],
        ['a missing command', (history) => { history.pop(); }],
        ['a repeated sequence', (history) => { history.at(-1).seq -= 1; }],
        ['an earlier placement', (history) => { history.at(-1).data.placement -= 1; }],
        ['a drop', (history) => { history.at(-1).type = 'drop'; }],
        ['a different move', (history) => { history.at(-1).data.direction = 1; }],
    ])('verifies a late lift with %s still in flight', async (_, change) => {
        const {
            host, peer, local, authoritative, wire,
        } = await queueCrossing();
        const state = structuredClone(host.buildStateSnapshot());
        state.snapshotSeq += 1;
        const view = state.players.find((p) => p.steamId === 'P1');
        const remotePose = structuredClone(view.currentPiece);
        peer.sendInput('rotate', { direction: 'right' });
        peer.sendInput('move', { direction: -1 });
        expect(peer.inputSequence - view.lastInputSeq).toBe(2);
        if (change) change(peer.inputHistory);
        const pose = structuredClone(local.currentPiece);
        const history = structuredClone(peer.inputHistory);
        const before = structuredClone(local.boardGrid);
        const verdict = checkPeerBoardAgreement(peer, state, Date.now());
        expect(verdict).toBe(change ? 'differ' : 'agree');
        expect(local.boardGrid).toEqual(change ? before : authoritative.boardGrid);
        expect(local.currentPiece).toEqual(pose);
        expect(view.currentPiece).toEqual(remotePose);
        expect(peer.inputHistory).toEqual(history);
        if (!change) {
            peer.flushInputBatch();
            wire.drain();
            await broadcastFrames(6);
            expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
            expect(local.boardGrid).toEqual(authoritative.boardGrid);
            expect(authoritative.currentPiece).toMatchObject({ x: pose.x, rotation: pose.rotation });
            expect(peer.inputHistory).toEqual([]);
        }
    });

    it.each([
        ['hole', ({ player }) => { player.garbageQueue.entries[0].holeMask ^= 2; }],
        ['attacker colour', ({ player }) => { player.garbageQueue.entries[0].color = '#337766'; }],
        ['split body', ({ view }) => { view.grid[23].find(Boolean).id = 'split'; }],
        ['joined bodies', ({ view }) => { view.grid[23].find(Boolean).id = view.grid[20].find(Boolean).id; }],
        ['later input', ({ view }) => { view.lastInputSeq -= 1; }],
        ['rotation', ({ view }) => { view.currentPiece.rotation += 1; }],
        ['random cursor', ({ view }) => { view.pieceCursor += 1; }],
        ['level clock', ({ view }) => { view.linesUntilNextLevel -= 1; }],
        ['fractional position', ({ view }) => { view.currentPiece.y = 0.5; }],
        ['impossible height', ({ view }) => { view.currentPiece.y = -10000; }],
        ['missing height', ({ view }) => { delete view.currentPiece.y; }],
        ['invalid local height', ({ local }) => { local.currentPiece.y = NaN; }],
        ['ground contact', ({ local }) => { local.currentPiece.y = 21; }],
        ['older snapshot', ({ peer, state }) => { state.snapshotSeq = peer.snapshotSeq; }],
        ['earlier round', ({ state }) => { state.roundGeneration -= 1; }],
        ['different host epoch', ({ peer }) => { peer.migrationEpoch += 1; }],
        ['previous life', ({ state, player }) => {
            player._respawnFence = { roundGeneration: state.roundGeneration, snapshotSeq: state.snapshotSeq };
        }],
    ])('leaves prediction untouched on a mismatched %s', async (_, change) => {
        const crossing = await queueCrossing();
        const { peer, host, local } = crossing;
        const state = structuredClone(host.buildStateSnapshot());
        state.snapshotSeq += 1;
        const view = state.players.find((p) => p.steamId === 'P1');
        change({ ...crossing, view, state });
        const before = structuredClone([local.lockedPieces, local.boardGrid, local.currentPiece]);
        expect(checkPeerBoardAgreement(peer, state, Date.now())).not.toBe('agree');
        expect([local.lockedPieces, local.boardGrid, local.currentPiece]).toEqual(before);
    });

    it('spends only the earlier burst when the host has already queued another', async () => {
        const {
            host, peer, player, local, authoritative, wire,
        } = await queueCrossing();
        const falling = local.currentPiece;
        expect(player.garbageQueue.entries.map((e) => e.attackSeq)).toEqual([1, 1]);
        // Even identical holes and colors belong to different attacks.
        host.sendGarbageAttack(triple());
        await broadcastFrames(5);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        expect(local.boardGrid).toEqual(authoritative.boardGrid);
        expect(local.currentPiece).toBe(falling);
        expect(player.garbageQueue.entries.map((e) => e.attackSeq)).toEqual([2, 2]);
        expect(host.players.get('P1').garbageQueue.getTotalLines()).toBe(2);

        peer.sendInput('drop', { type: 'hard' });
        peer.flushInputBatch();
        wire.drain();
        await step(vi, wire, 240);
        await broadcastFrames(5);
        expect(player.garbageQueue.entries).toEqual([]);
        expect(host.players.get('P1').garbageQueue.entries).toEqual([]);
        expect(local.boardGrid).toEqual(authoritative.boardGrid);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    });

    it.each([
        ['retained attack', (rows, old) => rows.unshift(...old)],
        ['out-of-order row', (rows) => { rows[1].attackSeq = 1; }],
        ['different round', (rows) => { rows[0].attackId = 'r0-a2'; }],
        ['no sequence', (rows) => { delete rows[0].attackSeq; }],
        ['unfinished burst', (rows) => { rows[1].isLastInBurst = false; }],
        ['incomplete old burst', (_, old) => { old[1].isLastInBurst = false; }],
        ['unannounced sequence', (_, old, state) => { state.attackSeq = old[0].attackSeq; }],
        ['different holes', (_, old) => { old[0].holeMask ^= 2; }],
    ])('refuses a replacement queue with %s', async (_, change) => {
        const {
            host, peer, player, local,
        } = await queueCrossing();
        host.sendGarbageAttack(triple());
        const state = structuredClone(host.buildStateSnapshot());
        state.snapshotSeq += 1;
        const view = state.players.find((p) => p.steamId === 'P1');
        expect(view.garbageEntries.map((e) => e.attackSeq)).toEqual([2, 2]);
        change(view.garbageEntries, player.garbageQueue.entries, state);
        const before = structuredClone([local.boardGrid, local.lockedPieces, player.garbageQueue.entries]);
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
        expect([local.boardGrid, local.lockedPieces, player.garbageQueue.entries]).toEqual(before);
    });

    it('uses exact recovery when the queued holes cannot explain the host board', async () => {
        const {
            player, wire, local, authoritative,
        } = await queueCrossing();
        player.garbageQueue.entries[0].holeMask ^= 4;
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(1);
        expect(local.boardGrid).toEqual(authoritative.boardGrid);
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

describe('hot potato handoff', () => {
    it('never counts time before the pass when a fixed tick has an older frame sample', async () => {
        const { host } = session;
        host.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        const router = host.attackRouter;
        router.rebaseHotPotatoClock(7000.25);
        expect(router.updateHotPotato(6980.5)).toBeNull();
        expect(router.updateHotPotato(8999.75)).toBeNull();
        expect(host.hotPotatoState.waitMs).toBe(1);
        expect(router.updateHotPotato(9000.25)?.type).toBe('take');
    });

    it.each([
        [false, 0], [false, 3600000], [false, -3600000],
        [true, 0], [true, 3600000], [true, -3600000],
    ])('holds for two elapsed seconds with fixed ticks %s and a %i ms wall change', async (fixed, jump) => {
        const { host, peers: [peer], wire } = session;
        host.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        const untilPass = host.matchStartTime + 2000 - Date.now();
        host.hotPotatoState.order = ['P1', 'H0'];
        const loop = host.unifiedLoop;
        try {
            host.unifiedLoop = { updatePlayersFixedTick: vi.fn() };
            host._fixedTickEnabled = fixed;
            host.configureUnifiedLoopCallbacks();
            vi.setSystemTime(Date.now() + jump);
            await vi.advanceTimersByTimeAsync(untilPass - 20);
            host.unifiedLoop.onUpdate(performance.now(), 50);
            wire.drain();
            expect(host._fixedTickEnabled).toBe(fixed);
            expect(host.hotPotatoState.waitMs).toBe(20);
            expect(host.hotPotatoState.holder).toBeNull();
            await vi.advanceTimersByTimeAsync(20);
            host.unifiedLoop.onUpdate(performance.now(), 20);
            wire.drain();
            expect(host.hotPotatoState.holder).toBe('P1');
            expect(peer.hotPotatoState.holder).toBe('P1');
        } finally {
            host.unifiedLoop = loop;
        }
    });

    async function setUpHolder() {
        const { host, peers: [peer], wire } = session;
        Object.assign(host.matchConfig, { attackStyle: 'hot_potato', hotPotato: true });
        await startSessionMatch(vi, session);
        await vi.advanceTimersByTimeAsync(host.matchStartTime + 2000 - Date.now());
        host.hotPotatoState.order = ['P1', 'H0'];
        host.attackRouter.updateHotPotato();
        wire.drain();
        expect(peer.hotPotatoState.holder).toBe('P1');
        host.sendGarbageAttack(triple());
        host.broadcastGameState();
        wire.drain();
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
    }

    it('counts the first two seconds from the actual start of play', async () => {
        const { host, wire } = session;
        host.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        const first = host.matchStartTime + 2000;
        expect(Date.now()).toBeLessThan(first);
        expect(host.attackRouter.updateHotPotato()).toBeNull();
        await vi.advanceTimersByTimeAsync(first - 1 - Date.now());
        expect(host.attackRouter.updateHotPotato()).toBeNull();
        await vi.advanceTimersByTimeAsync(1);
        expect(host.attackRouter.updateHotPotato()?.type).toBe('take');
        wire.drain();
    });

    it.each(['same host', 'successor'])('waits two seconds from the pass on the %s', async (owner) => {
        disposeSession(session);
        session = await buildSession(vi);
        const { host, peers: [next, peer], wire } = session;
        for (const game of [host, next, peer]) game.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        await vi.advanceTimersByTimeAsync(host.matchStartTime + 2000 - Date.now());
        host.hotPotatoState.order = ['P1', 'P2', 'H0'];
        expect(host.attackRouter.updateHotPotato()?.team).toBe('P1');
        wire.drain();
        await vi.advanceTimersByTimeAsync(1800);
        next.sendGarbageAttack(triple());
        wire.drain();
        expect(next.hotPotatoState.holder).toBeNull();
        const authority = owner === 'successor' ? next : host;
        if (authority === next) {
            host.network.leaveLobby();
            wire.drain();
        }
        expect(authority.isHost).toBe(true);
        await vi.advanceTimersByTimeAsync(16);
        expect(authority.attackRouter.updateHotPotato()).toBeNull();
        expect(authority.hotPotatoState.waitMs).toBe(1984);
        await vi.advanceTimersByTimeAsync(1984);
        expect(authority.attackRouter.updateHotPotato()?.team).toBe('P2');
        wire.drain();
        expect(peer.hotPotatoState.holder).toBe('P2');
    });

    it.each(['a keyframe', 'a delta', 'election'])('repairs a missed holder after %s', async (kind) => {
        disposeSession(session);
        session = await buildSession(vi);
        const { host, peers: [next, peer], wire } = session;
        for (const game of [host, next, peer]) game.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        await vi.advanceTimersByTimeAsync(host.matchStartTime + 1965 - Date.now());
        host.hotPotatoState.order = ['P2', 'P1', 'H0'];
        host.attackRouter.updateHotPotato();
        host.broadcastGameState();
        wire.drain();
        await vi.advanceTimersByTimeAsync(35);
        expect(host.attackRouter.updateHotPotato()?.team).toBe('P2');
        const lost = wire.pending.find((e) => e.targetId === 'P1'
            && JSON.parse(e.serialized).msgType === MessageTypes.GAME_POTATO_UPDATE);
        expect(lost).toBeDefined();
        wire.pending = wire.pending.filter((e) => e !== lost);
        wire.drain();
        expect(next.hotPotatoState.holder).toBeNull();
        expect(peer.hotPotatoState.holder).toBe('P2');
        if (kind === 'election') {
            // The follower sees a newer turn from the lost host than the
            // successor. The new authority must still settle both clients.
            host.attackRouter.routeAttack('P2', triple());
            wire.pending = wire.pending.filter((e) => e.targetId !== 'P1');
            wire.drain();
            expect(peer.hotPotatoState.generation).toBe(3);
        } else {
            if (kind === 'a keyframe') host.network.lastKeyframeSnapshot = null;
            const update = vi.fn();
            const off = onMultiplayerEvent(MULTIPLAYER_EVENTS.HOT_POTATO_UPDATED, update);
            try {
                await broadcastFrames(2);
                expect(next.hotPotatoState).toEqual(host.hotPotatoState);
                expect(update).toHaveBeenCalledOnce();
                expect(update.mock.calls[0][0].state.holder).toBe('P2');
            } finally {
                off();
            }
        }
        host.network.leaveLobby();
        wire.drain();
        expect(next.isHost).toBe(true);
        await vi.advanceTimersByTimeAsync(50);
        next.attackRouter.updateHotPotato();
        next.broadcastGameState();
        wire.drain();
        expect(peer.hotPotatoState).toEqual(next.hotPotatoState);
        expect(peer.hotPotatoState.holder).toBe('P2');
        next.sendGarbageAttack(triple());
        await vi.advanceTimersByTimeAsync(50);
        next.broadcastGameState();
        wire.drain();
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
    });

    it('continues a partially spent handoff, target and turn order after promotion', async () => {
        disposeSession(session);
        session = await buildSession(vi);
        const { host, peers: [next, peer], wire } = session;
        for (const game of [host, next, peer]) game.matchConfig.hotPotato = true;
        await startSessionMatch(vi, session);
        await vi.advanceTimersByTimeAsync(host.matchStartTime + 2000 - Date.now());
        host.hotPotatoState.order = ['P1', 'P2', 'H0'];
        host.attackRouter.updateHotPotato();
        wire.drain();
        next.sendGarbageAttack(triple());
        wire.drain();
        host.broadcastGameState();
        wire.drain();
        await vi.advanceTimersByTimeAsync(725);
        host.attackRouter.updateHotPotato();
        host.broadcastGameState();
        wire.drain();
        expect(next.hotPotatoState).toMatchObject({
            waitMs: 1275, lastHolder: 'P1', targets: { P1: 3 }, order: ['P2', 'H0'],
        });
        host.network.leaveLobby();
        wire.drain();
        expect(next.isHost).toBe(true);
        await vi.advanceTimersByTimeAsync(1274);
        expect(next.attackRouter.updateHotPotato()).toBeNull();
        await vi.advanceTimersByTimeAsync(1);
        expect(next.attackRouter.updateHotPotato()?.team).toBe('P2');
    });

    it('drops pending rows immediately, even when a pre-pass frame arrives later', async () => {
        await setUpHolder();
        const { host, peers: [peer], wire } = session;
        await vi.advanceTimersByTimeAsync(35);
        host.broadcastGameState();
        const older = wire.pending.splice(0);
        expect(older.length).toBeGreaterThan(0);
        peer.sendGarbageAttack(triple());
        wire.drain();
        expect(host.players.get('P1').garbageQueue.isEmpty()).toBe(true);
        expect(peer.getLocalPlayer().garbageQueue.isEmpty()).toBe(true);
        wire.pending.push(...older);
        wire.drain();
        expect(peer.hotPotatoState.holder).toBeNull();
        expect(peer.getLocalPlayer().garbageQueue.isEmpty()).toBe(true);
    });

    it('keeps a later attack if that snapshot overtakes a pass', async () => {
        await setUpHolder();
        const { host, peers: [peer], wire } = session;
        host.attackRouter.routeAttack('P1', triple());
        host.attackRouter.updateHotPotato(performance.now() + 2100);
        host.sendGarbageAttack(triple());
        host.attackRouter.updateHotPotato(performance.now() + 4200);
        expect(host.hotPotatoState.holder).toBe('P1');
        host.sendGarbageAttack({ ...triple(), depth: 2, totalLines: 2 });
        const delayed = wire.pending.splice(0);
        await vi.advanceTimersByTimeAsync(35);
        host.broadcastGameState();
        wire.drain();
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
        wire.pending.push(...delayed);
        wire.drain();
        expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
        expect(peer.hotPotatoState.generation).toBe(host.hotPotatoState.generation);
    });

    it('does not clear new attacks or roll back the holder on repeated or delayed passes', async () => {
        await setUpHolder();
        const { host, peers: [peer], wire } = session;
        const older = structuredClone(host.hotPotatoState);
        const { snapshotSeq } = host;
        peer.sendGarbageAttack(triple());
        wire.drain();
        const pass = {
            event: { type: 'pass', team: 'P1' },
            roundGeneration: host.roundGeneration,
            state: structuredClone(host.hotPotatoState),
            snapshotSeq,
        };
        const local = peer.getLocalPlayer();
        const clear = vi.spyOn(local.garbageQueue, 'clear');
        host.network.broadcastToAll(MessageTypes.GAME_POTATO_UPDATE, pass);
        host.network.broadcastToAll(MessageTypes.GAME_POTATO_UPDATE, { ...pass, event: null, state: older });
        wire.drain();
        expect(clear).not.toHaveBeenCalled();
        expect(peer.hotPotatoState.holder).toBeNull();
        expect(peer.hotPotatoState.generation).toBe(pass.state.generation);
    });
});

describe('the peer clears and spawns before the host reply', () => {
    it.each([
        ['full', 3, 0],
        ['partial', 2, 1],
        ['disabled', 3, 2],
        ['below-minimum', 2, 2],
        ['pass', 3, 0],
        ['short-of-target', 2, 2],
        ['crowd', 3, 1],
    ])('%s counter keeps the right rows and holes without a resync', async (style, depth, rows) => {
        if (style === 'crowd') {
            disposeSession(session);
            session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3', 'P4'] });
        }
        const { host, peers: [peer], wire } = session;
        const potato = style === 'pass' || style === 'short-of-target';
        Object.assign(host.matchConfig, {
            garbageCancellation: style === 'disabled' ? 'disabled' : 'full',
            minAttackLines: style === 'below-minimum' ? 3 : 2,
            hotPotato: potato,
        });
        await startSessionMatch(vi, session);
        if (potato) {
            await vi.advanceTimersByTimeAsync(host.matchStartTime + 2000 - Date.now());
            host.hotPotatoState.order = ['P1', 'H0'];
            host.attackRouter.updateHotPotato();
            wire.drain();
        }
        host.sendGarbageAttack(triple());
        await broadcastFrames(1);
        const local = peer.getLocalPlayer();
        const copy = host.players.get('P1');
        expect(local.garbageQueue.getTotalLines()).toBe(2);

        const callbacks = peer.buildLocalPredictionCallbacks('P1');
        if (style === 'crowd') {
            const remote = host.buildRemotePlayerCallbacks('P1');
            for (let i = 0; i < 3; i++) {
                callbacks.onPieceLock(local.gameState.currentPiece);
                remote.onPieceLock(copy.gameState.currentPiece);
            }
        }
        // A pre-counter frame can be on the wire when the clear and spawn happen.
        host.broadcastGameState();
        callbacks.onGarbageReady({ ...triple(), depth, totalLines: depth });
        local.gameState.currentPiece = null;
        callbacks.spawnPiece();
        expect(local.gameState.boardGrid.flat().filter(Boolean)).toHaveLength(rows * 9);
        wire.drain();
        expect(local.garbageQueue.isEmpty()).toBe(true);
        expect(copy.garbageQueue.getTotalLines()).toBe(rows);

        copy.gameState.currentPiece = null;
        host._spawnNextPieceForPlayer('P1');
        await broadcastFrames(6);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
        const cells = (board) => board.boardGrid.map((line) => line.map((cell) => cell?.color ?? null));
        expect(cells(local.gameState)).toEqual(cells(copy.gameState));
        expect(local.crowdStamps).toBe(copy.crowdStamps);
        expect(peer._peerConsumedBursts.size).toBe(0);
    });
});
