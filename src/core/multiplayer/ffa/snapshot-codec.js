// @ts-check

/**
 * FFA snapshot codec — the authoritative-snapshot BUILD, digest, and
 * change-detection side of the wire contract (Phase 6A.2 extraction from
 * `ffa-p2p-game-state.js`). These are the drift-prone sites the plan calls out:
 * a field the sim reads that is not built here is a future desync.
 *
 * Pure-move: the functions take the FFA game-state instance (`game`) and the
 * god-class methods delegate to them as thin compatibility wrappers, so the
 * public surface (`buildStateSnapshot`, `_calculateStateDigest`,
 * `hasSignificantStateChanges`) is byte-identical. The apply side
 * (`_applySnapshotState`) is a deliberately-separate later slice — it writes
 * live state and carries more risk than this read-only build side.
 */

import { awaitingReports, reportedPlacement } from './attack-request.js';
import { captureInterruptedClear } from './interrupted-clear.js';
import { preferDeltaDuringReplay } from './resync-input-barrier.js';
import { limitWrappedDeltas, shouldHoldDelta } from './snapshot-pressure.js';
import { MessageTypes } from '../../network/message-types.js';
import { sessionTimeMs } from '../../network/session-time.js';
import { captureBlindSnapshot } from '../../blind.js';

/** @param {HotPotatoStateSnapshot|null} state */
function capturePotato(state) {
    if (!state) return null;
    // The host mutates the next draw and the targets in place. A keyframe
    // has to retain the draw as it was when the snapshot went on the wire.
    if (!state.enabled || !Array.isArray(state.order)) return { ...state };
    return { ...state, targets: { ...state.targets }, order: state.order.slice() };
}

/** @param {any} player @param {number} round @returns {SeatContinuation|undefined} */
function captureSeat(player, round) {
    const reported = reportedPlacement(player, round);
    const pending = awaitingReports(player, round);
    const { lastAttackerId, fragCredit } = player;
    if (!player._lockSeq && !player._clearSeq && !lastAttackerId
        && !fragCredit?.weights?.size && !reported && !pending) return undefined;
    return {
        lockSeq: player._lockSeq || 0,
        clearSeq: player._clearSeq || 0,
        holder: lastAttackerId || null,
        weights: fragCredit?.weights ? [...fragCredit.weights] : [],
        reported: reported || undefined,
        pending,
    };
}

/** @param {LockedPieceSnapshot} piece */
function captureLockedPiece(piece) {
    const {
        x, y, shape, color, shapeKey,
    } = piece;
    return {
        x, y, shape, color, shapeKey,
    };
}

/**
 * @param {number} round
 * @param {string} steamId
 * @param {Record<string, any>} player
 * @param {boolean} gridOnly
 */
function capturePlayer(round, steamId, player, gridOnly) {
    return {
        steamId,
        name: player.name,
        color: player.color,
        score: player.gameState.score,
        lines: player.gameState.lines,
        level: player.gameState.level,
        frags: player.frags,
        isAlive: player.isAlive,
        awaitingSpawn: player.awaitingSpawn === true, // late joiner waiting to spawn (≠ eliminated)
        garbagePending: player.garbageQueue.getTotalLines(),
        lastAttackerId: player.lastAttackerId || null,
        lockSeq: player._lockSeq || 0,
        seat: captureSeat(player, round),
        linesUntilNextLevel: player.gameState.linesUntilNextLevel,
        interruptedClear: captureInterruptedClear(player, round),
        grid: player.gameState.boardGrid,
        currentPiece: player.gameState.currentPiece,
        nextPieces: player.gameState.nextPieces,
        pieceCursor: player.gameState.randomGenerator?.getState?.(),
        piecesPlaced: player.gameState.piecesPlaced,
        crowdStamps: player.crowdStamps,
        dropCounter: player.gameState.dropCounter,
        dropInterval: player.gameState.dropInterval,
        garbageEntries: player.garbageQueue.entries.map((entry) => ({
            type: entry.type,
            attackerId: entry.attackerId,
            attackerName: entry.attackerName,
            color: entry.color,
            holeMask: entry.holeMask,
            variant: entry.variant,
            ticks: entry.ticks,
            isLastInBurst: entry.isLastInBurst === true,
            attackId: entry.attackId,
            attackSeq: entry.attackSeq,
            lineIndex: entry.lineIndex,
            targetId: entry.targetId,
            createdSimTick: entry.createdSimTick,
            sourceSimTick: entry.sourceSimTick,
            sourceLockSeq: entry.sourceLockSeq,
            applyAfterLockSeq: entry.applyAfterLockSeq,
            applySimTick: entry.applySimTick,
            rulesHash: entry.rulesHash,
            clearSummary: entry.clearSummary,
        })),
        // The binary encoder reads the grid and blind cells. Only the JSON and
        // standalone forms need a second, per-piece copy of the settled board.
        lockedPieces: gridOnly ? [] : player.gameState.lockedPieces.map(captureLockedPiece),
        // Hidden cells (blind.js): the board's blind clock, the blind waiting for its piece in
        // play and every hidden cell with its time.
        blind: captureBlindSnapshot(player.gameState),
        lastInputSeq: player.lastInputSeq,
    };
}

