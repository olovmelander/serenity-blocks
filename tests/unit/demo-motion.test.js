import { readFileSync } from 'node:fs';
import {
    describe, expect, it, vi,
} from 'vitest';
import { DemoPlayer } from '../../src/core/demo/DemoPlayer.js';
import { DemoRecorder } from '../../src/core/demo/DemoRecorder.js';
import { computeBoardDigest } from '../../src/core/demo/demo-state.js';
import {
    GameState, fillBag, hardDrop, move, spawnPiece, updateGame,
} from '../../src/core/game.js';
import { LEVEL_SPEEDS } from '../../src/core/constants.js';
import { seededRandom } from '../../src/utils/helpers.js';

const seed = 17;
// Recorded before variable-frame locks used their exact deadline. Keep
// the original 900 ms tie and 123 points playable without checkpoints.
const legacy = JSON.parse(readFileSync(new URL('../fixtures/demo-frame-end-lock.json', import.meta.url), 'utf8'));
const snapshot = (state) => ({
    score: state.score,
    count: state.piecesPlaced,
    board: computeBoardDigest(state.boardGrid),
    piece: [state.currentPiece?.type, state.currentPiece?.x, state.currentPiece?.y],
});
function callbacks(state) {
    const spawn = () => spawnPiece(state);
    return {
        spawnPiece: spawn,
        physicsCallbacks: {
            spawnPiece: spawn,
            onHardDrop: () => { state.hitStopRemaining = 30; },
        },
    };
}

// 30 ms of impact, 18 rows at 20 ms, then 500 ms of lock delay.
async function record(commandTime = 900) {
    const state = new GameState();
    const recorder = new DemoRecorder();
    state.level = 40;
    state.dropInterval = LEVEL_SPEEDS[39];
    state.randomGenerator = seededRandom(seed);
    fillBag(state.nextPieces, state.randomGenerator);
    spawnPiece(state);
    recorder.startRecording(state, {}, seed);
    const hooks = callbacks(state);
    async function drop() {
        expect(hardDrop(state, null, hooks.physicsCallbacks)).toBe(true);
        recorder.recordCommand('hardDrop', state);
        await state.latestPhysicsPromise;
    }
    await drop();
    for (let i = 1; i <= 60; i++) {
        updateGame(i === 54 ? commandTime : (i * 1000) / 60, state, hooks);
        // eslint-disable-next-line no-await-in-loop
        await state.latestPhysicsPromise;
        if (i === 54) {
            expect(move(state, 1)).toBe(true);
            recorder.recordCommand({ type: 'move', value: 1 }, state);
            // eslint-disable-next-line no-await-in-loop
            await drop();
        }
    }
    const demo = recorder.stopRecording({ durationMs: state.simTimeMs, score: state.score }, state);
    return { demo: JSON.parse(JSON.stringify(demo)), expected: snapshot(state) };
}

function playback(demo) {
    const state = new GameState();
    const player = new DemoPlayer({});
    expect(player.loadDemo(demo)).toBe(true);
    player.gameState = state;
    player.callbacks = callbacks(state);
    player.isPlaying = true;
    player._scheduleLoop = vi.fn();
    player._resetState();
    return player;
}

