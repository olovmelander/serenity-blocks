/**
 * ONE HOLE ACROSS TWO CHAPTERS (2026-12-06, docs/ODYSSEY_INTO_SPACE_2026-10.md section 12).
 * Olov, of the black hole's arrival: "there is like a pop from one shape to the final shape".
 * Chapter 6's omen and chapter 7's great hole are two objects swapped in one frame at the 6->7
 * seam, and a move to an orb past the seam made the swap between a half-lit omen and a hole that
 * was always whole, at its own place and size. Both now draw one record of the hole
 * (odyssey-great-hole-handover.js); played here on the two real chapters with the game's camera.
 */
import {
    beforeEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';

import {
    createCosmicExpanseEnvironment,
    DEEP_SPACE_PACE,
    OMEN_MOUTH_OPEN_SECONDS,
    resolveOmenHandoffWindow,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { OMEN_SHADOW_RADIUS } from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.tsl.js';
import {
    createBlackHoleTranscendenceEnvironment,
    updateBlackHoleTranscendenceEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.js';
import { GREAT_HOLE_LOCK } from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.tsl.js';
import { GREAT_HOLE_ARRIVAL } from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-life.js';
import {
    GREAT_HOLE_HANDOVER,
    GREAT_HOLE_WHOLE,
    advanceGreatHoleGlide,
    createGreatHoleGlide,
    endGreatHoleGlide,
    greatHoleBeatsShown,
    greatHoleGlideLeft,
    greatHoleGlideSeconds,
    greatHolePlaceShown,
    greatHoleShownSettled,
    readGreatHoleMove,
    resetGreatHoleHandover,
    showGreatHoleBeats,
    showGreatHolePlace,
    startGreatHoleGlide,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-handover.js';
import { getChapterPathRange } from '../../src/rendering/odyssey/path-utils.js';
import { getChapterTransitionForChapter } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-profile.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';

beforeEach(() => resetGreatHoleHandover());

describe('the record of what is shown of the hole', () => {
    it('is the hole whole until chapter 6 shows its arrival, and again once it stops', () => {
        expect(greatHoleBeatsShown(10)).toBe(GREAT_HOLE_WHOLE);
        showGreatHoleBeats({ dark: 1, found: 0.6, fire: 0.25 }, 10);
        expect(greatHoleBeatsShown(10)).toMatchObject({ dark: 1, found: 0.6, fire: 0.25 });
        // Good on the frame it was written and the next (the manager's longest frame is 0.05 s).
        expect(greatHoleBeatsShown(10.05)).toMatchObject({ fire: 0.25 });
        expect(greatHoleBeatsShown(10.2)).toBe(GREAT_HOLE_WHOLE);
        // A clock that ran back (another manager) is not a fresh record.
        expect(greatHoleBeatsShown(9)).toBe(GREAT_HOLE_WHOLE);
        expect(greatHoleBeatsShown(Number.NaN)).toBe(GREAT_HOLE_WHOLE);
    });

    it('knows whether chapter 6 last showed the hole settled', () => {
        showGreatHoleBeats({ dark: 1, found: 1, fire: 1 }, 5);
        expect(greatHoleShownSettled(5)).toBe(false);
        showGreatHoleBeats({ dark: 1, found: 1, fire: 1 }, 5.03, true);
        expect(greatHoleShownSettled(5.06)).toBe(true);
        expect(greatHoleShownSettled(5.5)).toBe(false);
        // The next frame it plays again: no longer settled.
        showGreatHoleBeats({ dark: 1, found: 1, fire: 1 }, 5.06);
        expect(greatHoleShownSettled(5.06)).toBe(false);
    });

    it('holds where the hole stood and who drew it, for a frame', () => {
        expect(greatHolePlaceShown(1)).toBeNull();
        showGreatHolePlace(6, { x: 1, y: 2, z: 3 }, 40, 1);
        expect(greatHolePlaceShown(1.03)).toMatchObject({
            x: 1, y: 2, z: 3, radius: 40, by: 6,
        });
        expect(greatHolePlaceShown(1.5)).toBeNull();
    });
});

describe('what the journey\'s camera did (readGreatHoleMove)', () => {
    const live = { teleportCount: 4, settleCount: 2, inCloseUp: true };
    const cameraWith = (seen) => ({ userData: { ...seen } });

    it('reads no journey from a camera without one: the hole is shown settled', () => {
        expect(readGreatHoleMove({}, null, 0)).toEqual({ live: false, settles: true, moved: false });
        expect(readGreatHoleMove({}, cameraWith({}), 0)).toEqual({ live: false, settles: true, moved: false });
    });

    it('reads a player\'s move to an orb, a settled opening and a capture\'s jump, frame after frame', () => {
        const state = {};
        readGreatHoleMove(state, cameraWith(live), 1);
        expect(readGreatHoleMove(state, cameraWith(live), 1.03)).toEqual({ live: true, settles: false, moved: false });
        // The rail jumps with the eye in a close-up: a move, which plays out.
        expect(readGreatHoleMove(state, cameraWith({ ...live, teleportCount: 5 }), 1.06))
            .toEqual({ live: true, settles: false, moved: true });
        // The map opens on an orb.
        expect(readGreatHoleMove(state, cameraWith({ ...live, teleportCount: 6, settleCount: 3 }), 1.09))
            .toEqual({ live: true, settles: true, moved: false });
        // A capture parks the rail camera with no close-up, or asks outright (chapter 6 clears the ask).
        expect(readGreatHoleMove(state, cameraWith({ teleportCount: 7, settleCount: 3, inCloseUp: false }), 1.12).settles)
            .toBe(true);
        const asking = cameraWith({
            teleportCount: 7, settleCount: 3, inCloseUp: true, settleDeepSpace: true,
        });
        expect(readGreatHoleMove(state, asking, 1.15).settles).toBe(true);
        expect(asking.userData.settleDeepSpace).toBe(true);
    });

    it('reads no move from what it remembers when it has not been looking', () => {
        // A chapter is only updated while it is drawn. Chapter 7 comes into view on the very frame
        // of a move to orb 47: the counts it last saw are old, and they are not that move.
        const state = {};
        readGreatHoleMove(state, cameraWith(live), 1);
        const later = cameraWith({ teleportCount: 9, settleCount: 5, inCloseUp: true });
        expect(readGreatHoleMove(state, later, 30)).toEqual({ live: true, settles: false, moved: false });
        // Looking again from then on.
        expect(readGreatHoleMove(state, cameraWith({ teleportCount: 10, settleCount: 5, inCloseUp: true }), 30.03).moved)
            .toBe(true);
    });
});

describe('a glide from where the hole was shown', () => {
    const from = {
        x: 10, y: -4, z: 2, radius: 50,
    };
    const to = {
        x: 0, y: 0, z: 0, radius: 100,
    };

    it('starts where the hole was, ends at its own place exactly, eased at both ends', () => {
        const glide = createGreatHoleGlide();
        expect(greatHoleGlideLeft(glide)).toBe(0);
        startGreatHoleGlide(glide, from, to);
        expect(greatHoleGlideLeft(glide)).toBe(1);
        expect([glide.x, glide.y, glide.z]).toEqual([10, -4, 2]);
        // Its size by ratio: half-way it is the geometric mean of the two.
        expect(Math.exp(glide.grow)).toBeCloseTo(0.5, 12);
        const steps = [];
        let last = 1;
        for (let t = 0; t < GREAT_HOLE_HANDOVER.glideSeconds - 0.05; t += 0.1) {
            advanceGreatHoleGlide(glide, 0.1);
            const left = greatHoleGlideLeft(glide);
            expect(left).toBeLessThanOrEqual(last);
            steps.push(last - left);
            last = left;
        }
        expect(last).toBe(0);
        expect(steps[0]).toBeLessThan(Math.max(...steps) * 0.1);
        expect(steps[steps.length - 1]).toBeLessThan(Math.max(...steps) * 0.1);
        // Half the way at half the time.
        startGreatHoleGlide(glide, from, to, 2);
        advanceGreatHoleGlide(glide, 1);
        expect(greatHoleGlideLeft(glide)).toBeCloseTo(0.5, 12);
        endGreatHoleGlide(glide);
        expect(greatHoleGlideLeft(glide)).toBe(0);
    });

    it('takes the eye\'s own glide where the board gives it, within bounds', () => {
        const H = GREAT_HOLE_HANDOVER;
        expect(greatHoleGlideSeconds(null)).toBe(H.glideSeconds);
        expect(greatHoleGlideSeconds({ userData: { glideSeconds: 0 } })).toBe(H.glideSeconds);
        expect(greatHoleGlideSeconds({ userData: { glideSeconds: 1.9 } })).toBe(1.9);
        expect(greatHoleGlideSeconds({ userData: { glideSeconds: 0.1 } })).toBe(H.glideLeast);
        expect(greatHoleGlideSeconds({ userData: { glideSeconds: 30 } })).toBe(H.glideMost);
    });
});

describe('on the two real chapters', () => {
    const setUp = () => {
        const rig = createOdysseyCameraRig();
        const six = createCosmicExpanseEnvironment({ particleCount: 200 });
        const range = getChapterPathRange(6, { raw: true });
        six.position.set(range.center.x, range.center.y, range.center.z);
        six.userData.yStart = range.start.y;
        six.userData.yEnd = range.end.y;
        six.userData.chapterOpacity = 1;
        const seven = createBlackHoleTranscendenceEnvironment({ particleCount: 200 });
        const seam = getChapterTransitionForChapter(6)?.seamWidth ?? 0.0222;
        const omen = six.userData.blackHole;
        const hole = seven.userData.distantHole;
        let time = 100;
        const world = new THREE.Vector3();
        /** One frame of the journey at progress `p`: each chapter is updated while it is drawn. */
        const frame = (p, seconds, seen) => {
            time += seconds;
            const cam = rig.poseAt(p);
            Object.keys(cam.userData).forEach((key) => { delete cam.userData[key]; });
            Object.assign(cam.userData, seen);
            const drawsSix = p <= rig.cp[6] + seam;
            const drawsSeven = p >= rig.cp[6] - seam;
            if (drawsSix) updateCosmicExpanseEnvironment(six, seconds, time, cam, p);
            if (drawsSeven) updateBlackHoleTranscendenceEnvironment(seven, seconds, time, cam, p);
            const bySeven = drawsSeven && hole.userData.horizon.visible;
            const lens = bySeven ? hole.userData.lens : omen.userData.lens;
            const shadow = bySeven ? hole.userData.horizon : omen.userData.shadow;
            return {
                by: bySeven ? 7 : 6,
                place: bySeven
                    ? world.copy(hole.position).add(seven.position).clone()
                    : world.copy(omen.position).add(six.position).clone(),
                radius: bySeven
                    ? GREAT_HOLE_LOCK.shadowRadius * seven.userData.heroScale
                    : OMEN_SHADOW_RADIUS * omen.scale.x,
                open: shadow.scale.x,
                lit: lens.mesh.visible,
                front: lens.uniforms.fireFront.value,
                ringFire: lens.uniforms.ringFire.value,
                starlight: lens.uniforms.starlight.value,
                omenShadow: omen.userData.shadow.visible,
            };
        };
        return {
            rig, six, seven, frame,
        };
    };
    const live = { teleportCount: 1, settleCount: 1, inCloseUp: true };
    const settled = { ...live, settleDeepSpace: true };
    const moved = { ...live, teleportCount: 2 };

    it('the seam is where this suite thinks it is: orbs 46 and 47 stand either side of the swap', () => {
        const { rig } = setUp();
        const handoff = resolveOmenHandoffWindow(rig.cp);
        expect(rig.parkOf(46)).toBeLessThan(handoff.end);
        expect(rig.parkOf(47)).toBeGreaterThan(handoff.end);
        expect(rig.parkOf(48)).toBeLessThan(rig.cp[6]);
    });

    it('a move from orb 43 to orb 47: chapter 7\'s hole takes over as the omen stood, lit as far, and goes on from there', () => {
        const { rig, frame } = setUp();
        const there = frame(rig.parkOf(47), 0.016, settled);
        expect(there.by).toBe(7);
        expect(there.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        const from = frame(rig.parkOf(43), 0.016, settled);
        expect(from.by).toBe(6);
        // Still catching fire at orb 43, and smaller. (It hangs toward one place now,
        // odyssey-great-hole-place.js, so it is no longer elsewhere on the sky as it was riding the
        // path: what is left to glide is its distance from the eye, a few units, and its size.)
        expect(from.front).toBeLessThan(GREAT_HOLE_ARRIVAL.frontTo - 5);
        expect(from.radius).toBeLessThan(there.radius * 0.9);
        expect(from.place.distanceTo(there.place)).toBeGreaterThan(1);

        // The move: the rail jumps past the seam in one frame.
        const first = frame(rig.parkOf(47), 0.016, moved);
        expect(first.by).toBe(7);
        expect(first.omenShadow).toBe(false);
        // The same hole: where the omen stood, its size, and as far alight (a frame's worth on).
        expect(first.place.distanceTo(from.place)).toBeLessThan(1e-6);
        expect(first.radius).toBeCloseTo(from.radius, 6);
        expect(first.lit).toBe(true);
        expect(first.front - from.front).toBeGreaterThanOrEqual(0);
        expect(first.front - from.front).toBeLessThan(0.1);
        expect(first.ringFire).toBe(1);
        expect(first.open).toBe(1);

        // It glides to its own place and size, and the fire runs on outward, a little each frame.
        let last = first;
        for (let t = 0; t < 12; t += 0.05) {
            const now = frame(rig.parkOf(47), 0.05, moved);
            expect(now.by).toBe(7);
            expect(now.front).toBeGreaterThanOrEqual(last.front);
            expect(now.front - last.front).toBeLessThan(0.25);
            expect(now.place.distanceTo(last.place)).toBeLessThan(from.place.distanceTo(there.place) * 0.12);
            expect(Math.abs(now.radius - last.radius)).toBeLessThan(Math.abs(there.radius - from.radius) * 0.12);
            last = now;
        }
        expect(last.place.distanceTo(there.place)).toBeLessThan(1e-6);
        expect(last.radius).toBeCloseTo(there.radius, 9);
        expect(last.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
    });

    it('a move back from orb 48 to orb 46: the omen takes over where chapter 7\'s hole stood', () => {
        const { rig, frame } = setUp();
        const there = frame(rig.parkOf(46), 0.016, settled);
        const from = frame(rig.parkOf(48), 0.016, settled);
        expect([there.by, from.by]).toEqual([6, 7]);
        const first = frame(rig.parkOf(46), 0.016, moved);
        expect(first.by).toBe(6);
        expect(first.place.distanceTo(from.place)).toBeLessThan(1e-6);
        expect(first.radius).toBeCloseTo(from.radius, 6);
        expect(first.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        let last = first;
        for (let t = 0; t < GREAT_HOLE_HANDOVER.glideSeconds + 0.05; t += 0.05) last = frame(rig.parkOf(46), 0.05, moved);
        expect(last.place.distanceTo(there.place)).toBeLessThan(1e-6);
        expect(last.radius).toBeCloseTo(there.radius, 9);
    });

    it('a move between orbs 47 and 48: chapter 7\'s hole glides, it does not step', () => {
        const { rig, frame } = setUp();
        const there = frame(rig.parkOf(48), 0.016, settled);
        const from = frame(rig.parkOf(47), 0.016, settled);
        expect(there.radius).not.toBeCloseTo(from.radius, 3);
        const first = frame(rig.parkOf(48), 0.016, moved);
        expect(first.place.distanceTo(from.place)).toBeLessThan(1e-6);
        expect(first.radius).toBeCloseTo(from.radius, 6);
        let last = first;
        for (let t = 0; t < GREAT_HOLE_HANDOVER.glideSeconds + 0.05; t += 0.05) last = frame(rig.parkOf(48), 0.05, moved);
        expect(last.place.distanceTo(there.place)).toBeLessThan(1e-6);
        expect(last.radius).toBeCloseTo(there.radius, 9);
    });

    it('a move from orb 38 to orb 47: chapter 7\'s hole is still in the dark, and arrives as the omen would have', () => {
        const { rig, frame } = setUp();
        const from = frame(rig.parkOf(38), 0.016, settled);
        expect(from.lit).toBe(false);
        const first = frame(rig.parkOf(47), 0.016, moved);
        expect(first.by).toBe(7);
        // No light yet, and its shadow has barely begun to open.
        expect(first.lit).toBe(false);
        expect(first.open).toBeLessThan(0.1);
        // The shadow opens, then the starlight finds it, then it catches fire: in that order, each
        // a little per frame, to the hole whole.
        let last = first;
        let found = false;
        for (let t = 0; t < 60; t += 0.1) {
            const now = frame(rig.parkOf(47), 0.1, moved);
            expect(now.open).toBeGreaterThanOrEqual(last.open);
            expect(now.open - last.open).toBeLessThan(0.1);
            expect(now.front - last.front).toBeLessThan(0.45);
            if (now.starlight > 0) {
                found = true;
                expect(now.open).toBeGreaterThan(0.6);
            }
            if (now.front > GREAT_HOLE_ARRIVAL.frontFrom + 0.01) expect(found).toBe(true);
            last = now;
        }
        expect(found).toBe(true);
        expect(last.open).toBe(1);
        expect(last.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        expect(last.starlight).toBe(0);
    });

    it('where the journey is shown settled, or there is none, chapter 7\'s hole is whole at its own place', () => {
        const { rig, frame } = setUp();
        frame(rig.parkOf(43), 0.016, settled);
        // The map opens on orb 47 (one more settled opening).
        const opened = frame(rig.parkOf(47), 0.016, { ...live, settleCount: 2 });
        expect(opened.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        expect(opened.open).toBe(1);
        const again = frame(rig.parkOf(47), 0.016, { ...live, settleCount: 2 });
        expect(again.place.distanceTo(opened.place)).toBeLessThan(1e-6);
        // No journey's camera at all (a headless caller): whole, whatever chapter 6 last showed.
        frame(rig.parkOf(43), 0.016, settled);
        const headless = frame(rig.parkOf(47), 0.016, {});
        expect(headless.front).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        expect(headless.ringFire).toBe(1);
        expect(headless.starlight).toBe(0);
        expect(headless.open).toBe(1);
    });

    it('a ride into the mouth that came too fast: the shadow opens in time, and its light is not hurried', () => {
        const { rig, six, frame } = setUp();
        // Riding (no close-up, no jump) from where nothing of the hole has arrived yet.
        const riding = { teleportCount: 1, settleCount: 1, inCloseUp: false };
        frame(rig.parkOf(38), 0.016, { ...riding, settleDeepSpace: true });
        const atTheMouth = rig.cp[6] - 0.002;
        let last = frame(rig.parkOf(48), 0.03, riding);
        expect(six.userData.omenArrival.shadow).toBeLessThan(0.05);
        const fireBefore = six.userData.deepSpaceBeats.hole;
        // One frame later the rail is at the mouth. The shadow does not open in that frame...
        last = frame(atTheMouth, 0.03, riding);
        expect(last.open).toBeLessThan(0.5);
        // ...but over OMEN_MOUTH_OPEN_SECONDS, a little per frame.
        for (let t = 0; t < OMEN_MOUTH_OPEN_SECONDS + 0.06; t += 0.03) {
            const now = frame(atTheMouth, 0.03, riding);
            expect(now.open).toBeGreaterThanOrEqual(last.open);
            expect(now.open - last.open).toBeLessThan(0.35);
            last = now;
        }
        expect(last.open).toBe(1);
        // The fire kept its own pace through all of it.
        const seconds = 0.06 + OMEN_MOUTH_OPEN_SECONDS + 0.09;
        expect(six.userData.deepSpaceBeats.hole - fireBefore).toBeLessThanOrEqual((seconds / DEEP_SPACE_PACE.hole.up) + 1e-9);
        expect(last.front).toBeLessThan(GREAT_HOLE_ARRIVAL.frontFrom + 2);
    });
});
