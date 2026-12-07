/**
 * THE GIANT COMES OUT OF THE EARTH'S SHADOW (2026-12-06, docs/ODYSSEY_INTO_SPACE_2026-10.md
 * section 11). Olov: the giant, the galaxy and the hole "just pops up in front of the eyes from
 * nowhere". The giant faded up as a see-through ghost. It now arrives by light at its one place
 * (odyssey-giant-eclipse.js): a solid body while still black, found by the shadow's own copper
 * light, then the shadow's edge slides off rings, globe, air and moons on one line. Checked here:
 * the arrival's shape, that its end is exactly the giant as it was, and the real chapter 6.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

import {
    aimGiantEclipse,
    createGiantEclipseUniforms,
    GIANT_ECLIPSE,
    giantEclipseAt,
    giantEclipseLightAt,
    giantEclipseReach,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-giant-eclipse.js';
import { GIANT_RINGS } from '../../src/rendering/odyssey/chapter-environments/odyssey-ringed-giant.js';
import { createRingedGiantTSL } from '../../src/rendering/odyssey/chapter-environments/odyssey-ringed-giant.tsl.js';
import { GIANT_MOONS } from '../../src/rendering/odyssey/chapter-environments/odyssey-giant-moons.js';
import {
    createCosmicExpanseEnvironment,
    resolveCh6HeroPlaces,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import { getChapterPathRange } from '../../src/rendering/odyssey/path-utils.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const E = GIANT_ECLIPSE;
const POSES = [0, 0.3, 0.6, 0.9, 0.951, 1];

/**
 * Points of the giant's neighbourhood for a pose, as [along, across, curved]: the rings (each as
 * far along the edge as a point of them can lie), the globe, its air, and the moons (which take a
 * straight edge).
 */
function pointsOf(axisDotPole) {
    const tilt = Math.sqrt(1 - (axisDotPole * axisDotPole));
    const points = [];
    for (let i = 0; i < 48; i += 1) {
        const a = (i / 48) * Math.PI * 2;
        [GIANT_RINGS.from, GIANT_RINGS.to].forEach((r) => {
            const along = r * tilt * Math.cos(a);
            points.push([along, Math.sqrt((r * r) - (along * along)), true]);
        });
        GIANT_MOONS.moons.forEach((m) => {
            const r = m.orbit + m.radius;
            points.push([r * tilt * Math.cos(a), r * Math.sin(a), false]);
        });
        points.push([Math.cos(a), Math.sin(a), true], [E.air * Math.cos(a), E.air * Math.sin(a), true]);
    }
    return points;
}

describe('the arrival\'s shape (giantEclipseAt)', () => {
    it('is nothing at 0 and exactly the giant as it was at 1', () => {
        const reach = giantEclipseReach(0.951);
        expect(giantEclipseAt(0, reach)).toEqual({
            there: 0, found: 0, edge: reach.from, lit: 0,
        });
        expect(giantEclipseAt(1, reach)).toEqual({
            there: 1, found: 1, edge: reach.to, lit: 1,
        });
        // Past the ends, and for a caller with no number: whole.
        expect(giantEclipseAt(1.4, reach)).toEqual(giantEclipseAt(1, reach));
        expect(giantEclipseAt(Number.NaN, reach)).toEqual(giantEclipseAt(1, reach));
        expect(giantEclipseAt(-0.2, reach)).toEqual(giantEclipseAt(0, reach));
    });

    it('is a solid body before it is found, and found before the edge moves', () => {
        // No see-through ghost: while it is becoming solid it has (all but) no light on it.
        for (let out = 0; out <= 1; out += 0.002) {
            const at = giantEclipseAt(out);
            if (at.there < 1) expect(at.found, `out ${out.toFixed(3)}`).toBeLessThan(0.08);
        }
        expect(giantEclipseAt(E.there[1]).there).toBe(1);
        expect(E.found[1]).toBeLessThanOrEqual(E.sweep[0]);
        const reach = giantEclipseReach(0.951);
        expect(giantEclipseAt(E.sweep[0], reach).edge).toBe(reach.from);
        expect(giantEclipseAt(E.sweep[0], reach).found).toBe(1);
    });

    it('only ever comes out: every part rises and the edge leaves without a step', () => {
        POSES.forEach((pose) => {
            const reach = giantEclipseReach(pose);
            let prev = giantEclipseAt(0, reach);
            const stride = 0.002;
            const steady = ((reach.from - reach.to) / (E.sweep[1] - E.sweep[0])) * stride;
            for (let out = stride; out <= 1 + 1e-9; out += stride) {
                const at = giantEclipseAt(out, reach);
                expect(at.there).toBeGreaterThanOrEqual(prev.there);
                expect(at.found).toBeGreaterThanOrEqual(prev.found);
                expect(at.lit).toBeGreaterThanOrEqual(prev.lit);
                expect(at.edge).toBeLessThanOrEqual(prev.edge);
                expect(prev.edge - at.edge, `pose ${pose} out ${out.toFixed(3)}`)
                    .toBeLessThanOrEqual((steady * (1 + E.linger)) + 1e-9);
                prev = at;
            }
        });
    });

    it('lingers over the globe: slowest at the middle of its travel, never still', () => {
        const reach = giantEclipseReach(0.951);
        const speed = (out) => giantEclipseAt(out - 0.005, reach).edge - giantEclipseAt(out + 0.005, reach).edge;
        const [from, to] = E.sweep;
        const middle = speed((from + to) / 2);
        expect(middle).toBeGreaterThan(0);
        expect(middle).toBeLessThan(speed(from + 0.03) * 0.75);
        expect(middle).toBeLessThan(speed(to - 0.03) * 0.75);
        // The middle of the travel is on the globe.
        expect(Math.abs(giantEclipseAt((from + to) / 2, reach).edge)).toBeLessThan(1);
    });
});

