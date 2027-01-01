/**
 * Waves shader gate: no GPU needed (the harness of tests/unit/ocean-shaders.test.js).
 *
 * Every material in the built wave (found by walking the scene, so a part added later is gated
 * too) is built through three's own node builders against a stub renderer: the WGSL one of the
 * WebGPU backend and the GLSL one of the WebGL2 fallback, at the default tier and at the leanest.
 * A graph one builder cannot turn into a shader throws or warns here instead of leaving a part
 * undrawn. Also gated: each stage's size, MaterialX noise, a smoothstep whose edges are the same
 * constant, a NaN/Infinity literal, a stringified node and a var read in a WGSL function before
 * anything has assigned it.
 */
import {
    afterAll, beforeAll, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { context } from 'three/tsl';
import { readFileSync } from 'node:fs';
import { WavesWorld } from '../../src/themes/waves/waves-world.js';
import { hasMaterialXNoise } from './helpers/materialx-noise.js';
import { parseSeaLife } from '../../src/themes/waves/waves-cast.js';
import { LIFE_MASK } from '../../src/themes/waves/waves-fauna.js';
import { createTestBuilder } from './helpers/tsl-node-build.js';

/** The sea life's bodies: with them the world builds its two sea-life materials too. */
const PACK = parseSeaLife(readFileSync(new URL('../../src/themes/waves/assets/sea-life.glb', import.meta.url)));

vi.setConfig({ testTimeout: 120_000 });

const TIERS = ['High', 'Minimal'];
const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
const STAGE_BUDGET = 96 * 1024;
const VAR_NAMES = /\b(?:nodeVar\d+|normalViewGeometry|normalView|normalWorld)\b(?!\s*\()/g;
const ASSIGNMENT = /^(?:var\s+)?(nodeVar\d+|normalViewGeometry|normalView|normalWorld)\s*(?::[^=]*)?=(?!=)\s*(.*)$/;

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
        getCanvasTarget: () => null,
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
        samples: 0,
        getOutputBufferType: () => THREE.HalfFloatType,
        reversedDepthBuffer: false,
        getPixelRatio: () => 1,
        getDrawingBufferSize: (t) => t.set(1280, 720),
        getSize: (t) => t.set(1280, 720),
    };
}

function build(Builder, object, material, scene, camera) {
    const builder = createTestBuilder(Builder, object, stubRenderer());
    builder.scene = scene;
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

function equalEdges(shader) {
    const number = '(-?\\d+(?:\\.\\d*)?(?:e[-+]?\\d+)?)';
    return [...shader.matchAll(new RegExp(`smoothstep\\(\\s*${number}\\s*,\\s*${number}\\s*,`, 'g'))]
        .filter((m) => Number(m[1]) === Number(m[2])).map((m) => m[0]);
}

/**
 * Vars read in a WGSL function where no assignment has certainly run (one in both arms of an
 * if/else counts; one in a lone if or a loop does not). The helper of
 * tests/unit/synthwave-sunset-shaders.test.js.
 */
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
            (text.match(VAR_NAMES) || []).forEach((name) => {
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
        } else if (!/^var\s+(?:nodeVar\d+|normalViewGeometry|normalView|normalWorld)\s*:[^=]*;$/.test(line)) {
            const assignment = line.match(ASSIGNMENT);
            if (assignment) {
                check(assignment[2]);
                stack[stack.length - 1].set.add(assignment[1]);
            } else check(line);
        }
    });
    return found;
}

function problemsOf({
    name, label, out, heard,
}) {
    if (out.thrown) return [`${name}, ${label} threw: ${out.thrown?.stack?.split('\n').slice(0, 4).join(' | ')}`];
    const problems = heard.map((said) => `${name}, ${label} said: ${said}`);
    for (const stage of ['vertex', 'fragment']) {
        const code = out[stage];
        if (typeof code !== 'string' || code.length < 200) {
            problems.push(`${name}, ${label}: no ${stage} stage`);
            continue;
        }
        const bytes = Buffer.byteLength(code);
        if (bytes >= STAGE_BUDGET) problems.push(`${name}, ${label} ${stage}: ${bytes} B, over ${STAGE_BUDGET} B`);
        equalEdges(code).forEach((call) => problems.push(`${name}, ${label} ${stage}: equal edges in ${call}`));
        if (/\bNaN\b|\bInfinity\b/.test(code)) problems.push(`${name}, ${label} ${stage}: a NaN or Infinity literal`);
        if (/object Object/.test(code)) problems.push(`${name}, ${label} ${stage}: a stringified node`);
        if (label === 'WGSL') {
            unassignedReads(code).forEach((read) => {
                problems.push(`${name}, ${label} ${stage}: read before assigned: ${read}`);
            });
        }
    }
    if (hasMaterialXNoise(`${out.vertex}${out.fragment}`)) problems.push(`${name}, ${label}: MaterialX noise`);
    return problems;
}

