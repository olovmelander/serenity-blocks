import { readFileSync } from 'node:fs';
import {
    afterEach, describe, expect, it,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { oceanReplay } from '../../src/playground/ocean-replay.js';
import { EFFECTS } from '../../src/ui/serenity-mode/serenity-effects.js';
import { OceanWorld } from '../../src/themes/ocean/ocean-world.js';
import { parseCreatures } from '../../src/themes/ocean/ocean-creatures.js';
import { OBSTACLES, SECTIONS, STRIDE } from '../../src/themes/ocean/ocean-school.js';

const creatures = parseCreatures(readFileSync(new URL('../../src/themes/ocean/assets/creatures.glb', import.meta.url)));
let world;

function start(quality = 'High') {
    world = new OceanWorld({
        scene: new THREE.Scene(), capture: true, quality, creatures,
    }).build();
    world.setVisits(false);
    const camera = new THREE.PerspectiveCamera();
    world.bindCamera(camera);
    world.setViewport(1280, 720, 16 / 9);
    world.setLayout(null, 16 / 9);
    world.seek(10);
    world.updateCamera(camera, { time: 10, delta: 0 });
    world.update({ time: 10, delta: 0 });
}

afterEach(() => world?.dispose());

function advance(to) {
    while (world.time < to) {
        const time = Math.min(to, world.time + 1 / 30);
        world.update({ time, delta: time - world.time });
    }
}

const section = (i) => world.u.spineRows[i * STRIDE];
const spread = (axis) => {
    const values = Array.from({ length: SECTIONS + 1 }, (_, i) => section(i)[axis]);
    return Math.max(...values) - Math.min(...values);
};

describe('Ocean shoal', () => {
    it('sends one instanced mesh through a deep, banking vortex at the highest tier', () => {
        start('Extreme');
        const { school } = world.parts;
        expect(school.geometry.instanceCount).toBe(5600);
        expect(school.triangles).toBeLessThanOrEqual(52);
        expect(world.u.spineRows).toHaveLength((SECTIONS + 1) * STRIDE);
        world.onClear({ lines: 4 });
        advance(12.6);
        expect(spread('x')).toBeGreaterThan(6);
        expect(spread('y')).toBeGreaterThan(7);
        expect(spread('z')).toBeGreaterThan(6);
        expect(spread('w')).toBeGreaterThan(1);
        const first = new THREE.Vector3().copy(section(18));
        advance(13.2);
        expect(first.distanceTo(section(18))).toBeGreaterThan(1);
        advance(31);
        expect(world.school.vortex).toBeLessThan(0.01);
    });

    it('preserves momentum when another double lands, then chooses a new route on the next pass', () => {
        start();
        const { course } = world.school;
        const route = () => [course.start, course.side, course.depth, course.pitch];
        world.onClear({ lines: 2 });
        const first = route();
        advance(11.9);
        const previous = section(36).clone();
        world.onClear({ lines: 2 });
        advance(12);
        expect(route()).toEqual(first);
        expect((section(36).x - previous.x) * course.side).toBeGreaterThan(0);
        advance(17);
        world.onClear({ lines: 2 });
        expect(course.depth).not.toBe(first[2]);
        expect(world.parts.school.geometry.instanceCount).toBe(3100);
    });

    it('opens lanes for the whale family and closes them after the pass', () => {
        start();
        world.call('whale', 10);
        advance(26);
        expect(world.u.counts2.value.z).toBe(2);
        expect(world.u.obstacleRows[0].w).toBeGreaterThan(world.u.obstacleRows[2].w);
        expect(world.u.spineRows[STRIDE * 36 + 2].w).toBeGreaterThan(1);
        advance(64);
        expect(world.u.counts2.value.z).toBe(0);
        expect(world.u.spineRows[STRIDE * 36 + 2].w).toBeLessThan(0.01);
    });

    it('keeps the buffers bounded and the beat continuous under sustained rapid drops', () => {
        start('Minimal');
        const rows = world.u.spineRows;
        const { mesh } = world.wakes;
        const capacity = mesh.geometry.attributes.aWake.count;
        let { beat } = world.school.course;
        for (let i = 0; i < 80; i++) {
            world.onLock({ hardDrop: true, u: i % 2, rows: [19] });
            if (i % 5 === 0) world.onClear({ lines: 3 });
            advance(world.time + 0.21);
            const delta = world.school.course.beat - beat;
            expect(delta).toBeGreaterThan(0);
            expect(delta).toBeLessThan(5);
            beat += delta;
            expect(world.u.counts2.value.z).toBeLessThanOrEqual(OBSTACLES);
            expect(mesh.count).toBeLessThanOrEqual(capacity);
        }
        expect(rows).toBe(world.u.spineRows);
        expect(rows.every((v) => v.toArray().every(Number.isFinite))).toBe(true);
        expect(mesh.count).toBe(capacity);
        advance(world.time + 8);
        expect(mesh.count).toBe(1);
        world.seek(10);
        expect(mesh.count).toBe(1);
        expect(mesh.geometry.attributes.aLaunch.getW(0)).toBeLessThan(0);
        expect(world.dropStreak).toBe(0);
    });
});

describe('Ocean Serenity tray', () => {
    it('plays all sixteen real scripts, including later waves and a separately delivered perfect clear', () => {
        start();
        const cues = {
            lock: 'roam',
            'hard-drop': 'roam',
            single: 'roam',
            double: 'run',
            triple: 'fork',
            quad: 'whirl',
            'cascade-3': 'fork',
            'cascade-6': 'ball',
            'cascade-10': 'whirl',
            combo: 'roam',
            b2b: 'whirl',
            twist: 'ball',
            'perfect-clear': 'whirl',
            'level-up': 'roam',
            rush: 'whirl',
            fever: 'whirl',
        };
        expect(Object.keys(cues).sort()).toEqual(EFFECTS.map((e) => e.id).sort());
        const signatures = new Set();
        for (const { id } of EFFECTS) {
            world.level = 1;
            world.seek(10);
            world.update({ time: 10, delta: 0 });
            const replay = oceanReplay(world, id);
            replay.play(10, (age) => advance(10 + age));
            expect(world.school.course.cue, id).toBe(cues[id]);
            const { mesh } = world.wakes;
            const attrs = mesh.geometry.attributes;
            const trace = (name) => [...attrs[name].array.subarray(0, mesh.count * 4)];
            const curves = trace('aCoil');
            expect(curves.every(Number.isFinite), id).toBe(true);
            signatures.add(JSON.stringify([curves, trace('aLand')]));
            if (id.startsWith('cascade-')) expect(world.counts.clears).toBe(Number(id.split('-')[1]));
            if (id === 'rush') expect(world.dropStreak).toBe(20);
            if (id === 'combo') expect(world.combo).toBe(5);
            if (id === 'b2b') expect(world.counts.quads).toBe(2);
            if (id === 'level-up') expect(world.level).toBe(2);
            if (id === 'perfect-clear' || id === 'fever') {
                expect(world.counts.crowns).toBe(1);
                expect(world.counts.quads).toBe(1);
            }
            replay.reset();
        }
        expect(signatures.size).toBe(16);
    }, 30000);
});
