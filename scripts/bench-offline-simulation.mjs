#!/usr/bin/env node
/**
 * CPU-only simulation replay and benchmark. Run from the revision under test.
 * Node 24, e.g. taskset -c 1 node --single-threaded --expose-gc scripts/bench-offline-simulation.mjs
 * Repeat on each checkout and compare the JSONL replay hashes before interpreting times.
 * --verify-only runs just the cadence and cascade checks. No timers in the game are changed.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { performance, PerformanceObserver } from 'node:perf_hooks';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { 'verify-only': { type: 'boolean' } } });
const report = (row) => process.stdout.write(`${JSON.stringify(row)}\n`);
console.log = () => {}; // Keep engine boot messages off the JSON stream.
const core = (id) => import(pathToFileURL(`${process.cwd()}/src/core/${id}.js`).href);
const {
    GameState, fillBag, spawnPiece, move, rotate, hardDrop,
} = await core('game');
const { bindLegacySessionRng } = await core('session-rng');
const { maintainInfinitySimulation } = await core('infinity-simulation-maintenance');
const { resolveCascade } = await core('cascade-resolver');
const {
    createSinglePlayerFixedTickRuntime, startSinglePlayerFixedTickRuntime, runSinglePlayerFixedTicks,
} = await core('game-modes/single-player-fixed-tick');

const SEED = 8088;
const SECONDS = 180;
const TICKS = 60 * SECONDS;
const timing = { fixedTick: true, inputPhase: true };

function session(infinity) {
    const state = new GameState(infinity ? {
        isInfinityMode: true,
        disableLevelProgression: true,
        initialInfinityRows: 1000,
        maxRows: 1000,
        infinitySpawnPolicy: 'board-anchor-v1',
        infinityVisibleRows: 20,
    } : {});
    bindLegacySessionRng(state, SEED);
    fillBag(state.nextPieces, state.randomGenerator);
    spawnPiece(state);
    const runtime = createSinglePlayerFixedTickRuntime();
    const physicsCallbacks = { spawnPiece: () => spawnPiece(state) };
    const options = {
        ownership: startSinglePlayerFixedTickRuntime(runtime, state),
        physicsCallbacks,
        advanceInput({ tick, emit }) {
            // Fixed input tape. Alternate walls and rotate against each edge.
            const period = infinity ? 120 : 30;
            const play = tick % period;
            if (play < 6) emit({ action: 'move', value: tick % (2 * period) < period ? 1 : -1 });
            if (play === 6) emit({ action: 'rotate' });
            if (tick % (infinity ? 120 : 2700) === 60) emit({ action: 'hardDrop' });
        },
        applyInput(command) {
            if (command.action === 'move') return move(state, command.value);
            if (command.action === 'rotate') return rotate(state, 'right');
            return hardDrop(state, null, physicsCallbacks, timing);
        },
        afterTick() {
            if (infinity && !state.isProcessingPhysics) maintainInfinitySimulation(state);
        },
    };
    return { state, frame: (delta) => runSinglePlayerFixedTicks(runtime, delta, options) };
}

function serialize(key, value) {
    if (key === 'startTime' || key === 'sessionStartTime') return undefined;
    if (value instanceof Map || value instanceof Set) return [...value];
    return value;
}

function replay(infinity, hz) {
    const { state, frame } = session(infinity);
    const hash = createHash('sha256');
    const jitter = [4, 29, 60, 7]; // Ten cycles per second, including multi-tick frames.
    for (let second = 1; second <= SECONDS; second++) {
        for (let i = 0; i < (hz || 40); i++) frame(hz ? 1000 / hz : jitter[i % jitter.length]);
        assert.equal(state.simFrame, second * 60);
        assert.equal(state.isGameOver, false);
        hash.update(JSON.stringify([state, state.randomGenerator.getState()], serialize));
    }
    return { digest: hash.digest('hex'), score: state.score, locks: state.piecesPlaced };
}

// A full floor below ten staggered cells forces a near-maximum fall and a second wave.
const pieces = [{
    pieceId: 0, color: '#666', type: 'garbage', x: 0, y: 999, shape: [Array(10).fill(1)],
}];
for (let x = 0; x < 10; x++) {
    pieces.push({
        pieceId: x + 1, color: '#888', type: 'block', x, y: x + 4, shape: [[1]],
    });
}
const cascade = () => resolveCascade(pieces, { boardHeight: 1000, isInfinityMode: true });

for (const infinity of [false, true]) {
    const result = replay(infinity, 60);
    for (const rate of [144, 240, null]) assert.deepEqual(replay(infinity, rate), result, String(rate ?? 'irregular'));
    report({
        check: infinity ? 'infinity' : 'standard', seed: SEED, ticks: TICKS, ...result,
    });
}
const resolved = cascade();
const steps = resolved.waves.map((wave) => wave.gravitySteps);
assert.deepEqual(steps, [995, 0]);
report({ check: 'cascade', steps, digest: createHash('sha256').update(JSON.stringify(resolved)).digest('hex') });

async function measure(name, count, makeStep) {
    const elapsed = new Float64Array(count);
    let events = 0;
    const observer = new PerformanceObserver((list) => { events += list.getEntries().length; });
    let warm = makeStep();
    for (let i = 0; i < count; i++) warm();
    warm = null;
    global.gc?.();
    await setImmediate();
    const before = process.memoryUsage().heapUsed;
    let step = makeStep();
    observer.observe({ entryTypes: ['gc'] });
    for (let i = 0; i < count; i++) {
        const start = performance.now();
        step();
        elapsed[i] = (performance.now() - start) * 1000;
    }
    step = null;
    // Allow GC notifications to drain before forcing a separate retention sample.
    await setImmediate();
    await setImmediate();
    observer.disconnect();
    global.gc?.();
    const retainedBytes = global.gc ? process.memoryUsage().heapUsed - before : null;
    elapsed.sort();
    report({
        name,
        count,
        medianUs: elapsed[Math.floor(count / 2)],
        p99Us: elapsed[Math.ceil(count * 0.99) - 1],
        gcEvents: events,
        retainedBytes,
    });
}

function tickStep(infinity) {
    const { frame } = session(infinity);
    return () => frame(1000 / 60);
}

if (!values['verify-only']) {
    await measure('standard', TICKS, () => tickStep(false));
    await measure('infinity', TICKS, () => tickStep(true));
    await measure('cascade', 200, () => cascade);
}
