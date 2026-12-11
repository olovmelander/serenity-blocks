// The sea's reef rides in the world's bake (perf audit 2026-12, step 6, eighth part). The island's
// underwater flank was planted and turned into its meshes' arrays on the page's thread at every
// launch: 0.07 s while the world was made. It is arithmetic on the bed's heights, the rail, the
// sea level, the lane and the shafts' lean, so a worker makes it once the relief is whole and the
// kept copy holds it. What is pinned here: the bake's job gives exactly the reef the page plants
// itself; a plate is used only when it was made for what the scenery was asked for; and the
// world draws a fitting plate's own arrays.

import { createHash } from 'node:crypto';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { getOdysseyWorldRailPointAt } from '../../src/rendering/odyssey/path-utils.js';
import { ODYSSEY_SEA_LEVEL, odysseyWorldHeight } from '../../src/rendering/odyssey/world/odyssey-world-height.js';
import { ODYSSEY_WORLD_SUN } from '../../src/rendering/odyssey/chapter-environments/shared/chapter-profile.js';
import {
    buildReefKelpData, buildReefRockData, openWaterRail, planOceanReef,
} from '../../src/rendering/odyssey/world/odyssey-ocean-reef.js';
import {
    buildReefKelpGeometry, buildReefRockGeometry, reefKelpGeometry, reefRockGeometry,
} from '../../src/rendering/odyssey/world/odyssey-ocean-reef-geometry.js';
import {
    REEF_MIN_OPEN_WATER, bakeReefData, isReefData, reefDataBuffers, reefDataFits,
} from '../../src/rendering/odyssey/world/odyssey-world-bake-reef.js';
import { oceanShaftDirection, oceanShaftUp } from '../../src/rendering/odyssey/world/odyssey-ocean-scenery.js';
import { bakeReliefData, makeReliefSampler } from '../../src/rendering/odyssey/world/odyssey-world-bake-data.js';
import { bakeWorldSync } from '../../src/rendering/odyssey/world/odyssey-world-bake-loader.js';
import { ODYSSEY_WORLD_QUALITY, createOdysseyWorld } from '../../src/rendering/odyssey/world/odyssey-world-renderer.js';

const SEA = ODYSSEY_SEA_LEVEL;
/** The journey's rail as the board samples it for the world. */
const RAIL = Array.from({ length: 48 }, (_, i) => {
    const pt = getOdysseyWorldRailPointAt(i / 47);
    return { x: pt.x, y: pt.y, z: pt.z };
});
const TO_LIGHT = oceanShaftUp(ODYSSEY_WORLD_SUN);
const asked = (quality = 'high') => ({
    rail: RAIL, seaLevel: SEA, quality, toLight: TO_LIGHT,
});
const sha = (typed) => createHash('sha256')
    .update(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength))
    .digest('hex');
const ROCK_ARRAYS = ['positions', 'normals', 'colours', 'life', 'light'];
const KELP_ARRAYS = ['positions', 'colours', 'kelp'];

const open = openWaterRail(RAIL, odysseyWorldHeight, SEA);
const baked = bakeReefData(asked(), odysseyWorldHeight);

afterEach(() => { vi.unstubAllGlobals(); });

describe('the open-water span of the rail', () => {
    it('is each pair of samples walked in eight steps, kept under the surface and over the bed', () => {
        const byHand = [];
        for (let i = 0; i + 1 < RAIL.length; i += 1) {
            for (let k = 0; k < 8; k += 1) {
                const t = k / 8;
                const x = RAIL[i].x + ((RAIL[i + 1].x - RAIL[i].x) * t);
                const y = RAIL[i].y + ((RAIL[i + 1].y - RAIL[i].y) * t);
                const z = RAIL[i].z + ((RAIL[i + 1].z - RAIL[i].z) * t);
                if (y < SEA - 6 && y > odysseyWorldHeight(x, z) + 2) byHand.push({ x, y, z });
            }
        }
        expect(open).toEqual(byHand);
        expect(open.length).toBeGreaterThanOrEqual(REEF_MIN_OPEN_WATER);
    });

    it('skips a pair with a sample missing, and finds nothing on a rail over the sea', () => {
        const holed = [RAIL[0], null, ...RAIL.slice(2)];
        expect(() => openWaterRail(holed, odysseyWorldHeight, SEA)).not.toThrow();
        const high = RAIL.map((p) => ({ ...p, y: SEA + 40 }));
        expect(openWaterRail(high, odysseyWorldHeight, SEA)).toEqual([]);
    });
});

