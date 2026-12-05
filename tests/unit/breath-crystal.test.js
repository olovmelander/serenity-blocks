import {
    describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import {
    float, positionGeometry, vec2, vec4,
} from 'three/tsl';
import { build, unassignedReads } from './helpers/tsl-node-build.js';
import { createAirs } from '../../src/ui/effects/breathing/stage/breath-airs.js';
import { createBreathUniforms } from '../../src/ui/effects/breathing/stage/breath-tsl.js';
import { BREATH_QUALITY } from '../../src/ui/effects/breathing/stage/breath-world-host.js';
import { AIRS, MOODS, createCrystalWorld } from '../../src/ui/effects/breathing/worlds/crystal.js';
import {
    FLOOR_DRUSES, createFloorDruses, createNearCrystals, createOutcropGeometry, floorAt, floorLines,
} from '../../src/ui/effects/breathing/worlds/crystal-cave.js';
import {
    packFan, packLook, prismFan, prismHalo,
} from '../../src/ui/effects/breathing/worlds/crystal-light.js';

const BUILDERS = [['WGSL', THREE.WGSLNodeBuilder], ['GLSL', THREE.GLSLNodeBuilder]];
const LENS = 6;

/** A frame as the host hands it to a world's update. */
function frameAt(u, overrides = {}) {
    return {
        time: 12,
        delta: 1 / 60,
        breath: 0.5,
        breathSoft: 0.5,
        phase: 0,
        progress: 0.5,
        life: 1,
        ext: u.ext.value,
        zoom: 1,
        pan: u.pan.value,
        hold: 0,
        air: 0,
        seed: 0.5,
        tune: vi.fn(),
        ...overrides,
    };
}

function backdropMesh(world) {
    const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    material.colorNode = world.backdrop;
    material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
    return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
}

describe('Crystal Prism: moods and airs', () => {
    it('keeps its four mood ids, the blue grotto first', () => {
        expect(MOODS.map((mood) => mood.id)).toEqual(['blue-grotto', 'amethyst-cave', 'citrine-hour', 'frost-cavern']);
    });

    it('lists at least four airs with the same fields, the first one the mood as it is', () => {
        expect(AIRS.length).toBeGreaterThanOrEqual(4);
        expect(() => createAirs(AIRS.map((air) => ({ ...air })))).not.toThrow();
        expect(AIRS[0]).toMatchObject({
            turn: 0, spread: 1, mist: 1, wet: 0, after: 1, glints: 1,
        });
        expect(AIRS[0].white).toEqual([1, 1, 1]);
        expect(AIRS[0].air).toEqual([1, 1, 1]);
        AIRS.forEach((air) => {
            // The light's source moves a little, never round to the other side of the grotto.
            expect(Math.abs(air.turn)).toBeLessThan(0.2);
            // The crystals always keep some light of their own for the rest.
            expect(air.after).toBeGreaterThan(0.5);
            expect(air.bloom).toBeGreaterThan(0.2);
            expect(air.bloom).toBeLessThan(0.45);
        });
    });
});

describe('Crystal Prism: the floor and what stands on it', () => {
    it('gives the painted floor as a plane of the camera\'s world', () => {
        const ext = new THREE.Vector2(16 / 9, 1);
        const focus = 0.14;
        const { horizon, ground } = floorLines(ext);
        const point = new THREE.Vector3();
        [0.8, 1, 1.7, 3.2].forEach((depth) => {
            floorAt(point, 0.5, depth, ext, focus);
            // Seen from the lens (at y = -focus, LENS from the hero plane) the point lies where the
            // shader paints the floor at this depth: horizon - ground / depth.
            const scale = LENS / (LENS - point.z);
            expect(scale).toBeCloseTo(1 / depth, 9);
            expect(-focus + (point.y + focus) * scale).toBeCloseTo(horizon - ground / depth, 9);
            expect(point.x * scale).toBeCloseTo(0.5 * ext.x, 9);
        });
    });

    it('builds an outcrop whose rim lies on the floor and whose faces look up', () => {
        const geometry = createOutcropGeometry({
            width: 0.8, deep: 0.5, height: 0.17, seed: 23,
        });
        const position = geometry.getAttribute('position');
        const normal = geometry.getAttribute('normal');
        let lowest = Infinity;
        let highest = -Infinity;
        let up = 0;
        for (let i = 0; i < position.count; i++) {
            lowest = Math.min(lowest, position.getY(i));
            highest = Math.max(highest, position.getY(i));
            up += normal.getY(i);
        }
        expect(lowest).toBeCloseTo(0, 6);
        expect(highest).toBeGreaterThan(0.08);
        expect(highest).toBeLessThan(0.5);
        // Wound counter-clockwise seen from above: the normals point out of the rock, not into it.
        expect(up / position.count).toBeGreaterThan(0.5);
    });

    it('stands every druse on the floor for any shape of screen, without allocating', () => {
        const quartz = new THREE.BufferGeometry();
        const material = new THREE.MeshBasicNodeMaterial();
        const druses = createFloorDruses({
            quartz, quartzMaterial: material, rockMaterial: material, detail: 1,
        });
        expect(druses.group.children).toHaveLength(FLOOR_DRUSES.length);
        const check = new THREE.Vector3();
        [new THREE.Vector2(16 / 9, 1), new THREE.Vector2(1, 844 / 390)].forEach((ext) => {
            druses.place(ext, 0.14);
            druses.group.children.forEach((druse, index) => {
                const spec = FLOOR_DRUSES[index];
                floorAt(check, spec.x, spec.d, ext, 0.14);
                expect(druse.position.distanceTo(check)).toBeLessThan(1e-9);
                // The outcrop and the points that grow from it.
                expect(druse.children.length).toBeGreaterThan(4);
            });
        });
        // A lighter tier keeps fewer points, never fewer than four a druse.
        const light = createFloorDruses({
            quartz, quartzMaterial: material, rockMaterial: material, detail: 0.4,
        });
        light.group.children.forEach((druse, index) => {
            expect(druse.children.length).toBeGreaterThanOrEqual(5);
            expect(druse.children.length).toBeLessThanOrEqual(druses.group.children[index].children.length);
        });
    });

    it('raises the near crystals into the bottom corners of the frame', () => {
        const material = new THREE.MeshBasicNodeMaterial();
        const near = createNearCrystals({ quartz: new THREE.BufferGeometry(), material });
        const ext = new THREE.Vector2(16 / 9, 1);
        near.place(ext, 0.14);
        near.group.children.forEach((mesh) => {
            const scale = LENS / (LENS - mesh.position.z);
            // Nearer than the hero plane, out toward a side, its middle near the bottom edge.
            expect(mesh.position.z).toBeGreaterThan(1.5);
            expect(Math.abs(mesh.position.x * scale)).toBeGreaterThan(ext.x * 0.7);
            expect(-0.14 + (mesh.position.y + 0.14) * scale).toBeLessThan(-0.9);
        });
    });
});

describe('Crystal Prism: the light', () => {
    it.each(BUILDERS)('builds the fan and its closed-form halo to %s', (_, Builder) => {
        const fan = packFan(vec2(0.9, -0.44), float(0.4), float(4));
        const look = packLook(float(0.05), float(0.012), float(1));
        const material = new THREE.MeshBasicNodeMaterial();
        const q = positionGeometry.xy;
        material.colorNode = prismFan(q, fan, look).add(prismHalo(q, fan, look, float(6)));
        const out = build(Builder, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material));
        expect(out.thrown).toBeUndefined();
        expect(out.heard).toEqual([]);
        expect(out.fragment).toContain('prism_fan');
        expect(out.fragment).toContain('prism_halo');
        // The fan's nine bands are written out with their colours as constants: no loop over them.
        expect(out.fragment).not.toMatch(/\bfor\s*\(/);
    });
});

describe('Crystal Prism: the world', () => {
    it('turns its airs, the beam and the lens from update', () => {
        const u = createBreathUniforms();
        const world = createCrystalWorld({ u, quality: BREATH_QUALITY.High, mood: MOODS[0] });
        const frame = frameAt(u);
        world.update(frame);
        expect(frame.tune).toHaveBeenCalledTimes(1);
        const look = frame.tune.mock.calls[0][0];
        expect(look.bloom).toBeCloseTo(AIRS[0].bloom, 6);
        // The same object every frame: nothing is allocated for the lens.
        const later = frameAt(u, { air: 64 });
        world.update(later);
        expect(later.tune.mock.calls[0][0]).toBe(look);
        expect(look.bloom).toBeCloseTo(AIRS[1].bloom, 6);
        // Hero, floating crystals, druses on their outcrops, near crystals: all in one group.
        expect(world.objects).toHaveLength(1);
        let meshes = 0;
        world.objects[0].traverse((node) => { if (node.isMesh) meshes += 1; });
        expect(meshes).toBeGreaterThan(20);
        expect(meshes).toBeLessThan(60);
    });

    it.each(MOODS.map((mood) => [mood.id, mood]))('builds %s to WGSL and GLSL without a word', (_, mood) => {
        BUILDERS.forEach(([, Builder]) => {
            const u = createBreathUniforms();
            const world = createCrystalWorld({ u, quality: BREATH_QUALITY.High, mood });
            const out = build(Builder, backdropMesh(world));
            expect(out.thrown).toBeUndefined();
            expect(out.heard).toEqual([]);
            if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(out.fragment)).toEqual([]);
            // Every kind of mesh the world draws: the hero, a small stone, an outcrop.
            const kinds = new Map();
            world.objects[0].traverse((node) => {
                if (node.isMesh && !kinds.has(node.material)) kinds.set(node.material, node);
            });
            expect(kinds.size).toBe(3);
            kinds.forEach((mesh) => {
                const built = build(Builder, mesh);
                expect(built.thrown).toBeUndefined();
                expect(built.heard).toEqual([]);
                if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(built.fragment)).toEqual([]);
            });
        });
    });
});
