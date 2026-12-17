// @ts-check
/**
 * @fileoverview Pause as a breath: the pause is a small plate over the living world.
 *
 * The settings modal (#settings-modal) still owns the pause: while it is visible the game
 * stays paused, and closing it resumes (main.js, modals.js). In a game it has two views,
 * `data-view="plate" | "sheet"`:
 *
 * - **plate**: what a pause opens on (Esc, a pad's Start, the rail's Settings button,
 *   the focus-loss pause). The mode's name, "Paused", Resume as the one coral, then rows:
 *   Odyssey's ways (Retry orb, Back to map, Chapters, and between orbs the flow to the next
 *   orb), Settings, Serenity Hub, Main menu and, on desktop, Quit game. Resume, Esc, B and
 *   Start close it, which resumes.
 * - **sheet**: today's Settings, reached from the plate's Settings row. Close, Esc, B and
 *   Start go back to the plate there; they do not resume.
 *
 * From the main menu there is no plate: Settings is just the sheet.
 *
 * While the pause is open over a game the 2D game layer steps aside (body.sb-pause-aside),
 * so the world is the picture. Not in an online match (it keeps going) and not on Odyssey's
 * journey between orbs (nothing is paused there).
 *
 * Styles: public/styles/keystone-pause.css. Record: docs/MENU_UI_OVERHAUL_2026-10.md §12.
 */
import { getThemeMeta } from '../themes/theme-registry.js';
import { odysseyAtlasLandscapeUrl, shortOdysseyChapterName } from './odyssey/odyssey-chapter-art.js';

export const PAUSE_VIEW = Object.freeze({ PLATE: 'plate', SHEET: 'sheet' });

/** On <body> while the 2D game layer is faded out behind the pause (keystone-pause.css). */
export const PAUSE_ASIDE_CLASS = 'sb-pause-aside';

export const PAUSED_MODE_NAMES = Object.freeze({
    single: 'Single Player',
    infinity: 'Infinity',
    serenity: 'Serenity',
    odyssey: 'Odyssey',
    'local-multiplayer': 'Local Versus',
    'online-multiplayer': 'Online Versus',
    stillfall: 'Stillfall',
});

/**
 * @typedef {'pause'|'journey'|'menu'} PauseContext
 * @typedef {{
 *   context: PauseContext,
 *   modeId?: string|null,
 *   orb?: { id: number|string, name: string }|null,
 *   onMap?: boolean,
 *   chapter?: { id: number, name: string },
 *   flow?: boolean,
 *   destination?: { id: number, name: string, pathLabel?: string },
 *   run?: { progress: string, clock: string, focusMode: boolean, victoryLap: boolean },
 * }} PauseState
 */

/**
 * Where Settings was opened from. `pause`: a mode is running. `journey`: Odyssey between
 * orbs (its map, a chapter's arrival, an orb's results), in a mode but not in a game.
 * `menu`: the main menu, or no mode at all.
 * @param {any} [doc]
 * @param {any} [win]
 * @returns {PauseState}
 */
export function readPauseState(
    doc = typeof document === 'undefined' ? null : document,
    win = typeof window === 'undefined' ? null : window,
) {
    const onMainMenu = Boolean(doc?.body?.classList?.contains('start-modal-open'));
    const mode = onMainMenu ? null : win?.serenityBlocks?.gameModeManager?.getCurrentMode?.();
    const modeId = mode?.getModeId?.() ?? null;
    /** @type {PauseContext} */
    let context = 'menu';
    if (mode?.isRunning) context = 'pause';
    else if (modeId === 'odyssey' && mode.isActive) context = 'journey';
    // An orb in progress can be retried or left for the map; the settled map opens its chapters.
    const orb = context === 'pause' && modeId === 'odyssey' && !mode.isInBoardView
        ? mode.currentLevelConfig || null
        : null;
    const onMap = context === 'journey' && mode.isOnOdysseyMap?.() === true;
    const destination = onMap && mode.levelRegistry?.resolveLevelPresentation?.(mode.odysseyState?.currentLevel);
    const chapterId = (orb || destination)?.chapter;
    const chapter = chapterId && mode.levelRegistry?.getChapter?.(chapterId);
    const run = orb && mode.odysseyHUD?.getPauseSummary?.();
    // The journey's own preference: whether a clear rides on to the next orb (on unless turned off).
    const flow = context === 'journey'
        ? win?.serenityBlocks?.settingsManager?.get?.()?.odysseyAutoContinue !== false : undefined;
    return {
        context,
        modeId,
        orb,
        onMap,
        ...(flow !== undefined && { flow }),
        ...(chapter && { chapter }),
        ...(destination && { destination }),
        ...(run && { run }),
    };
}

