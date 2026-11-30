// @ts-check
/**
 * @fileoverview Q and E switch the Serenity Hub's tabs from anywhere in it, as they switch
 * Settings' sections and Records' modes (UI audit 2026-11-30, N4). The Hub's keys win: over
 * Serenity Mode, E (theme effects by default) does not also act (SerenityMode.js asks here).
 */

const TAB_KEYS = Object.freeze({ q: 'ArrowLeft', e: 'ArrowRight' });

/** Fields whose typed letters are their own (the themes search): Q and E type there. */
const TYPING_TARGET = 'textarea, select, [contenteditable="true"], '
    + 'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"])';

/**
 * The tab a Q or E press steps to ('ArrowLeft' / 'ArrowRight'), or null when the key is not the
 * Hub's to take (another key, a modifier, a repeat, typing in a field).
 * @param {KeyboardEvent} event
 * @returns {'ArrowLeft'|'ArrowRight'|null}
 */
export function hubTabKey(event) {
    if (!event || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null;
    const { target } = /** @type {{ target: any }} */ (event);
    if (target?.closest?.(TYPING_TARGET)) return null;
    const key = /** @type {'q'|'e'} */ (String(event.key || '').toLowerCase());
    return TAB_KEYS[key] || null;
}
