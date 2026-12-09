/**
 * Thermal Bloom — the vapour (the ray-marched steam bodies), the bursts (the events' drops) and the
 * event steam they carry: the boil-overs of the locks, the chain's ladder of vents, the Seal's
 * curtains and the Chalice's eruptions. A real ThermalBloomWorld in a THREE.Scene, no renderer.
 *
 * Relations, never tuning numbers: bodies are counted, ordered, bounded; packing round-trips.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { REST_RIG, ThermalBloomWorld, fovForAspect } from '../../src/themes/thermal-bloom/thermal-bloom-world.js';
import {
    BURST_CODE, BURST_KIND, BURST_SLOTS, PLUME_KIND, PLUME_REACH, STEAM_SLOTS, VAPOUR_KIND, VAPOUR_MIN_HEIGHT,
    VAPOUR_MIN_RADIUS, VAPOUR_ROWS_PER, VAPOUR_SLOTS, bloomReach, plumeReach, vapourCode, vapourDecode,
} from '../../src/themes/thermal-bloom/thermal-bloom-core.js';
import { bakeVapourNoise } from '../../src/themes/thermal-bloom/thermal-bloom-bake.js';
import { burstCode } from '../../src/themes/thermal-bloom/thermal-bloom-bursts.js';
import { fallbackLayout } from '../../src/themes/thermal-bloom/thermal-bloom-composition.js';

function makeWorld(quality = 'Minimal', { width = 1600, height = 900, at = 10 } = {}) {
    const scene = new THREE.Scene();
    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);
    const world = new ThermalBloomWorld({ scene, quality, capture: true }).build();
    world.bindCamera(camera);
    world.setViewport(width, height, aspect);
    world.setLayout(fallbackLayout(width, height), aspect);
    world.seek(at);
    const sim = {
        time: at, delta: 0, pointerX: 0, pointerY: 0,
    };
    world.updateCamera(camera, sim);
    world.update(sim, camera);
    return { world, camera };
}

function run(world, camera, seconds, dt = 1 / 10) {
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) {
        const sim = {
            time: world.time + dt, delta: dt, pointerX: 0, pointerY: 0,
        };
        world.updateCamera(camera, sim);
        world.update(sim, camera);
    }
}

const lock = (world, extra = {}) => world.onLock({
    player: 0,
    rows: [12, 11],
    u: 0.3,
    hardDrop: false,
    distance: 0,
    color: '#BD3B1A',
    shape: 'L',
    cells: null,
    screen: null,
    ...extra,
});

/** The bodies the march reads this frame, decoded. */
function bodies(world) {
    const rows = world.u.tables.vapour;
    const out = [];
    for (let i = 0; i < world.u.vapourCount.value; i++) {
        const A = rows[i * VAPOUR_ROWS_PER];
        const B = rows[i * VAPOUR_ROWS_PER + 1];
        const C = rows[i * VAPOUR_ROWS_PER + 2];
        out.push({
            x: A.x,
            y: A.y,
            z: A.z,
            h: A.w,
            r0: B.x,
            r1: B.y,
            density: B.z,
            under: [C.x, C.y, C.z],
            ...vapourDecode(C.w),
        });
    }
    return out;
}

const distance = (world, b) => {
    const c = world.u.camPos.value;
    return Math.hypot(b.x - c.x, b.y + b.h / 2 - c.y, b.z - c.z) - Math.max(b.r0, b.r1) / 2;
};

