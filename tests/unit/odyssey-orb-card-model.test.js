/**
 * What the map's orb card says (src/ui/odyssey/odyssey-orb-card-model.js): one answer chosen by
 * where the player stands on the orb, then the star goals and rules for Details. The reference
 * cases are the handover's (docs/ODYSSEY_ORB_CARD_HANDOVER_2026-12-17.md); the sweeps hold every
 * orb of the registry to the same promises.
 */
import { describe, expect, it } from 'vitest';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';
import {
    describeOdysseyOrbCard, describeOdysseyStarRequirement,
} from '../../src/ui/odyssey/odyssey-orb-card-model.js';
import { getOdysseyOrbCardRules } from '../../src/ui/odyssey/odyssey-level-briefing.js';
import { formatOdysseyClock, formatOdysseyMapObjective } from '../../src/ui/odyssey/objective-copy.js';
import { VictoryConditionEvaluator } from '../../src/core/odyssey/VictoryConditionEvaluator.js';

const registry = new LevelRegistry();
const level = (id) => registry.resolveLevelPresentation(id);
const TOTAL = registry.getTotalLevels();
const ALL = Array.from({ length: TOTAL }, (_, index) => index + 1);

/** The card for an orb with `stars` in the save (0: open and unplayed). */
function card(id, stars = 0, extra = {}) {
    return describeOdysseyOrbCard({
        level: level(id),
        previousLevel: registry.getPreviousLevel(id),
        unlocked: true,
        completion: stars ? { stars } : null,
        ...extra,
    });
}
const locked = (id, currentId) => card(id, 0, { unlocked: false, currentLevel: level(currentId) });
const words = (model) => [model.summary.kicker, model.summary.headline, ...model.summary.lines].join(' | ');

