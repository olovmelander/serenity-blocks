import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ARRIVAL_SHOT, JOURNEY_END_RISE, OdysseyCameraController } from './OdysseyCameraController.js';
import { getLevelRegistry } from '../../core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve } from './path-utils.js';
import { getCameraProfileForChapter } from './chapter-environments/shared/chapter-profile.js';

function createRealPathController(startPosition) {
    const layout = getLevelRegistry().getPresentationLayout();
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 4000);
    const controller = new OdysseyCameraController(camera, getOdysseyPathCurve(), {
        levelPositions: layout.levelPositions,
        chapterPositions: layout.chapterPositions,
        startPosition,
        idleAutoDrift: false,
    });
    return { controller, camera, layout };
}

describe('OdysseyCameraController cinematic language (2026-10)', () => {
    it('breathes with a visible, camera-relative offset that never accumulates', () => {
        const { controller, camera } = createRealPathController(0.5);
        controller.setCurrentPosition(0.5);
        controller.update(1 / 60);
        const offsets = [];
        for (let frame = 0; frame < 60 * 20; frame += 1) {
            controller.update(1 / 60);
            // Un-breathed pose = the follow pose the controller would hold without breathing.
            const { camPos } = controller.computeFollowFrame(controller.currentPosition);
            offsets.push(camera.position.distanceTo(camPos));
        }
        const peak = Math.max(...offsets);
        // The old world-axis sway left ~0.05 u after the follow lerp. Now it is felt...
        expect(peak).toBeGreaterThan(0.15);
        // ...but never seasick, and it does not drift away (no accumulation).
        expect(peak).toBeLessThan(controller.directorCamera.followDistance * 0.04);
        expect(offsets[offsets.length - 1]).toBeLessThan(peak + 1e-6);
    });

    it('pulses the FOV as ONE hump from the current FOV, and a restart never snaps', () => {
        const { controller, camera } = createRealPathController(0.5);
        controller.setCurrentPosition(0.5);
        controller.update(1 / 60);
        const base = controller._resolveBaseFov();
        camera.fov = base;
        const realNow = performance.now.bind(performance);
        let now = realNow();
        performance.now = () => now;
        try {
            controller.triggerFovPulse('expand', { amount: 6, duration: 1.5 });
            const samples = [];
            for (let i = 0; i <= 150; i += 1) {
                now += 10;
                controller.updateFovPulse();
                samples.push(camera.fov);
            }
            // Count local maxima above the base: exactly one hump.
            let humps = 0;
            for (let i = 1; i < samples.length - 1; i += 1) {
                if (samples[i] > samples[i - 1] && samples[i] >= samples[i + 1] && samples[i] > base + 0.5) humps += 1;
            }
            expect(humps).toBe(1);
            expect(Math.max(...samples)).toBeCloseTo(base + 6, 0);
            expect(samples[samples.length - 1]).toBeCloseTo(base, 3);

            // Restart mid-hump: the first frame continues from the current FOV.
            controller.triggerFovPulse('expand', { amount: 6, duration: 1.5 });
            now += 10;
            controller.updateFovPulse();
            const before = camera.fov;
            now += 400;
            controller.triggerFovPulse('expand', { amount: 6, duration: 1.5 });
            now += 5;
            controller.updateFovPulse();
            expect(Math.abs(camera.fov - before)).toBeLessThan(2.5);
        } finally {
            performance.now = realNow;
        }
    });

    it('holds an arrival shot at the journey end: orbit, spire on the right third, node in frame', () => {
        const { controller, camera } = createRealPathController(1);
        // The finale's real act camera (followDistance 36, FOV 64 + the crane's +6).
        controller.setDirectorState({ camera: getCameraProfileForChapter(8) });
        controller.setCurrentPosition(1);
        controller.update(1 / 60);
        const restPos = camera.position.clone();
        for (let i = 0; i < 60 * (ARRIVAL_SHOT.orbitSeconds + 4); i += 1) {
            controller.update(1 / 60);
        }
        camera.updateMatrixWorld(true);
        expect(controller._arrivalWeight).toBeGreaterThan(0.95);
        expect(camera.position.distanceTo(restPos)).toBeGreaterThan(5);

        const stage = controller._getStageFrame();
        const hero = controller._resolveArrivalHero(stage).clone().project(camera);
        const node = controller.getPathDataAt(1).position.clone().project(camera);
        expect(hero.x).toBeGreaterThan(0.18);
        expect(hero.x).toBeLessThan(0.45);
        expect(Math.abs(node.x)).toBeLessThan(0.9);
        expect(node.y).toBeGreaterThan(-1);

        // Scrolling back past the shot's start releases it. (The wheel is slower since the 2026-12-07
        // audit, scrollSpeed 0.072: a scroll of -0.2 now stays inside the last 0.3 %, where the shot
        // still holds.)
        controller.scroll(-0.4);
        for (let i = 0; i < 60; i += 1) controller.update(1 / 60);
        expect(controller._arrivalWeight).toBeLessThan(0.2);
    });
    it('releases the arrival shot smoothly: travel starts without a one-frame camera jump', () => {
        // Pre-merge review: the orbit clock was reset on the first non-resting frame, so the
        // 24-degree orbit and the push-in dropped out in one frame (~16 u eye pop).
        const { controller, camera } = createRealPathController(1);
        controller.setDirectorState({ camera: getCameraProfileForChapter(8) });
        controller.setCurrentPosition(1);
        for (let i = 0; i < 60 * (ARRIVAL_SHOT.orbitSeconds + 4); i += 1) controller.update(1 / 60);
        expect(controller._arrivalWeight).toBeGreaterThan(0.95);
        const before = camera.position.clone();
        controller.travelToPosition(0.98, 2000);
        controller.update(1 / 60);
        expect(camera.position.distanceTo(before)).toBeLessThan(2);
    });

    it('rises over the roofs at the end only once the whole journey is done, spire still framed', () => {
        // THE RISE (JOURNEY_END_RISE): the arrival shot cranes up along the city's up.
        const settle = (complete, rise = true) => {
            const { controller, camera } = createRealPathController(1);
            controller.setDirectorState({ camera: getCameraProfileForChapter(8) });
            controller.journeyComplete = complete;
            controller.journeyEndRise = rise;
            controller.setCurrentPosition(1);
            for (let i = 0; i < 60 * (ARRIVAL_SHOT.orbitSeconds + 4); i += 1) controller.update(1 / 60);
            camera.updateMatrixWorld(true);
            return { controller, camera };
        };
        const street = settle(false);
        const done = settle(true);
        const stage = done.controller._getStageFrame();
        const up = stage.up.clone().normalize();
        const lifted = done.camera.position.clone().sub(street.camera.position).dot(up);
        expect(lifted).toBeGreaterThan(JOURNEY_END_RISE.height * 0.9);
        expect(lifted).toBeLessThan(JOURNEY_END_RISE.height * 1.1);
        // The Low tiers keep the street (their narrow city shows its edges from up there).
        const low = settle(true, false);
        expect(low.camera.position.clone().sub(street.camera.position).dot(up)).toBeLessThan(1);
        // From up there the spire is still in the frame, a little right of centre.
        const hero = done.controller._resolveArrivalHero(stage).clone().project(done.camera);
        expect(hero.x).toBeGreaterThan(0.05);
        expect(hero.x).toBeLessThan(0.6);
        expect(Math.abs(hero.y)).toBeLessThan(0.9);
        // ...and travel takes it back down without a jump.
        const before = done.camera.position.clone();
        done.controller.travelToPosition(0.98, 2000);
        done.controller.update(1 / 60);
        expect(done.camera.position.distanceTo(before)).toBeLessThan(2.5);
    });

    it('eases breathing back in after a focus zoom instead of resuming at full amplitude', () => {
        // Pre-merge review: the end of every focus/level-entry zoom switched breathing on at full
        // strength - a 0.4-0.6 u one-frame twitch. The envelope restarts at 0 and builds over ~2 s.
        const { controller, camera } = createRealPathController(0.5);
        controller.setCurrentPosition(0.5);
        for (let i = 0; i < 120; i += 1) controller.update(1 / 60);
        const nodePos = controller.getPathDataAt(0.5).position.clone();
        const realNow = performance.now.bind(performance);
        let now = realNow();
        performance.now = () => now;
        try {
            controller.focusOnNode(nodePos, 300);
            let last = camera.position.clone();
            let worstStep = 0;
            let settledStep = 0;
            for (let i = 0; i < 90; i += 1) {
                now += 1000 / 60;
                controller.update(1 / 60);
                const step = camera.position.distanceTo(last);
                last = camera.position.clone();
                if (i > 25) worstStep = Math.max(worstStep, step); // after the 300 ms zoom lands
                if (i === 89) settledStep = step;
            }
            // No frame after the hand-back jumps far beyond the steady per-frame breath motion.
            expect(worstStep).toBeLessThan(Math.max(0.25, settledStep * 6));
            expect(controller._breathWeight).toBeGreaterThan(0);
            expect(controller._breathWeight).toBeLessThan(1);
        } finally {
            performance.now = realNow;
        }
    });

    it('lands a return focus on the path lens, and the wheel takes a settled focus back to the path', () => {
        // Audit 2026-10-18: a return from a level focused its orb at the entry zoom's FOV 42 and
        // stayed there; the wheel moved only the target, so the map sat frozen on the orb.
        const { controller, camera } = createRealPathController(0.1);
        controller.setCurrentPosition(0.1);
        for (let i = 0; i < 30; i += 1) controller.update(1 / 60);
        const base = controller._resolveBaseFov();
        camera.fov = 42;
        camera.updateProjectionMatrix();
        const realNow = performance.now.bind(performance);
        let now = realNow();
        performance.now = () => now;
        try {
            controller.focusOnNode(controller.getPathDataAt(0.1).position.clone(), 300);
            for (let i = 0; i < 40; i += 1) {
                now += 1000 / 60;
                controller.update(1 / 60);
            }
            expect(controller.mode).toBe('focus');
            expect(controller.isAnimating).toBe(false);
            expect(camera.fov).toBeCloseTo(base, 3);

            controller.scroll(0.5);
            expect(controller.mode).toBe('follow');
            for (let i = 0; i < 240; i += 1) {
                now += 1000 / 60;
                controller.update(1 / 60);
            }
            expect(controller.currentPosition).toBeGreaterThan(0.11);
            expect(Math.abs(controller.travelModel.inputVelocity)).toBeLessThan(1e-3);
        } finally {
            performance.now = realNow;
        }
    });
});

