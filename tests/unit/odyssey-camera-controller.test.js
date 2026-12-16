import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import * as THREE from 'three';
import { OdysseyCameraController, TRAVEL_BLEND_IN_MS } from '../../src/rendering/odyssey/OdysseyCameraController.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve, getOdysseyPathPointAt } from '../../src/rendering/odyssey/path-utils.js';
import { resolveIslandCloseUp } from '../../src/rendering/odyssey/odyssey-island-close-ups.js';

function createController() {
    const points = [
        new THREE.Vector3(0, -30, 0),
        new THREE.Vector3(-3, 30, 5),
        new THREE.Vector3(-15, 100, -60),
        new THREE.Vector3(0, 450, -480),
        new THREE.Vector3(0, 960, -600),
    ];
    const curve = new THREE.CatmullRomCurve3(points);
    curve.curveType = 'catmullrom';
    curve.tension = 0.3;

    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
    camera.position.set(0, 5, 30);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    return new OdysseyCameraController(camera, curve, {
        levelPositions: [0.02, 0.1, 0.18, 0.26],
        chapterPositions: [0, 0.08, 0.16, 0.24, 0.32, 1],
        startPosition: 0.02,
    });
}

function createRealPathController(options = {}) {
    const registry = getLevelRegistry();
    const layout = registry.getPresentationLayout();
    const curve = getOdysseyPathCurve();

    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
    camera.position.set(0, 5, 30);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    return {
        controller: new OdysseyCameraController(camera, curve, {
            levelPositions: layout.levelPositions,
            chapterPositions: layout.chapterPositions,
            startPosition: layout.levelPositions[0] ?? 0,
            ...options,
        }),
        registry,
        layout,
    };
}

function projectPointToNdc(point, camera) {
    camera.updateMatrixWorld(true);
    return point.clone().project(camera);
}

