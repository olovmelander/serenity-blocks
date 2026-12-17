/**
 * @fileoverview What a cleared orb earned, what it missed and what is left, for the sheets a
 * clear ends on (the completion ceremony and the results sheet).
 *
 * The goals are named in the live HUD's words and order (odyssey-hud-goals.js): the three star
 * goals, then the bonus goals, so every line is one the player read beside the well. Each goal
 * is measured with the attempt's own numbers. The evaluator's recorded result is the truth
 * (`results.stars`, `results.bonuses`): nothing here judges a goal again, and a figure is shown,
 * never used to award. The save's best before this clear (`results.previousBestStars`, written
 * by odyssey-completion.js) says whether the clear was a first, a new best or a match, and the
 * next star is the first one the save still lacks.
 */
import { describeOdysseyStarOutcome, formatOdysseyClock, formatOdysseyStarCondition } from './objective-copy.js';
import { hudBonusHeading, hudBonusText, hudStarGoal } from './odyssey-hud-goals.js';

/** A reported number, or null when the attempt never reported it. */
function reading(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function starCount(value) {
    return Math.max(0, Math.min(3, Math.floor(Number(value) || 0)));
}

function starsText(count) {
    return count === 1 ? '1 star' : `${count} stars`;
}

function plural(amount, singular, pluralForm = `${singular}s`) {
    return `${amount.toLocaleString()} ${amount === 1 ? singular : pluralForm}`;
}

/** Every deadline the orb's stars and bonuses set, in seconds. */
function deadlinesOf(level, bonus = null) {
    const deadlines = Object.values(level?.stars || {}).map((tier) => Number(tier?.time));
    [...(level?.victory?.bonuses || []), bonus].forEach((entry) => {
        if (entry?.type === 'time') deadlines.push(Number(entry.target));
    });
    return deadlines.filter(Number.isFinite);
}

/**
 * The attempt's finish time. Whole seconds can read the same as a deadline it missed ("1:25"
 * against "by 1:25"), so a time inside a deadline's second keeps its tenth everywhere: 1:25.4.
 */
function finishClock(seconds, deadlines) {
    const whole = formatOdysseyClock(seconds);
    const close = deadlines.some((deadline) => seconds > deadline && Math.floor(seconds) === Math.floor(deadline));
    if (!close) return whole;
    const tenths = Math.min(9, Math.max(1, Math.ceil((seconds - Math.floor(seconds)) * 10 - 1e-9)));
    return `${whole}.${tenths}`;
}

function chainOf(results) {
    const readings = [results.maxCascadeDepth, results.combo, results.maxCombo]
        .map(reading).filter((value) => value !== null);
    return readings.length ? Math.max(...readings) : null;
}

function bonusFlag(flags, index) {
    if (!flags) return null;
    const flag = flags[index];
    return flag === true || flag?.earned === true;
}

/**
 * What the attempt did toward a bonus, as a figure the goal's own words give a unit to.
 * @param {object} bonus the orb's bonus goal
 * @param {object} [results] the recorded result
 * @param {object} [level] the orb, whose other deadlines decide how a finish time is written
 */
export function formatOdysseyBonusActual(bonus, results = {}, level = null) {
    let value = null;
    switch (bonus?.type) {
    case 'max-cascade-depth': value = reading(results.maxCascadeDepth); break;
    case 'combo': value = reading(results.combo ?? results.maxCombo); break;
    case 'quad-count': value = reading(results.quads); break;
    case 'cascade': value = reading(results.cascades); break;
    case 'pieces': value = reading(results.piecesPlaced); break;
    case 'no-singles': value = reading(results.singles); break;
    case 'time': {
        const time = reading(results.time);
        return time === null ? '' : finishClock(time, deadlinesOf(level, bonus));
    }
    default: return '';
    }
    return value === null ? '' : value.toLocaleString();
}

/** The figure a star part was measured by, as a plain number its goal's words give a unit to. */
function partFigure(key, results, level) {
    const duel = results.duel || {};
    const figure = {
        lines: reading(results.lines),
        score: reading(results.score),
        cascades: reading(results.cascades),
        quads: reading(results.quads),
        rubbleCleared: reading(results.rubbleCleared),
        maxCascadeDepth: chainOf(results),
        time: reading(results.time),
        survived: reading(results.time),
        maxDeaths: reading(duel.deaths ?? results.deaths),
        frags: reading(duel.playerFrags ?? results.frags),
    }[key];
    if (figure === null || figure === undefined) return null;
    if (key === 'time') return { figure, text: finishClock(figure, deadlinesOf(level)) };
    if (key === 'survived') return { figure, text: formatOdysseyClock(figure) };
    return { figure, text: figure.toLocaleString() };
}

/** A star part as the HUD's star rows word it: "Finish by 1:25", "4-wave chain", "18+ cascades". */
function partGoal(key, value) {
    if (key === 'time') return `Finish by ${formatOdysseyClock(value)}`;
    if (key === 'maxDeaths') {
        if (value === 0) return 'Win without a top-out';
        return value === 1 ? 'Win with 0–1 top-outs' : `Win with ≤ ${value} top-outs`;
    }
    return formatOdysseyStarCondition({ [key]: value }, 1);
}

/** What the attempt reached on a part, in that part's unit: "3-wave chain", "1:41", "22 cascades". */
function partMeasured(key, results, level) {
    const measured = partFigure(key, results, level);
    if (!measured) return '';
    const { figure, text } = measured;
    switch (key) {
    case 'lines': return plural(figure, 'line');
    case 'score': return `${text} pts`;
    case 'cascades': return plural(figure, 'cascade');
    case 'quads': return plural(figure, 'Quad');
    case 'rubbleCleared': return plural(figure, 'rubble row');
    case 'maxCascadeDepth': return `${text}-wave chain`;
    case 'maxDeaths': return plural(figure, 'top-out');
    case 'frags': return plural(figure, 'knockout');
    default: return text;
    }
}

/**
 * The bonuses a star still wants, each with the attempt's figure: one named bonus alone, a
 * choice joined by "or", all of them by "and".
 */
function openBonuses(needed, level, results) {
    const list = level?.victory?.bonuses || [];
    const flags = Array.isArray(results.bonuses) ? results.bonuses : null;
    const earned = flags ? list.filter((bonus, index) => bonusFlag(flags, index)).length : 0;
    const remaining = Math.max(0, needed - earned);
    const open = list.filter((bonus, index) => !bonusFlag(flags, index)).map((bonus) => {
        const actual = formatOdysseyBonusActual(bonus, results, level);
        return `${hudBonusText(bonus)}${actual ? ` (you: ${actual})` : ''}`;
    }).filter(Boolean);
    if (!open.length || remaining === 0) return remaining ? plural(remaining, 'more bonus', 'more bonuses') : '';
    if (remaining >= open.length) return open.join(' and ');
    if (remaining === 1) return open.join(' or ');
    return `${remaining} of: ${open.join(', ')}`;
}

function bonusTally(needed, level, results) {
    const list = level?.victory?.bonuses || [];
    if (!Array.isArray(results.bonuses)) return '';
    const earned = list.filter((bonus, index) => bonusFlag(results.bonuses, index)).length;
    if (earned === 0) return needed === 1 ? 'No bonus earned' : 'No bonuses earned';
    return `${earned} of ${plural(needed, 'bonus', 'bonuses')} earned`;
}

/**
 * @typedef {object} OdysseyOrbOutcome
 * @property {number} stars the attempt's stars, as the evaluator recorded them
 * @property {?number|undefined} previousBest the save's best before this clear: null on a first
 *   clear, undefined when the save is not known (an unranked session)
 * @property {number} best the save's best now
 * @property {{kind: 'first'|'improved'|'matched'|'kept', text: string}|null} change
 * @property {Array<{index: number, rank: number, goal: string, earned: boolean, detail: string}>} starRows
 * @property {?string} bonusHeading
 * @property {Array<{index: number, text: string, earned: ?boolean, actual: string}>} bonusRows
 * @property {{index: number, goal: string, missing: string[], text: string}|null} next the first
 *   star the save still lacks and what this attempt was short of it
 * @property {boolean} complete every star is in the save
 * @property {?string} nextText the one line the ceremony shows about the next star
 */

/**
 * Describe a cleared orb's goals for its outcome sheets.
 * @param {object} level the orb's resolved config
 * @param {object} results the recorded result (stars, bonuses, metrics, previousBestStars)
 * @returns {OdysseyOrbOutcome|null}
 */
export function describeOdysseyOrbOutcome(level, results) {
    if (!level?.stars || !results) return null;
    const stars = starCount(results.stars);
    const outcome = describeOdysseyStarOutcome(level, results);
    if (!outcome.tiers.length) return null;
    const tierCount = outcome.tiers.length;

    // Unknown (an unranked session saves nothing) is undefined; never cleared before is null.
    let previousBest;
    if (results.previousBestStars === null) previousBest = null;
    else if (results.previousBestStars !== undefined) previousBest = starCount(results.previousBestStars);
    const best = Math.max(stars, previousBest || 0, previousBest === undefined ? 0 : starCount(results.bestStars));
    let change = null;
    if (previousBest === null) change = { kind: 'first', text: 'First clear' };
    else if (previousBest !== undefined && stars > previousBest) {
        change = { kind: 'improved', text: `New best: ${starsText(stars)} (was ${previousBest})` };
    } else if (previousBest !== undefined && stars === previousBest) {
        change = { kind: 'matched', text: `Matches your best: ${starsText(stars)}` };
    } else if (previousBest !== undefined) change = { kind: 'kept', text: `Your best stays ${starsText(best)}` };

    const phrase = (part) => {
        if (part.key === 'bonuses') return openBonuses(part.value, level, results);
        const measured = partFigure(part.key, results, level);
        return `${partGoal(part.key, part.value)}${measured ? ` (you: ${measured.text})` : ''}`;
    };
    // A missed star says what the attempt reached on each part it fell short of.
    const starRows = outcome.tiers.map((tier) => {
        const earned = tier.index < stars;
        const missed = earned ? [] : tier.parts.filter((part) => part.met === false);
        const measured = missed.filter((part) => part.key !== 'bonuses')
            .map((part) => partMeasured(part.key, results, level)).filter(Boolean);
        const tally = missed.filter((part) => part.key === 'bonuses')
            .map((part) => bonusTally(part.value, level, results)).filter(Boolean);
        return {
            index: tier.index,
            rank: tier.index + 1,
            goal: hudStarGoal(level, tier.index) || tier.label,
            earned,
            detail: [measured.length ? `You: ${measured.join(' · ')}` : '', ...tally].filter(Boolean).join(' · '),
        };
    });

    const bonuses = level.victory?.bonuses || [];
    const flags = Array.isArray(results.bonuses) ? results.bonuses : null;
    const bonusRows = bonuses.map((bonus, index) => ({
        index,
        text: hudBonusText(bonus),
        earned: bonusFlag(flags, index),
        actual: formatOdysseyBonusActual(bonus, results, level),
    }));

    const complete = best >= tierCount;
    const nextTier = complete ? null : outcome.tiers.find((tier) => tier.index === best) || null;
    let next = null;
    if (nextTier) {
        const missing = nextTier.parts.filter((part) => part.met !== true).map(phrase).filter(Boolean);
        const goal = hudStarGoal(level, nextTier.index) || nextTier.label;
        next = {
            index: nextTier.index, goal, missing, text: `Next star: ${missing.length ? missing.join(' · ') : goal}`,
        };
    }
    let nextText = next?.text || null;
    if (complete && stars >= tierCount) nextText = tierCount === 3 ? 'All three stars earned.' : 'Every star earned.';

    return {
        stars,
        previousBest,
        best,
        change,
        starRows,
        bonusHeading: bonuses.length ? hudBonusHeading(level) : null,
        bonusRows,
        next,
        complete,
        nextText,
    };
}

/** A star is still missing from the save: the ceremony offers to play the orb again. */
export function odysseyOutcomeInvitesReplay(model) {
    return Boolean(model && !model.complete);
}
