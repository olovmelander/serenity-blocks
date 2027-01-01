// @ts-check

import { captureBlindSnapshot, restoreBlindSnapshot } from '../../blind.js';
import { cloneBoardGrid } from '../../board.js';
import { findConnectedComponents } from '../../cascade-helpers.js';
import { resolveCascade } from '../../cascade-resolver.js';
import { computeBoardDigest } from '../../demo/demo-state.js';
import { restoreBoardState } from '../../game.js';

// Each lock owns a new combo object. Keep just its immutable first wave while
// the displayed grid is flashing, collapsing or already showing the next wave.
const origins = new WeakMap();
const predictedDigests = new WeakMap();

/** @param {any} board @param {number} count @param {boolean} [prediction] */
export function rememberFirstWave(board, count, prediction = false) {
    if (!board?.isProcessingPhysics || board.currentPiece || !board.comboState) return;
    const { comboState } = board;
    if (prediction) {
        predictedDigests.set(comboState, computeBoardDigest(board.boardGrid));
        return;
    }
    origins.set(comboState, {
        grid: cloneBoardGrid(board.boardGrid),
        blind: captureBlindSnapshot(board),
        score: board.score,
        level: board.level,
        lines: board.lines,
        linesUntilNextLevel: board.linesUntilNextLevel,
        dropInterval: board.dropInterval,
        firstLines: count,
        b2bActive: board.b2bActive,
        twist: comboState.twist,
        footprint: comboState.lockFootprint.map(({ x, y }) => y * 10 + x),
        sourcePiece: comboState.sourcePiece,
        sequence: comboState.sequence,
    });
}

/**
 * Also check singles locally without sending extra data on the wire.
 * @param {Record<string, any>} board
 */
export function isPredictedFirstWave(board) {
    const digest = predictedDigests.get(board.comboState);
    return digest !== undefined && digest === computeBoardDigest(board.boardGrid);
}

/** @param {any} board @param {any} summary */
export function predictedWaveDigest(board, summary) {
    // Singles already await confirmation, so spend no wire bytes on them.
    if (summary?.depth > 1 || summary?.sendForPerfectClear) return predictedDigests.get(board?.comboState);
    return undefined;
}

/**
 * A queued hard drop can already have arrived between an empty lock and
 * its spawn microtask. Preserve immediate delivery only if adding the four
 * reported cells to this settled grid reproduces the predicted first wave.
 * The digest is an extra consistency check, never a substitute for validation.
 * @param {any} board @param {any} data @param {string|null} piece
 */
export function matchesQueuedWave(board, data, piece) {
    if (!board.isProcessingPhysics || !board._deferredHardDrop || board.comboState?.depth !== 0
        || board.comboState.lockFootprint?.length !== 0 || data.placement !== board.piecesPlaced + 1
        || !piece || piece !== board.nextPieces?.[0] || typeof data.waveDigest !== 'string') return false;
    const cells = data.cascadeSummary.lockFootprint;
    if (!Array.isArray(cells) || cells.length !== 4) return false;
    const grid = board.boardGrid.slice();
    for (const cell of cells) {
        if (!Number.isInteger(cell?.x) || !Number.isInteger(cell?.y)) return false;
        const { x, y } = cell;
        if (grid[y]?.[x] !== null) return false;
        if (grid[y] === board.boardGrid[y]) grid[y] = grid[y].slice();
        grid[y][x] = { type: piece };
    }
    return computeBoardDigest(grid) === data.waveDigest;
}

/**
 * A mismatch can delay a report until the host finishes, never authorize one.
 * Older peers omit the hint. Even then the first wave can contradict a claim.
 * @param {any} combo @param {{depth:number, complexity:number}} summary @param {unknown} digest
 */
export function conflictsWithFirstWave(combo, summary, digest) {
    const origin = origins.get(combo);
    if (!origin) return false;
    if (summary.depth < origin.firstLines || (summary.complexity === 1 && summary.depth !== origin.firstLines)
        || (summary.complexity > 1 && summary.depth === origin.firstLines)) return true;
    return digest !== undefined && digest !== computeBoardDigest(origin.grid);
}

/** @param {any} player @param {number} round */
export function captureInterruptedClear(player, round) {
    const board = player.gameState;
    if (!player.isAlive || !board.isProcessingPhysics || board.currentPiece) return undefined;
    const origin = origins.get(board.comboState);
    if (!origin) return undefined;
    const report = player._lastReportedClear;
    const actions = board.inputQueue;
    return {
        ...origin,
        reported: report?.round === round && report?.placement === board.piecesPlaced,
        hardDrop: board._deferredHardDrop === true,
        actions: actions ? [].concat(actions).slice(0, 4) : [],
    };
}

