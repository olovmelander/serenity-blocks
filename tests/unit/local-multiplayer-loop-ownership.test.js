import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { LocalMultiplayerMode, ROUND_OUTCOME_MS } from '../../src/core/game-modes/LocalMultiplayerMode.js';
import {
    captureLocalMultiplayerRound,
    ownsLocalMultiplayerRound,
} from '../../src/core/game-modes/local-multiplayer-loop.js';
import { MultiPlayerState } from '../../src/core/multi-player-state.js';
import { dismissCinematicLoadingOverlay, showCinematicLoadingOverlay } from '../../src/ui/cinematic-loading-overlay.js';

const moduleMocks = vi.hoisted(() => ({
    spawnPiece: vi.fn(),
    transitionCountdown: vi.fn(),
    phaserGame: vi.fn(),
}));

vi.mock('phaser', () => ({
    default: { Game: moduleMocks.phaserGame, WEBGL: 'webgl', Scale: { FIT: 1, CENTER_BOTH: 1 } },
}));
vi.mock('../../src/rendering/phaser/board-juice.js', () => ({ BoardJuice: vi.fn() }));
vi.mock('../../src/ui/cinematic-loading-overlay.js', () => ({
    dismissCinematicLoadingOverlay: vi.fn(() => Promise.resolve()),
    showCinematicLoadingOverlay: vi.fn(),
    waitForCinematicLoadingOverlayPresented: vi.fn(() => Promise.resolve()),
    transitionCinematicLoadingOverlayToCountdown: moduleMocks.transitionCountdown,
    setCinematicLoadingProgress: vi.fn(),
}));
vi.mock('../../src/ui/intro-animation.js', () => ({
    introAnimation: { dismiss: vi.fn() },
}));
vi.mock('../../src/core/game.js', async () => ({
    ...await vi.importActual('../../src/core/game.js'),
    spawnPiece: moduleMocks.spawnPiece,
}));

/** A survivor match (rounds) on the fixed clock; free-for-all is local-ffa-respawn.test.js. */
function createFixedBatchMode(numPlayers = 2) {
    const mode = Object.create(LocalMultiplayerMode.prototype);
    mode.isRunning = true;
    mode.matchConfig = {
        endCondition: 'frags', endConditionValue: 7, isInfinityLMS: false, numPlayers, gameType: 'survivor',
    };
    mode.multiplayerState = new MultiPlayerState(numPlayers);
    mode.multiplayerState.setMatchConfig(mode.matchConfig);
    mode.multiplayerState.reset();
    mode._localSimulationLoop = { fixedTickEnabled: true, transitionGeneration: 3 };
    mode._showPlayerDeathAnimation = vi.fn();
    mode._showVictoryAnimation = vi.fn();
    mode._showMatchEnd = vi.fn(() => Promise.resolve());
    mode._startNewRound = vi.fn(() => Promise.resolve());
    mode.handleRoundEnd = vi.fn(() => Promise.resolve());
    const roundOwner = {
        generation: 3,
        multiplayerState: mode.multiplayerState,
        players: mode.multiplayerState.players.slice(),
        rngDescriptor: mode.multiplayerState.rngDescriptor,
    };
    return { mode, roundOwner };
}

