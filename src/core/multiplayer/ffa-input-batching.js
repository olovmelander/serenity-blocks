import { MessageTypes } from '../network/message-types.js';
import { sessionTimeMs } from '../network/session-time.js';
import {
    onReliableInputBatch, readDropHint, rememberInputTime, rememberStaleSteering,
} from './ffa/drop-hint.js';
import { inputPlacement, MAX_PLACEMENT_LEAD, movementBufferBlocked } from './ffa/input-defer.js';
import {
    cancelResyncInputBarriers,
    noteResyncReplay,
    RESYNC_INPUT_BARRIER_MAX_FENCE_LEAD,
} from './ffa/resync-input-barrier.js';
import { routeFfaResync } from './ffa/resync-request-handler.js';
import {
    PLAYER_INPUT_EDGE_CAPACITY,
    PLAYER_INPUT_REPEAT_CAPACITY_PER_TICK,
} from '../player-input-state.js';

export const FFA_INPUT_BATCH_LIMIT = 20;
const MAX_FIXED_STEPS_PER_FLUSH = 5;
export const FFA_INPUT_GROUP_LIMIT = PLAYER_INPUT_EDGE_CAPACITY
    + (PLAYER_INPUT_REPEAT_CAPACITY_PER_TICK * MAX_FIXED_STEPS_PER_FLUSH);
export const FFA_INPUT_GROUP_CHUNK_LIMIT = Math.ceil(
    FFA_INPUT_GROUP_LIMIT / FFA_INPUT_BATCH_LIMIT,
);
export const FFA_INPUT_ORDINAL_SPAN_LIMIT = MAX_FIXED_STEPS_PER_FLUSH;
export const FFA_INPUT_PER_ORDINAL_LIMIT = PLAYER_INPUT_EDGE_CAPACITY
    + PLAYER_INPUT_REPEAT_CAPACITY_PER_TICK;
export const FFA_FIXED_INPUT_FUTURE_TICKS = 32;
export const FFA_FIXED_INPUT_PENDING_GROUP_LIMIT = 256;
export const FFA_FIXED_INPUT_PENDING_COMMAND_LIMIT = 4096;
const FFA_FIXED_INPUT_REBASE_LEAD_TICKS = 4;

const hostGroupsByGame = new WeakMap();
const hostProgressByGame = new WeakMap();
const hostLegacyProgressByGame = new WeakMap();
const hostPendingGroupsByGame = new WeakMap();
const futureInputsByGame = new WeakMap();
const MAX_PLACEMENT_WAIT_MS = 500;
const producerHistory = new WeakMap();
const fixedProducer = new WeakMap();

// An ACK is final for one host only. Keep the same bounded window as the
// input fence, independent of the short history used for local prediction.
export function rememberFfaInput(game, input) {
    if (game._peerLocalSimEnabled && !game._fixedTickEnabled) rememberInputTime(input, sessionTimeMs());
    let ring = producerHistory.get(game);
    if (!ring) {
        ring = [];
        producerHistory.set(game, ring);
    }
    ring[(input.seq - 1) % RESYNC_INPUT_BARRIER_MAX_FENCE_LEAD] = input;
}

/** A board replacement can rewind local time, never an input already sent. */
export function lastFfaFixedInputTick(game) {
    const ring = producerHistory.get(game);
    if (!ring || !game.inputSequence) return 0;
    const input = ring[(game.inputSequence - 1) % RESYNC_INPUT_BARRIER_MAX_FENCE_LEAD];
    return input?.seq === game.inputSequence && Number.isSafeInteger(input.fixedTickOrdinal) ? input.simTick : 0;
}

// The producer owns this array. Pending batches and the fixed-clock
// migration backup have separate arrays, but share the command objects.
// Keep those objects in order even when there are gaps after a handoff.
export function pruneFfaInputHistory(game, lastInputSeq) {
    game.inputHistory ??= [];
    const history = game.inputHistory;
    let kept = 0;
    for (let i = 0; i < history.length; i++) {
        const input = history[i];
        if (input.seq > lastInputSeq) {
            if (i !== kept) history[kept] = input;
            kept++;
        }
    }
    if (kept !== history.length) history.length = kept;
}

export function handOffFfaInputs(game, previousHostId, newHostId, source) {
    if (!previousHostId || game.isSpectator || game.gamePhase !== 'playing') return;
    const saved = fixedProducer.get(game);
    fixedProducer.delete(game);
    if (source === 'partition_recovered' && saved?.host === newHostId) {
        // The temporary variable-clock authority never sent its taps to
        // this fixed host. Resume the original producer and its ordinals.
        game.inputSequence = saved.sequence;
        game.pendingInputs.length = 0;
        game.inputHistory = saved.history;
        producerHistory.set(game, saved.ring);
        game._pendingFfaInputGroup = null;
    } else if (game._fixedTickEnabled) {
        fixedProducer.set(game, {
            host: previousHostId,
            sequence: game.inputSequence,
            history: game.inputHistory?.slice() ?? [],
            ring: producerHistory.get(game)?.slice() ?? [],
        });
    }
    const ring = producerHistory.get(game);
    if (!ring?.length || newHostId === game.localPlayerId) return;
    // The next snapshot prunes to this authority's own watermark. If
    // PREPARE arrives first, the receiver also trims its validated prefix.
    const count = Math.min(game.inputSequence, ring.length);
    const history = [];
    for (let offset = count - 1; offset >= 0; offset -= 1) {
        const seq = game.inputSequence - offset;
        const input = ring[(seq - 1) % RESYNC_INPUT_BARRIER_MAX_FENCE_LEAD];
        if (input?.seq === seq) history.push(input);
    }
    game.inputHistory = history;
}

