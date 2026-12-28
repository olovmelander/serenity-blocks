/**
 * @fileoverview Demo Player for Serenity Blocks
 * Replays demos with one authoritative simulation clock.
 */

import { seededRandom } from '../../utils/helpers.js';
import {
    updateGame, fillBag, move, rotate, softDrop, hardDrop, lockPiece, isCurrentPieceGrounded,
} from '../game.js';
import { LEVEL_SPEEDS } from '../constants.js';
import {
    DEMO_CHECKPOINT_INTERVAL_FRAMES,
    DEMO_COMMAND_INPUT_FORMAT,
    DEMO_FIXED_CLOCK_VERSION,
    DEMO_FIXED_SIMULATION_CLOCK,
    DEMO_LEGACY_SIMULATION_CLOCK,
    DEMO_TICK_MS,
    LEGACY_DEMO_HIT_STOP_ENABLED,
} from './DemoRecorder.js';
import { readMotionTrack, validMotionCursor } from './motion-track.js';
import { clearPlayerInput } from '../player-input-state.js';
import {
    captureGameStateSnapshot,
    isRestorableDemoCheckpointSnapshot,
    isStableDemoCheckpointSnapshot,
    isStableDemoCheckpointState,
    restoreGameStateSnapshot,
} from './demo-state.js';

const SPEED_CHOICES = [0.5, 1, 2, 4];
const DEMO_COMMAND_ACTIONS = new Set(['move', 'rotate', 'softDrop', 'hardDrop']);
const DEMO_ROTATION_DIRECTIONS = new Set(['left', 'right', 'flip']);
// Explicit seeks keep all simulation work, but must leave room for browser input.
const SEEK_SLICE_OPERATIONS = 120;
const SEEK_SLICE_MS = 8;

function isValidDemoCommand(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
    if (!DEMO_COMMAND_ACTIONS.has(input.a)) return false;

    const hasFrame = Object.prototype.hasOwnProperty.call(input, 'f');
    const hasTimestamp = Object.prototype.hasOwnProperty.call(input, 't');
    if (!hasFrame && !hasTimestamp) return false;
    if (hasFrame && (!Number.isFinite(input.f) || input.f < 0)) return false;
    if (hasTimestamp && (!Number.isFinite(input.t) || input.t < 0)) return false;
    if (input.q !== undefined && typeof input.q !== 'boolean') return false;

    if (input.a === 'move') return input.d === -1 || input.d === 1;
    if (input.a === 'rotate') return DEMO_ROTATION_DIRECTIONS.has(input.d);
    return input.d === undefined || input.d === null;
}

function nowMs() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function nearestPlaybackSpeed(speed) {
    const numeric = Number(speed);
    if (!Number.isFinite(numeric)) return 1;
    const clamped = clamp(numeric, SPEED_CHOICES[0], SPEED_CHOICES[SPEED_CHOICES.length - 1]);
    return SPEED_CHOICES.reduce((best, choice) => (
        Math.abs(choice - clamped) < Math.abs(best - clamped) ? choice : best
    ), SPEED_CHOICES[0]);
}

function requestNextFrame(callback) {
    if (typeof requestAnimationFrame === 'function') {
        return requestAnimationFrame(callback);
    }
    return setTimeout(() => callback(nowMs()), 16);
}

function cancelNextFrame(id) {
    if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(id);
    } else {
        clearTimeout(id);
    }
}

export class DemoPlayer {
    constructor(dependencies) {
        this.deps = dependencies;
        this.demo = null;
        this.isPlaying = false;
        this.isPaused = false;
        this.isSeeking = false;
        this.playbackSpeed = 1.0;
        this.currentInputIndex = 0;
        this.gravityIndex = 0;
        this.playheadMs = 0;
        this.lastWallTime = 0;
        this.lastSimulatedTime = 0;
        this.gameState = null;
        this.animationId = null;
        // seekToken of the frame loop still awaiting its inputs and cascades, if any.
        this._runningLoopToken = null;
        this.onPlaybackEnd = null;
        this.callbacks = null;
        this.tickMs = DEMO_TICK_MS;
        this.checkpoints = [];
        this.lastCheckpointFrame = 0;
        this.seekToken = 0;
        this.lastLoadError = null;
    }

