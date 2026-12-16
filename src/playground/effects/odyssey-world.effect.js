/**
 * ODYSSEY ACT II — the real world, in the playground.
 *
 * A thin wrapper. Everything lives in src/rendering/odyssey/world/odyssey-world-renderer.js so
 * the game and this page render the SAME world from the same code — which is the point of
 * extracting it: a playground that diverges from the build it is meant to be iterating on is
 * worse than no playground.
 *
 * The camera rides the REAL Odyssey spline. What you are looking at is chapters 2 through 5 as
 * one continuous surface, with no chapter environments, no crossfade and no seams.
 */

import * as THREE from 'three/webgpu';
import { ODYSSEY_LAYOUT_DATA } from '../../core/odyssey/data/odyssey-layout.js';
import { resolveIslandCloseUp } from '../../rendering/odyssey/odyssey-island-close-ups.js';
import { createOdysseyWorld } from '../../rendering/odyssey/world/odyssey-world-renderer.js';
import { createOdysseyDeer } from '../../rendering/odyssey/composition/odyssey-deer.js';
import { createOdysseyIbex } from '../../rendering/odyssey/composition/odyssey-ibex.js';
import { createOdysseyEagle } from '../../rendering/odyssey/composition/odyssey-eagle.js';
import { createOdysseyHorses } from '../../rendering/odyssey/composition/odyssey-horses.js';
import { createOdysseyMeadowLife } from '../../rendering/odyssey/composition/odyssey-meadow-life.js';
import { createOdysseyPondLife } from '../../rendering/odyssey/composition/odyssey-pond-life.js';
import {
    ONE_WORLD_DEPARTURE_VOID,
    worldClimbScale,
    worldDepartureFade,
} from '../../rendering/odyssey/world/odyssey-world-act-gate.js';
import { ODYSSEY_EYE_RAIL_OFFSET_Y, ODYSSEY_MASSIFS, ODYSSEY_SEA_LEVEL } from '../../rendering/odyssey/world/odyssey-world-height.js';
import { createSummitSpindrift, findHeroSummit } from '../../rendering/odyssey/composition/odyssey-summit-spindrift.js';
import {
    ORBIT_EARTH, createOrbitEarth, orbitEarthAirglowElevation, orbitEarthAt, orbitEarthSunDirection,
} from '../../rendering/odyssey/composition/odyssey-orbit-earth.js';
import {
    getActiveOdysseyChapterPositions,
    getOdysseyPathPointAt,
    getOdysseySeaCrossing,
    getOdysseyWorldRailPointAt,
} from '../../rendering/odyssey/path-utils.js';

export const meta = {
    id: 'odyssey-world',
    title: 'Odyssey — Act II as one world',
    description: 'The real height field + real spline: ch2-ch5 with no chapters',
};

