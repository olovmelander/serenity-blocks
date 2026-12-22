/**
 * Thermal Bloom — build every material to WGSL and GLSL on the CPU using the shared stub renderer.
 *
 * They pin what keeps the theme compiling fast and within the device limits everywhere: no
 * MaterialX noise (`mx_*`, superlinear compile), at most 12 uniform buffers a stage and 8 vertex
 * buffers, and every stage under a size budget (the largest, the basin's fragment, compiles in
 * well under a second on a desktop GPU at this size).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { REST_RIG, ThermalBloomWorld, fovForAspect } from '../../src/themes/thermal-bloom/thermal-bloom-world.js';
import { fallbackLayout } from '../../src/themes/thermal-bloom/thermal-bloom-composition.js';
import { materialXNoiseFunctions } from './helpers/materialx-noise.js';

/** Bytes a stage may take (KiB): twice the largest (the basin's fragment, ~64 KiB) when written. */
const STAGE_BUDGET_KIB = 128;
const MAX_UNIFORM_BUFFERS = 12;
const MAX_VERTEX_BUFFERS = 8;

function buildWorld(quality) {
    const scene = new THREE.Scene();
    const aspect = 16 / 9;
    const camera = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, REST_RIG.near, REST_RIG.far);
    const world = new ThermalBloomWorld({ scene, quality, capture: true }).build();
    world.bindCamera(camera);
    world.setViewport(1600, 900, aspect);
    world.setLayout(fallbackLayout(1600, 900), aspect);
    world.seek(10);
    return { scene, world };
}

const kib = (text) => Buffer.byteLength(text, 'utf8') / 1024;
const uniformBuffers = (wgsl) => (wgsl.match(/var<uniform>/g) || []).length;
const vertexInputs = (wgsl) => {
    const main = wgsl.match(/fn main\(([\s\S]*?)\)\s*->/);
    return main ? (main[1].match(/@location\(\d+\)/g) || []).length : 0;
};

describe('Thermal Bloom shaders (built on the CPU)', () => {
    for (const quality of ['Minimal', 'High', 'Ultra']) {
        it(`builds every part's materials within the limits at ${quality}`, () => {
            const { scene, world } = buildWorld(quality);
            const objects = [];
            scene.traverse((o) => { if (o.material) objects.push(o); });
            expect(objects.length).toBeGreaterThan(5);
            const sizes = [];
            for (const object of objects) {
                const name = object.material.name || object.name;
                const webgl = build(THREE.GLSLNodeBuilder, object);
                const webgpu = build(THREE.WGSLNodeBuilder, object);
                for (const result of [webgl, webgpu]) {
                    if (result.thrown) throw result.thrown;
                    expect(result.heard, name).toEqual([]);
                    expect(result.vertex, name).not.toMatch(/NaN|\[object Object\]/);
                    expect(result.fragment, name).not.toMatch(/NaN|\[object Object\]/);
                }
                const { vertex, fragment } = webgpu;
                expect(vertex.length, `${name} vertex`).toBeGreaterThan(200);
                expect(fragment.length, `${name} fragment`).toBeGreaterThan(200);
                for (const [stage, wgsl] of [['vertex', vertex], ['fragment', fragment]]) {
                    expect(materialXNoiseFunctions(wgsl), `${name} ${stage}: MaterialX noise`).toEqual([]);
                    expect(unassignedReads(wgsl), `${name} ${stage}`).toEqual([]);
                    expect(uniformBuffers(wgsl), `${name} ${stage} uniform buffers`)
                        .toBeLessThanOrEqual(MAX_UNIFORM_BUFFERS);
                    expect(kib(wgsl), `${name} ${stage} KiB`).toBeLessThan(STAGE_BUDGET_KIB);
                }
                expect(vertexInputs(vertex), `${name} vertex buffers`).toBeLessThanOrEqual(MAX_VERTEX_BUFFERS);
                sizes.push(`${name}: ${kib(vertex).toFixed(1)} + ${kib(fragment).toFixed(1)} KiB`);
            }
            if (process.env.TB_SHADER_SIZES) console.log(`${quality}\n  ${sizes.join('\n  ')}`);
            world.dispose();
        }, 120000);
    }
});
