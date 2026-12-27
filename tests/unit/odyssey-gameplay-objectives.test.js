/* eslint-disable import/first */

import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: class BoardJuice { destroy() {} },
}));
vi.mock('../../src/ui/odyssey/FailureModal.js', () => ({
    createFailureModal: vi.fn(() => ({ remove: vi.fn() })),
}));

import { OdysseyMode } from '../../src/core/game-modes/OdysseyMode.js';
import { settleOdysseyLevelEnd } from '../../src/core/game-modes/odyssey-completion.js';
import { OdysseyStateManager } from '../../src/core/odyssey/OdysseyStateManager.js';
import { getLevelById } from '../../src/core/odyssey/data/levels.js';
import { createFailureModal } from '../../src/ui/odyssey/FailureModal.js';
import { formatOdysseyMapObjective } from '../../src/ui/odyssey/objective-copy.js';
import { handleOdysseyPauseAction } from '../../src/ui/odyssey/odyssey-pause-actions.js';
import { activateOdysseyCharm, beginOdysseyStillAir } from '../../src/core/odyssey/odyssey-charm-use.js';
import { addOdysseyCharm } from '../../src/core/odyssey/odyssey-charm-bag.js';
import { countRubbleRows, topRubbleRow } from '../../src/core/odyssey/odyssey-rubble.js';
import { hardDrop, move, rotate } from '../../src/core/game.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';
import { markBoardDirty, rebuildBoardGridFromPieces } from '../../src/core/board.js';
import {
    DEMO_FIXED_SIMULATION_CLOCK, DEMO_LEGACY_SIMULATION_CLOCK,
} from '../../src/core/demo/DemoRecorder.js';

function deferred() {
    let resolve;
    const promise = new Promise((resolvePromise) => { resolve = resolvePromise; });
    return { promise, resolve };
}

function createMode(levelConfig = getLevelById(1), {
    fixed = false, persistResults = false, renderFailure = false,
} = {}) {
    const ui = deferred();
    const frameRateController = {
        isRunning: false,
        needsHybridMode: () => true,
        startHybridLoop: vi.fn(function startHybridLoop(logic, render) {
            this.isRunning = true;
            this.logic = logic;
            this.render = render;
        }),
        stopHybridLoop: vi.fn(),
    };
    const mode = new OdysseyMode({
        frameRateController,
        settingsManager: { get: () => ({ reducedMotion: true }) },
        soundManager: {
            sfxPlayer: {
                playLineClear: vi.fn(),
                playPerfectClear: vi.fn(),
                playDrop: vi.fn(),
                playLevelUp: vi.fn(),
                playGarbageSend: vi.fn(),
            },
        },
    });
    mode._getBoardScene = vi.fn(() => null);
    mode._hookInputs = vi.fn();
    mode._refreshNextQueue = vi.fn();
    mode._updateStats = vi.fn();
    mode._updateOdysseyHUD = vi.fn();
    mode._updateMinimap = vi.fn();
    mode._showGoalCompleteOverlay = vi.fn();
    mode._hideGoalCompleteOverlay = vi.fn();
    mode._setupVictoryLapInputs = vi.fn();
    mode._removeVictoryLapInputs = vi.fn();
    mode._showLevelResults = vi.fn(() => ui.promise);
    if (!renderFailure) mode._showLevelFailure = vi.fn(() => ui.promise);
    mode._syncSteamStats = vi.fn().mockResolvedValue();
    mode.returnToBoard = vi.fn().mockResolvedValue();
    if (!persistResults) {
        mode.odysseyState.completeLevel = vi.fn();
        mode.odysseyState.recordAttempt = vi.fn();
    }
    mode.currentLevelId = levelConfig.id;
    mode.currentLevelConfig = levelConfig;
    mode._levelSessionGeneration = 1;
    if (fixed) {
        window.location.search = '?fixedTick=1';
        mode._latchSimulationClock();
    }
    mode._createGameStateForLevel(levelConfig, 1, 1234);
    mode.isRunning = true;
    mode.isInBoardView = false;
    vi.spyOn(mode, 'completeLevel');
    vi.spyOn(mode, 'failLevel');
    return {
        mode, session: mode._activeLevelSession, ui, frameRateController,
    };
}

function prepareTerminalLock({ mode, session }, { blockedSpawn = false } = {}) {
    const { gameState } = session;
    const callbacks = mode._getPhysicsCallbacks(session);
    // Prepared geometry isolates the finish boundary, not an authored-start strategy.
    gameState.lockedPieces = [];
    rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
    markBoardDirty(gameState);
    gameState.simTimeMs = 1000;
    gameState.isSeeking = true;
    gameState.nextPieces = ['O', 'O'];
    callbacks.spawnPiece();
    expect(gameState.isGameOver).toBe(false);
    for (let step = 0; step < 4; step++) expect(move(gameState, -1)).toBe(true);

    if (blockedSpawn) {
        // A supported central column survives physics and blocks the next O,
        // while the current O can still lock on the floor at the left edge.
        gameState.lockedPieces.push({
            pieceId: ++gameState._pieceIdCounter,
            shapeKey: 'I',
            x: 4,
            y: 0,
            shape: Array.from({ length: gameState.boardGrid.length }, () => [1]),
        });
        rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
        markBoardDirty(gameState);
    }
    return callbacks;
}

async function resolveDeath(session, player, killer = null) {
    session.duel.multiplayer.lastAttackerIds[player] = killer;
    session.duel.markTopOut(player);
    session.duel.update(100, 16, {});
    await session.duel.transition;
}

function nextRound(session) {
    for (let frame = 0; frame < 18; frame++) {
        session.duel.update(1000 + frame * 50, 50, {});
    }
}

async function finishUi({ mode, ui }, success) {
    ui.resolve(success ? true : { choice: 'map', modal: { remove: vi.fn() } });
    const calls = success ? mode.completeLevel : mode.failLevel;
    await calls.mock.results[0].value;
}

async function finishFailureView({ mode }) {
    await vi.waitFor(() => expect(createFailureModal).toHaveBeenCalledOnce());
    const view = createFailureModal.mock.calls[0][0];
    view.onChoose('map');
    await mode.failLevel.mock.results[0].value;
    return view;
}

function observeOutcomes() {
    const emit = vi.spyOn(eventBus, 'emit');
    const outcomes = [EVENTS.ODYSSEY_GOAL_COMPLETE, EVENTS.ODYSSEY_VICTORY_LAP_END, EVENTS.ODYSSEY_LEVEL_FAILED];
    return () => emit.mock.calls.filter(([name]) => outcomes.includes(name));
}

