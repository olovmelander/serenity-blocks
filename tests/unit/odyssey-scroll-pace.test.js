/**
 * THE SCROLL'S PACE THROUGH THE CLIMB INTO SPACE (2026-10-25). Olov: "when scrolling with the
 * mouse pad it gets a rapid speed when it goes up the mountainside, pass the clouds out in space!!"
 * The wheel slows where the climb, the lean over the Earth and the sunset below change the picture
 * fastest (src/rendering/odyssey/odyssey-scroll-pace.js), and the camera honours it for each wheel
 * step and for its speed cap. Elsewhere nothing changes, but for the longer rails inside the black
 * hole (2026-11-17) and through the city (2026-11-18), where the same world speed takes `rate` times
 * less progress: there the pace is read in the world (pace x railStretchRate), and
 * tests/unit/odyssey-fold-longer.test.js and tests/unit/odyssey-city-longer.test.js pin it.
 * Since 2026-12-07 (Olov: "when we scroll full speed in space we get sucked in the black hole so
 * quickly") the wheel also slows as the hole grows on screen on the way in, and the wheel's lead is
 * walked by the pace, so a swipe let go at the cap glides as far in the world everywhere.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import { ODYSSEY_SCROLL_PACE, odysseyScrollPace } from '../../src/rendering/odyssey/odyssey-scroll-pace.js';
import { ORBIT_EARTH_SCHEDULE, orbitEarthAt } from '../../src/rendering/odyssey/composition/odyssey-orbit-earth.js';
import { OdysseyCameraController } from '../../src/rendering/odyssey/OdysseyCameraController.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve } from '../../src/rendering/odyssey/path-utils.js';
import { railStretchRate } from '../../src/rendering/odyssey/transitions/odyssey-rail-stretch.js';
import {
    CH7_APPROACH, CH7_FALL, resolveBlackHoleApproachAlpha, resolveBlackHoleApproachProgress,
} from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';

describe('odysseyScrollPace — the wheel slows through the climb into space', () => {
    const layout = getLevelRegistry().getPresentationLayout();
    const cp = layout.chapterPositions;
    const b = cp[5];
    const span = cp[6] - b;
    const climbEnd = b + span * ORBIT_EARTH_SCHEDULE.leanOut;
    // Orb 48's park, where the hole starts to loom, less the window its growth is read through.
    const holeReadFrom = cp[6] - CH7_APPROACH.runIn - ODYSSEY_SCROLL_PACE.holeWindow;
    const sweep = [];
    // (in the world: the longer rails take more progress for the same world, see above)
    for (let p = 0; p <= 1; p += 0.0005) sweep.push([p, odysseyScrollPace(p, cp) * railStretchRate(p, cp)]);

    it('is 1 without a layout, before the climb, and in calm stretches; slows through the black hole plunge and city portal', () => {
        expect(odysseyScrollPace(0.7, null)).toBe(1);
        expect(odysseyScrollPace(Number.NaN, cp)).toBe(1);
        // Before the climb into space and in calm mid-Fold / late-City stretches: pace is 1 in world units.
        const calm = ([p]) => p < 0.64 || (p > 0.897 && p < 0.941) || p > 0.970;
        sweep.filter(calm).forEach(([p, pace]) => {
            if (railStretchRate(p, cp) === 1) expect(pace, `p ${p.toFixed(4)}`).toBe(1);
            else expect(pace, `p ${p.toFixed(4)}`).toBeCloseTo(1, 12);
        });
        // P1-E & P3-E: manual scrolling also slows smoothly through the black hole plunge and 7->8 portal reveal.
        expect(odysseyScrollPace(0.879, cp)).toBeLessThan(0.55);
        expect(odysseyScrollPace(0.955, cp)).toBeLessThan(0.65);
        // (the last of the sunset under the sinking Earth is a breath, not a brake; past where the
        // hole's approach is read, the wheel eases into the swallow: below)
        sweep.filter(([p]) => p > climbEnd + 0.004 && p < holeReadFrom).forEach(([p, pace]) => {
            expect(pace, `p ${p.toFixed(4)}`).toBeGreaterThan(0.99);
        });
    });

    it('slows most where the Earth comes up out of the haze and the sun sets over it', () => {
        // (where the world becomes the Earth: its clouds go into it)
        const arrival = sweep.filter(([p]) => {
            const e = orbitEarthAt(p, cp);
            return e.presence > 0.3 && e.cloudsAway > 0.02 && e.cloudsAway < 0.98;
        });
        expect(arrival.length).toBeGreaterThan(5);
        arrival.forEach(([p, pace]) => expect(pace, `p ${p.toFixed(4)}`).toBeLessThan(0.45));
        sweep.forEach(([, pace]) => expect(pace).toBeGreaterThanOrEqual(ODYSSEY_SCROLL_PACE.floor));
        // The whole passage takes well over twice the wheel it used to, never a stop.
        const passage = sweep.filter(([p]) => p >= 0.66 && p <= climbEnd + 0.004);
        const wheel = passage.reduce((sum, [, pace]) => sum + (0.0005 / pace), 0);
        expect(wheel / (climbEnd + 0.004 - 0.66)).toBeGreaterThan(2);
    });

    it('changes smoothly, so the wheel never lurches', () => {
        // (at most 0.05 over 0.0005 of progress, ~1 u of rail: steepest where the lean ends)
        sweep.slice(1).forEach(([p, pace], i) => {
            expect(Math.abs(pace - sweep[i][1]), `p ${p.toFixed(4)}`).toBeLessThan(0.05);
        });
    });

    it('eases through the hole\'s swallow, so a touchpad at the cap is not sucked in (2026-12-07)', () => {
        const V = 0.062;
        const ch7 = cp[6];
        const runFrom = ch7 - CH7_APPROACH.runIn;
        const horizon = ch7 + ((cp[7] - ch7) * CH7_FALL.horizon);
        const secs = (from, to) => {
            let t = 0;
            const n = 2000;
            for (let i = 0; i < n; i += 1) {
                const p = from + (((to - from) * (i + 0.5)) / n);
                t += ((to - from) / n) / (V * odysseyScrollPace(p, cp));
            }
            return t;
        };
        // From orb 48's park (8.4 deg) to the frame swallowed (72 deg) at the cap: 0.57 s before...
        expect(secs(runFrom, horizon)).toBeGreaterThan(1.25);
        // ...the run-in, where it starts to loom, 0.17 s before...
        expect(secs(runFrom, ch7)).toBeGreaterThan(0.38);
        expect(resolveBlackHoleApproachProgress(30, cp)).toBeGreaterThan(ch7);
        // ...and the hole grows on screen at most half as fast as it did (13.6 e-folds a second at
        // the cap where the rim crosses the frame's corners).
        let peak = 0;
        for (let p = runFrom; p < horizon; p += 0.0001) {
            const grow = Math.log(resolveBlackHoleApproachAlpha(p + 0.00005, ch7, cp[7])
                / resolveBlackHoleApproachAlpha(p - 0.00005, ch7, cp[7])) / 0.0001;
            peak = Math.max(peak, grow * V * odysseyScrollPace(p, cp));
        }
        expect(peak).toBeLessThan(7);
        // Past the hole's reach the wheel is as it was (the plunge's own bell, inside).
        expect(odysseyScrollPace(horizon + ODYSSEY_SCROLL_PACE.holeWindow + 0.0005, cp))
            .toBeGreaterThan(odysseyScrollPace(horizon, cp));
    });
});

describe('the camera honours the pace', () => {
    const layout = getLevelRegistry().getPresentationLayout();
    const cp = layout.chapterPositions;
    const make = () => new OdysseyCameraController(
        new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 40000),
        getOdysseyPathCurve(),
        {
            levelPositions: layout.levelPositions,
            chapterPositions: cp,
            startPosition: 0,
            idleAutoDrift: false,
        },
    );
    // A place clear of every orb's magnetic pull, so only the pace scales the step.
    const clearOfOrbs = (controller, from) => {
        for (let p = from; p < from + 0.05; p += 0.0005) {
            const nearest = controller.findNearestLevel(p);
            if (nearest === null || Math.abs(p - nearest) > controller.config.magneticRadius * 2) return p;
        }
        throw new Error(`no clear place after ${from}`);
    };

    it('caps a hard flick at 0.062 of the journey a second and bounds runaway mousepad target lead', () => {
        const controller = make();
        expect(controller.config.maxScrollVelocity).toBe(0.062);
        // Still well over the idle drift, which it must never hold back.
        expect(controller.config.maxScrollVelocity).toBeGreaterThan(0.01);
        // Sustained full-speed trackpad swipes never build a multi-chapter runaway backlog.
        controller.setCurrentPosition(0.2);
        controller.targetPosition = 0.2;
        for (let i = 0; i < 60; i += 1) controller.scroll(0.24);
        expect(controller.targetPosition - controller.currentPosition)
            .toBeLessThanOrEqual((controller.config.maxScrollVelocity * 1.25) + 1e-6);
    });

    it('moves the wheel\'s target by the pace, and caps its speed by it', () => {
        const controller = make();
        const step = (p) => {
            controller.setCurrentPosition(p);
            controller.targetPosition = p;
            controller.scroll(0.01);
            return controller.targetPosition - p;
        };
        const sky = clearOfOrbs(controller, 0.55);
        const seam = clearOfOrbs(controller, 0.712);
        const base = step(sky);
        expect(base).toBeCloseTo(0.01 * controller.config.scrollSpeed, 9);
        const slowed = step(seam);
        expect(slowed / base).toBeCloseTo(odysseyScrollPace(seam, cp), 6);
        expect(slowed / base).toBeLessThan(0.45);

        // A long swipe from the sky that runs on into the climb slows where it enters it.
        controller.setCurrentPosition(0.6);
        controller.targetPosition = 0.6;
        controller.travelModel.inputVelocity = 0;
        for (let i = 0; i < 12; i += 1) controller.scroll(0.24);
        let walked = 0.6;
        for (let wheel = 12 * 0.24 * controller.config.scrollSpeed; wheel > 1e-9; wheel -= 0.0001) {
            walked += Math.min(wheel, 0.0001) * odysseyScrollPace(walked, cp);
        }
        // (no further than the pace walked alone allows; the orbs' pull only holds it back more)
        expect(controller.targetPosition).toBeLessThanOrEqual(walked + 1e-6);
        expect(walked).toBeLessThan(0.6 + 12 * 0.24 * controller.config.scrollSpeed - 0.02);

        // A far target (a hard flick) is followed no faster than the paced cap.
        controller.setCurrentPosition(seam);
        controller.targetPosition = seam + 0.05;
        const dt = 1 / 60;
        for (let i = 0; i < 30; i += 1) {
            const from = controller.currentPosition;
            controller.updateFollow(dt);
            const cap = controller.config.maxScrollVelocity * odysseyScrollPace(from, cp) * dt;
            expect(controller.currentPosition - from, `frame ${i}`).toBeLessThanOrEqual(cap + 1e-9);
        }
        expect(controller.currentPosition).toBeGreaterThan(seam);
    });

    it('paces the lead too, so a swipe let go at the cap glides as far in the world everywhere (2026-12-07)', () => {
        const controller = make();
        const lead = controller.config.maxScrollVelocity * 1.25;
        // The wheel's own measure: progress weighed by 1 / the pace.
        const measure = (from, to) => {
            let m = 0;
            const n = 400;
            for (let i = 0; i < n; i += 1) {
                m += ((to - from) / n) / odysseyScrollPace(from + (((to - from) * (i + 0.5)) / n), cp);
            }
            return m;
        };
        const swipe = (at) => {
            controller.setCurrentPosition(at);
            controller.targetPosition = at;
            controller.travelModel.inputVelocity = 0;
            for (let i = 0; i < 60; i += 1) controller.scroll(0.24);
            return controller.targetPosition;
        };
        // On open path the lead is as it was...
        expect(swipe(0.2) - 0.2).toBeCloseTo(lead, 6);
        // ...on chapter 6's longer rail (orb 44) and in the climb it is as long in the wheel's
        // measure, so shorter in progress.
        for (const at of [layout.levelPositions[43], 0.7]) {
            const target = swipe(at);
            expect(measure(at, target), `at ${at}`).toBeCloseTo(lead, 2);
            expect(target - at, `at ${at}`).toBeLessThan(lead * 0.8);
        }
        // Backwards too.
        const back = swipe(layout.levelPositions[43]);
        controller.setCurrentPosition(back);
        controller.targetPosition = back;
        for (let i = 0; i < 60; i += 1) controller.scroll(-0.24);
        expect(measure(controller.targetPosition, back)).toBeCloseTo(lead, 2);
    });

    it('a touchpad let go at the cap mid chapter 6 comes to rest before the hole\'s mouth (2026-12-07)', () => {
        // A 120 px wheel event (0.12) every 16 ms and frames at 60 Hz from orb 36, let go at `orb`.
        const glide = (orb) => {
            const controller = make();
            const release = layout.levelPositions[orb - 1];
            controller.setCurrentPosition(layout.levelPositions[35]);
            controller.targetPosition = controller.currentPosition;
            let t = 0;
            let next = 0;
            while (controller.currentPosition < release && t < 20) {
                while (next <= t) {
                    controller.scroll(0.12);
                    next += 0.016;
                }
                controller.updateFollow(1 / 60);
                t += 1 / 60;
            }
            for (let i = 0; i < 60 * 12; i += 1) controller.updateFollow(1 / 60);
            return controller.currentPosition;
        };
        // (when the lead was progress, one let go at orb 44 glided 0.076 on, past the horizon)
        expect(glide(40)).toBeLessThan(cp[6] - CH7_APPROACH.runIn); // the hole still at rest
        expect(glide(44)).toBeLessThan(cp[6]); // short of the mouth
    });
});
