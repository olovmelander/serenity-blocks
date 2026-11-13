/**
 * Abyme — where the gameplay cards and the HUD sit in the viewport, so the world knows what
 * it is seen through and the post can calm the stone behind them. Three-free and DOM-free at
 * import: nothing touches `document` until a read. DOM reads force layout: call this on layout
 * changes and a few frames after them, never inside a bus handler.
 */

/**
 * Gameplay cards (every board card in index.html carries data-player; the lobby's avatar cards
 * reuse .player-card without it) and the solo stats bar.
 */
export const CARD_SELECTOR = '.player-card[data-player]';
export const HUD_SELECTOR = '.single-player-stats-bar';
/** Cards beyond this many are not calmed: the post has five boxes and the HUD takes one. */
export const MAX_CARDS = 4;
/** Rects smaller than this (CSS px) are hidden or collapsed, not layout. */
const MIN_SIZE = 8;

/** A CSS-px rect → screen fractions (x0, y0, x1, y1; y down). */
function toFractions(rect, width, height) {
    return {
        x0: rect.left / width, y0: rect.top / height, x1: rect.right / width, y1: rect.bottom / height,
    };
}

/**
 * Read the visible gameplay rects from the DOM, in screen fractions (y down).
 * @returns {{ cards: Array<{x0:number,y0:number,x1:number,y1:number}>,
 *   hud: {x0:number,y0:number,x1:number,y1:number}|null }|null} null when no card is on
 *   screen (menus, boot, meditation): the world then has no board to frame and the post
 *   lets its calm boxes go.
 */
export function readLayoutRects(doc = globalThis.document, win = globalThis.window) {
    if (!doc || !win || typeof doc.querySelectorAll !== 'function') return null;
    const width = win.innerWidth || 0;
    const height = win.innerHeight || 0;
    if (!(width > 0) || !(height > 0)) return null;
    const visibleRect = (element) => {
        if (!element || typeof element.getBoundingClientRect !== 'function') return null;
        const rect = element.getBoundingClientRect();
        if (!(rect.width > MIN_SIZE && rect.height > MIN_SIZE)) return null;
        if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= width || rect.top >= height) return null;
        const style = typeof win.getComputedStyle === 'function' ? win.getComputedStyle(element) : null;
        if (style && (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05)) {
            return null;
        }
        return rect;
    };
    const cards = [];
    doc.querySelectorAll(CARD_SELECTOR).forEach((element) => {
        if (cards.length >= MAX_CARDS) return;
        const rect = visibleRect(element);
        if (rect) cards.push(toFractions(rect, width, height));
    });
    if (cards.length === 0) return null;
    const hud = typeof doc.querySelector === 'function' ? visibleRect(doc.querySelector(HUD_SELECTOR)) : null;
    return { cards, hud: hud ? toFractions(hud, width, height) : null };
}

/** The boxes the post calms for a layout: every card, then the HUD (at most five). */
export function calmRectsOf(layout) {
    if (!layout?.cards?.length) return [];
    const rects = layout.cards.slice(0, MAX_CARDS);
    if (layout.hud) rects.push(layout.hud);
    return rects;
}
