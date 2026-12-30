/**
 * @fileoverview Keyboard behaviour shared by the Keystone sheets: Settings, Records,
 * Replays, game over and replay complete.
 *
 * - Escape is the way back on every sheet: Records and Replays close, game over and
 *   replay complete return to the main menu (Settings keeps its own handler in
 *   modals.js). Without this the global Escape handler opened Settings on top.
 * - Opening a sheet moves focus into it (its primary control), Tab stays inside the
 *   sheet while it is open, and closing it hands focus back to where it was.
 * - `getOpenSheet()` names the top sheet, so gamepad navigation (gamepad-controller.js)
 *   scopes itself to it.
 *
 * Styles: public/styles/keystone-modals.css. Record: docs/MENU_UI_OVERHAUL_2026-10.md.
 */

import { FOCUSABLE_SELECTOR } from './spatial-navigation.js';
import { getTopLayerElement } from './components/mp-sheet.js';

/** Sheets from the top layer down (Settings sits above the others). */
export const SHEETS = Object.freeze([
    {
        name: 'settings',
        id: 'settings-modal',
        focus: ['#settings-resume-btn', '.settings-tab.active'],
    },
    {
        name: 'odysseyFlow',
        id: 'odyssey-flow-overlay',
        mounted: true,
        odyssey: true,
        captureWhileInert: true,
        backSelector: '[data-flow-action="map"]',
        focus: ['[data-flow-action="next"]', '[data-flow-action="resume"]'],
    },
    {
        name: 'odysseyFailure',
        id: 'odyssey-failure-modal',
        mounted: true,
        odyssey: true,
        backSelector: '.sb-ody-actions button:last-child',
        focus: ['.sb-ody-actions button:first-child'],
    },
    {
        name: 'odysseyFinale',
        id: 'odyssey-finale-modal',
        mounted: true,
        odyssey: true,
        backSelector: '[data-finale-action="world"]',
        focus: ['[data-finale-action="world"]'],
    },
    {
        name: 'odysseyResults',
        id: 'odyssey-results-modal',
        mounted: true,
        odyssey: true,
        // Escape and B continue; Play again (R) sits beside Continue and is never the way back.
        backSelector: '[data-results-action="continue"]',
        focus: ['[data-results-action="continue"]'],
    },
    {
        // The Odyssey navigator (the level list over the map): Escape and B go back to the map.
        name: 'odysseyNavigator',
        id: 'odyssey-level-select',
        mounted: true,
        odyssey: true,
        backSelector: '[data-navigator-action="close"]',
        focus: ['.odyssey-level-btn[aria-current="true"]', '[data-navigator-action="close"]'],
    },
    {
        // The charm guide the map header's charm chip opens: Escape and B go back to the map;
        // it opens on the charm it shows, so the arrows and the D-pad walk the rail at once.
        name: 'odysseyCharms',
        id: 'odyssey-charm-guide',
        mounted: true,
        odyssey: true,
        backSelector: '[data-charm-guide-action="close"]',
        focus: ['[role="tab"][aria-selected="true"]', '[data-charm-guide-action="close"]'],
    },
    {
        name: 'demoBrowser',
        id: 'demo-browser-modal',
        back: 'close-demo-browser',
        focus: ['.demo-card .btn-play', '#import-demo-btn'],
    },
    {
        // An empty tab offers its mode's Play (records-view.js): that, not Close, comes first.
        name: 'highScores',
        id: 'high-scores-modal',
        back: 'close-high-scores',
        focus: ['.play-demo-btn', '.hs-empty__play', '#close-high-scores'],
    },
    {
        name: 'demoComplete',
        id: 'demo-complete-modal',
        back: 'demo-main-menu',
        focus: ['#demo-watch-again'],
    },
    {
        name: 'gameOver',
        id: 'game-over-modal',
        back: 'game-over-main-menu',
        focus: ['#game-over-play-again'],
    },
]);

function isVisible(element) {
    if (!element) return false;
    if (typeof element.checkVisibility === 'function') {
        return element.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
    }
    return element.offsetParent !== null;
}

function isAvailable(element) {
    // A tabindex attribute also matches disabled controls. :disabled covers
    // controls inside a disabled fieldset, and inert is inherited from parents.
    if (!element || element.isConnected === false || element.disabled) return false;
    return !element.matches?.(':disabled') && !element.closest?.('[inert]') && isVisible(element);
}

function sheetElement(sheet, doc) {
    return doc?.getElementById?.(sheet.id) || null;
}

function isOpen(element, sheet) {
    // Odyssey mounts and removes its dialogs instead of toggling .visible.
    if (sheet?.mounted) {
        return Boolean(element && (!element.inert || sheet.captureWhileInert)
            && element.isConnected !== false && isVisible(element));
    }
    return Boolean(element?.classList?.contains?.('visible'));
}

/**
 * The sheet's own back action, including dynamically mounted Odyssey controls. A
 * confirmation open inside the sheet (`data-escape-back` names its cancel control, as on
 * Odyssey's "Start a new journey") goes back first, so Escape or B closes one level.
 */
export function getSheetBackControl({ sheet, element }, doc = globalThis.document) {
    const inner = element?.querySelector?.('[data-escape-back]:not([hidden])');
    const innerBack = inner?.querySelector?.(inner.getAttribute('data-escape-back'));
    if (innerBack) return innerBack;
    return sheet.backSelector
        ? element.querySelector?.(sheet.backSelector)
        : doc?.getElementById?.(sheet.back);
}

/**
 * The topmost open sheet, or null.
 * @param {Document} [doc]
 * @param {{exclude?: string[]}} [options] sheet names to ignore
 * @returns {{name: string, element: HTMLElement, sheet: Object}|null}
 */
