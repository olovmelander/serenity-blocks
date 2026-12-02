import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it,
} from 'vitest';
import { isBaked, resetBakeCache } from '../../src/themes/shared/bake-cache.js';
import { MOON_SEED, bakeMoonFace } from '../../src/themes/winter/winter-moon.js';
import { QUALITY_NAMES, tierFor } from '../../src/themes/winter/winter-quality.js';
import { winterBakeJobs, winterBakeKey, winterBakes } from '../../src/themes/winter/winter-bakes.js';

/**
 * Winter draws the map of the moon's face in a module Worker on a first visit. The job must name
 * exactly the bake the world's build asks for, under the key that bake keeps, or the build draws
 * it again on the page.
 */
const source = (name) => readFileSync(new URL(`../../src/themes/winter/${name}`, import.meta.url), 'utf8');

afterEach(() => resetBakeCache());

describe('Winter draws the moon\'s face ahead of the build', () => {
    it.each(QUALITY_NAMES)('names, at %s, the bake the world builds from', (quality) => {
        const jobs = winterBakeJobs(quality);
        expect(jobs.map(({ kind }) => kind)).toEqual(['moon']);
        for (const job of jobs) expect(isBaked(winterBakeKey(job))).toBe(false);
        // What the world calls (winter-world.js: the face at the tier's size).
        expect(source('winter-world.js')).toContain('bakeMoonFace(MOON_SEED, tier.moon)');
        bakeMoonFace(MOON_SEED, tierFor(quality).moon);
        for (const job of jobs) expect(isBaked(winterBakeKey(job)), job.kind).toBe(true);
    });

    it('bakes in a module that imports no three, served by its worker under the job\'s kind', () => {
        expect(source('winter-moon.js')).not.toMatch(/from 'three/);
        expect(source('winter-core.js')).not.toMatch(/from 'three/);
        const worker = source('winter-bake.worker.js');
        for (const { kind } of winterBakeJobs('High')) expect(worker).toMatch(new RegExp(`\\b${kind}: `));
        expect(worker).toMatch(/serveBakes\(\{ moon: bakeMoonFace \}\)/);
    });

    it('resolves at once without a Worker, leaving the build to bake as before', async () => {
        await expect(winterBakes('High')).resolves.toEqual({ viaWorker: false, baked: 0, cached: 0 });
        // Asked again once the build has drawn it, there is nothing left to do.
        bakeMoonFace(MOON_SEED, tierFor('High').moon);
        await expect(winterBakes('High')).resolves.toEqual({ viaWorker: false, baked: 0, cached: 1 });
    });

    it('starts the bake before the renderer and waits on the same one in the world\'s load', () => {
        const theme = source('winter-theme.js');
        expect(theme.indexOf('winterBakes(this.quality)')).toBeGreaterThan(0);
        const renderer = theme.indexOf('await this.createRenderer(ownerGeneration)');
        expect(theme.indexOf('winterBakes(this.quality)')).toBeLessThan(renderer);
        const world = source('winter-world.js');
        expect(world).toContain('const baking = winterBakes(this.quality);');
        expect(world).toContain('await baking;');
    });
});
