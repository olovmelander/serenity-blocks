/**
 * THE FAR SCENE KEEPS PACE (2026-12-07; chapter 6 is longer in space: odyssey-space-stretch.js).
 * The owner asked for a longer chapter 6 "keeping it as visually stunning as it is now", the day
 * its hero frame "looks amazing and perfect". So the longer rail keeps today's picture: the camera
 * carries the eye's offset from today's rail (OdysseyCameraController railCarry), chapter 6's far
 * scene is drawn for today's camera and moved by that carry (cosmic-expanse.js, composition/
 * odyssey-today-camera.js), and only the rail, its orbs and the near dust are the longer rail's.
 * Pinned here, each against the same journey laid on today's rail (`setSpaceStretchRate(1)`):
 *  - the camera moved back by its carry IS today's camera, parked anywhere from the 5 -> 6 seam to
 *    the mouth, and through a glide to an orb's close-up;
 *  - chapter 6's heroes land on today's screen spots from every eye;
 *  - the stand-in camera forwards everything but its moved-back cameras;
 *  - the corridor's backdrop from chapter 6 on is carried;
 *  - a trip along the longer rail is given the time for the world it covers.
 * One aim is the longer rail's on purpose: over the last orb the follow aim is held on where the
 * rail is DRAWN to end (OdysseyCameraController RAIL_END_AIM), and the longer rail's end lies the
 * rest of the stretch's extra world beyond today's, so while that hold has weight the eye turns up to
 * a few ten-thousandths of a radian from today's (a third of a pixel). Bounded below, exact elsewhere.
 */
