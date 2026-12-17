import { localOrbBest } from '../../core/progression/record-book.js';
/**
 * @fileoverview Odyssey level-complete results sheet.
 *
 * Extracted from OdysseyMode._createResultsModal (masterplan E1 — UI layer out of the god
 * object). Pure DOM/view: it takes the resolved level outcome + the few pieces of mode state it
 * needs as explicit deps, and returns the modal element (the caller appends it). No
 * `OdysseyMode` coupling beyond the passed deps, so it is unit-testable in isolation.
 *
 * The navigator's grammar (odyssey-outcome-sheet.js, public/styles/odyssey-outcome.css): the
 * orb's world as the hero in its chapter's light, the orb's name, the stars landing a beat apart
 * and why, the run in figures, then what the clear left (a first-clear theme); the leaderboard
 * has a column of its own, and Continue sits in a footer that never scrolls away. The column
 * is there only where the Steam client offers leaderboards (steam-leaderboard-panel.js).
 */

import { STEAM_LEADERBOARDS } from '../../core/steam/steam-config.js';
import { odysseyTimeBoardName } from '../../core/steam/steam-catalogue.js';
import {
    SteamLeaderboardPanel,
    formatMilliseconds,
    formatNumber,
    steamLeaderboardsAvailable,
} from '../components/steam-leaderboard-panel.js';
import {
    appendKeyHint, createKeystoneSheet, el, focusOnlyToAnnounce, isSettingsOverSheet,
} from './keystone-sheet.js';
import { FOCUSABLE_SELECTOR } from '../spatial-navigation.js';
import { createThemeUnlockReward } from './ThemeUnlockReward.js';
import { createOdysseyGoalBreakdown } from './odyssey-star-notes.js';
import { describeOdysseyOrbOutcome } from './odyssey-outcome-goals.js';
import { describeOdysseyCharms } from '../../core/odyssey/odyssey-charm-bag.js';
import { hasOdysseyTimeBoard, isOdysseyTimeBoardRun } from '../../core/odyssey/odyssey-time-board.js';
import { createOdysseyCharmIconNode } from './odyssey-charm-icon-stage.js';
import { createOdysseyStarRow } from './odyssey-orb-art.js';
import {
    createOdysseyOutcomeFrame, describeOdysseyOutcomeEyebrow, describeOdysseyOutcomeOrb,
} from './odyssey-outcome-sheet.js';

/** A fact: its label and its value (dt/dd), the value drawn large as a figure. */
function createFact(label, value, className = 'sb-ody-fact') {
    const fact = el('div', className);
    fact.appendChild(el('dt', '', label));
    fact.appendChild(el('dd', '', String(value)));
    return fact;
}

/**
 * Build the level-complete results sheet.
 * @param {object} deps
 * @param {{stars:number, score:number, lines:number, time:number}} deps.results resolved outcome
 * @param {function('continue'|'replay'):void} deps.onClose called once with the player's choice:
 *   'continue' (button, Enter, Space, Escape) after the sheet is gone, or 'replay' (Play again,
 *   R) with the sheet still up for the caller to remove under its retry veil
 * @param {boolean} [deps.offerReplay=false] offer Play again (not from the campaign's finale)
 * @param {?object} deps.levelConfig the orb's resolved level (its name, chapter and world); may be null
 * @param {string|number} deps.levelId current level id (Steam level-time board)
 * @param {number} deps.totalStars total stars earned (Steam total-stars board)
 * @param {function(number):string} deps.formatTime ms → mm:ss
 * @param {any} [deps.records] local record database
 * @param {string|null} [deps.runId] durable finish id
 * @param {boolean} [deps.includeLegacyResults=true] show the unversioned Steam result view
 * @returns {HTMLElement} the modal root element (caller mounts it)
 */
