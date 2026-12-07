/**
 * CHAPTER 6 HOLDS ONE FRAME (2026-12-07; the owner: "Start with the hero shot and get its
 * composition and layout exactly right, with each element sitting precisely where it belongs in the
 * frame ... the black hole held steady as we approach it"). From orb 39 to orb 48 the rail's camera
 * holds one picture: the black hole on the spot chapter 7's lock gives it, the galaxy upper left,
 * the ringed giant lower right, on one diagonal through the hole (OdysseyCameraController.js,
 * CHAPTER_6_HERO_AIM; the seats in cosmic-expanse.js). It replaces the per-orb pans of 2026-11-02
 * ("one hero at a time"), which turned the hole out of the frame's middle at every orb; each orb's
 * own hero is now its close-up's (odyssey-ch6-close-ups.js). On the game's own camera (the rig) and
 * the real chapter environment.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveChapterFramingForProgress } from '../../src/rendering/odyssey/OdysseyCameraController.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';
import {
    getChapterPathRange, getOdysseyPathCurve, resolveRailCarry,
} from '../../src/rendering/odyssey/path-utils.js';
import {
    createCosmicExpanseEnvironment,
    GALAXY_SKY_SEAT,
    GIANT_BLACK_HOLE_INFALL,
    PLANET_WORLD_SEAT,
    resolveCh6HeroPlaces,
    resolveGiantDrawDepth,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    HERO_PLANET_RADIUS,
    HERO_PLANET_RINGS,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.tsl.js';
import {
    resolveGreatHoleFallPosition,
    resolveGreatHoleLockPosition,
    resolveHeroSeatCamera,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.tsl.js';
import {
    GREAT_HOLE_LENS_CARRIER,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-lens.tsl.js';
import {
    resolveBlackHoleFall,
    resolveBlackHoleFallDepth,
} from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import {
    resolveGreatHolePlace,
} from '../../src/rendering/odyssey/chapter-environments/odyssey-great-hole-place.js';

// The window the frame was solved in (1464x958) and 16:9; and the narrowest and widest windows.
const SOLVED = 1464 / 958;
const FRAMES = [SOLVED, 16 / 9];
const ALL_FRAMES = [4 / 3, SOLVED, 16 / 9, 21 / 9];
// The orbs the frame holds over: from the first orb past the lift off the Earth to the run-in.
const HELD = [39, 40, 41, 42, 43, 44, 45, 46, 47, 48];

describe('Odyssey chapter 6 holds one frame (real camera, real heroes)', () => {
    const rig = createOdysseyCameraRig();
    const { cp, layout } = rig;
    const curve = getOdysseyPathCurve();
    const env = createCosmicExpanseEnvironment({ particleCount: 200 });
    // (On today's rail, where the chapter is authored: it is moved with the eye's carry.)
    const range = getChapterPathRange(6, { raw: true });
    env.position.set(range.center.x, range.center.y, range.center.z);
    env.userData.yStart = range.start.y;
    env.userData.yEnd = range.end.y;
    env.userData.chapterOpacity = 1;
    const place = resolveGreatHolePlace(cp, new THREE.Vector3());
    const places = resolveCh6HeroPlaces(cp);
    const park = (id) => rig.parkOf(id);
    const ringOuter = Math.max(...HERO_PLANET_RINGS.outer) / HERO_PLANET_RADIUS;
    const probe = new THREE.PerspectiveCamera();

    /** The game's camera at progress `p`, and where its heroes fall on screen at `aspect`. */
    function viewAtProgress(p, aspect = 16 / 9) {
        const cam = rig.poseAt(p);
        updateCosmicExpanseEnvironment(env, 0.016, 1, cam, p);
        env.updateMatrixWorld(true);
        probe.copy(cam);
        probe.aspect = aspect;
        probe.updateProjectionMatrix();
        probe.updateMatrixWorld(true);
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(probe.fov / 2));
        const at = (world) => {
            const ndc = world.clone().project(probe);
            return new THREE.Vector2(ndc.x, ndc.y);
        };
        const { blackHole, heroPlanet, galaxy } = env.userData;
        const giantWorld = heroPlanet.getWorldPosition(new THREE.Vector3());
        const giantDist = giantWorld.distanceTo(probe.position);
        return {
            cam,
            hole: at(blackHole.getWorldPosition(new THREE.Vector3())),
            // Its one place, moved with the eye's carry (the far scene keeps pace with the eye).
            place: at(place.clone().add(resolveRailCarry(cam, p))),
            lock: at(resolveGreatHoleLockPosition(cam, new THREE.Vector3())),
            giant: at(giantWorld),
            // Half heights of the frame (ndc y): the giant's body, its outermost ring, the galaxy.
            giantRadius: (HERO_PLANET_RADIUS * heroPlanet.scale.x) / giantDist / tanHalf,
            ringRadius: (HERO_PLANET_RADIUS * heroPlanet.scale.x * ringOuter) / giantDist / tanHalf,
            giantView: giantWorld.clone().sub(probe.position).normalize(),
            galaxy: at(galaxy.getWorldPosition(new THREE.Vector3())),
            galaxyRadius: Math.tan(GALAXY_SKY_SEAT.angularRadius) / tanHalf,
        };
    }
    const viewAt = (id, aspect) => viewAtProgress(park(id), aspect);
    const fmt = (v) => `${v.x.toFixed(2)},${v.y.toFixed(2)}`;

    it('has no pans of its own: one framing from the chapter\'s first frame to its last', () => {
        for (let t = 0; t <= 1 + 1e-9; t += 0.01) {
            const f = resolveChapterFramingForProgress(6, t);
            expect(f.yawDeg, `yaw @t=${t.toFixed(2)}`).toBe(0);
            expect(f.pitchDeg, `pitch @t=${t.toFixed(2)}`).toBe(0);
            expect(f.fovOffset, `fov @t=${t.toFixed(2)}`).toBe(0);
        }
    });

    it('holds the black hole on one spot of the frame, the lock\'s, from orb 39 to the run-in', () => {
        const first = viewAt(39);
        // Parked at every orb...
        HELD.forEach((id) => {
            const v = viewAt(id);
            expect(v.hole.distanceTo(v.place), `L${id} off its place`).toBeLessThan(1e-4);
            expect(v.hole.distanceTo(v.lock), `L${id} hole ${fmt(v.hole)} lock ${fmt(v.lock)}`).toBeLessThan(0.01);
            expect(v.hole.distanceTo(first.hole), `L${id} moved from L39's spot`).toBeLessThan(0.01);
        });
        // ...and on the way between them.
        for (let p = park(39); p <= park(48); p += 0.0015) {
            const v = viewAtProgress(p);
            expect(v.hole.distanceTo(first.hole), `hole ${fmt(v.hole)} @p=${p.toFixed(4)}`).toBeLessThan(0.01);
        }
    });

    it('stands the galaxy upper left and the giant lower right, whole, at every orb of the frame', () => {
        HELD.forEach((id) => {
            FRAMES.forEach((aspect) => {
                const v = viewAt(id, aspect);
                const where = `L${id} aspect=${aspect.toFixed(2)}`;
                // The galaxy: upper left, the whole disc inside the frame.
                expect(v.galaxy.x, `${where} galaxy ${fmt(v.galaxy)}`).toBeGreaterThan(-0.6);
                expect(v.galaxy.x, `${where} galaxy ${fmt(v.galaxy)}`).toBeLessThan(-0.33);
                expect(v.galaxy.y, `${where} galaxy ${fmt(v.galaxy)}`).toBeGreaterThan(0.45);
                expect(v.galaxy.y, `${where} galaxy ${fmt(v.galaxy)}`).toBeLessThan(0.62);
                expect(v.galaxy.y + v.galaxyRadius, `${where} galaxy top`).toBeLessThan(0.9);
                expect(v.galaxy.x - (v.galaxyRadius / aspect), `${where} galaxy left`).toBeGreaterThan(-0.9);
                // The giant: lower right, whole with its rings.
                expect(v.giant.x, `${where} giant ${fmt(v.giant)}`).toBeGreaterThan(0.36);
                expect(v.giant.x, `${where} giant ${fmt(v.giant)}`).toBeLessThan(0.56);
                expect(v.giant.y, `${where} giant ${fmt(v.giant)}`).toBeGreaterThan(-0.48);
                expect(v.giant.y, `${where} giant ${fmt(v.giant)}`).toBeLessThan(-0.33);
                expect(v.giant.x + (v.ringRadius / aspect), `${where} ring right`).toBeLessThan(0.98);
                // (The header's lens shift takes the frame 0.08 further down in the game.)
                expect(v.giant.y - v.ringRadius, `${where} ring foot`).toBeGreaterThan(-0.9);
                // And its rings clear of the hole.
                expect(v.giant.distanceTo(v.hole) - v.ringRadius, `${where} rings off the hole`).toBeGreaterThan(0.12);
            });
        });
        // From 4:3 to 21:9 both stay inside the frame.
        [39, 44, 48].forEach((id) => {
            ALL_FRAMES.forEach((aspect) => {
                const v = viewAt(id, aspect);
                const where = `L${id} aspect=${aspect.toFixed(2)}`;
                expect(Math.abs(v.galaxy.x), `${where} galaxy ${fmt(v.galaxy)}`).toBeLessThan(0.6);
                expect(Math.abs(v.giant.x), `${where} giant ${fmt(v.giant)}`).toBeLessThan(0.62);
                expect(v.giant.x + (v.giantRadius / aspect), `${where} giant's body`).toBeLessThan(0.9);
            });
        });
    });

    it('sets the three on one diagonal: the galaxy, the hole between, the giant', () => {
        HELD.forEach((id) => {
            FRAMES.forEach((aspect) => {
                const v = viewAt(id, aspect);
                const where = `L${id} aspect=${aspect.toFixed(2)}`;
                const span = v.giant.clone().sub(v.galaxy);
                const toHole = v.hole.clone().sub(v.galaxy);
                // How far along the line from the galaxy to the giant the hole stands, and how far
                // off it (ndc).
                const along = toHole.dot(span) / span.lengthSq();
                const off = Math.abs((toHole.x * span.y) - (toHole.y * span.x)) / span.length();
                expect(along, `${where} along ${along.toFixed(2)}`).toBeGreaterThan(0.4);
                expect(along, `${where} along ${along.toFixed(2)}`).toBeLessThan(0.6);
                expect(off, `${where} off the diagonal ${off.toFixed(3)}`).toBeLessThan(0.05);
            });
        });
    });

    it('is the same frame at orb 40 and at orb 48: the heroes move by the eye\'s own travel only', () => {
        const a = viewAt(40);
        const b = viewAt(48);
        // The giant slides outward a little as the eye nears it (0.08 across orbs 42-48 alone at its
        // seat before 2026-12-07); the galaxy, a direction of the sky, by the aim's own small turn.
        expect(a.giant.distanceTo(b.giant), `giant ${fmt(a.giant)} -> ${fmt(b.giant)}`).toBeLessThan(0.09);
        expect(a.galaxy.distanceTo(b.galaxy), `galaxy ${fmt(a.galaxy)} -> ${fmt(b.galaxy)}`).toBeLessThan(0.07);
        // It only grows.
        expect(b.giantRadius).toBeGreaterThan(a.giantRadius);
        // And orb to orb, nothing steps.
        let prev = viewAt(39);
        HELD.slice(1).forEach((id) => {
            const v = viewAt(id);
            expect(v.giant.distanceTo(prev.giant), `giant L${id - 1} -> L${id}`).toBeLessThan(0.025);
            expect(v.galaxy.distanceTo(prev.galaxy), `galaxy L${id - 1} -> L${id}`).toBeLessThan(0.025);
            prev = v;
        });
    });

    it('lights the giant from the side at its seat: a terminator down the body', () => {
        // The giant stands behind the hole (PLANET_WORLD_SEAT), so lit along the true line from it
        // to the hole the light would fall on the face the eye sees: a flat full disc. Its light is
        // reckoned from `lightDepth` of the way out instead, and comes from the side.
        const fromItsSeat = places.omen.clone().sub(places.planet).normalize();
        HELD.forEach((id) => {
            const v = viewAt(id);
            // 0 = lit square from the side (a half disc); -1 = lit from behind the eye (full).
            const lit = places.planetLight.dot(v.giantView);
            expect(Math.abs(lit), `L${id} light ${lit.toFixed(2)}`).toBeLessThan(0.15);
            expect(fromItsSeat.dot(v.giantView), `L${id} from its own seat`).toBeLessThan(-0.3);
        });
        expect(PLANET_WORLD_SEAT.lightDepth).toBeGreaterThan(0);
        expect(PLANET_WORLD_SEAT.lightDepth).toBeLessThan(1);
    });

    it('keeps the orb underfoot and the next orb in the frame, near the hole they lead to', () => {
        HELD.forEach((id) => {
            const { cam } = viewAt(id);
            const here = layout.levelPositionsById[id];
            const next = layout.levelPositions.find((x) => x > here + 1e-6);
            [['orb', here], ['next orb', next]].forEach(([name, at]) => {
                const point = curve.getPointAt(at);
                expect(rig.inFrame(cam, point, 0.3), `L${id} ${name}`).toBe(true);
            });
        });
    });

    it('turns calmly off the Earth onto the frame, and never steps', () => {
        // Under a degree per 0.0005 of progress all the way from the view over the Earth to the
        // run-in (the pans it replaces turned up to 3 there).
        const forward = new THREE.Vector3();
        let last = null;
        for (let p = park(36); p <= park(48) + 1e-9; p += 0.0005) {
            rig.poseAt(p).getWorldDirection(forward);
            if (last) {
                const turn = THREE.MathUtils.radToDeg(last.angleTo(forward));
                expect(turn, `view step ${turn.toFixed(2)} deg @p=${p.toFixed(4)}`).toBeLessThan(1.2);
            }
            last = forward.clone();
        }
    });

    describe('the giant stands in front of the light of the hole (PLANET_WORLD_SEAT.frontOfHole)', () => {
        const { heroPlanet } = env.userData;
        const { giant } = heroPlanet.userData;
        const hole = new THREE.Vector3();
        const toHole = new THREE.Vector3();
        const toGiant = new THREE.Vector3();
        const fallEnd = cp[6] + GIANT_BLACK_HOLE_INFALL.span;
        /** How the giant is drawn at progress `p`: the share of its distance, and its room. */
        const drawnAt = (p) => {
            const { cam } = viewAtProgress(p);
            const fall = resolveBlackHoleFall(p, cp);
            resolveGreatHoleFallPosition(
                resolveHeroSeatCamera(cam),
                hole,
                resolveBlackHoleFallDepth(fall.alpha),
                fall.centring ?? 0,
            );
            toHole.copy(hole).sub(cam.position);
            toGiant.copy(heroPlanet.getWorldPosition(new THREE.Vector3())).sub(cam.position);
            const giantDist = toGiant.length();
            const off = toHole.angleTo(toGiant);
            const size = Math.asin(Math.min(1, (HERO_PLANET_RADIUS * heroPlanet.scale.x) / giantDist));
            const scale = giant.uniforms.uDepthScale.value;
            return {
                scale,
                // How far from the eye its middle is drawn.
                drawn: scale * giantDist,
                // The furthest point of its face as drawn (its limb), and the nearest the light of
                // the hole is written on any line of sight through that face.
                limb: scale * giantDist * Math.cos(size),
                light: GREAT_HOLE_LENS_CARRIER.depthPull * toHole.length()
                    * Math.cos(Math.min(Math.PI / 2, off + size)),
            };
        };

        it('is drawn where it stands until the hole has light to lay over it', () => {
            [36, 37, 38, 39, 40, 41, 42].forEach((id) => {
                expect(drawnAt(park(id)).scale, `L${id}`).toBe(1);
            });
            // It has come forward by orb 46, before the disk has grown out to its rings.
            expect(drawnAt(park(46)).scale).toBeLessThan(0.7);
        });

        it('keeps its whole face this side of the light, from orb 46 through its fall into the hole', () => {
            for (let p = park(46); p <= fallEnd + 1e-9; p += 0.0005) {
                const d = drawnAt(p);
                expect(d.limb, `limb ${d.limb.toFixed(0)} light ${d.light.toFixed(0)} @p=${p.toFixed(4)}`)
                    .toBeLessThan(d.light * 0.97);
            }
        });

        it('comes forward and falls back with no step, and ends its fall where it truly is', () => {
            // The depth it is drawn at moves by under 30 u per 0.0005 of progress (it stands ~1200 u
            // out): 26 at the most as it comes forward, a few on the run-in and through the fall.
            let last = null;
            for (let p = park(42); p <= fallEnd + 0.002; p += 0.0005) {
                const { drawn } = drawnAt(p);
                if (last !== null) {
                    expect(Math.abs(drawn - last), `step @p=${p.toFixed(4)}`).toBeLessThan(30);
                }
                last = drawn;
            }
            expect(drawnAt(fallEnd).scale).toBeCloseTo(1, 3);
        });

        it('never draws it further off than it stands, and takes no bad figure', () => {
            // In front of the light already: where it stands.
            expect(resolveGiantDrawDepth(500, 900, 1)).toBe(1);
            // Behind it: brought to `frontOfHole` of the closest approach of its line of sight.
            expect(resolveGiantDrawDepth(1200, 900, 0.9))
                .toBeCloseTo((PLANET_WORLD_SEAT.frontOfHole * 900 * 0.9) / 1200, 9);
            // Half way forward.
            const full = resolveGiantDrawDepth(1200, 900, 0.9);
            expect(resolveGiantDrawDepth(1200, 900, 0.9, 0.5)).toBeCloseTo((1 + full) / 2, 9);
            // The hole behind the eye, or figures that are none: where it stands.
            [[1200, 900, -0.2], [1200, 900, 0], [NaN, 900, 1], [1200, NaN, 1], [1200, 900, NaN], [0, 900, 1],
                [1200, 900, 0.9, 0], [1200, 900, 0.9, NaN]].forEach((args) => {
                expect(resolveGiantDrawDepth(...args), JSON.stringify(args)).toBe(1);
            });
            // The giant itself takes a share in (0, 1] and nothing else.
            const held = giant.uniforms.uDepthScale.value;
            giant.setDrawDepth(0.5);
            expect(giant.uniforms.uDepthScale.value).toBe(0.5);
            [2, 0, -1, NaN, Infinity].forEach((bad) => {
                giant.setDrawDepth(bad);
                expect(giant.uniforms.uDepthScale.value, `${bad}`).toBe(1);
            });
            giant.setDrawDepth(held);
        });
    });
});
