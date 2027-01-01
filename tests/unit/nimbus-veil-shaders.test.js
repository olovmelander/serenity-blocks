/**
 * Nimbus Veil shader gate — no GPU needed.
 *
 * Every material in the built world (found by walking the scene, so a part added later is gated
 * too: the sky, the cloud sea, the cumulus cards, the veils, motes and sparkles) and the post
 * stack's output are built through three's own node builders against a stub renderer: the WGSL
 * one of the WebGPU backend and the GLSL one of the WebGL2 fallback, at the tier the game defaults
 * to and at the leanest. A graph one builder cannot turn into a shader throws or warns here
 * instead of leaving a part undrawn on someone's machine.
 *
 * Also gated: each stage's size, MaterialX noise (`mx_*`), a smoothstep whose two edges are the
 * same constant (a hard WGSL error), a NaN/Infinity literal, a WGSL var read where it may not have
 * been assigned, and a laid-out `nv_*` helper that closes over a uniform or a texture (cached
 * module-wide, it would emit invalid WGSL in the second material that uses it).
 *
 * And the pass's own invariants: the cloud sea's field repeats exactly at the scroll's wrap, the
 * deck stays under the lens, and the tower layers and their shared shadow poses agree.
 *
 * What it cannot see: the WGSL and GLSL are not compiled (Tint, ANGLE), and BloomNode's own passes
 * are built lazily by the renderer. The harness is tests/unit/luminous-tides-shaders.test.js's.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
    afterAll, beforeAll, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import { context } from 'three/tsl';
import { NimbusWorld, WORLD_QUALITY } from '../../src/themes/nimbus-veil/nimbus-veil-world.js';
import { NimbusVeilPost, POST_LOOK } from '../../src/themes/nimbus-veil/nimbus-veil-post.js';
import { SEA_FIELD } from '../../src/themes/nimbus-veil/nimbus-veil-cloudsea.js';
import {
    TILE, VOLUME, DEPTH, cloudFields, setCloudData,
} from '../../src/themes/nimbus-veil/nimbus-veil-fields.js';
import { moveTowers } from '../../src/themes/nimbus-veil/nimbus-veil-cumulus.js';
import {
    RIG, SEA_WRAP, TOWERS,
} from '../../src/themes/nimbus-veil/nimbus-veil-tsl.js';
import { hasMaterialXNoise } from './helpers/materialx-noise.js';
import { createTestBuilder } from './helpers/tsl-node-build.js';

vi.setConfig({ testTimeout: 60_000 });

const TIERS = ['High', 'Minimal'];
const BACKENDS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
/** Per stage: far under what an unrolled feature produces (100 KB and up). */
const STAGE_BUDGET = 64 * 1024;
/** The theme's laid-out Fn prefix (`setLayout({ name: 'nv_…' })`). */
const PREFIX = 'nv';

const seeded = (seed = 7) => {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
};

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

/** What the scene pass inside the post reads from the renderer as it is set up. */
const postRenderer = () => ({
    ...stubRenderer(),
    samples: 0,
    getOutputBufferType: () => THREE.HalfFloatType,
    reversedDepthBuffer: false,
    getPixelRatio: () => 1,
    getDrawingBufferSize: (t) => t.set(1280, 720),
    getSize: (t) => t.set(1280, 720),
});

/** What RenderPipeline's constructor needs. */
const fakeRenderer = () => ({
    isWebGPURenderer: true,
    backend: { isWebGPUBackend: true },
    getPixelRatio: () => 1,
    getDrawingBufferSize: (t) => t.set(1280, 720),
    getSize: (t) => t.set(1280, 720),
});

/** Both stages of one material on one object, as one backend would write them. */
function build(Builder, object, material, renderer = stubRenderer(), scene = new THREE.Scene(), camera = null) {
    const builder = createTestBuilder(Builder, object, renderer);
    builder.scene = scene;
    builder.camera = camera || new THREE.PerspectiveCamera();
    builder.context.material = material;
    builder.material = material;
    builder.build();
    return { vertex: builder.vertexShader, fragment: builder.fragmentShader };
}

/** Run fn with console.warn / console.error captured: [result | { thrown }, what was said]. */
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

/** Every `nv_*` function a WGSL stage defines: name → body. */
const HELPER = new RegExp(`^fn (${PREFIX}_\\w+)\\s*\\([^)]*\\)[^{]*\\{([\\s\\S]*?)^\\}`, 'gm');
const helpers = (wgsl) => [...wgsl.matchAll(HELPER)].map((m) => ({ name: m[1], body: m[2] }));

