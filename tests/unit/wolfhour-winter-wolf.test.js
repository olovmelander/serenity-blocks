import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { WOLF_BIND, WOLF_BONES } from '../../src/themes/wolfhour/wolfhour-bones.js';
import { createWolfhourHut } from '../../src/themes/wolfhour/wolfhour-hut.js';
import { createWolfhourLandscape } from '../../src/themes/wolfhour/wolfhour-landscape.js';
import { standWolfhourProps } from '../../src/themes/wolfhour/wolfhour-props.js';
import { winterWolfGeometry } from '../../src/themes/wolfhour/wolfhour-pelt.js';
import { createWolfhourNightLight } from '../../src/themes/wolfhour/wolfhour-sky.js';
import { createWolfhourStarlight } from '../../src/themes/wolfhour/wolfhour-starlight.js';
import { glide } from '../../src/themes/wolfhour/wolfhour-wolf-behaviour.js';
import { GAITS } from '../../src/themes/wolfhour/wolfhour-wolf-rig.js';
import {
    TRAVEL_GAITS, follow, itineraryLength, visitPlan,
} from '../../src/themes/wolfhour/wolfhour-wolf-travel.js';
import { createWolfhourPack, pawTargets } from '../../src/themes/wolfhour/wolfhour-wolves.js';
import { build, unassignedReads } from './helpers/tsl-node-build.js';

const file = readFileSync(new URL('../../src/themes/wolfhour/assets/winter-wolf.bin', import.meta.url));
const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
const moon = new THREE.Object3D();
moon.position.set(-315, 340, -2000);

describe('The Blender winter coat', () => {
    it('binds both detail levels with valid indices and normalized weights', () => {
        const full = winterWolfGeometry(bytes);
        const lean = winterWolfGeometry(bytes, true);
        expect(lean.index.count).toBeLessThan(full.index.count);
        expect(WOLF_BIND.every((m) => Math.abs(m.determinant()) > 1e-6)).toBe(true);
        for (const mesh of [full, lean]) {
            const { position, skinWeight, skinIndex } = mesh.attributes;
            expect(mesh.index.array.every((v) => v < position.count)).toBe(true);
            expect(skinIndex.array.every((v) => v < WOLF_BONES.length)).toBe(true);
            let error = 0;
            for (let i = 0; i < position.count; i++) {
                error = Math.max(error, Math.abs(1 - skinWeight.getX(i) - skinWeight.getY(i)));
            }
            expect(error).toBeLessThan(1e-6);
            mesh.dispose();
        }
    });

    it('rejects a truncated or mislabelled download before creating GPU buffers', () => {
        expect(() => winterWolfGeometry(bytes.slice(0, 7))).toThrow(/Truncated/);
        const bad = bytes.slice(0);
        new DataView(bad).setUint32(16, 0xffffffff, true);
        expect(() => winterWolfGeometry(bad)).toThrow(/Invalid/);
    });

    it('shares geometry and materials, with independent bones and a working fallback', () => {
        const pack = createWolfhourPack();
        pack.equip(null);
        pack.update(2);
        const [lead, sitter] = pack.wolves;
        const old = lead.mesh;
        expect(old.visible).toBe(true);
        pack.equip(bytes);
        const { mesh } = lead;
        expect(mesh.isSkinnedMesh).toBe(true);
        expect(old.parent).toBe(null);
        expect(mesh.geometry).toBe(sitter.mesh.geometry);
        expect(mesh.material).toBe(sitter.mesh.material);
        expect(mesh.skeleton).not.toBe(sitter.mesh.skeleton);
        const before = mesh.skeleton.bones[2].matrixWorld.clone();
        pack.howl(2);
        pack.update(4);
        expect(mesh.skeleton.bones[2].matrixWorld.equals(before)).toBe(false);
        for (const wolf of pack.everyWolf) {
            wolf.mesh.skeleton.update();
            expect(wolf.mesh.skeleton.boneMatrices.every(Number.isFinite)).toBe(true);
        }
        let disposed = 0;
        mesh.geometry.addEventListener('dispose', () => { disposed++; });
        pack.dispose();
        expect(disposed).toBe(1);
    });

    it('builds the skin, ground marks and star trails with both node builders', () => {
        const pack = createWolfhourPack();
        const stars = createWolfhourStarlight('High', createWolfhourNightLight());
        pack.equip(bytes);
        pack.update(2);
        const stamps = pack.group.children.find((m) => m.geometry?.attributes.mark);
        for (const mesh of [pack.wolves[0].mesh, stamps, stars.mesh]) {
            for (const Builder of [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder]) {
                const built = build(Builder, mesh);
                expect(built.thrown).toBeUndefined();
                expect(built.heard).toEqual([]);
                if (Builder === THREE.WGSLNodeBuilder) {
                    expect(unassignedReads(built.vertex)).toEqual([]);
                    expect(unassignedReads(built.fragment)).toEqual([]);
                }
            }
        }
        pack.dispose();
        stars.dispose();
    });
});

