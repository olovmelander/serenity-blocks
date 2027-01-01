// @ts-check

import { outgoingResyncFor, supportsBoardRepair } from './join-syncpoint.js';
import { buildFfaBoardRepair } from './resync-payload.js';
import { awaitingReports, confirmResyncedClears } from './attack-request.js';
import { sessionTimeMs } from '../../network/session-time.js';
import { movementQueueFull } from './input-defer.js';
import { MessageTypes } from '../../network/message-types.js';
import { isFfaRoundClosed, normalizeFfaRoundSeed } from '../ffa-round-policy.js';
import { predatesRespawn } from './respawn.js';
import { applyFfaResyncSidecar, snapshotAfterRecovery } from './resync-sidecar.js';
import { processFfaInputBatch, stageFfaInputRecovery } from '../ffa-input-batching.js';
import { MAX_DROP_HINT_COMMANDS, MOVEMENT_RUN, recoveryInputHint } from './drop-hint.js';
import {
    abortResyncTransfersForPeer,
    handleResyncAck,
    startResyncTransfer,
} from './resync-coordinator.js';
import { createFfaResyncContext } from './resync-context.js';
import {
    handleFfaResyncRequest,
    routeFfaResync,
} from './resync-request-handler.js';
import {
    acceptHostResyncReady,
    beginPeerResyncBarrier,
    cancelHostResyncBarrier,
    cancelResyncInputBarriers as cancelCoreResyncInputBarriers,
    commitValidatedPeerResyncCompletion,
    drainPeerResyncBarrier,
    getSatisfiedHostResyncRequirement,
    RESYNC_INPUT_BARRIER_RETRY_MS,
    validatePeerResyncCompletion,
} from './resync-input-barrier.js';
import {
    handleHostResyncRejection,
    isResyncRejectionReason,
    resetHostResyncRetries,
} from './resync-retry-policy.js';

/** @param {Record<string, any>|undefined} data */
export function classifyFfaResyncAck(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'invalid';
    const hasOwn = (key) => Object.prototype.hasOwnProperty.call(data, key);
    if ((hasOwn('requestResync') && typeof data.requestResync !== 'boolean')
        || (hasOwn('rejected') && typeof data.rejected !== 'boolean')
        || (hasOwn('isFinal') && typeof data.isFinal !== 'boolean')) return 'invalid';

    const requestsResync = data.requestResync === true;
    const rejectsTransfer = data.rejected === true;
    const completesTransfer = data.isFinal === true;
    const acknowledgesChunk = data.chunkIndex !== null && data.chunkIndex !== undefined;
    const variants = Number(requestsResync) + Number(rejectsTransfer)
        + Number(completesTransfer) + Number(acknowledgesChunk);
    if (variants !== 1) return 'invalid';
    if (requestsResync) return 'request';
    if (typeof data.resyncId !== 'string' || data.resyncId.length === 0) return 'invalid';
    if (rejectsTransfer) {
        return isResyncRejectionReason(data.reason) ? 'rejection' : 'invalid';
    }
    if (completesTransfer) return 'final';
    return Number.isSafeInteger(data.chunkIndex) && data.chunkIndex >= 0
        ? 'chunk' : 'invalid';
}

// A full replay shares the ordered lane with READY. At most two bare
// copies can race it, even if the host asks again.
const repeatedReplies = new WeakMap();
const quietReplies = new WeakMap();
const stalledDrops = new WeakMap();
const REPLY_SPACING_MS = 50;