    /**
     * Load a demo for playback.
     * @param {Object} demoData - The demo JSON object
     * @returns {boolean} True if loaded successfully
     */
    loadDemo(demoData) {
        if (this.isPlaying) this.stopPlayback({ notify: false });
        this.demo = null;
        this.currentInputIndex = 0;
        this.gravityIndex = 0;
        this.playheadMs = 0;
        this.lastSimulatedTime = 0;
        this.checkpoints = [];
        this.lastCheckpointFrame = 0;
        this.tickMs = DEMO_TICK_MS;
        this.lastLoadError = null;

        if (!demoData || !Array.isArray(demoData.inputs)) {
            console.error('[DemoPlayer] Invalid demo data');
            return false;
        }
        const version = String(demoData.version ?? '1.0');
        const knownVersion = version === '1.0'
            || version === '2.0'
            || version === DEMO_FIXED_CLOCK_VERSION;
        if (!knownVersion) {
            console.error(`[DemoPlayer] Unsupported demo rules version: ${version}`);
            return false;
        }
        const simulationClock = demoData.sim?.simulationClock
            ?? DEMO_LEGACY_SIMULATION_CLOCK;
        if (
            version === DEMO_FIXED_CLOCK_VERSION
            && simulationClock !== DEMO_FIXED_SIMULATION_CLOCK
        ) {
            this.lastLoadError = `${DEMO_FIXED_CLOCK_VERSION} demos require `
                + `${DEMO_FIXED_SIMULATION_CLOCK}`;
            console.error(`[DemoPlayer] ${this.lastLoadError}`);
            return false;
        }
        if (simulationClock !== DEMO_LEGACY_SIMULATION_CLOCK) {
            this.lastLoadError = `Unsupported simulation clock: ${simulationClock}; `
                + `${DEMO_LEGACY_SIMULATION_CLOCK} is the only implemented replay clock`;
            console.error(`[DemoPlayer] ${this.lastLoadError}`);
            return false;
        }
        if (
            !demoData.initialState
            || typeof demoData.initialState !== 'object'
            || !Number.isFinite(demoData.initialState.seed)
        ) {
            console.error('[DemoPlayer] Demo is missing a finite initial seed');
            return false;
        }
        const declaredTickMs = demoData.sim?.tickMs;
        if (
            (version !== '1.0' && declaredTickMs === undefined)
            || (declaredTickMs !== undefined && (
                !Number.isFinite(declaredTickMs)
                || Math.abs(declaredTickMs - DEMO_TICK_MS) > 0.0001
            ))
        ) {
            console.error(`[DemoPlayer] Unsupported simulation tick: ${declaredTickMs}`);
            return false;
        }
        const declaredInputFormat = demoData.sim?.inputFormat;
        const inputFormat = declaredInputFormat ?? DEMO_COMMAND_INPUT_FORMAT;
        if (inputFormat !== DEMO_COMMAND_INPUT_FORMAT) {
            console.error(`[DemoPlayer] Unsupported input format: ${inputFormat}`);
            return false;
        }
        if (!demoData.inputs.every(isValidDemoCommand)) {
            console.error('[DemoPlayer] Demo contains an invalid command entry');
            return false;
        }

        try {
            this.demo = this._normalizeDemo(demoData);
        } catch (error) {
            console.error('[DemoPlayer] Failed to normalize demo data:', error);
            this.demo = null;
            return false;
        }
        this.tickMs = this.demo.sim.tickMs;
        this.currentInputIndex = 0;
        this.gravityIndex = 0;
        this.playheadMs = 0;
        this.lastSimulatedTime = 0;
        this.checkpoints = [...(this.demo.checkpoints || [])];
        this.lastCheckpointFrame = 0;
        console.log('[DemoPlayer] Demo loaded:', this.demo.metadata);
        return true;
    }

    /**
     * Start playback.
     * @param {Object} callbacks - Game callbacks
     * @param {Object} gameState - Game state instance to use
     */
    startPlayback(callbacks, gameState) {
        if (!this.demo || !gameState) return;

        this._cancelScheduledFrame();

        this.gameState = gameState;
        this.callbacks = callbacks || {};
        this._mutedCallbacks = null;
        this.isPlaying = true;
        this.isPaused = false;
        this.isSeeking = false;
        this.playbackSpeed = 1.0;
        this.playheadMs = 0;
        this.lastWallTime = nowMs();
        this.currentInputIndex = 0;
        this.gravityIndex = 0;
        this.seekToken++;

        this._resetState();
        this._captureRuntimeCheckpoint(true);

        if (this.callbacks.updateStats) this.callbacks.updateStats();
        if (this.callbacks.onStart) this.callbacks.onStart();

        this._loop();
        console.log('[DemoPlayer] Playback started');
    }

    pausePlayback() {
        if (!this.isPlaying || this.isPaused) return;
        this._syncPlayhead();
        this.isPaused = true;
        // A seek simulates an unpaused board; controls choose its final pause
        // state without dropping simulation work between cooperative slices.
        if (this.gameState && !this.isSeeking) this.gameState.isPaused = true;
    }