describe('OdysseyCameraController path travel', () => {
    let now = 0;
    // Frames, not jumps: a move advances at most 50 ms a frame (audit 2026-10-18).
    const run = (controller, until) => {
        while (now < until) {
            now = Math.min(until, now + 16);
            controller.update(1 / 60);
        }
    };

    beforeEach(() => {
        now = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps alpine light with the eye across a focus move and an interrupted return', async () => {
        const controller = createController();
        const from = 0.653;
        const to = 0.7037;
        const orb = new THREE.Vector3(-35, 1100, -1004);
        controller.setCurrentPosition(to);
        const climb = controller.focusOnNode(orb, 1000, { sceneryFrom: from });
        expect(controller.getCurrentPosition()).toBe(to);
        expect(controller.getSceneryProgress()).toBe(from);
        run(controller, 250);
        const eyeFraction = (controller.camera.position.x - controller.animationStartPos.x)
            / (controller.animationEndPos.x - controller.animationStartPos.x);
        expect(eyeFraction).toBeGreaterThan(0);
        expect(eyeFraction).toBeLessThan(0.25);
        expect(controller.getSceneryProgress()).toBeCloseTo(THREE.MathUtils.lerp(from, to, eyeFraction), 7);
        run(controller, 500);
        const midpoint = controller.getSceneryProgress();
        expect(midpoint).toBeCloseTo((from + to) / 2, 7);
        controller.setCurrentPosition(from);
        const descent = controller.focusOnNode(orb, 1000, { sceneryFrom: midpoint });
        await expect(climb).resolves.toBe(false);
        expect(controller.getSceneryProgress()).toBe(midpoint);
        run(controller, 1000);
        expect(controller.getSceneryProgress()).toBeCloseTo((from + midpoint) / 2, 7);
        run(controller, 1500);
        await expect(descent).resolves.toBe(true);
        expect(controller.getSceneryProgress()).toBe(from);
        controller.setCurrentPosition(to);
        await controller.focusOnNode(orb, 0, { sceneryFrom: from });
        expect(controller.getSceneryProgress()).toBe(to);
    });

    it('clears the glass on all 56 mountain moves without changing either parked view', () => {
        const { controller, registry } = createRealPathController();
        const seats = Array.from({ length: 8 }, (_, i) => {
            const level = registry.resolveLevelPresentation(19 + i);
            const p = level.pathPosition;
            const orb = getOdysseyPathPointAt(p);
            const viewDir = resolveIslandCloseUp(19 + i);
            const eye = orb.clone().addScaledVector(viewDir ?? new THREE.Vector3(0, 0, -1), -10);
            eye.y += 2;
            return {
                p, orb, viewDir, eye,
            };
        });
        for (const start of seats) {
            for (const end of seats) {
                if (start === end) continue;
                controller.setCurrentPosition(start.p);
                controller.focusOnNode(start.orb, 0, { viewDir: start.viewDir });
                expect(controller.camera.position.distanceTo(start.eye)).toBeLessThan(1e-6);
                controller.setCurrentPosition(end.p);
                controller.focusOnNode(end.orb, 800, { viewDir: end.viewDir, sceneryFrom: start.p });
                let nearest = Infinity;
                for (let frame = 0; frame < 50; frame += 1) {
                    now += 16;
                    controller.updateAnimation();
                    for (const { orb } of seats) nearest = Math.min(nearest, controller.camera.position.distanceTo(orb));
                }
                expect(controller.isAnimating).toBe(false);
                expect(nearest).toBeGreaterThan(6);
                expect(controller.camera.position.distanceTo(end.eye)).toBeLessThan(1e-6);
                expect(controller.lookAtTarget.distanceTo(end.orb)).toBeLessThan(1e-6);
            }
        }
    });

    it('updates currentPosition continuously during animated path travel', async () => {
        const controller = createController();
        controller.setCurrentPosition(0.02);
        controller.updateFollowPosition({ direct: true });

        const travelPromise = controller.travelToPosition(0.25, 1000);

        run(controller, 250);
        expect(controller.getCurrentPosition()).toBeGreaterThan(0.02);
        expect(controller.getCurrentPosition()).toBeLessThan(0.25);

        run(controller, 1000);

        await expect(travelPromise).resolves.toBe(true);
        expect(controller.getCurrentPosition()).toBeCloseTo(0.25, 4);
        expect(controller.getTravelState().crossedBoundaryIds).toEqual(['1-2', '2-3', '3-4']);
    });

    it('rides out a main-thread stall instead of jumping the glide', async () => {
        // Audit 2026-10-18: a 400 ms stall early in a 1500 ms glide moved it 8.8% in one frame.
        const controller = createController();
        const travel = controller.travelToPosition(0.25, 1500);
        run(controller, 300);
        const before = controller.getTravelState().progress;
        now += 400; // the stall
        controller.update(1 / 60);
        const afterStall = controller.getTravelState().progress;
        run(controller, now + 16);
        const steady = controller.getTravelState().progress - afterStall;
        expect(afterStall - before).toBeLessThan(steady * 4);
        run(controller, now + 2000);
        await expect(travel).resolves.toBe(true);
    });

    it('eases a trip out of an orb close-up instead of cutting to the rail', async () => {
        // Audit 2026-10-23: a trip snapped onto the rail frame on its first frame, so every
        // cross-chapter orb click (and the navigator, the arrow keys, the D-pad) cut the picture.
        const controller = createController();
        controller.setCurrentPosition(0.1);
        controller.updateFollowPosition({ direct: true });
        const orb = controller.computeFollowFrame(0.1).lookTarget.clone();
        await controller.focusOnNode(orb, 0);
        const start = controller.camera.position.clone();
        const railAtStart = controller.computeFollowFrame(0.1).camPos.clone();
        expect(start.distanceTo(railAtStart)).toBeGreaterThan(5);

        const travel = controller.travelToPosition(0.25, 1500);
        run(controller, 16);
        expect(controller.camera.position.distanceTo(start)).toBeLessThan(start.distanceTo(railAtStart) * 0.05);

        run(controller, TRAVEL_BLEND_IN_MS + 48);
        const rail = controller.computeFollowFrame(controller.getCurrentPosition()).camPos.clone();
        expect(controller.camera.position.distanceTo(rail)).toBeLessThan(0.5);
        run(controller, 3000);
        await expect(travel).resolves.toBe(true);
    });

    it('re-arms boundary tracking for reverse travel', async () => {
        const controller = createController();
        controller.setCurrentPosition(0.27);
        controller.updateFollowPosition({ direct: true });

        const reverseTravel = controller.travelToPosition(0.02, 1000);

        run(controller, 500);
        expect(controller.getCurrentPosition()).toBeLessThan(0.27);
        expect(controller.getCurrentPosition()).toBeGreaterThan(0.02);

        run(controller, 1000);

        await expect(reverseTravel).resolves.toBe(true);
        expect(controller.getTravelState().crossedBoundaryIds).toEqual(['3-4', '2-3', '1-2']);
    });

    it('holds path progress across a long pause and resumes without skipping the journey', async () => {
        const controller = createController();
        let paused = false;
        const result = controller.travelToPosition(0.25, 1000, { isPaused: () => paused });
        run(controller, 250);
        const heldPosition = controller.getCurrentPosition();
        paused = true;
        now = 500;
        controller.update(1 / 60);
        now = 5000;
        controller.update(1 / 60);
        expect(controller.getCurrentPosition()).toBe(heldPosition);
        paused = false;
        now = 10000;
        controller.update(1 / 60);
        expect(controller.getCurrentPosition()).toBe(heldPosition);
        run(controller, 10500);
        expect(controller.getCurrentPosition()).toBeGreaterThan(heldPosition);
        expect(controller.getCurrentPosition()).toBeLessThan(0.25);
        run(controller, 10750);
        await expect(result).resolves.toBe(true);
    });

    it('starts paused without consuming its travel duration', async () => {
        const controller = createController();
        let paused = true;
        const result = controller.travelToPosition(0.25, 1000, { isPaused: () => paused });
        now = 5000;
        controller.update(1 / 60);
        expect(controller.getCurrentPosition()).toBe(0.02);
        paused = false;
        now = 6000;
        controller.update(1 / 60);
        expect(controller.getCurrentPosition()).toBe(0.02);
        run(controller, 7000);
        await expect(result).resolves.toBe(true);
    });

    it('settles false without moving when its flow owner becomes stale', async () => {
        const controller = createController();
        let current = true;
        const result = controller.travelToPosition(0.25, 1000, { isCurrent: () => current });
        run(controller, 250);
        const heldPosition = controller.getCurrentPosition();
        current = false;
        now = 1500;
        controller.update(1 / 60);
        await expect(result).resolves.toBe(false);
        expect(controller.getCurrentPosition()).toBe(heldPosition);
        expect(controller.targetPosition).toBe(heldPosition);
        expect(controller.getTravelState().active).toBe(false);
    });

    it('rejects an already-stale owner without replacing another camera animation', async () => {
        const controller = createController();
        const first = controller.travelToPosition(0.25, 1000);
        await expect(controller.travelToPosition(0.9, 1000, { isCurrent: () => false })).resolves.toBe(false);
        expect(controller.targetPosition).toBe(0.25);
        controller.setFollowMode();
        await expect(first).resolves.toBe(false);
    });

    it('seeks immediately without animation or a frame callback for reduced motion', async () => {
        const controller = createController();
        const replaced = controller.travelToPosition(0.1, 1000);
        await expect(controller.travelToPosition(0.25, 0)).resolves.toBe(true);
        await expect(replaced).resolves.toBe(false);
        expect(controller.getCurrentPosition()).toBe(0.25);
        expect(controller.isAnimating).toBe(false);
        expect(controller.getTravelState().active).toBe(false);
        expect(controller.camera.position.toArray().every(Number.isFinite)).toBe(true);
        expect(controller.lookAtTarget.toArray().every(Number.isFinite)).toBe(true);
    });

    it('focuses immediately with finite coordinates for zero-duration reduced motion', async () => {
        const controller = createController();
        const target = new THREE.Vector3(-4, 90, -40);
        await expect(controller.focusOnNode(target, 0)).resolves.toBe(true);
        expect(controller.isAnimating).toBe(false);
        expect(controller.lookAtTarget.equals(target)).toBe(true);
        expect(controller.camera.position.toArray().every(Number.isFinite)).toBe(true);
    });

    it('plays a level entry zoom with FOV contraction and safe stop distance', () => {
        const controller = createController();
        const targetPosition = new THREE.Vector3(-4, 90, -40);
        const startDistance = controller.camera.position.distanceTo(targetPosition);

        const started = controller.playLevelEntryZoom({
            targetPosition,
            durationMs: 1000,
            fovStart: 60,
            fovEnd: 44,
            distanceBias: 0.3,
        });

        expect(started).toBe(true);

        run(controller, 500);
        expect(controller.camera.fov).toBeLessThan(60);
        expect(controller.camera.position.distanceTo(targetPosition)).toBeLessThan(startDistance);
        expect(controller.camera.position.distanceTo(targetPosition)).toBeGreaterThan(2.5);

        run(controller, 1000);
        expect(controller.camera.fov).toBeCloseTo(44, 1);
        expect(controller.camera.position.distanceTo(targetPosition)).toBeGreaterThan(2.5);
        expect(controller.isAnimating).toBe(false);
    });

    it('supports free camera fly navigation and returns to the in-game path view', () => {
        const controller = createController();
        controller.setCurrentPosition(0.18);
        controller.updateFollowPosition({ direct: true });

        const followStart = controller.camera.position.clone();
        const followProgress = controller.getCurrentPosition();

        controller.setFreeMode(true);
        expect(controller.isFreeMode()).toBe(true);

        controller.applyFreeLookDelta(80, -40);
        controller.moveFreeCamera(new THREE.Vector3(4, 8, 24));

        expect(controller.camera.position.distanceTo(followStart)).toBeGreaterThan(10);
        expect(controller.getCurrentPosition()).not.toBeCloseTo(followProgress, 4);

        controller.setFollowMode();
        const expectedFrame = controller.computeFollowFrame(controller.getCurrentPosition());

        expect(controller.isFreeMode()).toBe(false);
        expect(controller.camera.position.distanceTo(expectedFrame.camPos)).toBeLessThan(1e-6);
        expect(controller.lookAtTarget.distanceTo(expectedFrame.lookTarget)).toBeLessThan(1e-6);
    });

    it('keeps keyboard yaw upright during repeated free camera turns', () => {
        const controller = createController();
        controller.setCurrentPosition(0.18);
        controller.updateFollowPosition({ direct: true });
        controller.setFreeMode(true);

        controller.rotateFreeCamera(0, 0.55);
        const positionBeforeYaw = controller.camera.position.clone();
        const worldUp = new THREE.Vector3(0, 1, 0);
        const forward = () => new THREE.Vector3(0, 0, -1).applyQuaternion(controller.camera.quaternion);
        const right = () => new THREE.Vector3(1, 0, 0).applyQuaternion(controller.camera.quaternion);
        const pitchBeforeYaw = Math.asin(forward().y);
        const rollBeforeYaw = right().y;

        for (let index = 0; index < 200; index += 1) {
            controller.rotateFreeCamera(controller.config.freeCamera.keyboardRotateSpeed * 0.05, 0);
        }
        controller.update(1 / 60);

        expect(controller.camera.position.distanceTo(positionBeforeYaw)).toBeLessThan(1e-6);
        // Yaw turns about WORLD up: the pitch holds and the horizon does not roll (it used to
        // turn about the camera's own tilted up, which rolled the horizon from any pitched view).
        expect(Math.abs(Math.asin(forward().y) - pitchBeforeYaw)).toBeLessThan(1e-6);
        expect(Math.abs(right().y - rollBeforeYaw)).toBeLessThan(1e-6);
        expect(controller.camera.up.angleTo(worldUp)).toBeLessThan(1e-6);
        expect(controller.camera.quaternion.angleTo(controller.freeCameraQuaternion)).toBeLessThan(1e-6);
    });

    it("turns free-look yaw about the city's own up in chapter 8", () => {
        const { controller, layout } = createRealPathController();
        const p = (layout.chapterPositions[7] + (layout.chapterPositions[8] ?? 1)) / 2;
        controller.setCurrentPosition(p);
        controller.updateChapterFraming(1 / 60); // the first call snaps to ch8's framing
        controller.updateFollowPosition({ position: p, direct: true });
        // The city stands on the near-vertical rail's own basis, far from world up.
        const sceneUp = controller.getSceneUp(8);
        expect(sceneUp.angleTo(new THREE.Vector3(0, 1, 0))).toBeGreaterThan(0.3);
        controller.camera.up.copy(sceneUp);
        controller.camera.lookAt(controller.lookAtTarget);
        controller.camera.updateMatrixWorld(true);
        controller.setFreeMode(true);
        expect(controller.freeCameraYawAxis.angleTo(sceneUp)).toBeLessThan(1e-6);

        const forward = () => new THREE.Vector3(0, 0, -1).applyQuaternion(controller.camera.quaternion);
        const right = () => new THREE.Vector3(1, 0, 0).applyQuaternion(controller.camera.quaternion);
        const pitchBefore = forward().dot(sceneUp);
        // (the pose it starts from carries a few thousandths of tilt that vary along the rail, from
        // the follow pose, not the yaw: measured against itself, as the world-up case above is)
        const rollBefore = right().dot(sceneUp);
        expect(Math.abs(rollBefore)).toBeLessThan(0.01);
        for (let index = 0; index < 120; index += 1) controller.rotateFreeCamera(0.05, 0);

        // Level in the CITY's frame: the pitch against its up holds and its horizon never rolls
        // (to float drift: 120 turns about an off-axis vector, ~0.01 degrees).
        expect(Math.abs(forward().dot(sceneUp) - pitchBefore)).toBeLessThan(1e-3);
        expect(Math.abs(right().dot(sceneUp) - rollBefore)).toBeLessThan(1e-3);
    });

    it('keeps the starting level in frame when the board first opens', () => {
        const { controller, registry, layout } = createRealPathController();
        controller.setCurrentPosition(layout.levelPositions[0] ?? 0);
        controller.updateFollowPosition({ direct: true });
        controller.camera.lookAt(controller.lookAtTarget);

        const startingLevel = controller.pathCurve.getPointAt(registry.getLevel(1).pathPosition);
        startingLevel.z += 0.45;
        const ndc = projectPointToNdc(startingLevel, controller.camera);

        expect(ndc.x).toBeGreaterThanOrEqual(-0.35);
        expect(ndc.x).toBeLessThanOrEqual(0.35);
        expect(ndc.y).toBeGreaterThanOrEqual(-1.0); // Allow Chapter 1 low 3/4 framing where the level sits near the bottom
        expect(ndc.y).toBeLessThanOrEqual(0.35);
        expect(ndc.z).toBeGreaterThan(-1);
        expect(ndc.z).toBeLessThan(1);
    });

    it('reports the progress the eased follow eye stands at', () => {
        // Chapter 6 seats its black hole on the path by this (cosmic-expanse.js), so a scroll's
        // ease cannot carry the hole ahead of the view: it must name where the eye IS.
        const { controller, layout } = createRealPathController({ idleAutoDrift: false });
        const ch6Start = layout.chapterPositions[5];
        const from = ch6Start + (layout.chapterPositions[6] - ch6Start) * 0.2;
        controller.setCurrentPosition(from);
        controller.updateFollowPosition({ direct: true });
        expect(controller.getFollowProgress()).toBe(from);

        // A scroll: the target runs ahead and the eye eases after the rail.
        controller.targetPosition = from + 0.02;
        for (let i = 0; i < 30; i += 1) {
            controller.updateFollow(1 / 60);
            const eased = controller.getFollowProgress();
            expect(eased).toBeGreaterThan(from);
            expect(eased).toBeLessThan(controller.getCurrentPosition());
            const atEased = controller.computeFollowFrame(eased).camPos.clone();
            const atRail = controller.computeFollowFrame(controller.getCurrentPosition()).camPos.clone();
            const eye = controller.camera.position;
            expect(eye.distanceTo(atEased)).toBeLessThan(eye.distanceTo(atRail) * 0.1);
        }

        // A direct move (a teleport's next frame, a glide) puts the eye on the rail again.
        controller.setCurrentPosition(from + 0.03);
        controller.update(1 / 60);
        expect(controller.getFollowProgress()).toBe(from + 0.03);
    });
});

