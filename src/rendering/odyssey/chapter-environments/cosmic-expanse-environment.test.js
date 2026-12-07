import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { deriveOdysseyChapterPositions } from '../../../core/odyssey/data/odyssey-layout.js';
import {
    COSMIC_ENTRY_CONTINUITY_SETTINGS,
    SUMMIT_EARTH_REVEAL,
    createCosmicExpanseEnvironment,
    resolveCosmicEntryContinuity,
    resolveSummitEarthStaging,
    updateCosmicExpanseEnvironment,
    CH6_AMBIENT_ALL,
    OMEN_SPINE_ANCHOR,
} from './cosmic-expanse.js';

describe('Cosmic Expanse chapter environment (creative plan ch6)', () => {
    it('keeps the gas giant solid through the second half of the chapter, by the weight before', () => {
        // SOLID ON THE WAY INTO THE HOLE (2026-11-02): the 6->7 crossfade left it half see-through
        // beside the growing hole; the hole covers it and it leaves the frame before ch6 hides.
        const cp = deriveOdysseyChapterPositions();
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 20000);
        camera.position.set(0, 1200, 0);
        camera.updateMatrixWorld(true);
        const planet = () => group.userData.heroPlanet.userData.planet.material.opacity;
        group.userData.chapterOpacity = 0.4;
        updateCosmicExpanseEnvironment(group, 0.016, 1.0, camera, cp[6] - 0.001);
        expect(planet()).toBeGreaterThan(0.99);
        // Early in the chapter, the crossfade's weight as before.
        updateCosmicExpanseEnvironment(group, 0.016, 1.0, camera, cp[5] + ((cp[6] - cp[5]) * 0.2));
        expect(planet()).toBeLessThan(0.41);
    });

    it('mounts the asteroid garland, star tiers, and streak motes', () => {
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });

        expect(group.userData.asteroids?.name).toBe('asteroid-garland');
        expect(group.userData.asteroids.count).toBe(12);
        expect(group.userData.filamentBridge).toBeUndefined();
        expect(group.userData.starsNear?.name).toBe('void-stars-near');
        expect(group.userData.streakMotes?.name).toBe('cosmic-streak-motes');
    });

    it('stages the chapter entry from carried aurora into uncluttered space', () => {
        const entry = resolveCosmicEntryContinuity(0.05);
        expect(entry.starReveal).toBeGreaterThan(COSMIC_ENTRY_CONTINUITY_SETTINGS.starFloor);
        expect(entry.heroReveal).toBeLessThan(0.02);
        expect(entry.clutterReveal).toBeLessThan(0.02);

        const settledSpace = resolveCosmicEntryContinuity(0.5);
        expect(settledSpace.starReveal).toBeGreaterThan(0.95);
        expect(settledSpace.heroReveal).toBeGreaterThan(0.95);
        expect(settledSpace.clutterReveal).toBeGreaterThan(0.95);
    });

    it('suppresses dense opener clutter until the aurora handoff completes', () => {
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        group.userData.chapterOpacity = 1;

        updateCosmicExpanseEnvironment(group, 0.016, 1.0, null, 0.05);
        expect(group.userData.asteroids.material.opacity).toBeLessThan(0.02);
        expect(group.userData.heroPlanet.userData.planet.material.opacity).toBeLessThan(0.05);
        expect(group.userData.starsNear.material.opacity).toBeGreaterThan(0.08);

        updateCosmicExpanseEnvironment(group, 0.016, 2.0, null, 0.55);
        expect(group.userData.asteroids.material.opacity).toBeGreaterThan(0.95);
        expect(group.userData.heroPlanet.userData.planet.material.opacity).toBeGreaterThan(0.95);
    });

    it('keeps the black hole at one place ahead down the corridor, at one size', () => {
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        const { blackHole } = group.userData;
        const { forward, origin } = group.userData.corridorFrame;
        const ahead = (v) => v.clone().sub(origin).dot(forward);

        updateCosmicExpanseEnvironment(group, 0.016, 1.0, null, 0);
        const entry = blackHole.position.clone();
        const entryScale = blackHole.scale.x;

        updateCosmicExpanseEnvironment(group, 0.016, 2.0, null, 1);

        // The omen stays AHEAD of the camera down the corridor for the whole chapter. Since
        // 2026-10-19 it no longer marches (owner: "locked on the spine path instead of drifting
        // towards it"). Since the 2026-10-20 overhaul ("I want them to be placed in space on 1
        // place") it also keeps ONE size — chapter 7's at the lock — and grows on screen only as
        // the camera closes on it. With a live camera it rides the path (resolveOmenPathPlace,
        // 2026-10-22); this headless call has none, so it waits at its hand-over seat on the
        // rail's line (OMEN_SPINE_ANCHOR). The ride is guarded with the real camera in
        // tests/unit/odyssey-ch6-hero-framing.test.js.
        // (2026-11-17) One size until its light shows; over the orbs where it does, it comes up to
        // chapter 7's by OMEN_SPINE_ANCHOR.approachGain (each orb a step nearer; the framing test
        // holds the whole growth on screen under 1.6x).
        expect(ahead(entry)).toBeGreaterThan(400);
        expect(blackHole.position.distanceTo(entry)).toBeLessThan(1e-6);
        expect(blackHole.scale.x / entryScale).toBeCloseTo(1 + OMEN_SPINE_ANCHOR.approachGain, 9);
        expect(OMEN_SPINE_ANCHOR.approachGain).toBeLessThanOrEqual(0.3);
        expect(entryScale).toBeGreaterThan(2.5);
        // Steady while its light is not yet up (the chapter's first half).
        updateCosmicExpanseEnvironment(group, 0.016, 3.0, null, 0.4);
        expect(blackHole.scale.x).toBeCloseTo(entryScale, 9);
    });

    it('solves the hero triad onto the chapter corridor rather than off-frame', () => {
        // Regression guard for the framing bug: the triad used to be authored as if the
        // corridor ran -Z, leaving the heroes 31-68 deg off a ~49 deg half-FOV forward ray
        // (the gas giant reached ndcX -1.00 by p=0.68). Assert each hero sits within the
        // frustum's angular reach of the corridor axis at BOTH march endpoints.
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        const { forward, origin } = group.userData.corridorFrame;
        const { blackHole, heroPlanet, galaxy } = group.userData;

        const offAxis = (object) => THREE.MathUtils.radToDeg(
            object.position.clone().sub(origin).angleTo(forward),
        );

        [0, 1].forEach((progress) => {
            updateCosmicExpanseEnvironment(group, 0.016, 1.0, null, progress);
            // The giant hangs at its one place from the first frame (no planetrise since 2026-12-06).
            [blackHole, heroPlanet, galaxy].forEach((hero) => {
                expect(offAxis(hero)).toBeLessThan(40);
            });
        });
    });

    // ── EARTH AT THE SUMMIT (ask: "see the earth before it gets dark") ──────────────
    describe('earth-at-summit staging', () => {
        // ⚠️ These were HARDCODED as 0.556 / 0.648 / 0.815 and labelled "live chapter
        // boundaries". They were the PRE-ASCENT values, and 0.556 was never a chapter
        // boundary at all — it is level 31, the exact fictional number this repo has
        // already been burned by once. Every probe below was therefore landing in
        // chapter 5, and the suite would have passed whether or not the schedule was
        // right. DERIVED now, and every probe expressed relative to the derived window.
        const positions = deriveOdysseyChapterPositions();
        const CH5 = positions[4];
        const CH6 = positions[5];
        const CH7 = positions[6];
        const stage = (p) => resolveSummitEarthStaging(p, CH5, CH6, CH7);
        const skySpan = CH6 - CH5;
        const spaceSpan = CH7 - CH6;
        // Named points in the summit window, so a re-layout moves them together.
        const summitStart = CH6 - skySpan * SUMMIT_EARTH_REVEAL.startBeforeBoundary;
        const summitEnd = CH6 - skySpan * SUMMIT_EARTH_REVEAL.endBeforeBoundary;
        const gateEnd = CH6 + spaceSpan * SUMMIT_EARTH_REVEAL.spaceGateBand;
        const mid = (a, b) => a + (b - a) * 0.5;

        it('reveals the earth while the Ch5 sky is still bright', () => {
            // Nothing at the start of Ch5...
            expect(stage(summitStart - 0.001).earthReveal).toBe(0);
            // ...rising as the camera crests the summit...
            expect(stage(mid(summitStart, summitEnd)).earthReveal).toBeGreaterThan(0.15);
            // ...and FULLY present before the boundary, i.e. before the dome fade even
            // begins. This is the whole point: the windows used to be disjoint.
            expect(stage(summitEnd).earthReveal).toBeGreaterThan(0.99);
            expect(summitEnd).toBeLessThan(CH6);
        });

        it('never lets the earth drop back out once space darkens', () => {
            const samples = [summitEnd, CH6, gateEnd, mid(gateEnd, CH7), CH7 - 0.01, CH7];
            samples.forEach((p) => expect(stage(p).earthReveal).toBeGreaterThan(0.99));
        });

        it('holds the rest of Space out of the daylight frame', () => {
            // Through the whole summit reveal window the space gate is shut, so stars,
            // the black hole, the nebula and the void dome cannot leak into the bright
            // sky (the "do not re-wash space" constraint runs the other way too).
            [summitStart, mid(summitStart, summitEnd), summitEnd, CH6 - 0.0001].forEach((p) => {
                expect(stage(p).spaceReveal).toBe(0);
            });
            // It opens only once the camera is actually past the boundary, and — since the
            // gate widened 0.06 -> 0.16 — it now RAMPS across a real window rather than
            // flipping. Probe inside the window, not at a pre-ascent literal.
            const insideGate = mid(CH6, gateEnd);
            expect(stage(insideGate).spaceReveal).toBeGreaterThan(0);
            expect(stage(insideGate).spaceReveal).toBeLessThan(1);
            expect(stage(gateEnd).spaceReveal).toBe(1);
        });

        it('shuts the space gate through ALL of chapter 5, not just the summit window', () => {
            // Owner report 2026-10-02 ("the sky turns black, pops back to sky colors, then
            // space"): this gate used to return 1 — full space — below the summit window on the
            // belief that the manager keeps chapter 6 invisible there. It does not (its ignite
            // starts earlier), and the void sky drew over the daylight. Global progress anywhere
            // in chapter 5 now reads 0.
            expect(stage(CH5 + 0.001).spaceReveal).toBe(0);
            expect(stage(mid(CH5, summitStart)).spaceReveal).toBe(0);
            expect(stage(summitStart - 0.001).spaceReveal).toBe(0);
            // Outside chapter 5 (other acts) nothing changes.
            expect(stage(0.05).spaceReveal).toBe(1);
            expect(stage(0.9).spaceReveal).toBe(1);
        });

        it('leaves a chapter-local (headless, no camera) progress outside the window untouched', () => {
            const local = (p) => resolveSummitEarthStaging(p, CH5, CH6, CH7, { chapterLocal: true });
            expect(local(0.05).spaceReveal).toBe(1);
            expect(local(0.5).spaceReveal).toBe(1);
            expect(local(0.9).spaceReveal).toBe(1);
        });

        it('degrades safely without a resolved layout', () => {
            expect(resolveSummitEarthStaging(0.62, undefined, undefined, undefined))
                .toEqual({
                    earthReveal: 0, spaceReveal: 1, summitStart: Number.NaN, summitEnd: Number.NaN,
                });
        });

        it('shows only the giant, the twilight stars and the aurora carry as the giant fades up', () => {
            const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
            group.userData.chapterOpacity = 1;
            // Camera is null here, so `approach` falls back to the progress value — which
            // is exactly the pre-boundary case: chapter-local reveals are all still 0.
            // DERIVED mid-summit-window (was the literal 0.638, which the north-island
            // Wave 0 retime moved outside the window).
            const midSummit = positions[5] - (positions[5] - positions[4])
                * ((SUMMIT_EARTH_REVEAL.startBeforeBoundary + SUMMIT_EARTH_REVEAL.endBeforeBoundary) / 2);
            updateCosmicExpanseEnvironment(group, 0.016, 1.0, null, midSummit);
            // 2026-10-02 beat order: the near stars lead the giant (twilight) and the aurora is
            // growing out of the limb; nothing else of deep space is in yet.
            expect(group.userData.starsNear.material.opacity).toBeGreaterThan(0.05);
            expect(group.userData.starsFar.material.opacity).toBeLessThan(0.01);
            expect(group.userData.galaxy.material.opacity).toBeLessThan(0.01);
            // Wave 3: the sculpted field stages via its own uniform (setOpacityScale
            // must never touch its opaque material) — held shut in the summit window.
            expect(group.userData.nebulaField.userData.uReveal.value).toBeLessThan(0.01);
            expect(group.userData.nebulaField.visible).toBe(false);
            // (The aurora is the Earth below's since 2026-10-24: composition/odyssey-orbit-earth.js.)
            expect(group.userData.voidSky.visible).toBe(false);
            expect(group.userData.diskLight.intensity).toBe(0);
            // ...and by the window's end the giant is fully up.
            updateCosmicExpanseEnvironment(group, 0.016, 1.0, null, summitEnd);
            expect(group.userData.heroPlanet.userData.planet.material.opacity).toBeGreaterThan(0.95);
        });
    });

    it('tumbles the asteroids without losing their stations', () => {
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        const { asteroids } = group.userData;
        expect(asteroids.userData.seats.length).toBe(36);
        expect(asteroids.userData.spins.length).toBe(36);

        // The update must flag the instance matrices for re-upload (the tumble).
        // needsUpdate is a setter-only property that bumps the attribute version.
        const versionBefore = asteroids.instanceMatrix.version;
        updateCosmicExpanseEnvironment(group, 0.016, 5.0, null, 0.5);
        expect(asteroids.instanceMatrix.version).toBeGreaterThan(versionBefore);
    });
});

