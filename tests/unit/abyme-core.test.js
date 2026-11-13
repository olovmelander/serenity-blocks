import { describe, expect, it } from 'vitest';
import {
    ABYME, ANCHOR_SLOT, AbymeBoard, AbymeEcho, CHILD_X, CHILD_Y, DIVE_POINT, KEY_ORIGIN, LEVEL_SLOTS, PIECE_CODE,
    RELIEF_TOP, ancientState, divePose, echoDelay, echoSlowness, emptyState, encodeState, fallingMasks, lockedCells,
    pieceCodeOf, stateHeight,
} from '../../src/themes/abyme/abyme-core.js';

/**
 * Abyme's three-free core: relations, not tuning numbers (every constant is imported).
 */
const { COLS, ROWS, SCALE } = ABYME;
const HIDDEN = 4;
const TOTAL = ROWS + HIDDEN;
const at = (state, x, y) => state.codes[y * COLS + x];

describe('Abyme geometry: a board on every cell, a cell under every board', () => {
    it('seats a cell\'s board inside the cell\'s face, and the keystone on the board', () => {
        expect(SCALE).toBeGreaterThan(Math.max(COLS, ROWS));
        expect(CHILD_X).toBeGreaterThanOrEqual(0);
        expect(CHILD_Y).toBeGreaterThanOrEqual(0);
        expect(CHILD_X + COLS / SCALE).toBeLessThanOrEqual(1);
        expect(CHILD_Y + ROWS / SCALE).toBeLessThanOrEqual(1);
        expect(ABYME.KEY_X).toBeGreaterThanOrEqual(0);
        expect(ABYME.KEY_X).toBeLessThan(COLS);
        expect(ABYME.KEY_Y).toBeGreaterThanOrEqual(0);
        expect(ABYME.KEY_Y).toBeLessThan(ROWS);
        expect(KEY_ORIGIN).toEqual([ABYME.KEY_X + CHILD_X, ABYME.KEY_Y + CHILD_Y, ABYME.BLOCK]);
    });

    it('bounds the relief of every scale at once: a monolith plus everything carved on it', () => {
        expect(RELIEF_TOP).toBeGreaterThanOrEqual(ABYME.FRAME);
        // T >= BLOCK + T / SCALE: what stands on a monolith's top never rises past the bound.
        expect(RELIEF_TOP).toBeGreaterThanOrEqual(ABYME.BLOCK + RELIEF_TOP / SCALE);
    });

    it('falls toward the fixed point of the map that takes a board onto its keystone\'s board', () => {
        const map = (p) => p.map((v, i) => KEY_ORIGIN[i] + v / SCALE);
        map(DIVE_POINT).forEach((v, i) => expect(v).toBeCloseTo(DIVE_POINT[i], 9));
        const rest = [13.5, -9, 11];
        expect(divePose(rest, 0)).toEqual(rest.map((v) => expect.closeTo(v, 9)));
        // One whole scale down, the pose is the rest pose of the board one level in.
        divePose(rest, 1).forEach((v, i) => expect(v).toBeCloseTo(map(rest)[i], 9));
        // Deeper and deeper, never past the dive point.
        const far = divePose(rest, 6);
        far.forEach((v, i) => expect(Math.abs(v - DIVE_POINT[i])).toBeLessThan(1e-6));
    });
});

describe('Abyme pieces', () => {
    it('names each shape by its type, its shape key or its name, and anything else as garbage', () => {
        const shapes = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
        const codes = shapes.map((type) => pieceCodeOf({ type }));
        expect(new Set(codes).size).toBe(7);
        expect(codes).toEqual(shapes.map((type) => PIECE_CODE[type]));
        expect(pieceCodeOf({ shapeKey: 's' })).toBe(PIECE_CODE.S);
        expect(pieceCodeOf({ name: 'J-piece' })).toBe(PIECE_CODE.J);
        for (const odd of [null, undefined, {}, { type: 'Q' }, 7]) expect(pieceCodeOf(odd)).toBe(PIECE_CODE.GARBAGE);
        expect(codes).not.toContain(0);
        expect(codes).not.toContain(PIECE_CODE.KEY);
    });

    it('lists only the occupied cells of the matrix as it locked, at absolute rows', () => {
        const piece = { shape: [[0, 1, 0], [1, 1, 1], [0, 0, 0]], x: 4, y: 20 };
        expect(lockedCells(piece)).toEqual([[5, 20], [4, 21], [5, 21], [6, 21]]);
        for (const bad of [null, {}, { shape: [[1]] }, { shape: 'x', x: 0, y: 0 }, { shape: [[1]], x: NaN, y: 0 }]) {
            expect(lockedCells(bad)).toEqual([]);
        }
    });

    it('fuses a falling piece into one shape: each cell knows which neighbours are itself', () => {
        const masks = fallingMasks([[0, 0], [1, 0], [1, 1]]);
        expect(masks).toEqual([2, 1 | 8, 4]);
    });
});

