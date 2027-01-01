import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { getGhostLandingY } from '../../src/core/game.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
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

function fastMoves(count = 3, interval = 120) {
    seat.gameState.dropInterval = interval;
    peer.getLocalPlayer().gameState.dropInterval = interval;
    for (let i = 0; i < count; i++) {
        left();
        peer.flushInputBatch();
    }
    const packets = session.wire.pending.map(({ serialized }) => JSON.parse(serialized))
        .filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH);
    return {
        hints: packets.filter((msg) => msg.channel === 1),
        originals: packets.filter((msg) => msg.channel === 0),
    };
}

it('delivers three movements before a delayed reliable stream at fast gravity', () => {
    const { hints, originals } = fastMoves();
    expect(originals).toHaveLength(3);
    expect(hints).toHaveLength(1);
    const [hint] = hints;
    expect(hint.payload.moveRun).toBe(true);
    expect(hint.payload.inputs).toBeUndefined();
    expect(hint.payload.dropHint.map(([seq]) => seq)).toEqual([1, 2, 3]);
    const apply = vi.spyOn(host, 'processPlayerInput');
    host.network.handleMockP2PMessage(originals[0]);
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(3);
    expect(seat.gameState.currentPiece.x).toBe(1);
    host.processInputBatch('P1', hint.payload, Date.now());
    session.wire.drain();
    expect(apply).toHaveBeenCalledTimes(3);
    expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
});

it.each([[2, 120], [3, 121], [4, 800]])('keeps ordinary input traffic for %i moves at %i ms', (moves, ms) => {
    const { hints, originals } = fastMoves(moves, ms);
    expect(originals).toHaveLength(moves);
    expect(hints).toHaveLength(0);
});

it('does not race movements when an earlier batch failed to queue', () => {
    vi.spyOn(peer.network, 'sendP2PMessage').mockReturnValueOnce(false);
    const { hints, originals } = fastMoves();
    expect(originals).toHaveLength(2);
    expect(hints).toHaveLength(0);
});

it('limits movement copies to one per piece even when an ACK advances the window', () => {
    const { hints } = fastMoves();
    expect(hints).toHaveLength(1);
    peer.inputHistory.shift();
    left();
    peer.flushInputBatch();
    const packets = session.wire.pending.map(({ serialized }) => JSON.parse(serialized));
    expect(packets.filter((msg) => msg.payload?.moveRun)).toHaveLength(1);
});

it.each([
    'short', 'gap', 'unmarked', 'drop', 'direction', 'previous', 'future', 'slow', 'life', 'epoch', 'round', 'nonce',
])(
    'keeps the original input stream authoritative for a %s movement copy',
    (fault) => {
        const { hints, originals } = fastMoves();
        const data = hints[0].payload;
        if (fault === 'short') data.dropHint.pop();
        if (fault === 'gap') data.dropHint[1][0]++;
        if (fault === 'unmarked') delete data.moveRun;
        if (fault === 'drop') data.dropHint[2].splice(1, 2, 'drop', 'hard');
        if (fault === 'direction') data.dropHint[2][2] = 0;
        if (fault === 'previous') data.placement--;
        if (fault === 'future') data.placement++;
        if (fault === 'slow') seat.gameState.dropInterval = 121;
        if (fault === 'life') data.life++;
        if (fault === 'epoch') data.migrationEpoch++;
        if (fault === 'round') data.roundGeneration++;
        if (fault === 'nonce') data.handshakeNonce += '-stale';
        host.processInputBatch('P1', data, Date.now());
        expect(seat.lastInputSeq).toBe(0);
        for (const msg of originals) host.network.handleMockP2PMessage(msg);
        expect(seat.lastInputSeq).toBe(3);
        expect(seat.gameState.currentPiece.x).toBe(1);
        expect(session.wire.count(MessageTypes.GAME_STATE_RESYNC_PREPARE)).toBe(0);
    },
);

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

// The reliable batch, its recovery replay and reliable READY can all sit
// behind one retransmission. Deliver only the no-delay READY until recovery.
async function recoverBatch({
    delay = 16, clockShift = 0, first = left, last = hard, busyMs = 0,
} = {}) {
    const { wire } = session;
    first();
    peer.flushInputBatch();
    if (first === hard) await vi.advanceTimersByTimeAsync(32);
    last();
    peer.flushInputBatch();
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    function take(type, channel) {
        const index = wire.pending.findIndex(({ serialized }) => {
            const msg = JSON.parse(serialized);
            return msg.msgType === type && msg.channel === channel;
        });
        expect(index).toBeGreaterThanOrEqual(0);
        return JSON.parse(wire.pending.splice(index, 1)[0].serialized);
    }
    if (delay > 16) await vi.advanceTimersByTimeAsync(delay - 16);
    if (clockShift) vi.setSystemTime(Date.now() + clockShift);
    const board = peer.getLocalPlayer().gameState;
    if (busyMs) board.isProcessingPhysics = true;
    peer.network.handleMockP2PMessage(take(MessageTypes.GAME_STATE_RESYNC_PREPARE, 0));
    if (busyMs) {
        await vi.advanceTimersByTimeAsync(busyMs);
        expect(wire.count(MessageTypes.GAME_STATE_RESYNC_READY)).toBe(0);
        board.isProcessingPhysics = false;
    }
    await vi.advanceTimersByTimeAsync(16);
    peer._processPendingResyncInputBarrier();
    const ready = take(MessageTypes.GAME_STATE_RESYNC_READY, 1);
    const reliable = wire.pending.splice(0).map(({ serialized }) => JSON.parse(serialized))
        .filter((msg) => msg.from === 'P1' && msg.channel === 0);
    expect(reliable.filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH)).toHaveLength(3);
    expect(ready.payload.inputFence).toBe(2);
    expect(peer.resyncInputFrozen).toBe(true);
    return { ready, reliable };
}