/** @param {Record<string, any>} game @param {{register: Function}} registry */
export function registerFfaResyncInputBarrierHandlers(game, registry) {
    registry.register(MessageTypes.GAME_STATE_RESYNC_PREPARE, (msg) => {
        if (game.isHost || isFfaRoundClosed(game) || !msg?.from || msg.from !== game.network?.hostSteamId) return;
        let replayed = 0;
        const barrier = beginPeerResyncBarrier(game, msg.data, {
            flush: () => {
                replayed = stageFfaInputRecovery(game, msg.data.appliedSequence);
                game.flushInputBatch();
            },
        });
        if (barrier && replayed >= MAX_DROP_HINT_COMMANDS) repeatedReplies.set(barrier, { remaining: 2 });
    });
    registry.register(MessageTypes.GAME_STATE_RESYNC_READY, (msg) => {
        if (!game.isHost) return;
        const first = game.hostResyncInputBarriers?.get(msg.from)?.status === 'prepare';
        const ready = acceptHostResyncReady(game, msg.from, msg.data);
        if (!ready) return;
        // PREPARE retries can elicit a second READY while the original
        // transfer is still awaiting acknowledgments on a slow link.
        if (outgoingResyncFor(game, msg.from)?.inputBarrier?.requestId === ready.requestId) return;
        // Only the first authenticated reply may carry missing commands.
        // Run it through normal command validation before checking the fence.
        if (first && ready.acceptsBoard && msg.data.dropHint !== undefined && ready.reason === 'desync_detected'
            && supportsBoardRepair(game, msg.from)) {
            processFfaInputBatch(game, msg.from, msg.data, msg.timestamp, ready);
        }
        game.queueResync(msg.from);
    });
}

// A fast READY can carry commands for only one piece. If the pending
// window crosses a lock, retain the bare reply for this exact barrier.
const splitReplies = new WeakMap();
const queuedAttacks = new WeakSet();

/** @param {Record<string, any>} game @param {unknown} sent */
export function noteAttackBeforeReady(game, sent) {
    const barrier = game.peerResyncInputBarrier;
    if (sent === true && game.resyncInputFrozen && barrier?.readySentAt === null) queuedAttacks.add(barrier);
}

// A clear can queue an attack ahead of READY on the ordered lane. Only
// arm a retry if at least a full hint window is still pending through
// the previous hard drop, with another hard drop at the fence.
/** @param {Record<string, any>} game @param {number} fence */
function previousDropSequence(game, fence) {
    const history = game.inputHistory;
    const last = history?.at(-1);
    if (last?.seq !== fence || last.type !== 'drop' || last.data?.type !== 'hard'
        || !Number.isSafeInteger(last.data.placement)) return null;
    for (let i = history.length - 2; i >= MAX_DROP_HINT_COMMANDS - 1; i -= 1) {
        const input = history[i];
        if (input.data?.placement === last.data.placement) continue;
        if (input.type !== 'drop' || input.data?.type !== 'hard'
            || !Number.isSafeInteger(input.data.placement) || input.data.placement >= last.data.placement) return null;
        return input.seq;
    }
    return null;
}

/**
 * Give the first timed retry a quarter interval to get through. Stop
 * halfway to the next retry, even if the peer receives no snapshots.
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier|null} barrier
 * @param {string} host
 * @param {import('./resync-input-barrier.js').ResyncInputReady & {boardRepair?: number}} payload
 * @param {unknown} sent
 */
function noteRepeatedReady(game, barrier, host, payload, sent) {
    if (!barrier?.readyRetryPending) return;
    const first = repeatedReplies.get(barrier);
    repeatedReplies.delete(barrier);
    if (!first || first.retried || sent !== true || !payload.boardRepair
        || game.pendingInboundResyncApply || game.resyncBuffers?.size
        || game.players.get(game.localPlayerId)?.lastInputSeq !== barrier.inputFence) return;

    const now = Math.floor(sessionTimeMs());
    repeatedReplies.set(barrier, {
        host,
        payload,
        retried: true,
        remaining: first.remaining,
        next: Math.max(barrier.readySentAt + RESYNC_INPUT_BARRIER_RETRY_MS, now + RESYNC_INPUT_BARRIER_RETRY_MS / 4),
        until: now + RESYNC_INPUT_BARRIER_RETRY_MS / 2,
    });
}

/**
 * A short burst of old snapshots can arrive together on a busy link. Require
 * an unchanged ACK for half a retry interval and two spaced confirmations
 * in the second half. Any progress or a PREPARE retry cancels this one copy.
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier} barrier
 * @param {number} sequence
 */
function observeStalledDrop(game, barrier, sequence) {
    const pending = stalledDrops.get(barrier);
    if (!pending) return;
    const now = Math.floor(sessionTimeMs());
    if (barrier.readySentAt === null || barrier.readyRetryPending
        || sequence + 1 !== pending.payload.dropHint[0][0]
        || now - barrier.readySentAt >= RESYNC_INPUT_BARRIER_RETRY_MS) {
        stalledDrops.delete(barrier);
        return;
    }
    const halfway = RESYNC_INPUT_BARRIER_RETRY_MS / 2;
    pending.first ??= now;
    if (now - barrier.readySentAt < halfway) return;
    pending.late ??= now;
    if (now - pending.first < halfway || now - pending.late < REPLY_SPACING_MS) return;
    stalledDrops.delete(barrier);
    retryPendingHint(game, barrier, pending);
}