import * as THREE from 'three/webgpu';
import {
    afterAll, afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    getActiveOdysseyPathData,
    getOdysseyPathCurve,
    getOdysseySpaceOffsetAt,
    setOdysseyPathLayout,
} from '../../src/rendering/odyssey/path-utils.js';
import { setSpaceStretchRate, spaceStretchArea } from '../../src/rendering/odyssey/transitions/odyssey-space-stretch.js';
import {
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { OdysseyTodayCamera } from '../../src/rendering/odyssey/composition/odyssey-today-camera.js';
import { OdysseyCorridorField } from '../../src/rendering/odyssey/composition/odyssey-corridor-field.js';
import {
    journeyTravelMeasure,
    journeyTravelTouches,
    spaceTravelDistance,
} from '../../src/rendering/odyssey/transitions/odyssey-travel-measure.js';
import { plungeTravelMeasure } from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import { breachTravelArea } from '../../src/rendering/odyssey/transitions/odyssey-travel-measure.js';
import { cityStretchArea } from '../../src/rendering/odyssey/transitions/odyssey-city-stretch.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';

/** Lay the journey's rail at `rate` (1: today's) and build it afresh. */
function layRail(rate) {
    setSpaceStretchRate(rate);
    setOdysseyPathLayout({ controlPoints: getActiveOdysseyPathData().controlPoints });
}

afterAll(() => layRail(null));

/** How far the eye may turn from today's while the aim is held on the rail's drawn end (radians). */
const RAIL_END_TURN = 5e-4;

/**
 * Watch the controller's hold on the rail's drawn end: returns a reader of its largest weight since
 * the last read.
 */
function watchRailEnd(controller) {
    const spy = vi.spyOn(controller, '_resolveRailEndAim');
    return () => {
        const weight = Math.max(0, ...spy.mock.results.map((r) => r.value ?? 0));
        spy.mockClear();
        return weight;
    };
}

/** The settled camera's pose, moved back by its carry: where today's camera would be. */
function todayPose(camera, railEnd) {
    return {
        eye: camera.position.clone().sub(camera.userData.railCarry),
        turn: camera.quaternion.clone(),
        carry: camera.userData.railCarry.clone(),
        railEnd,
    };
}

/** Both rails' poses for a script run on a fresh rig (the script poses it; each step is read). */
function onBothRails(script) {
    return [1, null].map((rate) => {
        layRail(rate);
        const rig = createOdysseyCameraRig();
        const railEnd = watchRailEnd(rig.controller);
        const poses = [];
        script(rig, () => poses.push(todayPose(rig.camera, railEnd())));
        return poses;
    });
}

function expectSamePoses(today, longer, what) {
    expect(longer.length).toBe(today.length);
    let movedFree = 0;
    today.forEach((a, i) => {
        const b = longer[i];
        const held = Math.max(a.railEnd, b.railEnd) > 0;
        expect(a.carry.length(), `${what} step ${i}: today's rail carries nothing`).toBe(0);
        expect(b.eye.distanceTo(a.eye), `${what} step ${i}: eye`).toBeLessThan(1e-6);
        expect(b.turn.angleTo(a.turn), `${what} step ${i}: turn`).toBeLessThan(held ? RAIL_END_TURN : 1e-6);
        if (!held && b.carry.length() > 1) movedFree += 1;
    });
    expect(movedFree, `${what}: the longer rail carried the eye, the aim its own`).toBeGreaterThan(3);
}

describe('the camera moved back by its carry is today\'s camera', () => {
    it('parked anywhere from the 5 -> 6 seam to the mouth', () => {
        const [today, longer] = onBothRails((rig, read) => {
            const { cp } = rig;
            for (let p = cp[5] - 0.02; p <= cp[6] + 0.004; p += 0.0023) {
                rig.poseAt(p);
                read();
            }
            [36, 40, 42, 43, 44, 47, 48].forEach((id) => {
                rig.poseAt(rig.parkOf(id));
                read();
            });
        });
        expectSamePoses(today, longer, 'parked');
        // From the run-in on the carry is the rail's whole offset (chapters 7 and 8 are moved by it).
        const last = longer[longer.length - 1];
        expect(last.carry.distanceTo(getOdysseySpaceOffsetAt(1))).toBeLessThan(1e-9);
    });

    it('through a glide into an orb\'s close-up and back onto the rail', () => {
        let clock = 1000;
        const now = vi.spyOn(performance, 'now').mockImplementation(() => clock);
        try {
            const [today, longer] = onBothRails((rig, read) => {
                const { controller } = rig;
                rig.poseAt(rig.parkOf(40));
                read();
                const at = rig.layout.levelPositionsById[43];
                const node = getOdysseyPathCurve().getPointAt(at);
                const viewDir = new THREE.Vector3(0.3, 0.1, -1).normalize();
                controller.focusOnNode(node, 1400, { viewDir, up: new THREE.Vector3(0, 1, 0), railProgress: at });
                for (let i = 0; i < 100; i += 1) {
                    clock += 16;
                    controller.update(0.016);
                    read();
                }
                // Back onto the rail at orb 43's park, eased.
                controller.setFollowMode({ position: rig.parkOf(43), direct: false });
                for (let i = 0; i < 30; i += 1) {
                    clock += 16;
                    controller.updateFollowPosition({ position: rig.parkOf(43), positionBlend: 0.2, lookBlend: 0.2 });
                    controller.camera.lookAt(controller.lookAtTarget);
                    read();
                }
            });
            expectSamePoses(today, longer, 'glide');
        } finally {
            now.mockRestore();
        }
    });
});

describe('chapter 6\'s heroes stand where they stood on today\'s rail', () => {
    afterEach(() => layRail(null));

    it('in the world, moved by the eye\'s carry, and so on the screen, from every eye from the seam to the mouth', () => {
        const shots = [1, null].map((rate) => {
            layRail(rate);
            const rig = createOdysseyCameraRig();
            const railEnd = watchRailEnd(rig.controller);
            const env = createCosmicExpanseEnvironment({ particleCount: 60 });
            env.userData.chapterOpacity = 1;
            const out = [];
            const { cp } = rig;
            for (let p = cp[5] + 0.004; p <= cp[6] - 0.001; p += 0.006) {
                const cam = rig.poseAt(p);
                const held = railEnd();
                updateCosmicExpanseEnvironment(env, 0.016, 10, cam, p);
                env.updateMatrixWorld(true);
                const { blackHole, heroPlanet, galaxy } = env.userData;
                const carry = cam.userData.railCarry;
                out.push({
                    held,
                    carry: carry.length(),
                    heroes: [blackHole, heroPlanet, galaxy].map((o) => {
                        const world = o.getWorldPosition(new THREE.Vector3());
                        return { today: world.clone().sub(carry), ndc: world.project(cam) };
                    }),
                });
            }
            return out;
        });
        const [today, longer] = shots;
        expect(longer.length).toBe(today.length);
        expect(longer.filter((s) => s.carry > 1 && s.held === 0).length).toBeGreaterThan(5);
        today.forEach((shot, i) => {
            const held = Math.max(shot.held, longer[i].held) > 0;
            shot.heroes.forEach((hero, h) => {
                const there = longer[i].heroes[h];
                expect(there.today.distanceTo(hero.today), `sample ${i} hero ${h}: place`).toBeLessThan(1e-6);
                // (A turn of RAIL_END_TURN moves the frame by < 1e-3 of its half-height.)
                expect(there.ndc.distanceTo(hero.ndc), `sample ${i} hero ${h}: on screen`).toBeLessThan(held ? 1e-3 : 1e-5);
            });
        });
    });

    // The owner, of the longer rail: the hole "pops close to orb 46 ... like a sudden jump where it
    // changes size". The omen's traced lens read the hole's place while chapter 6 drew for today's
    // eye, before its group was moved on by the carry, and the rays start at the real eye: the omen
    // was traced the carry nearer than its own shadow (8.7 degrees round a 7.1-degree shadow by orb
    // 46), and chapter 7's hole took over 18 % smaller and a tenth of the frame higher.
    it('the omen\'s traced hole: traced from the real eye to where it is drawn, the picture today\'s', () => {
        const shots = [1, null].map((rate) => {
            layRail(rate);
            const rig = createOdysseyCameraRig();
            const env = createCosmicExpanseEnvironment({ particleCount: 60 });
            env.userData.chapterOpacity = 1;
            const { lens } = env.userData.blackHole.userData;
            const out = [];
            const { cp } = rig;
            for (let p = cp[5] + 0.004; p <= cp[6] - 0.001; p += 0.006) {
                const cam = rig.poseAt(p);
                updateCosmicExpanseEnvironment(env, 0.016, 10, cam, p);
                env.updateMatrixWorld(true);
                const hole = lens.uniforms.hole.value;
                out.push(lens.mesh.visible ? {
                    carry: cam.userData.railCarry.length(),
                    offDrawn: hole.distanceTo(lens.mesh.getWorldPosition(new THREE.Vector3())),
                    fromEye: hole.clone().sub(cam.position),
                    rs: lens.uniforms.rs.value,
                    disk: lens.uniforms.worldToDisk.value.clone(),
                } : null);
            }
            return out;
        });
        const [today, longer] = shots;
        expect(longer.length).toBe(today.length);
        expect(longer.filter((s) => s && s.carry > 50).length, 'traced with the eye well off today\'s rail').toBeGreaterThan(3);
        today.forEach((shot, i) => {
            const there = longer[i];
            expect(Boolean(there), `sample ${i}: drawn on both rails or neither`).toBe(Boolean(shot));
            if (!shot) return;
            expect(there.offDrawn, `sample ${i}: traced where it is drawn`).toBeLessThan(1e-6);
            expect(there.fromEye.distanceTo(shot.fromEye), `sample ${i}: from the eye`).toBeLessThan(1e-6);
            expect(there.rs, `sample ${i}: size`).toBeCloseTo(shot.rs, 9);
            there.disk.elements.forEach((e, k) => expect(e, `sample ${i}: disk frame ${k}`).toBeCloseTo(shot.disk.elements[k], 9));
        });
    });
});

describe('today\'s camera (the stand-in)', () => {
    it('is the render camera moved back, with its aim, hero and rail cameras, and carries nothing', () => {
        const camera = new THREE.PerspectiveCamera(64, 1.6, 0.1, 9000);
        camera.position.set(100, 5400, -300);
        camera.lookAt(140, 5420, -380);
        camera.updateMatrixWorld(true);
        const aim = camera.clone(false);
        aim.position.x += 3;
        const rail = camera.clone(false);
        rail.position.z -= 4;
        Object.assign(camera.userData, {
            aimCamera: aim, heroCamera: null, railCamera: rail, railCarry: new THREE.Vector3(9, 9, 9),
            teleportCount: 4, settleDeepSpace: true,
        });
        const carry = new THREE.Vector3(20, 30, -40);
        const stand = new OdysseyTodayCamera();
        const today = stand.pose(camera, carry);
        expect(today.position.toArray()).toEqual(camera.position.clone().sub(carry).toArray());
        expect(today.quaternion.angleTo(camera.quaternion)).toBe(0);
        expect(today.projectionMatrix.equals(camera.projectionMatrix)).toBe(true);
        expect(today.userData.aimCamera.position.toArray()).toEqual(aim.position.clone().sub(carry).toArray());
        expect(today.userData.railCamera.position.toArray()).toEqual(rail.position.clone().sub(carry).toArray());
        expect(today.userData.heroCamera).toBeNull();
        expect(today.userData.railCarry.length()).toBe(0);
        // Everything else is the render camera's, both ways.
        expect(today.userData.teleportCount).toBe(4);
        today.userData.settleDeepSpace = false;
        expect(camera.userData.settleDeepSpace).toBe(false);
        expect('teleportCount' in today.userData).toBe(true);
        expect(Object.keys(today.userData)).toEqual(expect.arrayContaining(['aimCamera', 'teleportCount']));
        // One object for the chapter's life.
        expect(stand.pose(camera, carry)).toBe(today);
    });
});

describe('the corridor\'s backdrop from chapter 6 on', () => {
    afterEach(() => layRail(null));

    it('is carried with the eye, and parallaxes against today\'s eye; its motes stay round the eye', () => {
        const read = (rate) => {
            layRail(rate);
            const rig = createOdysseyCameraRig();
            const field = new OdysseyCorridorField(new THREE.Scene());
            // Orb 48's park: chapter 7's backdrop comes in (chapter 6's own is motes round the eye).
            const p = rig.parkOf(48);
            const cam = rig.poseAt(p);
            field.update(cam, p, 0.016);
            const carry = cam.userData.railCarry.clone();
            // (The chapters it shows: a hidden one is not moved until it shows.)
            const shown = field._chapters.filter((r) => r.chapterId >= 6 && r.group.visible);
            const layers = shown.flatMap((r) => r.layers
                .filter((l) => !l.follow).map((l) => l.object.position.clone()));
            const motes = shown.flatMap((r) => r.layers
                .filter((l) => l.follow).map((l) => l.object.position.distanceTo(cam.position)));
            field.dispose?.();
            return {
                carry, layers, motes, carried: shown.every((r) => r.carried),
            };
        };
        const today = read(1);
        const longer = read(null);
        expect(longer.carry.length()).toBeGreaterThan(50);
        expect(longer.carried).toBe(true);
        expect(longer.layers.length).toBeGreaterThan(0);
        expect(longer.layers.length).toBe(today.layers.length);
        longer.layers.forEach((at, i) => {
            expect(at.clone().sub(longer.carry).distanceTo(today.layers[i]), `layer ${i}`).toBeLessThan(1e-6);
        });
        expect(longer.motes.length).toBeGreaterThan(0);
        longer.motes.forEach((d) => expect(d).toBe(0));
    });
});

describe('a trip along the longer rail', () => {
    const rig = createOdysseyCameraRig();
    const { cp } = rig;
    const at = (id) => rig.layout.levelPositionsById[id];

    it('eases in the world: the travel measure counts chapter 6\'s extra world', () => {
        [0.5, at(36), at(42), at(47), cp[6], 0.95].forEach((p) => {
            expect(journeyTravelMeasure(p, cp)).toBeCloseTo(plungeTravelMeasure(p, cp) + breachTravelArea(p)
                + cityStretchArea(p, cp) + spaceStretchArea(p, cp), 12);
        });
        expect(journeyTravelTouches(at(40), at(41), cp)).toBe(true);
    });

    it('is given the time for the world it covers', () => {
        // Across the whole stretch: its progress and all of its extra world.
        const across = spaceTravelDistance(at(35), at(48), cp);
        expect(across).toBeCloseTo((at(48) - at(35)) + spaceStretchArea(at(48), cp), 12);
        expect(across).toBeGreaterThan(1.6 * (at(48) - at(35)));
        // Either way round, and plain progress away from it.
        expect(spaceTravelDistance(at(48), at(35), cp)).toBe(across);
        expect(spaceTravelDistance(0.2, 0.4, cp)).toBeCloseTo(0.2, 12);
        expect(spaceTravelDistance(0.9, 0.95, cp)).toBeCloseTo(0.05, 12);
    });
});