describe('LocalMultiplayerMode loop ownership', () => {
    afterEach(() => {
        vi.useRealTimers();
        moduleMocks.spawnPiece.mockReset();
        moduleMocks.transitionCountdown.mockReset();
        vi.unstubAllGlobals();
    });

    it('binds explicit seed zero to one shared descriptor and player sequence', () => {
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.multiplayerState = new MultiPlayerState(4);

        const descriptor = mode._initializeSharedPieceRng(0);
        const projections = mode.multiplayerState.players.map((player) => ({
            bag: player.nextPieces.slice(),
            cursor: player.randomGenerator.getState(),
            sequence: Array.from({ length: 16 }, () => player.randomGenerator()),
        }));

        expect(descriptor).toEqual({
            algorithm: 'lcg-v1',
            seed: 0,
            stream: 'pieces:shared-v1',
        });
        expect(mode.multiplayerState.sharedPieceSeed).toBe(0);
        expect(mode.multiplayerState.rngDescriptor).toBe(descriptor);
        expect(mode.multiplayerState.players.every(
            (player) => player.rngDescriptor === descriptor,
        )).toBe(true);
        expect(projections.every((projection) => (
            JSON.stringify(projection) === JSON.stringify(projections[0])
        ))).toBe(true);
    });

    it('replaces reset RNG ownership and fences the captured predecessor', () => {
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.isRunning = true;
        mode._localSimulationLoop = { transitionGeneration: 4 };
        mode.multiplayerState = new MultiPlayerState(2);
        const firstDescriptor = mode._initializeSharedPieceRng(17);
        const captured = captureLocalMultiplayerRound(mode);

        expect(captured.rngDescriptor).toBe(firstDescriptor);
        expect(ownsLocalMultiplayerRound(mode, captured)).toBe(true);

        mode.multiplayerState.reset();
        expect(mode.multiplayerState.rngDescriptor).toBeNull();
        expect(mode.multiplayerState.sharedPieceSeed).toBe(0);
        expect(mode.multiplayerState.players.every(
            (player) => player.rngDescriptor === null,
        )).toBe(true);
        const replacementDescriptor = mode._initializeSharedPieceRng(23);

        expect(replacementDescriptor).not.toBe(firstDescriptor);
        expect(mode.multiplayerState.rngDescriptor).toBe(replacementDescriptor);
        expect(mode.multiplayerState.sharedPieceSeed).toBe(23);
        expect(ownsLocalMultiplayerRound(mode, captured)).toBe(false);
    });

    it('cancels and fences the paused predecessor before a round restart takes ownership', () => {
        let nextFrameId = 40;
        const scheduled = new Map();
        const requestAnimationFrame = vi.fn((callback) => {
            nextFrameId += 1;
            scheduled.set(nextFrameId, callback);
            return nextFrameId;
        });
        const cancelAnimationFrame = vi.fn((frameId) => {
            scheduled.delete(frameId);
        });
        vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);
        vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame);

        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.animationFrameId = null;
        mode._gameLoopGeneration = 0;
        mode.isRunning = true;
        mode.multiplayerState = {
            animationId: null,
            isGameOver: false,
            isPaused: true,
        };

        mode._startGameLoop();
        const firstOwner = mode.animationFrameId;
        const firstCallback = scheduled.get(firstOwner);
        scheduled.delete(firstOwner);
        firstCallback(10);
        const staleContinuation = mode.animationFrameId;
        const staleCallback = scheduled.get(staleContinuation);

        mode._startGameLoop();
        const activeOwner = mode.animationFrameId;

        expect(cancelAnimationFrame).toHaveBeenCalledWith(staleContinuation);
        expect(scheduled.size).toBe(1);
        expect([...scheduled.keys()]).toEqual([activeOwner]);

        staleCallback(20);
        expect(scheduled.size).toBe(1);

        const activeCallback = scheduled.get(activeOwner);
        scheduled.delete(activeOwner);
        activeCallback(20);
        expect(scheduled.size).toBe(1);
        expect(mode.animationFrameId).not.toBe(activeOwner);
    });

    it('also cancels rAF id zero instead of treating it as no owner', () => {
        const cancelAnimationFrame = vi.fn();
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame);
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.animationFrameId = 0;
        mode._gameLoopGeneration = 0;
        mode.isRunning = true;
        mode.multiplayerState = {
            animationId: 9,
            isGameOver: false,
            isPaused: true,
        };

        mode._startGameLoop();

        expect(cancelAnimationFrame).toHaveBeenCalledWith(0);
        expect(cancelAnimationFrame).toHaveBeenCalledWith(9);
        expect(mode.multiplayerState.animationId).toBeNull();
        expect(mode.animationFrameId).toBe(1);
    });

    it('does not schedule a successor if ownership changes inside the active callback', () => {
        const scheduled = [];
        vi.stubGlobal('requestAnimationFrame', vi.fn((callback) => {
            scheduled.push(callback);
            return scheduled.length;
        }));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.animationFrameId = null;
        mode._gameLoopGeneration = 0;
        mode.isRunning = true;
        mode.multiplayerState = { animationId: null, isGameOver: false };
        Object.defineProperty(mode.multiplayerState, 'isPaused', {
            get() {
                mode._gameLoopGeneration += 1;
                return true;
            },
        });

        mode._startGameLoop();
        expect(scheduled).toHaveLength(1);
        scheduled[0](10);

        expect(scheduled).toHaveLength(1);
    });

    it('does not spawn or start its loop when the countdown resolves after deactivation', async () => {
        let resolveCountdown;
        moduleMocks.transitionCountdown.mockImplementation(() => new Promise((resolve) => {
            resolveCountdown = resolve;
        }));
        vi.stubGlobal('document', { getElementById: vi.fn(() => null) });

        const playDrop = vi.fn();
        const playMove = vi.fn();
        const mode = new LocalMultiplayerMode({
            modalManager: { hideAll: vi.fn() },
            soundManager: { sfxPlayer: { playDrop, playMove } },
            themeManager: {},
        });
        mode.isActive = true;
        mode.configuredForStart = true;
        mode.matchConfig = { numPlayers: 2 };
        mode.boardScenes = [{}];
        mode._activatePhaserMultiplayerUI = vi.fn();
        mode._cleanupEventListeners = vi.fn();
        mode._clearDeathAnimations = vi.fn();
        mode._deactivatePhaserMultiplayerUI = vi.fn();
        mode._destroyMinimaps = vi.fn();
        mode._dismissMatchStartLoadingOverlay = vi.fn(() => Promise.resolve());
        mode._hideMultiplayerBoardsForCountdown = vi.fn();
        mode._removeInputWrappers = vi.fn();
        mode._resumeSinglePlayerScene = vi.fn();
        mode._revealMultiplayerBoardsForCountdown = vi.fn();
        mode._setupInputWrappers = vi.fn();
        mode._setupLocalBots = vi.fn();
        mode._startGameLoop = vi.fn();
        mode._syncBoardScenes = vi.fn();
        mode._updateMultiplayerStats = vi.fn();
        mode._waitForMatchStartLoadingOverlayMinVisible = vi.fn(() => Promise.resolve());

        const startPromise = mode.onStart({ seed: 0 });
        await vi.waitFor(() => expect(moduleMocks.transitionCountdown).toHaveBeenCalledOnce());
        const stagedState = mode.multiplayerState;
        expect(stagedState.sharedPieceSeed).toBe(0);
        expect(stagedState.rngDescriptor.seed).toBe(0);

        mode._boardEffectHandlers = new Map([[1, { getState: () => stagedState }]]);
        await mode.onDeactivate();
        expect(mode._boardEffectHandlers.size).toBe(0);
        const countdownOptions = moduleMocks.transitionCountdown.mock.calls[0][0];
        countdownOptions.onCount();
        countdownOptions.onGo();
        countdownOptions.onFirstCountVisible();
        resolveCountdown();
        await expect(startPromise).resolves.toBeUndefined();

        expect(moduleMocks.spawnPiece).not.toHaveBeenCalled();
        expect(mode._startGameLoop).not.toHaveBeenCalled();
        expect(playDrop).not.toHaveBeenCalled();
        expect(playMove).not.toHaveBeenCalled();
        expect(mode._revealMultiplayerBoardsForCountdown).not.toHaveBeenCalled();
        expect(stagedState.players.every((player) => player.currentPiece === null)).toBe(true);
        expect(mode.isActive).toBe(false);
        expect(mode.isRunning).toBe(false);
    });

    it('resolves simultaneous two-player fixed top-outs as a draw', async () => {
        vi.useFakeTimers();
        const { mode, roundOwner } = createFixedBatchMode();
        const resolveMatchEnd = vi.spyOn(mode, '_resolveMatchEnd');

        const resolution = mode._handleFixedTickTopOutBatch([1, 0, 1], roundOwner);

        expect(mode.multiplayerState.players.map((player) => player.isAlive))
            .toEqual([false, false]);
        expect(mode.multiplayerState.isPaused).toBe(true);
        expect(mode._showPlayerDeathAnimation.mock.calls.map(([index]) => index))
            .toEqual([0, 1]);
        expect(mode._showVictoryAnimation).not.toHaveBeenCalled();
        expect(resolveMatchEnd).toHaveBeenCalledOnce();

        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await expect(resolution).resolves.toBe(true);
        expect(mode._startNewRound).toHaveBeenCalledOnce();
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
    });

    it('ends a tied same-tick frag match as a draw instead of starting another round', async () => {
        vi.useFakeTimers();
        const { mode, roundOwner } = createFixedBatchMode();
        mode.matchConfig.endConditionValue = 1;
        mode.multiplayerState.setMatchConfig(mode.matchConfig);
        mode.multiplayerState.lastAttackerIds = [1, 0];

        const resolution = mode._handleFixedTickTopOutBatch([1, 0], roundOwner);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await expect(resolution).resolves.toBe(true);

        expect(mode._showMatchEnd).toHaveBeenCalledWith('draw');
        expect(mode._startNewRound).not.toHaveBeenCalled();
        expect(mode.handleRoundEnd).not.toHaveBeenCalled();
    });

    it('awards a single fixed top-out to the surviving player', async () => {
        vi.useFakeTimers();
        const { mode, roundOwner } = createFixedBatchMode();
        mode.multiplayerState.lastAttackerIds[0] = 1;

        const resolution = mode._handleFixedTickTopOutBatch([0], roundOwner);

        expect(mode.multiplayerState.players.map((player) => player.isAlive))
            .toEqual([false, true]);
        expect(mode._showVictoryAnimation).toHaveBeenCalledWith(1);
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await expect(resolution).resolves.toBe(true);
        expect(mode.handleRoundEnd).toHaveBeenCalledWith('player2', false);
        expect(mode._startNewRound).not.toHaveBeenCalled();
    });

    it('resolves a two-death three-player batch to the sole survivor', async () => {
        vi.useFakeTimers();
        const { mode, roundOwner } = createFixedBatchMode(3);
        mode.multiplayerState.lastAttackerIds[0] = 2;
        mode.multiplayerState.lastAttackerIds[1] = 2;
        const resolveMatchEnd = vi.spyOn(mode, '_resolveMatchEnd');

        const resolution = mode._handleFixedTickTopOutBatch([1, 0], roundOwner);

        expect(mode.multiplayerState.players.map((player) => player.isAlive))
            .toEqual([false, false, true]);
        expect(mode._showVictoryAnimation).toHaveBeenCalledWith(2);
        expect(resolveMatchEnd).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await expect(resolution).resolves.toBe(true);
        expect(mode.handleRoundEnd).toHaveBeenCalledWith('player3', false);
        expect(mode._startNewRound).not.toHaveBeenCalled();
    });

    it('ignores a fixed top-out batch after its round ownership is stale', async () => {
        const { mode, roundOwner } = createFixedBatchMode();
        mode._localSimulationLoop.transitionGeneration += 1;

        await expect(mode._handleFixedTickTopOutBatch([0], roundOwner)).resolves.toBe(false);

        expect(mode.multiplayerState.players.every((player) => player.isAlive)).toBe(true);
        expect(mode._showPlayerDeathAnimation).not.toHaveBeenCalled();
    });

    it('does not build UI or start after a submitted configuration loses ownership', async () => {
        vi.useFakeTimers();
        const mode = new LocalMultiplayerMode({});
        mode.isActive = true;
        mode._setupMultiplayerUI = vi.fn(() => Promise.resolve());
        mode.onStart = vi.fn(() => Promise.resolve());
        const config = { numPlayers: 2 };

        const configuration = mode.handleConfigurationComplete(config);
        mode._startGeneration += 1;
        mode.isActive = false;
        await vi.runAllTimersAsync();
        await configuration;

        expect(mode._setupMultiplayerUI).not.toHaveBeenCalled();
        expect(mode.onStart).not.toHaveBeenCalled();
    });

    it('ignores a failed configured start after the same configuration has restarted', async () => {
        vi.stubGlobal('document', { getElementById: () => null });
        let rejectLoading;
        const resumeThemes = vi.fn().mockImplementationOnce(() => new Promise((resolve, reject) => {
            rejectLoading = reject;
        }));
        const mode = new LocalMultiplayerMode({
            modalManager: { hideAll: vi.fn() },
            themeManager: { resumeThemes },
        });
        mode.isActive = true;
        mode.boardScenes = [{}, {}];
        mode.configModal = { show: vi.fn(), showError: vi.fn() };
        mode._setupMultiplayerUI = vi.fn();
        mode._activatePhaserMultiplayerUI = vi.fn();
        mode._hideMultiplayerBoardsForCountdown = vi.fn();
        mode._syncBoardScenes = vi.fn();
        mode._updateMultiplayerStats = vi.fn();
        mode._setupInputWrappers = vi.fn();
        mode._removeInputWrappers = vi.fn();
        mode._startGameLoop = vi.fn();

        const original = mode.handleConfigurationComplete({ numPlayers: 2 });
        await vi.waitFor(() => expect(resumeThemes).toHaveBeenCalledOnce());
        await mode.onStop();
        await mode.onStart({ seed: 5 });
        expect(mode._startGameLoop).toHaveBeenCalledOnce();
        const current = mode.multiplayerState;

        rejectLoading(new Error('late load failure'));
        await original;

        expect(mode.isRunning).toBe(true);
        expect(current.isGameOver).toBe(false);
        expect(mode._removeInputWrappers).not.toHaveBeenCalled();
        expect(mode.configModal.showError).not.toHaveBeenCalled();
        await mode.onStop();
    });

    it('keeps the next configuration and cover when the previous failure fades out', async () => {
        const mode = new LocalMultiplayerMode({});
        mode.isActive = true;
        mode.configModal = { show: vi.fn(), showError: vi.fn() };
        mode._setupMultiplayerUI = vi.fn().mockRejectedValueOnce(new Error('board unavailable'));
        mode.onStart = vi.fn();
        const cover = { shownAt: 123 };
        showCinematicLoadingOverlay.mockReturnValueOnce({ shownAt: 1 }).mockReturnValueOnce(cover);
        let finishFade;
        dismissCinematicLoadingOverlay.mockImplementationOnce(() => new Promise((resolve) => {
            finishFade = resolve;
        }));
        const original = mode.handleConfigurationComplete({ numPlayers: 2 });
        await vi.waitFor(() => expect(finishFade).toBeDefined());
        expect(mode.configuredForStart).toBe(false);

        await mode.handleConfigurationComplete({ numPlayers: 3 });
        finishFade();
        await original;

        expect(mode.matchStartLoadingOverlay).toBe(cover);
        expect(mode.configuredForStart).toBe(true);
        expect(mode.configModal.show).not.toHaveBeenCalled();
        expect(mode.configModal.showError).not.toHaveBeenCalled();
    });

    it('leaves the new boards in place when an old rollback finishes', async () => {
        const mode = new LocalMultiplayerMode({});
        mode.isActive = true;
        mode.configModal = { show: vi.fn(), showError: vi.fn() };
        mode._setupMultiplayerUI = vi.fn();
        mode._removeInputWrappers = vi.fn();
        mode._destroySeparatePhaserGames = vi.fn();
        mode.onStart = vi.fn().mockRejectedValueOnce(new Error('loop startup failed'));
        let finishStop;
        mode.onStop = vi.fn(() => new Promise((resolve) => {
            finishStop = resolve;
        }));
        const config = { numPlayers: 2 };
        const rollback = mode.handleConfigurationComplete(config);
        await vi.waitFor(() => expect(finishStop).toBeDefined());
        await mode.handleConfigurationComplete(config);
        finishStop();
        await rollback;

        expect(mode.onStart).toHaveBeenCalledTimes(2);
        expect(mode.configuredForStart).toBe(true);
        expect(mode._removeInputWrappers).not.toHaveBeenCalled();
        expect(mode._destroySeparatePhaserGames).not.toHaveBeenCalled();
        expect(mode.configModal.showError).not.toHaveBeenCalled();
    });

    it('rolls back a partial configured start and restores its input wrappers', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('alert', vi.fn());
        const mode = new LocalMultiplayerMode({});
        mode.isActive = true;
        mode.configModal = { show: vi.fn(), showError: vi.fn() };
        mode._setupMultiplayerUI = vi.fn(() => Promise.resolve());
        mode._dismissMatchStartLoadingOverlay = vi.fn(() => Promise.resolve());
        mode._removeInputWrappers = vi.fn();
        mode.onStart = vi.fn(async () => {
            mode.isRunning = true;
            throw new Error('loop startup failed');
        });
        const config = { numPlayers: 2 };

        const configuration = mode.handleConfigurationComplete(config);
        await vi.runAllTimersAsync();
        await configuration;

        expect(mode.isRunning).toBe(false);
        expect(mode.configuredForStart).toBe(false);
        expect(mode._removeInputWrappers).toHaveBeenCalledOnce();
        expect(mode._dismissMatchStartLoadingOverlay).toHaveBeenCalledOnce();
        // The setup sheet comes back and says why, instead of a blocking alert.
        expect(mode.configModal.show).toHaveBeenCalledOnce();
        expect(mode.configModal.showError).toHaveBeenCalledWith(
            'The match could not start. loop startup failed',
        );
        expect(alert).not.toHaveBeenCalled();
    });

    it.each([
        ['points', 'score', 3000],
        ['lines', 'totalLinesCleared', 3],
    ])('allows player four to satisfy a %s match target', (endCondition, field, value) => {
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.matchConfig = {
            endCondition,
            endConditionValue: 3,
            numPlayers: 4,
        };
        mode.matchStats = {
            player1: { lines: 0, score: 0 },
            player2: { lines: 0, score: 0 },
            player3: { lines: 0, score: 0 },
            player4: { lines: 0, score: 0 },
        };
        mode.multiplayerState = {
            numPlayers: 4,
            frags: [0, 0, 0, 0],
            players: Array.from({ length: 4 }, () => ({
                score: 0,
                totalLinesCleared: 0,
            })),
        };
        mode.multiplayerState.players[3][field] = value;

        expect(mode._checkMatchWinCondition('player1')).toBe(true);
    });
});

