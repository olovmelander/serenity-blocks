/**
 * CHAPTER 6 IS LONGER IN SPACE (2026-12-07). The owner: "I want to make chapter 6 a bit longer in
 * space. Right now we have too many orbs packed into a short distance, so I want the path to be
 * longer, with a bit more space between the orbs ... keeping it as visually stunning as it is now."
 * Pinned here:
 *  - the schedule (transitions/odyssey-space-stretch.js): from orb 35 to the run-in a unit of
 *    progress covers `rate(p) >= 1` times the world, flat at both ends, every gap between orbs 35
 *    and 48 the same in the world; its knots are the live layout's orbs; it ends where the run-in
 *    (CH7_APPROACH) begins; the journey's world measure (odyssey-rail-stretch.js) counts it;
 *  - the re-paced rail (odyssey-space-repaced-curve.js): today's to the bit before orb 35, today's
 *    direction everywhere (so today's frames), today's moved by one offset from the run-in on, and
 *    as long in the world between two orbs as the schedule says;
 *  - the rails above it: the fold and the city are today's moved by that offset; the chapter
 *    ranges of 7 and 8 move with it, chapter 6's own (raw) range and today's rail stay;
 *  - a rate of 1 lays today's rail.
 */
import * as THREE from 'three/webgpu';
import { afterAll, describe, expect, it } from 'vitest';

import {
    ODYSSEY_PATH_CURVE_TYPE,
    ODYSSEY_PATH_TENSION,
    getActiveOdysseyPathData,
    getChapterPathRange,
    getOdysseyPathCurve,
    getOdysseyRawPathCurve,
    getOdysseySpaceOffsetAt,
    resolveRailCarry,
} from '../../src/rendering/odyssey/path-utils.js';
import {
    createOdysseyPathCurve,
} from '../../src/rendering/odyssey/odyssey-path-stretch.js';
import { OdysseySpaceRepacedCurve } from '../../src/rendering/odyssey/odyssey-space-repaced-curve.js';
import {
    CH6_SPACE_STRETCH,
    getSpaceStretchRate,
    setSpaceStretchRate,
    spaceStretchArea,
    spaceStretchMeasure,
    spaceStretchRange,
    spaceStretchRate,
    spaceStretchTable,
} from '../../src/rendering/odyssey/transitions/odyssey-space-stretch.js';
import {
    railStretchMeasure,
    railStretchProgress,
    railStretchRanges,
    railStretchRate,
} from '../../src/rendering/odyssey/transitions/odyssey-rail-stretch.js';
import { CH7_APPROACH } from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import { foldStretchRange } from '../../src/rendering/odyssey/transitions/odyssey-fold-stretch.js';
import { cityStretchRange } from '../../src/rendering/odyssey/transitions/odyssey-city-stretch.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';

const layout = getLevelRegistry().getPresentationLayout();
const cp = layout.chapterPositions;
const lp = layout.levelPositions;
const orbAt = (id) => lp[id - 1];
const points = getActiveOdysseyPathData().controlPoints.map((pt) => new THREE.Vector3(pt.x, pt.y, pt.z));
const today = createOdysseyPathCurve(points, ODYSSEY_PATH_CURVE_TYPE, ODYSSEY_PATH_TENSION, null);
const L = today.getLength();

/** The world length of a curve between two progress values, walked in fine steps. */
function railLength(c, p0, p1, steps = 6000) {
    let sum = 0;
    const prev = c.getPointAt(p0);
    const pt = new THREE.Vector3();
    for (let i = 1; i <= steps; i += 1) {
        c.getPointAt(p0 + (((p1 - p0) * i) / steps), pt);
        sum += pt.distanceTo(prev);
        prev.copy(pt);
    }
    return sum;
}

afterAll(() => setSpaceStretchRate(null));