describe('the light the reef is baked along', () => {
    it('is up the shafts at rest: a unit vector, the shafts\' direction turned round', () => {
        const down = oceanShaftDirection(ODYSSEY_WORLD_SUN, 0);
        expect(TO_LIGHT).toEqual(down.map((v) => -v));
        expect(Math.hypot(...TO_LIGHT)).toBeCloseTo(1, 12);
        expect(TO_LIGHT[1]).toBeGreaterThan(0.5);
    });
});

describe('the reef as the bake makes it', () => {
    it('is the reef the page plants itself: the same plan and the same arrays', () => {
        const plan = planOceanReef({
            heightAt: odysseyWorldHeight, rail: open, seaLevel: SEA, quality: 'high',
        });
        expect(baked.plan).toEqual(plan);
        const rock = buildReefRockData(plan, TO_LIGHT);
        for (const key of ROCK_ARRAYS) expect(sha(baked.rock[key]), `rock ${key}`).toBe(sha(rock[key]));
        const kelp = buildReefKelpData(plan);
        for (const key of KELP_ARRAYS) expect(sha(baked.kelp[key]), `kelp ${key}`).toBe(sha(kelp[key]));
        // A reef worth the name: a mesh of rock and coral, and a forest of kelp.
        expect(baked.rock.positions.length / 3).toBeGreaterThan(100_000);
        expect(baked.kelp.positions.length / 3).toBeGreaterThan(5_000);
        expect(baked.rock.light.some((v) => v > 0)).toBe(true);
    });

    it('says what it was made for', () => {
        expect(baked.inputs.quality).toBe('high');
        expect(baked.inputs.seaLevel).toBe(SEA);
        expect(baked.inputs.toLight).toEqual(TO_LIGHT);
        expect(baked.inputs.toLight).not.toBe(TO_LIGHT); // its own copy
        expect(baked.inputs.water).toBeInstanceOf(Float64Array);
        expect([...baked.inputs.water]).toEqual(open.flatMap((p) => [p.x, p.y, p.z]));
    });

    it('is the low lane\'s smaller reef when asked for it', () => {
        const low = bakeReefData(asked('low'), odysseyWorldHeight);
        expect(low.inputs.quality).toBe('low');
        expect(low.rock.positions.length).toBeLessThan(baked.rock.positions.length);
        expect(low.plan.stipes.length).toBeLessThan(baked.plan.stipes.length);
        expect(isReefData(low)).toBe(true);
    });

    it('has no reef where the rail has too little open water, and says so', () => {
        const high = RAIL.map((p) => ({ ...p, y: SEA + 40 }));
        const none = bakeReefData({ ...asked(), rail: high }, odysseyWorldHeight);
        expect(none).toMatchObject({ plan: null, rock: null, kelp: null });
        expect(none.inputs.water).toHaveLength(0);
        expect(isReefData(none)).toBe(true);
        expect(reefDataBuffers(none)).toEqual([none.inputs.water.buffer]);
    });

    it('travels whole: every buffer is in the transfer list, and the copy is the same reef', () => {
        const fresh = bakeReefData(asked(), odysseyWorldHeight);
        const buffers = reefDataBuffers(fresh);
        expect(buffers).toHaveLength(1 + ROCK_ARRAYS.length + KELP_ARRAYS.length);
        expect(new Set(buffers).size).toBe(buffers.length);
        const landed = structuredClone(fresh, { transfer: buffers });
        // Handed over, not copied: the sender's arrays are empty.
        expect(fresh.rock.positions.byteLength).toBe(0);
        expect(fresh.kelp.kelp.byteLength).toBe(0);
        expect(isReefData(landed)).toBe(true);
        expect(landed.plan).toEqual(baked.plan);
        for (const key of ROCK_ARRAYS) expect(sha(landed.rock[key]), `rock ${key}`).toBe(sha(baked.rock[key]));
        for (const key of KELP_ARRAYS) expect(sha(landed.kelp[key]), `kelp ${key}`).toBe(sha(baked.kelp[key]));
        expect(reefDataFits(landed, { ...asked(), rail: open })).toBe(true);
    });
});

