/**
 * THE HOLE HANGS IN ONE PLACE (odyssey-great-hole-place.js).
 * Olov 2026-12-07: "the black hole still moves around a bit and not feel as stable as the galaxy and
 * the gas giant", then, of the hanging hole on trial: "I like this". Driven on the real rail camera
 * (settled, no breathing) through the real chapter 6 and chapter 7 environments: the hole keeps one
 * direction toward one world point from the moment it shows to orb 48 (path-locked, which
 * `?odysseyHoleHangs=0` still shows, it slid up to 10 deg against the stars on a trip), at the size
 * it always had, and hands over to the camera lock across the run-in, so the dive is what it was.
 */
import {
    afterAll, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { OdysseyCameraController } from '../../src/rendering/odyssey/OdysseyCameraController.js';
import { getLevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import { getOdysseyPathCurve, resolveRailCarry } from '../../src/rendering/odyssey/path-utils.js';
import { OdysseyDirector } from '../../src/rendering/odyssey/composition/OdysseyDirector.js';
import {
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    createBlackHoleTranscendenceEnvironment,
    updateBlackHoleTranscendenceEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.js';
import {
    resolveGreatHoleLockPosition,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.tsl.js';
import {
    greatHoleRelease,
    resolveGreatHoleHangWindow,
    resolveGreatHolePlace,
    setGreatHoleHangs,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-place.js';

const { chapterPositions: cp, levelPositions } = getLevelRegistry().getPresentationLayout();
const deg = THREE.MathUtils.radToDeg;
const takeover = cp[6] - 0.0222;

/** A settled rail camera at any progress, without the breathing, on the game's director framing. */
function createRail() {
    const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 40000);
    const start = levelPositions[35];
    const controller = new OdysseyCameraController(camera, getOdysseyPathCurve(), {
        levelPositions, chapterPositions: cp, startPosition: start, idleAutoDrift: false,
    });
    controller.setFollowMode({ position: start, direct: true });
    Object.assign(controller.cinematicConfig, {
        swayEnabled: false, bobEnabled: false, rollEnabled: false, surgeAmplitude: 0,
    });
    // The director's camera (the act profiles, blended across a seam), as the board feeds it: a bare
    // controller frames the rail a degree or more off the game's (odyssey-ch6-hero-framing.test.js).
    const director = new OdysseyDirector({ chapterPositions: cp });
    return {
        camera,
        at(p) {
            controller.setCurrentPosition(p);
            controller.targetPosition = p;
            for (let k = 0; k < 40; k += 1) {
                controller.setDirectorState(director.update(1 / 30, { ascentProgress: p }));
                controller.update(1 / 30);
            }
            camera.updateMatrixWorld(true);
            camera.userData.followProgress = controller.getFollowProgress();
            camera.userData.aimCamera = controller.getAimCamera();
            return camera;
        },
        aim: () => controller.getAimCamera() ?? camera,
    };
}

/** Where the hole is drawn, and how large (its world radius), for the eye at `p`. */
function holeAt(envs, camera, p) {
    if (p <= takeover) {
        updateCosmicExpanseEnvironment(envs.six, 1 / 30, 40, camera, p);
        const { blackHole, lensWorldPos } = envs.six.userData;
        return { at: blackHole.position.clone().add(envs.six.position), radius: lensWorldPos.lensRadius };
    }
    updateBlackHoleTranscendenceEnvironment(envs.seven, 1 / 30, 40, camera, p);
    return { at: envs.seven.userData.lensWorldPos.clone(), radius: envs.seven.userData.lensWorldPos.lensRadius };
}

describe('the hole hangs in one place', () => {
    afterAll(() => setGreatHoleHangs(null));
    const rail = createRail();
    const envs = {
        six: createCosmicExpanseEnvironment({ particleCount: 60 }),
        seven: createBlackHoleTranscendenceEnvironment({ particleCount: 60 }),
    };
    const place = resolveGreatHolePlace(cp, new THREE.Vector3());
    const run = resolveGreatHoleHangWindow(cp);
    // CHAPTER 6 IS LONGER IN SPACE (odyssey-space-stretch.js): the far scene keeps pace with the eye,
    // the camera's carry from today's place.
    const carried = (point, camera, p) => point.clone().add(resolveRailCarry(camera, p));

    it('hangs where the camera lock has it on the rail\'s own view at orb 48, where the run-in begins', () => {
        expect(run.from).toBeCloseTo(levelPositions[47], 2);
        const camera = rail.at(run.from);
        const lock = resolveGreatHoleLockPosition(rail.aim(), new THREE.Vector3());
        const off = deg(lock.clone().sub(camera.position).angleTo(carried(place, camera, run.from).sub(camera.position)));
        // Solved in the real game, where it is within 0.1 deg of the lock at 1000x1040, 1600x900 and
        // 1280x1024. This rig's resting eye stands ~2.4 u off the game's (same director, same look
        // target), which puts it ~0.6 deg off here; a seat solved on a bare camera was 1.5 deg off.
        expect(off, `${off.toFixed(3)} deg off the lock`).toBeLessThan(1);
    });

    it('lets go of its place only across the run-in', () => {
        expect(greatHoleRelease(levelPositions[44], cp)).toBe(0);
        expect(greatHoleRelease(run.from, cp)).toBe(0);
        expect(greatHoleRelease(cp[6], cp)).toBe(1);
        let last = 0;
        for (let p = run.from; p <= run.to; p += 0.0005) {
            const r = greatHoleRelease(p, cp);
            expect(r).toBeGreaterThanOrEqual(last);
            last = r;
        }
        // Without a layout or a progress there is nowhere to hang it: the plain lock.
        expect(greatHoleRelease(null, cp)).toBe(1);
        expect(greatHoleRelease(0.5, null)).toBe(1);
    });

    it('keeps one direction, toward its place, from orb 36 to orb 48, at the size it had', () => {
        let prev = null;
        let worstStep = 0;
        let giantStep = 0;
        let prevGiant = null;
        for (let p = levelPositions[35]; p <= run.from + 1e-9; p += 0.002) {
            const camera = rail.at(p);
            setGreatHoleHangs(false);
            const locked = holeAt(envs, camera, p);
            setGreatHoleHangs(true);
            const hangs = holeAt(envs, camera, p);
            const where = `@p=${p.toFixed(4)}`;
            const dir = hangs.at.clone().sub(camera.position);
            const off = deg(dir.angleTo(carried(place, camera, p).sub(camera.position)));
            expect(off, `${off.toFixed(3)} deg off its place ${where}`).toBeLessThan(0.05);
            // As far from the eye, and as large, as before: only the direction is new. (Within a
            // hundredth of a unit: in the lock window the two places it blends are in line now.)
            expect(dir.length()).toBeCloseTo(locked.at.distanceTo(camera.position), 1);
            expect(hangs.radius).toBeCloseTo(locked.radius, 6);
            if (prev) worstStep = Math.max(worstStep, deg(dir.angleTo(prev)));
            prev = dir;
            const toGiant = carried(envs.six.userData.heroPlaces.planet, camera, p).sub(camera.position);
            if (prevGiant) giantStep = Math.max(giantStep, deg(toGiant.angleTo(prevGiant)));
            prevGiant = toGiant;
        }
        // Against the stars it moves only by the parallax of the eye's travel toward it: never more
        // than the giant, one point in the world, does (path-locked it swung up to 1.8 deg in a step).
        expect(giantStep).toBeGreaterThan(0.1);
        expect(worstStep, `worst step ${worstStep.toFixed(3)} deg, the giant's ${giantStep.toFixed(3)}`)
            .toBeLessThan(giantStep);
    });

    it('is chapter 7\'s hole in the same place either side of the swap', () => {
        setGreatHoleHangs(true);
        const before = takeover - 0.0001;
        const after = takeover + 0.0001;
        const six = holeAt(envs, rail.at(before), before);
        const camera = rail.at(after);
        const seven = holeAt(envs, camera, after);
        const off = deg(six.at.clone().sub(camera.position).angleTo(seven.at.clone().sub(camera.position)));
        expect(off, `${off.toFixed(3)} deg apart`).toBeLessThan(0.05);
        expect(seven.radius).toBeCloseTo(six.radius, 1);
    });

    it('keeps its disk level across the swap after an orb\'s close-up', () => {
        // The owner, 2026-12-07: "a short twist of the black hole at one point of time". The board's
        // close-up weight eases toward 0 and never gets there, so after any orb's close-up chapter 7
        // seats the hole on its close-up camera, which keeps a default up: levelled on it, the disk
        // turned 4.1 deg in one frame at the swap in the real game. Levelled on the render camera's
        // up, it does not turn.
        setGreatHoleHangs(true);
        const normalOf = (pivot) => {
            pivot.updateWorldMatrix(true, false);
            return new THREE.Vector3().setFromMatrixColumn(pivot.matrixWorld, 2).normalize();
        };
        const afterCloseUp = (camera) => {
            camera.userData.closeUp = 1e-9;
            camera.userData.railCamera = camera.clone(false);
            return camera;
        };
        try {
            const before = takeover - 0.0001;
            const after = takeover + 0.0001;
            holeAt(envs, afterCloseUp(rail.at(before)), before);
            const six = normalOf(envs.six.userData.blackHole.userData.diskPivot);
            holeAt(envs, afterCloseUp(rail.at(after)), after);
            const seven = normalOf(envs.seven.userData.distantHole.userData.diskPivot);
            const turned = deg(six.angleTo(seven));
            expect(turned, `the disk turned ${turned.toFixed(3)} deg at the swap`).toBeLessThan(0.05);
        } finally {
            delete rail.camera.userData.closeUp;
            delete rail.camera.userData.railCamera;
        }
    });

    it('is the camera lock from the mouth on: the dive is what it was', () => {
        for (const p of [cp[6], cp[6] + 0.002, cp[6] + 0.01]) {
            const camera = rail.at(p);
            setGreatHoleHangs(false);
            const locked = holeAt(envs, camera, p);
            setGreatHoleHangs(true);
            const hangs = holeAt(envs, camera, p);
            expect(hangs.at.distanceTo(locked.at), `@p=${p.toFixed(4)}`).toBeLessThan(1e-3);
        }
    });
});
