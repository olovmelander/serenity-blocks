import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { BreathWorldHost } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { AIR_REST, createAirs } from '../../src/ui/effects/breathing/stage/breath-airs.js';
import { AIRS, MOODS } from '../../src/ui/effects/breathing/worlds/solar.js';

/** The lightest tier draws without a post pipeline, so a stub renderer is enough to mount a world. */
function createHost() {
    const renderer = { render: vi.fn(), toneMapping: 0, toneMappingExposure: 1 };
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
    return new BreathWorldHost({
        renderer, scene, camera, quality: 'Minimal', pickMood: () => 0,
    });
}

const fieldsOf = (air) => Object.keys(air).filter((key) => key !== 'id' && key !== 'name');

describe('Solar Flare\'s airs', () => {
    it('starts on the mood as it is: the first air changes nothing', () => {
        const [first] = AIRS;
        // Offsets and blends rest at 0, every factor at 1.
        const atRest = new Set(['heat', 'turn', 'poles', 'pale']);
        fieldsOf(first).forEach((key) => {
            const value = first[key];
            const neutral = atRest.has(key) ? 0 : 1;
            [value].flat().forEach((part) => expect(part, key).toBe(neutral));
        });
    });

    it('passes through at least four airs that all carry the same fields', () => {
        expect(AIRS.length).toBeGreaterThanOrEqual(4);
        expect(new Set(AIRS.map((air) => air.id)).size).toBe(AIRS.length);
        const fields = fieldsOf(AIRS[0]);
        AIRS.forEach((air) => expect(fieldsOf(air), air.id).toEqual(fields));
        // createAirs refuses a list whose airs disagree (a missing field, a colour of another size).
        expect(() => createAirs([...AIRS])).not.toThrow();
    });

    it('lets a mood override an air only by an air and a field that exist', () => {
        const ids = AIRS.map((air) => air.id);
        const fields = fieldsOf(AIRS[0]);
        MOODS.forEach((mood) => {
            Object.entries(mood.airs || {}).forEach(([id, override]) => {
                expect(ids, `${mood.id}: ${id}`).toContain(id);
                // The first air is the mood as its poster shows it: a mood never overrides that one.
                expect(id).not.toBe(ids[0]);
                Object.entries(override).forEach(([key, value]) => {
                    expect(fields, `${mood.id}.${id}.${key}`).toContain(key);
                    expect([value].flat().length).toBe([AIRS[0][key]].flat().length);
                });
            });
        });
    });

    it('never asks for a brighter lens than the mood\'s own, so no air glares', () => {
        AIRS.forEach((air) => {
            expect(air.exposure, air.id).toBeLessThanOrEqual(1);
            expect(air.glow, air.id).toBeLessThanOrEqual(1);
        });
    });

    const moods = MOODS.map((mood, index) => [mood.id, index]);
    it.each(moods)('turns %s\'s lens by the air clock and comes round again', (id, index) => {
        const host = createHost();
        host.setWorld('energizing', { mood: index, seed: 0.5 });
        host.setSize(1280, 720);
        const mood = MOODS[index];
        const { seconds } = createAirs([...AIRS]);
        // Seed 0.5 rests on the first air through its whole rest.
        host.setAirClock(seconds * AIR_REST * 0.5);
        host.seek(12);
        expect(host.exposure).toBeCloseTo(mood.exposure, 9);
        // Half-way into the second air's rest the lens stands on that air.
        host.setAirClock(seconds * (1 + AIR_REST * 0.5));
        host.seek(12);
        expect(host.exposure).toBeCloseTo(mood.exposure * AIRS[1].exposure, 9);
        // A whole turn of the airs later the mood is back as its poster shows it.
        host.setAirClock(seconds * (AIRS.length + AIR_REST * 0.5));
        host.seek(12);
        expect(host.exposure).toBeCloseTo(mood.exposure, 9);
        host.dispose();
    });

    it('hands the lens the same look object every frame (nothing allocated in update)', () => {
        const host = createHost();
        host.setWorld('energizing', { mood: 0, seed: 0.5 });
        host.setSize(1280, 720);
        const looks = [];
        const frame = {
            ext: host.uniforms.ext.value, air: 0, seed: 0.5, tune: (look) => looks.push(look),
        };
        host.world.update(frame);
        frame.air = 100;
        host.world.update(frame);
        expect(looks).toHaveLength(2);
        expect(looks[1]).toBe(looks[0]);
        expect(looks[1].shadows).toBe(looks[0].shadows);
        host.dispose();
    });
});
