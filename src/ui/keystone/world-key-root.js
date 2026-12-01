// @ts-check
/**
 * Writes the world key (world-key.js) onto the page when the world changes: the CSS custom
 * properties --sb-world-key, --sb-world-key-rgb, --sb-world-label and --sb-world-label-rgb on
 * <html>, which the solo HUD's plates read with today's look as their fallback
 * (keystone-solo.css, keystone-overlays.css, stillfall.css). A theme with no baked palette
 * removes them, so the fallback shows.
 *
 * It runs on the event bus's THEME_CHANGED and once when installed, never per frame. Nothing
 * transitions: the theme change has its own, and the performance rules animate only opacity and
 * transform. Record: docs/MENU_UI_OVERHAUL_2026-10.md §11.
 */
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { worldKeyFor } from './world-key.js';

export const WORLD_KEY_PROPERTIES = Object.freeze({
    key: '--sb-world-key',
    keyRgb: '--sb-world-key-rgb',
    label: '--sb-world-label',
    labelRgb: '--sb-world-label-rgb',
});

let installed = false;

/**
 * Put a theme's key on an element (the page's root by default), or take it off for a theme
 * without one. Writes only when the theme differs from the one already applied there.
 * @param {string|null|undefined} themeId
 * @param {HTMLElement|null} [root]
 * @returns {ReturnType<typeof worldKeyFor>}
 */
export function applyWorldKey(themeId, root = typeof document === 'undefined' ? null : document.documentElement) {
    const worldKey = worldKeyFor(themeId);
    if (!root?.style) return worldKey;
    const id = worldKey ? themeId : '';
    if (root.dataset?.worldKey === id) return worldKey;
    Object.entries(WORLD_KEY_PROPERTIES).forEach(([field, property]) => {
        if (worldKey) root.style.setProperty(property, worldKey[field]);
        else root.style.removeProperty(property);
    });
    if (root.dataset) root.dataset.worldKey = id;
    return worldKey;
}

/** Follow the world from now on: on every THEME_CHANGED, and the one on screen now. */
export function installWorldKey() {
    if (installed || typeof document === 'undefined') return;
    installed = true;
    eventBus.on(EVENTS.THEME_CHANGED, (payload) => applyWorldKey(payload?.themeName));
    const themes = typeof window === 'undefined' ? null : /** @type {any} */ (window).serenityBlocks?.themeManager;
    if (themes?.activeTheme) applyWorldKey(themes.activeThemeName);
}
