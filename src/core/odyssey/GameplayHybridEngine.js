/**
 * @fileoverview GameplayHybridEngine - Orchestrates Odyssey Mode gameplay systems
 *
 * Main coordinator that:
 * - Creates GameState configured for the level
 * - Applies modifiers
 * - Wraps physics callbacks
 * - Connects victory/failure evaluation
 */

import { GameState, applyGarbage } from '../game.js';
import {
    ROWS, HIDDEN_ROWS, LEVEL_SPEEDS,
} from '../constants.js';
import { columnsToMask, maskArrayToBits } from '../garbage.js';
import { VictoryConditionEvaluator } from './VictoryConditionEvaluator.js';
import { ModifierStack } from './ModifierStack.js';
import { MechanicsMixer } from './MechanicsMixer.js';
import { countRubbleRows } from './odyssey-rubble.js';
import { createOdysseyTide, isOdysseyTideConfig } from './odyssey-tide.js';
import { bindLegacySessionRng } from '../session-rng.js';
import { INFINITY_SPAWN_POLICY_BOARD_ANCHOR_V1 } from '../infinity-spawn-policy.js';

const ODYSSEY_SEED_HOLE_PATTERNS = Object.freeze([
    [4],
    [5],
    [3, 7],
    [2, 6],
    [1, 5, 8],
    [0, 4, 9],
]);

function buildStartingRowEntries(rowCount, levelId = 0) {
    return Array.from({ length: rowCount }, (_, index) => {
        const patternIndex = (levelId + index) % ODYSSEY_SEED_HOLE_PATTERNS.length;
        const holeMask = maskArrayToBits(columnsToMask(ODYSSEY_SEED_HOLE_PATTERNS[patternIndex]));

        return {
            type: 'line',
            attackId: `odyssey-start-${levelId}`,
            // Each stays one row until it is cleared (core/solid-rows.js).
            solidRow: `odyssey-start-${levelId}-${index}`,
            variant: 'normal',
            holeMask,
            color: '#808080',
        };
    });
}

// The fastest drop the level table reaches (constants.js getDropIntervalForLevel), the survival ramp's limit.
const MIN_DROP_INTERVAL_MS = 10;

function resolveStartingRowCount(requestedRows, totalRows) {
    const requested = Math.max(0, Math.floor(Number(requestedRows) || 0));
    const maxSeedRows = Math.max(0, totalRows - HIDDEN_ROWS - 4);
    return Math.min(requested, maxSeedRows);
}

/**
 * GameplayHybridEngine - Configures gameplay for Odyssey Mode levels
 */
export class GameplayHybridEngine {
    constructor() {
        this.levelConfig = null;
        this.gameState = null;

        // Sub-systems
        this.victoryEvaluator = new VictoryConditionEvaluator();
        this.modifierStack = new ModifierStack();
        this.mechanicsMixer = new MechanicsMixer();
        this.rubbleStart = 0;
        this.rampBaseInterval = null;
        this.tide = null;
    }

    /**
     * Configure the engine for a specific level
     * @param {Object} levelConfig - Level configuration
     */
    configure(levelConfig) {
        this.levelConfig = levelConfig;

        // Reset evaluator
        this.victoryEvaluator.reset();

        // Configure mechanics mixer
        this.mechanicsMixer.configureFromLevel(levelConfig);

        // Activate modifiers
        const modifierIds = levelConfig.modifiers?.active || [];
        this.modifierStack.activate(modifierIds);

        console.log(`[HybridEngine] Configured for level: ${levelConfig.name}`);
        console.log(`[HybridEngine] Base mode: ${levelConfig.mechanics.baseMode}`);
        console.log(`[HybridEngine] Modifiers: ${modifierIds.join(', ') || 'none'}`);
    }