describe.each(TIERS)('waves shaders at %s', (quality) => {
    let world;
    const built = [];
    const find = (pattern, label = 'WGSL') => built.find((entry) => entry.label === label && pattern.test(entry.name));

    beforeAll(() => {
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 900);
        world = new WavesWorld({
            scene, quality, capture: true, seaLife: PACK,
        }).build();
        world.setViewport(1920, 1080, 16 / 9);
        world.bindCamera(camera);
        const seen = new Set();
        const targets = [];
        scene.traverse((object) => {
            if (!object.material || seen.has(object.material)) return;
            seen.add(object.material);
            targets.push([object.material.name || object.name || object.type, object, object.material]);
        });
        for (const [name, object, material] of targets) {
            BACKENDS.forEach(([label, Builder]) => {
                const [out, heard] = listening(() => build(Builder, object, material, scene, camera));
                built.push({
                    name, label, out, heard,
                });
            });
        }
    });

    afterAll(() => world?.dispose());

    it('builds every material in the wave on both backends without a word', () => {
        expect(built.length).toBeGreaterThan(6);
        expect(built.flatMap(problemsOf)).toEqual([]);
    });

    it('binds a 3D cloud volume only on High in the two tested tiers', () => {
        const sky = /^waves-sky$/;
        const volume = quality === 'High';
        expect(find(sky).out.fragment.includes('texture_3d<')).toBe(volume);
        expect(find(sky, 'GLSL').out.fragment.includes('uniform sampler3D ')).toBe(volume);
    });

    it('builds the sea life\'s two materials: in the air (its own alpha for the lens), and behind the water', () => {
        for (const name of [/^waves-life$/, /^waves-life-under$/]) {
            for (const label of ['WGSL', 'GLSL']) expect(find(name, label), `${name} ${label}`).toBeTruthy();
        }
        const { air, under } = world.pod.fauna.materials;
        // The whole fragment: an opaque material's own alpha reaches the target only this way.
        expect(air.fragmentNode).toBeTruthy();
        expect(air.transparent).toBe(false);
        expect(find(/^waves-life$/).out.fragment).toContain(String(LIFE_MASK));
        // Drawn only where something nearer has been drawn already: behind the water.
        expect(under.depthFunc).toBe(THREE.GreaterDepth);
        expect(under.depthWrite).toBe(false);
        expect(under.transparent).toBe(true);
    });

    it('paints the animals behind the water from the sea\'s own textures: a turtle\'s plates, the net of light', () => {
        // The foam-cell field and the noise reach the sea life (waves-world.js hands them on):
        // without them a turtle is one flat olive and no light moves over a back.
        expect(world.pod.maps.lace).toBe(world.lace);
        expect(world.pod.maps.noise).toBe(world.noise);
        expect(find(/^waves-life-under$/).out.fragment).toMatch(/textureSample/);
        expect(find(/^waves-life-under$/, 'GLSL').out.fragment).toMatch(/\btexture\(/);
        // The half in the air is painted by the same plates (one albedo for both).
        expect(find(/^waves-life$/).out.fragment).toMatch(/textureSample/);
    });

    it('builds the white water where the lip lands: drawn over what is behind it, on both backends', () => {
        for (const label of ['WGSL', 'GLSL']) expect(find(/^waves-whitewater$/, label), label).toBeTruthy();
        const { material } = world.parts.whitewater;
        expect(material.blending).toBe(THREE.NormalBlending);
        expect(material.premultipliedAlpha).toBe(true);
        expect(material.depthWrite).toBe(false);
        // Torn by the water's noise: a heap, not a disc.
        expect(find(/^waves-whitewater$/).out.fragment).toMatch(/textureSample/);
    });

    it('cuts the lip\'s torn edge by coverage, from an alpha the water writes (no screen-space dither)', () => {
        const water = world.parts.water.material;
        expect(water.alphaToCoverage).toBe(true);
        expect(water.alphaTest).toBe(0.5);
        const wgsl = find(/^waves-water$/);
        expect(wgsl).toBeTruthy();
        expect(wgsl.out.fragment).not.toMatch(/43758\.5453/);
    });
});
