import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { NOISE_SIZE, bakeNoiseData } from '../../src/themes/halcyon-apex/halcyon-apex-bake-data.js';
import { CLOUD_HEIGHT, CLOUD_WIDTH, bakeCloudField } from '../../src/themes/halcyon-apex/halcyon-apex-cloud-field.js';
import {
    NOISE_SEED, halcyonApexBakeJobs, halcyonApexBakes, hasHalcyonApexBake, keepHalcyonApexBake,
    sessionCloudField, sessionPlan,
} from '../../src/themes/halcyon-apex/halcyon-apex-bakes.js';
import { fallbackLayout } from '../../src/themes/halcyon-apex/halcyon-apex-composition.js';
import { REST_RIG, HalcyonApexWorld } from '../../src/themes/halcyon-apex/halcyon-apex-world.js';

/**
 * Halcyon Apex built its plan on every start (~19 ms) and baked its noise and mips on a first visit
 * (~26 ms). The plan is kept for the session (every world reads the same one, so nothing may write
 * to it), and a first visit bakes the noise and mips in a module Worker.
 */
const source = (name) => readFileSync(new URL(`../../src/themes/halcyon-apex/${name}`, import.meta.url), 'utf8');

/** Freeze every plain object and array in `value`; return the typed arrays' fingerprint. */
function freezeAndPrint(value, hash = createHash('sha1'), seen = new Set()) {
    if (!value || typeof value !== 'object' || seen.has(value)) return hash;
    seen.add(value);
    if (ArrayBuffer.isView(value)) {
        hash.update(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        return hash;
    }
    Object.values(value).forEach((v) => freezeAndPrint(v, hash, seen));
    Object.freeze(value);
    return hash;
}
const printOf = (value) => {
    const hash = createHash('sha1');
    const walk = (v, seen = new Set()) => {
        if (!v || typeof v !== 'object' || seen.has(v)) return;
        seen.add(v);
        if (ArrayBuffer.isView(v)) hash.update(Buffer.from(v.buffer, v.byteOffset, v.byteLength));
        else Object.values(v).forEach((w) => walk(w, seen));
    };
    walk(value);
    return hash.digest('hex');
};

function makeWorld(quality = 'Low') {
    const width = 1600;
    const height = 900;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, width / height, REST_RIG.near, REST_RIG.far);
    const world = new HalcyonApexWorld({ scene, quality, capture: true }).build();
    world.bindCamera(camera);
    world.setViewport(width, height, width / height);
    world.setLayout(fallbackLayout(width, height), width / height);
    world.seek(10);
    // Frames with play in them: locks, hard drops, clears up to a crown, a spin and a chain.
    for (let i = 0; i <= 480; i++) {
        const sim = { time: 10 + i / 60, delta: 1 / 60 };
        if (i % 30 === 5) world.onLock({ u: (i % 7) / 7, hardDrop: i % 60 === 5, color: '#ffa8d0' });
        if (i % 60 === 20) world.onClear({ lines: 1 + ((i / 60) % 4) });
        if (i === 200) world.onCrown();
        if (i === 260) world.onSpin({});
        if (i % 90 === 40) world.onCombo(2 + (i % 5));
        world.updateCamera(camera, sim);
        world.update(sim, camera);
    }
    return world;
}

describe('Halcyon Apex keeps its plan, noise and cloud relief for the session', () => {
    it('names the bake the world builds from, served by its worker from a three-free module', () => {
        expect(halcyonApexBakeJobs()).toEqual([{ kind: 'noise', args: [NOISE_SEED, NOISE_SIZE] }]);
        expect(source('halcyon-apex-bake-data.js')).not.toMatch(/from 'three/);
        expect(source('halcyon-apex-cloud-field.js')).not.toMatch(/from 'three/);
        expect(source('halcyon-apex-bake.worker.js')).toMatch(/\bnoise: bakeNoiseData\b/);
        expect(source('halcyon-apex-theme.js')).toContain('const baking = halcyonApexBakes();');
        expect(source('halcyon-apex-world.js')).toContain('this.plan = yield* sessionPlanSteps(this.planSeed);');
    });

    it('resolves at once without a Worker, leaving the build to bake as before', async () => {
        await expect(halcyonApexBakes()).resolves.toEqual({ viaWorker: false, baked: 0, cached: 0 });
    });

    it('wraps a continuous bank across the horizon seam and leaves clear vertical borders', () => {
        const data = bakeCloudField();
        const row = CLOUD_WIDTH * 4;
        expect(data).toBeInstanceOf(Uint8Array);
        expect(data.length).toBe(row * CLOUD_HEIGHT);
        expect(data.subarray(0, row).every((v) => v === 0)).toBe(true);
        expect(data.subarray(-row).every((v) => v === 0)).toBe(true);
        let seamDepth = 0;
        let maxStep = 0;
        for (let i = 0; i < data.length; i += row) {
            seamDepth = Math.max(seamDepth, data[i]);
            maxStep = Math.max(maxStep, Math.abs(data[i] - data[i + row - 4]));
        }
        expect(seamDepth).toBeGreaterThan(128);
        expect(maxStep).toBeLessThan(40);
        // Opposite light directions must pick out different faces of a bank.
        expect(data.some((v, i) => i % 4 === 2 && v > data[i + 1] + 64)).toBe(true);
        expect(data.some((v, i) => i % 4 === 2 && v + 64 < data[i + 1])).toBe(true);
    });

    it('shares the worker buffers and plan across worlds, each with its own textures', () => {
        const [job] = halcyonApexBakeJobs();
        expect(hasHalcyonApexBake(job)).toBe(false);
        keepHalcyonApexBake(job, { field: [], mips: [] });
        expect(hasHalcyonApexBake(job)).toBe(false);
        const posted = bakeNoiseData(...job.args);
        keepHalcyonApexBake(job, { ...posted, clouds: new Uint8Array(8) });
        expect(hasHalcyonApexBake(job)).toBe(false);
        keepHalcyonApexBake(job, posted);
        expect(hasHalcyonApexBake(job)).toBe(true);
        expect(sessionCloudField()).toBe(posted.clouds);
        expect(printOf(posted.clouds)).toBe(printOf(bakeCloudField()));

        const plan = sessionPlan();
        const before = freezeAndPrint(plan).digest('hex');
        // A frozen plan throws on any write (modules are strict): two whole worlds over it.
        const a = makeWorld('Low');
        const b = makeWorld('High');
        expect(a.plan).toBe(plan);
        expect(b.plan).toBe(plan);
        expect(a.noiseField).toBe(posted.field);
        const cloudA = a.u.cloudTex;
        const cloudB = b.u.cloudTex;
        expect(cloudA).not.toBe(cloudB);
        expect(cloudA.image.data).toBe(posted.clouds);
        expect(cloudB.image.data).toBe(posted.clouds);
        expect(cloudA.wrapS).toBe(THREE.RepeatWrapping);
        expect(cloudA.wrapT).toBe(THREE.ClampToEdgeWrapping);
        expect(a.textures).toContain(cloudA);
        expect(b.textures).toContain(cloudB);
        expect(printOf(plan)).toBe(before);
        a.dispose?.();
        b.dispose?.();
    }, 120_000);
});