    /**
     * Create a GameState configured for the current level
     * @param {Object} [gameStateOverrides] - Simulation policy and input supplements
     * @returns {GameState}
     */
    createGameState(gameStateOverrides = {}) {
        if (!this.levelConfig) {
            throw new Error('[HybridEngine] Must call configure() before createGameState()');
        }

        const { mechanics } = this.levelConfig;
        const mixer = this.mechanicsMixer;

        // Determine if using infinity mode features
        const isInfinityBased = mechanics.baseMode === 'infinity' || mechanics.baseMode === 'hybrid';
        const initialRows = (mechanics.board.rows || ROWS) + HIDDEN_ROWS;

        // Keep authored Odyssey mechanics authoritative. This optional seam exists only
        // for deterministic clock/input policy; it is not a general override bag.
        const supplementalOptions = {
            ...(gameStateOverrides.inputHandling !== undefined
                ? { inputHandling: gameStateOverrides.inputHandling }
                : {}),
            ...(gameStateOverrides.hitStopEnabled !== undefined
                ? { hitStopEnabled: gameStateOverrides.hitStopEnabled }
                : {}),
            ...(gameStateOverrides.infinitySpawnPolicy !== undefined
                ? { infinitySpawnPolicy: gameStateOverrides.infinitySpawnPolicy }
                : {}),
            ...(gameStateOverrides.infinityVisibleRows !== undefined
                ? { infinityVisibleRows: gameStateOverrides.infinityVisibleRows }
                : {}),
            ...(gameStateOverrides.rngSeed !== undefined
                ? { rngSeed: gameStateOverrides.rngSeed }
                : {}),
        };
        const options = {
            ...(isInfinityBased ? {
                // Pause exploration and camera interpolation must not move the
                // spawn position. The window is the 20 rows the player sees, so a
                // piece enters just above the view's top as in every other well.
                // (It used to add the seeded garbage, which put the window's top —
                // and every early spawn — that many rows above the view: orb 7's
                // pieces fell ten rows unseen. Snapshots keep the value they ran
                // with, so a recorded attempt replays as it was played.)
                infinitySpawnPolicy: INFINITY_SPAWN_POLICY_BOARD_ANCHOR_V1,
                infinityVisibleRows: ROWS,
            } : {}),
            ...supplementalOptions,
            isInfinityMode: isInfinityBased,
            maxRows: mechanics.board.rows || ROWS,
            disableLevelProgression: !mixer.hasLevelProgression(),
            disableGarbage: true, // Odyssey mode doesn't use garbage attacks
            initialInfinityRows: initialRows,
            lockDelay: mixer.get('lockDelay'),
        };

        this.gameState = new GameState(options);
        if (supplementalOptions.rngSeed !== undefined) {
            bindLegacySessionRng(this.gameState, supplementalOptions.rngSeed);
        }

        // Set starting level
        this.gameState.level = mechanics.speed.startLevel || 1;
        const initialLevelInterval = LEVEL_SPEEDS[this.gameState.level - 1] || 1000;
        this.gameState.dropInterval = mechanics.speed.fixedDropInterval
            || initialLevelInterval;

        // Apply modifiers to game state
        this.modifierStack.applyToGameState(this.gameState);

        // A custom opening interval must stay on the same proportional speed curve
        // when progression is enabled. Otherwise the first level-up discards it
        // (orb 6 jumped from 800 ms to 120 ms after 15 lines). Compose after the
        // modifiers so speed-up keeps its factor and slow-start stays opening-only.
        const { fixedDropInterval } = mechanics.speed;
        if (mixer.hasLevelProgression() && Number.isFinite(fixedDropInterval) && fixedDropInterval > 0) {
            this.gameState.speedMultiplier = (this.gameState.speedMultiplier || 1)
                * (initialLevelInterval / fixedDropInterval);
        }

        this.seedStartingRows();
        // The rows a "rubble" goal counts down from (level design audit 2026-11, phase 3).
        this.rubbleStart = countRubbleRows(this.gameState.boardGrid);
        this.refreshRubble();
        // A survival ramp (phase 3) halves the drop interval every `doublingSeconds` of play, from the opening.
        this.rampBaseInterval = Number(mechanics.speed?.doublingSeconds) > 0 ? this.gameState.dropInterval : null;
        // The rising tide: rubble rows rise from below on a tightening schedule, gaps from the attempt's seed.
        this.tide = isOdysseyTideConfig(mechanics.tide)
            ? createOdysseyTide(mechanics.tide, gameStateOverrides.rngSeed ?? this.levelConfig.id)
            : null;

        console.log('[HybridEngine] GameState created:', {
            isInfinityMode: isInfinityBased,
            rows: mechanics.board.rows,
            startingRows: mechanics.board.startingRows || 0,
            startLevel: this.gameState.level,
            dropInterval: this.gameState.dropInterval,
        });

        return this.gameState;
    }

    seedStartingRows() {
        // A prepared opening (level design audit 2026-11, phase 2) replaces the generic rubble pattern.
        const opening = this.levelConfig?.mechanics?.board?.opening;
        if (Array.isArray(opening) && opening.length) {
            this.seedOpeningRows(opening);
            return;
        }
        const requestedRows = Number(this.levelConfig?.mechanics?.board?.startingRows) || 0;
        if (!this.gameState || requestedRows <= 0) {
            return;
        }

        const totalRows = this.gameState.boardGrid?.length || (ROWS + HIDDEN_ROWS);
        const rowCount = resolveStartingRowCount(requestedRows, totalRows);
        if (rowCount <= 0) {
            return;
        }

        // A challenge keeps its authored opening board wherever the campaign order places it.
        const seedId = Number(this.levelConfig?.boardSeedId) || this.levelConfig?.id || 0;
        const entries = buildStartingRowEntries(rowCount, seedId);
        // Board mutation + grid/cache repair live in the ONE boundary (§5.1).
        const result = applyGarbage(this.gameState, entries, { settleFloatingBlocks: false });

        if (result?.topOut) {
            this.gameState.isGameOver = true;
        }
    }