    resumePlayback() {
        if (!this.isPlaying || !this.isPaused) return;
        this.lastWallTime = nowMs();
        this.isPaused = false;
        if (this.gameState && !this.isSeeking) this.gameState.isPaused = false;
        // A seek finished while paused leaves no frame loop; a running seek
        // restarts it itself when it completes.
        if (!this.isSeeking) this._scheduleLoop();
    }

    /**
     * Set playback speed while preserving the current playhead.
     * @param {number} speed - Speed multiplier
     */
    setPlaybackSpeed(speed) {
        this._syncPlayhead();
        this.playbackSpeed = nearestPlaybackSpeed(speed);
        this.lastWallTime = nowMs();
        return this.playbackSpeed;
    }

    stopPlayback(options = {}) {
        const { notify = true } = options;
        this.isPlaying = false;
        this.isPaused = false;
        this.isSeeking = false;
        this.seekToken++;

        this._cancelScheduledFrame();

        if (this.gameState) {
            clearPlayerInput(this.gameState.playerInput);
            this.gameState.isReplay = false;
            this.gameState.isSeeking = false;
            this.gameState.suppressExternalInput = false;
            this.gameState.isPaused = false;
        }

        if (notify && this.onPlaybackEnd) {
            this.onPlaybackEnd();
        }
    }

    getCurrentTime() {
        this._syncPlayhead();
        return this.playheadMs || 0;
    }

    getDuration() {
        return this.demo?.metadata?.duration || 0;
    }

    async seek(targetTime) {
        if (!this.demo || !this.gameState) return;

        this._cancelScheduledFrame();
        const token = ++this.seekToken;
        const owner = {
            token,
            gameState: this.gameState,
            demo: this.demo,
            callbacks: this.callbacks,
        };
        const targetMs = clamp(Number(targetTime) || 0, 0, this.getDuration());

        this._syncPlayhead();
        this.isSeeking = true;
        this.gameState.isSeeking = true;
        this.gameState.isReplay = true;
        this.gameState.suppressExternalInput = true;
        this.gameState.isPaused = false;

        // A replacement seek must not reset a board still being mutated by the
        // preceding input's cascade continuation.
        await this._waitForPhysics(owner);
        if (!this._ownsReplay(owner)) return;

        let checkpoint = this._findCheckpoint(targetMs);
        while (checkpoint) {
            try {
                restoreGameStateSnapshot(this.gameState, checkpoint.state, {
                    seed: this.demo.initialState.seed,
                    isReplay: true,
                    isSeeking: true,
                    suppressExternalInput: true,
                    // V1/v2 demos store already-expanded accepted commands. Their
                    // checkpoint input engine must stay dark or DAS repeats apply twice.
                    restorePlayerInput: false,
                });
                break;
            } catch (error) {
                // The session's rules refuse this checkpoint (an Infinity one in another
                // mode, say). It is never adopted; replay from an earlier state instead
                // of leaving the seek stuck half-way.
                console.warn('[DemoPlayer] Skipping a checkpoint that cannot be restored:', error);
                const refused = checkpoint;
                this.checkpoints = this.checkpoints.filter((entry) => entry !== refused);
                checkpoint = this._findCheckpoint(targetMs);
            }
        }
        if (checkpoint) {
            this.currentInputIndex = checkpoint.inputIndex || 0;
            this.gravityIndex = checkpoint.gravityIndex || 0;
            this.lastSimulatedTime = this._checkpointTime(checkpoint);
            // A live checkpoint's lastTime includes the time spent in menus.
            // The replay loop feeds updateGame absolute simulation timestamps.
            this.gameState.lastTime = this.lastSimulatedTime;
        } else {
            this._resetState();
        }

        await this._advanceTo(targetMs, {
            muted: true,
            seeking: true,
            cooperativeSeek: true,
            token,
        });
        if (!this._ownsReplay(owner)) return;

        this.playheadMs = targetMs;
        this.lastWallTime = nowMs();
        this.isSeeking = false;
        this.gameState.isSeeking = false;
        this.gameState.isPaused = this.isPaused;
        this.gameState.forceDraw = true;

        if (this.callbacks.updateStats) this.callbacks.updateStats();
        if (!this._ownsReplay(owner)) return;
        if (this.callbacks.drawCallback) this.callbacks.drawCallback();
        if (!this._ownsReplay(owner)) return;
        if (this.isPlaying && !this.isPaused) {
            this._scheduleLoop();
        }
    }