describe('a close-up after a cut (deep chapters audit, 2026-11-25)', () => {
    /** The angle (deg) between two directions. */
    const angleDeg = (a, b) => THREE.MathUtils.radToDeg(a.clone().normalize().angleTo(b.clone().normalize()));
    /** Park the camera on an orb the way the board does: a cut along the rail, then a close-up. */
    const cutToOrb = (controller, progress, chapterId) => {
        controller.travelToPosition(progress, 0);
        const node = getOdysseyPathCurve().getPointAt(progress);
        const up = controller.getSceneUp(chapterId);
        const ahead = getOdysseyPathCurve().getPointAt(Math.min(1, progress + 0.004));
        const behind = getOdysseyPathCurve().getPointAt(Math.max(0, progress - 0.004));
        const along = new THREE.Vector3().subVectors(ahead, behind);
        along.addScaledVector(up, -0.6 * along.dot(up)).normalize();
        controller.focusOnNode(node, 0, { viewDir: along, up });
        for (let i = 0; i < 3; i += 1) controller.update(1 / 60);
    };

    it('stands the city\'s close-up on the city\'s up, however the eye arrived', () => {
        // The audit's probe: orb 58 reached from chapter 7 by a cut (reduced motion cuts every
        // trip) kept the fold's up and rolled the city ~70 degrees; reached on the city's own
        // rail it stood level. Both must stand on the stage's up.
        const { controller, camera, layout } = createRealPathController(0.927);
        controller.update(1 / 60);
        cutToOrb(controller, 0.927, 7);
        const city = layout.chapterPositions[7] + 0.025;
        cutToOrb(controller, city, 8);
        expect(angleDeg(camera.up, controller.getSceneUp(8))).toBeLessThan(5);
        // ...and the same once arrived from within the city (the ride's result).
        cutToOrb(controller, city + 0.007, 8);
        cutToOrb(controller, city, 8);
        expect(angleDeg(camera.up, controller.getSceneUp(8))).toBeLessThan(5);
    });
});

