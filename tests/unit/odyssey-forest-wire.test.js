// The forest's placements travel as columns (perf audit 2026-12, step 6). As objects, the 23,798
// placements of High cost the page's thread 59-85 ms each time the browser cloned them: when the
// bake's worker sent them, and when a launch read the kept copy. These tests pin what makes the
// packed form safe to use instead: the forest that comes back is the forest that went in, field
// for field and in the same order; the real scatter's placements are the shape the unpack writes
// in one step; and anything that cannot be carried exactly is not carried at all.

import {
    afterEach, beforeAll, describe, expect, it, vi,
} from 'vitest';
import { bakeWorldSync } from '../../src/rendering/odyssey/world/odyssey-world-bake-loader.js';
import {
    isPackedZonedForest, packZonedForest, packedForestBuffers, unpackZonedForest, unpacksPlacementsByName,
} from '../../src/rendering/odyssey/world/odyssey-forest-wire.js';

const RAIL = Array.from({ length: 48 }, (_, i) => ({ x: -2200 + (i * 90), y: 40 + (i % 7), z: 600 - (i * 30) }));
const SCATTER = {
    spacing: 24, seaLevel: 0, rail: RAIL, visibilityCull: true, forceLod: null, lodDistance: { hero: 200, mid: 520 },
};

/**
 * Where two values first differ, or null when they are the same all the way down: the same keys
 * in the same order, the same numbers by Object.is (so -0 and NaN count), the same typed arrays
 * and the same Map order. `toEqual` forgives a key order and a missing field; this does not.
 */
function firstDifference(a, b, path = '') {
    if (Object.is(a, b)) return null;
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
        return `${path}: ${String(a)} vs ${String(b)}`;
    }
    if (ArrayBuffer.isView(a)) {
        const alike = ArrayBuffer.isView(b) && a.constructor === b.constructor && a.length === b.length;
        if (!alike) return `${path}: views differ`;
        for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return `${path}[${i}]`;
        return null;
    }
    if (a instanceof Map) {
        if (!(b instanceof Map) || a.size !== b.size) return `${path}: maps differ`;
        const ka = [...a.keys()];
        const kb = [...b.keys()];
        for (let i = 0; i < ka.length; i += 1) {
            if (ka[i] !== kb[i]) return `${path}: map order ${ka[i]} vs ${kb[i]}`;
            const inner = firstDifference(a.get(ka[i]), b.get(kb[i]), `${path}<${ka[i]}>`);
            if (inner) return inner;
        }
        return null;
    }
    if (Array.isArray(a) !== Array.isArray(b)) return `${path}: array vs object`;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return `${path}: ${ka.join(',')} vs ${kb.join(',')}`;
    for (let i = 0; i < ka.length; i += 1) {
        if (ka[i] !== kb[i]) return `${path}: key order ${ka[i]} vs ${kb[i]}`;
        const inner = firstDifference(a[ka[i]], b[kb[i]], `${path}.${ka[i]}`);
        if (inner) return inner;
    }
    return null;
}

/** A small forest of any shape: placements, and buckets that hold some of them. */
function forestOf(placements, { split = 2 } = {}) {
    const buckets = new Map();
    placements.forEach((p, i) => {
        const key = `b${i % split}`;
        if (!buckets.has(key)) {
            buckets.set(key, {
                key, lod: 'mid', centre: { x: i, z: -i }, items: [],
            });
        }
        buckets.get(key).items.push(p);
    });
    return {
        placements,
        buckets,
        meadowCleared: [{ x: 1, z: 2 }],
        stats: { trees: placements.length },
        floor: { data: new Uint8Array([1, 2, 3, 4]), res: 2 },
        shade: { data: new Uint8Array([5, 6, 7, 8]), res: 2 },
    };
}

/** The trip a message or a record makes: a structured clone of the packed forest, then the unpack. */
const roundTrip = (forest) => unpackZonedForest(structuredClone(packZonedForest(forest)));

