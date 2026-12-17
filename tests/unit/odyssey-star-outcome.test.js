import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { LEVEL_CONFIGS, getLevelById } from '../../src/core/odyssey/data/levels.js';
import {
    describeOdysseyStarOutcome, formatOdysseyBonusObjective, formatOdysseyNextStar, formatOdysseyStarCondition,
} from '../../src/ui/odyssey/objective-copy.js';
import { createOdysseyGoalBreakdown, createOdysseyStarNotes } from '../../src/ui/odyssey/odyssey-star-notes.js';
import { describeOdysseyOrbOutcome } from '../../src/ui/odyssey/odyssey-outcome-goals.js';
import { ODYSSEY_STAR_SVG } from '../../src/ui/odyssey/odyssey-orb-art.js';
import { describeOdysseyOrbKind, renderOdysseyLevelPanel } from '../../src/ui/odyssey/odyssey-level-panel.js';
import { getOdysseyLevelBriefing, getOdysseyOrbCardRules } from '../../src/ui/odyssey/odyssey-level-briefing.js';

const PANEL_IDS = [
    'level-panel-kind', 'level-panel-number', 'level-panel-name', 'level-panel-chapter',
    'level-panel-description', 'level-panel-stars', 'level-panel-kicker', 'level-panel-goal', 'level-panel-notes',
    'level-panel-star-goals-label', 'level-panel-star-goals', 'level-panel-rules-label', 'level-panel-rules',
    'level-panel-tip', 'level-panel-play-btn', 'level-panel-travel-btn',
];

function createNode(tagName = 'div', { withDataset = true } = {}) {
    const node = {
        tagName,
        textContent: '',
        className: '',
        hidden: false,
        disabled: false,
        children: [],
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = String(value); },
        appendChild(child) { this.children.push(child); return child; },
        replaceChildren(...children) { this.children = children; },
    };
    if (withDataset) node.dataset = {};
    return node;
}

function createPanelDocument() {
    const nodes = new Map(PANEL_IDS.map((id) => [id, createNode(id.endsWith('btn') ? 'button' : 'div')]));
    return {
        nodes,
        getElementById: (id) => nodes.get(id) || null,
        createElement: (tagName) => createNode(tagName),
    };
}

const texts = (node) => node.children.map((child) => child.textContent);
// A star goal is its tier's stars (here "2 stars" in words, with no document to draw them) and its words.
const goalTexts = (node) => node.children.map((item) => item.children.map((part) => part.textContent).join(' '));

