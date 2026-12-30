// @ts-check

import { readVersusGameType } from '../versus-rules.js';

/** @typedef {'download'|'busy'|'idle'} JoinSyncpointStatus */

/**
 * @typedef {Object} JoinSyncpointPlayer
 * @property {string} [steamId]
 * @property {string} [id]
 * @property {{isProcessingPhysics?: boolean}} [gameState]
 */

/**
 * @typedef {Object} PacketApplicationBlocker
 * @property {'packet_application'} kind
 * @property {number} depth
 */

/**
 * @typedef {Object} FixedTickApplicationBlocker
 * @property {'fixed_tick_application'} kind
 * @property {number} depth
 */

/**
 * @typedef {Object} ActivePhysicsBlocker
 * @property {'active_physics'} kind
 * @property {string} playerId
 */

/**
 * @typedef {Object} PendingRoundStartBlocker
 * @property {'pending_round_start'} kind
 */

/** @typedef {PacketApplicationBlocker|FixedTickApplicationBlocker|ActivePhysicsBlocker|PendingRoundStartBlocker} JoinSyncpointBlocker */

/**
 * @typedef {Object} JoinSyncpointInput
 * @property {string} [gamePhase]
 * @property {number} [simTick]
 * @property {number} [roundGeneration]
 * @property {Map<unknown, JoinSyncpointPlayer>|Iterable<JoinSyncpointPlayer>} [players]
 * @property {number} [packetApplicationDepth]
 * @property {number} [fixedTickApplicationDepth]
 * @property {boolean} [roundStartPending]
 */

/**
 * @typedef {Object} JoinSyncpointMarker
 * @property {JoinSyncpointStatus} status
 * @property {boolean} safe
 * @property {number} simTick
 * @property {number} roundGeneration
 * @property {JoinSyncpointBlocker[]} blockers
 */

/** @param {unknown} value */
function normalizeCounter(value) {
    return Number.isInteger(value) && Number(value) >= 0 ? Number(value) : 0;
}

/** @param {unknown} value */
function normalizeDepth(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return 0;
    return Math.max(1, Math.floor(numeric));
}

/**
 * @param {JoinSyncpointInput['players']} players
 * @returns {Array<{key: unknown, player: JoinSyncpointPlayer}>}
 */
function normalizePlayers(players) {
    if (!players) return [];
    if (players instanceof Map) {
        return Array.from(players, ([key, player]) => ({ key, player }));
    }
    return Array.from(players, (player, index) => ({ key: index, player }));
}

/**
 * Compute a stable marker for the only windows in which join/resync snapshots
 * may be captured. The evaluator is deliberately pure: callers own the
 * application-depth counters and must recompute immediately before capture.
 *
 * `latestPhysicsPromise` and current-piece presence are intentionally not
 * consulted. The online path retains settled physics promises, while dead,
 * waiting, and line-clear states may legitimately have no current piece.
 * `isProcessingPhysics` is the live cascade/async-physics ownership signal.
 *
 * @param {JoinSyncpointInput} input
 * @returns {JoinSyncpointMarker}
 */
export function computeJoinSyncpoint(input = {}) {
    const packetApplicationDepth = normalizeDepth(input.packetApplicationDepth);
    const fixedTickApplicationDepth = normalizeDepth(input.fixedTickApplicationDepth);
    /** @type {JoinSyncpointBlocker[]} */
    const blockers = [];

    if (packetApplicationDepth > 0) {
        blockers.push({ kind: 'packet_application', depth: packetApplicationDepth });
    }
    if (fixedTickApplicationDepth > 0) {
        blockers.push({ kind: 'fixed_tick_application', depth: fixedTickApplicationDepth });
    }
    if (input.roundStartPending === true) {
        blockers.push({ kind: 'pending_round_start' });
    }

    const activePhysicsPlayers = normalizePlayers(input.players)
        .filter(({ player }) => player?.gameState?.isProcessingPhysics === true)
        .map(({ key, player }) => String(player.steamId ?? player.id ?? key))
        .sort((left, right) => left.localeCompare(right));
    activePhysicsPlayers.forEach((playerId) => {
        blockers.push({ kind: 'active_physics', playerId });
    });

    /** @type {JoinSyncpointStatus} */
    let status = input.gamePhase === 'playing' ? 'idle' : 'download';
    if (blockers.length > 0) status = 'busy';

    return {
        status,
        safe: status !== 'busy',
        simTick: normalizeCounter(input.simTick),
        roundGeneration: normalizeCounter(input.roundGeneration),
        blockers,
    };
}

