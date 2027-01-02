/**
 * @fileoverview Main game loop and state management for Serenity Blocks
 * Handles game state, piece movement, rotation, dropping, and game flow
 */

import {
    COLS,
    ROWS,
    HIDDEN_ROWS,
    SHAPES,
    COLORS,
    LEVEL_SPEEDS,
    PIECE_KEYS,
    LOCK_DELAY_MS,
    LOCK_RESET_LIMIT,
} from './constants.js';
import {
    generateBoard, createBoardGrid, rebuildBoardGridFromPieces, markBoardDirty, invalidateGhostCache,
} from './board.js';
import { insertGarbageEntries } from './garbage.js';
import { calculateLineClearScore } from './scoring.js';
import {
    cancelFixedCascade, processPhysics, startFixedCascade, tryProcessNoClearSync,
} from './physics.js';
import { recordGravity, recordSpawnTime } from './demo/motion-track.js';
import { replaceActivePiece } from './active-piece.js';
import { piecePool } from '../utils/object-pool.js';
import { performanceMonitor } from '../utils/performance-monitor.js';
import { checkInfinityGameOver, createInfinityGrid, expandGridIfNeeded } from './infinity-grid.js';
import {
    INFINITY_SPAWN_POLICY_BOARD_ANCHOR_V1,
    infinitySpawnLiftRows,
    normalizeInfinitySpawnPolicy,
    resolveInfinitySpawnRow,
    synchronizeInfinitySimulationCamera,
    findHighestOccupiedInfinityRow,
} from './infinity-spawn-policy.js';
import { createBlindState, takePieceBlind } from './blind.js';
import { cascadeShadowEnabled, armCascadeShadow, settleCascadeShadow } from './cascade-shadow.js';
import { durationMsToTicks, elapsedMsToTicks } from './fixed-tick-clock.js';
import { createPlayerInputState, resetPlayerInputState } from './player-input-state.js';

function resolveActiveTetrominoColor(shapeKey) {
    const defaultColor = COLORS[shapeKey] || '#808080';

    if (typeof window === 'undefined') {
        return defaultColor;
    }

    const { settingsManager } = window;
    const { themeManager } = window;
    const settings = settingsManager?.get?.();
    const themeBasedEnabled = settings?.themeBasedTetrominos ?? true;

    if (!themeBasedEnabled || !themeManager?.activeTheme?.getTetrominoConfig) {
        return defaultColor;
    }

    const config = themeManager.activeTheme.getTetrominoConfig();
    if (!config) {
        return defaultColor;
    }

    return config.colors?.[shapeKey] || defaultColor;
}

function createComboState() {
    return {
        depth: 0,
        complexity: 0,
        sendForPerfectClear: false,
        holeMask: [],
        lockFootprint: [],
        manualColumns: [],
        sourceColor: null,
        sourcePiece: null,
        sequence: 0,
    };
}

// Pre-allocated buffers for piece lock hot path (avoids per-lock GC pressure)
const _columnFlags = new Uint8Array(COLS); // boolean flags for occupied columns

function ensureBoardCache(gameState) {
    if (!gameState) return null;

    if (gameState.boardCacheDirty || !(gameState.boardCache instanceof Uint16Array)) {
        const lockedPieces = gameState.lockedPieces || [];
        const { boardGrid } = gameState;

        if (boardGrid && lockedPieces.length > 0 && !hasLockedCells(boardGrid)) {
            rebuildBoardGridFromPieces(lockedPieces, boardGrid);
        }

        if (gameState.isInfinityMode && boardGrid && gameState.board !== boardGrid) {
            gameState.board = boardGrid;
        }

        // Collision only needs occupancy. Snapshot the ten columns in one
        // mask per row without retaining cells or aliasing the live grid.
        const grid = boardGrid || generateBoard(lockedPieces);
        const rows = new Uint16Array(grid.length);
        for (let y = 0; y < grid.length; y++) {
            const row = grid[y];
            if (!row) continue;
            let mask = 0;
            for (let x = 0; x < COLS; x++) {
                if (row[x]) mask |= 1 << x;
            }
            rows[y] = mask;
        }
        gameState.boardCache = rows;
        gameState.boardCacheDirty = false;
    }

    return gameState.boardCache;
}

// invalidateGhostCache + markBoardDirty live in board.js (imported above).

function hasLockedCells(grid) {
    if (!grid) return false;
    // The usual settled stack touches the floor. Check that end first so
    // a deep Infinity well does not scan the empty rows before collision setup.
    for (let y = grid.length - 1; y >= 0; y--) {
        const row = grid[y];
        if (!row) continue;
        for (let x = 0; x < row.length; x++) {
            if (row[x] !== null) {
                return true;
            }
        }
    }
    return false;
}

export function cloneShape(shape) {
    return shape.map((row) => row.slice());
}

export function rotateShapeMatrix(shape, dir = 'right') {
    if (dir === 'right') {
        return shape[0].map((_, i) => shape.map((row) => row[i]).reverse());
    }
    if (dir === 'left') {
        return shape[0].map((_, i) => shape.map((row) => row[i])).reverse();
    }
    return shape.map((row) => row.slice().reverse()).reverse();
}

export const ROTATION_STEP = {
    right: 1,
    left: -1,
    flip: 2,
};

export const ROTATION_NAMES = ['0', 'R', '2', 'L'];
export const LEGACY_WALL_KICKS = [[0, 0], [1, 0], [-1, 0], [2, 0], [-2, 0]];

