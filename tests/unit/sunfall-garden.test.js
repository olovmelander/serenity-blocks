import {
    afterAll, beforeAll, describe, expect, it, vi,
} from 'vitest';
import kit from '../../src/themes/sunfall/assets/garden.json';
import { SunfallWorld } from '../../src/themes/sunfall/sunfall-world.js';
import { SunfallDirector } from '../../src/themes/sunfall/sunfall-director.js';
import { projectWorldToNdc, syncSunfallBoard } from '../../src/themes/sunfall/sunfall-composition.js';
import { loadSunfallAssetsFromDisk } from './helpers/sunfall-assets-disk.js';

describe('the Sunfall garden', () => {
    let world;
    beforeAll(async () => {
        world = new SunfallWorld({ assets: await loadSunfallAssetsFromDisk(), quality: 'High' });
    }, 60_000);
    afterAll(() => world?.dispose());

    it('keeps the Blender meshes indexed and draws each population in one batch', () => {
        for (const {
            p, n, uv, i,
        } of Object.values(kit)) {
            expect(p.length % 3).toBe(0);
            expect(n).toHaveLength(p.length);
            expect(uv).toHaveLength((p.length / 3) * 2);
            expect(i.length % 3).toBe(0);
            expect(i.every((v) => Number.isInteger(v) && v >= 0 && v < p.length / 3)).toBe(true);
        }
        for (const id of ['fern', 'blade', 'orchid', 'curtain', 'swallowtails', 'wildflowers', 'pollen']) {
            const found = world.scene.getObjectsByProperty('name', `sunfall-${id}`);
            expect(found, id).toHaveLength(1);
            const [mesh] = found;
            expect(mesh.isInstancedMesh).toBe(true);
            expect(mesh.count).toBeGreaterThan(1);
            expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
        }
    });

    const wings = () => world.life.flight.mesh.geometry.attributes.aWing;
    // The first four feed between events. The rest lift off in response to play.
    const lifted = () => Array.from({ length: wings().count - 4 }, (_, i) => i + 4)
        .filter((i) => wings().getZ(i) > 0).map((i) => wings().getY(i));

    it.each([
        [1, 1, 0, null], [2, 1, 4, 0.66], [3, 1, 13, 0.32], [1, 3, 9, 0.93],
    ])('assigns the flight and flower fronts for %i lines at depth %i', (lines, cascade, count, colour) => {
        const d = new SunfallDirector();
        d.onLineClear({ lines, cascade });
        world.applySnapshot(d.step(0.1));
        const first = lifted();
        expect(first).toHaveLength(count);
        for (const hue of first) expect(hue).toBeCloseTo(colour, 5);
        expect(world.u.blossomWave.value.toArray()).toEqual([0.1, lines, cascade, 1]);
        const { version } = wings();
        world.applySnapshot(d.step(0.1));
        expect(wings().version).toBe(version);
    });

    it('scales the perfect-clear flight down for reduced motion and reuses the slots', () => {
        const d = new SunfallDirector();
        d.onPerfectClear();
        world.applySnapshot(d.step(0.1));
        const full = lifted().length;
        expect(full).toBeGreaterThan(40);
        const pool = wings().array;
        d.startRun();
        d.setReducedMotion(true);
        d.onPerfectClear();
        world.applySnapshot(d.step(0.1));
        expect(lifted().length).toBeLessThan(full / 2);
        expect(lifted().length).toBeGreaterThan(0);
        for (let i = 0; i < 16; i += 1) {
            d.onPerfectClear();
            world.applySnapshot(d.step(0.2));
        }
        expect(wings().array).toBe(pool);
        expect(lifted()).toHaveLength(wings().count - 4);
    });

    it('bounds the shoot history during play and clears the previous run before its next frame', () => {
        const d = new SunfallDirector({ maxNewGrowth: 8 });
        for (let i = 0; i < 80; i += 1) {
            d.onPieceLock({ row: i % 20 });
            world.applySnapshot(d.step(0.1));
        }
        expect(world.grownShoots.size).toBe(8);
        d.onLineClear({ lines: 4 });
        d.onPerfectClear();
        d.onLevelUp(2);
        d.onGameOver();
        world.applySnapshot(d.step(0.2));
        d.startRun();
        const snap = d.getSnapshot();
        expect(snap).toMatchObject({
            level: 1,
            morningPulse: 1,
            ripenPulse: 0,
            showerPulse: 0,
            cataractPulse: 0,
            rainbowStrength: 0,
            zenithPulse: 0,
            overCloudClose: 0,
            newGrowthShoots: [],
        });
        expect(snap.station.index).toBe(new SunfallDirector().getSnapshot().station.index);
        world.applySnapshot(snap);
        expect(lifted()).toHaveLength(0);
        expect(world.grownShoots.size).toBe(0);
    });

    it('keeps the row reactions alongside the well in portrait and restores the wide rig', () => {
        const { strands } = world.life;
        world.setAspect(1920, 1080);
        const wide = strands.anchorAt(1, 12);
        world.setAspect(390, 844);
        world.setBoardViewport({ ndcTop: 0.7, ndcBottom: -0.8, exact: true });
        for (const side of [-1, 1]) {
            const p = projectWorldToNdc(strands.anchorAt(side, 12), world.rig, world.aspect);
            expect(p.x * side).toBeGreaterThan(0.75);
            expect(p.x * side).toBeLessThan(1);
            expect(p.y).toBeCloseTo(0.7 - (12.5 / 20) * 1.5, 4);
        }
        world.setBoardViewport(null);
        world.setAspect(1920, 1080);
        expect(strands.anchorAt(1, 12)).toEqual(wide);
    });

    it('masks actual card and HUD bounds, then leaves menus clear', () => {
        const el = (left) => ({
            getBoundingClientRect: () => ({
                left, top: 50, right: left + 200, bottom: 450, width: 200, height: 400,
            }),
        });
        const post = { setCalmRects: vi.fn() };
        const win = { innerWidth: 1000, innerHeight: 500 };
        const doc = { querySelector: () => el(400), querySelectorAll: () => [el(400), el(620), el(1050)] };
        syncSunfallBoard({ world, post }, doc, win);
        expect(post.setCalmRects).toHaveBeenLastCalledWith([
            {
                x0: 0.4, y0: 0.1, x1: 0.6, y1: 0.9,
            },
            {
                x0: 0.62, y0: 0.1, x1: 0.82, y1: 0.9,
            },
        ], 0.85);
        expect(world.boardViewport.ndcTop).toBeCloseTo(0.8);
        syncSunfallBoard({ world, post }, { querySelectorAll: () => [] }, win);
        expect(post.setCalmRects).toHaveBeenLastCalledWith([], 0);
    });
});