/** Advance only the contiguous prefix of commands the host has consumed. */
export function acknowledgeFfaInput(player, sequenceValue) {
    const sequence = Number(sequenceValue);
    if (!player || !Number.isSafeInteger(sequence) || sequence < 1) return false;
    const current = Number.isSafeInteger(player.lastInputSeq) ? player.lastInputSeq : 0;
    if (sequence <= current) return false;
    if (sequence - current > FFA_FIXED_INPUT_PENDING_COMMAND_LIMIT) return false;
    if (!(player._consumedInputSeqs instanceof Set)) player._consumedInputSeqs = new Set();
    player._consumedInputSeqs.add(sequence);
    let next = current + 1;
    while (player._consumedInputSeqs.delete(next)) next += 1;
    player.lastInputSeq = next - 1;
    return player.lastInputSeq > current;
}

// Once the owner predicts several locks ahead, the two boards may never
// visit the same piece again for history comparison. Recover once for
// the whole burst, with the usual input fence and request cooldown.
function recoverPlacementGap(game, player, steamId, reason) {
    if (!game.isHost || game.gamePhase !== 'playing' || !player.isAlive || player.awaitingSpawn
        || player.isDisconnected || game.hostResyncInputBarriers?.has(steamId)) return;
    const now = sessionTimeMs();
    const previous = game.resyncRequestAtByPeer.get(steamId);
    if (previous !== undefined && now - previous < game.network.fullSnapshotIntervalMs) return;
    if (routeFfaResync(game, steamId, reason)) game.resyncRequestAtByPeer.set(steamId, now);
}

function rejectPlacement(game, player, steamId, inputType, seq, reason) {
    acknowledgeFfaInput(player, seq);
    game._recordNetEvent?.('input_rejected', {
        steamId, inputType, seq, reason,
    });
}

/**
 * A falling network delay can deliver input for the peer's next spawn
 * before gravity locks the host's current piece. Hold validated commands
 * in order, outside the board. A resync must still wait for their ACKs.
 */
export function deferFfaPlacementInput(game, steamId, player, inputType, data) {
    const target = data.placement;
    if (target === undefined) return false;
    const placement = inputPlacement(player.gameState);
    if (placement === null) return false;
    let pending = futureInputsByGame.get(game);
    let queue = pending?.get(steamId);
    // The peer may have played a whole piece while this host was still
    // settling its predecessor. Keep excess moves and their following
    // drop together until spawn, without acknowledging them prematurely.
    if (target === placement && !queue && !movementBufferBlocked(player.gameState, inputType)) return false;
    if (!Number.isSafeInteger(target) || target < placement) {
        rejectPlacement(game, player, steamId, inputType, data.seq, 'stale_placement');
        if (Number.isSafeInteger(target) && target + 1 === placement && player.lastInputSeq === data.seq) {
            rememberStaleSteering(game, steamId, inputType, data);
        }
        return true;
    }
    if (target > placement + MAX_PLACEMENT_LEAD || queue?.length >= FFA_INPUT_BATCH_LIMIT) {
        rejectPlacement(game, player, steamId, inputType, data.seq, 'placement_limit');
        recoverPlacementGap(game, player, steamId, 'placement_limit');
        return true;
    }
    if (!pending) {
        pending = new Map();
        futureInputsByGame.set(game, pending);
    }
    if (!queue) {
        queue = [];
        pending.set(steamId, queue);
    }
    queue.push({
        player,
        inputType,
        data,
        life: player._respawnSeq,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        expires: sessionTimeMs() + MAX_PLACEMENT_WAIT_MS,
    });
    return true;
}

/**
 * A frozen peer can be several locks ahead after a missed spawn. Once
 * the last tap for a distant piece expires, playing its hard drop alone
 * would lock it in an unintended pose. Only pair the very next queued
 * command, and only if READY proves that it ends this recovery.
 */
function markUnsteeredDrop(game, steamId, command, queue, placement, now) {
    const { player, inputType, data } = command;
    if (queue.length !== 1 || (inputType !== 'move' && inputType !== 'rotate')
        || placement === null || data.placement < placement + 2
        || !game.isHost || game.gamePhase !== 'playing' || game._fixedTickEnabled
        || !player.isAlive || player.awaitingSpawn || player.isDisconnected
        || player.gameState.isProcessingPhysics || !player.gameState.currentPiece
        || player.lastInputSeq !== data.seq) return;
    const drop = queue[0];
    const barrier = game.hostResyncInputBarriers?.get(steamId);
    if (barrier?.status === 'requirement' && barrier.reason === 'placement_expired'
        && barrier.roundGeneration === command.round && barrier.inputFencePlayerId === steamId
        && barrier.expiresAt > now && barrier.inputFence === data.seq + 1
        && drop.player === player && drop.life === command.life
        && drop.round === command.round && drop.epoch === command.epoch
        && drop.data.seq === barrier.inputFence && drop.data.placement === data.placement
        && drop.inputType === 'drop' && drop.data.type === 'hard') {
        drop.expiredSteering = barrier;
    }
}

/** Drain only on the legacy host loop, never from a timer or inside a spawn callback. */
export function drainFfaPlacementInputs(game) {
    const pending = futureInputsByGame.get(game);
    if (!pending?.size) return;
    const now = sessionTimeMs();
    for (const [steamId, queue] of pending) {
        const player = game.players.get(steamId);
        while (queue.length) {
            const command = queue[0];
            const { inputType, data } = command;
            if (player !== command.player || command.round !== game.roundGeneration
                || command.epoch !== game.migrationEpoch) {
                queue.shift();
                continue;
            }
            const placement = inputPlacement(player.gameState);
            // A grounded piece may lock before the correction can arrive.
            // Prefer the next playable board, bounded by the original deadline.
            const orphaned = command.expiredSteering && command.expiredSteering.expiresAt > now
                && game.hostResyncInputBarriers?.get(steamId) === command.expiredSteering
                && placement !== null && data.placement > placement && player.gameState.currentPiece
                && !player.gameState.isProcessingPhysics && !player.gameState.isGrounded;
            const expired = orphaned || now > command.expires || !player.isAlive || player._respawnSeq !== command.life;
            if (!expired && (data.placement > placement
                || (data.placement === placement && movementBufferBlocked(player.gameState, inputType)))) break;
            queue.shift();
            if (expired || data.placement !== placement) {
                rejectPlacement(game, player, steamId, inputType, data.seq, 'placement_expired');
                if (now > command.expires && player._respawnSeq === command.life) {
                    markUnsteeredDrop(game, steamId, command, queue, placement, now);
                    recoverPlacementGap(game, player, steamId, 'placement_expired');
                }
            } else {
                game._applyValidatedInput(steamId, inputType, data, player);
            }
        }
        if (!queue.length) pending.delete(steamId);
    }
}

