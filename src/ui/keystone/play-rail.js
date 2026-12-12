/**
 * @fileoverview The play rail: every mode's in-game controls — Chapters (Odyssey's board
 * view), the Serenity Hub and Settings, in that order, Settings outermost — as one small
 * tray in the top-right corner, identical in every mode: the same place, size, icons,
 * names and keys. The bottom of the screen belongs to the game: boards, chat, stats,
 * touch controls and toasts; each mode keeps the corner free (online versus reserves the
 * top of its info column, level with the spectator toolbar).
 *
 * The tray rests dimmed while you play; the first runs of each mode open it once to name
 * its controls.
 *
 * The rail adopts the existing controls (#odyssey-navigator-btn, #serenity-hub-icon,
 * #settings-btn-global): their ids, handlers and the code that shows, hides or activates
 * them keep working; the rail only gives them one home, one look, their names and keys.
 *
 * Keys: Esc (Start on a pad) opens Settings in every mode but Serenity, where Esc goes
 * back to the menu and Start opens it. The Hub key (H unless rebound) opens the Hub in
 * every mode, and so does the pad's View (Serenity's Hub binding: gamepad-controller.js);
 * Serenity Mode handles its own. Stillfall's View opens its puzzle atlas instead, so there
 * the Hub tile names no pad button (Start, then Serenity Hub, reaches it).
 *
 * Styles: public/styles/keystone-overlays.css (`#sb-play-rail`). Record:
 * docs/MENU_UI_OVERHAUL_2026-10.md §5.5.
 */

import { escapeHtml } from '../../utils/dom-safety.js';
import { menuCoversGame } from '../sheet-input.js';
import { openSerenityHub } from '../serenity-hub/hub-launcher.js';

const RAIL_ID = 'sb-play-rail';
const SETTINGS_ID = 'settings-btn-global';
const HUB_ID = 'serenity-hub-icon';
const NAVIGATOR_ID = 'odyssey-navigator-btn';
/** Full surfaces whose own header ends just before the folded tray: a peek would cover it. */
const RAIL_SHY_SURFACES = '#stillfall-atlas:not([hidden])';
/** Left to right; the corner belongs to Settings. */
const TILE_IDS = [NAVIGATOR_ID, HUB_ID, SETTINGS_ID];
const MODE_EVENTS = ['modeActivated', 'modeStarted', 'modeStopped', 'modeDeactivated'];
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', '&#9776;', 'L3', 'R3',
    '&uarr;', '&darr;', '&larr;', '&rarr;'];

/** How many runs of each mode open the tray to name its controls, and for how long. */
const PEEK_RUNS = 3;
const PEEK_MS = 3600;
const FOLD_MS = 520;
const PEEK_DELAY_MS = 3200;
const PEEK_WAIT_MS = 450;
const PEEK_WAIT_TRIES = 24;
const PEEK_STORE = 'serenity.playRail.peeks';

let rail = null;
let modeWatchBound = false;
let peekTimer = null;
const labels = new WeakMap();
const lazyHubTiles = new WeakSet();

/** The Hub tile (and the dock's button, which clicks it) before the Hub has loaded: build and open it. */
function onHubTileClick() {
    if (window.serenityBlocks?.serenityHub) return; // built: its own handler toggles it
    openSerenityHub().catch((error) => console.warn('[PlayRail] Could not open the Serenity Hub:', error));
}

function keycap(text, kind) {
    return `<kbd class="sb-kbd" data-${kind}>${text}</kbd>`;
}

function currentSettings() {
    const app = typeof window !== 'undefined' ? window : null;
    return app?.settingsManager?.get?.() || app?.settings || {};
}

/** The key that opens the Hub: Serenity's binding, so it is one key everywhere. */
function hubKey() {
    const key = currentSettings().serenityKeyBindings?.toggleHub;
    return typeof key === 'string' && key ? key : 'h';
}

/**
 * The pad button that opens the Hub in this mode: Serenity's Hub binding (View by default),
 * or View where that binding plays the game (Y rotates outside Serenity). Stillfall's View
 * is its puzzle atlas, so there the tile names none.
 */
function hubPadKeycap(modeId) {
    if (modeId === 'stillfall') return '';
    const bound = currentSettings().serenityGamepadBindings?.toggleHub;
    let button = Number.isInteger(bound) ? bound : 8;
    if (modeId !== 'serenity' && padButtonPlaysTheGame(button)) button = 8;
    return keycap(PAD_NAMES[button] || 'View', 'pad');
}