it('recovers the final drop before its queued originals without applying it twice', async () => {
    const { ready, reliable } = await recoverBatch();
    const validate = vi.spyOn(host.inputValidator, 'validateInput');
    const receive = (msg) => host.network.handleMockP2PMessage(msg);
    receive(reliable.shift()); // The move arrived. The drop is still in transit.
    expect(seat.lastInputSeq).toBe(1);
    receive(ready);
    receive(ready);
    await advance(128);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    reliable.forEach(receive);
    await advance(128);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate).toHaveBeenCalledWith('P1', 'drop', expect.objectContaining({ seq: 2 }), expect.any(Number), {
        exempt: false,
    });
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(host.resyncTransfers.size).toBe(0);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(left()).toBe(true);
    await advance(80);
    expect(seat.lastInputSeq).toBe(3);
});

it.each(['placement', 'previous life', 'previous host', 'rejoin', 'wrong command', 'missing', 'wrong fence'])(
    'waits for reliable input after a %s recovery hint',
    async (fault) => {
        const { ready, reliable } = await recoverBatch();
        const receive = (msg) => host.network.handleMockP2PMessage(msg);
        const duplicate = structuredClone(ready);
        const data = ready.payload;
        expect(data.dropHint.at(-1).slice(0, 3)).toEqual([2, 'drop', 'hard']);
        expect(Buffer.byteLength(JSON.stringify(ready))).toBeLessThan(1200);
        const originalReady = reliable.find((msg) => msg.msgType === ready.msgType);
        expect(originalReady.payload.dropHint).toBeUndefined();
        receive(reliable.shift());
        if (fault === 'placement') data.placement += 1;
        if (fault === 'previous life') data.life += 1;
        if (fault === 'previous host') data.migrationEpoch += 1;
        if (fault === 'rejoin') data.handshakeNonce = 'retired';
        if (fault === 'wrong command') data.dropHint.at(-1)[2] = 'soft';
        if (fault === 'missing') delete data.dropHint;
        if (fault === 'wrong fence') data.dropHint.at(-1)[0] += 1;
        receive(ready);
        receive(duplicate); // A later duplicate cannot change the accepted offer.
        await advance(64);
        expect(peer.resyncInputFrozen).toBe(true);
        expect(host.resyncTransfers.size).toBe(0);
        expect(seat.lastInputSeq).toBe(1);
        reliable.forEach(receive);
        await advance(128);
        expect(peer.resyncInputFrozen).toBe(false);
        expect(seat.lastInputSeq).toBe(2);
        expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
    },
);

it('applies the complete same-piece suffix if both inputs were delayed', async () => {
    const { ready, reliable } = await recoverBatch();
    expect(ready.payload.dropHint.map(([seq]) => seq)).toEqual([1, 2]);
    host.network.handleMockP2PMessage(ready);
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(2);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
});

it('never jumps over a missing command to apply the final drop', async () => {
    const { ready, reliable } = await recoverBatch();
    ready.payload.dropHint.shift();
    host.network.handleMockP2PMessage(ready);
    await advance(64);
    expect(seat.lastInputSeq).toBe(0);
    expect(peer.resyncInputFrozen).toBe(true);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(2);
});

it.each([-60000, 60000])('keeps a just-sent drop eligible through a %i ms wall clock jump', async (shift) => {
    const { ready } = await recoverBatch({ clockShift: shift });
    expect(ready.payload.dropHint?.at(-1)?.[0]).toBe(2);
});

it('keeps the fast reply small for an older drop', async () => {
    const { ready, reliable } = await recoverBatch({ delay: 112 });
    expect(ready.payload.dropHint).toBeUndefined();
    host.network.handleMockP2PMessage(ready);
    expect(seat.lastInputSeq).toBe(0);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
});

it('keeps the normal reliable replay if the faster recovery packet is lost', async () => {
    const { ready, reliable } = await recoverBatch();
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(2);
    host.network.handleMockP2PMessage(ready);
    await advance(64);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(host.resyncTransfers.size).toBe(0);
});

it.each(['move', 'rotate'])('recovers an in-flight %s once through the accepted READY', async (type) => {
    const direction = type === 'move' ? 1 : 'right';
    const { ready, reliable } = await recoverBatch({ last: () => peer.sendInput(type, { direction }) });
    const validate = vi.spyOn(host.inputValidator, 'validateInput');
    host.network.handleMockP2PMessage(ready);
    await advance(128);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.gameState.currentPiece.x).toBe(type === 'move' ? 4 : 3);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    expect(validate).toHaveBeenCalledTimes(2);
    expect(seat.gameState.lockedPieces).toHaveLength(0);
    expect(seat.gameState.currentPiece.x).toBe(peer.getLocalPlayer().gameState.currentPiece.x);
});

