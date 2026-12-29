import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { getGhostLandingY } from '../../src/core/game.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { advanceFrames, startPlaying } from './helpers/session-play.js';
import { buildSession, disposeSession, installSessionDom } from './helpers/session-wire.js';

let session;
let host;
let peer;
let seat;
const advance = (ms) => advanceFrames(vi, session.wire, ms);
const left = () => peer.sendInput('move', { direction: -1 });
const hard = () => peer.sendInput('drop', { type: 'hard' });

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    session = await buildSession(vi, { peerIds: ['P1'] });
    ({ host, peers: [peer] } = session);
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never', startLevel: 1 }, 1);
    seat = host.players.get('P1');
    for (const board of [seat.gameState, peer.getLocalPlayer().gameState]) {
        board.currentPiece.y = getGhostLandingY(board);
    }
    await advance(32);
    expect(seat.gameState).toMatchObject({ isGrounded: true, currentPiece: { type: 'O', x: 4 } });
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it('lands the last move before gravity locks, then consumes the reliable originals exactly once', async () => {
    const validate = vi.spyOn(host.inputValidator, 'validateInput');
    const record = vi.spyOn(host, '_recordNetEvent');
    peer.network.setNetworkImpairment({
        enabled: true, minDelayMs: 160, maxDelayMs: 160, reliableDelayMs: 370,
    });
    left();
    await advance(96);
    hard();
    await advance(144);
    expect(seat.lastInputSeq).toBe(0);
    await advance(32);
    expect(seat.lastInputSeq).toBe(2);
    await advance(960);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(seat.gameState.lockedPieces[0].x).toBe(3);
    expect(seat.gameState.score).toBe(50);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledWith('P1', 'move', expect.objectContaining({ seq: 1 }), expect.any(Number), {
        exempt: false,
    });
    expect(record.mock.calls.filter(([name]) => name === 'input_drop_original')).toHaveLength(2);
    expect(record.mock.calls.filter(([name]) => name === 'input_rejected')).toHaveLength(0);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
});

// Keep the actual serialized batches in flight. Let the test choose their
// delivery order without stopping the game clocks or altering either ACK.
async function inFlight(moves = 1) {
    for (let i = 0; i < moves; i++) peer.sendInput('move', { direction: i % 2 ? 1 : -1 });
    peer.flushInputBatch();
    await vi.advanceTimersByTimeAsync(96);
    hard();
    peer.flushInputBatch();
    const packets = session.wire.pending.map(({ serialized }) => JSON.parse(serialized))
        .filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH);
    const hint = packets.find((msg) => msg.channel === 1);
    const originals = packets.filter((msg) => msg.channel === 0);
    expect(originals).toHaveLength(2);
    return { hint, originals };
}

it('skips the acknowledged prefix and ignores both kinds of duplicate', async () => {
    const { hint, originals } = await inFlight();
    expect(hint.payload.inputs).toBeUndefined();
    const apply = vi.spyOn(host, 'processPlayerInput');
    host.network.handleMockP2PMessage(originals[0]);
    expect(seat.lastInputSeq).toBe(1);
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(2);
    host.processInputBatch('P1', hint.payload, Date.now());
    session.wire.drain();
    expect(apply).toHaveBeenCalledTimes(2);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
});

it('ignores a bounded suffix with a missing prefix until the original stream arrives', async () => {
    const { hint } = await inFlight(7);
    expect(hint.payload.dropHint).toHaveLength(6);
    expect(Buffer.byteLength(JSON.stringify(hint))).toBeLessThan(1200);
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(0);
    expect(seat.gameState.currentPiece.x).toBe(4);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    session.wire.drain();
    expect(seat.lastInputSeq).toBe(8);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
});

it('leaves host progress untouched across an invalid copy, rematch, handoff, rejoin or new life', async () => {
    const { hint: { payload } } = await inFlight();
    const [move, drop] = payload.dropHint;
    const apply = vi.spyOn(host, 'processPlayerInput');
    const receive = (fields) => host.processInputBatch('P1', { ...payload, ...fields }, Date.now());
    for (const fields of [
        { roundGeneration: payload.roundGeneration - 1 }, { migrationEpoch: payload.migrationEpoch + 1 },
        { handshakeNonce: 'previous-client' }, { life: payload.life + 1 },
        { placement: payload.placement - 1 }, { placement: payload.placement + 1 },
        { fixedTickGroupId: 1 }, { inputs: [] }, { dropHint: [null] },
        { dropHint: Array(7).fill(drop) }, { dropHint: [move] }, { dropHint: [drop] },
        { dropHint: [move, move, drop] }, { dropHint: [[1, 'move', 3, 0, 0, 0], drop] },
        { dropHint: [[1, 'drop', 'hard', 0, 0, 0], drop] },
    ]) receive(fields);
    host._fixedTickEnabled = true;
    receive({});
    host._fixedTickEnabled = false;
    seat.isDisconnected = true;
    receive({});
    seat.isDisconnected = false;
    expect(apply).not.toHaveBeenCalled();
    expect(seat.lastInputSeq).toBe(0);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    session.wire.drain();
    expect(apply).toHaveBeenCalledTimes(2);
    expect(seat.lastInputSeq).toBe(2);
});

it('does not send an extra packet when the move was promptly acknowledged', async () => {
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
    left();
    await advance(128);
    expect(peer.inputHistory).toHaveLength(0);
    hard();
    await advance(96);
    expect(send.mock.calls.some(([, type]) => type === MessageTypes.GAME_INPUT_BATCH)).toBe(false);
    expect(seat.lastInputSeq).toBe(2);
});

it.each(['lost', 'throw', 'recovery'])('keeps reliable delivery without a shortcut (%s)', async (mode) => {
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay').mockImplementation(() => {
        if (mode === 'throw') throw new Error('transport unavailable');
        return false;
    });
    if (mode === 'recovery') {
        left();
        await vi.advanceTimersByTimeAsync(96);
        hard();
        peer._ffaInputRecoveryStaged = true;
        peer.flushInputBatch();
    } else await inFlight();
    expect(send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_INPUT_BATCH))
        .toHaveLength(mode === 'recovery' ? 0 : 1);
    expect(peer.pendingInputs).toHaveLength(0);
    session.wire.drain();
    expect(seat.lastInputSeq).toBe(2);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
});

it('cannot move a new spawn or mask a stale rejection after the host locks first', async () => {
    const record = vi.spyOn(host, '_recordNetEvent');
    const { hint } = await inFlight();
    await vi.advanceTimersByTimeAsync(592);
    expect(seat.gameState.piecesPlaced).toBe(2);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([4]);
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(0);
    session.wire.drain();
    expect(seat.lastInputSeq).toBe(2);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([4]);
    expect(seat.gameState.currentPiece.x).toBe(4);
    expect(record.mock.calls.filter(([name, data]) => name === 'input_rejected' && data.reason === 'stale_placement'))
        .toHaveLength(2);
});