/** @param {Record<string, any>} game @param {number} sequence */
export function confirmFfaResyncInputs(game, sequence) {
    const barrier = game.peerResyncInputBarrier;
    if (!barrier) return;
    quietReplies.delete(barrier);
    observeStalledDrop(game, barrier, sequence);
    const split = splitReplies.get(barrier);
    if (sequence !== (split?.previousDrop ?? barrier.inputFence)) return;
    const pending = split ?? repeatedReplies.get(barrier);
    if (!pending?.payload) return;
    const now = Math.floor(sessionTimeMs());
    if (split) {
        // The earlier drop only paces one bare copy. The host still needs
        // every command through the original fence before it can capture.
        splitReplies.delete(barrier);
        const age = now - barrier.readySentAt;
        const halfway = RESYNC_INPUT_BARRIER_RETRY_MS / 2;
        if (split.previousDrop !== undefined) {
            if (age < REPLY_SPACING_MS || age >= halfway || !supportsBoardRepair(game, game.localPlayerId)) return;
        } else if (age < halfway || age >= RESYNC_INPUT_BARRIER_RETRY_MS) return;
    } else {
        // If a full replay was already acknowledged in the first quarter,
        // a second snapshot in the next quarter can confirm the same fence.
        // Spend just one copy early and leave the other for a PREPARE retry.
        if (now >= pending.until || !supportsBoardRepair(game, game.localPlayerId)) return;
        if (!pending.retried && (pending.epoch !== game.migrationEpoch || pending.nonce !== game._joinHandshakeNonce
            || pending.life !== game.getLocalPlayer()?._respawnSeq
            || game.inputSequence !== barrier.inputFence)) return;
        if (now < pending.next) {
            if (!pending.retried) pending.confirmed = true;
            return;
        }
        if (!pending.retried && !pending.confirmed) return;
        pending.next = pending.retried ? now + REPLY_SPACING_MS : pending.until;
        pending.remaining -= 1;
        if (!pending.remaining) repeatedReplies.delete(barrier);
    }
    sendReadyCopy(game, barrier, pending);
}

/**
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier} barrier
 * @param {{host: string, payload: object}} pending
 */
function sendReadyCopy(game, barrier, pending) {
    if (game.gamePhase !== 'playing' || game._disposed || game.isHost || !game.resyncInputFrozen
        || game.roundGeneration !== barrier.roundGeneration || barrier.readyRetryPending
        || game.pendingInboundResyncApply || game.resyncBuffers?.size
        || game.network?.hostSteamId !== pending.host) return;
    try {
        game.network.sendUnreliableNoDelay?.(pending.host, MessageTypes.GAME_STATE_RESYNC_READY, pending.payload);
    } catch {
        game._recordNetEvent?.('resync_ready_hint_failed');
    }
}

/**
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier} barrier
 * @param {string} host
 * @param {import('./resync-input-barrier.js').ResyncInputReady & {dropHint?: unknown[][]}} payload
 */
function rememberFirstReady(game, barrier, host, payload) {
    const { dropHint } = payload;
    if (dropHint) {
        // Save only a complete run of steering, optionally ending in a
        // hard drop. Steering alone still requires total snapshot silence.
        if (dropHint.length < MOVEMENT_RUN || dropHint[0][0] !== game.getLocalPlayer().lastInputSeq + 1) return;
        const last = dropHint[dropHint.length - 1];
        const drop = last[1] === 'drop' && last[2] === 'hard';
        const moves = drop ? dropHint.length - 1 : dropHint.length;
        if (moves < MOVEMENT_RUN) return;
        for (let i = 0; i < moves; i++) {
            if (dropHint[i][1] !== 'move' && dropHint[i][1] !== 'rotate') return;
        }
        if (drop) stalledDrops.set(barrier, { host, payload });
        else quietReplies.set(barrier, { host, payload });
        return;
    }
    const pending = repeatedReplies.get(barrier);
    const last = game.inputHistory?.at(-1);
    if (!pending || last?.type !== 'drop' || last.data.type !== 'hard' || !game._joinHandshakeNonce
        || last.seq !== barrier.inputFence || !Number.isSafeInteger(last.data.placement)
        || game.inputHistory[0].data?.placement !== last.data.placement) return;
    const now = Math.floor(sessionTimeMs());
    Object.assign(pending, {
        host,
        payload,
        epoch: game.migrationEpoch,
        nonce: game._joinHandshakeNonce,
        life: game.getLocalPlayer()?._respawnSeq,
        next: now + RESYNC_INPUT_BARRIER_RETRY_MS / 4,
        until: now + RESYNC_INPUT_BARRIER_RETRY_MS / 2,
    });
}

