/**
 * Keyboard and controller travel on the Odyssey map. Arrows and the D-pad step along the path
 * (orb by orb, or chapter by chapter), Enter and A play the selected orb, Home returns to the
 * first orb and End or X to the one that waits to be played. A click on the header's charm chip, or Y,
 * opens the charm guide the mode hands in (odyssey-charm-guide.js; it is not imported here, since
 * the gamepad controller imports this module at boot and the guide's icons bring three with
 * them). Nothing here owns the map while a sheet, the navigator, a journey flow or the first
 * arrival does.
 *
 * The orb card (odyssey-orb-card-view.js) keeps to the same inputs: a locked orb's action is
 * the travel to the current orb (End, X), never a launch; B opens and closes Details; the keys
 * that read Details scroll it instead of moving the map; and a card put away for the view comes
 * back on the press that would have played its orb unseen.
 *
 * One press is one action on all of it: a held Enter does not press the control that focus
 * moves to, and a controller button held while a sheet closes does nothing on the map until it
 * is let go.
 */
import { getOpenSheet } from '../sheet-input.js';
import { isOdysseyWorldInterlude } from './odyssey-world-interlude.js';
import { reopenOdysseyOrbCard, toggleOdysseyOrbCardDetails } from './odyssey-orb-card-view.js';

const KEY_MOVES = Object.freeze({
    ArrowRight: 'next',
    ArrowLeft: 'previous',
    ArrowUp: 'next-chapter',
    ArrowDown: 'previous-chapter',
    PageUp: 'next-chapter',
    PageDown: 'previous-chapter',
    Home: 'first',
    End: 'current',
});
/** The header chip that opens the charm guide (BoardInfoOverlay.js). */
const CHARM_CHIP_SELECTOR = '#odyssey-header-charms';
const CURRENT_ORB_SELECTOR = '#odyssey-map-current';
const CHAPTER_STOP_SELECTOR = '#odyssey-map-stops .odyssey-map-stop';
/** A locked orb's action on the card: the same travel as the header's current orb. */
const CARD_TRAVEL_SELECTOR = '#level-panel-travel-btn';
/** The card's Details, and the keys that read it (they scroll it; the map stays put). */
const CARD_STORY_SELECTOR = '#level-panel-story';
const READING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
/** Y: free on the map (A plays, Start opens Settings). */
const PAD_CHARMS_BUTTON = 3;
/** B: the card's Details, open and shut. */
const PAD_DETAILS_BUTTON = 1;
/**
 * The map's own surfaces: its header and card, the Chapters button, the navigator, the charm
 * guide and the pause plate. On these a held Enter is one press (see installOdysseyMapInput).
 */
const HELD_ENTER_SURFACES = '#odyssey-board-overlay, #odyssey-navigator-btn, #odyssey-level-select, '
    + '#odyssey-charm-guide, #pause-plate';
const PRESSABLE = 'button, [role="button"], a[href], summary';
const PAD_CURRENT_BUTTON = 2;
const PAD_REPEAT_DELAY_MS = 420;
const PAD_REPEAT_INTERVAL_MS = 180;

const PAD_MOVES = Object.freeze([
    {
        move: 'next', button: 15, axis: 0, sign: 1,
    },
    {
        move: 'previous', button: 14, axis: 0, sign: -1,
    },
    {
        move: 'next-chapter', button: 12, axis: 1, sign: -1,
    },
    {
        move: 'previous-chapter', button: 13, axis: 1, sign: 1,
    },
]);

/**
 * Where a step lands. Pure: the selection, or the orb that waits to be played when none is
 * selected, moves by one orb or to the next or previous chapter's first orb.
 */
export function stepOdysseyMapSelection({
    selectedLevelId = null, currentLevel = 1, totalLevels = 1, chapterStarts = [],
}, move) {
    const total = Math.max(1, Number(totalLevels) || 1);
    const clamp = (id) => Math.max(1, Math.min(total, id));
    const from = clamp(Number.isFinite(selectedLevelId) ? selectedLevelId : (Number(currentLevel) || 1));
    switch (move) {
    case 'next': return clamp(from + 1);
    case 'previous': return clamp(from - 1);
    case 'next-chapter': return chapterStarts.find((start) => start > from) ?? total;
    case 'previous-chapter': {
        const behind = chapterStarts.filter((start) => start < from);
        return behind.length ? behind[behind.length - 1] : 1;
    }
    case 'first': return 1;
    case 'current': return clamp(Number(currentLevel) || 1);
    default: return from;
    }
}