/** @param {InterruptedClear} turn @param {any} state */
export function resolveInterruptedClear(turn, state) {
    const pieces = findConnectedComponents(turn.grid);
    restoreBlindSnapshot({ lockedPieces: pieces }, turn.blind);
    const lockFootprint = turn.footprint.map((index) => ({ x: index % 10, y: Math.floor(index / 10) }));
    const manualColumns = [...new Set(lockFootprint.map((c) => c.x))].sort((a, b) => a - b);
    // onLineClear runs after the first wave scores but before it erases
    // rows. Keep its level, and back out its lines and points exactly once.
    return resolveCascade(pieces, {
        boardHeight: turn.grid.length,
        level: turn.level,
        lines: turn.lines - turn.firstLines,
        linesUntilNextLevel: turn.linesUntilNextLevel + turn.firstLines,
        dropInterval: turn.dropInterval,
        disableLevelProgression: state.disableLevelProgression,
        b2bActive: turn.b2bActive,
        comboState: {
            lockFootprint,
            manualColumns,
            twist: turn.twist,
            sourcePiece: turn.sourcePiece,
            sequence: turn.sequence,
        },
    });
}

// When several clears overlap a handoff, the successor resolves them in
// one call. Rows from those attacks belong to the following lock, even on
// clients that are still animating the previous clear.
const spawnCuts = new WeakMap();

/** @param {any} game */
export function fenceInterruptedSpawns(game) {
    game.players?.forEach((/** @type {any} */ player) => {
        const clear = player._interruptedClear;
        if (!clear || clear.round !== game.roundGeneration || player._seatLife !== player._respawnSeq
            || clear.placement !== player.gameState?.piecesPlaced || player.gameState.currentPiece) return;
        spawnCuts.set(player.gameState, {
            round: clear.round,
            placement: clear.placement,
            life: player._respawnSeq,
            attackSeq: game._attackSeq || 0,
        });
    });
}

/** @param {any} game @param {any} player */
export function insertAtSpawn(game, player) {
    const { gameState, garbageQueue, steamId } = player;
    const cut = spawnCuts.get(gameState);
    const insert = game.isHost ? game.insertPendingGarbage : game._insertLocalGarbagePrediction;
    if (!cut) return insert.call(game, steamId);
    spawnCuts.delete(gameState);
    if (cut.round !== game.roundGeneration || cut.placement !== gameState.piecesPlaced
        || cut.life !== player._respawnSeq) return insert.call(game, steamId);
    const index = garbageQueue.entries.findIndex((/** @type {any} */ entry) => entry.attackSeq > cut.attackSeq);
    if (index < 0) return insert.call(game, steamId);
    const later = garbageQueue.entries.splice(index);
    try {
        return insert.call(game, steamId);
    } finally {
        garbageQueue.enqueue(later);
    }
}

/**
 * Called once, with every seat already promoted. Finish the lost authority's
 * remote physics before accepting input. A local prediction already ran it.
 * @param {any} game
 * @param {any} player
 * @param {string} previousHostId
 */
export function resumeInterruptedClear(game, player, previousHostId) {
    if (game.gamePhase !== 'playing' || !player.isAlive || player.awaitingSpawn || player.isDisconnected) return;
    const { gameState: board, steamId, _interruptedClear: pending } = player;
    if (!pending || pending.round !== game.roundGeneration || board.isGameOver
        || player._seatLife !== player._respawnSeq) return;
    const local = steamId === game.localPlayerId;
    if (!local && (board.currentPiece || board.piecesPlaced !== pending.placement)) return;
    player._interruptedClear = null;
    const { turn } = pending;
    const result = resolveInterruptedClear(turn, board);
    if (!result.waves.length) return;
    if (!local) {
        restoreBoardState(board, {
            grid: result.boardAfter,
            lockedPieces: result.lockedPiecesAfter,
            score: turn.score + result.scoreDelta - result.waves[0].points,
            level: result.levelAfter,
            lines: result.linesAfter,
            dropInterval: result.dropIntervalAfter,
            nextPieces: board.nextPieces,
            dropCounter: 0,
        }, {
            statsMode: 'adopt',
            adoptBoard: true,
            mirrorGrid: true,
            adoptSpeed: true,
            adoptDropCounter: true,
        });
        board.linesUntilNextLevel = result.linesUntilNextLevelAfter;
        board.b2bActive = result.b2bActiveAfter;
        board.garbageAttackSequence = turn.sequence + 1;
        board.inputQueue = turn.actions.slice();
        board._deferredHardDrop = turn.hardDrop;
    }
    player._lastReportedClear = { round: pending.round, placement: pending.placement };
    if (!turn.reported) {
        if (local && board.piecesPlaced !== pending.placement) {
            // Our prediction already spent these rows and stamps. Route with
            // the old host's cut, then leave the advanced local queue intact.
            const { garbageQueue, crowdStamps } = player;
            const { entries } = garbageQueue;
            try {
                garbageQueue.entries = pending.entries.map((entry) => ({ ...entry }));
                player.crowdStamps = pending.crowdStamps;
                game.attackRouter.routeAttack(steamId, result.garbageSummary, previousHostId);
            } finally {
                garbageQueue.entries = entries;
                player.crowdStamps = crowdStamps;
            }
        } else {
            game.attackRouter.routeAttack(steamId, result.garbageSummary, previousHostId);
        }
    }
    if (!local) game._spawnNextPieceForPlayer(steamId);
}