/**
 * Use the existing simulation loop. Never create a retry timer or invent
 * input from the current board. The host still validates the original hint.
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier} barrier
 */
function retryQuietSteering(game, barrier) {
    const quiet = quietReplies.get(barrier);
    if (!quiet || barrier.readySentAt === null) return;
    const age = Math.floor(sessionTimeMs()) - barrier.readySentAt;
    if (age < RESYNC_INPUT_BARRIER_RETRY_MS / 2) return;
    quietReplies.delete(barrier);
    if (age < RESYNC_INPUT_BARRIER_RETRY_MS) retryPendingHint(game, barrier, quiet);
}

/**
 * @param {Record<string, any>} game
 * @param {import('./resync-input-barrier.js').PeerResyncInputBarrier} barrier
 * @param {{host: string, payload: {migrationEpoch: number, handshakeNonce: string, life: number, dropHint: unknown[][]}}} pending
 */
function retryPendingHint(game, barrier, pending) {
    const { payload } = pending;
    if (barrier.readyRetryPending || !supportsBoardRepair(game, game.localPlayerId)
        || game.migrationEpoch !== payload.migrationEpoch || game._joinHandshakeNonce !== payload.handshakeNonce
        || game.inputSequence !== barrier.inputFence) return;
    const player = game.getLocalPlayer();
    if ((player._respawnSeq ?? 0) !== payload.life || player.lastInputSeq + 1 !== payload.dropHint[0][0]) return;
    sendReadyCopy(game, barrier, pending);
}

/** @param {Record<string, any>} game */
export function drainFfaPeerResyncInputBarrier(game) {
    if (game.peerResyncInputBarrier) retryQuietSteering(game, game.peerResyncInputBarrier);
    return drainPeerResyncBarrier(game, {
        sendReady: (fence) => {
            const payload = {
                ...fence,
                resyncGzip: 1,
                ...(supportsBoardRepair(game, game.localPlayerId) ? { boardRepair: 1 } : {}),
            };
            const { network } = game;
            const host = network.hostSteamId;
            const sent = network.sendP2PMessage(host, MessageTypes.GAME_STATE_RESYNC_READY, payload);
            // READY can sit behind retransmissions while the peer cannot play.
            // Race the same small fence on the no-delay lane. The host still
            // waits for contiguous input and an idle capture, whichever wins.
            const barrier = game.peerResyncInputBarrier;
            if (barrier) {
                splitReplies.delete(barrier);
                quietReplies.delete(barrier);
                stalledDrops.delete(barrier);
            }
            noteRepeatedReady(game, barrier, host, payload, sent);
            if (sent !== false) {
                try {
                    const inputs = payload.boardRepair && recoveryInputHint(game, fence.inputFence);
                    const first = game.inputHistory?.[0]?.data?.placement;
                    if (inputs && barrier?.readySentAt === null
                        && Number.isSafeInteger(first) && first < inputs.placement) {
                        splitReplies.set(barrier, { host, payload });
                    } else if (!inputs && payload.boardRepair && sent === true
                        && barrier?.readySentAt === null && queuedAttacks.has(barrier)) {
                        const previousDrop = previousDropSequence(game, fence.inputFence);
                        if (previousDrop !== null) splitReplies.set(barrier, { host, payload, previousDrop });
                    }
                    const hint = inputs ? { ...payload, ...inputs } : payload;
                    const raced = network.sendUnreliableNoDelay?.(host, MessageTypes.GAME_STATE_RESYNC_READY, hint);
                    if (sent === true && raced === true && payload.boardRepair && barrier?.readySentAt === null
                        && !splitReplies.has(barrier)) {
                        rememberFirstReady(game, barrier, host, hint);
                    }
                } catch {
                    game._recordNetEvent?.('resync_ready_hint_failed');
                }
            }
            return sent;
        },
    });
}

