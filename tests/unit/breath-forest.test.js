import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { positionGeometry, vec4 } from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { createForestWorld, MOODS } from '../../src/ui/effects/breathing/worlds/forest.js';

const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

/** The backdrop as the host draws it: one clip-space quad. */
function backdropOf(world) {
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.colorNode = world.backdrop;
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
}

/** A frame as the host hands it to a world's update. */
function frameAt(air, tuned = []) {
    return {
        time: air,
        delta: 1 / 60,
        breath: 0.5,
        breathSoft: 0.5,
        phase: 0,
        progress: 0.5,
        life: 1,
        hold: 0,
        ext: new THREE.Vector2(16 / 9, 1),
        zoom: 1,
        pan: new THREE.Vector2(),
        air,
        seed: 0.5,
        tune: (look) => tuned.push({ ...look, shaftTint: [...look.shaftTint] }),
    };
}

describe('Ancient Forest', () => {
    const cases = MOODS.flatMap((mood) => ['High', 'Minimal'].map((quality) => [mood.id, quality, mood]));

    it.each(cases)('%s at %s builds clean for both backends', (_, quality, mood) => {
        BUILDERS.forEach(([backend, Builder]) => {
            const world = createForestWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY[quality], mood });
            const out = build(Builder, backdropOf(world));
            expect(out.thrown, backend).toBeUndefined();
            expect(out.heard, backend).toEqual([]);
            // A JavaScript operator on a node prints one of these into the shader.
            expect(out.fragment, backend).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
            if (backend === 'WGSL') expect(unassignedReads(out.fragment), backend).toEqual([]);
        });
    });

    it('keeps its mood ids', () => {
        expect(MOODS.map((mood) => mood.id)).toEqual(['dawn-canopy', 'autumn-gold', 'after-rain', 'amber-evening']);
    });

    it('turns through its airs: the sun crosses the clearing and the lens follows', () => {
        const world = createForestWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood: MOODS[0] });
        const tuned = [];
        world.update(frameAt(0, tuned));
        const [startX, startY] = world.shafts.source;
        // First light is the mood as its poster shows it.
        expect(startX).toBeCloseTo(MOODS[0].sun[0], 6);
        expect(tuned[0].exposure).toBeCloseTo(MOODS[0].exposure, 6);
        expect(tuned[0].shafts).toBeCloseTo(MOODS[0].shafts.strength, 6);
        // One air later the sun has moved and the lens has turned with it.
        world.update(frameAt(64 + 10, tuned));
        expect(world.shafts.source[0]).toBeGreaterThan(startX + 0.1);
        expect(world.shafts.source[1]).not.toBeCloseTo(startY, 3);
        expect(tuned[1].shafts).toBeGreaterThan(tuned[0].shafts);
        // Five airs on it is back at first light.
        world.update(frameAt(64 * 5, tuned));
        expect(world.shafts.source[0]).toBeCloseTo(startX, 6);
        expect(tuned[2].exposure).toBeCloseTo(tuned[0].exposure, 6);
    });

    it('hands the lens the same objects every frame (nothing is made in update)', () => {
        const world = createForestWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood: MOODS[1] });
        const seen = [];
        const frame = { ...frameAt(30), tune: (look) => seen.push(look, look.shaftTint) };
        world.update(frame);
        frame.air = 90;
        world.update(frame);
        expect(seen[2]).toBe(seen[0]);
        expect(seen[3]).toBe(seen[1]);
        expect(world.shafts.source).toHaveLength(3);
    });

    it('holds its leaves still through a held breath', () => {
        const world = createForestWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood: MOODS[0] });
        expect(world.hold).toBeGreaterThan(0.72);
        expect(world.hold).toBeLessThanOrEqual(1);
    });
});