/** Steps that are counted from the orb the map is on: during the opening flight there is none yet. */
const OPENING_SKIPS = new Set(['next', 'previous', 'next-chapter', 'previous-chapter']);

/** The map answers keys and the pad only while it is the thing on screen. */
export function canNavigateOdysseyMap(mode, doc = globalThis.document) {
    if (!mode?.isActive || !mode.isInBoardView || mode.isEnteringLevel || mode.levelCompleting) return false;
    // Built again under its cover for new settings (odyssey-map-settings-rebuild.js).
    if (mode._mapSettingsRebuild) return false;
    if (isOdysseyWorldInterlude(mode) || mode._isOdysseyNavigatorOpen?.() || mode._firstArrival) return false;
    if (doc && (getOpenSheet(doc) || doc.getElementById?.('odyssey-flow-overlay'))) return false;
    return true;
}

export function describeOdysseyMapSelection(mode) {
    // Step from where the map is headed, not where it last settled: the mode hears of a
    // selection only when its focus ends (~0.8 s), so held or quick keys stepped again from
    // the same orb and moved one orb in all (audit 2026-10-18).
    const pending = mode.boardController?.selectedLevelId;
    let selectedLevelId = Number.isFinite(mode.selectedLevelId) ? mode.selectedLevelId : null;
    if (Number.isFinite(pending)) selectedLevelId = pending;
    return {
        selectedLevelId,
        currentLevel: mode.odysseyState?.currentLevel || 1,
        totalLevels: mode.levelRegistry?.getTotalLevels?.() || 1,
        chapterStarts: (mode.levelRegistry?.getAllChapters?.() || [])
            .map((chapter) => chapter?.levelRange?.[0]).filter(Number.isFinite),
    };
}

// The board fills the new card only when the camera settles. Retire the old Play button
// immediately. An interrupted trip must never release the card during its replacement.
const panelTrips = new WeakMap();
async function travelWithCard(board, panel, target, button, focusCard = false) {
    const previous = panelTrips.get(panel);
    previous?.button?.removeAttribute('aria-busy');
    const trip = { button };
    panelTrips.set(panel, trip);
    panel.inert = true;
    button?.setAttribute('aria-busy', 'true');
    try {
        await board.travelToLevel(target);
    } catch (error) {
        console.warn('[Odyssey] Map travel failed:', error);
    } finally {
        if (panelTrips.get(panel) === trip) {
            panelTrips.delete(panel);
            panel.inert = false;
            button?.removeAttribute('aria-busy');
            // The key that asked for the trip from the card finds the new card's action.
            if (focusCard) {
                panel.querySelector?.('#level-panel-play-btn:not([hidden])')?.focus?.({ preventScroll: true });
            }
        }
    }
}

/**
 * Travel to the orb a step lands on. The board's selection callback fills the panel.
 * @param {object} mode
 * @param {string} move
 * @param {number|null} [chapterId]
 * @param {{ focusCard?: boolean }} [options] focus the card's action when the trip ends
 */
export function moveOdysseyMapSelection(mode, move, chapterId = null, { focusCard = false } = {}) {
    if (!canNavigateOdysseyMap(mode)) return null;
    // A step during the journey's ending (odyssey-journey-ending.js) brings the map's UI back.
    mode._journeyEnding?.finish?.();
    // A chapter button visits the first orb, including locked previews, just like stepping
    // between chapters. Only Play tests an unlocked orb for entry.
    let target = move === 'chapter'
        ? mode.levelRegistry?.getChapter?.(chapterId)?.levelRange?.[0]
        : stepOdysseyMapSelection(describeOdysseyMapSelection(mode), move);
    // The opening flight (odyssey-opening-sweep.js) is on its way to the player's orb. A step
    // forward or back cuts the flight short there: the orb beside it was never asked for.
    const flight = mode._openingFlightTo;
    if (Number.isFinite(flight) && OPENING_SKIPS.has(move)) {
        mode._openingFlightTo = null;
        target = flight;
    }
    if (!Number.isFinite(target)) return null;
    const board = mode.boardController;
    const doc = globalThis.document;
    const panel = doc?.getElementById?.('odyssey-level-panel');
    if (panel && board?.travelToLevel) {
        let button;
        if (move === 'current') button = doc.getElementById('odyssey-map-current');
        if (move === 'chapter') button = doc.querySelector(`${CHAPTER_STOP_SELECTOR}[data-ody-chapter="${chapterId}"]`);
        travelWithCard(board, panel, target, button, focusCard);
    } else board?.selectLevel?.(target);
    return target;
}