describe('Abyme board model', () => {
    it('places a lock at the visible row the game names (bottom-up) and clears rows the way gravity does', () => {
        const board = new AbymeBoard();
        const floor = TOTAL - 1;
        // An I across the floor's first four cells, an O on the floor beside it.
        board.lock([[0, floor], [1, floor], [2, floor], [3, floor]], PIECE_CODE.I);
        board.lock([[4, floor - 1], [5, floor - 1], [4, floor], [5, floor]], PIECE_CODE.O);
        let state = board.snapshot();
        expect(at(state, 0, 0)).toBe(PIECE_CODE.I);
        expect(at(state, 4, 1)).toBe(PIECE_CODE.O);
        expect(board.height()).toBe(2);
        expect(stateHeight(state)).toBe(2);
        // The floor row goes; the O's top half falls to the floor.
        expect(board.clear([floor])).toEqual([0]);
        state = board.snapshot();
        expect(at(state, 0, 0)).toBe(0);
        expect(at(state, 4, 0)).toBe(PIECE_CODE.O);
        expect(at(state, 4, 1)).toBe(0);
        expect(board.height()).toBe(1);
        // Rows it cannot name are ignored; a clear of nothing changes nothing.
        expect(board.clear([NaN])).toEqual([]);
        board.reset();
        expect(board.height()).toBe(0);
    });

    it('gives every lock an id of its own, so a piece reads as one stone', () => {
        const board = new AbymeBoard();
        const a = board.lock([[0, TOTAL - 1]], PIECE_CODE.T);
        const b = board.lock([[1, TOTAL - 1]], PIECE_CODE.T);
        expect(a.id).not.toBe(b.id);
        const state = board.snapshot();
        expect(state.ids[0]).toBe(a.id);
        expect(state.ids[1]).toBe(b.id);
    });

    it('starts on an old game: ragged, never a full row, the right-hand well open', () => {
        for (const seed of [1, 7, 31, 20261031 % 1000]) {
            const state = ancientState(seed);
            for (let y = 0; y < ROWS; y += 1) {
                let filled = 0;
                for (let x = 0; x < COLS; x += 1) if (at(state, x, y)) filled += 1;
                expect(filled, `seed ${seed} row ${y}`).toBeLessThan(COLS);
            }
            expect(stateHeight(state)).toBeGreaterThan(0);
            expect(ancientState(seed)).toEqual(state);
            const board = new AbymeBoard();
            board.load(state);
            expect(board.snapshot()).toEqual(state);
        }
    });

    it('writes the keystone as a monolith of its own whatever the board holds there', () => {
        const state = emptyState();
        const bytes = new Uint8Array(COLS * ROWS * LEVEL_SLOTS * 4);
        const key = ABYME.KEY_Y * COLS + ABYME.KEY_X;
        state.codes[key] = PIECE_CODE.T;
        state.ids[key] = 5;
        state.codes[key + 1] = PIECE_CODE.T;
        state.ids[key + 1] = 5;
        encodeState(state, bytes, 1);
        const base = ROWS * COLS * 4;
        expect(bytes[base + key * 4]).toBe(PIECE_CODE.KEY);
        // Its neighbour does not fuse with it.
        expect(bytes[base + (key + 1) * 4]).toBe(PIECE_CODE.T);
        expect(bytes[base + (key + 1) * 4 + 1] & 1).toBe(0);
        // Slot 0 was left alone.
        expect(bytes.subarray(0, base).every((byte) => byte === 0)).toBe(true);
    });
});

describe('Abyme echo: bigger is older', () => {
    it('lags and slows each larger scale more than the one inside it', () => {
        for (let rel = -3; rel < 2; rel += 0.5) {
            expect(echoDelay(rel)).toBeGreaterThanOrEqual(echoDelay(rel + 0.5));
            expect(echoSlowness(rel)).toBeGreaterThanOrEqual(echoSlowness(rel + 0.5));
            expect(echoSlowness(rel)).toBeGreaterThanOrEqual(1);
            expect(echoDelay(rel)).toBeGreaterThanOrEqual(0);
        }
        expect(ANCHOR_SLOT).toBeGreaterThan(0);
        expect(ANCHOR_SLOT).toBeLessThan(LEVEL_SLOTS - 1);
    });

    it('lands a change in the smallest scale first and in the largest last', () => {
        const initial = emptyState();
        const echo = new AbymeEcho(initial);
        const board = new AbymeBoard();
        board.lock([[0, TOTAL - 1]], PIECE_CODE.L);
        echo.push({
            time: 1, kind: 'lock', state: board.snapshot(), cells: [[0, 0]], masks: [0], code: PIECE_CODE.L, drop: 1,
        });
        const landed = () => echo.slots.map((slot) => at(slot.shown, 0, 0) === PIECE_CODE.L);
        const order = [];
        for (let t = 1; t < 30 && order.length < LEVEL_SLOTS; t += 1 / 60) {
            echo.update(t, 0);
            landed().forEach((done, slot) => { if (done && !order.includes(slot)) order.push(slot); });
        }
        expect(order).toHaveLength(LEVEL_SLOTS);
        // The smallest scale is the last slot; the largest the first.
        expect(order[0]).toBe(LEVEL_SLOTS - 1);
        expect(order.at(-1)).toBe(0);
    });

    it('starts a new smallest scale at the present when the camera falls a scale in', () => {
        const echo = new AbymeEcho(emptyState());
        const board = new AbymeBoard();
        board.lock([[3, TOTAL - 1]], PIECE_CODE.Z);
        echo.push({ time: 0, kind: 'lock', state: board.snapshot() });
        const largest = echo.slots[1];
        echo.shift(1);
        expect(echo.slots[0]).toBe(largest);
        expect(at(echo.slots[LEVEL_SLOTS - 1].shown, 3, 0)).toBe(PIECE_CODE.Z);
        echo.shift(-1);
        expect(echo.slots).toHaveLength(LEVEL_SLOTS);
    });
});