describe('the schedule', () => {
    it('ends where the run-in into the hole begins, and starts on orb 35', () => {
        expect(CH6_SPACE_STRETCH.runIn).toBe(CH7_APPROACH.runIn);
        const r = spaceStretchRange(cp);
        expect(r.a).toBe(cp[5]);
        expect(r.a).toBe(orbAt(35));
        expect(r.b).toBeCloseTo(cp[6] - CH7_APPROACH.runIn, 12);
    });

    it('evens the gaps on the live layout\'s orbs (its baked knots are theirs)', () => {
        const span = cp[6] - cp[5];
        CH6_SPACE_STRETCH.orbs.forEach((local, i) => {
            expect(Math.abs((cp[5] + (local * span)) - orbAt(35 + i))).toBeLessThan(1e-6);
        });
    });

    it.each([1.25, 1.5, 1.75, 2, 2.5])('at rate %s: never under 1, flat at both ends, every gap even', (k) => {
        setSpaceStretchRate(k);
        try {
            const t = spaceStretchTable(cp);
            let least = Infinity;
            for (let i = 1; i < 20000; i += 1) {
                least = Math.min(least, spaceStretchRate(t.a + (((t.b - t.a) * i) / 20000), cp));
            }
            expect(least).toBeGreaterThanOrEqual(1);
            expect(spaceStretchRate(t.a + 1e-9, cp)).toBeCloseTo(1, 5);
            expect(spaceStretchRate(t.b - 1e-9, cp)).toBeCloseTo(1, 5);
            // Every gap from orb 35 to orb 48: k x today's mean gap.
            const mean = (orbAt(48) - orbAt(35)) / 13;
            for (let id = 35; id < 48; id += 1) {
                const world = spaceStretchMeasure(orbAt(id + 1), cp) - spaceStretchMeasure(orbAt(id), cp);
                expect(world).toBeCloseTo(k * mean, 9);
            }
            // The run-in keeps today's length.
            expect(spaceStretchMeasure(orbAt(49), cp) - spaceStretchMeasure(orbAt(48), cp))
                .toBeCloseTo(orbAt(49) - orbAt(48), 12);
            expect(t.extra).toBeCloseTo((k - 1) * (orbAt(48) - orbAt(35)), 9);
        } finally {
            setSpaceStretchRate(null);
        }
    });

    it('its extra world is the integral of its rate, and nothing before orb 35 or after the run-in changes', () => {
        const r = spaceStretchRange(cp);
        let area = 0;
        const n = 40000;
        for (let i = 1; i <= n; i += 1) {
            const p0 = r.a + (((r.b - r.a) * (i - 1)) / n);
            const p1 = r.a + (((r.b - r.a) * i) / n);
            area += (spaceStretchRate((p0 + p1) / 2, cp) - 1) * (p1 - p0);
        }
        expect(spaceStretchArea(r.b, cp)).toBeCloseTo(area, 9);
        expect(spaceStretchArea(r.a - 0.01, cp)).toBe(0);
        expect(spaceStretchArea(cp[6], cp)).toBe(spaceStretchArea(r.b, cp));
        expect(spaceStretchRate(r.b + 0.001, cp)).toBe(1);
    });

    it('is one of the journey\'s longer rails: first of them, never overlapping the fold', () => {
        const ranges = railStretchRanges(cp);
        expect(ranges[0].a).toBe(spaceStretchRange(cp).a);
        expect(ranges[0].b).toBeLessThan(foldStretchRange(cp).a);
        expect(foldStretchRange(cp).b).toBeLessThan(cityStretchRange(cp).a);
        for (const p of [0.76, 0.79, 0.82, 0.85]) {
            expect(railStretchRate(p, cp)).toBe(spaceStretchRate(p, cp));
            expect(railStretchProgress(railStretchMeasure(p, cp), cp)).toBeCloseTo(p, 9);
        }
        // Before chapter 6 the measure is progress itself.
        expect(railStretchMeasure(0.5, cp)).toBe(0.5);
    });

    it('lays today\'s rail at a rate of 1', () => {
        setSpaceStretchRate(1);
        try {
            expect(spaceStretchRange(cp)).toBeNull();
            expect(spaceStretchArea(0.85, cp)).toBe(0);
            const c = createOdysseyPathCurve(points, ODYSSEY_PATH_CURVE_TYPE, ODYSSEY_PATH_TENSION, cp, {
                fold: false, city: false,
            });
            expect(c.getPointAt(0.85).toArray()).toEqual(today.getPointAt(0.85).toArray());
        } finally {
            setSpaceStretchRate(null);
        }
    });

    it('starts at the default rate', () => {
        expect(getSpaceStretchRate()).toBe(CH6_SPACE_STRETCH.rate);
    });
});

