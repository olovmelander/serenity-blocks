/**
 * A GLIDE TO AN ORB STARTS WITHOUT A JOLT (2026-12-06, docs/ODYSSEY_INTO_SPACE_2026-10.md section
 * 12). Measured in the real game while auditing the black hole's arrival: on the frame an orb was
 * chosen, the eye lost its whole breathing offset (0.4-0.6 u) and its up snapped to the new orb's.
 * A close-up looks at an orb a dozen units away, so the view swung about 3 degrees and rolled 1.5
 * in that one frame, and everything far (the hole, the giant) stepped ~3 % of the frame's width.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BREATH_RELEASE_SECONDS, OdysseyCameraController } from './OdysseyCameraController.js';
import { getLevelRegistry } from '../../core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve } from './path-utils.js';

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

/** Run `fn` on a clock the test steps itself: `tick()` is one 60 Hz frame of the controller. */
function onSteppedClock(controller, fn) {
    const realNow = performance.now.bind(performance);
    let now = realNow();
    performance.now = () => now;
    const tick = () => {
        now += 1000 / 60;
        controller.update(1 / 60);
    };
    try {
        return fn(tick);
    } finally {
        performance.now = realNow;
    }
}

/** The board's move to an orb in its own chapter: the rail jumps, the eye glides to the close-up. */
function moveToOrb(controller, progress, duration) {
    controller.setCurrentPosition(progress);
    return controller.focusOnNode(getOdysseyPathCurve().getPointAt(progress), duration);
}

const angleDeg = (a, b) => THREE.MathUtils.radToDeg(a.clone().normalize().angleTo(b.clone().normalize()));

describe('a glide to an orb starts without a jolt', () => {
    it('lets the breathing offset go over BREATH_RELEASE_SECONDS instead of dropping it in a frame', () => {
        const { controller, camera, layout } = createRealPathController(0.8);
        const from = layout.chapterPositions[5] + 0.06;
        onSteppedClock(controller, (tick) => {
            // In a close-up, breathing: the envelope has built up.
            moveToOrb(controller, from, 0);
            for (let i = 0; i < 360; i += 1) tick();
            expect(controller.mode).toBe('focus');
            const breath = controller._breathOffset.length();
            expect(breath).toBeGreaterThan(0.1);
            let steady = 0;
            let last = camera.position.clone();
            for (let i = 0; i < 20; i += 1) {
                tick();
                steady = Math.max(steady, camera.position.distanceTo(last));
                last = camera.position.clone();
            }
            // The move. Its first frame steps no more than the breathing itself did: the eye used
            // to lose the whole offset here.
            const held = controller._breathOffset.length();
            moveToOrb(controller, from + 0.009, 1400);
            tick();
            const first = camera.position.distanceTo(last);
            expect(first).toBeLessThan(Math.max(steady * 3, 0.02));
            expect(first).toBeLessThan(held * 0.2);
            // It lets go smoothly, and is gone once the release is over.
            let before = controller._breathOffset.length();
            const frames = Math.ceil(BREATH_RELEASE_SECONDS * 60);
            for (let i = 0; i < frames; i += 1) {
                tick();
                const now = controller._breathApplied ? controller._breathOffset.length() : 0;
                expect(now).toBeLessThanOrEqual(before + 1e-9);
                expect(before - now).toBeLessThan(held * 0.06);
                before = now;
            }
            expect(before).toBe(0);
            expect(controller.isAnimating).toBe(true);
        });
    });

    it('never puts back an offset the eye did not have (the free camera, a plunge)', () => {
        const { controller, camera } = createRealPathController(0.5);
        onSteppedClock(controller, (tick) => {
            controller.setCurrentPosition(0.5);
            for (let i = 0; i < 240; i += 1) tick();
            // A cut into a close-up whose first frames have no breath applied yet...
            moveToOrb(controller, 0.5, 0);
            controller._breathOffset.set(5, 5, 5);
            controller._breathApplied = false;
            // ...then a glide: the stale offset must not come back.
            const start = controller._restingPosition(new THREE.Vector3());
            moveToOrb(controller, 0.505, 1400);
            tick();
            expect(camera.position.distanceTo(start)).toBeLessThan(0.5);
        });
    });

    it('brings the up round over the glide, and a cut still takes it at once', () => {
        const { controller, camera, layout } = createRealPathController(0.927);
        // Two places whose ups differ widely: inside the fold, and the city's first stretch.
        const fold = 0.927;
        const city = layout.chapterPositions[7] + 0.025;
        // (The follow frame's up at a place depends on the framing the controller has snapped to
        // there, so each is read where the eye stands.)
        const upHere = () => controller.computeFollowFrame(controller.currentPosition).normal.clone();
        onSteppedClock(controller, (tick) => {
            moveToOrb(controller, fold, 0);
            for (let i = 0; i < 3; i += 1) tick();
            const foldUp = camera.up.clone();
            expect(angleDeg(foldUp, upHere())).toBeLessThan(1e-3);
            // The glide: on its first frame the up has barely moved (it used to be the city's).
            moveToOrb(controller, city, 1000);
            tick();
            const turn = angleDeg(foldUp, upHere());
            expect(turn).toBeGreaterThan(20);
            expect(angleDeg(camera.up, foldUp)).toBeLessThan(turn * 0.01);
            let last = camera.up.clone();
            let most = 0;
            for (let i = 0; i < 70; i += 1) {
                tick();
                most = Math.max(most, angleDeg(camera.up, last));
                last = camera.up.clone();
            }
            // Never more than a twentieth of the way in a frame, and on the city's up at the end.
            expect(most).toBeLessThan(turn * 0.05);
            expect(angleDeg(camera.up, upHere())).toBeLessThan(1e-3);
            // A cut (reduced motion, a zero-length trip): at once.
            moveToOrb(controller, fold, 0);
            tick();
            expect(angleDeg(camera.up, upHere())).toBeLessThan(1e-3);
            expect(angleDeg(camera.up, foldUp)).toBeLessThan(1e-3);
        });
    });
});