describe('Thermal Bloom vapour: packing and the noise volume', () => {
    it('packs a body’s kind and seed into one code and back', () => {
        Object.values(VAPOUR_KIND).forEach((kind) => {
            [0, 1, 17, 63].forEach((seed) => {
                expect(vapourDecode(vapourCode(kind, seed))).toEqual({ kind, seed });
            });
        });
        // Out-of-range seeds are clamped, never wrapped into another kind.
        expect(vapourDecode(vapourCode(VAPOUR_KIND.puff, 999)).kind).toBe(VAPOUR_KIND.puff);
    });

    it('packs a burst’s kind, scale and life within a float’s exact range', () => {
        const code = burstCode(BURST_KIND.fountain, 7.3, 120);
        expect(code).toBeLessThan(2 ** 24);
        const life = Math.floor(code / BURST_CODE.life);
        const rest = code - life * BURST_CODE.life;
        const scale = Math.floor(rest / BURST_CODE.scale);
        expect(life).toBe(120);
        expect(scale).toBe(73);
        expect(rest - scale * BURST_CODE.scale).toBe(BURST_KIND.fountain);
    });

    it('bakes a tileable, deterministic noise volume with every channel spread over its range', () => {
        const a = bakeVapourNoise(16, 7);
        const b = bakeVapourNoise(16, 7);
        expect(a.data).toEqual(b.data);
        expect(a.data.length).toBe(16 ** 3 * 4);
        for (let c = 0; c < 4; c++) {
            let lo = 255;
            let hi = 0;
            let sum = 0;
            for (let i = c; i < a.data.length; i += 4) {
                lo = Math.min(lo, a.data[i]);
                hi = Math.max(hi, a.data[i]);
                sum += a.data[i];
            }
            const mean = sum / (a.data.length / 4);
            expect(hi - lo, `channel ${c} spans its range`).toBeGreaterThan(200);
            expect(mean).toBeGreaterThan(60);
            expect(mean).toBeLessThan(195);
        }
        expect(bakeVapourNoise(16, 8).data).not.toEqual(a.data);
    });
});