/**
 * What the plate says, by context.
 * @param {PauseState} state
 * @returns {{ eyebrow: string, title: string, note: string, resume: string }}
 */
export function pauseCopy({
    context, modeId = null, orb = null, onMap = false, chapter, destination, run,
}) {
    const place = chapter ? `Odyssey · ${shortOdysseyChapterName(chapter.name)}` : 'Odyssey';
    if (context === 'journey') {
        // The menu can also open after a failed save. Describe the destination without
        // making a promise about storage.
        return {
            eyebrow: place,
            title: onMap ? 'Journey map' : 'Journey',
            note: destination ? `Current orb ${destination.id} · ${destination.pathLabel || destination.name}` : '',
            resume: onMap ? 'Back to the map' : 'Back to Odyssey',
        };
    }
    if (orb && run) {
        return {
            eyebrow: place,
            title: 'Paused',
            note: `Orb ${orb.id} · ${orb.name}`,
            resume: 'Resume',
        };
    }
    if (modeId === 'serenity') {
        return {
            eyebrow: 'Serenity',
            title: 'Paused',
            note: 'Change keys and buttons in Settings › Controls › Serenity.',
            resume: 'Resume',
        };
    }
    if (modeId === 'online-multiplayer') {
        return {
            eyebrow: 'Online Versus',
            title: 'Match in progress',
            note: 'Online matches keep going while this is open.',
            resume: 'Back to the match',
        };
    }
    return {
        eyebrow: PAUSED_MODE_NAMES[/** @type {keyof typeof PAUSED_MODE_NAMES} */ (modeId)] || 'Serenity Blocks',
        title: 'Paused',
        note: orb ? `Orb ${orb.id} · ${orb.name} waits where you left it.` : 'Your game waits where you left it.',
        resume: 'Resume',
    };
}

/**
 * Odyssey's own rows: Retry orb and Back to map during an orb, Chapters on the settled map.
 * @param {PauseState} state
 * @returns {{ retry: boolean, map: boolean, chapters: boolean }}
 */
export function odysseyWays({
    context, orb = null, onMap = false, run,
}) {
    return { retry: Boolean(orb) && !run?.victoryLap, map: Boolean(orb), chapters: context === 'journey' && onMap };
}

/**
 * Whether the 2D game layer steps aside: a paused game only. An online match keeps going
 * under the plate, and Odyssey's journey has no game layer to move.
 * @param {PauseState} state
 */
export function pauseStepsAside({ context, modeId = null }) {
    return context === 'pause' && modeId !== 'online-multiplayer';
}

/**
 * The view Settings opens on: the plate in a game, the sheet from the main menu.
 * @param {PauseContext} context
 */
export function openingView(context) {
    return context === 'menu' ? PAUSE_VIEW.SHEET : PAUSE_VIEW.PLATE;
}

/** @param {any} modal @returns {boolean} whether the plate is the view now */
export function isPausePlate(modal) {
    return modal?.getAttribute?.('data-view') === PAUSE_VIEW.PLATE;
}

/** @param {any} modal @returns {boolean} whether this is the sheet one step in from the plate */
function isSheetOverPlate(modal) {
    const context = modal?.getAttribute?.('data-context');
    return modal?.getAttribute?.('data-view') === PAUSE_VIEW.SHEET && (context === 'pause' || context === 'journey');
}

/**
 * Write the plate for a state: its words, and which of Odyssey's rows show.
 * @param {any} modal #settings-modal
 * @param {PauseState} state
 */
