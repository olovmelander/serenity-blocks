import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    applyGarbage, fillBag, hardDrop, spawnPiece,
} from '../../src/core/game.js';
import { prepareSingleLineClear } from './helpers/single-line-clear.js';
import { MultiPlayerState } from '../../src/core/multi-player-state.js';
import { LocalBotManager } from '../../src/core/ai/local-bot-manager.js';
import { gravityBoardKey, readGravityBoard } from '../../src/core/ai/gravity-search.js';
import { bindLegacySessionRng } from '../../src/core/session-rng.js';
import { enqueueInputEdge } from '../../src/core/player-input-state.js';
import { INPUT_DISPOSITIONS } from '../../src/core/simulation-tick.js';
import * as fixedTick from '../../src/core/game-modes/local-multiplayer-fixed-tick.js';
import {
    DEMO_FIXED_SIMULATION_CLOCK,
    DEMO_LEGACY_SIMULATION_CLOCK,
} from '../../src/core/demo/DemoRecorder.js';
import {
    applyLocalMultiplayerFixedCommand,
    captureLocalMultiplayerClock,
    configureLocalMultiplayerSimulationClock,
    createLocalMultiplayerFixedPhysicsCallbacks,
    drainLocalMultiplayerRound,
    retireLocalMultiplayerRound,
    startLocalMultiplayerModeLoop,
    stopLocalMultiplayerModeLoop,
} from '../../src/core/game-modes/local-multiplayer-loop.js';

function createController() {
    return {
        fixedTickInputAdapter: null,
        clearFixedTickInput: vi.fn(),
        setFixedTickInputAdapter(adapter = null) {
            this.fixedTickInputAdapter = adapter;
        },
    };
}

function createFrameRateController({ throwOnStart = false } = {}) {
    return {
        isRunning: false,
        renderCallback: null,
        updateCallback: null,
        startHybridLoop: vi.fn(function startHybridLoop(updateCallback, renderCallback) {
            if (throwOnStart) throw new Error('FRC start failed');
            this.updateCallback = updateCallback;
            this.renderCallback = renderCallback;
            this.isRunning = true;
        }),
        stopHybridLoop: vi.fn(function stopHybridLoop() {
            this.isRunning = false;
            this.updateCallback = null;
            this.renderCallback = null;
        }),
    };
}

function createMode(config = {}, frcOptions = {}) {
    const matchConfig = {
        attackStyle: 'standard',
        endCondition: 'frags',
        endConditionValue: 7,
        isInfinityLMS: false,
        levelProgression: false,
        numPlayers: 2,
        playerSlots: [
            { kind: 'human', slot: 0 },
            { kind: 'human', slot: 1 },
        ],
        ...config,
    };
    const multiplayerState = new MultiPlayerState(matchConfig.numPlayers);
    multiplayerState.setMatchConfig(matchConfig);
    multiplayerState.reset();
    multiplayerState.isPaused = false;
    const frameRateController = createFrameRateController(frcOptions);
    const inputController = createController();
    const gamepadController = createController();
    const physicsCallbacks = multiplayerState.players.map(() => ({ spawnPiece: vi.fn() }));
    const topOutBindings = [];
    return {
        _gameLoopGeneration: 0,
        _getPhysicsCallbacks: vi.fn((playerNum) => physicsCallbacks[playerNum - 1]),
        _handleFixedTickTopOutBatch: vi.fn(() => Promise.resolve(true)),
        _isBotPlayer: vi.fn(() => false),
        _syncBoardScenes: vi.fn(),
        _updateMultiplayerStats: vi.fn(),
        _topOutBindings: topOutBindings,
        animationFrameId: null,
        boardScenes: [],
        botManager: null,
        deps: {
            frameRateController,
            gamepadController,
            getMultiplayerPhysicsCallbacks: (playerNum, options) => {
                topOutBindings[playerNum - 1] = options?.onPlayerTopOut;
                return physicsCallbacks[playerNum - 1];
            },
            inputController,
            settingsManager: {
                get: () => ({
                    arr: 40,
                    dasDelay: 130,
                    reducedMotion: false,
                    softDropInterval: 25,
                }),
            },
            soundManager: {
                sfxPlayer: {
                    playDrop: vi.fn(),
                    playMove: vi.fn(),
                    playRotate: vi.fn(),
                },
            },
        },
        isRunning: true,
        matchConfig,
        multiplayerState,
        usingHybridLoop: false,
    };
}

