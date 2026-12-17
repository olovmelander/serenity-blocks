import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { createStarfall } from '../../src/rendering/odyssey/chapter-environments/odyssey-starfall.js';
import {
    createCosmicExpanseEnvironment, updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { deriveOdysseyChapterPositions } from '../../src/core/odyssey/data/odyssey-layout.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

describe('Space starfall', () => {
    it.each([16 / 9, 9 / 16])('crosses the upper sky between quiet spells at aspect %s', (aspect) => {
        const camera = new THREE.PerspectiveCamera(62, aspect, 0.1, 9000);
        camera.setViewOffset(aspect, 1, aspect * 0.16, 0.055, aspect, 1);
        camera.position.set(1, 700, 80);
        camera.rotation.set(0.3, 0.7, -0.1);
        camera.updateMatrixWorld();
        const { mesh, update } = createStarfall();
        const passes = [];
        // The mesh origin is the white-hot nose. Sample four crossings
        // with the off-centre lens used when the level panel is open.
        let pass;
        for (let frame = 0; frame < 68 * 60; frame += 1) {
            const time = frame / 60;
            update(camera, time, 1);
            if (!mesh.visible) {
                pass = null;
                continue;
            }
            const nose = mesh.position.clone().project(camera);
            if (!pass) {
                pass = { time, first: nose };
                passes.push(pass);
            }
            pass.last = nose;
            pass.duration = time - pass.time;
        }
        expect(passes).toHaveLength(4);
        expect(passes.some(({ first }) => first.x < -1)).toBe(true);
        expect(passes.some(({ first }) => first.x > 1)).toBe(true);
        passes.forEach(({
            first, last, time, duration,
        }, i) => {
            expect(Math.abs(first.x)).toBeGreaterThan(1);
            expect(Math.abs(last.x)).toBeGreaterThan(1);
            expect(first.x * last.x).toBeLessThan(0);
            expect(first.y).toBeGreaterThan(last.y);
            expect((first.y + last.y) / 2).toBeGreaterThan(0.25);
            expect(duration).toBeLessThan(2.5);
            if (i) expect(time - passes[i - 1].time).toBeGreaterThan(11);
        });
    });

    it('leaves the ascent and the dive clear, and respects reduced motion at rest', () => {
        const cp = deriveOdysseyChapterPositions();
        const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 9000);
        const group = createCosmicExpanseEnvironment({ particleCount: 200 });
        const { mesh } = group.userData.starfall;
        const shown = (p) => {
            updateCosmicExpanseEnvironment(group, 1 / 60, 5, camera, p);
            return mesh.visible;
        };
        const mid = (cp[5] + cp[6]) / 2;
        expect(shown(cp[5] - 0.002)).toBe(false);
        expect(shown(mid)).toBe(true);
        expect(shown(cp[6] - 0.003)).toBe(false);
        group.userData.chapterOpacity = 0;
        expect(shown(mid)).toBe(false);
        group.userData.chapterOpacity = 1;
        vi.stubGlobal('window', { settings: { reducedMotion: true } });
        try {
            expect(shown(mid)).toBe(false);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('builds a single depth-tested additive quad on both backends', () => {
        const { mesh } = createStarfall();
        expect(mesh.geometry.index.count).toBe(6);
        expect(mesh.material.blending).toBe(THREE.AdditiveBlending);
        expect(mesh.material.depthTest).toBe(true);
        expect(mesh.material.depthWrite).toBe(false);
        for (const Builder of [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder]) {
            const out = build(Builder, mesh);
            expect(out.thrown).toBeUndefined();
            expect(out.heard).toEqual([]);
            expect(out.fragment).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
            if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(out.fragment)).toEqual([]);
        }
    });
});