describe('Odyssey star outcome: why an attempt earned the stars it did', () => {
    it('marks earned tiers from the engine count and names the next star’s shortfall in the player’s numbers', () => {
        const outcome = describeOdysseyStarOutcome(getLevelById(1), {
            stars: 2, lines: 23, time: 80, bonuses: [false],
        });
        expect(outcome.stars).toBe(2);
        expect(outcome.tiers.map((tier) => tier.earned)).toEqual([true, true, false]);
        expect(outcome.tiers.map((tier) => tier.label)).toEqual([
            'Clear the orb', '20 lines + Under 1:25', '20 lines + Under 1:05 + No single-line clears',
        ]);
        expect(outcome.next.tier).toBe('three');
        // A named bonus says what it needs, so it carries no "you:" count.
        expect(outcome.next.missed.map((part) => [part.key, part.actual])).toEqual([
            ['time', '1:20'], ['bonuses', ''],
        ]);
        expect(formatOdysseyNextStar(outcome)).toBe('Next star: Under 1:05 (you: 1:20) · No single-line clears');
    });

    it('says so when every star is earned, and never invents a shortfall from numbers it was not given', () => {
        expect(formatOdysseyNextStar(describeOdysseyStarOutcome(getLevelById(1), { stars: 3 })))
            .toBe('All three stars earned.');
        const partial = describeOdysseyStarOutcome(getLevelById(1), { stars: 1 });
        expect(partial.next.tier).toBe('two');
        expect(partial.next.missed).toEqual([]);
        expect(partial.next.parts.map((part) => part.met)).toEqual([null, null]);
        expect(formatOdysseyNextStar(partial)).toBe('Next star: 20 lines + Under 1:25.');
        expect(formatOdysseyNextStar(describeOdysseyStarOutcome({ stars: {} }, { stars: 1 }))).toBeNull();
        expect(formatOdysseyNextStar(null)).toBeNull();
    });

    it('reads a chain requirement once, whichever keys spell it, against the deepest chain reached', () => {
        const level = {
            stars: {
                one: { cascades: 3 },
                two: { cascades: 3, maxCascadeDepth: 2 },
                three: { cascades: 3, combo: 6, maxCascadeDepth: 6 },
            },
        };
        const outcome = describeOdysseyStarOutcome(level, {
            stars: 2, cascades: 5, maxCascadeDepth: 4, combo: 3,
        });
        expect(outcome.tiers[2].parts.map((part) => part.label)).toEqual(['3+ cascades', '6-wave chain']);
        expect(formatOdysseyNextStar(outcome)).toBe('Next star: 6-wave chain (you: 4-wave chain)');
    });

    it('explains duel stars through knockouts and top-outs from the duel result', () => {
        const outcome = describeOdysseyStarOutcome(getLevelById(5), {
            stars: 2, duel: { playerFrags: 3, botFrags: 1, deaths: 1 },
        });
        expect(outcome.tiers.map((tier) => tier.label)).toEqual([
            'Win the match', 'Win the match + At most 1 top-out', 'Win the match + No top-outs',
        ]);
        expect(formatOdysseyNextStar(outcome)).toBe('Next star: No top-outs (you: 1 top-out)');
    });

    it('phrases a mastery orb’s next step in its own units', () => {
        const outcome = describeOdysseyStarOutcome(getLevelById(49), {
            stars: 1, score: 40000, quads: 3, maxCascadeDepth: 2,
        });
        expect(formatOdysseyNextStar(outcome)).toBe('Next star: 4+ Quads (you: 3 Quads)');
    });

    it('describes every campaign tier with a readable label and no duplicated requirement', () => {
        for (const level of LEVEL_CONFIGS) {
            const outcome = describeOdysseyStarOutcome(level, { stars: 0 });
            expect(outcome.tiers, level.id).toHaveLength(3);
            for (const tier of outcome.tiers) {
                expect(tier.label, `${level.id}:${tier.tier}`).not.toMatch(/^\.\.\.$|undefined|NaN/);
                expect(tier.label).toBe(formatOdysseyStarCondition(
                    level.stars[tier.tier],
                    tier.index,
                    level.victory?.bonuses,
                ));
                // A star that asks for a bonus names it (audit 2026-10-18).
                expect(tier.label, `${level.id}:${tier.tier}`).not.toMatch(/Get bonus/);
                const labels = tier.parts.map((part) => part.label);
                expect(new Set(labels).size, `${level.id}:${tier.tier}`).toBe(labels.length);
                expect(labels.every(Boolean)).toBe(true);
            }
        }
    });
});