/** @param {Record<string, any>} game @param {string} steamId */
export function getFfaSatisfiedResyncInputRequirement(game, steamId) {
    return getSatisfiedHostResyncRequirement(game, steamId);
}

/** @param {Record<string, any>} game @param {Record<string, any>} state */
export function preflightFfaResyncInputBarrier(game, state) {
    if (!game.peerResyncInputBarrier) {
        return state.inputBarrier == null
            ? { accepted: true, completion: null }
            : { accepted: false, reason: 'unexpected_input_barrier' };
    }
    const completion = validatePeerResyncCompletion(game, state.inputBarrier);
    const authoritativePlayer = state.resyncSidecar?.players?.find?.(
        (player) => player.steamId === game.localPlayerId,
    );
    const authoritativeAck = authoritativePlayer?.wrapper?.lastInputSeq;
    if (completion && (!Number.isSafeInteger(authoritativeAck)
        || authoritativeAck < completion.inputAck)) {
        return { accepted: false, reason: 'authoritative_input_ack_unmet' };
    }
    return completion
        ? { accepted: true, completion }
        : { accepted: false, reason: 'local_input_fence_unmet' };
}

// Hold recent taps outside the command stream. Each PREPARE owns its own
// buffer so cancellation, a host change or an abandoned transfer retires it.
const tapsByBarrier = new WeakMap();
const TAP_LIFETIME_MS = 200;

/** @param {Record<string, any>} game */
function tapTarget(game) {
    const player = game.players?.get(game.localPlayerId);
    const board = player?.gameState;
    if (game.isHost || game.isSpectator || game._disposed || game.gamePhase !== 'playing'
        || game._fixedTickEnabled || game._pendingRoundStart || !player?.isAlive
        || player.awaitingSpawn || player.isDisconnected || board?.isProcessingPhysics
        || !board?.currentPiece || !Number.isSafeInteger(board.piecesPlaced)) return null;
    return JSON.stringify([
        game.network.hostSteamId, game.roundGeneration, game.localPlayerId, player._respawnSeq ?? 0,
        board.piecesPlaced, board.currentPiece.type, board.randomGenerator?.getState?.(),
    ]);
}

/**
 * A delayed drop could lock on a different stack. Only retain movement
 * and rotation, up to the same cap as input during a line clear.
 * @param {Record<string, any>} game
 * @param {string} type
 * @param {{direction?: number|string}} data
 */
export function deferResyncTap(game, type, data) {
    const barrier = game.peerResyncInputBarrier;
    if (!barrier || barrier.wasInputFrozen || barrier.roundGeneration !== game.roundGeneration) return;
    const direction = data?.direction;
    const move = type === 'move' && (direction === -1 || direction === 1);
    const turn = type === 'rotate' && (direction === 'left' || direction === 'right' || direction === 'flip');
    if (!move && !turn) return;
    const target = tapTarget(game);
    if (!target) return;
    const now = sessionTimeMs();
    let taps = tapsByBarrier.get(barrier);
    if (!taps || taps.target !== target) {
        taps = { target, inputQueue: [] };
        tapsByBarrier.set(barrier, taps);
    }
    // Reclaim only expired slots. A repeat just before the first tap
    // expires still has its own full input window.
    while (taps.inputQueue.length && taps.inputQueue[0].expiresAt < now) taps.inputQueue.shift();
    if (!movementQueueFull(taps)) {
        taps.inputQueue.push({ type, direction, expiresAt: now + TAP_LIFETIME_MS });
    }
}

