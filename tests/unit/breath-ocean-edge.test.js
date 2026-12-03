/**
 * Ocean Tide's water's edge: the swash mark (the thin bubbly line the water leaves at the top of its
 * run) is laid down as the backwash begins, fades through it, and is gone before the uprush reaches
 * it again. Under a hold on full lungs the water stands on it, so none shows.
 */
import { describe, expect, it } from 'vitest';
import { markFor } from '../../src/ui/effects/breathing/worlds/ocean.js';

const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe('Ocean Tide swash mark', () => {
    it('is laid fresh as the backwash begins and fades through it, never to nothing', () => {
        expect(markFor(2, 0)).toBe(1);
        const through = steps(40).map((at) => markFor(2, at));
        through.slice(1).forEach((value, i) => expect(value).toBeLessThanOrEqual(through[i] + 1e-12));
        expect(through.at(-1)).toBeGreaterThan(0.3);
        // A pause on empty lungs keeps what the backwash left.
        expect(markFor(3, 0)).toBeCloseTo(through.at(-1), 9);
        expect(markFor(3, 1)).toBeCloseTo(through.at(-1), 9);
    });

    it('is washed out by the uprush, and hidden under the water through a hold on full lungs', () => {
        steps(10).forEach((at) => {
            expect(markFor(0, at)).toBe(0);
            expect(markFor(1, at)).toBe(0);
        });
    });
});
