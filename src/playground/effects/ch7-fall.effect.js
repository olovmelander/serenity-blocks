/* eslint-disable import/no-unresolved, import/no-extraneous-dependencies, no-console */
// CHAPTER 7 — THE FALL bench (2026-10-02).
//
// Mounts the shipping createBlackHoleTranscendenceEnvironment(), the real OdysseyPathRenderer
// and the live OdysseyCameraController/Director against the current path data, so the fall
// (transitions/odyssey-black-hole-fall.js: the hole growing until it swallows the frame, the
// disk-plane crossing, the singularity window (the closing sky, then the fold's places:
// `effect=ch7-fold-places` shows one place alone, through the post), the exit mouth onto the Retrosun)
// can be scrubbed and screenshotted in isolation before it is checked in the journey. The post
// lens / bloom are NOT in the playground (they live in the Odyssey post pipeline) — verify those
// with the in-game chapter capture.
//
// URL params:
//   ?effect=ch7-fall&orbit=0&t=8
//   fallT=<number>   local progress through chapter 7 (0 = level 49, 1 = ch8 start; default 0.25)
//   p=<0..1>         absolute Odyssey progress override
//   particles=<n>    particle budget (default 600, the High preset)
import * as THREE from 'three/webgpu';
import { CHAPTER_CONFIGS } from '../../core/odyssey/data/chapters.js';
import {
    createBlackHoleTranscendenceEnvironment,
    updateBlackHoleTranscendenceEnvironment,
} from '../../rendering/odyssey/chapter-environments/black-hole-transcendence.js';
import {
    createCosmicExpanseEnvironment,
    updateCosmicExpanseEnvironment,
} from '../../rendering/odyssey/chapter-environments/cosmic-expanse.js';
import {
    createUrbanDreamsEnvironment,
    updateUrbanDreamsEnvironment,
} from '../../rendering/odyssey/chapter-environments/urban-dreams.js';
import { resolveOdysseyPathHorizon } from '../../rendering/odyssey/odyssey-path-horizon.js';
import {
    CH7_FOLD_ROOMS,
    resolveFoldRoom,
    resolveFoldRoomAnchors,
} from '../../rendering/odyssey/transitions/odyssey-fold-rooms.js';
import { resolveBlackHoleFall } from '../../rendering/odyssey/transitions/odyssey-black-hole-fall.js';
import { getLevelRegistry } from '../../core/odyssey/LevelRegistry.js';
import { OdysseyCameraController } from '../../rendering/odyssey/OdysseyCameraController.js';
import { OdysseyDirector } from '../../rendering/odyssey/composition/OdysseyDirector.js';
import { OdysseyPathRenderer } from '../../rendering/odyssey/OdysseyPathRenderer.js';
import {
    getActiveOdysseyChapterPositions,
    getActiveOdysseyPathData,
    getOdysseyPathCurve,
} from '../../rendering/odyssey/path-utils.js';
import { resolveChapterBlendState } from '../../rendering/odyssey/ChapterEnvironmentManager.js';

export const meta = {
    id: 'ch7-fall',
    title: 'Ch7 The Fall (black hole + the fold)',
    description: 'Chapter 7 with the real path/camera: the hole grows, the disk plane crosses, '
        + 'the shadow opens onto the fold.',
};

const num = (params, key, dflt) => {
    const value = Number.parseFloat(params.get(key));
    return Number.isFinite(value) ? value : dflt;
};

function disposeObject(root) {
    root.traverse?.((child) => {
        child.geometry?.dispose?.();
        const { material } = child;
        if (Array.isArray(material)) material.forEach((m) => m.dispose?.());
        else material?.dispose?.();
    });
}