describe('Odyssey bonus goals and the stars that ask for them', () => {
    it('names each bonus goal from its own numbers, the same way on every orb', () => {
        expect(formatOdysseyBonusObjective({ type: 'quad-count', target: 1, description: 'stale' })).toBe('Clear 1 Quad');
        expect(formatOdysseyBonusObjective({ type: 'quad-count', target: 6 })).toBe('Clear 6 Quads');
        expect(formatOdysseyBonusObjective({ type: 'cascade', target: 8 })).toBe('Trigger 8 cascades');
        expect(formatOdysseyBonusObjective({ type: 'no-singles', description: 'Clear no single lines' }))
            .toBe('No single-line clears');
        expect(formatOdysseyBonusObjective({ type: 'time', target: 45 })).toBe('Finish in under 45 seconds');
        expect(formatOdysseyBonusObjective({ type: 'time', target: 60 })).toBe('Finish in under 1 minute');
        expect(formatOdysseyBonusObjective({ type: 'time', target: 90 })).toBe('Finish in under 1:30');
        expect(formatOdysseyBonusObjective({ type: 'time', target: 120 })).toBe('Finish in under 2 minutes');
        expect(formatOdysseyBonusObjective({ type: 'max-cascade-depth', target: 4 }))
            .toBe('Trigger a chain of at least 4 waves');
        expect(formatOdysseyBonusObjective({ type: 'no-top-out' })).toBe('Never top out');
        expect(formatOdysseyBonusObjective({ type: 'pieces', target: 80 })).toBe('Finish within 80 pieces');
        expect(formatOdysseyBonusObjective({ type: 'unknown', description: 'Authored words' })).toBe('Authored words');
    });

    it('never names a bonus the star\'s other goals already guarantee', () => {
        const quadBonus = [{ type: 'no-singles' }, { type: 'quad-count', target: 6 }];
        expect(formatOdysseyStarCondition({ lines: 45, quads: 6, bonuses: 2 }, 2, quadBonus))
            .toBe('45 lines + 6+ Quads + No single-line clears');
        const cascadeBonus = [{ type: 'cascade', target: 3 }, { type: 'no-singles' }];
        expect(formatOdysseyStarCondition({ lines: 40, cascades: 3, bonuses: 1 }, 2, cascadeBonus))
            .toBe('40 lines + 3+ cascades');
        expect(formatOdysseyStarCondition({ lines: 40, cascades: 2, bonuses: 1 }, 2, cascadeBonus))
            .toBe('40 lines + 2+ cascades + One of: Trigger 3 cascades, No single-line clears');
        expect(formatOdysseyStarCondition({ lines: 20, quads: 1 }, 1)).toBe('20 lines + 1 Quad');
    });

    it('explains the next star from the goals it names, judging each bonus by its own result', () => {
        const level = {
            stars: {
                one: { lines: 45 },
                two: { lines: 45, quads: 4 },
                three: { lines: 45, quads: 6, bonuses: 2 },
            },
            victory: { bonuses: [{ type: 'no-singles' }, { type: 'quad-count', target: 6 }] },
        };
        // No singles were cleared; the missing piece is the Quads, which its own goal reports.
        const short = describeOdysseyStarOutcome(level, {
            stars: 2, lines: 45, quads: 4, bonuses: [true, false],
        });
        expect(short.next.missed.map((part) => part.key)).toEqual(['quads']);
        expect(formatOdysseyNextStar(short)).toBe('Next star: 6+ Quads (you: 4 Quads)');
        const singles = describeOdysseyStarOutcome(level, {
            stars: 2, lines: 45, quads: 6, bonuses: [false, true],
        });
        expect(formatOdysseyNextStar(singles)).toBe('Next star: No single-line clears');
        const guaranteed = describeOdysseyStarOutcome({
            stars: { one: { lines: 40 }, two: { lines: 40, cascades: 3, bonuses: 1 } },
            victory: { bonuses: [{ type: 'cascade', target: 3 }, { type: 'no-singles' }] },
        }, {
            stars: 1, lines: 40, cascades: 2, bonuses: [false, false],
        });
        expect(guaranteed.next.parts.map((part) => part.key)).toEqual(['lines', 'cascades']);
        expect(formatOdysseyNextStar(guaranteed)).toBe('Next star: 3+ cascades (you: 2 cascades)');
    });
});

