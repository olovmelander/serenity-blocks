// THE HOLE HOLDS STILL UNDER THE LOOK AROUND (2026-12-07). Olov: "As we drift towards the black
// hole it like moves to the right towards the gas giant and kind locks, that looks very strange.
// I want it to appear and feel stable." From the 6->7 lock on, the black hole is seated on the
// camera's basis (GREAT_HOLE_LOCK), and that basis carried the mouse's look around: with the
// pointer to the right the view turned right, the rail slid left on the screen, and the lock
// slid the hole off the rail's end onto the middle of the turned view (~0.49 of the half-frame
// at 950 x 1024), toward the giant, and held it there. The hole now seats on the view without the
// look around (OdysseyCameraController.getAimCamera, published as `userData.aimCamera`).
// The same day: "the black hole still moves around a bit while we drift towards it, and it also
// have som kind of small reshape at one certain point". The aim leaves the breathing's sway and
// roll out too (the hole swayed 0.2-0.4 deg against the stars every few seconds), chapter 7's hole
// no longer precesses by the clock (its disk turned ~1 deg in the frame it took over), and its gas
// turns on the clock chapter 6's did (the disk's whole pattern changed in that frame), and the
// post's bend of the sky round the hole goes on through the swap (it fell from 0.45 to nothing).
import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { OdysseyCameraController } from '../../src/rendering/odyssey/OdysseyCameraController.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve } from '../../src/rendering/odyssey/path-utils.js';
import {
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    createBlackHoleTranscendenceEnvironment,
    greatHoleLensCarry,
    resolveCloseUpLockCamera,
    resolveFallLockCamera,
    updateBlackHoleTranscendenceEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.js';
import {
    resolveHeroSeatCamera,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.tsl.js';
import {
    GREAT_HOLE_DISK_MOTION,
    createGreatHoleLensSteps,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-lens.tsl.js';
import { GREAT_HOLE_INNER_ORBIT_SECONDS } from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-life.js';
import { runChapterSteps } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-build-steps.js';
import { OMEN_LENS } from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-handover.js';
import { OdysseyTslPipeline } from '../../src/rendering/odyssey/odyssey-post/odyssey-tsl-pipeline.js';
import { staggeredIncoming } from '../../src/rendering/odyssey/transitions/odyssey-seam-schedule.js';

const layout = getLevelRegistry().getPresentationLayout();
const { chapterPositions } = layout;

function rig(startPosition, aspect = 16 / 9) {
    const camera = new THREE.PerspectiveCamera(64, aspect, 0.1, 40000);
    const controller = new OdysseyCameraController(camera, getOdysseyPathCurve(), {
        levelPositions: layout.levelPositions,
        chapterPositions,
        startPosition,
        idleAutoDrift: false,
    });
    controller.setFollowMode({ position: startPosition, direct: true });
    return { camera, controller };
}

/** The breathing off: no sway, bob, surge or roll. */
function stillBreath(controller) {
    Object.assign(controller.cinematicConfig, {
        swayEnabled: false, bobEnabled: false, rollEnabled: false, surgeAmplitude: 0,
    });
}

/** The progress `share` of the way through chapter 6. */
function inChapter6(share) {
    return chapterPositions[5] + ((chapterPositions[6] - chapterPositions[5]) * share);
}

const forwardOf = (camera) => camera.getWorldDirection(new THREE.Vector3());
const angleDeg = (a, b) => THREE.MathUtils.radToDeg(a.angleTo(b));

describe('the view without the look around', () => {
    it('is null while the pointer rests in the middle and nothing breathes', () => {
        const { controller } = rig(0.3);
        stillBreath(controller);
        for (let k = 0; k < 60; k += 1) controller.update(1 / 60);
        expect(controller.getAimCamera()).toBeNull();
    });

    it("leaves the breathing's sway and roll out of the aim", () => {
        const p = inChapter6(0.5);
        const breathing = rig(p);
        const still = rig(p);
        stillBreath(still.controller);
        // Long enough for the breathing's envelope to be all the way in; sampled along the way.
        let swayed = 0;
        let off = 0;
        for (let k = 0; k < 600; k += 1) {
            breathing.controller.update(1 / 60);
            still.controller.update(1 / 60);
            if (k < 300 || k % 10) continue;
            const aim = breathing.controller.getAimCamera();
            expect(aim).not.toBeNull();
            swayed = Math.max(swayed, breathing.camera.quaternion.angleTo(still.camera.quaternion));
            off = Math.max(off, aim.quaternion.angleTo(still.camera.quaternion));
            expect(aim.position.distanceTo(breathing.camera.position)).toBeLessThan(1e-9);
        }
        // The breathing turns the render camera; the aim stays on the view without it.
        expect(THREE.MathUtils.radToDeg(swayed)).toBeGreaterThan(0.05);
        expect(THREE.MathUtils.radToDeg(off)).toBeLessThan(1e-3);
    });

    it('keeps the aim the camera had before the pointer moved, at the live eye', () => {
        const { camera, controller } = rig(0.3);
        stillBreath(controller);
        for (let k = 0; k < 120; k += 1) controller.update(1 / 60);
        const rest = forwardOf(camera);
        controller.setLookPointer(1, 0.6);
        for (let k = 0; k < 240; k += 1) controller.update(1 / 60);
        const aim = controller.getAimCamera();
        expect(aim).not.toBeNull();
        // The render camera turned toward the pointer; the aim did not.
        expect(angleDeg(forwardOf(camera), rest)).toBeGreaterThan(10);
        expect(angleDeg(forwardOf(aim), rest)).toBeLessThan(0.05);
        expect(aim.position.distanceTo(camera.position)).toBeLessThan(1e-9);
        expect(aim.fov).toBe(camera.fov);
        expect(aim.aspect).toBe(camera.aspect);
    });
});

describe('the hole seats on the view without the look around', () => {
    const looked = () => {
        const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 9000);
        camera.position.set(10, 700, -40);
        camera.lookAt(10, 700, -1040);
        camera.updateMatrixWorld(true);
        const aim = camera.clone();
        camera.rotateY(-0.25); // the pointer to the right
        camera.updateMatrixWorld(true);
        camera.userData.aimCamera = aim;
        return { camera, aim };
    };

    it('prefers a held free look, then the aim, then the render camera', () => {
        const { camera, aim } = looked();
        expect(resolveHeroSeatCamera(camera)).toBe(aim);
        const held = camera.clone();
        camera.userData.heroCamera = held;
        expect(resolveHeroSeatCamera(camera)).toBe(held);
        const plain = new THREE.PerspectiveCamera();
        expect(resolveHeroSeatCamera(plain)).toBe(plain);
    });

    it('holds the fall lock on the aim until the window opens onto the gaze', () => {
        const { camera, aim } = looked();
        expect(resolveFallLockCamera(camera, 0)).toBe(aim);
        expect(resolveFallLockCamera(camera, 1)).toBe(camera);
        const halfway = resolveFallLockCamera(camera, 0.5);
        expect(halfway.quaternion.angleTo(aim.quaternion)).toBeCloseTo(0.125, 6);
    });

    it("eases a close-up's lock from the aim, and hands it back where the fall lock is", () => {
        const { camera, aim } = looked();
        const rail = aim.clone();
        rail.rotateX(0.2);
        rail.updateMatrixWorld(true);
        camera.userData.railCamera = rail;
        camera.userData.closeUp = 0.5;
        const half = resolveCloseUpLockCamera(camera, 0);
        expect(half.quaternion.angleTo(aim.quaternion)).toBeCloseTo(0.1, 6);
        // Nearly open: the close-up's share is almost gone, and it lies by the fall lock's camera.
        const open = 0.999;
        const nearlyOpen = resolveCloseUpLockCamera(camera, open).quaternion.clone();
        const fallLock = resolveFallLockCamera(camera, open).quaternion;
        expect(nearlyOpen.angleTo(fallLock)).toBeLessThan(0.002);
    });
});

describe('the black hole on the rail with the pointer to one side (real camera, real chapters)', () => {
    // Where the hole stands against the rail's end on the screen, the same with the pointer in the
    // middle taken off: what the pointer adds. The eye's small look shift leaves a few hundredths
    // of parallax (the rail's end is nearer than the hole); the old lock added ~0.49.
    function holeAgainstRail(pointerX, aspect, progresses) {
        const env6 = createCosmicExpanseEnvironment({ particleCount: 60 });
        const env7 = createBlackHoleTranscendenceEnvironment({ particleCount: 60 });
        const { camera, controller } = rig(progresses[0] - 0.008, aspect);
        controller.setLookPointer(pointerX, 0);
        const railEnd = getOdysseyPathCurve().getPointAt(chapterPositions[6]);
        const takeover = chapterPositions[6] - 0.0222;
        return progresses.map((p) => {
            controller.setCurrentPosition(p);
            controller.targetPosition = p;
            for (let k = 0; k < 90; k += 1) controller.update(1 / 60);
            camera.updateMatrixWorld(true);
            // As the board publishes them (OdysseyBoardController _syncHeroCamera / _syncRailCamera).
            camera.userData.followProgress = controller.getFollowProgress();
            camera.userData.aimCamera = controller.getAimCamera();
            let hole;
            if (p <= takeover) {
                updateCosmicExpanseEnvironment(env6, 1 / 60, 5, camera, p);
                hole = env6.userData.blackHole.position.clone().add(env6.position);
            } else {
                updateBlackHoleTranscendenceEnvironment(env7, 1 / 60, 5, camera, p);
                hole = env7.userData.lensWorldPos.clone();
            }
            const h = hole.project(camera);
            const r = railEnd.clone().project(camera);
            return { x: h.x - r.x, y: h.y - r.y };
        });
    }

    it('keeps the hole on the rail through the lock and into chapter 7', () => {
        const progresses = [0.838, 0.8465, 0.8487, 0.855, 0.8705];
        for (const aspect of [950 / 1024, 16 / 9]) {
            const centred = holeAgainstRail(0, aspect, progresses);
            for (const pointerX of [1, -1]) {
                const turned = holeAgainstRail(pointerX, aspect, progresses);
                turned.forEach((t, i) => {
                    expect(Math.abs(t.x - centred[i].x)).toBeLessThan(0.12);
                    expect(Math.abs(t.y - centred[i].y)).toBeLessThan(0.05);
                });
            }
        }
    }, 30000);
});

describe('one disk across the 6->7 swap', () => {
    // Chapter 6's omen hands the hole to chapter 7's at the takeover; on the same camera, at a clock
    // half a minute and more into a session, the two disks lie in one plane.
    it('turns neither disk by the clock', () => {
        const takeover = chapterPositions[6] - 0.0222;
        const { camera, controller } = rig(takeover - 0.004);
        controller.setCurrentPosition(takeover);
        controller.targetPosition = takeover;
        for (let k = 0; k < 240; k += 1) controller.update(1 / 60);
        camera.updateMatrixWorld(true);
        camera.userData.followProgress = controller.getFollowProgress();
        camera.userData.aimCamera = controller.getAimCamera();
        for (const time of [12, 40, 130]) {
            const env6 = createCosmicExpanseEnvironment({ particleCount: 60 });
            const env7 = createBlackHoleTranscendenceEnvironment({ particleCount: 60 });
            updateCosmicExpanseEnvironment(env6, 1 / 60, time, camera, takeover);
            updateBlackHoleTranscendenceEnvironment(env7, 1 / 60, time, camera, takeover);
            env6.updateMatrixWorld(true);
            env7.updateMatrixWorld(true);
            const omenDisk = env6.userData.blackHole.userData.diskPivot.getWorldQuaternion(new THREE.Quaternion());
            const heroDisk = env7.userData.distantHole.userData.diskPivot.getWorldQuaternion(new THREE.Quaternion());
            expect(THREE.MathUtils.radToDeg(omenDisk.angleTo(heroDisk)), `t=${time}`).toBeLessThan(0.1);
        }
    }, 30000);

    it('hands the gas over in phase, on the next frame', () => {
        // The clock is the page's (shared with every lens): start past whatever the tests before
        // this one stamped it with.
        let clock = performance.now() + 60000;
        const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
        try {
            const omen = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 24, uReveal: uniform(1) }));
            const great = runChapterSteps(createGreatHoleLensSteps({ shadowRadius: 132, uReveal: uniform(1) }));
            const dt = 1 / 30;
            const frame = () => { clock += dt * 1000; };
            for (let k = 0; k < 90; k += 1) {
                frame();
                omen.update(null, dt, 1);
            }
            // Chapter 7's takes over: the omen is hidden from this frame on.
            const last = omen.uniforms.diskRigid.value;
            const step = (dt / GREAT_HOLE_INNER_ORBIT_SECONDS) * GREAT_HOLE_DISK_MOTION.rigidRate;
            frame();
            great.update(null, dt, 1);
            expect(great.uniforms.diskRigid.value).toBeCloseTo((last + step) % 1, 9);
            frame();
            great.update(null, dt, 1);
            expect(great.uniforms.diskRigid.value).toBeCloseTo((last + (2 * step)) % 1, 9);
            omen.dispose();
            great.dispose();
        } finally {
            now.mockRestore();
        }
    });

    it("keeps the sky's bend through the swap and into chapter 7's own", () => {
        // The post pipeline as the board feeds it: the omen's target until chapter 7's shadow takes
        // over, chapter 7's from there, with the director's 6->7 seam state, at the idle drift's pace.
        const renderer = { getPixelRatio: () => 1 };
        const lensCamera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 9000);
        const pipe = new OdysseyTslPipeline(renderer, new THREE.Scene(), lensCamera, { bloomStrength: 0.32 });
        pipe.setSize(1600, 900);
        pipe.camera.lookAt(0, 0, -1);
        pipe.camera.updateMatrixWorld(true);
        const ch7Start = chapterPositions[6];
        const seamWidth = 0.0222;
        const takeover = ch7Start - seamWidth;
        const target = new THREE.Vector3(0, 40, -1100);
        target.lensRadius = 132;
        const strengths = [];
        const reaches = [];
        for (let p = takeover - 0.004; p < ch7Start + seamWidth + 0.004; p += 0.00003) {
            const rawSeamProgress = Math.min(1, Math.max(0, (p - takeover) / (2 * seamWidth)));
            const inSeam = rawSeamProgress > 0 && rawSeamProgress < 1;
            let activeChapter = p < ch7Start ? 6 : 7;
            if (!inSeam) activeChapter = p < takeover ? 6 : 7;
            const state = {
                activeChapter,
                sourceChapter: inSeam ? 6 : activeChapter,
                targetChapter: inSeam ? 7 : activeChapter,
                seamProgress: rawSeamProgress,
                ch7Weight: inSeam ? staggeredIncoming(rawSeamProgress) : Number(activeChapter === 7),
                ch7Local: 0,
                energy: 0,
                post: { bloom: 1 },
            };
            if (p <= takeover) {
                target.lensStrength = OMEN_LENS.to;
            } else {
                target.lensStrength = OMEN_LENS.to * greatHoleLensCarry(p, chapterPositions);
            }
            target.lensReach = OMEN_LENS.reach;
            pipe.setLensTarget(target);
            pipe.update(1 / 30, state);
            strengths.push(pipe.uLensStrength.value);
            reaches.push(pipe.uLensReach.value);
        }
        const settled = strengths.slice(90);
        // It used to fall to ~0 within a second of the swap, then grow back across the seam.
        expect(Math.min(...settled)).toBeGreaterThan(0.445);
        for (let i = 91; i < strengths.length; i += 1) {
            expect(Math.abs(strengths[i] - strengths[i - 1])).toBeLessThan(0.002);
            expect(Math.abs(reaches[i] - reaches[i - 1])).toBeLessThan(0.002);
        }
        expect(reaches.at(-1)).toBeCloseTo(1, 3);
    });
});