function fixedTickBaseOrdinal(inputs) {
    const ordinals = inputs.map((input) => Number(input.fixedTickOrdinal))
        .filter((ordinal) => Number.isInteger(ordinal) && ordinal >= 0);
    return ordinals.length > 0 ? Math.min(...ordinals) : null;
}

function getPeerFlushGroup(game) {
    const active = game._pendingFfaInputGroup;
    if (
        active
        && Number.isInteger(active.remaining)
        && active.remaining > 0
        && active.remaining <= game.pendingInputs.length
    ) return active;

    let size = Math.min(game.pendingInputs.length, FFA_INPUT_GROUP_LIMIT);
    const firstOrdinal = Number(game.pendingInputs[0]?.fixedTickOrdinal);
    if (game._ffaInputRecoveryStaged === true
        && Number.isInteger(firstOrdinal) && firstOrdinal >= 0) {
        while (size > 1
            && Number(game.pendingInputs[size - 1]?.fixedTickOrdinal) - firstOrdinal
                >= FFA_INPUT_ORDINAL_SPAN_LIMIT) size -= 1;
    }
    const id = (Number(game._ffaInputGroupSequence) || 0) + 1;
    const group = {
        id,
        remaining: size,
        chunkCount: Math.ceil(size / FFA_INPUT_BATCH_LIMIT),
        nextChunkIndex: 0,
        roundGeneration: Math.max(0, Math.floor(Number(game.roundGeneration) || 0)),
        fixedTickBaseOrdinal: fixedTickBaseOrdinal(game.pendingInputs.slice(0, size)),
    };
    game._ffaInputGroupSequence = id;
    game._pendingFfaInputGroup = group;
    return group;
}

/** Resolve one ordinal anchor for old single packets and reassembled groups. */
export function resolveFfaInputBatchBaseOrdinal(inputs, batchData, fixedTickEnabled) {
    if (fixedTickEnabled !== true) return null;
    const declared = batchData?.fixedTickBaseOrdinal == null
        ? NaN
        : Number(batchData.fixedTickBaseOrdinal);
    if (Number.isInteger(declared) && declared >= 0) return declared;
    return fixedTickBaseOrdinal(inputs);
}

/** Grant the canonical rate policy only to one structurally bounded fixed flush. */
export function validateFfaFixedInputGroup(inputs, batchData, fixedTickEnabled) {
    if (fixedTickEnabled !== true) return { valid: false, reason: 'fixed_tick_disabled' };
    if (!Array.isArray(inputs) || inputs.length === 0 || inputs.length > FFA_INPUT_GROUP_LIMIT) {
        return { valid: false, reason: 'fixed_input_group_size' };
    }

    const groupId = Number(batchData?.fixedTickGroupId);
    const chunkCount = Number(batchData?.fixedTickGroupChunkCount);
    const roundGeneration = Number(batchData?.fixedTickRoundGeneration);
    if (
        !Number.isSafeInteger(groupId)
        || groupId < 0
        || !Number.isSafeInteger(chunkCount)
        || chunkCount < 1
        || chunkCount > FFA_INPUT_GROUP_CHUNK_LIMIT
        || !Number.isSafeInteger(roundGeneration)
        || roundGeneration < 0
    ) return { valid: false, reason: 'fixed_input_group_metadata' };

    let previousOrdinal = -1;
    let previousSequence = null;
    let firstSimTick = null;
    let previousSimTick = null;
    let edgeOnlyCount = 0;
    const countsByOrdinal = new Map();
    for (const input of inputs) {
        const ordinal = Number(input?.fixedTickOrdinal);
        const sequence = Number(input?.seq);
        const simTick = Number(input?.simTick);
        const validMove = input?.type === 'move'
            && (input.data?.direction === -1 || input.data?.direction === 1);
        const validRotate = input?.type === 'rotate'
            && ['left', 'right', 'flip'].includes(input.data?.direction);
        const validDrop = input?.type === 'drop'
            && ['soft', 'hard'].includes(input.data?.type);
        if (
            !Number.isSafeInteger(ordinal)
            || ordinal < 0
            || ordinal < previousOrdinal
            || !Number.isSafeInteger(sequence)
            || sequence < 1
            || (previousSequence !== null && sequence !== previousSequence + 1)
            || !Number.isSafeInteger(simTick)
            || simTick < 0
            || (!validMove && !validRotate && !validDrop)
        ) return { valid: false, reason: 'fixed_input_order' };

        if (firstSimTick === null) firstSimTick = simTick;
        const firstOrdinal = Number(inputs[0].fixedTickOrdinal);
        if (simTick - firstSimTick !== ordinal - firstOrdinal) {
            return { valid: false, reason: 'fixed_input_sim_tick' };
        }
        if (previousOrdinal === ordinal && previousSimTick !== simTick) {
            return { valid: false, reason: 'fixed_input_sim_tick' };
        }

        const ordinalCount = (countsByOrdinal.get(ordinal) || 0) + 1;
        if (ordinalCount > FFA_INPUT_PER_ORDINAL_LIMIT) {
            return { valid: false, reason: 'fixed_input_ordinal_size' };
        }
        countsByOrdinal.set(ordinal, ordinalCount);
        if (validRotate || (validDrop && input.data.type === 'hard')) edgeOnlyCount += 1;
        previousOrdinal = ordinal;
        previousSequence = sequence;
        previousSimTick = simTick;
    }

    const firstOrdinal = Number(inputs[0].fixedTickOrdinal);
    const declaredBase = batchData.fixedTickBaseOrdinal == null
        ? NaN
        : Number(batchData.fixedTickBaseOrdinal);
    if (
        declaredBase !== firstOrdinal
        || previousOrdinal - firstOrdinal >= FFA_INPUT_ORDINAL_SPAN_LIMIT
    ) return { valid: false, reason: 'fixed_input_ordinal_span' };

    const producerLimit = PLAYER_INPUT_EDGE_CAPACITY
        + (PLAYER_INPUT_REPEAT_CAPACITY_PER_TICK * countsByOrdinal.size);
    if (inputs.length > producerLimit || edgeOnlyCount > PLAYER_INPUT_EDGE_CAPACITY) {
        return { valid: false, reason: 'fixed_input_producer_shape' };
    }

    return {
        valid: true,
        reason: null,
        metrics: {
            groupId,
            roundGeneration,
            firstOrdinal,
            lastOrdinal: previousOrdinal,
            firstSequence: Number(inputs[0].seq),
            lastSequence: previousSequence,
            firstSimTick,
            lastSimTick: previousSimTick,
        },
    };
}