describe('the orb card’s first view', () => {
    it('opens an unplayed orb on its goal and the rule that changes the first move', () => {
        const nimbus = card(30);
        expect(nimbus).toMatchObject({ state: 'next', stateLabel: 'Open', stars: 0 });
        expect(nimbus.summary).toEqual({
            kicker: 'Goal',
            headline: 'Trigger 10 cascades',
            lines: ['A cascade counts when falling blocks clear again.'],
            best: false,
        });
        expect(nimbus.action).toMatchObject({ kind: 'play', label: 'Play', target: 30 });
    });

    it('sets the orb’s time limit beside the goal, apart from the star deadlines', () => {
        // The Turning Suns: a 2:30 limit, and 1:10 and 0:50 for its stars.
        expect(card(31).summary.headline).toBe('Clear 4 Quads in 2:30');
        expect(card(31, 1).summary).toMatchObject({ kicker: 'For two stars', headline: 'Clear 4 Quads by 1:10' });
        expect(card(31, 2).summary).toMatchObject({ kicker: 'For three stars', headline: 'Clear 4 Quads by 0:50' });
        expect(card(31).tiers.map((tier) => tier.text)).toEqual(['Clear 4 Quads in 2:30', 'Finish by 1:10', 'Finish by 0:50']);
        // A star with no deadline of its own still plays against the orb's clock.
        expect(card(43, 1).summary.headline).toBe('Trigger a chain of at least 4 waves in 2:30');
    });

    it('tells a replay everything the next star asks for in one attempt', () => {
        // Ashen Dawn's third star: 20 lines by 1:05 without a single-line clear.
        expect(card(1, 2).summary).toEqual({
            kicker: 'For three stars', headline: 'Clear 20 lines by 1:05', lines: ['No single-line clears.'], best: false,
        });
        expect(card(1, 1).summary).toEqual({
            kicker: 'For two stars', headline: 'Clear 20 lines by 1:25', lines: [], best: false,
        });
        // Aurora Passage: the bonus the star counts is named, not counted.
        expect(card(29, 2).summary).toMatchObject({
            headline: 'Clear 5 Quads by 1:35', lines: ['Finish within 105 pieces.'],
        });
        expect(card(1, 2).action).toMatchObject({ kind: 'play', label: 'Play again' });
    });

    it('never words a choice of bonuses as a requirement to do both', () => {
        // Nimbus Veil: two stars need the 3-wave chain; three add EITHER a 4-wave chain OR 70 pieces.
        expect(card(30, 1).summary).toMatchObject({ headline: 'Trigger 10 cascades', lines: ['Reach a 3-wave chain.'] });
        expect(card(30, 2).summary.lines).toEqual([
            'Reach a 3-wave chain.', 'Also reach a 4-wave chain or finish within 70 pieces.',
        ]);
        // Crystal Cascade: one bonus for two stars, both for three.
        expect(card(2, 1).summary.lines).toEqual(['Reach a 3-wave chain or finish within 40 pieces.']);
        expect(card(2, 2).summary.lines).toEqual(['Reach a 3-wave chain and finish within 40 pieces.']);
        // The Living Grotto: two requirements, then a choice.
        expect(card(4, 2).summary.lines).toEqual([
            'Trigger 7 cascades and reach a 3-wave chain.', 'Also trigger 11 cascades or reach a 4-wave chain.',
        ]);
        // A thing to avoid reads as something to do once it sits in a list.
        expect(card(16, 2).summary.lines[1]).toBe('Also clear 4 Quads or avoid single-line clears.');
    });

    it('names one step where two bonuses are steps of the same goal', () => {
        // Glasshouse Reverie's bonuses are "within 100 pieces" and "within 30 pieces".
        expect(card(14, 1).summary.lines).toEqual(['Finish within 100 pieces.']);
        expect(card(14, 2).summary.lines).toEqual(['Finish within 30 pieces.']);
        expect(card(14).tiers.map((tier) => tier.text)).toEqual([
            'Trigger a chain of at least 3 waves', 'Clear + finish within 100 pieces', 'Clear + finish within 30 pieces',
        ]);
    });

    it('rests on the goal once every star is earned, and asks for a verified best', () => {
        expect(card(30, 3).summary).toEqual({
            kicker: 'All stars earned', headline: 'Trigger 10 cascades', lines: [], best: true,
        });
        ALL.forEach((id) => {
            expect(card(id, 3).summary.best, `orb ${id}`).toBe(true);
            expect(card(id, 2).summary.best, `orb ${id}`).toBe(false);
        });
    });

    it('previews a locked orb, names what opens it, and leads back to the orb that can be played', () => {
        const next = locked(31, 30);
        expect(next).toMatchObject({ state: 'locked', stateLabel: 'Locked' });
        expect(next.summary).toEqual({
            kicker: 'Goal preview',
            headline: 'Clear 4 Quads in 2:30',
            lines: ['Finish Nimbus Veil to unlock this orb.'],
            best: false,
        });
        expect(next.action).toEqual({
            kind: 'travel', label: 'Go to orb 30', title: 'Go to current orb 30 · Nimbus Veil', target: 30,
        });
        // Several orbs ahead: the immediate prerequisite, and separately the current orb.
        const far = locked(44, 30);
        expect(far.summary.lines).toEqual([
            `Finish ${level(43).name} to unlock this orb.`, 'Your current orb is 30 · Nimbus Veil.',
        ]);
        expect(far.action).toMatchObject({ kind: 'travel', label: 'Go to orb 30', target: 30 });
        // Without a current orb to name, the action still says where it leads.
        expect(card(44, 0, { unlocked: false }).action).toMatchObject({ kind: 'travel', label: 'Go to current orb', target: null });
    });

    it('always shows what changes the first move: reversed controls, rising rubble, a duel, play past the goal', () => {
        expect(card(51).summary.lines).toEqual(['Left and right controls are reversed.']);
        expect(card(51, 2).summary.lines).toEqual(['Left and right controls are reversed.']);
        expect(card(24).summary.lines).toEqual(['Rubble rows rise from below, faster as time goes on.']);
        // A duel: who, the win condition, and how knockouts are scored.
        expect(card(5).summary).toMatchObject({
            headline: 'Defeat Cinder · First to 3 knockouts',
            lines: ['Clear 2+ lines to attack. Rival top-outs score knockouts.'],
        });
        expect(card(5, 2).summary).toMatchObject({
            kicker: 'For three stars',
            headline: 'Win without a top-out',
            lines: ['Defeat Cinder · First to 3 knockouts.', 'Clear 2+ lines to attack. Rival top-outs score knockouts.'],
        });
        // A showcase's higher stars lie past its goal, and the card says the orb plays on.
        expect(card(32).summary.lines).toEqual(['Play on after the goal to earn more stars.']);
        expect(card(32, 1).summary).toMatchObject({
            headline: 'Trigger 18 cascades', lines: ['Play on after the goal to earn more stars.'],
        });
        expect(card(39).summary.lines).toEqual(['Keep going past the goal: every extra second counts toward your stars.']);
        expect(card(39, 1).summary.headline).toBe('Survive 3 minutes');
        // Two urgent rules fit; a replay says first that the orb plays on.
        expect(card(59).summary.lines).toEqual([
            'Rubble rows rise from below, faster as time goes on.', 'Play on after the goal to earn more stars.',
        ]);
        expect(card(59, 1).summary.lines).toEqual(['Trigger 14 cascades.', 'Play on after the goal to earn more stars.']);
    });

    it('gives an orb with nothing unusual its practical tip, never the scenery', () => {
        const grainfields = card(11);
        expect(getOdysseyOrbCardRules(level(11)).rules).toEqual([]);
        expect(grainfields.summary.lines).toEqual([level(11).metadata.tip]);
        ALL.forEach((id) => {
            const { description } = level(id).metadata;
            expect(words(card(id)), `orb ${id}`).not.toContain(description);
        });
    });
});

