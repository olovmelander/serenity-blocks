import { describe, expect, it } from 'vitest';
import { STILLFALL_CATALOG, openPuzzleIds } from '../../src/core/stillfall/puzzle-catalog.js';
import { STILLFALL_PUZZLES, TIERS } from '../../src/core/stillfall/puzzle-bank.js';
import { stillfallRecords } from '../../src/ui/records/records-data.js';

describe('Stillfall menu catalog parity', () => {
    it('matches every playable save key, position and tier', () => {
        expect(STILLFALL_CATALOG).toEqual(STILLFALL_PUZZLES.map(({ id, tier }) => ({ id, tier })));
    });

    it('keeps tier gates and Records identical at every prefix with a retired solve', () => {
        const solved = ['retired-puzzle'];
        const records = (puzzles) => stillfallRecords({
            puzzles, tiers: TIERS, solved, open: openPuzzleIds(solved, puzzles),
        });
        for (const { id } of STILLFALL_PUZZLES) {
            expect(records(STILLFALL_CATALOG)).toEqual(records(STILLFALL_PUZZLES));
            expect(openPuzzleIds(solved)).toEqual(openPuzzleIds(solved, STILLFALL_PUZZLES));
            solved.push(id);
        }
        expect(records(STILLFALL_CATALOG)).toEqual(records(STILLFALL_PUZZLES));
    });
});
