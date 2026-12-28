import { describe, expect, it } from 'vitest';
import { drawPieceSolid } from '../../src/rendering/canvas/canvas-drawing-utils.js';

// Compare oriented contour segments to exposed cell edges, independently of
// traversal start, loop order and how a component was split after a clear.
function checkRim(shape, ox, oy, block) {
    const drawn = [];
    let first;
    let last;
    const noop = () => {};
    const ctx = {
        save: noop,
        restore: noop,
        beginPath: noop,
        fill: noop,
        fillRect: noop,
        rect: noop,
        clip: noop,
        stroke: noop,
        createLinearGradient: () => ({ addColorStop: noop }),
        moveTo(x, y) {
            first = [x, y];
            last = first;
        },
        lineTo(x, y) {
            drawn.push([...last, x, y]);
            last = [x, y];
        },
        closePath() { this.lineTo(...first); },
    };
    drawPieceSolid(ctx, shape, ox, oy, block, { color: '#123456', renderMode: 'solid', effects: {} });
    const expected = [];
    const size = Math.round(block);
    shape.forEach((row, y) => row.forEach((cell, x) => {
        if (!cell) return;
        const left = ox + x * size;
        const top = oy + y * size;
        const right = left + size;
        const bottom = top + size;
        if (!shape[y - 1]?.[x]) expected.push([left, top, right, top]);
        if (!row[x + 1]) expected.push([right, top, right, bottom]);
        if (!shape[y + 1]?.[x]) expected.push([right, bottom, left, bottom]);
        if (!row[x - 1]) expected.push([left, bottom, left, top]);
    }));
    expect(drawn.sort()).toEqual(expected.sort());
}

describe('fused canvas rims', () => {
    it('tracks reused matrices, disconnected cells, holes and changing scale', () => {
        const shape = Array.from({ length: 3 }, () => Array(3).fill(0));
        for (let mask = 0; mask < 512; mask++) {
            for (let i = 0; i < 9; i++) shape[Math.floor(i / 3)][i % 3] = (mask >> i) & 1;
            checkRim(shape, 0, 0, 8);
            checkRim(shape, -3.75, 17.5, 21.6);
        }
    });

    it('distinguishes equal bit patterns with different bounds and supports large or nonbinary groups', () => {
        for (const shape of [[[1, 1]], [[1], [1]], [[0, 1, 1]], [[2, 0, 3]], [Array(25).fill(1)]]) {
            checkRim(shape, 0.25, -41.5, 13.4);
        }
    });
});
