import { describe, expect, it } from 'vitest';
import { getLevelById } from '../../src/core/odyssey/data/levels.js';
import {
    describeOdysseyOrbOutcome, formatOdysseyBonusActual, odysseyOutcomeInvitesReplay,
} from '../../src/ui/odyssey/odyssey-outcome-goals.js';

// Nimbus Veil: 10 cascades; two stars add a 3-wave chain; three add one of two bonuses
// (a 4-wave chain, or finishing within 70 pieces).
const nimbus = getLevelById(30);
const firstClear = {
    stars: 2, previousBestStars: null, bestStars: 2, cascades: 10, maxCascadeDepth: 3, combo: 3,
    piecesPlaced: 85, bonuses: [false, false],
};
const rows = (model) => model.starRows.map(({ rank, goal, earned, detail }) => [rank, goal, earned, detail]);

describe('Odyssey orb outcome: what a clear earned, what it missed and what is left', () => {
    it("names a first clear, every goal in the HUD's words and order, and the next star in the attempt's figures", () => {
        const model = describeOdysseyOrbOutcome(nimbus, firstClear);
        expect(model.change).toEqual({ kind: 'first', text: 'First clear' });
        expect(model.previousBest).toBeNull();
        expect(model.best).toBe(2);
        expect(rows(model)).toEqual([
            [1, 'Clear the orb', true, ''],
            [2, 'Clear + 3-wave chain', true, ''],
            [3, 'Two stars + 1 bonus', false, 'No bonus earned'],
        ]);
        expect(model.bonusHeading).toBe('Earn either bonus');
        expect(model.bonusRows.map(({ text, earned, actual }) => [text, earned, actual])).toEqual([
            ['Reach a 4-wave chain', false, '3'],
            ['Finish within 70 pieces', false, '85'],
        ]);
        expect(model.next).toEqual({
            index: 2,
            goal: 'Two stars + 1 bonus',
            missing: ['Reach a 4-wave chain (you: 3) or Finish within 70 pieces (you: 85)'],
            text: 'Next star: Reach a 4-wave chain (you: 3) or Finish within 70 pieces (you: 85)',
        });
        expect(model.nextText).toBe(model.next.text);
        expect(model.complete).toBe(false);
        expect(odysseyOutcomeInvitesReplay(model)).toBe(true);
    });

    it('compares a replay with the save: a match, a new best that completes the set, a weaker run that keeps it', () => {
        const same = describeOdysseyOrbOutcome(nimbus, { ...firstClear, previousBestStars: 2, piecesPlaced: 90 });
        expect(same.change).toEqual({ kind: 'matched', text: 'Matches your best: 2 stars' });
        expect(same.nextText).toBe('Next star: Reach a 4-wave chain (you: 3) or Finish within 70 pieces (you: 90)');

        const better = describeOdysseyOrbOutcome(nimbus, {
            ...firstClear, stars: 3, previousBestStars: 2, bestStars: 3, maxCascadeDepth: 4, bonuses: [true, false],
        });
        expect(better.change).toEqual({ kind: 'improved', text: 'New best: 3 stars (was 2)' });
        expect(better.complete).toBe(true);
        expect(better.next).toBeNull();
        expect(better.nextText).toBe('All three stars earned.');
        expect(better.bonusRows.map((row) => row.earned)).toEqual([true, false]);
        expect(odysseyOutcomeInvitesReplay(better)).toBe(false);

        // A weaker run on a finished orb: the best stands, and each missed star says what fell short.
        const weaker = describeOdysseyOrbOutcome(nimbus, {
            ...firstClear, stars: 1, previousBestStars: 3, bestStars: 3, maxCascadeDepth: 2, combo: 2, piecesPlaced: 95,
        });
        expect(weaker.change).toEqual({ kind: 'kept', text: 'Your best stays 3 stars' });
        expect(weaker.best).toBe(3);
        expect(weaker.nextText).toBeNull();
        expect(rows(weaker).slice(1)).toEqual([
            [2, 'Clear + 3-wave chain', false, 'You: 2-wave chain'],
            [3, 'Two stars + 1 bonus', false, 'You: 2-wave chain · No bonus earned'],
        ]);
    });

    it("keeps a finish time's tenth wherever whole seconds would read as the deadline it missed", () => {
        // Ashen Dawn: two stars by 1:25; three by 1:05 with no single-line clears.
        const close = describeOdysseyOrbOutcome(getLevelById(1), {
            stars: 1, previousBestStars: null, lines: 20, time: 85.4, singles: 3, bonuses: [false],
        });
        expect(close.nextText).toBe('Next star: Finish by 1:25 (you: 1:25.4)');
        expect(close.starRows.map((row) => row.detail)).toEqual(['', 'You: 1:25.4', 'You: 1:25.4 · No bonus earned']);
        expect(close.bonusRows).toEqual([{ index: 0, text: 'No single-line clears', earned: false, actual: '3' }]);
        // Clear of every deadline's second, whole seconds say it.
        const late = describeOdysseyOrbOutcome(getLevelById(1), { stars: 1, time: 95.4, bonuses: [false] });
        expect(late.starRows[1].detail).toBe('You: 1:35');
    });

    it("measures a duel's stars by its top-outs, in the HUD's words", () => {
        const model = describeOdysseyOrbOutcome(getLevelById(5), {
            stars: 1, previousBestStars: null, duel: { playerFrags: 3, botFrags: 2, deaths: 2 }, bonuses: [],
        });
        expect(model.starRows.map((row) => row.goal)).toEqual([
            'Win the match', 'Win with 0–1 top-outs', 'Win without a top-out',
        ]);
        expect(model.nextText).toBe('Next star: Win with 0–1 top-outs (you: 2)');
        expect(model.starRows[1].detail).toBe('You: 2 top-outs');
        expect(model.bonusHeading).toBeNull();
        expect(model.bonusRows).toEqual([]);
    });

    it('asks for the bonuses a star still needs: one of a choice, the one left, both, or so many of a list', () => {
        // Orb 2: two stars need one bonus, three need both (a 3-wave chain; within 40 pieces).
        const orb2 = getLevelById(2);
        const base = {
            previousBestStars: null, cascades: 3, maxCascadeDepth: 2, piecesPlaced: 52,
        };
        expect(describeOdysseyOrbOutcome(orb2, { ...base, stars: 1, bonuses: [false, false] }).nextText)
            .toBe('Next star: Reach a 3-wave chain (you: 2) or Finish within 40 pieces (you: 52)');
        const two = describeOdysseyOrbOutcome(orb2, { ...base, stars: 2, maxCascadeDepth: 3, bonuses: [true, false] });
        expect(two.nextText).toBe('Next star: Finish within 40 pieces (you: 52)');
        expect(two.starRows[2].detail).toBe('1 of 2 bonuses earned');
        expect(two.bonusHeading).toBe('Bonus goals');
        // The save holds two stars; this run earned no bonus, and the third star needs both.
        const kept = describeOdysseyOrbOutcome(orb2, {
            ...base, stars: 1, previousBestStars: 2, bestStars: 2, bonuses: [false, false],
        });
        expect(kept.nextText)
            .toBe('Next star: Reach a 3-wave chain (you: 2) and Finish within 40 pieces (you: 52)');

        const three = {
            stars: { one: { lines: 1 }, two: { lines: 1, bonuses: 1 }, three: { lines: 1, bonuses: 2 } },
            victory: {
                bonuses: [{ type: 'pieces', target: 40 }, { type: 'max-cascade-depth', target: 3 }, { type: 'no-singles' }],
            },
        };
        const some = describeOdysseyOrbOutcome(three, {
            stars: 1, previousBestStars: 2, bestStars: 2, lines: 5, piecesPlaced: 50, maxCascadeDepth: 2, singles: 1,
            bonuses: [false, false, false],
        });
        expect(some.nextText).toBe('Next star: 2 of: Finish within 40 pieces (you: 50), '
            + 'Reach a 3-wave chain (you: 2), No single-line clears (you: 1)');
    });

    it("trusts the evaluator's recorded stars and never invents a figure it was not given", () => {
        // The figures would meet the second star, but the evaluator recorded one: the sheets say one.
        const recorded = describeOdysseyOrbOutcome(nimbus, { ...firstClear, stars: 1, bestStars: 1 });
        expect(recorded.starRows.map((row) => row.earned)).toEqual([true, false, false]);
        expect(recorded.best).toBe(1);
        const bare = describeOdysseyOrbOutcome(nimbus, { stars: 1, previousBestStars: null });
        expect(bare.nextText).toMatch(/^Next star: /);
        expect(bare.nextText).not.toContain('you:');
        expect(bare.bonusRows.map((row) => [row.earned, row.actual])).toEqual([[null, ''], [null, '']]);
    });

    it('says nothing about the save when there is none to compare with, and needs an orb with star goals', () => {
        // An unranked session saves nothing, so its results carry no best to compare with.
        const unranked = {
            stars: 2, cascades: 10, maxCascadeDepth: 3, combo: 3, piecesPlaced: 85, bonuses: [false, false],
        };
        for (const results of [unranked, { ...unranked, previousBestStars: undefined }]) {
            const model = describeOdysseyOrbOutcome(nimbus, results);
            expect(model.change).toBeNull();
            expect(model.previousBest).toBeUndefined();
            expect(model.best).toBe(2);
        }
        expect(describeOdysseyOrbOutcome(null, firstClear)).toBeNull();
        expect(describeOdysseyOrbOutcome({ name: 'No stars' }, firstClear)).toBeNull();
        expect(describeOdysseyOrbOutcome(nimbus, null)).toBeNull();
        expect(odysseyOutcomeInvitesReplay(null)).toBe(false);
    });

    it("writes each bonus's figure in the unit its goal names", () => {
        expect(formatOdysseyBonusActual({ type: 'max-cascade-depth', target: 4 }, { maxCascadeDepth: 3 })).toBe('3');
        expect(formatOdysseyBonusActual({ type: 'combo', target: 5 }, { maxCombo: 4 })).toBe('4');
        expect(formatOdysseyBonusActual({ type: 'quad-count', target: 3 }, { quads: 2 })).toBe('2');
        expect(formatOdysseyBonusActual({ type: 'cascade', target: 20 }, { cascades: 14 })).toBe('14');
        expect(formatOdysseyBonusActual({ type: 'pieces', target: 70 }, { piecesPlaced: 85 })).toBe('85');
        expect(formatOdysseyBonusActual({ type: 'no-singles' }, { singles: 0 })).toBe('0');
        expect(formatOdysseyBonusActual({ type: 'time', target: 90 }, { time: 90.3 })).toBe('1:30.3');
        expect(formatOdysseyBonusActual({ type: 'time', target: 90 }, { time: 90.96 })).toBe('1:30.9');
        expect(formatOdysseyBonusActual({ type: 'time', target: 90 }, { time: 75 })).toBe('1:15');
        expect(formatOdysseyBonusActual({ type: 'no-top-out' }, { deaths: 1 })).toBe('');
        expect(formatOdysseyBonusActual({ type: 'pieces', target: 70 }, {})).toBe('');
        expect(formatOdysseyBonusActual(null)).toBe('');
    });
});