describe('Odyssey camera comfort policy', () => {
    afterEach(() => vi.unstubAllGlobals());

    const step = (controller) => {
        for (let i = 0; i < 120; i += 1) controller.update(1 / 60);
    };
    const moveToFall = (controller, layout) => {
        controller.setCurrentPosition(layout.chapterPositions[6]
            + (layout.chapterPositions[7] - layout.chapterPositions[6]) * 0.55);
    };
    // The authored motion there, in the Fold's weightless drift: a roll of CH7_FALL.rollPeakDeg
    // (2.2 deg) and a lens of fovPeakDeg (2.8) since the chapter 7 audit of 2026-12-07, which kept
    // the heavy roll (14 deg until then) off the Fold's rooms.
    const AUTHORED_ROLL = 1.5;
    const AUTHORED_FOV = 2;

    it('removes breathing and chapter-7 fall offsets from the live game setting and restores authored motion', () => {
        let reducedMotion = false;
        const { controller, layout } = createRealPathController({
            getReducedMotion: () => reducedMotion, idleAutoDrift: false,
        });
        moveToFall(controller, layout);
        step(controller);
        expect(controller._fallCameraFraming.rollDeg).toBeGreaterThan(AUTHORED_ROLL);
        expect(controller._fallCameraFraming.fovOffset).toBeGreaterThan(AUTHORED_FOV);
        expect(controller._breathOffset.length()).toBeGreaterThan(0);

        reducedMotion = true;
        step(controller);
        expect(controller._fallCameraFraming).toEqual({ rollDeg: 0, fovOffset: 0, camForward: 0 });
        expect(controller._breathOffset.length()).toBe(0);
        expect(controller._breathWeight).toBe(0);
        expect(controller._pendingViewRoll).toBe(0);
        expect(controller._appliedFallEyeOffset.length()).toBe(0);
        expect(controller._appliedFallFovOffset).toBe(0);
        expect(controller.camera.position.toArray().every(Number.isFinite)).toBe(true);

        reducedMotion = false;
        step(controller);
        expect(controller._fallCameraFraming.rollDeg).toBeGreaterThan(AUTHORED_ROLL);
        expect(controller._breathOffset.length()).toBeGreaterThan(0);
    });

    it('honors the OS preference even when the game setting is off and follows live OS changes', () => {
        const query = { matches: true };
        const matchMedia = vi.fn(() => query);
        vi.stubGlobal('window', { matchMedia });
        const { controller, layout } = createRealPathController({
            getReducedMotion: () => false, idleAutoDrift: false,
        });
        moveToFall(controller, layout);
        step(controller);
        expect(controller.prefersReducedMotion()).toBe(true);
        expect(controller._fallCameraFraming).toEqual({ rollDeg: 0, fovOffset: 0, camForward: 0 });
        expect(controller._breathOffset.length()).toBe(0);

        query.matches = false;
        step(controller);
        expect(controller.prefersReducedMotion()).toBe(false);
        expect(controller._fallCameraFraming.rollDeg).toBeGreaterThan(AUTHORED_ROLL);
        expect(controller._breathOffset.length()).toBeGreaterThan(0);
        expect(matchMedia).toHaveBeenCalledOnce();
    });

    it('keeps comfort settings isolated between camera instances from their first frame', () => {
        const { layout } = createRealPathController();
        const startPosition = layout.chapterPositions[6]
            + (layout.chapterPositions[7] - layout.chapterPositions[6]) * 0.55;
        const { controller: calm } = createRealPathController({ startPosition, reducedMotion: true });
        const { controller: authored } = createRealPathController({ startPosition, reducedMotion: false });
        expect(calm._fallCameraFraming).toEqual({ rollDeg: 0, fovOffset: 0, camForward: 0 });
        expect(authored._fallCameraFraming.rollDeg).toBeGreaterThan(AUTHORED_ROLL);
    });
});

describe('OdysseyCameraController.settleAt (the map opening on an orb)', () => {
    it('stands at the position with the director lens settled now, not over the next second', () => {
        const controller = createController();
        controller.settleAt(0.18, { camera: { fovBase: 52, followDistance: 30 } });

        expect(controller.getCurrentPosition()).toBeCloseTo(0.18, 6);
        expect(controller.targetPosition).toBeCloseTo(0.18, 6);
        // A plain setDirectorState only sets the target; the lerp toward it takes ~1 s of frames.
        expect(controller.directorCamera.fovBase).toBe(52);
        expect(controller.directorCamera.followDistance).toBe(30);
        expect(controller._teleportPending).toBe(false);
    });

    it('settles even when the position does not change (no teleport would fire on its own)', () => {
        const controller = createController();
        controller.settleAt(0.02, { camera: { fovBase: 66 } });
        expect(controller.directorCamera.fovBase).toBe(66);
    });

    it('keeps the current lens when there is no director state', () => {
        const controller = createController();
        const before = controller.directorCamera.fovBase;
        controller.settleAt(0.1, null);
        expect(controller.getCurrentPosition()).toBeCloseTo(0.1, 6);
        expect(controller.directorCamera.fovBase).toBe(before);
    });
});
