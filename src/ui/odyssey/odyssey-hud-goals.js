/**
 * Wording and status on the live rail. The evaluator owns bonus eligibility and the
 * awarded stars. A limit met so far can still be missed.
 */
import { formatOdysseyBonusObjective, formatOdysseyClock, formatOdysseyStarCondition } from './objective-copy.js';

const BONUS_METRICS = {
    'max-cascade-depth': 'maxCascadeDepth', combo: 'combo', cascade: 'cascades', 'quad-count': 'quads',
};
const LIMITS = new Set(['pieces', 'no-singles', 'no-top-out', 'time']);

/** Bonuses are listed immediately below the stars. Only refer back to the previous
 * tier when it has exactly the same non-bonus requirements. A surface with no list of its own
 * (the map's orb card) hands in `nameBonuses` to say which bonuses the count stands for. */
export function hudStarGoal(level, index, nameBonuses = null) {
    const { one, two, three } = level.stars;
    const goal = [one, two, three][index];
    if (!goal) return '';
    const { bonuses, time, ...conditions } = goal;
    if (goal.frags && goal.maxDeaths != null && Object.keys(goal).length === 2) {
        if (goal.maxDeaths === 0) return 'Win without a top-out';
        return goal.maxDeaths === 1 ? 'Win with 0–1 top-outs' : `Win with ≤ ${goal.maxDeaths} top-outs`;
    }
    const parts = [];
    const repeatsTwo = index === 2 && bonuses && two && !two.bonuses
        && two.time === time && Object.keys(two).length === Object.keys(goal).length - 1
        && Object.entries(two).every(([key, value]) => value === goal[key]);
    if (repeatsTwo) parts.push('Two stars');
    else {
        // "Clear" can stand for the first tier's target, never a higher target.
        const [key] = Object.keys(one || {});
        const shared = index > 0 && Object.keys(one || {}).length === 1 && key !== 'survived'
            && one[key] === conditions[key];
        if (shared) {
            delete conditions[key];
            parts.push('Clear');
        }
        if (Object.keys(conditions).length) parts.push(formatOdysseyStarCondition(conditions, index));
        if (time) {
            const clock = formatOdysseyClock(time);
            if (parts.length === 1 && shared) parts[0] = `Finish by ${clock}`;
            else parts.push(`by ${clock}`);
        }
    }
    if (bonuses) {
        const named = nameBonuses?.(bonuses, goal);
        if (named !== '') parts.push(named || (bonuses === 1 ? '1 bonus' : `${bonuses} bonuses`));
    }
    return parts.join(' + ');
}

/** When "either" could mislead (one tier wants one and another both), name the list plainly. */
export function hudBonusHeading(level) {
    const { bonuses } = level.victory;
    const required = Math.max(...Object.values(level.stars || {}).map((tier) => tier?.bonuses || 0));
    return bonuses?.length === 2 && required === 1 ? 'Earn either bonus' : 'Bonus goals';
}

/** A bonus goal as the rail names it; the outcome sheets repeat these words. */
export function hudBonusText(bonus) {
    return bonus?.type === 'max-cascade-depth'
        ? `Reach a ${bonus.target}-wave chain`
        : formatOdysseyBonusObjective(bonus);
}

const STAR_NAMES = Object.freeze(['One star', 'Two stars', 'Three stars']);
/** The failure clock is spoken at three marks on its way down, never every second. */
const TIME_MARKS = Object.freeze([[60000, '1 minute left'], [30000, '30 seconds left'], [10000, '10 seconds left']]);

/**
 * What a screen reader hears when play decides a star: earned, or missed with the goal it
 * missed. Nothing while the star is only pending.
 * @param {number} index the star, from 0
 * @param {string} status 'earned', 'missed' or 'pending'
 * @param {string} [goal] the star's goal as its row words it
 */
export function hudStarAnnouncement(index, status, goal = '') {
    const name = STAR_NAMES[index] || `${index + 1} stars`;
    if (status === 'earned') return `${name} earned`;
    if (status === 'missed') return goal ? `${name} missed: ${goal}` : `${name} missed`;
    return '';
}

/** The same for a bonus goal: achieved or missed, named as its row names it. */
export function hudBonusAnnouncement(bonus, status) {
    if (status === 'earned') return `Bonus achieved: ${hudBonusText(bonus)}`;
    if (status === 'missed') return `Bonus missed: ${hudBonusText(bonus)}`;
    return '';
}

/**
 * The mark the failure clock has just passed on its way down (a minute, thirty seconds, ten),
 * or nothing: the clock is read out three times, not on every tick.
 * @param {number|null} before milliseconds left at the last reading
 * @param {number} now milliseconds left
 */
export function hudTimeWarning(before, now) {
    if (!Number.isFinite(before) || !Number.isFinite(now) || now <= 0) return '';
    const passed = TIME_MARKS.filter(([mark]) => before > mark && now <= mark);
    return passed.length ? passed[passed.length - 1][1] : '';
}

export function hudBonusStatus(bonus, eligible, settled) {
    if (settled) return eligible ? 'earned' : 'missed';
    if (LIMITS.has(bonus.type)) return eligible === false ? 'missed' : 'tracking';
    return eligible ? 'earned' : 'pending';
}

export function hudBonusValue(bonus, metrics, status) {
    if (status === 'earned') return 'Achieved';
    if (status === 'missed') return 'Missed';
    if (bonus.type === 'pieces') return `On track\n${metrics.piecesPlaced || 0}/${bonus.target}`;
    if (status === 'tracking') return 'On track';
    const metric = BONUS_METRICS[bonus.type];
    return metric ? `${metrics[metric] || 0}/${bonus.target}` : '';
}

/** The star clock is independent of the orb's failure clock, including Long Breath.
 * Display a whole second until the last fraction expires. The exact cutoff qualifies.
 */
export function hudStarStatus(goal, hud, available, earned) {
    if (hud.isGoalReached) return earned ? 'earned' : 'missed';
    if ((goal.time != null && hud.elapsedTime > goal.time * 1000)
        || hud.metrics.deaths > goal.maxDeaths || goal.bonuses > available) return 'missed';
    return earned ? 'earned' : 'pending';
}

function fraction(result, target) {
    return `${Math.min(target, result || 0)}/${target}`;
}

/** Give the count only on the row that introduces it. The next row might say
 * "Two stars + 1 bonus", where the previous chain count would read as a bonus count. */
export function hudStarValue(goal, previous, hud, status) {
    if (status === 'missed') return 'Missed';
    if (status === 'earned') return '';
    const seconds = goal.time || goal.survived;
    if (seconds) return `${formatOdysseyClock(Math.ceil(seconds - hud.elapsedTime / 1000))} left`;
    if (!previous) return '';
    const { metrics } = hud;
    if (goal.maxCascadeDepth && goal.maxCascadeDepth !== previous.maxCascadeDepth) {
        return fraction(metrics.maxCascadeDepth, goal.maxCascadeDepth);
    }
    if (goal.quads && goal.quads !== previous.quads) return fraction(metrics.quads, goal.quads);
    if (goal.cascades && goal.cascades !== previous.cascades) return fraction(metrics.cascades, goal.cascades);
    return '';
}