it('measures recency at the freeze even when a clear delays READY', async () => {
    const { ready, reliable } = await recoverBatch({ last: left, busyMs: 160 });
    host.network.handleMockP2PMessage(ready);
    await advance(128);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    expect(seat.gameState.currentPiece.x).toBe(2);
});

it('does not turn a stand-alone input hint into an unordered movement batch', async () => {
    const { hint } = await inFlight();
    hint.payload.dropHint.pop();
    expect(hint.payload.dropHint[0][1]).toBe('move');
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(0);
    expect(seat.gameState.currentPiece.x).toBe(4);
    session.wire.drain();
    expect(seat.lastInputSeq).toBe(2);
});

it('keeps an unconfirmed send out of the fast reply', async () => {
    const send = peer.network.sendP2PMessage.bind(peer.network);
    vi.spyOn(peer.network, 'sendP2PMessage').mockImplementation((id, type, ...args) => {
        const queued = send(id, type, ...args);
        return type === MessageTypes.GAME_INPUT_BATCH ? undefined : queued;
    });
    const { ready, reliable } = await recoverBatch();
    expect(ready.payload.dropHint).toBeUndefined();
    host.network.handleMockP2PMessage(ready);
    expect(seat.lastInputSeq).toBe(0);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    await advance(128);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
});

it('accepts a hard drop already in flight while preparing a board repair', async () => {
    const { hint, originals } = await inFlight();
    host.network.handleMockP2PMessage(originals[0]);
    expect(seat.lastInputSeq).toBe(1);
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    const barrier = host.hostResyncInputBarriers.get('P1');
    const validate = vi.spyOn(host.inputValidator, 'validateInput');
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(2);
    expect(barrier).toMatchObject({ status: 'prepare', inputFence: null });
    expect(host.resyncTransfers.size).toBe(0);
    host.processInputBatch('P1', hint.payload, Date.now());
    await advance(320);
    expect(validate).toHaveBeenCalledOnce();
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(host.resyncTransfers.size).toBe(0);
});

it.each(['gap', 'move', 'other repair'])('keeps the normal input path during prepare for %s', async (kind) => {
    const { hint } = await inFlight();
    const reason = kind === 'other repair' ? 'legacy_input_gap' : 'desync_detected';
    expect(routeFfaResync(host, 'P1', reason)).toBe(true);
    if (kind === 'gap') hint.payload.dropHint.shift();
    if (kind === 'move') hint.payload.dropHint.pop();
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(0);
    await advance(320);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
});

it('ignores a stand-alone copy once READY has fixed the input fence', async () => {
    const { ready, reliable } = await recoverBatch();
    const { inputFence, ...hint } = ready.payload;
    expect(hint.dropHint).toHaveLength(2);
    delete ready.payload.dropHint;
    host.network.handleMockP2PMessage(ready);
    expect(host.hostResyncInputBarriers.get('P1')).toMatchObject({ status: 'requirement', inputFence });
    host.processInputBatch('P1', hint, Date.now());
    expect(seat.lastInputSeq).toBe(0);
    reliable.forEach((msg) => host.network.handleMockP2PMessage(msg));
    await advance(160);
    expect(seat.lastInputSeq).toBe(2);
    expect(peer.resyncInputFrozen).toBe(false);
});

it('keeps a late drop and the canceled board out of a new repair after rematch', async () => {
    const { wire } = session;
    const { hint } = await inFlight();
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(2);
    // Let the drop finish and the peer send its fence. Hold the resulting board.
    wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
    await vi.advanceTimersByTimeAsync(32);
    wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
    expect(peer.resyncInputFrozen).toBe(true);
    expect(host.resyncTransfers.size).toBe(1);
    const delayed = wire.pending.splice(0);
    expect(JSON.parse(delayed[0].serialized).msgType).toBe(MessageTypes.GAME_STATE_RESYNC);

    host.forceEndMatch();
    wire.drain();
    expect(host.resyncTransfers.size).toBe(0);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(peer.resyncInputFrozen).toBe(false);
    host.restartFullGame();
    wire.drain();
    await advance(6500);
    expect(peer.roundGeneration).toBe(hint.payload.roundGeneration + 1);
    expect(peer.gamePhase).toBe('playing');

    // The host is preparing again. Only this round's commands are eligible.
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    host.processInputBatch('P1', hint.payload, Date.now());
    const current = host.players.get('P1');
    expect(current.lastInputSeq).toBe(0);
    expect(current.gameState.lockedPieces).toHaveLength(0);
    wire.drain(5000, MessageTypes.GAME_STATE_RESYNC);
    const fresh = wire.pending.splice(0);
    expect(JSON.parse(fresh[0].serialized).msgType).toBe(MessageTypes.GAME_STATE_RESYNC);
    const barrier = peer.peerResyncInputBarrier;
    expect(barrier).toMatchObject({ roundGeneration: peer.roundGeneration, inputFence: 0 });
    const apply = vi.spyOn(peer, '_applyResyncState');
    wire.pending.push(...delayed);
    wire.drain();
    expect(peer.peerResyncInputBarrier).toBe(barrier);
    expect(peer.resyncInputFrozen).toBe(true);
    expect(apply).not.toHaveBeenCalled();

    wire.pending.push(...fresh);
    wire.drain();
    await advance(128);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(host.resyncTransfers.size).toBe(0);
    expect(left()).toBe(true);
    await advance(96);
    expect(current.lastInputSeq).toBe(1);
    expect(current.gameState.currentPiece.x).toBe(peer.getLocalPlayer().gameState.currentPiece.x);
});

