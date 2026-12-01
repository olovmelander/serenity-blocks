// @ts-check
/**
 * @fileoverview Where the arrow keys (main-menu.js) and the D-pad (gamepad-controller.js
 * `processGameModeSelection`) go on the main menu, so both walk it the same way (audit
 * 2026-11-30, N2 and N7):
 *
 * - With nothing focused, the first ↑ or ↓ focuses the mode the menu shows and stays there
 *   (it used to step on to the next mode, so the highlighted one was skipped).
 * - ↓ from the last mode goes down into the dock (Serenity Hub, Records, Replays, Settings,
 *   Quit); ← → walk the dock and stop at its ends; ↑ goes back up to the mode the menu shows.
 *
 * → to Play, ← back from the stage and Tab order are unchanged. Narrow windows draw the dock
 * as a row of tiles, in the same order.
 */

/** @param {Element|null|undefined} element */
function isShown(element) {
    if (!element) return false;
    if (typeof (/** @type {any} */ (element)).checkVisibility === 'function') {
        return /** @type {any} */ (element).checkVisibility({ visibilityProperty: true });
    }
    return /** @type {HTMLElement} */ (element).offsetParent !== null;
}

/**
 * The dock's buttons that show, in order.
 * @param {ParentNode|null|undefined} root the menu (`#start-modal` or `.sb-menu`)
 * @returns {HTMLElement[]}
 */
export function dockButtons(root) {
    return /** @type {HTMLElement[]} */ (Array.from(root?.querySelectorAll?.('.sb-dock .sb-dock__btn') || []))
        .filter(isShown);
}

/**
 * Where a direction leads from a dock button: the next button along, or (↑) the mode the
 * menu shows. Null keeps focus where it is (the ends of the dock, ↓).
 * @param {Element} from a dock button
 * @param {'up'|'down'|'left'|'right'} direction
 * @param {{ dock: Element[], modeCard: Element|null }} places
 * @returns {Element|null}
 */
export function dockStep(from, direction, { dock, modeCard }) {
    const index = dock.indexOf(from);
    if (index < 0) return null;
    if (direction === 'left') return dock[index - 1] || null;
    if (direction === 'right') return dock[index + 1] || null;
    if (direction === 'up') return modeCard || null;
    return null;
}

/**
 * The mode card a first press focuses: the one the menu shows, else the first that can be
 * played.
 * @template {Element} T
 * @param {T[]} cards the visible mode cards, in order
 * @param {T|null} current the card the stage shows
 * @param {(card: T) => boolean} isDisabled
 * @returns {T|null}
 */
export function firstFocusCard(cards, current, isDisabled) {
    if (current && cards.includes(current) && !isDisabled(current)) return current;
    return cards.find((card) => !isDisabled(card)) || null;
}