    async _loop() {
        if (!this.isPlaying) return;
        const token = this.seekToken;
        const owner = {
            token,
            gameState: this.gameState,
            demo: this.demo,
            callbacks: this.callbacks,
        };

        // A resume while this frame waits on a line clear must not start a second
        // loop: both would read the same next input. seek()/startPlayback() retire
        // this loop by bumping seekToken, so the mark only holds for its own token.
        this._runningLoopToken = token;
        try {
            if (!this.isPaused) {
                this._syncPlayhead();
                const targetTime = clamp(this.playheadMs, 0, this.getDuration());
                const fastForward = this.playbackSpeed > 1.01;

                if (this.gameState) {
                    this.gameState.isSeeking = fastForward;
                }

                await this._advanceTo(targetTime, {
                    muted: fastForward,
                    seeking: fastForward,
                    token,
                });

                if (!this._ownsReplay(owner) || !this.isPlaying) return;

                if (this.gameState) {
                    this.gameState.isSeeking = false;
                }

                if (this._hasReachedReplayEnd()) {
                    this.playheadMs = Math.min(this.playheadMs, this.getDuration());
                    this.stopPlayback();
                    return;
                }
            }
        } finally {
            if (this._runningLoopToken === token) this._runningLoopToken = null;
        }

        this._scheduleLoop();
    }

    _hasReachedReplayEnd() {
        const duration = this.getDuration();
        // The playhead clamps to duration. Even after the last command, gravity
        // can still lock the piece in that final fraction of a tick. Instant
        // recordings have already drained their time-zero inputs in _advanceTo.
        return !this.isPaused && this.playheadMs >= duration;
    }

    _scheduleLoop() {
        if (!this.isPlaying || this.animationId !== null) return;
        // The loop in flight schedules its own next frame when it settles.
        if (this._runningLoopToken === this.seekToken) return;
        const token = this.seekToken;
        this.animationId = requestNextFrame(() => {
            if (token !== this.seekToken) return;
            this.animationId = null;
            this._loop();
        });
    }

    _cancelScheduledFrame() {
        if (this.animationId === null) return;
        cancelNextFrame(this.animationId);
        this.animationId = null;
    }

    // Replay commands, cascades and cooperative yields must remain serial.
    /* eslint-disable no-await-in-loop */
    async _advanceTo(targetTime, options = {}) {
        const {
            muted = false,
            seeking = false,
            cooperativeSeek = false,
            token = this.seekToken,
        } = options;
        const owner = {
            token,
            gameState: this.gameState,
            demo: this.demo,
            callbacks: this.callbacks,
        };
        const originalCallbacks = muted || seeking ? this._getMutedCallbacks() : this.callbacks;
        // Normal playback (including speed changes) keeps its existing callback
        // cadence. Explicit seeks publish the completed board/stats once in seek().
        const callbacks = cooperativeSeek ? {
            ...originalCallbacks,
            drawCallback: null,
            updateStats: null,
            updateStatsCallback: null,
            physicsCallbacks: Object.fromEntries(Object.entries(originalCallbacks.physicsCallbacks || {})
                .map(([name, callback]) => [name, typeof callback === 'function'
                    ? (...args) => (this._ownsReplay(owner) ? callback(...args) : undefined)
                    : callback])),
        } : originalCallbacks;
        const motion = this.demo.sim?.motion;
        const stepCallbacks = motion ? { ...callbacks, recordedGravity: true } : callbacks;
        const epsilon = motion ? 0 : 0.0001;
        let operations = 0;
        let sliceStart = cooperativeSeek ? nowMs() : 0;
        // A pause can begin while this frame waits on a line clear and outlast it.
        // The paused board refuses commands and ticks, so they stay queued for the
        // resumed loop instead of counting as replayed. A seek simulates an
        // unpaused board and runs on.
        const boardPaused = () => !this.isSeeking && Boolean(this.gameState?.isPaused);

        while (this.isPlaying && this._ownsReplay(owner) && this.lastSimulatedTime + epsilon < targetTime) {
            if (this.gameState?.isGameOver || boardPaused()) break;

            const nextInput = this._nextEvent();
            const nextInputTime = nextInput ? nextInput.t : Infinity;

            if (nextInput && nextInputTime <= this.lastSimulatedTime + epsilon) {
                await this._applyInput(nextInput, callbacks, { muted: muted || seeking });
                if (!this._ownsReplay(owner)) return;
                this._consumeEvent(nextInput);
            } else {
                const stepTime = Math.min(
                    targetTime,
                    nextInputTime,
                    this.lastSimulatedTime + this.tickMs,
                );

                if (stepTime <= this.lastSimulatedTime + epsilon) {
                    break;
                }

                this.gameState.isSeeking = seeking;
                updateGame(stepTime, this.gameState, stepCallbacks);
                if (!this._ownsReplay(owner)) return;
                this.lastSimulatedTime = stepTime;
            }

            await this._waitForPhysics(owner);
            if (!this._ownsReplay(owner)) return;
            this._captureRuntimeCheckpoint();
            operations++;
            if (cooperativeSeek && (
                operations >= SEEK_SLICE_OPERATIONS || nowMs() - sliceStart >= SEEK_SLICE_MS
            )) {
                // Yield only after complete input/physics/checkpoint boundaries;
                // wall time never becomes replay simulation debt or skipped ticks.
                await this._yieldSeekTask();
                if (!this._ownsReplay(owner)) return;
                operations = 0;
                sliceStart = nowMs();
            }
        }

        while (this.isPlaying && this._ownsReplay(owner)) {
            const input = this._nextEvent();
            if (!input || input.t > targetTime + epsilon
                || input.t > this.lastSimulatedTime + epsilon || boardPaused()) break;
            await this._applyInput(input, callbacks, { muted: muted || seeking });
            if (!this._ownsReplay(owner)) return;
            this._consumeEvent(input);
            await this._waitForPhysics(owner);
            if (!this._ownsReplay(owner)) return;
            this._captureRuntimeCheckpoint();
            operations++;
            if (cooperativeSeek && (
                operations >= SEEK_SLICE_OPERATIONS || nowMs() - sliceStart >= SEEK_SLICE_MS
            )) {
                await this._yieldSeekTask();
                if (!this._ownsReplay(owner)) return;
                operations = 0;
                sliceStart = nowMs();
            }
        }
    }
    /* eslint-enable no-await-in-loop */