describe('Ridge movement', () => {
    for (const [kind, { stride, ramp, speed }] of Object.entries(TRAVEL_GAITS)) {
        it(`plants all four feet through acceleration and braking at a ${kind}`, () => {
            const path = { distance: 217, speed, ramp };
            const total = path.distance / speed + ramp;
            const { offsets, stance } = GAITS[kind];
            const scale = 0.79;
            let drift = 0;
            let contacts = 0;
            const last = [];
            for (let i = 0; i <= Math.ceil(total * 60); i++) {
                const t = Math.min(total, i / 60);
                const walked = t * speed;
                const body = glide(t, path.distance, speed, ramp);
                const target = pawTargets(path, walked, stride, scale, kind);
                for (let j = 0; j < 4; j++) {
                    const down = (walked / (stride * scale) + offsets[j]) % 1 < stance;
                    const x = body + target[j] * scale;
                    if (down && last[j] !== null && i > 0) {
                        drift = Math.max(drift, Math.abs(x - last[j]));
                        contacts++;
                    }
                    last[j] = down ? x : null;
                }
            }
            expect(contacts).toBeGreaterThan(120);
            expect(drift).toBeLessThan(1e-5);
        });
    }

    it('keeps the head, spine and tail continuous through the stalking and running transitions', () => {
        const { wolves } = visitPlan(3, { left: -723, right: 191 }, 'prowl');
        for (const { legs, x0, facing } of wolves) {
            for (let i = 1; i < legs.length; i++) {
                const end = itineraryLength(legs.slice(0, i), x0);
                const before = follow(legs, end - 1e-5, x0, facing).act;
                const after = follow(legs, end + 1e-5, x0, facing).act;
                for (const key of ['head', 'crouch', 'tail', 'tailUp', 'ears', 'pawUp']) {
                    expect(before[key] ?? 0, key).toBeCloseTo(after[key] ?? 0, 5);
                }
            }
        }
    });

    it('changes the itinerary between seeds, preserves replays and lets each ridge answer', () => {
        const visit = (seed) => {
            const pack = createWolfhourPack({ seed });
            pack.scout.settle(() => 0, { left: -723, right: 191 });
            const record = [];
            const calls = new Set();
            for (let t = 0; t < 72; t += 0.5) {
                pack.update(t);
                for (const entry of [pack.wolves[0], pack.answerer.wolf]) {
                    if (entry.howling > 0.6) calls.add(entry.spec.role);
                }
                record.push(pack.scout.wolves.filter((w) => w.visible).map((w) => w.mesh.position.x));
            }
            expect(calls.size).toBe(2);
            pack.dispose();
            return record;
        };
        expect(visit(7)).toEqual(visit(7));
        expect(visit(37)).not.toEqual(visit(7));
    });

    it('leaves prints at fixed ridge coordinates until they fade, even after the wolf leaves', () => {
        const pack = createWolfhourPack();
        pack.scout.settle((x) => x * 0.1, { left: -723, right: 191 });
        const mesh = pack.scout.group.children.find((m) => m.geometry?.attributes.mark);
        const prints = () => Array.from({ length: mesh.count }, (_, i) => i)
            .filter((i) => mesh.geometry.attributes.mark.getY(i) !== 0)
            .map((i) => mesh.instanceMatrix.array[i * 16 + 12]);
        let time = 18;
        while (time < 44 && prints().length < 4) {
            time += 1 / 30;
            pack.update(time);
        }
        const marks = prints();
        expect(marks.length).toBeGreaterThanOrEqual(4);
        pack.update(time + 0.5);
        expect(prints().slice(0, marks.length)).toEqual(marks);
        pack.update(time + 14, 0);
        expect(prints()).toEqual([]);
        pack.dispose();
    });
});

