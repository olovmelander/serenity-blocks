import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import rig from '../../src/themes/vesper-chrysalis/assets/emergence.json';
import { brood, ChrysalisCycle, HATCH } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-cycle.js';
import { wingFrame } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-flight.js';
import { buildChrysalisGeometry } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-relic.js';
import { fallbackLayout } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-composition.js';
import { fovForAspect, REST_RIG, VesperWorld } from '../../src/themes/vesper-chrysalis/vesper-chrysalis-world.js';

describe('the chrysalis clock', () => {
    it('never ripens from idle time, then accepts a run of ordinary play', () => {
        const c = new ChrysalisCycle();
        c.update(400, 400);
        expect(c.ripe).toBe(0);
        c.feed(401, 0.1, 0.6);
        c.update(401.25, 0.25);
        expect(c.stir).toBeCloseTo(0.6);
        expect(c.ripe).toBeGreaterThan(0);
        for (let i = 0; i < 10; i++) c.feed(403 + i, 0.1, 0.6);
        c.update(413, 1);
        expect(c.born).not.toBeNull();
        expect(c.ripe).toBeGreaterThan(0.9);
    });

    it('waits for a ripe shell on a big clear, and accepts a perfect clear at any size', () => {
        const c = new ChrysalisCycle();
        c.feed(10, 0.23, 1, false, true);
        expect(c.born).toBeNull();
        c.feed(11, 0.34, 1, false, true);
        expect(c.born).toBe(11);
        c.feed(11.36, 0, 1, true);
        expect(c.pending).toBe(false);
        c.feed(16, 0.03, 1, true);
        expect(c.pending).toBe(true);
        expect(c.born).toBe(11);
        c.update(11 + HATCH.spun + 1, HATCH.spun);
        expect(c.age).toBeCloseTo(1);
        expect(c.animal.index).toBe(1);
        expect(c.pending).toBe(false);
        c.reset();
        c.feed(40, 0, 1, true);
        expect(c.born).toBe(40);
    });

    it('holds the husk until the star, spins one successor and banks play during flight', () => {
        const c = new ChrysalisCycle();
        c.feed(0, 0, 1, true);
        c.update(HATCH.open, HATCH.open);
        expect(c.split).toBe(1);
        expect(c.shell).toBe(1);
        c.feed(HATCH.lift, 0.15, 0.6);
        c.update(HATCH.star, HATCH.star - HATCH.open);
        expect(c.shell).toBe(1);
        c.update(HATCH.empty, HATCH.empty - HATCH.star);
        expect(c.growth).toBe(0);
        expect(c.shell).toBe(0);
        c.update(HATCH.empty + 3, 3);
        expect(c.spinning).toBe(1);
        expect(c.growth).toBeGreaterThan(0);
        c.update(HATCH.spun + 0.1, 4);
        expect(c.age).toBe(-1);
        expect(c.ripe).toBeCloseTo(0.15);
        expect(c.animal.index).toBe(1);
        expect(c.growth).toBeLessThan(1);
        c.feed(29, 0.32, 0.4);
        c.update(33, 4);
        expect(c.growth).toBe(1);
    });

    it('rebases a performance during a graphics rebuild without replaying its cues', () => {
        const a = new ChrysalisCycle();
        a.feed(45, 0, 1, true);
        a.update(54, 9);
        a.cue = 3;
        const b = new ChrysalisCycle();
        b.resume(a, -54);
        b.update(0, 0);
        expect(b.age).toBe(a.age);
        expect(b.cue).toBe(3);
        expect(b.animal).toEqual(a.animal);
        b.update(22, 22);
        expect(b.animal.index).toBe(1);
        expect(a.animal.index).toBe(0);
    });

    it('varies both pigments and markings without losing repeatability', () => {
        const animals = Array.from({ length: 60 }, (_, i) => brood(i));
        for (const key of ['silk', 'velvet', 'pattern']) {
            expect(new Set(animals.map((a) => a[key].join(','))).size).toBe(animals.length);
        }
        expect(animals[12]).toEqual(brood(12));
        expect(new Set(animals.map((a) => a.pattern[3])).size).toBe(3);
    });
});

describe('Blender performance in the lake scene', () => {
    it('binds every facet and every scale emitter to the exported joints', () => {
        const g = buildChrysalisGeometry();
        expect(g.attributes.position.count).toBe(rig.valves.length * 3);
        expect(new Set(rig.valves).size).toBe(7);
        expect(rig.split.every((f) => f.length === 7 * 12)).toBe(true);
        expect(rig.flight.every((f) => f.length === rig.joints.length * 12)).toBe(true);
        expect(rig.indices.length / 3).toBeLessThan(8000);
        expect(rig.indices.every((i) => i >= 0 && i < rig.vertices.length)).toBe(true);
        expect(rig.vertices.every((v) => rig.joints[v[6]] && rig.joints[v[7]] && v[8] >= 0 && v[8] <= 10000)).toBe(true);
        expect(rig.tips.map((i) => rig.vertices[i][5])).toEqual([0, 1, 0, 1]);
        expect(wingFrame(HATCH.split, 0, 1, 0)).toBe(12);
        expect(wingFrame(HATCH.open, 0, 1, 0)).toBe(92);
        expect(wingFrame(HATCH.lift, 0, 1, 0)).toBe(160);
        g.dispose();
    });

    it.each([[1600, 900, false], [390, 844, false], [1360, 768, true]])('keeps the wingtips above water at %i by %i, reduced motion %s', (width, height, reduced) => {
        const aspect = width / height;
        const camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);
        const world = new VesperWorld({ scene: new THREE.Scene(), quality: 'Low', capture: true }).build();
        world.bindCamera(camera);
        world.setReducedMotion(reduced);
        world.setHappenings(false);
        world.setViewport(width, height, aspect);
        world.setLayout(fallbackLayout(width, height), aspect);
        const tick = (time, delta) => {
            const sim = { time, delta };
            world.updateCamera(camera, sim);
            world.update(sim, camera);
        };
        world.seek(0);
        tick(0, 0);
        world.onLock({ hardDrop: true });
        world.onClear({ lines: 2, twist: true, b2b: true });
        expect(world.cycle.food).toBeGreaterThan(0.2);
        world.onCrown();
        const p = new THREE.Vector3();
        const tip = [];
        let min = Infinity;
        let ceiling = -Infinity;
        for (let i = 1; i < 550; i++) {
            tick(i / 30, 1 / 30);
            const { age } = world.cycle;
            if (age >= HATCH.open && age < HATCH.star) {
                for (let j = 0; j < 4; j++) {
                    p.fromArray(world.imago.tip(j, tip));
                    min = Math.min(min, p.y);
                    if (age < HATCH.lift) ceiling = Math.max(ceiling, p.project(camera).y);
                }
            }
        }
        expect(min).toBeGreaterThan(0);
        expect(ceiling).toBeLessThan(1);
        expect(world.u.airborne.value).toBe(0);
        expect(world.cycle.shell).toBeLessThan(1);
        world.seek(0);
        expect(world.cycle.age).toBe(-1);
        expect(world.u.shellPhase.value.toArray()).toEqual([0, 0, 1, 1]);
        world.dispose();
    });
});