/** @param {Record<string, any>} game */
export function computeFfaJoinSyncpoint(game) {
    return computeJoinSyncpoint({
        gamePhase: game.gamePhase,
        simTick: game.simTick,
        roundGeneration: game.roundGeneration,
        players: game.players,
        packetApplicationDepth: game._networkDispatch?.depth,
        fixedTickApplicationDepth: game._fixedTickApplicationDepth,
        roundStartPending: typeof game._pendingRoundStart === 'function',
    });
}

/** @param {Record<string, any>} game */
export function refreshFfaJoinSyncpoint(game) {
    const marker = computeFfaJoinSyncpoint(game);
    game.joinSyncpoint = marker;
    game.syncpoint = marker.status;
    return marker;
}

/**
 * Refresh the host's join syncpoint. It is no longer broadcast: no peer reads it, and
 * the broadcast cost every peer two reliable messages per line clear (about 280 per 20
 * clears in an eight-player lobby), queued ahead of the messages that matter.
 * @param {Record<string, any>} game
 */
export function publishFfaJoinSyncpoint(game) {
    return refreshFfaJoinSyncpoint(game);
}

/** @param {Record<string, any>} game @param {Record<string, any>} [data] */
export function adoptFfaJoinSyncpoint(game, data = {}) {
    /** @type {JoinSyncpointStatus} */
    let status = game.syncpoint === 'busy' || game.syncpoint === 'idle'
        ? game.syncpoint : 'download';
    if (data.syncpoint === 'download' || data.syncpoint === 'busy' || data.syncpoint === 'idle') {
        status = data.syncpoint;
    }
    const marker = {
        status,
        safe: status !== 'busy',
        simTick: normalizeCounter(data.simTick ?? game.joinSyncpoint?.simTick ?? game.simTick),
        roundGeneration: normalizeCounter(
            data.roundGeneration ?? game.joinSyncpoint?.roundGeneration ?? game.roundGeneration,
        ),
        blockers: Array.isArray(data.blockers) ? data.blockers : [],
    };
    game.joinSyncpoint = marker;
    game.syncpoint = status;
    return marker;
}

/** @param {Record<string, any>} game @param {string} steamId */
export function outgoingResyncFor(game, steamId) {
    if (!(game.resyncTransfers instanceof Map)) return null;
    for (const transfer of game.resyncTransfers.values()) {
        if (transfer.steamId === steamId) return transfer;
    }
    return null;
}

/** A repair can only replace the predicting player's current life in ordinary FFA.
 * @param {Record<string, any>} game @param {string} id
 * @param {boolean} [superseded] Only a receiver with a newer confirmed knockout may retire a dead board.
 */
export function supportsBoardRepair(game, id, superseded = false) {
    const player = game.players?.get(id);
    return !game._disposed && game.gamePhase === 'playing' && !game._pendingRoundStart
        && game._peerLocalSimEnabled && !game._fixedTickEnabled && !game._downloadJoinEnabled
        && readVersusGameType(game.matchConfig) === 'ffa' && !game.matchConfig?.hotPotato
        && !game.hotPotatoState?.enabled && player?.isAlive === !superseded && !player.awaitingSpawn
        && !player.isDisconnected && !player.gameState?.isProcessingPhysics;
}

// Peer board comparison and host placement rejection both correct one
// predicted board. Connection, round, transport and retry repairs remain global.
const BOARD_REPAIR_REASONS = new Set(['desync_detected', 'placement_expired', 'placement_limit']);

