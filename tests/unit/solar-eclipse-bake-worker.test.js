import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
    bakeCumulus, bakeEclipseData, bakeNoise, bakeRanges,
} from '../../src/themes/solar-eclipse/solar-eclipse-core.js';
import { BANK_HEIGHT, BANK_WIDTH } from '../../src/themes/solar-eclipse/solar-eclipse-cloud-relief.js';
import {
    SOLAR_ECLIPSE_BAKE_JOBS, hasSolarEclipseBakes, keepSolarEclipseBakes, solarEclipseBakes,
} from '../../src/themes/solar-eclipse/solar-eclipse-bakes.js';
import { SolarEclipseWorld } from '../../src/themes/solar-eclipse/solar-eclipse-world.js';

/**
 * Solar Eclipse's noise and ranges were baked on every start (~35 ms of main thread). They are kept
 * for the session now, and a first visit bakes them in a module Worker. The job must be exactly the
 * bake the world builds from, or the build bakes it again on the page.
 */
const source = (name) => readFileSync(new URL(`../../src/themes/solar-eclipse/${name}`, import.meta.url), 'utf8');

describe('Solar Eclipse bakes its sky once a session, ahead of the build', () => {
    it('names the bake the world builds from, served by its worker from a three-free module', () => {
        expect(SOLAR_ECLIPSE_BAKE_JOBS).toEqual([{ kind: 'sky', args: [] }]);
        expect(source('solar-eclipse-core.js')).not.toMatch(/from 'three/);
        expect(source('solar-eclipse-bake.worker.js')).toMatch(/\bsky: bakeEclipseData\b/);
        expect(source('solar-eclipse-theme.js')).toContain('const baking = solarEclipseBakes();');
        expect(source('solar-eclipse-bakes.js')).toContain('bakes.noise ??= bakeNoise(NOISE_SEED);');
        expect(source('solar-eclipse-bakes.js')).toContain('bakes.ranges ??= bakeRanges();');
        expect(source('solar-eclipse-world.js')).toContain('const baked = sessionEclipseBakes();');
    });

    it('resolves at once without a Worker, leaving the build to bake as before', async () => {
        await expect(solarEclipseBakes()).resolves.toEqual({ viaWorker: false, baked: 0, cached: 0 });
    });

    it('keeps what the worker posted; every world of the session builds from it', () => {
        expect(hasSolarEclipseBakes()).toBe(false);
        keepSolarEclipseBakes({ noise: null, ranges: null });
        expect(hasSolarEclipseBakes()).toBe(false);
        const posted = bakeEclipseData();
        keepSolarEclipseBakes({ ...posted, relief: posted.relief.subarray(0, 4) });
        expect(hasSolarEclipseBakes()).toBe(false);
        keepSolarEclipseBakes(posted);
        expect(hasSolarEclipseBakes()).toBe(true);
        const make = () => new SolarEclipseWorld({ scene: new THREE.Scene(), quality: 'Low', capture: true });
        const worlds = [make().build(), make().build()];
        for (const world of worlds) {
            expect(world.noise.image.data).toBe(posted.noise);
            expect(world.ranges).toBe(posted.ranges);
            expect(world.cloudRelief.image.data).toBe(posted.relief);
            expect(world.cloudRelief.wrapS).toBe(THREE.RepeatWrapping);
            expect(world.cloudRelief.wrapT).toBe(THREE.ClampToEdgeWrapping);
        }
        expect(worlds[0].cloudRelief).not.toBe(worlds[1].cloudRelief);
        // The same seeds bake the same bytes: the worker's sky is the page's.
        expect(Buffer.compare(Buffer.from(bakeNoise(2017)), Buffer.from(posted.noise))).toBe(0);
        expect(Buffer.compare(Buffer.from(bakeCumulus()), Buffer.from(posted.relief))).toBe(0);
        const ranges = bakeRanges();
        ranges.crests.forEach((crest, i) => {
            expect(Buffer.compare(Buffer.from(crest.buffer), Buffer.from(posted.ranges.crests[i].buffer))).toBe(0);
        });
        let disposed = 0;
        worlds.forEach((world) => {
            world.cloudRelief.addEventListener('dispose', () => { disposed += 1; });
            world.dispose();
            expect(world.cloudRelief).toBeNull();
        });
        expect(disposed).toBe(worlds.length);
    });

    it('does not allocate the cloud texture on Minimal', () => {
        const world = new SolarEclipseWorld({ scene: new THREE.Scene(), quality: 'Minimal', capture: true }).build();
        expect(world.cloudRelief).toBeNull();
        world.dispose();
    });

    it('anchors every cumulus crown to a bank, with clear air above and light from either side', () => {
        const data = bakeCumulus();
        const w = BANK_WIDTH;
        const count = w * BANK_HEIGHT;
        expect(data.length).toBe(count * 4);
        expect(data.subarray((count - w) * 4).every((v) => v === 0)).toBe(true);

        // Flood from the flat base of the banks. The shader wraps the strip horizontally.
        const pending = new Set();
        const roots = [];
        let left = 0;
        let right = 0;
        for (let i = 0; i < count; i++) {
            if (data[i * 4] <= 128) continue;
            if (i < w * 20) roots.push(i);
            else pending.add(i);
            const contrast = data[i * 4 + 2] - data[i * 4 + 3];
            if (contrast > 55) left++;
            if (contrast < -55) right++;
        }
        expect(pending.size).toBeGreaterThan(w * 10);
        expect(Math.min(left, right)).toBeGreaterThan(w);
        while (roots.length) {
            const i = roots.pop();
            const x = i % w;
            const east = x === w - 1 ? i - w + 1 : i + 1;
            const west = x === 0 ? i + w - 1 : i - 1;
            for (const next of [east, west, i - w, i + w]) {
                if (pending.delete(next)) roots.push(next);
            }
        }
        expect(pending.size).toBe(0);
    });
});
