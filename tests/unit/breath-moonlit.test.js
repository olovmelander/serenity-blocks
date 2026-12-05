/**
 * Moonlit Waters (the breathing world `calm-sleep`): its airs, and its one big shader.
 *
 * The world is a single backdrop fragment, so the gate is the one a theme's shader test holds
 * (no GPU needed): every mood is built through three's WGSL builder (WebGPU) and its GLSL builder
 * (the WebGL2 backend), and may say nothing while it builds. What this cannot see is the
 * picture: that is checked in the playground (CLAUDE.md, ADR-0007).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { AIRS, MOODS, createMoonlitWorld } from '../../src/ui/effects/breathing/worlds/moonlit.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
/** The backdrop's fragment is about 100 KB of WGSL today; this is room to grow, not a target. */
const FRAGMENT_BUDGET = 150 * 1024;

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

describe('Moonlit Waters, its airs', () => {
    it('passes through at least four airs, the first the mood as its poster shows it', () => {
        expect(AIRS.length).toBeGreaterThanOrEqual(4);
        expect(new Set(AIRS.map((air) => air.id)).size).toBe(AIRS.length);
        const [first] = AIRS;
        expect(first.sky).toEqual([1, 1, 1]);
        expect(first.moonTint).toEqual([1, 1, 1]);
        expect(first.shadows).toEqual([1, 1, 1]);
        ['haze', 'stars', 'wind', 'mist', 'exposure', 'saturation'].forEach((key) => expect(first[key], key).toBe(1));
        ['cloud', 'veil', 'lift'].forEach((key) => expect(first[key], key).toBe(0));
    });

    it('keeps every air a night of silver on navy: blue never falls under red, and nothing is extreme', () => {
        AIRS.forEach((air) => {
            expect(air.sky[2], `${air.id} sky`).toBeGreaterThanOrEqual(air.sky[0]);
            air.sky.concat(air.moonTint, air.shadows).forEach((value) => {
                expect(value, air.id).toBeGreaterThan(0.5);
                expect(value, air.id).toBeLessThan(1.5);
            });
            expect(air.exposure, air.id).toBeGreaterThan(0.9);
            expect(air.exposure, air.id).toBeLessThan(1.1);
            expect(air.wind, air.id).toBeGreaterThan(0.6);
            expect(air.wind, air.id).toBeLessThan(1.4);
            // The moon climbs a little through the night; it never jumps about the sky.
            expect(Math.abs(air.lift), air.id).toBeLessThan(0.1);
        });
    });

    it.each(MOODS.map((mood) => mood.id))('turns the lens with the air in %s, and allocates nothing doing it', (id) => {
        const mood = MOODS.find((entry) => entry.id === id);
        const world = createMoonlitWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood });
        // The hold is this rhythm's heart: the world asks for a stiller one than the default.
        expect(world.hold).toBeGreaterThan(0.72);
        expect(world.hold).toBeLessThanOrEqual(1);
        const rest = frameAt(0);
        world.update(rest.frame);
        expect(rest.tuned).toHaveLength(1);
        const [look] = rest.tuned;
        expect(look.exposure).toBeCloseTo(1, 9);
        expect(look.saturation).toBeCloseTo(mood.grade.saturation, 9);
        look.shadows.forEach((value, i) => expect(value).toBeCloseTo(mood.grade.shadows[i], 9));
        // A later air: the same object and the same array, with other numbers in them.
        const later = frameAt(64 * 3);
        world.update(later.frame);
        expect(later.tuned[0]).toBe(look);
        expect(later.tuned[0].shadows).toBe(look.shadows);
        expect(look.exposure).not.toBeCloseTo(1, 3);
        // And half way through a melt every number is finite.
        const melting = frameAt(45.4);
        world.update(melting.frame);
        [look.exposure, look.saturation, ...look.shadows].forEach((value) => expect(Number.isFinite(value)).toBe(true));
    });
});

describe('Moonlit Waters, its shader', () => {
    for (const mood of MOODS) {
        for (const [label, Builder] of BACKENDS) {
            it(`builds ${mood.id} to ${label}`, () => {
                const world = createMoonlitWorld({ u: createBreathUniforms(), quality: BREATH_QUALITY.High, mood });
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

    it('builds on the lightest tier too, with the cloud banks kept whole', () => {
        const quality = BREATH_QUALITY.Minimal;
        const world = createMoonlitWorld({ u: createBreathUniforms(), quality, mood: MOODS[0] });
        const built = build(THREE.WGSLNodeBuilder, backdropMesh(world));
        expect(built.thrown, built.thrown?.stack ?? '').toBeUndefined();
        expect(built.heard).toEqual([]);
        // Three octaves of billow read as noodles: the banks never drop under four.
        expect(built.fragment).toMatch(/fn moonlit_puffs4\b/);
        expect(built.fragment).toMatch(/fn moonlit_starLayer\b/);
    });
});