// ── THE setOpacityScale RE-ARM ───────────────────────────────────────────────────
// In r181 NodeMaterial resolves alpha as `this.opacityNode ? float(this.opacityNode)
// : materialOpacity` (NodeMaterial.js:872). Assigning an opacityNode therefore REPLACES
// the `material.opacity` uniform that setOpacityScale drives, silently reducing the whole
// staging system to the `root.visible` boolean on its next line.
//
// That is not hypothetical: it shipped. The 5->6 seam metric measured mean frame luma at
// 41.5 / 45.3 / 43.2 / 43.9 across p=0.7441..0.7621 while `spaceReveal` went 0.107 -> 1.0.
// Flat, across a 10x change in the value that was supposed to be fading it up.
//
// This suite exists so a NEW material with an opacityNode cannot rejoin that failure
// silently. It reads the module source rather than instantiating every material, because
// several of them are only reachable through a full createCosmicExpanseEnvironment build.
describe('setOpacityScale re-arm (Act II->Space §8.4)', () => {
    const source = readFileSync(
        fileURLToPath(new URL('./cosmic-expanse.js', import.meta.url)),
        'utf8',
    );

    it('ends every opacityNode assignment with .mul(materialOpacity)', () => {
        // Assignments may span lines, so match up to the terminating semicolon.
        const assignments = source.match(/^\s*\w+\.opacityNode = [\s\S]*?;$/gm) || [];
        // 8 -> 7 (seamless pass): the aurora bridge left this file (since 2026-10-24 the aurora is
        // the Earth's, composition/odyssey-orbit-earth.js), outside setOpacityScale's buckets.
        expect(assignments.length).toBeGreaterThanOrEqual(7);

        const unarmed = assignments.filter((a) => !a.includes('materialOpacity'));
        expect(unarmed).toEqual([]);
    });

    it('imports the materialOpacity node it depends on', () => {
        expect(source).toMatch(/^\s*materialOpacity,$/m);
    });

    it('keeps the dead-write warning attached to setOpacityScale', () => {
        // The comment IS the fix's documentation; losing it is how this regresses.
        const fn = source.slice(source.indexOf('function setOpacityScale'));
        expect(fn.slice(0, 2000)).toContain('DEAD WRITE');
        expect(fn.slice(0, 2000)).toContain('NodeMaterial.js:872');
    });
});