async function afterBoardArrives() {
    const { wire } = session;
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    // Keep both the chunk receipt and final ACK on the slow, ordered lane.
    wire.drain(5000, MessageTypes.GAME_STATE_RESYNC_ACK);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(peer.lastAppliedResyncFence?.roundGeneration).toBe(host.roundGeneration);
    expect(host.resyncTransfers.size).toBe(1);
    const barrier = host.hostResyncInputBarriers.get('P1');
    expect(barrier).toMatchObject({ status: 'requirement', inputFence: 0 });
    const [transfer] = host.resyncTransfers.values();
    expect(transfer.inputBarrier.requestId).toBe(barrier.requestId);
    const { hint } = await inFlight();
    return { barrier, transfer, hint };
}

it('accepts new commands while the final board ACK is still in flight', async () => {
    const { barrier, hint } = await afterBoardArrives();
    const validate = vi.spyOn(host.inputValidator, 'validateInput');
    host.network.handleMockP2PMessage(hint);
    expect(seat.lastInputSeq).toBe(2);
    expect(host.hostResyncInputBarriers.get('P1')).toBe(barrier);
    expect(barrier.inputFence).toBe(0);
    expect(host.resyncTransfers.size).toBe(1);
    host.processInputBatch('P1', hint.payload, Date.now());
    await advance(320);
    expect(validate).toHaveBeenCalledTimes(2);
    expect(seat.gameState.lockedPieces.map((piece) => piece.x)).toEqual([3]);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(host.resyncTransfers.size).toBe(0);
});

it.each(['partial', 'unrelated', 'overlap', 'gap', 'move'])(
    'keeps a %s copy out of the post-repair input stream',
    async (kind) => {
        const { hint, transfer } = await afterBoardArrives();
        if (kind === 'partial') transfer.cursor = 0;
        if (kind === 'unrelated') transfer.inputBarrier = { ...transfer.inputBarrier, requestId: 'earlier' };
        if (kind === 'overlap') transfer.inputBarrier = { ...transfer.inputBarrier, inputAck: 1 };
        if (kind === 'gap') hint.payload.dropHint.shift();
        if (kind === 'move') hint.payload.dropHint.pop();
        host.network.handleMockP2PMessage(hint);
        expect(seat.lastInputSeq).toBe(0);
        expect(seat.gameState.lockedPieces).toHaveLength(0);
        expect(host.resyncTransfers.size).toBe(1);
    },
);

// Both drops are in flight. A clear queues an attack while PREPARE is
// waiting for physics. Lose the fast READY and delay the ordered lane.
async function delayedAttack({ moves = 5, attack = true, wait = 61 } = {}) {
    const { pending } = session.wire;
    const take = () => pending.splice(0).map(({ serialized }) => JSON.parse(serialized));
    function play(count) {
        for (let i = 0; i < count; i++) peer.sendInput('move', { direction: i % 2 ? 1 : -1 });
        hard();
        peer.flushInputBatch();
        return take().filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH && msg.channel === 0);
    }
    const first = play(moves);
    await vi.advanceTimersByTimeAsync(32);
    const second = play(3);
    await vi.advanceTimersByTimeAsync(112);
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    const board = peer.getLocalPlayer().gameState;
    board.isProcessingPhysics = true;
    peer.network.handleMockP2PMessage(take().find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_PREPARE));
    const replay = take().filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH && msg.channel === 0);
    if (attack) peer.sendGarbageAttack({ depth: 2, complexity: 1, holeMask: [[2], [4]] });
    board.isProcessingPhysics = false;
    peer._processPendingResyncInputBarrier();
    const packets = take();
    const ready = packets.find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_READY && msg.channel === 1);
    expect(ready.payload.inputFence).toBe(moves + 5);
    expect(ready.payload).not.toHaveProperty('dropHint');
    const ordered = packets.filter((msg) => msg.channel === 0);
    if (attack) {
        expect(ordered.map((msg) => msg.msgType)).toEqual([
            MessageTypes.GAME_ATTACK_REQUEST, MessageTypes.GAME_STATE_RESYNC_READY,
        ]);
    }
    for (const msg of first) host.network.handleMockP2PMessage(msg);
    await vi.advanceTimersByTimeAsync(wait);
    expect(seat.lastInputSeq).toBe(moves + 1);
    take();
    return { take, ready, delayed: [...second, ...replay, ...ordered] };
}

