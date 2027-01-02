// @ts-check

import { replaceActivePiece } from '../../active-piece.js';
import { hasBlindCells } from '../../blind.js';
import { markBoardDirty, rebuildBoardGridFromPieces } from '../../board.js';
import { findConnectedComponents } from '../../cascade-helpers.js';
import { resolveCascade } from '../../cascade-resolver.js';
import { COLS } from '../../constants.js';
import { computeBoardDigest } from '../../demo/demo-state.js';
import {
    GameState, applyGarbage, canPlacePiece, getGhostLandingY, move, restoreBoardState, rotate, spawnPiece,
} from '../../game.js';
import { bitsToColumns, MIN_ATTACK_LINES_DEFAULT, maskArrayToBits } from '../../garbage.js';
import { isHotPotatoConfig } from '../hot-potato.js';
import { VERSUS_GARBAGE_OPTIONS, VERSUS_MAX_PENDING_LINES } from '../versus-rules.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { seededRandom } from '../../../utils/helpers.js';
import { garbageBurstKey } from './garbage-helpers.js';
import { replayGravityLock } from './gravity-lock.js';
import { isPredictedFirstWave, predictedWaveDigest, resolveInterruptedClear } from './interrupted-clear.js';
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
// Each lock owns a new combo. Keep its pre-insertion well for this one spawn only.
const partialSettles = new WeakMap();
// A single at lock can be followed by a second single when the queue settles.
// Remember counts before insertion for this combo only, never on a pooled piece.
const splitSingles = new WeakMap();
// All rows spent on a predicted counter, before the next deal.
const counteredRows = new WeakMap();
// A one-cell fall through two aligned holes can clear the newer row.
const sharedHoles = new WeakMap();
// A counter from our previous lock can arrive during the next flash.
// It can advance the attack sequence without changing our incoming row.
const flashCounters = new WeakMap();

/** @param {Record<string, any>} board */
function copyPieces(board) {
    return board.lockedPieces.map((piece) => ({ ...piece, shape: piece.shape.map((row) => row.slice()) }));
}

/**
 * The peer can spend only the first of two bursts. Save a single row
 * after a clear, or a possible settle under a pending hard drop. The
 * latter needs at least one bottom cell above an incoming hole.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {any[]} rows
 */
export function rememberSpawnRow(game, player, rows) {
    const board = player.gameState;
    const combo = board.comboState;
    if (combo?.depth === 1 && combo.complexity === 1 && rows.length === 1
        && !game.isHost && game._garbageIdempotentEnabled && player.steamId === game.localPlayerId
        && game.matchConfig?.garbageCancellation === 'disabled' && game.matchConfig?.attackStyle === 'standard'
        && isCompleteBurst(game, { attackSeq: game._attackSeq }, rows)) {
        splitSingles.set(combo, {
            host: game.network.hostSteamId,
            round: game.roundGeneration,
            epoch: game.migrationEpoch,
            life: player._respawnSeq,
            placement: board.piecesPlaced,
            attack: game._attackSeq,
            key: garbageBurstKey(rows[0]),
            lines: board.lines,
            singles: board.lineClearCounts[1],
            doubles: board.lineClearCounts[2],
        });
    }
    // A notice is only a reason to remember the well. Only a later
    // authoritative queue can supply the extra row for replay.
    const notice = rows.length > 1 ? announcements.get(player) : null;
    if (!notice && (rows.length !== 1 || !(combo?.depth >= 2))) return;
    if (!combo || game.isHost || player.steamId !== game.localPlayerId || !game._garbageIdempotentEnabled
        || game._peerConsumedBursts?.size !== 0 || !board.disableLevelProgression
        || game.matchConfig?.minAttackLines !== MIN_ATTACK_LINES_DEFAULT || game.matchConfig.attackRules
        || game.matchConfig?.garbageCancellation !== 'disabled' || game.matchConfig?.attackStyle !== 'standard'
        || game._fixedTickEnabled || isHotPotatoConfig(game.matchConfig) || player.crowdStamps
        || !isCompleteBurst(game, { attackSeq: game._attackSeq }, rows) || hasBlindCells(board)) return;
    if (notice) {
        const drop = game.inputHistory?.at(-1);
        if (notice.sequence !== game._attackSeq + 1 || notice.placement !== board.piecesPlaced
            || notice.round !== game.roundGeneration || notice.epoch !== game.migrationEpoch
            || notice.host !== game.network.hostSteamId || notice.life !== player._respawnSeq
            || notice.rows.length !== 1 || combo.depth !== 0 || combo.complexity !== 0 || combo.twist
            || drop?.type !== 'drop' || drop.data?.type !== 'hard' || drop.seq !== game.inputSequence
            || drop.data.placement !== board.piecesPlaced
            || !bitsToColumns(rows[0].holeMask).some((x) => board.boardGrid.at(-1)?.[x])) return;
    }
    partialSettles.set(combo, {
        host: game.network.hostSteamId,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        life: player._respawnSeq,
        placement: board.piecesPlaced,
        rows: rows.map((row) => ({ ...row })),
        expected: notice?.rows[0],
        lockedPieces: copyPieces(board),
        lines: board.lines,
        score: board.score,
        level: board.level,
        linesUntilNextLevel: board.linesUntilNextLevel,
        disableLevelProgression: board.disableLevelProgression,
        lineClearCounts: { ...board.lineClearCounts },
    });
}

/**
 * An agreement or an exact repair ends this run of differing comparisons.
 * Preserve ordinary notices for attacks that have yet to reach a snapshot.
 * @param {Record<string, any>} player
 */
export function clearLateComparison(player) {
    unconfirmed.delete(player);
    consumedAhead.delete(player);
    counteredRows.delete(player);
    if (announcements.get(player)?.grid) announcements.delete(player);
}

/**
 * A local report can reach the host after it has already inserted the queue.
 * Record only a whole, known cancellation with excess lines. A self notice
 * and two authoritative boards must independently confirm the opposite order.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {any[]} rows
 * @param {Record<string, any>} attack
 */
export function rememberCounteredRows(game, player, rows, attack) {
    const board = player.gameState;
    counteredRows.delete(player);
    if (game.isHost || !board.isProcessingPhysics || !game._garbageIdempotentEnabled || !game._garbageDrainAll
        || game.matchConfig?.attackStyle !== 'standard' || game._desyncCount || game.resyncInputFrozen
        || player.crowdStamps || attack.cleanMasks?.length || !Array.isArray(attack.holeMasks)
        || attack.holeMasks.length <= rows.length || board.piecesPlaced < 1
        || rows.length !== game._peerConsumedBursts?.size || !completeQueue(game, rows)) return;
    counteredRows.set(player, {
        host: game.network.hostSteamId,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        life: player._respawnSeq,
        placement: board.piecesPlaced,
        attack: game._attackSeq,
        input: game.inputSequence,
        masks: attack.holeMasks.slice(),
        rows: rows.map((row) => ({ ...row })),
        prior: copyPieces(board),
    });
}

/**
 * Both sides of the intervening drop must report the original clear and
 * the same uncancelled reply, with no newer input, attack or life.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {Record<string, any>} counter
 */