describe('the orb card’s Details', () => {
    it('lists the goal, then each star in the rail’s words with its bonuses spelled out', () => {
        expect(card(30, 2).tiers).toEqual([
            {
                tier: 1, text: 'Trigger 10 cascades', note: '', earned: true,
            },
            {
                tier: 2, text: 'Clear + 3-wave chain', note: '', earned: true,
            },
            {
                tier: 3, text: 'Two stars + either bonus', note: 'Reach a 4-wave chain or finish within 70 pieces.', earned: false,
            },
        ]);
        expect(card(1).tiers.map((tier) => tier.text)).toEqual([
            'Clear 20 lines', 'Finish by 1:25', 'Finish by 1:05 + no single-line clears',
        ]);
        expect(card(2).tiers.map((tier) => [tier.text, tier.note])).toEqual([
            ['Trigger 3 cascades', ''],
            ['Clear + either bonus', 'Reach a 3-wave chain or finish within 40 pieces.'],
            ['Clear + both bonuses', 'Reach a 3-wave chain and finish within 40 pieces.'],
        ]);
        expect(card(5).tiers.map((tier) => tier.text)).toEqual([
            'Defeat Cinder · First to 3 knockouts', 'Win with 0–1 top-outs', 'Win without a top-out',
        ]);
    });

    it('reads the rules from the orb as it is, whatever the orb before it shared', () => {
        // Murmuration follows no mirrored orb, Golden Convergence does not precede it: both say it.
        expect(card(53).rules).toEqual(['Left and right controls are reversed.', '20-row well · 3 rows to dig through.']);
        expect(card(51).rules).toEqual(['Left and right controls are reversed.']);
        // Urgent rules lead; the time limit is the goal's, not a rule of its own.
        expect(card(59).rules[0]).toMatch(/^Rubble rows rise from below/);
        expect(card(59).rules[1]).toBe('After the goal, keep playing for stars until you choose Finish orb or top out.');
        ALL.forEach((id) => {
            expect(card(id).rules.some((rule) => /^Reach the goal within/.test(rule)), `orb ${id}`).toBe(false);
        });
        expect(card(30).tip).toBe(level(30).metadata.tip);
    });
});