function getHostProgress(game) {
    let progress = hostProgressByGame.get(game);
    if (!progress) {
        progress = new Map();
        hostProgressByGame.set(game, progress);
    }
    return progress;
}

function readNonNegativeClock(value, fallback = 0) {
    const numeric = Number(value);
    return Math.max(0, Math.floor(Number.isFinite(numeric) ? numeric : fallback));
}

function validateFfaFixedInputProgress(game, steamId, fixedGroup) {
    if (!fixedGroup.valid || !fixedGroup.metrics) return fixedGroup;
    const { metrics } = fixedGroup;
    const progressByPeer = getHostProgress(game);
    let previous = progressByPeer.get(steamId);
    if (metrics.roundGeneration !== Math.max(0, Math.floor(Number(game.roundGeneration) || 0))) {
        return { valid: false, reason: 'fixed_input_round' };
    }

    // A new process has its own fixed tick ordinal and group clock. Its
    // first sequence still has to follow the last command from the old one.
    if (previous?.producerRetired) {
        if (game.players?.get?.(steamId)?.lastInputSeq < previous.lastSequence) {
            return { valid: false, reason: 'fixed_input_progression', fatal: false };
        }
        progressByPeer.delete(steamId);
        previous = null;
    }

    if (!previous) {
        const lastAppliedSequence = Number(game.players?.get?.(steamId)?.lastInputSeq ?? 0);
        if (!Number.isSafeInteger(lastAppliedSequence) || lastAppliedSequence < 0) {
            return {
                valid: false,
                reason: 'fixed_input_progression',
                fatal: true,
            };
        }
        if (metrics.firstSequence !== lastAppliedSequence + 1) {
            return {
                valid: false,
                reason: 'fixed_input_progression',
                gap: metrics.firstSequence > lastAppliedSequence + 1,
                fatal: false,
            };
        }
    }

    if (previous) {
        const sameRound = metrics.roundGeneration === previous.roundGeneration;
        // Recovery groups may skip transport IDs, but both IDs and commands
        // must move forward from the last complete canonical group.
        if (
            metrics.groupId <= previous.groupId
            || metrics.firstSequence <= previous.lastSequence
        ) return { valid: false, reason: 'fixed_input_progression', fatal: false };
        if (
            metrics.firstSimTick <= previous.lastSimTick
            || (sameRound && metrics.firstOrdinal <= previous.lastOrdinal)
            || (sameRound
                && metrics.firstSimTick - previous.lastSimTick
                    !== metrics.firstOrdinal - previous.lastOrdinal)
        ) return { valid: false, reason: 'fixed_input_progression', fatal: true };
        if (sameRound && metrics.firstSequence > previous.lastSequence + 1) {
            return {
                valid: false,
                reason: 'fixed_input_progression',
                gap: true,
                fatal: false,
            };
        }
    }

    const bufferTick = Number(game.inputJitterBuffer?.currentTick);
    const bufferCurrentTick = readNonNegativeClock(
        bufferTick,
        readNonNegativeClock(game.simTick),
    );
    const processCursor = readNonNegativeClock(
        game.inputJitterBuffer?.processCursor,
        bufferCurrentTick,
    );
    const groupSpan = metrics.lastSimTick - metrics.firstSimTick;
    const sameRound = previous?.roundGeneration === metrics.roundGeneration;
    const bufferClockEpoch = readNonNegativeClock(game.inputJitterBuffer?.clockEpoch);
    const bufferClockReset = sameRound
        && (
            previous.bufferClockEpoch !== bufferClockEpoch
            || (Number.isFinite(previous.bufferCurrentTick)
                && bufferCurrentTick < previous.bufferCurrentTick)
        );
    const previousPending = sameRound
        && !bufferClockReset
        && previous.lastScheduleTick >= processCursor;
    let firstScheduleTick = sameRound && !bufferClockReset
        ? previous.lastScheduleTick + (metrics.firstSimTick - previous.lastSimTick)
        : bufferCurrentTick;
    if (
        previous
        && !previousPending
        && (
            firstScheduleTick < processCursor
            || firstScheduleTick > bufferCurrentTick + FFA_FIXED_INPUT_REBASE_LEAD_TICKS
        )
    ) firstScheduleTick = bufferCurrentTick;
    if (previousPending) firstScheduleTick = Math.max(firstScheduleTick, previous.lastScheduleTick + 1);
    firstScheduleTick = Math.max(firstScheduleTick, processCursor);
    const lastScheduleTick = firstScheduleTick + groupSpan;
    if (lastScheduleTick > bufferCurrentTick + FFA_FIXED_INPUT_FUTURE_TICKS) {
        return { valid: false, reason: 'fixed_input_schedule_window' };
    }

    return {
        valid: true,
        reason: null,
        metrics: {
            ...metrics,
            firstScheduleTick,
            lastScheduleTick,
            bufferCurrentTick,
            bufferClockEpoch,
        },
    };
}