    _ownsReplay({
        token, gameState, demo, callbacks,
    }) {
        return token === this.seekToken
            && gameState === this.gameState
            && demo === this.demo
            && callbacks === this.callbacks;
    }

    _yieldSeekTask() {
        return new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
    }

    _nextEvent() {
        const fall = this.demo.sim?.motion?.gravity[this.gravityIndex];
        if (fall && fall[0] === this.currentInputIndex) {
            return {
                a: 'gravity', t: fall[1], f: Math.round(fall[1] / this.tickMs), d: fall[2],
            };
        }
        return this.demo.inputs[this.currentInputIndex];
    }

    _consumeEvent(event) {
        if (event.a === 'gravity') this.gravityIndex++;
        else this.currentInputIndex++;
    }

    _callbacksForDeal(callbacks) {
        const { gameState, demo } = this;
        const motion = demo?.sim?.motion;
        if (!motion || !demo.metadata.gameOver || gameState.piecesPlaced < motion.spawns.length) {
            return callbacks;
        }
        // Stopping during a clear lets the cascade settle but retires the
        // deal. Preserve that boundary without drawing another piece or
        // advancing the randomizer. A normal top-out includes the last deal.
        return {
            ...callbacks,
            physicsCallbacks: {
                ...callbacks.physicsCallbacks,
                spawnPiece: () => {
                    if (gameState.isReplay && this.gameState === gameState) gameState.isGameOver = true;
                },
            },
        };
    }

    async _applyInput(input, suppliedCallbacks, options = {}) {
        const callbacks = this._callbacksForDeal(suppliedCallbacks);
        const action = input.a;
        const data = input.d;

        this._alignReplayClockForInput(input);

        if (action === 'gravity') {
            const { playDropCallback, physicsCallbacks } = callbacks;
            // Only the recording supplies the timing. Normal collision, lock
            // bonus, line clears, deal and top-out still go through the game.
            if (data === 0) {
                if (!isCurrentPieceGrounded(this.gameState)) return false;
                lockPiece(this.gameState, playDropCallback, physicsCallbacks);
                return true;
            }
            for (let i = 0; i < data; i++) {
                if (!softDrop(this.gameState, playDropCallback, physicsCallbacks)) return false;
            }
            return true;
        }

        if (typeof callbacks.applyCommand === 'function') {
            return callbacks.applyCommand(
                {
                    type: action,
                    value: data,
                    a: action,
                    d: data,
                },
                {
                    record: false,
                    muted: Boolean(options.muted),
                    callbacks,
                },
            );
        }

        const physicsCallbacks = callbacks.physicsCallbacks || {};
        const playDropCallback = callbacks.playDropCallback || (() => { });
        const playSoundCallback = callbacks.playSoundCallback || (() => { });
        const addTrailCallback = callbacks.addTrailCallback || (() => { });

        switch (action) {
        case 'move':
            return move(this.gameState, data, playSoundCallback, addTrailCallback);
        case 'rotate':
            return rotate(this.gameState, data, playSoundCallback, addTrailCallback);
        case 'softDrop':
            return softDrop(this.gameState, playDropCallback, physicsCallbacks);
        case 'hardDrop':
            return hardDrop(this.gameState, playDropCallback, physicsCallbacks);
        default:
            return false;
        }
    }