export function writePausePlate(modal, state) {
    const copy = pauseCopy(state);
    const set = (/** @type {string} */ selector, /** @type {string} */ text) => {
        const element = modal.querySelector?.(selector);
        if (element) element.textContent = text;
        return element;
    };
    set('#pause-mode', copy.eyebrow);
    const title = set('#pause-title', copy.title);
    // A long title ("Match in progress") is set smaller, so it keeps to one line.
    title?.setAttribute?.('data-long', String(copy.title.length > 13));
    const note = set('#settings-pause-note', copy.note);
    if (note) note.hidden = !copy.note;
    set('#settings-resume-btn > span', copy.resume);
    const { chapter, run } = state;
    const plate = modal.querySelector?.('#pause-plate');
    if (plate?.dataset) {
        if (chapter) {
            plate.dataset.odyChapter = String(chapter.id);
            plate.style.setProperty('--ody-art', `url("${odysseyAtlasLandscapeUrl(chapter)}")`);
        } else {
            delete plate.dataset.odyChapter;
            plate.style?.removeProperty('--ody-art');
        }
        plate.setAttribute?.('aria-describedby', run ? 'settings-pause-note pause-odyssey-run' : 'settings-pause-note');
    }
    const detail = modal.querySelector?.('#pause-odyssey-run');
    if (detail) detail.hidden = !run;
    set('#pause-odyssey-progress', run?.progress || '');
    set('#pause-odyssey-time', run?.clock || '');
    const focus = modal.querySelector?.('#pause-odyssey-focus');
    if (focus) {
        focus.hidden = !run;
        focus.setAttribute('aria-pressed', String(Boolean(run?.focusMode)));
    }
    // The flow preference stands with the journey's rows (the map, an arrival, a result): it
    // says which way it is set each time the plate opens.
    const flow = modal.querySelector?.('#pause-odyssey-flow');
    if (flow) {
        flow.hidden = state.context !== 'journey';
        flow.setAttribute?.('aria-pressed', String(state.flow !== false));
    }
    // Both old ways out of a victory lap bank the result. Name that one action once.
    set('#settings-odyssey-map-btn > span', run?.victoryLap ? 'Finish orb' : 'Back to map');
    const offered = odysseyWays(state);
    modal.querySelectorAll?.('.settings-pause__odyssey').forEach((/** @type {any} */ button) => {
        button.hidden = !offered[/** @type {keyof typeof offered} */ (button.dataset?.odysseyAction)];
    });
    return copy;
}

/**
 * Flip the journey's flow preference from its row on the plate: saved at once, and the row says
 * the new state. The completion sheet's own switch reads the same setting.
 * @param {any} button #pause-odyssey-flow
 * @param {any} settingsManager
 * @returns {boolean} whether a clear now rides on to the next orb
 */
export function togglePauseFlow(button, settingsManager) {
    const enabled = button?.getAttribute?.('aria-pressed') !== 'true';
    settingsManager?.update?.({ odysseyAutoContinue: enabled });
    settingsManager?.save?.();
    button?.setAttribute?.('aria-pressed', String(enabled));
    return enabled;
}

/**
 * Switch the modal's view. The dialog is named by the view's own title.
 * @param {any} modal #settings-modal
 * @param {'plate'|'sheet'} view
 * @param {{ focus?: string|null }} [options] a selector inside the modal to focus afterwards
 */
export function showPauseView(modal, view, { focus = null } = {}) {
    if (!modal?.setAttribute) return;
    modal.setAttribute('data-view', view);
    modal.setAttribute('aria-labelledby', view === PAUSE_VIEW.PLATE ? 'pause-title' : 'settings-title');
    if (focus) modal.querySelector?.(focus)?.focus?.({ preventScroll: true });
}

/**
 * The player's reduced-motion choice: Settings > Reduce motion, or the system preference. Read
 * here and not from themes/shared/reduced-motion.js: that folder is a chunk that brings three,
 * and this module is on the boot path (scripts/check-boot-closure.mjs).
 */