/** Play the selected orb when it is open. */
export function playOdysseyMapSelection(mode) {
    if (!canNavigateOdysseyMap(mode)) return false;
    // The journey's ending hides the map's card: the press that would have played an orb nobody
    // is shown (Enter, Space, the pad's A) wakes the card instead.
    if (mode._journeyEnding?.finish) {
        mode._journeyEnding.finish();
        return true;
    }
    // A card put away for the view comes back first: an orb is never played unseen.
    if (reopenOdysseyOrbCard()) return true;
    // The orb the map is headed to: Enter straight after a step plays that one.
    const levelId = describeOdysseyMapSelection(mode).selectedLevelId;
    if (!Number.isFinite(levelId) || !mode.odysseyState?.isLevelUnlocked?.(levelId)) return false;
    Promise.resolve(mode.launchOdysseyLevel(levelId, { source: 'map-input' }))
        .catch((error) => console.warn('[Odyssey] Map launch failed:', error));
    return true;
}

/**
 * The first controller's D-pad and left stick step the map. A plays, X returns to the
 * current orb, Y opens the charm guide and B opens or closes the card's Details. Only held
 * directions repeat. A press held from before the map had the pad (the B that closed a sheet,
 * the A that chose "Show on the map") does nothing here until it is let go.
 */
export function createOdysseyMapPadControls(controller, {
    isActive, onMove, onPlay, onCharms = null, onDetails = null,
    now = () => (globalThis.performance?.now?.() ?? Date.now()),
}) {
    const held = new Map();
    let playArmed = false;
    let charmsArmed = false;
    let currentArmed = false;
    let detailsArmed = false;
    // The controller's poll the map last owned the pad on (gamepad-controller.js pollCount). A
    // poll it missed was another owner's: a sheet, the Hub, an orb.
    let ownedAt = null;
    const disarm = () => {
        playArmed = false;
        charmsArmed = false;
        currentArmed = false;
        detailsArmed = false;
    };
    const reset = () => {
        held.clear();
        disarm();
    };
    const pressed = (gamepad, entry) => Boolean(gamepad.buttons[entry.button]?.pressed)
        || (entry.sign < 0
            ? controller.isAxisNegative(gamepad, entry.axis)
            : controller.isAxisPositive(gamepad, entry.axis));
    return {
        reset,
        process(gamepad, slot) {
            if (slot !== 0) return false;
            if (!isActive() || document.hidden || document.hasFocus?.() === false
                || gamepad.buttons[9]?.pressed) {
                reset();
                return false;
            }
            const time = now();
            // Back from another owner: whatever is still held was pressed for it, not for the
            // map. Buttons wait for a release, and a direction counts as held (it repeats after
            // the usual delay instead of stepping at once).
            const poll = controller.pollCount;
            if (Number.isFinite(poll)) {
                if (ownedAt !== poll - 1) {
                    disarm();
                    held.clear();
                    PAD_MOVES.forEach((entry) => {
                        if (pressed(gamepad, entry)) held.set(entry.move, { nextAt: time + PAD_REPEAT_DELAY_MS });
                    });
                }
                ownedAt = poll;
            }
            for (const entry of PAD_MOVES) {
                if (!pressed(gamepad, entry)) {
                    held.delete(entry.move);
                    continue;
                }
                const state = held.get(entry.move);
                if (!state) {
                    held.set(entry.move, { nextAt: time + PAD_REPEAT_DELAY_MS });
                    onMove(entry.move);
                } else if (time >= state.nextAt) {
                    state.nextAt = time + PAD_REPEAT_INTERVAL_MS;
                    onMove(entry.move);
                }
            }
            const play = Boolean(gamepad.buttons[0]?.pressed);
            if (!play) playArmed = true;
            else if (playArmed) {
                playArmed = false;
                onPlay();
            }
            const current = Boolean(gamepad.buttons[PAD_CURRENT_BUTTON]?.pressed);
            if (!current) currentArmed = true;
            else if (currentArmed) {
                currentArmed = false;
                onMove('current');
            }
            const charms = Boolean(gamepad.buttons[PAD_CHARMS_BUTTON]?.pressed);
            if (!charms) charmsArmed = true;
            else if (charmsArmed) {
                charmsArmed = false;
                onCharms?.();
            }
            const details = Boolean(gamepad.buttons[PAD_DETAILS_BUTTON]?.pressed);
            if (!details) detailsArmed = true;
            else if (detailsArmed) {
                detailsArmed = false;
                onDetails?.();
            }
            // Start still opens Settings through the ordinary poll.
            return false;
        },
    };
}

