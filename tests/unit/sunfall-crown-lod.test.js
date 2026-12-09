import {
    afterAll, beforeAll, describe, expect, it, vi,
} from 'vitest';
import {
    CROWN_LOD, crownLevel, simplifyCrown, simplifyCrownSteps,
} from '../../src/themes/sunfall/sunfall-crown-lod.js';
import { SunfallWorld } from '../../src/themes/sunfall/sunfall-world.js';
import { loadSunfallAssetsFromDisk } from './helpers/sunfall-assets-disk.js';

vi.setConfig({ testTimeout: 60_000 });

/** A lumpy closed blob: a latitude and longitude sphere, welded at its poles, its radius varied. */
function blob(rings = 12, spokes = 20) {
    const positions = [0, 1, 0];
    for (let r = 1; r < rings; r += 1) {
        const polar = (r / rings) * Math.PI;
        for (let s = 0; s < spokes; s += 1) {
            const turn = (s / spokes) * Math.PI * 2;
            const radius = 1 + 0.12 * Math.sin(turn * 3 + r) * Math.sin(polar * 2);
            positions.push(
                radius * Math.sin(polar) * Math.cos(turn),
                radius * Math.cos(polar),
                radius * Math.sin(polar) * Math.sin(turn),
            );
        }
    }
    positions.push(0, -1, 0);
    const south = positions.length / 3 - 1;
    const at = (r, s) => 1 + (r - 1) * spokes + (s % spokes);
    const index = [];
    for (let s = 0; s < spokes; s += 1) index.push(0, at(1, s + 1), at(1, s));
    for (let r = 1; r < rings - 1; r += 1) {
        for (let s = 0; s < spokes; s += 1) {
            index.push(at(r, s), at(r, s + 1), at(r + 1, s));
            index.push(at(r, s + 1), at(r + 1, s + 1), at(r + 1, s));
        }
    }
    for (let s = 0; s < spokes; s += 1) index.push(south, at(rings - 1, s), at(rings - 1, s + 1));
    return { positions: Float32Array.from(positions), index: Uint16Array.from(index) };
}

/** Faces at each undirected edge of an index list. */
function edgeUse(index, vertexCount) {
    const use = new Map();
    for (let f = 0; f < index.length; f += 3) {
        for (let k = 0; k < 3; k += 1) {
            const a = index[f + k];
            const b = index[f + ((k + 1) % 3)];
            const key = a < b ? a * vertexCount + b : b * vertexCount + a;
            use.set(key, (use.get(key) || 0) + 1);
        }
    }
    return use;
}

/** Twice the signed volume a closed index list encloses (outward faces count positive). */
function volume(positions, index) {
    let sum = 0;
    for (let f = 0; f < index.length; f += 3) {
        const [a, b, c] = [index[f] * 3, index[f + 1] * 3, index[f + 2] * 3];
        sum += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
            - positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
            + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
    }
    return sum / 6;
}