describe('the shadow covers everything at the start and nothing at the end, in any pose', () => {
    it('rings, globe, air and moons: all dark at 0, all in plain light at 1', () => {
        POSES.forEach((pose) => {
            const reach = giantEclipseReach(pose);
            expect(reach.top).toBeGreaterThanOrEqual(E.air);
            expect(reach.from).toBeGreaterThanOrEqual(reach.top);
            const start = giantEclipseAt(0, reach).edge;
            const end = giantEclipseAt(1, reach).edge;
            pointsOf(pose).forEach(([along, across, curved]) => {
                expect(giantEclipseLightAt(along, across, start, reach.top, curved), `pose ${pose} start`).toBe(0);
                expect(giantEclipseLightAt(along, across, end, reach.top, curved), `pose ${pose} end`).toBe(1);
            });
        });
    });

    it('the edge reaches the top first and the foot last: one line across all of it', () => {
        const reach = giantEclipseReach(0.951);
        const mid = giantEclipseAt((E.sweep[0] + E.sweep[1]) / 2, reach).edge;
        expect(giantEclipseLightAt(1, 0, mid, reach.top)).toBe(1);
        expect(giantEclipseLightAt(-1, 0, mid, reach.top)).toBe(0);
        // Soft: a penumbra of a good part of the globe's radius, not a knife.
        expect(E.penumbra).toBeGreaterThan(0.3);
        const inside = giantEclipseLightAt(mid + (E.penumbra / 2), 0, mid, reach.top);
        expect(inside).toBeGreaterThan(0.2);
        expect(inside).toBeLessThan(0.8);
        // Slightly curved: far along the edge the light has come a little further.
        expect(giantEclipseLightAt(mid + 0.1, 2, mid, reach.top))
            .toBeGreaterThan(giantEclipseLightAt(mid + 0.1, 0, mid, reach.top));
    });

    it('its own light stays a hint: far below the lit giant, copper, deepening into the shadow', () => {
        [E.edgeGlow, E.deepGlow].forEach((glow) => {
            expect(Math.max(...glow)).toBeLessThan(0.16);
            expect(glow[0]).toBeGreaterThan(glow[1] * 2);
            expect(glow[1]).toBeGreaterThan(glow[2]);
        });
        expect(E.edgeGlow[0]).toBeGreaterThan(E.deepGlow[0] * 2);
        expect(Math.max(...E.edgeGlow) * E.ringGlow).toBeLessThan(0.4);
    });
});

describe('the shadow is aimed once, square to the light', () => {
    it('leaves toward the body that casts it, along the light', () => {
        const u = createGiantEclipseUniforms();
        const up = new THREE.Vector3(0, 1, 0);
        const light = new THREE.Vector3(-0.04, 0.49, -0.87).normalize();
        const pole = new THREE.Vector3(-0.3, 0.85, 0.44).normalize();
        const reach = aimGiantEclipse(u, up, light, pole);
        const axis = u.uEclipseAxis.value;
        const across = u.uEclipseAcross.value;
        expect(axis.length()).toBeCloseTo(1, 9);
        expect(across.length()).toBeCloseTo(1, 9);
        expect(axis.dot(light)).toBeCloseTo(0, 9);
        expect(across.dot(light)).toBeCloseTo(0, 9);
        expect(across.dot(axis)).toBeCloseTo(0, 9);
        expect(axis.dot(up)).toBeGreaterThan(0.8);
        expect(reach).toEqual(giantEclipseReach(axis.dot(pole)));
        // The light straight along `away`: still a direction square to it.
        aimGiantEclipse(u, up, up, pole);
        expect(u.uEclipseAxis.value.length()).toBeCloseTo(1, 9);
        expect(u.uEclipseAxis.value.dot(up)).toBeCloseTo(0, 9);
    });
});