describe('the real forest, packed', () => {
    /** @type {any} */
    let forest;
    /** @type {any} */
    let wire;
    beforeAll(() => {
        forest = bakeWorldSync({ reliefRes: 96, shadowRes: 32, scatter: SCATTER }).scatter;
        wire = packZonedForest(forest);
    });

    it('packs, and the test forest has every kind of tree the fields vary by', () => {
        expect(forest.placements.length).toBeGreaterThan(10000);
        expect(wire).not.toBeNull();
        expect(isPackedZonedForest(wire)).toBe(true);
        expect(wire.count).toBe(forest.placements.length);
        // Fields only some trees have, and all three distances.
        expect(forest.placements.some((p) => p.framing === true)).toBe(true);
        expect(forest.placements.some((p) => p.fleck === true)).toBe(true);
        expect(forest.placements.some((p) => !('framing' in p) && !('fleck' in p))).toBe(true);
        expect(new Set(forest.placements.map((p) => p.lod))).toEqual(new Set(['hero', 'mid', 'far']));
    });

    it('comes back the forest it was: every field of every placement, in its order', () => {
        const back = unpackZonedForest(structuredClone(wire));
        expect(firstDifference(forest, back)).toBeNull();
        expect(Object.keys(back)).toEqual(Object.keys(forest));
    });

    it('comes back with its buckets holding the placements themselves, not copies', () => {
        const back = unpackZonedForest(structuredClone(wire));
        const placed = new Set(back.placements);
        let held = 0;
        for (const bucket of back.buckets.values()) {
            bucket.items.forEach((item) => { expect(placed.has(item)).toBe(true); });
            held += bucket.items.length;
        }
        expect(held).toBe(back.placements.length);
        // ...and each tree owns its colours, as it did.
        const [first, second] = back.placements;
        expect(first.crown).not.toBe(second.crown);
    });

    it('is written by name: the scatter\'s fields are the ones the unpack spells out', () => {
        // Fails when a field every tree has is added, removed, renamed or reordered in the
        // scatter's `plant` and not in PLACEMENT_FIELDS (odyssey-forest-wire.js). The forest
        // would still arrive whole, by the slower loop: 22 ms on the page's thread, not 3.5.
        expect(unpacksPlacementsByName(wire)).toBe(true);
    });

    it('carries the placements in a few megabytes of arrays, all of them handed over', () => {
        const columnsBytes = wire.columns.reduce((n, c) => n + c.data.byteLength + (c.present?.byteLength ?? 0), 0);
        expect(columnsBytes / forest.placements.length).toBeLessThan(260); // 236 bytes a tree
        const buffers = packedForestBuffers(wire);
        expect(new Set(buffers).size).toBe(buffers.length);
        wire.columns.forEach((column) => { expect(buffers).toContain(column.data.buffer); });
        wire.buckets.forEach((bucket) => { expect(buffers).toContain(bucket.items.buffer); });
        expect(buffers).toContain(forest.shade.data.buffer);
        expect(buffers).toContain(forest.floor.data.buffer);
        // Handed over, the forest that arrives is still the forest.
        const sent = packZonedForest(structuredClone(forest));
        const arrived = structuredClone(sent, { transfer: packedForestBuffers(sent) });
        expect(sent.columns[0].data.length).toBe(0); // gone from the sender
        expect(firstDifference(forest, unpackZonedForest(arrived))).toBeNull();
    });
});

describe('the bake\'s worker', () => {
    afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

    it('sends the forest packed, with its buffers handed over', async () => {
        const posted = [];
        const scope = { onmessage: null, postMessage: (msg, transfer) => posted.push({ msg, transfer }) };
        vi.stubGlobal('self', scope);
        vi.resetModules();
        await import('../../src/rendering/odyssey/world/odyssey-world-bake.worker.js');
        const { relief } = bakeWorldSync({ reliefRes: 96, shadowRes: 32 });
        scope.onmessage({
            data: {
                lane: 'scatter',
                scatter: SCATTER,
                relief: {
                    total: relief.total.slice(), res: relief.res, step: relief.step, origin: relief.origin,
                },
            },
        });
        expect(posted.map((p) => p.msg.stage)).toEqual(['scatter', 'done']);
        const { msg, transfer } = posted[0];
        expect(isPackedZonedForest(msg.zoned)).toBe(true);
        expect(unpacksPlacementsByName(msg.zoned)).toBe(true);
        expect(transfer).toEqual(packedForestBuffers(msg.zoned));
        const direct = bakeWorldSync({ reliefRes: 96, shadowRes: 32, scatter: SCATTER }).scatter;
        expect(firstDifference(direct, unpackZonedForest(msg.zoned))).toBeNull();
    });
});