function commitFfaFixedInputProgress(game, steamId, fixedGroup) {
    if (fixedGroup.valid && fixedGroup.metrics) {
        getHostProgress(game).set(steamId, fixedGroup.metrics);
    }
}

function validateFfaLegacyInputProgress(game, steamId, inputs) {
    if (!Array.isArray(inputs) || inputs.length === 0) {
        return { valid: false, reason: 'legacy_input_order' };
    }
    let previousSequence = null;
    for (const input of inputs) {
        const sequence = Number(input?.seq);
        const validMove = input?.type === 'move'
            && (input.data?.direction === -1 || input.data?.direction === 1);
        const validRotate = input?.type === 'rotate'
            && ['left', 'right', 'flip'].includes(input.data?.direction);
        const validDrop = input?.type === 'drop'
            && ['soft', 'hard'].includes(input.data?.type);
        if (!Number.isSafeInteger(sequence) || sequence < 1
            || (previousSequence !== null && sequence !== previousSequence + 1)
            || (!validMove && !validRotate && !validDrop)) {
            return { valid: false, reason: 'legacy_input_order' };
        }
        previousSequence = sequence;
    }

    let progress = hostLegacyProgressByGame.get(game);
    if (!progress) {
        progress = new Map();
        hostLegacyProgressByGame.set(game, progress);
    }
    const roundGeneration = Math.max(0, Math.floor(Number(game.roundGeneration) || 0));
    const previous = progress.get(steamId);
    const baseline = previous?.roundGeneration === roundGeneration
        ? previous.lastSequence : Number(game.players?.get?.(steamId)?.lastInputSeq ?? 0);
    const firstSequence = Number(inputs[0].seq);
    if (!Number.isSafeInteger(baseline) || baseline < 0) {
        return { valid: false, reason: 'legacy_input_progression' };
    }
    if (firstSequence <= baseline) {
        return { valid: false, reason: 'legacy_input_progression' };
    }
    if (firstSequence !== baseline + 1) {
        return { valid: false, reason: 'legacy_input_gap', gap: true };
    }
    return {
        valid: true,
        metrics: { roundGeneration, lastSequence: previousSequence },
    };
}

function commitFfaLegacyInputProgress(game, steamId, progress, earlyFrom) {
    if (!progress.valid || !progress.metrics) return;
    let byPeer = hostLegacyProgressByGame.get(game);
    if (!byPeer) {
        byPeer = new Map();
        hostLegacyProgressByGame.set(game, byPeer);
    }
    if (earlyFrom !== undefined) {
        const previous = byPeer.get(steamId);
        progress.metrics.earlyFrom = previous?.roundGeneration === progress.metrics.roundGeneration
            ? previous.earlyFrom ?? earlyFrom : earlyFrom;
    }
    byPeer.set(steamId, progress.metrics);
}

// Reliable originals of early commands arrive in sequence. Account for
// each once, separately from unsolicited replays. Neither can apply twice.
function receivedDropOriginal(game, steamId, inputs) {
    const progress = hostLegacyProgressByGame.get(game)?.get(steamId);
    if (progress?.earlyFrom === undefined || progress.roundGeneration !== game.roundGeneration
        || !inputs.length || !inputs.every((item, i) => item?.seq === progress.earlyFrom + i)) return false;
    progress.earlyFrom += inputs.length;
    if (progress.earlyFrom > progress.lastSequence) delete progress.earlyFrom;
    game._recordNetEvent?.('input_drop_original', { steamId, count: inputs.length });
    return true;
}

function trimReceivedInputPrefix(game, steamId, inputs, fixedTickEnabled) {
    const roundGeneration = Math.max(0, Math.floor(Number(game.roundGeneration) || 0));
    const progress = (fixedTickEnabled ? hostProgressByGame : hostLegacyProgressByGame)
        .get(game)?.get(steamId);
    const baseline = progress?.roundGeneration === roundGeneration
        ? progress.lastSequence : Number(game.players?.get?.(steamId)?.lastInputSeq ?? 0);
    if (!Number.isSafeInteger(baseline) || baseline < 0) return inputs;
    const firstUnseen = inputs.findIndex((input) => Number(input?.seq) > baseline);
    return firstUnseen < 0 ? [] : inputs.slice(firstUnseen);
}

/**
 * An active seat has restarted its client. Retain all validated commands
 * already waiting for their tick or piece. READY must cover those too,
 * even if they run after HELLO. A partial or unscheduled group is uncommitted.
 */
export function retireFfaInputProducer(game, steamId) {
    const applied = game.players?.get(steamId)?.lastInputSeq ?? 0;
    hostGroupsByGame.get(game)?.delete(steamId);
    hostPendingGroupsByGame.get(game)?.delete(steamId);
    const held = futureInputsByGame.get(game)?.get(steamId)?.at(-1);
    if (held) return Math.max(applied, held.data.seq);
    const previous = hostProgressByGame.get(game)?.get(steamId);
    if (!game._fixedTickEnabled || !previous || previous.roundGeneration !== game.roundGeneration) return applied;
    previous.producerRetired = true;
    return Math.max(applied, previous.lastSequence);
}

