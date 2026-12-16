import {
    afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { NeonDuskWorld } from '../../src/themes/neon-dusk/neon-dusk-world.js';
import { GRID_SPACING } from '../../src/themes/neon-dusk/neon-dusk-tsl.js';
import { windowRandom } from '../../src/themes/neon-dusk/neon-dusk-clock.js';

describe('Neon Dusk lock echoes', () => {
    let world;
    beforeEach(() => {
        world = new NeonDuskWorld({ scene: new THREE.Scene(), random: windowRandom(70) }).build();
        world.tune.happenings = false;
        world.seek(0);
    });
    afterEach(() => world.dispose());

    it.each([
        ['rapid clears beside the ledger', 16 / 9, 0.4, 0.78, 3],
        ['rapid clears in portrait', 390 / 844, 0.0996, 0.9004, 3],
        ['locks during the pan from the menu', 16 / 9, 0.4, 0.78, 3, true],
        ['a single free side', 4 / 3, 0.35, 0.88, 39],
        ['spaced drops on wide glass', 2.5, 0.4, 0.7, 110],
        ['no board, with the centre reserved', 16 / 9, 0, 0, 9],
    ])('keeps every corner in bounds during %s', (_, aspect, left, right, every, panning = false) => {
        const board = left ? {
            x0: left, x1: 1 - left, y0: 0.076, y1: 0.89, rightLimit: right,
        } : null;
        if (panning) world.setLayout(aspect, null, { immediate: true });
        world.setLayout(aspect, board, { immediate: !panning });
        world.setLevel(35, { silent: true });
        const camera = new THREE.PerspectiveCamera();
        const point = new THREE.Vector3();
        const { iCell, iFlow } = world.fx.tiles;
        expect(iCell.count).toBe(8);
        const previous = [0, 0];
        let clearance = 1;
        let biggestStep = 0;
        let peak = 0;
        let locks = 0;
        const rapid = every < 30;
        // Project both the foot and the lid of each cell from the actual instance data.
        // 30 seconds at 20 locks/s includes 600 clears, 120 cascades and 86 perfect clears.
        for (let frame = 0; frame < 1800; frame += 1) {
            const time = frame / 60;
            const sim = {
                time, delta: 1 / 60, pointerX: Math.sin(time * 1.1), pointerY: Math.sin(time),
            };
            world.updateCamera(camera, sim);
            world.update(sim);
            if (frame % every === 0) {
                const k = locks;
                locks += 1;
                world.onHardDrop();
                world.onPieceLock({ type: 'TOISZJL'[k % 7], rotation: k % 4, x: k % 10 });
                if (rapid) {
                    world.onLineClear(1 + (k % 4));
                    if (k % 5 === 0) world.onCombo(4);
                    if (k % 7 === 0) world.onPerfectClear();
                }
            }
            peak = Math.max(peak, world.u.echoCount.value);
            for (let i = 0; i < iCell.count; i += 1) {
                const opacity = iFlow.getW(i);
                if (i % 4 === 0) {
                    biggestStep = Math.max(biggestStep, Math.abs(opacity - previous[i / 4]));
                    previous[i / 4] = opacity;
                }
                if (opacity < 0.001) continue;
                const half = (iCell.getW(i) * GRID_SPACING) / 2;
                for (const x of [-half, half]) {
                    for (const z of [-half, half]) {
                        for (const y of [0, iFlow.getZ(i)]) {
                            point.set(
                                iCell.getX(i) + iFlow.getX(i) + x,
                                y + 0.045,
                                iCell.getY(i) + iFlow.getY(i) + z,
                            ).project(camera);
                            const u = point.x * 0.5 + 0.5;
                            const gap = i < 4 ? (left || 0.29) - u : u - (right || 0.71);
                            clearance = Math.min(clearance, gap, u, 1 - u, 1 - Math.abs(point.y));
                        }
                    }
                }
            }
        }
        expect(peak).toBe(right === 0.88 ? 1 : 2);
        expect(clearance).toBeGreaterThan(0);
        expect(biggestStep).toBeLessThan(0.15);
        const { launches, merges } = world.echoes;
        expect(launches + merges).toBe(locks);
        if (rapid) expect(merges).toBeGreaterThan(launches * 2);
        if (every > 90) expect(merges).toBe(0);
        for (let i = 0; i < 420; i += 1) world.update({ time: 30 + i / 60, delta: 1 / 60 });
        expect(world.u.echoCount.value).toBe(0);
        expect(world.echoes.launches).toBe(launches);
    });

    it('merges same-frame hits into one arrival and refreshes the light without rewinding the rise', () => {
        const { iCell, iFlow } = world.fx.tiles;
        world.onPieceLock({ type: 'I' });
        const first = iCell.array.slice();
        for (let i = 0; i < 100; i += 1) world.onPieceLock({ type: 'T' });
        expect(world.getState()).toMatchObject({ launches: 1, merges: 100 });
        expect(iCell.array).toEqual(first);
        world.update({ time: 0.24, delta: 0.24 });
        expect(iFlow.getZ(0)).toBeGreaterThan(0);
        expect(iFlow.getW(0)).toBe(1);
        expect(world.u.echoes.array[1].y).toBeGreaterThan(0.9);
        world.onPieceLock({ type: 'O' });
        world.update({ time: 0.32, delta: 0.08 });
        expect(iFlow.getW(0)).toBe(1);
        expect(iCell.array).toEqual(first);
    });

    it('uses the rail alone when there is no space and respects the lock ripple switch', () => {
        world.setLayout(0.45, {
            x0: 0.035, x1: 0.965, y0: 0.08, y1: 0.9,
        }, { immediate: true });
        world.onPieceLock({ type: 'I' }, { visible: false });
        expect(world.ripples.some((r) => r.energy > 0)).toBe(false);
        world.onHardDrop();
        world.onPieceLock({ type: 'I' });
        expect(world.ripples.some((r) => r.energy > 0)).toBe(true);
        expect(world.echoes.launches).toBe(0);
    });

    it('lets the perfect clear finish over lesser fans and releases the floor across runs', () => {
        world.onPieceLock({ type: 'S' });
        world.onLineClear(4);
        world.onB2B(true);
        world.onPerfectClear();
        world.onLineClear(3);
        world.update({ time: 0.4, delta: 0.4 });
        expect(world.u.beamCount.value).toBe(7);
        expect(new Set(world.beams.map((b) => b.to)).size).toBe(7);
        expect(world.beams.every((b) => b.hue === 2)).toBe(true);
        world.onGameOver();
        world.update({ time: 0.7, delta: 0.3 });
        expect(world.fx.tiles.iFlow.getW(0)).toBeGreaterThan(0);
        expect(world.fx.tiles.iFlow.getW(0)).toBeLessThan(1);
        world.update({ time: 1.1, delta: 0.4 });
        expect(world.u.echoCount.value).toBe(0);
        world.onSessionStart();
        expect(world.b2bStreak).toBe(0);
        expect(world.chainLen).toBe(0);
        world.onPieceLock({ type: 'J' });
        world.seek(0);
        expect(world.fx.tiles.iFlow.array.every((n) => n === 0)).toBe(true);
        expect(world.getState()).toMatchObject({ echoes: 0, launches: 0, merges: 0 });
    });
});
