import { describe, expect, it } from 'vitest';
import { findConnectedComponents } from '../../src/core/cascade-helpers.js';
import { solidRowId } from '../../src/core/solid-rows.js';

describe('fragment geometry after clearing rows', () => {
    it('never joins across the end of a row and keeps reading order, IDs and blind times', () => {
        const bright = { id: 7, type: 'I', color: '#fed' };
        const dark = { ...bright, blind: 5 };
        const other = { ...bright, id: '7' };
        const grid = [
            [null, null, null, bright],
            [bright, dark, other, bright],
            [bright, dark, null, null],
            [bright, bright, bright, null],
        ];
        const pieces = findConnectedComponents(grid);
        expect(pieces).toHaveLength(4);
        expect(pieces).toMatchObject([
            {
                x: 3, y: 0, pieceId: 7, shape: [[1], [1]],
            },
            {
                x: 0, y: 1, pieceId: 7, shape: [[1, 0, 0], [1, 0, 0], [1, 1, 1]],
            },
            {
                x: 1, y: 1, pieceId: 7, shape: [[1], [1]], blindTicks: 5,
            },
            {
                x: 2, y: 1, pieceId: '7', shape: [[1]],
            },
        ]);
    });

    it('handles a connected 10,000-cell board and starts fresh for the next solid row', () => {
        const cell = { id: 0, type: 'garbage', color: '#793' };
        const grid = Array.from({ length: 1000 }, () => Array(10).fill(cell));
        const pieces = findConnectedComponents(grid);
        expect(pieces).toHaveLength(1);
        expect(pieces[0]).toMatchObject({
            x: 0, y: 0, pieceId: 0, color: '#793',
        });
        expect(pieces[0].shape).toEqual(Array.from({ length: 1000 }, () => Array(10).fill(1)));
        const solid = { ...cell, id: solidRowId('next') };
        expect(findConnectedComponents([[solid, null, solid]])).toMatchObject([{
            x: 0, y: 0, pieceId: solid.id, shape: [[1, 0, 1]],
        }]);
        expect(findConnectedComponents([])).toEqual([]);
    });
});