describe('The far cottage', () => {
    it('keeps a visible band of mist between the two slopes as the view changes', () => {
        const pack = createWolfhourPack();
        const hut = createWolfhourHut();
        const land = createWolfhourLandscape({ quality: 'Low', seed: 73013 });
        const props = standWolfhourProps(land, { pack, hut });
        const house = hut.group.getObjectByName('Wolfhour cottage');
        const clearing = hut.group.getObjectByName('Wolfhour pine clearing');
        const front = new THREE.Vector3();
        const back = new THREE.Vector3();
        for (const aspect of [16 / 9, 390 / 844, 21 / 9, 16 / 9]) {
            land.resize(aspect);
            props.settle();
            land.applyParallax({ position: { x: 28, y: -9 } });
            hut.update(9);
            pack.update(9);
            pack.answerer.wolf.mesh.getWorldPosition(front);
            house.getWorldPosition(back);
            expect(back.z).toBeLessThan(-1060);
            expect(front.z).toBeGreaterThan(-1060);
            expect(back.y - front.y).toBeGreaterThan(45);
            expect(back.x).toBeGreaterThan(front.x);
            expect(back.x).toBeLessThan(0);
            expect(clearing.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(back.x, 6);
        }
        for (const mesh of [house, clearing]) {
            for (const Builder of [THREE.WGSLNodeBuilder, THREE.GLSLNodeBuilder]) {
                const built = build(Builder, mesh);
                expect(built.thrown).toBeUndefined();
                expect(built.heard).toEqual([]);
                if (Builder === THREE.WGSLNodeBuilder) expect(unassignedReads(built.fragment)).toEqual([]);
            }
        }
        pack.dispose();
        hut.dispose();
        land.dispose();
    });
});

describe('Winter starlight', () => {
    const moments = ['lock', 'drop', 'clear', 'double', 'triple', 'howl', 'combo', 'b2b',
        'level', 'perfect', 'twist', 'crash', 'over'];
    it('gives every event its own geometry outside the centre, then goes dark', () => {
        const stars = createWolfhourStarlight('High', createWolfhourNightLight());
        const shapes = new Set();
        for (const [i, name] of moments.entries()) {
            const t = i * 10;
            stars.hit(name, t, 370, -80);
            stars.update(t + 0.47, 889, moon);
            const { mesh } = stars;
            expect(mesh.count, name).toBeGreaterThan(0);
            const matrix = mesh.instanceMatrix.array.slice(0, mesh.count * 16);
            expect(matrix.every(Number.isFinite)).toBe(true);
            expect(matrix.every((v, k) => k % 16 !== 12 || Math.abs(v) > 147), name).toBe(true);
            shapes.add(matrix.join(','));
            stars.update(t + 8, 889, moon);
            expect(mesh.count).toBe(0);
        }
        expect(shapes.size).toBe(moments.length);
        stars.dispose();
    });

    it('limits overlapping bursts and holds the paths still under Reduce motion', () => {
        const stars = createWolfhourStarlight('Minimal', createWolfhourNightLight());
        for (const name of moments) stars.hit(name, 0, -315);
        stars.update(0.65, 889, moon, 0);
        const { mesh } = stars;
        expect(mesh.count).toBeLessThanOrEqual(240);
        expect(mesh.count).toBeGreaterThan(0);
        const first = mesh.instanceMatrix.array.slice(0, mesh.count * 16);
        stars.update(0.72, 889, moon, 0);
        expect(mesh.instanceMatrix.array.slice(0, first.length)).toEqual(first);
        stars.dispose();
    });
});
