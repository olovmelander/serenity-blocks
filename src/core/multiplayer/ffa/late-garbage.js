// @ts-check

import { hasBlindCells } from '../../blind.js';
import { markBoardDirty } from '../../board.js';
import { COLS } from '../../constants.js';
import {
    GameState, applyGarbage, canPlacePiece, move, restoreBoardState, rotate,
} from '../../game.js';
import { bitsToColumns } from '../../garbage.js';
import { isHotPotatoConfig } from '../hot-potato.js';
import { VERSUS_GARBAGE_OPTIONS, VERSUS_MAX_PENDING_LINES } from '../versus-rules.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { replayGravityLock } from './gravity-lock.js';
import { JOIN_LIFECYCLE_STATES } from './join-lifecycle.js';
import { predatesRespawn } from './respawn.js';

// The reliable notice is never enqueued. It may explain a difference only
// for the falling piece or its immediately acknowledged hard drop.
// Key by seat because the piece pool is shared across games.
const announcements = new WeakMap();
// A snapshot can cross the reliable packet in either direction. Keep only
// the first mismatching well for a gap of exactly one attack.
const unconfirmed = new WeakMap();
// The host can lock through gravity first and spend a queue both sides
// had already seen. Keep only the displaced burst for this one spawn.
const consumedAhead = new WeakMap();

/**
 * An agreement or an exact repair ends this run of differing comparisons.
 * Preserve ordinary notices for attacks that have yet to reach a snapshot.
 * @param {Record<string, any>} player
 */
export function clearLateComparison(player) {
    unconfirmed.delete(player);
    consumedAhead.delete(player);
    if (announcements.get(player)?.grid) announcements.delete(player);
}

/** @param {Record<string, any>} game @param {Record<string, any>} msg */
export function rememberLateAttack(game, msg) {
    const data = msg?.data;
    const masks = data?.lineMasks;
    if (game.isHost || !msg?.from || msg.from !== game.network?.hostSteamId
        || !Array.isArray(masks) || !masks.length || masks.length > VERSUS_MAX_PENDING_LINES
        || masks.length !== data.totalLines || data.from === game.localPlayerId
        || !Array.isArray(data.targets) || !data.targets.includes(game.localPlayerId)
        || data.roundGeneration !== game.roundGeneration || data.migrationEpoch !== game.migrationEpoch
        || !Number.isSafeInteger(data.attackSeq)
        || data.attackId !== `r${game.roundGeneration}-a${data.attackSeq}`
        || !masks.every((mask) => Number.isInteger(mask) && mask > 0 && mask < (1 << COLS) - 1)) return;
    const player = game.players.get(game.localPlayerId);
    const board = player?.gameState;
    const color = game.players.get(data.from)?.color;
    if (!player?.isAlive || !board?.currentPiece || !color) return;
    const rows = masks.map((holeMask, i) => ({
        type: 'line', attackId: data.attackId, color, holeMask, isLastInBurst: i === masks.length - 1,
    }));
    const waiting = unconfirmed.get(player);
    if (waiting && data.attackSeq === game._attackSeq && waiting.sequence === data.attackSeq) {
        unconfirmed.delete(player);
        if (waiting.host !== msg.from || waiting.round !== game.roundGeneration || waiting.epoch !== game.migrationEpoch
            || waiting.life !== player._respawnSeq || waiting.placement !== board.piecesPlaced
            || waiting.piece !== board.currentPiece || waiting.snapshot > game.snapshotSeq
            || !game._desyncCount || game.resyncInputFrozen || player.garbageQueue?.entries?.length !== 0) return;
        // Never apply on receipt. Require a second authoritative frame to
        // match the first and independently prove the lift on the local copy.
        announcements.set(player, { ...waiting, first: waiting.sequence, rows });
        return;
    }
    // Several opponents can finish clears between consecutive snapshots.
    // Extend only a gapless sequence witnessed on this very same piece.
    if (data.attackSeq !== game._attackSeq + 1) {
        const prior = announcements.get(player);
        if (!game._garbageDrainAll || !prior || prior.first !== game._attackSeq + 1
            || prior.sequence + 1 !== data.attackSeq || prior.host !== msg.from
            || prior.round !== game.roundGeneration || prior.epoch !== game.migrationEpoch
            || prior.life !== player._respawnSeq || prior.placement !== board.piecesPlaced
            || prior.piece !== board.currentPiece || prior.rows.length + rows.length > VERSUS_MAX_PENDING_LINES) return;
        prior.rows.push(...rows);
        prior.sequence = data.attackSeq;
        return;
    }
    announcements.set(player, {
        host: msg.from,
        piece: board.currentPiece,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        life: player._respawnSeq,
        placement: board.piecesPlaced,
        preview: board.nextPieces?.[0],
        lines: board.lines,
        input: game.inputSequence,
        first: data.attackSeq,
        sequence: data.attackSeq,
        rows,
    });
}

