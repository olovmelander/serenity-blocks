import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { cloudTexture, loadCloudLight } from '../../src/themes/pyrestorm/pyrestorm-clouds.js';

const asset = readFileSync(new URL('../../src/themes/pyrestorm/assets/cloud-light.bin', import.meta.url));

function serve(body) {
    vi.stubGlobal('window', {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body)));
}

afterEach(() => vi.unstubAllGlobals());

describe('Pyrestorm cloud lighting', () => {
    it('decodes an uncoloured, horizontally repeating bank with open sky above and below', async () => {
        serve(asset);
        const data = await loadCloudLight();
        expect(data).toBeInstanceOf(Uint8Array);
        const map = cloudTexture(data);
        const { width, height } = map.image;
        expect(data.length).toBe(width * height * 4);
        expect(map.colorSpace).toBe(THREE.NoColorSpace);
        expect(map.wrapS).toBe(THREE.RepeatWrapping);
        expect(map.wrapT).toBe(THREE.ClampToEdgeWrapping);
        expect(map.generateMipmaps).toBe(true);
        expect(data.subarray(0, width * 4).some(Boolean)).toBe(false);
        expect(data.subarray(-width * 4).some(Boolean)).toBe(false);

        // A seam would travel across the sky with the wind. Also catch a
        // flattened export that has lost separate left, right or top light.
        let seam = 0;
        let sides = 0;
        let crowns = 0;
        for (let i = 0; i < data.length; i += 4) {
            if (i % (width * 4) === 0) seam += Math.abs(data[i] - data[i + 4 * (width - 1)]);
            if (Math.abs(data[i + 1] - data[i + 2]) > 30) sides++;
            if (data[i + 3] > 100 && data[i] > 100) crowns++;
        }
        expect(seam / height).toBeLessThan(4);
        expect(sides).toBeGreaterThan(width * height * 0.02);
        expect(crowns).toBeGreaterThan(width * height * 0.02);
        map.dispose();
    });

    it('keeps the procedural path available for damaged or incorrectly sized data', async () => {
        serve('not a compressed texture');
        expect(await loadCloudLight()).toBeNull();
        serve(deflateSync(new Uint8Array(8)));
        expect(cloudTexture(await loadCloudLight())).toBeNull();
    });

    it('forwards theme cancellation to the asset request', async () => {
        vi.stubGlobal('window', {});
        const controller = new AbortController();
        const { signal } = controller;
        vi.stubGlobal('fetch', vi.fn(async (url, options) => options.signal.throwIfAborted()));
        controller.abort();
        await expect(loadCloudLight(signal)).rejects.toMatchObject({ name: 'AbortError' });
    });
});
