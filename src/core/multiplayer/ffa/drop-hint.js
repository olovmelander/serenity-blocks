// @ts-check

import { MessageTypes } from '../../network/message-types.js';
import { sessionTimeMs } from '../../network/session-time.js';
import { inputPlacement } from './input-defer.js';
import { outgoingResyncFor } from './join-syncpoint.js';

// Two ordinary snapshot intervals plus a little slack. A prompt ACK or a
// synchronous move and drop needs no extra packet. Never delay the input.
const PENDING_MS = 80;
// At fast gravity a piece can fall several rows during one reliable
// retransmission. Race a short run of moves before the final hard drop.
const FAST_GRAVITY_MS = 120;
export const MOVEMENT_RUN = 3;
// A sliding ACK window must not turn every repeat into another copy.
// Piece objects are pooled. Scope this guard to a guest and its current
// placement, including the round and life in which it was issued.
const copiedPlacements = new WeakMap();
export const MAX_DROP_HINT_COMMANDS = 6;

// The wire timestamp belongs to the wall clock. Keep elapsed time local,
// with the same lifetime as the command and no extra network fields.
const sentTimes = new WeakMap();
const issuedTimes = new WeakMap();

/**
 * Compare command ages at input time, independent of delayed transport
 * flushes and system clock corrections. Do not change wire timestamps.
 * @param {object} input
 * @param {number} now
 */
export function rememberInputTime(input, now) {
    issuedTimes.set(input, Math.floor(now));
}

/** @param {any} game */
function playing(game) {
    return game._peerLocalSimEnabled && !game._fixedTickEnabled && !game._disposed
        && game.gamePhase === 'playing' && !game._pendingRoundStart;
}

/**
 * A retransmission can hold the final move AND the following drop until
 * after gravity locks the piece. Race a short suffix of unacknowledged
 * commands only after the reliable batch was sent. Older hosts ignore
 * batches without an inputs array. No new timers or replay history.
 * @param {any} game
 * @param {any[]} inputs
 * @param {boolean} queued
 */
export function onReliableInputBatch(game, inputs, queued) {
    if (!playing(game) || game.isHost || game.isSpectator || game._ffaInputRecoveryStaged
        || game.resyncInputFrozen || game.pendingInboundResyncApply
        || !game._joinHandshakeNonce || !game.network.sendUnreliableNoDelay) return;
    // PREPARE also flushes pending commands. Only a batch already queued
    // before the freeze can be waiting behind a reliable retransmission.
    if (queued) {
        const time = Math.floor(sessionTimeMs());
        for (const input of inputs) sentTimes.set(input, time);
    }
    const input = inputs.at(-1);
    const history = game.inputHistory;
    if (!Number.isSafeInteger(input?.data?.placement) || history?.at(-1) !== input) return;
    const movement = input.type === 'move' || input.type === 'rotate';
    if (movement) {
        if (!queued || history.length < MOVEMENT_RUN) return;
        const player = game.getLocalPlayer();
        const board = player?.gameState;
        if (!board?.currentPiece || !(board.dropInterval > 0 && board.dropInterval <= FAST_GRAVITY_MS)) return;
        const previous = copiedPlacements.get(game);
        if (previous && previous.round === game.roundGeneration && previous.life === (player._respawnSeq ?? 0)
            && previous.placement === input.data.placement) return;
    } else {
        if (input.type !== 'drop' || input.data.type !== 'hard') return;
        const first = issuedTimes.get(history[0]);
        const last = issuedTimes.get(input);
        if (first === undefined || last === undefined || last - first < PENDING_MS) return;
    }

    const { network } = game;
    try {
        // A failed earlier submit must not be sent only on the fast lane.
        const hint = buildHint(game, input, movement);
        if (movement) {
            if (hint.dropHint.length !== MOVEMENT_RUN
                || hint.dropHint.some(([, type]) => type !== 'move' && type !== 'rotate')) return;
            copiedPlacements.set(game, {
                round: hint.roundGeneration, life: hint.life, placement: hint.placement,
            });
        }
        // Older hosts ignore a non-drop suffix. The reliable commands
        // were already submitted and retain their original sequences.
        const packet = movement ? { ...hint, moveRun: true } : hint;
        network.sendUnreliableNoDelay(network.hostSteamId, MessageTypes.GAME_INPUT_BATCH, packet);
    } catch {
        game._recordNetEvent?.('input_drop_hint_failed');
    }
}

