import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { replaceActivePiece } from '../../src/core/active-piece.js';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { applyGarbage, restoreBoardState, spawnPiece } from '../../src/core/game.js';
import { bitsToColumns, columnsToMask } from '../../src/core/garbage.js';
import { predictLocalCounter } from '../../src/core/multiplayer/ffa/garbage-insert.js';
import { VERSUS_GARBAGE_OPTIONS } from '../../src/core/multiplayer/versus-rules.js';
import { rememberLateAttack } from '../../src/core/multiplayer/ffa/late-garbage.js';
import { checkPeerBoardAgreement } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { piecePool } from '../../src/utils/object-pool.js';
import { advanceFrames, dropAtColumn, startPlaying } from './helpers/session-play.js';
import { buildSession, disposeSession, installSessionDom } from './helpers/session-wire.js';

let session;
let host;
let peer;
let seat;
let local;
let remote;

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
    ({ host, peers: [peer] } = session);
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' });
    seat = host.players.get('P1');
    remote = seat.gameState;
    local = peer.getLocalPlayer().gameState;
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function rows(attackerId, attackSeq, holeMasks) {
    return holeMasks.map((holeMask, lineIndex) => ({
        type: 'line',
        attackId: `r1-a${attackSeq}`,
        attackSeq,
        attackerId,
        lineIndex,
        holeMask,
        variant: 'normal',
        color: host.players.get(attackerId).color,
        isLastInBurst: lineIndex === holeMasks.length - 1,
    }));
}

function frame() {
    const state = structuredClone(host.buildStateSnapshot());
    state.snapshotSeq = Math.max(state.snapshotSeq, peer.snapshotSeq) + 1;
    return state;
}

const view = (state) => state.players.find((player) => player.steamId === 'P1');

function notice(from, targets, attackSeq, mask) {
    return {
        from: host.localPlayerId,
        data: {
            from,
            targets,
            targetCount: targets.length,
            attackSeq,
            attackId: `r1-a${attackSeq}`,
            roundGeneration: 1,
            migrationEpoch: 0,
            lineMasks: [mask],
            totalLines: 1,
        },
    };
}

async function crossedDrop(change, echoFirst) {
    // The host spends an incoming row before receiving our drop. Our
    // own outgoing burst is the next global sequence, not a second row.
    session.wire.dropOutgoing = host.localPlayerId;
    dropAtColumn(peer, 0);
    await vi.advanceTimersByTimeAsync(80);
    expect(local.piecesPlaced).toBe(2);
    applyGarbage(remote, rows('P2', 1, [16]), VERSUS_GARBAGE_OPTIONS);
    host._attackSeq = 2;
    const early = frame();
    const echo = notice('P1', ['H0', 'P2', 'P3'], 2, 512);
    change?.(echo, early);
    rememberLateAttack(peer, notice('P2', ['P1'], 1, 16));
    if (echoFirst) rememberLateAttack(peer, echo);
    peer.syncFromHost(early);
    if (!echoFirst) rememberLateAttack(peer, echo);
    expect(local.boardGrid.at(-1)[0].type).toBe('O');
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(remote.piecesPlaced).toBe(2);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    return frame();
}

it.each([true, false])('keeps only the incoming row across a hard drop, self echo first %s', async (first) => {
    const state = await crossedDrop(null, first);
    const { currentPiece, dropCounter } = local;
    const record = vi.spyOn(peer, '_recordNetEvent');
    for (let i = 0; i < 2; i++) {
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('agree');
        expect(local.boardGrid).toEqual(remote.boardGrid);
        expect(local.currentPiece).toBe(currentPiece);
        expect(local.dropCounter).toBe(dropCounter);
    }
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
});

it.each([
    ['a missing echo', (echo) => { delete echo.data; }],
    ['wrong sequence', (echo) => { echo.data.attackSeq = 3; echo.data.attackId = 'r1-a3'; }],
    ['wrong sender', (echo) => { echo.from = 'P3'; }],
    ['wrong epoch', (echo) => { echo.data.migrationEpoch++; }],
    ['other attack', (echo) => { echo.data.from = 'P3'; }],
    ['self targeted', (echo) => { echo.data.targets[0] = 'P1'; }],
    ['conflicting lift', (_, early) => { view(early).grid.at(-1)[0].color = '#123456'; }],
])('keeps the normal resync path for a crossed drop with %s', async (_, change) => {
    const state = await crossedDrop(change);
    const before = structuredClone(local.boardGrid);
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(local.boardGrid).toEqual(before);
    expect(peer.network.packetStats.resyncRequestsSent).toBe(1);
    session.wire.dropOutgoing = null;
    session.wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_READY);
    expect(peer.resyncInputFrozen).toBe(true);
    session.wire.drain();
    expect(peer.resyncInputFrozen).toBe(false);
});

it.each([true, false])('keeps an earlier confirmed lift, self echo first %s', async (first) => {
    const state = await crossedDrop((_, early) => { early.attackSeq = 1; }, first);
    const { currentPiece, dropCounter } = local;
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(peer._desyncCount).toBe(0);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.score).toBe(remote.score);
    expect(local.lines).toBe(remote.lines);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    session.wire.dropOutgoing = null;
    dropAtColumn(peer, 4);
    await advanceFrames(vi, session.wire, 800);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['no echo', (echo) => { delete echo.data; }],
    ['a gap before the echo', (echo) => { echo.data.attackSeq = 3; echo.data.attackId = 'r1-a3'; }],
    ['an unrelated echo', (echo) => { echo.data.from = 'P3'; }],
    ['a different round', (echo) => { echo.data.roundGeneration++; }],
    ['a different host epoch', (echo) => { echo.data.migrationEpoch++; }],
    ['an incorrect sender', (echo) => { echo.from = 'P2'; }],
    ['a different target', (echo) => { echo.data.targets[0] = 'P1'; }],
    ['a conflicting colour', (_, early) => { view(early).grid.at(-1)[0].color = '#123456'; }],
    ['a different hole', (_, early) => { view(early).grid.at(-1)[0] = null; }],
    ['a later queue', null, () => { peer.getLocalPlayer().garbageQueue.enqueue(rows('P3', 1, [1])); }],
    ['a later input', null, () => { peer.sendInput('move', { direction: 1 }); }],
    ['a new life', null, () => { peer.getLocalPlayer()._respawnSeq++; }],
])('requires exact recovery after an earlier lift with %s', async (_, change, after) => {
    const state = await crossedDrop((echo, early) => {
        early.attackSeq = 1;
        change?.(echo, early);
    }, false);
    after?.();
    const before = structuredClone(local.boardGrid);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).toHaveBeenCalledTimes(1);
    expect(record.mock.calls.some(([name]) => name === 'late_garbage_applied')).toBe(false);
    expect(local.boardGrid).toEqual(before);
});

