import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createEventThreads } from '../../src/themes/astral-weave/astral-weave-event-threads.js';
import { build } from './helpers/tsl-node-build.js';

function embroidery(quality = 'High') {
    return createEventThreads({
        uTime: uniform(0), uPxScale: uniform(1), uViewport: uniform(new THREE.Vector2(1280, 720)), uFade: uniform(1),
    }, quality);
}

describe('astral weave event embroidery', () => {
    it('builds the same pool on both renderers', () => {
        const threads = embroidery();
        threads.perfect(0);
        threads.update(0.8, false);
        for (const builder of [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder]) {
            const result = build(builder, threads.mesh);
            expect(result.thrown).toBeUndefined();
            expect(result.heard).toEqual([]);
            expect(result.vertex).not.toMatch(/\b(?:NaN|Infinity)\b/);
        }
        threads.dispose();
    });

    it('keeps a rare crown visible through rapid locks on the smallest tier, then retires every stitch', () => {
        const threads = embroidery('Minimal');
        const { geometry } = threads.mesh;
        threads.perfect(10);
        threads.update(10, false);
        const oldCount = geometry.instanceCount;
        const attrs = geometry.getAttribute('aStitchPose').data.array;
        const crown = Array.from(attrs.slice(0, oldCount * 16));
        for (let i = 0; i < 70; i++) threads.lock(10.1, 0.3, 0, true);
        threads.update(10.3, true);
        expect(geometry.instanceCount).toBeGreaterThan(oldCount);
        expect(Array.from(attrs.slice(0, oldCount * 16))).toEqual(crown);
        expect(geometry.instanceCount).toBeLessThanOrEqual(attrs.length / 16);
        threads.update(16, false);
        expect(geometry.instanceCount).toBe(0);
        threads.combo(16, 4);
        threads.update(16.4, false);
        expect(geometry.instanceCount).toBeGreaterThan(0);
        threads.reset();
        expect(geometry.instanceCount).toBe(0);
        threads.dispose();
    });

    it('fades out the old fans as a delayed perfect clear opens', () => {
        const threads = embroidery();
        const { geometry } = threads.mesh;
        threads.perfect(0);
        threads.update(0, false);
        const compass = geometry.instanceCount;
        threads.reset();
        threads.clear(0, { lines: 4, cascade: 1 }, 0);
        threads.perfect(0.36);
        threads.update(0.4, false);
        expect(geometry.instanceCount).toBeGreaterThan(compass);
        threads.update(1.48, false);
        expect(geometry.instanceCount).toBe(compass);
        threads.dispose();
    });

    it('seats tall-screen ornaments in the uncovered strips above and below the board', () => {
        const threads = embroidery('Low');
        const aspect = 390 / 844;
        const loom = { cx: 0, cy: 0, radius: 0.45 };
        const card = {
            x0: 0.035, x1: 0.965, y0: 0.16, y1: 0.84,
        };
        threads.setLayout({ cards: [card], cardCount: 1, hud: null }, aspect, loom);
        threads.perfect(0);
        threads.update(1, false);
        const { geometry } = threads.mesh;
        const pose = geometry.getAttribute('aStitchPose');
        const upper = (0.5 - card.y0) / loom.radius;
        const lower = (0.5 - card.y1) / loom.radius;
        const centers = Array.from({ length: geometry.instanceCount }, (_, i) => pose.getY(i));
        expect(centers.filter((y) => y > upper).length).toBeGreaterThan(0);
        expect(centers.filter((y) => y < lower).length).toBeGreaterThan(0);
        expect(centers.every((y) => y > upper || y < lower)).toBe(true);
        threads.dispose();
    });

    it('sends a one-sided throw to the other flank when the preferred seat is entirely covered', () => {
        const threads = embroidery('Low');
        const card = {
            x0: 0.005, x1: 0.61, y0: 0, y1: 1,
        };
        threads.setLayout({ cards: [card], cardCount: 1, hud: null }, 1.2, { cx: 0, cy: 0, radius: 0.45 });
        threads.lock(0, 0.1, 0, false);
        threads.update(0.4, false);
        expect(threads.mesh.geometry.instanceCount).toBe(1);
        expect(threads.mesh.geometry.getAttribute('aStitchPose').getX(0)).toBeGreaterThan(0);
        threads.dispose();
    });

    it.each(['Minimal', 'High'])('distinguishes all 23 event silhouettes without colour on %s', (quality) => {
        const threads = embroidery(quality);
        const { geometry } = threads.mesh;
        const pose = geometry.getAttribute('aStitchPose');
        const silhouettes = new Set();
        const cues = [
            () => threads.lock(0, 0.3, 0, false),
            () => threads.lock(0, 0.3, 0, true),
            ...[1, 2, 3, 4].map((lines) => () => threads.clear(0, { lines, cascade: 1 }, 0)),
            () => threads.spin(0),
            () => threads.clear(0, { lines: 2, twist: true, cascade: 1 }, 0),
            () => threads.b2b(0),
            () => threads.combo(0, 4),
            () => threads.breakChain(0),
            () => threads.clear(0, { lines: 1, cascade: 3 }, 0),
            () => threads.perfect(0),
            () => threads.levelUp(0),
            ...['incoming', 'counter', 'outgoing'].map((kind) => () => threads.garbage(0, kind, 3)),
            () => threads.end(0),
            ...['goal', 'victory', 'round', 'topout', 'respawn'].map((kind) => () => threads.milestone(0, kind)),
        ];
        for (const play of cues) {
            play();
            threads.update(0.25, false);
            expect(geometry.instanceCount).toBeGreaterThan(0);
            expect(geometry.instanceCount).toBeLessThanOrEqual(pose.count);
            const silhouette = Array.from({ length: geometry.instanceCount }, (_, i) => {
                const offset = i * pose.data.stride;
                // Position, curve and axes retain each silhouette even without its colour or light.
                return [0, 1, 3, 4, 5, 6, 7].map((k) => pose.data.array[offset + k]);
            });
            silhouettes.add(JSON.stringify(silhouette));
            threads.update(5, false);
            expect(geometry.instanceCount).toBe(0);
            threads.reset();
        }
        expect(silhouettes.size).toBe(23);
        threads.dispose();
    });
});