/**
 * The host can receive and spend a whole burst between broadcasts.
 * Require the reliable notice and the exposed rows on the previous
 * placement, with our exact hard drop still outstanding.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
function observeSkippedQueue(game, state, player, view) {
    const notice = announcements.get(player);
    if (!notice || notice.first !== state.attackSeq || notice.sequence !== state.attackSeq
        || state.attackSeq !== game._attackSeq + 1) return;
    const board = player.gameState;
    const drop = game.inputHistory?.at(-1);
    if (!game._garbageDrainAll || game.resyncInputFrozen || predatesRespawn(player, state)
        || game.gamePhase !== 'playing' || state.gamePhase !== 'playing' || !player.isAlive || !view.isAlive
        || !board.currentPiece || !view.currentPiece || view.interruptedClear || view.awaitingSpawn
        || view.piecesPlaced + 1 !== board.piecesPlaced || view.nextPieces?.[0] !== board.currentPiece.type
        || view.lines !== board.lines || notice.lines !== board.lines || notice.piece !== board.currentPiece
        || notice.placement !== board.piecesPlaced || notice.input !== game.inputSequence
        || drop?.type !== 'drop' || drop.data?.type !== 'hard'
        || drop.data.placement !== view.piecesPlaced || drop.seq !== game.inputSequence
        || !Number.isSafeInteger(view.lastInputSeq) || view.lastInputSeq < 0 || view.lastInputSeq >= drop.seq
        || !Array.isArray(view.grid) || view.grid.length !== board.boardGrid.length) return;
    const matched = notice.rows.every((row, i) => {
        const cells = view.grid[view.grid.length - notice.rows.length + i];
        if (!Array.isArray(cells) || cells.length !== COLS) return false;
        const holes = bitsToColumns(row.holeMask);
        for (let x = 0; x < COLS; x++) {
            const cell = cells[x];
            if (holes.includes(x)) {
                if (cell) return false;
            } else if (cell?.type !== 'GARBAGE' || cell.color !== row.color || cell.blind) return false;
        }
        return true;
    });
    if (matched) notice.liftSnapshot = state.snapshotSeq;
}

/**
 * Observe the host emptying a queue one placement either side of ours.
 * This runs before the snapshot replaces the local queue. Never enqueue
 * the displaced rows again, even if the host locked first.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
export function observeConsumedBurst(game, state, player, view) {
    const queued = player.garbageQueue?.entries;
    if (!Array.isArray(queued) || view.garbageEntries?.length !== 0
        || !Number.isSafeInteger(state.snapshotSeq) || state.snapshotSeq <= game.snapshotSeq
        || state.roundGeneration !== game.roundGeneration
        || (state.migrationEpoch ?? 0) !== game.migrationEpoch) return;
    if (!queued.length) {
        observeSkippedQueue(game, state, player, view);
        return;
    }
    const board = player.gameState;
    if (view.piecesPlaced === board.piecesPlaced + 1) {
        if (!game._garbageDrainAll || game.resyncInputFrozen || predatesRespawn(player, state)
            || game.gamePhase !== 'playing' || state.gamePhase !== 'playing' || !player.isAlive || !view.isAlive
            || !board.currentPiece || !view.currentPiece || view.interruptedClear || view.awaitingSpawn
            || view.lines !== board.lines || view.lastInputSeq !== game.inputSequence
            || queued.length > VERSUS_MAX_PENDING_LINES || !Number.isSafeInteger(state.attackSeq)
            || state.attackSeq !== game._attackSeq) return;
        consumedAhead.set(player, {
            host: game.network.hostSteamId,
            round: game.roundGeneration,
            epoch: game.migrationEpoch,
            life: player._respawnSeq,
            snapshot: state.snapshotSeq,
            placement: view.piecesPlaced,
            input: game.inputSequence,
            attack: state.attackSeq,
            cursor: view.pieceCursor,
            rows: queued.slice(),
        });
        return;
    }
    // When the host trails us, require the outgoing burst to agree with
    // the reliable notice down to every hole.
    const notice = announcements.get(player);
    if (!notice || notice.sequence !== state.attackSeq || notice.sequence !== game._attackSeq
        || notice.placement !== player.gameState.piecesPlaced || notice.piece !== player.gameState.currentPiece) return;
    notice.consumedBehind = queued.length === notice.rows.length && queued.every((row, i) => {
        const seen = notice.rows[i];
        return row.type === seen.type && row.attackId === seen.attackId && row.holeMask === seen.holeMask
            && row.color === seen.color && row.isLastInBurst === seen.isLastInBurst;
    });
}

/**
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
function announcedRows(game, state, player, view) {
    const board = player.gameState;
    const notice = announcements.get(player);
    if (!notice
        || notice.host !== game.network.hostSteamId || notice.round !== game.roundGeneration
        || notice.epoch !== game.migrationEpoch || notice.life !== player._respawnSeq
        || notice.sequence !== state.attackSeq) return null;
    if (notice.first !== game._attackSeq + 1) {
        if (notice.sequence !== game._attackSeq || notice.placement !== board.piecesPlaced
            || player.garbageQueue?.entries?.length !== 0) return null;
        if (notice.grid) {
            if (!game._desyncCount || state.snapshotSeq <= notice.snapshot
                || !sameWell(notice.grid, view.grid)) return null;
        } else if (!notice.consumedBehind) {
            // A conflicting queued burst always wins over a prior observation.
            if (notice.consumedBehind === false || !Number.isSafeInteger(notice.liftSnapshot)
                || state.snapshotSeq <= notice.liftSnapshot
                || view.lastInputSeq !== notice.input || game.inputSequence !== notice.input) return null;
        }
    }
    if (notice.placement === board.piecesPlaced) return notice.piece === board.currentPiece ? notice.rows : null;

    // The event can beat the owner's drop by one input, with no snapshot
    // in between. Require that exact drop and the preview it dealt.
    const history = game.inputHistory;
    const drop = history?.[history.length - (game.inputSequence - notice.input)];
    if (board.piecesPlaced !== notice.placement + 1 || board.lines !== notice.lines
        || board.currentPiece.type !== notice.preview || drop?.type !== 'drop' || drop.data?.type !== 'hard'
        || drop.data.placement !== notice.placement || drop.seq !== notice.input + 1
        || drop.seq > view.lastInputSeq) return null;
    return notice.rows;
}

/**
 * Packed boards rename each body by its first cell. Require a bijection so
 * neither splitting nor joining bodies can change a later cascade.
 * @param {BoardCell[][]} trial
 * @param {BoardCell[][]} grid
 */