it('repeats only the full fence when a prior drop is acknowledged behind a queued attack', async () => {
    const { take, ready, delayed } = await delayedAttack();
    peer.syncFromHost(host.buildStateSnapshot());
    peer.syncFromHost(host.buildStateSnapshot());
    const copies = take().filter((msg) => msg.from === 'P1');
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ channel: 1, msgType: ready.msgType, payload: ready.payload });
    host.network.handleMockP2PMessage(copies[0]);
    await advance(32);
    expect(seat.lastInputSeq).toBe(6);
    expect(peer.resyncInputFrozen).toBe(true);
    expect(host.resyncTransfers.size).toBe(0);
    for (const msg of delayed) host.network.handleMockP2PMessage(msg);
    await advance(192);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(10);
    expect(seat.gameState.lockedPieces).toHaveLength(2);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    expect(host.resyncTransfers.size).toBe(0);
});

it.each([
    ['no attack', { attack: false }], ['short backlog', { moves: 2 }],
    ['too soon', { wait: 49 }], ['expired', { wait: 250 }],
    ['partial move', {}], ['incoming repair', {}], ['host changed', {}], ['another PREPARE', {}],
])('does not repeat a queued READY with %s', async (scenario, options) => {
    await delayedAttack(options);
    if (scenario === 'partial move') seat.lastInputSeq -= 1;
    if (scenario === 'another PREPARE') peer.peerResyncInputBarrier.readyRetryPending = true;
    if (scenario === 'incoming repair') peer.resyncBuffers.set('receiving', {});
    if (scenario === 'host changed') peer.network.hostSteamId = 'new-host';
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
    peer.syncFromHost(host.buildStateSnapshot());
    expect(send).not.toHaveBeenCalled();
});

it('still finishes on the ordered lane if the attack recovery copy fails', async () => {
    const { delayed } = await delayedAttack();
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay')
        .mockImplementationOnce(() => { throw new Error('unavailable'); });
    peer.syncFromHost(host.buildStateSnapshot());
    peer.syncFromHost(host.buildStateSnapshot());
    expect(send).toHaveBeenCalledTimes(1);
    expect(peer.resyncInputFrozen).toBe(true);
    for (const msg of delayed) host.network.handleMockP2PMessage(msg);
    await advance(192);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(10);
    expect(seat.gameState.lockedPieces).toHaveLength(2);
});

async function delayedReceipt({ first = hard, wait = 320, delay = 16 } = {}) {
    const { ready, reliable } = await recoverBatch({ first, last: left, delay });
    const batches = reliable.filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH);
    host.network.handleMockP2PMessage(batches[0]);
    await vi.advanceTimersByTimeAsync(32);
    host.network.handleMockP2PMessage(batches[1]);
    expect(seat.lastInputSeq).toBe(2);
    await vi.advanceTimersByTimeAsync(wait - 32);
    session.wire.pending.splice(0);
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
    return { ready, reliable, send };
}

it('confirms a delayed two-piece acknowledgment before PREPARE retries, without replaying inputs', async () => {
    const { ready, reliable, send } = await delayedReceipt();
    expect(ready.payload.dropHint).toHaveLength(1);
    expect(peer.inputHistory.map((input) => input.data.placement)).toEqual([1, 2]);
    peer.syncFromHost(host.buildStateSnapshot());
    expect(peer.inputHistory).toHaveLength(0);
    peer.syncFromHost(host.buildStateSnapshot());
    expect(send).toHaveBeenCalledTimes(1);
    const original = reliable.find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_READY);
    expect(send).toHaveBeenCalledWith(host.localPlayerId, MessageTypes.GAME_STATE_RESYNC_READY, original.payload);
    expect(original.payload).not.toHaveProperty('dropHint');
    expect(peer.resyncInputFrozen).toBe(true);
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    for (const msg of reliable) host.network.handleMockP2PMessage(msg);
    await advance(128);
    expect(seat.lastInputSeq).toBe(2);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    expect(host.resyncTransfers.size).toBe(0);
});

it.each([
    ['one piece', { first: left }], ['prompt', { wait: 64 }], ['late', { wait: 512 }],
    ['partial', {}], ['incoming repair', {}], ['host changed', {}], ['expired hint', { delay: 112 }],
])('avoids another READY for a %s acknowledgment', async (scenario, options) => {
    const { send } = await delayedReceipt(options);
    if (scenario === 'partial') seat.lastInputSeq = 1;
    if (scenario === 'incoming repair') peer.resyncBuffers.set('receiving', {});
    if (scenario === 'host changed') peer.network.hostSteamId = 'new-host';
    peer.syncFromHost(host.buildStateSnapshot());
    if (scenario === 'prompt') {
        await vi.advanceTimersByTimeAsync(256);
        peer.syncFromHost(host.buildStateSnapshot());
    }
    expect(send).not.toHaveBeenCalled();
});

it('keeps reliable recovery working if a delayed confirmation fails to send', async () => {
    const { send, reliable } = await delayedReceipt();
    send.mockImplementationOnce(() => { throw new Error('unavailable'); });
    peer.syncFromHost(host.buildStateSnapshot());
    peer.syncFromHost(host.buildStateSnapshot());
    expect(send).toHaveBeenCalledTimes(1);
    expect(peer.resyncInputFrozen).toBe(true);
    for (const msg of reliable) host.network.handleMockP2PMessage(msg);
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
});

