import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    CH8_RETROSUN_STAGE,
    SKYLINE_RISE_FADE,
    createUrbanDreamsEnvironment,
    resolveUrbanStorm,
    updateUrbanDreamsEnvironment,
} from './urban-dreams.js';
import {
    CH8_CITY_LAYOUT,
    CH8_FACADE_VALUE_SETTINGS,
    CH8_RETROSUN_SHADER_SETTINGS,
    CH8_WET_STREET_SETTINGS,
} from './urban-dreams.tsl.js';
import { ODYSSEY_CHAPTER_PROFILES } from './shared/chapter-profile.js';
import { getActiveOdysseyChapterPositions } from '../path-utils.js';
import { OdysseyDirector } from '../composition/OdysseyDirector.js';
import { urbanIgnition } from '../composition/odyssey-stage-frame.js';
import { resolveSunCarry } from './urban-dreams-sun-carry.js';
import { dealCityTowers } from './shared/odyssey-neon-city-plan.js';
import { seatNeonSkybridges } from './shared/odyssey-neon-skybridges.tsl.js';

describe('Urban Dreams chapter environment (creative plan ch8)', () => {
    it('keeps the near cars in one draw and recycles them beyond the visible lanes', () => {
        const city = createUrbanDreamsEnvironment({ qualityTier: 'High' });
        const cars = city.getObjectByName('boulevard-traffic');
        const road = city.userData.reflectionPlane;
        const { geometry } = cars;
        expect(cars.parent).toBe(road.parent);
        expect(cars.renderOrder).toBeGreaterThan(road.renderOrder);
        expect(geometry.isInstancedBufferGeometry).toBe(true);
        expect(geometry.index.count / 3).toBeLessThanOrEqual(160);
        expect(geometry.instanceCount).toBeLessThanOrEqual(150);
        const lanes = geometry.getAttribute('aLane');
        const keys = geometry.getAttribute('aLaneKey');
        const offsets = new Map();
        const { carCell } = CH8_WET_STREET_SETTINGS;
        for (let i = 0; i < geometry.instanceCount; i += 1) {
            const lane = lanes.getX(i);
            expect(lanes.getY(i) * lane).toBeLessThan(0);
            expect(keys.getX(i)).toBeCloseTo(lane * 7.13 + 3.1, 4);
            if (!offsets.has(lane)) offsets.set(lane, []);
            offsets.get(lane).push(lanes.getW(i));
        }
        expect(offsets.size).toBe(6);
        offsets.forEach((list) => {
            expect((Math.min(-list[0], list.at(-1)) - 0.75) * carCell).toBeGreaterThan(160);
        });
        geometry.computeBoundingBox();
        expect(geometry.boundingBox.min.y).toBeCloseTo(0, 3);
        expect(geometry.boundingBox.max.z).toBeCloseTo(2.1, 3);
        const low = createUrbanDreamsEnvironment({ qualityTier: 'Low' });
        expect(low.getObjectByName('boulevard-traffic')).toBeUndefined();
    });

    it('mounts the skyline cards, the sky that carries the horizon, and the Gate Bridge', () => {
        const group = createUrbanDreamsEnvironment();

        // Two ranks ahead of the lane, and the same two behind it (looking back).
        expect(group.userData.skyline).toHaveLength(4);
        expect(group.userData.skyline[2].position.toArray()).toEqual(CH8_RETROSUN_STAGE.skylineBackNear);
        expect(group.userData.skyline[3].position.toArray()).toEqual(CH8_RETROSUN_STAGE.skylineBackFar);
        group.userData.skyline.forEach((card) => {
            expect(card.name).toBe('skyline-silhouette');
            // The ecotone bridge must reach the cards.
            expect(card.material.uniforms?.uOpacity).toBeTruthy();
        });
        // 2026-11-17: the magenta haze band card is retired; the sky dome carries the hot horizon
        // all the way round (it lies behind the far districts), with the journey's stars in it.
        expect(group.userData.horizonHaze).toBeUndefined();
        const dome = group.getObjectByName('neon-sky-dome');
        expect(dome?.material.uniforms?.uOpacity).toBeTruthy();
        expect(dome.geometry.parameters.radius).toBeGreaterThan(5000);
        expect(group.userData.stars?.name).toBe('neon-stars');
        expect(group.getObjectByName('neon-far-carpet')).toBeTruthy();
        expect(group.getObjectByName('neon-far-towers')?.isInstancedMesh).toBe(true);
        expect(group.userData.gateBridge?.name).toBe('gate-bridge');
        // 2026-10-20: the deck-on-pylons + magenta billboard became glazed skybridges (one
        // instanced draw), each seated between two inner towers with its ends in their walls.
        const bridges = group.userData.gateBridge.getObjectByName('neon-skybridges');
        expect(bridges?.isInstancedMesh).toBe(true);
        expect(bridges.count).toBeGreaterThanOrEqual(2);
    });

    it("fades the skyline cards once the eye is over the roofs (the journey's end rise)", () => {
        const group = createUrbanDreamsEnvironment();
        group.updateMatrixWorld(true);
        const { corridor, uniforms } = group.userData;
        const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 6000);
        const seat = (y) => {
            camera.position.copy(corridor.localToWorld(new THREE.Vector3(14, y, -12)));
            camera.updateMatrixWorld(true);
            updateUrbanDreamsEnvironment(group, 0.016, 1.0, camera, 1.0);
            return uniforms.uSkylineFade.value;
        };
        // From the street (the arrival's eye sits at ~14): the cards stand whole.
        expect(seat(14)).toBe(1);
        expect(seat(SKYLINE_RISE_FADE[0])).toBe(1);
        // Over the roofs they are gone (their flat feet would show).
        expect(seat(SKYLINE_RISE_FADE[1] + 20)).toBe(0);
        const half = seat((SKYLINE_RISE_FADE[0] + SKYLINE_RISE_FADE[1]) / 2);
        expect(half).toBeGreaterThan(0.2);
        expect(half).toBeLessThan(0.8);
    });

    it('seats every skybridge between two inner towers, below the rail', () => {
        const towers = dealCityTowers(6);
        const seats = seatNeonSkybridges(towers);
        expect(seats.length).toBe(3);
        seats.forEach((seat) => {
            // Below the rail (corridor y -12..0) with room for the deck, never in a gap.
            expect(seat.y + 3).toBeLessThan(-14);
            const ends = [-1, 1].map((side) => towers.find((t) => t.bank === 0 && t.side === side
                && Math.abs(t.z - seat.z) <= t.depth / 2 - 4));
            ends.forEach((tower) => expect(tower).toBeTruthy());
            const left = seat.x - seat.span / 2;
            const right = seat.x + seat.span / 2;
            expect(Math.abs(left)).toBeCloseTo(Math.abs(ends[0].x) - ends[0].width / 2 + 1, 5);
            expect(right).toBeCloseTo(Math.abs(ends[1].x) - ends[1].width / 2 + 1, 5);
        });
    });

    it('keeps the Retrosun alive mid-chapter and heats it at the finale', () => {
        const group = createUrbanDreamsEnvironment();
        const sunReveal = group.userData.sun.userData.uReveal;

        expect(group.userData.sun.position.toArray()).toEqual(CH8_RETROSUN_STAGE.sun);
        expect(group.userData.sun.userData.readability).toEqual(CH8_RETROSUN_SHADER_SETTINGS);
        expect(sunReveal.value).toBeCloseTo(CH8_RETROSUN_STAGE.revealFloor, 5);

        // Mid-chapter (pre-ignition): the visibility floor holds the disc alive.
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, 0.5);
        expect(sunReveal.value).toBeCloseTo(CH8_RETROSUN_STAGE.revealFloor, 5);

        // Finale: full heat.
        updateUrbanDreamsEnvironment(group, 0.016, 2.0, null, 1.0);
        expect(sunReveal.value).toBeCloseTo(1.0, 5);
    });

    it('builds dark towers whose light is sparse, clustered by floor, and never clips', () => {
        const group = createUrbanDreamsEnvironment();
        const { cityBlocks } = group.userData;
        const towers = cityBlocks.getObjectByName('city-tower-instances-tsl');

        expect(cityBlocks.name).toBe('city-blocks');
        expect(towers.material.userData.valueTiers).toEqual(CH8_FACADE_VALUE_SETTINGS);
        // 2026-10 facade rewrite: the even window mosaic became whole lit FLOORS on dark
        // glass. Every emissive gain stays under 1 so bloom gilds instead of clipping.
        ['warmGain', 'coolGain', 'neonGain', 'trimGain'].forEach((key) => {
            expect(CH8_FACADE_VALUE_SETTINGS[key]).toBeLessThan(1);
        });
        // Per-instance variation rides attributes on ONE material (one draw, one program).
        const facade = towers.geometry.getAttribute('aFacade');
        const dims = towers.geometry.getAttribute('aDims');
        expect(facade.itemSize).toBe(4);
        expect(dims.itemSize).toBe(3);
        expect(facade.count).toBe(towers.count);
        // MOST of the city is dark: mean floor occupancy stays well under a third.
        let occupancy = 0;
        let heroes = 0;
        for (let i = 0; i < facade.count; i += 1) {
            occupancy += facade.getY(i);
            if (facade.getW(i) > 0) heroes += 1;
        }
        expect(occupancy / facade.count).toBeLessThan(0.3);
        expect(heroes).toBe(CH8_CITY_LAYOUT.heroes.length);
    });

    it('caps the Urban Encore data line so it does not overpower the skyline', () => {
        const profile = ODYSSEY_CHAPTER_PROFILES.find((chapter) => chapter.id === 8);

        expect(profile.path.emissiveColor).toBe(0x18b9c8);
        expect(profile.path.widthScale).toBeLessThanOrEqual(0.82);
    });

    it('dims the city at the journey resolve while the sun stays lit', () => {
        const group = createUrbanDreamsEnvironment();
        const { uniforms } = group.userData;

        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, 0.9);
        const litEnergy = uniforms.uEnergy.value;
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, 1.0);
        const dimmedEnergy = uniforms.uEnergy.value;
        // 2026-10: the resolve is a SETTLE, not a blackout — the journey ends on a held
        // final frame, so windows dim ~60 % and a third of the buildings gutter out while
        // the spire, hero trims and the Retrosun stay lit (was an 85 % blackout).
        expect(dimmedEnergy).toBeLessThan(litEnergy * 0.5);
        expect(uniforms.uDim.value).toBeGreaterThan(0.3);
        // The sun's reveal floor is untouched by the dimming.
        expect(group.userData.sun.userData.uReveal.value).toBeCloseTo(1.0, 5);
    });

    it('runs the finale on ONE in-chapter clock (dark arrival, then ignition)', () => {
        const group = createUrbanDreamsEnvironment();
        const [start] = getActiveOdysseyChapterPositions().slice(7);
        const at = (local) => start + (1 - start) * local;

        // Global progress inside chapters 6/7 used to be ~88 % ignited on arrival.
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, at(0.0));
        expect(group.userData.reveal).toBe(0);
        expect(group.userData.uniforms.uIgniteRadius.value).toBe(0);
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, at(0.3));
        expect(group.userData.reveal).toBe(0);
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, at(0.62));
        expect(group.userData.reveal).toBeGreaterThan(0.3);
        expect(group.userData.reveal).toBeLessThan(0.7);
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, at(0.9));
        expect(group.userData.reveal).toBeCloseTo(1, 5);
        expect(group.userData.uniforms.uIgniteRadius.value).toBeGreaterThan(600);

        // The director publishes the SAME clock for the camera crane + post swell.
        const director = new OdysseyDirector({ chapterPositions: getActiveOdysseyChapterPositions() });
        const state = director.update(1 / 60, { ascentProgress: at(0.62) });
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, at(0.62));
        expect(state.urbanReveal).toBeCloseTo(group.userData.reveal, 6);
        expect(state.urbanReveal).toBeCloseTo(urbanIgnition(0.62), 6);
    });

    it('7->8: keeps its Retrosun dark through the carry, then takes over at full strength', () => {
        // Seamless pass: across the 7->8 window the sun is chapter 7's copy (the great hole's light
        // closing into the identical disc); this one takes over at the hand-over frame.
        const group = createUrbanDreamsEnvironment();
        const positions = getActiveOdysseyChapterPositions();
        const sunOpacity = group.userData.sun.material.uniforms.uOpacity;
        const ch8 = positions[7];
        sunOpacity.__odysseyBaseOpacity = 0.4; // the manager's crossfade weight mid-window
        sunOpacity.value = 0.4;
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, ch8 - 0.004);
        expect(resolveSunCarry(ch8 - 0.004, positions).handedOver).toBe(false);
        expect(sunOpacity.value).toBe(0);
        sunOpacity.__odysseyBaseOpacity = 0.8;
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, ch8 + 0.004);
        expect(sunOpacity.value).toBe(1);
        // Outside the window the manager's weight stands.
        sunOpacity.__odysseyBaseOpacity = 1;
        sunOpacity.value = 1;
        updateUrbanDreamsEnvironment(group, 0.016, 1.0, null, 0.99);
        expect(sunOpacity.value).toBe(1);
    });

    it('keeps the boulevard and spire solid as the portal clears the frame in either direction', () => {
        const group = createUrbanDreamsEnvironment();
        const camera = new THREE.PerspectiveCamera();
        const { neon, reflectionPlane } = group.userData;
        const carpet = group.getObjectByName('neon-far-carpet');
        const boundary = getActiveOdysseyChapterPositions()[7];
        group.userData.chapterCoverage = 1;
        group.userData.chapterOpacity = 0.55;

        for (const [offset, masked] of [[0, true], [0.002, false], [0.004, false], [0, true]]) {
            updateUrbanDreamsEnvironment(group, 1 / 60, 16, camera, boundary + offset);
            expect(neon.portalCos.value > -2).toBe(masked);
            expect(neon.portalSolid.value).toBe(1);
            expect(carpet.renderOrder).toBeLessThan(reflectionPlane.renderOrder);
        }
        group.userData.chapterOpacity = 1;
        updateUrbanDreamsEnvironment(group, 1 / 60, 16, camera, boundary + 0.02);
        expect(neon.portalSolid.value).toBe(0);
        group.userData.chapterOpacity = 0.04;
        updateUrbanDreamsEnvironment(group, 1 / 60, 16, camera, boundary - 0.012);
        expect(neon.portalSolid.value).toBe(0);
    });

    it('flashes sheet lightning in the smog now and then, in closed form', () => {
        let lit = 0;
        let peak = 0;
        for (let t = 0; t < 260; t += 0.05) {
            const v = resolveUrbanStorm(t);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
            if (v > 0.05) lit += 1;
            peak = Math.max(peak, v);
            expect(resolveUrbanStorm(t)).toBe(v);
        }
        // About one short flash every 26 s: lit well under 5 % of the time, but it does flash.
        expect(peak).toBeGreaterThan(0.5);
        expect(lit / (260 / 0.05)).toBeLessThan(0.05);
        expect(resolveUrbanStorm(Number.NaN)).toBe(0);
    });

    it('under Reduce flashing fires one steady stroke at the strength a frame-wide flash keeps', () => {
        // ADR-0021: lightning fires one stroke and never flickers; a flash written outside a post
        // stack is multiplied by flashScale() where it is written.
        let rises = 0;
        let previous = 0;
        for (let t = 0; t < 260; t += 0.01) {
            const steady = resolveUrbanStorm(t, { steady: true });
            if (steady > previous + 1e-9 && previous === 0) rises += 1;
            // No flicker: once lit, it only falls until it is dark again.
            if (previous > 0 && steady > 0) expect(steady).toBeLessThanOrEqual(previous + 1e-12);
            previous = steady;
        }
        expect(rises).toBe(10); // one stroke per 26 s window, as before
        expect(resolveUrbanStorm(5, { steady: false })).toBe(resolveUrbanStorm(5));

        const source = readFileSync(new URL('./urban-dreams.js', import.meta.url), 'utf8');
        expect(source).toMatch(/const keep = flashScale\(\);\s+const storm = /);
        expect(source).toContain('resolveUrbanStorm(time, { steady: keep < 1 }) * keep;');
        expect(source).toContain("from '../../../utils/photosensitivity.js'");
    });
});