describe('the city\'s door (deep chapters audit, 2026-11-25)', () => {
    it('keeps the rail behind the followed point under the eye where it drops into the city', () => {
        const { controller, layout } = createRealPathController(0.96);
        const curve = getOdysseyPathCurve();
        const start = layout.chapterPositions[7];
        for (let p = start - 0.004; p <= start + 0.015; p += 0.001) {
            controller.setCurrentPosition(p);
            controller._framingInitialized = false;
            controller.update(1 / 60);
            const frame = controller.computeFollowFrame(p);
            const eye = frame.camPos.clone();
            const up = frame.normal.clone();
            const point = curve.getPointAt(Math.min(1, p));
            // The rail near the lens (within 15 u in front of it) lies under the eye, not across
            // the top of the frame (it rose ~1.5 u over the eye before, at p 0.965-0.967).
            const toPoint = point.clone().sub(eye).normalize();
            for (let k = 1; k <= 40; k += 1) {
                const q = curve.getPointAt(Math.max(0, p - (k * 0.0005)));
                const ahead = q.clone().sub(eye).dot(toPoint);
                if (ahead <= 0) break; // behind the lens: not in the picture
                if (ahead < 15) expect(q.clone().sub(eye).dot(up)).toBeLessThan(-1);
            }
        }
    });
});
