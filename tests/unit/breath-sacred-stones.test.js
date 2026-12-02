import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { NEAR, RINGS, stoneMap } from '../../src/ui/effects/breathing/worlds/sacred-stones.js';
import { pathLightAt } from '../../src/ui/effects/breathing/worlds/sacred.js';

/** The painted camera's floor-to-screen map as the shader once did it per pixel (sacred.js, stage `layer`). */
function stoneUnitsAt(p, x, depth, {
    focal, scale, horizon, eye, zoom, panX, panY,
}) {
    const size = focal / depth;
    const k = Math.min(size, 2.2);
    const qx = p.x / (1 + (zoom - 1) * k) + panX * k;
    const qy = p.y / (1 + (zoom - 1) * k) + panY * k;
    const reach = size * scale;
    return { across: (qx - x * size) / reach, height: (qy - (horizon - eye * size)) / reach };
}

/** The square's light as first written: four melts nested, one per change of state. */
function pathLightNested(s, head) {
    const fract = (v) => v - Math.floor(v);
    const smooth = (lo, hi, v) => THREE.MathUtils.smoothstep(v, lo, hi);
    const mix = (a, b, t) => a + (b - a) * t;
    const [LIT, PROMISED, RESTING, CORNER] = [1, 0.15, 0, 0.07];
    const behind = fract(head - s) * 4;
    const along = fract(head * 4);
    const letGo = 1 - smooth(0, 0.8, along);
    const finished = mix(RESTING, LIT, letGo * letGo);
    const coming = mix(RESTING, PROMISED, along);
    const melt = (edge) => smooth(along + edge - CORNER, along + edge + CORNER, behind);
    const level = mix(mix(mix(mix(LIT, finished, melt(0)), RESTING, melt(1)), coming, melt(2)), PROMISED, melt(3));
    const lit = smooth(0, 0.05, behind);
    return mix(PROMISED, level, lit) + Math.exp(-5 * behind) * lit * 0.45;
}

describe('Sacred Geometry standing stones', () => {
    it('maps the screen to a stone\'s own units exactly as the painted camera does', () => {
        const view = {
            focal: 0.9, scale: 0.743, horizon: -0.25, eye: 0.23, zoom: 1.03, panX: 0.012, panY: -0.007,
        };
        const map = { a: 0, bx: 0, by: 0 };
        [[0.4, 1.3], [-1.8, 2.4], [2.6, 4.9], [0, 0.7]].forEach(([x, depth]) => {
            stoneMap(x, depth, view, map);
            [[-1.7, 0.4], [0.2, -0.3], [1.1, 0.9]].forEach(([px, py]) => {
                const want = stoneUnitsAt({ x: px, y: py }, x, depth, view);
                expect(px * map.a + map.bx).toBeCloseTo(want.across, 9);
                expect(py * map.a + map.by).toBeCloseTo(want.height, 9);
            });
        });
    });

    it('lists the rings near to far, the near ring standing on the great circle', () => {
        expect(RINGS[0].radius).toBe(2.95);
        expect(RINGS[1].radius).toBeGreaterThan(RINGS[0].radius);
        expect(RINGS[1].light).toBeLessThan(RINGS[0].light);
        expect(NEAR).toBeGreaterThan(0);
    });
});

describe('Sacred Geometry square light', () => {
    it('melts one state into the next exactly as the four nested melts did', () => {
        for (let h = 0; h < 1; h += 0.0137) {
            for (let s = 0; s < 1; s += 0.0091) {
                expect(pathLightAt(s, h)).toBeCloseTo(pathLightNested(s, h), 9);
            }
        }
    });

    it('changes nothing at the instant the light turns a corner', () => {
        for (let corner = 0; corner < 4; corner++) {
            const at = corner / 4;
            for (let s = 0.013; s < 1; s += 0.05) {
                // Away from the light itself (where the fill begins), the square is the same either side.
                if (Math.abs(((s - at + 1.5) % 1) - 0.5) < 0.02) continue;
                expect(Math.abs(pathLightAt(s, at - 1e-6) - pathLightAt(s, at + 1e-6))).toBeLessThan(1e-3);
            }
        }
    });
});