async function crossedCascade() {
    const columns = [8, 8, 6, 2, 0, 8, 5, 1, 6, 4, 4];
    await columns.reduce((before, x) => before.then(() => {
        dropAtColumn(peer, x);
        return advanceFrames(vi, session.wire, 400);
    }), Promise.resolve());
    session.wire.dropOutgoing = host.localPlayerId;
    dropAtColumn(peer, 0);
    await vi.advanceTimersByTimeAsync(660);
    session.wire.drain();
    expect(remote.isProcessingPhysics).toBe(true);
    host._attackSeq += 2;
    seat.garbageQueue.enqueue([
        ...rows('P2', host._attackSeq - 1, [1, 1, 1]),
        ...rows('P3', host._attackSeq, [1, 1, 1]),
    ]);
    // Advance to the tail of the second wave without delivering snapshots.
    await vi.advanceTimersByTimeAsync(384);
    expect(local.piecesPlaced).toBe(13);
    expect(remote.piecesPlaced).toBe(12);
    expect(remote.lines).toBe(2);
    expect(remote.boardGrid).toEqual(local.boardGrid);
    peer.sendInput('rotate', { direction: 'right' });
    peer.sendInput('move', { direction: 1 });
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(6);
    return frame();
}

it('predicts a missed lift before the next drop and spends the queue once', async () => {
    const state = await crossedCascade();
    const { currentPiece, dropCounter } = local;
    const cursor = local.randomGenerator.getState();
    const pool = piecePool.active.size;
    const record = vi.spyOn(peer, '_recordNetEvent');
    peer.syncFromHost(state);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(peer._peerConsumedBursts.size).toBe(6);
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(piecePool.active.size).toBe(pool);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.randomGenerator.getState()).toBe(cursor);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(224);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    peer.syncFromHost(frame());
    expect(peer._peerConsumedBursts.size).toBe(0);
    dropAtColumn(peer, 5);
    session.wire.drain();
    await advanceFrames(vi, session.wire, 720);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(remote.piecesPlaced).toBe(14);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lines).toBe(remote.lines);
    expect(local.score).toBe(remote.score);
});

it.each([
    ['a newer authority', (_, state) => { state.migrationEpoch++; }],
    ['a changed hole', (v) => { v.garbageEntries[0].holeMask = 16; }],
    ['a partial burst', (v) => { v.garbageEntries.at(-1).isLastInBurst = false; }],
    ['a pending drop', (v) => { v.interruptedClear.hardDrop = true; }],
    ['a different first wave', (v) => { v.interruptedClear.grid.at(-1).fill(null); }],
    ['a different final body', (v) => { v.grid.at(-1).fill(null); }],
    ['a different cursor', (v) => { v.pieceCursor++; }],
    ['a different preview', (v) => { v.nextPieces[2] = 'other'; }],
    ['an unaccounted tap', (v) => { v.lastInputSeq--; }],
    ['a busy local board', () => { local.isProcessingPhysics = true; }],
    ['full cancellation', () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('defers a possible missed lift with %s', async (_, change) => {
    const state = await crossedCascade();
    change(view(state), state);
    const before = structuredClone(local.boardGrid);
    const history = structuredClone(peer.inputHistory);
    const pool = piecePool.active.size;
    const cursor = local.randomGenerator.getState();
    expect(checkPeerBoardAgreement(peer, state, Date.now())).toBeNull();
    expect(local.boardGrid).toEqual(before);
    expect(peer._peerConsumedBursts.size).toBe(0);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(6);
    expect(local.randomGenerator.getState()).toBe(cursor);
    expect(piecePool.active.size).toBe(pool);
    expect(peer.inputHistory).toEqual(history);
});

async function splitSettle() {
    // Drop an O through the gap. After the double, the stack at x=3
    // fills the first hole. The cell at x=1 can fill the second.
    for (const board of [local, remote]) {
        const base = [
            [1, 1, 1, 1, 0, 0, 1, 1, 1, 1],
            [1, 1, 1, 1, 0, 0, 1, 1, 1, 1],
        ];
        const lockedPieces = [[0, 22, base], [3, 20, [[1], [1]]], [1, 21, [[1]]]].map(([x, y, shape], i) => ({
            x, y, shape, pieceId: `setup-${i}`, type: 'I', shapeKey: 'I', color: '#00ffff',
        }));
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [64]));
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
    // Keep host snapshots on the wire and deliver the second attack only to the host.
    session.wire.dropOutgoing = host.localPlayerId;
    host._attackSeq = 2;
    seat.garbageQueue.enqueue(rows('P3', 2, [256]));
    const sent = vi.spyOn(host.network, 'broadcastToAll');
    dropAtColumn(peer, 4);
    await vi.advanceTimersByTimeAsync(144);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(200);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 3, score: 875 });
    expect(remote).toMatchObject({ piecesPlaced: 1, lines: 2, score: 600 });
    expect([...peer._peerConsumedBursts]).toEqual(['r1-a1:0']);
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
    peer.sendInput('rotate', { direction: 'right' });
    peer.sendInput('move', { direction: 1 });
    const state = frame();
    // The host finishes and its reliable attack reaches us before this delayed frame.
    await vi.advanceTimersByTimeAsync(80);
    expect(remote).toMatchObject({ piecesPlaced: 2, lines: 4, score: 1370 });
    const data = sent.mock.calls.find(([name]) => name === MessageTypes.GAME_GARBAGE_SENT)?.[1];
    expect(data).toMatchObject({ attackId: 'r1-a3', from: 'P1', lineMasks: [64] });
    return { state, echo: { from: host.localPlayerId, data } };
}

it('replays a split settle once before the next drop and retains the live controls', async () => {
    const { state, echo } = await splitSettle();
    const { currentPiece, dropCounter } = local;
    const pose = structuredClone(currentPiece);
    const cursor = local.randomGenerator.getState();
    const history = structuredClone(peer.inputHistory);
    const record = vi.spyOn(peer, '_recordNetEvent');
    rememberLateAttack(peer, echo);
    rememberLateAttack(peer, echo);
    expect(local.lines).toBe(3);
    peer.syncFromHost(state);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lines).toBe(remote.lines);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.score).toBe(remote.score);
    expect(local.linesUntilNextLevel).toBe(remote.linesUntilNextLevel);
    expect(peer._peerConsumedBursts.size).toBe(2);
    peer.syncFromHost({ ...state, snapshotSeq: state.snapshotSeq + 1 });
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.currentPiece).toEqual(pose);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.randomGenerator.getState()).toBe(cursor);
    expect(peer.inputHistory).toEqual(history);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toEqual([
        ['late_garbage_applied', { lines: 1, placement: 2 }],
    ]);
    peer.syncFromHost(frame());
    expect(peer._peerConsumedBursts.size).toBe(0);
    dropAtColumn(peer, 5);
    await advanceFrames(vi, session.wire, 720);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(local.lines).toBe(remote.lines);
    expect(peer.network.packetStats.resyncRequestsSent).toBe(0);
});