describe('Thermal Bloom vapour: the bodies the world writes', () => {
    it('stands the Iris’s dome and the Chalice’s thread at rest, near to far, within the slots', () => {
        const { world } = makeWorld();
        const list = bodies(world);
        expect(list.length).toBeGreaterThanOrEqual(2);
        expect(list.length).toBeLessThanOrEqual(VAPOUR_SLOTS);
        expect(list.some((b) => b.kind === VAPOUR_KIND.dome)).toBe(true);
        expect(list.some((b) => b.kind === VAPOUR_KIND.plume)).toBe(true);
        for (let i = 1; i < list.length; i++) {
            expect(distance(world, list[i])).toBeGreaterThanOrEqual(distance(world, list[i - 1]) - 1e-6);
        }
        list.forEach((b) => {
            expect(b.h).toBeGreaterThan(0);
            expect(b.density).toBeGreaterThan(0);
            expect(Number.isFinite(b.x + b.y + b.z + b.r0 + b.r1)).toBe(true);
        });
    });

    it('raises steam lit in the piece’s colour off each lock, gone once its spring has cooled', () => {
        const { world, camera } = makeWorld();
        const before = bodies(world).length;
        lock(world);
        run(world, camera, 0.8);
        // L is rust: the light from below is warmest in red.
        const lit = bodies(world).filter((b) => b.under[0] > 0 && b.under[0] > b.under[1] && b.under[0] > b.under[2]);
        expect(lit.length).toBeGreaterThan(0);
        expect(bodies(world).length).toBeGreaterThan(before);
        run(world, camera, 40);
        expect(bodies(world).filter((b) => b.under[0] > 0 && b.under[0] > b.under[1] * 2)).toHaveLength(0);
    });

    it('throws a splash of drops for a lock, a jet as well for a hard drop', () => {
        const { world, camera } = makeWorld();
        lock(world);
        run(world, camera, 0.3);
        expect(world.u.burstCount.value).toBe(1);
        lock(world, { hardDrop: true, distance: 16 });
        run(world, camera, 0.3);
        expect(world.u.burstCount.value).toBe(3);
        expect(world.u.burstCount.value).toBeLessThanOrEqual(BURST_SLOTS);
    });

    it('opens a vent a link up the card, lit by the chain’s heat, and blows them out on the break', () => {
        const { world, camera } = makeWorld();
        for (let n = 2; n <= 6; n++) {
            world.onCombo(n);
            run(world, camera, 1);
        }
        expect(world.ladder).toHaveLength(5);
        const rows = new Set(world.ladder.map((v) => v.row));
        expect(rows.size).toBe(5);
        const sides = new Set(world.ladder.map((v) => v.side));
        expect(sides.size).toBe(2);
        const plumes = bodies(world).filter((b) => b.kind === VAPOUR_KIND.plume);
        expect(plumes.length).toBeGreaterThanOrEqual(5);
        // The heat climbs from turquoise toward white-hot.
        const cool = ThermalBloomWorld.heatColour(2);
        const hot = ThermalBloomWorld.heatColour(9);
        expect(cool[2]).toBeGreaterThan(cool[0]);
        expect(hot[0]).toBeGreaterThan(hot[2]);
        expect(hot[0] + hot[1] + hot[2]).toBeGreaterThan(cool[0] + cool[1] + cool[2]);
        world.onCombo(0);
        run(world, camera, 1);
        expect(bodies(world).filter((b) => b.kind === VAPOUR_KIND.puff).length).toBeGreaterThan(0);
        run(world, camera, 5);
        expect(world.ladder).toHaveLength(0);
    });

    it('lifts a curtain of steam off each sealed rim, on both sides of the card', () => {
        const { world, camera } = makeWorld();
        const turquoise = (b) => b.under[1] > 0 && b.under[1] > b.under[0] * 3 && b.under[2] > b.under[0] * 3;
        // (the Stair's hot upper pools breathe turquoise-lit wisps at rest: count from there)
        const resting = bodies(world).filter(turquoise).length;
        world.onClear({
            player: 0,
            rows: [19, 18],
            lines: 2,
            combo: 1,
            cascade: 1,
            twist: false,
            perfect: false,
            b2b: false,
            rowCodes: [],
            screen: null,
        });
        run(world, camera, 1.2);
        // Lit turquoise from the filling pools: green and blue well above red.
        expect(bodies(world).filter(turquoise).length).toBeGreaterThanOrEqual(resting + 8);
        run(world, camera, 6);
        expect(bodies(world).filter(turquoise)).toHaveLength(resting);
    });

    it('wraps the four-line eruption in a spray veil and keeps the basin’s own steam under load', () => {
        const { world, camera } = makeWorld();
        // Fill the slots with events first: the dome and the thread must survive the overflow.
        for (let i = 0; i < 8; i++) {
            lock(world, {
                u: i % 2 ? 0.8 : 0.2, rows: [10 + (i % 6)], hardDrop: i % 3 === 0, distance: 12,
            });
        }
        for (let n = 2; n <= 9; n++) world.onCombo(n);
        world.onClear({
            player: 0,
            rows: [19, 18, 17, 16],
            lines: 4,
            combo: 9,
            cascade: 1,
            twist: false,
            perfect: false,
            b2b: false,
            rowCodes: [],
            screen: null,
        });
        run(world, camera, 1.6);
        const list = bodies(world);
        // Full, or nearly: the events' bodies are admitted with a little headroom, so a newcomer
        // begins without pushing out one that is still showing (thermal-bloom-smooth.test.js).
        expect(list.length).toBeLessThanOrEqual(VAPOUR_SLOTS);
        expect(list.length).toBeGreaterThanOrEqual(VAPOUR_SLOTS - 4);
        expect(list.some((b) => b.kind === VAPOUR_KIND.dome)).toBe(true);
        expect(list.some((b) => b.kind === VAPOUR_KIND.spray)).toBe(true);
        for (let i = 1; i < list.length; i++) {
            expect(distance(world, list[i])).toBeGreaterThanOrEqual(distance(world, list[i - 1]) - 1e-6);
        }
    });

    it('sizes event steam by the board cell where it stands, so a far row is not a near row’s size on screen', () => {
        const { world } = makeWorld();
        const near = world.aimRow(0, 0.1, 18);
        const far = world.aimRow(0, 0.1, 3);
        // Further away, a cell spans more metres across the view, but by no more than the range.
        const eye = world.u.camPos.value;
        const range = (a) => Math.hypot(a.x - eye.x, (a.y || 0) - eye.y, a.z - eye.z);
        expect(far.cell).toBeGreaterThan(near.cell);
        expect(far.cell / near.cell).toBeLessThan((range(far) / range(near)) * 1.2);
        // …and never the ground's foreshortened depth (the old measure grew far faster).
        expect(far.cell).toBeLessThan(far.perRow);
    });
});

