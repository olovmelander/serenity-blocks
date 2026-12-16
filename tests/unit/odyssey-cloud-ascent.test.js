import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { SKY_BANKS } from '../../src/rendering/odyssey/composition/odyssey-earth-weather.tsl.js';
import { ORBIT_EARTH_SCHEDULE, orbitEarthAt } from '../../src/rendering/odyssey/composition/odyssey-orbit-earth.js';
import { getActiveOdysseyChapterPositions } from '../../src/rendering/odyssey/path-utils.js';
import {
    CLOUD_WIND, CloudState, SKY_CLOUDS, cloudAt, cloudExtent,
} from '../../src/rendering/odyssey/world/odyssey-cloud-composition.js';
import { ODYSSEY_CLOUD_SEA } from '../../src/rendering/odyssey/world/odyssey-cloud-sea.js';
import { createOdysseyClouds } from '../../src/rendering/odyssey/world/odyssey-clouds.js';
import { worldClimbScale } from '../../src/rendering/odyssey/world/odyssey-world-act-gate.js';
import { ODYSSEY_SEA_LEVEL } from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import { createOdysseyCameraRig } from './helpers/odyssey-camera-rig.js';

describe('the last clouds over Sky and their smaller banks on Earth', () => {
    const cp = getActiveOdysseyChapterPositions();
    const rig = createOdysseyCameraRig();
    const heightAt = (p) => (rig.poseAt(p).position.y - ODYSSEY_SEA_LEVEL) / worldClimbScale(p, cp[4], cp[5]);

    it('overlaps the entire change of scale on the rail and leaves the far planet alone', () => {
        const sea = ODYSSEY_CLOUD_SEA;
        expect(SKY_BANKS.wind).toEqual(CLOUD_WIND);
        expect(sea.speed).toBe(SKY_BANKS.speed);
        expect(sea.wind).toEqual(SKY_BANKS.wind);
        expect(SKY_BANKS.height + ODYSSEY_SEA_LEVEL).toBeGreaterThan(sea.base);
        expect(SKY_BANKS.height + ODYSSEY_SEA_LEVEL).toBeLessThan(sea.base + sea.amp);
        expect(SKY_BANKS.reach[0]).toBeLessThan(sea.outer);
        expect(SKY_BANKS.reach[1]).toBeGreaterThan(sea.outer * 2);
        expect(heightAt(rig.layout.levelPositionsById[33])).toBeLessThan(SKY_BANKS.arrive[0]);
        const [start, end] = ORBIT_EARTH_SCHEDULE.clouds.map((s) => cp[5] - s * (cp[6] - cp[5]));
        expect(heightAt(start)).toBeGreaterThan(SKY_BANKS.arrive[1]);
        expect(heightAt(end)).toBeLessThan(SKY_BANKS.recede[0]);
        expect(heightAt(cp[5])).toBeGreaterThan(SKY_BANKS.recede[1]);
    });

    it('keeps a footprint for every tower and the last orb above their tops for two hours', () => {
        const giants = SKY_CLOUDS.filter((c) => c.lane?.role === 'giant');
        expect(giants.length).toBe(SKY_BANKS.towerCount);
        const p = rig.layout.levelPositionsById[34];
        const above = heightAt(p);
        expect(orbitEarthAt(p, cp, above).cloudsAway).toBe(0);
        const state = new CloudState();
        let top = 0;
        for (let t = 0; t <= 7200; t += 5) {
            for (const c of giants) {
                cloudAt(c, t, state);
                top = Math.max(top, state.y + cloudExtent(state).up);
            }
        }
        expect(top).toBeLessThan(above + ODYSSEY_SEA_LEVEL);
    });

    it.each(['High', 'Low'])('reverses the volume handoff without moving or erasing the simulation on %s', (tier) => {
        const sky = createOdysseyClouds({ tier, load: false, ctx: {} });
        const camera = new THREE.PerspectiveCamera(135, 1, 0.1, 30000);
        camera.position.set(0, 5750, -1000);
        camera.up.set(0, 0, -1);
        camera.lookAt(0, 0, -1000);
        camera.updateMatrixWorld();
        const sample = (away) => {
            sky.update(150, camera, true, { sea: 1 }, null, null, 6, away);
            const { geometry } = sky.mesh;
            const life = geometry.getAttribute('aLife');
            const at = geometry.getAttribute('aAt');
            return Array.from({ length: sky.drawn }, (_, i) => ({
                x: at.getX(i), y: at.getY(i), z: at.getZ(i), erosion: life.getX(i), cover: life.getY(i),
            }));
        };
        try {
            const start = sample(0);
            expect(start.length).toBeGreaterThan(10);
            const places = sky.states.map((s) => [s.x, s.y, s.z, s.cover, s.eaten]);
            const middle = sample(0.56);
            expect(middle.some((s, i) => s.erosion > start[i].erosion && s.cover === start[i].cover)).toBe(true);
            expect(middle.some((s, i) => s.cover < start[i].cover)).toBe(true);
            expect(sample(1).every((s) => s.cover === 0)).toBe(true);
            expect(sky.states.map((s) => [s.x, s.y, s.z, s.cover, s.eaten])).toEqual(places);
            expect(sample(0.56)).toEqual(middle);
            expect(sample(0)).toEqual(start);
        } finally {
            sky.dispose();
        }
    });
});