it.each([
    ['no counter', (echo) => { delete echo.data; }],
    ['another sender', (echo) => { echo.from = 'P3'; }],
    ['a stale counter', (echo) => { echo.data.migrationEpoch--; }],
    ['a cancelled counter', (echo) => { echo.data.cancelledLines++; }],
    ['another counter hole', (echo) => { echo.data.lineMasks = [256]; }],
    ['conflicting counters', (echo) => {
        rememberLateAttack(peer, echo);
        echo.data.lineMasks = [256];
        rememberLateAttack(peer, echo);
        echo.data.lineMasks = [64];
    }],
    ['a different spent hole', (_, v) => { v.garbageEntries[0].holeMask = 16; }],
    ['a different pending hole', (_, v) => { v.garbageEntries[1].holeMask = 16; }],
    ['a different sender colour', (_, v) => { v.garbageEntries[0].color = '#123456'; }],
    ['a missing attack', (_, v) => { v.garbageEntries.shift(); v.garbagePending--; }],
    ['a different previous clear', (_, v) => { v.interruptedClear.grid.at(-1).fill(null); }],
    ['a different settled well', (_, v) => { v.grid.at(-1).fill(null); }],
    ['a different host score', (_, v) => { v.score++; }],
    ['a different local score', () => { local.score++; }],
    ['different local counts', () => { local.lineClearCounts[1]++; }],
    ['a different cursor', (_, v) => { v.pieceCursor++; }],
    ['a missing command', () => { peer.inputHistory.pop(); }],
    ['a new life', () => { peer.getLocalPlayer()._respawnSeq = 10; }],
    ['a busy board', () => { local.isProcessingPhysics = true; }],
    ['a buffered hard drop', () => { local._deferredHardDrop = true; }],
    ['different attack rules', () => { peer.matchConfig.minAttackLines = 3; }],
    ['level progression', () => { local.disableLevelProgression = false; }],
])('leaves a split settle untouched with %s', async (_, change) => {
    const { state, echo } = await splitSettle();
    change(echo, view(state));
    const capture = () => ({
        grid: local.boardGrid,
        locked: local.lockedPieces,
        lines: local.lines,
        score: local.score,
        counts: local.lineClearCounts,
        next: local.linesUntilNextLevel,
        piece: local.currentPiece,
        clock: local.dropCounter,
        cursor: local.randomGenerator.getState(),
        history: peer.inputHistory,
        consumed: [...peer._peerConsumedBursts],
        pending: peer.getLocalPlayer().garbageQueue.entries,
        active: piecePool.active.size,
    });
    const before = structuredClone(capture());
    const record = vi.spyOn(peer, '_recordNetEvent');
    rememberLateAttack(peer, echo);
    expect(checkPeerBoardAgreement(peer, state, Date.now())).toBeNull();
    expect(capture()).toEqual(before);
    expect(record.mock.calls.some(([name]) => name === 'late_garbage_applied')).toBe(false);
});

async function crossedFlash(column = 5) {
    // Drop through the two left holes while the host inserts four rows.
    // The incoming rows finish one line independently of our own double.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [remote, local]) {
        const base = [Array(8).fill(1), Array(8).fill(1)];
        const lockedPieces = [[column, 20, [[1], [1]]], [2, 22, base]].map(([x, y, shape], i) => ({
            x, y, shape, pieceId: `setup-${i}`, type: 'I', shapeKey: 'I', color: '#00ffff',
        }));
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 2;
    seat.garbageQueue.enqueue([...rows('P2', 1, [6]), ...rows('H0', 2, [1, 1, 1])]);
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(4);
    host.insertPendingGarbage('P1');
    expect(remote).toMatchObject({ lines: 1, score: 275 });
    dropAtColumn(peer, 0);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ lines: 2, score: 600, isProcessingPhysics: true });
    return frame();
}

it('reconciles an incoming clear across a hard drop only after the flash finishes', async () => {
    const state = await crossedFlash();
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    const flash = structuredClone(local.boardGrid);
    const pending = structuredClone(peer.inputHistory);
    peer.syncFromHost(state);
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(local.boardGrid).toEqual(flash);
    expect(local).toMatchObject({ lines: 2, score: 600, isProcessingPhysics: true });
    expect(peer.inputHistory).toEqual(pending);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(recover).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(220);
    expect(local).toMatchObject({ lines: 3, score: 875, piecesPlaced: 2 });
    expect(peer.inputHistory).toEqual(pending);

    session.wire.drain();
    await vi.advanceTimersByTimeAsync(320);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(remote).toMatchObject({ lines: 3, score: 875, piecesPlaced: 2 });
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.comboState.holeMask).toEqual(remote.comboState.holeMask);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = null;
    dropAtColumn(peer, 3);
    await advanceFrames(vi, session.wire, 800);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['a missing attack', () => { peer.getLocalPlayer().garbageQueue.entries.shift(); }],
    ['a changed hole', () => { peer.getLocalPlayer().garbageQueue.entries[0].holeMask = 32; }],
    ['a changed colour', (v) => { v.grid.at(-1)[0].color = '#123456'; }],
    ['another settled well', (v) => { v.grid.at(-2)[2] = null; }],
    ['incorrect credit', (v) => { v.score++; }],
    ['a different piece cursor', (v) => { v.pieceCursor++; }],
    ['a missing move', () => { peer.inputHistory.splice(-2, 1); }],
    ['a blocked move', (v) => { v.currentPiece.x = 2; }],
    ['a different drop', () => { peer.inputHistory.at(-1).data.placement++; }],
    ['a buffered input', () => { local.inputQueue = [{ type: 'move', direction: 1 }]; }],
    ['an incomplete burst', () => { peer.getLocalPlayer().garbageQueue.entries.at(-1).isLastInBurst = false; }],
    ['a different cancellation rule', () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('retains exact recovery during the flash with %s', async (_, change) => {
    const state = await crossedFlash();
    const recover = vi.spyOn(peer, '_requestResync');
    change(view(state));
    const flash = structuredClone(local.boardGrid);
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(local.boardGrid).toEqual(flash);
    expect(local).toMatchObject({ lines: 2, score: 600, isProcessingPhysics: true });
    expect(recover).toHaveBeenCalledTimes(1);
});

it.each([
    ['a new round', () => { peer.roundGeneration++; }],
    ['a new life', () => { peer.getLocalPlayer()._respawnSeq = 10; }],
    ['a migration', () => { peer.migrationEpoch++; }],
    ['an exact replacement', () => { local.boardGrid = structuredClone(local.boardGrid); }],
    ['a correction to the score', () => { local.score++; }],
])('discards the pending repair after %s', async (_, change) => {
    const state = await crossedFlash();
    const record = vi.spyOn(peer, '_recordNetEvent');
    peer.syncFromHost(state);
    expect(peer._desyncCount).toBe(0);
    change();
    await vi.advanceTimersByTimeAsync(220);
    expect(local).toMatchObject({ lines: 2, piecesPlaced: 2 });
    expect(record.mock.calls.some(([name]) => name === 'late_garbage_applied')).toBe(false);
});

it('requires recovery when the same incoming rows cause a second wave under the drop', async () => {
    // At x=9 the two surviving cells fall into two garbage holes. The
    // final cells alone look right in both orders, but the attacks differ.
    const state = await crossedFlash(9);
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).toHaveBeenCalledTimes(1);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(800);
    expect(local).toMatchObject({ lines: 2, score: 600 });
    expect(remote).toMatchObject({ lines: 5, score: 1645 });
    expect(remote.comboState.complexity).toBe(2);
});

async function splitAcrossDrop(change) {
    // The guest drops before seeing the second attack. The first burst
    // clears two lines. The host spends both bursts before that same drop.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [local, remote]) {
        const lockedPieces = [8, 9].map((x) => ({
            x, y: 22, shape: [[1], [1]], pieceId: `setup-${x}`, type: 'I', shapeKey: 'I', color: '#00ffff',
        }));
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [1, 1, 768, 1]));
    peer.syncFromHost(frame());
    const warning = notice('P3', ['P1'], 2, 1);
    change?.(warning);
    rememberLateAttack(peer, warning);
    dropAtColumn(peer, 2);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 2, score: 600 });
    host._attackSeq = 2;
    seat.garbageQueue.enqueue(rows('P3', 2, [1]));
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
    const sent = vi.spyOn(host.network, 'broadcastToAll');
    host.insertPendingGarbage('P1');
    expect(remote).toMatchObject({ piecesPlaced: 1, lines: 2, score: 550 });
    expect(host._attackSeq).toBe(3);
    const data = sent.mock.calls.find(([name]) => name === MessageTypes.GAME_GARBAGE_SENT)?.[1];
    expect(data).toMatchObject({ attackId: 'r1-a3', from: 'P1', lineMasks: [1] });
    rememberLateAttack(peer, { from: host.localPlayerId, data });
    return frame();
}