/** True when a pad button plays the game for player 1 (rebound controls). */
function padButtonPlaysTheGame(button) {
    return Object.values(currentSettings().gamepadBindings || {}).includes(button);
}

/** A binding as its keycap reads; a rebound key is the player's text, so it is escaped. */
function keyName(key) {
    return escapeHtml(key.length === 1 ? key.toUpperCase() : key);
}

function currentModeId() {
    if (document.body?.classList.contains('start-modal-open')) return '';
    const manager = window.serenityBlocks?.gameModeManager;
    return manager?.currentModeId || manager?.getCurrentMode?.()?.getModeId?.() || '';
}

/** What a tile is called, and which keys reach it, in the mode being played. */
function describe(id, modeId) {
    const serenity = modeId === 'serenity';
    if (id === SETTINGS_ID) {
        // Serenity gives Escape to "back to the menu"; Start opens Settings in every mode.
        const settingsKey = serenity ? currentSettings().serenityGamepadBindings?.openSettings : 9;
        const pad = PAD_NAMES[settingsKey] || '&#9776;';
        return { text: 'Settings', keys: (serenity ? '' : keycap('Esc', 'key')) + keycap(pad, 'pad') };
    }
    if (id === HUB_ID) {
        return { text: 'Serenity Hub', keys: keycap(keyName(hubKey()), 'key') + hubPadKeycap(modeId) };
    }
    return { text: 'Chapters', keys: '' };
}

function labelOf(tile) {
    let label = labels.get(tile);
    if (!label) {
        label = document.createElement('span');
        label.className = 'sb-play-rail__label';
        // The tile's accessible name says it; the label is what sighted players read.
        label.setAttribute('aria-hidden', 'true');
        tile.appendChild(label);
        labels.set(tile, label);
    }
    return label;
}

function bindModeWatch(onChange) {
    const manager = window.serenityBlocks?.gameModeManager;
    if (modeWatchBound || typeof manager?.on !== 'function') return;
    modeWatchBound = true;
    MODE_EVENTS.forEach((event) => manager.on(event, () => onChange(event)));
}

/** Re-label the tiles for the mode now being played. Cheap; safe to call often. */
export function refreshPlayRail() {
    if (!rail) return;
    bindModeWatch(onModeEvent);
    const modeId = currentModeId();
    rail.dataset.mode = modeId || 'menu';
    if (!modeId) stopPeek();
    TILE_IDS.forEach((id) => {
        const tile = document.getElementById(id);
        if (!tile || tile.parentElement !== rail) return;
        const { text, keys } = describe(id, modeId);
        const html = `<span class="sb-play-rail__text">${text}</span>${keys}`;
        const label = labelOf(tile);
        if (label.innerHTML !== html) label.innerHTML = html;
        if (tile.getAttribute('aria-label') !== text) tile.setAttribute('aria-label', text);
    });
}

function onModeEvent(event) {
    refreshPlayRail();
    if (event === 'modeStarted') peekForNewcomers();
}

/** Counts this run against the mode's peeks; true while it still has one to give. */
function takePeek(modeId) {
    try {
        const seen = JSON.parse(window.localStorage.getItem(PEEK_STORE) || '{}');
        const runs = Number(seen[modeId]) || 0;
        if (runs >= PEEK_RUNS) return false;
        seen[modeId] = runs + 1;
        window.localStorage.setItem(PEEK_STORE, JSON.stringify(seen));
    } catch { /* no storage: name the controls every run rather than never */ }
    return true;
}

function stopPeek() {
    clearTimeout(peekTimer);
    peekTimer = null;
    rail?.classList.remove('is-peek', 'is-folding');
}

/** Fold the named tray back to its icons, unless the pointer or focus is on it. */
function fold() {
    if (!rail?.classList.contains('is-peek')) return;
    if (rail.matches?.(':hover, :focus-within')) {
        peekTimer = setTimeout(fold, 700);
        return;
    }
    rail.classList.replace('is-peek', 'is-folding');
    peekTimer = setTimeout(stopPeek, FOLD_MS);
}

/**
 * Fold a running peek at once: a surface that opens under the tray (Stillfall's atlas) keeps
 * its header to the folded width, and the named tray covered its Close.
 */
export function foldPlayRailPeek() {
    if (rail?.classList.contains('is-peek') || rail?.classList.contains('is-folding')) stopPeek();
}