/** What a helper's body names that is neither an argument nor a local: uniforms, arrays, textures. */
const captures = (body) => body.match(/nodeUniform\d+|NodeBuffer_\w+|\bobject\.\w+|\brender\.\w+|texture\w*\(/g);

/** smoothstep() calls whose two edges are the same constant: a hard error in WGSL. */
function equalEdges(shader) {
    const number = '(-?\\d+(?:\\.\\d*)?(?:e[-+]?\\d+)?)';
    return [...shader.matchAll(new RegExp(`smoothstep\\(\\s*${number}\\s*,\\s*${number}\\s*,`, 'g'))]
        .filter((m) => Number(m[1]) === Number(m[2])).map((m) => m[0]);
}

/**
 * Reads of a `nodeVarN` at a point where no assignment to it has certainly run, in every `fn` of
 * a WGSL stage (the helper of tests/unit/painted-ages-shaders.test.js).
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

/** What is wrong with one built stage pair, as one line per problem. */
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
        if (/object Object/.test(code)) problems.push(`${name}, ${label} ${stage}: a node stringified into the code`);
    }
    if (hasMaterialXNoise(`${out.vertex}${out.fragment}`)) problems.push(`${name}, ${label}: MaterialX noise`);
    const entry = label === 'WGSL' ? [/@vertex/, /@fragment/] : [/void main\(\)/, /void main\(\)/];
    if (!entry[0].test(out.vertex)) problems.push(`${name}, ${label}: the vertex stage has no entry point`);
    if (!entry[1].test(out.fragment)) problems.push(`${name}, ${label}: the fragment stage has no entry point`);
    return problems;
}

describe.each(TIERS)('nimbus veil shaders at %s', (quality) => {
    let world;
    let scene;
    /** { name, object, label, out, heard } per material and backend. */
    const built = [];

    beforeAll(() => {
        scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(56, 16 / 9, RIG.near, RIG.far);
        world = new NimbusWorld({ scene, quality, random: seeded() }).build();
        world.setLayout(16 / 9, null, { immediate: true });
        world.updateCamera(camera, { time: 5, delta: 0 });
        world.update({ time: 5, delta: 0 });
        // A frame mid-game: a wave rolling in, the sun pulsing, glints in the air.
        world.onLineClear(3);
        world.onCombo(4);
        world.update({ time: 6, delta: 1 / 30 });

        const targets = [];
        scene.traverse((object) => {
            if (!object.material) return;
            (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => {
                targets.push([object.name || material.name || object.type, object, material]);
            });
        });
        for (const [name, object, material] of targets) {
            BACKENDS.forEach(([label, Builder]) => {
                const [out, heard] = listening(() => build(Builder, object, material));
                built.push({
                    name, object, label, out, heard,
                });
            });
        }
    });

    afterAll(() => world?.dispose());

    it('has a node material to build for the sky, the sea and the towers', () => {
        for (const name of ['sky', 'sea', 'cumulus']) {
            const mesh = world.parts[name];
            expect(mesh, name).toBeTruthy();
            expect(mesh.material.isNodeMaterial, name).toBe(true);
            const labels = built.filter((b) => b.object === mesh).map((b) => b.label);
            expect(labels, name).toEqual(expect.arrayContaining(['WGSL', 'GLSL']));
        }
    });

    it('builds every material for WebGPU and for the WebGL2 fallback without a word, under budget', () => {
        expect(built.flatMap(problemsOf)).toEqual([]);
        // The sea is the scene's anchor and is really there: the volume is sampled inside a bounded loop.
        const sea = built.find((b) => b.object === world.parts.sea && b.label === 'WGSL');
        expect(sea.out.fragment.length).toBeGreaterThan(8_000);
        expect(sea.out.fragment).toContain('texture_3d<f32>');
        expect(sea.out.fragment).toContain('textureSampleLevel');
        expect(sea.out.fragment).toContain(`< ${WORLD_QUALITY[quality].steps}`);
    });

    it('reads no WGSL var where it may not have been assigned', () => {
        const found = [];
        built.filter((b) => b.label === 'WGSL' && !b.out.thrown).forEach(({ name, out }) => {
            for (const stage of ['vertex', 'fragment']) {
                unassignedReads(out[stage] ?? '').forEach((read) => found.push(`${name} ${stage}: ${read}`));
            }
        });
        expect(found).toEqual([]);
    });

    it('emits each shared nv_ helper once per stage, as a function of its arguments alone', () => {
        let seen = 0;
        const problems = [];
        const wgsl = built.filter((b) => b.label === 'WGSL' && !b.out.thrown);
        wgsl.forEach(({ name, out }) => ['vertex', 'fragment'].forEach((stage) => {
            const found = helpers(out[stage]);
            seen += found.length;
            const names = found.map((h) => h.name);
            if (new Set(names).size !== names.length) problems.push(`${name} ${stage}: ${names.join(', ')} repeats`);
            found.forEach((h) => {
                const captured = captures(h.body);
                if (captured) problems.push(`${h.name} in ${name}'s ${stage} reads ${captured.join(', ')}`);
            });
        }));
        expect(problems).toEqual([]);
        expect(seen).toBeGreaterThan(0);
    });

    it('builds the post stack\'s output on both backends without a word', () => {
        const camera = new THREE.PerspectiveCamera();
        const look = POST_LOOK[quality];
        const post = new NimbusVeilPost(fakeRenderer(), scene, camera, { look, samples: 0 });
        expect(Boolean(post.bloomNode)).toBe(look.bloom === true);
        const material = new THREE.NodeMaterial();
        material.fragmentNode = post.postProcessing.outputNode;
        const quad = new THREE.QuadMesh(material);
        const problems = [];
        BACKENDS.forEach(([label, Builder]) => {
            const [out, heard] = listening(() => build(Builder, quad, material, postRenderer(), scene, quad.camera));
            problems.push(...problemsOf({
                name: 'post', label, out, heard,
            }));
        });
        expect(problems).toEqual([]);
        material.dispose();
    });
});