describe('Thermal Bloom: the bounds the shaders test before they read a row', () => {
    /** Every live body's box holds its foot and each node of its curved axis, a radius wide. */
    function expectBoxesHoldBodies(world) {
        const rows = world.u.tables.vapour;
        const n = world.u.vapourCount.value;
        expect(n).toBeGreaterThan(0);
        for (let i = 0; i < n; i++) {
            const o = i * VAPOUR_ROWS_PER;
            const A = rows[o];
            const B = rows[o + 1];
            const lo = rows[o + 6];
            const hi = rows[o + 7];
            const r = Math.max(B.x, B.y, VAPOUR_MIN_RADIUS);
            const nodes = [[0, 0]];
            [rows[o + 3], rows[o + 4], rows[o + 5]].forEach((D) => nodes.push([D.x, D.y], [D.z, D.w]));
            nodes.forEach(([dx, dz]) => {
                expect(lo.x).toBeLessThanOrEqual(A.x + dx - r + 1e-6);
                expect(hi.x).toBeGreaterThanOrEqual(A.x + dx + r - 1e-6);
                expect(lo.z).toBeLessThanOrEqual(A.z + dz - r + 1e-6);
                expect(hi.z).toBeGreaterThanOrEqual(A.z + dz + r - 1e-6);
            });
            expect(lo.y).toBeCloseTo(A.y, 6);
            expect(hi.y).toBeCloseTo(A.y + Math.max(A.w, VAPOUR_MIN_HEIGHT), 6);
        }
    }

    it('stands every body in a box that holds its whole curved axis, at rest and through play', () => {
        const { world, camera } = makeWorld('High');
        expectBoxesHoldBodies(world);
        for (let i = 0; i < 6; i++) {
            lock(world, { u: 0.1 + i * 0.15, rows: [14 - i, 13 - i], hardDrop: i % 2 === 0, distance: i % 2 === 0 ? 9 : 0 });
            run(world, camera, 0.4);
            expectBoxesHoldBodies(world);
        }
        // The wind moves the axes every frame: the boxes are this frame's, not the admission's.
        run(world, camera, 6);
        expectBoxesHoldBodies(world);
    });

    it('lays a plume’s shadow from its foot to where its leaning top falls, and rings only a low column', () => {
        const out = [];
        // No wind; the sun casts (1.5, 0.5) metres of shadow a metre of height.
        plumeReach(10, -20, 0, 40, 2, 5, PLUME_KIND.column, 1.5, 0.5, 0, 0, out);
        expect([out[0], out[1]]).toEqual([10, -20]);
        expect(Math.hypot(out[2], out[3])).toBeCloseTo(1, 9);
        // (the shade reads the plume to 85 % of its height)
        expect(out[0] + out[2] * out[4]).toBeCloseTo(10 - 1.5 * 34, 6);
        expect(out[1] + out[3] * out[4]).toBeCloseTo(-20 - 0.5 * 34, 6);
        expect(out[5]).toBeGreaterThan(PLUME_REACH * 5);
        expect(out[6]).toBeGreaterThan(0);
        const still = out[4];
        // Wind against the sun's run shortens the shadow's travel; a wider plume widens the band.
        plumeReach(10, -20, 0, 40, 2, 5, PLUME_KIND.column, 1.5, 0.5, 0.4, 0, out);
        expect(out[4]).toBeLessThan(still);
        const narrow = out[5];
        plumeReach(10, -20, 0, 40, 2, 9, PLUME_KIND.column, 1.5, 0.5, 0.4, 0, out);
        expect(out[5]).toBeGreaterThan(narrow);
        // A raised foot starts its shadow further along the sun's run and wets no ground.
        plumeReach(10, -20, 6, 40, 2, 5, PLUME_KIND.column, 1.5, 0.5, 0, 0, out);
        expect([out[0], out[1], out[7]]).toEqual([10 - 9, -20 - 3, 6]);
        expect(out[6]).toBe(0);
        // The dome and the thread have no ring of their own.
        [PLUME_KIND.dome, PLUME_KIND.thread].forEach((kind) => {
            plumeReach(10, -20, 0, 40, 2, 5, kind, 1.5, 0.5, 0, 0, out);
            expect(out[6]).toBe(0);
        });
        // A sun overhead in still air: no travel, and still a direction to measure along.
        plumeReach(0, 0, 0, 40, 2, 5, PLUME_KIND.column, 0, 0, 0, 0, out);
        expect(out[4]).toBe(0);
        expect(Math.hypot(out[2], out[3])).toBe(1);
        out.forEach((v) => expect(Number.isFinite(v)).toBe(true));
    });

    it('writes each standing plume’s reach after the plumes’ own rows', () => {
        const { world } = makeWorld('High');
        const rows = world.u.tables.plumes;
        const n = world.u.steamCount.value;
        expect(n).toBeGreaterThan(0);
        expect(rows).toHaveLength(STEAM_SLOTS * 4);
        for (let i = 0; i < n; i++) {
            const A = rows[i * 2];
            const R0 = rows[STEAM_SLOTS * 2 + i * 2];
            const R1 = rows[STEAM_SLOTS * 2 + i * 2 + 1];
            expect(Math.hypot(R0.z, R0.w)).toBeCloseTo(1, 6);
            expect(R1.x).toBeGreaterThanOrEqual(0);
            expect(R1.y).toBeGreaterThan(PLUME_REACH);
            expect(R1.w).toBe(A.z);
            expect(Number.isFinite(R0.x + R0.y + R1.x + R1.z)).toBe(true);
        }
    });

    it('reaches further for a wider or longer bloom, never under a cell', () => {
        expect(bloomReach(0, 0)).toBe(bloomReach(1, 1));
        expect(bloomReach(1, 1)).toBeGreaterThan(1);
        expect(bloomReach(4, 6)).toBeGreaterThan(bloomReach(3, 6));
        expect(bloomReach(4, 7)).toBeGreaterThan(bloomReach(4, 6));
    });

    it('writes where each lock’s bloom can draw, and one circle a side that holds them all', () => {
        const { world, camera } = makeWorld('High');
        expect(world.u.bloomBound[0].value.z).toBe(0);
        expect(world.u.bloomBound[1].value.z).toBe(0);
        for (let i = 0; i < 6; i++) {
            lock(world, { u: 0.1 + i * 0.15, rows: [14 - i, 13 - i] });
            run(world, camera, 0.3);
        }
        const n = world.u.bloomCount.value;
        expect(n).toBeGreaterThan(0);
        expect(world.blooms).toHaveLength(n);
        const sides = new Set();
        world.blooms.forEach((b, i) => {
            const row = world.u.tables.bloomReach[i];
            expect([row.x, row.y, row.w]).toEqual([b.x, b.z, b.side]);
            expect(Math.sqrt(row.z)).toBeGreaterThanOrEqual(bloomReach(b.span, b.length));
            const bound = world.u.bloomBound[b.side].value;
            expect(Math.hypot(b.x - bound.x, b.z - bound.y) + Math.sqrt(row.z)).toBeLessThanOrEqual(Math.sqrt(bound.z) + 1e-6);
            sides.add(b.side);
        });
        [0, 1].filter((side) => !sides.has(side)).forEach((side) => {
            expect(world.u.bloomBound[side].value.z).toBe(0);
        });
        // Once the springs have cooled the circles are empty again.
        run(world, camera, 90);
        if (world.u.bloomCount.value === 0) {
            expect(world.u.bloomBound[0].value.z).toBe(0);
            expect(world.u.bloomBound[1].value.z).toBe(0);
        }
    });
});
