/**
 * Regression guards for the Chapter 7 Odyssey visual audit fixes (Acts I, II, III):
 *  - P1-C/E: closing ring enters the viewport before the horizon finishes swallowing it (no F3 void),
 *    and the Fold rail waits until the ring pinches (foldFrom).
 *  - P1-D: Ch7 corridor dust masks the opaque black shadow disc before the portal opens.
 *  - P3-A/D: Ch8 portal-cone mask shuts out near towers at Orb 56, opens cleanly inside the circular
 *    aperture at p = 0.954, and releases completely once the mouth clears the viewport.
 *  - P3-B: Neon City stands upright (< 6 deg roll) through the portal reveal.
 *  - P3-C: Chapter 8's authored arrival move plays on 56 -> 57 (only 6 -> 7 dive suppresses it).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { getActiveOdysseyChapterPositions } from '../../src/rendering/odyssey/path-utils.js';
import {
    isBlackHolePlungeTrip,
    resolveBlackHoleFall,
} from '../../src/rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import {
    applyArrivalMove,
    beginChapterArrivalMove,
} from '../../src/rendering/odyssey/odyssey-arrival-move.js';
import {
    createBlackHoleTranscendenceEnvironment,
    updateBlackHoleTranscendenceEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/black-hole-transcendence.js';
import {
    GIANT_BLACK_HOLE_INFALL,
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    createUrbanDreamsEnvironment,
    updateUrbanDreamsEnvironment,
} from '../../src/rendering/odyssey/chapter-environments/urban-dreams.js';
import { resolveSunCarry } from '../../src/rendering/odyssey/chapter-environments/urban-dreams-sun-carry.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';

describe('Chapter 7 Odyssey audit fixes (Acts I-III)', () => {
    const rig = createOdysseyCameraRig();
    const { cp } = rig;

    it('P1-E: closing ring is already in-frame at horizon takeover (no F3 empty dark beat)', () => {
        const atHorizon = resolveBlackHoleFall(0.8804, cp);
        const ringDeg = THREE.MathUtils.radToDeg(atHorizon.ring);
        expect(ringDeg).toBeLessThan(44);
        expect(ringDeg).toBeGreaterThan(15);
    });

    it('P1-D: masks Chapter 7 corridor dust over the black shadow before the portal opens', () => {
        const group = createBlackHoleTranscendenceEnvironment({ particleCount: 200 });
        const dustFlow = group.userData.corridorDust.userData.flowUniforms;
        expect(dustFlow.uShadowCos).toBeDefined();
        expect(dustFlow.uShadowMask).toBeDefined();
        const cam = rig.poseAt(0.873);
        updateBlackHoleTranscendenceEnvironment(group, 1 / 60, 2, cam, 0.873);
        expect(dustFlow.uShadowMask.value).toBeGreaterThan(0.95);
        expect(dustFlow.uShadowCos.value).toBeLessThan(0.99);
        // Once inside the Fold (portal = 1), the mask releases completely.
        updateBlackHoleTranscendenceEnvironment(group, 1 / 60, 2, rig.poseAt(0.92), 0.92);
        expect(dustFlow.uShadowMask.value).toBe(0);
    });

    it('P3-A/D: keeps Orb 56 pure and masks Chapter 8 foreground strictly inside the circular portal', () => {
        const group = createUrbanDreamsEnvironment({ qualityTier: 'Low' });
        group.updateMatrixWorld(true);
        const { neon } = group.userData;

        // Parked at Orb 56 (The Paint, 0.9484): exit mouth has NOT opened yet; Ch8 fully masked out.
        const at56 = resolveSunCarry(0.9484, cp);
        expect(at56.open).toBe(0);
        expect(at56.fill).toBe(0);
        updateUrbanDreamsEnvironment(group, 1 / 60, 2, rig.poseAt(0.9484), 0.9484);
        expect(neon.portalCos.value).toBeGreaterThan(1.0);
        expect(neon.portalSolid.value).toBe(0);

        // Peak reveal (0.9540): circular portal-cone mask active and interior city boosted solid.
        updateUrbanDreamsEnvironment(group, 1 / 60, 2, rig.poseAt(0.9540), 0.9540);
        expect(neon.portalCos.value).toBeGreaterThan(0);
        expect(neon.portalCos.value).toBeLessThan(1.0);
        expect(neon.portalSolid.value).toBeGreaterThan(0.5);

        // Past portal open (0.9640): portal mask completely inactive (portalCos === -2).
        updateUrbanDreamsEnvironment(group, 1 / 60, 2, rig.poseAt(0.9640), 0.9640);
        expect(neon.portalCos.value).toBe(-2);
        expect(neon.portalSolid.value).toBe(0);
    });

    it('P3-B: stands the Neon City nearly upright through the portal reveal (p = 0.954)', () => {
        const cam = rig.poseAt(0.9540);
        const stage = rig.controller._getStageFrame();
        const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
        const fwd = cam.getWorldDirection(new THREE.Vector3());
        const projStageUp = stage.up.clone().addScaledVector(fwd, -stage.up.dot(fwd)).normalize();
        const rollDeg = THREE.MathUtils.radToDeg(camUp.angleTo(projStageUp));
        expect(rollDeg).toBeLessThan(6);
    });

    it('P3-C: restores Chapter 8 arrival move on 56 -> 57 while keeping 6 -> 7 plunge silent', () => {
        expect(isBlackHolePlungeTrip(rig.parkOf(48), rig.parkOf(49), cp)).toBe(true);
        expect(isBlackHolePlungeTrip(rig.parkOf(56), rig.parkOf(57), cp)).toBe(false);

        const controller = {
            mode: 'follow',
            isAnimating: true,
            animationKind: 'path-travel',
            camera: new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 10000),
            pathTravel: {
                active: true,
                elapsed: 1500,
                duration: 3800,
                plunge: { from: 0, to: 1 },
                blackHolePlunge: false,
            },
            triggerFovPulse() {},
            prefersReducedMotion: () => false,
        };
        expect(beginChapterArrivalMove(controller, 8)).toBe(true);
        const weight = applyArrivalMove(controller, 1 / 60, 1500);
        expect(controller.arrivalMove).not.toBeNull();
        expect(weight).toBeGreaterThan(0);
    });

    it('P1-D2: pulls the gas giant solid into the black hole shadow instead of fading into a grey silhouette', () => {
        const ch6 = createCosmicExpanseEnvironment({ particleCount: 160 });
        ch6.userData.chapterOpacity = 0.5;
        const ch7Start = cp[6];

        // At ch7Start: stationary, full scale, 100% solid.
        const camStart = rig.poseAt(ch7Start);
        updateCosmicExpanseEnvironment(ch6, 1 / 60, 2, camStart, ch7Start);
        const scaleStart = ch6.userData.heroPlanet.scale.x;
        expect(ch6.userData.heroPlanet.userData.planet.material.opacity).toBeGreaterThan(0.99);
        expect(ch6.userData.heroPlanet.visible).toBe(true);

        // Mid-infall: STILL 100% solid (never alpha-faded to a grey hole), visibly shrinking and warming.
        const pMid = ch7Start + (GIANT_BLACK_HOLE_INFALL.span * 0.6);
        updateCosmicExpanseEnvironment(ch6, 1 / 60, 2, rig.poseAt(pMid), pMid);
        expect(ch6.userData.heroPlanet.userData.planet.material.opacity).toBeGreaterThan(0.99);
        expect(ch6.userData.heroPlanet.visible).toBe(true);
        expect(ch6.userData.heroPlanet.scale.x).toBeLessThan(scaleStart * 0.7);
        expect(ch6.userData.heroPlanet.userData.uLightColor.value.x).toBeGreaterThan(1.3);

        // Fully swallowed behind the opaque event horizon shadow: cleanly hidden.
        const pDone = ch7Start + GIANT_BLACK_HOLE_INFALL.span + 0.0005;
        updateCosmicExpanseEnvironment(ch6, 1 / 60, 2, rig.poseAt(pDone), pDone);
        expect(ch6.userData.heroPlanet.visible).toBe(false);
    });
});
