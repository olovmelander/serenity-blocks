/**
 * Ocean Tide's airs (the hour, the weather and the tide a mood turns through) and its shaders on
 * both backends.
 *
 * What the airs promise: the first is the mood as its poster shows it, the key light never sinks
 * under the sea in any of them, and a frame of the world turns its lens without making garbage.
 * What the shader gate holds: every mood builds to WGSL and GLSL without a word, with no NaN
 * literal and no variable read before it is set (the beach's light is made inside a branch that
 * the sea skips, and the shore's visitors read it afterwards).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { positionGeometry, vec4 } from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import {
    LOWEST_SUN, MOODS, createOceanWorld, keyLight, oceanAirs,
} from '../../src/ui/effects/breathing/worlds/ocean.js';

const OFFSETS = ['sunRise', 'sunTurn', 'tide', 'yaw'];

describe('Ocean Tide\'s airs', () => {
    it.each(MOODS.map((mood) => [mood.id, mood]))('start %s as its poster shows it', (_, mood) => {
        const [first, ...rest] = oceanAirs(mood);
        Object.entries(first).forEach(([key, value]) => {
            if (key === 'id') return;
            const neutral = OFFSETS.includes(key) ? 0 : 1;
            (Array.isArray(value) ? value : [value]).forEach((part) => expect(part, key).toBe(neutral));
        });
        // At least four more states to turn through, each with the same fields.
        expect(rest.length).toBeGreaterThanOrEqual(4);
        rest.forEach((air) => expect(Object.keys(air)).toEqual(Object.keys(first)));
    });

    it.each(MOODS.map((mood) => [mood.id, mood]))('never sink the key light of %s under the sea', (_, mood) => {
        const out = new THREE.Vector3();
        const [own] = oceanAirs(mood);
        keyLight(mood, own, out);
        expect(out.y).toBeCloseTo(Math.sin(mood.sun[0]), 9);
        oceanAirs(mood).forEach((air) => {
            keyLight(mood, air, out);
            expect(out.length()).toBeCloseTo(1, 9);
            expect(out.y, air.id).toBeGreaterThanOrEqual(Math.sin(LOWEST_SUN) - 1e-9);
            // And never far enough round to light the beach from behind the lens.
            expect(out.z, air.id).toBeGreaterThan(0);
        });
    });

    it('turns a dusk less far than a day: its sun already stands on the sea', () => {
        const day = oceanAirs(MOODS.find((mood) => mood.id === 'golden-hour'));
        const dusk = oceanAirs(MOODS.find((mood) => mood.id === 'rose-dusk'));
        const low = (airs) => Math.min(...airs.map((air) => air.sunRise));
        expect(low(dusk)).toBeGreaterThan(low(day));
        expect(low(dusk)).toBeLessThan(0);
    });

    it.each(MOODS.map((mood) => [mood.id, mood]))('turn the lens of %s each frame, keeping its object', (_, mood) => {
        const u = createBreathUniforms();
        const world = createOceanWorld({ u, quality: BREATH_QUALITY.High, mood });
        const tuned = [];
        const frame = {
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
            tune: (look) => tuned.push(look),
        };
        world.update(frame);
        const first = tuned[0].exposure;
        frame.air = 64 * 4;
        frame.breathSoft = 1;
        world.update(frame);
        expect(tuned[1]).toBe(tuned[0]);
        expect(Number.isFinite(first) && Number.isFinite(tuned[1].exposure)).toBe(true);
        // The lens opens a touch with the in-breath, and never past the mood's own exposure.
        expect(tuned[1].exposure).toBeLessThanOrEqual(world.exposure + 1e-9);
        expect(first).toBeLessThan(world.exposure);
    });
});

/** What is wrong with one built shader pair, in words. */
function faults(name, label, out) {
    if (out.thrown) return [`${name}, ${label} threw: ${String(out.thrown?.message || out.thrown).slice(0, 300)}`];
    const problems = out.heard.map((said) => `${name}, ${label} said: ${said}`);
    for (const stage of ['vertex', 'fragment']) {
        const code = out[stage];
        if (typeof code !== 'string' || code.length < 200) {
            problems.push(`${name}, ${label}: no ${stage} stage`);
            continue;
        }
        if (/\bNaN\b|\bInfinity\b/.test(code)) problems.push(`${name}, ${label} ${stage}: a NaN or Infinity literal`);
        if (/object Object/.test(code)) problems.push(`${name}, ${label} ${stage}: a node stringified into the code`);
        if (label === 'WGSL') {
            unassignedReads(code).forEach((read) => problems.push(`${name}, WGSL ${stage}: unassigned ${read}`));
        }
    }
    return problems;
}

describe.each(MOODS.map((mood) => [mood.id, mood]))('Ocean Tide shaders, %s', (id, mood) => {
    const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
    const TIERS = [['High', BREATH_QUALITY.High], ['Low', BREATH_QUALITY.Low]];
    it.each(BUILDERS.flatMap((builder) => TIERS.map((tier) => [...builder, ...tier])))(
        'builds to %s without a word (%s)',
        (label, Builder, _, quality) => {
            const u = createBreathUniforms();
            const world = createOceanWorld({ u, quality, mood });
            const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
            material.colorNode = world.backdrop;
            material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
            expect(faults(`${id} backdrop`, label, build(Builder, mesh))).toEqual([]);
            material.dispose();
            mesh.geometry.dispose();
        },
    );
});