function sameWell(trial, grid) {
    if (!Array.isArray(grid) || trial.length !== grid.length) return false;
    const localIds = new Map();
    const hostIds = new Map();
    for (let y = 0; y < trial.length; y++) {
        if (trial[y].length !== grid[y]?.length) return false;
        for (let x = 0; x < trial[y].length; x++) {
            const a = trial[y][x];
            const b = grid[y][x];
            if (!a && !b) continue;
            if (!a || !b || a.type !== b.type || a.id == null || b.id == null || a.blind || b.blind) return false;
            // Regular tetromino colours belong to each player's selected theme.
            if ((a.type === 'GARBAGE' || a.type === 'CLEAN_GARBAGE') && a.color !== b.color) return false;
            if (localIds.has(a.id) && localIds.get(a.id) !== b.id) return false;
            if (hostIds.has(b.id) && hostIds.get(b.id) !== a.id) return false;
            localIds.set(a.id, b.id);
            hostIds.set(b.id, a.id);
        }
    }
    return true;
}

/**
 * Replay only a contiguous suffix of taps for this same piece, on the
 * detached well. We don't know where gravity interleaved with the taps,
 * so every intermediate pose must fit at every height, plus one free step.
 * A blocked move, kick or missing command requires exact recovery.
 * @param {Record<string, any>} view
 * @param {Record<string, any>} local
 * @param {GameState} trial
 * @param {any[]} history
 * @param {number} gap Outstanding commands for the falling piece.
 */