    _alignReplayClockForInput(input) {
        if (!this.gameState) return;

        const inputTime = Number.isFinite(input?.t) ? input.t : 0;
        const currentTime = Number.isFinite(this.gameState.simTimeMs)
            ? this.gameState.simTimeMs
            : 0;
        const alignedTime = Math.max(currentTime, inputTime);
        const tickMs = Number(this.gameState.simTickMs) || this.tickMs || DEMO_TICK_MS;
        const alignedFrame = Math.round(alignedTime / tickMs);
        const inputFrame = Number.isFinite(input?.f) ? input.f : 0;

        this.gameState.simTimeMs = alignedTime;
        this.gameState.lastTime = Math.max(
            Number.isFinite(this.gameState.lastTime) ? this.gameState.lastTime : 0,
            alignedTime,
        );
        this.gameState.simFrame = Math.max(0, inputFrame, alignedFrame);
        this.lastSimulatedTime = Math.max(this.lastSimulatedTime || 0, alignedTime);
    }

    async _waitForPhysics(owner) {
        const { gameState } = owner;
        const pendingPhysics = gameState?.latestPhysicsPromise;
        if (!pendingPhysics) return;

        try {
            await pendingPhysics;
        } catch (error) {
            console.warn('[DemoPlayer] Physics rejected during replay:', error);
        } finally {
            if (this._ownsReplay(owner) && gameState.latestPhysicsPromise === pendingPhysics) {
                gameState.latestPhysicsPromise = null;
                gameState.isProcessingPhysics = false;
                const motion = this.demo.sim?.motion;
                if (motion) {
                    // Animation waits advance the old replay clock by nominal
                    // delays. Recorded events already include the actual waits.
                    gameState.simTimeMs = this.lastSimulatedTime;
                    gameState.simFrame = Math.round(this.lastSimulatedTime / this.tickMs);
                    gameState.lastTime = this.lastSimulatedTime;
                    gameState.pieceSpawnTime = motion.spawns[gameState.piecesPlaced - 1]
                        ?? this.lastSimulatedTime;
                } else if (gameState.isReplay && Number.isFinite(gameState.simTimeMs)) {
                    this.lastSimulatedTime = Math.max(
                        this.lastSimulatedTime || 0,
                        gameState.simTimeMs,
                    );
                }
            }
        }
    }

    _resetState() {
        if (!this.gameState || !this.demo) return;

        this.gameState.reset();
        this.gameState.simTickMs = this.tickMs;
        this.gameState.simTimeMs = 0;
        this.gameState.simFrame = 0;
        this.gameState.lastTime = 0;
        this.gameState.isReplay = true;
        this.gameState.isSeeking = false;
        this.gameState.suppressExternalInput = true;
        this.gameState.hitStopEnabled = this.demo.initialState.settings.hitStopEnabled;

        const { seed } = this.demo.initialState;
        this.gameState.randomGenerator = seededRandom(seed);

        this.gameState.level = this.demo.initialState.level || 1;
        if (Number.isFinite(this.demo.initialState.dropInterval)) {
            this.gameState.dropInterval = this.demo.initialState.dropInterval;
        } else {
            const speedIndex = Math.min(this.gameState.level - 1, LEVEL_SPEEDS.length - 1);
            this.gameState.dropInterval = LEVEL_SPEEDS[speedIndex];
        }

        fillBag(this.gameState.nextPieces, this.gameState.randomGenerator);
        if (this.callbacks.spawnPiece) {
            this.callbacks.spawnPiece();
        }

        this.currentInputIndex = 0;
        this.gravityIndex = 0;
        this.lastSimulatedTime = 0;
    }

    _syncPlayhead() {
        if (!this.isPlaying || this.isPaused || this.isSeeking) return;

        const now = nowMs();
        if (!this.lastWallTime) {
            this.lastWallTime = now;
            return;
        }

        const elapsed = Math.max(0, now - this.lastWallTime);
        this.playheadMs = clamp(
            this.playheadMs + (elapsed * this.playbackSpeed),
            0,
            this.getDuration(),
        );
        this.lastWallTime = now;
    }

