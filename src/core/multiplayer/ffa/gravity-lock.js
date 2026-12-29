// @ts-check

import { rebuildBoardGridFromPieces } from '../../board.js';
import { COLS } from '../../constants.js';
import {
    GameState, canPlacePiece, getGhostLandingY, restoreBoardState,
} from '../../game.js';

/**
 * Gravity can beat the last horizontal taps and their hard drop. Only
 * consider an uninterrupted run in one direction on the previous piece.
 * None of these commands can move the current piece on the host.
 * @param {Record<string, any>} game
 * @param {number} ack
 * @param {number} placement
 */
function pendingShift(game, ack, placement) {
    const history = game.inputHistory;
    if (!Array.isArray(history)) return 0;
    const drop = history.at(-1);
    const count = game.inputSequence - ack - 1;
    if (!Number.isSafeInteger(ack) || ack < 0 || !Number.isSafeInteger(count)
        || count < 1 || count >= COLS || drop?.seq !== game.inputSequence
        || drop.type !== 'drop' || drop.data?.type !== 'hard' || drop.data.placement !== placement) return 0;
    const direction = history.at(-2)?.data?.direction;
    if (direction !== 1 && direction !== -1) return 0;
    for (let i = 1; i <= count; i++) {
        const tap = history.at(-1 - i);
        if (tap?.seq !== drop.seq - i || tap.type !== 'move'
            || tap.data?.direction !== direction || tap.data.placement !== placement) return 0;
    }
    return count * direction;
}

/**
 * Reconstruct both landings on the same detached stack. Never replace
 * older pieces or replay a clear. The caller still has to verify the whole
 * grid and the next piece against an authoritative frame.
 * @param {Record<string, any>} game
 * @param {Record<string, any>} board
 * @param {number} ack
 */
export function replayGravityLock(game, board, ack) {
    const shift = pendingShift(game, ack, board.piecesPlaced - 1);
    if (!shift || board.lockStyle !== 'gravity' || board.comboState?.depth !== 0
        || board.comboState.complexity !== 0 || board.comboState.twist) return null;
    const last = board.lockedPieces.at(-1);
    if (!last || last.isGarbage || !Number.isInteger(last.x) || !Number.isInteger(last.y)
        || !Number.isSafeInteger(last.pieceId) || last.pieceId !== board._pieceIdCounter
        || last.type !== board.comboState.sourcePiece) return null;

    const trial = new GameState();
    const prefix = board.lockedPieces.slice(0, -1);
    restoreBoardState(trial, { lockedPieces: prefix }, { adoptBoard: true });
    const earlier = { ...last, x: last.x - shift, y: 0 };
    if (!canPlacePiece(trial, earlier, earlier.x, 0)) return null;
    trial.currentPiece = earlier;
    earlier.y = getGhostLandingY(trial);
    if (earlier.y > last.y) return null;
    for (let step = 1; step <= Math.abs(shift); step++) {
        const x = earlier.x + step * Math.sign(shift);
        if (!canPlacePiece(trial, last, x, earlier.y)) return null;
    }
    trial.currentPiece = { ...last, y: earlier.y };
    if (getGhostLandingY(trial) !== last.y) return null;

    const lockedPieces = prefix.concat(earlier);
    const grid = rebuildBoardGridFromPieces(lockedPieces);
    if (grid.some((row) => row.every(Boolean))) return null;
    restoreBoardState(trial, { lockedPieces, grid }, { adoptBoard: true });
    return { trial, shift };
}
