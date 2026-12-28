import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { readFileSync } from 'node:fs';
import { STEAM_LEADERBOARDS } from '../../src/core/steam/steam-config.js';

const moduleMocks = vi.hoisted(() => ({
    incrementStat: vi.fn(),
    setStatMax: vi.fn(),
    showGameOverModal: vi.fn(),
    spawnPiece: vi.fn(),
    uploadScore: vi.fn(),
}));

vi.mock('../../src/core/game.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        spawnPiece: moduleMocks.spawnPiece,
    };
});

vi.mock('../../src/rendering/phaser/board-juice.js', () => ({
    BoardJuice: function BoardJuice() {},
}));

vi.mock('../../src/ui/infinity/InfinityMinimap.js', () => {
    function InfinityMinimap() {
        this.container = { addEventListener: vi.fn() };
    }
    InfinityMinimap.prototype.destroy = vi.fn();
    InfinityMinimap.prototype.hide = vi.fn();
    InfinityMinimap.prototype.onPause = vi.fn();
    InfinityMinimap.prototype.onUnpause = vi.fn();
    InfinityMinimap.prototype.show = vi.fn();
    InfinityMinimap.prototype.update = vi.fn();
    return { InfinityMinimap };
});

vi.mock('../../src/ui/infinity/InfinityHUD.js', () => {
    function InfinityHUD() {}
    InfinityHUD.prototype.destroy = vi.fn();
    InfinityHUD.prototype.hide = vi.fn();
    InfinityHUD.prototype.show = vi.fn();
    InfinityHUD.prototype.update = vi.fn();
    return { InfinityHUD };
});

vi.mock('../../src/ui/modals.js', () => ({
    showGameOverModal: moduleMocks.showGameOverModal,
}));

vi.mock('../../src/core/steam/steam-service.js', () => ({
    default: {
        incrementStat: moduleMocks.incrementStat,
        setStatMax: moduleMocks.setStatMax,
        uploadScore: moduleMocks.uploadScore,
    },
}));

const {
    DEMO_FIXED_SIMULATION_CLOCK,
    DEMO_LEGACY_SIMULATION_CLOCK,
} = await import('../../src/core/demo/DemoRecorder.js');
const { eventBus, EVENTS } = await import('../../src/events/event-bus.js');
const { InfinityMode } = await import('../../src/core/game-modes/InfinityMode.js');
const {
    canWriteLegacySimulationResults,
    canWriteLegacySinglePlayerResults,
} = await import('../../src/core/game-modes/single-player-result-compatibility.js');

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, reject, resolve };
}

function createMode() {
    const highScoreManager = {
        addScore: vi.fn().mockResolvedValue(undefined),
    };
    const frameRateController = {
        isRunning: false,
        pauseHybridLoop: vi.fn(),
        resumeHybridLoop: vi.fn(),
        stopHybridLoop: vi.fn(function stopHybridLoop() {
            this.isRunning = false;
        }),
    };
    const mode = new InfinityMode({
        frameRateController,
        highScoreManager,
        modalManager: {},
        phaserGame: null,
        settingsManager: {
            get: vi.fn(() => ({ effectQuality: 'high' })),
        },
        soundManager: {
            sfxPlayer: {
                playMove: vi.fn(),
                playRotate: vi.fn(),
            },
        },
    });
    mode.isActive = true;

    // Keep these tests on lifecycle and result ownership. Infinity's visual,
    // input, and loop behavior have their own contracts and are unchanged.
    mode._applyInfinityLayout = vi.fn();
    mode._startAscent = vi.fn();
    mode._initBoardJuice = vi.fn();
    mode._preparePhaserScene = vi.fn(() => {
        mode.physicsCallbacks = null;
    });
    mode._refreshNextQueue = vi.fn();
    mode._startGameLoop = vi.fn();
    mode._updateStats = vi.fn();

    return { frameRateController, highScoreManager, mode };
}

async function startSession(mode, options) {
    await mode.onStart(options);
    return mode._activeSession;
}

