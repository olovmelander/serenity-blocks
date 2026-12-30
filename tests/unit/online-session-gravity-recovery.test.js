import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { rebuildBoardGridFromPieces } from '../../src/core/board.js';
import { getGhostLandingY, restoreBoardState } from '../../src/core/game.js';
import { checkPeerBoardAgreement } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { advanceFrames, startPlaying } from './helpers/session-play.js';
import { buildSession, disposeSession, installSessionDom } from './helpers/session-wire.js';

let session;
let host;
let peer;
let seat;
let local;
const advance = (ms) => advanceFrames(vi, session.wire, ms);

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    session = await buildSession(vi, { peerIds: ['P1'] });
    ({ host, peers: [peer] } = session);
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1);
    seat = host.players.get('P1');
    local = peer.getLocalPlayer().gameState;
    // The O can fall two more rows after one step off this ledge.
    for (const board of [seat.gameState, local]) {
        const lockedPieces = [{
            type: 'O', shapeKey: 'O', shape: [[1, 1], [1, 1]], x: 5, y: 22, color: '#ffff00', pieceId: 'base',
        }];
        const grid = rebuildBoardGridFromPieces(lockedPieces);
        restoreBoardState(board, { lockedPieces, grid }, { adoptBoard: true });
        board.currentPiece.y = getGhostLandingY(board);
    }
    await advance(32);
    expect(local.currentPiece).toMatchObject({ type: 'O', x: 4, y: 20 });
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function stepAndDrop(steps = 1) {
    for (let i = 0; i < steps; i++) peer.sendInput('move', { direction: -1 });
    peer.sendInput('drop', { type: 'hard' });
    peer.flushInputBatch();
}

it('corrects the last lock from the host without interrupting the next piece or acknowledging late taps', async () => {
    const record = vi.spyOn(peer, '_recordNetEvent');
    peer.network.setNetworkImpairment({ enabled: true, minDelayMs: 960, maxDelayMs: 960 });
    stepAndDrop();
    await advance(160);
    expect(local.lockedPieces.at(-1)).toMatchObject({ x: 3, y: 22 });
    const piece = local.currentPiece;
    const history = structuredClone(peer.inputHistory);
    expect(history.map((i) => i.seq)).toEqual([1, 2]);
    await advance(576);
    expect(seat.gameState.lockedPieces.at(-1)).toMatchObject({ x: 4, y: 20 });
    expect(seat.lastInputSeq).toBe(0);
    expect(local.boardGrid).toEqual(seat.gameState.boardGrid);
    expect(local.lockedPieces).toEqual(seat.gameState.lockedPieces);
    expect(local.lastPlacedPieceX).toEqual(seat.gameState.lastPlacedPieceX);
    expect(local.comboState.manualColumns).toEqual(seat.gameState.comboState.manualColumns);
    expect(local.currentPiece).toBe(piece);
    expect(peer.inputHistory).toEqual(history);
    expect(peer.resyncInputFrozen).toBe(false);
    await advance(640);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.inputHistory).toEqual([]);
    expect(local.currentPiece).toBe(piece);
    expect(local.boardGrid).toEqual(seat.gameState.boardGrid);
    expect(record.mock.calls.filter(([name]) => name === 'late_lock_applied')).toHaveLength(1);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    const repairs = peer.getNetEventLogSnapshot().filter((e) => e.type === 'late_lock_applied');
    expect(repairs).toMatchObject([{
        gen: peer.roundGeneration, phase: 'playing', data: { placement: 2, shift: -1 },
    }]);
});

// Hold both transports so the real clocks settle each board independently.
async function crossedLock() {
    stepAndDrop(2);
    await vi.advanceTimersByTimeAsync(736);
    const state = structuredClone(host.buildStateSnapshot());
    state.snapshotSeq += 1;
    const view = state.players.find((p) => p.steamId === 'P1');
    expect(view.piecesPlaced).toBe(local.piecesPlaced);
    expect(view.lastInputSeq).toBe(0);
    expect(local.lockedPieces.at(-1)).toMatchObject({ x: 2, y: 22 });
    expect(seat.gameState.lockedPieces.at(-1)).toMatchObject({ x: 4, y: 20 });
    return { state, view };
}