it('keeps the last row of a split burst when a hard drop passed the host settle', async () => {
    const first = await splitAcrossDrop();
    const recover = vi.spyOn(peer, '_requestResync');
    const record = vi.spyOn(peer, '_recordNetEvent');
    const { currentPiece, dropCounter } = local;
    const history = structuredClone(peer.inputHistory);
    const cursor = local.randomGenerator.getState();
    const pool = piecePool.active.size;
    peer.syncFromHost(first);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(peer._desyncCount).toBe(0);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.randomGenerator.getState()).toBe(cursor);
    expect(peer.inputHistory).toEqual(history);
    expect(piecePool.active.size).toBe(pool);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.score).toBe(remote.score);
    expect(local.lines).toBe(remote.lines);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
});

it.each([
    ['no early notice', (msg) => { delete msg.data; }],
    ['a conflicting hole', (msg) => { msg.data.lineMasks = [512]; }],
    ['a different attacker', (msg) => { msg.data.from = 'H0'; }],
    ['a stale notice', (msg) => { msg.data.migrationEpoch++; }],
    ['a non-host notice', (msg) => { msg.from = 'P3'; }],
    ['a broken attack sequence', null, () => { peer.getLocalPlayer().garbageQueue.entries[0].attackSeq++; }],
    ['an incomplete first burst', null, () => { peer._peerConsumedBursts.delete('r1-a1:1'); }],
    ['an unspent row', null, (v) => { v.garbagePending = 1; }],
    ['another spawn', null, (v) => { v.pieceCursor++; }],
    ['a different host position', null, (v) => { v.currentPiece.x++; }],
    ['a different body partition', null, (v) => { v.grid.at(-1)[0].id = 'different'; }],
    ['a wrong garbage colour', null, (v) => { v.grid.at(-1)[0].color = '#112233'; }],
    ['a different sender credit', null, (v) => { v.score++; }],
    ['different clear counts', null, () => { local.lineClearCounts[2]++; }],
    ['a gap in the input history', null, () => { peer.inputHistory.splice(-2, 1); }],
    ['a drop on another piece', null, () => { peer.inputHistory.at(-1).data.placement++; }],
    ['an extra movement', null, () => { peer.sendInput('move', { direction: 1 }); }],
    ['a new life', null, () => { peer.getLocalPlayer()._respawnSeq++; }],
    ['a buffered input', null, () => { local.inputQueue = [{ type: 'move', direction: 1 }]; }],
    ['cancellation enabled', null, () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('requires full recovery for a split burst across a drop with %s', async (_, warning, change) => {
    const state = await splitAcrossDrop(warning);
    const recover = vi.spyOn(peer, '_requestResync');
    change?.(view(state));
    const capture = () => ({
        grid: local.boardGrid,
        score: local.score,
        lines: local.lines,
        cursor: local.randomGenerator.getState(),
        counts: local.lineClearCounts,
        history: peer.inputHistory,
        piece: local.currentPiece,
        pool: piecePool.active.size,
    });
    const before = structuredClone(capture());
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(capture()).toEqual(before);
});

async function liftedSingle(column = 0) {
    // The host raised the stack before receiving the hard drop. The guest
    // has already locked the O and is still flashing the completed row.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [local, remote]) {
        const lockedPieces = [column === 4 ? 0 : 2, 6].map((x) => ({
            x, y: 23, shape: [[1, 1, 1, 1]], pieceId: x + 10, type: 'I', shapeKey: 'I', color: '#00ffff',
        }));
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [1]));
    peer.syncFromHost(frame());
    host.insertPendingGarbage('P1');
    expect(remote).toMatchObject({ score: 0, lines: 0 });
    dropAtColumn(peer, column);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ isProcessingPhysics: true, score: 325, lines: 1 });
    return frame();
}

it.each([0, 4])('lifts a single in column %s after the flash without losing input or adding credit', async (x) => {
    const state = await liftedSingle(x);
    const flash = structuredClone(local.boardGrid);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(local.boardGrid).toEqual(flash);
    expect(local.isProcessingPhysics).toBe(true);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(300);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toEqual([
        ['late_garbage_applied', { placement: 1, lines: 1 }],
    ]);
    expect(local).toMatchObject({ score: 325, lines: 1, piecesPlaced: 2 });
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.comboState.holeMask).toEqual(remote.comboState.holeMask);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = null;
    dropAtColumn(peer, 4);
    await advanceFrames(vi, session.wire, 800);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['a merged body', (v) => { v.grid.at(-2)[2].id = v.grid.at(-1)[2].id; }],
    ['a split body', (v) => { v.grid.at(-2)[2].id = 'other'; }],
    ['a changed colour', (v) => { v.grid.at(-1)[2].color = '#123456'; }],
    ['an acknowledged drop', (v) => { v.lastInputSeq = peer.inputSequence; }],
    ['a missing tap', () => { peer.inputHistory.splice(-2, 1); }],
    ['a non-horizontal tap', () => { peer.inputHistory.at(-2).type = 'drop'; }],
    ['an extra incoming row', () => { peer.getLocalPlayer().garbageQueue.enqueue(rows('P3', 2, [1])); }],
    ['a wrong hole', () => { peer.getLocalPlayer().garbageQueue.entries[0].holeMask = 64; }],
    ['unexpected line credit', (v) => { v.lines++; }],
    ['a different level boundary', (v) => { v.linesUntilNextLevel--; }],
    ['a different random draw', (v) => { v.pieceCursor++; }],
    ['an altered flash', () => { local.boardGrid.at(-1)[3] = null; }],
    ['a twist', () => { local.comboState.twist = true; }],
    ['an interrupted clear', (v) => { v.interruptedClear = {}; }],
])('requires exact recovery instead of lifting a single with %s', async (_, change) => {
    const state = await liftedSingle();
    const recover = vi.spyOn(peer, '_requestResync');
    change(view(state));
    const flash = structuredClone(local.boardGrid);
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(local.boardGrid).toEqual(flash);
    expect(local).toMatchObject({ lines: 1, score: 325, isProcessingPhysics: true });
    expect(recover).toHaveBeenCalledTimes(1);
});

it('keeps new incoming rows separate while a single line is flashing', async () => {
    const state = await liftedSingle();
    peer.syncFromHost(state);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const pending = rows('P3', 2, [8, 8]);
    host._attackSeq = 2;
    seat.garbageQueue.enqueue(pending);
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.entries).toMatchObject(pending);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(300);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toEqual([
        ['late_garbage_applied', { placement: 1, lines: 1 }],
    ]);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lines).toBe(remote.lines);
    expect(local.score).toBe(remote.score);
});

