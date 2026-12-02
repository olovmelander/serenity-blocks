import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { positionGeometry, vec4 } from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { createAirs } from '../../src/ui/effects/breathing/stage/breath-airs.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { AIRS, MOODS, createStormWorld } from '../../src/ui/effects/breathing/worlds/storm.js';
import { HORIZON, createLamps, radiusFor } from '../../src/ui/effects/breathing/worlds/storm-room.js';

const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

/** A frame as the host hands it to a world's update. */
function frameAt(u, overrides = {}) {
    return {
        time: 12,
        delta: 1 / 60,
        breath: 0.5,
        breathSoft: 0.5,
        phase: 0,
        progress: 0.5,
        life: 1,
        ext: u.ext.value,
        zoom: 1,
        pan: u.pan.value,
        hold: 0,
        air: 0,
        seed: 0.5,
        tune: vi.fn(),
        ...overrides,
    };
}

function backdropMesh(world) {
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.colorNode = world.backdrop;
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
}

describe('Electric Storm: moods and airs', () => {
    it('keeps its four mood ids, the studio first', () => {
        expect(MOODS.map((mood) => mood.id)).toEqual(['violet-studio', 'rainy-window', 'teal-smoke', 'amber-neon']);
    });

    it('lists at least four airs with the same fields, the first one the mood as it is', () => {
        expect(AIRS.length).toBeGreaterThanOrEqual(4);
        expect(() => createAirs(AIRS.map((air) => ({ ...air })))).not.toThrow();
        const [still] = AIRS;
        // Multipliers at 1 and no turn of the gas: the first air changes nothing a mood states.
        expect(still).toMatchObject({
            lamps: 1, wall: 1, warm: 1, haze: 1, key: 1, gas: 0, sway: 1, city: 1, signA: 1, signB: 1,
        });
        expect(still.lampTone).toEqual([1, 1, 1]);
        AIRS.forEach((air) => {
            // The gas slides between the pink end and the blue end, never past either.
            expect(Math.abs(air.gas)).toBeLessThanOrEqual(1);
            expect(air.lace).toBeGreaterThanOrEqual(0);
            expect(air.lace).toBeLessThanOrEqual(1);
            // The lens's glow stays near the world's own: an air never blows the picture out.
            expect(air.bloom).toBeGreaterThan(0.2);
            expect(air.bloom).toBeLessThan(0.45);
        });
    });
});

describe('Electric Storm: the room\'s lamps', () => {
    it('places every lamp above the table, in rows it keeps', () => {
        const u = createBreathUniforms();
        const lamps = createLamps(u, MOODS[0], BREATH_QUALITY.High.detail);
        expect(lamps.count).toBeGreaterThan(8);
        const rows = lamps.data.array;
        const kept = [...rows];
        const tone = [1, 1, 1];
        lamps.update(frameAt(u), 1, tone);
        const horizon = radiusFor(u.ext.value.y) * HORIZON;
        for (let i = 0; i < lamps.count; i++) {
            const place = rows[i * 2];
            const look = rows[i * 2 + 1];
            [place.x, place.y, place.z, place.w, look.x, look.y, look.z, look.w].forEach((value) => {
                expect(Number.isFinite(value)).toBe(true);
            });
            expect(place.y - place.z * 0.2).toBeGreaterThan(horizon - 0.12);
            expect(place.z).toBeGreaterThan(0);
            expect(place.w).toBeGreaterThan(0);
        }
        // A frame allocates nothing: the same vectors, written in place.
        rows.forEach((row, index) => expect(row).toBe(kept[index]));
    });

    it('drifts on the scene clock only, and swells a little with the breath', () => {
        const u = createBreathUniforms();
        const lamps = createLamps(u, MOODS[0], 1);
        const rows = lamps.data.array;
        const tone = [1, 1, 1];
        lamps.update(frameAt(u, { time: 20, breathSoft: 0 }), 1, tone);
        const still = rows.map((row) => row.toArray());
        // The same scene time (a held clock, reduced motion): nothing moves.
        lamps.update(frameAt(u, { time: 20, breathSoft: 0, air: 300 }), 1, tone);
        expect(rows.map((row) => row.toArray())).toEqual(still);
        // A second on, no lamp has gone further than a slow drift allows.
        lamps.update(frameAt(u, { time: 21, breathSoft: 0 }), 1, tone);
        for (let i = 0; i < lamps.count; i++) {
            const moved = Math.hypot(rows[i * 2].x - still[i * 2][0], rows[i * 2].y - still[i * 2][1]);
            expect(moved).toBeLessThan(0.02);
        }
        lamps.update(frameAt(u, { time: 20, breathSoft: 1 }), 1, tone);
        for (let i = 0; i < lamps.count; i++) {
            expect(rows[i * 2].z).toBeGreaterThan(still[i * 2][2]);
            expect(rows[i * 2].w).toBeGreaterThan(still[i * 2][3]);
            expect(rows[i * 2].w).toBeLessThan(still[i * 2][3] * 1.25);
        }
    });

    it('has none in the mood whose wall is a window', () => {
        const lamps = createLamps(createBreathUniforms(), MOODS[1], 1);
        expect(lamps.count).toBe(0);
        expect(() => lamps.update(frameAt(createBreathUniforms()), 1, [1, 1, 1])).not.toThrow();
    });
});

describe('Electric Storm: the world', () => {
    it('turns its airs and the lens from update, and settles a held breath', () => {
        const u = createBreathUniforms();
        const world = createStormWorld({ u, quality: BREATH_QUALITY.High, mood: MOODS[0] });
        // A seek (no time passes) lands on the settled state.
        const held = frameAt(u, {
            delta: 0, phase: 1, breath: 1, breathSoft: 1,
        });
        world.update(held);
        expect(held.tune).toHaveBeenCalledTimes(1);
        const look = held.tune.mock.calls[0][0];
        expect(look.bloom).toBeCloseTo(AIRS[0].bloom, 6);
        // Half way into the melt to the second air the lens stands between the two.
        const later = frameAt(u, { air: 64 * 0.42 + 64 * 0.58 * 0.5 });
        world.update(later);
        expect(later.tune.mock.calls[0][0]).toBe(look);
        expect(look.bloom).toBeCloseTo((AIRS[0].bloom + AIRS[1].bloom) / 2, 5);
    });

    it.each(MOODS.map((mood) => [mood.id, mood]))('builds %s to WGSL and GLSL without a word', (_, mood) => {
        BUILDERS.forEach(([, Builder]) => {
            const u = createBreathUniforms();
            const world = createStormWorld({ u, quality: BREATH_QUALITY.High, mood });
            const out = build(Builder, backdropMesh(world));
            expect(out.thrown).toBeUndefined();
            expect(out.heard).toEqual([]);
            // The filaments (and the lamps, where the mood has them) are shader loops, not unrolled code.
            const loops = out.fragment.match(/\bfor\s*\(/g) || [];
            expect(loops.length).toBeGreaterThanOrEqual(mood.window ? 1 : 2);
            if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(out.fragment)).toEqual([]);
        });
    });
});