// ── THE transparent + DoubleSide DOUBLE-BILL ─────────────────────────────────────
// r181 splits a transparent DoubleSide material into a back-face pass and a front-face pass
// (Renderer.js:3131). Where blending is Additive with depthWrite off the two passes are
// order-independent, so the split is pure waste and `forceSinglePass = true` reclaims it.
// This repo has repeatedly rediscovered that cost; the guard is here so ch6 cannot re-buy it.
describe('additive DoubleSide materials do not double-bill (Act II->Space §8.6)', () => {
    const source = readFileSync(
        fileURLToPath(new URL('./cosmic-expanse.js', import.meta.url)),
        'utf8',
    );

    it('pairs every transparent DoubleSide + Additive material with forceSinglePass', () => {
        // Walk each material block and check the combination, rather than counting globally —
        // a global count passes while the WRONG material carries the flag.
        const blocks = source.split(/const \w*[Mm]at(?:erial)? = new THREE\./).slice(1);
        const offenders = blocks
            .map((b) => b.slice(0, b.indexOf('const mesh') + 1 || 3000))
            .filter((b) => b.includes('THREE.DoubleSide')
                && b.includes('AdditiveBlending')
                && !b.includes('transparent = false'))
            .filter((b) => !b.includes('forceSinglePass'));
        expect(offenders).toEqual([]);
    });

    it('the comet tail is additive light with a single pass', () => {
        // Seamless pass (2026-10): the tail used to be an opaque alphaTest cone whose fade ran
        // through a screen-space dither — a white salt-and-pepper blade in every capture. It is
        // an additive glow now, so it joins the DoubleSide + Additive rule above.
        // Overhaul 2026-10-20: the coma and both tails are built by one ribbon/quad pattern; the
        // runtime check of every comet part lives in odyssey-comet.test.js.
        ['const comaMat = new THREE.', 'const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });']
            .forEach((anchor) => {
                const at = source.indexOf(anchor);
                expect(at, anchor).toBeGreaterThan(-1);
                const part = source.slice(at, at + 400);
                expect(part).toContain('THREE.DoubleSide');
                expect(part).toContain('AdditiveBlending');
                expect(part).toContain('forceSinglePass = true');
            });
    });
});

