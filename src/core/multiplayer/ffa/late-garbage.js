// @ts-check

import { hasBlindCells } from '../../blind.js';
import { createBoardGrid, markBoardDirty } from '../../board.js';
import { applyGarbage, canPlacePiece, restoreBoardState } from '../../game.js';
import { isHotPotatoConfig } from '../hot-potato.js';
import { VERSUS_GARBAGE_OPTIONS } from '../versus-rules.js';
import { emitMultiplayerEvent, MULTIPLAYER_EVENTS } from '../../../events/multiplayer-events.js';
import { JOIN_LIFECYCLE_STATES } from './join-lifecycle.js';
import { predatesRespawn } from './respawn.js';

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
 * A lock can cross an incoming burst on the wire. The peer has already
 * spawned when the queued rows reach it. On the next frame the host has
 * used those rows for that same spawn. Replay only this known burst on a
 * copy. Leave every ambiguous case to the normal exact resync.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} state
 * @param {Record<string, any>} view
 */
export function tryLateGarbage(game, state, view) {
    if (game.isHost || game.gamePhase !== 'playing' || state.gamePhase !== 'playing'
        || game.joinState !== JOIN_LIFECYCLE_STATES.LIVE
        || game.resyncInputFrozen || game._fixedTickEnabled || game._pendingRoundStart
        || state.roundGeneration !== game.roundGeneration || (state.migrationEpoch ?? 0) !== game.migrationEpoch
        || !Number.isSafeInteger(state.snapshotSeq) || state.snapshotSeq <= game.snapshotSeq
        || isHotPotatoConfig(game.matchConfig) || game.matchConfig?.garbageCancellation === 'full') return false;
    const player = game.players.get(game.localPlayerId);
    const board = player?.gameState;
    const piece = board?.currentPiece;
    if (!player?.isAlive || !view?.isAlive || !piece || !view.currentPiece
        || player.awaitingSpawn || view.awaitingSpawn || predatesRespawn(player, state)
        || board.isGameOver || board.isGrounded || board.isProcessingPhysics || view.interruptedClear
        || board.blind?.pieceTicks || view.blind?.pieceTicks || view.blind?.cells?.length
        || hasBlindCells(board)) return false;

    const rows = player.garbageQueue?.entries;
    if (!rows?.length || rows.length > board.boardGrid.length || view.garbageEntries?.length !== 0
        || !rows.at(-1).isLastInBurst || rows.some((e) => e.type !== 'line' || !e.attackId
            || !Number.isInteger(e.holeMask) || !e.color)) return false;
    if (view.lastInputSeq !== game.inputSequence || !Number.isSafeInteger(view.piecesPlaced)
        || view.piecesPlaced !== board.piecesPlaced || !Number.isInteger(view.pieceCursor)
        || view.pieceCursor !== board.randomGenerator?.getState?.()
        || view.nextPieces?.length !== board.nextPieces.length
        || board.nextPieces.some((type, i) => type !== view.nextPieces[i])
        || piece.type !== view.currentPiece.type || piece.rotation !== view.currentPiece.rotation
        || piece.x !== view.currentPiece.x || JSON.stringify(piece.shape) !== JSON.stringify(view.currentPiece.shape)
        || board.level !== view.level || board.score !== view.score
        || board.lines !== view.lines || board.linesUntilNextLevel !== view.linesUntilNextLevel) return false;

    const hostY = view.currentPiece.y;
    if (!Number.isInteger(hostY) || hostY < -piece.shape.length
        || !Number.isInteger(piece.y) || piece.y < hostY || piece.y >= board.boardGrid.length) return false;
    const trial = {
        boardGrid: createBoardGrid(),
        lockedPieces: board.lockedPieces.map((p) => ({ ...p, shape: p.shape.map((row) => row.slice()) })),
    };
    const result = applyGarbage(trial, rows, { ...VERSUS_GARBAGE_OPTIONS, creditSettleClears: false });
    if (!result?.success || result.topOut || result.overflowCells || result.settleClearedRows.length
        || !sameWell(trial.boardGrid, view.grid)) return false;
    // A lifted ledge can sit above the peer's predicted pose. Require an
    // unobstructed fall from the host and at least one free step remaining.
    for (let y = hostY; y <= piece.y + 1; y++) {
        if (!canPlacePiece(trial, piece, piece.x, y)) return false;
    }

    restoreBoardState(board, { grid: trial.boardGrid, lockedPieces: trial.lockedPieces }, {
        adoptBoard: true, mirrorGrid: true, keepCurrentPiece: true,
    });
    markBoardDirty(board);
    // The same frame immediately adopts the host's empty queue.
    emitMultiplayerEvent(MULTIPLAYER_EVENTS.GARBAGE_INSERTED, {
        steamId: game.localPlayerId, playerName: player.name, linesInserted: rows.length, isLocal: true,
    });
    game._recordNetEvent?.('late_garbage_applied', { lines: rows.length, placement: board.piecesPlaced });
    return true;
}