/**
 * Build the authoritative multi-player snapshot broadcast by the host.
 * @param {any} game - the FFAGameStateP2P instance
 * @param {boolean} [gridOnly] - Binary broadcasts reconstruct locked pieces from the grid.
 * @returns {AuthoritativeStateSnapshot}
 */
export function buildStateSnapshot(game, gridOnly = false) {
    // Map.forEach avoids allocating an [id, player] tuple per seat.
    /** @type {Map<string, Record<string, any>>} */
    const roster = game.players;
    /** @type {AuthoritativePlayerSnapshot[]} */
    const players = new Array(roster.size);
    let index = 0;
    roster.forEach((player, steamId) => {
        players[index++] = capturePlayer(game.roundGeneration, steamId, player, gridOnly);
    });
    // Phase 4: Calculate state digest for desync detection
    const stateDigest = calculateStateDigest(players);
    return {
        players,
        gamePhase: game.gamePhase,
        roundGeneration: game.roundGeneration, // fence: peers drop snapshots from an older round
        hotPotatoState: capturePotato(game.hotPotatoState),
        winner: game.winner ? {
            steamId: game.winner.steamId,
            name: game.winner.name,
        } : null,
        timestamp: Date.now(),
        tick: game.hostTick,
        simTick: game.simTick,
        snapshotSeq: game.snapshotSeq,
        migrationEpoch: game.migrationEpoch || 0,
        attackSeq: game._attackSeq || 0,
        // Phase 4: State digest for desync detection
        digest: stateDigest,
    };
}

const FIELD_SEPARATOR = ':'.charCodeAt(0);
const PLAYER_SEPARATOR = '|'.charCodeAt(0);

/** @param {number} initial @param {string} text */
function appendDigest(initial, text) {
    let hash = initial;
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 33 + text.charCodeAt(i)) | 0;
    }
    return hash;
}

/**
 * Phase 4: Calculate a digest of the critical game state for desync detection.
 * Uses a simple DJB2 hash of scores, frags, and alive status — fast to compute.
 * Pure: depends only on the passed players array.
 * @param {Array<any>} players
 * @returns {string}
 */
export function calculateStateDigest(players) {
    // This order also defines the delta roster and positional acknowledgements.
    players.sort((a, b) => a.steamId.localeCompare(b.steamId));
    // Stream the original colon-delimited fields into DJB2 without building
    // a separate array of player strings and joining the whole room.
    let hash = 5381;
    for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (i) hash = (hash * 33 + PLAYER_SEPARATOR) | 0;
        hash = appendDigest(hash, String(p.steamId));
        hash = appendDigest(hash * 33 + FIELD_SEPARATOR, String(p.score));
        hash = appendDigest(hash * 33 + FIELD_SEPARATOR, String(p.lines));
        hash = appendDigest(hash * 33 + FIELD_SEPARATOR, String(p.frags));
        hash = appendDigest(hash, p.isAlive ? ':1:' : ':0:');
        hash = appendDigest(hash, String(p.garbagePending));
    }
    return (hash >>> 0).toString(16);
}

/** @param {any} last @param {any} piece */
function samePose(last, piece) {
    return last.currentPieceX === piece?.x && last.currentPieceY === piece?.y
        && last.currentPieceType === piece?.type && last.rotation === piece?.rotation;
}

/**
 * Copy scalars from the outgoing frame. Pieces rotate in place and the pool
 * can reuse a piece on the very next lock. Keep one record per seat.
 * @param {any} game
 * @param {AuthoritativeStateSnapshot} state
 */
export function rememberBroadcastState(game, state) {
    for (const player of state.players) {
        let last = game.lastBroadcastState.get(player.steamId);
        if (!last) {
            last = {};
            game.lastBroadcastState.set(player.steamId, last);
        }
        // Repeat a new pose and its input acknowledgement twice at the normal
        // rate. A lost delta must not cost an extra slot on the next send.
        last.repeats = samePose(last, player.currentPiece) && last.lastInputSeq === player.lastInputSeq
            && last.piecesPlaced === player.piecesPlaced && last.attackSeq === state.attackSeq
            && last.isAlive === player.isAlive && last.garbagePending === player.garbagePending
            && last.awaitingSpawn === player.awaitingSpawn && last.score === player.score && last.lines === player.lines
            ? last.repeats + 1 : 0;
        last.lastInputSeq = player.lastInputSeq;
        last.attackSeq = state.attackSeq;
        last.dropInterval = player.dropInterval;
        last.blind = Boolean(player.blind?.cells?.length || player.blind?.pieceTicks);
        last.score = player.score;
        last.lines = player.lines;
        last.level = player.level;
        last.currentPieceX = player.currentPiece?.x;
        last.currentPieceY = player.currentPiece?.y;
        last.currentPieceType = player.currentPiece?.type;
        last.rotation = player.currentPiece?.rotation;
        last.piecesPlaced = player.piecesPlaced;
        last.dropCounter = player.dropCounter;
        last.garbagePending = player.garbagePending;
        last.frags = player.frags;
        last.isAlive = player.isAlive;
        last.awaitingSpawn = player.awaitingSpawn;
        last.hotPotatoGeneration = state.hotPotatoState?.generation || 0;
    }
}

