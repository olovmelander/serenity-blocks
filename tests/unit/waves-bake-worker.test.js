import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    bakeClouds, bakeVapour, CLOUD_HEIGHT, CLOUD_WIDTH, VAPOUR_SIZE,
} from '../../src/themes/waves/waves-clouds.js';
import { bakeFoamLace, bakeWaterNoise } from '../../src/themes/waves/waves-core.js';
import {
    hasWavesBake, keepWavesBake, sessionFoamLace, sessionWaterNoise, wavesBakeJobs, wavesBakes,
} from '../../src/themes/waves/waves-bakes.js';
import { QUALITY_NAMES, tierFor } from '../../src/themes/waves/waves-quality.js';
import {
    createCloudStrip, createFoamLace, createVapour, createWaterNoise,
} from '../../src/themes/waves/waves-tsl.js';

/**
 * The worker and the synchronous fallback must produce the same data. The water and foam
 * depend on quality, while every tier can reuse the same cloud relief.
 */
const source = (name) => readFileSync(new URL(`../../src/themes/waves/${name}`, import.meta.url), 'utf8');

describe('Waves keeps its bakes for the session and bakes a first visit in a worker', () => {
    it('only requests the volume on tiers that use it and keeps Three.js out of the worker', () => {
        for (const quality of QUALITY_NAMES) {
            const tier = tierFor(quality);
            expect(wavesBakeJobs(quality), quality).toEqual([
                { kind: 'water', args: [tier.noise] },
                { kind: 'foam', args: [tier.lace] },
                { kind: 'clouds', args: [] },
                ...(tier.clouds >= 3 ? [{ kind: 'vapour', args: [] }] : []),
            ]);
        }
        expect(source('waves-core.js')).not.toMatch(/from 'three/);
        expect(source('waves-clouds.js')).not.toMatch(/from 'three/);
        // Each kind of job is the function the page itself would bake with.
        expect(source('waves-bake.worker.js')).toMatch(/\bwater: bakeWaterNoise\b/);
        expect(source('waves-bake.worker.js')).toMatch(/\bfoam: bakeFoamLace\b/);
        expect(source('waves-bake.worker.js')).toMatch(/\bclouds: bakeClouds\b/);
        expect(source('waves-bake.worker.js')).toMatch(/\bvapour: bakeVapour\b/);
        expect(source('waves-theme.js')).toContain('const baking = wavesBakes(this.quality);');
        expect(source('waves-tsl.js')).toContain('sessionWaterNoise(size)');
        expect(source('waves-tsl.js')).toContain('sessionFoamLace(size)');
        expect(source('waves-tsl.js')).toContain('sessionCloudStrip()');
    });

    it('resolves at once without a Worker, leaving the build to bake as before', async () => {
        await expect(wavesBakes('High')).resolves.toEqual({ viaWorker: false, baked: 0, cached: 0 });
    });

    it('keeps what the worker posted; every texture reads it, and it is the page\'s bake', () => {
        const [job] = wavesBakeJobs('Low');
        expect(hasWavesBake(job)).toBe(false);
        keepWavesBake(job, new Uint8Array(4));
        expect(hasWavesBake(job)).toBe(false);
        const posted = bakeWaterNoise(...job.args);
        keepWavesBake(job, posted);
        expect(hasWavesBake(job)).toBe(true);
        const a = createWaterNoise(job.args[0]);
        const b = createWaterNoise(job.args[0]);
        expect(a).not.toBe(b);
        expect(a.image.data).toBe(posted);
        expect(b.image.data).toBe(posted);
        expect(a).toBeInstanceOf(THREE.DataTexture);
        expect(Buffer.compare(Buffer.from(posted), Buffer.from(bakeWaterNoise(job.args[0])))).toBe(0);
    });

    it('keeps the foam cells the same way, apart from the noise even where the two are one size', () => {
        // Medium bakes both at one size: one must not be taken for the other.
        const [water, foam] = wavesBakeJobs('Medium');
        expect(foam.args).toEqual(water.args);
        const noise = sessionWaterNoise(...water.args);
        expect(hasWavesBake(water)).toBe(true);
        expect(hasWavesBake(foam)).toBe(false);
        // Not a square of bytes of its size: not kept.
        keepWavesBake(foam, new Uint8Array(4));
        keepWavesBake(foam, Array.from(noise));
        expect(hasWavesBake(foam)).toBe(false);
        const posted = bakeFoamLace(...foam.args);
        keepWavesBake(foam, posted);
        expect(hasWavesBake(foam)).toBe(true);
        // Kept once: a second post of the same job changes nothing.
        keepWavesBake(foam, bakeFoamLace(...foam.args));
        expect(sessionFoamLace(foam.args[0])).toBe(posted);
        expect(sessionWaterNoise(water.args[0])).toBe(noise);
        const lace = createFoamLace(foam.args[0]);
        expect(lace).toBeInstanceOf(THREE.DataTexture);
        expect(lace.image.data).toBe(posted);
        expect(createFoamLace(foam.args[0]).image.data).toBe(posted);
        expect(Buffer.compare(Buffer.from(posted), Buffer.from(bakeFoamLace(foam.args[0])))).toBe(0);
        // It tiles and is filtered down like the noise: a field sampled far out on the sea.
        expect(lace.wrapS).toBe(THREE.RepeatWrapping);
        expect(lace.wrapT).toBe(THREE.RepeatWrapping);
        expect(lace.generateMipmaps).toBe(true);
        expect(lace.colorSpace).toBe(THREE.NoColorSpace);
        expect([lace.image.width, lace.image.height]).toEqual([foam.args[0], foam.args[0]]);
    });

    it('reuses one rectangular cloud strip across quality changes and separate sky materials', () => {
        const [, , job] = wavesBakeJobs('High');
        keepWavesBake(job, new Uint8Array(CLOUD_HEIGHT * CLOUD_HEIGHT * 4));
        expect(hasWavesBake(job)).toBe(false);
        const posted = bakeClouds();
        keepWavesBake(job, posted);
        expect(hasWavesBake(wavesBakeJobs('Minimal')[2])).toBe(true);
        const a = createCloudStrip();
        const b = createCloudStrip();
        expect(a).not.toBe(b);
        expect(a.image.data).toBe(posted);
        expect(b.image.data).toBe(posted);
        expect([a.image.width, a.image.height]).toEqual([CLOUD_WIDTH, CLOUD_HEIGHT]);
        expect(a.wrapS).toBe(THREE.RepeatWrapping);
        expect(a.wrapT).toBe(THREE.ClampToEdgeWrapping);
        expect(a.generateMipmaps).toBe(true);
        expect(a.colorSpace).toBe(THREE.NoColorSpace);
        expect(Buffer.compare(Buffer.from(posted), Buffer.from(bakeClouds()))).toBe(0);
        a.dispose();
        b.dispose();
    });

    it('shares a deterministic, single-channel 3D field between visits to the upper tiers', () => {
        const job = wavesBakeJobs('High').find(({ kind }) => kind === 'vapour');
        expect(wavesBakeJobs('Low')).not.toContainEqual(job);
        keepWavesBake(job, new Uint8Array(VAPOUR_SIZE ** 2));
        expect(hasWavesBake(job)).toBe(false);
        const data = bakeVapour();
        expect(data).toHaveLength(VAPOUR_SIZE ** 3);
        expect(data.some((v) => v < 64)).toBe(true);
        expect(data.some((v) => v > 200)).toBe(true);
        expect(Buffer.compare(Buffer.from(data), Buffer.from(bakeVapour()))).toBe(0);
        keepWavesBake(job, data);
        const volume = createVapour();
        expect(volume).toBeInstanceOf(THREE.Data3DTexture);
        expect(volume.image.data).toBe(data);
        expect(volume.format).toBe(THREE.RedFormat);
        expect(volume.magFilter).toBe(THREE.LinearFilter);
        expect(volume.minFilter).toBe(THREE.LinearFilter);
        for (const axis of ['wrapS', 'wrapT', 'wrapR']) expect(volume[axis]).toBe(THREE.RepeatWrapping);
        volume.dispose();
        const revisit = createVapour();
        expect(revisit.image.data).toBe(data);
        expect(revisit).not.toBe(volume);
        revisit.dispose();
    });

    it('leaves clear borders, moisture beyond the dense core and distinct lighting on both sides', () => {
        const pixels = bakeClouds();
        const stride = 4 * CLOUD_WIDTH;
        expect(pixels.subarray(0, stride).some(Boolean)).toBe(false);
        expect(pixels.subarray(-stride).some(Boolean)).toBe(false);
        let left = 0;
        let right = 0;
        let fringe = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 2] === 0 && pixels[i + 3] > 128) fringe++;
            if (pixels[i + 2] < 40) continue;
            const contrast = pixels[i] - pixels[i + 1];
            if (contrast > 60) left++;
            if (contrast < -60) right++;
        }
        expect(left).toBeGreaterThan(CLOUD_WIDTH);
        expect(right).toBeGreaterThan(CLOUD_WIDTH);
        expect(fringe).toBeGreaterThan(CLOUD_WIDTH);
    });

    it('bakes on the page what no worker posted, once, and keeps nothing for a job it does not know', () => {
        const size = 32; // no tier's: nothing has asked for it yet
        expect(hasWavesBake({ kind: 'foam', args: [size] })).toBe(false);
        const lace = sessionFoamLace(size);
        expect(lace).toHaveLength(size * size * 4);
        expect(sessionFoamLace(size)).toBe(lace);
        expect(hasWavesBake({ kind: 'foam', args: [size] })).toBe(true);
        expect(hasWavesBake({ kind: 'water', args: [size] })).toBe(false);
        expect(sessionWaterNoise(size)).not.toBe(lace);
        // A kind of job that is none of its bakes is not kept, whatever came with it.
        const stray = { kind: 'sand', args: [size] };
        keepWavesBake(stray, new Uint8Array(size * size * 4));
        expect(hasWavesBake(stray)).toBe(false);
    });
});