async function liftedBeforeDrop(column = 0) {
    // The guest already dealt its next piece. The host can still insert a
    // known attack just before receiving the previous piece's hard drop.
    session.wire.dropOutgoing = host.localPlayerId;
    dropAtColumn(peer, column);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 0, score: 50 });
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [1, 1]));
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(2);
    host.insertPendingGarbage('P1');
    expect(remote).toMatchObject({ piecesPlaced: 1, lines: 0, score: 0 });
    return frame();
}

it.each([0, 4])('replays a rigid lift before the pending hard drop in column %s', async (x) => {
    const state = await liftedBeforeDrop(x);
    const { currentPiece, dropCounter } = local;
    const history = structuredClone(peer.inputHistory);
    const pool = piecePool.active.size;
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(peer._desyncCount).toBe(0);
    expect(peer.inputHistory).toEqual(history);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(piecePool.active.size).toBe(pool);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toEqual([
        ['late_garbage_applied', { placement: 2, lines: 2 }],
    ]);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(local.lines).toBe(remote.lines);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = null;
    dropAtColumn(peer, 4);
    await advanceFrames(vi, session.wire, 800);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['a missing move', () => { peer.inputHistory.splice(-2, 1); }],
    ['a mismatched drop', () => { peer.inputHistory.at(-1).data.placement++; }],
    ['a different final pose', () => { local.currentPiece.x++; }],
    ['a later input', () => { peer.sendInput('move', { direction: 1 }); }],
    ['a buffered input', () => { local.inputQueue = [{ type: 'move', direction: -1 }]; }],
    ['a changed queue', () => { peer.getLocalPlayer().garbageQueue.entries[0].holeMask = 32; }],
    ['a missing row', () => { peer.getLocalPlayer().garbageQueue.entries.shift(); }],
    ['a newer attack', (_, state) => { state.attackSeq++; }],
    ['a different attacker', () => { peer.getLocalPlayer().garbageQueue.entries.at(-1).attackerId = 'P3'; }],
    ['a changed colour', (v) => { v.grid.at(-1)[0].color = '#123456'; }],
    ['a split body', (v) => { v.grid.at(-1)[1].id = 'split'; }],
    ['a changed preview tail', (v) => { v.nextPieces[v.nextPieces.length - 1] = 'unknown'; }],
    ['a changed score', () => { local.score++; }],
    ['a changed piece cursor', (v) => { v.pieceCursor++; }],
    ['a prior consumption', () => { peer._peerConsumedBursts.add('r1-a1:0'); }],
    ['a different level policy', () => { local.disableLevelProgression = false; }],
    ['a different cancellation rule', () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('requires full recovery for a rigid lift before the drop with %s', async (_, change) => {
    const state = await liftedBeforeDrop();
    change(view(state), state);
    const recover = vi.spyOn(peer, '_requestResync');
    const before = structuredClone(local.boardGrid);
    const pool = piecePool.active.size;
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(local.boardGrid).toEqual(before);
    expect(piecePool.active.size).toBe(pool);
    expect(recover).toHaveBeenCalledTimes(1);
});

async function skippedLift({ steer = true, send = true, masks = [8, 8] } = {}) {
    // Drop a T before seeing any queued row. The host already inserted
    // both rows and has not seen the rotation, taps or drop.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [local, remote]) {
        replaceActivePiece(board);
        board.nextPieces[0] = 'T';
        spawnPiece(board);
    }
    peer.syncFromHost(frame());
    expect(peer.sendInput('rotate', { direction: 'right' })).toBe(true);
    if (steer) {
        expect(peer.sendInput('move', { direction: 1 })).toBe(true);
        expect(peer.sendInput('move', { direction: 1 })).toBe(true);
    }
    expect(peer.sendInput('drop', { type: 'hard' })).toBe(true);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ piecesPlaced: 3, score: 50, lines: 0 });
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [8, 8]));
    host.insertPendingGarbage('P1');
    const attack = notice('P2', ['P1'], 1, 8);
    Object.assign(attack.data, { lineMasks: masks, totalLines: masks.length });
    if (send) rememberLateAttack(peer, attack);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    return frame();
}

it('replays a witnessed lift across a steered T drop before any queued snapshot', async () => {
    const state = await skippedLift();
    const { currentPiece, dropCounter } = local;
    const history = structuredClone(peer.inputHistory);
    const pool = piecePool.active.size;
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(peer._desyncCount).toBe(0);
    expect(peer.inputHistory).toEqual(history);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(piecePool.active.size).toBe(pool);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.comboState.twist).toBe(false);
    expect(remote.comboState.twist).toBe(false);
    expect(local.score).toBe(remote.score);
    expect(local.lines).toBe(remote.lines);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
});

it.each([
    ['no reliable notice', { send: false }],
    ['a possible T twist', { steer: false }],
    ['an incomplete notice', { masks: [8] }],
    ['a conflicting hole', { masks: [8, 16] }],
    ['a later attack', {}, (_, state) => { state.attackSeq++; }],
    ['a replacement host', {}, () => { peer.network.hostSteamId = 'P3'; }],
    ['a new life', {}, () => { peer.getLocalPlayer()._respawnSeq++; }],
    ['an extra movement', {}, () => { peer.sendInput('move', { direction: -1 }); }],
    ['an earlier consumption', {}, () => { peer._peerConsumedBursts.add('r1-a1:0'); }],
    ['an altered body', {}, (v) => { v.grid.at(-1)[1].id = 'split'; }],
    ['a conflicting colour', {}, (v) => { v.grid.at(-1)[1].color = '#123456'; }],
    ['a lost steering command', {}, () => { peer.inputHistory.splice(-2, 1); }],
    ['a different score', {}, (v) => { v.score++; }],
    ['a different deal', {}, (v) => { v.pieceCursor++; }],
    ['a changed cancellation rule', {}, () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('keeps exact recovery for a skipped lift with %s', async (_, options, change) => {
    const state = await skippedLift(options);
    change?.(view(state), state);
    const before = structuredClone(local.boardGrid);
    const history = structuredClone(peer.inputHistory);
    const rng = local.randomGenerator.getState();
    const pool = piecePool.active.size;
    const recover = vi.spyOn(peer, '_requestResync');
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(local.boardGrid).toEqual(before);
    expect(peer.inputHistory).toEqual(history);
    expect(local.randomGenerator.getState()).toBe(rng);
    expect(piecePool.active.size).toBe(pool);
    expect(recover).toHaveBeenCalledOnce();
});

it('never replays a rigid lift for an unknown piece sequence', async () => {
    const state = await liftedBeforeDrop();
    view(state).nextPieces[1] = 'unknown';
    const before = structuredClone(local.boardGrid);
    const queue = structuredClone(peer.getLocalPlayer().garbageQueue.entries);
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBeNull();
    }
    expect(local.boardGrid).toEqual(before);
    expect(peer.getLocalPlayer().garbageQueue.entries).toEqual(queue);
    expect(peer._desyncCount).toBe(0);
});

async function sharedHole(change) {
    // The lone cell falls through the common hole and clears the bottom
    // row. Both sides earn a single. Only the host still has the first row.
    for (const board of [local, remote]) {
        const lockedPieces = [{
            x: 0, y: 23, shape: [[1]], pieceId: 'loose', type: 'I', shapeKey: 'I', color: '#00ffff',
        }];
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [512]));
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = host.localPlayerId;
    dropAtColumn(peer, 4);
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 1 });
    expect([...peer._peerConsumedBursts]).toEqual(['r1-a1:0']);
    host._attackSeq = 2;
    seat.garbageQueue.enqueue(rows('P3', 2, [512]));
    peer.syncFromHost(frame());
    const proof = frame();
    change?.(view(proof));
    peer.syncFromHost(proof);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(remote).toMatchObject({ piecesPlaced: 2, lines: 1, score: local.score });
    expect(remote.boardGrid.at(-1)[9].color).toBe(host.players.get('P2').color);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    return frame();
}