/** True when the tray is what the player sees at its own centre (no loading veil on it). */
function trayIsSeen() {
    const box = rail.getBoundingClientRect?.();
    if (!box?.width || typeof document.elementFromPoint !== 'function') return Boolean(box?.width);
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(hit && rail.contains(hit));
}

/**
 * The first runs of each mode open the tray for a moment so its controls are named
 * where they live. Touch has no keys to teach.
 */
function peekForNewcomers() {
    const modeId = currentModeId();
    if (!rail || !modeId || peekTimer) return;
    if (modeId === 'serenity' && window.matchMedia?.('(max-width: 640px)').matches) return;
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) return;
    let tries = 0;
    const attempt = () => {
        peekTimer = null;
        if (!rail || currentModeId() !== modeId) return;
        // Odyssey's board view is not play, and its header chips sit beside the tray.
        if (document.getElementById(NAVIGATOR_ID)?.classList.contains('visible')) return;
        if (document.querySelector(RAIL_SHY_SURFACES)) return;
        // A mode can start behind its loading veil or countdown: wait until the tray is in view.
        if (!trayIsSeen()) {
            tries += 1;
            if (tries < PEEK_WAIT_TRIES) peekTimer = setTimeout(attempt, PEEK_WAIT_MS);
            return;
        }
        if (!takePeek(modeId)) return;
        // Opened from its folded width so the names unroll instead of appearing at once.
        rail.classList.add('is-folding');
        peekTimer = setTimeout(() => {
            rail.classList.replace('is-folding', 'is-peek');
            peekTimer = setTimeout(fold, PEEK_MS);
        }, 60);
    };
    // After the countdown most modes open with, while the first pieces fall.
    peekTimer = setTimeout(attempt, PEEK_DELAY_MS);
}

/** True when the key already plays the game for someone (rebound controls). */
function keyPlaysTheGame(key) {
    const { keyBindings, player2KeyBindings } = currentSettings();
    const wanted = key.toLowerCase();
    return [keyBindings, player2KeyBindings].some((bindings) => Object.values(bindings || {})
        .some((bound) => typeof bound === 'string' && bound.toLowerCase() === wanted));
}

/** The Hub key, in every mode Serenity does not already handle. */
function onKeyDown(event) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = hubKey();
    if (String(event.key || '').toLowerCase() !== key.toLowerCase()) return;
    const modeId = currentModeId();
    if (!modeId || modeId === 'serenity') return;
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (keyPlaysTheGame(key)) return;

    const hub = window.serenityBlocks?.serenityHub;
    if (document.body.classList.contains('serenity-hub-open')) {
        if (!hub?.hide) return;
        event.preventDefault();
        hub.hide();
        return;
    }
    // Settings (and anything else modal, a multiplayer screen too) owns the keyboard while
    // it is open.
    if (document.querySelector('.modal.visible') || menuCoversGame()) return;
    const tile = document.getElementById(HUB_ID);
    if (!tile || !rail?.contains(tile)) return;
    event.preventDefault();
    tile.click();
}

/** Move the controls into the rail, in order, wherever they were created. A tile already
 * in its place is left alone, so a focused control never loses focus. */
function adoptTiles() {
    let previous = null;
    TILE_IDS.forEach((id) => {
        const tile = document.getElementById(id);
        if (!tile) return;
        if (id === HUB_ID && !lazyHubTiles.has(tile)) {
            lazyHubTiles.add(tile);
            tile.addEventListener?.('click', onHubTileClick);
        }
        const slot = previous ? previous.nextElementSibling : rail.firstElementChild;
        if (tile !== slot) rail.insertBefore(tile, slot);
        previous = tile;
    });
    refreshPlayRail();
}

/**
 * Create the rail once and keep it furnished and in place.
 * @returns {HTMLElement|null}
 */
export function installPlayRail() {
    if (rail || typeof document === 'undefined' || !document.body) return rail;
    rail = document.createElement('nav');
    rail.id = RAIL_ID;
    rail.className = 'sb-play-rail';
    rail.setAttribute('aria-label', 'Game controls');
    document.body.appendChild(rail);
    adoptTiles();

    if (typeof MutationObserver === 'function') {
        new MutationObserver((records) => {
            const arrived = records.some((record) => Array.from(record.addedNodes)
                .some((node) => TILE_IDS.includes(node.id)));
            if (arrived) adoptTiles();
        }).observe(document.body, { childList: true });
    }
    window.addEventListener('modalShown', refreshPlayRail);
    window.addEventListener('modalHidden', refreshPlayRail);
    document.addEventListener('keydown', onKeyDown);
    return rail;
}