function reducedMotion(/** @type {any} */ win) {
    return win?.settings?.reducedMotion === true
        || win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

/**
 * Ask the world to look at the page again. The worlds draw calm zones behind the well and the
 * ledger, and re-read where those are only when told (their own scheduleLayoutReads: on frame
 * time, now and twice more within 1.5 s). The layer that steps aside is hidden once it has
 * faded, so the zones fade with it, and they return with it on resume.
 */
function rereadWorldLayout(/** @type {any} */ win) {
    win?.serenityBlocks?.themeManager?.activeTheme?.scheduleLayoutReads?.();
}

/** The active theme's display name (players see "Neon Quarter", not its id), or ''. */
function worldName(/** @type {any} */ win) {
    const themes = win?.serenityBlocks?.themeManager;
    const id = themes?.activeTheme ? themes.activeThemeName : null;
    return id ? getThemeMeta(id)?.displayName || '' : '';
}

/**
 * Settings has just been shown: put it on its opening view, name the world, start the breath
 * on its in-breath and let the game step aside.
 * @param {any} modal #settings-modal
 * @param {PauseState} state
 * @param {{ doc?: any, win?: any }} [options]
 * @returns {'plate'|'sheet'}
 */
export function openPauseView(modal, state, {
    doc = typeof document === 'undefined' ? null : document,
    win = typeof window === 'undefined' ? null : window,
} = {}) {
    const view = openingView(state.context);
    showPauseView(modal, view);
    const aside = pauseStepsAside(state);
    doc?.body?.classList?.toggle(PAUSE_ASIDE_CLASS, aside);
    // Kept on the modal through its closing fade, so the veil does not change as it leaves.
    modal?.setAttribute?.('data-aside', String(aside));
    if (aside) rereadWorldLayout(win);

    const caption = modal?.querySelector?.('#pause-world');
    if (caption) {
        const name = state.context === 'pause' && !state.run ? worldName(win) : '';
        const label = caption.querySelector?.('#pause-world-name');
        if (label) label.textContent = name;
        caption.hidden = !name;
    }

    const plate = modal?.querySelector?.('#pause-plate');
    if (plate && view === PAUSE_VIEW.PLATE) {
        // The game's own Reduce motion; the system preference has its media query too.
        if (plate.dataset) plate.dataset.reducedMotion = String(reducedMotion(win));
        // The cells start on the in-breath each time the plate opens (they hold their place
        // while the modal is hidden). Once per open: no frame loop, no layout read.
        plate.getAnimations?.({ subtree: true }).forEach((/** @type {any} */ animation) => {
            animation.currentTime = 0;
        });
    }
    return view;
}

/**
 * Settings has closed: the game layer returns, and the world finds the board again.
 * @param {any} [doc]
 * @param {any} [win]
 */
export function closePauseView(
    doc = typeof document === 'undefined' ? null : document,
    win = typeof window === 'undefined' ? null : window,
) {
    const wasAside = doc?.body?.classList?.contains?.(PAUSE_ASIDE_CLASS) === true;
    doc?.body?.classList?.remove(PAUSE_ASIDE_CLASS);
    if (wasAside) rereadWorldLayout(win);
}

/** The plate's Settings row: on to the sheet, focus on its current section tab. */
export function openSheetFromPlate(/** @type {any} */ modal) {
    showPauseView(modal, PAUSE_VIEW.SHEET, { focus: '.settings-tab.active' });
}

let closingOutright = false;

/**
 * Close, Esc, B and Start in the sheet view of a pause: back to the plate, focus on its
 * Settings row. Anywhere else nothing happens here and the caller closes the modal.
 * @param {any} modal #settings-modal
 * @returns {boolean} true when it went back to the plate (the modal stays open, the game paused)
 */
export function backToPausePlate(modal) {
    if (closingOutright || !isSheetOverPlate(modal)) return false;
    showPauseView(modal, PAUSE_VIEW.PLATE, { focus: '#pause-settings-btn' });
    return true;
}

/**
 * Close Settings for good from either view: for a way out of the pause itself that is not on
 * the plate (a controller's Hub button over the sheet).
 * @param {any} [doc]
 */
export function closeSettingsOutright(doc = typeof document === 'undefined' ? null : document) {
    const close = doc?.getElementById?.('close-settings');
    if (!close) return false;
    closingOutright = true;
    try {
        close.click();
    } finally {
        closingOutright = false;
    }
    return true;
}
