/**
 * Abyme shader gate — no GPU needed.
 *
 * The trace (the one fullscreen material, src/themes/abyme/abyme-trace.js) is built through
 * three's own node builders against a stub renderer: the WGSL one of the WebGPU backend and the
 * GLSL one of the WebGL2 fallback, at every tier. A graph a builder cannot turn into a shader
 * throws or warns here instead of leaving the wells undrawn on someone's machine.
 *
 * Also gated: a NaN/Infinity literal or a stringified node in the output, a WGSL var read where
 * it may not have been assigned, that the march, the shadow and the occlusion loops really reach
 * the shader (a loop built outside any stack is left out without a word), the falling piece read
 * in a loop rather than unrolled into every copy of the field, and a ceiling on the fragment's
 * size (it compiles on a theme's first visit).
 *
 * What it cannot see: the WGSL and GLSL are not compiled (Tint, ANGLE).
 */
import {
    afterAll, beforeAll, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { context } from 'three/tsl';
import { AbymeWorld } from '../../src/themes/abyme/abyme-world.js';
import { QUALITY_PRESETS } from '../../src/themes/abyme/abyme-quality.js';

vi.setConfig({ testTimeout: 60_000 });

const TIERS = Object.keys(QUALITY_PRESETS);
const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
/**
 * Fragment ceiling: the trace emits the field in four places (march, hit, occlusion, shadow),
 * and the light it is shaded with is read twice where a polished face mirrors it (the sky, its
 * stars, the beacon). ~100 KB since the 2026-12 lighting pass (the mist, the beacon, the edges
 * of light, the boards carved on the sides, the landings' rings and the waves; it was ~83 KB).
 * It costs compile time on a first visit, not frame time.
 */
const FRAGMENT_KB = 104;

function stubRenderer() {
    return {
        contextNode: context(),
        lighting: { enabled: false },
        backend: {
            device: null,
            capabilities: { getUniformBufferLimit: () => 65536 },
            extensions: { has: () => false },
            utils: { getTextureSampleData: () => ({ samples: 1, primarySamples: 1, isMSAA: false }) },
            compatibilityMode: false,
        },
        getRenderTarget: () => null,
        getMRT: () => null,
        shadowMap: { enabled: false, type: 0 },
        capabilities: {},
        library: { fromMaterial: (m) => m },
        nodes: {},
        getOutputRenderTarget: () => null,
        currentColorSpace: 'srgb',
        outputColorSpace: 'srgb',
        toneMapping: 0,
        xr: { enabled: false },
        debug: { checkShaderErrors: false, diagnostics: { keywords: true } },
        getUniformBufferLimit: () => 65536,
        hasFeature: () => false,
        isOutputTarget: false,
        logarithmicDepthBuffer: false,
        reverseDepth: false,
        highPrecision: false,
    };
}

function build(Builder, object, material, camera) {
    const builder = new Builder(object, stubRenderer());
    builder.scene = new THREE.Scene();
    builder.camera = camera;
    builder.context.material = material;
    builder.material = material;
    builder.build();
    return { vertex: builder.vertexShader, fragment: builder.fragmentShader };
}

function listening(fn) {
    const heard = [];
    const listen = (...args) => heard.push(args.map(String).join(' ').slice(0, 400));
    const warn = vi.spyOn(console, 'warn').mockImplementation(listen);
    const error = vi.spyOn(console, 'error').mockImplementation(listen);
    try {
        return [fn(), heard];
    } catch (thrown) {
        return [{ thrown }, heard];
    } finally {
        warn.mockRestore();
        error.mockRestore();
    }
}

/** Reads of a `nodeVarN` where no assignment to it has certainly run (sunbraid-shaders' helper). */
function unassignedReads(wgsl) {
    const found = [];
    let stack = null;
    let header = false;
    wgsl.split('\n').forEach((raw, index) => {
        const line = raw.trim();
        if (!stack) {
            if (/^fn \w+\s*\(/.test(line)) header = true;
            if (header && /\{$/.test(line)) {
                header = false;
                stack = [{ kind: 'fn', set: new Set() }];
            }
            return;
        }
        const check = (text) => {
            (text.match(/\bnodeVar\d+\b/g) || []).forEach((name) => {
                if (stack.some((block) => block.set.has(name))) return;
                found.push(`${name}, line ${index + 1}: ${line.slice(0, 120)}`);
            });
        };
        if (/^if\s*\(.*\)\s*\{$/.test(line)) {
            check(line);
            stack.push({ kind: 'if', set: new Set() });
        } else if (/^\}\s*else\s*\{$/.test(line)) {
            const branch = stack.pop();
            stack.push({ kind: 'else', set: new Set(), ifSet: branch.set });
        } else if (/^(for\s*\(.*\)|loop)\s*\{$/.test(line)) {
            check(line);
            stack.push({ kind: 'loop', set: new Set() });
        } else if (line === '}') {
            const block = stack.pop();
            if (block.kind === 'fn') stack = null;
            else if (block.kind === 'else') {
                block.set.forEach((name) => {
                    if (block.ifSet.has(name)) stack[stack.length - 1].set.add(name);
                });
            }
        } else if (!/^var\s+nodeVar\d+\s*:[^=]*;$/.test(line)) {
            const assignment = line.match(/^(?:var\s+)?(nodeVar\d+)\s*(?::[^=]*)?=(?!=)\s*(.*)$/);
            if (assignment) {
                check(assignment[2]);
                stack[stack.length - 1].set.add(assignment[1]);
            } else check(line);
        }
    });
    return found;
}

describe.each(TIERS)('Abyme trace at %s', (quality) => {
    let world;
    let camera;
    const built = {};

    beforeAll(() => {
        const scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.001, 100);
        world = new AbymeWorld({ scene, camera, quality });
        world.setViewport(1600, 900);
        world.update(5, 1 / 60);
        const { mesh, material } = world;
        const view = camera;
        BACKENDS.forEach(([label, Builder]) => {
            const [out, heard] = listening(() => build(Builder, mesh, material, view));
            built[label] = { out, heard };
        });
    });

    afterAll(() => world?.dispose());

    it.each(BACKENDS.map(([label]) => label))('builds on %s without a word', (label) => {
        const { out, heard } = built[label];
        expect(out.thrown).toBeUndefined();
        expect(heard).toEqual([]);
        for (const stage of ['vertex', 'fragment']) {
            expect(typeof out[stage]).toBe('string');
            expect(out[stage]).not.toMatch(/\bNaN\b|\bInfinity\b/);
            expect(out[stage]).not.toMatch(/object Object/);
        }
    });

    it('reads no WGSL var before it is assigned', () => {
        const { out } = built.WGSL;
        expect(unassignedReads(out.vertex)).toEqual([]);
        expect(unassignedReads(out.fragment)).toEqual([]);
    });

    it('emits the march, the scales, the falling piece and the tier\'s shadow and occlusion loops', () => {
        const { fragment } = built.WGSL.out;
        const preset = QUALITY_PRESETS[quality];
        expect(fragment).toMatch(/for \( var march : i32 = 0; march < \d+;/);
        expect(fragment).toMatch(/for \( var lv : i32 = 0; lv < 5;/);
        expect(fragment).toMatch(/for \( var fc : i32 = 0; fc < 4;/);
        // The landings' rows and the waves are read in loops too (never unrolled into copies).
        expect(fragment).toMatch(/for \( var ld : i32 = 0; ld < 4;/);
        expect(fragment).toMatch(/for \( var wv : i32 = 0; wv < 6;/);
        if (preset.shadowSteps > 0) expect(fragment).toMatch(/for \( var sh : i32 = 0;/);
        else expect(fragment).not.toMatch(/for \( var sh : i32/);
        if (preset.aoSteps > 0) expect(fragment).toMatch(/for \( var ao : i32 = 1;/);
        // The board is read with exact texel loads, never a filtered sample.
        expect(fragment).toMatch(/textureLoad\(/);
    });

    it(`keeps each fragment under ${FRAGMENT_KB} KB`, () => {
        for (const [label] of BACKENDS) {
            expect(built[label].out.fragment.length / 1024).toBeLessThan(FRAGMENT_KB);
        }
    });
});