function sameCounterTurn(game, state, player, view, counter) {
    const board = player.gameState;
    return !game.isHost && game.gamePhase === 'playing' && state.gamePhase === 'playing'
        && !game.resyncInputFrozen && !game._fixedTickEnabled && !game._pendingRoundStart && !game._desyncCount
        && game.joinState === JOIN_LIFECYCLE_STATES.LIVE && !predatesRespawn(player, state)
        && game.matchConfig?.garbageCancellation === 'full' && game.matchConfig.attackStyle === 'standard'
        && game._garbageIdempotentEnabled && game._garbageDrainAll
        && counter.host === game.network.hostSteamId && counter.round === game.roundGeneration
        && counter.epoch === game.migrationEpoch && counter.life === player._respawnSeq
        && counter.reply === game.inputSequence && counter.attack + 1 === state.attackSeq
        && view.seat?.reported === counter.placement && board.piecesPlaced === counter.placement + 2
        && player.isAlive && !player.awaitingSpawn && view.isAlive && !view.awaitingSpawn
        && view.currentPiece && !view.interruptedClear && !view.blind?.cells?.length
        && !view.blind?.pieceTicks && board.currentPiece && !board.isGameOver
        && !board.isProcessingPhysics && !board.isGrounded && !board.blind?.pieceTicks && !hasBlindCells(board)
        && view.garbagePending === 0 && view.garbageEntries?.length === 0 && player.garbageQueue?.entries?.length === 0;
}

