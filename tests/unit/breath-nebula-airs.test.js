import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { BreathWorldHost } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { AIR_REST, createAirs } from '../../src/ui/effects/breathing/stage/breath-airs.js';
import { AIRS, MOODS } from '../../src/ui/effects/breathing/worlds/nebula.js';
import { NEAR_STARS } from '../../src/ui/effects/breathing/worlds/nebula-stars.js';
import { COLUMNS } from '../../src/ui/effects/breathing/worlds/nebula-pillars.js';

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

describe('Cosmic Nebula\'s airs', () => {
    it('starts on the mood as it is: the first air changes nothing', () => {
        const [first] = AIRS;
        // Every field is a factor: 1 leaves the mood's own constant as it is.
        fieldsOf(first).forEach((key) => {
            [first[key]].flat().forEach((part) => expect(part, key).toBe(1));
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

    it('gives every mood a deep blue for gas in the shade, beside its emission lines', () => {
        MOODS.forEach((mood) => {
            ['void', 'hAlpha', 'oiii', 'deep', 'sii', 'front'].forEach((line) => {
                expect(mood.palette[line], `${mood.id}.${line}`).toHaveLength(3);
            });
        });
    });

    const moods = MOODS.map((mood, index) => [mood.id, index]);
    it.each(moods)('turns %s\'s lens by the air clock and comes round again', (id, index) => {
        const host = createHost();
        host.setWorld('cosmic-breath', { mood: index, seed: 0.5 });
        host.setSize(1280, 720);
        const mood = MOODS[index];
        const { seconds } = createAirs([...AIRS]);
        // Seed 0.5 rests on the first air through its whole rest.
        host.setAirClock(seconds * AIR_REST * 0.5);
        host.seek(12);
        expect(host.exposure).toBeCloseTo(mood.exposure, 9);
        // A whole turn of the airs later the mood is back as its poster shows it.
        host.setAirClock(seconds * (AIRS.length + AIR_REST * 0.5));
        host.seek(12);
        expect(host.exposure).toBeCloseTo(mood.exposure, 9);
        host.dispose();
    });

    it('hands the lens the same look object every frame (nothing allocated in update)', () => {
        const host = createHost();
        host.setWorld('cosmic-breath', { mood: 0, seed: 0.5 });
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

describe('Cosmic Nebula\'s dust columns', () => {
    it('lets every column rise out of the ridge with its head well clear of its root', () => {
        // [foot x, tip x, tip y wide, tip y tall, foot width, neck width, bow, head, root wide, root tall]
        COLUMNS.forEach((col, index) => {
            expect(col, `column ${index}`).toHaveLength(10);
            const [, , tipWide, tipTall, w0, w1, , , rootWide, rootTall] = col;
            // A column tapers up from its foot, and shows at least its head above its root.
            expect(w0).toBeGreaterThan(w1);
            expect(tipWide - rootWide, `column ${index} wide`).toBeGreaterThanOrEqual(0.1);
            expect(tipTall - rootTall, `column ${index} tall`).toBeGreaterThanOrEqual(0.1);
        });
        // The first two are the great ones, the only ones with a rounded head.
        expect(COLUMNS.filter((col) => col[7] > 0)).toHaveLength(2);
        expect(COLUMNS[0][7]).toBeGreaterThan(0);
        expect(COLUMNS[1][7]).toBeGreaterThan(0);
    });
});

describe('Cosmic Nebula\'s stars', () => {
    it('gives the stars near the lens kinds of their own: no one flare for all', () => {
        const kinds = new Set(NEAR_STARS.map((star) => star.kind));
        expect(kinds.size).toBeGreaterThanOrEqual(4);
        // And not one colour: cool and warm suns both.
        const warm = NEAR_STARS.filter((star) => star.tint[0] > star.tint[2]);
        const cool = NEAR_STARS.filter((star) => star.tint[2] > star.tint[0]);
        expect(warm.length).toBeGreaterThan(0);
        expect(cool.length).toBeGreaterThan(0);
    });
});