// ── THE 6->7 HANDOFF (seamless pass) ──────────────────────────────────────────────────
// The omen used to glide onto the great hole's lock by camera HEIGHT, which the eye only reaches
// after the boundary — at the crossfade's first frame the two black holes sat apart, and both
// shadows were forced transparent, so stars showed through the hole.
describe('omen -> the great hole handoff runs on progress and keeps one opaque shadow', () => {
    it('completes exactly where chapter 7 first appears, and hides the omen shadow there', async () => {
        const { resolveOmenHandoffWindow } = await import('./cosmic-expanse.js');
        const { resolveGreatHoleLockPosition } = await import('./black-hole-transcendence.tsl.js');
        const positions = deriveOdysseyChapterPositions();
        const handoff = resolveOmenHandoffWindow(positions);
        // ch7 is first drawn at the 6->7 seam start (boundary minus ch6's seam half-width).
        expect(handoff.end).toBeCloseTo(0.8487, 3);
        expect(handoff.start).toBeLessThan(handoff.end);

        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        group.userData.chapterOpacity = 1;
        const camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.1, 9000);
        camera.position.set(240, 1280, -1170);
        camera.lookAt(camera.position.x + 0.87, camera.position.y + 0.2, camera.position.z - 0.45);
        camera.updateMatrixWorld(true);
        const { blackHole } = group.userData;
        const { shadow } = blackHole.userData;
        expect(shadow.userData.odysseyFadeExempt).toBe(true);

        updateCosmicExpanseEnvironment(group, 0.016, 1, camera, handoff.end - 1e-4);
        expect(shadow.visible).toBe(true);
        expect(shadow.material.opacity).toBe(1);

        updateCosmicExpanseEnvironment(group, 0.016, 1, camera, handoff.end + 1e-4);
        expect(shadow.visible).toBe(false);
        // ...and the omen sits on the lock, at the great hole's size: the two coincide. The lock of
        // the seat that hangs toward the hole's one place (odyssey-great-hole-place.js), which is
        // the seat chapter 7 holds its hole on there too.
        const {
            resolveGreatHoleHangingSeat, resolveGreatHolePlace, setGreatHoleHangs,
        } = await import('./odyssey-great-hole-place.js');
        // (Moved with the eye's carry: the far scene keeps pace with it on chapter 6's longer rail,
        // odyssey-space-stretch.js; a bare camera's carry is the rail's offset at its progress.)
        const { resolveRailCarry } = await import('../path-utils.js');
        const carry = resolveRailCarry(camera, handoff.end + 1e-4);
        const place = resolveGreatHolePlace(positions, new THREE.Vector3(), carry);
        const seat = resolveGreatHoleHangingSeat(camera, place, 0, new THREE.PerspectiveCamera(), camera.up);
        expect(seat).not.toBe(camera);
        const lock = resolveGreatHoleLockPosition(seat, new THREE.Vector3()).sub(group.position);
        expect(blackHole.position.distanceTo(lock)).toBeLessThan(1e-3);
        expect(blackHole.scale.x * 24).toBeCloseTo(132, 3);
        // Path-locked (`?odysseyHoleHangs=0`), it is the camera's own lock.
        setGreatHoleHangs(false);
        try {
            updateCosmicExpanseEnvironment(group, 0.016, 1, camera, handoff.end + 1e-4);
            const own = resolveGreatHoleLockPosition(camera, new THREE.Vector3()).sub(group.position);
            expect(blackHole.position.distanceTo(own)).toBeLessThan(1e-3);
        } finally {
            setGreatHoleHangs(null);
        }
    });

    it('never flips the exempt shadow transparent through the destination staging', () => {
        const group = createCosmicExpanseEnvironment({ particleCount: 200, ambient: CH6_AMBIENT_ALL });
        group.userData.chapterOpacity = 0.4;
        updateCosmicExpanseEnvironment(group, 0.016, 2.0, null, 0.55);
        const { shadow } = group.userData.blackHole.userData;
        expect(shadow.material.transparent).toBe(false);
        expect(shadow.material.userData.baseOpacity).toBeUndefined();
    });
});