/** @param {any} game @param {any} last @param {boolean} [sentOnly] */
function buildHint(game, last, sentOnly = false) {
    const { inputHistory: history } = game;
    const { placement } = last.data;
    // Keep the envelope below Steam's 1200-byte unreliable limit. Only
    // these scalar fields belong on the wire, never arbitrary options.
    const dropHint = [];
    for (let i = history.length - 1; i >= 0 && dropHint.length < MAX_DROP_HINT_COMMANDS; i--) {
        if (sentOnly && !sentTimes.has(history[i])) break;
        const {
            seq, type, data, timestamp, tick, simTick,
        } = history[i];
        if (seq !== last.seq - dropHint.length || data?.placement !== placement
            || (type === 'drop' && data.type === 'hard' && dropHint.length)) break;
        dropHint.push([seq, type, type === 'drop' ? data.type : data.direction, timestamp, tick, simTick]);
    }
    return {
        dropHint: dropHint.reverse(),
        placement,
        roundGeneration: game.roundGeneration,
        migrationEpoch: game.migrationEpoch,
        handshakeNonce: game._joinHandshakeNonce,
        life: game.getLocalPlayer()?._respawnSeq ?? 0,
    };
}

/** A command and its reliable replay can be stuck behind the same loss.
 * Measure its age at the freeze. A local clear may delay READY itself.
 * @param {any} game @param {number} fence
 */
export function recoveryInputHint(game, fence) {
    const last = game.inputHistory?.at(-1);
    const sentAt = sentTimes.get(last);
    const frozenAt = game.peerResyncInputBarrier?.preparedAt;
    if (sentAt === undefined || !Number.isFinite(frozenAt) || sentAt > frozenAt || frozenAt - sentAt > PENDING_MS
        || !game._joinHandshakeNonce || last.seq !== fence || !Number.isSafeInteger(last.data?.placement)
        || !eligibleEnd(last.type, last.data.type, true)) return undefined;
    return buildHint(game, last, true);
}

/** @param {string} type @param {unknown} value @param {boolean} recovery */
function eligibleEnd(type, value, recovery) {
    return (type === 'drop' && value === 'hard') || (recovery && (type === 'move' || type === 'rotate'));
}

/**
 * The peer can play again as soon as it applies the capture. A new
 * drop may overtake the final ACK on the reliable lane. Never reopen
 * the captured prefix or let the drop acknowledge the transfer.
 * @param {any} game @param {string} steamId @param {any} barrier @param {number} first
 */
function followsCapture(game, steamId, barrier, first) {
    if (barrier?.status !== 'requirement' || !barrier.acceptsBoard
        || barrier.reason !== 'desync_detected' || barrier.roundGeneration !== game.roundGeneration
        || !Number.isSafeInteger(first) || first <= barrier.inputFence) return false;
    const transfer = outgoingResyncFor(game, steamId);
    const capture = transfer?.inputBarrier;
    return !!capture && capture.requestId === barrier.requestId
        && capture.roundGeneration === barrier.roundGeneration
        && capture.inputFencePlayerId === steamId && capture.inputFence === barrier.inputFence
        && capture.inputAck === barrier.inputFence && transfer.cursor > 0 && transfer.cursor === transfer.chunks.length;
}

// Only a host rejection during this exact PREPARE can identify the
// previous piece's steering. A guest cannot assert that a piece expired.
const staleSteering = new WeakMap();

/**
 * @param {Record<string, any>} game
 * @param {string} steamId
 * @param {string} type
 * @param {{seq: number, direction: string|number, placement: number}} data
 */