describe('Local Multiplayer fixed mode integration', () => {
    beforeEach(() => {
        vi.stubGlobal('window', {
            gamepadController: { advanceGameplayInput: vi.fn() },
            inputController: { updateDAS: vi.fn() },
            localStorage: { getItem: vi.fn(() => null) },
            location: { search: '?fixedTick=1' },
            matchMedia: vi.fn(() => ({ matches: false })),
        });
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 81));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('uses one FrameRateController owner and keeps render observer-only', () => {
        const mode = createMode();
        expect(configureLocalMultiplayerSimulationClock(mode))
            .toBe(DEMO_FIXED_SIMULATION_CLOCK);

        startLocalMultiplayerModeLoop(mode);
        const { frameRateController, inputController, gamepadController } = mode.deps;
        expect(frameRateController.startHybridLoop).toHaveBeenCalledOnce();
        expect(requestAnimationFrame).not.toHaveBeenCalled();
        expect(inputController.fixedTickInputAdapter).not.toBeNull();
        expect(gamepadController.fixedTickInputAdapter).not.toBeNull();

        frameRateController.updateCallback(0, 1000 / 60);
        expect(mode.multiplayerState.players.map((player) => player.simFrame)).toEqual([1, 1]);
        frameRateController.renderCallback();
        expect(mode._updateMultiplayerStats).toHaveBeenCalledOnce();
        expect(mode._syncBoardScenes).toHaveBeenCalledOnce();
        expect(mode.multiplayerState.players.map((player) => player.simFrame)).toEqual([1, 1]);

        stopLocalMultiplayerModeLoop(mode);
        expect(frameRateController.isRunning).toBe(false);
        expect(inputController.fixedTickInputAdapter).toBeNull();
        expect(gamepadController.fixedTickInputAdapter).toBeNull();
    });

    it('reuses round callbacks across high-refresh updates and retires them before the next round', () => {
        const run = vi.spyOn(fixedTick, 'runLocalMultiplayerFixedTicks');
        const mode = createMode();
        const { frameRateController } = mode.deps;
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        for (let frame = 0; frame < 240; frame += 1) {
            frameRateController.updateCallback(0, 1000 / 240);
        }
        expect(run).toHaveBeenCalledTimes(240);
        const options = run.mock.calls.map((call) => call[2]);
        expect(new Set(options).size).toBe(1);
        const [first] = options;
        expect(first.getPlayDropCallback(0)).toBe(first.getPlayDropCallback(1));
        expect(first.shouldContinue()).toBe(true);
        expect(mode.multiplayerState.players.map((p) => p.simFrame)).toEqual([60, 60]);

        startLocalMultiplayerModeLoop(mode);
        frameRateController.updateCallback(0, 1000 / 60);
        const next = run.mock.calls.at(-1)[2];
        expect(next).not.toBe(first);
        expect(next.shouldContinue()).toBe(true);
        expect(first.shouldContinue()).toBe(false);
        stopLocalMultiplayerModeLoop(mode);
        expect(next.shouldContinue()).toBe(false);
    });

    it.each([30, 60, 144])('reports one second from the fixed match clock at %i Hz', (rate) => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        for (let frame = 0; frame < rate; frame += 1) {
            mode.deps.frameRateController.updateCallback(0, 1000 / rate);
        }

        expect(captureLocalMultiplayerClock(mode)).toMatchObject({
            simulationClock: DEMO_FIXED_SIMULATION_CLOCK,
            usesFixedTiming: true,
            matchFrames: 60,
            roundFrames: 60,
        });
        expect(captureLocalMultiplayerClock(mode).matchMs).toBeCloseTo(1000, 8);
        expect(captureLocalMultiplayerClock(mode).roundMs).toBeCloseTo(1000, 8);
    });

    it('excludes paused wall time and resets only the round clock between fixed rounds', () => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        mode.deps.frameRateController.updateCallback(0, 1000 / 30);
        const firstRound = captureLocalMultiplayerClock(mode);
        mode.multiplayerState.isPaused = true;
        mode.deps.frameRateController.updateCallback(5000, 5000);
        expect(captureLocalMultiplayerClock(mode)).toEqual(firstRound);

        stopLocalMultiplayerModeLoop(mode);
        mode.multiplayerState.reset();
        mode.multiplayerState.isPaused = false;
        startLocalMultiplayerModeLoop(mode);
        mode.deps.frameRateController.updateCallback(0, 1000 / 60);

        expect(captureLocalMultiplayerClock(mode)).toMatchObject({
            matchFrames: 3,
            roundFrames: 1,
        });
        expect(captureLocalMultiplayerClock(mode).matchMs).toBeCloseTo(50, 8);
        expect(captureLocalMultiplayerClock(mode).roundMs).toBeCloseTo(1000 / 60, 8);
    });

    it('keeps legacy duration capture on the existing wall clock', () => {
        window.location.search = '?fixedTick=0';
        const now = vi.spyOn(Date, 'now').mockReturnValue(9000);
        const mode = createMode();
        mode.matchStartTime = 2000;
        mode.roundStartTime = 5000;
        configureLocalMultiplayerSimulationClock(mode);

        expect(captureLocalMultiplayerClock(mode)).toEqual({
            simulationClock: DEMO_LEGACY_SIMULATION_CLOCK,
            usesFixedTiming: false,
            matchFrames: null,
            matchMs: 7000,
            roundFrames: null,
            roundMs: 4000,
        });
        now.mockRestore();
    });

    it('applies P1 keyboard and P2 gamepad queues to distinct boards on the same tick', () => {
        const mode = createMode();
        mode.multiplayerState.players.forEach((player) => {
            fillBag(player.nextPieces, () => 0.25);
            spawnPiece(player);
        });
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        const [player1, player2] = mode.multiplayerState.players;
        const initialX = [player1.currentPiece.x, player2.currentPiece.x];
        enqueueInputEdge(player1.playerInput, {
            tick: 1, subframe: 0, action: 'move', value: -1, phase: 'down',
        });
        enqueueInputEdge(player2.playerInput, {
            tick: 1, subframe: 0, action: 'move', value: 1, phase: 'down',
        });
        const keyboardContext = { playerIndex: 0, gameState: player1 };
        const gamepadContext = { playerIndex: 1, gameState: player2 };
        expect(mode.deps.inputController.fixedTickInputAdapter.acceptSource(keyboardContext)).toBe(true);
        expect(mode.deps.gamepadController.fixedTickInputAdapter.acceptSource(gamepadContext)).toBe(true);

        mode.deps.frameRateController.updateCallback(0, 1000 / 60);

        expect(player1.currentPiece.x).toBe(initialX[0] - 1);
        expect(player2.currentPiece.x).toBe(initialX[1] + 1);
        expect(player1.simFrame).toBe(1);
        expect(player2.simFrame).toBe(1);
    });

    it('resolves stable unique top-outs only after the shared player barrier', () => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        const [player1, player2] = mode.multiplayerState.players;

        expect(mode._topOutBindings[1](1, player2)).toBe(true);
        expect(mode._topOutBindings[0](0, player1)).toBe(true);
        expect(mode._topOutBindings[1](1, player2)).toBe(true);
        expect(mode._handleFixedTickTopOutBatch).not.toHaveBeenCalled();

        mode.deps.frameRateController.updateCallback(0, 1000 / 60);

        expect(mode._handleFixedTickTopOutBatch).toHaveBeenCalledOnce();
        expect(mode._handleFixedTickTopOutBatch.mock.calls[0][0]).toEqual([0, 1]);
        stopLocalMultiplayerModeLoop(mode);
        expect(mode._topOutBindings[0](0, player1)).toBe(false);
        expect(mode._handleFixedTickTopOutBatch).toHaveBeenCalledOnce();
    });

    it('cannot award a frag to a clear that settled after a blocked spawn in the same tick', () => {
        const mode = createMode({ numPlayers: 3, gameType: 'survivor' });
        const state = mode.multiplayerState;
        const [first, second] = state.players;
        mode._handleFixedTickTopOutBatch = (indices) => state.handlePlayerDeaths(indices);
        mode.deps.getMultiplayerPhysicsCallbacks = (num, { onPlayerTopOut }) => {
            const player = state.players[num - 1];
            return { spawnPiece: () => spawnPiece(player, null, () => onPlayerTopOut(num - 1, player)) };
        };
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);

        // A central tower of squares leaves room for just one more piece.
        first.nextPieces = Array(14).fill('O');
        for (let i = 0; i < 10; i++) {
            spawnPiece(first);
            hardDrop(first, null, {});
        }
        spawnPiece(first);

        // A single clears in 200 ms. Drop the last square on that same twelfth tick.
        prepareSingleLineClear(second);
        hardDrop(second, null, { onGarbageReady: (summary) => state.handleGarbageSummary(1, summary) });
        enqueueInputEdge(first.playerInput, {
            tick: 12, subframe: 0, action: 'hardDrop', phase: 'down',
        });
        const tick = () => mode.deps.frameRateController.updateCallback(0, 1000 / 60);
        for (let i = 0; i < 11; i++) tick();
        expect(first.isGameOver).toBe(false);
        expect(second.isProcessingPhysics).toBe(true);
        tick();

        expect(state.deaths).toEqual([1, 0, 0]);
        expect(state.getGarbageQueue(2).getTotalLines()).toBeGreaterThan(0);
        expect(state.frags).toEqual([0, 0, 0]);
        expect(state.getGarbageQueue(0).isEmpty()).toBe(true);
        stopLocalMultiplayerModeLoop(mode);
        state.reset();
    });

    it('retires the exact fixed owner when asynchronous batch resolution fails', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const mode = createMode();
        mode._handleFixedTickTopOutBatch.mockRejectedValue(new Error('outcome failed'));
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        const player1 = mode.multiplayerState.players[0];
        mode._topOutBindings[0](0, player1);

        mode.deps.frameRateController.updateCallback(0, 1000 / 60);
        await vi.waitFor(() => expect(mode._localSimulationLoop.fixedRuntime.active).toBe(false));

        expect(mode.deps.frameRateController.isRunning).toBe(false);
        expect(mode.deps.inputController.fixedTickInputAdapter).toBeNull();
        expect(mode.deps.gamepadController.fixedTickInputAdapter).toBeNull();
        expect(error).toHaveBeenCalledOnce();
    });

    it('claims paused input but permits the rest of an already-started player barrier', () => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        const player2 = mode.multiplayerState.players[1];
        const context = { playerIndex: 1, gameState: player2 };
        mode.multiplayerState.isPaused = true;

        expect(mode.deps.gamepadController.fixedTickInputAdapter.isEnabled(context)).toBe(true);
        expect(mode.deps.gamepadController.fixedTickInputAdapter.acceptSource(context)).toBe(false);
        mode._localSimulationLoop.fixedTickBarrierActive = true;
        expect(mode.deps.gamepadController.fixedTickInputAdapter.acceptSource(context)).toBe(true);
    });

    it('replays an actual seeded opponent at 60 and 165 Hz across a catch-up frame', () => {
        window.location.search = '';
        const run = (hz) => {
            const slots = [{ kind: 'human' }, { kind: 'bot', difficulty: 10 }];
            const mode = createMode({ playerSlots: slots });
            const mp = mode.multiplayerState;
            mp.sharedPieceSeed = 1006;
            const bot = mp.players[1];
            bindLegacySessionRng(bot, mp.sharedPieceSeed);
            fillBag(bot.nextPieces, bot.randomGenerator);
            spawnPiece(bot);
            const waves = [];
            const attacks = [];
            const commands = [];
            mp.onAttack = (from, to, lines) => attacks.push([mp.players[from].simFrame, from, to, lines]);
            mode.deps.getMultiplayerPhysicsCallbacks = (playerNum) => {
                const i = playerNum - 1;
                return {
                    spawnPiece: () => {
                        const state = mp.players[i];
                        const queue = mp.getGarbageQueue(i);
                        for (let burst = queue.dequeueLineBurst(); burst.length; burst = queue.dequeueLineBurst()) {
                            applyGarbage(state, burst);
                        }
                        return spawnPiece(state);
                    },
                    onLineClear: (lines, _holes, _masks, _rows, wave) => {
                        waves.push([mp.players[i].simFrame, i, wave, lines]);
                    },
                    onGarbageReady: (summary) => mp.handleGarbageSummary(i, summary),
                };
            };
            mode.botManager = new LocalBotManager({ multiplayerState: mp, actionFactory: () => ({}) });
            mode.botManager.configure(slots);
            mode._isBotPlayer = (i) => i === 1;
            let prepared = 0;
            const precompute = mode.botManager.precomputeFixedSearch.bind(mode.botManager);
            mode.botManager.precomputeFixedSearch = (...args) => {
                const batches = precompute(...args);
                prepared += batches;
                return batches;
            };
            const controller = mode.botManager.controllers.get(1);
            const trace = [];
            const adopt = controller.adoptPlan.bind(controller);
            controller.adoptPlan = (plan) => {
                trace.push([bot.simFrame, plan.actions]);
                adopt(plan);
            };
            const advance = mode.botManager.advanceFixedInput.bind(mode.botManager);
            mode.botManager.advanceFixedInput = (i, context) => advance(i, {
                ...context,
                emit: (command) => {
                    const accepted = context.emit(command);
                    commands.push([command.tick, command.action, command.value, accepted]);
                    return accepted;
                },
            });
            expect(configureLocalMultiplayerSimulationClock(mode)).toBe(DEMO_FIXED_SIMULATION_CLOCK);
            startLocalMultiplayerModeLoop(mode);
            const logic = mode.deps.frameRateController.updateCallback;
            logic(50, 50);
            let elapsed = 50;
            while (elapsed < 30000 - 1e-6) {
                const dt = Math.min(elapsed >= 8000 && elapsed < 8017 ? 50 : 1000 / hz, 30000 - elapsed);
                elapsed += dt; logic(elapsed, dt);
            }
            const result = {
                trace,
                waves,
                attacks,
                commands,
                board: gravityBoardKey(readGravityBoard(bot.boardGrid).cells),
                score: bot.score,
                locks: bot.piecesPlaced,
                frames: bot.simFrame,
            };
            stopLocalMultiplayerModeLoop(mode);
            mode.botManager.destroy();
            if (hz === 165) expect(prepared).toBeGreaterThan(0);
            return result;
        };
        const regular = run(60);
        expect(regular.trace.length).toBeGreaterThan(2);
        expect(regular.locks).toBeGreaterThan(1);
        expect(regular.waves.some((wave) => wave[2] >= 2)).toBe(true);
        expect(regular.attacks.length).toBeGreaterThan(0);
        expect(run(165)).toEqual(regular);
    });

    it('drives all-human clear animations inside the opted-in barrier', () => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        const { players } = mode.multiplayerState;
        const spawns = [];
        players.forEach((state) => {
            prepareSingleLineClear(state);
            hardDrop(state, null, { spawnPiece: () => spawns.push(state.simFrame) }, { fixedTick: true });
        });
        for (let frame = 0; frame < 30; frame++) {
            mode.deps.frameRateController.updateCallback(0, 1000 / 30);
        }
        expect(players.map((state) => state.lines)).toEqual([1, 1]);
        expect(spawns).toHaveLength(2);
        expect(spawns[0]).toBe(spawns[1]);
        stopLocalMultiplayerModeLoop(mode);
    });

    it('keeps the human clock when a saved bot sits outside the current roster', () => {
        window.location.search = '';
        const mode = createMode({ playerSlots: [{ kind: 'human' }, { kind: 'human' }, { kind: 'bot' }] });
        expect(configureLocalMultiplayerSimulationClock(mode)).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        expect(mode.multiplayerState.players.every((player) => !player.useFixedCascade)).toBe(true);
    });

    it('plays the hot potato on the fixed clock: its hand-off runs on fixed ticks', () => {
        const mode = createMode({ attackStyle: 'hot_potato', hotPotato: true });
        expect(configureLocalMultiplayerSimulationClock(mode)).toBe(DEMO_FIXED_SIMULATION_CLOCK);
        startLocalMultiplayerModeLoop(mode);
        mode.multiplayerState.potatoRandom = () => 0;

        for (let frame = 0; frame < 119; frame += 1) mode.deps.frameRateController.updateCallback(0, 1000 / 60);
        expect(mode.multiplayerState.getHotPotatoState().holderTeam).toBeNull();
        mode.deps.frameRateController.updateCallback(0, 1000 / 60); // 120 ticks: two seconds
        expect(mode.multiplayerState.getHotPotatoState().holderTeam).not.toBeNull();
        stopLocalMultiplayerModeLoop(mode);
    });

    it.each([
        ['Infinity LMS', { isInfinityLMS: true }],
        ['time limit', { endCondition: 'time' }],
    ])('falls back completely for unsupported %s matches', (_label, config) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const mode = createMode(config);

        expect(configureLocalMultiplayerSimulationClock(mode))
            .toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(false);
        expect(mode.multiplayerState.players.every(
            (player) => player.simulationClock === DEMO_LEGACY_SIMULATION_CLOCK,
        )).toBe(true);
        expect(warn).toHaveBeenCalledOnce();
    });

    it('preserves the exact legacy RAF/DAS/render path when the flag is off', () => {
        window.location.search = '?fixedTick=0';
        const mode = createMode();
        mode.multiplayerState.lastTime = 10;
        const callbacks = [];
        requestAnimationFrame.mockImplementation((callback) => {
            callbacks.push(callback);
            return callbacks.length;
        });

        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        callbacks[0](26);

        expect(mode.deps.frameRateController.startHybridLoop).not.toHaveBeenCalled();
        expect(window.inputController.updateDAS).toHaveBeenCalledWith(16);
        expect(window.gamepadController.advanceGameplayInput).toHaveBeenCalledWith(26, 16);
        expect(mode._updateMultiplayerStats).toHaveBeenCalledWith(1);
        expect(mode._syncBoardScenes).toHaveBeenCalledOnce();
        expect(callbacks).toHaveLength(2);
    });

    it('latches the fixed clock across an in-place round reset', () => {
        const mode = createMode();
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        mode.deps.frameRateController.updateCallback(0, 1000 / 30);
        stopLocalMultiplayerModeLoop(mode);
        mode.multiplayerState.reset();
        mode.multiplayerState.isPaused = false;
        window.location.search = '?fixedTick=0';

        startLocalMultiplayerModeLoop(mode);
        mode.deps.frameRateController.updateCallback(0, 1000 / 60);

        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(true);
        expect(mode._localSimulationLoop.fixedRuntime.simFrame).toBe(3);
        expect(mode.multiplayerState.players.map((player) => player.simFrame)).toEqual([1, 1]);
    });

    it('atomically falls back to legacy after FrameRateController startup throws', () => {
        const mode = createMode({}, { throwOnStart: true });
        configureLocalMultiplayerSimulationClock(mode);

        expect(() => startLocalMultiplayerModeLoop(mode)).not.toThrow();
        expect(mode._localSimulationLoop.fixedRuntime.active).toBe(false);
        expect(mode._localSimulationLoop.fixedLoop).toBeNull();
        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(false);
        expect(mode._localSimulationLoop.simulationClock).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        expect(mode.multiplayerState.players.every(
            (player) => player.simulationClock === DEMO_LEGACY_SIMULATION_CLOCK,
        )).toBe(true);
        expect(mode.deps.inputController.fixedTickInputAdapter).toBeNull();
        expect(mode.deps.gamepadController.fixedTickInputAdapter).toBeNull();
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('retires fixed runtime ownership when callback construction throws', () => {
        const mode = createMode();
        mode.deps.getMultiplayerPhysicsCallbacks = vi.fn(() => {
            throw new Error('callback construction failed');
        });
        configureLocalMultiplayerSimulationClock(mode);

        expect(() => startLocalMultiplayerModeLoop(mode)).not.toThrow();

        expect(mode._localSimulationLoop.fixedRuntime.active).toBe(false);
        expect(mode._localSimulationLoop.fixedLoop).toBeNull();
        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(false);
        expect(mode.deps.frameRateController.startHybridLoop).not.toHaveBeenCalled();
        expect(mode.deps.inputController.fixedTickInputAdapter).toBeNull();
        expect(mode.deps.gamepadController.fixedTickInputAdapter).toBeNull();
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('does not stop a foreign FrameRateController owner and falls back to legacy', () => {
        const mode = createMode();
        const foreignUpdate = vi.fn();
        const foreignRender = vi.fn();
        Object.assign(mode.deps.frameRateController, {
            isRunning: true,
            updateCallback: foreignUpdate,
            renderCallback: foreignRender,
        });
        configureLocalMultiplayerSimulationClock(mode);

        startLocalMultiplayerModeLoop(mode);

        expect(mode.deps.frameRateController.stopHybridLoop).not.toHaveBeenCalled();
        expect(mode.deps.frameRateController.updateCallback).toBe(foreignUpdate);
        expect(mode.deps.frameRateController.renderCallback).toBe(foreignRender);
        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(false);
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('falls back before startup when either fixed-input controller lacks capabilities', () => {
        const mode = createMode();
        delete mode.deps.gamepadController.setFixedTickInputAdapter;

        expect(configureLocalMultiplayerSimulationClock(mode)).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        startLocalMultiplayerModeLoop(mode);

        expect(mode.deps.frameRateController.startHybridLoop).not.toHaveBeenCalled();
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('cleans an exact partial adapter install before falling back to legacy', () => {
        const mode = createMode();
        mode.deps.gamepadController.setFixedTickInputAdapter = vi.fn();
        configureLocalMultiplayerSimulationClock(mode);

        startLocalMultiplayerModeLoop(mode);

        expect(mode.deps.inputController.fixedTickInputAdapter).toBeNull();
        expect(mode.deps.gamepadController.fixedTickInputAdapter).toBeNull();
        expect(mode.deps.frameRateController.startHybridLoop).not.toHaveBeenCalled();
        expect(mode._localSimulationLoop.fixedTickEnabled).toBe(false);
        expect(requestAnimationFrame).toHaveBeenCalledOnce();
    });

    it('retires timer/input ownership before awaiting captured cascade physics', async () => {
        const mode = createMode();
        const rngDescriptor = Object.freeze({
            algorithm: 'lcg-v1', seed: 0, stream: 'pieces:shared-v1',
        });
        mode.multiplayerState.rngDescriptor = rngDescriptor;
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);
        let resolvePhysics;
        mode.multiplayerState.players[0].latestPhysicsPromise = new Promise((resolve) => {
            resolvePhysics = resolve;
        });

        const retired = retireLocalMultiplayerRound(mode);
        expect(retired.rngDescriptor).toBe(rngDescriptor);
        const drainPromise = drainLocalMultiplayerRound(mode, retired);
        expect(mode._localSimulationLoop.fixedRuntime.active).toBe(false);
        expect(mode.deps.inputController.fixedTickInputAdapter).toBeNull();
        expect(mode.multiplayerState.players.every((player) => player.isStopped)).toBe(true);

        resolvePhysics();
        await expect(drainPromise).resolves.toBe(true);
    });

    it('rejects a retired drain after an in-place reset adopts a new RNG owner', async () => {
        const mode = createMode();
        mode.multiplayerState.rngDescriptor = Object.freeze({
            algorithm: 'lcg-v1', seed: 11, stream: 'pieces:shared-v1',
        });
        configureLocalMultiplayerSimulationClock(mode);
        startLocalMultiplayerModeLoop(mode);

        const retired = retireLocalMultiplayerRound(mode);
        mode.multiplayerState.reset();
        mode.multiplayerState.rngDescriptor = Object.freeze({
            algorithm: 'lcg-v1', seed: 12, stream: 'pieces:shared-v1',
        });

        await expect(drainLocalMultiplayerRound(mode, retired)).resolves.toBe(false);
    });
});

describe('Local Multiplayer fixed command and callback policy', () => {
    it('applies stable unique death batches and leaves the match to its owner to judge', () => {
        const multiplayerState = new MultiPlayerState(3);
        multiplayerState.setMatchConfig({ endCondition: 'frags', endConditionValue: 1 });
        multiplayerState.lastAttackerIds = [1, null, 1];
        const checkWinCondition = vi.spyOn(multiplayerState, 'checkWinCondition');

        expect(multiplayerState.handlePlayerDeaths([2, 0, 2, -1, 4])).toEqual([0, 2]);
        expect(multiplayerState.players.map((player) => player.isAlive)).toEqual([false, true, false]);
        expect(multiplayerState.deaths).toEqual([1, 0, 1]);
        // These counters are one round's; the mode judges match totals (or OdysseyBotMatch
        // calls checkWinCondition for its duel). Judging here froze 3-4 player matches.
        expect(checkWinCondition).not.toHaveBeenCalled();
        expect(multiplayerState.isGameOver).toBe(false);
    });

    it('declares tied same-tick frag leaders a draw instead of favoring player zero', () => {
        const multiplayerState = new MultiPlayerState(2);
        multiplayerState.setMatchConfig({ endCondition: 'frags', endConditionValue: 1 });
        multiplayerState.lastAttackerIds = [1, 0];

        expect(multiplayerState.handlePlayerDeaths([1, 0])).toEqual([0, 1]);
        multiplayerState.checkWinCondition(); // as OdysseyBotMatch judges its duel

        expect(multiplayerState.frags).toEqual([1, 1]);
        expect(multiplayerState.isGameOver).toBe(true);
        expect(multiplayerState.winner).toBeNull();
    });

    it('declares tied same-tick team frag leaders a draw instead of favoring team zero', () => {
        const multiplayerState = new MultiPlayerState(4);
        multiplayerState.setMatchConfig({
            endCondition: 'frags',
            endConditionValue: 1,
            isTeamMode: true,
            playerTeams: [0, 0, 1, 1],
        });
        multiplayerState.lastAttackerIds = [2, null, 0, null];

        expect(multiplayerState.handlePlayerDeaths([2, 0])).toEqual([0, 2]);
        multiplayerState.checkWinCondition();

        expect(multiplayerState.frags).toEqual([1, 0, 1, 0]);
        expect(multiplayerState.isGameOver).toBe(true);
        expect(multiplayerState.winner).toBeNull();
    });

    it.each([
        [false, [100, 100, 50, 50], null],
        [false, [150, 100, 50, 50], 0],
        [true, [120, 30, 50, 100], null],
        [true, [120, 30, 80, 90], 'Team B'],
    ])('judges timed standings after expiry (teams %s, scores %j)', (isTeamMode, scores, winner) => {
        const state = new MultiPlayerState(4);
        state.setMatchConfig({
            endCondition: 'time',
            endConditionValue: 1,
            isTeamMode,
            playerTeams: [0, 0, 1, 1],
        });
        scores.forEach((value, i) => { state.players[i].score = value; });
        state.matchStartTime = Date.now();
        expect(state.checkWinCondition()).toBe(false);
        state.matchStartTime -= 60000;
        expect(state.checkWinCondition()).toBe(true);
        expect(state.isGameOver).toBe(true);
        expect(state.winner).toBe(winner);
    });

    it('buffers only move/rotate while physics is busy and rejects drops', () => {
        const multiplayerState = new MultiPlayerState(2);
        const gameState = multiplayerState.players[0];
        gameState.isProcessingPhysics = true;
        const context = { gameState, isEnabled: () => true };

        expect(applyLocalMultiplayerFixedCommand(
            { action: 'move', value: -1 },
            context,
        )).toBe(INPUT_DISPOSITIONS.DEFERRED_PHYSICS);
        expect(applyLocalMultiplayerFixedCommand(
            { action: 'hardDrop' },
            context,
        )).toBe(INPUT_DISPOSITIONS.REJECTED_PHYSICS);
        expect(gameState.inputQueue).toEqual({ type: 'move', dir: -1 });
    });

    it('replaces live callback hit-stop writes with deterministic fixed policy', () => {
        const multiplayerState = new MultiPlayerState(2);
        const gameState = multiplayerState.players[0];
        const liveProducer = vi.fn(() => { gameState.hitStopRemaining = 13; });
        const callbacks = createLocalMultiplayerFixedPhysicsCallbacks({
            onHardDrop: liveProducer,
            onLineClearImpact: liveProducer,
            onPerfectClear: liveProducer,
        }, gameState, () => true);

        callbacks.onHardDrop();
        expect(gameState.hitStopRemaining).toBe(30);
        gameState.hitStopRemaining = 0;
        callbacks.onLineClearImpact(2);
        expect(gameState.hitStopRemaining).toBe(0);
        callbacks.onLineClearImpact(4);
        expect(gameState.hitStopRemaining).toBe(70);
        callbacks.onPerfectClear();
        expect(gameState.hitStopRemaining).toBe(110);
        expect(liveProducer).toHaveBeenCalledTimes(4);
    });
});
