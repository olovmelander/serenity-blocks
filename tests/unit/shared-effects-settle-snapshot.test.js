import { describe, expect, it } from 'vitest';
import { SharedEffects } from '../../src/rendering/phaser/shared-effects.js';

function snapshot(grid) {
    const fx = new SharedEffects({ gameState: { boardGrid: grid } });
    fx._armSettle();
    return (piece) => fx._fallenSince(fx._settle.snap, piece);
}

describe('cascade landing lookup', () => {
    it('captures IDs before the grid mutates, including zero, and skips full rows', () => {
        const grid = Array.from({ length: 1_000 }, () => Array(10).fill(null));
        grid[801][7] = { id: 0 };
        grid[802][7] = { id: 0 };
        grid[803].fill({ id: 0 });
        const distance = snapshot(grid);
        grid[801][7].id = 4;
        grid[802].fill(null);
        const piece = { pieceId: 0, x: 6, y: 840, shape: [[0], [0, 1], [0, 1]] };
        expect(distance(piece)).toBe(40);
        expect(distance({ ...piece, y: 841 })).toBe(0);
        expect(distance({ ...piece, pieceId: '0' })).toBe(0);
        expect(distance({ ...piece, shape: [[0], [0, 1], [0, 1], [0, 1]] })).toBe(0);
    });

    it('finds the nearest complete match across holes and mixed row widths', () => {
        const cell = { id: 'a' };
        const distance = snapshot([
            [cell, null, cell], [null, cell], null,
            [cell, null, cell], [null, cell], [null, { id: 'b' }],
        ]);
        const piece = { pieceId: 'a', x: 0, y: 9, shape: [[1, 0, 1], [0, 1]] };
        expect(distance(piece)).toBe(6);
        expect(distance({ ...piece, x: -1 })).toBe(0);
        expect(distance({ ...piece, y: -1 })).toBe(0);
        expect(distance({ ...piece, shape: [[0, 0]] })).toBe(0);
        expect(distance({ ...piece, pieceId: undefined })).toBe(0);
    });
});