it('still races an old move and drop if the system clock steps backwards', async () => {
    const record = vi.spyOn(host, '_recordNetEvent');
    peer.network.setNetworkImpairment({
        enabled: true, minDelayMs: 160, maxDelayMs: 160, reliableDelayMs: 370,
    });
    left();
    await advance(96);
    vi.setSystemTime(Date.now() - 60000);
    hard();
    await advance(176);
    expect(seat.lastInputSeq).toBe(2);
    await advance(960);
    expect(seat.gameState.boardGrid).toEqual(peer.getLocalPlayer().gameState.boardGrid);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(seat.gameState.lockedPieces[0].x).toBe(3);
    expect(record.mock.calls.filter(([name]) => name === 'input_rejected')).toHaveLength(0);
});

it.each([[79, 60000, 0], [80, -60000, 1], [79, 0, 0], [80, 0, 1]])(
    'uses %i ms of local input age after a wall clock change of %i ms',
    async (age, shift, copies) => {
        const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
        left();
        peer.flushInputBatch();
        await vi.advanceTimersByTimeAsync(age);
        vi.setSystemTime(Date.now() + shift);
        const wireTime = Date.now();
        hard();
        peer.flushInputBatch();
        const hints = send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_INPUT_BATCH);
        expect(hints).toHaveLength(copies);
        expect(peer.inputHistory.at(-1).timestamp).toBe(wireTime);
        if (copies) expect(hints[0][2].dropHint.at(-1)[3]).toBe(wireTime);
    },
);

it.each([[79, 96, 0], [80, 0, 1]])(
    'preserves a %i ms issue gap across a delayed input flush',
    async (age, delay, copies) => {
        const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay');
        const flush = vi.spyOn(peer, 'flushInputBatch').mockImplementation(() => {});
        left();
        await vi.advanceTimersByTimeAsync(age);
        hard();
        await vi.advanceTimersByTimeAsync(delay);
        expect(peer.pendingInputs).toHaveLength(2);
        flush.mockRestore();
        peer.flushInputBatch();
        expect(send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_INPUT_BATCH)).toHaveLength(copies);
    },
);

// Hold reliable traffic and lose the first fast READY. Leave the host and
// guest on real input, snapshot, gravity and recovery paths.
async function stalledReady({ drop = false, moves = drop ? 5 : 4, holdDrop = false } = {}) {
    const { wire } = session;
    const take = () => wire.pending.splice(0).map(({ serialized }) => JSON.parse(serialized));
    if (!drop) await vi.advanceTimersByTimeAsync(384);
    take();
    for (let i = 0; i < moves; i++) {
        expect(peer.sendInput('move', { direction: i % 2 ? 1 : -1 })).toBe(true);
        peer.flushInputBatch();
    }
    if (drop) {
        expect(hard()).toBe(true);
        peer.flushInputBatch();
    }
    const original = take().filter((msg) => msg.msgType === MessageTypes.GAME_INPUT_BATCH && msg.channel === 0);
    expect(original).toHaveLength(moves + Number(drop));
    expect(routeFfaResync(host, 'P1', 'desync_detected')).toBe(true);
    const prepare = take().find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_PREPARE);
    if (holdDrop) await vi.advanceTimersByTimeAsync(48);
    if (drop && !holdDrop) {
        for (const msg of original) host.network.handleMockP2PMessage(msg);
        await vi.advanceTimersByTimeAsync(96);
        expect(seat.lastInputSeq).toBe(original.length);
    }
    peer.network.handleMockP2PMessage(prepare);
    peer._processPendingResyncInputBarrier();
    const packets = take();
    const held = packets.filter((msg) => msg.from === 'P1' && msg.channel === 0);
    const ready = packets.find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_READY && msg.channel === 1);
    expect(ready.payload.inputFence).toBe(original.length);
    expect(held.at(-1).msgType).toBe(ready.msgType);
    expect(peer.resyncInputFrozen).toBe(true);
    const copies = () => take().filter((msg) => msg.msgType === ready.msgType && msg.channel === 1);
    const snapshot = () => peer.syncFromHost(host.buildStateSnapshot());
    return {
        original, held, ready, copies, snapshot, take,
    };
}