describe('single-player recording across display rates', () => {
    it.each([30, 60, 144, 240, 400])('replays the same auto-lock at %i Hz', async (hz) => {
        const { demo, expected } = await record();
        const tied = await record(890);
        const original = playback(legacy);
        expect(expected.count).toBe(4);
        // A drop 10 ms after the deal earns 49 points. A drop exactly
        // at the deal still earns all 50, as in the original recording.
        expect(expected.score).toBe(122);
        expect(tied.expected.score).toBe(123);
        const player = playback(demo);
        const instant = playback(tied.demo);
        for (let i = 1; i <= hz; i++) {
            // eslint-disable-next-line no-await-in-loop
            await Promise.all([player, instant, original].map((p) => p._advanceTo((i * 1000) / hz)));
        }
        expect(player.currentInputIndex).toBe(3);
        expect(snapshot(player.gameState)).toEqual(expected);
        expect(instant.currentInputIndex).toBe(3);
        expect(snapshot(instant.gameState)).toEqual(tied.expected);
        expect(original.currentInputIndex).toBe(3);
        expect(snapshot(original.gameState)).toEqual({
            score: 123, count: 4, board: 'a3368a86', piece: ['O', 4, 5],
        });
    });

    it('seeks back over automatic falls, then plays the lock and both actions exactly once', async () => {
        const { demo, expected } = await record();
        const player = playback(demo);
        player.pausePlayback();
        await player.seek(950);
        expect(player.currentInputIndex).toBe(3);
        await player.seek(500);
        expect(player.currentInputIndex).toBe(1);
        expect(player.gameState.piecesPlaced).toBe(2);
        await player.seek(999);
        expect(player.currentInputIndex).toBe(3);
        player.resumePlayback();
        await player._advanceTo(1000);
        expect(snapshot(player.gameState)).toEqual(expected);
    });

    it('retains order when a command falls on precisely the automatic lock time', async () => {
        const { demo } = await record(890);
        const after = await record();
        for (const [capture, at, command] of [[legacy, 900, 900], [demo, 890, 890], [after.demo, 890, 900]]) {
            const lock = capture.sim.motion.gravity.find((event) => event[2] === 0);
            expect(lock).toEqual([1, at, 0]);
            expect(capture.inputs.map(({ t }) => t)).toEqual([0, command, command]);
            expect(capture.sim.motion.spawns).toEqual([0, 0, at, command]);
            expect(capture.metadata.inputCount).toBe(3);
        }
    });

    it.each([1000.25, 1007.5, 1010.125])('seeks to the recorded end at exactly %s ms', async (end) => {
        const { demo } = await record();
        demo.metadata.durationMs = end;
        demo.metadata.duration = Math.round(end);
        demo.sim.durationFrames = Math.round(end / demo.sim.tickMs);
        demo.metadata.durationFrames = demo.sim.durationFrames;
        const player = playback(demo);
        expect(player.getDuration()).toBe(end);
        player.pausePlayback();
        await player.seek(player.getDuration());
        expect(player.gameState.simTimeMs).toBe(end);
    });

    it('stores a lone timestamp for a normal fall and expands it without editing the saved file', () => {
        const state = new GameState();
        state.randomGenerator = seededRandom(seed);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        const recorder = new DemoRecorder();
        state.dropInterval = 10;
        recorder.startRecording(state, {}, seed);
        updateGame(11.125, state);
        updateGame(31.5, state);
        recorder.recordCommand('hardDrop', state);
        const demo = recorder.stopRecording({ durationMs: 31.5 });
        const { gravity } = demo.sim.motion;
        expect(gravity).toEqual([11.125, [0, 31.5, 2]]);
        const player = playback(demo);
        expect(player.demo.sim.motion.gravity).toEqual([[0, 11.125, 1], [0, 31.5, 2]]);
        expect(gravity[0]).toBe(11.125);
    });

    it('retains gravity after same-update input and before the following command', async () => {
        const { demo } = await record();
        demo.sim.motion.gravity = [100, [1, 900, 0], [2, 900, 1]];
        expect(playback(demo).demo.sim.motion.gravity).toEqual([[1, 100, 1], [1, 900, 0], [2, 900, 1]]);
    });

    it('refuses damaged clocks, unknown versions and impossible gravity instructions', async () => {
        const { demo } = await record();
        const player = new DemoPlayer({});
        const { motion } = demo.sim;
        for (const change of [
            { version: 4242 },
            { spawns: [0, 300, 200] },
            { spawns: [...motion.spawns, 1000] },
            { gravity: [[1, 800, 32], [1, 900, 0]] },
            { gravity: [[1, 100, -1]] },
            { gravity: [NaN] },
            { gravity: [800, 200] },
            { gravity: [[1, 300, 33]] },
            { gravity: [[1, 350, 1], [1, 200, 1]] },
            { gravity: [[1, 912, 1]] },
            { gravity: [[4, 960, 1]] },
        ]) {
            expect(player.loadDemo({ ...demo, sim: { ...demo.sim, motion: { ...motion, ...change } } })).toBe(false);
            expect(player.demo).toBeNull();
        }
    });

    it('rejects motion outside the actual duration before playback or seek starts', async () => {
        const { demo } = await record();
        const player = new DemoPlayer({});
        for (const field of ['gravity', 'spawns']) {
            const damaged = structuredClone(demo);
            damaged.sim.motion[field].push(86400000);
            expect(player.loadDemo(damaged)).toBe(false);
            expect(player.demo).toBeNull();
        }
        const command = demo.inputs.at(-1);
        command.t = 86400000;
        command.f = Math.round(command.t / demo.sim.tickMs);
        expect(player.loadDemo(demo)).toBe(false);
    });

    it('rejects legacy timelines whose frame count overflows a playable timestamp', () => {
        const player = new DemoPlayer({});
        expect(player.loadDemo({
            version: '1.0',
            initialState: { seed },
            inputs: [{ a: 'hardDrop', f: Number.MAX_VALUE }],
        })).toBe(false);
        expect(player.demo).toBeNull();
    });

    it('discards a checkpoint whose cursor skips gravity on the other side of an input', async () => {
        const { demo, expected } = await record();
        demo.checkpoints[0].gravityIndex = 1;
        const player = playback(demo);
        expect(player.checkpoints).toHaveLength(1);
        player.pausePlayback();
        await player.seek(999);
        player.resumePlayback();
        await player._advanceTo(1000);
        expect(snapshot(player.gameState)).toEqual(expected);
    });

    it.each(['paused', 'resumed', 'stopped'])('keeps only buffered actions used by a %s board', async (phase) => {
        const state = new GameState();
        state.randomGenerator = seededRandom(seed);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        const recorder = new DemoRecorder();
        recorder.startRecording(state, {}, seed);
        const hooks = callbacks(state);
        const drop = () => {
            expect(hardDrop(state, null, hooks.physicsCallbacks)).toBe(true);
            recorder.recordCommand('hardDrop', state);
        };
        drop();
        expect(state.isProcessingPhysics).toBe(true);
        updateGame(50, state, hooks);
        state.inputQueue = [{ type: 'rotate', dir: 'left' }, { type: 'move', dir: 1 }];
        for (const action of state.inputQueue) {
            recorder.recordCommand({ type: action.type, value: action.dir, queued: true }, state);
        }
        state.isPaused = true;
        if (phase === 'resumed') state.isPaused = false;
        if (phase === 'stopped') state.isGameOver = true;
        await state.latestPhysicsPromise;
        if (phase !== 'stopped') {
            state.isPaused = false;
            drop();
            await state.latestPhysicsPromise;
        }
        const demo = recorder.stopRecording({ durationMs: 50 }, state);
        expect(demo.inputs.filter((input) => input.q)).toHaveLength(phase === 'resumed' ? 2 : 0);
        expect(demo.metadata.inputCount).toBe(demo.inputs.length);
        const player = playback(demo);
        await player._advanceTo(50);
        expect(computeBoardDigest(player.gameState.boardGrid)).toBe(computeBoardDigest(state.boardGrid));
        expect(player.gameState.score).toBe(state.score);
        expect(player.gameState.piecesPlaced).toBe(state.piecesPlaced);
        expect(player.gameState.currentPiece?.type).toBe(state.currentPiece?.type);
        expect(player.gameState.isGameOver).toBe(state.isGameOver);
    });

    it('retires the recorder so a later board cannot mutate a saved game', () => {
        const state = new GameState();
        state.randomGenerator = seededRandom(seed);
        fillBag(state.nextPieces, state.randomGenerator);
        spawnPiece(state);
        const recorder = new DemoRecorder();
        recorder.startRecording(state, {}, seed);
        const demo = recorder.stopRecording({}, state);
        state.dropInterval = 2;
        updateGame(200, state);
        spawnPiece(state);
        expect(demo.sim.motion.spawns).toEqual([0]);
        expect(demo.sim.motion.gravity).toEqual([]);
    });
});