/** Clear transport continuity when a peer identity leaves this game object. */
export function resetFfaInputTransport(game, steamId = null) {
    const groups = hostGroupsByGame.get(game);
    const progress = hostProgressByGame.get(game);
    const pending = hostPendingGroupsByGame.get(game);
    const legacy = hostLegacyProgressByGame.get(game);
    if (steamId == null) {
        game?.players?.forEach((player) => player._consumedInputSeqs?.clear?.());
        groups?.clear();
        progress?.clear();
        pending?.clear();
        legacy?.clear();
        hostGroupsByGame.delete(game);
        hostProgressByGame.delete(game);
        hostPendingGroupsByGame.delete(game);
        hostLegacyProgressByGame.delete(game);
        futureInputsByGame.delete(game);
        return;
    }
    groups?.delete(steamId);
    progress?.delete(steamId);
    pending?.delete(steamId);
    legacy?.delete(steamId);
    futureInputsByGame.get(game)?.delete(steamId);
    game?.players?.get?.(steamId)?._consumedInputSeqs?.clear?.();
}

/** Discard unsent/reconciliation input from a board generation that just ended. */
export function resetFfaInputProducer(game) {
    producerHistory.delete(game);
    fixedProducer.delete(game);
    if (Array.isArray(game?.pendingInputs)) game.pendingInputs.length = 0;
    if (Array.isArray(game?.inputHistory)) game.inputHistory.length = 0;
    if (game) {
        game.inputSequence = 0;
        game._ffaInputGroupSequence = 0;
        game._pendingFfaInputGroup = null;
        game._ffaInputRecoveryStaged = false;
    }
}

/** Restage every locally retained, unacknowledged command for barrier recovery. */
export function stageFfaInputRecovery(game, appliedSequence) {
    const inputSequence = Number(game?.inputSequence);
    if (!Number.isSafeInteger(inputSequence) || inputSequence < 0) return 0;
    // PREPARE can beat the new host's first snapshot. Its optional applied
    // prefix saves a redundant history upload. It never advances the fence.
    const floor = Number.isSafeInteger(appliedSequence) && appliedSequence >= 0
        && appliedSequence <= inputSequence ? appliedSequence : 0;
    const bySequence = new Map();
    const candidates = [
        ...(Array.isArray(game.inputHistory) ? game.inputHistory : []),
        ...(Array.isArray(game.pendingInputs) ? game.pendingInputs : []),
    ];
    candidates.forEach((input) => {
        const sequence = Number(input?.seq);
        if (Number.isSafeInteger(sequence) && sequence > floor && sequence <= inputSequence) {
            bySequence.set(sequence, input);
        }
    });
    game.pendingInputs = Array.from(bySequence.entries())
        .sort(([left], [right]) => left - right)
        .map(([, input]) => input);
    game._pendingFfaInputGroup = null;
    game._ffaInputRecoveryStaged = game.pendingInputs.length > 0;
    return game.pendingInputs.length;
}

/** Start a fresh per-round input sequence and discard all prior transport state. */
export function resetFfaInputEpoch(game) {
    cancelResyncInputBarriers(game, 'input_epoch');
    resetFfaInputProducer(game);
    resetFfaInputTransport(game);
    game?.players?.forEach((player) => {
        player.lastInputSeq = 0;
        player._consumedInputSeqs?.clear?.();
    });
}

/**
 * Keep synchronous taps in one ordered batch without waiting another
 * render frame. A manual flush, new round or handoff retires this work.
 * The fixed clock and resync barrier manage their own flush boundaries.
 */
export function scheduleFfaInputFlush(game, first) {
    const { unifiedLoop: loop, network } = game;
    if (!loop?.isRunning || game._fixedTickEnabled || game.pendingInputs[0] !== first
        || !network?.sendP2PMessage) return;
    const { runGeneration } = loop;
    const { roundGeneration, migrationEpoch } = game;
    const { hostSteamId, matchNonce } = network;
    queueMicrotask(() => {
        if (game._disposed || game.isHost || game.isSpectator || game.gamePhase !== 'playing'
            || game._fixedTickEnabled || game.resyncInputFrozen || game._ffaInputRecoveryStaged
            || game.pendingInboundResyncApply || game._pendingRoundStart
            || game.pendingInputs?.[0] !== first || game.unifiedLoop !== loop
            || !loop.isRunning || loop.runGeneration !== runGeneration
            || game.roundGeneration !== roundGeneration || game.migrationEpoch !== migrationEpoch
            || game.network !== network || network.hostSteamId !== hostSteamId
            || network.matchNonce !== matchNonce) return;
        game.flushInputBatch();
    });
}

/** Flush ordered peer inputs without exceeding the host's validation cap. */
export function flushFfaInputBatches(game) {
    if (!Array.isArray(game?.pendingInputs) || game.pendingInputs.length === 0) return 0;

    let sent = 0;
    while (game.pendingInputs.length > 0) {
        const group = getPeerFlushGroup(game);
        const count = Math.min(FFA_INPUT_BATCH_LIMIT, group.remaining);
        const inputs = game.pendingInputs.slice(0, count);
        const groupFinal = group.nextChunkIndex === group.chunkCount - 1;
        const delivered = game.network.sendP2PMessage(game.network.hostSteamId, MessageTypes.GAME_INPUT_BATCH, {
            inputs,
            lastAck: game.lastAckedTick,
            tick: game.hostTick,
            simTick: game.simTick || 0,
            fixedTickBaseOrdinal: group.fixedTickBaseOrdinal,
            fixedTickGroupId: group.id,
            fixedTickRoundGeneration: group.roundGeneration,
            fixedTickGroupChunkIndex: group.nextChunkIndex,
            fixedTickGroupChunkCount: group.chunkCount,
            fixedTickGroupFinal: groupFinal,
        });
        if (delivered !== false && group.chunkCount === 1) onReliableInputBatch(game, inputs, delivered === true);
        game.pendingInputs.splice(0, inputs.length);
        group.remaining -= inputs.length;
        group.nextChunkIndex += 1;
        if (groupFinal) game._pendingFfaInputGroup = null;
        sent += 1;
    }
    game._ffaInputRecoveryStaged = false;
    return sent;
}