/** Leave the global marker busy. Only unrelated physics may be outside the capture.
 * @param {Record<string, any>} game @param {string} id @param {JoinSyncpointMarker} marker
 */
export function canCaptureBoardRepair(game, id, marker) {
    const barrier = game.hostResyncInputBarriers?.get(id);
    return game.isHost && barrier?.acceptsBoard && BOARD_REPAIR_REASONS.has(barrier.reason)
        && barrier.status === 'requirement' && supportsBoardRepair(game, id)
        && game.players.get(id).gameState?.currentPiece && marker.blockers.length > 0
        && marker.blockers.every((blocker) => blocker.kind === 'active_physics' && blocker.playerId !== id);
}

/**
 * Drain at most one queued peer after recomputing the live eligibility marker.
 * @param {Record<string, any>} game
 * @param {(steamId: string, marker: JoinSyncpointMarker, inputBarrier: Record<string, any>|null) => boolean|void} send
 * @param {'lock'} [trigger] A legacy lock can briefly leave every board idle between broadcasts.
 */
export function drainFfaPendingResyncs(game, send, trigger) {
    if (!game.isHost || !Array.isArray(game.pendingResyncs)
        || game.pendingResyncs.length === 0) return null;
    const afterLock = trigger === 'lock';
    if (afterLock && (game._disposed || game._fixedTickEnabled || !game.unifiedLoop?.isRunning
        || game.gamePhase !== 'playing')) return null;
    const marker = refreshFfaJoinSyncpoint(game);
    // Checking a fence can expire several requests and replace the queue.
    // Preserve the original order, but use only IDs that are still pending.
    for (const steamId of game.pendingResyncs.slice()) {
        if (!steamId || !game.pendingResyncs.includes(steamId)) continue;
        if (!marker.safe && !canCaptureBoardRepair(game, steamId, marker)) continue;
        // At most one transfer per peer. A later request for the same
        // seat must wait, but other players can start their own windows.
        if (outgoingResyncFor(game, steamId)) continue;
        const hasInputBarrier = game.hostResyncInputBarriers instanceof Map
            && game.hostResyncInputBarriers.has(steamId);
        // Only a player waiting with frozen controls needs this extra opportunity.
        if (afterLock && !hasInputBarrier) continue;
        const inputBarrier = hasInputBarrier
            ? game._getSatisfiedResyncInputRequirement?.(steamId) ?? null
            : null;
        if (hasInputBarrier && !inputBarrier) continue;
        if (!marker.safe && (!inputBarrier || inputBarrier.inputAck !== inputBarrier.inputFence)) continue;
        if (send(steamId, marker, inputBarrier) === false) return null;
        const index = game.pendingResyncs.indexOf(steamId);
        if (index >= 0) game.pendingResyncs.splice(index, 1);
        return { steamId, marker, inputBarrier };
    }
    return null;
}

/**
 * Queue first, then attempt a fresh safe-window drain. Queue-first is
 * load-bearing when called from inside a tracked network handler: the packet
 * depth blocks capture until NetworkHandlerRegistry reports the stack drained.
 * @param {Record<string, any>} game
 * @param {string} steamId
 * @param {(steamId: string, marker: JoinSyncpointMarker, inputBarrier: Record<string, any>|null) => boolean|void} send
 */
export function queueFfaResync(game, steamId, send) {
    if (game._disposed || !game.isHost || !steamId || steamId === game.localPlayerId) return false;
    if (!Array.isArray(game.pendingResyncs)) game.pendingResyncs = [];
    if (!game.pendingResyncs.includes(steamId)) game.pendingResyncs.push(steamId);
    const marker = refreshFfaJoinSyncpoint(game);
    game._recordNetEvent?.('resync_queued', {
        steamId,
        phase: game.gamePhase,
        syncpoint: marker.status,
        syncpointSimTick: marker.simTick,
        syncpointRoundGeneration: marker.roundGeneration,
        syncpointBlockers: marker.blockers,
    });
    drainFfaPendingResyncs(game, send);
    return true;
}