export const JLSTZ_KICKS = {
    '0>R': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    'R>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    'R>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '2>R': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2>L': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    'L>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    'L>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '0>L': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

export const I_KICKS = {
    '0>R': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    'R>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    'R>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '2>R': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2>L': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    'L>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    'L>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '0>L': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

function getLockDelay(gameState) {
    const configured = Number(gameState?.lockDelay);
    return Number.isFinite(configured) ? Math.max(0, configured) : LOCK_DELAY_MS;
}

function getLockDelayTicks(gameState) {
    const derived = durationMsToTicks(getLockDelay(gameState), gameState?.simTickMs);
    // lockDelay is still the public configuration boundary during migration.
    // Refresh its integer mirror here so a later simTickMs change cannot leave
    // fixed timing on a stale constructor-time value.
    if (gameState) gameState.lockDelayTicks = derived;
    return derived;
}

/**
 * Consume exactly one canonical hit-stop tick without consulting wall time.
 * Direct millisecond producers remain valid during the migration: a changed
 * public value is re-quantized before the integer counter is consumed. The
 * final frozen tick still returns true; gameplay resumes on the next tick.
 *
 * Ships dark until the shared advanceTick policy owns input ordering.
 *
 * @param {GameState} gameState
 * @returns {boolean} true when this simulation tick must remain frozen
 */
export function consumeFixedHitStopTick(gameState) {
    if (!gameState) return false;

    const configuredTickMs = Number(gameState.simTickMs);
    const tickMs = Number.isFinite(configuredTickMs) && configuredTickMs > 0
        ? configuredTickMs
        : (1000 / 60);
    const numericRemainingMs = Number(gameState.hitStopRemaining);
    const remainingMs = Number.isFinite(numericRemainingMs) && numericRemainingMs > 0
        ? numericRemainingMs
        : 0;

    // A restored explicit counter wins on the fixed path while the legacy path
    // may continue reading the original millisecond value. Any direct producer
    // write or tick-duration change invalidates that synchronization and is
    // re-quantized at the public millisecond boundary.
    const counterIsSynchronized = Number.isInteger(gameState.hitStopTicks)
        && gameState.hitStopTicks >= 0
        && remainingMs === gameState._hitStopTickSourceMs
        && tickMs === gameState._hitStopTickDurationMs;
    if (!counterIsSynchronized) {
        if (remainingMs <= 0) {
            gameState.hitStopRemaining = 0;
            gameState.hitStopTicks = 0;
            gameState._hitStopTickSourceMs = 0;
            gameState._hitStopTickDurationMs = tickMs;
            return false;
        }
        gameState.hitStopTicks = durationMsToTicks(remainingMs, tickMs);
    }
    if (gameState.hitStopTicks <= 0) {
        gameState.hitStopRemaining = 0;
        gameState._hitStopTickSourceMs = 0;
        gameState._hitStopTickDurationMs = tickMs;
        return false;
    }
    gameState.hitStopTicks = Math.max(0, gameState.hitStopTicks - 1);
    gameState.hitStopRemaining = gameState.hitStopTicks * tickMs;
    gameState._hitStopTickSourceMs = gameState.hitStopRemaining;
    gameState._hitStopTickDurationMs = tickMs;
    return true;
}

function getLockResetLimit(gameState) {
    const configured = Number(gameState?.lockResetLimit);
    return Number.isFinite(configured) ? Math.max(0, configured) : LOCK_RESET_LIMIT;
}

function resetLockState(gameState) {
    if (!gameState) return;
    gameState._lastPoseInputMs = -1;
    gameState.lockTimer = 0;
    gameState.lockTimerTicks = 0;
    gameState.lockResetCount = 0;
    gameState.isGrounded = false;
    gameState.lockGroundedSince = null;
}

export function isCurrentPieceGrounded(gameState) {
    return Boolean(
        gameState?.currentPiece
        && !canPlacePiece(
            gameState,
            gameState.currentPiece,
            gameState.currentPiece.x,
            gameState.currentPiece.y + 1,
        ),
    );
}

function updateGroundedState(gameState, delta = 0, elapsedTicks = null) {
    if (!gameState?.currentPiece) {
        resetLockState(gameState);
        return false;
    }

    const grounded = isCurrentPieceGrounded(gameState);
    if (!grounded) {
        gameState.lockTimer = 0;
        gameState.lockTimerTicks = 0;
        gameState.isGrounded = false;
        gameState.lockGroundedSince = null;
        return false;
    }

    if (!gameState.isGrounded) {
        gameState.isGrounded = true;
        gameState.lockTimer = 0;
        gameState.lockTimerTicks = 0;
        gameState.lockGroundedSince = gameState.lastTime || 0;
    }

    if (Number.isInteger(elapsedTicks) && elapsedTicks >= 0) {
        gameState.lockTimerTicks += elapsedTicks;
        const configuredTickMs = Number(gameState.simTickMs);
        const tickMs = Number.isFinite(configuredTickMs) && configuredTickMs > 0
            ? configuredTickMs
            : (1000 / 60);
        // Compatibility mirror for render/debug/legacy snapshot consumers.
        // The integer counter is authoritative only when elapsedTicks is explicit.
        gameState.lockTimer = gameState.lockTimerTicks * tickMs;
    } else if (Number.isFinite(delta) && delta > 0) {
        gameState.lockTimer += delta;
        gameState.lockTimerTicks = elapsedMsToTicks(gameState.lockTimer, gameState.simTickMs);
    }

    return true;
}

function maybeResetLockDelay(gameState, wasGrounded) {
    if (!gameState?.currentPiece) return;
    gameState._lastPoseInputMs = gameState.simTimeMs;
    if (!wasGrounded) return;

    if (!isCurrentPieceGrounded(gameState)) {
        gameState.lockTimer = 0;
        gameState.lockTimerTicks = 0;
        gameState.isGrounded = false;
        gameState.lockGroundedSince = null;
        return;
    }

    if (gameState.lockResetCount < getLockResetLimit(gameState)) {
        gameState.lockTimer = 0;
        gameState.lockTimerTicks = 0;
        gameState.lockResetCount += 1;
        gameState.isGrounded = true;
        gameState.lockGroundedSince = gameState.lastTime || 0;
    }
}

function shouldLockGroundedPiece(gameState, useTickTimer = false) {
    return getLockDelay(gameState) <= 0
        || (useTickTimer
            ? gameState.lockTimerTicks >= getLockDelayTicks(gameState)
            : gameState.lockTimer >= getLockDelay(gameState))
        || gameState.lockResetCount >= getLockResetLimit(gameState);
}

function getGameplayTimeMs(gameState) {
    const simTime = Number(gameState?.simTimeMs);
    if (Number.isFinite(simTime)) return simTime;

    const lastTime = Number(gameState?.lastTime);
    if (Number.isFinite(lastTime)) return lastTime;

    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// A clear can finish just before or just after the display's simulation
// callback. Carry its deadline only through the deal and first gravity step.
// Each lock, reset and retired session has its own combo object.
const clearSpawns = new WeakMap();

function scheduleClearSpawn(state, lockedAt, observedAt, lastFrame, durationMs) {
    if (!Number.isFinite(lockedAt)) return;
    if (!durationMs && lockedAt === observedAt && !(state.pieceSpawnTime > lockedAt)) return;
    if (state.isReplay || state.isSeeking || state.gravityWaits || state.lockBonusPolicy === 'legacy-max') return;

    // Resume reanchors the frame clock without advancing play. Allow
    // sub-millisecond rounding, but never schedule into a paused interval.
    const played = state.simTimeMs - observedAt;
    if (state.lastTime - lastFrame > played + 1) return;

    // A hard drop can arrive between settlement and the very next
    // update. Keep consecutive deals in recording order.
    const time = Math.max(lockedAt + durationMs, state.pieceSpawnTime || 0);
    // The animation starts on the frame that observed the lock. Separate
    // its frame rounding from time already earned on the landing frame.
    clearSpawns.set(state.comboState, { time, readyAt: observedAt + durationMs });
}

function applyBufferedInputs(gameState) {
    if (!gameState?.inputQueue) return;

    const queuedInputs = Array.isArray(gameState.inputQueue)
        ? gameState.inputQueue.splice(0, 4)
        : [gameState.inputQueue];
    gameState.inputQueue = null;

    for (const action of queuedInputs) {
        if (
            gameState.isPaused
            || gameState.isGameOver
            || gameState.isProcessingPhysics
            || !gameState.currentPiece
        ) {
            return;
        }

        if (action.type === 'move') move(gameState, action.dir);
        else if (action.type === 'rotate') rotate(gameState, action.dir);
    }
}

function createActivePiece(gameState, shapeKey) {
    const shape = SHAPES[shapeKey];
    if (!shape) return null;

    const piece = piecePool.acquire();
    piece.shapeKey = shapeKey;
    piece.type = shapeKey;
    piece.shape = cloneShape(shape);
    piece.rotation = 0;
    piece.x = Math.floor(COLS / 2) - Math.floor(shape[0].length / 2);

    if (gameState.isInfinityMode) {
        if (gameState.infinitySpawnPolicy === INFINITY_SPAWN_POLICY_BOARD_ANCHOR_V1) {
            piece.y = resolveInfinitySpawnRow(gameState);
        } else {
            const cameraTopRow = gameState.cameraRow || 0;
            const spawnOffset = 2;
            piece.y = Math.max(0, Math.floor(cameraTopRow) - spawnOffset);
        }
    } else {
        piece.y = HIDDEN_ROWS - 2;
    }

    piece.color = resolveActiveTetrominoColor(shapeKey);
    return piece;
}

function isValidPositionCached(gameState, piece, checkX, checkY) {
    if (!piece) return false;

    const occupied = ensureBoardCache(gameState);

    for (let y = 0; y < piece.shape.length; y++) {
        for (let x = 0; x < piece.shape[y].length; x++) {
            if (piece.shape[y][x] > 0) {
                const boardX = Math.floor(checkX + x);
                const boardY = Math.floor(checkY + y);

                if (!(boardX >= 0 && boardX < COLS) || boardY >= occupied.length) {
                    return false;
                }

                if (boardY >= 0 && (occupied[boardY] & (1 << boardX))) {
                    return false;
                }
            }
        }
    }

    return true;
}

export function canPlacePiece(gameState, piece, checkX, checkY) {
    return isValidPositionCached(gameState, piece, checkX, checkY);
}

/**
 * Sanctioned bulk board/stat restore (remediation plan §5.1 slice 2).
 *
 * The MP snapshot-adoption paths bulk-assigned board/stat fields inline —
 * the exact "permanent bypass" the plan warns any mutation boundary against.
 * This function owns those WRITES; callers keep computing the policy (the
 * hold/peerOwns/reconcile rules stay in ffa-p2p-game-state.js, expressed as
 * the flags below instead of scattered field pokes).
 *
 * demo-state.js restoreGameStateSnapshot remains the OTHER sanctioned bulk
 * restore (full ~40-field demo seek); it collapses into this boundary when
 * §5.9's compact savestate redefines the snapshot schema.
 *
 * @param {Object} gameState
 * @param {Object} snapshot
 *   {grid?, lockedPieces?, currentPiece?, nextPieces?, dropInterval?,
 *    dropCounter?, score?, lines?, level?}
 * @param {Object} policy
 * @param {'adopt'|'monotonic'|'hold'} [policy.statsMode='hold']
 *   adopt = authoritative overwrite; monotonic = never let a lagged frame
 *   pull score/lines/level below the local prediction (max()); hold = leave.
 * @param {boolean} [policy.adoptBoard=false] write grid/pieces + invalidate cache
 * @param {boolean} [policy.mirrorGrid=false] also set gameState.grid (the MP
 *   wire mirror — ffa-only 4th representation)
 * @param {boolean} [policy.keepCurrentPiece=false] caller reconciles the piece
 *   itself (peer-owns-local-piece path)
 * @param {boolean} [policy.adoptSpeed=false] dropInterval + nextPieces
 * @param {boolean} [policy.adoptDropCounter=false] gravity phase (remote boards
 *   only — the local player's fall stays prediction-driven)
 */
export function restoreBoardState(gameState, snapshot = {}, policy = {}) {
    if (!gameState) return;
    // Board changed outside the lock path — invalidates in-flight §5.10 shadow samples.
    gameState.boardMutationEpoch = (gameState.boardMutationEpoch || 0) + 1;

    if (policy.statsMode === 'adopt') {
        gameState.score = snapshot.score;
        gameState.lines = snapshot.lines;
        gameState.level = snapshot.level;
    } else if (policy.statsMode === 'monotonic') {
        gameState.score = Math.max(gameState.score || 0, snapshot.score || 0);
        gameState.lines = Math.max(gameState.lines || 0, snapshot.lines || 0);
        gameState.level = Math.max(gameState.level || 0, snapshot.level || 0);
    }

    if (policy.adoptBoard) {
        if (snapshot.grid) {
            gameState.boardGrid = snapshot.grid;
            if (gameState.isInfinityMode) {
                gameState.board = snapshot.grid;
                synchronizeInfinitySimulationCamera(gameState);
            }
            if (policy.mirrorGrid) gameState.grid = snapshot.grid;
        }
        if ('lockedPieces' in snapshot) {
            gameState.lockedPieces = snapshot.lockedPieces || [];
        }
        if (!policy.keepCurrentPiece && 'currentPiece' in snapshot) {
            replaceActivePiece(gameState, snapshot.currentPiece ? { ...snapshot.currentPiece } : null);
        }
        gameState.boardCache = null;
        gameState.boardCacheDirty = true;
        invalidateGhostCache(gameState);
    }

    if (policy.adoptSpeed) {
        gameState.dropInterval = snapshot.dropInterval || 1000;
        gameState.nextPieces = snapshot.nextPieces ? [...snapshot.nextPieces] : [];
        if (policy.adoptDropCounter) {
            gameState.dropCounter = snapshot.dropCounter || 0;
        }
    }
}

/**
 * THE garbage-application boundary (remediation plan §5.1 slice 1).
 *
 * insertGarbageEntries mutates lockedPieces by ALIAS (shifts every piece up,
 * pushes garbage rows, settles floaters) and never repairs the derived
 * representations — before this boundary, its five callers hand-rolled the
 * grid/cache repair three different ways (one deferred the rebuild to the
 * renderer's per-frame self-heal, a latent collision-vs-render hazard).
 *
 * Placement is computed from lockedPieces — the source of truth — never from
 * a possibly-stale boardGrid; afterwards boardGrid is rebuilt and the cache
 * invalidated in ONE place. Callers must not touch the arrays.
 *
 * Rows the garbage settle completes are cleared here, on every caller
 * (settleClearedRows reports them). With creditSettleClears they count as the
 * player's own clear, as versus play rules: lines, score and level move here and
 * settleSummary is the attack the clear sends, for the caller to route. Without
 * it they award nothing (Odyssey).
 *
 * @param {Object} gameState
 * @param {Array<Object>} entries - Garbage entries (see garbage.js)
 * @param {{debug?: boolean, settleFloatingBlocks?: boolean,
 *   overflowPolicy?: 'refuse'|'spill', creditSettleClears?: boolean,
 *   joinAttackRows?: boolean}} [options]
 * @returns {{success: boolean, topOut: boolean, garbagePieces: Array,
 *   settledSteps: number, linesAfterInsertion: number[], settleClearedRows: number[],
 *   settleSummary: Object|null, rowsAdded: number, overflowCells: number} | null}
 */
export function applyGarbage(gameState, entries, options = {}) {
    if (!gameState || !Array.isArray(gameState.lockedPieces)) return null;
    // Board changed outside the lock path — invalidates in-flight §5.10 shadow samples.
    gameState.boardMutationEpoch = (gameState.boardMutationEpoch || 0) + 1;

    const previousRowCount = gameState.boardGrid?.length || (ROWS + HIDDEN_ROWS);
    const incomingLines = entries.filter((entry) => entry.type === 'line').length;
    if (gameState.isInfinityMode && gameState.boardGrid && incomingLines > 0) {
        // Reserve room before the burst can touch the current roof. Large bursts
        // may need more than the usual single expansion batch.
        rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
        gameState.board = gameState.boardGrid;
        const highestRow = findHighestOccupiedInfinityRow(gameState.boardGrid);
        const rowsNeeded = Math.max(0, incomingLines - highestRow + 1);
        const maxRows = Number.isInteger(gameState.maxRows)
            ? Math.max(previousRowCount, gameState.maxRows)
            : previousRowCount;
        const requiredRows = Math.min(
            maxRows,
            previousRowCount + Math.ceil(rowsNeeded / 10) * 10,
        );
        while (gameState.boardGrid.length < requiredRows) {
            if (!expandGridIfNeeded(gameState, requiredRows)) break;
        }
    }
    const rowsAdded = (gameState.boardGrid?.length || previousRowCount) - previousRowCount;
    if (rowsAdded > 0 && gameState.infinityStats) {
        gameState.infinityStats.rowsReached = Math.max(
            gameState.infinityStats.rowsReached || 0,
            gameState.boardGrid.length,
        );
    }

    const result = insertGarbageEntries(gameState.lockedPieces, entries, {
        boardGrid: gameState.boardGrid,
        isInfinityMode: gameState.isInfinityMode,
        debug: options.debug,
        settleFloatingBlocks: options.settleFloatingBlocks,
        overflowPolicy: options.overflowPolicy,
        joinAttackRows: options.joinAttackRows,
    });

    const settleSummary = options.creditSettleClears && result.success
        ? creditSettleClears(gameState, result.settleWaves)
        : null;

    if (gameState.boardGrid) {
        rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
    }
    markBoardDirty(gameState);
    synchronizeInfinitySimulationCamera(gameState);

    return { ...result, settleSummary, rowsAdded };
}

/**
 * Count the rows a garbage settle cleared as the player's own clear, wave by wave the way
 * a lock's cascade counts them: lines, level and score, plus the perfect-clear bonus when
 * nothing is left. Returns the cascade summary of the attack the clear sends, or null.
 * @param {Object} gameState
 * @param {Array<{rows: number[], holeMasks: boolean[][]}>} waves
 */
function creditSettleClears(gameState, waves) {
    if (!Array.isArray(waves) || waves.length === 0) return null;
    let depth = 0;
    const holeMask = [];
    waves.forEach((wave, index) => {
        const count = wave.rows.length;
        depth += count;
        holeMask.push(...wave.holeMasks.map((mask) => mask.slice()));
        if (gameState.lineClearCounts) {
            gameState.lineClearCounts[count] = (gameState.lineClearCounts[count] || 0) + 1;
        }
        gameState.lines = (gameState.lines || 0) + count;
        gameState.linesUntilNextLevel = (gameState.linesUntilNextLevel ?? 15) - count;
        if (gameState.linesUntilNextLevel <= 0) {
            gameState.linesUntilNextLevel += 15;
            if (!gameState.disableLevelProgression) {
                gameState.level += 1;
                gameState.dropInterval = LEVEL_SPEEDS[Math.min(gameState.level - 1, LEVEL_SPEEDS.length - 1)];
                if (gameState.speedMultiplier) gameState.dropInterval /= gameState.speedMultiplier;
            }
        }
        gameState.score += calculateLineClearScore(count, gameState.level, index + 1, false);
    });
    const perfectClear = !gameState.isInfinityMode && gameState.lockedPieces.length === 0;
    if (perfectClear) {
        gameState.score += calculateLineClearScore(depth, gameState.level, waves.length, true)
            - calculateLineClearScore(depth, gameState.level, waves.length, false);
    }
    return {
        totalLines: depth,
        depth,
        comboStages: waves.length,
        complexity: waves.length,
        holeMask,
        manualColumns: [],
        sendForPerfectClear: perfectClear,
        source: 'garbage-settle',
    };
}

// Bound both searches even if a damaged state bypasses the replay loader.
// A nonempty piece must collide by the time its origin reaches the floor.
function findLandingY(gameState, piece) {
    const occupied = ensureBoardCache(gameState);
    const height = occupied.length;
    const { y } = piece;
    if (!Number.isSafeInteger(y) || y < -height || y >= height) return null;

    // Align each occupied shape row once. Its first obstruction bounds how
    // far the entire piece can fall, so later rows only need to scan that far.
    const { shape } = piece;
    let landing = height;
    for (let dy = shape.length - 1; dy >= 0; dy--) {
        const row = shape[dy];
        let mask = 0;
        for (let dx = 0; dx < row.length; dx++) {
            if (row[dx] > 0) {
                const x = Math.floor(piece.x + dx);
                if (!(x >= 0 && x < COLS)) return y;
                mask |= 1 << x;
            }
        }
        if (!mask) continue;

        const limit = Math.min(height, landing + dy + 1);
        let obstacle = Math.max(0, y + dy + 1);
        while (obstacle < limit && !(occupied[obstacle] & mask)) obstacle++;
        landing = Math.min(landing, obstacle - dy - 1);
        if (landing <= y) return y;
    }
    return landing < height ? landing : null;
}

export function getGhostLandingY(gameState) {
    if (!gameState || !gameState.currentPiece) return 0;

    if (!gameState.ghostCache) {
        gameState.ghostCache = { piece: null, y: 0 };
        gameState.ghostCacheDirty = true;
    }

    if (gameState.ghostCacheDirty === false && gameState.ghostCache.piece === gameState.currentPiece) {
        return gameState.ghostCache.y;
    }

    const piece = gameState.currentPiece;
    const ghostY = findLandingY(gameState, piece) ?? 0;

    gameState.ghostCache.y = ghostY;
    gameState.ghostCache.piece = piece;
    gameState.ghostCacheDirty = false;

    return ghostY;
}

/**
 * Game state object that holds all game data
 */
export class GameState {
    constructor(options = {}) {
        // Infinity mode configuration
        this.isInfinityMode = options.isInfinityMode || false;
        this.maxRows = options.maxRows || 1000;
        this.disableLevelProgression = options.disableLevelProgression || false;
        this.disableGarbage = options.disableGarbage || false;
        this.initialInfinityRows = options.initialInfinityRows || ROWS + HIDDEN_ROWS;
        this.infinityVisibleRows = Number.isSafeInteger(options.infinityVisibleRows)
            && options.infinityVisibleRows > 0
            ? options.infinityVisibleRows
            : ROWS;
        this.infinitySpawnOffsetRows = Number.isSafeInteger(options.infinitySpawnOffsetRows)
            && options.infinitySpawnOffsetRows >= 0
            ? options.infinitySpawnOffsetRows
            : 2;
        this.infinitySpawnPolicy = normalizeInfinitySpawnPolicy(options.infinitySpawnPolicy);

        // Infinity mode tracking
        this.currentTopRow = 0; // Highest row with blocks
        this.cameraRow = 0; // Current camera viewport offset

        // Pieces
        this.lockedPieces = [];
        this.currentPiece = null;
        this.nextPieces = [];
        this.randomGenerator = Math.random;
        this.rngDescriptor = null;
        // Per-instance piece-id counter (was a module global shared across every
        // GameState, which interleaved IDs across multiplayer boards and never
        // reset — a determinism/isolation hazard for the physics connectivity key).
        this._pieceIdCounter = 0;

        // Score and level
        this.score = 0;
        this.lines = 0;
        this.level = 1;
        this.linesUntilNextLevel = 15; // 15 lines per level

        // Detailed Stats
        this.pieceCounts = {
            I: 0, J: 0, L: 0, O: 0, S: 0, T: 0, Z: 0,
        };
        this.lineClearCounts = {
            1: 0, 2: 0, 3: 0, 4: 0,
        };

        // Timing
        this.dropInterval = LEVEL_SPEEDS[0];
        this.dropCounter = 0;
        this.lastTime = 0;
        this.simTickMs = 1000 / 60;
        this.simTimeMs = 0;
        this.simFrame = 0;
        this._fixedInputSpawnFrame = null;
        this._lastPoseInputMs = -1;
        this.startTime = Date.now();
        this.piecesPlaced = 0;
        this.lockBonusPolicy = options.lockBonusPolicy === 'legacy-max' ? 'legacy-max' : 'elapsed';
        this.lockDelay = options.lockDelay ?? LOCK_DELAY_MS;
        this.lockDelayTicks = durationMsToTicks(this.lockDelay, this.simTickMs);
        this.lockResetLimit = options.lockResetLimit ?? LOCK_RESET_LIMIT;
        // Versus feel (versus-rules.js, applyVersusFeel). 'random' deals every piece on its
        // own (no bag of seven); 'gravity' locks a resting piece at the next gravity step it
        // cannot take (a soft drop takes that step at once), with no lock delay to slide in.
        /** @type {'bag' | 'random'} */
        this.pieceRandomizer = options.pieceRandomizer === 'random' ? 'random' : 'bag';
        /** @type {'delay' | 'gravity'} */
        this.lockStyle = options.lockStyle === 'gravity' ? 'gravity' : 'delay';
        // Puzzle rules (Stillfall), off for every other mode. A finite supply deals
        // only the queued pieces, never a fresh bag; waiting gravity never pulls the
        // piece down or locks it, so only a hard drop places it.
        this.finiteSupply = options.finiteSupply === true;
        this.gravityWaits = options.gravityWaits === true;
        // Stillfall's board marks: a seam where two bodies touch, the relics (to bring to the
        // floor) and seals (to clear away), and the cells a hint lights up.
        this.showBodySeams = false;
        /** @type {number[]} */
        this.relicPieceIds = [];
        /** @type {number[]} */
        this.sealPieceIds = [];
        /** @type {Array<[number, number]> | null} */
        this.hintCells = null;
        // What the board's cascade banner counts: combos, or a puzzle's waves. The scene
        // reads it from whichever GameState it draws, so a rebuilt scene keeps the word.
        /** @type {'combo' | 'wave'} */
        this.moveSummaryVocabulary = 'combo';
        this.lockTimer = 0;
        this.lockTimerTicks = 0;
        this.lockResetCount = 0;
        this.isGrounded = false;
        this.lockGroundedSince = null;

        // Flags
        this.isGameOver = false;
        this.isPaused = false;
        this.hitStopEnabled = options.hitStopEnabled !== false;
        this.hitStopRemaining = 0; // Tracks remaining hit-stop (impact freeze) milliseconds
        this.hitStopTicks = 0;
        this._hitStopTickSourceMs = 0;
        this._hitStopTickDurationMs = this.simTickMs;
        this.isProcessingPhysics = false;
        this.useFixedCascade = false;
        this.isStopped = false;
        this.isAlive = true; // For multiplayer: tracks if player is still in the round
        this.isReplay = false;
        this.isSeeking = false;
        this.suppressExternalInput = false;
        this.lastMoveWasRotation = false;
        this.b2bActive = false;

        // Victory Lap System (Odyssey Mode)
        this.goalComplete = false; // True when primary goal is met
        this.victoryLapActive = false; // True when in victory lap phase
        this.victoryLapStartTime = null; // Timestamp when victory lap began

        // Input
        this.inputQueue = null;
        this.playerInput = createPlayerInputState(options.inputHandling);

        // Animation
        this.animationId = null;

        // Board reference (for visual feedback during line clears)
        this.board = null;
        this.boardCache = null;
        this.boardCacheDirty = true;
        this.ghostCache = { piece: null, y: 0 };
        this.ghostCacheDirty = true;

        // Initialize board grid based on mode
        if (this.isInfinityMode) {
            const infinityGrid = createInfinityGrid(COLS, this.initialInfinityRows);
            this.boardGrid = infinityGrid;
            this.board = infinityGrid;
            synchronizeInfinitySimulationCamera(this);
            console.log('[GameState] Initialized infinity grid:', this.boardGrid.length, 'rows');
        } else {
            this.boardGrid = createBoardGrid();
        }

        // Infinity mode statistics
        if (this.isInfinityMode) {
            this.infinityStats = {
                maxComboDepth: 0,
                maxComboComplexity: 0,
                maxCombo: 0,
                maxCascadeScore: 0, // Best score from a single cascade sequence
                totalCascades: 0,
                rowsReached: 0,
                blocksPlaced: 0,
                sessionStartTime: Date.now(),
            };
        }

        // Garbage holes: track the last placed piece's columns for deterministic holes
        this.lastPlacedPieceX = [];

        // Combo tracking state for deterministic garbage payloads
        this.comboState = createComboState();

        // Blind attacks (blind.js): the board's blind clock and the blind the piece in play
        // takes when it locks. Hidden cells keep their time on their locked piece.
        this.blind = createBlindState();

        // Deterministic sequence counter for outbound garbage attacks
        this.garbageAttackSequence = 0;

        // Handicap system
        this.handicap = 2; // 0=Beginner, 1=Apprentice, 2=Intermediate, 3=Master, 4=Grandmaster
        this.handicaps = {}; // Stamps per opponent: { opponentId: stampCount }
    }

    /**
     * End the current lock without clearing a results board. Both async
     * resolvers and the final spawn check the identity of this combo.
     */
    retireLock() {
        cancelFixedCascade(this);
        this.comboState = createComboState();
        this.latestPhysicsPromise = null;
        this.isProcessingPhysics = false;
        this._deferredHardDrop = false;
        // A restart mid-physics invalidates in-flight §5.10 shadow samples.
        this.boardMutationEpoch = (this.boardMutationEpoch || 0) + 1;
    }

    /** Reset the game state to initial values. */
    reset() {
        this.retireLock();
        this.lockedPieces = [];
        replaceActivePiece(this);
        this.nextPieces = [];
        this.randomGenerator = Math.random;
        this.rngDescriptor = null;
        this._pieceIdCounter = 0;
        this.score = 0;
        this.lines = 0;
        this.level = 1;
        this.linesUntilNextLevel = 15; // 15 lines per level
        this.dropInterval = LEVEL_SPEEDS[0];
        this.dropCounter = 0;
        this.lastTime = 0;
        this.simTimeMs = 0;
        this.simFrame = 0;
        this._fixedInputSpawnFrame = null;
        this.piecesPlaced = 0;
        this.pieceCounts = {
            I: 0, J: 0, L: 0, O: 0, S: 0, T: 0, Z: 0,
        };
        this.lineClearCounts = {
            1: 0, 2: 0, 3: 0, 4: 0,
        };
        this.lockDelayTicks = durationMsToTicks(this.lockDelay, this.simTickMs);
        resetLockState(this);
        this.isGameOver = false;
        this.isStopped = false;
        this.hitStopRemaining = 0;
        this.hitStopTicks = 0;
        this._hitStopTickSourceMs = 0;
        this._hitStopTickDurationMs = this.simTickMs;
        resetPlayerInputState(this.playerInput);
        this.isAlive = true;
        this.isReplay = false;
        this.isSeeking = false;
        this.suppressExternalInput = false;
        this.lastMoveWasRotation = false;
        this.b2bActive = false;
        this.inputQueue = null;
        this.startTime = Date.now();
        this.boardCache = null;
        this.boardCacheDirty = true;
        this.ghostCache = { piece: null, y: 0 };
        this.ghostCacheDirty = true;
        if (this.isInfinityMode) {
            const infinityGrid = createInfinityGrid(COLS, this.initialInfinityRows);
            this.boardGrid = infinityGrid;
            this.board = infinityGrid;
            synchronizeInfinitySimulationCamera(this);
        } else {
            this.board = null;
            this.boardGrid = createBoardGrid();
        }
        this.lastPlacedPieceX = [];
        this.blind = createBlindState();
        this.garbageAttackSequence = 0;
        this.handicap = 2;
        this.handicaps = {};
    }

    /**
     * Getter for totalLinesCleared - aliases this.lines for multiplayer compatibility
     * Multiplayer code expects totalLinesCleared but GameState uses lines
     */
    get totalLinesCleared() {
        return this.lines;
    }
}

/**
 * Fills the next pieces bag using 7-bag randomizer
 * @param {Array<string>} nextPieces - Next pieces array to fill
 */
/** A whole number in [0, n) from a seeded generator (nextInt or a [0,1) function), clamped. */
function randomIndex(rng, n) {
    const j = typeof rng?.nextInt === 'function'
        ? rng.nextInt(n)
        : Math.floor((typeof rng === 'function' ? rng() : Math.random()) * n);
    return Math.max(0, Math.min(n - 1, j));
}

function shuffleBag(rng) {
    const bag = [...PIECE_KEYS];
    for (let i = bag.length - 1; i > 0; i--) {
        const swapIndex = randomIndex(rng, i + 1);
        const temp = bag[i];
        bag[i] = bag[swapIndex];
        bag[swapIndex] = temp;
    }
    return bag;
}

/**
 * Top the preview queue up to ten pieces.
 * @param {string[]} nextPieces
 * @param {Function|Object} [rng]
 * @param {'bag'|'random'} [randomizer] 'bag' deals shuffled bags of all seven; 'random'
 *   draws each piece on its own (versus feel)
 */
export function fillBag(nextPieces, rng = Math.random, randomizer = 'bag') {
    if (randomizer === 'random') {
        while (nextPieces.length < 10) nextPieces.push(PIECE_KEYS[randomIndex(rng, PIECE_KEYS.length)]);
        return;
    }
    while (nextPieces.length < 10) {
        const bag = shuffleBag(rng);
        nextPieces.push(...bag);
    }
}

/**
 * Spawns a new piece from the next pieces queue
 * @param {GameState} gameState - Current game state
 * @param {Function} drawNextPiecesCallback - Callback to redraw next pieces display
 * @param {Function} gameOverCallback - Callback to trigger game over
 */
export function spawnPiece(gameState, drawNextPiecesCallback, gameOverCallback) {
    if (!gameState || gameState.isGameOver || gameState.isStopped) return null;

    // A legacy lock can settle between renders. Once the well has reached
    // its cap, check the settled roof before consuming a piece or buffered input.
    if (gameState.isInfinityMode && gameState.piecesPlaced > 0
        && gameState.boardGrid.length >= gameState.maxRows && checkInfinityGameOver(gameState)) {
        gameState.isGameOver = true;
        gameOverCallback?.();
        return null;
    }

    const shapeKey = gameState.nextPieces.shift();
    const piece = createActivePiece(gameState, shapeKey);

    if (!shapeKey || !piece) {
        return null;
    }

    if (gameState.pieceCounts) {
        gameState.pieceCounts[shapeKey] = (gameState.pieceCounts[shapeKey] || 0) + 1;
    }

    replaceActivePiece(gameState, piece);
    resetLockState(gameState);

    // Track when the piece spawned for the time-based lock bonus.
    gameState.pieceSpawnTime = spawnTime(gameState, piece);
    recordSpawnTime(gameState);

    // Reset drop counter for new piece (CRITICAL for gravity!)
    gameState.dropCounter = 0;

    const rng = typeof gameState.randomGenerator === 'function' ? gameState.randomGenerator : Math.random;
    if (!gameState.finiteSupply) fillBag(gameState.nextPieces, rng, gameState.pieceRandomizer);
    if (drawNextPiecesCallback) drawNextPiecesCallback();
    gameState.piecesPlaced++;

    // Check if piece can spawn (game over condition). At Infinity's roof a blocked piece
    // first rises by its empty top rows (infinitySpawnLiftRows), staying below the roof.
    const lift = gameState.isInfinityMode ? infinitySpawnLiftRows(piece.shape) : 0;
    if (lift > 0 && !canPlacePiece(gameState, piece, piece.x, piece.y)
        && canPlacePiece(gameState, piece, piece.x, piece.y - lift)) {
        piece.y -= lift;
        invalidateGhostCache(gameState);
    }
    if (!canPlacePiece(
        gameState,
        gameState.currentPiece,
        gameState.currentPiece.x,
        gameState.currentPiece.y,
    )) {
        gameState.isGameOver = true;
        if (gameOverCallback) gameOverCallback();
        return null;
    }

    applyBufferedInputs(gameState);

    return piece;
}

/**
 * Moves the current piece horizontally
 * @param {GameState} gameState - Current game state
 * @param {number} dir - Direction to move (-1 for left, 1 for right)
 * @param {Function} playSoundCallback - Callback to play move sound
 * @param {Function} addTrailCallback - Callback to add piece trail
 * @returns {boolean} True if move was successful
 */
export function move(gameState, dir, playSoundCallback, addTrailCallback) {
    if (
        !gameState?.currentPiece
        || gameState.isProcessingPhysics
        || gameState.isPaused
        || gameState.isGameOver
    ) return false;

    const wasGrounded = isCurrentPieceGrounded(gameState);

    if (canPlacePiece(
        gameState,
        gameState.currentPiece,
        gameState.currentPiece.x + dir,
        gameState.currentPiece.y,
    )) {
        // Add trail before moving
        if (addTrailCallback) addTrailCallback(gameState.currentPiece);

        gameState.currentPiece.x += dir;
        gameState.lastMoveWasRotation = false;
        if (playSoundCallback) playSoundCallback();
        invalidateGhostCache(gameState);
        maybeResetLockDelay(gameState, wasGrounded);
        return true;
    }
    return false;
}

/**
 * Rotates the current piece
 * @param {GameState} gameState - Current game state
 * @param {string} dir - Rotation direction ('right', 'left', or 'flip')
 * @param {Function} [playSoundCallback] - Callback to play rotate sound
 * @param {Function} [addTrailCallback] - Callback to add piece trail
 * @returns {boolean} True if rotation was successful
 */
export function rotate(gameState, dir = 'right', playSoundCallback = null, addTrailCallback = null) {
    if (
        !gameState?.currentPiece
        || gameState.isProcessingPhysics
        || gameState.isPaused
        || gameState.isGameOver
    ) return false;

    // Add trail before rotating
    if (addTrailCallback) addTrailCallback(gameState.currentPiece);

    const piece = gameState.currentPiece;
    const wasGrounded = isCurrentPieceGrounded(gameState);
    if (piece.shapeKey === 'O' && dir !== 'flip') {
        if (playSoundCallback) playSoundCallback();
        maybeResetLockDelay(gameState, wasGrounded);
        return true;
    }

    const step = ROTATION_STEP[dir] ?? ROTATION_STEP.right;
    const fromRotation = piece.rotation ?? 0;
    const toRotation = (fromRotation + step + 4) % 4;
    const originalShape = piece.shape;
    const originalX = piece.x;
    const originalY = piece.y;

    const tryBoardOffsetKicks = (kicksToTry) => {
        for (const [dx, dy] of kicksToTry) {
            if (canPlacePiece(gameState, piece, originalX + dx, originalY + dy)) {
                piece.x = originalX + dx;
                piece.y = originalY + dy;
                if (playSoundCallback) playSoundCallback();
                invalidateGhostCache(gameState);
                maybeResetLockDelay(gameState, wasGrounded);
                gameState.lastMoveWasRotation = true;
                return true;
            }
        }

        return false;
    };

    const rotatedShape = rotateShapeMatrix(originalShape, dir);
    if (dir === 'flip') {
        // A half turn has no offset list of its own: when it does not fit in place, the piece
        // tries one and two cells to either side, so the "flip" binding works next to a wall.
        const originalRotation = piece.rotation;
        piece.shape = rotatedShape;
        piece.rotation = toRotation;
        if (tryBoardOffsetKicks(LEGACY_WALL_KICKS)) {
            return true;
        }
        piece.shape = originalShape;
        piece.rotation = originalRotation;
        piece.x = originalX;
        piece.y = originalY;
        return false;
    }

    const key = `${ROTATION_NAMES[fromRotation]}>${ROTATION_NAMES[toRotation]}`;
    const kicks = piece.shapeKey === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];

    piece.shape = rotatedShape;
    piece.rotation = toRotation;

    for (const [dx, dy] of kicks || [[0, 0]]) {
        if (canPlacePiece(
            gameState,
            piece,
            originalX + dx,
            originalY - dy,
        )) {
            piece.x = originalX + dx;
            piece.y = originalY - dy;
            if (playSoundCallback) playSoundCallback();
            invalidateGhostCache(gameState);
            maybeResetLockDelay(gameState, wasGrounded);
            gameState.lastMoveWasRotation = true;
            return true;
        }
    }

    // Last, the plain sideways nudges: an upright piece flush against a wall still turns by
    // stepping one or two cells away from it, when none of the turn's own offsets fitted.
    if (tryBoardOffsetKicks(LEGACY_WALL_KICKS)) {
        return true;
    }

    // Rotation failed, revert
    piece.shape = originalShape;
    piece.rotation = fromRotation;
    piece.x = originalX;
    piece.y = originalY;
    return false;
}

/**
 * Soft drop - moves piece down one row
 * @param {GameState} gameState - Current game state
 * @param {Function} playDropCallback - Callback to play drop sound
 * @param {Object} physicsCallbacks - Callbacks for physics processing
 * @param {Object} options - Drop behavior options
 * @param {boolean} [options.preserveDropCounter=false] Keep accumulator remainder for auto-drop
 * @param {boolean} [options.fixedTick=false] Lock through the canonical-tick continuation path
 * @param {boolean} [options.inputPhase=false] Lock was initiated by canonical input
 * @returns {boolean} True if piece moved down, false if it locked
 */
export function softDrop(gameState, playDropCallback, physicsCallbacks, options = {}) {
    if (
        !gameState?.currentPiece
        || gameState.isProcessingPhysics
        || gameState.isPaused
        || gameState.isGameOver
    ) return false;
    const {
        preserveDropCounter = false, fixedTick = false, inputPhase = false,
    } = options;

    if (canPlacePiece(
        gameState,
        gameState.currentPiece,
        gameState.currentPiece.x,
        gameState.currentPiece.y + 1,
    )) {
        gameState.currentPiece.y++;
        gameState.lastMoveWasRotation = false;
        // No points for soft drop - only line clears and the time-based lock bonus
        if (!preserveDropCounter) {
            gameState.dropCounter = 0;
            gameState._lastPoseInputMs = gameState.simTimeMs;
            clearSpawns.delete(gameState.comboState);
        }
        invalidateGhostCache(gameState);
        updateGroundedState(gameState, 0);
        return true;
    }

    updateGroundedState(gameState, 0);
    if (
        !gameState.gravityWaits
        && (gameState.lockStyle === 'gravity' || shouldLockGroundedPiece(gameState, fixedTick))
    ) {
        lockPiece(gameState, playDropCallback, physicsCallbacks, { fixedTick, inputPhase });
    }
    return false;
}

export const FRAME_GRAVITY = Object.freeze({ frameClock: true });

// An ordinary display update can straddle the lock deadline. Use the
// crossing time for the bonus, deal and recording. The simulation clock
// itself stays at frame end for input, rendering and the next update.
function lockOnFrame(state, playDropCallback, physicsCallbacks, remainder, rows = 0) {
    // DAS or a gamepad can move the piece in this same update, before
    // gravity. Its lock must not precede the pose that made it possible.
    const lockedAt = Math.max(state._lastPoseInputMs ?? 0, state.simTimeMs - Math.max(0, remainder));
    const timing = { lockedAt, rows };
    lockPiece(state, playDropCallback, physicsCallbacks, timing);
    return timing;
}

/**
 * Process automatic gravity using a fixed-step accumulator.
 * Preserves elapsed-time remainder so gameplay timing stays stable across FPS.
 *
 * @param {GameState} gameState - Current game state
 * @param {number} delta - Elapsed milliseconds since last update
 * @param {Function} playDropCallback - Callback to play drop sound
 * @param {Object} physicsCallbacks - Callbacks for physics processing
 * @param {{fixedTick?: boolean, frameClock?: boolean}} [timing] Set fixedTick only from
 *   a canonical runner. frameClock requires a variable loop that advances simTimeMs.
 * @returns {{lockedAt: number, rows: number}|null} Within-frame lock for the motion track
 */
export function processAutoDrop(gameState, delta, playDropCallback, physicsCallbacks, timing = {}) {
    if (!gameState || !gameState.currentPiece || gameState.isProcessingPhysics) return null;
    if (gameState.gravityWaits) return null;
    if (!Number.isFinite(delta) || delta <= 0) return null;

    const fixedTick = timing?.fixedTick === true;
    if (fixedTick && gameState._fixedInputSpawnFrame === gameState.simFrame) return null;
    const configuredTickMs = Number(gameState.simTickMs);
    let simulationDelta = delta;
    if (fixedTick) {
        simulationDelta = Number.isFinite(configuredTickMs) && configuredTickMs > 0
            ? configuredTickMs
            : (1000 / 60);
    } else if (gameState.dropCounter === 0) {
        simulationDelta = firstGravityDelta(gameState, delta);
        if (simulationDelta <= 0) return null;
    }
    const elapsedTicks = fixedTick ? 1 : null;
    if (fixedTick) getLockDelayTicks(gameState);

    const dropInterval = Math.max(1, Number(gameState.dropInterval) || LEVEL_SPEEDS[0]);
    const MAX_DROP_STEPS_PER_UPDATE = 32;
    const timed = timing?.frameClock && !fixedTick
        && !gameState.useFixedCascade && gameState.lockBonusPolicy !== 'legacy-max';

    if (updateGroundedState(gameState, simulationDelta, elapsedTicks)) {
        if (gameState.lockStyle === 'gravity') {
            // A resting piece waits for the next gravity step; failing it locks the piece.
            gameState.dropCounter += simulationDelta;
            if (gameState.dropCounter >= dropInterval && !gameState.gravityWaits) {
                if (timed) {
                    const extra = Math.min(simulationDelta, gameState.dropCounter - dropInterval);
                    return lockOnFrame(gameState, playDropCallback, physicsCallbacks, extra);
                }
                lockPiece(gameState, playDropCallback, physicsCallbacks, { fixedTick });
                gameState.dropCounter = 0;
            }
            return null;
        }
        if (shouldLockGroundedPiece(gameState, fixedTick)) {
            if (timed && gameState.lockResetCount < getLockResetLimit(gameState)) {
                const extra = Math.min(simulationDelta, gameState.lockTimer - getLockDelay(gameState));
                return lockOnFrame(gameState, playDropCallback, physicsCallbacks, extra);
            }
            lockPiece(gameState, playDropCallback, physicsCallbacks, { fixedTick });
            gameState.dropCounter = 0;
        } else {
            gameState.dropCounter = Math.min(gameState.dropCounter + simulationDelta, dropInterval);
        }
        return null;
    }

    gameState.dropCounter += simulationDelta;

    let steps = 0;
    while (
        gameState.dropCounter >= dropInterval
        && gameState.currentPiece
        && !gameState.isProcessingPhysics
        && steps < MAX_DROP_STEPS_PER_UPDATE
    ) {
        const moved = softDrop(gameState, playDropCallback, physicsCallbacks, {
            preserveDropCounter: true,
            fixedTick,
        });

        if (!moved) {
            // A capped stall can still move and lock in the same frame.
            // The piece has gone back to the pool, so report its steps
            // here. Stalls retain the observed lock time.
            gameState.dropCounter = 0;
            if (steps && !gameState.currentPiece && !fixedTick) {
                return { lockedAt: gameState.simTimeMs, rows: steps };
            }
            return null;
        }

        gameState.dropCounter -= dropInterval;
        steps++;
        if (timed && gameState.isGrounded) {
            // The final gravity step may have landed partway through the
            // frame. Start the lock delay there, even on a multi-row fall.
            const resting = Math.min(simulationDelta, gameState.dropCounter);
            if (gameState.lockStyle === 'gravity') {
                if (resting < dropInterval) return null;
                return lockOnFrame(gameState, playDropCallback, physicsCallbacks, resting - dropInterval, steps);
            }
            gameState.lockGroundedSince = Math.max(0, gameState.lockGroundedSince - resting);
            gameState.lockTimer = resting;
            gameState.lockTimerTicks = elapsedMsToTicks(resting, gameState.simTickMs);
            if (resting >= getLockDelay(gameState)) {
                const extra = resting - getLockDelay(gameState);
                return lockOnFrame(gameState, playDropCallback, physicsCallbacks, extra, steps);
            }
            // Match the resting branch above. Sliding off a ledge must
            // retain the same one step whether contact split a frame or not.
            gameState.dropCounter = Math.min(gameState.dropCounter, dropInterval);
            return null;
        }
    }

    // Prevent huge backlog after long stalls without throwing away normal-frame remainder.
    if (steps >= MAX_DROP_STEPS_PER_UPDATE && gameState.dropCounter > dropInterval * 2) {
        gameState.dropCounter = dropInterval * 2;
    }
    return null;
}

/**
 * Hard drop - instantly drops piece to bottom
 * @param {GameState} gameState - Current game state
 * @param {Function} playDropCallback - Callback to play drop sound
 * @param {Object} physicsCallbacks - Callbacks for physics processing
 * @param {{fixedTick?: boolean, inputPhase?: boolean}} [timing] Canonical timing token
 */
export function hardDrop(gameState, playDropCallback, physicsCallbacks, timing = {}) {
    if (
        !gameState?.currentPiece
        || gameState.isProcessingPhysics
        || gameState.isPaused
        || gameState.isGameOver
    ) return false;

    invalidateGhostCache(gameState);

    // Calculate drop start and end positions for VFX
    const startY = gameState.currentPiece.y;
    const endY = findLandingY(gameState, gameState.currentPiece);
    if (endY === null) return false;
    gameState.currentPiece.y = endY;
    if (endY > startY) {
        gameState.lastMoveWasRotation = false;
    }

    if (physicsCallbacks?.onHardDrop) {
        // Pass drop data to callback for VFX rendering
        physicsCallbacks.onHardDrop({
            piece: gameState.currentPiece,
            startY,
            endY,
        });
    }

    // No points for hard drop distance - only line clears and the time-based lock bonus
    resetLockState(gameState);
    lockPiece(gameState, playDropCallback, physicsCallbacks, timing);
    return true;
}

function completePhysicsAndSpawn(
    gameState,
    physicsCallbacks,
    shadowSample = null,
    spawnErrorLabel = '[Game] spawnPiece failed after physics:',
) {
    gameState.isProcessingPhysics = false;
    if (shadowSample) settleCascadeShadow(shadowSample, gameState);
    if (
        gameState.isGameOver
        || gameState.isStopped
        || !physicsCallbacks.spawnPiece
    ) return;
    try {
        physicsCallbacks.spawnPiece();
    } catch (error) {
        console.error(spawnErrorLabel, error);
    }
}

/**
 * Locks the current piece in place and starts physics processing
 * @param {GameState} gameState - Current game state
 * @param {Function} playDropCallback - Callback to play drop sound
 * @param {Object} physicsCallbacks - Callbacks for physics processing
 * @param {{fixedTick?: boolean, inputPhase?: boolean}} [timing] Canonical timing token
 */
export function lockPiece(gameState, playDropCallback, physicsCallbacks, timing = {}) {
    if (!gameState?.currentPiece || gameState.isGameOver) return;

    // Store piece reference before nulling for ripple effect
    const lockedPiece = gameState.currentPiece;

    // Time-based lock bonus: max(0, 100 - frames) / 2
    // Faster piece placements earn more points (up to 50 for instant lock)
    // One frame ≈ 16.67ms at 60fps
    if (Number.isFinite(gameState.pieceSpawnTime)) {
        const timeHeldMs = (timing?.lockedAt ?? getGameplayTimeMs(gameState)) - gameState.pieceSpawnTime;
        const frameMs = Number(gameState.simTickMs) || (1000 / 60);
        const framesElapsed = Math.max(0, timeHeldMs) / frameMs;
        const lockBonus = gameState.lockBonusPolicy === 'legacy-max'
            ? 50
            : Math.max(0, Math.floor((100 - framesElapsed) / 2));
        gameState.score += lockBonus;
    }

    if (playDropCallback) playDropCallback();

    // Trigger lock ripple effect
    const themedColor = resolveActiveTetrominoColor(lockedPiece.shapeKey);
    const lockedPieceSnapshot = {
        ...lockedPiece,
        shape: lockedPiece.shape.map((row) => row.slice()),
        pieceId: ++gameState._pieceIdCounter,
        color: themedColor,
    };
    // A blind piece waiting for this one hides it from the moment it lands (blind.js).
    const blindTicks = takePieceBlind(gameState);
    if (blindTicks > 0) lockedPieceSnapshot.blindTicks = blindTicks;

    if (physicsCallbacks && physicsCallbacks.onPieceLock) {
        physicsCallbacks.onPieceLock(lockedPieceSnapshot);
    }

    // Calculate occupied columns and lock footprint with minimal allocations
    // Uses pre-allocated _columnFlags instead of new Set() + Array.from().sort()
    _columnFlags.fill(0);
    const lockFootprint = [];
    const boardHeight = gameState.boardGrid?.length || (ROWS + HIDDEN_ROWS);
    const { shape, x: pieceX, y: pieceY } = gameState.currentPiece;
    for (let localY = 0; localY < shape.length; localY++) {
        const row = shape[localY];
        for (let localX = 0; localX < row.length; localX++) {
            if (row[localX] > 0) {
                const boardX = pieceX + localX;
                const boardY = pieceY + localY;
                if (boardX >= 0 && boardX < COLS) {
                    _columnFlags[boardX] = 1;
                }
                if (boardY >= 0 && boardY < boardHeight && boardX >= 0 && boardX < COLS) {
                    lockFootprint.push({ x: boardX, y: boardY });
                }
            }
        }
    }
    // Build sorted column array from flags (already in order, no sort needed)
    const sortedColumns = [];
    for (let c = 0; c < COLS; c++) {
        if (_columnFlags[c]) sortedColumns.push(c);
    }
    gameState.lastPlacedPieceX = sortedColumns;

    // Reset combo tracking for the upcoming physics resolution
    const comboState = createComboState();
    comboState.lockFootprint = lockFootprint;
    comboState.manualColumns = sortedColumns;
    comboState.sourceColor = themedColor;
    comboState.sourcePiece = lockedPieceSnapshot.shapeKey;
    comboState.sequence = gameState.garbageAttackSequence++;
    // Twist 3-corner detection: must be a T-piece, last action must have been a rotation,
    // and at least 3 of the 4 diagonal corners of the 3×3 bounding box must be filled.
    comboState.twist = false;
    if (lockedPieceSnapshot.shapeKey === 'T' && gameState.lastMoveWasRotation) {
        const tx = lockedPieceSnapshot.x;
        const ty = lockedPieceSnapshot.y;
        const boardH = gameState.boardGrid?.length ?? (ROWS + HIDDEN_ROWS);
        const corners = [[tx, ty], [tx + 2, ty], [tx, ty + 2], [tx + 2, ty + 2]];
        let filledCorners = 0;
        for (const [cx, cy] of corners) {
            if (cx < 0 || cx >= COLS || cy < 0 || cy >= boardH) {
                filledCorners++;
            } else if (gameState.boardGrid[cy]?.[cx] !== null) {
                filledCorners++;
            }
        }
        if (filledCorners >= 3) {
            comboState.twist = true;
        }
    }
    gameState.comboState = comboState;

    // Add piece to locked pieces with unique ID
    gameState.lockedPieces.push(lockedPieceSnapshot);
    markBoardDirty(gameState);
    // Each physics path refreshes the grid before its first observable
    // wave or spawn. Bare locks have no physics driver to do that work.
    if (!physicsCallbacks) rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
    replaceActivePiece(gameState);
    gameState.dropCounter = 0;
    resetLockState(gameState);

    // Start physics processing
    if (physicsCallbacks) {
        // §5.10 shadow differential: clone the resolver inputs before legacy
        // physics mutates, diff after it completes (pre/post tap points).
        const shadowSample = cascadeShadowEnabled() ? armCascadeShadow(gameState) : null;
        gameState.isProcessingPhysics = true;
        if ((timing?.fixedTick || gameState.useFixedCascade) && tryProcessNoClearSync(gameState)) {
            gameState.latestPhysicsPromise = null;
            completePhysicsAndSpawn(gameState, physicsCallbacks, shadowSample);
            if (timing?.inputPhase === true && gameState.currentPiece) {
                gameState._fixedInputSpawnFrame = gameState.simFrame;
            }
            return;
        }
        // Each lock and reset creates its own combo. A retired promise must not
        // clear the next lock's busy flag or deal another piece onto a new board.
        const observedAt = gameState.simTimeMs;
        const lockedAt = timing?.lockedAt ?? observedAt;
        const lastFrame = gameState.lastTime;
        const complete = (durationMs = 0) => {
            if (gameState.comboState === comboState) {
                if (!timing?.fixedTick && !gameState.useFixedCascade) {
                    scheduleClearSpawn(gameState, lockedAt, observedAt, lastFrame, durationMs);
                }
                completePhysicsAndSpawn(gameState, physicsCallbacks, shadowSample);
            }
        };
        const recover = (error) => {
            console.error('[Game] Physics processing failed:', error);
            if (gameState.comboState !== comboState) return;
            // Preparation can fail before the live grid sees the lock.
            rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
            markBoardDirty(gameState);
            completePhysicsAndSpawn(
                gameState,
                physicsCallbacks,
                null,
                '[Game] Recovery spawn failed after physics error:',
            );
        };
        if (gameState.useFixedCascade) {
            try {
                startFixedCascade(gameState, physicsCallbacks, complete, recover);
            } catch (error) {
                recover(error);
            }
            return;
        }
        gameState.latestPhysicsPromise = processPhysics(gameState, physicsCallbacks)
            .then(complete)
            .catch(recover);
    }
}

// SAFETY: Track active RAF loops to detect duplicates
let activeLoopCount = 0;
const MAX_CONCURRENT_LOOPS = 2; // Allow 1-2 loops max (safety margin)

/**
 * Upper bound on the per-update simulation delta.
 *
 * The loop is driven by requestAnimationFrame, so `delta` is however long the
 * browser took to hand us a frame — including GPU stalls of 100ms+ that carry
 * no JS long task (see docs/GAMEPLAY_SMOOTHNESS_INVESTIGATION_2026-08.md §2).
 * Feeding that raw into DAS made `advanceDas` fire its owed catch-up repeats in
 * one go: at the default 40ms ARR a 108ms frame moved the piece three columns
 * at once. Gravity did the same through processAutoDrop.
 *
 * Clamping trades a little simulation time for determinism under load — after a
 * stall the piece resumes from where the player last saw it instead of
 * teleporting. 50ms (3 frames at 60Hz) absorbs ordinary hitches while still
 * letting genuine slow play advance.
 */
export const MAX_SIMULATION_DELTA_MS = 50;

/**
 * Spend the impact pause on the wall clock. Only the remainder of
 * the frame can move the piece, subject to the normal stall cap.
 * @param {GameState} state
 * @param {number} delta
 * @returns {number} Unpaused milliseconds for gravity
 */
export function advanceVariableHitStop(state, delta) {
    // A perfect clear starts its pause at the deal. Count only the
    // elapsed time since then, whichever display callback ran first.
    // A later impact owns its own clock and discards the deal remainder.
    const clock = clearSpawns.get(state.comboState);
    const elapsed = clock?.perfectStop === state.hitStopRemaining ? firstGravityDelta(state, delta) : delta;
    const available = Math.max(0, elapsed) - state.hitStopRemaining;
    state.hitStopRemaining = Math.max(0, -available);
    clearSpawns.delete(state.comboState);
    return Math.max(0, Math.min(MAX_SIMULATION_DELTA_MS, available));
}

function spawnTime(state, piece) {
    const now = getGameplayTimeMs(state);
    const clock = clearSpawns.get(state.comboState);
    if (!clock) return now;
    // Pauses, delayed deals and stalls can separate the two clocks by
    // much more than a frame. Resume from the actual deal in that case.
    if (clock.piece || state.isPaused || Math.abs(clock.readyAt - now) > MAX_SIMULATION_DELTA_MS) {
        clearSpawns.delete(state.comboState);
        return now;
    }
    clock.piece = piece;
    clock.dealtAt = now;
    if (state.comboState.sendForPerfectClear) clock.perfectStop = state.hitStopRemaining;
    return clock.time;
}

function firstGravityDelta(state, delta) {
    const clock = clearSpawns.get(state.comboState);
    if (!clock) return delta;
    clearSpawns.delete(state.comboState);
    if (clock.piece !== state.currentPiece) return delta;
    // Test the stall cap against one frame. If update ran before the
    // deal we also owe the end of the preceding, ordinary frame.
    if (state.simTimeMs - clock.dealtAt > MAX_SIMULATION_DELTA_MS) return delta;
    return Math.max(0, state.simTimeMs - clock.time);
}

// An impact pause still draws, and a draw can itself pause the game.
// Always close a started sample before the HUD reads the timings.
function drawFrame(drawCallback, updateStatsCallback, monitoring) {
    if (monitoring) performanceMonitor.renderStart();
    if (drawCallback) drawCallback();
    if (monitoring) performanceMonitor.renderEnd();
    if (updateStatsCallback) updateStatsCallback();
}

/**
 * Core game update logic (separated from loop for external control)
 * @param {number} time - Current timestamp
 * @param {GameState} gameState - Current game state
 * @param {Object} callbacks - Callbacks for draw, stats, sound, physics
 * @param {number} [tickDeltaMs] - Elapsed game time when the caller owns a fixed tick
 */
export function updateGame(time, gameState, callbacks = {}, tickDeltaMs = undefined) {
    const {
        drawCallback, updateStatsCallback, playDropCallback, physicsCallbacks,
    } = callbacks || {};
    const monitoring = performanceMonitor && performanceMonitor.enabled;
    const safeTime = Number.isFinite(time) ? time : gameState?.lastTime || 0;

    if (monitoring) {
        performanceMonitor.updateStart();
    }

    if (gameState.isGameOver) {
        if (monitoring) {
            performanceMonitor.updateEnd();
        }
        return;
    }

    // PERFORMANCE FIX: Process game logic only when not paused
    if (!gameState.isPaused) {
        const previousTime = Number.isFinite(gameState.lastTime) ? gameState.lastTime : safeTime;
        const delta = tickDeltaMs ?? Math.max(0, safeTime - previousTime);
        // Raw `delta` stays the wall-clock quantity (sim clock, hit-stop expiry).
        // Player-visible motion runs on the clamped one so a GPU stall cannot be
        // replayed as a burst of moves — see MAX_SIMULATION_DELTA_MS.
        const steppedDelta = Math.min(delta, MAX_SIMULATION_DELTA_MS);
        gameState.lastTime = safeTime;

        if (gameState.isReplay) {
            gameState.simTimeMs = safeTime;
        } else {
            gameState.simTimeMs = (Number(gameState.simTimeMs) || 0) + delta;
        }
        const tickMs = Number(gameState.simTickMs) || (1000 / 60);
        gameState.simFrame = Math.max(0, Math.round((gameState.simTimeMs || 0) / tickMs));

        // Phase 3: Advance input repeat (DAS/ARR) using the same authoritative
        // delta as gravity, so input timing is frame-rate independent and unified
        // under one simulation clock.
        //
        // This runs BEFORE the hit-stop early-return, matching the local-MP loop
        // order. When it ran after, a quad's 70ms hit-stop silently froze the
        // held-key repeat timers too — a per-quad input stall unique to single
        // player that read as glitchiness next to MP.
        const shouldPollExternalInput = !gameState.suppressExternalInput
            && !gameState.isReplay
            && !gameState.isSeeking
            && typeof window !== 'undefined';
        if (shouldPollExternalInput && window.inputController) {
            window.inputController.updateDAS(steppedDelta);
        }
        if (shouldPollExternalInput && window.gamepadController) {
            window.gamepadController.advanceGameplayInput(safeTime, steppedDelta);
        }

        let gravityDelta = steppedDelta;
        if (gameState.hitStopRemaining > 0) {
            gravityDelta = advanceVariableHitStop(gameState, delta);
            // Older demos and fixed duels consume the entire impact tick.
            if (!gravityDelta || gameState.isReplay || gameState.isSeeking || tickDeltaMs != null) {
                if (monitoring) performanceMonitor.updateEnd();
                drawFrame(drawCallback, updateStatsCallback, monitoring);
                return;
            }
        }

        // Auto drop (fixed-step accumulator for frame-rate independent gravity timing)
        if (!gameState.isReplay || !callbacks?.recordedGravity) {
            const piece = gameState.currentPiece;
            const row = piece?.y;
            const timing = tickDeltaMs == null && !gameState.isReplay && !gameState.isSeeking
                && delta <= MAX_SIMULATION_DELTA_MS ? FRAME_GRAVITY : undefined;
            const lock = processAutoDrop(gameState, gravityDelta, playDropCallback, physicsCallbacks, timing);
            if (piece && piece !== gameState.currentPiece) {
                if (lock?.rows) recordGravity(gameState, lock.rows, lock.lockedAt);
                recordGravity(gameState, 0, lock?.lockedAt);
            } else if (piece && piece.y > row) recordGravity(gameState, piece.y - row);
        }
    }
    if (monitoring) performanceMonitor.updateEnd();

    // Draw if running OR if forced (e.g. during seek)
    if (!gameState.isPaused || gameState.forceDraw) {
        drawFrame(drawCallback, updateStatsCallback, monitoring);
        gameState.forceDraw = false;
    }
}

/**
 * Main game loop function
 * @param {number} time - Current timestamp from requestAnimationFrame
 * @param {GameState} gameState - Current game state
 * @param {Function} drawCallback - Function to draw the game
 * @param {Function} updateStatsCallback - Function to update stats display
 * @param {Function} playDropCallback - Callback to play drop sound
 * @param {Object} physicsCallbacks - Callbacks for physics processing
 */
export function gameLoop(
    time,
    gameState,
    drawCallback,
    updateStatsCallback,
    playDropCallback,
    physicsCallbacks,
) {
    // SAFETY CHECK: Detect duplicate RAF loops
    activeLoopCount++;
    if (activeLoopCount > MAX_CONCURRENT_LOOPS) {
        console.warn(`[PERFORMANCE WARNING] ${activeLoopCount} concurrent game loops detected! Canceling to prevent exponential growth.`);
        activeLoopCount--;
        return; // Exit early to prevent loop multiplication
    }

    try {
        // Delegate to updateGame
        updateGame(time, gameState, {
            drawCallback,
            updateStatsCallback,
            playDropCallback,
            physicsCallbacks,
        });

        // A stop made inside this frame's own callbacks (an Odyssey orb retires its attempt from
        // the victory check) found no pending frame to cancel: without this the loop scheduled
        // itself again and the finished attempt's piece kept falling under the results.
        if (gameState.isGameOver || gameState.isStopped) {
            return;
        }

        // CRITICAL FIX: Schedule next frame ONCE at the end (not in pause branch)
        // This prevents duplicate RAF loops from multiplying exponentially
        gameState.animationId = requestAnimationFrame((t) => gameLoop(
            t,
            gameState,
            drawCallback,
            updateStatsCallback,
            playDropCallback,
            physicsCallbacks,
        ));
    } finally {
        // SAFETY: Decrement loop counter even if update/draw callbacks throw
        activeLoopCount--;
    }
}

/**
 * Pauses the game
 * @param {GameState} gameState - Current game state
 */
export function pauseGame(gameState) {
    if (gameState.isGameOver) return;
    gameState.isPaused = true;
    // Phase 3: Clear input repeat timers to prevent burst moves on resume
    if (typeof window !== 'undefined' && window.inputController) {
        window.inputController.clearTimers();
    }
}

/**
 * Resumes the game
 * @param {GameState} gameState - Current game state
 */
export function resumeGame(gameState) {
    if (gameState.isGameOver) return;
    gameState.isPaused = false;
    gameState.lastTime = performance.now();
    // Phase 3: Clear stale input repeat accumulators to prevent burst moves
    if (typeof window !== 'undefined' && window.inputController) {
        window.inputController.clearTimers();
    }
}
