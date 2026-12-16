import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { EYE } from '../../src/themes/high-coast/high-coast-core.js';
import { bakeCloudDetail, createCumulus, cumulusBanks } from '../../src/themes/high-coast/high-coast-cumulus.js';
import { tierFor } from '../../src/themes/high-coast/high-coast-quality.js';

describe('High Coast cloud banks', () => {
    it('keeps the same principal banks and billow seeds when quality changes', () => {
        const all = cumulusBanks(tierFor('Extreme').banks);
        for (const name of ['Minimal', 'Low', 'Medium', 'High']) {
            const { banks } = tierFor(name);
            expect(cumulusBanks(banks)).toEqual(all.slice(0, banks));
        }
    });

    it.each(['Minimal', 'High'])('faces the lookout in a single back-to-front mesh on %s', (quality) => {
        const tier = tierFor(quality);
        const clouds = createCumulus({}, {}, tier, tier.banks);
        const { geometry, material } = clouds.mesh;
        const { position, uv, aCard } = geometry.attributes;
        const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
        const eye = new THREE.Vector3().copy(EYE);
        try {
            expect(clouds.meshes).toEqual([clouds.mesh]);
            expect(material.side).toBe(THREE.FrontSide);
            expect(material.depthWrite).toBe(false);
            let previous = Infinity;
            let rainBanks = 0;
            for (let i = 0; i < position.count;) {
                const bank = clouds.banks[aCard.getX(i)];
                const p = point(i);
                const q = point(i + 1);
                const distance = p.clone().lerp(q, 0.5).setY(eye.y).distanceTo(eye);
                expect(distance).toBeCloseTo(bank.distance, 2);
                expect(distance).toBeLessThan(previous);
                previous = distance;
                const hasRain = i + 4 < uv.count && uv.getY(i + 4) < 0;
                if (hasRain) {
                    // The dry triangles collapse. At full rain they reach the sea.
                    expect(point(i + 4)).toEqual(p);
                    expect(point(i + 5)).toEqual(q);
                    expect(p.y + uv.getY(i + 4) * bank.height).toBeCloseTo(0, 3);
                    rainBanks++;
                }
                i += hasRain ? 6 : 4;
            }
            expect(rainBanks > 0).toBe(tier.clouds > 1);
            const wetPoint = (i) => point(i).setY(uv.getY(i) < 0 ? 0 : position.getY(i));
            const { index } = geometry;
            for (let i = 0; i < index.count; i += 3) {
                const a = wetPoint(index.getX(i));
                const b = wetPoint(index.getX(i + 1));
                const c = wetPoint(index.getX(i + 2));
                expect(b.sub(a).cross(c.sub(a)).dot(eye.clone().sub(a))).toBeGreaterThan(0);
            }
        } finally {
            clouds.dispose();
        }
    });

    it('bakes reproducible relief with unit normals across the repeating tile', () => {
        const bytes = bakeCloudDetail();
        const second = bakeCloudDetail();
        expect(bytes.every((v, i) => v === second[i])).toBe(true);
        let error = 0;
        let low = 255;
        let high = 0;
        for (let i = 0; i < bytes.length; i += 4) {
            low = Math.min(low, bytes[i]);
            high = Math.max(high, bytes[i]);
            const x = (bytes[i + 1] - 128) / 127;
            const y = (bytes[i + 2] - 128) / 127;
            const z = bytes[i + 3] / 254;
            error = Math.max(error, Math.abs(Math.hypot(x, y, z) - 1));
        }
        expect(error).toBeLessThan(0.015);
        expect(high - low).toBeGreaterThan(128);
    });

    it('shares only the baked bytes when rebuilding the world and releases each GPU texture', () => {
        const dispose = vi.spyOn(THREE.DataTexture.prototype, 'dispose');
        try {
            for (const name of ['High', 'Minimal']) {
                const tier = tierFor(name);
                createCumulus({}, {}, tier, tier.banks).dispose();
            }
            expect(dispose).toHaveBeenCalledTimes(2);
            const [a, b] = dispose.mock.contexts;
            expect(a).not.toBe(b);
            expect(a.image.data).toBe(b.image.data);
            expect(a.wrapS).toBe(THREE.RepeatWrapping);
            expect(a.wrapT).toBe(THREE.RepeatWrapping);
            expect(a.generateMipmaps).toBe(true);
        } finally {
            dispose.mockRestore();
        }
    });
});
