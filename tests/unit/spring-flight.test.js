/** Spring's passing showers, hinged butterfly mesh and light trails. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { BUTTERFLY, TRIANGLES } from '../../src/themes/spring/spring-butterfly-model.js';
import { Butterflies } from '../../src/themes/spring/spring-butterflies.js';
import { SpringTrails } from '../../src/themes/spring/spring-trails.js';
import { showerAt, weatherAt, weatherPlace } from '../../src/themes/spring/spring-weather.js';

function frame(time = 1) {
    return {
        time,
        aspect: 16 / 9,
        margins: [0.32, 0.21],
        airClock: time,
        light: { day: 1 },
        stir: 0,
        gyres: [{ x: -4, z: -8 }, { x: 4, z: -8 }],
        lastLockAt: -50,
        perfectAt: -50,
        lastLockU: 0.6,
    };
}

describe('Spring in the air', () => {
    it('passes from dry sky through sunshowers and the longer front without a jump', () => {
        const sample = (t) => showerAt(t, weatherAt(weatherPlace(t)));
        expect(sample(0)).toBe(0);
        expect(sample(75)).toBeGreaterThan(0.5);
        expect(sample(367)).toBeGreaterThan(0.95);
        expect(sample(390)).toBe(0);
        let last = 0;
        for (let t = 0; t < 1600; t += 0.5) {
            const v = sample(t);
            if (!(v >= 0 && v <= 1 && Math.abs(last - v) < 0.11)) throw new Error(`jump at ${t}`);
            last = v;
        }
    });

    it('bakes both hinges and a fixed thorax, and retires the extra flight after the crown', () => {
        expect(BUTTERFLY.length % 6).toBe(0);
        expect(new Set(BUTTERFLY.filter((_, i) => i % 6 === 5))).toEqual(new Set([-1000, 0, 1000]));
        expect(TRIANGLES.length % 3).toBe(0);
        expect(TRIANGLES.every((i) => i >= 0 && i < BUTTERFLY.length / 6)).toBe(true);
        const b = new Butterflies(6);
        b.update(frame());
        const rest = b.mesh.count;
        b.update({ ...frame(2), perfectAt: 0 });
        expect(b.mesh.count).toBeGreaterThan(rest);
        expect(b.flight.array.every(Number.isFinite)).toBe(true);
        b.update({ ...frame(2), perfectAt: 0, reducedMotion: true });
        expect(b.mesh.count).toBe(rest);
        b.update({ ...frame(8), perfectAt: 0 });
        expect(b.mesh.count).toBe(rest);
        b.dispose();
    });

    it('bounds every path to the free margins, even under pressure, and respects reduced motion', () => {
        const trails = new SpringTrails(16);
        const state = frame(0.72);
        for (const type of ['drop', 'clear', 'double', 'triple', 'cascade', 'spin', 'twist', 'chain', 'release',
            'quad', 'b2b', 'level', 'perfect', 'over']) {
            trails.clear();
            trails.emit(type, 0);
            trails.update(state);
            const { geometry } = trails.mesh;
            expect(geometry.drawRange.count).toBeGreaterThan(3);
            const lines = ['clear', 'double', 'triple'].indexOf(type) + 1;
            if (lines) expect(geometry.drawRange.count).toBe(trails.steps * 6 * 2 * lines);
            const pos = geometry.attributes.position;
            const last = geometry.index.getX(geometry.drawRange.count - 1);
            for (let i = 0; i <= last; i++) {
                const x = pos.getX(i);
                if (!(x < -0.35 || x > 0.57) || !Number.isFinite(pos.getY(i))) throw new Error(`${type} #${i}`);
            }
        }
        const { array } = trails.buffer;
        for (let i = 0; i < 80; i++) trails.emit('quad', i * 0.005);
        trails.update(state);
        expect(array).toBe(trails.buffer.array);
        expect(trails.mesh.geometry.drawRange.count).toBeLessThanOrEqual(trails.mesh.geometry.index.count);
        trails.update({ ...state, reducedMotion: true });
        expect(trails.mesh.geometry.drawRange.count).toBe(3);
        trails.update({ ...state, margins: [0, 0] });
        expect(trails.mesh.geometry.drawRange.count).toBe(3);
        trails.dispose();
    });

    it.each([['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]])(
        'builds both new meshes to %s',
        (name, Builder) => {
            for (const part of [new Butterflies(16), new SpringTrails(16)]) {
                const result = build(Builder, part.mesh);
                expect(result.thrown, String(result.thrown?.stack || result.thrown)).toBeUndefined();
                expect(result.heard).toEqual([]);
                expect(result.vertex + result.fragment).not.toMatch(/NaN|\[object Object\]|undefined/);
                if (name === 'WGSL') expect(unassignedReads(result.fragment)).toEqual([]);
                part.dispose();
            }
        },
    );
});