describe('the orb card across all sixty orbs', () => {
    it('answers every orb in every state, with one action', () => {
        ALL.forEach((id) => {
            [0, 1, 2, 3].forEach((stars) => {
                const model = card(id, stars);
                const label = `orb ${id} at ${stars}`;
                expect(model.summary.kicker, label).toBeTruthy();
                expect(model.summary.headline, label).toBeTruthy();
                expect(model.summary.lines.length, label).toBeLessThanOrEqual(2);
                model.summary.lines.forEach((line) => expect(line, label).toMatch(/[.!?]$/));
                expect(model.tiers, label).toHaveLength(3);
                expect(model.tiers.map((tier) => tier.earned), label).toEqual([stars >= 1, stars >= 2, stars >= 3]);
                expect(model.action, label).toMatchObject({ kind: 'play', label: stars ? 'Play again' : 'Play', target: id });
                expect(words(model), label).not.toMatch(/undefined|NaN|\.\.\.|\bnull\b/);
            });
            if (id > 1) {
                const shut = locked(id, 1);
                expect(shut.action.kind, `orb ${id}`).toBe('travel');
                expect(shut.summary.lines[0], `orb ${id}`).toBe(`Finish ${level(id - 1).name} to unlock this orb.`);
            }
        });
    });

    it('puts the time limit on the goal of every orb that has one, and nowhere else', () => {
        const limited = ALL.filter((id) => level(id).victory.failure?.type === 'time');
        expect(limited).toHaveLength(11);
        ALL.forEach((id) => {
            const { failure, primary } = level(id).victory;
            const goal = formatOdysseyMapObjective(primary);
            const expected = failure?.type === 'time' ? `${goal} in ${formatOdysseyClock(failure.value)}` : goal;
            expect(card(id).summary.headline, `orb ${id}`).toBe(expected);
            expect(card(id).tiers[0].text, `orb ${id}`).toBe(expected);
            expect(locked(id, 1).summary.headline, `orb ${id}`).toBe(expected);
        });
    });

    it('says a star deadline as "by", the exact second included, as the evaluator judges it', () => {
        // The evaluator awards the star at exactly the deadline.
        const ashen = level(1);
        const evaluator = new VictoryConditionEvaluator();
        Object.assign(evaluator.trackedMetrics, { lines: 20, time: ashen.stars.two.time });
        expect(evaluator.calculateStars(ashen.stars, null, [false])).toBe(2);
        evaluator.trackedMetrics.time = ashen.stars.two.time + 0.1;
        expect(evaluator.calculateStars(ashen.stars, null, [false])).toBe(1);
        ALL.forEach((id) => {
            [1, 2].forEach((index) => {
                const condition = level(id).stars[['one', 'two', 'three'][index]];
                const requirement = describeOdysseyStarRequirement(level(id), index, getOdysseyOrbCardRules(level(id)).limit);
                const text = [requirement.headline, ...requirement.lines].join(' ');
                expect(text, `orb ${id}`).not.toMatch(/\bunder\b/i);
                if (condition.time) {
                    expect(requirement.headline, `orb ${id}`).toContain(` by ${formatOdysseyClock(condition.time)}`);
                }
            });
        });
    });

    it('names every bonus a star counts, and joins a choice with "or" only', () => {
        ALL.forEach((id) => {
            const orb = level(id);
            const bonuses = orb.victory.bonuses || [];
            ['two', 'three'].forEach((tier, offset) => {
                const condition = orb.stars[tier];
                if (!condition?.bonuses) return;
                const model = card(id, offset + 1);
                const text = model.summary.lines.join(' ');
                const label = `orb ${id} ${tier}`;
                // Named, never left as a count.
                expect(text, label).not.toMatch(/\d bonus/);
                expect(model.tiers[offset + 1].text, label).not.toMatch(/\d bonus/);
                const kinds = new Set(bonuses.map((bonus) => bonus.type));
                if (bonuses.length === 2 && kinds.size === 2) {
                    const joiner = condition.bonuses === 1 ? ' or ' : ' and ';
                    const wrong = condition.bonuses === 1 ? ' and ' : ' or ';
                    const sentence = model.summary.lines[model.summary.lines.length - 1];
                    expect(sentence, label).toContain(joiner);
                    expect(sentence.replace(/^Also /, ''), label).not.toContain(wrong);
                    expect(model.tiers[offset + 1].text, label)
                        .toContain(condition.bonuses === 1 ? 'either bonus' : 'both bonuses');
                    expect(model.tiers[offset + 1].note, label).toContain(joiner);
                }
            });
        });
    });
});
