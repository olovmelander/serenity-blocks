import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { bakeNoise, bakeSkyData, generateCatalog } from '../../src/themes/starlight/starlight-core.js';
import {
    hasStarlightBakes, keepStarlightBakes, starlightBakeJobs, starlightBakes,
} from '../../src/themes/starlight/starlight-bakes.js';
import { tierFor } from '../../src/themes/starlight/starlight-quality.js';
import { StarlightWorld } from '../../src/themes/starlight/starlight-world.js';
import { createRange } from '../../src/themes/starlight/starlight-range.js';

/**
 * Starlight's noise and star catalogue bake in a module Worker on a first visit (85-100 ms of main
 * thread before). The job must be exactly the bake the world builds from, or the build bakes it
 * again on the page.
 */
const source = (name) => readFileSync(new URL(`../../src/themes/starlight/${name}`, import.meta.url), 'utf8');

describe('Starlight horizon texture', () => {
    afterEach(() => vi.unstubAllGlobals());

    function decode() {
        const bitmap = { close: vi.fn() };
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => ({}) })));
        vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
        return bitmap;
    }

    it('ships a linear RGB relief and releases it once after the first frame', async () => {
        const bytes = readFileSync(new URL('../../src/themes/starlight/assets/starlight-range.png', import.meta.url));
        expect(bytes.toString('ascii', 1, 4)).toBe('PNG');
        expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[24], bytes[25]]).toEqual([4096, 320, 8, 2]);
        const bitmap = decode();
        const range = createRange();
        const retire = vi.fn();
        range.map.value.addEventListener('dispose', retire);
        await range.ready;
        expect(retire).toHaveBeenCalledOnce();
        expect(range.map.value.image).toBe(bitmap);
        expect(range.map.value.generateMipmaps).toBe(false);
        expect(range.map.value.colorSpace).toBe(THREE.NoColorSpace);
        range.dispose();
        range.dispose();
        expect(bitmap.close).toHaveBeenCalledOnce();
    });

    it('closes a bitmap that arrives after the theme has been switched away', async () => {
        const bitmap = decode();
        const range = createRange();
        range.dispose();
        await range.ready;
        expect(bitmap.close).toHaveBeenCalledOnce();
        expect(range.map.value.image).not.toBe(bitmap);
    });

    it('keeps a usable silhouette on a failed decode', async () => {
        vi.stubGlobal('createImageBitmap', vi.fn());
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
        const range = createRange();
        await range.ready;
        expect(range.map.value.isDataTexture).toBe(true);
        expect(range.map.value.image.data.some((v) => v > 0)).toBe(true);
        range.dispose();
    });
});

describe('Starlight bakes its sky ahead of the build', () => {
    it('names the bake the world builds from, served by its worker from a three-free module', () => {
        expect(starlightBakeJobs('High')).toEqual([{ kind: 'sky', args: [tierFor('High').stars] }]);
        expect(starlightBakeJobs('Low')).toEqual([{ kind: 'sky', args: [tierFor('Low').stars] }]);
        expect(source('starlight-core.js')).not.toMatch(/from 'three/);
        expect(source('starlight-bake.worker.js')).toMatch(/\bsky: bakeSkyData\b/);
        expect(source('starlight-theme.js')).toContain('const baking = starlightBakes(this.quality);');
        // The world's own bake is the same one: the noise's seed and the catalogue over it.
        expect(source('starlight-bakes.js')).toContain('bakes.noise ??= bakeNoise(NOISE_SEED);');
        expect(source('starlight-bakes.js')).toContain('generateCatalog(stars, bakes.noise)');
        expect(source('starlight-world.js')).toContain('sessionBakes(tier.stars)');
    });

    it('resolves at once without a Worker, leaving the build to bake as before', async () => {
        await expect(starlightBakes('High')).resolves.toEqual({ viaWorker: false, baked: 0, cached: 0 });
    });

    it('keeps what the worker posted, and the world builds from it without baking again', () => {
        const { stars } = tierFor('Low');
        expect(hasStarlightBakes(stars)).toBe(false);
        keepStarlightBakes(stars, { noise: null, catalog: null });
        expect(hasStarlightBakes(stars)).toBe(false);
        const posted = bakeSkyData(stars);
        keepStarlightBakes(stars, posted);
        expect(hasStarlightBakes(stars)).toBe(true);
        const world = new StarlightWorld({ scene: new THREE.Scene(), quality: 'Low', capture: true }).build();
        const { noiseData, catalog: built } = world;
        expect(noiseData).toBe(posted.noise);
        expect(built).toBe(posted.catalog);
        // The same seeds bake the same bytes: the worker's sky is the page's.
        const noise = bakeNoise(1610);
        expect(Buffer.compare(Buffer.from(noise), Buffer.from(posted.noise))).toBe(0);
        const catalog = generateCatalog(stars, noise);
        expect(Buffer.compare(Buffer.from(catalog.polar.buffer), Buffer.from(posted.catalog.polar.buffer))).toBe(0);
        expect(Buffer.compare(Buffer.from(catalog.look.buffer), Buffer.from(posted.catalog.look.buffer))).toBe(0);
        world.dispose();
    });
});
