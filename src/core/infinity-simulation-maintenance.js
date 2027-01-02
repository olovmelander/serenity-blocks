// @ts-check

import {
    checkInfinityGameOver,
    expandGridIfNeeded,
    findHighestOccupiedRow,
} from './infinity-grid.js';
import { synchronizeInfinitySimulationCamera } from './infinity-spawn-policy.js';

export const INFINITY_EXPANSION_THRESHOLD_ROWS = 30;
export const INFINITY_EXPANSION_BATCH_ROWS = 10;

// A collision rebuild replaces the row masks. A restore may instead replace
// the grid while retaining its version. Require both identities, and never
// cache a partially written board or add derived fields to a replay.
/** @type {WeakMap<unknown[][], { masks: Uint16Array, top: number, version: number }>} */
const settledTops = new WeakMap();

/**
 * @param {import('./game.js').GameState & {boardVersion?: number}} state
 * @param {unknown[][]} board
 */
function simulationTop(state, board) {
    const masks = state.boardCache;
    if (board !== state.boardGrid || state.boardCacheDirty !== false || state.isProcessingPhysics
        || !(masks instanceof Uint16Array) || masks.length !== board.length) {
        settledTops.delete(board);
        return findHighestOccupiedRow(board);
    }
    const version = state.boardVersion ?? 0;
    const cached = settledTops.get(board);
    if (cached?.masks === masks && cached.version === version) return cached.top;

    const top = findHighestOccupiedRow(board);
    settledTops.set(board, { masks, top, version });
    return top;
}

/**
 * @typedef {Object} InfinitySimulationMaintenanceResult
 * @property {number} previousRowCount
 * @property {number} rowCount
 * @property {number} rowsAdded
 * @property {number} currentTopRow
 * @property {boolean} expanded
 * @property {boolean} gameOver
 * @property {boolean} gameOverTransitioned
 */

/**
 * Advance Infinity-only simulation maintenance at a canonical tick boundary.
 * This function owns no renderer, DOM, timer, or callback. `rowsAdded` is the
 * presentation handoff future mode wiring can use to compensate its camera.
 *
 * Expansion precedes the roof check, matching Infinity's established rule:
 * reaching row zero is survivable while more rows can still be added above it.
 *
 * @param {import('./game.js').GameState} gameState
 * @returns {InfinitySimulationMaintenanceResult}
 */
export function maintainInfinitySimulation(gameState) {
    if (!gameState?.isInfinityMode) {
        throw new TypeError('Infinity maintenance requires an Infinity GameState');
    }

    const board = gameState.board || gameState.boardGrid;
    if (!Array.isArray(board) || board.length === 0) {
        throw new TypeError('Infinity maintenance requires a non-empty board');
    }

    const previousRowCount = board.length;
    const configuredMaxRows = Number(gameState.maxRows);
    const maxRows = Number.isInteger(configuredMaxRows) && configuredMaxRows >= previousRowCount
        ? configuredMaxRows
        : previousRowCount;
    const wasGameOver = gameState.isGameOver === true;
    const highestOccupiedRow = simulationTop(gameState, board);

    if (
        !wasGameOver
        && previousRowCount < maxRows
        && highestOccupiedRow <= INFINITY_EXPANSION_THRESHOLD_ROWS
    ) {
        const requiredRows = Math.min(
            maxRows,
            previousRowCount + INFINITY_EXPANSION_BATCH_ROWS,
        );
        expandGridIfNeeded(gameState, requiredRows);
    }

    const rowCount = gameState.boardGrid.length;
    const rowsAdded = rowCount - previousRowCount;
    const adjustedHighestOccupiedRow = highestOccupiedRow >= previousRowCount
        ? rowCount
        : highestOccupiedRow + rowsAdded;
    synchronizeInfinitySimulationCamera(gameState, adjustedHighestOccupiedRow);
    // Expansion only prepends empty rows. The camera needs the empty sentinel,
    // while the HUD uses the bottom row for an empty board.
    const currentTopRow = Math.min(adjustedHighestOccupiedRow, rowCount - 1);
    gameState.currentTopRow = currentTopRow;

    if (rowsAdded > 0 && gameState.infinityStats) {
        gameState.infinityStats.rowsReached = Math.max(
            Number(gameState.infinityStats.rowsReached) || 0,
            rowCount,
        );
    }

    let gameOverTransitioned = false;
    if (!wasGameOver && checkInfinityGameOver(gameState)) {
        gameState.isGameOver = true;
        gameOverTransitioned = true;
    }

    return {
        previousRowCount,
        rowCount,
        rowsAdded,
        currentTopRow,
        expanded: rowsAdded > 0,
        gameOver: gameState.isGameOver === true,
        gameOverTransitioned,
    };
}
