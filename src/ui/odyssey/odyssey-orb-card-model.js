/**
 * @fileoverview What the map's orb card says, from the orb's own rules and the save.
 *
 * The first view answers one question, and which one depends on where the player stands
 * (docs/ODYSSEY_ORB_CARD_REVIEW_2026-12-17.md):
 *
 *   - an open orb: its goal (with the time limit, when it has one) and what changes the first move;
 *   - a cleared orb short of a star: everything the next star asks for, in one attempt;
 *   - a cleared orb with every star: the goal again, and room for a verified best;
 *   - a locked orb: a preview of its goal, the orb that opens it, and the way back to play.
 *
 * Details adds the three star goals in the live rail's words (odyssey-hud-goals.js), with the
 * bonuses a star counts named beside it, and the orb's rules as they are now.
 *
 * Pure: nothing here judges an attempt (VictoryConditionEvaluator.js awards the stars) and nothing
 * touches the page. A star deadline reads "by 1:05" because the exact second still qualifies; the
 * orb's own limit reads "in 2:30" and is never mixed with it.
 */
import {
    describeOdysseyStarBonuses, formatOdysseyClock, formatOdysseyMapObjective, formatOdysseyStarCondition,
    getOdysseyChainTarget,
} from './objective-copy.js';
import { hudBonusText, hudStarGoal } from './odyssey-hud-goals.js';
import { getOdysseyOrbCardRules } from './odyssey-level-briefing.js';

const TIERS = Object.freeze(['one', 'two', 'three']);
const STAR_WORDS = Object.freeze(['one star', 'two stars', 'three stars']);
/** The star condition that carries the orb's own goal, by the goal's type. */
const GOAL_KEYS = Object.freeze({
    lines: 'lines', score: 'score', cascade: 'cascades', quads: 'quads', rubble: 'rubbleCleared',
});
/** A star's other requirements, as goals of their own. */
const PART_GOALS = Object.freeze({
    lines: 'lines', score: 'score', cascades: 'cascade', quads: 'quads', rubbleCleared: 'rubble',
});
/** How many first-move rules the first view carries before Details takes the rest. */
const SUMMARY_LINES = 2;
/** Bonuses of one kind are steps of one goal: a lower limit, or a higher count, covers the other. */
const BONUS_LIMITS = new Set(['pieces', 'time']);
const BONUS_COUNTS = new Set(['cascade', 'quad-count', 'max-cascade-depth', 'combo']);

function lowerFirst(text) {
    return text ? text[0].toLowerCase() + text.slice(1) : '';
}

function sentence(text) {
    if (!text) return '';
    return /[.!?]$/.test(text) ? text : `${text}.`;
}

/**
 * "A or b", "A, b and c": a choice or a set, never one worded as the other. A goal that is a
 * thing to avoid ("No single-line clears") is said as something to do, so the list reads as one.
 */
function joinGoals(goals, word) {
    const parts = goals.map((goal) => goal.replace(/^No (?=\S)/, 'Avoid '))
        .map((goal, index) => (index ? lowerFirst(goal) : goal));
    if (parts.length <= 2) return parts.join(` ${word} `);
    return `${parts.slice(0, -1).join(', ')} ${word} ${parts[parts.length - 1]}`;
}

function orbName(level) {
    return level?.pathLabel || level?.name || '';
}

/** The orb's goal, with its time limit beside it when failing the clock ends the attempt. */
function goalLine(level, limit) {
    const text = formatOdysseyMapObjective(level.victory?.primary);
    return limit ? `${text} in ${formatOdysseyClock(limit)}` : text;
}

/**
 * "Finish within 100 pieces" and "Finish within 30 pieces" are steps of one goal: any one of them
 * is the easiest and all of them is the hardest, so only that step is named. Other sets stay whole.
 */
function stepOfOneGoal(options, needed) {
    const [first] = options;
    const steps = options.length > 1 && options.every((bonus) => bonus?.type === first?.type
        && Number.isFinite(Number(bonus?.target)));
    if (!steps || (needed !== 1 && needed < options.length)) return options;
    const limit = BONUS_LIMITS.has(first.type);
    if (!limit && !BONUS_COUNTS.has(first.type)) return options;
    const byTarget = [...options].sort((left, right) => Number(left.target) - Number(right.target));
    // The easiest step is the highest limit or the lowest count; the hardest is the other end.
    const easiest = limit ? byTarget[byTarget.length - 1] : byTarget[0];
    const hardest = limit ? byTarget[0] : byTarget[byTarget.length - 1];
    return [needed >= options.length ? hardest : easiest];
}