it('repeats a pending hard drop once after spaced snapshots still report no progress', async () => {
    const {
        original, held, ready, copies, snapshot,
    } = await stalledReady({ drop: true, moves: 3, holdDrop: true });
    const apply = vi.spyOn(peer, '_applyResyncState');
    expect(ready.payload.dropHint).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(80);
    snapshot();
    await vi.advanceTimersByTimeAsync(176);
    snapshot();
    snapshot();
    await vi.advanceTimersByTimeAsync(73);
    snapshot();
    expect(copies()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    snapshot();
    const [retry, ...more] = copies();
    expect(retry?.payload).toEqual(ready.payload);
    expect(more).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(64);
    snapshot();
    expect(copies()).toHaveLength(0);
    host.network.handleMockP2PMessage(retry);
    expect(seat.lastInputSeq).toBe(4);
    await advance(96);
    expect(peer.resyncInputFrozen).toBe(false);
    for (const msg of [retry, ...original, ready, ...held]) host.network.handleMockP2PMessage(msg);
    await advance(96);
    expect(apply).toHaveBeenCalledOnce();
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(seat.gameState.piecesPlaced).toBe(2);
    expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(seat.gameState.boardGrid);
});

it.each([
    'one snapshot', 'burst', 'short run', 'partial ACK', 'expired', 'incoming',
    'epoch', 'host', 'nonce', 'round', 'life', 'fixed tick', 'already receiving', 'advanced fence',
])('suppresses a pending hard drop retry on %s', async (fault) => {
    const { original, snapshot, copies } = await stalledReady({
        drop: true, moves: fault === 'short run' ? 2 : 3, holdDrop: true,
    });
    await vi.advanceTimersByTimeAsync(48);
    if (fault !== 'one snapshot') snapshot();
    if (fault === 'partial ACK') host.network.handleMockP2PMessage(original[0]);
    if (fault === 'incoming') peer.resyncBuffers.set('receiving', {});
    if (fault === 'epoch') peer.migrationEpoch++;
    if (fault === 'host') peer.network.hostSteamId = 'new-host';
    if (fault === 'nonce') peer._joinHandshakeNonce = 'retired';
    if (fault === 'round') peer.roundGeneration++;
    if (fault === 'life') peer.getLocalPlayer()._respawnSeq++;
    if (fault === 'fixed tick') peer._fixedTickEnabled = true;
    if (fault === 'advanced fence') peer.inputSequence++;
    await vi.advanceTimersByTimeAsync(fault === 'burst' ? 272 : 208);
    if (fault !== 'one snapshot') snapshot();
    const wait = fault === 'burst' ? 48 : 80;
    await vi.advanceTimersByTimeAsync(fault === 'expired' ? 256 : wait);
    if (fault === 'already receiving') peer.pendingInboundResyncApply = {};
    snapshot();
    expect(copies()).toHaveLength(0);
});

it('preserves ordered commands if the pending hard drop retry fails', async () => {
    const { original, held, snapshot } = await stalledReady({ drop: true, moves: 3, holdDrop: true });
    snapshot();
    await vi.advanceTimersByTimeAsync(256);
    snapshot();
    await vi.advanceTimersByTimeAsync(64);
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay').mockImplementationOnce(() => {
        throw new Error('unavailable');
    });
    snapshot();
    snapshot();
    expect(send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC_READY)).toHaveLength(1);
    expect(peer.resyncInputFrozen).toBe(true);
    for (const msg of [...original, ...held]) host.network.handleMockP2PMessage(msg);
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(4);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
});

