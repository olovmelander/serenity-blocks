// @ts-check
/**
 * Resolve complete cascades without mutating the live game. Shared
 * geometry, gravity and hole tracking keep the results consistent with
 * the legacy loop. The live replay still commits one wave at a time
 * (ADR 0011). Keep physics-callback-schedule and the differential tests
 * in sync with any changes to the observable simulation.
 */
import {
    COLS, ROWS, HIDDEN_ROWS, LEVEL_SPEEDS,
} from './constants.js';
import { rebuildBoardGridFromPieces } from './board.js';
import {
    CascadeHoles, detectFullLines, removeClearedLines, splitClearedBoard, createGravityStep,
} from './cascade-helpers.js';
import { calculateLineClearScore } from './scoring.js';

/** Deep-clone locked pieces (removeClearedLines mutates p.shape rows). */
function clonePieces(pieces) {
    return (pieces || []).map((p) => ({
        ...p,
        shape: p.shape.map((row) => row.slice()),
    }));
}

/** Number of animated rows, including partially obscured falls. */
function settleGravity(lockedPieces, boardGrid, placementGrid) {
    const step = createGravityStep(lockedPieces, boardGrid, placementGrid);
    let steps = 0;
    while (step()) steps++;
    return steps;
}

/**
 * @typedef {Object} CascadeWave
 * @property {number} cascadeCount 1-based wave number
 * @property {number[]} fullLines cleared row Ys (detectFullLines order: bottom-up)
 * @property {boolean[][]} holeMasks per-cleared-row COLS-wide mask (true = hole)
 * @property {number[]} holeColumns merged sorted hole columns for the wave
 * @property {number} points score awarded this wave (post combo-multiplier)
 * @property {boolean} twist
 * @property {boolean} b2bFired
 * @property {number|null} leveledTo new level if this wave crossed a threshold
 * @property {number} gravitySteps animation steps after this wave's clear
 * @property {number} speedMultiplierClass flash-speed multiplier (1.0/0.8/0.6/0.5)
 */

/**
 * Pure cascade resolution — see module docs.
 *
 * @param {Array<Object>} lockedPieces input pieces (NOT mutated)
 * @param {Object} context sim inputs (NOT mutated):
 *   {boardHeight?, isInfinityMode?, level, lines, linesUntilNextLevel, dropInterval,
 *    disableLevelProgression?, speedMultiplier?, b2bActive?,
 *    comboMultiplierEnabled?, comboMultiplier?, comboCount?,
 *    lastPlacedPieceX?, lineClearCounts?: boolean,
 *    comboState?: {lockFootprint?, manualColumns?, depth?, complexity?,
 *                  twist?, sourceColor?, sourcePiece?, sequence?}}
 * @returns {Object} the complete resolution result
 */
