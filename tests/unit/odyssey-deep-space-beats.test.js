/**
 * DEEP SPACE, ONE THING AT A TIME (2026-10-24, step 5 of docs/ODYSSEY_INTO_SPACE_2026-10.md).
 * Past the 5->6 boundary the Earth's aurora comes first; the Milky Way, the gas
 * and the black hole's light used to arrive in the same 0.005 of progress under them. Each now
 * comes up in clear sky after the one before (DEEP_SPACE_BEATS), played here by progress and on
 * the real chapter 6 driven by the game's own camera.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

import {
    createCosmicExpanseEnvironment,
    DEEP_SPACE_BEATS,
    DEEP_SPACE_LEAD,
    DEEP_SPACE_PACE,
    followDeepSpaceBeats,
    resolveDeepSpaceBeats,
    updateCosmicExpanseEnvironment,
    CH6_AMBIENT_ALL,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { GREAT_HOLE_ARRIVAL } from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-life.js';
import {
    GREAT_HOLE_HANDOVER,
    resetGreatHoleHandover,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-handover.js';
import { createBakedVoidSkyTSL } from '../../src/rendering/odyssey/chapter-environments/odyssey-cosmic-backdrop.js';
import { getChapterPathRange } from '../../src/rendering/odyssey/path-utils.js';
import { ORBIT_EARTH_SCHEDULE, orbitEarthAt } from '../../src/rendering/odyssey/composition/odyssey-orbit-earth.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const rig = createOdysseyCameraRig();
const { cp } = rig;
const b = cp[5];
const span = cp[6] - b;
const at = (f) => b + span * f;

describe('DEEP_SPACE_BEATS — by progress', () => {
    it('is whole without a layout, nothing before its beat and whole after it', () => {
        expect(resolveDeepSpaceBeats(0.8, null)).toEqual({
            galaxy: 1, giant: 1, milkyWay: 1, nebula: 1, hole: 1,
        });
        Object.entries(DEEP_SPACE_BEATS).forEach(([name, [from, to]]) => {
            expect(resolveDeepSpaceBeats(at(from) - 1e-4, cp)[name], name).toBe(0);
            expect(resolveDeepSpaceBeats(at(to) + 1e-4, cp)[name], name).toBe(1);
        });
        const sweep = [];
        for (let p = b; p <= cp[6]; p += 0.001) sweep.push([p, resolveDeepSpaceBeats(p, cp)]);
        sweep.slice(1).forEach(([p, s], i) => {
            const before = sweep[i][1];
            Object.keys(DEEP_SPACE_BEATS).forEach((k) => {
                expect(s[k], `${k} @${p.toFixed(3)}`).toBeGreaterThanOrEqual(before[k]);
            });
        });
    });

    it('waits for the aurora to go out, then comes up one thing at a time: the giant first', () => {
        const [giantFrom] = DEEP_SPACE_BEATS.giant;
        expect(orbitEarthAt(at(giantFrom), cp).aurora).toBeLessThan(0.05);
        expect(DEEP_SPACE_BEATS.milkyWay[0]).toBeGreaterThanOrEqual(ORBIT_EARTH_SCHEDULE.auroraOut[1]);
        // Each starts once the one before is well under way, and is whole after it.
        const order = ['giant', 'milkyWay', 'nebula', 'hole'];
        for (let i = 1; i < order.length; i += 1) {
            const [from, to] = DEEP_SPACE_BEATS[order[i]];
            const [, beforeTo] = DEEP_SPACE_BEATS[order[i - 1]];
            expect(resolveDeepSpaceBeats(at(from), cp)[order[i - 1]], order[i]).toBeGreaterThan(0.25);
            expect(to, order[i]).toBeGreaterThan(beforeTo);
        }
    });

    it('the galaxy comes out while the aurora goes out, on one move: from the L37 park to the L38 park', () => {
        const [from, to] = DEEP_SPACE_BEATS.galaxy;
        expect(rig.parkOf(37)).toBeLessThanOrEqual(at(from));
        expect(rig.parkOf(38)).toBeGreaterThanOrEqual(at(to));
        expect(resolveDeepSpaceBeats(rig.parkOf(37), cp).galaxy).toBe(0);
        expect(resolveDeepSpaceBeats(rig.parkOf(38), cp).galaxy).toBe(1);
        // The aurora is still up where it starts and all but out where it is whole.
        expect(orbitEarthAt(at(from), cp).aurora).toBeGreaterThan(0.2);
        expect(orbitEarthAt(at(to), cp).aurora).toBeLessThan(0.1);
        // The giant after it, on the next move.
        expect(DEEP_SPACE_BEATS.giant[0]).toBeGreaterThanOrEqual(to);
        expect(resolveDeepSpaceBeats(rig.parkOf(38), cp).giant).toBe(0);
        expect(resolveDeepSpaceBeats(rig.parkOf(39), cp).giant).toBe(1);
    });
});

describe('the beats play out in time (DEEP_SPACE_PACE)', () => {
    // 2026-12-06, Olov: they "just pops up in front of the eyes from nowhere". An orb chosen in its
    // own chapter moves the rail's progress in one frame, so a beat keyed to progress alone went
    // from nothing to whole in that frame.
    const names = Object.keys(DEEP_SPACE_BEATS);
    const all = (v) => Object.fromEntries(names.map((name) => [name, v]));
    const nothing = all(0);
    const whole = all(1);

    it('has a pace for every beat, in seconds and not in frames', () => {
        expect(Object.keys(DEEP_SPACE_PACE).sort()).toEqual([...names].sort());
        Object.entries(DEEP_SPACE_PACE).forEach(([name, { up, down }]) => {
            expect(up, name).toBeGreaterThanOrEqual(5);
            expect(down, name).toBeGreaterThanOrEqual(2);
        });
    });

    it('follows a jumped target no faster than its pace, up and down, and lands on it', () => {
        // Each beat alone, the ones before it out already.
        names.forEach((name, i) => {
            const from = Object.fromEntries(names.map((other, j) => [other, j < i ? 1 : 0]));
            const after = followDeepSpaceBeats(from, { ...from, [name]: 1 }, 1);
            expect(after[name], name).toBeCloseTo(1 / DEEP_SPACE_PACE[name].up, 9);
        });
        let shown = nothing;
        for (let i = 0; i < 60; i += 1) shown = followDeepSpaceBeats(shown, whole, 0.5);
        expect(shown).toEqual(whole);
        // Going back, all at once: nothing waits to leave.
        const back = followDeepSpaceBeats(whole, nothing, 1);
        Object.entries(DEEP_SPACE_PACE).forEach(([name, { down }]) => {
            expect(back[name], name).toBeCloseTo(1 - (1 / down), 9);
        });
    });

    it('starts one thing at a time after a move over several orbs (DEEP_SPACE_LEAD)', () => {
        const first = followDeepSpaceBeats(nothing, whole, 1);
        expect(first.galaxy).toBeCloseTo(1 / DEEP_SPACE_PACE.galaxy.up, 9);
        names.slice(1).forEach((name) => expect(first[name], name).toBe(0));
        // Each starts when the one before it is half out.
        const startedAt = {};
        let shown = nothing;
        for (let t = 0.1; t < 40; t += 0.1) {
            shown = followDeepSpaceBeats(shown, whole, 0.1);
            for (const name of names) {
                if (shown[name] > 0 && startedAt[name] === undefined) startedAt[name] = t;
            }
        }
        names.slice(1).forEach((name, i) => {
            const lead = names[i];
            const gap = startedAt[name] - startedAt[lead];
            expect(gap, `${name} after ${lead}`).toBeGreaterThan((DEEP_SPACE_LEAD * DEEP_SPACE_PACE[lead].up) - 0.2);
            expect(gap, `${name} after ${lead}`).toBeLessThan((DEEP_SPACE_LEAD * DEEP_SPACE_PACE[lead].up) + 0.3);
        });
        // A beat whose lead is going no further is not held (parked where two beats overlap).
        const parked = {
            ...whole, milkyWay: 0.3, nebula: 0.1, hole: 0,
        };
        const there = followDeepSpaceBeats({ ...parked, nebula: 0 }, parked, 0.3);
        expect(there.nebula).toBeCloseTo(0.3 / DEEP_SPACE_PACE.nebula.up, 9);
    });

    it('is the target itself with nothing shown yet, and holds still on a frame of no time', () => {
        expect(followDeepSpaceBeats(null, whole, 0.016)).toBe(whole);
        expect(followDeepSpaceBeats(nothing, whole, 0)).toEqual(nothing);
        expect(followDeepSpaceBeats(nothing, whole, Number.NaN)).toEqual(nothing);
    });

    it('follows the slow drift along the rail closely: the eye sees the beats as they are laid out', () => {
        // The idle drift covers ~0.00065 of progress a second. Only the galaxy's one-move beat is
        // steeper than its pace there, and it lands within a few seconds.
        const perSecond = 0.00065;
        const late = all(0);
        let shown = null;
        for (let p = at(0.15); p <= at(0.75); p += perSecond / 30) {
            const target = resolveDeepSpaceBeats(p, cp);
            shown = followDeepSpaceBeats(shown, target, 1 / 30);
            for (const name of names) {
                late[name] = Math.max(late[name], Math.abs(shown[name] - target[name]));
            }
        }
        names.filter((name) => name !== 'galaxy').forEach((name) => {
            expect(late[name], name).toBeLessThan(0.05);
        });
        expect(late.galaxy).toBeLessThan(0.45);
        expect(shown).toEqual(whole);
    });

    describe('on the real chapter 6', () => {
        const env = createCosmicExpanseEnvironment({ particleCount: 200 });
        const range = getChapterPathRange(6, { raw: true });
        env.position.set(range.center.x, range.center.y, range.center.z);
        env.userData.yStart = range.start.y;
        env.userData.yEnd = range.end.y;
        env.userData.chapterOpacity = 1;
        // Its own camera: the live signals written on it must not reach the other suites.
        const liveRig = createOdysseyCameraRig();
        const before = liveRig.parkOf(38);
        const after = liveRig.parkOf(39);
        const giantAt = (p, seconds, seen) => {
            const cam = liveRig.poseAt(p);
            Object.keys(cam.userData).forEach((key) => { delete cam.userData[key]; });
            Object.assign(cam.userData, seen);
            updateCosmicExpanseEnvironment(env, seconds, 1, cam, p);
            expect(env.userData.heroArrivals.giantOut).toBe(env.userData.deepSpaceBeats.giant);
            return env.userData.deepSpaceBeats.giant;
        };

        it('plays the giant\'s arrival out when the player moves to its orb', () => {
            const live = { teleportCount: 3, settleCount: 1, inCloseUp: true };
            expect(giantAt(before, 0.016, live)).toBe(0);
            // The move: the progress jumps (one more teleport) with the eye in a close-up.
            const moved = { ...live, teleportCount: 4 };
            expect(giantAt(after, 0.016, moved)).toBeCloseTo(0.016 / DEEP_SPACE_PACE.giant.up, 9);
            expect(giantAt(after, 1, moved)).toBeCloseTo(1.016 / DEEP_SPACE_PACE.giant.up, 9);
            expect(env.userData.deepSpaceTargets.giant).toBe(1);
            for (let i = 0; i < 40; i += 1) giantAt(after, 0.25, moved);
            expect(giantAt(after, 0.016, moved)).toBe(1);
            // And back: the shadow takes it again, quicker.
            const back = { ...moved, teleportCount: 5 };
            expect(giantAt(before, 1, back)).toBeCloseTo(1 - (1 / DEEP_SPACE_PACE.giant.down), 9);
        });

        it('shows the place whole after any other jump, a settled opening, or when asked', () => {
            const live = { teleportCount: 10, settleCount: 2, inCloseUp: false };
            expect(giantAt(before, 0.016, live)).toBe(0);
            // A capture harness parks the rail camera: a jump with no close-up.
            expect(giantAt(after, 0.016, { ...live, teleportCount: 11 })).toBe(1);
            expect(giantAt(before, 0.016, { ...live, teleportCount: 12 })).toBe(0);
            // The map opens on an orb (settleAt), the eye in its close-up.
            expect(giantAt(after, 0.016, { teleportCount: 13, settleCount: 3, inCloseUp: true })).toBe(1);
            // A capture asks for it with the eye in a close-up; the request is used once.
            const asking = {
                teleportCount: 14, settleCount: 3, inCloseUp: true, settleDeepSpace: true,
            };
            expect(giantAt(before, 0.016, asking)).toBe(0);
            expect(liveRig.camera.userData.settleDeepSpace).toBe(false);
            // No live journey camera (a headless caller, this rig as it is): the target, always.
            expect(giantAt(after, 0.016, {})).toBe(1);
            expect(giantAt(before, 0.016, {})).toBe(0);
        });

        it('queues the arrivals after a move over several orbs, and not on a ride or a scroll', () => {
            const beatsAt = (p, seconds, seen) => {
                giantAt(p, seconds, seen);
                return env.userData.deepSpaceBeats;
            };
            const from = liveRig.parkOf(37);
            const to = liveRig.parkOf(41);
            // A ride between chapters or a scroll: the progress moves on with no jump. Each beat
            // keeps its pace and none waits for another.
            const riding = { teleportCount: 30, settleCount: 5, inCloseUp: false };
            beatsAt(from, 0.016, { ...riding, settleDeepSpace: true });
            const ride = beatsAt(to, 1, riding);
            expect(ride.galaxy).toBeCloseTo(1 / DEEP_SPACE_PACE.galaxy.up, 9);
            expect(ride.giant).toBeCloseTo(1 / DEEP_SPACE_PACE.giant.up, 9);
            expect(ride.milkyWay).toBeCloseTo(1 / DEEP_SPACE_PACE.milkyWay.up, 9);
            // The same distance as a move to an orb: one at a time.
            const close = { teleportCount: 31, settleCount: 5, inCloseUp: true };
            beatsAt(from, 0.016, { ...close, settleDeepSpace: true });
            const move = beatsAt(to, 1, { ...close, teleportCount: 32 });
            expect(move.galaxy).toBeCloseTo(1 / DEEP_SPACE_PACE.galaxy.up, 9);
            expect(move.giant).toBe(0);
            expect(move.milkyWay).toBe(0);
        });

        it('holds a beat where a capture asks, and goes on from there when let go', () => {
            const live = { teleportCount: 20, settleCount: 4, inCloseUp: true };
            expect(giantAt(after, 0.016, live)).toBe(1);
            expect(giantAt(after, 0.5, { ...live, deepSpaceHold: { giant: 0.4 } })).toBe(0.4);
            expect(env.userData.deepSpaceBeats.milkyWay).toBe(env.userData.deepSpaceTargets.milkyWay);
            expect(giantAt(after, 0.7, live)).toBeCloseTo(0.4 + (0.7 / DEEP_SPACE_PACE.giant.up), 9);
        });
    });
});

describe('the hole glides with the eye on a move (odyssey-great-hole-handover.js)', () => {
    // It rides the path and grows by progress; a move to an orb jumps the progress in one frame,
    // and its place and size stepped with it while the eye took ~1.4 s to arrive.
    const setUp = () => {
        resetGreatHoleHandover();
        const env = createCosmicExpanseEnvironment({ particleCount: 200 });
        const range = getChapterPathRange(6, { raw: true });
        env.position.set(range.center.x, range.center.y, range.center.z);
        env.userData.yStart = range.start.y;
        env.userData.yEnd = range.end.y;
        env.userData.chapterOpacity = 1;
        const liveRig = createOdysseyCameraRig();
        const hole = env.userData.blackHole;
        const seenAt = (p, seconds, seen) => {
            const cam = liveRig.poseAt(p);
            Object.keys(cam.userData).forEach((key) => { delete cam.userData[key]; });
            Object.assign(cam.userData, seen);
            updateCosmicExpanseEnvironment(env, seconds, 1, cam, p);
            // In the world: the chapter is moved with the eye's carry on its longer rail
            // (odyssey-space-stretch.js), so its group stands somewhere else at every eye.
            return { scale: hole.scale.x, place: hole.position.clone().add(env.position) };
        };
        return { liveRig, seenAt };
    };
    const live = { teleportCount: 1, settleCount: 1, inCloseUp: true };
    const settledAt = { ...live, settleDeepSpace: true };

    it('on the real chapter 6: no step in the hole\'s size or place on the move from L43 to L44', () => {
        const { liveRig, seenAt } = setUp();
        const from = seenAt(liveRig.parkOf(43), 0.016, live);
        const there = seenAt(liveRig.parkOf(44), 0.016, settledAt);
        expect(there.scale).toBeGreaterThan(from.scale * 1.01);
        // Back at L43, settled; then the move.
        seenAt(liveRig.parkOf(43), 0.016, settledAt);
        const moved = { ...live, teleportCount: 2 };
        const first = seenAt(liveRig.parkOf(44), 0.016, moved);
        expect(first.scale).toBeCloseTo(from.scale, 6);
        expect(first.place.distanceTo(from.place)).toBeLessThan(1e-6);
        let last = first;
        const steps = [];
        for (let t = 0; t < GREAT_HOLE_HANDOVER.glideSeconds + 0.05; t += 0.1) {
            const now = seenAt(liveRig.parkOf(44), 0.1, moved);
            // Never more than a fifth of the way in a tenth of a second.
            expect(Math.abs(now.scale - last.scale)).toBeLessThan(Math.abs(there.scale - from.scale) * 0.2);
            steps.push(now.place.distanceTo(last.place));
            last = now;
        }
        // Eased at both ends, as the eye's glide is: the first and last steps are the smallest.
        expect(steps[0]).toBeLessThan(Math.max(...steps) * 0.25);
        expect(steps[steps.length - 1]).toBeLessThan(Math.max(...steps) * 0.25);
        // There exactly once the glide is over, and it stays.
        expect(last.scale).toBe(there.scale);
        expect(last.place.distanceTo(there.place)).toBe(0);
        expect(seenAt(liveRig.parkOf(44), 0.1, moved).place.distanceTo(there.place)).toBe(0);
    });

    it('goes there in a straight line: a move over many orbs does not swing it along the rail\'s bends', () => {
        // It used to ride there by a progress that lagged the rail's, and from L48 back to L44 the
        // rail's bends took it across the sky (8.9 degrees of hole to 11.2 and down to 4.5).
        const { liveRig, seenAt } = setUp();
        const there = seenAt(liveRig.parkOf(40), 0.016, settledAt);
        const from = seenAt(liveRig.parkOf(46), 0.016, settledAt);
        const moved = { ...live, teleportCount: 2 };
        const way = there.place.clone().sub(from.place);
        const length = way.length();
        way.normalize();
        let along = -1e-9;
        let { scale } = from;
        for (let t = 0; t < GREAT_HOLE_HANDOVER.glideSeconds + 0.05; t += 0.05) {
            const now = seenAt(liveRig.parkOf(40), 0.05, moved);
            const gone = now.place.clone().sub(from.place);
            const on = gone.dot(way);
            // On the line from where it stood to where it belongs, never off it and never back.
            expect(gone.clone().addScaledVector(way, -on).length()).toBeLessThan(length * 1e-9 + 1e-6);
            expect(on).toBeGreaterThanOrEqual(along);
            along = on;
            // And its size goes one way only, from the one to the other.
            expect(now.scale).toBeLessThanOrEqual(scale + 1e-12);
            expect(now.scale).toBeGreaterThanOrEqual(there.scale - 1e-12);
            ({ scale } = now);
        }
        expect(along).toBeCloseTo(length, 6);
    });

    it('takes the eye\'s own time, picks a second move up from where it is, and does not glide where shown settled', () => {
        const { liveRig, seenAt } = setUp();
        const from = seenAt(liveRig.parkOf(43), 0.016, settledAt);
        const there = seenAt(liveRig.parkOf(44), 0.016, settledAt);
        // Shown settled: at its place at once.
        expect(seenAt(liveRig.parkOf(43), 0.016, settledAt).place.distanceTo(from.place)).toBe(0);
        // The eye's glide takes 2 s: half-way after 1 s (the ease is even about its middle).
        const moved = { ...live, teleportCount: 2, glideSeconds: 2 };
        seenAt(liveRig.parkOf(44), 0, moved);
        const half = seenAt(liveRig.parkOf(44), 1, moved);
        expect(half.place.distanceTo(from.place)).toBeCloseTo(there.place.distanceTo(from.place) / 2, 6);
        // A second move while it glides: from where it is shown, not from where it would be.
        const back = seenAt(liveRig.parkOf(43), 0, { ...moved, teleportCount: 3 });
        expect(back.place.distanceTo(half.place)).toBeLessThan(1e-9);
        expect(back.scale).toBeCloseTo(half.scale, 9);
    });
});

describe('chapter 6 stages its sky on the beats', () => {
    const env = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
    const range = getChapterPathRange(6, { raw: true });
    env.position.set(range.center.x, range.center.y, range.center.z);
    env.userData.yStart = range.start.y;
    env.userData.yEnd = range.end.y;
    env.userData.chapterOpacity = 1;
    const u = env.userData;
    const opacity = (o) => (o?.visible ? o.material.opacity : 0);
    const play = (p) => {
        updateCosmicExpanseEnvironment(env, 0.016, 10, rig.poseAt(p), p);
        return u;
    };

    it('keeps space dark and clear between the aurora and the Milky Way', () => {
        // Just before the Milky Way: the dome owns the background, near-black; the hole is there
        // at its full size (its shadow, opened in the dark: black on black), unlit, its lens not
        // drawn; no far stars, no gas, no debris.
        play(at(DEEP_SPACE_BEATS.milkyWay[0]) - 0.001);
        expect(u.uniforms.uVoidSkyOpacity.value).toBeGreaterThan(0.99);
        expect(u.uniforms.uVoidSkyGlow.value).toBe(0);
        expect(opacity(u.starsFar)).toBe(0);
        expect(u.nebulaField.userData.uReveal.value).toBe(0);
        expect(u.omenArrival).toMatchObject({
            starlight: 0, ringFire: 0, front: GREAT_HOLE_ARRIVAL.frontFrom, lit: 0,
        });
        expect(u.omenArrival.shadow).toBeGreaterThan(0.99);
        expect(u.blackHole.userData.shadow.scale.x).toBeGreaterThan(0.99);
        expect(u.blackHole.userData.lens.mesh.visible).toBe(false);
        expect(u.blackHole.visible).toBe(true);
        expect(u.debris.visible).toBe(false);
        expect(u.diskLight.intensity).toBe(0);
    });

    it('brings up the Milky Way before the gas, and the gas before the hole\'s light', () => {
        play(at(DEEP_SPACE_BEATS.nebula[0]));
        expect(u.uniforms.uVoidSkyGlow.value).toBeGreaterThan(0.4);
        expect(u.nebulaField.userData.uReveal.value).toBe(0);
        // The Milky Way has found the hole by then: a hairline of bent starlight, the lens drawn.
        expect(u.omenArrival.starlight).toBeGreaterThan(0);
        expect(u.omenArrival.ringFire).toBe(0);
        expect(u.blackHole.userData.lens.mesh.visible).toBe(true);
        play(at(DEEP_SPACE_BEATS.hole[0]));
        expect(u.nebulaField.userData.uReveal.value).toBeGreaterThan(0.2);
        // No fire yet: the ring is starlight, no gas alight.
        const lens = u.blackHole.userData.lens.uniforms;
        expect(u.omenArrival.ringFire).toBe(0);
        expect(lens.ringFire.value).toBe(0);
        expect(lens.fireFront.value).toBe(GREAT_HOLE_ARRIVAL.frontFrom);
        expect(lens.starlight.value).toBeGreaterThan(0.9 * GREAT_HOLE_ARRIVAL.starlight);
    });

    it('never opens the shadow of the hole on the aurora: only in the dark after it, before the Milky Way', () => {
        const shadowAt = (f) => play(at(f)).blackHole.userData.shadow.scale.x;
        expect(shadowAt(ORBIT_EARTH_SCHEDULE.auroraOut[0])).toBeLessThan(0.01);
        expect(shadowAt(DEEP_SPACE_BEATS.giant[0])).toBeLessThan(0.01);
        expect(orbitEarthAt(at(DEEP_SPACE_BEATS.giant[0]), cp).aurora).toBeLessThan(0.05);
        expect(shadowAt(DEEP_SPACE_BEATS.giant[1])).toBe(1);
        expect(u.uniforms.uVoidSkyGlow.value).toBeLessThan(0.01);
    });

    it('has the whole sky up once the beats are done', () => {
        play(at(DEEP_SPACE_BEATS.hole[1]) + 0.002);
        expect(u.uniforms.uVoidSkyGlow.value).toBe(1);
        expect(opacity(u.starsFar)).toBeGreaterThan(0.95);
        expect(u.nebulaField.userData.uReveal.value).toBeGreaterThan(0.95);
        expect(u.blackHole.userData.uReveal.value).toBeGreaterThan(0.95);
        // The hole as it was composed: all flame, every radius of its disk alight.
        const lens = u.blackHole.userData.lens.uniforms;
        expect(lens.fireFront.value).toBe(GREAT_HOLE_ARRIVAL.frontTo);
        expect(lens.ringFire.value).toBe(1);
        expect(lens.starlight.value).toBe(0);
        expect(u.blackHole.userData.shadow.scale.x).toBe(1);
        expect(u.debris.visible).toBe(true);
    });
});

describe('the void dome\'s glow', () => {
    it('defaults whole (chapter 7 seats the same sky) and builds on both backends', () => {
        const { mesh } = createBakedVoidSkyTSL(uniform(0), uniform(0.3), uniform(1), {}, uniform(0.5));
        [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]].forEach(([label, Builder]) => {
            const out = build(Builder, mesh);
            expect(out.thrown, `${label} ${out.thrown?.stack ?? ''}`).toBeUndefined();
            expect(out.heard, label).toEqual([]);
            expect(out.fragment, label).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
            if (label === 'WGSL') expect(unassignedReads(out.fragment)).toEqual([]);
        });
        expect(createBakedVoidSkyTSL.length).toBeLessThanOrEqual(5);
    });
});