export function create({ scene, camera, params }) {
    const chapterPositions = getActiveOdysseyChapterPositions();
    const pathData = getActiveOdysseyPathData();
    const pathCurve = getOdysseyPathCurve();
    const ch7Start = chapterPositions[6];
    const ch8Start = chapterPositions[7];
    const toProgress = (fallT) => THREE.MathUtils.clamp(THREE.MathUtils.lerp(ch7Start, ch8Start, fallT), 0, 1);
    let cameraProgress = params.has('p')
        ? THREE.MathUtils.clamp(num(params, 'p', ch7Start), 0, 1)
        : toProgress(num(params, 'fallT', 0.25));

    camera.near = 0.1;
    camera.far = 9000;
    camera.updateProjectionMatrix();

    const env = createBlackHoleTranscendenceEnvironment({
        particleCount: Math.max(100, Math.min(1200, Math.floor(num(params, 'particles', 600)))),
        qualityTier: params.get('tier') || 'High',
    });
    scene.add(env);

    // Optional `?ch6=1`: mount Chapter 6 (Cosmic Expanse) alongside Chapter 7 to verify the 6->7
    // gas giant tidal infall into the black hole and pitch-clean shadow live.
    const ch6Env = params.get('ch6') === '1'
        ? createCosmicExpanseEnvironment({
            particleCount: Math.max(100, Math.min(800, Math.floor(num(params, 'particles', 400)))),
            qualityTier: params.get('tier') || 'High',
        })
        : null;
    if (ch6Env) scene.add(ch6Env);

    // Optional `?city=1`: mount Chapter 8 (Urban Dreams) alongside Chapter 7 to verify the 7->8
    // portal aperture, upright city alignment, zero near-tower bleed, and Retrosun handoff live.
    const cityEnv = params.get('city') === '1'
        ? createUrbanDreamsEnvironment({ qualityTier: params.get('tier') || 'High' })
        : null;
    if (cityEnv) scene.add(cityEnv);

    const { levelPositions } = getLevelRegistry().getPresentationLayout();
    const pathRenderer = new OdysseyPathRenderer(scene, { aaa: true });
    pathRenderer.buildPath(pathData);
    pathRenderer.setProgress(cameraProgress);
    pathRenderer.setHorizon(resolveOdysseyPathHorizon(cameraProgress, chapterPositions, levelPositions));

    const director = new OdysseyDirector({ chapterPositions });
    const cameraRig = new OdysseyCameraController(camera, pathCurve, {
        chapterPositions,
        levelPositions: [],
        startPosition: cameraProgress,
        idleAutoDrift: false,
    });
    cameraRig.setFollowMode({ position: cameraProgress, direct: true });

    let lastTime = null;
    const blendAt = (p) => resolveChapterBlendState(p, CHAPTER_CONFIGS, chapterPositions);
    let directorState = director.update(1 / 60, { ascentProgress: cameraProgress, blendState: blendAt(cameraProgress) });

    function driveCamera() {
        cameraRig.setCurrentPosition(cameraProgress);
        cameraRig.setDirectorState(directorState);
        cameraRig.updateDirectorCamera(2);
        cameraRig.updateChapterFraming(2);
        cameraRig.updateFollowPosition({ position: cameraProgress, direct: true });
        camera.up.copy(cameraRig.followCameraUp);
        camera.lookAt(cameraRig.lookAtTarget);
        cameraRig.applyFramingRoll?.();
        camera.fov = cameraRig._resolveBaseFov?.() ?? directorState.camera?.fovBase ?? camera.fov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
    }

    window.__CH7_FALL__ = {
        setFallT: (t) => { cameraProgress = toProgress(t); return cameraProgress; },
        setProgress: (p) => { cameraProgress = THREE.MathUtils.clamp(p, 0, 1); return cameraProgress; },
        getFall: () => env.userData.fall,
        env,
        ch7Start,
        ch8Start,
    };

    return {
        camera() {
            driveCamera();
        },
        update(time) {
            const delta = lastTime === null ? 1 / 60 : Math.max(0, Math.min(0.05, time - lastTime));
            lastTime = time;
            directorState = director.update(delta, { ascentProgress: cameraProgress, blendState: blendAt(cameraProgress) });
            driveCamera();
            updateBlackHoleTranscendenceEnvironment(env, delta, time, camera, cameraProgress, directorState);
            if (ch6Env) {
                const blend = blendAt(cameraProgress);
                const w6 = blend.ecotoneWeights?.[6] ?? blend.weights?.[6] ?? 0;
                ch6Env.userData.chapterOpacity = w6;
                ch6Env.visible = w6 > 0.002;
                if (ch6Env.visible) {
                    updateCosmicExpanseEnvironment(ch6Env, delta, time, camera, cameraProgress, directorState);
                }
            }
            if (cityEnv) {
                const blend = blendAt(cameraProgress);
                const w8 = blend.ecotoneWeights?.[8] ?? blend.weights?.[8] ?? 0;
                cityEnv.userData.chapterOpacity = w8;
                cityEnv.userData.chapterCoverage = Math.min(1, w8 * 2);
                cityEnv.visible = w8 > 0 || cameraProgress > chapterPositions[7] - 0.02;
                updateUrbanDreamsEnvironment(cityEnv, delta, time, camera, cameraProgress, directorState);
            }
            const fallNow = resolveBlackHoleFall(cameraProgress, chapterPositions);
            if (fallNow.fold > 0.001) {
                const r = resolveFoldRoom(cameraProgress, resolveFoldRoomAnchors(chapterPositions), chapterPositions);
                const roomA = CH7_FOLD_ROOMS[Math.min(CH7_FOLD_ROOMS.length - 1, Math.floor(r.index))] ?? CH7_FOLD_ROOMS[0];
                const roomB = CH7_FOLD_ROOMS[Math.min(CH7_FOLD_ROOMS.length - 1, Math.floor(r.index) + 1)] ?? roomA;
                const m = r.morph ?? 0;
                pathRenderer.setFoldRailTint(
                    roomA.cage[0] + ((roomB.cage[0] - roomA.cage[0]) * m),
                    roomA.cage[1] + ((roomB.cage[1] - roomA.cage[1]) * m),
                    roomA.cage[2] + ((roomB.cage[2] - roomA.cage[2]) * m),
                    fallNow.fold * 0.72,
                );
            } else {
                pathRenderer.setFoldRailTint(1, 0.71, 0.35, 0);
            }
            pathRenderer.setHorizon(resolveOdysseyPathHorizon(cameraProgress, chapterPositions, levelPositions));
            pathRenderer.setProgress(cameraProgress);
            pathRenderer.update(delta, directorState);
        },
        dispose() {
            if (window.__CH7_FALL__) delete window.__CH7_FALL__;
            scene.remove(env);
            disposeObject(env);
            if (ch6Env) {
                scene.remove(ch6Env);
                disposeObject(ch6Env);
            }
            if (cityEnv) {
                scene.remove(cityEnv);
                disposeObject(cityEnv);
            }
            pathRenderer.dispose();
            director.dispose();
        },
    };
}
