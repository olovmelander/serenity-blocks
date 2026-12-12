import {
    afterEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { SummerFlowerPainting } from '../../src/themes/summer/summer-flower-painting.js';
import { SummerFxDirector } from '../../src/themes/summer/summer-fx-director.js';
import { SummerReactions } from '../../src/themes/summer/summer-reactions.js';
import { SummerStage } from '../../src/themes/summer/summer-stage.js';
import { SUMMER_TIERS } from '../../src/themes/summer/summer-quality.js';
import { holdFlashing } from '../../src/utils/photosensitivity.js';
import { seededRandom } from '../../src/utils/helpers.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const brushes = [];
afterEach(() => {
    holdFlashing(false);
    for (const brush of brushes) brush.dispose();
    brushes.length = 0;
});

function mount(quality = 'High', aspect = 16 / 9) {
    const tier = SUMMER_TIERS[quality];
    const camera = new THREE.PerspectiveCamera(50, aspect, 0.25, 500);
    camera.position.set(0, 2.9, 14.5);
    camera.lookAt(0, 4, -45.5);
    const stage = new SummerStage(camera);
    stage.setHud({
        x0: 0.624, x1: 0.772, y0: 0.19, y1: 0.49,
    });
    const director = new SummerFxDirector({ stage, tier });
    const reactions = new SummerReactions({ quality, rng: seededRandom(624) });
    const brush = new SummerFlowerPainting(tier);
    brushes.push(brush);
    const draw = (frame, motion = 1) => brush.update(frame, { motion }, director);
    return {
        brush, stage, director, reactions, draw,
    };
}

describe('Summer light strokes', () => {
    it('draws a distinct, increasing number of strokes for one through four rows, clear of the cards', () => {
        let last = 0;
        for (let rows = 1; rows <= 4; rows += 1) {
            const {
                brush, reactions, stage, draw,
            } = mount();
            reactions.onLineClear(rows, { clearedRows: [20] });
            draw(reactions.update(0.5));
            expect(brush.count).toBeGreaterThan(last);
            last = brush.count;
            const stroke = brush.mesh.geometry.getAttribute('stroke');
            const extent = stage.covered();
            const aspect = stage.tanH / stage.tanV;
            const left = extent.x0 * aspect + 1e-6;
            const right = extent.x1 * aspect - 1e-6;
            let east = 0;
            let west = 0;
            for (let i = 0; i < brush.count; i += 1) {
                if (Math.max(stroke.getX(i), stroke.getZ(i)) <= left) west += 1;
                if (Math.min(stroke.getX(i), stroke.getZ(i)) >= right) east += 1;
            }
            expect(east).toBe(west);
            expect(east + west).toBe(brush.count);
        }
    });

    it('follows a moving board and score panel and honours reduced motion and flashing', () => {
        const {
            brush, stage, reactions, draw,
        } = mount();
        reactions.onLineClear(3);
        const frame = reactions.update(0.55);
        draw(frame);
        const [full] = brush.data;
        const { light } = brush;
        const stroke = brush.mesh.geometry.getAttribute('stroke');
        const end = stroke.getZ(0);
        holdFlashing(true);
        draw(frame, 0.1);
        expect(brush.light).toBeLessThan(light);
        expect(Math.abs(stroke.getZ(0) - full)).toBeLessThan(Math.abs(end - full));
        expect(brush.hud.value.z).toBeCloseTo(0.772);
        stage.setHud(null);
        stage.setBoard({
            x0: 0.12, y0: 0.3, x1: 0.72, y1: 0.9,
        });
        draw(frame);
        expect(brush.hud.value.z).toBeLessThan(0);
        expect(brush.board.value.toArray()).toEqual([0.12, 0.3, 0.72, 0.9]);
    });

    for (const quality of ['Minimal', 'High']) {
        it(`keeps combined clears inside a single fixed ${quality} buffer in portrait`, () => {
            const { brush, reactions, draw } = mount(quality, 9 / 16);
            const storage = brush.data;
            reactions.onLineClear(4);
            reactions.onBackToBack();
            reactions.onPerfectClear();
            reactions.onLevelUp();
            let peak = 0;
            for (let i = 0; i < 80; i += 1) {
                draw(reactions.update(0.05));
                peak = Math.max(peak, brush.count);
                expect(brush.data).toBe(storage);
                expect(brush.count).toBeLessThan(brush.capacity);
                expect(brush.data.every(Number.isFinite)).toBe(true);
                if (brush.count) {
                    const [buffer] = brush.buffers;
                    expect(buffer.updateRanges[0].count).toBe(brush.count * buffer.stride);
                }
            }
            expect(peak).toBeGreaterThan(100);
            expect(brush.mesh.visible).toBe(false);
        });
    }

    it('warms a single degenerate instance and stops drawing and uploading while idle', () => {
        const {
            brush, director, reactions, draw,
        } = mount();
        const idle = reactions.getFrame();
        for (let i = 0; i < 8; i += 1) draw(idle);
        expect(brush.mesh.visible).toBe(false);
        const [buffer] = brush.buffers;
        const { version } = buffer;
        draw(idle);
        expect(buffer.version).toBe(version);
        reactions.onTwist();
        draw(reactions.update(0.4));
        expect(brush.mesh.visible).toBe(true);
        brush.reset();
        expect(brush.mesh.visible).toBe(false);
        brush.update(idle, { motion: 1 }, director, true);
        expect(brush.mesh.geometry.instanceCount).toBe(1);
        expect(brush.data.subarray(0, buffer.stride).every((x) => x === 0)).toBe(true);
    });

    for (const Builder of [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder]) {
        it(`builds the instanced brush with ${Builder.name}`, () => {
            const { brush } = mount();
            const built = build(Builder, brush.mesh);
            expect(built.thrown).toBeUndefined();
            expect(built.heard).toEqual([]);
            expect(built.fragment).not.toMatch(/\bNaN\b|\bundefined\b/);
            if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(built.fragment)).toEqual([]);
        });
    }
});