describe('OdysseyMode gameplay objectives', () => {
    it('uses the same chain-wave wording on the map panel before entering an orb', () => {
        expect(formatOdysseyMapObjective({ type: 'combo', target: 18 }))
            .toBe('Trigger a chain of at least 18 waves');
    });

    it('stops legacy roof decisions after completion retires the attempt', async () => {
        const config = structuredClone(getLevelById(1));
        config.mechanics.baseMode = 'infinity';
        config.mechanics.board.rows = 40;
        config.victory.bonuses = [{ type: 'no-top-out' }];
        const harness = createMode(config);
        const { mode, session, frameRateController } = harness;
        session.gameState.board[0][0] = { color: '#ffffff' };
        session.hybridEngine.victoryEvaluator.onLineClear(20);
        mode._startGameLoop(session);
        frameRateController.render();
        await finishUi(harness, true);
        expect(session.gameState.isGameOver).toBe(false);
        expect(mode._showLevelResults).toHaveBeenCalledWith(expect.objectContaining({
            stars: 3, bonuses: [true],
        }), session);
    });

    it('reads the live deadline before accepting a goal between interval timer updates', async () => {
        const config = {
            ...getLevelById(1),
            victory: {
                ...getLevelById(1).victory,
                failure: { type: 'time', value: 1 },
            },
        };
        const harness = createMode(config);
        const { mode, session } = harness;
        mode.levelStartTime = 1000000;
        vi.spyOn(performance, 'now').mockReturnValue(1001001);
        session.hybridEngine.victoryEvaluator.onLineClear(20);
        session.hybridEngine.updateTime(0.9);
        mode._checkVictoryConditions(session);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).toHaveBeenCalledWith('time');
        await finishUi(harness, false);
    });

    beforeEach(() => {
        createFailureModal.mockClear();
        const storage = new Map();
        vi.stubGlobal('localStorage', {
            getItem: vi.fn((key) => storage.get(key) ?? null),
            setItem: vi.fn((key, value) => storage.set(key, String(value))),
            removeItem: vi.fn((key) => storage.delete(key)),
        });
        vi.stubGlobal('window', { location: { search: '' }, matchMedia: () => ({ matches: false }) });
        vi.stubGlobal('document', {
            body: { appendChild: vi.fn() },
            getElementById: vi.fn(() => null),
            querySelector: vi.fn(() => null),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('announces the Astral Weave orb goal once when its score settles without a victory lap', async () => {
        const harness = createMode(getLevelById(41));
        const { mode, session } = harness;
        const outcomes = observeOutcomes();
        expect(session.levelConfig).toMatchObject({ victoryLapPolicy: 'none', theme: { primary: 'astral-weave' } });
        session.gameState.score = session.levelConfig.victory.primary.target;
        session.gameState.isProcessingPhysics = true;
        mode._checkVictoryConditions(session);
        expect(outcomes()).toEqual([]);
        session.gameState.isProcessingPhysics = false;
        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);
        await finishUi(harness, true);
        expect(outcomes()).toEqual([[EVENTS.ODYSSEY_GOAL_COMPLETE, {
            levelId: 41, metrics: expect.objectContaining({ score: session.gameState.score }),
        }]]);
    });

    it.each(['goal', 'failure'])('drops a pending %s notification when its attempt is superseded', async (kind) => {
        const { mode, session } = createMode(getLevelById(41));
        const outcomes = observeOutcomes();
        const physics = deferred();
        session.gameState.latestPhysicsPromise = physics.promise;
        const ending = kind === 'goal' ? mode.completeLevel({}) : mode.failLevel('top-out');
        expect(session.retired).toBe(true);
        expect(outcomes()).toEqual([]);
        mode._retireLevelSession(session);
        physics.resolve();
        await ending;
        expect(outcomes()).toEqual([]);
    });

    it('completes no-lap solo goals after physics settles and persists a single completion', async () => {
        const harness = createMode();
        const { mode, session, frameRateController } = harness;
        mode._startGameLoop(session);
        const callbacks = mode._getPhysicsCallbacks(session);
        session.gameState.isProcessingPhysics = true;
        callbacks.onLineClear(20);
        frameRateController.render();

        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(session.hybridEngine.getMetrics().lines).toBe(20);

        session.gameState.score = 12000;
        session.gameState.isProcessingPhysics = false;
        frameRateController.render();
        frameRateController.render();

        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        expect(session.retired).toBe(true);
        expect(session.gameState.victoryLapActive).toBeFalsy();
        await finishUi(harness, true);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledTimes(1);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledWith(1, expect.objectContaining({
            score: 12000, lines: 20,
        }), { themeId: 'cinder-drift' });
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
        expect(mode._showLevelResults).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['several short chains', [2, 2, 2], 2],
        ['one deeper chain', [2, 3, 4, 5], 5],
    ])('persists the peak chain, rewards, and one attempt after %s', async (_label, waves, peak) => {
        const harness = createMode(getLevelById(1), { persistResults: true });
        const { mode, session } = harness;
        const callbacks = mode._getPhysicsCallbacks(session);
        // Exercise the live metric/result/save boundary; the callback sequence
        // is prepared input, not a claim about an authored-start playing strategy.
        for (const wave of waves) {
            callbacks.triggerCombo(wave);
            callbacks.triggerCascadeWave(wave);
        }
        for (let clear = 0; clear < 5; clear++) callbacks.onLineClear(4);
        session.gameState.score = 12000;
        session.hybridEngine.updateTime(40);
        expect(session.hybridEngine.getMetrics()).toMatchObject({
            combos: waves.length, maxCombo: peak, maxCascadeDepth: peak,
        });

        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);
        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        await finishUi(harness, true);

        expect(mode._showLevelResults).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            combo: peak, maxCascadeDepth: peak, stars: 3, bonuses: [true],
        }), session);
        const reloaded = new OdysseyStateManager();
        expect(reloaded.statistics).toMatchObject({
            totalAttempts: 1,
            highestCombo: peak,
            maxCascadeDepth: peak,
            totalLinesCleared: 20,
            totalScore: 12000,
            totalStars: 3,
        });
        expect(reloaded.getLevelCompletion(1)).toMatchObject({
            stars: 3, bestScore: 12000, bestTime: 40, completedBonuses: [true], attempts: 1,
        });
        expect(reloaded.isLevelUnlocked(2)).toBe(true);
    });

    it('arms finish controls even if a showcase chime cannot play', () => {
        const { mode, session } = createMode(getLevelById(32));
        const fault = new Error('device lost');
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        mode.deps.soundManager.sfxPlayer.playLevelUp.mockImplementationOnce(() => { throw fault; });
        mode._enterVictoryLap(session);
        mode._enterVictoryLap(session);
        expect(mode._setupVictoryLapInputs).toHaveBeenCalledOnce();
        expect(session.gameState.victoryLapActive).toBe(true);
        expect(console.warn).toHaveBeenCalledWith(expect.any(String), fault);
    });

    it('keeps authored showcase goals playable until the player finishes the victory lap', async () => {
        const harness = createMode(getLevelById(32));
        const { mode, session } = harness;
        for (let sequence = 0; sequence < session.levelConfig.victory.primary.target; sequence++) {
            session.hybridEngine.victoryEvaluator.onCascade(4);
        }
        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);

        expect(session.gameState.goalComplete).toBe(true);
        expect(session.gameState.victoryLapActive).toBe(true);
        expect(mode._showGoalCompleteOverlay).toHaveBeenCalledTimes(1);
        expect(mode.completeLevel).not.toHaveBeenCalled();

        mode._finishVictoryLap();
        await finishUi(harness, true);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledTimes(1);
    });

    it('accepts the Rainlit Streets goal at 200 seconds and preserves its showcase beyond the deadline', async () => {
        const harness = createMode(getLevelById(59));
        const { mode, session } = harness;
        mode.levelStartTime = 1000000;
        const now = vi.spyOn(performance, 'now').mockReturnValue(1200000);
        session.gameState.score = session.levelConfig.victory.primary.target;
        session.gameState.isProcessingPhysics = true;
        mode._checkVictoryConditions(session);
        expect(session.gameState.goalComplete).toBeFalsy();

        session.gameState.isProcessingPhysics = false;
        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);
        expect(session.gameState.goalComplete).toBe(true);
        expect(session.gameState.victoryLapActive).toBe(true);
        expect(mode._showGoalCompleteOverlay).toHaveBeenCalledTimes(1);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).not.toHaveBeenCalled();

        now.mockReturnValue(1311000);
        session.gameState.score += 5000;
        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);
        expect(session.hybridEngine.getMetrics().time).toBe(311);
        expect(session.gameState.victoryLapActive).toBe(true);
        expect(mode._showGoalCompleteOverlay).toHaveBeenCalledTimes(1);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).not.toHaveBeenCalled();
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();

        mode._finishVictoryLap();
        mode._finishVictoryLap();
        mode._checkVictoryConditions(session);
        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        await finishUi(harness, true);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledTimes(1);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledWith(59, expect.objectContaining({
            score: 75000, time: 311, stars: 1,
        }), { themeId: 'neon-district' });
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
        expect(mode._showLevelResults).toHaveBeenCalledTimes(1);
    });

    it('evaluates score after all cascade callbacks and includes the final bonus in results', async () => {
        const level = structuredClone(getLevelById(13));
        level.victory.primary.target = 1000;
        const harness = createMode(level);
        const { mode, session } = harness;
        const callbacks = mode._getPhysicsCallbacks(session);
        session.gameState.isProcessingPhysics = true;
        session.gameState.score = 800;
        callbacks.onLineClear(4);
        mode._checkVictoryConditions(session);
        session.gameState.score = 1300;
        callbacks.onPerfectClear(4, 500);
        mode._checkVictoryConditions(session);

        expect(mode.completeLevel).not.toHaveBeenCalled();
        session.gameState.isProcessingPhysics = false;
        mode._checkVictoryConditions(session);
        await finishUi(harness, true);
        expect(mode._showLevelResults).toHaveBeenCalledWith(expect.objectContaining({ score: 1300 }), session);
    });

    it('treats a timed board top-out as a top-out failure and records one attempt', async () => {
        const harness = createMode(getLevelById(50));
        const { mode, session } = harness;
        session.hybridEngine.updateTime(10);
        session.gameState.isGameOver = true;
        mode._checkVictoryConditions(session);
        await mode._handleGameOver(session);
        mode._checkVictoryConditions(session);

        expect(mode.failLevel).toHaveBeenCalledTimes(1);
        expect(mode.failLevel).toHaveBeenCalledWith('top-out');
        await finishUi(harness, false);
        expect(mode.odysseyState.recordAttempt).toHaveBeenCalledTimes(1);
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();
    });

    it('records a loss when the terminal lock reaches the score but its next spawn tops out', async () => {
        const harness = createMode(getLevelById(49), { renderFailure: true });
        const { mode, session, frameRateController } = harness;
        const callbacks = prepareTerminalLock(harness, { blockedSpawn: true });
        const { target } = session.levelConfig.victory.primary;
        session.gameState.score = target - 25;
        mode._startGameLoop(session);
        frameRateController.render();
        expect(mode.completeLevel).not.toHaveBeenCalled();

        expect(hardDrop(session.gameState, null, callbacks)).toBe(true);
        await session.gameState.latestPhysicsPromise;
        expect(session.gameState.score).toBe(target + 25);
        expect(session.hybridEngine.getMetrics()).toMatchObject({ piecesPlaced: 1, lines: 0 });
        expect(session.gameState.isGameOver).toBe(true);
        expect(session.gameState.goalComplete).toBeFalsy();
        expect(mode.failLevel).toHaveBeenCalledExactlyOnceWith('top-out');
        frameRateController.render();
        await mode._handleGameOver(session);

        expect(mode.failLevel).toHaveBeenCalledTimes(1);
        expect(mode.failLevel).toHaveBeenCalledWith('top-out');
        const view = await finishFailureView(harness);
        expect(view).toMatchObject({
            failureReason: 'top-out',
            metrics: { score: target + 25, piecesPlaced: 1, lines: 0 },
        });
        expect(view.levelConfig).toBe(session.levelConfig);
        expect(mode.odysseyState.recordAttempt).toHaveBeenCalledExactlyOnceWith(49);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();
    });

    it('builds the retry debrief from the drained attempt and freezes its clock at failure', async () => {
        const harness = createMode(getLevelById(50), { renderFailure: true });
        const { mode, session } = harness;
        const outcomes = observeOutcomes();
        const physics = deferred();
        session.hybridEngine.victoryEvaluator.onLineClear(12);
        session.hybridEngine.updateScore(100);
        session.hybridEngine.updateTime(10);
        session.gameState.score = 4300;
        // An in-flight lock may finish scoring after retirement, before the view opens.
        session.gameState.latestPhysicsPromise = physics.promise.then(() => {
            session.gameState.score = 4875;
        });
        mode.levelStartTime = 1000000;
        mode.levelPausedMs = 12000;
        mode._pauseStartedAt = 1040000;
        const now = vi.spyOn(performance, 'now').mockReturnValue(1047000);

        mode.failLevel('top-out');
        expect(session.retired).toBe(true);
        expect(outcomes()).toEqual([]);
        expect(createFailureModal).not.toHaveBeenCalled();
        expect(session.hybridEngine.getMetrics().time).toBe(28);

        // The retired session owns the debrief even if current-mode mirrors change.
        mode.currentLevelId = 1;
        mode.currentLevelConfig = getLevelById(1);
        mode.gameState = { score: 999999 };
        mode.hybridEngine = { getMetrics: () => ({ score: 999999, time: 999, lines: 999 }) };
        now.mockReturnValue(1070000);
        physics.resolve();
        const view = await finishFailureView(harness);
        expect(outcomes()).toEqual([[EVENTS.ODYSSEY_LEVEL_FAILED, { levelId: 50, reason: 'top-out' }]]);

        expect(view.levelConfig).toBe(session.levelConfig);
        expect(view).toMatchObject({
            failureReason: 'top-out',
            metrics: { score: 4875, time: 28, lines: 12 },
            includeLegacyResults: true,
        });
        expect(mode.odysseyState.recordAttempt).toHaveBeenCalledExactlyOnceWith(50);
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();
    });

    it('keeps the fixed simulation clock and unranked status in the retry debrief', async () => {
        const harness = createMode(getLevelById(2), { fixed: true, renderFailure: true });
        const { mode, session } = harness;
        session.hybridEngine.updateTime(17.5);
        mode.levelStartTime = 1000000;
        vi.spyOn(performance, 'now').mockReturnValue(1080000);

        mode.failLevel('time');
        const view = await finishFailureView(harness);

        expect(view).toMatchObject({
            failureReason: 'time',
            metrics: { time: 17.5 },
            includeLegacyResults: false,
        });
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
        expect(mode.odysseyState.completeLevel).not.toHaveBeenCalled();
    });

    it('completes once when the same score-crossing lock permits its next spawn', async () => {
        const harness = createMode(getLevelById(49));
        const { mode, session, frameRateController } = harness;
        const callbacks = prepareTerminalLock(harness);
        const { target } = session.levelConfig.victory.primary;
        session.gameState.score = target - 25;
        mode._startGameLoop(session);
        frameRateController.render();
        expect(mode.completeLevel).not.toHaveBeenCalled();

        expect(hardDrop(session.gameState, null, callbacks)).toBe(true);
        await session.gameState.latestPhysicsPromise;
        expect(session.gameState.score).toBe(target + 25);
        expect(session.hybridEngine.getMetrics()).toMatchObject({ piecesPlaced: 1, lines: 0 });
        expect(session.gameState.isGameOver).toBe(false);
        expect(session.gameState.currentPiece.shapeKey).toBe('O');
        frameRateController.render();
        frameRateController.render();

        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        await finishUi(harness, true);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledExactlyOnceWith(49, expect.objectContaining({
            score: target + 25, stars: 1, bonuses: [false],
        }), { themeId: 'fluid-dreams' });
        expect(mode.failLevel).not.toHaveBeenCalled();
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
    });

    it.each([55, 59])('preserves orb %i showcase rewards when a later real spawn tops out', async (levelId) => {
        const harness = createMode(getLevelById(levelId));
        const { mode, session, frameRateController } = harness;
        const outcomes = observeOutcomes();
        const { gameState, hybridEngine, levelConfig } = session;
        gameState.score = levelConfig.victory.primary.target;
        hybridEngine.updateTime(levelConfig.victory.failure.value - 1);
        mode._checkVictoryConditions(session);
        expect(gameState.goalComplete).toBe(true);
        expect(gameState.victoryLapActive).toBe(true);
        expect(mode.completeLevel).not.toHaveBeenCalled();

        // Synthetic prior achievements test retention, not mastery feasibility.
        const tier = levelConfig.stars.three;
        gameState.score = tier.score;
        for (let sequence = 0; sequence < tier.cascades; sequence++) {
            hybridEngine.victoryEvaluator.onCascade(tier.maxCascadeDepth);
        }
        hybridEngine.victoryEvaluator.onCombo(tier.maxCascadeDepth);
        hybridEngine.updateTime(levelConfig.victory.failure.value + 1);
        // Both capstones' extra goals are a chain and a cascade count, which this fixture supplies.
        const expectedBonuses = [true, true];
        expect(hybridEngine.calculateStars()).toBe(3);
        expect(hybridEngine.evaluateBonuses()).toEqual(expectedBonuses);
        mode._checkVictoryConditions(session);
        expect(mode.failLevel).not.toHaveBeenCalled();

        const callbacks = prepareTerminalLock(harness, { blockedSpawn: true });
        mode._startGameLoop(session);
        expect(hardDrop(gameState, null, callbacks)).toBe(true);
        await gameState.latestPhysicsPromise;
        expect(gameState.isGameOver).toBe(true);
        expect(gameState.victoryLapActive).toBe(false);
        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        frameRateController.render();
        await mode._handleGameOver(session);
        mode._finishVictoryLap();

        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        await finishUi(harness, true);
        expect(outcomes().map(([name]) => name)).toEqual([
            EVENTS.ODYSSEY_GOAL_COMPLETE, EVENTS.ODYSSEY_VICTORY_LAP_END,
        ]);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledExactlyOnceWith(levelId, expect.objectContaining({
            score: tier.score + 50,
            time: levelConfig.victory.failure.value + 1,
            stars: 3,
            bonuses: expectedBonuses,
            cascades: tier.cascades,
            maxCascadeDepth: tier.maxCascadeDepth,
        }), { themeId: levelConfig.theme.primary });
        expect(mode.failLevel).not.toHaveBeenCalled();
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
    });

    it('rejects a primary goal reached after its deadline and fences later callbacks', async () => {
        const harness = createMode(getLevelById(50));
        const { mode, session } = harness;
        const callbacks = mode._getPhysicsCallbacks(session);
        session.gameState.isProcessingPhysics = true;
        session.hybridEngine.updateTime(session.levelConfig.victory.failure.value + 0.01);
        callbacks.onLineClear(session.levelConfig.victory.primary.target);
        mode._checkVictoryConditions(session);
        expect(mode.failLevel).not.toHaveBeenCalled();

        session.gameState.isProcessingPhysics = false;
        mode._checkVictoryConditions(session);
        callbacks.onLineClear(4);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).toHaveBeenCalledWith('time');
        expect(session.hybridEngine.getMetrics().lines).toBe(session.levelConfig.victory.primary.target);
        await finishUi(harness, false);
        expect(mode.odysseyState.recordAttempt).toHaveBeenCalledTimes(1);
    });

    it('gives the rival the knockout for an unattacked top-out and restarts without ending the orb', async () => {
        const harness = createMode(getLevelById(5));
        const { mode, session } = harness;
        await mode._handleGameOver(session);
        session.duel.update(100, 16, {});
        await session.duel.transition;
        mode._checkVictoryConditions(session);

        // A duel has two players: a well that ends is the other's knockout, attacked or not.
        expect(session.duel.multiplayer.frags).toEqual([0, 1]);
        expect(session.duel.multiplayer.deaths).toEqual([1, 0]);
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).not.toHaveBeenCalled();

        nextRound(session);
        expect(session.duel.round).toBe(2);
        expect(session.gameState.isGameOver).toBe(false);
        expect(session.gameState.isAlive).toBe(true);
        expect(mode._hookInputs).toHaveBeenCalledTimes(1);
        session.duel.stop();
    });

    it('completes the duel only at three credited human knockouts and retains the match result', async () => {
        const harness = createMode(getLevelById(5));
        const { mode, session } = harness;
        const outcomes = observeOutcomes();
        for (let frag = 1; frag <= 3; frag++) {
            session.gameState.score = frag * 100;
            // Each completed round must settle before the next round can start.
            // eslint-disable-next-line no-await-in-loop
            await resolveDeath(session, 1, 0);
            mode._checkVictoryConditions(session);
            if (frag < 3) {
                expect(outcomes()).toEqual([]);
                expect(mode.completeLevel).not.toHaveBeenCalled();
                expect(mode.failLevel).not.toHaveBeenCalled();
                nextRound(session);
            }
        }
        mode._checkVictoryConditions(session);
        expect(mode.completeLevel).toHaveBeenCalledTimes(1);
        await finishUi(harness, true);
        expect(outcomes()).toEqual([[EVENTS.ODYSSEY_GOAL_COMPLETE, expect.objectContaining({ levelId: 5 })]]);

        const result = mode._showLevelResults.mock.calls[0][0];
        expect(result).toMatchObject({
            score: 600,
            stars: 3,
            duel: {
                playerFrags: 3, botFrags: 0, targetFrags: 3, deaths: 0, difficulty: 1,
            },
        });
        expect(result.duel.botGrid).toBeUndefined();
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledTimes(1);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledWith(5, result, { themeId: 'pyrestorm' });
        expect(mode.odysseyState.recordAttempt).not.toHaveBeenCalled();
    });

    it.each([false, true])('fails a duel at the rival target, with simultaneous third knockouts draw=%s', async (draw) => {
        const harness = createMode(getLevelById(5));
        const { mode, session } = harness;
        const outcomes = observeOutcomes();
        session.duel.multiplayer.frags = draw ? [2, 2] : [0, 2];
        session.duel.multiplayer.lastAttackerIds = [1, draw ? 0 : null];
        await mode._handleGameOver(session);
        if (draw) session.duel.markTopOut(1);
        session.duel.update(100, 16, {});
        await session.duel.transition;
        mode._checkVictoryConditions(session);
        mode._checkVictoryConditions(session);

        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(mode.failLevel).toHaveBeenCalledTimes(1);
        expect(mode.failLevel).toHaveBeenCalledWith(draw ? 'draw' : 'bot');
        await finishUi(harness, false);
        expect(outcomes()).toEqual([[EVENTS.ODYSSEY_LEVEL_FAILED, { levelId: 5, reason: draw ? 'draw' : 'bot' }]]);
        expect(mode.odysseyState.recordAttempt).toHaveBeenCalledTimes(1);
        expect(mode._showLevelFailure).toHaveBeenCalledWith(draw ? 'draw' : 'bot', session);
        expect(session.duel.getResult().botFrags).toBe(3);
    });

    it('uses legacy timing for a requested fixed-tick duel and preserves the fixed clock for the next solo orb', () => {
        const { mode, session, frameRateController } = createMode(getLevelById(5), { fixed: true });
        expect(mode._activationSimulationClock).toBe(DEMO_FIXED_SIMULATION_CLOCK);
        expect(session.simulationClock).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        mode._startGameLoop(session);
        expect(frameRateController.startHybridLoop).toHaveBeenCalledTimes(1);
        expect(mode._fixedTickLoop).toBeNull();

        mode._retireLevelSession(session);
        const solo = getLevelById(2);
        mode.currentLevelId = solo.id;
        mode.currentLevelConfig = solo;
        window.location.search = '?fixedTick=0';
        mode._createGameStateForLevel(solo, 2, 1234);

        expect(mode._fixedTickEnabled).toBe(true);
        expect(mode._activeLevelSession.simulationClock).toBe(DEMO_FIXED_SIMULATION_CLOCK);
        expect(mode._activeLevelSession.gameState.rngDescriptor).toBeTruthy();
    });
});

