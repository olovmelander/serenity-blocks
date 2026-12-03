import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { build } from './helpers/tsl-node-build.js';
import {
    AIR_REST, AIR_SECONDS, airDrift, createAirs,
} from '../../src/ui/effects/breathing/stage/breath-airs.js';

const AIRS = [
    {
        id: 'clear', name: 'Clear', haze: 0.2, sky: [0.1, 0.2, 0.3], sun: [0.5, 0.8],
    },
    {
        id: 'veiled', name: 'Veiled', haze: 0.8, sky: [0.3, 0.2, 0.1], sun: [0.3, 0.6],
    },
    {
        id: 'gold', name: 'Gold', haze: 0.5, sky: [0.9, 0.6, 0.2], sun: [0.1, 0.4],
    },
];

describe('the air clock', () => {
    it('rests on an air, then melts into the next without a jump or a step back', () => {
        expect(airDrift(0)).toBe(0);
        expect(airDrift(AIR_SECONDS * AIR_REST * 0.99)).toBe(0);
        expect(airDrift(AIR_SECONDS)).toBeCloseTo(1, 9);
        let last = 0;
        let steepest = 0;
        for (let t = 0; t <= AIR_SECONDS * 3; t += 0.25) {
            const phase = airDrift(t);
            expect(phase).toBeGreaterThanOrEqual(last);
            steepest = Math.max(steepest, phase - last);
            last = phase;
        }
        // The melt takes tens of seconds: no quarter second moves the light more than about 1.2 %.
        expect(steepest).toBeLessThan(0.012);
        expect(last).toBeCloseTo(3, 6);
    });

    it('reads a bad clock as the start', () => {
        expect(airDrift(-5)).toBe(0);
        expect(airDrift(Number.NaN)).toBe(0);
    });
});

describe('a world\'s airs', () => {
    it('starts on the first air and writes each field into its uniform', () => {
        const airs = createAirs(AIRS, { seconds: 60, rest: 0.5 });
        expect(Object.keys(airs.u)).toEqual(['haze', 'sky', 'sun']);
        expect(airs.u.haze.value).toBeCloseTo(0.2, 9);
        expect(airs.u.sky.value.toArray()).toEqual([0.1, 0.2, 0.3]);
        expect(airs.u.sun.value.toArray()).toEqual([0.5, 0.8]);
        expect(airs.count).toBe(3);
    });

    it('melts from one air to the next and comes round to the first', () => {
        const airs = createAirs(AIRS, { seconds: 60, rest: 0.5 });
        airs.update(29);
        expect(airs.state).toMatchObject({ from: 0, to: 1, melt: 0 });
        airs.update(45);
        expect(airs.state.melt).toBeCloseTo(0.5, 6);
        expect(airs.u.haze.value).toBeCloseTo(0.5, 6);
        expect(airs.u.sky.value.x).toBeCloseTo(0.2, 6);
        expect(airs.now.sky[2]).toBeCloseTo(0.2, 6);
        expect(airs.now.sun[0]).toBeCloseTo(0.4, 6);
        airs.update(60);
        expect(airs.u.haze.value).toBeCloseTo(0.8, 6);
        airs.update(120);
        expect(airs.u.haze.value).toBeCloseTo(0.5, 6);
        airs.update(180);
        expect(airs.state.from).toBe(0);
        expect(airs.u.haze.value).toBeCloseTo(0.2, 6);
    });

    it('lets the visit decide the way round and how soon the first air turns', () => {
        const forward = createAirs(AIRS, { seconds: 60, rest: 0.5 });
        forward.update(60, 0.5);
        expect(forward.state.from).toBe(1);
        const backward = createAirs(AIRS, { seconds: 60, rest: 0.5 });
        backward.update(60, 0);
        expect(backward.state.from).toBe(2);
        // A seed just under a half starts turning sooner than the canonical one.
        const early = createAirs(AIRS, { seconds: 60, rest: 0.5 });
        early.update(20, 0.49);
        expect(early.state.melt).toBeGreaterThan(0);
        forward.update(20, 0.5);
        expect(forward.state.melt).toBe(0);
    });

    it('keeps its arrays: a frame allocates nothing', () => {
        const airs = createAirs(AIRS);
        const { sky } = airs.now;
        const vector = airs.u.sky.value;
        airs.update(50, 0.7);
        expect(airs.now.sky).toBe(sky);
        expect(airs.u.sky.value).toBe(vector);
    });

    it('refuses airs that do not carry the same fields', () => {
        expect(() => createAirs([])).toThrow(/at least one air/);
        expect(() => createAirs([{ haze: 1 }, { haze: [1, 2, 3] }])).toThrow(/bad "haze"/);
        expect(() => createAirs([{ sky: [1, 2, 3] }, { id: 'b', sky: [1, 2] }])).toThrow(/air b has a bad "sky"/);
        expect(() => createAirs([{ haze: 1 }, {}])).toThrow(/bad "haze"/);
    });

    it('holds one air still when a world lists only one', () => {
        const airs = createAirs([{ haze: 0.3 }]);
        airs.update(500, 0.2);
        expect(airs.u.haze.value).toBeCloseTo(0.3, 9);
    });
});

describe('a world\'s airs in a shader', () => {
    const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
    it.each(BUILDERS)('builds to %s with every field as a uniform', (_, Builder) => {
        const airs = createAirs(AIRS);
        const material = new THREE.MeshBasicNodeMaterial();
        material.colorNode = airs.u.sky.mul(airs.u.haze).add(vec3(airs.u.sun, 0));
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
        const out = build(Builder, mesh);
        expect(out.thrown).toBeUndefined();
        expect(out.heard).toEqual([]);
        expect(out.fragment.length).toBeGreaterThan(100);
    });
});