    _captureRuntimeCheckpoint(force = false) {
        if (!this.gameState) return;
        if (!isStableDemoCheckpointState(this.gameState)) return;

        const frame = Math.max(0, Math.round((this.lastSimulatedTime || 0) / this.tickMs));
        const nextInput = this._nextEvent();
        if (!force && nextInput && nextInput.f <= frame) {
            return;
        }

        if (!force && frame - this.lastCheckpointFrame < DEMO_CHECKPOINT_INTERVAL_FRAMES) {
            return;
        }

        const checkpoint = {
            f: frame,
            t: Math.round(frame * this.tickMs),
            inputIndex: this.currentInputIndex,
            gravityIndex: this.gravityIndex,
            state: captureGameStateSnapshot(this.gameState),
            runtime: true,
        };

        this._upsertCheckpoint(checkpoint);
        this.lastCheckpointFrame = frame;
    }

    _upsertCheckpoint(checkpoint) {
        if (!checkpoint?.state) return;

        const existingIndex = this.checkpoints.findIndex((entry) => (
            entry.f === checkpoint.f && entry.inputIndex === checkpoint.inputIndex
            && (!entry.state?.isGameOver || checkpoint.state.isGameOver)
            && (entry.gravityIndex || 0) === (checkpoint.gravityIndex || 0)
        ));
        if (existingIndex >= 0) {
            this.checkpoints[existingIndex] = checkpoint;
        } else {
            this.checkpoints.push(checkpoint);
        }
        this.checkpoints.sort((a, b) => (a.f - b.f) || ((a.inputIndex || 0) - (b.inputIndex || 0)));
    }

    _findCheckpoint(targetMs) {
        let best = null;
        let bestTime = -Infinity;
        let bestEvents = -1;
        for (const checkpoint of this.checkpoints) {
            if (!checkpoint?.state) continue;
            const time = this._checkpointTime(checkpoint);
            // A 60 Hz bin can straddle the target. Only the final timestamp
            // may be rounded down to the advertised whole-millisecond duration.
            const roundedEnd = checkpoint.state.isGameOver
                && targetMs === this.getDuration() && Math.round(time) === targetMs
                && checkpoint.inputIndex === this.demo.inputs.length
                && (!this.demo.sim?.motion || checkpoint.gravityIndex === this.demo.sim.motion.gravity.length);
            if (time < 0 || (time > targetMs && !roundedEnd)) continue;
            const events = (checkpoint.inputIndex || 0) + (checkpoint.gravityIndex || 0);
            if (time > bestTime || (time === bestTime && (events > bestEvents
                || (events === bestEvents && checkpoint.state.isGameOver)))) {
                best = checkpoint;
                bestTime = time;
                bestEvents = events;
            }
        }

        return best;
    }

    _checkpointTime(checkpoint) {
        if (Number.isFinite(checkpoint?.state?.simTimeMs)) {
            return checkpoint.state.simTimeMs;
        }
        if (Number.isFinite(checkpoint?.t)) {
            return checkpoint.t;
        }
        return 0;
    }

    _getMutedCallbacks() {
        if (!this._mutedCallbacks) {
            const originalPhysics = this.callbacks.physicsCallbacks || {};
            const replayTiming = this.callbacks.replayTimingCallbacks || {};
            this._mutedCallbacks = {
                ...this.callbacks,
                playSoundCallback: () => { },
                playDropCallback: () => { },
                addTrailCallback: () => { },
                physicsCallbacks: {
                    ...originalPhysics,
                    onMove: () => { },
                    onRotate: () => { },
                    onLineClear: () => { },
                    onLevelUp: () => { },
                    onHardDrop: (...args) => replayTiming.onHardDrop?.(...args),
                    triggerCombo: () => { },
                    triggerCascadeWave: () => { },
                    triggerFlash: () => { },
                    onLineClearImpact: (...args) => replayTiming.onLineClearImpact?.(...args),
                    triggerBackgroundPulse: () => { },
                    onPerfectClear: (...args) => replayTiming.onPerfectClear?.(...args),
                    onPieceLock: () => { },
                    spawnPiece: originalPhysics.spawnPiece,
                },
            };
        }
        return this._mutedCallbacks;
    }