/** Reassemble one bounded peer flush before any input reaches host scheduling. */
export function assembleFfaInputBatch(game, steamId, batchData, packetInputs) {
    const groupId = Number(batchData?.fixedTickGroupId);
    if (!Number.isInteger(groupId) || groupId < 0) return packetInputs;

    const chunkIndex = Number(batchData.fixedTickGroupChunkIndex);
    const chunkCount = Number(batchData.fixedTickGroupChunkCount);
    const expectedFinal = chunkIndex === chunkCount - 1;
    const validMetadata = Number.isInteger(chunkIndex)
        && Number.isInteger(chunkCount)
        && chunkCount > 0
        && chunkCount <= FFA_INPUT_GROUP_CHUNK_LIMIT
        && chunkIndex >= 0
        && chunkIndex < chunkCount
        && batchData.fixedTickGroupFinal === expectedFinal
        && packetInputs.length > 0
        && (expectedFinal || packetInputs.length === FFA_INPUT_BATCH_LIMIT);
    if (!validMetadata) {
        game._recordNetEvent?.('input_rejected', {
            steamId,
            reason: 'input_group_metadata',
        });
        return null;
    }

    let groups = hostGroupsByGame.get(game);
    if (!groups) {
        groups = new Map();
        hostGroupsByGame.set(game, groups);
    }
    let group = groups.get(steamId);
    if (group && group.id !== groupId && groupId < group.id) {
        game._recordNetEvent?.('input_rejected', {
            steamId,
            reason: 'input_group_stale',
        });
        return null;
    }
    if (!group || group.id !== groupId) {
        if (group && group.chunks.size !== group.chunkCount) {
            game._recordNetEvent?.('input_rejected', {
                steamId,
                reason: 'input_group_superseded',
            });
        }
        group = {
            id: groupId,
            chunkCount,
            chunks: new Map(),
            inputCount: 0,
            rejected: false,
            roundGeneration: batchData.fixedTickRoundGeneration,
            fixedTickBaseOrdinal: batchData.fixedTickBaseOrdinal,
        };
        groups.set(steamId, group);
    }

    if (
        group.chunkCount !== chunkCount
        || group.roundGeneration !== batchData.fixedTickRoundGeneration
        || group.fixedTickBaseOrdinal !== batchData.fixedTickBaseOrdinal
        || group.chunks.has(chunkIndex)
    ) {
        group.rejected = true;
        game._recordNetEvent?.('input_rejected', {
            steamId,
            reason: 'input_group_inconsistent',
        });
    }
    if (!group.chunks.has(chunkIndex)) {
        group.chunks.set(chunkIndex, packetInputs);
        group.inputCount += packetInputs.length;
    }
    if (group.inputCount > FFA_INPUT_GROUP_LIMIT) group.rejected = true;

    if (group.chunks.size !== group.chunkCount) return null;
    groups.delete(steamId);
    if (group.rejected || group.inputCount > FFA_INPUT_GROUP_LIMIT) {
        game._recordNetEvent?.('input_rejected', {
            steamId,
            reason: 'input_group_rejected',
        });
        return null;
    }
    batchData.fixedTickBaseOrdinal = group.fixedTickBaseOrdinal;
    return Array.from(
        { length: group.chunkCount },
        (_, index) => group.chunks.get(index),
    ).flat();
}

function recordFixedInputRejection(game, steamId, reason) {
    game._recordNetEvent?.('input_rejected', { steamId, reason });
}

function dispatchFfaInputGroup(game, steamId, inputs, batchData, timestamp, fixedGroup) {
    commitFfaFixedInputProgress(game, steamId, fixedGroup);
    const seqs = inputs.map((input) => Number(input.seq)).filter((seq) => Number.isFinite(seq));
    const firstFixedOrdinal = resolveFfaInputBatchBaseOrdinal(
        inputs,
        batchData,
        game._fixedTickEnabled,
    );
    game._recordNetEvent?.('input_batch_accepted', {
        steamId,
        count: inputs.length,
        minSeq: seqs.length ? Math.min(...seqs) : null,
        maxSeq: seqs.length ? Math.max(...seqs) : null,
        clientTick: batchData.tick,
        lastAck: batchData.lastAck,
    });

    inputs.forEach((input) => {
        if (!['move', 'rotate', 'drop'].includes(input.type)) return;
        const fixedTickOrdinal = Number(input.fixedTickOrdinal);
        const fixedTickOffset = firstFixedOrdinal !== null
            && Number.isInteger(fixedTickOrdinal)
            && fixedTickOrdinal >= firstFixedOrdinal
            ? fixedTickOrdinal - firstFixedOrdinal
            : undefined;
        const fixedTickTargetTick = fixedGroup.valid
            ? fixedGroup.metrics.firstScheduleTick
                + (Number(input.simTick) - fixedGroup.metrics.firstSimTick)
            : undefined;
        game.processPlayerInput(
            steamId,
            input.type,
            {
                ...(input.data || {}),
                seq: input.seq,
                tick: input.tick,
                simTick: input.simTick ?? batchData.simTick,
                fixedTickOrdinal: Number.isInteger(fixedTickOrdinal)
                    ? fixedTickOrdinal
                    : undefined,
                fixedTickOffset,
                fixedTickCanonical: fixedGroup.valid,
                fixedTickTargetTick,
                fixedTickFutureAllowance: fixedGroup.valid
                    ? FFA_FIXED_INPUT_FUTURE_TICKS
                    : undefined,
            },
            input.timestamp || timestamp,
            { fixedTickCanonical: fixedGroup.valid },
        );
    });
}

function getHostPendingGroups(game) {
    let pending = hostPendingGroupsByGame.get(game);
    if (!pending) {
        pending = new Map();
        hostPendingGroupsByGame.set(game, pending);
    }
    return pending;
}