describe('Sunfall crowns: fewer triangles from the same vertices', () => {
    const { positions, index } = blob();
    const full = index.length / 3;
    const targets = [220, 110, 54];
    const levels = simplifyCrown(positions, index, targets);

    it('reaches each target exactly, over the vertices the mesh already has', () => {
        expect(full).toBe(440);
        expect(levels.map((list) => list.length / 3)).toEqual(targets);
        const vertexCount = positions.length / 3;
        levels.forEach((list) => {
            expect(list).toBeInstanceOf(Uint16Array);
            expect(Math.max(...list)).toBeLessThan(vertexCount);
        });
        // Each level is drawn from vertices the level before it also used.
        const used = levels.map((list) => new Set(list));
        expect([...used[1]].every((v) => used[0].has(v))).toBe(true);
        expect([...used[2]].every((v) => used[1].has(v))).toBe(true);
    });

    it('keeps the surface closed and facing out', () => {
        const vertexCount = positions.length / 3;
        levels.forEach((list) => {
            // Closed: every edge has its two triangles, and no triangle has a repeated corner.
            expect([...edgeUse(list, vertexCount).values()].every((n) => n === 2)).toBe(true);
            for (let f = 0; f < list.length; f += 3) {
                expect(new Set([list[f], list[f + 1], list[f + 2]]).size).toBe(3);
            }
        });
        // Folding onto a neighbour can only cut corners off a round shape: it shrinks, a little.
        const whole = volume(positions, index);
        const kept = levels.map((list) => volume(positions, list) / whole);
        expect(kept[0]).toBeGreaterThan(0.97);
        expect(kept[1]).toBeGreaterThan(0.9);
        expect(kept[2]).toBeGreaterThan(0.8);
        kept.forEach((share) => expect(share).toBeLessThan(1.02));
    });

    it('folds the same way every time, and leaves its input alone', () => {
        const before = Array.from(index);
        const again = simplifyCrown(positions, index, targets);
        expect(again.map((list) => Array.from(list))).toEqual(levels.map((list) => Array.from(list)));
        expect(Array.from(index)).toEqual(before);
    });

    it('yields to a build that breathes, and still returns the same lists', () => {
        // A clock that is always due: the fold breathes every few folds.
        const steps = simplifyCrownSteps(positions, index, targets, { due: () => true, restart: () => {} });
        let breaths = 0;
        let next = steps.next();
        while (!next.done) {
            expect(next.value).toBe('crown levels');
            breaths += 1;
            next = steps.next();
        }
        expect(breaths).toBeGreaterThan(10);
        expect(next.value.map((list) => Array.from(list))).toEqual(levels.map((list) => Array.from(list)));
    });

    it('stops where the surface would fold over, with what it could reach', () => {
        // A tetrahedron cannot lose a triangle and stay closed.
        const tetra = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
        const faces = Uint16Array.from([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
        const [list] = simplifyCrown(tetra, faces, [2]);
        expect(Array.from(list)).toEqual(Array.from(faces));
    });
});

describe('Sunfall crowns: the level a crown is seen at', () => {
    it('keeps every triangle of a crown seen large, and steps down as it is seen smaller', () => {
        const [first, second, third] = CROWN_LOD.below;
        expect(crownLevel(10, 10 / (first * 1.01))).toBe(0);
        expect(crownLevel(10, 10 / (first * 0.99))).toBe(1);
        expect(crownLevel(10, 10 / (second * 0.99))).toBe(2);
        expect(crownLevel(10, 10 / (third * 0.99))).toBe(3);
        expect(crownLevel(10, 1e9)).toBe(3);
        // The same angle is the same level: a crown twice as wide, twice as far.
        expect(crownLevel(20, 2000)).toBe(crownLevel(10, 1000));
    });

    it('keeps more triangles on a tier that draws a finer frame', () => {
        const distance = 10 / (CROWN_LOD.below[0] * 0.9);
        expect(crownLevel(10, distance, 1)).toBe(1);
        expect(crownLevel(10, distance, 1.35 / 1.15)).toBe(0);
        expect(crownLevel(10, distance, 0.7 / 1.15)).toBe(2);
    });
});

describe('Sunfall crowns in the authored canopy', () => {
    let assets;
    let world;
    const drawsOf = (w) => {
        const draws = [];
        w.partGroups.get('jungle').traverse((o) => {
            if (o.isInstancedMesh && o.geometry.attributes.aCrown) draws.push(o);
        });
        return draws;
    };

    beforeAll(async () => {
        assets = await loadSunfallAssetsFromDisk();
        world = new SunfallWorld({ quality: 'High', assets });
    });
    afterAll(() => world?.dispose());

    it('takes each authored crown down to its levels', () => {
        expect(assets.crowns).toHaveLength(6);
        assets.crowns.forEach((crown) => {
            const { count } = crown.attributes.position;
            const lists = simplifyCrown(crown.attributes.position.array, crown.index.array);
            expect(crown.index.count / 3).toBe(720);
            expect(lists.map((list) => list.length / 3)).toEqual([...CROWN_LOD.triangles]);
            lists.forEach((list) => expect(Math.max(...list)).toBeLessThan(count));
        });
    });

    it('draws every crown once, most of them from fewer triangles', () => {
        const draws = drawsOf(world);
        const byTriangles = new Map();
        draws.forEach((mesh) => {
            const triangles = mesh.geometry.index.count / 3;
            byTriangles.set(triangles, (byTriangles.get(triangles) || 0) + mesh.count);
        });
        expect([...byTriangles.keys()].sort((a, b) => b - a)).toEqual([720, ...CROWN_LOD.triangles]);
        const crowns = draws.reduce((n, mesh) => n + mesh.count, 0);
        expect(crowns).toBeGreaterThan(world.assets.plan.count + 40);
        expect(crowns).toBeLessThan(world.assets.plan.count + 80);
        // The crowns nearest the eye keep the authored mesh; the canopy as a whole is drawn from
        // about a third of the triangles.
        expect(byTriangles.get(720)).toBeGreaterThan(300);
        const drawn = draws.reduce((n, mesh) => n + mesh.count * (mesh.geometry.index.count / 3), 0);
        expect(drawn / (crowns * 720)).toBeLessThan(0.4);
        expect(drawn / (crowns * 720)).toBeGreaterThan(0.25);
    });

    it('draws a level from the authored vertices, each draw with its own instances', () => {
        const draws = drawsOf(world);
        const authored = new Set(world.assets.crowns.map((crown) => crown.attributes.position.array));
        draws.forEach((mesh) => {
            const { geometry } = mesh;
            expect(authored.has(geometry.attributes.position.array)).toBe(true);
            expect(geometry.attributes.aCrown.count).toBe(mesh.count);
            expect(geometry.attributes.aGrow.count).toBe(mesh.count);
        });
        expect(new Set(draws.map((mesh) => mesh.geometry)).size).toBe(draws.length);
        expect(new Set(draws.map((mesh) => mesh.geometry.attributes.aGrow)).size).toBe(draws.length);
        expect(world.growAttrs).toHaveLength(draws.length);
        // New Growth finds a crown by its draw and its place in it.
        for (const entries of world.crownIndex.values()) {
            for (const [meshIndex, k] of entries) expect(k).toBeLessThan(world.growAttrs[meshIndex].count);
        }
    });

    it('draws each crown at the level its size from the eye asks for', () => {
        const triangles = [720, ...CROWN_LOD.triangles];
        let checked = 0;
        drawsOf(world).forEach((mesh) => {
            const at = mesh.instanceMatrix.array;
            const crown = mesh.geometry.attributes.aCrown.array;
            for (let k = 0; k < mesh.count; k += 1) {
                // The eye rests at the origin; `aCrown.y` is the crown's radius.
                const seen = crown[k * 4 + 1] / Math.hypot(at[k * 16 + 12], at[k * 16 + 13], at[k * 16 + 14]);
                // (a crown a hair from a threshold may fall either side of it in single precision)
                if (CROWN_LOD.below.some((edge) => Math.abs(seen / edge - 1) < 1e-4)) continue;
                expect(mesh.geometry.index.count / 3).toBe(triangles[crownLevel(seen, 1)]);
                checked += 1;
            }
        });
        expect(checked).toBeGreaterThan(5000);
    });

    it('keeps more triangles on Extreme than on High, and fewer on Minimal', () => {
        const share = (quality) => {
            const w = new SunfallWorld({ quality, assets });
            const draws = drawsOf(w);
            const crowns = draws.reduce((n, mesh) => n + mesh.count, 0);
            const drawn = draws.reduce((n, mesh) => n + mesh.count * (mesh.geometry.index.count / 3), 0);
            w.dispose();
            return drawn / (crowns * 720);
        };
        const high = share('High');
        expect(share('Extreme')).toBeGreaterThan(high);
        expect(share('Minimal')).toBeLessThan(high);
    });
});