    _normalizeDemo(demoData) {
        const tickMs = Number(demoData.sim?.tickMs) || DEMO_TICK_MS;
        const rawMotion = demoData.sim?.motion;
        const motion = rawMotion === undefined ? null : readMotionTrack(rawMotion, demoData.inputs, tickMs);
        if (rawMotion !== undefined && !motion) {
            throw new TypeError('Invalid replay motion track');
        }
        const declaredSettings = demoData.initialState.settings;
        const initialSettings = declaredSettings
            && typeof declaredSettings === 'object'
            && !Array.isArray(declaredSettings)
            ? declaredSettings
            : {};
        const inputs = demoData.inputs
            .map((input, index) => {
                const frame = Number.isFinite(input.f)
                    ? Math.max(0, Math.round(input.f))
                    : Math.max(0, Math.round((Number(input.t) || 0) / tickMs));
                return {
                    ...input,
                    f: frame,
                    t: motion ? input.t : Math.round(frame * tickMs),
                    a: input.a,
                    _order: index,
                };
            })
            .filter((input) => input.a)
            .sort((a, b) => (a.f - b.f) || (a._order - b._order))
            .map(({ _order, ...input }) => input);

        const lastInputFrame = inputs.reduce((max, input) => Math.max(max, input.f), 0);
        const metadataDurationFrames = Number(demoData.metadata?.durationFrames);
        const metadataDuration = Number(demoData.metadata?.duration);
        const durationFrames = Math.max(
            Number.isFinite(demoData.sim?.durationFrames) ? demoData.sim.durationFrames : 0,
            Number.isFinite(metadataDurationFrames) ? metadataDurationFrames : 0,
            Number.isFinite(metadataDuration) ? Math.round(metadataDuration / tickMs) : 0,
            lastInputFrame,
        );
        const roundedDuration = Number.isFinite(metadataDuration)
            ? Math.max(metadataDuration, Math.round(durationFrames * tickMs))
            : Math.round(durationFrames * tickMs);

        // Motion recordings have the live time as well as the rounded display
        // value. Do not lose part of the last millisecond or add a partial tick.
        const precise = demoData.metadata?.durationMs;
        const usePrecise = Number.isFinite(precise) && precise >= 0
            && Math.round(precise) === metadataDuration;
        const lastEvent = Math.max(
            inputs.at(-1)?.t ?? 0,
            motion?.gravity.at(-1)?.[1] ?? 0,
            motion?.spawns.at(-1) ?? 0,
        );
        if (motion && usePrecise && lastEvent > precise) {
            throw new RangeError('Recorded motion exceeds the simulation duration');
        }
        const duration = motion && usePrecise ? precise : Math.max(roundedDuration, lastEvent);
        if (!Number.isSafeInteger(Math.ceil(duration))) {
            throw new RangeError('Replay duration exceeds clock precision');
        }

        const checkpoints = Array.isArray(demoData.checkpoints)
            ? demoData.checkpoints
                .filter((checkpoint) => (
                    checkpoint?.state
                    && isStableDemoCheckpointSnapshot(checkpoint.state)
                    && isRestorableDemoCheckpointSnapshot(checkpoint.state)
                    && (!motion || validMotionCursor(checkpoint, motion, inputs))
                    // A damaged optional checkpoint must not skip commands or
                    // index a fractional slot. Replay from an earlier state.
                    && (!Number.isFinite(checkpoint.inputIndex) || (
                        Number.isInteger(checkpoint.inputIndex)
                        && checkpoint.inputIndex >= 0
                        && checkpoint.inputIndex <= inputs.length
                    ))
                ))
                .map((checkpoint) => {
                    const frame = Number.isFinite(checkpoint.f)
                        ? Math.max(0, Math.round(checkpoint.f))
                        : Math.max(0, Math.round((Number(checkpoint.t) || 0) / tickMs));
                    const checkpointTime = Number.isFinite(checkpoint.state?.simTimeMs)
                        ? checkpoint.state.simTimeMs
                        : Math.round(frame * tickMs);
                    const inputIndex = Number.isFinite(checkpoint.inputIndex)
                        ? checkpoint.inputIndex
                        : inputs.findIndex((input) => input.f > frame);
                    return {
                        ...checkpoint,
                        f: frame,
                        t: checkpointTime,
                        inputIndex: inputIndex < 0 ? inputs.length : inputIndex,
                    };
                })
                .sort((a, b) => (a.f - b.f) || ((a.inputIndex || 0) - (b.inputIndex || 0)))
            : [];

        return {
            ...demoData,
            version: demoData.version ?? '1.0',
            initialState: {
                ...demoData.initialState,
                settings: {
                    ...initialSettings,
                    hitStopEnabled: typeof initialSettings.hitStopEnabled === 'boolean'
                        ? initialSettings.hitStopEnabled
                        : LEGACY_DEMO_HIT_STOP_ENABLED,
                },
            },
            sim: {
                tickMs,
                ...(motion && { motion }),
                simulationClock: demoData.sim?.simulationClock
                    ?? DEMO_LEGACY_SIMULATION_CLOCK,
                startFrame: demoData.sim?.startFrame || 0,
                durationFrames,
                inputFormat: demoData.sim?.inputFormat ?? DEMO_COMMAND_INPUT_FORMAT,
            },
            inputs,
            checkpoints,
            metadata: {
                ...(demoData.metadata || {}),
                duration,
                durationFrames,
            },
        };
    }
}
