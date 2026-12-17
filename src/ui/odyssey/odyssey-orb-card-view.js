/**
 * @fileoverview How the map's orb card is shown: compact, with its Details open, or put away
 * for the view. Presentation only: the selection, the launch and the travel stay with the mode
 * and the map's input (odyssey-map-input.js), and nothing here starts an orb.
 *
 *   - compact: what a fresh selection opens on (the summary and the action).
 *   - details: the star goals, the rules and the optional reading, opened upward so the action
 *     under the pointer does not move. A choice the player made, so it holds while stepping
 *     between orbs; a fresh selection (the card was away) starts compact again.
 *   - dismissed: the card is away and the orb stays selected. Selecting an orb, or the press
 *     that would have played it unseen, brings the card back.
 *
 * The state lives on #odyssey-level-panel (`data-view`, `data-dismissed`) for the stylesheet
 * (public/styles/odyssey-map.css) and for odyssey-free-frame.js, which reads the card's box.
 */
const PANEL_ID = 'odyssey-level-panel';
const OPEN_MS = 240;

function panelOf(doc) {
    return doc?.getElementById?.(PANEL_ID) || null;
}

function part(panel, doc, id) {
    return panel?.querySelector?.(`#${id}`) || doc?.getElementById?.(id) || null;
}

/** Both the game's own setting (on the header) and the system's ask for less motion. */
function prefersStill(doc) {
    const header = doc?.getElementById?.('odyssey-map-header');
    if (header?.dataset?.reducedMotion !== 'false') return true;
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

/** Whether the card shows its Details. */
export function isOdysseyOrbCardExpanded(doc = globalThis.document) {
    return panelOf(doc)?.dataset?.view === 'details';
}

/** Whether the card was put away with its orb still selected. */
export function isOdysseyOrbCardDismissed(doc = globalThis.document) {
    return panelOf(doc)?.dataset?.dismissed !== undefined;
}

/** Write the view to the card: which half shows, and what the Details button says. */
function applyView(panel, doc, open) {
    panel.dataset.view = open ? 'details' : 'compact';
    const summary = part(panel, doc, 'level-panel-summary');
    const story = part(panel, doc, 'level-panel-story');
    const fold = part(panel, doc, 'level-panel-fold');
    const label = part(panel, doc, 'level-panel-fold-label');
    if (summary) summary.hidden = open;
    if (story) {
        story.hidden = !open;
        story.scrollTop = 0;
    }
    fold?.setAttribute?.('aria-expanded', String(open));
    if (label) label.textContent = open ? 'Less' : 'Details';
}

/**
 * Open or close Details. The card is docked at the foot, so it grows upward and the action
 * stays where it was; the reveal is a short clip, skipped where motion is unwanted.
 * @param {boolean} open
 * @param {{ doc?: Document, animate?: boolean }} [options]
 * @returns {boolean} whether the view changed
 */
export function setOdysseyOrbCardDetails(open, { doc = globalThis.document, animate = true } = {}) {
    const panel = panelOf(doc);
    if (!panel?.dataset) return false;
    const wasOpen = panel.dataset.view === 'details';
    if (wasOpen === Boolean(open)) return false;
    const story = part(panel, doc, 'level-panel-story');
    // Reading that is going away hands its focus to the button that brings it back.
    const focusLeaves = !open && story?.contains?.(doc.activeElement);
    const before = animate && open ? panel.getBoundingClientRect?.().top : null;
    applyView(panel, doc, Boolean(open));
    if (focusLeaves) part(panel, doc, 'level-panel-fold')?.focus?.({ preventScroll: true });
    if (!Number.isFinite(before) || typeof panel.animate !== 'function' || prefersStill(doc)) return true;
    const rise = before - panel.getBoundingClientRect().top;
    if (rise <= 0) return true;
    const timing = { duration: OPEN_MS, easing: 'cubic-bezier(0.15, 0.74, 0.28, 1)' };
    panel.animate([{ clipPath: `inset(${rise}px 0 0 round 22px)` }, { clipPath: 'inset(0 round 22px)' }], timing);
    panel.querySelector?.('.level-panel__head')
        ?.animate?.([{ transform: `translateY(${rise}px)` }, { transform: 'translateY(0)' }], timing);
    story?.animate?.([{ opacity: 0 }, { opacity: 1 }], { delay: 85, duration: 190, fill: 'backwards' });
    return true;
}

/**
 * Open Details, or close it. Nothing happens while the card is away or in transit.
 * @returns {boolean} whether Details is open now
 */
export function toggleOdysseyOrbCardDetails(doc = globalThis.document) {
    const panel = panelOf(doc);
    if (!panel || panel.classList?.contains('hidden') || panel.inert) return false;
    const open = !isOdysseyOrbCardExpanded(doc);
    setOdysseyOrbCardDetails(open, { doc });
    return isOdysseyOrbCardExpanded(doc);
}

/**
 * Put the card away for the view. The orb stays selected; nothing is launched or deselected.
 * @returns {boolean} whether a showing card was put away
 */
export function dismissOdysseyOrbCard(doc = globalThis.document) {
    const panel = panelOf(doc);
    if (!panel?.dataset || panel.classList?.contains('hidden') || panel.dataset.dismissed !== undefined) return false;
    if (panel.contains?.(doc.activeElement)) doc.activeElement.blur?.();
    applyView(panel, doc, false);
    panel.dataset.dismissed = panel.dataset.levelId || '';
    return true;
}

/**
 * Bring a card that was put away back, compact.
 * @returns {boolean} whether it had been put away
 */
export function reopenOdysseyOrbCard(doc = globalThis.document) {
    const panel = panelOf(doc);
    if (!panel?.dataset || panel.dataset.dismissed === undefined) return false;
    delete panel.dataset.dismissed;
    return true;
}

/**
 * A fresh selection starts compact and in view: a card the mode had hidden (an empty click, a
 * visit to an orb) or one put away for another orb.
 * @param {HTMLElement|null} panel
 * @param {number|string} levelId the orb about to be drawn
 * @param {Document} [doc]
 */
export function prepareOdysseyOrbCardView(panel, levelId, doc = globalThis.document) {
    if (!panel?.dataset) return;
    const away = panel.classList?.contains('hidden') === true;
    if (panel.dataset.dismissed !== undefined && (away || panel.dataset.dismissed !== String(levelId))) {
        delete panel.dataset.dismissed;
    }
    if (away || !panel.dataset.view) applyView(panel, doc, false);
}

/**
 * Wire the card's own controls: Details, and the button that puts it away.
 * @param {HTMLElement} overlay #odyssey-board-overlay
 * @param {Document} [doc]
 */
export function installOdysseyOrbCardView(overlay, doc = globalThis.document) {
    overlay?.querySelector?.('#level-panel-fold')?.addEventListener('click', () => toggleOdysseyOrbCardDetails(doc));
    overlay?.querySelector?.('#level-panel-close')?.addEventListener('click', () => dismissOdysseyOrbCard(doc));
    // A disclosure opened at the foot of the reading scrolls its content into view.
    const more = overlay?.querySelector?.('#level-panel-more');
    more?.addEventListener('toggle', () => {
        const story = overlay.querySelector('#level-panel-story');
        if (more.open && story) story.scrollTop = story.scrollHeight;
    });
}