/** @param {Record<string, any>} game @param {Record<string, any>} msg */
export function rememberLateAttack(game, msg) {
    const data = msg?.data;
    const masks = data?.lineMasks;
    if (game.isHost || !msg?.from || msg.from !== game.network?.hostSteamId
        || !Array.isArray(masks) || !masks.length || masks.length > VERSUS_MAX_PENDING_LINES
        || masks.length !== data.totalLines || !Array.isArray(data.targets)
        || data.roundGeneration !== game.roundGeneration || data.migrationEpoch !== game.migrationEpoch
        || !Number.isSafeInteger(data.attackSeq)
        || data.attackId !== `r${game.roundGeneration}-a${data.attackSeq}`
        || !masks.every((mask) => Number.isInteger(mask) && mask > 0 && mask < (1 << COLS) - 1)) return;
    const player = game.players.get(game.localPlayerId);
    const board = player?.gameState;
    const color = game.players.get(data.from)?.color;
    if (!player?.isAlive || !board || !color) return;
    if (data.from === game.localPlayerId) {
        // The host can report our counter before we see its next spawn.
        // Keep the mask for comparison only. Never enqueue a self attack.
        if (!data.targets.length || data.targetCount !== data.targets.length
            || !data.targets.every((id) => id !== game.localPlayerId && game.players.has(id))) return;
        const counter = counteredRows.get(player);
        if (counter) {
            if (data.attackSeq !== counter.attack + 1 || data.rawLines !== masks.length
                || data.cancelledLines !== 0 || counter.masks.length !== masks.length
                || !masks.every((mask, i) => mask === counter.masks[i]) || counter.reply !== undefined
                || board.piecesPlaced !== counter.placement + 2 || !board.currentPiece) {
                counteredRows.delete(player);
            } else {
                counter.reply = game.inputSequence;
            }
        }
        if (!board.currentPiece) {
            const rows = player.garbageQueue?.entries;
            if (board.isProcessingPhysics && board.comboState?.depth === 0 && data.attackSeq === game._attackSeq + 1
                && rows?.length === 1 && isCompleteBurst(game, { attackSeq: game._attackSeq }, rows)
                && isPredictedFirstWave(board)) {
                flashCounters.set(board.comboState, {
                    host: msg.from,
                    epoch: game.migrationEpoch,
                    life: player._respawnSeq,
                    sequence: data.attackSeq,
                    row: { ...rows[0] },
                });
            }
            return;
        }
        const saved = partialSettles.get(board.comboState);
        if (saved && data.attackSeq === saved.rows[0].attackSeq + 2 && data.attackSeq === game._attackSeq + 1) {
            if (data.cancelledLines !== 0 || data.rawLines !== 1 || masks.length !== 1
                || (saved.response && saved.response !== masks[0])) {
                partialSettles.delete(board.comboState);
            } else {
                saved.response = masks[0];
            }
        }
        const prior = announcements.get(player);
        if (prior && prior.first === prior.sequence && prior.sequence + 1 === data.attackSeq
            && prior.host === msg.from && prior.round === game.roundGeneration && prior.epoch === game.migrationEpoch
            && prior.life === player._respawnSeq) {
            if (prior.placement === board.piecesPlaced && prior.piece === board.currentPiece
                && prior.input === game.inputSequence) {
                prior.followedBySelf = data.attackSeq;
            } else if (prior.placement + 1 === board.piecesPlaced && prior.preview === board.currentPiece.type
                && prior.lines === board.lines && prior.input < game.inputSequence
                && data.rawLines === masks.length && data.cancelledLines === 0) {
                prior.dropReply = game.inputSequence;
            }
        }
        return;
    }
    if (!board.currentPiece || !data.targets.includes(game.localPlayerId)) return;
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
    // A whole placement can pass between snapshots. Remember our actual
    // well before the taps, never the contents of the incoming packet.
    let sample;
    if (rows.length === 1 && game._garbageDrainAll && game._garbageIdempotentEnabled
        && game.matchConfig?.garbageCancellation === 'disabled' && game.gamePhase === 'playing'
        && !game._fixedTickEnabled && !game.resyncInputFrozen && !game._pendingRoundStart) {
        sample = game._peerBoardHistory?.sampleMissingPlacement(board);
    }
    announcements.set(player, {
        host: msg.from,
        attacker: data.from,
        sample,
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
    if (!notice || notice.first !== notice.sequence || notice.first !== game._attackSeq + 1
        || (state.attackSeq !== notice.first && state.attackSeq !== notice.first + 1)) return;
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
    if (matched) {
        notice.liftSnapshot = state.snapshotSeq;
        notice.liftSequence = state.attackSeq;
    }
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
    if (!Array.isArray(queued)
        || !Number.isSafeInteger(state.snapshotSeq) || state.snapshotSeq <= game.snapshotSeq
        || state.roundGeneration !== game.roundGeneration
        || (state.migrationEpoch ?? 0) !== game.migrationEpoch) return;
    if (view.interruptedClear?.firstLines === 2) reconcileSplitSingles(game, state, player, view);
    if (view.garbageEntries?.length !== 0) {
        if (view.garbageEntries?.length === 2 && queued.length <= 1 && game._peerConsumedBursts?.size === 1) {
            observeSharedHole(game, state, player, view, queued[0]);
        }
        return;
    }
    if (!queued.length) {
        const counter = counteredRows.get(player);
        if (counter && player.gameState.piecesPlaced >= counter.placement + 2) {
            counteredRows.delete(player);
            // Do not commit the first replay. The next frame must also
            // acknowledge the drop and reproduce the complete lifted well.
            if (counter.prior && sameCounterTurn(game, state, player, view, counter)
                && view.piecesPlaced === counter.placement + 1 && view.lastInputSeq >= counter.input
                && counter.attack === game._attackSeq && game._peerConsumedBursts?.size === counter.rows.length
                && counter.rows.every((row) => game._peerConsumedBursts.has(garbageBurstKey(row)))
                && replayLiftBeforeDrop(game, state, player, view, counter)) {
                counter.prior = null;
                counter.snapshot = state.snapshotSeq;
                counter.combo = player.gameState.comboState;
                counteredRows.set(player, counter);
            }
        }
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
    if (notice && notice.sequence !== state.attackSeq && (notice.liftSequence === state.attackSeq
        || (notice.liftSequence === notice.sequence && notice.sequence + 1 === state.attackSeq))) {
        // A visible queue after the supposed skip contradicts that observation.
        delete notice.liftSnapshot;
        delete notice.liftSequence;
        return;
    }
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
        || notice.epoch !== game.migrationEpoch || notice.life !== player._respawnSeq) return null;
    // The reliable echo and the previous-placement snapshot can cross.
    // Require both, then the acknowledged drop and a complete board replay.
    // The host can also publish the lifted stack one sequence earlier,
    // before recording our counter. The confirming frame must still show
    // the same drop acknowledged with no intervening queue or command.
    const beforeEcho = notice.liftSequence === notice.sequence && notice.consumedBehind === undefined
        && notice.first === notice.sequence && !notice.grid && game._garbageDrainAll
        && view.garbagePending === 0 && !player.garbageQueue?.entries?.length;
    const crossed = notice.sequence + 1 === state.attackSeq && notice.followedBySelf === state.attackSeq
        && (notice.liftSequence === state.attackSeq || beforeEcho) && state.attackSeq === game._attackSeq;
    if (notice.sequence !== state.attackSeq && !crossed) return null;
    if (notice.first !== game._attackSeq + 1) {
        if (state.attackSeq !== game._attackSeq || notice.placement !== board.piecesPlaced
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
 * @param {number} throughY
 * @param {GameState} trial
 * @param {any[]} history
 * @param {number} gap Outstanding commands for the falling piece.
 */
function replayTaps(view, throughY, trial, history, gap) {
    if (!Number.isSafeInteger(view.lastInputSeq) || view.lastInputSeq < 0
        || !Number.isSafeInteger(gap) || gap < 0 || gap > COLS) return false;
    const pose = { ...view.currentPiece, shapeKey: view.currentPiece.type };
    if (!Number.isInteger(pose.x) || !Array.isArray(pose.shape) || !pose.shape.length
        || !pose.shape.every(Array.isArray)) return false;
    const clearPath = () => {
        for (let { y } = pose; y <= throughY + 1; y++) {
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
    return true;
}

/**
 * @param {Record<string, any>} view
 * @param {Record<string, any>} local
 * @param {GameState} trial
 * @param {any[]} history
 * @param {number} gap
 */
function matchesPredictedPose(view, local, trial, history, gap) {
    if (!replayTaps(view, local.y, trial, history, gap)) return false;
    const pose = trial.currentPiece;
    return pose.x === local.x && pose.rotation === local.rotation
        && JSON.stringify(pose.shape) === JSON.stringify(local.shape);
}

/**
 * A turn followed by movement can cross a settle. Require the reliable
 * notice on this piece before the turn and the same complete burst in
 * the queue. The caller still replays the well, score and every tap.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {any[]} rows
 */
function announcedTurn(game, player, view, rows) {
    const gap = game.inputSequence - view.lastInputSeq;
    if (!Number.isSafeInteger(gap) || gap < 2 || gap > COLS
        || game.matchConfig?.garbageCancellation !== 'disabled') return false;
    const notice = announcements.get(player);
    const board = player.gameState;
    if (!notice || notice.first !== game._attackSeq || notice.sequence !== notice.first
        || notice.host !== game.network.hostSteamId || notice.round !== game.roundGeneration
        || notice.epoch !== game.migrationEpoch || notice.life !== player._respawnSeq
        || notice.placement !== board.piecesPlaced || notice.piece !== board.currentPiece
        || notice.lines !== board.lines || notice.input !== view.lastInputSeq
        || notice.rows.length !== rows.length || notice.attacker !== rows[0].attackerId
        || !rows.every((row, i) => row.holeMask === notice.rows[i].holeMask
            && row.color === notice.rows[i].color)) return false;
    const first = game.inputHistory?.at(-gap);
    if (first?.type !== 'rotate' || !['left', 'right'].includes(first.data?.direction)) return false;
    for (let i = 1; i < gap; i++) {
        if (game.inputHistory.at(-i)?.type !== 'move') return false;
    }
    return true;
}

/**
 * A line clear can come from the lift itself. Only credit it for one
 * complete, previously queued attack with no other attack in flight.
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

/**
 * @param {Record<string, any>} board
 * @param {any[]} rows
 * @param {{clears?: number, liftOnly?: boolean, response?: number}} options
 */
function replayGarbage(board, rows, { clears = 0, liftOnly = false, response } = {}) {
    if (!rows?.length || rows.length > board.boardGrid.length
        || !rows.at(-1).isLastInBurst || rows.some((e) => e.type !== 'line' || !e.attackId
            || !Number.isInteger(e.holeMask) || !e.color)) return null;
    const trial = new GameState();
    restoreBoardState(trial, {
        lockedPieces: copyPieces(board),
    }, { adoptBoard: true });
    if (clears || liftOnly) {
        trial.level = board.level;
        trial.score = board.score;
        trial.lines = board.lines;
        trial.linesUntilNextLevel = board.linesUntilNextLevel;
        trial.disableLevelProgression = board.disableLevelProgression;
        trial.lineClearCounts = { ...board.lineClearCounts };
    }
    const result = applyGarbage(trial, rows, { ...VERSUS_GARBAGE_OPTIONS, creditSettleClears: clears > 0 });
    if (!result?.success || result.topOut || result.overflowCells
        || (liftOnly && result.settledSteps) || result.settleClearedRows.length !== clears) return null;
    if (response !== undefined && (!result.settleSummary || result.settleSummary.sendForPerfectClear
        || maskArrayToBits(result.settleSummary.holeMask[0]) !== response)) return null;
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

/** @param {Record<string, any>} game @param {any[]} rows @param {number} [latest] */
function completeQueue(game, rows, latest = game._attackSeq) {
    if (!Array.isArray(rows) || !rows.length || rows.length > VERSUS_MAX_PENDING_LINES) return false;
    let seq = rows[0]?.attackSeq;
    let start = 0;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.attackSeq !== seq || !Number.isSafeInteger(seq) || seq < 1
            || row.attackId !== `r${game.roundGeneration}-a${seq}` || row.lineIndex !== i - start
            || row.attackerId !== rows[start].attackerId || row.attackerId === game.localPlayerId
            || row.color !== game.players.get(row.attackerId)?.color || row.variant !== 'normal'
            || row.holeMask <= 0 || row.holeMask >= (1 << COLS) - 1
            || typeof row.isLastInBurst !== 'boolean') return false;
        if (row.isLastInBurst) {
            start = i + 1;
            seq++;
        }
    }
    return start === rows.length && seq - 1 === latest;
}

/**
 * Both snapshots must carry the same complete, consecutive bursts.
 * A cancel, a partial queue or a different hole is not a prediction.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} view
 * @param {any[]} rows
 */
function sameSpawnQueue(game, view, rows) {
    const pending = view.garbageEntries;
    if (!completeQueue(game, rows) || !Array.isArray(pending) || pending.length !== rows.length
        || view.garbagePending !== rows.length) return false;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const host = pending[i];
        if (!host || host.type !== row.type || host.variant !== row.variant || host.color !== row.color
            || host.attackId !== row.attackId || host.attackSeq !== row.attackSeq || host.lineIndex !== row.lineIndex
            || host.attackerId !== row.attackerId || host.holeMask !== row.holeMask
            || host.isLastInBurst !== row.isLastInBurst) return false;
    }
    return true;
}

/**
 * A single snapshot can introduce the second row while all the taps and
 * the hard drop are still outstanding. Recreate that landing on the host's
 * prior grid and require the first insertion to reproduce our settled well.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} board
 * @param {Record<string, any>} view
 * @param {Record<string, any>} first
 */
function matchesDropBeforeSettle(game, board, view, first) {
    const gap = game.inputSequence - view.lastInputSeq - 1;
    const pose = view.currentPiece;
    if (!Number.isSafeInteger(gap) || gap < 1 || gap >= COLS || !Number.isInteger(pose.y)
        || pose.y < 0 || pose.y >= board.boardGrid.length || pose.type === 'T'
        || board.comboState.sourcePiece !== pose.type || board.comboState.twist
        || !Array.isArray(view.grid) || view.grid.length !== board.boardGrid.length
        || !view.grid.every((row) => Array.isArray(row) && row.length === COLS)
        || !board.disableLevelProgression || board.lockBonusPolicy !== 'legacy-max'
        || board.level !== view.level || board.dropInterval !== view.dropInterval) return false;

    const trial = new GameState();
    const pieces = findConnectedComponents(view.grid);
    restoreBoardState(trial, { lockedPieces: pieces }, { adoptBoard: true });
    const taps = game.inputHistory.slice(-gap - 1, -1);
    if (!replayTaps(view, pose.y, trial, taps, gap)) return false;
    const y = getGhostLandingY(trial);
    if (y <= pose.y) return false;
    const lockedPieces = [...pieces, { ...trial.currentPiece, y, pieceId: 'pending-drop' }];
    const grid = rebuildBoardGridFromPieces(lockedPieces);
    if (grid.some((row) => row.every(Boolean))) return false;
    const settled = replayGarbage({
        lockedPieces,
        boardGrid: grid,
        score: view.score + 50,
        lines: view.lines,
        linesUntilNextLevel: view.linesUntilNextLevel,
        level: view.level,
        disableLevelProgression: true,
    }, [first], { clears: 1 });
    return settled && settled.score === board.score && settled.lines === board.lines
        && settled.linesUntilNextLevel === board.linesUntilNextLevel && sameWell(settled.boardGrid, board.boardGrid);
}

/**
 * With a common hole the block that filled our only row can fall
 * through both of the host's rows. Require a snapshot showing both
 * consecutive attacks before the host acknowledges our hard drop.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {Record<string, any>|undefined} pending
 */
function observeSharedHole(game, state, player, view, pending) {
    const board = player.gameState;
    const first = view.garbageEntries[0];
    const queued = pending ?? view.garbageEntries[1];
    const drop = game.inputHistory?.at(-1);
    if (!first || !queued || first.holeMask !== queued.holeMask || first.color === queued.color
        || !Number.isInteger(first.holeMask) || (first.holeMask & (first.holeMask - 1))
        || !first.isLastInBurst || !game._peerConsumedBursts.has(garbageBurstKey(first))
        || !board.currentPiece || board.isProcessingPhysics || !view.currentPiece || view.interruptedClear
        || !view.isAlive || view.awaitingSpawn || board.isGameOver || !player.isAlive || player.awaitingSpawn
        || view.piecesPlaced + 1 !== board.piecesPlaced || view.lines + 1 !== board.lines
        || board.comboState?.depth !== 0
        || game._desyncCount || game.resyncInputFrozen || game.gamePhase !== 'playing' || state.gamePhase !== 'playing'
        || drop?.seq !== game.inputSequence || drop?.type !== 'drop' || drop.data?.type !== 'hard'
        || drop.data.placement !== view.piecesPlaced || game._peerBoardHistory?.compare(view) !== 'agree') return;
    if (pending) {
        if (state.attackSeq !== game._attackSeq || view.lastInputSeq !== drop.seq - 1
            || !sameSpawnQueue(game, view, [first, queued])) return;
    } else if (first.type !== 'line' || queued.type !== 'line'
        || first.attackSeq !== game._attackSeq || state.attackSeq !== game._attackSeq + 1
        || view.garbagePending !== 2 || !completeQueue(game, view.garbageEntries, state.attackSeq)
        || !matchesDropBeforeSettle(game, board, view, first)) return;
    sharedHoles.set(board.comboState, {
        host: game.network.hostSteamId,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        life: player._respawnSeq,
        snapshot: state.snapshotSeq,
        placement: board.piecesPlaced,
        drop: drop.seq,
        first: { ...first },
        last: queued.attackId,
        attacker: queued.attackerId,
    });
}

/**
 * The lower row disappeared. Only lift by the surviving first row
 * if it reproduces the host's complete well without another settle.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {any[]} queued
 */
function survivingRow(game, state, player, view, queued) {
    const board = player.gameState;
    const pair = sharedHoles.get(board.comboState);
    if (!pair || pair.snapshot !== game.snapshotSeq || pair.host !== game.network.hostSteamId
        || pair.round !== game.roundGeneration || pair.epoch !== game.migrationEpoch || pair.life !== player._respawnSeq
        || pair.placement !== board.piecesPlaced || pair.drop !== game.inputSequence || pair.drop !== view.lastInputSeq
        || !game._garbageIdempotentEnabled || game._peerConsumedBursts?.size !== 1
        || !game._peerConsumedBursts.has(garbageBurstKey(pair.first))
        || game.matchConfig?.garbageCancellation !== 'disabled' || game.matchConfig?.attackStyle !== 'standard'
        || game.matchConfig.minAttackLines !== MIN_ATTACK_LINES_DEFAULT || game.matchConfig.attackRules
        || player.crowdStamps || !board.disableLevelProgression || game._desyncCount || board._deferredHardDrop
        || board.inputQueue?.length || !isCompleteBurst(game, state, queued) || view.garbagePending !== 0
        || view.dropInterval !== board.dropInterval || queued[0]?.attackId !== pair.last
        || queued[0].attackerId !== pair.attacker || queued[0].holeMask !== pair.first.holeMask
        || !completeQueue(game, [pair.first, queued[0]])) return null;
    return replayGarbage(board, [pair.first], { liftOnly: true });
}

/**
 * Prove the original single and the combined clear from the same settled
 * position. Never apply the remaining row on top of a credited clear.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {any[]} rows
 */
function replayPartialSettle(game, player, view, rows) {
    const board = player.gameState;
    const saved = partialSettles.get(board.comboState);
    if (!saved?.response || saved.rows.length !== 1 || rows?.length !== 1
        || game.matchConfig?.attackStyle !== 'standard'
        || !board.disableLevelProgression || player.crowdStamps || saved.host !== game.network.hostSteamId
        || game.matchConfig.minAttackLines !== MIN_ATTACK_LINES_DEFAULT || game.matchConfig.attackRules
        || saved.round !== game.roundGeneration || saved.epoch !== game.migrationEpoch
        || saved.life !== player._respawnSeq || saved.placement !== view.piecesPlaced
        || !game._peerConsumedBursts.has(garbageBurstKey(saved.rows[0]))
        || view.score !== saved.score || view.lines !== saved.lines || view.level !== saved.level
        || view.linesUntilNextLevel !== saved.linesUntilNextLevel || board.lines !== saved.lines + 1) return null;
    const both = [saved.rows[0], rows[0]];
    if (!sameSpawnQueue(game, view, both)) return null;
    const start = { ...saved, boardGrid: rebuildBoardGridFromPieces(saved.lockedPieces) };
    if (!sameWell(start.boardGrid, view.grid)) return null;
    const first = replayGarbage(start, saved.rows, { clears: 1 });
    if (!first || !sameWell(first.boardGrid, board.boardGrid) || first.score !== board.score
        || first.linesUntilNextLevel !== board.linesUntilNextLevel
        || Object.keys(first.lineClearCounts).some((n) => first.lineClearCounts[n] !== board.lineClearCounts[n])) {
        return null;
    }
    return replayGarbage(start, both, { clears: 2, response: saved.response });
}

/**
 * Two singles and one double can have identical points, lines and settled cells.
 * Only change the grouping if this exact lock gained one more single at spawn
 * and the host's first wave resolves to that same well and deal in one step.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
function reconcileSplitSingles(game, state, player, view) {
    const board = player.gameState;
    const combo = board.comboState;
    const saved = splitSingles.get(combo);
    if (!saved) return;
    const counts = board.lineClearCounts;
    const turn = view.interruptedClear;
    if (game.isHost || game.resyncInputFrozen || game._pendingRoundStart || game._desyncCount
        || game.joinState !== JOIN_LIFECYCLE_STATES.LIVE || game._fixedTickEnabled
        || game.gamePhase !== 'playing' || state.gamePhase !== 'playing'
        || saved.host !== game.network.hostSteamId || saved.round !== game.roundGeneration
        || saved.epoch !== game.migrationEpoch || saved.life !== player._respawnSeq
        || saved.attack !== state.attackSeq || saved.attack !== game._attackSeq
        || !game._peerConsumedBursts?.has(saved.key) || !view.isAlive || view.awaitingSpawn) return;

    // The local combo owns only the lock. The extra line must have been
    // credited separately before this spawn, with no newer input or attack.
    if (!board.currentPiece || board.isGameOver || board.isProcessingPhysics || view.currentPiece
        || view.piecesPlaced !== saved.placement || board.piecesPlaced !== saved.placement + 1
        || view.garbageEntries?.length !== 0 || player.garbageQueue?.entries?.length !== 0
        || view.lastInputSeq !== game.inputSequence || turn.hardDrop !== false || turn.actions?.length !== 0
        || combo.sequence !== turn.sequence || combo.sourcePiece !== turn.sourcePiece || combo.twist !== turn.twist
        || board.lines !== saved.lines + 1 || counts[1] !== saved.singles + 1 || saved.singles < 1
        || counts[2] !== saved.doubles || !Number.isSafeInteger(saved.doubles)) return;

    if (turn.lines !== board.lines || view.lines !== board.lines
        || turn.score !== board.score || view.score !== board.score || turn.level !== board.level
        || view.level !== board.level || turn.linesUntilNextLevel !== board.linesUntilNextLevel
        || view.linesUntilNextLevel !== board.linesUntilNextLevel || board.pieceRandomizer !== 'random'
        || !Number.isSafeInteger(view.pieceCursor) || view.pieceCursor < 0
        || !Array.isArray(view.nextPieces) || view.nextPieces.length !== board.nextPieces.length
        || turn.blind?.cells?.length || !Array.isArray(turn.footprint) || turn.footprint.length !== 4
        || !Array.isArray(turn.grid) || turn.grid.length !== board.boardGrid.length
        || !turn.grid.every((row) => Array.isArray(row) && row.length === COLS)
        || !sameWell(turn.grid, view.grid)) return;

    const result = resolveInterruptedClear(turn, board);
    if (result.waves.length !== 1 || result.linesClearedThisTurn !== 2 || result.perfectClear
        || !sameWell(result.boardAfter, board.boardGrid)) return;
    const trial = new GameState();
    restoreBoardState(trial, { grid: result.boardAfter, lockedPieces: result.lockedPiecesAfter }, { adoptBoard: true });
    if (!matchesNextSpawn(game, board, view, trial, view.lastInputSeq)) return;
    splitSingles.delete(combo);
    counts[1] -= 2;
    counts[2] += 1;
}

/**
 * Deal the next piece on a detached RNG and prove the preview, cursor and
 * pose after all inputs past the lock. Never advance the player's stream.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} board
 * @param {Record<string, any>} view
 * @param {GameState} trial
 * @param {number} ack
 */
function matchesNextSpawn(game, board, view, trial, ack) {
    const rng = seededRandom(view.pieceCursor);
    trial.randomGenerator = rng;
    trial.pieceRandomizer = board.pieceRandomizer;
    trial.nextPieces = view.nextPieces.slice();
    let pose;
    try {
        const piece = spawnPiece(trial, null, null);
        if (!piece) return false;
        pose = { ...piece };
    } finally {
        replaceActivePiece(trial);
    }
    const local = board.currentPiece;
    const spawn = {
        ...view, lastInputSeq: ack, currentPiece: pose, piecesPlaced: board.piecesPlaced,
    };
    if (trial.nextPieces.length !== board.nextPieces.length
        || rng.getState() !== board.randomGenerator?.getState?.()
        || trial.nextPieces.some((type, i) => type !== board.nextPieces[i])
        || !Number.isInteger(local.y) || local.y < pose.y || local.y >= board.boardGrid.length
        || !matchesPredictedPose(spawn, local, trial, game.inputHistory, game.inputSequence - ack)) {
        return false;
    }
    return true;
}

/**
 * A complete burst can pass between snapshots while our drop is in flight.
 * Require the reliable notice on the newly dealt piece and every row visible
 * in this exact frame. A single row may be waiting for our own attack echo.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 */
function witnessedLift(game, state, player) {
    const notice = announcements.get(player);
    const board = player.gameState;
    if (!notice || notice.rows.length < 2 || notice.followedBySelf !== undefined
        || notice.liftSnapshot !== state.snapshotSeq || notice.liftSequence !== state.attackSeq
        || notice.first !== notice.sequence || notice.sequence !== state.attackSeq
        || state.attackSeq !== game._attackSeq + 1 || notice.host !== game.network.hostSteamId
        || notice.epoch !== game.migrationEpoch || notice.round !== game.roundGeneration
        || notice.life !== player._respawnSeq || notice.piece !== board.currentPiece
        || notice.input !== game.inputSequence || notice.placement !== board.piecesPlaced
        || notice.lines !== board.lines) return null;
    return notice.rows.map((row, lineIndex) => ({
        ...row, lineIndex, attackSeq: notice.sequence, attackerId: notice.attacker, variant: 'normal',
    }));
}

/**
 * The host inserted queued garbage before our drop. We either missed
 * a rigid lift entirely or already spent the first of two bursts.
 * Require the same landing and deal, and never credit a settle twice.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 * @param {Record<string, any>|null} [counter]
 */
function replayLiftBeforeDrop(game, state, player, view, counter = null) {
    const board = player.gameState;
    const combo = board.comboState;
    const saved = partialSettles.get(combo);
    const queued = counter?.rows ?? player.garbageQueue?.entries;
    const skipped = !counter && !saved && queued?.length === 0 ? witnessedLift(game, state, player) : null;
    const rows = skipped ?? queued;
    const pose = view.currentPiece;
    if (!combo || !rows?.length || !game._garbageDrainAll || !game._garbageIdempotentEnabled || game._desyncCount
        || view.garbagePending !== 0 || view.garbageEntries?.length !== 0
        || (counter ? Boolean(saved) : game.matchConfig?.garbageCancellation !== 'disabled')
        || game.matchConfig?.attackStyle !== 'standard'
        || game.matchConfig.minAttackLines !== MIN_ATTACK_LINES_DEFAULT || game.matchConfig.attackRules
        || player.crowdStamps || !board.disableLevelProgression || board.lockBonusPolicy !== 'legacy-max'
        || board.lines !== view.lines || board.score !== view.score + 50
        || board.linesUntilNextLevel !== view.linesUntilNextLevel || board.level !== view.level
        || board.dropInterval !== view.dropInterval || board._deferredHardDrop || board.inputQueue?.length
        || board.pieceRandomizer !== 'random' || !Number.isSafeInteger(view.pieceCursor) || view.pieceCursor < 0
        || !Array.isArray(view.nextPieces) || view.nextPieces.length !== board.nextPieces.length
        || view.nextPieces[0] !== board.currentPiece.type) return false;

    const drop = game.inputHistory?.at(-1);
    const turn = saved ?? board;
    const piece = turn.lockedPieces?.at(-1);
    if (!piece || piece.type !== pose.type || combo.sourcePiece !== piece.type
        || (piece.type === 'T' && !skipped) || combo.depth !== 0 || combo.complexity !== 0 || combo.twist
        || piece.pieceId !== board._pieceIdCounter || !Number.isInteger(pose.y) || pose.y < 0 || pose.y >= piece.y
        || drop?.type !== 'drop' || drop.data?.type !== 'hard'
        || drop.data.placement !== view.piecesPlaced || drop.seq !== game.inputSequence) return false;
    const gap = drop.seq - view.lastInputSeq - 1;
    if (!Number.isSafeInteger(gap) || gap < 0 || gap >= COLS) return false;

    if (saved) {
        if (!saved.response || saved.rows.length < 2 || rows.length !== 1 || !rows[0]
            || !saved.expected || saved.expected.attackId !== rows[0].attackId
            || saved.expected.holeMask !== rows[0].holeMask || saved.expected.color !== rows[0].color
            || saved.host !== game.network.hostSteamId || saved.round !== game.roundGeneration
            || saved.epoch !== game.migrationEpoch || saved.life !== player._respawnSeq
            || saved.placement !== view.piecesPlaced || state.attackSeq !== game._attackSeq + 1
            || board.lines !== saved.lines + 2 || game._peerConsumedBursts?.size !== saved.rows.length
            || !saved.rows.every((row) => game._peerConsumedBursts.has(garbageBurstKey(row)))) return false;
    } else if (!counter && (game._peerConsumedBursts?.size !== 0
        || (!skipped && state.attackSeq !== game._attackSeq))) return false;
    const pending = saved ? [...saved.rows, rows[0]] : rows;
    const sequence = pending.at(-1)?.attackSeq;
    if (!completeQueue(game, pending, sequence)) return false;
    const echoed = !skipped && sequence !== game._attackSeq;
    const notice = echoed ? announcements.get(player) : null;
    if (echoed) {
        // Our own reply advances the global attack number without putting
        // another line in our queue. Match the earlier row to both the
        // reliable notice and the lifted board before accepting the drop.
        if (saved || counter || pending.length !== 1 || sequence + 1 !== game._attackSeq
            || !notice || notice.first !== sequence || notice.sequence !== sequence
            || notice.dropReply !== drop.seq || notice.placement !== view.piecesPlaced
            || notice.host !== game.network.hostSteamId || notice.round !== game.roundGeneration
            || notice.epoch !== game.migrationEpoch || notice.life !== player._respawnSeq
            || notice.rows.length !== 1 || notice.attacker !== pending[0].attackerId
            || notice.rows[0].color !== pending[0].color
            || notice.rows[0].holeMask !== pending[0].holeMask) return false;
    }

    // Remove the already credited lock bonus and the piece. Replay both
    // settlements from their own pre-insertion positions on detached wells.
    const lockedPieces = turn.lockedPieces.slice(0, -1);
    const grid = rebuildBoardGridFromPieces(lockedPieces);
    const before = {
        lockedPieces,
        boardGrid: grid,
        score: turn.score - 50,
        lines: turn.lines,
        level: turn.level,
        linesUntilNextLevel: turn.linesUntilNextLevel,
        disableLevelProgression: turn.disableLevelProgression,
        lineClearCounts: turn.lineClearCounts,
    };
    const prior = {
        ...view, grid, score: before.score, lines: before.lines,
    };
    const verdict = game._peerBoardHistory?.compare(prior, undefined, notice?.sample);
    if (counter) {
        // The entire lock may have taken place between two snapshots.
        if (verdict === 'differ' || !sameWell(grid, rebuildBoardGridFromPieces(counter.prior))) return false;
    } else if (verdict !== 'agree') return false;
    const host = saved
        ? replayGarbage(before, pending, { clears: 2, response: saved.response })
        : replayGarbage(before, pending, { liftOnly: true });
    if (!host || host.score !== view.score || host.linesUntilNextLevel !== view.linesUntilNextLevel
        || !sameWell(host.boardGrid, view.grid)) return false;
    if (saved) {
        const first = replayGarbage({ ...saved, boardGrid: board.boardGrid }, saved.rows, {
            clears: 2, response: saved.response,
        });
        if (!first || first.score !== board.score || first.linesUntilNextLevel !== board.linesUntilNextLevel
            || Object.keys(first.lineClearCounts).some((n) => first.lineClearCounts[n] !== board.lineClearCounts[n]
                || host.lineClearCounts[n] !== board.lineClearCounts[n])
            || !sameWell(first.boardGrid, board.boardGrid)) return false;
    }

    const taps = game.inputHistory.slice(-gap - 1, -1);
    // A twist depends on the corners at lock. Require a successful
    // horizontal move last in the replay so the rotation flag is off.
    if (piece.type === 'T' && taps.at(-1)?.type !== 'move') return false;
    if (!matchesPredictedPose(view, { ...piece, y: pose.y }, host, taps, gap)) return false;
    const y = getGhostLandingY(host);
    if (y <= pose.y || (!saved && y !== piece.y - rows.length)) return false;
    const final = [...host.lockedPieces, { ...piece, y }];
    const result = rebuildBoardGridFromPieces(final);
    const lifted = replayGarbage(board, rows, { liftOnly: true });
    if (!lifted || result.some((row) => row.every(Boolean)) || !sameWell(result, lifted.boardGrid)
        || !matchesNextSpawn(game, board, view, lifted, drop.seq)) return false;

    if (counter) {
        // Preserve the host order too. On its board, the incoming rows
        // were inserted before the lock, not after it.
        counter.after = { grid: result, lockedPieces: final };
        return true;
    }
    // Keep the host's original body identities, including the offset of
    // the second burst. The real drop remains outstanding until its ACK.
    partialSettles.delete(combo);
    if (echoed) announcements.delete(player);
    game._peerBoardHistory.record({ ...view, boardGrid: host.boardGrid }, game.roundGeneration);
    restoreBoardState(host, { grid: result, lockedPieces: final }, { adoptBoard: true });
    applyRepair(game, player, host, { rows, attack: state.attackSeq });
    return true;
}

/**
 * The peer already spawned while the host was animating the same clear.
 * Catch up the missed spawn prediction only at the identical settled well.
 * Re-deal and replay the pending taps on a detached board and RNG.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
function predictAfterCascade(game, state, player, view) {
    const board = player.gameState;
    const turn = view.interruptedClear;
    const combo = board.comboState;
    const spent = game._peerConsumedBursts?.size;
    const rows = player.garbageQueue?.entries;
    if (!turn || view.currentPiece || view.piecesPlaced + 1 !== board.piecesPlaced
        || !game._garbageDrainAll || !game._garbageIdempotentEnabled || (spent !== 0 && spent !== 1)
        || game.matchConfig?.garbageCancellation !== 'disabled' || game._desyncCount
        || state.attackSeq !== game._attackSeq || turn.hardDrop !== false || turn.actions?.length !== 0
        || !combo || turn.sequence !== combo.sequence || turn.sourcePiece !== combo.sourcePiece
        || turn.twist !== combo.twist || turn.blind?.cells?.length
        || board._deferredHardDrop || board.inputQueue?.length
        || view.level !== board.level || view.dropInterval !== board.dropInterval
        || board.pieceRandomizer !== 'random' || !Number.isSafeInteger(view.pieceCursor) || view.pieceCursor < 0
        || !Array.isArray(view.nextPieces) || view.nextPieces.length !== board.nextPieces.length
        || view.nextPieces[0] !== board.currentPiece.type) return false;
    let trial;
    if (spent) {
        trial = replayPartialSettle(game, player, view, rows);
    } else {
        if (combo.complexity < 2 || view.score !== board.score || view.lines !== board.lines
            || view.linesUntilNextLevel !== board.linesUntilNextLevel || !sameSpawnQueue(game, view, rows)
            || !sameWell(board.boardGrid, view.grid)) return false;
        trial = replayGarbage(board, rows, { liftOnly: true });
    }
    if (!trial) return false;
    const digest = predictedWaveDigest(board, combo);
    if (!digest || digest !== computeBoardDigest(turn.grid)) return false;
    if (!matchesNextSpawn(game, board, view, trial, view.lastInputSeq)) return false;

    // Normal snapshot adoption forgets these keys when the host spawns.
    for (const row of rows) game._peerConsumedBursts.add(garbageBurstKey(row));
    partialSettles.delete(combo);
    applyRepair(game, player, trial, { rows, settle: spent === 1, attack: state.attackSeq });
    return true;
}

/** @param {Record<string, any>} board @param {Record<string, any>} view */
function sameDeal(board, view) {
    return Number.isSafeInteger(view.piecesPlaced) && view.piecesPlaced === board.piecesPlaced
        && Number.isInteger(view.pieceCursor) && view.pieceCursor === board.randomGenerator?.getState?.()
        && view.nextPieces?.length === board.nextPieces.length
        && board.nextPieces.every((type, i) => type === view.nextPieces[i]) && board.level === view.level;
}

// A lock owns one combo and one flash. Never replace the well underneath
// running physics. Hold a verified result only until this same lock settles.
const crossedClears = new WeakMap();

/**
 * The host inserted the queue just before our drop. The client already
 * scored the first wave and is flashing it. Prove the two orders give
 * the same attack, credit and final cells before correcting the history.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} player
 * @param {Record<string, any>} view
 */
function replayCrossedClear(game, state, player, view) {
    const board = player.gameState;
    const combo = board.comboState;
    const rows = player.garbageQueue?.entries;
    const pose = view.currentPiece;
    const piece = board.lockedPieces?.at(-1);
    const drop = game.inputHistory?.at(-1);
    const echo = flashCounters.get(combo);
    const previous = echo && echo.host === game.network.hostSteamId && echo.epoch === game.migrationEpoch
        && echo.sequence === game._attackSeq && echo.life === player._respawnSeq && rows?.length === 1
        && echo.row.attackId === rows[0]?.attackId && echo.row.holeMask === rows[0].holeMask
        && echo.row.attackerId === rows[0].attackerId && echo.row.color === rows[0].color;
    if (!pose || board.currentPiece || view.interruptedClear || !combo || crossedClears.has(combo)
        || !game._garbageDrainAll || !game._garbageIdempotentEnabled || game._peerConsumedBursts?.size !== 0
        || game.matchConfig?.garbageCancellation !== 'disabled' || game.matchConfig?.attackStyle !== 'standard'
        || game.matchConfig.minAttackLines !== MIN_ATTACK_LINES_DEFAULT || game.matchConfig.attackRules
        || !board.disableLevelProgression || board.lockBonusPolicy !== 'legacy-max' || player.crowdStamps
        || game._desyncCount || board._deferredHardDrop || board.inputQueue?.length
        || state.attackSeq !== game._attackSeq || view.garbagePending !== 0 || view.garbageEntries?.length !== 0
        || !completeQueue(game, rows, previous ? game._attackSeq - 1 : game._attackSeq) || !sameDeal(board, view)
        || view.dropInterval !== board.dropInterval || !Number.isSafeInteger(view.pieceCursor)) return false;

    if (combo.depth !== 0 || combo.complexity !== 0 || combo.twist || combo.lockFootprint?.length !== 4
        || !piece || piece.type !== combo.sourcePiece || piece.type !== pose.type
        || piece.pieceId !== board._pieceIdCounter || !Number.isInteger(pose.y) || pose.y < 0 || pose.y >= piece.y
        || drop?.type !== 'drop' || drop.data?.type !== 'hard' || drop.data.placement !== board.piecesPlaced
        || drop.seq !== game.inputSequence || !Number.isSafeInteger(view.lastInputSeq)
        || view.lastInputSeq >= drop.seq || !Number.isSafeInteger(drop.seq)
        || !isPredictedFirstWave(board)) return false;

    const gap = drop.seq - view.lastInputSeq - 1;
    if (gap < 0 || gap >= COLS) return false;
    const taps = game.inputHistory.slice(-gap - 1, -1);
    if (taps.length !== gap) return false;
    const local = resolveCascade(board.lockedPieces, { comboState: combo, level: board.level });
    const count = local.linesClearedThisTurn;
    const first = local.waves[0];
    if (!first || local.perfectClear || count < 1 || count > 4
        || board.linesUntilNextLevel + first.fullLines.length > 15) return false;
    const chain = local.waves.length > 1;
    const remaining = count - first.fullLines.length;
    if ((previous && !chain) || (chain && (remaining >= board.linesUntilNextLevel
        || local.waves.some((wave) => wave.twist || wave.b2bFired)))) return false;

    // Either the entire incoming burst was a rigid lift, or one row
    // settled and cleared before the host received our multi-line drop.
    const credit = view.lines - (board.lines - first.fullLines.length);
    if (credit === 1) {
        if (chain || count < 2 || rows.length < 2 || !gap || taps.some((tap) => tap?.type !== 'move')) return false;
    } else if (credit !== 0 || (piece.type === 'T' && taps.at(-1)?.type === 'rotate')) return false;
    const options = { clears: credit, liftOnly: credit === 0 };
    // The versus lock already credited its fixed bonus and the flashing rows.
    const lockBonus = 50; // lockPiece, legacy-max only
    const lockedPieces = board.lockedPieces.slice(0, -1);
    const grid = rebuildBoardGridFromPieces(lockedPieces);
    const before = {
        lockedPieces,
        boardGrid: grid,
        score: board.score - first.points - lockBonus,
        lines: board.lines - first.fullLines.length,
        linesUntilNextLevel: board.linesUntilNextLevel + first.fullLines.length,
        level: board.level,
        disableLevelProgression: true,
        lineClearCounts: board.lineClearCounts,
    };
    const original = {
        ...view, grid, score: before.score, lines: before.lines,
    };
    if (game._peerBoardHistory?.compare(original) !== 'agree') return false;
    const lifted = replayGarbage(before, rows, options);
    if (!lifted || lifted.score !== view.score || lifted.lines !== view.lines
        || lifted.linesUntilNextLevel !== view.linesUntilNextLevel || !sameWell(lifted.boardGrid, view.grid)) {
        return false;
    }

    // Only the final hard drop may be omitted from the tap replay. The
    // lifted piece has to land exactly as far up as the surviving rows.
    const target = { ...piece, y: pose.y };
    if (!matchesPredictedPose(view, target, lifted, taps, gap)) return false;
    const shift = rows.length - credit;
    const y = getGhostLandingY(lifted);
    if (y <= pose.y || y !== piece.y - shift) return false;
    const lockFootprint = combo.lockFootprint.map((cell) => ({ x: cell.x, y: cell.y - shift }));
    const host = resolveCascade([...lifted.lockedPieces, { ...piece, y }], {
        comboState: { ...combo, lockFootprint }, level: lifted.level,
    });
    if (host.waves.length !== local.waves.length || host.perfectClear || host.scoreDelta !== local.scoreDelta
        || JSON.stringify(local.comboStateAfter.holeMask) !== JSON.stringify(host.comboStateAfter.holeMask)) {
        return false;
    }
    if (chain && local.waves.some((wave, i) => {
        const other = host.waves[i];
        return wave.points !== other.points || other.twist || other.b2bFired
            || wave.fullLines.length !== other.fullLines.length
            || wave.fullLines.some((line, j) => line - shift !== other.fullLines[j]);
    })) return false;
    // The live board has credited just the first wave. Wait for all
    // remaining credits and masks before applying the verified lift.
    const score = board.score + local.scoreDelta - first.points;
    const lines = board.lines + remaining;
    const final = replayGarbage({
        ...before,
        lockedPieces: local.lockedPiecesAfter,
        score,
        lines,
        linesUntilNextLevel: board.linesUntilNextLevel - remaining,
    }, rows, options);
    if (!final || final.score !== view.score + lockBonus + host.scoreDelta || final.lines !== view.lines + count
        || final.linesUntilNextLevel !== view.linesUntilNextLevel - count
        || !sameWell(final.boardGrid, host.boardAfter)) return false;

    crossedClears.set(combo, {
        host: game.network.hostSteamId,
        round: game.roundGeneration,
        epoch: game.migrationEpoch,
        life: player._respawnSeq,
        placement: board.piecesPlaced,
        attack: state.attackSeq,
        rows,
        credit,
        final,
        grid: local.boardAfter,
        liveGrid: board.boardGrid,
        holes: local.comboStateAfter.holeMask,
        score,
        lines,
    });
    game._peerBoardHistory.record({ ...view, boardGrid: lifted.boardGrid }, game.roundGeneration);
    return true;
}

/** @param {Record<string, any>} game @param {Record<string, any>} player */
export function finishCrossedClear(game, player) {
    const board = player.gameState;
    const pending = crossedClears.get(board.comboState);
    if (!pending) return;
    crossedClears.delete(board.comboState);
    if (game.isHost || game.gamePhase !== 'playing' || game.resyncInputFrozen || game._pendingRoundStart
        || game.joinState !== JOIN_LIFECYCLE_STATES.LIVE || game._desyncCount || player.awaitingSpawn
        || pending.host !== game.network.hostSteamId || pending.round !== game.roundGeneration
        || pending.epoch !== game.migrationEpoch || pending.life !== player._respawnSeq
        || pending.placement !== board.piecesPlaced || pending.liveGrid !== board.boardGrid
        || board.isGameOver || board.isProcessingPhysics || board.currentPiece || hasBlindCells(board)
        || board.score !== pending.score || board.lines !== pending.lines || board.level !== pending.final.level
        || board.linesUntilNextLevel !== pending.final.linesUntilNextLevel + pending.credit
        || JSON.stringify(board.comboState.holeMask) !== JSON.stringify(pending.holes)
        || !player.garbageQueue.entries.every((row) => row.attackSeq > pending.attack)
        || !sameWell(board.boardGrid, pending.grid)) return;
    applyRepair(game, player, pending.final, {
        rows: pending.rows, settle: pending.credit === 1, attack: pending.attack,
    });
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
    if (!player?.isAlive || !view?.isAlive
        || player.awaitingSpawn || view.awaitingSpawn || predatesRespawn(player, state)
        || board.isGameOver || board.isGrounded
        || board.blind?.pieceTicks || view.blind?.pieceTicks || view.blind?.cells?.length
        || hasBlindCells(board)) return false;

    if (board.isProcessingPhysics) return replayCrossedClear(game, state, player, view);
    if (!piece) return false;
    if (view.interruptedClear) return predictAfterCascade(game, state, player, view);
    if (!view.currentPiece) return false;
    if (view.piecesPlaced + 1 === board.piecesPlaced) return replayLiftBeforeDrop(game, state, player, view);
    const queued = player.garbageQueue?.entries;
    if (queued?.length || view.garbageEntries?.length) {
        const observed = announcements.get(player);
        if (observed && observed.liftSequence === observed.sequence && observed.sequence + 1 === state.attackSeq) {
            // Snapshot adoption will replace this queue. A later empty
            // queue cannot prove that the earlier lift consumed it.
            delete observed.liftSequence;
            delete observed.liftSnapshot;
        }
    }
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
    let counter = null;
    if (!confirmed && game.matchConfig?.garbageCancellation === 'full') {
        counter = counteredRows.get(player);
        counteredRows.delete(player);
        if (!counter?.after || !sameCounterTurn(game, state, player, view, counter)
            || counter.snapshot !== game.snapshotSeq || counter.combo !== board.comboState
            || counter.reply !== view.lastInputSeq || state.attackSeq !== game._attackSeq
            || game._peerConsumedBursts?.size !== 0 || view.lines !== board.lines
            || view.piecesPlaced !== board.piecesPlaced
            || !completeQueue(game, counter.rows, counter.attack)) return false;
    }
    // With a newer queue, the latest notice may describe rows still pending.
    // Replay only the prior queue, even when both attacks look identical.
    const pending = view.garbageEntries;
    if (!Array.isArray(pending) || (pending.length && !replacedQueue(game, state, queued, pending))) return false;
    let extra = null;
    if (!pending.length) extra = confirmed ? ahead.rows : counter?.rows ?? announcedRows(game, state, player, view);
    // A snapshot can have shown only the first of several consumed bursts.
    let rows = queued?.length === 0 ? extra : queued;
    if (queued?.length && extra && game._garbageDrainAll && queued.at(-1)?.isLastInBurst
        && queued.at(-1).attackSeq === game._attackSeq && queued.length + extra.length <= VERSUS_MAX_PENDING_LINES) {
        rows = queued.concat(extra);
    }
    if (!sameDeal(board, view) || piece.type !== view.currentPiece.type) return false;

    const settle = view.lines === board.lines + 1;
    if (settle) {
        if (rows !== queued || pending.length || view.garbagePending !== 0 || !isCompleteBurst(game, state, queued)
            || view.dropInterval !== board.dropInterval || view.score <= board.score) return false;
        // A single turn can cross the host's line credit. Leave it unacknowledged.
        // Below, require exact credit and replay the taps on the corrected well
        // with no kick, obstruction or change to the live piece.
        if (view.lastInputSeq !== game.inputSequence) {
            const tap = game.inputHistory?.at(-1);
            const turnOnly = game.inputSequence === view.lastInputSeq + 1 && tap?.type === 'rotate'
                && ['left', 'right'].includes(tap.data?.direction) && board.lastMoveWasRotation
                && queued.length === 1;
            if (board._deferredHardDrop || board.inputQueue?.length || game._desyncCount
                || piece.y !== view.currentPiece.y || piece.rotation === view.currentPiece.rotation
                || game._peerConsumedBursts?.size !== 0
                || queued[0].color !== game.players.get(queued[0].attackerId)?.color
                || (!turnOnly && !announcedTurn(game, player, view, queued))) return false;
        }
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
    let trial = lock?.trial ?? replayGarbage(board, rows, { clears: settle ? 1 : 0 });
    if (!trial) return false;
    if (settle && (trial.score !== view.score || trial.lines !== view.lines
        || trial.level !== view.level || trial.linesUntilNextLevel !== view.linesUntilNextLevel)) return false;
    // For a verified gravity lock all outstanding inputs belong to the
    // previous piece. Leave them in history until the real ACK arrives.
    const gap = lock ? 0 : game.inputSequence - view.lastInputSeq;
    if (!sameWell(trial.boardGrid, view.grid)) {
        if (settle || pending.length || rows !== queued || rows?.length !== 1) return false;
        trial = survivingRow(game, state, player, view, rows);
        if (!trial || !sameWell(trial.boardGrid, view.grid)) return false;
    }
    if (counter) {
        if (!sameWell(trial.boardGrid, counter.after.grid)) return false;
        restoreBoardState(trial, counter.after, { adoptBoard: true });
    }
    if (!matchesPredictedPose(view, piece, trial, game.inputHistory, gap)) return false;

    applyRepair(game, player, trial, {
        rows, settle, lock, attack: state.attackSeq,
    });
    return true;
}

/**
 * @param {Record<string, any>} game
 * @param {Record<string, any>} player
 * @param {GameState} trial
 * @param {{rows:any[], settle?:boolean, lock?:{shift:number}|null, attack:number}} repair
 */
function applyRepair(game, player, trial, repair) {
    const {
        rows, settle, lock, attack,
    } = repair;
    const board = player.gameState;
    const notice = announcements.get(player);
    if (notice && (notice.sequence === attack || notice.liftSequence === attack
        || (notice.liftSequence === notice.sequence && notice.followedBySelf === attack))) {
        announcements.delete(player);
    }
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
        return;
    }
    // The same frame immediately adopts the host's queue, including newer attacks.
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
        steamId: game.localPlayerId, playerName: player.name, linesInserted: rows.length, isLocal: true,
    });
    game._recordNetEvent?.('late_garbage_applied', { lines: rows.length, placement: board.piecesPlaced });
}