describe('the giant\'s materials carry the shadow', () => {
    const giant = createRingedGiantTSL(uniform(0));
    const meshes = [giant.surface.mesh, giant.rings.mesh, giant.air.mesh, giant.moons.mesh];

    it('is out of the shadow until a chapter plays it (chapter 7, the playground, a headless build)', () => {
        const reach = giantEclipseReach();
        const whole = giantEclipseAt(1, reach);
        expect(giant.uniforms.uEclipse.value.toArray()).toEqual([whole.edge, 1, 1, reach.top]);
    });

    it('plays `out` into the uniforms, for the pose it was aimed at', () => {
        const light = new THREE.Vector3(-0.04, 0.49, -0.87).normalize();
        const pole = new THREE.Vector3(-0.3, 0.85, 0.44).normalize();
        giant.aimShadow(new THREE.Vector3(0, 1, 0), light, pole);
        const reach = giantEclipseReach(giant.uniforms.uEclipseAxis.value.dot(pole));
        [0, 0.2, 0.5, 0.8, 1].forEach((out) => {
            giant.setOut(out);
            const at = giantEclipseAt(out, reach);
            const [edge, found, lit, span] = giant.uniforms.uEclipse.value.toArray();
            expect(edge).toBeCloseTo(at.edge, 6);
            expect(found).toBeCloseTo(at.found, 6);
            expect(lit).toBeCloseTo(at.lit, 6);
            expect(span).toBeCloseTo(reach.top, 6);
        });
    });

    it('builds on both backends, every part reading the one shadow', () => {
        [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]].forEach(([label, Builder]) => {
            meshes.forEach((mesh) => {
                const out = build(Builder, mesh);
                const where = `${label} ${mesh.name}`;
                expect(out.thrown, `${where} ${out.thrown?.stack ?? ''}`).toBeUndefined();
                expect(out.heard, where).toEqual([]);
                expect(out.fragment, where).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
                // The shadow's uniforms reach the fragment stage of each.
                expect(out.fragment, where).toMatch(/uEclipse|nodeUniform/);
                if (label === 'WGSL') expect(unassignedReads(out.fragment), where).toEqual([]);
            });
        });
    }, 60_000);
});

describe('on the real chapter 6', () => {
    const rig = createOdysseyCameraRig();
    const { cp } = rig;
    const env = createCosmicExpanseEnvironment({ particleCount: 200 });
    const range = getChapterPathRange(6, { raw: true });
    env.position.set(range.center.x, range.center.y, range.center.z);
    env.userData.yStart = range.start.y;
    env.userData.yEnd = range.end.y;
    env.userData.chapterOpacity = 1;
    const hero = env.userData.heroPlanet;
    const { giant } = hero.userData;
    const body = hero.getObjectByName('hero-planet-surface');
    const at = (p, hold = null) => {
        const cam = rig.poseAt(p);
        if (hold === null) delete cam.userData.deepSpaceHold;
        else cam.userData.deepSpaceHold = { giant: hold };
        updateCosmicExpanseEnvironment(env, 0.016, 1, cam, p);
        const [edge, found, lit, span] = giant.uniforms.uEclipse.value.toArray();
        return {
            edge, found, lit, span, opacity: hero.visible ? body.material.opacity : 0,
        };
    };

    it('aims the shadow to leave downward, toward the Earth, square to the giant\'s light', () => {
        at(rig.parkOf(39));
        const places = resolveCh6HeroPlaces(cp);
        const axis = giant.uniforms.uEclipseAxis.value;
        expect(axis.length()).toBeCloseTo(1, 6);
        expect(axis.dot(places.planetLight)).toBeCloseTo(0, 6);
        expect(axis.y).toBeGreaterThan(0.7);
    });

    it('is not there at the L38 park, and whole at the L39 park', () => {
        const before = at(rig.parkOf(38));
        expect(before.opacity).toBe(0);
        expect(before.found).toBe(0);
        const after = at(rig.parkOf(39));
        expect(after.opacity).toBe(1);
        expect(after.found).toBe(1);
        expect(after.lit).toBe(1);
        expect(after.edge).toBeCloseTo(-after.span - E.penumbra, 6);
    });

    it('is never a ghost on the way: solid from the first tenth, the shadow still wholly on it', () => {
        const park = rig.parkOf(39);
        const solid = at(park, 0.1);
        expect(solid.opacity).toBe(1);
        expect(solid.found).toBeLessThan(0.3);
        expect(solid.lit).toBe(0);
        const found = at(park, E.sweep[0]);
        expect(found.opacity).toBe(1);
        expect(found.found).toBe(1);
        expect(found.lit).toBe(0);
        const half = at(park, 0.6);
        expect(half.opacity).toBe(1);
        expect(Math.abs(half.edge)).toBeLessThan(1);
        expect(half.lit).toBeGreaterThan(0.2);
        expect(half.lit).toBeLessThan(0.8);
        expect(at(park).lit).toBe(1);
    });
});