/**
 * Defer the second board representation only for binary broadcasts.
 * Capture it once if the transport falls back to JSON, before fan-out.
 * Standalone snapshots, repairs and migration still capture everything.
 * @param {import('../ffa-p2p-game-state.js').FFAGameStateP2P} game
 */
export function broadcastStateSnapshot(game) {
    const gridOnly = game.network.canDeferLockedPieces?.() === true;
    /** @type {AuthoritativeStateSnapshot} */
    const state = gridOnly ? buildStateSnapshot(game, true) : game.buildStateSnapshot();
    rememberBroadcastState(game, state);
    const skipPeers = game._getDownloadJoinBlockedPeers();
    const options = {};
    if (shouldHoldDelta(game)) options.holdDelta = true;
    // Four active seats fan out three copies. Keep 560 bytes of Steam's
    // 1,200-byte unreliable budget for the v1 envelope and four Steam-ID
    // ACKs. The other 640 base64 characters carry 480 packed bytes.
    if (limitWrappedDeltas(game)) options.maxWrappedDeltaBytes = 480;
    if (skipPeers.size) options.skipPeers = skipPeers;
    if (preferDeltaDuringReplay(game)) options.preferDelta = true;
    const prepareJson = gridOnly ? () => ({
        ...state,
        players: state.players.map((player) => ({
            ...player,
            lockedPieces: game.players.get(player.steamId).gameState.lockedPieces.map(captureLockedPiece),
        })),
    }) : null;
    game.network.broadcastSnapshot(
        MessageTypes.GAME_STATE_FULL,
        state,
        options,
        prepareJson,
    );
}

/**
 * Check if any player state has changed significantly since the last broadcast.
 * Used to avoid broadcasting when nothing has changed.
 * @param {any} game - the FFAGameStateP2P instance
 * @returns {boolean}
 */
export function hasSignificantStateChanges(game) {
    if (!game.isHost) return false;

    // The gravity timer advances even when every visible cell is still.
    // Allow one quiet slot to pass, with half a slot of scheduling jitter.
    // Never postpone a reliable baseline or slow the fixed-tick input clock.
    const now = sessionTimeMs();
    const slotMs = 1000 / game.STATE_SYNC_RATE;
    let clockChanged = false;
    let quiet = game._peerLocalSimEnabled && !game._fixedTickEnabled && !game.pendingResyncs?.length
        && Boolean(game.network?.lastKeyframeSnapshot)
        && now - game.network.lastFullSnapshotAt < game.network.fullSnapshotIntervalMs
        && now - game._lastStateBroadcastTime < 1.5 * slotMs;

    for (const [steamId, player] of game.players) {
        // P0-5 (review §2.7): a line clear / cascade is an async multi-frame ANIMATION.
        // Throughout it currentPiece is null and score/lines/dropCounter are frozen, so the
        // field comparison below sees "no change" and broadcasts pause for the whole clear —
        // peers then freeze and teleport on every multi-line clear. Treat an in-progress
        // cascade on any ALIVE player as "changed" so the 30Hz accumulator
        // (maybeBroadcastPostPhysics) keeps the animation flowing. Gated on isProcessingPhysics
        // actually being true, so a fully idle game still returns false (never forces broadcasts).
        if (player.isAlive && player.gameState.isProcessingPhysics === true) {
            return true;
        }

        const lastState = game.lastBroadcastState.get(steamId);

        if (!lastState) {
            return true; // No previous state, so broadcast
        }

        const currentState = player.gameState;

        // Check for significant changes
        const hasChanges = (
            lastState.score !== currentState.score
            || lastState.lines !== currentState.lines
            || lastState.level !== currentState.level
            || !samePose(lastState, currentState.currentPiece)
            || lastState.lastInputSeq !== player.lastInputSeq
            || lastState.dropInterval !== currentState.dropInterval
            || lastState.piecesPlaced !== currentState.piecesPlaced
            || lastState.awaitingSpawn !== (player.awaitingSpawn === true)
            || lastState.garbagePending !== player.garbageQueue.getTotalLines()
            || player.frags !== lastState.frags
            || player.isAlive !== lastState.isAlive
            || lastState.hotPotatoGeneration !== (game.hotPotatoState?.generation || 0)
        );

        if (hasChanges) return true;
        if (lastState.dropCounter !== currentState.dropCounter) clockChanged = true;
        if (lastState.repeats < 2 || lastState.attackSeq !== (game._attackSeq || 0)
            || player.garbageQueue.entries?.length || player.awaitingSpawn || lastState.blind
            || currentState.isGrounded || (player.isAlive && !currentState.currentPiece)) quiet = false;
        if (!quiet && clockChanged) return true;
    }

    return false;
}