describe('Infinity captured-session lifecycle and result compatibility', () => {
    beforeEach(() => {
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        vi.stubGlobal('document', {
            getElementById: vi.fn(() => null),
            querySelector: vi.fn(() => null),
        });
        vi.stubGlobal('window', {
            dispatchEvent: vi.fn(),
            move: undefined,
            rotate: undefined,
        });
        vi.stubGlobal('CustomEvent', function CustomEvent(type, options) {
            this.type = type;
            this.detail = options?.detail;
        });
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});

        moduleMocks.incrementStat.mockResolvedValue(undefined);
        moduleMocks.setStatMax.mockResolvedValue(undefined);
        moduleMocks.showGameOverModal.mockResolvedValue(true);
        moduleMocks.spawnPiece.mockReturnValue(undefined);
        moduleMocks.uploadScore.mockResolvedValue(undefined);
    });

    afterEach(() => {
        Object.values(moduleMocks).forEach((mock) => mock.mockReset());
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('generalizes the fail-closed clock policy without breaking the Single export', () => {
        expect(canWriteLegacySimulationResults(DEMO_LEGACY_SIMULATION_CLOCK)).toBe(true);
        expect(canWriteLegacySimulationResults(DEMO_FIXED_SIMULATION_CLOCK)).toBe(false);
        expect(canWriteLegacySimulationResults('future-clock-v3')).toBe(false);
        expect(canWriteLegacySimulationResults(undefined)).toBe(false);

        expect(canWriteLegacySinglePlayerResults(DEMO_LEGACY_SIMULATION_CLOCK)).toBe(true);
        expect(canWriteLegacySinglePlayerResults(DEMO_FIXED_SIMULATION_CLOCK)).toBe(false);
    });

    it('invalidates synchronously and publishes one exact frozen stopped bundle', async () => {
        const { frameRateController, mode } = createMode();
        const session = await startSession(mode);
        const physics = createDeferred();
        session.gameState.animationId = 91;
        session.gameState.latestPhysicsPromise = physics.promise;
        session.gameState.isProcessingPhysics = true;
        frameRateController.isRunning = true;

        const firstStop = mode.onStop();
        const repeatedStop = mode.onStop();

        expect(repeatedStop).toBe(firstStop);
        expect(mode.isRunning).toBe(false);
        expect(session.gameState.isGameOver).toBe(true);
        expect(session.gameState.isStopped).toBe(true);
        expect(session.gameState.animationId).toBeNull();
        expect(cancelAnimationFrame).toHaveBeenCalledWith(91);
        expect(frameRateController.stopHybridLoop).toHaveBeenCalledOnce();

        physics.resolve();
        const stoppedSession = await firstStop;

        expect(Object.keys(stoppedSession).sort()).toEqual([
            'gameState',
            'generation',
            'rngDescriptor',
            'simulationClock',
        ]);
        expect(stoppedSession).toEqual({
            gameState: session.gameState,
            generation: session.generation,
            rngDescriptor: session.rngDescriptor,
            simulationClock: DEMO_LEGACY_SIMULATION_CLOCK,
        });
        expect(Object.isFrozen(stoppedSession)).toBe(true);
        expect(mode._stoppedSession).toBe(stoppedSession);
        expect(await mode.onStop()).toBe(stoppedSession);
    });

    it('serializes a replacement session behind captured physics teardown', async () => {
        const { mode } = createMode();
        const firstSession = await startSession(mode);
        const physics = createDeferred();
        firstSession.gameState.latestPhysicsPromise = physics.promise;
        firstSession.gameState.isProcessingPhysics = true;

        const stop = mode.onStop();
        const restart = mode.onStart();
        await Promise.resolve();

        expect(mode.gameState).toBe(firstSession.gameState);
        expect(mode._sessionGeneration).toBe(1);

        physics.resolve();
        const stoppedSession = await stop;
        await restart;

        expect(stoppedSession.gameState).toBe(firstSession.gameState);
        expect(firstSession.gameState.latestPhysicsPromise).toBeNull();
        expect(firstSession.gameState.isProcessingPhysics).toBe(false);
        expect(mode.gameState).not.toBe(firstSession.gameState);
        expect(mode._activeSession).toMatchObject({
            gameState: mode.gameState,
            generation: 2,
        });
    });

    it.each([false, true])('retires the hidden board after stop unless reused (%s)', async (reused) => {
        const { mode } = createMode();
        const { gameState } = await startSession(mode);
        const scene = { gameState, setWellStyle: vi.fn(), scene: { stop: vi.fn() } };
        mode.boardScene = scene;
        mode.deps.phaserGame = { scene: { getScene: () => scene } };
        await mode.onStop();
        // The results still own the well until we actually leave Infinity.
        expect(scene.scene.stop).not.toHaveBeenCalled();
        if (reused) scene.gameState = {};
        await mode.onDeactivate();
        expect(scene.scene.stop).toHaveBeenCalledTimes(reused ? 0 : 1);
        if (!reused) expect(scene.setWellStyle).toHaveBeenCalledWith(false);
        else expect(scene.setWellStyle).not.toHaveBeenCalled();
    });

    it('drains captured physics before deactivation clears the state', async () => {
        const { mode } = createMode();
        const session = await startSession(mode);
        const physics = createDeferred();
        session.gameState.latestPhysicsPromise = physics.promise;
        session.gameState.isProcessingPhysics = true;

        const stop = mode.onStop();
        const deactivation = mode.onDeactivate();

        expect(mode.isActive).toBe(false);
        expect(mode.gameState).toBe(session.gameState);

        physics.resolve();
        const stoppedSession = await stop;
        await deactivation;

        expect(stoppedSession.gameState).toBe(session.gameState);
        expect(session.gameState.latestPhysicsPromise).toBeNull();
        expect(session.gameState.isProcessingPhysics).toBe(false);
        expect(mode.gameState).toBeNull();
        expect(await mode.onStop()).toBe(stoppedSession);
    });

    it('does not leave a zombie running flag when deactivation lands during base start', async () => {
        const { mode } = createMode();

        const start = mode.onStart();
        expect(mode.isRunning).toBe(true);
        const deactivate = mode.onDeactivate();

        await Promise.all([start, deactivate]);

        expect(mode.isActive).toBe(false);
        expect(mode.isRunning).toBe(false);
        expect(mode.gameState).toBeNull();
        expect(mode._activeSession).toBeNull();
        expect(mode._sessionGeneration).toBe(0);
    });

    it('fences every old physics write plus spawn/game-over callbacks by generation', async () => {
        const { highScoreManager, mode } = createMode();
        const firstSession = await startSession(mode);
        firstSession.gameState.hitStopRemaining = 0;
        firstSession.gameState.comboState.depth = 9;
        firstSession.gameState.comboState.complexity = 4;
        firstSession.gameState.infinityStats.maxComboDepth = 0;
        firstSession.gameState.infinityStats.maxComboComplexity = 0;
        const initialSpawn = moduleMocks.spawnPiece.mock.calls[0];
        const oldRefresh = initialSpawn[1];
        const oldGameOver = initialSpawn[2];
        const oldPhysicsCallbacks = mode._getPhysicsCallbacks();

        await mode.onStop();
        await mode.onStart();
        const replacementSession = mode._activeSession;
        const spawnCount = moduleMocks.spawnPiece.mock.calls.length;
        const refreshCount = mode._refreshNextQueue.mock.calls.length;
        const replacementCamera = mode._playCamera;
        const heldBeat = {
            kind: 'landing', top: 40, startedAt: 0, arrivedAt: null, holdMs: 280, settledAt: null,
        };
        replacementCamera.beat = heldBeat;

        oldRefresh();
        oldPhysicsCallbacks.onHardDrop({ distance: 8 });
        oldPhysicsCallbacks.onLineClear(4, null, null, [20, 21, 22, 23], 2);
        oldPhysicsCallbacks.onPerfectClear(2, 3500);
        oldPhysicsCallbacks.spawnPiece();
        await oldGameOver();

        expect(firstSession.generation).toBe(1);
        expect(replacementSession.generation).toBe(2);
        expect(moduleMocks.spawnPiece).toHaveBeenCalledTimes(spawnCount);
        expect(mode._refreshNextQueue).toHaveBeenCalledTimes(refreshCount);
        expect(highScoreManager.addScore).not.toHaveBeenCalled();
        expect(moduleMocks.showGameOverModal).not.toHaveBeenCalled();
        expect(firstSession.gameState.hitStopRemaining).toBe(0);
        expect(firstSession.gameState.infinityStats.maxComboDepth).toBe(0);
        expect(firstSession.gameState.infinityStats.maxComboComplexity).toBe(0);
        expect(replacementSession.gameState.hitStopRemaining).toBe(0);
        expect(replacementSession.gameState.infinityStats.maxComboDepth).toBe(0);
        expect(replacementSession.gameState.infinityStats.maxComboComplexity).toBe(0);
        // The old run's hard drop is no input to the new run's camera.
        expect(replacementCamera).not.toBeNull();
        expect(mode._playCamera).toBe(replacementCamera);
        expect(replacementCamera.beat).toBe(heldBeat);
        expect(mode.isRunning).toBe(true);
        expect(mode._activeSession).toBe(replacementSession);
    });

    it('preserves legacy local, Steam, modal, and event behavior', async () => {
        const { highScoreManager, mode } = createMode();
        const session = await startSession(mode);
        session.gameState.score = 4321;
        session.gameState.lines = 17;
        session.gameState.level = 4;
        session.gameState.currentTopRow = 23;
        session.gameState.infinityStats.maxComboComplexity = 5;

        await mode._handleGameOver(session.generation);
        expect(moduleMocks.uploadScore).not.toHaveBeenCalled();

        const stoppedSession = mode._stoppedSession;
        expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({
            score: 4321,
            lines: 17,
            level: 4,
            mode: 'infinity',
            cascade: 5,
            duration: expect.any(Number),
            runId: expect.any(String),
            receipt: expect.objectContaining({ mode: 'infinity' }),
        }));
        expect(moduleMocks.incrementStat).not.toHaveBeenCalled();
        expect(moduleMocks.setStatMax).not.toHaveBeenCalled();
        expect(moduleMocks.showGameOverModal).toHaveBeenCalledWith(
            mode.deps.modalManager,
            stoppedSession.gameState,
            highScoreManager,
            expect.any(Object),
            expect.objectContaining({ includeLegacyResults: true }),
        );
        expect(window.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({
            detail: {
                gameState: stoppedSession.gameState,
                infinityStats: stoppedSession.gameState.infinityStats,
                mode: 'infinity',
            },
            type: 'gameOver',
        }));
    });

    it.each([
        DEMO_FIXED_SIMULATION_CLOCK,
        'future-clock-v3',
    ])('shows %s as unranked and skips every legacy result sink', async (simulationClock) => {
        const { highScoreManager, mode } = createMode();
        const session = await startSession(mode, { simulationClock });
        session.gameState.score = 9876;
        session.gameState.lines = 31;
        session.gameState.level = 7;

        await mode._handleGameOver(session.generation);

        expect(highScoreManager.addScore).not.toHaveBeenCalled();
        expect(moduleMocks.uploadScore).not.toHaveBeenCalled();
        expect(moduleMocks.incrementStat).not.toHaveBeenCalled();
        expect(moduleMocks.setStatMax).not.toHaveBeenCalled();
        expect(moduleMocks.showGameOverModal).toHaveBeenCalledWith(
            mode.deps.modalManager,
            mode._stoppedSession.gameState,
            highScoreManager,
            expect.any(Object),
            expect.objectContaining({ includeLegacyResults: false }),
        );
        expect(window.dispatchEvent).toHaveBeenCalledOnce();

        expect(mode._buildSteamReceipt(mode._stoppedSession)).toBeUndefined();
        expect(moduleMocks.uploadScore).not.toHaveBeenCalled();
        expect(moduleMocks.incrementStat).not.toHaveBeenCalled();
        expect(moduleMocks.setStatMax).not.toHaveBeenCalled();
    });

    it('keeps old persistence exact but suppresses stale UI after a restart', async () => {
        const { highScoreManager, mode } = createMode();
        const firstSession = await startSession(mode);
        const addScore = createDeferred();
        firstSession.gameState.score = 2468;
        firstSession.gameState.lines = 12;
        firstSession.gameState.level = 3;
        highScoreManager.addScore.mockImplementation(() => addScore.promise);

        const gameOver = mode._handleGameOver(firstSession.generation);
        await vi.waitFor(() => expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({
            score: 2468,
            lines: 12,
            level: 3,
            mode: 'infinity',
            cascade: 0,
            duration: expect.any(Number),
            runId: expect.any(String),
            receipt: expect.objectContaining({ mode: 'infinity' }),
        })));

        await mode.onStart();
        const replacementSession = mode._activeSession;
        expect(replacementSession.gameState).not.toBe(firstSession.gameState);

        addScore.resolve();
        await gameOver;
        expect(moduleMocks.uploadScore).not.toHaveBeenCalled();

        expect(highScoreManager.addScore.mock.calls[0][0].receipt.score).toBe(2468);
        expect(moduleMocks.showGameOverModal).not.toHaveBeenCalled();
        expect(window.dispatchEvent).not.toHaveBeenCalled();
        expect(mode.gameState).toBe(replacementSession.gameState);
        expect(mode.isRunning).toBe(true);
    });

    it('suppresses a stale modal action after a replacement session starts', async () => {
        const { mode } = createMode();
        const session = await startSession(mode);
        const modal = createDeferred();
        moduleMocks.showGameOverModal.mockImplementation(() => modal.promise);

        const gameOver = mode._handleGameOver(session.generation);
        await vi.waitFor(() => expect(moduleMocks.showGameOverModal).toHaveBeenCalledOnce());
        const modalCallbacks = moduleMocks.showGameOverModal.mock.calls[0][3];
        const modalPolicy = moduleMocks.showGameOverModal.mock.calls[0][4];

        await mode.onStart();
        const emit = vi.spyOn(eventBus, 'emit');
        expect(modalPolicy.shouldPresent()).toBe(false);

        modalCallbacks.onMainMenu();

        expect(emit).not.toHaveBeenCalledWith(EVENTS.EXIT_TO_MAIN_MENU);
        modal.resolve(true);
        await gameOver;
        expect(window.dispatchEvent).not.toHaveBeenCalled();
    });

    it('owns exploration pause/resume exactly once and hands the view back to the play camera', async () => {
        vi.useFakeTimers();
        try {
            const { frameRateController, mode } = createMode();
            const session = await startSession(mode);
            const boardScene = {
                cameraSettings: { currentTopRow: 24, lerpSpeed: 0.08 },
                disableManualCameraControl: vi.fn(),
                enableManualCameraControl: vi.fn(),
                updateCameraPosition: vi.fn(),
            };
            mode.boardScene = boardScene;
            mode.usingHybridLoop = true;
            frameRateController.isRunning = true;
            mode._calculatePieceCameraPosition = vi.fn(() => 19);
            mode.ascent = { onExplorationEnded: vi.fn(), stop: vi.fn(), dispose: vi.fn() };

            expect(await mode._beginExploration()).toBe(true);
            expect(await mode._beginExploration()).toBe(false);
            expect(mode.isPaused).toBe(true);
            expect(session.gameState.isPaused).toBe(true);
            expect(frameRateController.pauseHybridLoop).toHaveBeenCalledOnce();
            expect(boardScene.enableManualCameraControl).toHaveBeenCalledOnce();

            expect(mode._endExploration()).toBe(true);
            expect(mode._endExploration()).toBe(false);
            expect(mode.isPaused).toBe(false);
            expect(session.gameState.isPaused).toBe(false);
            expect(frameRateController.resumeHybridLoop).toHaveBeenCalledOnce();
            expect(boardScene.disableManualCameraControl).toHaveBeenCalledOnce();
            // The play camera takes the view home from rest on its own spring: no jump, no lerp
            // policy written into the scene, no timer left to restore one.
            expect(boardScene.updateCameraPosition).not.toHaveBeenCalled();
            expect(boardScene.cameraSettings.lerpSpeed).toBe(0.08);
            expect(mode._playCamera.velocity).toBe(0);
            expect(mode._playCamera.beat).toBeNull();
            expect(vi.getTimerCount()).toBe(0);
            // The ascent hears that the look is over (its sky, sound and signal go home).
            expect(mode.ascent.onExplorationEnded).toHaveBeenCalledOnce();

            expect(await mode._beginExploration()).toBe(true);
            expect(frameRateController.pauseHybridLoop).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps an external pause layered over exploration until its matching resume', async () => {
        vi.useFakeTimers();
        try {
            const { frameRateController, mode } = createMode();
            const session = await startSession(mode);
            const boardScene = {
                cameraSettings: { currentTopRow: 24, lerpSpeed: 0.08 },
                disableManualCameraControl: vi.fn(),
                enableManualCameraControl: vi.fn(),
                updateCameraPosition: vi.fn(),
            };
            const ascent = { onExplorationEnded: vi.fn(), stop: vi.fn(), dispose: vi.fn() };
            mode.boardScene = boardScene;
            mode.usingHybridLoop = true;
            frameRateController.isRunning = true;
            mode._calculatePieceCameraPosition = vi.fn(() => 19);
            mode.ascent = ascent;

            expect(await mode._beginExploration()).toBe(true);
            mode.onPause();

            expect(mode._endExploration()).toBe(true);
            expect(mode.isInExplorationMode).toBe(false);
            expect(mode.isPaused).toBe(true);
            expect(session.gameState.isPaused).toBe(true);
            expect(frameRateController.resumeHybridLoop).not.toHaveBeenCalled();
            expect(boardScene.disableManualCameraControl).toHaveBeenCalledOnce();
            expect(ascent.onExplorationEnded).toHaveBeenCalledOnce();

            mode.onResume();

            expect(mode.isPaused).toBe(false);
            expect(session.gameState.isPaused).toBe(false);
            expect(frameRateController.resumeHybridLoop).toHaveBeenCalledOnce();
            expect(boardScene.disableManualCameraControl).toHaveBeenCalledOnce();
            expect(ascent.onExplorationEnded).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('ends a look for a menu without resuming, so the menu owns the pause (Escape)', async () => {
        vi.useFakeTimers();
        try {
            const { frameRateController, mode } = createMode();
            const session = await startSession(mode);
            const boardScene = {
                cameraSettings: { currentTopRow: 24, lerpSpeed: 0.08 },
                disableManualCameraControl: vi.fn(),
                enableManualCameraControl: vi.fn(),
                updateCameraPosition: vi.fn(),
            };
            mode.boardScene = boardScene;
            mode.usingHybridLoop = true;
            frameRateController.isRunning = true;
            mode._calculatePieceCameraPosition = vi.fn(() => 19);
            mode.ascent = { onExplorationEnded: vi.fn(), stop: vi.fn(), dispose: vi.fn() };
            mode.minimap = { isExploring: true, isDragging: true, onPause: vi.fn(), onUnpause: vi.fn() };

            expect(mode.endExplorationForMenu()).toBe(false);
            expect(await mode._beginExploration()).toBe(true);
            expect(mode.endExplorationForMenu()).toBe(true);

            expect(mode.isInExplorationMode).toBe(false);
            expect(mode.isPaused).toBe(true);
            expect(session.gameState.isPaused).toBe(true);
            expect(frameRateController.resumeHybridLoop).not.toHaveBeenCalled();
            expect(boardScene.disableManualCameraControl).toHaveBeenCalledOnce();
            expect(mode.ascent.onExplorationEnded).toHaveBeenCalledOnce();
            expect(mode.minimap.isExploring).toBe(false);
            expect(mode.minimap.isDragging).toBe(false);

            // Closing the menu is the resume.
            mode.onResume();
            expect(mode.isPaused).toBe(false);
            expect(frameRateController.resumeHybridLoop).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });

    it('gives every run its own play camera and retires it on stop', async () => {
        const { mode } = createMode();
        await startSession(mode);
        const firstCamera = mode._playCamera;
        expect(firstCamera).not.toBeNull();
        firstCamera.velocity = 12;

        await mode.onStop();
        expect(mode._playCamera).toBeNull();

        await startSession(mode);
        expect(mode._playCamera).not.toBe(firstCamera);
        expect(mode._playCamera.velocity).toBe(0);
        expect(mode._playCamera.beat).toBeNull();
    });

    it('restores legacy input wrappers on stop and keeps the ascent\'s wheel session-local', async () => {
        const addEventListener = vi.fn();
        const removeEventListener = vi.fn();
        document.addEventListener = addEventListener;
        document.removeEventListener = removeEventListener;

        const originalMove = vi.fn();
        const originalRotate = vi.fn();
        window.move = originalMove;
        window.rotate = originalRotate;

        const { mode } = createMode();
        mode._startAscent = InfinityMode.prototype._startAscent;
        mode._initBoardJuice = vi.fn(() => {
            mode.boardJuice = {
                destroy: vi.fn(),
                disabled: false,
                nudge: vi.fn(),
                tilt: vi.fn(),
            };
        });
        await startSession(mode);
        const firstMoveWrapper = window.move;
        const firstRotateWrapper = window.rotate;
        const wheel = addEventListener.mock.calls.find(([type]) => type === 'wheel');

        expect(firstMoveWrapper).not.toBe(originalMove);
        expect(firstRotateWrapper).not.toBe(originalRotate);
        expect(mode.ascent?.running).toBe(true);
        expect(wheel?.[2]).toEqual({ passive: false });

        await mode.onStop();

        expect(window.move).toBe(originalMove);
        expect(window.rotate).toBe(originalRotate);
        expect(mode.ascent.running).toBe(false);
        expect(removeEventListener).toHaveBeenCalledWith('wheel', wheel[1], { passive: false });

        // The next session listens again, once.
        addEventListener.mockClear();
        await startSession(mode);
        expect(addEventListener.mock.calls.filter(([type]) => type === 'wheel')).toHaveLength(1);
        await mode.onStop();
    });

    it('still shows results when the local score save fails (audit SCORE-05)', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { highScoreManager, mode } = createMode();
        highScoreManager.addScore.mockRejectedValue(new DOMException('Disk full', 'QuotaExceededError'));
        const session = await startSession(mode);
        session.gameState.score = 4321;

        await mode._handleGameOver(session.generation);

        expect(moduleMocks.showGameOverModal).toHaveBeenCalledWith(
            mode.deps.modalManager,
            mode._stoppedSession.gameState,
            highScoreManager,
            expect.any(Object),
            expect.objectContaining({ includeLegacyResults: true, scoreSaved: false }),
        );
    });

    describe('a run the player leaves', () => {
        it('keeps it: the score, the records and Steam', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 4321;
            session.gameState.lines = 17;
            session.gameState.level = 4;

            await mode.onStop();

            expect(highScoreManager.addScore).toHaveBeenCalledOnce();
            expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({
                score: 4321, lines: 17, level: 4, mode: 'infinity',
            }));
            expect(moduleMocks.uploadScore).not.toHaveBeenCalled();
            expect(moduleMocks.showGameOverModal).not.toHaveBeenCalled();
        });

        it('has the score saved before the stop settles, so a quit cannot outrun it', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 100;
            const addScore = createDeferred();
            highScoreManager.addScore.mockImplementation(() => addScore.promise);
            let settled = false;

            const stop = mode.onStop().then(() => { settled = true; });
            await vi.waitFor(() => expect(highScoreManager.addScore).toHaveBeenCalledOnce());
            expect(settled).toBe(false);

            addScore.resolve();
            await stop;
            expect(settled).toBe(true);
        });

        it('keeps nothing for a run that never scored', async () => {
            const { highScoreManager, mode } = createMode();
            await startSession(mode);

            await mode.onStop();

            expect(highScoreManager.addScore).not.toHaveBeenCalled();
            expect(moduleMocks.uploadScore).not.toHaveBeenCalled();
        });

        it('keeps it through deactivation as well', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 250;

            await mode.onDeactivate();

            expect(highScoreManager.addScore).toHaveBeenCalledOnce();
        });

        it('keeps nothing from an unranked simulation clock', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode, { simulationClock: DEMO_FIXED_SIMULATION_CLOCK });
            session.gameState.score = 250;

            await mode.onStop();

            expect(canWriteLegacySimulationResults(session.simulationClock)).toBe(false);
            expect(highScoreManager.addScore).not.toHaveBeenCalled();
        });

        it('saves a game over once, not again through its own stop', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 4321;

            await mode._handleGameOver(session.generation);

            expect(highScoreManager.addScore).toHaveBeenCalledOnce();
            expect(moduleMocks.showGameOverModal).toHaveBeenCalledOnce();
        });

        it('saves once when the board dies while the player is already leaving', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 4321;

            const stop = mode.onStop();
            await mode._handleGameOver(session.generation);
            await stop;

            expect(highScoreManager.addScore).toHaveBeenCalledOnce();
            expect(moduleMocks.uploadScore).not.toHaveBeenCalled();
        });

        it('keeps the first run and the second apart across a restart', async () => {
            const { highScoreManager, mode } = createMode();
            const first = await startSession(mode);
            first.gameState.score = 111;
            await mode.onStop();
            const second = await startSession(mode);
            second.gameState.score = 222;
            await mode.onStop();

            expect(highScoreManager.addScore.mock.calls.map(([entry]) => entry.score)).toEqual([111, 222]);
        });
    });

    describe('the run\'s clock', () => {
        const MINUTE = 60000;

        function useClock() {
            let now = 1_000_000;
            vi.spyOn(Date, 'now').mockImplementation(() => now);
            return { advance: (ms) => { now += ms; } };
        }

        it('leaves a pause out of the saved length', async () => {
            const clock = useClock();
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;

            clock.advance(2 * MINUTE);
            mode.onPause();
            clock.advance(60 * MINUTE);
            mode.onResume();
            clock.advance(3 * MINUTE);
            await mode.onStop();

            expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({ duration: 300 }));
        });

        it('leaves out the pause a player quits from', async () => {
            const clock = useClock();
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;

            clock.advance(5 * MINUTE);
            mode.onPause();
            clock.advance(180 * MINUTE);
            await mode.onStop();

            expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({ duration: 300 }));
        });

        it('sends Steam the same paused-free length', async () => {
            const clock = useClock();
            const { mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;

            clock.advance(MINUTE);
            mode.onPause();
            clock.advance(600 * MINUTE);
            await mode.onStop();

            expect(mode.deps.highScoreManager.addScore.mock.calls[0][0].receipt.duration).toBe(60);
        });

        it('counts layered pauses once', async () => {
            const clock = useClock();
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;

            clock.advance(MINUTE);
            mode.onPause();
            clock.advance(MINUTE);
            mode.onPause();
            clock.advance(MINUTE);
            mode.onResume();
            clock.advance(MINUTE);
            await mode.onStop();

            expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({ duration: 120 }));
        });

        it('gives the results sheet\'s clock the same paused-free start', async () => {
            const clock = useClock();
            const { mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;
            const { gameState } = session;

            clock.advance(MINUTE);
            mode.onPause();
            clock.advance(10 * MINUTE);
            mode.onResume();

            expect(Date.now() - gameState.startTime).toBe(MINUTE);
            expect(Date.now() - gameState.infinityStats.sessionStartTime).toBe(MINUTE);
            await mode.onStop();
        });
    });

    describe('a run\'s best cascade', () => {
        it('is the longest chain, not the most lines from one piece', async () => {
            const { highScoreManager, mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;
            session.gameState.infinityStats.maxComboDepth = 4; // a plain quad...
            session.gameState.infinityStats.maxComboComplexity = 1; // ...is a chain of one

            await mode.onStop();

            expect(highScoreManager.addScore).toHaveBeenCalledWith(expect.objectContaining({ cascade: 1 }));
        });

        it('goes to Steam as the same chain', async () => {
            const { mode } = createMode();
            const session = await startSession(mode);
            session.gameState.score = 500;
            session.gameState.infinityStats.maxComboDepth = 9;
            session.gameState.infinityStats.maxComboComplexity = 3;

            await mode.onStop();

            expect(mode.deps.highScoreManager.addScore.mock.calls[0][0].receipt.cascade).toBe(3);
        });

        it('is the same chain on the results sheet\'s leaderboard', () => {
            const modals = readFileSync('src/ui/modals.js', 'utf8');

            expect(modals).toContain('const bestCascade = gameState?.infinityStats?.maxComboComplexity || 0;');
        });
    });
});