it('confirms a full replay twice and repeats only the fence before the next request', async () => {
    const {
        ready, held, snapshot, copies,
    } = await stalledReady({ drop: true });
    const apply = vi.spyOn(peer, '_applyResyncState');
    expect(ready.payload).not.toHaveProperty('dropHint');
    await vi.advanceTimersByTimeAsync(32);
    snapshot();
    expect(peer.inputHistory).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(92);
    snapshot();
    expect(copies()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(68);
    snapshot();
    snapshot();
    const early = copies();
    expect(early).toHaveLength(1);
    expect(early[0].payload).toEqual(held.at(-1).payload);
    host.network.handleMockP2PMessage(early[0]);
    await advance(96);
    expect(peer.resyncInputFrozen).toBe(false);
    for (const msg of held) host.network.handleMockP2PMessage(msg);
    await advance(96);
    expect(apply).toHaveBeenCalledOnce();
    expect(seat.lastInputSeq).toBe(6);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    expect(peer.getLocalPlayer().gameState.boardGrid).toEqual(seat.gameState.boardGrid);
});

it('can retire confirmed stale steering during snapshot silence without moving the next piece', async () => {
    const {
        original, held, ready, copies,
    } = await stalledReady();
    expect(ready.payload.dropHint).toHaveLength(4);
    const record = vi.spyOn(host, '_recordNetEvent');
    const apply = vi.spyOn(peer, '_applyResyncState');
    await vi.advanceTimersByTimeAsync(224);
    expect(copies()).toHaveLength(0);
    expect(seat.gameState.piecesPlaced).toBe(2);
    const { x } = seat.gameState.currentPiece;
    host.network.handleMockP2PMessage(original[0]);
    expect(seat.lastInputSeq).toBe(1);
    await vi.advanceTimersByTimeAsync(64);
    const retry = copies();
    expect(retry).toHaveLength(1);
    expect(retry[0].payload).toEqual(ready.payload);
    host.network.handleMockP2PMessage(retry[0]);
    expect(seat.lastInputSeq).toBe(4);
    await advance(96);
    expect(peer.resyncInputFrozen).toBe(false);
    for (const msg of [ready, ...original.slice(1), ...held]) host.network.handleMockP2PMessage(msg);
    await advance(96);
    expect(apply).toHaveBeenCalledOnce();
    expect(seat.gameState.currentPiece.x).toBe(x);
    expect(seat.gameState.lockedPieces).toHaveLength(1);
    const stale = record.mock.calls.filter(([name, data]) => name === 'input_rejected'
        && data.reason === 'stale_placement');
    expect(stale.map(([, data]) => data.seq)).toEqual([1, 2, 3, 4]);
});

it.each(['short replay', 'late first ACK', 'partial ACK', 'expired', 'changed host', 'repair started'])(
    'keeps the original full-replay schedule after a %s',
    async (fault) => {
        const { snapshot, copies } = await stalledReady({ drop: true, moves: fault === 'short replay' ? 4 : 5 });
        const last = seat.lastInputSeq;
        if (fault === 'partial ACK') seat.lastInputSeq--;
        await vi.advanceTimersByTimeAsync(fault === 'late first ACK' ? 128 : 64);
        snapshot();
        seat.lastInputSeq = last;
        if (fault === 'changed host') peer.network.hostSteamId = 'new-host';
        if (fault === 'repair started') peer.resyncBuffers.set('receiving', {});
        await vi.advanceTimersByTimeAsync(fault === 'expired' ? 192 : 96);
        snapshot();
        expect(copies()).toHaveLength(0);
    },
);

it('spends at most two bare copies across the first READY and the first repeated PREPARE', async () => {
    const { snapshot, copies, take } = await stalledReady({ drop: true });
    await vi.advanceTimersByTimeAsync(64);
    snapshot();
    await vi.advanceTimersByTimeAsync(128);
    snapshot();
    expect(copies()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(320);
    const retry = take().find((msg) => msg.msgType === MessageTypes.GAME_STATE_RESYNC_PREPARE);
    expect(retry.payload.requestId).toBe(peer.peerResyncInputBarrier.requestId);
    peer.network.handleMockP2PMessage(retry);
    peer._processPendingResyncInputBarrier();
    expect(copies()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(128);
    snapshot();
    expect(copies()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(64);
    snapshot();
    expect(copies()).toHaveLength(0);
});

it.each([
    'snapshot', 'partial ACK', 'short run', 'busy', 'incoming', 'epoch', 'host', 'life', 'nonce', 'round', 'fixed tick',
])('suppresses a steering retry on %s', async (fault) => {
    const { original, snapshot, copies } = await stalledReady({ moves: fault === 'short run' ? 2 : 4 });
    if (fault === 'partial ACK') host.network.handleMockP2PMessage(original[0]);
    if (fault === 'snapshot' || fault === 'partial ACK') snapshot();
    if (fault === 'busy') peer.getLocalPlayer().gameState.isProcessingPhysics = true;
    if (fault === 'incoming') peer.resyncBuffers.set('receiving', {});
    if (fault === 'epoch') peer.migrationEpoch++;
    if (fault === 'host') peer.network.hostSteamId = 'new-host';
    if (fault === 'life') peer.getLocalPlayer()._respawnSeq++;
    if (fault === 'nonce') peer._joinHandshakeNonce = 'retired';
    if (fault === 'round') peer.roundGeneration++;
    if (fault === 'fixed tick') peer._fixedTickEnabled = true;
    await vi.advanceTimersByTimeAsync(336);
    expect(copies()).toHaveLength(0);
});

it.each(['no rejected prefix', 'direction', 'gap', 'drop', 'older piece', 'new life', 'epoch', 'different fence'])(
    'waits for originals when a stale steering copy has %s',
    async (fault) => {
        const { original, ready } = await stalledReady();
        const { payload } = ready;
        await vi.advanceTimersByTimeAsync(224);
        expect(seat.gameState.piecesPlaced).toBe(2);
        if (fault !== 'no rejected prefix') host.network.handleMockP2PMessage(original[0]);
        const before = seat.lastInputSeq;
        if (fault === 'direction') payload.dropHint[0][2] *= -1;
        if (fault === 'gap') payload.dropHint.splice(1, 1);
        if (fault === 'drop') payload.dropHint.at(-1).splice(1, 2, 'drop', 'hard');
        if (fault === 'older piece') payload.placement--;
        if (fault === 'new life') payload.life++;
        if (fault === 'epoch') payload.migrationEpoch++;
        if (fault === 'different fence') payload.inputFence++;
        const apply = vi.spyOn(host, '_applyValidatedInput');
        host.network.handleMockP2PMessage(ready);
        expect(seat.lastInputSeq).toBe(before);
        expect(apply).not.toHaveBeenCalled();
        expect(host.resyncTransfers.size).toBe(0);
        for (const msg of original.slice(before)) host.network.handleMockP2PMessage(msg);
        expect(seat.lastInputSeq).toBe(4);
        expect(apply).not.toHaveBeenCalled();
    },
);

it('leaves the ordered originals valid when the silent-link retry throws', async () => {
    const { original, held } = await stalledReady();
    const send = vi.spyOn(peer.network, 'sendUnreliableNoDelay').mockImplementationOnce(() => {
        throw new Error('unavailable');
    });
    await vi.advanceTimersByTimeAsync(400);
    expect(send.mock.calls.filter(([, type]) => type === MessageTypes.GAME_STATE_RESYNC_READY)).toHaveLength(1);
    expect(peer.resyncInputFrozen).toBe(true);
    for (const msg of [...original, ...held]) host.network.handleMockP2PMessage(msg);
    await advance(128);
    expect(peer.resyncInputFrozen).toBe(false);
    expect(seat.lastInputSeq).toBe(4);
});