describe('any table of records', () => {
    it('keeps numbers exactly, whatever they are', () => {
        const odd = [0, -0, NaN, Infinity, -Infinity, 5e-324, 2 ** 53 + 2, 0.1 + 0.2, -1.5e300];
        const placements = odd.map((value, i) => ({ x: value, pair: [value, i], n: i }));
        const back = roundTrip(forestOf(placements));
        expect(firstDifference(placements, back.placements)).toBeNull();
        expect(Object.is(back.placements[1].x, -0)).toBe(true);
    });

    it('keeps a field only some records have where it was, missing from the others', () => {
        const placements = [
            { x: 1, name: 'oak', tall: true },
            {
                x: 2, name: 'fir', tall: false, mark: 'a',
            },
            {
                x: 3, name: 'oak', tall: true, last: [1, 2],
            },
            {
                x: 4, name: 'elm', tall: false, mark: 'b', last: [3, 4],
            },
        ];
        const forest = forestOf(placements);
        expect(unpacksPlacementsByName(packZonedForest(forest))).toBe(false); // not the scatter's shape
        const back = roundTrip(forest);
        expect(firstDifference(forest, back)).toBeNull();
        expect(Object.keys(back.placements[0])).toEqual(['x', 'name', 'tall']);
        expect(Object.keys(back.placements[3])).toEqual(['x', 'name', 'tall', 'mark', 'last']);
        expect('mark' in back.placements[0]).toBe(false);
    });

    it('keeps an empty forest and a forest of one', () => {
        expect(firstDifference(forestOf([]), roundTrip(forestOf([])))).toBeNull();
        const one = forestOf([{ x: 1, lod: 'far' }]);
        expect(firstDifference(one, roundTrip(one))).toBeNull();
    });

    it('keeps the buckets as they were: their order, their fields, their trees in order', () => {
        const placements = Array.from({ length: 7 }, (_, i) => ({ x: i, lod: i % 2 ? 'mid' : 'far' }));
        const forest = forestOf(placements, { split: 3 });
        // A bucket lists its trees in its own order, which need not be the placements'.
        forest.buckets.get('b0').items.reverse();
        const back = roundTrip(forest);
        expect([...back.buckets.keys()]).toEqual(['b0', 'b1', 'b2']);
        expect(firstDifference(forest.buckets, back.buckets)).toBeNull();
        expect(back.buckets.get('b0').items.map((p) => p.x)).toEqual([6, 3, 0]);
        expect(back.buckets.get('b0').items[0]).toBe(back.placements[6]);
    });

    it('does not pack what it cannot carry exactly', () => {
        const base = () => [{ x: 1, lod: 'far' }, { x: 2, lod: 'mid' }];
        const cases = {
            'a nested object': [{ x: 1, at: { deep: 1 } }, { x: 2, at: { deep: 2 } }],
            'a null': [{ x: 1, lod: null }, { x: 2, lod: 'mid' }],
            'an undefined field': [{ x: 1, lod: undefined }, { x: 2, lod: 'mid' }],
            'a field that changes kind': [{ x: 1, lod: 'far' }, { x: 2, lod: 7 }],
            'fields in another order': [{ x: 1, lod: 'far' }, { lod: 'mid', x: 2 }],
            // A field first met in a later record has to follow every field met before it.
            'a late field in the middle': [{ x: 1, lod: 'far' }, { x: 2, mark: 'a', lod: 'mid' }],
            'arrays of another length': [{ x: 1, c: [1, 2, 3] }, { x: 2, c: [1, 2] }],
            'an array of strings': [{ x: 1, c: ['a'] }, { x: 2, c: ['b'] }],
            'an empty array': [{ x: 1, c: [] }, { x: 2, c: [] }],
            'a record that is not an object': [{ x: 1 }, 7],
        };
        Object.entries(cases).forEach(([what, placements]) => {
            expect(packZonedForest(forestOf(placements)), what).toBeNull();
        });
        // A bucket holding a tree that is no placement: not this module's to carry.
        const stray = forestOf(base());
        stray.buckets.get('b0').items.push({ x: 9, lod: 'far' });
        expect(packZonedForest(stray)).toBeNull();
        // Not a forest at all.
        expect(packZonedForest(null)).toBeNull();
        expect(packZonedForest({ placements: [], buckets: {} })).toBeNull();
        expect(packZonedForest(forestOf(base()))).not.toBeNull();
    });

    it('knows a packed forest from a forest, and from a damaged one', () => {
        const forest = forestOf([{ x: 1, lod: 'far', lit: true }, { x: 2, lod: 'mid', lit: false }]);
        const wire = packZonedForest(forest);
        expect(isPackedZonedForest(wire)).toBe(true);
        expect(isPackedZonedForest(structuredClone(wire))).toBe(true);
        expect(isPackedZonedForest(forest)).toBe(false);
        expect(isPackedZonedForest(null)).toBe(false);
        expect(isPackedZonedForest({ ...wire, forestWire: 99 })).toBe(false);
        const damaged = (change) => {
            const copy = structuredClone(wire);
            change(copy);
            return isPackedZonedForest(copy);
        };
        expect(damaged((w) => { w.columns[0].data = w.columns[0].data.slice(1); })).toBe(false);
        expect(damaged((w) => { w.columns[0].data = new Float32Array(2); })).toBe(false);
        expect(damaged((w) => { delete w.columns[1].table; })).toBe(false);
        expect(damaged((w) => { w.columns[2].kind = 'other'; })).toBe(false);
        expect(damaged((w) => { w.buckets[0].items = [0, 1]; })).toBe(false);
        expect(damaged((w) => { w.count = 3; })).toBe(false);
        expect(damaged((w) => { delete w.rest; })).toBe(false);
    });
});