export function resolveCascade(lockedPieces, context = {}) {
    // ── Working copies: the resolver owns everything it touches ──
    const pieces = { current: clonePieces(lockedPieces) };
    const boardHeight = context.boardHeight || (ROWS + HIDDEN_ROWS);
    const boardGrid = Array.from({ length: boardHeight }, () => Array(COLS).fill(null));

    // ── comboState + manual columns ──
    const comboState = context.comboState || {
        manualColumns: context.lastPlacedPieceX || [],
        lockFootprint: [],
    };
    let manualHoleColumns = [Math.floor(COLS / 2)];
    if (comboState.manualColumns && comboState.manualColumns.length > 0) {
        manualHoleColumns = comboState.manualColumns;
    } else if (context.lastPlacedPieceX && context.lastPlacedPieceX.length > 0) {
        manualHoleColumns = context.lastPlacedPieceX;
    }

    let depth = comboState.depth || 0;
    let complexity = comboState.complexity || 0;
    const holeMaskMatrix = [];
    let sendForPerfectClear = false;

    const holes = new CascadeHoles(boardHeight, comboState.lockFootprint);

    // ── Mutable progression mirrors (writes stay resolver-local) ──
    let level = context.level ?? 1;
    let lines = context.lines ?? 0;
    let linesUntilNextLevel = context.linesUntilNextLevel ?? 15;
    let { dropInterval } = context;
    let b2bActive = Boolean(context.b2bActive);
    let scoreDelta = 0;
    let linesClearedThisTurn = 0;
    let cascadeCount = 0;
    const waves = [];
    const lineClearCountsDelta = {};

    // ── The wave loop ──
    for (;;) {
        rebuildBoardGridFromPieces(pieces.current, boardGrid);
        const boardData = boardGrid;
        const fullLines = detectFullLines(boardData, context.isInfinityMode ? 0 : HIDDEN_ROWS);
        if (fullLines.length === 0) break;

        lineClearCountsDelta[fullLines.length] = (lineClearCountsDelta[fullLines.length] || 0) + 1;
        cascadeCount += 1;

        const { masks: waveHoleMasks, columns: holeColumns } = holes.capture(fullLines, boardData, manualHoleColumns);
        for (const mask of waveHoleMasks) holeMaskMatrix.push(mask);
        depth += fullLines.length;
        complexity++;

        // Scoring/progression.
        linesClearedThisTurn += fullLines.length;
        const oldLevel = level;
        lines += fullLines.length;
        linesUntilNextLevel -= fullLines.length;
        let leveledTo = null;
        if (linesUntilNextLevel <= 0 && !context.disableLevelProgression) {
            level += 1;
            linesUntilNextLevel += 15;
            dropInterval = LEVEL_SPEEDS[Math.min(level - 1, LEVEL_SPEEDS.length - 1)];
            if (context.speedMultiplier) {
                dropInterval /= context.speedMultiplier;
            }
            leveledTo = level;
        } else if (linesUntilNextLevel <= 0) {
            linesUntilNextLevel += 15;
        }
        const levelChanged = oldLevel !== level;

        let points = calculateLineClearScore(fullLines.length, level, cascadeCount, false);
        if (context.comboMultiplierEnabled && context.comboMultiplier > 1) {
            points = Math.round(points * context.comboMultiplier);
        }
        scoreDelta += points;

        // Twist / B2B. NOTE: legacy reads the LIVE
        // gameState.comboState?.twist, not the defaulted local — mirrored via
        // context.comboState?.twist.
        const twist = cascadeCount === 1 && Boolean(context.comboState?.twist);
        const isDifficultClear = fullLines.length >= 4 || twist;
        let b2bFired = false;
        if (isDifficultClear) {
            if (b2bActive) b2bFired = true;
            b2bActive = true;
        } else if (cascadeCount === 1) {
            b2bActive = false;
        }

        let speedMultiplierClass = 0.5;
        if (cascadeCount === 1) speedMultiplierClass = 1.0;
        else if (cascadeCount <= 4) speedMultiplierClass = 0.8;
        else if (cascadeCount <= 9) speedMultiplierClass = 0.6;

        // Clear + split + settle.
        pieces.current = removeClearedLines(pieces.current, fullLines);
        rebuildBoardGridFromPieces(pieces.current, boardGrid);
        pieces.current = splitClearedBoard(boardGrid, pieces.current, context.isInfinityMode);
        holes.beginFall(boardGrid);
        const gravitySteps = settleGravity(pieces.current, boardGrid, holes.moved);

        if (pieces.current.length === 0) sendForPerfectClear = true;

        waves.push({
            cascadeCount,
            fullLines: fullLines.slice(),
            holeMasks: waveHoleMasks,
            holeColumns,
            points,
            twist,
            b2bFired,
            leveledTo: levelChanged ? level : leveledTo,
            gravitySteps,
            speedMultiplierClass,
        });
    }

    // ── Post-loop ──
    let perfectClear = null;
    if (sendForPerfectClear && depth > 0) {
        let bonus = calculateLineClearScore(depth, level, complexity, true)
            - calculateLineClearScore(depth, level, complexity, false);
        if (context.comboMultiplierEnabled && context.comboMultiplier > 1) {
            bonus = Math.round(bonus * context.comboMultiplier);
        }
        scoreDelta += bonus;
        perfectClear = { depth, bonus };
    }

    let garbageSummary = null;
    if (linesClearedThisTurn > 0) {
        garbageSummary = {
            totalLines: depth,
            depth,
            comboStages: complexity,
            complexity,
            holeMask: holeMaskMatrix.map((mask) => mask.slice()),
            manualColumns: [...manualHoleColumns],
            sendForPerfectClear,
            lockFootprint: comboState.lockFootprint
                ? comboState.lockFootprint.map((cell) => ({ ...cell }))
                : [],
            sourceColor: comboState.sourceColor,
            sourcePiece: comboState.sourcePiece,
            sequence: comboState.sequence,
        };
    }

    const comboStateAfter = {
        depth,
        complexity,
        holeMask: holeMaskMatrix.map((mask) => mask.slice()),
        sendForPerfectClear,
        manualColumns: [...manualHoleColumns],
        lockFootprint: [],
        sourceColor: null,
    };

    let comboCountAfter = context.comboCount;
    let comboMultiplierAfter = context.comboMultiplier;
    if (context.comboMultiplierEnabled) {
        comboCountAfter = linesClearedThisTurn > 0 ? (context.comboCount || 0) + 1 : 0;
        comboMultiplierAfter = 1 + (comboCountAfter * 0.5);
    }

    rebuildBoardGridFromPieces(pieces.current, boardGrid);

    return {
        waves,
        cascadeCount,
        linesClearedThisTurn,
        scoreDelta,
        linesAfter: lines,
        levelAfter: level,
        linesUntilNextLevelAfter: linesUntilNextLevel,
        dropIntervalAfter: dropInterval,
        b2bActiveAfter: b2bActive,
        perfectClear,
        garbageSummary,
        comboStateAfter,
        comboCountAfter,
        comboMultiplierAfter,
        lockedPiecesAfter: pieces.current,
        boardAfter: boardGrid,
        lineClearCountsDelta,
    };
}