/** @param {Record<string, any>} game @param {Record<string, any>|null} completion */
export function completeFfaResyncInputBarrier(game, completion) {
    if (!completion) return null;
    const barrier = game.peerResyncInputBarrier;
    const result = commitValidatedPeerResyncCompletion(game, /** @type {any} */ (completion));
    if (!result) return null;
    const taps = tapsByBarrier.get(barrier);
    if (!taps) return result;
    tapsByBarrier.delete(barrier);
    // The sidecar is installed and history through inputAck has been pruned.
    // Only now may prediction and the next outgoing batch see these keys.
    if (!game.resyncInputFrozen && taps.target === tapTarget(game)) {
        try {
            const now = sessionTimeMs();
            for (const { type, direction, expiresAt } of taps.inputQueue) {
                if (now <= expiresAt) game.sendInput(type, { direction });
            }
        } catch (error) {
            // A prediction or render callback cannot undo the committed transfer.
            game._recordNetEvent?.('resync_tap_failed', { message: String(error?.message || error) });
        }
    }
    return result;
}

/**
 * Apply the exact board through the normal prediction boundary. No opponent,
 * match history, clock, delta baseline or roster event belongs to this repair.
 * @param {Record<string, any>} game @param {ResyncSnapshotState} state
 * @param {Record<string, any>|null} completion
 */
export function applyFfaBoardRepair(game, state, completion) {
    const id = game.localPlayerId;
    const local = game.players.get(id);
    const packed = state.players?.[0];
    const exact = state.resyncSidecar?.players?.[0];
    const live = snapshotAfterRecovery(game._latestLiveSnapshot, state);
    const superseded = local?.isAlive === false && live?.players.some((player) => (
        player.steamId === id && player.isAlive === false && !player.awaitingSpawn
    ));
    if (!completion || game.isHost || game.isSpectator || !supportsBoardRepair(game, id, superseded)
        || state.gamePhase !== 'playing' || state.roundGeneration !== game.roundGeneration
        || state.migrationEpoch !== game.migrationEpoch || state.sharedSeed !== normalizeFfaRoundSeed(game.sharedSeed)
        || state.resyncSidecar?.capture.joinSyncpoint.boardId !== id || predatesRespawn(local, state)
        || state.players?.length !== 1 || packed.steamId !== id || !packed.isAlive
        || packed.awaitingSpawn || packed.interruptedClear || state.resyncSidecar?.players?.length !== 1
        || exact.steamId !== id || !exact.wrapper.isAlive || exact.wrapper.awaitingSpawn
        || exact.wrapper.respawnSeq !== (local._respawnSeq ?? 0)
        || completion.inputFencePlayerId !== id || completion.inputAck !== completion.inputFence
        || exact.wrapper.lastInputSeq !== completion.inputAck) return false;

    // The host can knock us out between capture and delivery. A retry for
    // an eliminated seat carries no PREPARE and cannot close this fence.
    // Retire the acknowledged commands without reviving the earlier piece.
    if (superseded) {
        game._recordNetEvent?.('resync_board_superseded', {
            resyncId: state.resyncId, reason: 'newer_knockout',
        });
        return Boolean(completeFfaResyncInputBarrier(game, completion));
    }

    // A newer live frame can have delivered garbage during the transfer.
    // Only reconcile this player and never rewind the global attack counter.
    /** @param {StateSnapshot} frame */
    const localFrame = (frame) => ({
        ...frame,
        players: frame.players.filter((player) => player.steamId === id),
        attackSeq: Math.max(game._attackSeq ?? 0, frame.attackSeq ?? 0),
        hotPotatoState: undefined,
        winner: game.winner,
    });
    game._applySnapshotState(localFrame(state), { forceLocal: true, render: false });
    applyFfaResyncSidecar(game, state.resyncSidecar, { preservePlayerInputFor: id });
    if (live) game._applySnapshotState(localFrame(live), { forceLocal: false, reconcileLocal: true, render: false });
    completeFfaResyncInputBarrier(game, completion);
    try { game.renderAllPlayers(); } catch (error) {
        game._recordNetEvent?.('resync_render_failed', { message: String(error?.message || error) });
    }
    return true;
}

/** @param {Record<string, any>} game @param {string} steamId @param {string} reason */
export function retireFfaPeerResync(game, steamId, reason) {
    const context = createFfaResyncContext(/** @type {any} */ (game));
    const abortedTransfers = abortResyncTransfersForPeer(context, steamId, reason);
    const barrier = cancelHostResyncBarrier(game, steamId, reason);
    resetHostResyncRetries(game, steamId);
    return { abortedTransfers, barrier };
}