export function createResultsModal({
    results,
    onClose,
    levelConfig,
    levelId,
    totalStars,
    formatTime,
    includeLegacyResults = true, records = null, runId = null, offerReplay = false,
}) {
    let leaderboardPanel = null;
    const { modal, panel } = createKeystoneSheet({
        id: 'odyssey-results-modal',
        label: 'Orb complete',
        variant: 'results',
    });
    const orb = describeOdysseyOutcomeOrb(levelConfig);
    // No leaderboards from this Steam client: no column, and nothing said about one.
    const showLeaderboards = includeLegacyResults && steamLeaderboardsAvailable();
    const { main, side, footer } = createOdysseyOutcomeFrame(modal, panel, {
        orb, state: 'cleared', side: showLeaderboards,
    });

    // Result first: where the orb lies, its name, the stars and the run. Reward second.
    main.appendChild(el('p', 'sb-eyebrow sb-ody-eyebrow', orb?.number
        ? describeOdysseyOutcomeEyebrow(orb, 'Cleared') : 'Orb complete'));
    const title = focusOnlyToAnnounce(el('h2', 'sb-ody-title', orb?.name || levelConfig?.name || 'Odyssey'));
    main.appendChild(title);
    if (results.duel) {
        const {
            playerFrags = 0, botFrags = 0, targetFrags = 3, botName = 'the rival',
        } = results.duel;
        main.appendChild(el(
            'p',
            'sb-ody-lede',
            `You defeated ${botName}, ${playerFrags}–${botFrags}. First to ${targetFrags} knockouts.`,
        ));
    }

    // Stars: earned ones in gold, each landing a beat after the last.
    const stars = createOdysseyStarRow(results.stars, {
        className: 'sb-ody-stars',
        label: `${results.stars} of 3 stars`,
    });
    if (stars) {
        Array.from(stars.children || []).forEach((star, index) => {
            if (star.style) star.style.animationDelay = `${250 + index * 160}ms`;
        });
        main.appendChild(stars);
    }
    // What the clear did to the save, then every goal in the HUD's words and order: each star
    // earned or missed, each bonus achieved or missed, with the attempt's own figures.
    const goals = describeOdysseyOrbOutcome(levelConfig, results);
    if (goals?.change) {
        const change = el('p', 'sb-ody-change', goals.change.text);
        if (change.dataset) change.dataset.change = goals.change.kind;
        main.appendChild(change);
    }
    const breakdown = createOdysseyGoalBreakdown(goals);
    if (breakdown) main.appendChild(breakdown);

    const statsContainer = el('dl', 'sb-ody-facts');
    if (results.duel) {
        statsContainer.appendChild(createFact('Knockouts', `${results.duel.playerFrags}–${results.duel.botFrags}`));
    }
    statsContainer.appendChild(createFact('Score', results.score.toLocaleString()));
    statsContainer.appendChild(createFact('Lines', results.lines));
    const timeMs = Math.round(results.time * 1000);
    const ranksTime = includeLegacyResults && hasOdysseyTimeBoard(levelConfig) && isOdysseyTimeBoardRun(levelConfig, results) && timeMs > 0;
    statsContainer.appendChild(createFact('Time', ranksTime ? formatMilliseconds(timeMs) : formatTime(timeMs)));
    if (includeLegacyResults && hasOdysseyTimeBoard(levelConfig) && records) {
        records.getStatistics().then((snapshot) => {
            const previous = localOrbBest(snapshot.recordBook, levelId, runId);
            if (previous !== null) {
                statsContainer.appendChild(createFact('Previous unassisted best', formatMilliseconds(previous)));
                if (ranksTime) {
                    statsContainer.appendChild(createFact('This run', timeMs === previous ? 'Tied'
                        : formatMilliseconds(Math.abs(timeMs - previous)) + (timeMs < previous ? ' faster' : ' slower')));
                }
            } else if (ranksTime) statsContainer.appendChild(createFact('Local record', 'First unassisted clear'));
        }).catch(() => {});
    }
    if (results.recordPending) statsContainer.appendChild(createFact('Local record', 'Save pending'));
    main.appendChild(statsContainer);

    // A fact, not a warning: the charms this clear used, each charm's live icon ahead of the
    // names, quieter than the figures. Its stars count in full.
    const charms = describeOdysseyCharms(results.charms);
    if (charms.length) {
        const used = el('dl', 'sb-ody-charms-used');
        const fact = el('div', 'sb-ody-fact');
        fact.appendChild(el('dt', '', 'Charms used'));
        const value = el('dd', 'sb-ody-fact__charms', charms.map((charm) => charm.name).join(' · '));
        const icons = charms.map((charm) => createOdysseyCharmIconNode(charm.id)).filter(Boolean);
        if (icons.length && typeof value.prepend === 'function') value.prepend(...icons);
        fact.appendChild(value);
        used.appendChild(fact);
        main.appendChild(used);
    }

    if (!includeLegacyResults) {
        const unrankedNotice = el('div', 'sb-ody-note odyssey-results-unranked');
        unrankedNotice.appendChild(el('strong', '', 'Experimental Session · Unranked'));
        unrankedNotice.appendChild(el(
            'span',
            '',
            'Run stars are a preview. Campaign progress was not saved.',
        ));
        main.appendChild(unrankedNotice);
    }

    // What the clear left: a first clear's theme and song, after the result it was earned by.
    const themeReward = includeLegacyResults
        ? createThemeUnlockReward(results.themeUnlock, { reducedMotion: results.reducedMotion === true }) : null;
    if (themeReward) main.appendChild(themeReward);

    if (showLeaderboards && side) {
        // Steam leaderboard panel (level time + total stars), in its own column so a long board
        // never pushes Continue away. Experimental clocks never construct this view because
        // mount() immediately reads cached/live entries from the unversioned legacy boards.
        const leaderboardHost = document.createElement('div');
        leaderboardHost.className = 'steam-leaderboard-panel';
        side.appendChild(leaderboardHost);

        const levelBoard = odysseyTimeBoardName(levelId);
        const levelTimeMs = timeMs > 0 ? timeMs : null;
        // A charmed run is not uploaded to the orb's time board (OdysseyMode._syncSteamStats), so
        // it is not placed among its times either; a survival orb has no fastest-first board at all.
        const timeRanked = isOdysseyTimeBoardRun(levelConfig, results);
        const showsTimeBoard = hasOdysseyTimeBoard(levelConfig);

        leaderboardPanel = new SteamLeaderboardPanel({
            title: 'Odyssey leaderboards',
            boards: [
                ...(showsTimeBoard ? [{
                    id: 'level-time',
                    label: 'Orb time',
                    name: levelBoard,
                    currentScore: timeRanked ? levelTimeMs : null,
                    formatScore: formatMilliseconds,
                    sortOrder: 'asc',
                    pendingLabel: 'You · this run',
                }] : []),
                {
                    id: 'total-stars',
                    label: 'Total stars',
                    name: STEAM_LEADERBOARDS.ODYSSEY_TOTAL_STARS,
                    currentScore: totalStars,
                    formatScore: formatNumber,
                    sortOrder: 'desc',
                    pendingLabel: 'You · now',
                },
            ],
            defaultBoardId: showsTimeBoard ? 'level-time' : 'total-stars',
            pageSize: 10,
        });

        leaderboardPanel.mount(leaderboardHost);
    }

    // Continue first (Enter, A, and Escape or B through sheet-input.js), then Play again (R).
    const actions = el('div', 'sb-ody-actions');
    const button = el('button', 'sb-btn sb-btn--primary', 'Continue');
    button.type = 'button';
    if (button.dataset) button.dataset.resultsAction = 'continue';
    appendKeyHint(button, 'Enter', 'A');
    actions.appendChild(button);
    const replay = offerReplay ? el('button', 'sb-btn', 'Play again') : null;
    if (replay) {
        replay.type = 'button';
        if (replay.dataset) replay.dataset.resultsAction = 'replay';
        appendKeyHint(replay, 'R');
        actions.appendChild(replay);
    }
    footer.appendChild(actions);

    // Single-fire close shared by the button + keyboard (masterplan §2 #8 — the most-
    // pressed button in the mode was previously mouse-only). Capture phase so the modal
    // wins over any still-attached gameplay key handlers.
    let closed = false;
    let disposed = false;
    let onKeyDown = null;
    let onKeyUp = null;
    const pressedKeys = new Set();
    let focusTimer = null;
    const detachInput = () => {
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('keyup', onKeyUp, true);
        clearTimeout(focusTimer);
    };
    modal.dispose = () => {
        if (disposed) return;
        disposed = true;
        themeReward?.dispose?.();
        closed = true;
        detachInput();
        leaderboardPanel?.destroy();
        modal.remove();
    };
    const close = (choice = 'continue') => {
        if (closed) return;
        closed = true;
        // Play again keeps the sheet up: the caller lifts it once its retry veil covers it.
        if (choice === 'replay') detachInput();
        else modal.dispose();
        onClose(choice);
    };
    onKeyDown = (e) => {
        if (modal.isConnected === false) {
            modal.dispose();
            return;
        }
        // Settings opened over the results owns the keys: its Escape closes Settings only.
        if (isSettingsOverSheet()) return;
        if (replay && (e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) close('replay');
            return;
        }
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
            // A held finishing key cannot dismiss results or activate their newly focused control.
            if (e.repeat) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            pressedKeys.add(e.key);
            const focused = document.activeElement;
            if (e.key !== 'Escape' && modal.contains?.(focused)
                && focused?.matches?.(FOCUSABLE_SELECTOR)) return;
            e.preventDefault();
            e.stopPropagation();
            close();
        }
    };
    onKeyUp = (e) => {
        if (modal.isConnected === false) {
            modal.dispose();
            return;
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        // Space released after the sheet appeared did not begin on one of its controls.
        if (!pressedKeys.delete(e.key)) {
            e.preventDefault();
            e.stopPropagation();
        }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
    // Let the focused control receive its key before keeping gameplay's document
    // listener from cancelling Space's native activation as a hard drop.
    modal.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    });
    button.addEventListener('click', () => close('continue'));
    replay?.addEventListener('click', () => close('replay'));
    focusTimer = setTimeout(() => (themeReward ? title : button).focus?.({ preventScroll: true }), 0);

    return modal;
}

export default createResultsModal;