export function create({
    scene, camera, params, renderer,
}) {
    // The clipmap reaches tens of thousands of units, so the playground's default 0.1/20000
    // frustum clips the sky dome away entirely and the sky renders black at altitude. Pull the
    // near plane out while widening the far one: 0.1/30000 is a depth ratio of 300,000, which
    // invites z-fighting between the ground and a water sheet metres above it.
    if (camera) {
        camera.near = 1.0;
        camera.far = 30000;
        camera.updateProjectionMatrix();
    }

    const quality = params?.get?.('worldQuality') === 'low' ? 'low' : 'high';
    // The world does not know the rail; the caller samples it. 48 points across the journey
    // seat the underwater god-ray shafts along the real submerged stretch.
    const railSamples = Array.from({ length: 48 }, (_, i) => getOdysseyWorldRailPointAt(i / 47));
    // `?worldNoVisCull=1` builds the full COMPOSITION set (no rail-visibility cull) — pair it
    // with `?worldAerial=1` to review authoring decisions that ship few or no visible trees
    // (seam and north-slope carving lives almost entirely in the culled set).
    const world = createOdysseyWorld({
        quality,
        railSamples,
        seaCrossing: getOdysseySeaCrossing(ODYSSEY_SEA_LEVEL),
        visibilityCull: params?.get?.('worldNoVisCull') !== '1',
    });
    scene.add(world.group);
    // ?islandLife=1&seat=18&t=12 puts the animals in the actual light
    // and checks swan reflections, feet on the slope and windblown petals.
    const wildlife = [];
    // ?mountainLife=1&seat=24 or &p=.31&study=ibex / &study=eagle.
    // Inspect the same skeletons and the same perches as on the board.
    const mountain = params?.get?.('mountainLife') === '1';
    const study = params?.get?.('study');
    let eagle = null;
    let meadow = null;
    let lastTime = 0;
    if (mountain) {
        const options = {
            heightAt: world.heightAt,
            hazeColour: world.cloudPalette.skyHorizon,
            sunColour: world.cloudPalette.sunColour,
        };
        eagle = createOdysseyEagle(options);
        wildlife.push(createOdysseyIbex(options), eagle);
        wildlife.forEach((animals) => scene.add(animals.group));
    } else if (params?.get?.('islandLife') === '1') {
        const options = {
            world,
            heightAt: world.heightAt,
            hazeColour: world.cloudPalette.skyHorizon,
            sunColour: world.cloudPalette.sunColour,
            lightAt: world.cloudPalette.islandLightAt,
        };
        wildlife.push(createOdysseyDeer(options), createOdysseyHorses(options), createOdysseyPondLife(options));
        wildlife.forEach((animals) => scene.add(animals.group));
        meadow = createOdysseyMeadowLife({ ...options, petals: quality === 'low' ? 240 : 520 });
        scene.add(meadow.mesh);
    }

    // Opt into one of the board's extra layers to check the climb against
    // the same mountain or atmosphere as the game, without the board UI.
    const summit = params?.get?.('summit') === '1' ? createSummitSpindrift({
        summit: findHeroSummit(world.heightAt, ODYSSEY_MASSIFS.find((m) => m.id === 'hero')),
        sunColour: world.cloudPalette.sunColour,
        hazeColour: world.cloudPalette.skyHorizon,
    }) : null;
    const planet = params?.get?.('planet') === '1' ? createOrbitEarth({
        haze: world.hazeFor, worldAir: world.earthAirFor, qualityTier: quality === 'low' ? 'Low' : 'High',
    }) : null;
    const track = new THREE.Vector3();
    if (summit) scene.add(summit.mesh);
    if (planet) scene.add(planet.mesh);

    // COMPILE BISECT LEVER — ?worldOnly=ground,sky (comma list; substring match on mesh name).
    // The first in-game/playground render pays one synchronous pipeline-compile bill for every
    // visible mesh; when that bill inexplicably runs to minutes (2026-08-12: 155 s), the only
    // way to attribute it is to compile one material family at a time. An invisible mesh
    // creates no pipeline, so hiding is exclusion. No param = everything visible = unchanged.
    const only = params?.get?.('worldOnly');
    if (only) {
        const wanted = only.split(',').map((t) => t.trim()).filter(Boolean);
        world.group.traverse((o) => {
            if (!o.isMesh) return;
            o.userData.filterVisible = wanted.some((w) => o.name.includes(w));
            o.visible = o.userData.filterVisible;
        });
    }

    // eslint-disable-next-line no-console
    console.log('[odyssey-world]', JSON.stringify(world.stats));
    if (typeof window !== 'undefined') window.__ODYSSEY_WORLD__ = world.stats;

    const cp = getActiveOdysseyChapterPositions();
    const ACT_START = cp[1];
    const ACT_END = cp[5];
    const LOOP_SECONDS = 60;

    // `?p=` pins the rail at one journey progress, and from there the board's departure runs as
    // in the game: the colour fade and the climb (odyssey-world-act-gate.js), from the same
    // functions. `?climb=0` leaves the departure out, for an A/B.
    // ?seat=6..34 uses the view from the selected orb. Omit the HUD and orb
    // here so the landscape can be inspected behind them.
    const seat = Number(params?.get?.('seat'));
    const seated = Number.isInteger(seat) && seat >= 6 && seat <= 34;
    const pinned = seated ? ODYSSEY_LAYOUT_DATA.levelPositionsById[seat] : Number.parseFloat(params?.get?.('p'));
    const DEPART = params?.get?.('climb') !== '0';
    const departVoid = new THREE.Color(ONE_WORLD_DEPARTURE_VOID);
    let eye = null;
    const railAt = (time) => (Number.isFinite(pinned) ? pinned : ACT_START
        + ((ACT_END - ACT_START) * Math.min(1, Math.max(0, (time % LOOP_SECONDS) / LOOP_SECONDS))));

    /**
     * AERIAL REVIEW CAMERA — `?worldAerial=1`, with `&aerialH=` / `&aerialR=` / `&aerialYaw=`.
     *
     * The rail camera answers "what does the player see"; it cannot answer "how is the island
     * COMPOSED", which is the question every forest iteration has actually been reviewed on. That
     * review has been happening on editor screenshots pasted into chat, which is why species
     * placement kept being argued in words. This is the same view, reproducible and phase-locked.
     *
     * Framed south of the island looking north so the axes match those screenshots: east (+x,
     * the autumn side) on the RIGHT, west (the green end) on the left.
     */
    const AERIAL = params?.get?.('worldAerial') === '1';
    const AERIAL_CENTRE = {
        x: Number(params?.get?.('aerialX') ?? -225),
        y: Number(params?.get?.('aerialY') ?? 300),
        z: Number(params?.get?.('aerialZ') ?? -625),
    };
    const aerialH = Number(params?.get?.('aerialH') || 1500);
    const aerialR = Number(params?.get?.('aerialR') || 2600);
    const aerialYaw = Number(params?.get?.('aerialYaw') || 0);
    // EVERY ANGLE — `?lookYaw=` / `?lookPitch=` (degrees) turn the rail camera off its framing:
    // the player sees a chapter from orb close-ups and arrival orbits too, not only along the rail.
    const lookYaw = (Number(params?.get?.('lookYaw')) || 0) * (Math.PI / 180);
    const lookPitch = (Number(params?.get?.('lookPitch')) || 0) * (Math.PI / 180);
    // INSPECTION CAMERA — `?eye=x,y,z&at=x,y,z&fov=<deg>`: stand anywhere (under the sea too) and
    // look at a world point, with the world graded for that eye (its submerged regime follows
    // it). For watching one thing at its own place: a dolphin going through the surface.
    const triple = (key) => {
        const v = (params?.get?.(key) || '').split(',').map(Number);
        return v.length === 3 && v.every(Number.isFinite) ? v : null;
    };
    const orb = seated ? getOdysseyPathPointAt(pinned) : null;
    const look = seated ? resolveIslandCloseUp(seat) ?? new THREE.Vector3(0, 0, -1) : null;
    const INSPECT_EYE = seated ? orb.clone().addScaledVector(look, -10).add(new THREE.Vector3(0, 2, 0)).toArray() : triple('eye');
    const INSPECT_AT = seated ? orb.toArray() : triple('at');
    const inspectFov = Number(params?.get?.('fov')) || (seated ? 58 : 0);
    // Frozen crossing study. Seed the real event with a step through the surface,
    // then hold the clock at the requested age. A seek alone never triggers it.
    // ?p=.14&eye=-18,292,-12&at=-52,308,-70&breachAge=.28&t=9
    const breachAge = Number.parseFloat(params?.get?.('breachAge'));
    let crossingSeeded = false;

    const animate = (time, p) => wildlife.forEach((animals) => {
        if (animals === eagle) eagle.update(time, 2, p);
        else animals.update(time, p);
    });
    const studyAt = new THREE.Vector3();
    const studyOffset = new THREE.Vector3(8, -4, 12);
    const frameWildlife = (cam) => {
        if (!eagle) return false;
        if (study === 'eagle') {
            eagle.group.children[0].getWorldPosition(studyAt);
            cam.position.copy(studyAt).add(studyOffset);
            cam.lookAt(studyAt);
        } else if (study === 'ibex') {
            cam.position.set(-154, 371, -535);
            cam.lookAt(-153, 367, -560);
        } else return false;
        return true;
    };
    return {
        cameraRadius: 1200,
        renderAsync: wildlife.length ? async () => {
            await Promise.all(wildlife.map((animals) => animals.load()));
            wildlife.forEach((animals) => animals.markReady());
            animate(lastTime, railAt(lastTime));
            frameWildlife(camera);
            renderer.render(scene, camera);
        } : undefined,
        update(time) {
            lastTime = time;
            const p = railAt(time);
            animate(time, p);
            meadow?.update(time, p);
            const pt = getOdysseyPathPointAt(p);
            // Pass the EYE the camera() hook below actually uses — uSubmerged is driven by
            // the eye now, and omitting it falls back to the old rail contract, which put
            // this playground 32 u above its own camera.
            // The EYE must be the aerial one when the aerial camera is flying, or the world
            // grades itself for a viewer standing at sea level while the picture is taken from
            // 1,800 u up — the submerged term and the aerial mix both read this.
            let eyeY = AERIAL
                ? AERIAL_CENTRE.y + aerialH
                : pt.y + ODYSSEY_EYE_RAIL_OFFSET_Y;
            if (INSPECT_EYE) eyeY = INSPECT_EYE[1];
            if (DEPART && !AERIAL) {
                world.setDepartureFade(worldDepartureFade(p, cp[4], ACT_END), departVoid);
                world.setClimb(worldClimbScale(p, cp[4], ACT_END), eye?.position);
            }
            summit?.update(time, p);
            if (planet && eye) {
                const climb = DEPART && !AERIAL ? worldClimbScale(p, cp[4], ACT_END) : 1;
                const state = orbitEarthAt(p, cp, Math.max(0, eyeY - ODYSSEY_SEA_LEVEL) / climb);
                track.set(eye.position.x, 0, eye.position.z).multiplyScalar(ORBIT_EARTH.trackPerUnit);
                planet.update({
                    ...state, time, eye: eye.position, sun: orbitEarthSunDirection(state.sunElevation), track,
                });
                world.setEarth(state.presence, orbitEarthAirglowElevation(state.altitude, state.presence), state.covers);
                world.setAuroraGlow(state.aurora);
            }
            const actT = (p - ACT_START) / (ACT_END - ACT_START);
            if (eye && !crossingSeeded && Number.isFinite(breachAge) && breachAge >= 0) {
                const start = eye.clone();
                const forward = eye.getWorldDirection(new THREE.Vector3());
                start.position.addScaledVector(forward, -1);
                start.position.y = ODYSSEY_SEA_LEVEL + (eyeY > ODYSSEY_SEA_LEVEL ? -1 : 1);
                start.updateMatrixWorld();
                world.update(time - breachAge - 1 / 30, pt, actT, start.position.y, start);
                world.update(time - breachAge, pt, actT, eyeY, eye);
                crossingSeeded = true;
            }
            world.update(time, pt, actT, eyeY, eye);
        },
        camera(time, cam) {
            eye = cam;
            if (frameWildlife(cam)) return;
            if (INSPECT_EYE && INSPECT_AT) {
                cam.position.set(INSPECT_EYE[0], INSPECT_EYE[1], INSPECT_EYE[2]);
                if (inspectFov > 0 && cam.fov !== inspectFov) {
                    cam.fov = inspectFov;
                    cam.updateProjectionMatrix();
                }
                cam.lookAt(INSPECT_AT[0], INSPECT_AT[1], INSPECT_AT[2]);
                return;
            }
            if (AERIAL) {
                cam.position.set(
                    AERIAL_CENTRE.x + (Math.sin(aerialYaw) * aerialR),
                    AERIAL_CENTRE.y + aerialH,
                    AERIAL_CENTRE.z + (Math.cos(aerialYaw) * aerialR),
                );
                cam.lookAt(AERIAL_CENTRE.x, AERIAL_CENTRE.y, AERIAL_CENTRE.z);
                return;
            }
            const p = railAt(time);
            const pt = getOdysseyPathPointAt(p);
            const ahead = getOdysseyPathPointAt(Math.min(1, p + 0.055));
            const behind = getOdysseyPathPointAt(Math.max(0, p - 0.012));
            const tx = pt.x - behind.x;
            const tz = pt.z - behind.z;
            const tl = Math.hypot(tx, pt.y - behind.y, tz) || 1;
            cam.position.set(pt.x - ((tx / tl) * 30), pt.y + ODYSSEY_EYE_RAIL_OFFSET_Y, pt.z - ((tz / tl) * 30));

            // Look ALONG the rail with the pitch CLAMPED. Aiming straight at a point further
            // down the path pitches ~37 degrees up through Ch5's climb and the whole world
            // leaves the frustum; biasing the aim toward the camera's own altitude
            // over-corrects into a top-down view of dirt. The shipped build solves this with
            // per-chapter framing overrides; a clamp is the same idea without the table.
            const dx = ahead.x - cam.position.x;
            const dy = ahead.y - cam.position.y;
            const dz = ahead.z - cam.position.z;
            const horiz = Math.hypot(dx, dz) || 1;
            const pitch = Math.max(-0.30, Math.min(0.16, dy / horiz));
            cam.lookAt(cam.position.x + dx, cam.position.y + (pitch * horiz), cam.position.z + dz);
            if (lookYaw || lookPitch) {
                // Yaw about world up, then pitch about the camera's own right axis.
                cam.rotation.setFromQuaternion(cam.quaternion, 'YXZ');
                cam.rotation.set(cam.rotation.x + lookPitch, cam.rotation.y + lookYaw, 0, 'YXZ');
            }
        },
        resize() {},
        dispose() {
            wildlife.forEach((animals) => {
                scene.remove(animals.group);
                animals.dispose();
            });
            meadow?.dispose();
            if (summit) scene.remove(summit.mesh);
            if (planet) scene.remove(planet.mesh);
            summit?.dispose();
            planet?.dispose();
            scene.remove(world.group);
            world.dispose();
        },
    };
}