describe('what a kept reef must pass before it is believed', () => {
    const whole = () => ({
        inputs: { ...baked.inputs },
        plan: baked.plan,
        rock: { ...baked.rock },
        kelp: { ...baked.kelp },
    });

    it('takes the plate as the bake makes it', () => {
        expect(isReefData(baked)).toBe(true);
        expect(isReefData(whole())).toBe(true);
    });

    it.each([
        ['nothing', () => null],
        ['a plate made for nothing', (r) => ({ ...r, inputs: undefined })],
        ['open water of single floats', (r) => ({ ...r, inputs: { ...r.inputs, water: new Float32Array(r.inputs.water) } })],
        ['open water that is not whole points', (r) => ({ ...r, inputs: { ...r.inputs, water: new Float64Array(4) } })],
        ['a light of two numbers', (r) => ({ ...r, inputs: { ...r.inputs, toLight: [0, 1] } })],
        ['no rock', (r) => ({ ...r, rock: null })],
        ['no kelp', (r) => ({ ...r, kelp: undefined })],
        ['a plan with no kelp stipes', (r) => ({ ...r, plan: { ...r.plan, stipes: undefined } })],
        ['normals cut short', (r) => ({ ...r, rock: { ...r.rock, normals: r.rock.normals.subarray(3) } })],
        ['a light of floats', (r) => ({ ...r, rock: { ...r.rock, light: new Float32Array(r.rock.light.length) } })],
        ['a light of three bytes a vertex', (r) => ({ ...r, rock: { ...r.rock, light: r.rock.light.subarray(0, (r.rock.light.length / 4) * 3) } })],
        ['positions of doubles', (r) => ({ ...r, rock: { ...r.rock, positions: new Float64Array(r.rock.positions.length) } })],
        ['kelp attributes of three floats', (r) => ({ ...r, kelp: { ...r.kelp, kelp: r.kelp.positions } })],
    ])('refuses %s', (_, damage) => {
        expect(isReefData(damage(whole()))).toBe(false);
    });
});

describe('whether a plate is the reef the scenery would plant', () => {
    const scenery = { ...asked(), rail: open };

    it('fits what it was made for', () => {
        expect(reefDataFits(baked, scenery)).toBe(true);
    });

    it.each([
        ['another lane', { quality: 'low' }],
        ['another sea level', { seaLevel: SEA + 0.5 }],
        ['another light', { toLight: [TO_LIGHT[0], TO_LIGHT[1], TO_LIGHT[2] + 1e-9] }],
        ['a point more of open water', { rail: [...open, open[0]] }],
        ['a point fewer', { rail: open.slice(1) }],
        ['one point moved', { rail: open.map((p, i) => (i === 3 ? { ...p, y: p.y + 1e-6 } : p)) }],
    ])('does not fit %s', (_, change) => {
        expect(reefDataFits(baked, { ...scenery, ...change })).toBe(false);
    });

    it('never fits a plate with no reef in it, or a thing that is not a plate', () => {
        const none = bakeReefData({ ...asked(), rail: [] }, odysseyWorldHeight);
        expect(reefDataFits(none, { ...scenery, rail: [] })).toBe(false);
        expect(reefDataFits(null, scenery)).toBe(false);
        expect(reefDataFits({ ...baked, rock: null }, scenery)).toBe(false);
    });
});

describe('the reef\'s geometries', () => {
    it('wrap a plate\'s arrays as they are, and are the geometries the page builds', () => {
        const rock = reefRockGeometry(baked.rock);
        const kelp = reefKelpGeometry(baked.kelp);
        // No copy: a reef from the bake is drawn from the bake's own arrays.
        expect(rock.attributes.position.array).toBe(baked.rock.positions);
        expect(rock.attributes.aLight.array).toBe(baked.rock.light);
        expect(kelp.attributes.aKelp.array).toBe(baked.kelp.kelp);
        const own = buildReefRockGeometry(baked.plan, TO_LIGHT);
        const ownKelp = buildReefKelpGeometry(baked.plan);
        for (const [made, built] of [[rock, own], [kelp, ownKelp]]) {
            expect(Object.keys(made.attributes)).toEqual(Object.keys(built.attributes));
            for (const [name, attribute] of Object.entries(made.attributes)) {
                const twin = built.attributes[name];
                expect(attribute.itemSize, name).toBe(twin.itemSize);
                expect(attribute.normalized, name).toBe(twin.normalized);
                expect(attribute.array.constructor, name).toBe(twin.array.constructor);
                expect(sha(attribute.array), name).toBe(sha(twin.array));
            }
            expect(made.boundingSphere.radius).toBe(built.boundingSphere.radius);
            expect(made.boundingSphere.center.toArray()).toEqual(built.boundingSphere.center.toArray());
        }
        expect(rock.attributes.aLight.normalized).toBe(true);
        [rock, kelp, own, ownKelp].forEach((geometry) => geometry.dispose());
    });
});

