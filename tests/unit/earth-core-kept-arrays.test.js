// Chapter 1's fixed arrays are kept across launches (2026-12-12). The noise volume its lava
// samples and the shaft wall's grid come out the same at every launch and were 0.05 s of the
// page's thread before every map. The page now keeps the arrays it made and a later launch takes
// them: these tests pin that what is taken is byte for byte what a fresh build makes, that
// arrays made by other code or for another plan are refused, and that a development build keeps
// nothing.

import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    earthCoreKeptAnswer, keptByChunk, noteEarthCoreArrays, resetEarthCoreKeptForTests,
    startEarthCoreKeptRead, takeKeptEarthCoreArrays,
} from '../../src/rendering/odyssey/chapter-environments/shared/earth-core-kept-arrays.js';
import {
    SHAFT, buildShaftWallGeometry, isKeptShaftWall, planEarthCoreShaft, shaftWallGeometryFrom, shaftWallInputs,
} from '../../src/rendering/odyssey/chapter-environments/earth-core-shaft.js';
import { isKeptLavaNoise } from '../../src/rendering/odyssey/chapter-environments/earth-core.tsl.js';

vi.setConfig({ testTimeout: 60_000 });

afterEach(() => {
    resetEarthCoreKeptForTests();
    vi.useRealTimers();
});

const settle = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); }; // eslint-disable-line no-await-in-loop

/** A page that keeps the arrays: what is written is cloned, as IndexedDB does, and read back. */
function keepingPage({ by = 'chunk-a', record = null } = {}) {
    const page = {
        record,
        writes: [],
        scheduled: [],
        env: {
            by: () => by,
            enabled: () => true,
            read: async () => (page.record ? structuredClone(page.record) : null),
            write: async (value) => {
                page.record = structuredClone(value);
                page.writes.push(page.record);
                return true;
            },
            schedule: (run) => { page.scheduled.push(run); },
        },
    };
    return page;
}

const fitsAll = () => true;