/**
 * The bonuses a star counts, named: `short` for a row beside its other goals, `sentence` in
 * full. One bonus is simply named; two are "either" or "both", with the sentence to say which.
 */
function describeBonusAsk(level, condition) {
    if (!condition?.bonuses) return null;
    const asked = describeOdysseyStarBonuses(condition.bonuses, level.victory?.bonuses, condition);
    if (!asked) return { short: '', sentence: '', inline: true };
    const options = stepOfOneGoal(asked.options, asked.needed);
    const names = options.map(hudBonusText).filter(Boolean);
    // One step named for its whole set is the one thing left to do.
    const needed = options.length < asked.options.length ? 1 : asked.needed;
    if (!names.length || needed > names.length) {
        const count = condition.bonuses === 1 ? '1 bonus' : `${condition.bonuses} bonuses`;
        return { short: count, sentence: '', inline: true };
    }
    if (names.length === 1) return { short: lowerFirst(names[0]), sentence: sentence(names[0]), inline: true };
    if (needed >= names.length) {
        return {
            short: names.length === 2 ? 'both bonuses' : `all ${names.length} bonuses`,
            sentence: sentence(joinGoals(names, 'and')),
            inline: false,
        };
    }
    if (needed === 1) {
        return {
            short: names.length === 2 ? 'either bonus' : 'one bonus',
            sentence: sentence(joinGoals(names, 'or')),
            inline: false,
        };
    }
    return {
        short: `${needed} bonuses`,
        sentence: `${needed} of: ${names.map(lowerFirst).join(', ')}.`,
        inline: false,
    };
}

/** One of a star's other requirements as a goal: "Trigger 7 cascades", "Reach a 3-wave chain". */
function partGoal(key, value) {
    if (PART_GOALS[key]) return formatOdysseyMapObjective({ type: PART_GOALS[key], target: value });
    return formatOdysseyStarCondition({ [key]: value }, 1);
}

/**
 * Everything one star asks for, as an attempt has to meet it: the orb's goal at the star's own
 * target and deadline, then its other requirements, then the bonuses it counts.
 * @param {object} level the resolved orb
 * @param {number} index the star, from 0
 * @param {number|null} limit the orb's time limit in seconds
 * @returns {{ headline: string, lines: string[] }}
 */
export function describeOdysseyStarRequirement(level, index, limit = null) {
    const condition = level?.stars?.[TIERS[index]] || {};
    const primary = level?.victory?.primary || null;
    const { bonuses, time, ...rest } = condition;
    let headline;
    if (rest.frags != null) {
        // A duel's stars are how cleanly the match was won.
        headline = hudStarGoal(level, index);
        delete rest.frags;
        delete rest.maxDeaths;
    } else if (primary?.type === 'combo') {
        headline = formatOdysseyMapObjective({ ...primary, target: getOdysseyChainTarget(rest) || primary.target });
        delete rest.combo;
        delete rest.maxCascadeDepth;
    } else if (primary?.type === 'time') {
        headline = rest.survived != null && index > 0
            ? formatOdysseyStarCondition({ survived: rest.survived }, 1)
            : formatOdysseyMapObjective(primary);
        delete rest.survived;
    } else {
        const key = GOAL_KEYS[primary?.type];
        headline = formatOdysseyMapObjective(key && rest[key] != null ? { ...primary, target: rest[key] } : primary);
        if (key) delete rest[key];
    }
    if (time) headline += ` by ${formatOdysseyClock(time)}`;
    else if (limit) headline += ` in ${formatOdysseyClock(limit)}`;

    // The star's other requirements, in the order they were written.
    const others = [];
    let chain = getOdysseyChainTarget(rest);
    Object.entries(rest).forEach(([key, value]) => {
        if (key === 'combo' || key === 'maxCascadeDepth') {
            if (chain > 0) others.push(hudBonusText({ type: 'max-cascade-depth', target: chain }));
            chain = 0;
            return;
        }
        const goal = partGoal(key, value);
        if (goal && goal !== '...') others.push(goal);
    });
    const lines = others.length ? [sentence(joinGoals(others, 'and'))] : [];
    const ask = bonuses ? describeBonusAsk(level, condition) : null;
    if (ask?.sentence) lines.push(others.length ? `Also ${lowerFirst(ask.sentence)}` : ask.sentence);
    else if (ask?.short) lines.push(`Earn ${ask.short}.`);
    return { headline, lines };
}

