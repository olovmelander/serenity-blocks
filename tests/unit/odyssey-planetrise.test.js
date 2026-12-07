/**
 * THE RINGED GIANT'S REVEAL (docs/ODYSSEY_INTO_SPACE_2026-10.md §10, 2026-12-06). Olov: "i dont want
 * this planet to like drift in like it does, we need to do this smarter when we travelling out to
 * space". From 2026-10-24 to 2026-12-06 the giant rose over the Earth's edge on an arc by progress
 * (the planetrise) and slid ~21 deg against the stars on the way. A rise without moving would have
 * to come up from >= 20 deg below the level, out of the run into the hole's frame, and the owner
 * chose that frame (the galaxy, the hole and the giant together) over the rise. So the giant hangs at
 * ONE place in the world (cosmic-expanse.js PLANET_WORLD_SEAT). While the view leans over the Earth
 * that place lies behind the rail and its orbs, so it fades up on its own beat
 * (DEEP_SPACE_BEATS.giant) once the view has lifted clear of them: after the L38 park, whole at
 * L39's. Played here on the game's own camera (the real controller over the real spline, leaning
 * down over the Earth) with the real chapter-6 environment. The Earth is drawn in front of it (and
 * behind any orb over its disc).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

import {
    createCosmicExpanseEnvironment,
    resolveCh6HeroPlaces,
    SUMMIT_EARTH_REVEAL,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    getChapterPathRange, getOdysseyPathCurve, resolveRailCarry,
} from '../../src/rendering/odyssey/path-utils.js';
import {
    ORBIT_EARTH,
    createOrbitEarth,
    orbitEarthAt,
} from '../../src/rendering/odyssey/composition/odyssey-orbit-earth.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';

const DEG = 180 / Math.PI;

describe('the ringed giant fades up at its one place, once the view is off the Earth', () => {
    const rig = createOdysseyCameraRig();
    const { cp } = rig;
    const span = cp[6] - cp[5];
    const revealStart = cp[5] - (cp[5] - cp[4]) * SUMMIT_EARTH_REVEAL.startBeforeBoundary;
    const env = createCosmicExpanseEnvironment({ particleCount: 200 });
    const range = getChapterPathRange(6, { raw: true });
    env.position.set(range.center.x, range.center.y, range.center.z);
    env.userData.yStart = range.start.y;
    env.userData.yEnd = range.end.y;
    env.userData.chapterOpacity = 1;
    const giant = env.userData.heroPlanet;
    const air = giant.getObjectByName('hero-planet-atmosphere');
    const rings = giant.getObjectByName('hero-planet-rings');
    const body = giant.getObjectByName('hero-planet-surface');
    const places = resolveCh6HeroPlaces(cp);
    const v = new THREE.Vector3();

    /** The giant from the eye at `p`: the lowest elevation (deg) of its body and how near it comes. */
    const at = (p) => {
        const cam = rig.poseAt(p);
        updateCosmicExpanseEnvironment(env, 0.016, 1, cam, p);
        env.updateMatrixWorld(true);
        const extent = (mesh) => {
            const pos = mesh.geometry.attributes.position;
            let bottom = 90;
            let near = Infinity;
            for (let i = 0; i < pos.count; i += 1) {
                v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(cam.position);
                const d = v.length();
                bottom = Math.min(bottom, Math.asin(v.y / d) * DEG);
                near = Math.min(near, d);
            }
            return { bottom, near };
        };
        const earth = orbitEarthAt(p, cp);
        return {
            earth,
            limb: -earth.dip * DEG,
            air: extent(air),
            rings: extent(rings),
            body: extent(body),
            opacity: giant.userData.planet.material.opacity,
            // In today's picture: the far scene keeps pace with the eye on chapter 6's longer rail
            // (odyssey-space-stretch.js), drawn the eye's carry from today's place.
            world: giant.getWorldPosition(new THREE.Vector3()).sub(resolveRailCarry(cam, p)),
        };
    };

    it('fades up between the L38 and L39 parks, at its one place and above the Earth', () => {
        expect(at(revealStart - 0.005).opacity).toBeLessThan(0.01);
        expect(at(rig.parkOf(38)).opacity, 'at the L38 park').toBeLessThan(0.01);
        expect(at(rig.parkOf(39)).opacity, 'at the L39 park').toBeGreaterThan(0.95);
        let shown = 0;
        for (let p = revealStart; p <= cp[6]; p += 0.002) {
            const s = at(p);
            expect(s.world.distanceTo(places.planet), `moved @${p.toFixed(4)}`).toBeLessThan(1e-6);
            if (s.opacity < 0.01) continue;
            shown += 1;
            // Wholly above the Earth's edge whenever it shows: never half behind the limb.
            expect(s.body.bottom, `@${p.toFixed(4)} limb ${s.limb.toFixed(1)}`).toBeGreaterThan(s.limb);
        }
        expect(shown).toBeGreaterThan(10);
    });

    it('fades up in the open: its rings clear of the rail and of every orb, at 16:9 and 4:3', () => {
        // 2026-10-25, Olov on an older reveal ("i dont like the reveal of the planet"): it came up
        // straight behind the rail, with an orb in front of it. Wherever it shows on the way to L39,
        // it hangs right of the rail and its orbs.
        const curve = getOdysseyPathCurve();
        const until = rig.parkOf(39);
        const orbs = Object.values(rig.layout.levelPositionsById)
            .filter((q) => q > revealStart - 0.02 && q < until + 0.03)
            .map((q) => curve.getPointAt(q));
        const centre = new THREE.Vector3();
        const o = new THREE.Vector3();
        rings.geometry.computeBoundingSphere();
        const gaps = { rail: Infinity, orb: Infinity };
        let seen = 0;
        let orbsSeen = 0;
        for (let p = revealStart; p <= until; p += 0.0005) {
            const s = at(p);
            if (s.opacity < 0.05) continue;
            const ringRadius = rings.geometry.boundingSphere.radius
                * new THREE.Vector3().setFromMatrixScale(rings.matrixWorld).x;
            for (const aspect of [16 / 9, 4 / 3]) {
                const cam = rig.camera.clone();
                cam.aspect = aspect;
                cam.updateProjectionMatrix();
                cam.updateMatrixWorld(true);
                if (!rig.inFrame(cam, s.world, 1.2)) continue;
                seen += 1;
                rings.getWorldPosition(centre);
                const d = centre.distanceTo(cam.position);
                // The rings' reach on screen, in ndc heights (x is scaled by the aspect below).
                const reach = Math.tan(Math.asin(Math.min(1, ringRadius / d))) / Math.tan((cam.fov / 2) / DEG);
                centre.project(cam);
                const rail = curve.getPointAt(Math.min(p + 0.01, 1)).project(cam);
                gaps.rail = Math.min(gaps.rail, ((centre.x - rail.x) * aspect) - reach);
                for (const pt of orbs) {
                    o.copy(pt).project(cam);
                    if (o.z > 1 || Math.abs(o.x) > 1.1 || Math.abs(o.y) > 1.1) continue;
                    orbsSeen += 1;
                    gaps.orb = Math.min(gaps.orb, Math.hypot((o.x - centre.x) * aspect, o.y - centre.y) - reach);
                }
            }
        }
        expect(seen).toBeGreaterThan(10);
        expect(orbsSeen).toBeGreaterThan(10);
        expect(gaps.rail, 'rail gap').toBeGreaterThan(0.1);
        expect(gaps.orb, 'orb gap').toBeGreaterThan(0.1);
    });

    it('is drawn behind the Earth, and every orb over the disc in front of it', () => {
        // The Earth's backdrop comes in to `nearRadius` once it covers the world: nearer than any
        // part of the giant while it does, farther than any orb seen over its disc.
        const orbs = Object.values(rig.layout.levelPositionsById)
            .filter((q) => q > cp[5] - span && q < cp[6])
            .map((q) => getOdysseyPathCurve().getPointAt(q));
        const poses = [];
        for (let p = cp[5] - span; p <= cp[6]; p += 0.0025) poses.push(p);
        const at6 = (id) => rig.layout.levelPositionsById[id];
        Object.keys(rig.layout.levelPositionsById).map(Number)
            .filter((id) => at6(id) > cp[5] - span && at6(id) < cp[6])
            .forEach((id) => poses.push(rig.parkOf(id)));
        let covered = 0;
        poses.forEach((p) => {
            const s = at(p);
            if (!s.earth.covers) return;
            covered += 1;
            const nearest = Math.min(s.body.near, s.rings.near, s.air.near);
            expect(nearest, `giant @${p.toFixed(4)}`).toBeGreaterThan(ORBIT_EARTH.nearRadius * 1.1);
            const cam = rig.camera;
            orbs.forEach((pt) => {
                if (!rig.inFrame(cam, pt, 1.05)) return;
                v.copy(pt).sub(cam.position);
                const el = Math.asin(v.y / v.length()) * DEG;
                if (el < s.limb) {
                    const where = `orb over the disc @${p.toFixed(4)}`;
                    expect(v.length(), where).toBeLessThan(ORBIT_EARTH.nearRadius * 0.9);
                }
            });
        });
        expect(covered).toBeGreaterThan(20);
    });

    it('is DRAWN behind the Earth: after the stars, before the backdrop, so the aurora lies over it', () => {
        // 2026-10-31, Olov: "it feels like it is to close the earth and like hiding some of the
        // aurora". The backdrop writes no depth (only its disc's twin does), so whatever draws after
        // it paints over its air and its aurora: the giant drew at 1-3 and did, from the limb up.
        const earth = createOrbitEarth();
        const behind = earth.mesh.renderOrder;
        [body, rings, air].forEach((mesh) => {
            expect(mesh.renderOrder, mesh.name).toBeLessThan(behind);
        });
        expect(body.renderOrder).toBeLessThan(rings.renderOrder);
        expect(rings.renderOrder).toBeLessThan(air.renderOrder);
        [env.userData.starsFar, env.userData.starsNear].filter(Boolean).forEach((stars) => {
            expect(stars.renderOrder, stars.name).toBeLessThan(body.renderOrder);
        });
        earth.dispose();
    });
});