    /**
     * Seed authored opening rows: strings listed top to bottom as the player sees them, one character a column,
     * 'X' a block and '.' an open cell. Rows go in through the same garbage boundary as the rubble, so they look
     * and settle the same (each one solid row); only the holes are designed, so a lesson's first move can be one
     * placement away. Nothing is settled as they go in: a row may hang in the air on purpose (orb 2's lone block).
     * @param {string[]} rows
     */
    seedOpeningRows(rows) {
        if (!this.gameState) return;
        const totalRows = this.gameState.boardGrid?.length || (ROWS + HIDDEN_ROWS);
        const rowCount = resolveStartingRowCount(rows.length, totalRows);
        if (rowCount <= 0) return;
        const id = Number(this.levelConfig?.boardSeedId) || this.levelConfig?.id || 0;
        // The garbage boundary raises the board one row per entry, so the bottom row goes in last.
        const entries = rows.slice(rows.length - rowCount).map((row, index) => {
            const holes = [...row].flatMap((cell, column) => (cell === '.' ? [column] : []));
            return {
                type: 'line',
                attackId: `odyssey-opening-${id}`,
                solidRow: `odyssey-opening-${id}-${index}`,
                variant: 'normal',
                holeMask: maskArrayToBits(columnsToMask(holes)),
                color: '#808080',
            };
        });
        const result = applyGarbage(this.gameState, entries, { settleFloatingBlocks: false });
        if (result?.topOut) this.gameState.isGameOver = true;
    }

    /** Only the wave metrics can still arrive while banking a showcase clear. */
    buildWaveCallbacks(baseCallbacks = {}) {
        const modifiedCallbacks = { ...baseCallbacks };

        // Wrap line clear to track metrics
        const originalOnLineClear = modifiedCallbacks.onLineClear;
        modifiedCallbacks.onLineClear = (lineCount, ...args) => {
            this.victoryEvaluator.onLineClear(lineCount);
            originalOnLineClear?.(lineCount, ...args);
        };

        // Wrap combo tracking
        const originalTriggerCombo = modifiedCallbacks.triggerCombo;
        modifiedCallbacks.triggerCombo = (comboCount, ...args) => {
            this.victoryEvaluator.onCombo(comboCount);
            originalTriggerCombo?.(comboCount, ...args);
        };

        // Wrap cascade tracking
        // IMPORTANT: Only count cascade SEQUENCES (one per piece placement that causes cascades)
        // not cascade WAVES (each step within a chain). cascadeCount=2 means first wave of a sequence.
        const originalTriggerCascadeWave = modifiedCallbacks.triggerCascadeWave;
        modifiedCallbacks.triggerCascadeWave = (cascadeCount, ...args) => {
            // Only increment cascade count on first wave (cascadeCount === 2)
            // but always track max depth for bonus objectives
            const isNewSequence = cascadeCount === 2;
            this.victoryEvaluator.onCascade(cascadeCount, isNewSequence);
            originalTriggerCascadeWave?.(cascadeCount, ...args);
        };

        return modifiedCallbacks;
    }

    /**
     * Build physics callbacks with level-specific modifications
     * @param {Object} baseCallbacks - Base physics callbacks
     * @returns {Object} - Modified callbacks wrapped with metric tracking
     */
    buildPhysicsCallbacks(baseCallbacks) {
        let modifiedCallbacks = this.buildWaveCallbacks(baseCallbacks);

        // Wrap piece lock for metrics
        const originalOnPieceLock = modifiedCallbacks.onPieceLock;
        modifiedCallbacks.onPieceLock = (piece, ...args) => {
            this.victoryEvaluator.onPiecePlaced();
            originalOnPieceLock?.(piece, ...args);
        };

        // The rising tide: rows due by now rise between pieces, never under a falling one.
        const originalSpawnPiece = modifiedCallbacks.spawnPiece;
        if (this.tide && originalSpawnPiece) {
            modifiedCallbacks.spawnPiece = (...args) => {
                if (this.riseTide(modifiedCallbacks)) return undefined;
                return originalSpawnPiece(...args);
            };
        }

        // Apply modifier-specific callback wrappers
        modifiedCallbacks = this.modifierStack.applyToCallbacks(modifiedCallbacks, this.gameState);

        return modifiedCallbacks;
    }