describe('LocalMultiplayerMode Phaser owners', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        moduleMocks.phaserGame.mockReset();
    });

    function creationMode(numPlayers = 4) {
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.isActive = true;
        mode.matchConfig = { numPlayers };
        mode.phaserGames = [];
        mode._boardCreationGeneration = 0;
        mode.deps = { BoardSceneClass: class {}, frameRateController: { targetFPS: 30 } };
        mode._calculateDynamicBlockSize = () => 40;
        mode._updateBoardCSSVariables = vi.fn();
        mode._initBoardJuice = vi.fn();
        return mode;
    }

    it('refreshes four boards once after a resize burst without forcing a layout read', () => {
        const mode = creationMode();
        const read = vi.fn(() => 800);
        const area = Object.defineProperty({}, 'offsetHeight', { get: read });
        vi.stubGlobal('document', { querySelector: () => area });
        const frames = [];
        vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback) - 1);
        const refresh = vi.fn();
        mode.phaserGames = Array.from({ length: 4 }, () => ({ scale: { refresh } }));
        for (let i = 0; i < 12; i++) mode.onResize();
        frames.splice(0).forEach((frame) => frame());
        expect(refresh).toHaveBeenCalledTimes(4);
        expect(read).not.toHaveBeenCalled();
        mode.onResize();
        expect(frames).toHaveLength(1);
        frames[0]();
        expect(refresh).toHaveBeenCalledTimes(8);
    });

    it('cancels a resize at frame zero and keeps a late callback off replacement boards', () => {
        const mode = creationMode();
        const frames = [];
        const cancel = vi.fn();
        vi.stubGlobal('document', { querySelector: () => null });
        vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback) - 1);
        vi.stubGlobal('cancelAnimationFrame', cancel);
        const refresh = vi.fn();
        mode.phaserGames = [{ scale: { refresh } }];
        mode.onResize();
        mode._destroySeparatePhaserGames();
        mode.phaserGames = [{ scale: { refresh } }];
        mode.onResize();
        frames[0]();
        expect(refresh).not.toHaveBeenCalled();
        expect(cancel).toHaveBeenCalledExactlyOnceWith(0);
        mode.onResize();
        expect(frames).toHaveLength(2);
        frames[1]();
        expect(refresh).toHaveBeenCalledOnce();
    });

    it('destroys all four unique owners once and clears aliases before reuse', () => {
        const mode = creationMode();
        const games = Array.from({ length: 4 }, () => ({ destroy: vi.fn() }));
        mode.phaserGames = games;
        games.forEach((game, i) => {
            mode[`p${i + 1}PhaserGame`] = game;
            mode[`p${i + 1}BoardScene`] = {};
        });
        mode._destroySeparatePhaserGames();
        mode._destroySeparatePhaserGames();
        games.forEach((game) => expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true));
        expect(mode.phaserGames).toEqual([]);
        expect(mode.boardScenes).toEqual([]);
        for (let i = 1; i <= 4; i++) {
            expect(mode[`p${i}PhaserGame`]).toBeNull();
            expect(mode[`p${i}BoardScene`]).toBeNull();
        }
    });

    it('publishes each game before its first await and cancels without creating more games', async () => {
        vi.useFakeTimers();
        const mode = creationMode();
        const game = { destroy: vi.fn(), scene: { add: vi.fn() } };
        moduleMocks.phaserGame.mockImplementation(function makeGame() { return game; });
        const creating = mode._createSeparatePhaserGames();
        expect(mode.phaserGames).toEqual([game]);
        expect(moduleMocks.phaserGame.mock.calls[0][0].fps.limit).toBe(30);
        mode._destroySeparatePhaserGames();
        mode.isActive = false;
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        expect(await creating).toBe(false);
        expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(game.scene.add).not.toHaveBeenCalled();
        expect(moduleMocks.phaserGame).toHaveBeenCalledTimes(1);
        expect(mode._initBoardJuice).not.toHaveBeenCalled();
    });

    it('cleans earlier owners if a later player renderer fails to construct', async () => {
        vi.useFakeTimers();
        const mode = creationMode();
        const games = Array.from({ length: 2 }, () => ({ destroy: vi.fn(), scene: { add: vi.fn() } }));
        let created = 0;
        moduleMocks.phaserGame.mockImplementation(function makeGame() {
            if (created === 2) throw new Error('renderer failed');
            return games[created++];
        });
        const rejected = expect(mode._createSeparatePhaserGames()).rejects.toThrow('renderer failed');
        await vi.advanceTimersByTimeAsync(ROUND_OUTCOME_MS);
        await rejected;
        games.forEach((game) => expect(game.destroy).toHaveBeenCalledExactlyOnceWith(true));
        expect(mode.phaserGames).toEqual([]);
        expect(mode.boardScenes).toEqual([]);
    });

    it('does not pause a replacement single-player board after UI creation was cancelled', async () => {
        const mode = creationMode();
        mode.playerNextCanvases = new Map();
        mode._updatePlayerLayout = vi.fn();
        mode._initStandingsHUD = vi.fn();
        mode.onResize = vi.fn();
        mode._createSeparatePhaserGames = vi.fn(async () => false);
        mode._pauseSinglePlayerScene = vi.fn();
        vi.stubGlobal('document', {
            getElementById: () => ({ style: {} }), querySelector: () => null,
        });
        await mode._setupMultiplayerUI();
        expect(mode._pauseSinglePlayerScene).not.toHaveBeenCalled();
    });
});

