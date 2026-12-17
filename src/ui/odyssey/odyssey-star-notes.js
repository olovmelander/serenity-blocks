/**
 * A cleared orb's goals on the two sheets a clear ends on, both drawn from one model
 * (odyssey-outcome-goals.js), so the ceremony and the results never disagree:
 * - the ceremony's notes: what the clear did to the save (a first clear, a new best, a match)
 *   and the next star with what this attempt was short of it, two lines under the stars;
 * - the results sheet's breakdown: the live HUD's star goals in its order, each with its star
 *   lit or not and "Earned" or "Missed" in words, then its bonus goals with the attempt's figure.
 */
import { el } from './keystone-sheet.js';
import { csIcon } from '../components/cosmic-icons.js';
import { ODYSSEY_STAR_SVG } from './odyssey-orb-art.js';

function setData(node, name, value) {
    if (node?.dataset) node.dataset[name] = String(value);
}

/**
 * The ceremony's two lines about the stars.
 * @param {import('./odyssey-outcome-goals.js').OdysseyOrbOutcome|null} model
 * @param {{ className?: string }} [options]
 * @returns {{ node: HTMLElement, words: string[] }|null} the notes to mount, and every line of
 *   their text (all of it is read, so all of it counts toward the ceremony's reading time)
 */
export function createOdysseyStarNotes(model, { className = 'ody-star-notes' } = {}) {
    if (!model) return null;
    const node = el('div', className);
    const words = [];
    if (model.change) {
        const change = el('p', `${className}__change`, model.change.text);
        setData(change, 'change', model.change.kind);
        node.appendChild(change);
        words.push(model.change.text);
    }
    if (model.nextText) {
        const next = el('p', `${className}__next`, model.nextText);
        setData(next, 'next', model.next ? 'star' : 'complete');
        node.appendChild(next);
        words.push(model.nextText);
    }
    return words.length ? { node, words } : null;
}

function createStarGoal(row, className) {
    const item = el('li', `${className}__row${row.earned ? ' is-earned' : ''}`);
    setData(item, 'state', row.earned ? 'earned' : 'missed');
    setData(item, 'star', row.rank);
    // Odyssey's one star, as the HUD's star rows draw it: gold once its goal is earned.
    const glyph = el('span', `${className}__mark sb-ody-star${row.earned ? ' is-earned' : ''}`);
    glyph.innerHTML = ODYSSEY_STAR_SVG;
    glyph.ariaHidden = 'true';
    item.appendChild(glyph);
    const rank = el('span', `${className}__rank`, String(row.rank));
    rank.ariaHidden = 'true';
    item.appendChild(rank);
    const copy = el('span', `${className}__copy`);
    copy.appendChild(el('span', `${className}__goal`, row.goal));
    if (row.detail) copy.appendChild(el('span', `${className}__detail`, row.detail));
    item.appendChild(copy);
    const status = row.earned ? 'Earned' : 'Missed';
    item.appendChild(el('span', `${className}__status`, status));
    item.ariaLabel = `${row.rank === 1 ? '1 star' : `${row.rank} stars`}: ${row.goal}. ${status}.`
        + `${row.detail ? ` ${row.detail}.` : ''}`;
    return item;
}

function createBonusGoal(row, className) {
    let state = 'unknown';
    if (row.earned === true) state = 'earned';
    else if (row.earned === false) state = 'missed';
    const item = el('li', `${className}__row${row.earned ? ' is-earned' : ''}`);
    setData(item, 'state', state);
    // The HUD's checkbox, ticked once the bonus is achieved.
    const check = el('span', `${className}__check`);
    check.ariaHidden = 'true';
    if (row.earned) check.innerHTML = csIcon('check', 12);
    item.appendChild(check);
    const detail = row.actual ? `You: ${row.actual}` : '';
    const copy = el('span', `${className}__copy`);
    copy.appendChild(el('span', `${className}__goal`, row.text));
    if (detail) copy.appendChild(el('span', `${className}__detail`, detail));
    item.appendChild(copy);
    const status = { earned: 'Achieved', missed: 'Missed' }[state] || '';
    if (status) item.appendChild(el('span', `${className}__status`, status));
    item.ariaLabel = [row.text, status, detail].filter(Boolean).join('. ');
    return item;
}

/**
 * The results sheet's full breakdown: star goals, then bonus goals, in the HUD's words.
 * @param {import('./odyssey-outcome-goals.js').OdysseyOrbOutcome|null} model
 * @param {{ className?: string }} [options]
 * @returns {HTMLElement|null}
 */
export function createOdysseyGoalBreakdown(model, { className = 'sb-ody-goals' } = {}) {
    if (!model?.starRows?.length) return null;
    const node = el('section', className);
    node.ariaLabel = 'Goals this attempt';
    node.appendChild(el('p', `${className}__label`, 'Star goals'));
    const stars = el('ol', `${className}__list`);
    model.starRows.forEach((row) => stars.appendChild(createStarGoal(row, className)));
    node.appendChild(stars);
    if (model.bonusRows.length) {
        node.appendChild(el('p', `${className}__label`, model.bonusHeading || 'Bonus goals'));
        const bonuses = el('ul', `${className}__list ${className}__list--bonus`);
        model.bonusRows.forEach((row) => bonuses.appendChild(createBonusGoal(row, className)));
        node.appendChild(bonuses);
    }
    return node;
}