describe('the arrays a page keeps for chapter 1', () => {
    it('keeps nothing in a development build: no key, nothing taken, nothing written', async () => {
        expect(keptByChunk('file:///anything.js')).toBeNull();
        await startEarthCoreKeptRead();
        noteEarthCoreArrays('noise', keptByChunk('file:///anything.js'), { data: new Float32Array(2) });
        expect(takeKeptEarthCoreArrays('noise', keptByChunk('file:///anything.js'), fitsAll)).toBeNull();
        // Even when asked with a key, a page that keeps nothing holds nothing.
        noteEarthCoreArrays('noise', 'chunk-a', { data: new Float32Array(2) });
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll)).toBeNull();
    });

    it('hands a maker the arrays the same code kept, once the read has answered', async () => {
        const page = keepingPage({ record: { noise: { by: 'chunk-a', data: new Float32Array([1, 2, 3]) } } });
        resetEarthCoreKeptForTests(page.env);
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll)).toBeNull(); // not read yet
        await startEarthCoreKeptRead();
        const kept = takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll);
        expect([...kept.data]).toEqual([1, 2, 3]);
        // The same arrays at every build of the session.
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll).data).toBe(kept.data);
    });

    it('refuses arrays other code made, arrays that do not fit, and arrays that are not there', async () => {
        const page = keepingPage({ record: { noise: { by: 'chunk-a', data: new Float32Array(3) }, wall: 7 } });
        resetEarthCoreKeptForTests(page.env);
        await startEarthCoreKeptRead();
        expect(takeKeptEarthCoreArrays('noise', 'chunk-b', fitsAll)).toBeNull();
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', () => false)).toBeNull();
        expect(takeKeptEarthCoreArrays('wall', 'chunk-a', fitsAll)).toBeNull();
        expect(takeKeptEarthCoreArrays('lake', 'chunk-a', fitsAll)).toBeNull();
        expect(takeKeptEarthCoreArrays('noise', null, fitsAll)).toBeNull();
    });

    it('writes once for everything a launch made, beside what it had, and hands it on meanwhile', async () => {
        const page = keepingPage({ record: { wall: { by: 'chunk-old', positions: new Float32Array(3) } } });
        resetEarthCoreKeptForTests(page.env);
        await startEarthCoreKeptRead();
        const noise = new Float32Array([4, 5]);
        noteEarthCoreArrays('noise', 'chunk-a', { data: noise, inputs: [1] });
        noteEarthCoreArrays('lava', 'chunk-a', { data: new Float32Array([6]) });
        expect(page.scheduled).toHaveLength(1);
        expect(page.writes).toHaveLength(0);
        // A build later in the session takes what the first one made: the very arrays.
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll).data).toBe(noise);

        page.scheduled[0]();
        await settle();
        expect(page.writes).toHaveLength(1);
        expect(Object.keys(page.writes[0]).sort()).toEqual(['lava', 'noise', 'wall']);
        expect(page.writes[0].noise).toMatchObject({ by: 'chunk-a', inputs: [1] });
        expect([...page.writes[0].noise.data]).toEqual([4, 5]);
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll).data).toBe(noise);

        // The next launch reads them back.
        resetEarthCoreKeptForTests(page.env);
        await startEarthCoreKeptRead();
        expect([...takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll).data]).toEqual([4, 5]);
        // Arrays made after a write are written again.
        noteEarthCoreArrays('wall', 'chunk-a', { positions: new Float32Array([9]) });
        expect(page.scheduled).toHaveLength(2);
        page.scheduled[1]();
        await settle();
        expect(page.writes[1].wall.by).toBe('chunk-a');
        expect([...page.writes[1].noise.data]).toEqual([4, 5]);
    });

    it('never throws: a read or a write that fails leaves the makers to make their own', async () => {
        const page = keepingPage();
        page.env.read = async () => { throw new Error('storage denied'); };
        page.env.write = async () => { throw new Error('quota'); };
        resetEarthCoreKeptForTests(page.env);
        await expect(startEarthCoreKeptRead()).resolves.toBeUndefined();
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll)).toBeNull();
        noteEarthCoreArrays('noise', 'chunk-a', { data: new Float32Array(1) });
        page.scheduled[0]();
        await settle();
        // Not kept, so it is tried again the next time something is made.
        noteEarthCoreArrays('wall', 'chunk-a', { positions: new Float32Array(1) });
        expect(page.scheduled).toHaveLength(2);
    });

    it('does not hold the chapter\'s build for a read that is slow to answer', async () => {
        vi.useFakeTimers();
        await expect(earthCoreKeptAnswer()).resolves.toBeUndefined(); // no read begun: at once
        const page = keepingPage();
        let land = () => {};
        page.env.read = () => new Promise((resolve) => { land = () => resolve({ noise: { by: 'chunk-a', data: new Float32Array(1) } }); });
        resetEarthCoreKeptForTests(page.env);
        startEarthCoreKeptRead();
        let answered = false;
        earthCoreKeptAnswer(250).then(() => { answered = true; });
        await vi.advanceTimersByTimeAsync(249);
        expect(answered).toBe(false);
        await vi.advanceTimersByTimeAsync(2);
        expect(answered).toBe(true);
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll)).toBeNull();
        // It lands later all the same, for the session's later builds.
        land();
        await vi.advanceTimersByTimeAsync(1);
        expect(takeKeptEarthCoreArrays('noise', 'chunk-a', fitsAll)).not.toBeNull();
    });
});

const vista = { x: 0.677, z: 0.736 };
const len = Math.hypot(vista.x, vista.z);
vista.x /= len; vista.z /= len;
const right = { x: -vista.z, z: vista.x };
const planAt = (lakeY = -10) => planEarthCoreShaft({
    axis: { x: -3.5, z: -0.6 }, lakeY, vista, right,
});

/** A geometry's arrays and bounds, for comparing two builds. */
function wallBytes(geometry) {
    return {
        position: geometry.getAttribute('position').array,
        strata: geometry.getAttribute('aStrata').array,
        normal: geometry.getAttribute('normal').array,
        index: geometry.index.array,
        attributes: Object.keys(geometry.attributes),
        sphere: [...geometry.boundingSphere.center.toArray(), geometry.boundingSphere.radius],
        box: [...geometry.boundingBox.min.toArray(), ...geometry.boundingBox.max.toArray()],
        facing: geometry.userData.shaftFacing,
    };
}