    /**
     * Raise the tide rows due by now. A row that would push the stack past the top is refused by the garbage
     * boundary, so the run ends here, through the mode's own game-over path (a survival lap then finishes).
     * @returns {boolean} true when the tide topped the well out
     */
    riseTide(callbacks = {}) {
        if (!this.tide || !this.gameState || this.gameState.isGameOver) return false;
        const entries = this.tide.take(this.victoryEvaluator.trackedMetrics.time);
        if (!entries.length) return false;
        const result = applyGarbage(this.gameState, entries);
        if (result?.topOut) {
            if (callbacks.onTideTopOut) callbacks.onTideTopOut();
            else this.gameState.isGameOver = true;
            return true;
        }
        callbacks.onGarbageApplied?.(entries.length);
        return false;
    }

    /** Lengthen a deadline orb's limit during the attempt (Long Breath). @returns {number} the bonus so far */
    extendTimeLimit(seconds) {
        return this.victoryEvaluator.extendTimeLimit(seconds);
    }

    /**
     * Update time metric
     * @param {number} elapsedSeconds
     */
    updateTime(elapsedSeconds) {
        this.victoryEvaluator.updateTime(elapsedSeconds);
        this.applySpeedRamp(elapsedSeconds);
    }

    /**
     * Survival ramp: the pieces fall twice as fast every `speed.doublingSeconds` of play (sim time, so a replay
     * ramps the same), down to the fastest drop the game has.
     * @param {number} elapsedSeconds
     */
    applySpeedRamp(elapsedSeconds) {
        const doubling = Number(this.levelConfig?.mechanics?.speed?.doublingSeconds);
        if (!this.gameState || !(this.rampBaseInterval > 0) || !(doubling > 0)) return;
        const seconds = Math.max(0, Number(elapsedSeconds) || 0);
        const interval = this.rampBaseInterval * 0.5 ** (seconds / doubling);
        this.gameState.dropInterval = Math.max(MIN_DROP_INTERVAL_MS, interval);
    }

    /**
     * Update score metric
     * @param {number} score
     */
    updateScore(score) {
        this.victoryEvaluator.updateScore(score);
    }

    /** Update cumulative Beat the Bot match counters after resolving all deaths. */
    updateDuel(counters) {
        this.victoryEvaluator.updateDuel(counters);
    }

    /**
     * Check if victory condition is met
     * @returns {boolean}
     */
    checkVictory() {
        if (!this.levelConfig || !this.gameState) return false;
        this.refreshRubble();
        return this.victoryEvaluator.evaluate(this.gameState, this.levelConfig.victory);
    }

    /**
     * Check if failure condition is met
     * @returns {boolean}
     */
    checkFailure() {
        if (!this.levelConfig || !this.gameState) return false;
        return this.victoryEvaluator.evaluateFailure(this.gameState, this.levelConfig.victory);
    }

    /**
     * Calculate star rating for level completion
     * @returns {number} 0-3 stars
     */
    calculateStars() {
        if (!this.levelConfig) return 0;
        this.refreshRubble();
        return this.victoryEvaluator.calculateStars(
            this.levelConfig.stars,
            this.gameState,
            this.evaluateBonuses(),
        );
    }

    /**
     * Evaluate bonus objectives
     * @returns {boolean[]}
     */
    evaluateBonuses() {
        if (!this.levelConfig) return [];
        return this.victoryEvaluator.evaluateBonuses(this.levelConfig.victory.bonuses, this.gameState);
    }

    /**
     * Get current tracked metrics
     * @returns {Object}
     */
    getMetrics() {
        this.refreshRubble();
        const metrics = this.victoryEvaluator.getMetrics();
        if (this.tide) {
            metrics.tideRows = this.tide.risen;
            metrics.tideNextSeconds = this.tide.secondsUntilNext(metrics.time);
        }
        return metrics;
    }

    /** Count the rubble rows left on the settled board (cheap: one pass over the grid). */
    refreshRubble() {
        if (!this.gameState?.boardGrid || this.gameState.isProcessingPhysics) return;
        this.victoryEvaluator.updateRubble(countRubbleRows(this.gameState.boardGrid), this.rubbleStart);
    }

    /**
     * Get active modifier display info
     * @returns {Object[]}
     */
    getActiveModifiers() {
        return this.modifierStack.getDisplayInfo();
    }

    /**
     * Get current mechanics configuration
     * @returns {Object}
     */
    getMechanics() {
        return this.mechanicsMixer.getAll();
    }

    /**
     * Check if a specific modifier is active
     * @param {string} modifierId
     * @returns {boolean}
     */
    hasModifier(modifierId) {
        return this.modifierStack.isActive(modifierId);
    }

    /**
     * Reset the engine (call when leaving level)
     */
    reset() {
        this.levelConfig = null;
        this.gameState = null;
        this.victoryEvaluator.reset();
        this.rubbleStart = 0;
        this.rampBaseInterval = null;
        this.tide = null;
        this.modifierStack.clear();
        this.mechanicsMixer.reset();
    }
}

export default GameplayHybridEngine;