/** Drain complete canonical groups as host scheduling capacity becomes available. */
export function drainFfaInputBatches(game, onlySteamId = null) {
    const pending = hostPendingGroupsByGame.get(game);
    if (!game?.isHost || !pending) return 0;
    const steamIds = onlySteamId == null ? Array.from(pending.keys()) : [onlySteamId];
    let accepted = 0;

    steamIds.forEach((steamId) => {
        const queue = pending.get(steamId);
        while (queue?.length > 0) {
            const group = queue[0];
            const fixedGroup = validateFfaFixedInputProgress(
                game,
                steamId,
                group.fixedGroup,
            );
            if (!fixedGroup.valid && fixedGroup.reason === 'fixed_input_schedule_window') break;
            queue.shift();
            if (!fixedGroup.valid) {
                recordFixedInputRejection(game, steamId, fixedGroup.reason);
                if (fixedGroup.gap) {
                    queue.length = 0;
                    routeFfaResync(game, steamId, 'fixed_input_gap');
                    break;
                }
                if (fixedGroup.fatal) {
                    queue.length = 0;
                    game.kickPlayer?.(steamId, 'fixed_input_continuity_gap');
                    break;
                }
                continue;
            }
            dispatchFfaInputGroup(
                game,
                steamId,
                group.inputs,
                group.batchData,
                group.timestamp,
                fixedGroup,
            );
            accepted += 1;
        }
        if (queue?.length === 0) pending.delete(steamId);
    });
    return accepted;
}

/** Validate, reassemble, schedule, and rate-brand one peer input packet. */
export function processFfaInputBatch(game, steamId, packet, timestamp, ready = undefined) {
    if (!game?.isHost) return;
    const player = game.players?.get?.(steamId);
    if (!player || steamId === game.localPlayerId) {
        recordFixedInputRejection(game, steamId, 'unknown_peer');
        return;
    }
    const hint = packet?.dropHint !== undefined;
    if (hint && (packet.inputs !== undefined || packet.fixedTickGroupId !== undefined
        || hostGroupsByGame.get(game)?.has(steamId) || futureInputsByGame.get(game)?.has(steamId))) return;
    const batchData = hint ? { inputs: readDropHint(game, steamId, player, packet, ready) } : packet;
    const packetInputs = batchData?.inputs;
    if (!Array.isArray(packetInputs)) return;
    if (packetInputs.length > FFA_INPUT_BATCH_LIMIT) {
        console.warn(`[FFA] Batch too large from ${steamId}: ${packetInputs.length}`);
        return;
    }

    if (batchData.fixedTickGroupId != null) {
        const packetRound = Number(batchData.fixedTickRoundGeneration);
        const hostRound = Math.max(0, Math.floor(Number(game.roundGeneration) || 0));
        if (!Number.isSafeInteger(packetRound) || packetRound !== hostRound) {
            recordFixedInputRejection(game, steamId, 'fixed_input_round');
            return;
        }
    }

    let inputs = assembleFfaInputBatch(game, steamId, batchData, packetInputs);
    if (!inputs) return;
    const untrimmedInputs = inputs;
    inputs = trimReceivedInputPrefix(game, steamId, inputs, game._fixedTickEnabled === true);
    if (inputs.length === 0) {
        if (hint || (!game._fixedTickEnabled && receivedDropOriginal(game, steamId, untrimmedInputs))) return;
        if (Number.isSafeInteger(batchData.fixedTickGroupId) && batchData.fixedTickGroupId >= 0
            && batchData.fixedTickRoundGeneration === game.roundGeneration) {
            noteResyncReplay(game, steamId, untrimmedInputs);
        }
        recordFixedInputRejection(
            game,
            steamId,
            game._fixedTickEnabled ? 'fixed_input_progression' : 'legacy_input_progression',
        );
        return;
    }
    if (inputs !== untrimmedInputs && game._fixedTickEnabled === true) {
        batchData.fixedTickBaseOrdinal = inputs[0].fixedTickOrdinal;
    }
    const fixedGroup = validateFfaFixedInputGroup(inputs, batchData, game._fixedTickEnabled);
    if (game._fixedTickEnabled === true && batchData.fixedTickGroupId != null) {
        if (!fixedGroup.valid) {
            recordFixedInputRejection(game, steamId, fixedGroup.reason);
            return;
        }
        const pending = getHostPendingGroups(game);
        const queue = pending.get(steamId) || [];
        const duplicatePending = queue.some((group) => (
            group.fixedGroup.metrics.groupId === fixedGroup.metrics.groupId
            && group.fixedGroup.metrics.roundGeneration === fixedGroup.metrics.roundGeneration
        ));
        if (duplicatePending) {
            recordFixedInputRejection(game, steamId, 'fixed_input_pending_duplicate');
            return;
        }
        const pendingCommands = queue.reduce((total, group) => total + group.inputs.length, 0);
        if (
            queue.length >= FFA_FIXED_INPUT_PENDING_GROUP_LIMIT
            || pendingCommands + inputs.length > FFA_FIXED_INPUT_PENDING_COMMAND_LIMIT
        ) {
            recordFixedInputRejection(game, steamId, 'fixed_input_pending_overflow');
            game.kickPlayer?.(steamId, 'fixed_input_backpressure_overflow');
            return;
        }
        queue.push({
            inputs,
            batchData,
            timestamp,
            fixedGroup,
        });
        pending.set(steamId, queue);
        drainFfaInputBatches(game, steamId);
        return;
    }

    const legacyProgress = validateFfaLegacyInputProgress(game, steamId, inputs);
    if (!legacyProgress.valid) {
        // An unordered suffix may beat an earlier reliable batch. Only
        // a gap in the ordered stream is evidence of missing input.
        if (hint) return;
        recordFixedInputRejection(game, steamId, legacyProgress.reason);
        if (legacyProgress.gap) routeFfaResync(game, steamId, 'legacy_input_gap');
        return;
    }
    commitFfaLegacyInputProgress(game, steamId, legacyProgress, hint ? inputs[0].seq : undefined);

    dispatchFfaInputGroup(game, steamId, inputs, batchData, timestamp, fixedGroup);
}