export function rememberStaleSteering(game, steamId, type, data) {
    const barrier = game.hostResyncInputBarriers?.get(steamId);
    if (barrier?.status !== 'prepare' || barrier.reason !== 'desync_detected'
        || (type !== 'move' && type !== 'rotate')) return;
    staleSteering.set(barrier, {
        seq: data.seq,
        type,
        direction: data.direction,
        placement: data.placement,
        life: game.players.get(steamId)?._respawnSeq,
    });
}

/**
 * Only the live piece can move. A late, partial or out-of-life copy
 * must never reserve a future placement or start a recovery.
 * @param {any} game
 * @param {string} steamId
 * @param {any} player
 * @param {any} packet
 * @param {any} [ready] Accepted host barrier, supplied only by the READY handler.
 */
export function readDropHint(game, steamId, player, packet, ready) {
    const { dropHint, placement, handshakeNonce } = packet;
    const state = player.gameState;
    // A hard drop already on the wire may arrive after PREPARE but before
    // READY. At that point the input stream is still open, just like it
    // is for the reliable original. Only the accepted READY may offer
    // inputs through its fence once set.
    const barrier = game.hostResyncInputBarriers?.get(steamId);
    const preparing = !ready && barrier?.status === 'prepare' && barrier.reason === 'desync_detected'
        && barrier.roundGeneration === game.roundGeneration && barrier.inputFence === null;

    if (!playing(game) || !player.isAlive || player.isDisconnected
        || !state?.currentPiece || state.isProcessingPhysics
        || !handshakeNonce || game._joinNonceByPeer?.get(steamId) !== handshakeNonce
        || packet.roundGeneration !== game.roundGeneration
        || packet.migrationEpoch !== game.migrationEpoch
        || packet.life !== (player._respawnSeq ?? 0)
        || !Number.isSafeInteger(placement) || placement < 0
        || !Array.isArray(dropHint) || !dropHint.length || dropHint.length > MAX_DROP_HINT_COMMANDS) return null;

    if (barrier !== ready && !preparing && (ready || !followsCapture(game, steamId, barrier, dropHint[0]?.[0]))) {
        return null;
    }
    if (ready && (dropHint.at(-1)?.[0] !== ready.inputFence || player.lastInputSeq >= ready.inputFence)) return null;
    const current = inputPlacement(state);
    if (placement !== current) {
        // A reliable prefix already failed the placement check. Let the
        // normal validator reject the contiguous suffix the same way, once.
        const stale = ready && staleSteering.get(ready);
        if (!stale || stale.life !== player._respawnSeq || stale.seq !== player.lastInputSeq
            || stale.placement !== placement || placement + 1 !== current
            || !dropHint.every((c) => c?.[1] === 'move' || c?.[1] === 'rotate')
            || !dropHint.some((c) => c[0] === stale.seq && c[1] === stale.type && c[2] === stale.direction)) {
            return null;
        }
    }
    const movement = packet.moveRun === true;
    if (movement && (ready || dropHint.length !== MOVEMENT_RUN
        || !(state.dropInterval > 0 && state.dropInterval <= FAST_GRAVITY_MS))) return null;
    const inputs = [];
    for (const command of dropHint) {
        if (!Array.isArray(command) || command.length !== 6) return null;
        const [seq, type, value, timestamp, tick, simTick] = command;
        if (!Number.isSafeInteger(seq) || seq < 1 || (inputs.length && seq !== inputs.at(-1).seq + 1)
            || !Number.isSafeInteger(timestamp) || !Number.isSafeInteger(tick)
            || !Number.isSafeInteger(simTick)) return null;
        if (movement) {
            if (type !== 'move' && type !== 'rotate') return null;
        } else if (inputs.length === dropHint.length - 1) {
            if (!eligibleEnd(type, value, Boolean(ready))) return null;
        } else if (type === 'drop' && value === 'hard') return null;
        const data = type === 'drop' ? { type: value, placement } : { direction: value, placement };
        inputs.push({
            seq, type, data, timestamp, tick, simTick,
        });
    }
    return inputs;
}