describe('LocalMultiplayerMode victory beat', () => {
    afterEach(() => vi.useRealTimers());

    function createBeatMode() {
        const mode = Object.create(LocalMultiplayerMode.prototype);
        mode.isActive = true;
        mode._startGeneration = 5;
        mode.multiplayerState = { isPaused: false };
        const scene = () => ({
            sharedEffects: { playVictory: vi.fn() },
            cameras: { main: { setAlpha: vi.fn() } },
        });
        mode.boardScenes = [scene(), scene(), scene()];
        mode.versusHud = { showVictory: vi.fn(), clearVictory: vi.fn() };
        mode._getPlayerColorScheme = (i) => ({ primary: ['#3B82F6', '#EF4444', '#10B981'][i] });
        return mode;
    }

    it('freezes the boards, celebrates each winner in their colour and dims the rest', async () => {
        vi.useFakeTimers();
        const mode = createBeatMode();
        const beat = mode._playVictoryBeat([0, 2]);
        expect(mode.multiplayerState.isPaused).toBe(true);
        expect(mode.boardScenes[0].sharedEffects.playVictory).toHaveBeenCalledWith({ color: '#3B82F6' });
        expect(mode.boardScenes[2].sharedEffects.playVictory).toHaveBeenCalledWith({ color: '#10B981' });
        expect(mode.boardScenes[1].sharedEffects.playVictory).not.toHaveBeenCalled();
        expect(mode.boardScenes[1].cameras.main.setAlpha).toHaveBeenCalledWith(0.4);
        expect(mode.versusHud.showVictory).toHaveBeenCalledWith([0, 2]);
        expect(mode.versusHud.clearVictory).not.toHaveBeenCalled();

        await vi.runAllTimersAsync();
        await expect(beat).resolves.toBe(true);
        expect(mode.versusHud.clearVictory).toHaveBeenCalled();
    });

    it('keeps the next victory visible when the previous beat ends', async () => {
        vi.useFakeTimers();
        const mode = createBeatMode();
        const beat = mode._playVictoryBeat([1]);
        await vi.advanceTimersByTimeAsync(500);
        mode._startGeneration = 6;
        const next = mode._playVictoryBeat([0, 2]);
        await vi.advanceTimersByTimeAsync(1900);
        await expect(beat).resolves.toBe(false);
        expect(mode.versusHud.clearVictory).not.toHaveBeenCalled();
        await vi.runAllTimersAsync();
        await expect(next).resolves.toBe(true);
        expect(mode.versusHud.clearVictory).toHaveBeenCalledOnce();
    });
});