function matchesPredictedPose(view, local, trial, history, gap) {
    if (!Number.isSafeInteger(view.lastInputSeq) || view.lastInputSeq < 0
        || !Number.isSafeInteger(gap) || gap < 0 || gap > COLS) return false;
    const pose = { ...view.currentPiece, shapeKey: view.currentPiece.type };
    if (!Number.isInteger(pose.x) || !Array.isArray(pose.shape) || !pose.shape.length
        || !pose.shape.every(Array.isArray)) return false;
    const clearPath = () => {
        for (let { y } = pose; y <= local.y + 1; y++) {
            if (!canPlacePiece(trial, pose, pose.x, y)) return false;
        }
        return true;
    };
    if (!clearPath()) return false;
    trial.currentPiece = pose;
    for (let i = 0; i < gap; i++) {
        const input = history?.[history.length - gap + i];
        if (input?.seq !== view.lastInputSeq + i + 1 || input.data?.placement !== view.piecesPlaced) return false;
        const { direction } = input.data;
        if (input.type === 'move' && (direction === -1 || direction === 1)) {
            if (!move(trial, direction, null, null)) return false;
        } else if (input.type === 'rotate' && ['left', 'right', 'flip'].includes(direction)) {
            const { x, y } = pose;
            if (!rotate(trial, direction, null, null) || pose.x !== x || pose.y !== y) return false;
        } else return false;
        if (!clearPath()) return false;
    }
    return pose.x === local.x && pose.rotation === local.rotation
        && JSON.stringify(pose.shape) === JSON.stringify(local.shape);
}

/**
 * A line clear can come from the lift itself. Only credit it for one
 * complete, previously queued attack with no other input or attack in flight.
 * Notices alone do not prove which rows the host actually spent.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {any[]} rows
 */
function isCompleteBurst(game, state, rows) {
    const seq = state.attackSeq;
    return game._garbageDrainAll && Number.isSafeInteger(seq) && seq > 0 && seq === game._attackSeq
        && Array.isArray(rows) && rows.length > 0 && rows.length <= VERSUS_MAX_PENDING_LINES
        && rows[0]?.attackerId && rows[0].attackerId !== game.localPlayerId
        && rows.every((row, i) => row?.attackSeq === seq && row.attackId === `r${game.roundGeneration}-a${seq}`
            && row.attackerId === rows[0].attackerId && row.color === rows[0].color
            && row.lineIndex === i && row.isLastInBurst === (i === rows.length - 1)
            && row.variant === 'normal' && row.holeMask > 0 && row.holeMask < (1 << COLS) - 1);
}

/** @param {Record<string, any>} board @param {any[]} rows @param {boolean} settle */
function replayGarbage(board, rows, settle) {
    if (!rows?.length || rows.length > board.boardGrid.length
        || !rows.at(-1).isLastInBurst || rows.some((e) => e.type !== 'line' || !e.attackId
            || !Number.isInteger(e.holeMask) || !e.color)) return null;
    const trial = new GameState();
    restoreBoardState(trial, {
        lockedPieces: board.lockedPieces.map((p) => ({ ...p, shape: p.shape.map((row) => row.slice()) })),
    }, { adoptBoard: true });
    if (settle) {
        trial.level = board.level;
        trial.score = board.score;
        trial.lines = board.lines;
        trial.linesUntilNextLevel = board.linesUntilNextLevel;
        trial.disableLevelProgression = board.disableLevelProgression;
        trial.lineClearCounts = { ...board.lineClearCounts };
    }
    const result = applyGarbage(trial, rows, { ...VERSUS_GARBAGE_OPTIONS, creditSettleClears: settle });
    if (!result?.success || result.topOut || result.overflowCells
        || result.settleClearedRows.length !== (settle ? 1 : 0)) return null;
    return trial;
}