describe('the shaft wall on kept arrays', () => {
    it('a launch that takes the kept arrays draws the bytes a fresh build makes', async () => {
        const plan = planAt();
        const fresh = wallBytes(buildShaftWallGeometry(plan)); // a page that keeps nothing

        const page = keepingPage();
        resetEarthCoreKeptForTests(page.env);
        await startEarthCoreKeptRead();
        const first = buildShaftWallGeometry(plan); // nothing kept yet: built, and noted
        expect(wallBytes(first)).toEqual(fresh);
        expect(page.scheduled).toHaveLength(1);
        page.scheduled[0]();
        await settle();
        expect(Object.keys(page.record)).toEqual(['wall']);
        expect(isKeptShaftWall(page.record.wall, shaftWallInputs(plan))).toBe(true);

        resetEarthCoreKeptForTests(page.env); // the next launch
        await startEarthCoreKeptRead();
        const taken = buildShaftWallGeometry(plan);
        expect(page.scheduled).toHaveLength(1); // nothing made, nothing more to write
        const bytes = wallBytes(taken);
        expect(bytes).toEqual(fresh);
        expect(bytes.index).toBeInstanceOf(fresh.index.constructor);
        // It wraps the kept arrays themselves: no sample of the rock was taken.
        const held = takeKeptEarthCoreArrays('wall', 'chunk-a', fitsAll);
        expect(bytes.position).toBe(held.positions);
        expect(bytes.normal).toBe(held.normals);
    });

    it('refuses a wall kept for another plan, or by other code, and builds its own', async () => {
        const plan = planAt();
        const page = keepingPage();
        resetEarthCoreKeptForTests(page.env);
        buildShaftWallGeometry(plan);
        page.scheduled[0]();
        await settle();

        resetEarthCoreKeptForTests(page.env);
        await startEarthCoreKeptRead();
        const keptPositions = takeKeptEarthCoreArrays('wall', 'chunk-a', fitsAll).positions;
        const moved = planAt(-12);
        const built = buildShaftWallGeometry(moved);
        expect(built.getAttribute('position').array).not.toBe(keptPositions);
        expect(built.getAttribute('position').getY(0)).toBeCloseTo(-12 + SHAFT.H_BOTTOM, 5);
        expect(page.scheduled).toHaveLength(2); // made afresh, to be kept in the old one's place

        const other = keepingPage({ by: 'chunk-b', record: page.record });
        resetEarthCoreKeptForTests(other.env);
        await startEarthCoreKeptRead();
        buildShaftWallGeometry(plan);
        expect(other.scheduled).toHaveLength(1);
    });

    it('knows a whole wall from a damaged one', () => {
        const plan = planAt();
        const inputs = shaftWallInputs(plan);
        const geometry = buildShaftWallGeometry(plan);
        const whole = {
            inputs,
            positions: geometry.getAttribute('position').array,
            strata: geometry.getAttribute('aStrata').array,
            normals: geometry.getAttribute('normal').array,
            index: geometry.index.array,
            facing: geometry.userData.shaftFacing,
        };
        expect(isKeptShaftWall(whole, inputs)).toBe(true);
        expect(wallBytes(shaftWallGeometryFrom(whole))).toEqual(wallBytes(geometry));
        expect(isKeptShaftWall({ ...whole, positions: whole.positions.subarray(3) }, inputs)).toBe(false);
        expect(isKeptShaftWall({ ...whole, normals: new Float64Array(whole.normals.length) }, inputs)).toBe(false);
        expect(isKeptShaftWall({ ...whole, index: [0, 1, 2] }, inputs)).toBe(false);
        expect(isKeptShaftWall({ ...whole, facing: Number.NaN }, inputs)).toBe(false);
        expect(isKeptShaftWall({ ...whole, inputs: inputs.slice(1) }, inputs)).toBe(false);
        expect(isKeptShaftWall({ ...whole, inputs: inputs.map((v, i) => (i === 6 ? v + 1 : v)) }, inputs)).toBe(false);
        expect(isKeptShaftWall(null, inputs)).toBe(false);
        // A plan stood elsewhere, or with other strata, asks for other arrays.
        expect(shaftWallInputs(planAt(-12))).not.toEqual(inputs);
        expect(shaftWallInputs(planEarthCoreShaft({
            axis: { x: -3.5, z: -0.6 }, lakeY: -10, vista, right, seed: 7,
        }))).not.toEqual(inputs);
    });
});

describe('the lava\'s noise volume, kept', () => {
    it('knows its own texels from anything else', () => {
        const data = new Float32Array(96 ** 3);
        expect(isKeptLavaNoise({ data, inputs: [96, 20, 1337] })).toBe(true);
        expect(isKeptLavaNoise({ data, inputs: [96, 20, 7] })).toBe(false);
        expect(isKeptLavaNoise({ data, inputs: [96, 20] })).toBe(false);
        expect(isKeptLavaNoise({ data: new Float32Array(8), inputs: [96, 20, 1337] })).toBe(false);
        expect(isKeptLavaNoise({ data: new Uint8Array(96 ** 3), inputs: [96, 20, 1337] })).toBe(false);
        expect(isKeptLavaNoise({ inputs: [96, 20, 1337] })).toBe(false);
    });
});
