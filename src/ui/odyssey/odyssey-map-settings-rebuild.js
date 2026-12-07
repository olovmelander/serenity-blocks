// @ts-check
/**
 * A Graphics quality or Anti-aliasing chosen on the Odyssey map shows as Settings closes (owner,
 * 2026-12-07). The map builds both in (its chapter and world lanes, particle counts, the scene
 * pass's MSAA: rendering/odyssey/odyssey-quality-profile.js), so only a new build shows them. A
 * change made while an orb plays is built under the return gate (odyssey-world-return.js); one
 * made on the map waited for that too, so the setting looked dead until an orb had been played.
 * Now the map is built again under its own ODYSSEY cover, framed on the orb that was selected.
 * The render scale and the frame rate need none of this: the board follows them live.
 */
import {
    dismissCinematicLoadingOverlay, waitForCinematicLoadingOverlayPresented,
} from '../cinematic-loading-overlay.js';
import { canNavigateOdysseyMap } from './odyssey-map-input.js';

/** The ODYSSEY cover's element id (ui/cinematic-loading-overlay.js). */
const COVER_ID = 'cinematic-loading-overlay';

/**
 * Whether the map may be built again now: it is what is on screen (no sheet, navigator, journey,
 * first arrival or orb starting: canNavigateOdysseyMap), no return, journey flow, journey ending
 * or opening sweep is under way, and no rebuild already is.
 * @param {any} mode the OdysseyMode
 * @param {Document} [doc]
 * @returns {boolean}
 */
export function canRebuildOdysseyMap(mode, doc = globalThis.document) {
    if (!mode?.boardController || mode._mapSettingsRebuild) return false;
    if (!canNavigateOdysseyMap(mode, doc)) return false;
    return !mode._boardReturnOperation && !mode._journeyFlowOperation && !mode._journeyEnding
        && !Number.isFinite(mode._openingSweepTo);
}

/**
 * Build the map again when the settings no longer match the one built (needsQualityRebuild).
 * @param {any} mode the OdysseyMode
 * @param {Document} [doc]
 * @returns {Promise<boolean>} whether a new map was built and shown
 */
export async function rebuildOdysseyMapForSettings(mode, doc = globalThis.document) {
    if (!canRebuildOdysseyMap(mode, doc)) return false;
    const reason = mode.boardController.needsQualityRebuild?.();
    if (!reason) return false;
    const generation = mode._boardPresentationGeneration || 0;
    const isCurrent = () => Boolean(mode.isActive && mode.isInBoardView)
        && (mode._boardPresentationGeneration || 0) === generation;
    // The orb the map was on, else the one that waits to be played (where the map opens).
    const selected = Number.isFinite(mode.selectedLevelId) ? mode.selectedLevelId : mode._resolveRevealLevelId?.();
    const focusLevelId = Number.isFinite(selected) ? selected : null;
    console.log(`[Odyssey] Settings closed with a new ${reason}: building the map again`);
    // Truthy while it runs; holds the cover it put up, for the watch to take away (below).
    const rebuild = { cover: null };
    mode._mapSettingsRebuild = rebuild;
    try {
        // No orb starts and no key moves the map while it is rebuilt (canNavigateOdysseyMap).
        mode._lockOdysseyBoardForLaunch();
        mode._showCinematicLoadingOverlay();
        rebuild.cover = doc?.getElementById?.(COVER_ID) ?? null;
        await waitForCinematicLoadingOverlayPresented();
        if (!isCurrent()) {
            // Leaving Odyssey took the cover away with the watch; anything else keeps the map.
            if (mode.isActive) await mode._dismissCinematicLoadingOverlay();
            return false;
        }
        mode._disposeOdysseyBoard();
        const shown = await mode._showBoardView({ focusLevelId, seatOnFocus: focusLevelId !== null });
        return shown !== false && isCurrent();
    } catch (error) {
        console.error('[Odyssey] Building the map again for the new settings failed:', error);
        try {
            await mode._dismissCinematicLoadingOverlay();
        } catch {
            // The cover is best effort here; the build's own error is the one surfaced.
        }
        return false;
    } finally {
        mode._mapSettingsRebuild = false;
    }
}

/**
 * Take away the cover a running rebuild put up, when Odyssey is left under it. Settings opens
 * under the cover (Escape), and its Change game mode leaves Odyssey; the mode's own cleanup does
 * not remove this cover, which then stayed over the main menu. Only that cover goes: one another
 * mode has put up since is not this rebuild's.
 * @param {any} mode the OdysseyMode
 * @param {Document} [doc]
 */
function releaseRebuildCover(mode, doc = globalThis.document) {
    const cover = mode?._mapSettingsRebuild?.cover;
    if (!cover || doc?.getElementById?.(COVER_ID) !== cover) return;
    dismissCinematicLoadingOverlay({ fadeOutMs: 300, minVisibleMs: 0 });
}

/**
 * Rebuild the map when Settings closes over it with a new tier or antialiasing. Every way out of
 * Settings (Close, Escape, B, Start, the Hub) hides the modal; the check runs a task later, after
 * the close's own resume (main.js onSettingsClose). Stopping the watch (leaving Odyssey) takes
 * away the cover of a rebuild still running.
 * @param {any} mode the OdysseyMode
 * @param {Window} [win]
 * @returns {() => void} stop watching
 */
export function watchOdysseyMapSettings(mode, win = globalThis.window) {
    if (!win?.addEventListener) return () => {};
    let timer = null;
    const onHidden = (/** @type {any} */ event) => {
        if (event?.detail?.modalName !== 'settings') return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            timer = null;
            rebuildOdysseyMapForSettings(mode).catch(() => {});
        }, 0);
    };
    win.addEventListener('modalHidden', onHidden);
    return () => {
        clearTimeout(timer);
        timer = null;
        win.removeEventListener('modalHidden', onHidden);
        releaseRebuildCover(mode);
    };
}
