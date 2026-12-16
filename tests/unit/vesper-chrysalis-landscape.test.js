import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { duskMap, readDusk } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-dusk.js';
import bank from '../../src/themes/vesper-chrysalis/assets/bank.json';

afterEach(() => vi.unstubAllGlobals());

describe('Vesper Chrysalis landscape', () => {
    it('bundles cloud lighting below the ridge data and keeps the horizon filtered', async () => {
        const bytes = await readDusk();
        expect(bytes).toBeInstanceOf(Uint8Array);
        const map = duskMap(bytes);
        expect(map.image.width).toBe(2048);
        expect(map.image.height).toBe(704);
        expect(map.colorSpace).toBe(THREE.NoColorSpace);
        expect(map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
        expect(map.wrapS).toBe(THREE.RepeatWrapping);
        const divide = 416 * map.image.width * 4;
        const clouds = bytes.subarray(0, divide);
        const mountain = bytes.subarray(divide);
        // Clouds store light and opacity in RGB. Only the terrain has an alpha silhouette.
        expect(clouds.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
        for (const plane of [clouds, mountain]) {
            for (const channel of [0, 1, 2]) {
                expect(plane.some((v, i) => i % 4 === channel && v > 32)).toBe(true);
            }
        }
        expect(mountain.some((v, i) => i % 4 === 3 && v === 255)).toBe(true);
        map.dispose();
    });

    it('keeps a valid texture binding when a runtime cannot decompress the atlas', async () => {
        vi.stubGlobal('DecompressionStream', undefined);
        const bytes = await readDusk();
        expect(bytes).toBeNull();
        const placeholder = duskMap(bytes);
        expect(placeholder.image.data).toBeInstanceOf(Uint8Array);
        expect(placeholder.image.data.length).toBe(placeholder.image.width * placeholder.image.height * 4);
        placeholder.dispose();
    });

    it('places rock and quartz on both sides without triangles crossing the lake', () => {
        const { vertices, faces } = bank;
        expect(vertices.length % 4).toBe(0);
        expect(faces.length % 3).toBe(0);
        expect(faces.every((i) => Number.isInteger(i) && i >= 0 && 4 * i < vertices.length)).toBe(true);
        const seen = new Set();
        for (let k = 0; k < faces.length; k += 3) {
            const i = faces[k] * 4;
            const side = Math.sign(vertices[i]);
            const kind = vertices[i + 3];
            seen.add(side * (kind < 2 ? 1 : 2));
            for (let j = k; j < k + 3; j++) {
                const at = faces[j] * 4;
                // The low tier skips a whole triangle according to its first vertex.
                if (Math.sign(vertices[at]) !== side || vertices[at + 3] !== kind) {
                    throw new Error(`Inconsistent bank or mineral at triangle ${k / 3}`);
                }
            }
        }
        expect(seen).toEqual(new Set([-2, -1, 1, 2]));
    });
});