it('retains only the surviving first row after two attacks with the same hole', async () => {
    const state = await sharedHole();
    const recover = vi.spyOn(peer, '_requestResync');
    const { currentPiece, score, dropCounter } = local;
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(peer._desyncCount).toBe(0);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.score).toBe(score);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    expect(peer._peerConsumedBursts.size).toBe(0);
    dropAtColumn(peer, 6);
    await advanceFrames(vi, session.wire, 720);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(remote.piecesPlaced).toBe(3);
    expect(local.piecesPlaced).toBe(3);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
});

it.each([
    ['a missing first row', (v) => { v.garbageEntries.shift(); v.garbagePending--; }],
    ['a different hole', (v) => { v.garbageEntries[0].holeMask = 32; }],
    ['a different first colour', (v) => { v.garbageEntries[0].color = '#111111'; }],
    ['a broken queue boundary', (v) => { v.garbageEntries[0].isLastInBurst = false; }],
    ['a prior board mismatch', (v) => { v.grid.at(-1)[0] = null; }],
    ['an unconfirmed drop', null, (v) => { v.lastInputSeq--; }],
    ['a different surviving colour', null, (v) => { v.grid.at(-1)[9].color = '#000000'; }],
    ['a broken body', null, (v) => { v.grid.at(-1)[9].id = 'separate'; }],
    ['a different score', null, (v) => { v.score++; }],
    ['a new movement', null, () => { peer.sendInput('move', { direction: 1 }); }],
    ['a new life', null, () => { peer.getLocalPlayer()._respawnSeq++; }],
    ['a replacement host', null, () => { peer.network.hostSteamId = 'P3'; }],
    ['a cancelled burst', null, () => { peer._peerConsumedBursts.clear(); }],
    ['a buffered move', null, () => { local.inputQueue = [{ type: 'move', direction: 1 }]; }],
    ['an intervening snapshot', null, () => { peer.snapshotSeq++; }],
    ['cancellation enabled', null, () => { peer.matchConfig.garbageCancellation = 'full'; }],
])('falls back on a shared hole with %s', async (_, before, after) => {
    const state = await sharedHole(before);
    const recover = vi.spyOn(peer, '_requestResync');
    after?.(view(state));
    const capture = () => ({
        grid: local.boardGrid,
        counts: local.lineClearCounts,
        score: local.score,
        history: peer.inputHistory,
        cursor: local.randomGenerator.getState(),
        piece: local.currentPiece,
        pool: piecePool.active.size,
    });
    const initial = structuredClone(capture());
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(capture()).toEqual(initial);
});

async function liftedChain(change, withCounter = true) {
    // The O completes row 22. A loose cell drops through the vacated
    // column into the bottom gap, clearing a second line after gravity.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [local, remote]) {
        const lockedPieces = [[1, 23, 9], [0, 22, 4], [6, 22, 4], [0, 21, 1]].map(([x, y, w], i) => ({
            x, y, shape: [Array(w).fill(1)], pieceId: 10 + i, type: 'I', shapeKey: 'I', color: '#00ffff',
        }));
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [1]));
    peer.syncFromHost(frame());
    dropAtColumn(peer, 4);
    await vi.advanceTimersByTimeAsync(64);
    expect(local).toMatchObject({ isProcessingPhysics: true, score: 325, lines: 1 });
    const echo = notice('P1', ['H0', 'P2'], 2, 512);
    if (withCounter) {
        change?.(echo);
        rememberLateAttack(peer, echo);
        host._attackSeq = 2;
        peer.syncFromHost(frame());
    }
    host.insertPendingGarbage('P1');
    expect(remote).toMatchObject({ score: 0, lines: 0 });
    return frame();
}

it.each([true, false])('keeps the lifted cascade across a hard drop with a counter %s', async (withCounter) => {
    const state = await liftedChain(null, withCounter);
    const flash = structuredClone(local.boardGrid);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const history = structuredClone(peer.inputHistory);
    const pool = piecePool.active.size;
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(local.boardGrid).toEqual(flash);
    expect(local.lines).toBe(1);
    expect(local.score).toBe(325);
    expect(peer.inputHistory).toEqual(history);
    expect(piecePool.active.size).toBe(pool);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(900);
    expect(remote.comboState.complexity).toBe(2);
    expect(local.comboState.holeMask).toEqual(remote.comboState.holeMask);
    expect(local.lines).toBe(2);
    expect(local.score).toBe(820);
    expect(local.score).toBe(remote.score);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    expect(local.linesUntilNextLevel).toBe(remote.linesUntilNextLevel);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = null;
    dropAtColumn(peer, 5);
    await advanceFrames(vi, session.wire, 720);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['a missing counter', (e) => { delete e.data; }],
    ['a different sender', (e) => { e.from = 'P3'; }],
    ['another source', (e) => { e.data.from = 'P2'; }],
    ['the wrong targets', (e) => { e.data.targets[0] = 'P1'; }],
    ['an old round', (e) => { e.data.roundGeneration--; }],
    ['another host epoch', (e) => { e.data.migrationEpoch++; }],
    ['another life', null, () => { peer.getLocalPlayer()._respawnSeq++; }],
    ['another attack', null, () => { peer.getLocalPlayer().garbageQueue.entries[0].holeMask = 2; }],
    ['a missing drop', null, () => { peer.inputHistory.pop(); }],
    ['an interrupted clear', null, (v) => { v.interruptedClear = {}; }],
    ['the wrong score', null, (v) => { v.score++; }],
    ['a different grid', null, (v) => { v.grid.at(-1)[1] = null; }],
    ['another credit boundary', null, () => { local.linesUntilNextLevel = 1; }],
    ['a buffered movement', null, () => { local.inputQueue = [{ type: 'move', direction: 1 }]; }],
])('leaves a lifted cascade untouched with %s', async (_, change, after) => {
    const state = await liftedChain(change);
    after?.(view(state));
    const recover = vi.spyOn(peer, '_requestResync');
    const capture = () => ({
        grid: local.boardGrid,
        score: local.score,
        lines: local.lines,
        counts: local.lineClearCounts,
        history: peer.inputHistory,
        cursor: local.randomGenerator.getState(),
        pool: piecePool.active.size,
    });
    const before = structuredClone(capture());
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(capture()).toEqual(before);
});