/** @param {Record<string, any>} game @param {Record<string, any>} transfer @param {string} reason */
export function retireFfaTransferBarrier(game, transfer, reason) {
    const requestId = transfer?.inputBarrier?.requestId;
    const barrier = requestId
        ? cancelHostResyncBarrier(game, transfer.steamId, reason, requestId) : null;
    if (barrier) resetHostResyncRetries(game, transfer.steamId);
    return barrier;
}

/** @param {Record<string, any>} game @param {{from?: string, data?: Record<string, any>}} msg */
export function handleFfaResyncRejection(game, msg) {
    return handleHostResyncRejection(game, msg, {
        clearTimer: (timer) => clearInterval(
            /** @type {ReturnType<typeof setInterval>} */ (timer),
        ),
        cancelBarrier: (steamId, requestId) => cancelHostResyncBarrier(
            game,
            steamId,
            'receiver_rejected',
            requestId,
        ),
        routeResync: (steamId, reason) => routeFfaResync(game, steamId, reason),
        failPeer: (steamId, reason) => game.kickPlayer?.(steamId, reason),
    });
}

// Local references only. The recovery payload and the peer's ACK never
// supply an attack or a lock number.
const clearsByTransfer = new WeakMap();

/**
 * Default-deny the overloaded ACK envelope before routing one exclusive
 * request, chunk ACK, final ACK, or terminal rejection variant.
 * @param {Record<string, any>} game
 * @param {{from?: string, data?: Record<string, any>}} msg
 */
export function handleFfaResyncAck(game, msg) {
    const variant = typeof msg?.from === 'string'
        ? classifyFfaResyncAck(msg?.data) : 'invalid';
    if (variant === 'invalid') {
        game._recordNetEvent?.('resync_ack_rejected', {
            steamId: msg?.from || null,
            reason: 'invalid_variant',
        });
        return false;
    }
    if (variant === 'request') return handleFfaResyncRequest(game, msg);
    if (game.isHost !== true) {
        game._recordNetEvent?.('resync_ack_rejected', {
            steamId: msg?.from || null,
            reason: 'non_host_receiver',
        });
        return false;
    }
    if (variant === 'rejection') return handleFfaResyncRejection(game, msg);

    const transfer = game.resyncTransfers?.get?.(msg.data?.resyncId);
    const completed = handleResyncAck(
        createFfaResyncContext(/** @type {any} */ (game)),
        /** @type {any} */ (msg),
    );
    if (completed && transfer?.steamId === msg.from) {
        const barrier = retireFfaTransferBarrier(game, transfer, 'completed');
        const clears = clearsByTransfer.get(transfer);
        if (barrier && clears) confirmResyncedClears(game, msg.from, barrier.roundGeneration, clears);
    }
    return completed || variant === 'chunk';
}

/** @param {Record<string, any>} game @param {string} reason */
export function cancelResyncInputBarriers(game, reason) {
    resetHostResyncRetries(game);
    return cancelCoreResyncInputBarriers(game, reason);
}

/** @param {Record<string, any>} game @param {string} steamId @param {Record<string, any>|null} barrier
 * @param {import('./join-syncpoint.js').JoinSyncpointMarker} [marker] */
export function startFfaResyncTransfer(game, steamId, barrier, marker) {
    const context = createFfaResyncContext(/** @type {any} */ (game));
    if (marker?.safe === false) context.buildPayload = (meta) => buildFfaBoardRepair(game, steamId, meta);
    // Both timestamps belong to this host. Never use a peer's clock or
    // carry a previous connection's latency estimate into a new transfer.
    const pending = game.hostResyncInputBarriers?.get(steamId);
    const ready = pending && pending.requestId === barrier?.requestId && pending.readyAt != null;
    const handshakeMs = ready ? pending.readyAt - pending.preparedAt : 0;
    const player = barrier && game.players?.get(steamId);
    const clears = player && awaitingReports(player, game.roundGeneration);
    const started = startResyncTransfer(context, steamId, {
        inputBarrier: barrier, handshakeMs, acceptsGzip: ready && pending.acceptsGzip,
    });
    if (started && clears?.length) {
        const transfer = outgoingResyncFor(game, steamId);
        if (transfer) clearsByTransfer.set(transfer, clears);
    }
    return started;
}

export { cancelHostResyncBarrier };