describe('the re-paced rail', () => {
    const repaced = new OdysseySpaceRepacedCurve(points, ODYSSEY_PATH_CURVE_TYPE, ODYSSEY_PATH_TENSION, cp);
    const r = spaceStretchRange(cp);
    const end = repaced.spaceOffsetAt(1);

    it('is today\'s rail to the bit up to orb 35', () => {
        for (let i = 0; i <= 400; i += 1) {
            const p = (r.a * i) / 400;
            expect(repaced.getPointAt(p).toArray()).toEqual(today.getPointAt(p).toArray());
        }
    });

    it('points where today\'s points at every progress (so its frames are today\'s)', () => {
        for (let i = 0; i <= 600; i += 1) {
            const p = i / 600;
            expect(repaced.getTangentAt(p).toArray()).toEqual(today.getTangentAt(p).toArray());
        }
        const a = repaced.computeFrenetFrames(800, false);
        const b = today.computeFrenetFrames(800, false);
        for (let i = 0; i <= 800; i += 40) {
            expect(a.normals[i].toArray()).toEqual(b.normals[i].toArray());
        }
    });

    it('is today\'s moved by one offset from the run-in on', () => {
        expect(end.length()).toBeGreaterThan(190);
        expect(end.length()).toBeLessThan(210);
        for (const p of [r.b, cp[6], 0.9, cp[7], 0.99, 1]) {
            const d = repaced.getPointAt(p).sub(today.getPointAt(p));
            expect(d.distanceTo(end)).toBeLessThan(1e-9);
        }
    });

    it('moves off today\'s rail smoothly, along today\'s own direction', () => {
        const prev = new THREE.Vector3();
        const off = new THREE.Vector3();
        let biggestStep = 0;
        for (let i = 1; i <= 4000; i += 1) {
            const p = r.a + (((r.b - r.a) * i) / 4000);
            repaced.spaceOffsetAt(p, off);
            biggestStep = Math.max(biggestStep, off.distanceTo(prev));
            prev.copy(off);
        }
        // ~0.12 u of offset per step of 0.07 u of progress at the steepest (rate 3.6).
        expect(biggestStep).toBeLessThan(0.2);
        // Its derivative is (rate - 1) x today's direction x the journey's length.
        const p = (orbAt(40) + orbAt(41)) / 2;
        const h = 1e-6;
        const slope = repaced.spaceOffsetAt(p + h).sub(repaced.spaceOffsetAt(p - h)).divideScalar(2 * h);
        const expected = today.getTangentAt(p).multiplyScalar(L * (spaceStretchRate(p, cp) - 1));
        expect(slope.distanceTo(expected)).toBeLessThan(1e-3 * expected.length());
    });

    it('lays every gap from orb 35 to orb 48 as long in the world, and the run-in as today\'s', () => {
        const k = CH6_SPACE_STRETCH.rate;
        const gap = (k * (orbAt(48) - orbAt(35)) * L) / 13;
        for (let id = 35; id < 48; id += 1) {
            // Within today's own unevenness: three's arc-length table (200 divisions over the
            // journey) puts today's rail up to ~0.9 u off progress x length between two orbs, and the
            // re-paced rail keeps that (its offset is exact; today's part is today's).
            const todayOff = railLength(today, orbAt(id), orbAt(id + 1)) - ((orbAt(id + 1) - orbAt(id)) * L);
            expect(Math.abs(railLength(repaced, orbAt(id), orbAt(id + 1)) - gap - todayOff)).toBeLessThan(0.01);
            expect(Math.abs(railLength(repaced, orbAt(id), orbAt(id + 1)) - gap)).toBeLessThan(1);
        }
        expect(Math.abs(railLength(repaced, orbAt(48), orbAt(49)) - railLength(today, orbAt(48), orbAt(49))))
            .toBeLessThan(1e-6);
        // Today: ~23 u, and 11.5 u between 42, 43 and 44.
        expect(railLength(today, orbAt(42), orbAt(43))).toBeLessThan(12);
        expect(gap).toBeGreaterThan(36);
    });

    it('keeps the journey\'s length (its scale) today\'s', () => {
        expect(repaced.getLength()).toBe(L);
    });
});