/** The three star goals for Details: the goal itself, then each star in the rail's words. */
function describeTiers(level, stars, limit) {
    return TIERS.map((tier, index) => {
        const condition = level.stars?.[tier];
        if (!condition) return null;
        const ask = describeBonusAsk(level, condition);
        const named = hudStarGoal(level, index, () => (ask ? ask.short : null));
        // The first star is the goal; a first star that asked for more would say so after it.
        const more = index === 0 && Object.keys(condition).length > 1 ? ` · ${named}` : '';
        return {
            tier: index + 1,
            text: index === 0 ? `${goalLine(level, limit)}${more}` : named,
            note: ask && !ask.inline ? ask.sentence : '',
            earned: index < stars,
        };
    }).filter(Boolean);
}

/**
 * @typedef {object} OdysseyOrbCard
 * @property {'next'|'cleared'|'locked'} state
 * @property {string} stateLabel "Open", "Cleared" or "Locked"
 * @property {number} stars the stars in the save
 * @property {{ kicker: string, headline: string, lines: string[], best: boolean }} summary the
 *   first view; `best` asks the card for a verified best time when one exists
 * @property {{ kind: 'play'|'travel', label: string, title: string, target: number|null }} action
 * @property {Array<{ tier: number, text: string, note: string, earned: boolean }>} tiers
 * @property {string[]} rules the orb's rules as they are now, most urgent first
 * @property {string} tip
 */

/**
 * @param {object} options
 * @param {object} options.level the resolved presentation of the selected orb
 * @param {object|null} [options.completion] the saved completion, if any
 * @param {boolean} [options.unlocked] whether the orb can be played now
 * @param {object|null} [options.previousLevel] the orb before it, which opens it
 * @param {object|null} [options.currentLevel] the orb the journey waits on
 * @returns {OdysseyOrbCard|null}
 */
export function describeOdysseyOrbCard({
    level, completion = null, unlocked = false, previousLevel = null, currentLevel = null,
} = {}) {
    if (!level) return null;
    const stars = Math.max(0, Math.min(3, Math.floor(Number(completion?.stars) || 0)));
    let state = unlocked ? 'next' : 'locked';
    if (completion) state = 'cleared';
    const { limit, cues, rules } = getOdysseyOrbCardRules(level);
    const goal = goalLine(level, limit);
    const tiers = describeTiers(level, stars, limit);
    const tip = level.metadata?.tip || '';

    let summary;
    let action = {
        kind: 'play', label: completion ? 'Play again' : 'Play', title: '', target: Number(level.id),
    };
    if (state === 'locked') {
        const opener = orbName(previousLevel) || `orb ${Number(level.id) - 1}`;
        const lines = [`Finish ${opener} to unlock this orb.`];
        const current = currentLevel && Number(currentLevel.id) !== Number(previousLevel?.id) ? currentLevel : null;
        if (current) lines.push(`Your current orb is ${current.id} · ${orbName(current)}.`);
        summary = {
            kicker: 'Goal preview', headline: goal, lines, best: false,
        };
        const target = Number(currentLevel?.id);
        const known = Number.isFinite(target);
        action = {
            kind: 'travel',
            label: known ? `Go to orb ${target}` : 'Go to current orb',
            title: known ? `Go to current orb ${target} · ${orbName(currentLevel)}` : 'Go to current orb',
            target: known ? target : null,
        };
    } else if (state === 'next') {
        // What changes the first move; an orb with nothing unusual gets its practical tip.
        const lines = cues.length ? cues.slice(0, SUMMARY_LINES) : [rules[0] || tip].filter(Boolean);
        summary = {
            kicker: 'Goal', headline: goal, lines, best: false,
        };
    } else if (stars >= tiers.length) {
        summary = {
            kicker: 'All stars earned', headline: goal, lines: cues.slice(0, 1), best: true,
        };
    } else {
        const requirement = describeOdysseyStarRequirement(level, stars, limit);
        const lines = [...requirement.lines];
        // A duel's star is how the match is won; the match itself still wants saying.
        if (level.mechanics?.versus) lines.unshift(sentence(formatOdysseyMapObjective(level.victory?.primary)));
        // A showcase's higher stars lie past its goal: that it plays on is said first.
        const order = level.victoryLapPolicy === 'showcase' ? [...cues].reverse() : cues;
        order.forEach((cue) => { if (lines.length < SUMMARY_LINES) lines.push(cue); });
        summary = {
            kicker: `For ${STAR_WORDS[stars] || 'the next star'}`, headline: requirement.headline, lines, best: false,
        };
    }

    return {
        state,
        stateLabel: { next: 'Open', cleared: 'Cleared', locked: 'Locked' }[state],
        stars,
        summary,
        action,
        tiers,
        rules,
        tip,
    };
}
