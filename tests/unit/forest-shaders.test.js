import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { ForestFilaments } from '../../src/themes/forest/forest-filaments.js';
import { ForestFireflies } from '../../src/themes/forest/forest-fireflies.js';
import { ForestLight } from '../../src/themes/forest/forest-light.js';
import { forestTier } from '../../src/themes/forest/forest-quality.js';
import { ForestReactions } from '../../src/themes/forest/forest-reactions.js';
import { FOREST_DEFAULT_BOARD } from '../../src/themes/forest/forest-stage.js';
import { seededRandom } from '../../src/utils/helpers.js';

// Owl skinning and flurry billboards have their own WGSL / GLSL gates in the
// corresponding suites. Exercise the additional materials on both builders.
describe('Forest light trails', () => {
    it.each([THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder])('builds the strips and animal mist with %s', (Builder) => {
        const tier = forestTier('Minimal');
        const light = new ForestLight({ tier, rng: seededRandom(12) });
        const insects = new ForestFireflies({ tier, light, rng: seededRandom(13) });
        const batch = new ForestFilaments(tier);
        try {
            insects.buildShade();
            for (const mesh of [batch.mesh, insects.shade]) {
                const out = build(Builder, mesh);
                expect(out.thrown).toBeUndefined();
                expect(out.heard).toEqual([]);
                for (const shader of [out.vertex, out.fragment]) {
                    expect(shader.length).toBeGreaterThan(300);
                    expect(shader).not.toMatch(/\bNaN\b|\bInfinity\b|\[object Object\]/);
                    if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(shader)).toEqual([]);
                }
            }
        } finally {
            batch.dispose();
            insects.dispose();
            light.dispose();
        }
    });

    it.each(['Minimal', 'High'])('bounds a busy cascade and keeps the %s well clear', (quality) => {
        const batch = new ForestFilaments(forestTier(quality));
        const reactions = new ForestReactions({ quality, rng: seededRandom(17) });
        const stage = { board: FOREST_DEFAULT_BOARD, camera: { aspect: 16 / 9 } };
        try {
            reactions.onPerfectClear();
            batch.update(reactions.getFrame(), stage, 0);
            for (let i = 0; i < 10; i++) {
                reactions.onLineClear(3);
                reactions.onTwist();
                reactions.onCombo(8);
            }
            reactions.update(0.35);
            const frame = reactions.getFrame();
            for (const aspect of [16 / 9, 390 / 844]) {
                stage.camera.aspect = aspect;
                batch.update(frame, stage, 0.35);
                expect(batch.mesh.visible).toBe(true);
                const { index, drawRange } = batch.mesh.geometry;
                expect(drawRange.count).toBeGreaterThan(0);
                expect(drawRange.count).toBeLessThanOrEqual(index.count);
                expect(batch.tint.array.every(Number.isFinite)).toBe(true);
                expect(batch.position.array.every(Number.isFinite)).toBe(true);
                const count = batch.count * (batch.steps + 1) * 2;
                for (let k = 0; k < count; k++) {
                    const x = batch.position.getX(k) * 0.5 + 0.5;
                    if (x > stage.board.x0 && x < stage.board.x1) throw new Error('Trail inside well');
                }
            }
            batch.update({ ...frame, motion: 0 }, stage, 0.1);
            expect(batch.mesh.visible).toBe(false);
            batch.reset();
            batch.update({}, stage, 0);
            expect(batch.count).toBe(0);
        } finally {
            reactions.dispose();
            batch.dispose();
        }
    });
});