describe('Odyssey outcome sheets: the ceremony notes and the results breakdown', () => {
    beforeEach(() => {
        vi.stubGlobal('document', { createElement: (tagName) => createNode(tagName) });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    // Nimbus Veil's first clear at two stars, as the evaluator recorded it.
    const firstClear = {
        stars: 2,
        previousBestStars: null,
        bestStars: 2,
        cascades: 10,
        maxCascadeDepth: 3,
        combo: 3,
        piecesPlaced: 85,
        bonuses: [false, false],
    };
    const outcome = (results) => describeOdysseyOrbOutcome(getLevelById(30), results);

    it("says what the clear did to the save, then the next star in the attempt's figures, all read", () => {
        const notes = createOdysseyStarNotes(outcome(firstClear), { className: 'ody-flow__star-notes' });
        expect(notes.node.className).toBe('ody-flow__star-notes');
        expect(notes.node.children.map((node) => [node.tagName, node.className, node.textContent])).toEqual([
            ['p', 'ody-flow__star-notes__change', 'First clear'],
            ['p', 'ody-flow__star-notes__next',
                'Next star: Reach a 4-wave chain (you: 3) or Finish within 70 pieces (you: 85)'],
        ]);
        expect(notes.node.children[0].dataset.change).toBe('first');
        expect(notes.node.children[1].dataset.next).toBe('star');
        // Both lines are read, so both count toward the ceremony's reading time.
        expect(notes.words).toEqual(texts(notes.node));
    });

    it('closes on the full set, keeps to the best on a weaker replay, and tolerates a DOM stub without dataset', () => {
        const better = createOdysseyStarNotes(outcome({
            ...firstClear, stars: 3, previousBestStars: 2, bestStars: 3, maxCascadeDepth: 4, bonuses: [true, false],
        }));
        expect(better.node.className).toBe('ody-star-notes');
        expect(texts(better.node)).toEqual(['New best: 3 stars (was 2)', 'All three stars earned.']);
        expect(better.node.children[1].dataset.next).toBe('complete');
        const weaker = createOdysseyStarNotes(outcome({
            ...firstClear, stars: 1, previousBestStars: 3, bestStars: 3, maxCascadeDepth: 2, combo: 2,
        }));
        expect(texts(weaker.node)).toEqual(['Your best stays 3 stars']);
        expect(createOdysseyStarNotes(null)).toBeNull();
        expect(createOdysseyStarNotes({ change: null, nextText: null })).toBeNull();
        vi.stubGlobal('document', { createElement: (tagName) => createNode(tagName, { withDataset: false }) });
        expect(texts(createOdysseyStarNotes(outcome(firstClear)).node)[0]).toBe('First clear');
    });

    it("lists every goal on the results sheet in the HUD's words and order, earned or missed, with figures", () => {
        const breakdown = createOdysseyGoalBreakdown(outcome(firstClear));
        expect(breakdown.className).toBe('sb-ody-goals');
        expect(breakdown.ariaLabel).toBe('Goals this attempt');
        const [starLabel, stars, bonusLabel, bonuses] = breakdown.children;
        expect([starLabel.textContent, bonusLabel.textContent]).toEqual(['Star goals', 'Earn either bonus']);
        expect(stars.tagName).toBe('ol');
        expect(stars.children.map((row) => row.dataset.state)).toEqual(['earned', 'earned', 'missed']);
        expect(stars.children.map((row) => row.ariaLabel)).toEqual([
            '1 star: Clear the orb. Earned.',
            '2 stars: Clear + 3-wave chain. Earned.',
            '3 stars: Two stars + 1 bonus. Missed. No bonus earned.',
        ]);
        // Odyssey's one star leads each row, gold once earned, as on the HUD's star rows.
        expect(stars.children.map((row) => row.children[0].className)).toEqual([
            'sb-ody-goals__mark sb-ody-star is-earned',
            'sb-ody-goals__mark sb-ody-star is-earned',
            'sb-ody-goals__mark sb-ody-star',
        ]);
        expect(stars.children[2].children[0].innerHTML).toBe(ODYSSEY_STAR_SVG);
        expect(texts(stars.children[2].children[2])).toEqual(['Two stars + 1 bonus', 'No bonus earned']);
        expect(stars.children[2].children[3].textContent).toBe('Missed');
        expect(bonuses.className).toBe('sb-ody-goals__list sb-ody-goals__list--bonus');
        expect(bonuses.children.map((row) => row.ariaLabel)).toEqual([
            'Reach a 4-wave chain. Missed. You: 3',
            'Finish within 70 pieces. Missed. You: 85',
        ]);
    });

    it('ticks an achieved bonus as the HUD does, and leaves out what it cannot know', () => {
        const achieved = createOdysseyGoalBreakdown(outcome({
            ...firstClear, stars: 3, previousBestStars: 2, maxCascadeDepth: 4, bonuses: [true, false],
        })).children[3].children[0];
        expect(achieved.className).toBe('sb-ody-goals__row is-earned');
        expect(achieved.dataset.state).toBe('earned');
        expect(achieved.children[0].innerHTML).toContain('<svg');
        expect(achieved.children[2].textContent).toBe('Achieved');
        expect(achieved.ariaLabel).toBe('Reach a 4-wave chain. Achieved. You: 4');
        // No recorded flags or figures: the goal alone, with no verdict.
        const unknown = createOdysseyGoalBreakdown(outcome({ stars: 1 })).children[3].children;
        expect(unknown.map((row) => row.dataset.state)).toEqual(['unknown', 'unknown']);
        expect(unknown[0].children).toHaveLength(2);
        expect(unknown[0].ariaLabel).toBe('Reach a 4-wave chain');
        // A duel has no bonus goals: its stars only.
        expect(createOdysseyGoalBreakdown(describeOdysseyOrbOutcome(getLevelById(5), { stars: 1 })).children)
            .toHaveLength(2);
        expect(createOdysseyGoalBreakdown(null)).toBeNull();
    });
});

describe('Odyssey map orb panel', () => {
    it('marks rival duels, chapter bosses and showcases, and nothing else', () => {
        expect(describeOdysseyOrbKind(getLevelById(5))).toEqual({ id: 'rival', label: 'Rival duel · Cinder' });
        expect(describeOdysseyOrbKind(getLevelById(4))).toEqual({ id: 'boss', label: 'Chapter boss' });
        // One boss per chapter (audit 2026-10-18): chapter 5 tags 32 and 33, and its boss is 33.
        expect(describeOdysseyOrbKind(getLevelById(33))).toEqual({ id: 'boss', label: 'Chapter boss' });
        expect(describeOdysseyOrbKind(getLevelById(32))).toEqual({ id: 'showcase', label: 'Showcase' });
        expect(describeOdysseyOrbKind(getLevelById(47))).toEqual({ id: 'boss', label: 'Chapter boss · Showcase' });
        // Chapter 8 tags none: its hardest solo orb wears the crown.
        expect(describeOdysseyOrbKind(getLevelById(59))).toEqual({ id: 'boss', label: 'Chapter boss · Showcase' });
        expect(describeOdysseyOrbKind(getLevelById(2))).toBeNull();
        expect(describeOdysseyOrbKind(null)).toBeNull();
    });

    it('previews a locked rival duel: goal, star goals, its rules as they are, and what opens it', () => {
        const doc = createPanelDocument();
        const level = getLevelById(5);
        renderOdysseyLevelPanel({
            level, previousLevel: getLevelById(4), unlocked: false, chapterName: 'Earth Core',
        }, doc);
        const text = (id) => doc.nodes.get(id).textContent;
        expect(text('level-panel-kind')).toBe('Rival duel · Cinder');
        expect(doc.nodes.get('level-panel-kind').hidden).toBe(false);
        expect(doc.nodes.get('level-panel-kind').dataset.kind).toBe('rival');
        expect(text('level-panel-number')).toBe('Orb 5');
        expect(text('level-panel-name')).toBe(level.name);
        expect(text('level-panel-chapter')).toBe('Chapter 1: Earth Core');
        expect(text('level-panel-description')).toBe(level.metadata.description);
        expect(text('level-panel-stars')).toBe('0 of 3 stars');
        expect(doc.nodes.get('level-panel-stars').dataset.earned).toBe('false');
        expect(text('level-panel-kicker')).toBe('Goal preview');
        expect(text('level-panel-goal')).toBe('Defeat Cinder · First to 3 knockouts');
        expect(texts(doc.nodes.get('level-panel-notes'))).toEqual([`Finish ${getLevelById(4).name} to unlock this orb.`]);
        // The rail's words for a duel's stars: how cleanly the match is won.
        expect(goalTexts(doc.nodes.get('level-panel-star-goals'))).toEqual([
            '1 star Defeat Cinder · First to 3 knockouts', '2 stars Win with 0–1 top-outs', '3 stars Win without a top-out',
        ]);
        // The duel's rules as they are now, not as a change from the orb before: a revisit reads the same.
        expect(texts(doc.nodes.get('level-panel-rules'))).toEqual(getOdysseyOrbCardRules(level).rules);
        expect(texts(doc.nodes.get('level-panel-rules'))).toEqual(getOdysseyLevelBriefing(level).rules);
        expect(doc.nodes.get('level-panel-rules').hidden).toBe(false);
        expect(text('level-panel-tip')).toBe(level.metadata.tip);
        // Play is away while the orb is shut; the action is the way back to play.
        expect(doc.nodes.get('level-panel-play-btn')).toMatchObject({ disabled: true, hidden: true, textContent: 'Locked' });
        expect(doc.nodes.get('level-panel-travel-btn')).toMatchObject({ hidden: false, textContent: 'Go to current orb' });
    });

    it('shows earned stars, a replay button and the full rules when there is no orb before', () => {
        const doc = createPanelDocument();
        const level = getLevelById(1);
        renderOdysseyLevelPanel({
            level, previousLevel: null, completion: { stars: 2 }, unlocked: true, chapterName: 'Earth Core',
        }, doc);
        const node = (id) => doc.nodes.get(id);
        expect(node('level-panel-kind').hidden).toBe(true);
        expect(node('level-panel-stars').textContent).toBe('2 of 3 stars');
        expect(node('level-panel-stars').dataset.earned).toBe('true');
        expect(node('level-panel-stars').ariaLabel).toBe('2 of 3 stars earned');
        expect(node('level-panel-stars').attributes['aria-label']).toBe('2 of 3 stars earned');
        // Two stars in the save: the first view is the third, whole, as one attempt must meet it.
        expect(node('level-panel-kicker').textContent).toBe('For three stars');
        expect(node('level-panel-goal').textContent).toBe('Clear 20 lines by 1:05');
        expect(texts(node('level-panel-notes'))).toEqual(['No single-line clears.']);
        // "by": the star's exact second still qualifies (VictoryConditionEvaluator.js).
        expect(goalTexts(node('level-panel-star-goals'))).toEqual([
            '1 star Clear 20 lines', '2 stars Finish by 1:25', '3 stars Finish by 1:05 + no single-line clears',
        ]);
        expect(texts(node('level-panel-rules'))).toEqual(getOdysseyLevelBriefing(level).rules);
        expect(node('level-panel-play-btn')).toMatchObject({ disabled: false, hidden: false, textContent: 'Play again' });
        expect(node('level-panel-travel-btn').hidden).toBe(true);
    });

    it('hides empty sections, offers Play for an open unplayed orb, and survives a panel without the new nodes', () => {
        const doc = createPanelDocument();
        // Grainfields changes no rule: with no tip either, the goal stands alone.
        const level = structuredClone(getLevelById(11));
        delete level.metadata.tip;
        renderOdysseyLevelPanel({
            level, previousLevel: getLevelById(10), unlocked: true,
        }, doc);
        expect(doc.nodes.get('level-panel-tip').hidden).toBe(true);
        expect(doc.nodes.get('level-panel-rules').hidden).toBe(true);
        expect(doc.nodes.get('level-panel-rules-label').hidden).toBe(true);
        expect(doc.nodes.get('level-panel-notes').hidden).toBe(true);
        expect(doc.nodes.get('level-panel-goal').textContent).toBe('Clear 26 lines');
        expect(doc.nodes.get('level-panel-chapter').textContent).toBe('Chapter 3');
        expect(doc.nodes.get('level-panel-play-btn')).toMatchObject({ disabled: false, textContent: 'Play' });

        const sparse = { getElementById: () => null, createElement: (tagName) => createNode(tagName) };
        expect(() => renderOdysseyLevelPanel({ level, unlocked: true }, sparse)).not.toThrow();
        expect(() => renderOdysseyLevelPanel({ level: null }, doc)).not.toThrow();
    });
});