async function splitDouble() {
    // Drop an O through aligned holes. The peer has inserted one of the
    // attacks. The second arrives in time for the settle at the next spawn.
    session.wire.dropOutgoing = host.localPlayerId;
    for (const board of [local, remote]) {
        const lockedPieces = [{
            x: 5, y: 23, shape: [[1]], pieceId: 'base', type: 'I', shapeKey: 'I', color: '#00ffff',
        }];
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    const first = rows('P2', 1, [768]);
    const second = rows('P3', 2, [768]);
    applyGarbage(local, first, VERSUS_GARBAGE_OPTIONS);
    applyGarbage(remote, [...first, ...second], VERSUS_GARBAGE_OPTIONS);
    peer._attackSeq = 2;
    host._attackSeq = 2;
    peer.getLocalPlayer().garbageQueue.enqueue(second);
    dropAtColumn(peer, 0);
    await vi.advanceTimersByTimeAsync(320);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 2, lineClearCounts: { 1: 2, 2: 0 } });
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(48);
    expect(remote).toMatchObject({ piecesPlaced: 1, lines: 2, lineClearCounts: { 1: 0, 2: 1 } });
    expect(remote.score).toBe(local.score);
    const state = frame();
    expect(view(state).interruptedClear.firstLines).toBe(2);
    return state;
}

it('counts two predicted singles as one double only once on the same host clear', async () => {
    const state = await splitDouble();
    const recover = vi.spyOn(peer, '_requestResync');
    const {
        currentPiece, boardGrid, score, lines, dropCounter,
    } = local;
    const cursor = local.randomGenerator.getState();
    peer.syncFromHost(state);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    peer.syncFromHost(frame());
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.boardGrid).toBe(boardGrid);
    expect(local.score).toBe(score);
    expect(local.lines).toBe(lines);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.randomGenerator.getState()).toBe(cursor);
    await vi.advanceTimersByTimeAsync(300);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['a single', (v) => { v.interruptedClear.firstLines = 1; }],
    ['another placement', (v) => { v.piecesPlaced--; }],
    ['a different source', (v) => { v.interruptedClear.sourcePiece = 'L'; }],
    ['a different clear', (v) => { v.interruptedClear.sequence++; }],
    ['a broken row', (v) => { v.interruptedClear.grid.pop(); }],
    ['a different well', (v) => { v.grid.at(-1)[0] = null; }],
    ['a conflicting preview', (v) => { v.nextPieces[2] = 'X'; }],
    ['a mismatched score', (v) => { v.score++; }],
    ['a pending input', (v) => { v.lastInputSeq--; }],
    ['a new life', () => { peer.getLocalPlayer()._respawnSeq++; }],
    ['a different host', () => { peer.network.hostSteamId = 'P2'; }],
    ['an exact repair in progress', () => { peer.resyncInputFrozen = true; }],
    ['an already reconciled queue', () => { peer._peerConsumedBursts.clear(); }],
])('keeps the original single counts with %s', async (_, change) => {
    const state = await splitDouble();
    change(view(state));
    const before = structuredClone(local.lineClearCounts);
    peer.syncFromHost(state);
    expect(local.lineClearCounts).toEqual(before);
});

async function crossingBeforeTaps(change) {
    for (const board of [local, remote]) {
        const lockedPieces = [{
            x: 9, y: 23, shape: [[1]], pieceId: 'loose', type: 'I', shapeKey: 'I', color: '#00ffff',
        }];
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { grid, lockedPieces }, { adoptBoard: true });
    }
    host._attackSeq = 1;
    seat.garbageQueue.enqueue(rows('P2', 1, [1]));
    peer.syncFromHost(frame());
    session.wire.dropOutgoing = host.localPlayerId;
    peer.sendInput('rotate', { direction: 'left' });
    peer.sendInput('move', { direction: 1 });
    peer.sendInput('drop', { type: 'hard' });
    await vi.advanceTimersByTimeAsync(80);
    expect(local).toMatchObject({ piecesPlaced: 2, lines: 1 });
    expect([...peer._peerConsumedBursts]).toEqual(['r1-a1:0']);
    host._attackSeq = 2;
    seat.garbageQueue.enqueue(rows('P3', 2, [1]));
    const proof = frame();
    expect(view(proof).lastInputSeq).toBe(peer.inputSequence - 3);
    change?.(view(proof));
    peer.syncFromHost(proof);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(remote).toMatchObject({ piecesPlaced: 2, lines: 1, score: local.score });
    expect(remote.boardGrid.at(-1)[0].color).toBe(host.players.get('P2').color);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    return frame();
}

it('keeps the surviving row when one snapshot covers the taps before the drop', async () => {
    const state = await crossingBeforeTaps();
    const recover = vi.spyOn(peer, '_requestResync');
    const { currentPiece, score, dropCounter } = local;
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.score).toBe(score);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(peer._peerConsumedBursts.size).toBe(0);
    dropAtColumn(peer, 6);
    await advanceFrames(vi, session.wire, 720);
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
});

it.each([
    ['a missing tap', () => { peer.inputHistory.splice(-2, 1); }],
    ['a different placement', () => { peer.inputHistory.at(-2).data.placement++; }],
    ['a different landing', () => { peer.inputHistory.at(-2).data.direction = -1; }],
    ['an unknown rotation', () => { peer.inputHistory.at(-3).data.direction = 'unknown'; }],
    ['a missing sequence', () => { peer.inputHistory.at(-3).seq--; }],
    ['a different source pose', (v) => { v.currentPiece.x++; }],
    ['a contradictory row', (v) => { v.garbageEntries[1].holeMask = 32; }],
    ['a partial attack', (v) => { v.garbageEntries[1].lineIndex++; }],
    ['a mismatched attacker', (v) => { v.garbageEntries[0].attackerId = 'P3'; }],
    ['a non-line attack', (v) => { v.garbageEntries[0].type = 'blind'; }],
])('requires recovery for a shared-hole drop with %s', async (_, change) => {
    const state = await crossingBeforeTaps(change);
    const recover = vi.spyOn(peer, '_requestResync');
    const before = structuredClone(local.boardGrid);
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).toHaveBeenCalledTimes(1);
    expect(local.boardGrid).toEqual(before);
});

async function predictedCounter(change) {
    // At the end of the first clear the peer spends three rows and
    // reports four. The host inserted all three before the next deal.
    session.wire.dropOutgoing = host.localPlayerId;
    host.matchConfig.garbageCancellation = 'full';
    peer.matchConfig.garbageCancellation = 'full';
    const masks = [896, 4, 256, 1];
    const incoming = [...rows('P2', 1, [1, 1]), ...rows('P3', 2, [1])];
    peer._attackSeq = 2;
    peer.getLocalPlayer().garbageQueue.enqueue(incoming);
    for (const board of [local, remote]) replaceActivePiece(board);
    local.isProcessingPhysics = true;
    predictLocalCounter(peer, 'P1', {
        depth: 5, complexity: 3, holeMask: masks.map((bits) => columnsToMask(bitsToColumns(bits))),
    });
    local.isProcessingPhysics = false;
    expect(peer._peerConsumedBursts.size).toBe(3);
    expect(peer.getLocalPlayer().garbageQueue.entries).toHaveLength(0);
    applyGarbage(remote, incoming, VERSUS_GARBAGE_OPTIONS);
    for (const board of [local, remote]) spawnPiece(board);
    seat._lastReportedClear = { round: 1, placement: 1 };
    host._attackSeq = 3;
    peer.sendInput('move', { direction: -1 });
    peer.sendInput('drop', { type: 'hard' });
    await vi.advanceTimersByTimeAsync(80);
    expect(local.piecesPlaced).toBe(3);
    const before = frame();
    expect(view(before).piecesPlaced).toBe(2);
    expect(view(before).seat.reported).toBe(1);
    const echo = notice('P1', ['P2', 'P3'], 3, 1);
    Object.assign(echo.data, {
        rawLines: 4, cancelledLines: 0, totalLines: 4, lineMasks: masks,
    });
    change?.(echo, view(before));
    if (echo.data) rememberLateAttack(peer, echo);
    peer.syncFromHost(before);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    expect(remote.piecesPlaced).toBe(3);
    expect(remote.score).toBe(local.score);
    expect(remote.boardGrid).not.toEqual(local.boardGrid);
    return frame();
}