/**
 * The host can lift the entire queue and receive another attack
 * before broadcasting.
 * Require disjoint, ordered attacks from this round on both sides.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {any[]} queued
 * @param {any[]} pending
 */
function replacedQueue(game, state, queued, pending) {
    const prior = game._attackSeq;
    if (!game._garbageDrainAll || !Number.isSafeInteger(prior) || !Number.isSafeInteger(state.attackSeq)
        || state.attackSeq <= prior) return false;
    /** @param {any[]} entries @param {number} floor @param {number} ceiling */
    const valid = (entries, floor, ceiling) => {
        if (!Array.isArray(entries) || !entries.length || entries.length > VERSUS_MAX_PENDING_LINES) return false;
        let last = floor;
        let ended = true;
        for (const row of entries) {
            const seq = row?.attackSeq;
            if (row?.type !== 'line' || !Number.isSafeInteger(seq) || seq > ceiling
                || (ended ? seq <= last : seq !== last)
                || row.attackId !== `r${game.roundGeneration}-a${seq}`
                || !row.color || !Number.isInteger(row.holeMask) || row.holeMask <= 0
                || row.holeMask >= (1 << COLS) - 1 || typeof row.isLastInBurst !== 'boolean') return false;
            last = seq;
            ended = row.isLastInBurst;
        }
        return ended;
    };
    return valid(queued, 0, prior) && valid(pending, prior, state.attackSeq);
}

/**
 * A lock can cross a late move or an incoming burst on the wire. Require
 * the same spawn and a complete reconstruction of the host's well.
 * Leave every ambiguous case to the normal exact resync.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} view
 */
