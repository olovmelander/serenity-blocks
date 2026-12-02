/**
 * Aurora Dreams (the breathing world `deep-relaxation`): its airs, and its one big shader.
 *
 * The world is a single backdrop fragment (plus the stage's motes), so the gate is the one a
 * theme's shader test holds (no GPU needed): every mood is built through three's WGSL builder
 * (WebGPU) and its GLSL builder (the WebGL2 backend), and may say nothing while it builds. What
 * this cannot see is the picture: that is checked in the playground (CLAUDE.md, ADR-0007).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { AIRS, MOODS, createAuroraWorld } from '../../src/ui/effects/breathing/worlds/aurora.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
/** The backdrop's fragment is about 70 KB of WGSL today; this is room to grow, not a target. */
const FRAGMENT_BUDGET = 110 * 1024;

function backdropMesh(world) {
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.colorNode = world.backdrop;
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
}

function frameAt(air, seed = 0.5) {
    const tuned = [];
    return {
        tuned,
        frame: {
            air, seed, hold: 0, ext: new THREE.Vector2(16 / 9, 1), tune: (look) => tuned.push(look),
        },
    };
}

describe('Aurora Dreams, its airs', () => {
    it('passes through at least four airs, the first the mood as its poster shows it', () => {
        expect(AIRS.length).toBeGreaterThanOrEqual(4);
        expect(new Set(AIRS.map((air) => air.id)).size).toBe(AIRS.length);
        const [first] = AIRS;
        ['body', 'tops', 'sky', 'shadows'].forEach((key) => expect(first[key], key).toEqual([1, 1, 1]));
        ['crown', 'reach', 'gain', 'rays', 'diffuse', 'stars', 'fog', 'ruffle', 'exposure', 'saturation']
            .forEach((key) => expect(first[key], key).toBe(1));
        expect(first.lift).toBe(0);
    });

    it('keeps the curtains\' body green in every air of every mood: this is the emerald world', () => {
        MOODS.forEach((mood) => AIRS.forEach((air) => {
            const [r, g, b] = mood.aurora.green.map((value, i) => value * air.body[i]);
            expect(g, `${mood.id} in ${air.id}`).toBeGreaterThan(r * 1.5);
            expect(g, `${mood.id} in ${air.id}`).toBeGreaterThan(b * 1.2);
        }));
    });

    it('never asks an air for more light than the mood has: the breath already swings wide', () => {
        AIRS.forEach((air) => {
            expect(air.gain, air.id).toBeLessThanOrEqual(1);
            expect(air.gain, air.id).toBeGreaterThan(0.8);
            expect(air.exposure, air.id).toBeGreaterThan(0.9);
            expect(air.exposure, air.id).toBeLessThan(1.1);
            expect(air.rays, air.id).toBeGreaterThan(0.2);
            expect(air.rays, air.id).toBeLessThan(1.5);
        });
    });

    it.each(MOODS.map((mood) => mood.id))('turns the lens with the air in %s, and allocates nothing doing it', (id) => {
        const mood = MOODS.find((entry) => entry.id === id);
        const world = createAuroraWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood });
        const rest = frameAt(0);
        world.update(rest.frame);
        expect(rest.tuned).toHaveLength(1);
        const [look] = rest.tuned;
        expect(look.exposure).toBeCloseTo(mood.exposure, 9);
        expect(look.saturation).toBeCloseTo(mood.grade.saturation, 9);
        look.shadows.forEach((value, i) => expect(value).toBeCloseTo(mood.grade.shadows[i], 9));
        // A later air: the same object and the same array, with other numbers in them.
        const later = frameAt(64 * 3);
        world.update(later.frame);
        expect(later.tuned[0]).toBe(look);
        expect(later.tuned[0].shadows).toBe(look.shadows);
        expect(look.saturation).not.toBeCloseTo(mood.grade.saturation, 3);
        // And half way through a melt every number is finite.
        const melting = frameAt(45.4);
        world.update(melting.frame);
        [look.exposure, look.saturation, ...look.shadows].forEach((value) => expect(Number.isFinite(value)).toBe(true));
    });
});

describe('Aurora Dreams, its shader', () => {
    for (const mood of MOODS) {
        for (const [label, Builder] of BACKENDS) {
            it(`builds ${mood.id} to ${label}`, () => {
                const world = createAuroraWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood });
                const built = build(Builder, backdropMesh(world));
                expect(built.thrown, built.thrown?.stack ?? '').toBeUndefined();
                expect(built.heard).toEqual([]);
                expect(built.fragment.length).toBeGreaterThan(1000);
                expect(built.fragment.length).toBeLessThan(FRAGMENT_BUDGET);
                // A JavaScript operator on a node prints one of these into the shader.
                expect(built.fragment).not.toMatch(/\bNaN\b|\bInfinity\b|object Object/);
                if (label === 'WGSL') expect(unassignedReads(built.fragment)).toEqual([]);
            });
        }
    }

    it('hangs every curtain from one function, its colours passed in, so an air can turn them', () => {
        const world = createAuroraWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood: MOODS[1] });
        const { fragment } = build(THREE.WGSLNodeBuilder, backdropMesh(world));
        expect(fragment.match(/fn aur_curtain\b/g)?.length).toBe(1);
        expect(fragment.match(/fn aur_rangeFace\b/g)?.length).toBe(1);
        expect(fragment).not.toMatch(/aur_curtain_\w+/);
    });

    it('builds on the lightest tier too', () => {
        const quality = BREATH_QUALITY.Minimal;
        const world = createAuroraWorld({ u: createBreathUniforms(), quality, mood: MOODS[0] });
        const built = build(THREE.WGSLNodeBuilder, backdropMesh(world));
        expect(built.thrown, built.thrown?.stack ?? '').toBeUndefined();
        expect(built.heard).toEqual([]);
    });
});
