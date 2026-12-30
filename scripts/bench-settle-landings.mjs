#!/usr/bin/env node
/**
 * CPU cost of tracking a cascade from the clear to the landing decisions.
 * Run the same script from each checkout with Node 24, --single-threaded --expose-gc.
 * Synthetic positions isolate the observer. No simulation, drawing or GPU is timed.
 */
import assert from 'node:assert/strict';
import { performance, PerformanceObserver } from 'node:perf_hooks';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const { SharedEffects } = await import(pathToFileURL('src/rendering/phaser/shared-effects.js').href);

function scenario(height, layers) {
    const grid = Array.from({ length: height }, () => Array(10).fill(null));
    const pieces = [];
    // Four independent columns of O pieces, each dropping a different distance.
    // The full garbage row is excluded from all landing decisions.
    const bottom = height - 1;
    grid[bottom].fill({ id: -1 });
    const shape = [[1, 1], [1, 1]];
    for (let layer = 0; layer < layers; layer++) {
        for (let col = 0; col < 4; col++) {
            const x = col * 2;
            const y = bottom - 2 * layer - 5;
            const id = pieces.length;
            for (const row of [y, y + 1]) grid[row][x] = grid[row][x + 1] = { id };
            pieces.push({ x, y: y + col + 1, shape, pieceId: id });
        }
    }
    const gs = { boardGrid: grid, lockedPieces: pieces, isProcessingPhysics: true };
    const fx = new SharedEffects({ gameState: gs });
    let time;
    const landed = [];
    fx._now = () => time;
    fx._land = (p, distance) => landed.push(p.pieceId, distance);
    return () => {
        landed.length = 0;
        time = 0;
        gs.isProcessingPhysics = true;
        fx._armSettle();
        fx.observeSettling(gs);
        time = 51;
        gs.isProcessingPhysics = false;
        fx.observeSettling(gs);
        return landed;
    };
}

for (const [height, layers, count] of [[24, 8, 2000], [1000, 8, 1000], [1000, 480, 200]]) {
    const wave = scenario(height, layers);
    const expected = [3, 4, 7, 4, 11, 4, 15, 4, 19, 4, 23, 4];
    const samples = [];
    for (let i = 0; i < count; i++) assert.deepEqual(wave(), expected);
    globalThis.gc?.();
    await setImmediate();
    let collections = 0;
    const observer = new PerformanceObserver((list) => { collections += list.getEntries().length; });
    observer.observe({ entryTypes: ['gc'] });
    for (let i = 0; i < count; i++) {
        const start = performance.now();
        const actual = wave();
        samples.push((performance.now() - start) * 1000);
        assert.deepEqual(actual, expected);
    }
    await setImmediate();
    await setImmediate();
    observer.disconnect();
    samples.sort((a, b) => a - b);
    console.log(JSON.stringify({
        height, pieces: layers * 4, count, collections,
        medianUs: samples[count / 2], p99Us: samples[Math.ceil(count * 0.99) - 1],
    }));
}