export function tryPeerBoardRepair(game, state, view) {
    if (game.isHost || game.gamePhase !== 'playing' || state.gamePhase !== 'playing'
        || game.joinState !== JOIN_LIFECYCLE_STATES.LIVE
        || game.resyncInputFrozen || game._fixedTickEnabled || game._pendingRoundStart
        || state.roundGeneration !== game.roundGeneration || (state.migrationEpoch ?? 0) !== game.migrationEpoch
        || !Number.isSafeInteger(state.snapshotSeq) || state.snapshotSeq <= game.snapshotSeq
        || isHotPotatoConfig(game.matchConfig)) return false;
    const player = game.players.get(game.localPlayerId);
    const board = player?.gameState;
    const piece = board?.currentPiece;
    if (!player?.isAlive || !view?.isAlive || !piece || !view.currentPiece
        || player.awaitingSpawn || view.awaitingSpawn || predatesRespawn(player, state)
        || board.isGameOver || board.isGrounded || board.isProcessingPhysics || view.interruptedClear
        || board.blind?.pieceTicks || view.blind?.pieceTicks || view.blind?.cells?.length
        || hasBlindCells(board)) return false;

    const queued = player.garbageQueue?.entries;
    const ahead = consumedAhead.get(player);
    const confirmed = ahead && queued?.length === 0 && ahead.snapshot < state.snapshotSeq
        && ahead.host === game.network.hostSteamId && ahead.round === game.roundGeneration
        && ahead.epoch === game.migrationEpoch && ahead.life === player._respawnSeq
        && ahead.input === game.inputSequence && ahead.input === view.lastInputSeq
        && ahead.attack === state.attackSeq && ahead.attack === game._attackSeq
        && ahead.placement === board.piecesPlaced && ahead.cursor === view.pieceCursor;
    // With cancellation the notice alone cannot prove which rows survived.
    // Require the host to have consumed our known queue on a non-clearing
    // lock, then verify every cell and the falling piece on a later frame.
    if (!confirmed && game.matchConfig?.garbageCancellation === 'full') return false;
    // With a newer queue, the latest notice may describe rows still pending.
    // Replay only the prior queue, even when both attacks look identical.
    const pending = view.garbageEntries;
    if (!Array.isArray(pending) || (pending.length && !replacedQueue(game, state, queued, pending))) return false;
    let extra = null;
    if (!pending.length) extra = confirmed ? ahead.rows : announcedRows(game, state, player, view);
    // A snapshot can have shown only the first of several consumed bursts.
    let rows = queued?.length === 0 ? extra : queued;
    if (queued?.length && extra && game._garbageDrainAll && queued.at(-1)?.isLastInBurst
        && queued.at(-1).attackSeq === game._attackSeq && queued.length + extra.length <= VERSUS_MAX_PENDING_LINES) {
        rows = queued.concat(extra);
    }
    if (!Number.isSafeInteger(view.piecesPlaced)
        || view.piecesPlaced !== board.piecesPlaced || !Number.isInteger(view.pieceCursor)
        || view.pieceCursor !== board.randomGenerator?.getState?.()
        || view.nextPieces?.length !== board.nextPieces.length
        || board.nextPieces.some((type, i) => type !== view.nextPieces[i])
        || piece.type !== view.currentPiece.type || board.level !== view.level) return false;

    const settle = view.lines === board.lines + 1;
    if (settle) {
        if (rows !== queued || pending.length || view.garbagePending !== 0 || !isCompleteBurst(game, state, queued)
            || view.lastInputSeq !== game.inputSequence || view.dropInterval !== board.dropInterval
            || view.score <= board.score) return false;
    } else if (board.score !== view.score || board.lines !== view.lines
        || board.linesUntilNextLevel !== view.linesUntilNextLevel) return false;

    if (queued?.length === 0 && !rows?.length && state.attackSeq === game._attackSeq + 1
        && Number.isSafeInteger(state.attackSeq) && Array.isArray(view.grid)
        && view.grid.length === board.boardGrid.length
        && view.grid.every((row) => Array.isArray(row) && row.length === COLS)) {
        unconfirmed.set(player, {
            host: game.network.hostSteamId,
            round: game.roundGeneration,
            epoch: game.migrationEpoch,
            life: player._respawnSeq,
            placement: board.piecesPlaced,
            piece,
            sequence: state.attackSeq,
            snapshot: state.snapshotSeq,
            grid: view.grid.map((row) => row.map((cell) => cell && { ...cell })),
        });
    }
    const hostY = view.currentPiece.y;
    if (!Number.isInteger(hostY) || hostY < -piece.shape.length
        || !Number.isInteger(piece.y) || piece.y < hostY || piece.y >= board.boardGrid.length) return false;
    const lock = !rows?.length && queued?.length === 0 && Number.isSafeInteger(state.attackSeq)
        && state.attackSeq === game._attackSeq ? replayGravityLock(game, board, view.lastInputSeq) : null;
    const trial = lock?.trial ?? replayGarbage(board, rows, settle);
    if (!trial) return false;
    if (settle && (trial.score !== view.score || trial.lines !== view.lines
        || trial.level !== view.level || trial.linesUntilNextLevel !== view.linesUntilNextLevel)) return false;
    // For a verified gravity lock all outstanding inputs belong to the
    // previous piece. Leave them in history until the real ACK arrives.
    const gap = lock ? 0 : game.inputSequence - view.lastInputSeq;
    if (!sameWell(trial.boardGrid, view.grid)
        || !matchesPredictedPose(view, piece, trial, game.inputHistory, gap)) return false;

    if (announcements.get(player)?.sequence === state.attackSeq) announcements.delete(player);
    restoreBoardState(board, { grid: trial.boardGrid, lockedPieces: trial.lockedPieces }, {
        adoptBoard: true, mirrorGrid: true, keepCurrentPiece: true,
    });
    if (settle) {
        // Use the replay's credit once. Only the host routes the resulting attack.
        board.lines = trial.lines;
        board.score = trial.score;
        board.linesUntilNextLevel = trial.linesUntilNextLevel;
        board.lineClearCounts = trial.lineClearCounts;
    }
    consumedAhead.delete(player);
    markBoardDirty(board);
    if (lock) {
        board.lastPlacedPieceX = board.lastPlacedPieceX.map((x) => x - lock.shift);
        board.comboState.manualColumns = board.lastPlacedPieceX.slice();
        game._recordNetEvent?.('late_lock_applied', { placement: board.piecesPlaced, shift: lock.shift });
        return true;
    }
    // The same frame immediately adopts the host's queue, including newer attacks.
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
        steamId: game.localPlayerId, playerName: player.name, linesInserted: rows.length, isLocal: true,
    });
    game._recordNetEvent?.('late_garbage_applied', { lines: rows.length, placement: board.piecesPlaced });
    return true;
}