describe('the bake worker\'s reef lane, run for real', () => {
    it('posts the reef the same job gives here, with its buffers handed over', async () => {
        const posted = [];
        const scope = { onmessage: null, postMessage: (msg, transfer) => posted.push({ msg, transfer }) };
        vi.stubGlobal('self', scope);
        vi.resetModules();
        await import('../../src/rendering/odyssey/world/odyssey-world-bake.worker.js');
        const relief = bakeReliefData(192);
        const mirror = {
            total: relief.total.slice(), res: relief.res, step: relief.step, origin: relief.origin,
        };
        scope.onmessage({ data: { lane: 'reef', reef: asked('low'), relief: mirror } });
        expect(posted.map((p) => p.msg.stage)).toEqual(['reef', 'done']);
        const [{ msg, transfer }] = posted;
        const here = bakeReefData(asked('low'), makeReliefSampler(relief));
        // (A coarse plate still has the island's flank under the rail: there is a reef to compare.)
        expect(here.plan).not.toBeNull();
        expect(msg.reef.plan).toEqual(here.plan);
        expect([...msg.reef.inputs.water]).toEqual([...here.inputs.water]);
        for (const key of ROCK_ARRAYS) expect(sha(msg.reef.rock[key]), `rock ${key}`).toBe(sha(here.rock[key]));
        for (const key of KELP_ARRAYS) expect(sha(msg.reef.kelp[key]), `kelp ${key}`).toBe(sha(here.kelp[key]));
        expect(transfer).toEqual(reefDataBuffers(msg.reef));
        expect(posted[1].msg).toMatchObject({ stage: 'done', lane: 'reef' });
    });
});

describe('the world and a baked reef', () => {
    const q = ODYSSEY_WORLD_QUALITY.low;
    const reefOf = (world) => {
        let rock = null;
        let kelp = null;
        world.group.traverse((node) => {
            if (node.name === 'odyssey-ocean-reef') rock = node;
            if (node.name === 'odyssey-ocean-kelp-forest') kelp = node;
        });
        return { rock, kelp };
    };

    it('draws the bake\'s arrays when the plate fits, and plants its own when it does not', () => {
        // The bake as the board asks for it: the world's own lane, sea level, rail and light.
        const bake = bakeWorldSync({
            reliefRes: q.reliefRes, shadowRes: q.shadowRes, reef: asked('low'),
        });
        expect(isReefData(bake.textures.reef)).toBe(true);
        expect(bake.textures.reef.plan).not.toBeNull();
        expect(bake.ms.reef).toBeGreaterThan(0);
        const options = {
            quality: 'low', forest: false, clouds: false, railSamples: RAIL,
        };
        const prebaked = { relief: bake.relief, textures: bake.textures };
        const fromBake = createOdysseyWorld({ ...options, prebaked });
        expect(fromBake.stats.prebaked.reef).toBe(true);
        const taken = reefOf(fromBake);
        expect(taken.rock.geometry.attributes.position.array).toBe(bake.textures.reef.rock.positions);
        expect(taken.kelp.geometry.attributes.position.array).toBe(bake.textures.reef.kelp.positions);

        // The same world with no reef in its bake plants its own: the same numbers.
        const { reef, ...platesOnly } = bake.textures;
        const planted = createOdysseyWorld({ ...options, prebaked: { relief: bake.relief, textures: platesOnly } });
        expect(planted.stats.prebaked.reef).toBe(false);
        const own = reefOf(planted);
        expect(own.rock.geometry.attributes.position.array).not.toBe(reef.rock.positions);
        for (const name of ['position', 'normal', 'color', 'aLife', 'aLight']) {
            expect(sha(own.rock.geometry.attributes[name].array), name).toBe(sha(taken.rock.geometry.attributes[name].array));
        }
        for (const name of ['position', 'color', 'aKelp']) {
            expect(sha(own.kelp.geometry.attributes[name].array), name).toBe(sha(taken.kelp.geometry.attributes[name].array));
        }

        // A plate made for the other lane is not this world's reef: it is left alone.
        const other = bakeReefData(asked('high'), makeReliefSampler(bake.relief));
        const misfit = createOdysseyWorld({
            ...options, prebaked: { relief: bake.relief, textures: { ...platesOnly, reef: other } },
        });
        expect(misfit.stats.prebaked.reef).toBe(false);
        expect(sha(reefOf(misfit).rock.geometry.attributes.position.array))
            .toBe(sha(taken.rock.geometry.attributes.position.array));
        [fromBake, planted, misfit].forEach((world) => world.dispose());
    }, 60_000); // one world bake and three worlds, on the low lane (it checks bytes, not speed)
});
