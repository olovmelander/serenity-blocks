import { describe, expect, it } from 'vitest';
import { SphereGeometry } from 'three/webgpu';
import { orbitEarthLandHeight } from '../../src/rendering/odyssey/composition/odyssey-orbit-earth.js';
import { createNeonCitySpireTSL } from '../../src/rendering/odyssey/chapter-environments/urban-dreams.tsl.js';
import { STREET_Y } from '../../src/rendering/odyssey/chapter-environments/shared/odyssey-neon-city-plan.js';
import { NEON_SPIRE_XZ } from '../../src/rendering/odyssey/chapter-environments/shared/odyssey-neon-light.tsl.js';
import {
    concourseGeometry, trainCarGeometry,
} from '../../src/rendering/odyssey/chapter-environments/shared/odyssey-transit-geometry.js';
import {
    MERIDIANS, PARALLELS, RELIEF,
} from '../../src/rendering/odyssey/chapter-environments/shared/odyssey-projected-earth.js';

// Bad indices in a quantised bake produce NaNs here. A collapsed triangle
// produces a zero normal and an invalid projection for the glass.
function checkShell(geometry) {
    const { position, normal } = geometry.attributes;
    expect(position.count % 3).toBe(0);
    expect(normal.count).toBe(position.count);
    expect(position.array.every(Number.isFinite)).toBe(true);
    let maxError = 0;
    for (let i = 0; i < normal.count; i += 1) {
        const size = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        maxError = Math.max(maxError, Math.abs(1 - size));
    }
    expect(maxError).toBeLessThan(1e-5);
    geometry.computeBoundingBox();
    return geometry.boundingBox;
}

describe('Urban Dreams geometry', () => {
    it('projects the planet seen from orbit and closes the longitude seam', () => {
        const { normal } = new SphereGeometry(1, MERIDIANS, PARALLELS).attributes;
        expect(RELIEF.length).toBe(normal.count);
        for (let row = 0; row <= PARALLELS; row += 1) {
            const start = row * (MERIDIANS + 1);
            expect(RELIEF[start]).toBe(RELIEF[start + MERIDIANS]);
        }
        const heights = RELIEF.every((sample, i) => {
            const h = orbitEarthLandHeight({ x: normal.getX(i), y: normal.getY(i), z: normal.getZ(i) });
            return Math.abs(Math.max(-0.5, Math.min(0.5, h)) - sample / 254) <= 0.5 / 254;
        });
        expect(heights).toBe(true);
    });

    it('keeps the ignition continuous from the street to the shock ring on a single tower', () => {
        const { group, shockRing } = createNeonCitySpireTSL();
        const towers = group.children.filter((mesh) => mesh.geometry?.hasAttribute('aSpireHeight'));
        expect(towers).toHaveLength(1);
        expect(group.position.toArray()).toEqual([NEON_SPIRE_XZ[0], STREET_Y, NEON_SPIRE_XZ[1]]);
        const { geometry } = towers[0];
        const box = checkShell(geometry);
        expect(box.min.y).toBe(0);
        expect(box.max.y).toBe(shockRing.position.y);
        const { position, aSpireHeight, aSpireFinish } = geometry.attributes;
        expect(aSpireHeight.count).toBe(position.count);
        expect(aSpireHeight.array.every((h, i) => Math.abs(h - position.getY(i) / box.max.y) < 1e-6)).toBe(true);
        expect(new Set(aSpireFinish.array)).toEqual(new Set([0, 1, 2, 3, 4]));
        expect(aSpireFinish.array.every((id, i, a) => a[i - (i % 3)] === id)).toBe(true);
    });

    it.each([
        ['train car', trainCarGeometry, [0.5, 0.5, 0.5]],
        ['skybridge', () => concourseGeometry(38, 6, 8), [19, 3, 4]],
    ])('fits the existing %s footprint and projects its windows within the shell', (_, make, halfSize) => {
        const geometry = make();
        const box = checkShell(geometry);
        expect(box.min.toArray()).toEqual(halfSize.map((n) => -n));
        expect(box.max.toArray()).toEqual(halfSize);
        const { uv, position } = geometry.attributes;
        expect(uv.count).toBe(position.count);
        expect(uv.array.every((v) => v >= 0 && v <= 1)).toBe(true);
    });
});