it('restores a predicted cancellation after the host proves both sides of the intervening drop', async () => {
    const state = await predictedCounter();
    const recover = vi.spyOn(peer, '_requestResync');
    const record = vi.spyOn(peer, '_recordNetEvent');
    const { currentPiece, score, dropCounter } = local;
    const cursor = local.randomGenerator.getState();
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(recover).not.toHaveBeenCalled();
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.score).toBe(score);
    expect(local.dropCounter).toBe(dropCounter);
    expect(local.randomGenerator.getState()).toBe(cursor);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    const order = (board) => board.lockedPieces.map((piece) => piece.pieceId);
    expect(order(local)).toEqual(order(remote));
    expect(local.lineClearCounts).toEqual(remote.lineClearCounts);
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    dropAtColumn(peer, 5);
    await advanceFrames(vi, session.wire, 160);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['no host notice', (echo) => { delete echo.data; }],
    ['a partial cancellation', (echo) => { echo.data.cancelledLines = 1; }],
    ['a different response', (echo) => { echo.data.lineMasks[2] = 4; }],
    ['a different attack', (echo) => { echo.data.attackSeq++; }],
    ['a different host', (echo) => { echo.from = 'P2'; }],
    ['a different clear', (_, v) => { v.seat.reported++; }],
    ['an incomplete first well', (_, v) => { v.grid.at(-1)[0] = null; }],
    ['a changed tap', () => { peer.inputHistory.at(-2).data.direction = 1; }],
    ['a forgotten row', () => { peer._peerConsumedBursts.clear(); }],
    ['a duplicate notice', (echo) => { rememberLateAttack(peer, echo); }],
    ['a different deal', (_, v) => { v.pieceCursor++; }],
    ['a stale migration', (echo) => { echo.data.migrationEpoch--; }],
    ['a pending drop', null, (v) => { v.lastInputSeq--; }],
    ['a changed color', null, (v) => { v.grid.at(-1)[0].color = '#aabbcc'; }],
    ['a new attack', null, (_, state) => { state.attackSeq++; }],
    ['a new life', null, () => { peer.getLocalPlayer()._respawnSeq++; }],
])('leaves a predicted cancellation to exact recovery with %s', async (_, prior, change) => {
    const state = await predictedCounter(prior);
    change?.(view(state), state);
    const before = structuredClone(local.boardGrid);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    peer.syncFromHost(frame());
    peer.syncFromHost(frame());
    expect(record.mock.calls.some(([name]) => name === 'late_garbage_applied')).toBe(false);
    expect(local.boardGrid).toEqual(before);
    expect(recover).toHaveBeenCalledTimes(1);
});

async function queuedBeforeEcho(change) {
    // No snapshot sampled the first piece. A reliable attack beats the
    // taps and drop, then our own attack echo overtakes the lifted board.
    session.wire.dropOutgoing = host.localPlayerId;
    peer._peerBoardHistory.clear();
    rememberLateAttack(peer, notice('P2', ['P1'], 1, 16));
    expect(peer._peerBoardHistory.compare(view(frame()))).toBeNull();
    dropAtColumn(peer, 0);
    await vi.advanceTimersByTimeAsync(80);
    expect(local.piecesPlaced).toBe(2);
    const echo = notice('P1', ['P2', 'P3'], 2, 512);
    Object.assign(echo.data, { rawLines: 1, cancelledLines: 0 });
    seat.garbageQueue.enqueue(rows('P2', 1, [16]));
    host._attackSeq = 2;
    change?.(echo);
    rememberLateAttack(peer, echo);
    peer.syncFromHost(frame());
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(1);
    host.insertPendingGarbage('P1');
    return frame();
}

it('replays a queued lift across a missing placement and our own attack echo once', async () => {
    const lifted = await queuedBeforeEcho();
    const { currentPiece, dropCounter } = local;
    const history = structuredClone(peer.inputHistory);
    const record = vi.spyOn(peer, '_recordNetEvent');
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(lifted);
    expect(local.boardGrid.at(-1)[0].type).toBe('GARBAGE');
    expect(peer.inputHistory).toEqual(history);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.dropCounter).toBe(dropCounter);
    expect(peer.getLocalPlayer().garbageQueue.getTotalLines()).toBe(0);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    for (let i = 0; i < 4; i++) peer.syncFromHost(frame());
    expect(seat.lastInputSeq).toBe(peer.inputSequence);
    expect(local.boardGrid).toEqual(remote.boardGrid);
    expect(local.score).toBe(remote.score);
    expect(local.nextPieces).toEqual(remote.nextPieces);
    expect(local.randomGenerator.getState()).toBe(remote.randomGenerator.getState());
    expect(record.mock.calls.filter(([name]) => name === 'late_garbage_applied')).toHaveLength(1);
    expect(recover).not.toHaveBeenCalled();
});

it.each([
    ['no echo', (echo) => { delete echo.data; }],
    ['the wrong epoch', (echo) => { echo.data.migrationEpoch++; }],
    ['a self-targeted echo', (echo) => { echo.data.targets[0] = 'P1'; }],
    ['a cancelled line', (echo) => { echo.data.cancelledLines++; }],
    ['an unrelated attack', (echo) => { echo.data.from = 'P3'; }],
    ['a different attacker', null, (row) => { row.attackerId = 'P3'; }],
    ['a changed hole', null, (row) => { row.holeMask = 32; }],
    ['a missing tap', null, () => { peer.inputHistory.splice(-2, 1); }],
    ['a conflicting body', null, (_, v) => { v.grid.at(-1)[1].id = 'split'; }],
    ['a changed preview', null, (_, v) => { v.nextPieces[2] = 'unknown'; }],
    ['another attack in flight', null, (_, v, frameData) => { frameData.attackSeq++; }],
])('keeps exact recovery for a queued lift across a missing placement with %s', async (_, editEcho, change) => {
    const state = await queuedBeforeEcho(editEcho);
    change?.(peer.getLocalPlayer().garbageQueue.entries[0], view(state), state);
    const before = structuredClone(local.boardGrid);
    const recover = vi.spyOn(peer, '_requestResync');
    peer.syncFromHost(state);
    expect(local.boardGrid).toEqual(before);
    session.wire.drain();
    await vi.advanceTimersByTimeAsync(80);
    for (let i = 0; i < 3; i++) peer.syncFromHost(frame());
    expect(recover).toHaveBeenCalled();
    expect(local.boardGrid).toEqual(before);
});
