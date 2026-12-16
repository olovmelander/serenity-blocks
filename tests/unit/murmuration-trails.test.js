import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { SwarmShow } from '../../src/themes/murmuration/composition/swarm-show.js';
import { shapeLayout } from '../../src/themes/murmuration/composition/swarm-tiers.js';
import { SwarmTrails } from '../../src/themes/murmuration/rendering/swarm-trails.js';
import { FluidParticleSim } from '../../src/themes/murmuration/sim/fluid-particles.js';
import { holdFlashing, REDUCED_FLASH_SCALE } from '../../src/utils/photosensitivity.js';

const owned = [];
afterEach(() => {
    holdFlashing(false);
    while (owned.length) owned.pop().dispose();
});

function flight(quality = 'High', width = 10) {
    const sim = new FluidParticleSim(512, { cpu: true });
    const show = new SwarmShow({ sim, random: () => 0 });
    const trails = new SwarmTrails(quality);
    owned.push(sim, show, trails);
    show.setFrame({ halfWidth: width, halfHeight: 5.6 });
    sim.setShapeLayout(shapeLayout(show.frame, 2.4, { top: 3.8, bottom: -4 }));
    const tick = (dt) => {
        show.update(dt, show.time + dt);
        trails.update(show, 720);
        return trails.mesh.count;
    };
    const ambient = tick(0);
    return {
        show, trails, tick, ambient,
    };
}

describe('Murmuration filaments', () => {
    it('reuses one bounded upload across overlapping waves, crowns and quick restarts', () => {
        const {
            show, trails, tick, ambient,
        } = flight('Minimal');
        const { array, stride } = trails.buffer;
        const { geometry } = trails.mesh;
        expect(ambient).toBeGreaterThan(0);
        expect(geometry.getAttribute('trailAB').data).toBe(trails.buffer);
        expect(geometry.getAttribute('trailPath').data).toBe(trails.buffer);
        for (let i = 0; i < 70; i += 1) {
            show.lock({ rows: [18], hardDrop: true });
            if (i % 5 === 0) show.clear({ lines: 4, b2b: true });
            if (i % 9 === 0) show.crown();
            const count = tick(0.06);
            expect(count).toBeGreaterThan(ambient);
            expect(count).toBeLessThanOrEqual(trails.capacity);
            expect(trails.buffer.array).toBe(array);
            expect(trails.buffer.updateRanges).toEqual([{ start: 0, count: count * stride }]);
            expect(array.subarray(0, count * stride).every(Number.isFinite)).toBe(true);
        }
        show.reset();
        expect(tick(0)).toBe(ambient);
        expect(show.fronts.pending()).toBe(0);
        expect(tick(0.8)).toBe(ambient);
    });

    it('gives each row a pair of trails and returns along the same paths even on a phone', () => {
        for (const width of [10, 2.6]) {
            const {
                show, trails, tick, ambient,
            } = flight('High', width);
            show.clear({ lines: 1, rows: [18], b2b: true });
            const outgoing = tick(0.25) - ambient;
            const { array, stride } = trails.buffer;
            expect(outgoing).toBeGreaterThan(0);
            expect(tick(0.21) - ambient).toBe(outgoing * 2);
            const a = ambient * stride;
            const b = (ambient + outgoing) * stride;
            expect(array.slice(a, a + 2)).toEqual(array.slice(b + 6, b + 8));
            expect(array.slice(a + 6, a + 8)).toEqual(array.slice(b, b + 2));
            show.resetSession();
            show.clear({ lines: 2, rows: [19, 18] });
            expect(tick(0.25) - ambient).toBe(outgoing * 2);
            show.resetSession();
            show.clear({ lines: 2, rows: [19, 18], cascade: 3 });
            expect(tick(0.25) - ambient).toBeGreaterThan(outgoing * 2);
        }
    });

    it('distinguishes a lock, a hard drop and a touch, and drops their light when the run ends', () => {
        const { show, tick, ambient } = flight();
        show.lock({ rows: [18], color: '#ff00cc' });
        const lock = tick(0.2) - ambient;
        expect(lock).toBeGreaterThan(0);
        show.resetSession();
        show.lock({ rows: [18], hardDrop: true });
        expect(tick(0.2) - ambient).toBe(lock * 2);
        show.resetSession();
        show.clear({ lines: 1, screen: { x: 0.1, y: 0.2 } });
        expect(tick(0.2) - ambient).toBeGreaterThan(lock * 2);
        show.levelUp(2);
        show.combo(3);
        tick(0.22);
        show.resetSession();
        expect(tick(0.1)).toBe(ambient);
    });

    it('dims travelling light without dimming the base strands and slows without jumping', () => {
        const {
            show, trails, tick, ambient,
        } = flight();
        show.lock({ rows: [18], hardDrop: true, color: '#ffffff' });
        tick(0.22);
        const { array, stride } = trails.buffer;
        const index = ambient * stride + 8;
        const event = array[index];
        const quiet = array[8];
        const clock = trails.uClock.value;
        expect(event).toBeGreaterThan(0);
        holdFlashing(true);
        trails.update(show, 720);
        expect(array[index]).toBeCloseTo(event * REDUCED_FLASH_SCALE, 6);
        expect(array[8]).toBe(quiet);
        show.reducedMotion = true;
        tick(0.1);
        expect(trails.uClock.value).toBeGreaterThan(clock);
        expect(trails.uClock.value).toBeLessThan(clock + 0.1);
    });

    it('scales geometry with quality and disposes both GPU resources', () => {
        const low = flight('Minimal');
        const high = flight('Extreme');
        expect(low.ambient).toBeLessThan(high.ambient);
        expect(low.trails.mesh.geometry.index.count).toBeLessThan(high.trails.mesh.geometry.index.count);
        const released = vi.fn();
        high.trails.mesh.geometry.addEventListener('dispose', released);
        high.trails.mesh.material.addEventListener('dispose', released);
        owned.pop().dispose();
        expect(released).toHaveBeenCalledTimes(2);
    });
});