describe('nimbus veil cloud sea and towers', () => {
    it('wraps every scrolling grid by whole periods and keeps the lens above the march', () => {
        for (const period of [SEA_FIELD.period, SEA_FIELD.weather, SEA_FIELD.detail]) {
            expect(Number.isInteger(SEA_WRAP / period)).toBe(true);
        }
        expect(SEA_FIELD.top).toBeLessThan(RIG.height - 4);
        expect(SEA_FIELD.bottom).toBeLessThan(0);
    });

    it('ships six distinct updrafts with clear gutters, translucent edges and opaque interiors', () => {
        const bytes = gunzipSync(readFileSync('src/themes/nimbus-veil/nimbus-veil-clouds.dat'));
        const fields = cloudFields();
        expect(() => setCloudData(fields, bytes.subarray(1))).toThrow(/dimensions/);
        setCloudData(fields, bytes);
        const { atlas, sea, noise } = fields;
        const footprints = new Set();
        for (let tile = 0; tile < 6; tile += 1) {
            let solid = 0;
            let thin = 0;
            let border = 0;
            for (let y = 0; y < TILE; y += 1) {
                const row = y + Math.floor(tile / 3) * TILE;
                for (let x = 0; x < TILE; x += 1) {
                    const p = row * atlas.image.width + x + (tile % 3) * TILE;
                    const cover = atlas.image.data[p * 4 + 3];
                    if (cover >= 230) solid += 1;
                    if (cover > 40 && cover < 170) thin += 1;
                    if (!x || !y || x === TILE - 1 || y === TILE - 1) border += cover;
                }
            }
            expect(border).toBe(0);
            expect(solid).toBeGreaterThan(TILE * TILE * 0.2);
            expect(thin).toBeGreaterThan(3000);
            footprints.add(solid);
        }
        expect(footprints.size).toBe(6);
        expect(sea.image.data.length).toBe(VOLUME * VOLUME * DEPTH * 4);
        expect(noise.image.data.length).toBe(TILE * TILE * 4);
        const density = (z) => {
            let sum = 0;
            for (let i = 0; i < VOLUME * VOLUME; i += 1) sum += sea.image.data[(z * VOLUME * VOLUME + i) * 4];
            return sum / (VOLUME * VOLUME);
        };
        expect(density(0)).toBeGreaterThan(240);
        expect(density(DEPTH - 1)).toBeLessThan(1);
        for (const field of Object.values(fields)) field.dispose();
    });

    it.each(TIERS)('sorts upright cloud faces from far to near and shares poses with the shadows at %s', (quality) => {
        const world = new NimbusWorld({ scene: new THREE.Scene(), quality, random: seeded() }).build();
        const { geometry } = world.parts.cumulus;
        const pos = geometry.getAttribute('position');
        const axis = geometry.getAttribute('aAxis');
        const card = geometry.getAttribute('aCard');
        const { towers, shoulders } = world.q;
        expect(pos.count).toBe(4 * (towers + shoulders));
        let last = Infinity;
        const ids = new Set();
        for (let i = 0; i < pos.count; i += 4) {
            const id = card.getX(i);
            ids.add(id);
            const tower = TOWERS[id % towers];
            const x = pos.getX(i) - RIG.x;
            const z = pos.getZ(i) - RIG.z;
            const distance = Math.hypot(x, z);
            expect(distance).toBeLessThanOrEqual(last);
            last = distance;
            expect(distance).toBeCloseTo(tower.d * (id >= towers ? 0.94 : 1), 3);
            expect(x * axis.getX(i) + z * axis.getY(i)).toBeCloseTo(0, 3);
            expect(axis.getZ(i)).toBe(tower.w);
            expect(axis.getW(i)).toBe(tower.h);
            expect(card.getY(i)).toBeLessThan(6);
        }
        expect(ids.size).toBe(towers + shoulders);
        const pose = (t) => {
            moveTowers(world.u, towers, shoulders, t);
            return world.u.towers.array.slice(0, ids.size).map((v) => v.toArray());
        };
        const before = pose(0);
        const after = pose(50);
        expect(pose(0)).toEqual(before);
        for (const id of ids) {
            expect(after[id][0]).not.toBe(before[id][0]);
            expect(after[id][1]).not.toBe(before[id][1]);
        }
        if (shoulders) {
            const life = Array.from({ length: 60 }, (_, i) => pose(i * 6)[towers][3]);
            expect(Math.min(...life)).toBe(0);
            expect(Math.max(...life)).toBe(1);
        }
        const release = Object.values(world.u.fields).map((t) => vi.spyOn(t, 'dispose'));
        world.dispose();
        release.forEach((spy) => expect(spy).toHaveBeenCalledOnce());
    });
});