export function getOpenSheet(doc = globalThis.document, { exclude = [] } = {}) {
    for (const sheet of SHEETS) {
        if (exclude.includes(sheet.name)) continue;
        const element = sheetElement(sheet, doc);
        if (isOpen(element, sheet)) return { name: sheet.name, element, sheet };
    }
    return null;
}

/**
 * Whether a menu covers the game now: an open sheet (an inert Odyssey cue only when
 * `includeInert`) or a multiplayer screen. Game keys and shortcuts stand aside then.
 * @param {Document} [doc]
 * @param {{exclude?: string[], includeInert?: boolean}} [options]
 */
export function menuCoversGame(doc = globalThis.document, { exclude = [], includeInert = false } = {}) {
    const open = getOpenSheet(doc, { exclude });
    if (open && (includeInert || !open.element.inert)) return true;
    const layer = getTopLayerElement();
    return Boolean(layer?.getClientRects?.().length);
}

/**
 * The part of an open sheet that holds its controls, for the arrow keys and the D-pad: its
 * panel, or Settings' pause plate while that is the view (pause-plate.js).
 */
export function getSheetContainer(element) {
    const plate = element?.getAttribute?.('data-view') === 'plate' ? element.querySelector?.('.pb') : null;
    return plate || element?.querySelector?.('.modal-content') || element || null;
}

/** Visible, focusable controls inside a sheet, in document order. */
export function getSheetFocusables(element) {
    if (!element?.querySelectorAll) return [];
    return Array.from(element.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isAvailable);
}

/** The control a sheet should focus when it opens. */
export function getSheetInitialFocus(sheet, element) {
    for (const selector of sheet?.focus || []) {
        const candidate = Array.from(element?.querySelectorAll?.(selector) || []).find(isAvailable);
        if (candidate) return candidate;
    }
    return getSheetFocusables(element)[0] || null;
}

let installed = false;

/**
 * Install Escape / Tab / focus handling for the Keystone sheets. Idempotent.
 * @param {Document} [doc]
 */
export function installSheetInput(doc = globalThis.document) {
    if (installed || !doc?.addEventListener || typeof window === 'undefined') return;
    installed = true;
    const returnFocus = new Map();

    const hubOwnsInput = () => Boolean(doc.body?.classList?.contains('serenity-hub-open'));

    doc.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || hubOwnsInput()) return;
        const open = getOpenSheet(doc);
        // An inert Odyssey cue remains a gamepad input owner, but its own
        // capture handler decides which keyboard actions can cancel preparation.
        if (!open || open.element.inert) return;

        // An open option list (cosmic-select) closes on this Escape; the sheet stays.
        if (event.key === 'Escape' && doc.activeElement?.classList?.contains('cosmic-open')) {
            event.preventDefault();
            return;
        }

        if (event.key === 'Escape') {
            // Settings closes itself (modals.js); a binding capture owns its own Escape.
            if (open.name === 'settings' || (!open.sheet.back && !open.sheet.backSelector)) return;
            const back = getSheetBackControl(open, doc);
            if (!back || back.disabled) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            back.click();
            return;
        }

        if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
            // Inactive tabs are still legitimate D-pad targets. Only the
            // selected tab participates in the browser's sequential focus order.
            const focusables = getSheetFocusables(open.element).filter((node) => (node.tabIndex ?? 0) >= 0);
            if (!focusables.length) return;
            const active = doc.activeElement;
            const inside = open.element.contains(active);
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            let target = null;
            if (!inside) target = event.shiftKey ? last : first;
            else if (event.shiftKey && active === first) target = last;
            else if (!event.shiftKey && active === last) target = first;
            if (target) {
                event.preventDefault();
                target.focus();
            }
        }
    }, true);

    window.addEventListener('modalShown', (event) => {
        const name = event?.detail?.modalName;
        const sheet = SHEETS.find((entry) => entry.name === name);
        const element = sheet && sheetElement(sheet, doc);
        if (!element) return;
        const active = doc.activeElement;
        if (active && active !== doc.body && !element.contains(active)) returnFocus.set(name, active);
        // After every modalShown listener has run: Settings decides between its pause and
        // menu layouts in its own listener, and that decides which control comes first.
        const placeFocus = (retry) => {
            // A late result can open under Settings. Leave Enter and Space on
            // the visible control even if the sheet below it just appeared.
            if (hubOwnsInput() || getOpenSheet(doc)?.element !== element || element.contains(doc.activeElement)) return;
            getSheetInitialFocus(sheet, element)?.focus({ preventScroll: true });
            // A sheet still fading in can refuse focus for a frame; try once more.
            if (retry && !element.contains(doc.activeElement) && typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => placeFocus(false));
            }
        };
        queueMicrotask(() => placeFocus(true));
    });

    window.addEventListener('modalHidden', (event) => {
        const name = event?.detail?.modalName;
        const sheet = SHEETS.find((entry) => entry.name === name);
        const element = sheet && sheetElement(sheet, doc);
        const previous = returnFocus.get(name);
        returnFocus.delete(name);
        if (!element) return;
        const active = doc.activeElement;
        const focusLeftBehind = !active || active === doc.body || element.contains(active);
        if (!focusLeftBehind || hubOwnsInput()) return;
        const uncovered = getOpenSheet(doc);
        const canRestore = previous?.isConnected && isAvailable(previous);
        if (uncovered && (!canRestore || !uncovered.element.contains(previous))) {
            getSheetInitialFocus(uncovered.sheet, uncovered.element)?.focus({ preventScroll: true });
        } else if (canRestore) {
            previous.focus({ preventScroll: true });
        } else if (element.contains(active)) {
            active.blur();
        }
    });
}
