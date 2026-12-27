import {
    afterEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { DemoPlayer } from '../../src/core/demo/DemoPlayer.js';
import {
    DemoRecorder,
    DEMO_COMMAND_INPUT_FORMAT,
    DEMO_FIXED_CLOCK_VERSION,
    DEMO_FIXED_SIMULATION_CLOCK,
    DEMO_LEGACY_SIMULATION_CLOCK,
    DEMO_TICK_MS,
    LEGACY_DEMO_HIT_STOP_ENABLED,
} from '../../src/core/demo/DemoRecorder.js';
import { captureGameStateSnapshot, restoreGameStateSnapshot } from '../../src/core/demo/demo-state.js';
import { startDas } from '../../src/core/das.js';
import {
    GameState,
    fillBag,
    lockPiece,
    spawnPiece,
} from '../../src/core/game.js';
import { processPhysics } from '../../src/core/physics.js';
import { enqueueInputEdge } from '../../src/core/player-input-state.js';
import { seededRandom } from '../../src/utils/helpers.js';

function makeDemo(overrides = {}) {
    return {
        version: '2.0',
        sim: { tickMs: DEMO_TICK_MS, durationFrames: 600 },
        initialState: { seed: 7, level: 1 },
        inputs: [],
        metadata: { duration: 10000 },
        ...overrides,
    };
}

describe('Demo replay clock', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('rebases playback speed changes from the current playhead', () => {
        let clock = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo());
        player.isPlaying = true;
        player.playheadMs = 1000;
        player.lastWallTime = 1000;

        clock = 1250;
        expect(player.setPlaybackSpeed(4)).toBe(4);
        expect(player.getCurrentTime()).toBe(1250);

        clock = 1500;
        expect(player.getCurrentTime()).toBe(2250);
    });

    it('keeps paused playback time stable until resume', () => {
        let clock = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo());
        player.isPlaying = true;
        player.playheadMs = 1000;
        player.lastWallTime = 1000;
        player.gameState = new GameState();

        clock = 1500;
        player.pausePlayback();
        expect(player.getCurrentTime()).toBe(1500);

        clock = 3000;
        expect(player.getCurrentTime()).toBe(1500);

        player.resumePlayback();
        clock = 3500;
        expect(player.getCurrentTime()).toBe(2000);
    });

    it('does not complete replay just because seek lands on a game-over state before duration', async () => {
        const clock = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({ metadata: { duration: 10000 } }));
        player.callbacks = {};
        player.gameState = new GameState();
        player.isPlaying = true;
        player.lastWallTime = 1000;
        player.onPlaybackEnd = vi.fn();
        player._advanceTo = vi.fn(async (targetMs) => {
            player.lastSimulatedTime = targetMs;
            player.gameState.isGameOver = true;
        });
        player._scheduleLoop = vi.fn();

        await player.seek(5000);
        await player._loop();

        expect(player.onPlaybackEnd).not.toHaveBeenCalled();
        expect(player.isPlaying).toBe(true);
        expect(player._scheduleLoop).toHaveBeenCalled();
    });

    it('plays the final drop before presenting results even if a frame falls just inside the end tolerance', async () => {
        let clock = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({ inputs: [{ f: 600, a: 'hardDrop' }] }));
        player.gameState = new GameState();
        player.isPlaying = true;
        player.lastWallTime = clock;
        player.lastSimulatedTime = 9980;
        player.playheadMs = 9980;
        player.playbackSpeed = 2;
        player._scheduleLoop = vi.fn();
        const results = [];
        player.onPlaybackEnd = () => results.push(player.gameState.score);
        player.callbacks = {
            applyCommand({ type }) {
                expect(type).toBe('hardDrop');
                player.gameState.score += 44;
            },
        };

        clock += 5;
        await player._loop();
        expect(results).toEqual([]);
        expect(player.isPlaying).toBe(true);
        clock += 5;
        await player._loop();
        expect(results).toEqual([44]);
        expect(player.isPlaying).toBe(false);
    });

    it('lets gravity lock a resting piece in the final tick after all inputs are spent', async () => {
        let clock = 1000;
        vi.spyOn(performance, 'now').mockImplementation(() => clock);
        const player = new DemoPlayer({});
        const board = new GameState();
        player.loadDemo(makeDemo({
            sim: { tickMs: DEMO_TICK_MS, durationFrames: 30 },
            initialState: { seed: 17, level: 1 },
            inputs: Array.from({ length: 20 }, () => ({ f: 0, a: 'softDrop' })),
            metadata: { duration: 503 },
        }));
        player.gameState = board;
        player.callbacks = { spawnPiece: () => spawnPiece(board) };
        player._resetState();
        player.isPlaying = true;
        player.lastWallTime = clock;
        player._scheduleLoop = vi.fn();
        const results = [];
        player.onPlaybackEnd = () => results.push(board.score);

        clock += 487.5;
        await player._loop();
        expect(player.currentInputIndex).toBe(20);
        expect(board.isGrounded).toBe(true);
        expect(results).toEqual([]);
        clock += 12.5;
        await player._loop();
        expect(board.lockedPieces).toHaveLength(1);
        expect(board.score).toBe(35);
        expect(results).toEqual([]);
        clock += 3;
        await player._loop();
        expect(results).toEqual([35]);
    });

    it('plays timestamp-zero commands once and completes an instant demo', async () => {
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            sim: { tickMs: DEMO_TICK_MS, durationFrames: 0 },
            inputs: [{ f: 0, a: 'hardDrop' }],
            metadata: { duration: 0 },
        }));
        const applyCommand = vi.fn();
        player.callbacks = { applyCommand };
        player.gameState = new GameState();
        player.isPlaying = true;
        player._scheduleLoop = vi.fn();
        player.onPlaybackEnd = vi.fn();
        await player._loop();
        expect(applyCommand).toHaveBeenCalledTimes(1);
        expect(player.onPlaybackEnd).toHaveBeenCalledTimes(1);
        expect(player._scheduleLoop).not.toHaveBeenCalled();
    });

    it('completes replay when the playhead reaches duration', async () => {
        vi.spyOn(performance, 'now').mockImplementation(() => 1000);

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({ metadata: { duration: 10000 } }));
        player.callbacks = {};
        player.gameState = new GameState();
        player.isPlaying = true;
        player.playheadMs = 10000;
        player.lastWallTime = 1000;
        player.onPlaybackEnd = vi.fn();
        player._advanceTo = vi.fn(async () => {});
        player._scheduleLoop = vi.fn();

        await player._loop();

        expect(player.onPlaybackEnd).toHaveBeenCalledTimes(1);
        expect(player.isPlaying).toBe(false);
    });

    it('normalizes v1 timestamp inputs to simulation frames', () => {
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            version: '1.0',
            sim: undefined,
            inputs: [
                { t: 50, a: 'move', d: -1 },
                { t: 17, a: 'rotate', d: 'right' },
            ],
            metadata: { duration: 100 },
        }));

        expect(player.demo.inputs.map((input) => input.f)).toEqual([1, 3]);
        expect(player.demo.inputs.map((input) => input.a)).toEqual(['rotate', 'move']);
        expect(player.demo.inputs[1].t).toBe(Math.round(3 * DEMO_TICK_MS));
        expect(player.demo.sim.inputFormat).toBe(DEMO_COMMAND_INPUT_FORMAT);
        expect(player.demo.initialState.settings.hitStopEnabled)
            .toBe(LEGACY_DEMO_HIT_STOP_ENABLED);
    });

    it('uses the deterministic legacy hit-stop default instead of target state', () => {
        const player = new DemoPlayer({});
        expect(player.loadDemo(makeDemo())).toBe(true);
        player.gameState = new GameState({ hitStopEnabled: false });
        player.callbacks = {};

        player._resetState();

        expect(player.gameState.hitStopEnabled).toBe(LEGACY_DEMO_HIT_STOP_ENABLED);
    });

    it.each([
        ['a missing clock stamp', undefined],
        ['an explicit legacy clock stamp', DEMO_LEGACY_SIMULATION_CLOCK],
    ])('loads %s through the legacy replay clock', (_label, simulationClock) => {
        const player = new DemoPlayer({});
        const demo = makeDemo({
            sim: {
                tickMs: DEMO_TICK_MS,
                durationFrames: 1,
                ...(simulationClock ? { simulationClock } : {}),
            },
        });

        expect(player.loadDemo(demo)).toBe(true);
        expect(player.demo.sim.simulationClock).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        expect(player.lastLoadError).toBeNull();
    });

    it('rejects fixed-clock artifacts until DemoPlayer has a fixed replay adapter', () => {
        const player = new DemoPlayer({});
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(player.loadDemo(makeDemo({
            version: DEMO_FIXED_CLOCK_VERSION,
            sim: {
                tickMs: DEMO_TICK_MS,
                durationFrames: 1,
                simulationClock: DEMO_FIXED_SIMULATION_CLOCK,
            },
        }))).toBe(false);

        expect(player.demo).toBeNull();
        expect(player.lastLoadError).toMatch(/Unsupported simulation clock: fixed60-v1/);
        expect(log).toHaveBeenCalledWith(expect.stringMatching(
            /fixed60-v1.*legacy-variable-v1 is the only implemented replay clock/,
        ));
    });

    it('rejects input formats whose playback semantics are not implemented', () => {
        const player = new DemoPlayer({});
        vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(player.loadDemo(makeDemo({
            sim: {
                tickMs: DEMO_TICK_MS,
                durationFrames: 1,
                inputFormat: 'edges-v1',
            },
        }))).toBe(false);
        expect(player.demo).toBeNull();
    });

    it('clears a previously loaded demo when a later load fails', () => {
        const player = new DemoPlayer({});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(player.loadDemo(makeDemo())).toBe(true);

        expect(player.loadDemo(makeDemo({
            sim: {
                tickMs: DEMO_TICK_MS,
                durationFrames: 1,
                inputFormat: '',
            },
        }))).toBe(false);

        expect(player.demo).toBeNull();
        expect(player.checkpoints).toEqual([]);
        expect(player.currentInputIndex).toBe(0);
    });

    it('rejects unknown demo rules versions before input-format inference', () => {
        const player = new DemoPlayer({});
        vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(player.loadDemo(makeDemo({
            version: '99.0',
            sim: { tickMs: DEMO_TICK_MS, durationFrames: 1 },
        }))).toBe(false);
        expect(player.demo).toBeNull();
    });

    it.each([
        ['missing initial state', { initialState: undefined }],
        ['negative tick', { sim: { tickMs: -16, durationFrames: 1 } }],
        ['unknown rules', {
            version: '99.0',
            sim: {
                tickMs: DEMO_TICK_MS,
                durationFrames: 1,
                inputFormat: DEMO_COMMAND_INPUT_FORMAT,
            },
        }],
    ])('rejects a demo with %s', (_label, overrides) => {
        const player = new DemoPlayer({});
        vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(player.loadDemo(makeDemo(overrides))).toBe(false);
        expect(player.demo).toBeNull();
    });

    it.each([
        ['null entry', null],
        ['unknown action', { t: 0, a: 'warp' }],
        ['missing timing', { a: 'hardDrop' }],
        ['negative timing', { t: -1, a: 'hardDrop' }],
        ['invalid move direction', { t: 0, a: 'move', d: 0 }],
        ['invalid rotate direction', { t: 0, a: 'rotate', d: 'clockwise' }],
        ['unexpected drop payload', { t: 0, a: 'softDrop', d: 'fast' }],
        ['non-boolean queued marker', { t: 0, a: 'hardDrop', q: 1 }],
    ])('rejects the complete demo when it contains a %s', (_label, input) => {
        const player = new DemoPlayer({});
        vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(() => player.loadDemo(makeDemo({ inputs: [input] }))).not.toThrow();
        expect(player.demo).toBeNull();
    });

    it('records accepted commands as v2 frame-indexed inputs', () => {
        const recorder = new DemoRecorder();
        const state = new GameState({
            inputHandling: { dasDelay: 91, dasInterval: 23, softDropInterval: 17 },
        });
        state.randomGenerator = seededRandom(11);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.simFrame = 6;
        state.simTimeMs = 100;

        recorder.startRecording(state, { themeBasedTetrominos: true }, 11);
        recorder.recordCommand({ type: 'move', value: -1 }, state);
        const demo = recorder.stopRecording({
            score: 10,
            lines: 2,
            level: 1,
            durationMs: 100,
            durationFrames: 6,
        });

        expect(demo.version).toBe('2.0');
        expect(demo.initialState.rulesVersion).toBe('2.0');
        expect(demo.sim.tickMs).toBe(DEMO_TICK_MS);
        expect(demo.sim.simulationClock).toBe(DEMO_LEGACY_SIMULATION_CLOCK);
        expect(demo.sim.inputFormat).toBe(DEMO_COMMAND_INPUT_FORMAT);
        expect(demo.initialState.settings).toEqual({
            themeBasedTetrominos: true,
            dasDelay: 91,
            dasInterval: 23,
            softDropInterval: 17,
            hitStopEnabled: true,
        });
        expect(demo.inputs).toEqual([{
            f: 6,
            t: 100,
            a: 'move',
            d: -1,
        }]);
        expect(demo.metadata.durationFrames).toBe(6);
        expect(demo.checkpoints.length).toBeGreaterThan(0);
    });

    it('stamps fixed-clock recordings so legacy playback cannot misinterpret them', () => {
        const recorder = new DemoRecorder();
        const state = new GameState();

        recorder.startRecording(
            state,
            {},
            17,
            'single-player',
            DEMO_FIXED_SIMULATION_CLOCK,
        );

        expect(recorder.getDemo().sim.simulationClock).toBe(DEMO_FIXED_SIMULATION_CLOCK);
        expect(recorder.getDemo().version).toBe(DEMO_FIXED_CLOCK_VERSION);
        expect(recorder.getDemo().initialState.rulesVersion).toBe(DEMO_FIXED_CLOCK_VERSION);
        expect(['1.0', '2.0']).not.toContain(recorder.getDemo().version);
    });

    it('refuses to stamp an undeclared simulation clock as a legacy artifact', () => {
        const recorder = new DemoRecorder();

        expect(() => recorder.startRecording(
            new GameState(),
            {},
            19,
            'single-player',
            'experimental-clock',
        )).toThrow('Unsupported demo simulation clock: experimental-clock');
        expect(recorder.getDemo()).toBeNull();
        expect(recorder.isRecording).toBe(false);
    });

    it('does not restore checkpoint DAS state for accepted-command demos', async () => {
        const checkpointState = new GameState();
        checkpointState.randomGenerator = seededRandom(17);
        fillBag(checkpointState.nextPieces, checkpointState.randomGenerator);
        spawnPiece(checkpointState);
        checkpointState.simFrame = 60;
        checkpointState.simTimeMs = 1000;
        startDas(checkpointState.playerInput.das.moveLeft);
        enqueueInputEdge(checkpointState.playerInput, {
            tick: 61,
            subframe: 0,
            action: 'move',
            value: -1,
            phase: 'up',
        });

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            checkpoints: [{
                f: 60,
                t: 1000,
                inputIndex: 0,
                state: captureGameStateSnapshot(checkpointState),
            }],
        }));
        player.gameState = new GameState();
        player.callbacks = {};
        player._advanceTo = vi.fn(async () => {});

        await player.seek(1500);

        expect(player.gameState.playerInput.das.moveLeft.active).toBe(false);
        expect(player.gameState.playerInput.pendingEdges).toEqual([]);
    });

    it('clears replay-owned input state before returning control to live input', () => {
        const player = new DemoPlayer({});
        player.gameState = new GameState();
        player.gameState.isPaused = true;
        startDas(player.gameState.playerInput.das.moveRight);
        enqueueInputEdge(player.gameState.playerInput, {
            tick: 1,
            subframe: 0,
            action: 'move',
            value: 1,
            phase: 'up',
        });

        player.stopPlayback({ notify: false });

        expect(player.gameState.playerInput.das.moveRight.active).toBe(false);
        expect(player.gameState.playerInput.pendingEdges).toEqual([]);
        expect(player.gameState.suppressExternalInput).toBe(false);
        expect(player.gameState.isPaused).toBe(false);
    });

    it('restores the recorded hit-stop policy independently of local settings', () => {
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            initialState: {
                seed: 7,
                level: 1,
                settings: { hitStopEnabled: false },
            },
        }));
        player.gameState = new GameState({ hitStopEnabled: true });
        player.callbacks = {};

        player._resetState();

        expect(player.gameState.hitStopEnabled).toBe(false);
    });

    it('marks commands that were accepted into the post-physics input buffer', () => {
        const recorder = new DemoRecorder();
        const state = new GameState();
        state.randomGenerator = seededRandom(13);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.simFrame = 12;
        state.simTimeMs = 200;

        recorder.startRecording(state, {}, 13);
        recorder.recordCommand({ type: 'move', value: 1, queued: true }, state);

        expect(recorder.getDemo().inputs).toEqual([{
            f: 12,
            t: 200,
            a: 'move',
            d: 1,
            q: true,
        }]);
    });

    it('does not keep unstable mid-physics checkpoints in new recordings', () => {
        const recorder = new DemoRecorder();
        const state = new GameState();
        state.randomGenerator = seededRandom(41);
        state.simFrame = 30;
        state.simTimeMs = 500;
        state.currentPiece = null;
        state.isProcessingPhysics = true;

        recorder.startRecording(state, {}, 41);
        recorder.recordCheckpoint(state, true);

        expect(recorder.getDemo().checkpoints).toEqual([]);
    });

    it('filters unstable saved checkpoints when loading demos', () => {
        const stableState = new GameState();
        stableState.randomGenerator = seededRandom(53);
        fillBag(stableState.nextPieces, stableState.randomGenerator);
        spawnPiece(stableState);
        stableState.simFrame = 60;
        stableState.simTimeMs = 1000;

        const unstableState = new GameState();
        unstableState.randomGenerator = seededRandom(53);
        unstableState.simFrame = 30;
        unstableState.simTimeMs = 500;
        unstableState.currentPiece = null;
        unstableState.isProcessingPhysics = true;

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            checkpoints: [
                {
                    f: 30,
                    t: 500,
                    inputIndex: 0,
                    state: captureGameStateSnapshot(unstableState),
                },
                {
                    f: 60,
                    t: 1000,
                    inputIndex: 0,
                    state: captureGameStateSnapshot(stableState),
                },
            ],
        }));

        expect(player.demo.checkpoints).toHaveLength(1);
        expect(player.demo.checkpoints[0].f).toBe(60);
    });

    it.each([
        [1000, 1000, 1000, true],
        [1007.5, 1008, 1002, false],
        [1000.4, 1000, 1000, true],
        [1000.6, 1000, 1000, false],
        [1000.4, 1001, 1000, false],
    ])('compares ending %s and duration %s at %s', async (terminalTime, duration, target, ended) => {
        const state = new GameState();
        state.isGameOver = true;
        state.simTimeMs = terminalTime;
        state.simFrame = 60;
        state.score = 45;
        const player = new DemoPlayer({});
        expect(player.loadDemo(makeDemo({
            sim: { tickMs: DEMO_TICK_MS, durationFrames: 60 },
            metadata: { duration },
            checkpoints: [{
                f: 60, t: 1000, inputIndex: 0, state: captureGameStateSnapshot(state),
            }],
        }))).toBe(true);
        player.gameState = new GameState();
        player.callbacks = {};
        player.isPlaying = true;
        player.isPaused = true;
        await player.seek(target);
        expect(player.gameState.isGameOver).toBe(ended);
        expect(player.gameState.score).toBe(ended ? 45 : 0);
        expect(player.gameState.simTimeMs).toBeCloseTo(ended ? terminalTime : target, 9);
    });

    it('resumes a legacy checkpoint on replay time even after the original menu sat idle', async () => {
        const state = new GameState();
        state.randomGenerator = seededRandom(17);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.simTimeMs = 1000;
        state.simFrame = 60;
        state.lastTime = 23000;
        state.dropInterval = 100;
        state.dropCounter = 95;
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            checkpoints: [{
                f: 60, t: 1000, inputIndex: 0, state: captureGameStateSnapshot(state),
            }],
        }));
        player.gameState = new GameState();
        player.callbacks = {};
        player.isPlaying = true;
        player.isPaused = true;
        await player.seek(1010);
        expect(player.gameState.currentPiece.y).toBe(state.currentPiece.y + 1);
        expect(player.gameState.dropCounter).toBe(5);
    });

    it('keeps a recorded ending over a runtime checkpoint in the same frame', () => {
        const player = new DemoPlayer({});
        player.loadDemo(makeDemo());
        const terminal = {
            f: 300, t: 5000, inputIndex: 0, state: { simTimeMs: 5000, isGameOver: true },
        };
        player.checkpoints = [terminal];
        player._upsertCheckpoint({
            f: 300, t: 4998, inputIndex: 0, state: { simTimeMs: 4998 }, runtime: true,
        });
        expect(player._findCheckpoint(5000)).toBe(terminal);
        expect(player._findCheckpoint(4998)).not.toBe(terminal);
    });

    it('keeps exact checkpoint simulation time instead of rounding it back to frame time', () => {
        const state = new GameState();
        state.randomGenerator = seededRandom(61);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.simFrame = 64;
        state.simTimeMs = 1070;

        const player = new DemoPlayer({});
        player.loadDemo(makeDemo({
            checkpoints: [{
                f: 64,
                t: 1067,
                inputIndex: 0,
                state: captureGameStateSnapshot(state),
            }],
        }));

        expect(player.demo.checkpoints[0].t).toBe(1070);
    });

    it('does not rewind replay simulation time when applying an older buffered input', async () => {
        const player = new DemoPlayer({});
        const state = new GameState();
        state.simTickMs = DEMO_TICK_MS;
        state.simTimeMs = 1070;
        state.lastTime = 1070;
        state.simFrame = Math.round(1070 / DEMO_TICK_MS);
        player.gameState = state;
        player.lastSimulatedTime = 1070;

        const callbacks = {
            applyCommand: vi.fn(() => true),
        };

        await player._applyInput({
            f: 60,
            t: 1000,
            a: 'move',
            d: -1,
            q: true,
        }, callbacks);

        expect(callbacks.applyCommand).toHaveBeenCalledWith(
            {
                type: 'move',
                value: -1,
                a: 'move',
                d: -1,
            },
            {
                record: false,
                muted: false,
                callbacks,
            },
        );
        expect(state.simTimeMs).toBe(1070);
        expect(state.lastTime).toBe(1070);
        expect(state.simFrame).toBe(Math.round(1070 / DEMO_TICK_MS));
        expect(player.lastSimulatedTime).toBe(1070);
    });

    it('keeps replay timing mutations while muting replay presentation callbacks', () => {
        const timing = {
            onHardDrop: vi.fn(),
            onLineClearImpact: vi.fn(),
            onPerfectClear: vi.fn(),
        };
        const player = new DemoPlayer({});
        player.callbacks = {
            replayTimingCallbacks: timing,
            physicsCallbacks: {
                onHardDrop: vi.fn(),
                onLineClearImpact: vi.fn(),
                onPerfectClear: vi.fn(),
            },
        };

        const muted = player._getMutedCallbacks();
        muted.physicsCallbacks.onHardDrop({ distance: 5 });
        muted.physicsCallbacks.onLineClearImpact(4, 1);
        muted.physicsCallbacks.onPerfectClear(4, 1000);

        expect(timing.onHardDrop).toHaveBeenCalledWith({ distance: 5 });
        expect(timing.onLineClearImpact).toHaveBeenCalledWith(4, 1);
        expect(timing.onPerfectClear).toHaveBeenCalledWith(4, 1000);
        expect(player.callbacks.physicsCallbacks.onHardDrop).not.toHaveBeenCalled();
        expect(player.callbacks.physicsCallbacks.onLineClearImpact).not.toHaveBeenCalled();
        expect(player.callbacks.physicsCallbacks.onPerfectClear).not.toHaveBeenCalled();
    });

    it('advances replay simulation time for skipped line-clear animation delays', async () => {
        const state = new GameState();
        state.isReplay = true;
        state.isSeeking = true;
        state.simTimeMs = 1000;
        state.lastTime = 1000;
        state.simTickMs = DEMO_TICK_MS;
        state.hitStopRemaining = 70;
        state.lockedPieces = [{
            x: 0,
            y: state.boardGrid.length - 1,
            shape: [Array(10).fill(1)],
            shapeKey: 'I',
            color: '#ffffff',
            pieceId: 1,
        }];
        state.comboState = {
            manualColumns: [0],
            lockFootprint: Array.from({ length: 10 }, (_, x) => ({
                x,
                y: state.boardGrid.length - 1,
            })),
        };

        await processPhysics(state, {});

        // One wave, no gravity (a full bottom row with nothing above it), so the
        // skipped animation budget is the calibrated clear rhythm:
        // 160ms hold + 20ms settle lead + 20ms settle tail = 200ms.
        // See LINE_CLEAR_HOLD_MS / SETTLE_LEAD_MS / SETTLE_TAIL_MS in physics.js.
        expect(state.simTimeMs).toBe(1200);
        expect(state.lastTime).toBe(1200);
        expect(state.simFrame).toBe(Math.round(1200 / DEMO_TICK_MS));
        expect(state.hitStopRemaining).toBe(0);
    });

    it('restores game snapshots including RNG state', () => {
        const state = new GameState();
        state.randomGenerator = seededRandom(23);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.score = 42;
        state.simTimeMs = 500;
        state.simFrame = 30;

        const snapshot = captureGameStateSnapshot(state);
        const expectedNextRandom = seededRandom(23);
        expectedNextRandom.setState(snapshot.rngState);

        state.score = 99;
        state.currentPiece.x += 3;
        state.randomGenerator();

        restoreGameStateSnapshot(state, snapshot, { seed: 23, isReplay: true });

        expect(state.score).toBe(42);
        expect(state.currentPiece.x).toBe(snapshot.currentPiece.x);
        expect(state.simFrame).toBe(30);
        expect(state.randomGenerator()).toBe(expectedNextRandom());
        expect(state.isReplay).toBe(true);
    });

    it('uses simulation time for lock bonus', () => {
        vi.spyOn(performance, 'now').mockImplementation(() => 999999);

        const state = new GameState();
        state.randomGenerator = seededRandom(31);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        state.pieceSpawnTime = 0;
        state.simTimeMs = 1000;

        lockPiece(state, null, null);

        expect(state.score).toBe(20);
    });
});
