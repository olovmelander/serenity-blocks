/**
 * THE OPENING SWEEP (2026-11-01; the owner: "when Odyssey Mode starts, it should always begin at
 * the start of the path in Chapter 1, and then pan a bit faster to the current unfinished orb").
 *
 * The mode's side of it (the board's is OdysseyBoardController.playOpeningSweep): on entry the
 * board is built at orb 1, around chapter 1 and with the music of the orb it will fly to; once the
 * map is on screen it sweeps there, and that orb's panel opens on arrival (onLevelSelect). Without
 * a sweep the map opens framed on the orb at once, as before: no orb to open on (a fresh journey's
 * welcome), orb 1 itself, reduced motion, or `?odysseyOpeningSweep=0`.
 * Record: docs/ODYSSEY_OPENING_SWEEP_2026-11.md.
 */

import { odysseyChapterHorizon } from './odyssey-chapter-horizon.js';
import { shortOdysseyChapterName } from './odyssey-navigator-model.js';

/** The map can be parked across a level, including during a flight. */
export function clearOdysseyChapterCue(mode) {
    clearTimeout(mode.chapterArrivalCueTimer);
    mode.chapterArrivalCueTimer = null;
    globalThis.document?.getElementById('odyssey-chapter-arrival-card')?.classList.remove('visible');
    const overlay = globalThis.document?.getElementById('odyssey-board-overlay');
    if (overlay?.dataset) delete overlay.dataset.opening;
}

/** One title at a time, whether the player or the opening is driving the map. */
export function showOdysseyChapterCue(mode, arrival) {
    if (mode._chapterFlowActive) return;
    const id = Number(arrival.chapterId);
    if (!Number.isFinite(id)) return;
    const chapter = mode.levelRegistry.getChapter(id);
    const card = globalThis.document?.getElementById('odyssey-chapter-arrival-card');
    if (!card || !chapter) return;

    const opening = card.parentElement?.dataset.opening === 'true';
    const reduced = mode.deps?.settingsManager?.get?.()?.reducedMotion === true
        || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const reveal = () => {
        const kicker = document.getElementById('odyssey-arrival-kicker');
        const art = document.getElementById('odyssey-arrival-art');
        const title = document.getElementById('odyssey-arrival-title');
        const subtitle = document.getElementById('odyssey-arrival-subtitle');
        if (card.dataset) {
            card.dataset.odyChapter = String(id);
            card.dataset.opening = String(opening);
            card.dataset.still = String(Boolean(reduced));
        }
        if (kicker) kicker.textContent = `Chapter ${id}`;
        if (art) art.innerHTML = odysseyChapterHorizon(id);
        if (title) title.textContent = shortOdysseyChapterName(chapter.name) || arrival.profile?.name || '';
        if (subtitle) subtitle.textContent = chapter.subtitle || '';
        card.classList.add('visible');
        mode.chapterArrivalCueTimer = setTimeout(() => {
            card.classList.remove('visible');
            mode.chapterArrivalCueTimer = null;
        }, opening ? 2400 : 1900);
    };

    clearTimeout(mode.chapterArrivalCueTimer);
    if (opening && !reduced && card.classList.contains('visible')) {
        // At a fast crossing let the last title dissolve before replacing
        // the words. The next crossing or a skip also cancels this delay.
        card.classList.remove('visible');
        mode.chapterArrivalCueTimer = setTimeout(reveal, 175);
    } else {
        reveal();
    }
}

/**
 * The orb the map sweeps to from orb 1 when the mode starts, or null to open framed on it.
 * @param {object} mode the OdysseyMode
 * @param {?number} revealLevelId the orb the map opens on (OdysseyMode._resolveRevealLevelId)
 * @returns {?number}
 */
export function resolveOdysseyOpeningSweep(mode, revealLevelId) {
    if (!Number.isFinite(revealLevelId) || revealLevelId === 1) return null;
    if (mode?.deps?.settingsManager?.get?.()?.reducedMotion === true) return null;
    try {
        if (new URLSearchParams(globalThis.location?.search || '').get('odysseyOpeningSweep') === '0') return null;
    } catch {
        // No URL: the sweep as default.
    }
    return revealLevelId;
}

/**
 * Decide how the map opens on mode entry: remembers the sweep's orb on the mode, selects the orb
 * the map opens framed on (none while sweeping: its panel waits for the arrival), and returns the
 * options for OdysseyMode._showBoardView.
 * @param {object} mode the OdysseyMode
 * @param {?number} revealLevelId
 * @returns {object} _showBoardView's options
 */
export function prepareOdysseyOpening(mode, revealLevelId) {
    const sweepTo = resolveOdysseyOpeningSweep(mode, revealLevelId);
    mode._openingSweepTo = sweepTo;
    if (Number.isFinite(sweepTo)) {
        mode.selectedLevelId = null;
        return { focusLevelId: null };
    }
    if (!Number.isFinite(revealLevelId)) return {};
    mode.selectedLevelId = revealLevelId;
    return { focusLevelId: revealLevelId, seatOnFocus: true };
}

/**
 * The board's construction options for a sweep (spread over the ordinary ones): chapters 1-2 built
 * and chapter 1 warmed before the reveal, opened at orb 1, with the sweep's orb's chapter music.
 * @param {object} mode the OdysseyMode
 * @returns {object} {} without a sweep
 */
export function odysseyOpeningBoardOptions(mode) {
    const sweepTo = mode?._openingSweepTo;
    if (!Number.isFinite(sweepTo)) return {};
    return {
        startupChapters: mode._computeEagerStartupChapters(1),
        focusChapter: 1,
        revealLevelId: null,
        musicChapter: mode._chapterOfLevel(sweepTo),
    };
}

/**
 * Fly the freshly revealed map from orb 1 to the sweep's orb. A scroll, an orb choice, leaving the
 * map or an orb starting ends it there.
 * @param {object} mode the OdysseyMode
 */
export function startOdysseyOpeningSweep(mode) {
    const levelId = mode._openingSweepTo;
    mode._openingSweepTo = null;
    const board = mode.boardController;
    if (!Number.isFinite(levelId) || !board?.playOpeningSweep) return;
    const generation = mode._boardPresentationGeneration || 0;
    const isCurrent = () => mode.isActive && mode.isInBoardView && mode.boardController === board
        && generation === (mode._boardPresentationGeneration || 0) && !mode.isEnteringLevel;
    const overlay = globalThis.document?.getElementById('odyssey-board-overlay');
    if (overlay && isCurrent()) {
        overlay.dataset.opening = 'true';
        const start = board.cameraController?.getCurrentPosition?.() ?? 0;
        const chapterId = board.environmentManager?.getBlendState?.(start)?.activeChapter ?? 1;
        mode._showChapterArrivalCue?.({ chapterId });
    }
    // While it flies, a step on the map lands on this orb (odyssey-map-input.js).
    mode._openingFlightTo = levelId;
    board.playOpeningSweep(levelId, { isCurrent }).then((arrived) => {
        if (arrived && isCurrent()) mode.selectedLevelId = levelId;
    }).catch((error) => {
        console.warn('[Odyssey] Opening sweep failed:', error);
    }).finally(() => {
        if (mode._openingFlightTo === levelId) mode._openingFlightTo = null;
        if (overlay && generation === (mode._boardPresentationGeneration || 0)
            && mode.boardController === board) clearOdysseyChapterCue(mode);
    });
}
