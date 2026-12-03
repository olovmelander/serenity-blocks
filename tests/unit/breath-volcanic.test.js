import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { positionGeometry, vec4 } from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { createVolcanicWorld, MOODS } from '../../src/ui/effects/breathing/worlds/volcanic.js';

const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];

function worldOf(mood, quality = 'High') {
    let state = 7;
    const random = () => {
        state = (state * 16807) % 2147483647;
        return state / 2147483647;
    };
    return createVolcanicWorld({
        u: createBreathUniforms(), quality: BREATH_QUALITY[quality], random, mood,
    });
}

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
        tune: (look) => tuned.push({ ...look }),
    };
}

describe('Volcanic Fire', () => {
    const cases = MOODS.flatMap((mood) => ['High', 'Minimal'].map((quality) => [mood.id, quality, mood]));

    it.each(cases)('%s at %s builds clean for both backends', (_, quality, mood) => {
        BUILDERS.forEach(([backend, Builder]) => {
            const world = worldOf(mood, quality);
            // The backdrop, and the spatter the fountain throws (real sprites).
            [backdropOf(world), ...world.objects].forEach((mesh) => {
                const out = build(Builder, mesh);
                expect(out.thrown, `${backend} ${mesh.name}`).toBeUndefined();
                expect(out.heard, `${backend} ${mesh.name}`).toEqual([]);
                // A JavaScript operator on a node prints one of these into the shader.
                expect(`${out.vertex}\n${out.fragment}`, backend).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
                if (backend === 'WGSL') expect(unassignedReads(out.fragment), `${backend} ${mesh.name}`).toEqual([]);
            });
        });
    });

    it('keeps its mood ids', () => {
        expect(MOODS.map((mood) => mood.id)).toEqual(['night-eruption', 'violet-dusk', 'starlit-lake', 'ash-storm']);
    });

    it('turns through its airs and comes round: the lens follows', () => {
        const world = worldOf(MOODS[0]);
        const tuned = [];
        world.update(frameAt(0, tuned));
        // The first air is the mood as its poster shows it.
        expect(tuned[0].exposure).toBeCloseTo(world.exposure, 6);
        expect(tuned[0].bloom).toBeCloseTo(world.bloom.strength, 6);
        expect(tuned[0].saturation).toBeCloseTo(world.grade.saturation, 6);
        // Three airs on (the deep red one) the lens has opened up and the glow is wider.
        world.update(frameAt(64 * 3 + 10, tuned));
        expect(tuned[1].bloom).toBeGreaterThan(tuned[0].bloom);
        expect(tuned[1].exposure).toBeGreaterThan(tuned[0].exposure);
        // Five airs on it is back where it began.
        world.update(frameAt(64 * 5, tuned));
        expect(tuned[2].bloom).toBeCloseTo(tuned[0].bloom, 6);
    });

    it('hands the lens the same object every frame (nothing is made in update)', () => {
        const world = worldOf(MOODS[2]);
        const seen = [];
        const frame = { ...frameAt(30), tune: (look) => seen.push(look) };
        world.update(frame);
        frame.air = 90;
        world.update(frame);
        expect(seen[1]).toBe(seen[0]);
    });

    it('has no holds to still: the stage\'s own stillness is left as it is', () => {
        // 3 in, 2 out: the rhythm never rests, so the world states no stillness of its own.
        expect(worldOf(MOODS[0]).hold).toBeUndefined();
    });
});