describe('the journey\'s curve on it', () => {
    const curve = getOdysseyPathCurve();
    const end = getOdysseySpaceOffsetAt(1);

    it('lays the fold and the city on the re-paced rail: today\'s moved by the offset outside them', () => {
        expect(curve.baseCurve.isOdysseySpaceRepaced).toBe(true);
        expect(getOdysseyRawPathCurve().getPointAt(0.9).toArray()).toEqual(today.getPointAt(0.9).toArray());
        // Between the 6 -> 7 boundary and the fold, and between the fold and the city.
        const fold = foldStretchRange(cp);
        const city = cityStretchRange(cp);
        for (const p of [cp[6], (cp[6] + fold.a) / 2, (fold.b + city.a) / 2]) {
            expect(curve.getPointAt(p).sub(today.getPointAt(p)).distanceTo(end)).toBeLessThan(1e-9);
        }
        // The fold's section leaves and rejoins the moved rail.
        expect(curve.getPointAt(fold.a).sub(today.getPointAt(fold.a)).distanceTo(end)).toBeLessThan(1e-6);
        expect(curve.getPointAt(fold.b).sub(today.getPointAt(fold.b)).distanceTo(end)).toBeLessThan(1e-6);
    });

    it('moves chapters 7 and 8 with the rail, and keeps chapter 6\'s raw range today\'s', () => {
        const seven = getChapterPathRange(7);
        expect(seven.start.clone().sub(today.getPointAt(cp[6])).distanceTo(end)).toBeLessThan(1e-9);
        const six = getChapterPathRange(6, { raw: true });
        expect(six.start.toArray()).toEqual(today.getPointAt(cp[5]).toArray());
        expect(six.end.toArray()).toEqual(today.getPointAt(cp[6]).toArray());
    });

    it('carries a bare camera by the rail\'s own offset at its progress, a published carry as given', () => {
        const camera = new THREE.PerspectiveCamera();
        const p = orbAt(44);
        expect(resolveRailCarry(camera, p).toArray()).toEqual(getOdysseySpaceOffsetAt(p).toArray());
        camera.userData.railCarry = new THREE.Vector3(1, 2, 3);
        expect(resolveRailCarry(camera, p).toArray()).toEqual([1, 2, 3]);
        expect(resolveRailCarry(null, null).length()).toBe(0);
    });

    it('draws more rings through chapter 6, as far apart in the world as anywhere else', () => {
        const plan = curve.railSamplePlan(2000);
        const ring = L / 2000;
        const inStretch = plan.us.filter((u) => u > orbAt(36) && u < orbAt(47));
        let longest = 0;
        for (let i = 1; i < inStretch.length; i += 1) {
            longest = Math.max(longest, curve.getPointAt(inStretch[i]).distanceTo(curve.getPointAt(inStretch[i - 1])));
        }
        expect(longest).toBeLessThan(ring * 1.05);
    });
});