it('verifies repeated taps, preserves the next fall and ignores a second copy', async () => {
    const { state } = await crossedLock();
    const { currentPiece, dropCounter, nextPieces } = local;
    const before = structuredClone(state);
    const record = vi.spyOn(peer, '_recordNetEvent');
    expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('agree');
    expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('agree');
    expect(state).toEqual(before);
    expect(local.boardGrid).toEqual(seat.gameState.boardGrid);
    expect(local.currentPiece).toBe(currentPiece);
    expect(local.nextPieces).toBe(nextPieces);
    expect(local.dropCounter).toBe(dropCounter);
    expect(record.mock.calls.filter(([name]) => name === 'late_lock_applied')).toHaveLength(1);
    expect(record.mock.calls.some(([name]) => name === 'late_garbage_applied')).toBe(false);
    peer.sendInput('move', { direction: 1 });
    expect(local.currentPiece.x).toBe(5);
});

it.each([
    ['missing tap', () => { peer.inputHistory.shift(); }],
    ['mixed directions', () => { peer.inputHistory[0].data.direction = 1; }],
    ['input gap', () => { peer.inputHistory[1].seq++; }],
    ['different placement', () => { peer.inputHistory[0].data.placement++; }],
    ['soft drop', () => { peer.inputHistory.at(-1).data.type = 'soft'; }],
    ['partially consumed shift', ({ view }) => { view.lastInputSeq = 1; }],
    ['changed older piece', ({ view }) => { view.grid[23][5].type = 'L'; }],
    ['split body', ({ view }) => { view.grid[20][4].id = 'split'; }],
    ['different preview', ({ view }) => { view.nextPieces[2] = 'other'; }],
    ['different generator', ({ view }) => { view.pieceCursor++; }],
    ['different score', ({ view }) => { view.score++; }],
    ['moved next piece', ({ view }) => { view.currentPiece.x++; }],
    ['local clear', () => { local.comboState.depth = 1; }],
    ['host clear', ({ view }) => { view.interruptedClear = {}; }],
    ['pending attack', ({ view }) => { view.garbageEntries = [{ type: 'line' }]; }],
    ['later attack', ({ state }) => { state.attackSeq++; }],
    ['old snapshot', ({ state }) => { state.snapshotSeq = peer.snapshotSeq; }],
    ['old round', ({ state }) => { state.roundGeneration--; }],
    ['host change', () => { peer.migrationEpoch++; }],
    ['new life', ({ state }) => {
        peer.getLocalPlayer()._respawnFence = {
            roundGeneration: state.roundGeneration, snapshotSeq: state.snapshotSeq,
        };
    }],
    ['active recovery', () => { peer.resyncInputFrozen = true; }],
    ['fixed clock', () => { peer._fixedTickEnabled = true; }],
])('preserves the local board (%s)', async (_, change) => {
    const crossing = await crossedLock();
    change(crossing);
    const evidence = () => [
        local.boardGrid, local.lockedPieces, local.currentPiece, local.comboState,
        local.lastPlacedPieceX, local.boardVersion, peer.inputHistory, crossing.state,
    ];
    const before = structuredClone(evidence());
    expect(checkPeerBoardAgreement(peer, crossing.state, Date.now())).not.toBe('agree');
    expect(evidence()).toEqual(before);
});

it('still requests exact recovery for an unexplained difference', async () => {
    const { state, view } = await crossedLock();
    const recover = vi.spyOn(peer, '_requestResync');
    view.grid[23][5].type = 'L';
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(local.lockedPieces.at(-1).x).toBe(2);
});

it('requires full recovery when the corrected stack would ground the falling piece', async () => {
    const { state, view } = await crossedLock();
    const landing = getGhostLandingY(seat.gameState);
    expect(getGhostLandingY(local)).toBeGreaterThan(landing);
    // The piece fits at this height on both boards. Only the host is
    // touching the stack, so the clock on the peer cannot stand in for it.
    view.currentPiece.y = landing;
    local.currentPiece.y = landing;
    const recover = vi.spyOn(peer, '_requestResync');
    for (let i = 0; i < 3; i++) {
        state.snapshotSeq++;
        expect(checkPeerBoardAgreement(peer, state, Date.now())).toBe('differ');
    }
    expect(recover).toHaveBeenCalledTimes(1);
    expect(local.lockedPieces.at(-1)).toMatchObject({ x: 2, y: 22 });
    expect(local.currentPiece.y).toBe(landing);
});