/**
 * Own the map's keys and pad for as long as the mode is active; dispose on deactivation.
 * @param {object} mode
 * @param {{ charmGuide?: { open(): boolean, close(): boolean } }} [options] the charm guide the
 *   header chip and Y open; closed when the map input is disposed
 */
export function installOdysseyMapInput(mode, { charmGuide = null } = {}) {
    let disposed = false;
    const doc = typeof document !== 'undefined' ? document : null;
    const onKeyDown = (event) => {
        if (disposed) return;
        // One press, one action. A held Enter repeats, and a press that moves focus (the Chapters
        // button opens the navigator on an orb, a sheet hands focus back to its opener, Show on
        // the map lands on Play) would press whatever took the focus: it launched orbs. The
        // repeats stop here, before the browser's own activation and the control's handlers.
        if (event.repeat && event.key === 'Enter') {
            const control = event.target?.closest?.(PRESSABLE);
            if (control?.closest?.(HELD_ENTER_SURFACES)) {
                event.preventDefault();
                event.stopImmediatePropagation?.();
                return;
            }
        }
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable]')) return;
        const move = KEY_MOVES[event.key];
        if (move) {
            // Reading the card's Details: these keys scroll it, and the map stays where it is.
            if (READING_KEYS.has(event.key) && event.target?.closest?.(CARD_STORY_SELECTOR)) return;
            if (event.repeat && (move === 'first' || move === 'current')) return;
            if (moveOdysseyMapSelection(mode, move) !== null) {
                event.preventDefault();
                event.target?.closest?.(`${CHAPTER_STOP_SELECTOR}, ${CURRENT_ORB_SELECTOR}`)?.blur?.();
            }
            return;
        }
        if (event.key !== 'Enter' && event.key !== ' ') return;
        // A focused control keeps its own Enter and Space (the Play button, the preference).
        if (event.repeat || event.target?.closest?.('button, a, label, input, summary, [role="button"]')) return;
        if (playOdysseyMapSelection(mode)) event.preventDefault();
    };
    // Listen across map rebuilds. Keep focus when tabbing between stops. After a pointer
    // trip, Enter belongs to the map again instead of sending the camera a second time.
    const onClick = (event) => {
        if (disposed) return;
        const stop = event.target?.closest?.(CHAPTER_STOP_SELECTOR);
        const current = event.target?.closest?.(CURRENT_ORB_SELECTOR);
        const cardTravel = event.target?.closest?.(CARD_TRAVEL_SELECTOR);
        if (cardTravel) {
            // A locked orb's card: back to the orb that waits to be played. No launch; a key's
            // press keeps its place on the card that arrives.
            if (moveOdysseyMapSelection(mode, 'current', null, { focusCard: event.detail === 0 }) !== null) {
                event.preventDefault();
            }
        } else if (stop || current) {
            const target = stop
                ? moveOdysseyMapSelection(mode, 'chapter', Number(stop.dataset.odyChapter))
                : moveOdysseyMapSelection(mode, 'current');
            if (target !== null) {
                event.preventDefault();
                if (event.detail > 0) (stop || current).blur?.();
            }
        } else if (event.target?.closest?.(CHARM_CHIP_SELECTOR) && charmGuide?.open()) event.preventDefault();
    };
    const pad = mode.deps?.gamepadController?.setOdysseyMapControls?.({
        isActive: () => !disposed && canNavigateOdysseyMap(mode),
        onMove: (move) => moveOdysseyMapSelection(mode, move),
        onPlay: () => playOdysseyMapSelection(mode),
        onCharms: () => charmGuide?.open(),
        // B brings back a card put away for the view, else opens or closes its Details.
        onDetails: () => { if (!reopenOdysseyOrbCard()) toggleOdysseyOrbCardDetails(); },
    });
    doc?.addEventListener?.('keydown', onKeyDown, true);
    doc?.addEventListener?.('click', onClick);
    return () => {
        if (disposed) return;
        disposed = true;
        doc?.removeEventListener?.('keydown', onKeyDown, true);
        doc?.removeEventListener?.('click', onClick);
        pad?.dispose?.();
        charmGuide?.close();
    };
}