describe('An orb\'s ending', () => {
    function reachShowcaseGoal() {
        const harness = createMode(getLevelById(32));
        const { mode, session } = harness;
        for (let sequence = 0; sequence < session.levelConfig.victory.primary.target; sequence++) {
            session.hybridEngine.victoryEvaluator.onCascade(4);
        }
        mode._checkVictoryConditions(session);
        expect(session.gameState.victoryLapActive).toBe(true);
        return harness;
    }

    it('waits for a cascade under way before Finish ends the orb, so its waves count', async () => {
        const harness = reachShowcaseGoal();
        const { mode, session } = harness;
        const cascade = deferred();
        session.gameState.isProcessingPhysics = true;
        session.gameState.latestPhysicsPromise = cascade.promise;

        mode._finishVictoryLap();
        mode._finishVictoryLap(); // a second press while waiting changes nothing
        expect(mode.completeLevel).not.toHaveBeenCalled();
        expect(session.gameState.victoryLapActive).toBe(true);

        session.gameState.isProcessingPhysics = false;
        session.gameState.latestPhysicsPromise = null;
        cascade.resolve();
        await vi.waitFor(() => expect(mode.completeLevel).toHaveBeenCalledOnce());
        await finishUi(harness, true);
        expect(mode.odysseyState.completeLevel).toHaveBeenCalledTimes(1);
    });

    it('takes the showcase banner and its Finish keys away with the attempt (Retry)', () => {
        const { mode, session } = reachShowcaseGoal();
        mode._hideGoalCompleteOverlay.mockClear();
        mode._removeVictoryLapInputs.mockClear();

        mode._retireLevelSession(session);

        expect(mode._hideGoalCompleteOverlay).toHaveBeenCalledOnce();
        expect(mode._removeVictoryLapInputs).toHaveBeenCalledOnce();
    });

    it('goes back to the map when ending the orb throws, instead of freezing the well', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { mode } = createMode();
        mode._failLevel = vi.fn().mockRejectedValue(new Error('save failed'));

        await expect(mode.failLevel('top-out')).resolves.toBeUndefined();
        expect(mode.returnToBoard).toHaveBeenCalledOnce();

        const returnToBoard = vi.fn().mockRejectedValue(new Error('map gone'));
        await expect(settleOdysseyLevelEnd({ returnToBoard }, Promise.reject(new Error('x')))).resolves.toBeUndefined();
        expect(returnToBoard).toHaveBeenCalledOnce();
        await expect(settleOdysseyLevelEnd({ returnToBoard }, Promise.resolve('done'))).resolves.toBe('done');
        expect(error).toHaveBeenCalled();
    });

    describe('leaving a showcase lap with the goal met', () => {
        beforeEach(() => {
            const values = new Map();
            vi.stubGlobal('localStorage', {
                getItem: (key) => values.get(key) ?? null,
                setItem: (key, value) => values.set(key, String(value)),
                removeItem: (key) => values.delete(key),
            });
            vi.stubGlobal('window', {
                location: { search: '' },
                matchMedia: () => ({ matches: false }),
                addEventListener: () => {},
                removeEventListener: () => {},
                dispatchEvent: () => {},
            });
            vi.stubGlobal('document', {
                hidden: false,
                body: { classList: { add() {}, remove() {}, contains: () => false } },
                getElementById: () => null,
                querySelector: () => null,
                querySelectorAll: () => [],
                createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, remove() {} }),
            });
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        function reachGoalWithSaves(options = {}) {
            const harness = createMode(getLevelById(32), { persistResults: true, ...options });
            const { mode, session } = harness;
            mode.isActive = true;
            for (let sequence = 0; sequence < session.levelConfig.victory.primary.target; sequence++) {
                session.hybridEngine.victoryEvaluator.onCascade(4);
            }
            mode._checkVictoryConditions(session);
            expect(session.gameState.victoryLapActive).toBe(true);
            return harness;
        }

        it.each(['map', 'retry'])('ends the orb as Finish does from the pause sheet (%s)', async (action) => {
            const harness = reachGoalWithSaves();
            const { mode } = harness;
            const restart = vi.spyOn(mode, '_restartLevelInPlace').mockResolvedValue();

            expect(handleOdysseyPauseAction(mode, { action })).toBe(true);
            await vi.waitFor(() => expect(mode._showLevelResults).toHaveBeenCalledOnce());
            await finishUi(harness, true);

            expect(mode.completeLevel).toHaveBeenCalledOnce();
            expect(mode.odysseyState.isLevelCompleted(32)).toBe(true);
            expect(mode.odysseyState.isLevelUnlocked(33)).toBe(true);
            expect(restart).not.toHaveBeenCalled();
        });

        it('leaves the pause sheet alone before the goal is met', () => {
            const { mode } = createMode(getLevelById(32), { persistResults: true });
            mode.isActive = true;
            const restart = vi.spyOn(mode, '_restartLevelInPlace').mockResolvedValue();

            expect(handleOdysseyPauseAction(mode, { action: 'retry' })).toBe(true);

            expect(restart).toHaveBeenCalledOnce();
            expect(mode.completeLevel).not.toHaveBeenCalled();
        });

        it('keeps the clear when the player goes to the main menu or closes the game', async () => {
            const { mode, session } = reachGoalWithSaves();

            await mode.onStop();

            expect(mode.odysseyState.isLevelCompleted(32)).toBe(true);
            expect(mode.odysseyState.isLevelUnlocked(33)).toBe(true);
            expect(session.gameState.victoryLapActive).toBe(false);
            expect(mode._showLevelResults).not.toHaveBeenCalled();
            expect(mode._syncSteamStats).toHaveBeenCalledOnce();
        });

        it('waits for a cascade under way, so its waves count toward the saved stars', async () => {
            const { mode, session } = reachGoalWithSaves();
            const cascade = deferred();
            session.gameState.isProcessingPhysics = true;
            session.gameState.latestPhysicsPromise = cascade.promise;

            const stop = mode.onStop();
            await Promise.resolve();
            expect(mode.odysseyState.isLevelCompleted(32)).toBe(false);

            session.gameState.isProcessingPhysics = false;
            session.gameState.latestPhysicsPromise = null;
            cascade.resolve();
            await stop;

            expect(mode.odysseyState.isLevelCompleted(32)).toBe(true);
        });

        it('banks a real second wave during exit without effects or spawning', async () => {
            const { mode, session } = createMode(getLevelById(32), { persistResults: true });
            const { gameState: board, hybridEngine, levelConfig } = session;
            mode.isActive = true;
            board.isPaused = false;
            board.isSeeking = true;
            board.simTimeMs = 1000;
            board.lockedPieces = [];
            rebuildBoardGridFromPieces(board.lockedPieces, board.boardGrid);
            hybridEngine.seedOpeningRows(getLevelById(2).mechanics.board.opening);
            const callbacks = mode._getPhysicsCallbacks(session);
            for (let i = 1; i < levelConfig.stars.two.cascades; i++) callbacks.triggerCascadeWave(2);
            mode._checkVictoryConditions();
            expect(board.victoryLapActive).toBe(true);
            board.nextPieces = ['I', 'O', 'O', 'O'];
            callbacks.spawnPiece();
            expect(rotate(board, 'right')).toBe(true);
            for (let i = 0; i < 10 && move(board, 1); i++) { /* right wall */ }
            hardDrop(board, null, callbacks);
            expect(board.isProcessingPhysics).toBe(true);
            const { piecesPlaced } = board;
            const sound = mode.deps.soundManager.sfxPlayer.playLineClear;
            sound.mockClear();
            await mode.onStop();
            expect(board.lines).toBe(2);
            expect(board.piecesPlaced).toBe(piecesPlaced);
            expect(sound).not.toHaveBeenCalled();
            expect(mode._showLevelResults).not.toHaveBeenCalled();
            expect(mode._syncSteamStats).toHaveBeenCalledOnce();
            expect(mode._syncSteamStats.mock.calls[0][0]).toMatchObject({
                lines: 2, cascades: 18, stars: 2, score: 1380,
            });
            expect(mode.odysseyState.getLevelCompletion(32).stars).toBe(2);
            callbacks.triggerCascadeWave(2);
            callbacks.onLineClear(4);
            expect(hybridEngine.getMetrics()).toMatchObject({ lines: 2, cascades: 18 });
        });

        it.each([39, 58])('stops the survival clock before draining the last lock on orb %i', async (id) => {
            const { mode, session } = createMode(getLevelById(id), { persistResults: true });
            mode.isActive = true;
            const exitTime = session.levelConfig.stars.two.survived - 0.25;
            mode.levelStartTime = 1000;
            const atExit = mode.levelStartTime + exitTime * 1000;
            const now = vi.spyOn(performance, 'now').mockReturnValue(atExit);
            mode._checkVictoryConditions();
            expect(session.gameState.victoryLapActive).toBe(true);
            const physics = deferred();
            session.gameState.isProcessingPhysics = true;
            session.gameState.latestPhysicsPromise = physics.promise;
            const stopping = mode.onStop();
            now.mockReturnValue(atExit + 500);
            physics.resolve();
            await stopping;
            expect(session.hybridEngine.getMetrics().time).toBe(exitTime);
            expect(mode.odysseyState.getLevelCompletion(id).stars).toBe(1);
        });

        it.each([0, 2, 4])('saves Finish exactly once when leaving %i microtasks later', async (delay) => {
            const { mode } = reachGoalWithSaves();
            const save = vi.spyOn(mode.odysseyState, 'completeLevel');
            mode._finishVictoryLap();
            const finishing = mode.completeLevel.mock.results[0].value;
            if (delay) {
                // Step across the physics drain, including the first yield after the local save.
                await Array.from({ length: delay - 1 }).reduce((tick) => tick.then(() => {}), Promise.resolve());
            }
            await Promise.all([mode.onStop(), mode.onStop(), finishing]);
            expect(save).toHaveBeenCalledOnce();
            expect(mode.odysseyState.isLevelUnlocked(33)).toBe(true);
            expect(mode._syncSteamStats).toHaveBeenCalledOnce();
            expect(mode._showLevelResults).not.toHaveBeenCalled();
            expect(mode._orbJustCleared).toBeFalsy();
        });

        it('keeps Finish if a lap-end listener leaves the mode immediately', async () => {
            const { mode } = reachGoalWithSaves();
            const stop = vi.fn(() => mode.onStop());
            const off = eventBus.on(EVENTS.ODYSSEY_VICTORY_LAP_END, stop);
            try {
                mode._finishVictoryLap();
                await stop.mock.results[0].value;
                expect(mode.odysseyState.isLevelCompleted(32)).toBe(true);
                expect(mode._syncSteamStats).toHaveBeenCalledOnce();
                expect(mode._showLevelResults).not.toHaveBeenCalled();
            } finally {
                off();
            }
        });

        it('keeps the result of a no-lap win when leaving before the drain finishes', async () => {
            const { mode } = createMode(getLevelById(1), { persistResults: true });
            mode.isActive = true;
            const finishing = mode.completeLevel({ score: 3210 });
            await mode.onStop();
            await finishing;
            expect(mode.odysseyState.isLevelCompleted(1)).toBe(true);
            expect(mode._syncSteamStats.mock.calls[0][0].score).toBe(3210);
            expect(mode._showLevelResults).not.toHaveBeenCalled();
        });

        it('keeps an unranked Finish unranked through an immediate exit', async () => {
            const { mode } = reachGoalWithSaves({ fixed: true });
            const save = vi.spyOn(mode.odysseyState, 'completeLevel');
            mode._finishVictoryLap();
            await mode.onStop();
            await mode.completeLevel.mock.results[0].value;
            expect(save).not.toHaveBeenCalled();
            expect(mode._syncSteamStats).not.toHaveBeenCalled();
        });

        it('saves one clear when Finish already ended the orb', async () => {
            const harness = reachGoalWithSaves();
            const { mode } = harness;
            const save = vi.spyOn(mode.odysseyState, 'completeLevel');

            mode._finishVictoryLap();
            await vi.waitFor(() => expect(mode._showLevelResults).toHaveBeenCalledOnce());
            await mode.onStop();

            expect(save).toHaveBeenCalledOnce();
        });

        it('saves nothing when the player leaves before the goal is met', async () => {
            const { mode } = createMode(getLevelById(32), { persistResults: true });
            mode.isActive = true;
            const save = vi.spyOn(mode.odysseyState, 'completeLevel');

            await mode.onStop();

            expect(save).not.toHaveBeenCalled();
        });

        it('saves nothing from an unranked simulation clock', async () => {
            const { mode } = reachGoalWithSaves({ fixed: true });
            const save = vi.spyOn(mode.odysseyState, 'completeLevel');

            await mode.onStop();

            expect(save).not.toHaveBeenCalled();
        });

        it('lets the player leave even when the save fails', async () => {
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { mode } = reachGoalWithSaves();
            mode.odysseyState.completeLevel = vi.fn(() => { throw new Error('disk full'); });

            await expect(mode.onStop()).resolves.toBeUndefined();

            expect(error).toHaveBeenCalled();
        });
    });

    describe('Still Air on a speed ramp', () => {
        it('holds the slow pace against the ramp, frame after frame', () => {
            const harness = createMode(getLevelById(39));
            const { mode, session, frameRateController } = harness;
            mode.levelStartTime = performance.now() - 60000;
            mode.levelPausedMs = 0;
            mode._pauseStartedAt = null;
            mode._startGameLoop(session);
            session.hybridEngine.updateTime(60);
            const ramped = session.gameState.dropInterval;
            expect(ramped).toBeLessThan(500);

            beginOdysseyStillAir(session, mode._elapsedLevelMs());
            for (let frame = 0; frame < 3; frame += 1) {
                frameRateController.render();
                expect(session.gameState.dropInterval).toBeGreaterThanOrEqual(1500);
            }
        });

        it('gives the pace back to the ramp when it ends', () => {
            const harness = createMode(getLevelById(39));
            const { mode, session, frameRateController } = harness;
            mode.levelStartTime = performance.now() - 60000;
            mode.levelPausedMs = 0;
            mode._pauseStartedAt = null;
            mode._startGameLoop(session);
            session.hybridEngine.updateTime(60);

            beginOdysseyStillAir(session, mode._elapsedLevelMs());
            frameRateController.render();
            session.charms.stillAir.until = 0;
            frameRateController.render();
            frameRateController.render();

            expect(session.charms.stillAir).toBeNull();
            expect(session.gameState.dropInterval).toBeLessThan(500);
        });
    });

    describe('a dig orb and the charms', () => {
        const DIG_ORBS = [8, 21, 42];

        beforeEach(() => {
            const values = new Map();
            vi.stubGlobal('localStorage', {
                getItem: (key) => values.get(key) ?? null,
                setItem: (key, value) => values.set(key, String(value)),
                removeItem: (key) => values.delete(key),
            });
            vi.stubGlobal('window', {
                location: { search: '' },
                matchMedia: () => ({ matches: false }),
                addEventListener: () => {},
                removeEventListener: () => {},
                dispatchEvent: () => {},
            });
            vi.stubGlobal('document', {
                hidden: false,
                body: { classList: { add() {}, remove() {}, contains: () => false }, appendChild: vi.fn() },
                getElementById: () => null,
                querySelector: () => null,
                querySelectorAll: () => [],
                createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, remove() {} }),
                addEventListener: () => {},
                removeEventListener: () => {},
            });
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        function orb(levelId) {
            const harness = createMode(getLevelById(levelId), { persistResults: true });
            const { mode } = harness;
            mode.isActive = true;
            mode.levelRunStarted = true;
            mode.levelStartTime = performance.now();
            return harness;
        }

        /** Four cells standing on the rubble, as a player's stack would. */
        function stackOnRubble({ gameState }) {
            const top = topRubbleRow(gameState.boardGrid);
            gameState.lockedPieces.push({
                pieceId: 9001, shapeKey: 'I', color: '#fff', x: 0, y: top - 4, shape: [[1], [1], [1], [1]],
            });
            rebuildBoardGridFromPieces(gameState.lockedPieces, gameState.boardGrid);
            markBoardDirty(gameState);
            return top;
        }

        const giveCharm = (mode, charmId) => addOdysseyCharm(mode.odysseyState.charms, charmId);
        const rowsAbove = (grid, top) => grid.slice(0, top).flat().filter(Boolean).length;

        it.each(DIG_ORBS)('orb %i is a dig', (levelId) => {
            expect(getLevelById(levelId).victory.primary.type).toBe('rubble');
        });

        it.each(DIG_ORBS)('Hearth on orb %i saves the attempt and leaves the rubble', async (levelId) => {
            const { mode, session } = orb(levelId);
            const { gameState } = session;
            const rubble = countRubbleRows(gameState.boardGrid);
            expect(rubble).toBeGreaterThan(0);
            const top = stackOnRubble(session);
            session.charms.hearthArmed = true;

            gameState.isGameOver = true; // spawnPiece's top-out
            await mode._handleGameOver(session);
            mode._checkVictoryConditions(session);

            expect(mode.completeLevel).not.toHaveBeenCalled();
            expect(mode.failLevel).not.toHaveBeenCalled();
            expect(gameState.isGameOver).toBe(false);
            expect(countRubbleRows(gameState.boardGrid)).toBe(rubble);
            expect(rowsAbove(gameState.boardGrid, top)).toBe(0);
            expect(session.hybridEngine.getMetrics().rubbleCleared).toBe(0);
        });

        it('Tide sweeps the stack on the rubble, never the rubble', () => {
            const { mode, session } = orb(8);
            const { gameState } = session;
            const top = stackOnRubble(session);
            giveCharm(mode, 'tide');

            expect(activateOdysseyCharm(mode, 'tide').ok).toBe(true);
            mode._checkVictoryConditions(session);

            expect(rowsAbove(gameState.boardGrid, top)).toBe(0);
            expect(countRubbleRows(gameState.boardGrid)).toBe(6);
            expect(session.hybridEngine.getMetrics().rubbleCleared).toBe(0);
            expect(mode.completeLevel).not.toHaveBeenCalled();
        });

        it('refuses Tide over bare rubble, at no cost', () => {
            const { mode, session } = orb(8);
            giveCharm(mode, 'tide');
            const before = mode.odysseyState.getCharmCount('tide');

            const press = activateOdysseyCharm(mode, 'tide');

            expect(press).toMatchObject({ ok: false, reason: 'empty-floor' });
            expect(mode.odysseyState.getCharmCount('tide')).toBe(before);
            expect(countRubbleRows(session.gameState.boardGrid)).toBe(6);
        });

        it('leaves the goal reachable: the rubble is all still there to dig', async () => {
            const { mode, session } = orb(8);
            stackOnRubble(session);
            session.charms.hearthArmed = true;
            session.gameState.isGameOver = true;
            await mode._handleGameOver(session);

            const metrics = session.hybridEngine.getMetrics();

            expect(metrics.rubbleLeft).toBe(6);
            expect(metrics.rubbleLeft + metrics.rubbleCleared).toBeGreaterThanOrEqual(6);
        });

        it('keeps Tide and Hearth as they were on an orb that does not ask for digging', async () => {
            const levelId = Array.from({ length: 60 }, (_, index) => index + 1).find((id) => {
                const level = getLevelById(id);
                return level?.mechanics?.board?.startingRows > 0 && level.victory.primary.type === 'lines'
                    && !level.mechanics.versus;
            });
            const { mode, session } = orb(levelId);
            const { gameState } = session;
            const rubble = countRubbleRows(gameState.boardGrid);
            expect(rubble).toBeGreaterThan(0);
            session.charms.hearthArmed = true;

            gameState.isGameOver = true;
            await mode._handleGameOver(session);

            expect(countRubbleRows(gameState.boardGrid)).toBe(0);
            expect(gameState.lockedPieces).toEqual([]);
        });
    });
});
