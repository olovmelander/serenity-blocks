/**
 * @fileoverview Modal Management for Serenity Blocks
 * Handles start modal, game-over modal, settings modal, and high scores modal.
 * The game-over, replay-complete and Records sheets are Keystone sheets
 * (public/styles/keystone-modals.css; docs/MENU_UI_OVERHAUL_2026-10.md).
 */

import { asGuestStatistics, runIdFor } from '../core/progression/record-book.js';
import { LEVEL_SPEEDS } from '../core/constants.js';
import { STEAM_LEADERBOARDS } from '../core/steam/steam-config.js';
import steamService from '../core/steam/steam-service.js';
import {
    SteamLeaderboardPanel, modeBoards, steamLeaderboardsAvailable,
    formatNumber,
    formatSeconds,
} from './components/steam-leaderboard-panel.js';
import { csIcon } from './components/cosmic-icons.js';
import { normalizeWheelDeltaToPixels } from '../utils/wheel-routing.js';
import { SHEETS, getSheetInitialFocus, installSheetInput } from './sheet-input.js';
import { installKeyboardMenuNavigation } from './keyboard-menu-navigation.js';
import { backToPausePlate } from './pause-plate.js';
import { isGameOverArmed, markGameOverShown } from './game-over-arm.js';
import { statisticsForMode } from '../core/progression/score-statistics.js';
import {
    RECORD_MODES, RECORD_MODE_CARDS, allModesLine, recordModeName, recordsPageHtml,
} from './records/records-view.js';
import { loadRecordsData, skylineOf } from './records/records-data.js';
import { paintSkyline } from './records/skyline-view.js';

const MENU_SURFACES = '.modal, .serenity-hub-panel, .match-config-modal, #lobby-browser, .sukha-flow, #breathing-guide';

/** Suspend decoration only on menu surfaces covered by a higher menu. */
export function updateMenuCoverage(documentRoot = document) {
    const surfaces = Array.from(documentRoot.querySelectorAll?.(MENU_SURFACES) || []);
    const visible = surfaces.filter((surface) => {
        if (surface.classList.contains('modal')) return surface.classList.contains('visible');
        if (surface.id === 'serenity-hub-panel') return surface.classList.contains('open');
        // The Sukha flow and the breathing guide hide with the `hidden` attribute.
        if (surface.id === 'breathing-guide' || surface.classList.contains('sukha-flow')) return !surface.hidden;
        return !surface.classList.contains('hidden');
    });
    const view = documentRoot.defaultView || globalThis.window;
    const getLayer = (surface) => {
        const layer = Number.parseInt(view?.getComputedStyle?.(surface)?.zIndex, 10);
        if (Number.isFinite(layer)) return layer;
        if (surface.id === 'settings-modal') return 2100;
        if (surface.id === 'serenity-hub-panel') return 2000;
        return 1000;
    };
    let topSurface = null;
    let topLayer = -Infinity;
    visible.forEach((surface) => {
        const layer = getLayer(surface);
        // A later sibling paints above an earlier sibling at the same layer.
        if (layer >= topLayer) {
            topSurface = surface;
            topLayer = layer;
        }
    });
    surfaces.forEach((surface) => {
        surface.classList.toggle('menu-covered', visible.includes(surface) && surface !== topSurface);
    });
    const startMenu = surfaces.find((surface) => surface.id === 'start-modal');
    documentRoot.body?.classList.toggle('start-modal-covered', !!startMenu?.classList.contains('menu-covered'));
    return surfaces;
}

/** Watch menu roots, not their animated descendants or pointer-driven styles. */
export function createMenuCoverageController(documentRoot = document) {
    let trackedSurfaces = null;
    const view = documentRoot.defaultView || globalThis.window;
    const Observer = view?.MutationObserver || globalThis.MutationObserver;
    let observer = null;
    const refresh = () => {
        const surfaces = updateMenuCoverage(documentRoot);
        if (!observer || (surfaces.length === trackedSurfaces?.length
            && surfaces.every((surface, index) => surface === trackedSurfaces[index]))) return;
        observer.disconnect();
        // Menu controllers append their root directly to body when first opened.
        if (documentRoot.body) observer.observe(documentRoot.body, { childList: true });
        surfaces.forEach((surface) => observer.observe(surface, {
            attributes: true,
            attributeFilter: ['class', 'style', 'hidden'],
        }));
        trackedSurfaces = surfaces;
    };
    observer = Observer ? new Observer(refresh) : null;
    ['modalShown', 'modalHidden', 'serenityHubVisibilityChange'].forEach((type) => {
        view?.addEventListener?.(type, refresh);
    });
    refresh();
    return {
        refresh,
        destroy() {
            observer?.disconnect();
            ['modalShown', 'modalHidden', 'serenityHubVisibilityChange'].forEach((type) => {
                view?.removeEventListener?.(type, refresh);
            });
            (trackedSurfaces || []).forEach((surface) => surface.classList.remove('menu-covered'));
            documentRoot.body?.classList.remove('start-modal-covered');
            trackedSurfaces = [];
        },
    };
}

/**
 * Modal manager class
 */
export class ModalManager {
    constructor(gamepadController = null) {
        this.modals = {
            start: document.getElementById('start-modal'),
            gameOver: document.getElementById('game-over-modal'),
            demoComplete: document.getElementById('demo-complete-modal'),
            settings: document.getElementById('settings-modal'),
            highScores: document.getElementById('high-scores-modal'),
        };
        this.gamepadController = gamepadController;
        this.menuCoverage = createMenuCoverageController();
        this.gameOverLeaderboardPanel = null;
    }

    /**
     * Set gamepad controller reference
     */
    setGamepadController(gamepadController) {
        this.gamepadController = gamepadController;
    }

    /**
     * Shows a modal
     * @param {string} modalName - Name of the modal ('start', 'gameOver', 'settings', 'highScores')
     */
    show(modalName) {
        const modal = this.modals[modalName];
        if (modal) {
            modal.classList.add('visible');
            if (modalName === 'gameOver') {
                markGameOverShown(modal);
                this.gameOverLeaderboardPanel?.show();
            }
            if (modalName === 'start') {
                document.body.classList.add('start-modal-open');
                // Show replays icon when start modal is open
                const replaysIcon = document.getElementById('open-replays-btn');
                if (replaysIcon) {
                    replaysIcon.classList.add('visible');
                }
                // Show highscores icon when start modal is open
                const highscoresIcon = document.getElementById('highscores-icon-btn');
                if (highscoresIcon) {
                    highscoresIcon.classList.add('visible');
                }
            }
            this.menuCoverage.refresh();
            window.dispatchEvent(new CustomEvent('modalShown', { detail: { modalName } }));

            // Enable menu navigation when modal opens
            if (this.gamepadController && modalName !== 'gameOver') {
                this.gamepadController.enableMenuNavigation();
            }
            // The main menu's own pad handler (the mode list, its stage and dock) follows the
            // menu. It used to be armed once at boot, so every later visit ran on the generic
            // handler, and closing a sheet there handed the pad to gameplay: D-pad, A and B did
            // nothing on the menu (audit 2026-11-18, A18-UI-1).
            if (modalName === 'start') this.gamepadController?.enableGameModeSelection?.();
        }
    }

    /**
     * Hides a modal
     * @param {string} modalName - Name of the modal
     */
    hide(modalName) {
        const modal = this.modals[modalName];
        if (modal) {
            const menuWasUp = modalName === 'start' && modal.classList.contains('visible');
            modal.classList.remove('visible');
            if (modalName === 'gameOver') this.gameOverLeaderboardPanel?.hide();
            if (modalName === 'start') {
                document.body.classList.remove('start-modal-open');
                // Hide replays icon when start modal closes
                const replaysIcon = document.getElementById('open-replays-btn');
                if (replaysIcon) {
                    replaysIcon.classList.remove('visible');
                }
                // Hide highscores icon when start modal closes
                const highscoresIcon = document.getElementById('highscores-icon-btn');
                if (highscoresIcon) {
                    highscoresIcon.classList.remove('visible');
                }
            }
            this.menuCoverage.refresh();
            window.dispatchEvent(new CustomEvent('modalHidden', { detail: { modalName } }));

            // Disable menu navigation when modal closes
            if (this.gamepadController && modalName !== 'start' && modalName !== 'gameOver') {
                this.gamepadController.disableMenuNavigation();
            }
            // Only a menu that was up gives the pad back: hideAll() also runs mid-game (resume),
            // where dropping held input would cut a held direction.
            if (menuWasUp) this.gamepadController?.disableGameModeSelection?.();
        }
    }

    /**
     * Checks if a modal is visible
     * @param {string} modalName - Name of the modal
     * @returns {boolean} True if modal is visible
     */
    isVisible(modalName) {
        const modal = this.modals[modalName];
        return modal ? modal.classList.contains('visible') : false;
    }

    /**
     * Hides all modals
     */
    hideAll() {
        Object.keys(this.modals).forEach((name) => this.hide(name));
    }

    destroy() {
        this.uiListeners?.abort();
        this.uiListeners = null;
        this.gameOverLeaderboardPanel?.destroy();
        this.gameOverLeaderboardPanel = null;
        this.menuCoverage.destroy();
    }
}

/* ---- Results (game over, replay complete) -------------------------------------
 * Both sheets share one layout: a score hero with rank chips, then four fact tiles
 * (keystone-modals.css). Copy and class names that tests pin are kept: final-stats,
 * "Experimental Session · Unranked", "Not added to legacy rankings", "Career Best",
 * "Rank #N". */

/** Keycaps for a sheet's primary button: Enter, or A on a controller. */
const PRIMARY_KEYS = '<kbd class="sb-kbd" data-key aria-hidden="true">Enter</kbd>'
    + '<kbd class="sb-kbd" data-pad aria-hidden="true">A</kbd>';
/** Keycaps for a sheet's way back: Escape, or B on a controller (sheet-input.js, gamepad-controller.js). */
const BACK_KEYS = '<kbd class="sb-kbd" data-key aria-hidden="true">Esc</kbd>'
    + '<kbd class="sb-kbd" data-pad aria-hidden="true">B</kbd>';

function formatDuration(durationMs) {
    const minutes = Math.floor(durationMs / 60000);
    const seconds = Math.floor((durationMs % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** Score, pace and efficiency figures shared by game over and replay complete. */
export function computeResultFigures({
    score, lines, piecesPlaced, dropInterval,
}, durationMs) {
    const totalMinutes = durationMs / 60000;
    return {
        speed: (LEVEL_SPEEDS[0] / dropInterval).toFixed(1),
        duration: formatDuration(durationMs),
        piecesPerMinute: durationMs > 0 ? Math.round((piecesPlaced / durationMs) * 60000) : 0,
        pointsPerMinute: totalMinutes > 0 ? Math.round(score / totalMinutes) : 0,
        linesPerPiece: piecesPlaced > 0 ? (lines / piecesPlaced).toFixed(2) : '0.00',
        efficiency: piecesPlaced > 0 ? Math.min(100, Math.round((lines / piecesPlaced) * 100)) : 0,
    };
}

function resultRow(label, value, className = '') {
    return `<div class="stat-row"><dt class="stat-label">${label}</dt>`
        + `<dd class="stat-value${className ? ` ${className}` : ''}">${value}</dd></div>`;
}

function resultCard(tone, title, rows) {
    return `<section class="stat-card stat-card-${tone}"><h3 class="stat-card-header">${title}</h3>`
        + `<dl class="stat-list">${rows.join('')}</dl></section>`;
}

/** A signed difference, drawn as a gain or a quiet shortfall (never alarm red). */
function comparisonRow(label, difference) {
    const sign = difference >= 0 ? '+' : '−';
    const tone = difference >= 0 ? 'is-up' : 'is-down';
    return resultRow(label, `${sign}${Math.abs(difference).toLocaleString()}`, `stat-comparison ${tone}`);
}

function rankChips(rank, score, { emptyLabel = '', replay = false } = {}) {
    // A game of 0 points tops an empty table, but it is not a record.
    if (!(score > 0)) return emptyLabel ? `<span class="ranking-display sb-chip">${emptyLabel}</span>` : '';
    if (rank === 1) {
        return `<span class="ranking-display sb-chip sb-chip--gold">${csIcon('trophy', 12, 'ranking-icon-svg')}`
            + `<span>${replay ? 'Rank #1' : 'New record'}</span></span>`;
    }
    if (rank > 1 && rank <= 10) {
        return `<span class="ranking-display sb-chip sb-chip--accent">Rank #${rank}</span>`
            + '<span class="stat-badge sb-chip">Top 10</span>';
    }
    if (rank > 0) return `<span class="ranking-display sb-chip">Rank #${rank}</span>`;
    return emptyLabel ? `<span class="ranking-display sb-chip">${emptyLabel}</span>` : '';
}

function resultsHero(score, chips, label = 'Final score') {
    return `<div class="stats-header">
                <div class="results-score">
                    <p class="sb-eyebrow sb-eyebrow--quiet results-score__label">${label}</p>
                    <div class="score-display">${score.toLocaleString()}</div>
                </div>
                <div class="results-chips">${chips}</div>
            </div>`;
}

function performanceCard({ level, lines, piecesPlaced }, figures) {
    return resultCard('purple', 'Performance', [
        resultRow('Level', level),
        resultRow('Speed', `${figures.speed}×`),
        resultRow('Lines', lines),
        resultRow('Pieces', piecesPlaced),
    ]);
}

function paceCard(figures) {
    return resultCard('cyan', 'Pace', [
        resultRow('Points per minute', figures.pointsPerMinute.toLocaleString()),
        resultRow('Pieces per minute', figures.piecesPerMinute),
        resultRow('Lines per piece', figures.linesPerPiece),
        resultRow('Efficiency', `${figures.efficiency}%`),
    ]);
}

function careerCard(stats) {
    return resultCard('gold', 'Career Best', [
        resultRow('Best score', stats.highestScore.toLocaleString()),
        resultRow('Highest level', stats.highestLevel),
        resultRow('Games', stats.totalGames),
        resultRow('Lines cleared', stats.totalLines.toLocaleString()),
    ]);
}

function sessionCard(title, score, stats) {
    const personalBest = stats.highestScore > score ? stats.highestScore : null;
    const averageScore = stats.totalGames > 0 ? Math.round(stats.totalScore / stats.totalGames) : 0;
    return resultCard('green', title, [
        resultRow('Score', score.toLocaleString()),
        personalBest ? comparisonRow('Versus best', score - personalBest) : '',
        comparisonRow('Versus average', score - averageScore),
        resultRow('Average score', averageScore.toLocaleString()),
    ]);
}

function setText(id, text) {
    const element = typeof document !== 'undefined' ? document.getElementById(id) : null;
    if (element) element.textContent = text;
}

/**
 * Shows the game over modal with final stats
 * @param {ModalManager} modalManager - Modal manager instance
 * @param {Object} gameState - Current game state
 * @param {Object} highScoreManager - High score manager instance
 * @param {Object} callbacks - Optional callbacks for buttons { onMainMenu, onRestart }
 * @param {Object} options - Optional presentation policy
 * @param {boolean} [options.includeLegacyResults=true] - Query/show unversioned result stores
 * @param {boolean} [options.scoreSaved=true] - false when the local high-score save failed
 * @param {Function} [options.shouldPresent] - Ownership predicate checked around async work
 * @returns {Promise<boolean>} Whether the modal was presented
 */
export async function showGameOverModal(
    modalManager,
    gameState,
    highScoreManager,
    callbacks = {},
    options = {},
) {
    const {
        score, lines, level, startTime,
    } = gameState;
    const includeLegacyResults = options.includeLegacyResults !== false;
    // A failed local save is said plainly, and no rank is shown that leaves this game out.
    const unsavedChip = options.scoreSaved === false
        ? '<span class="ranking-display sb-chip">Couldn\'t save this score</span>'
        : '';
    const shouldPresent = typeof options.shouldPresent === 'function'
        ? options.shouldPresent
        : () => true;

    if (!shouldPresent()) {
        return false;
    }
    modalManager.gameOverLeaderboardPanel?.destroy();
    modalManager.gameOverLeaderboardPanel = null;

    const figures = computeResultFigures(gameState, Date.now() - startTime);
    const mode = gameState?.isInfinityMode ? 'infinity' : 'single';
    const modeName = gameState?.isInfinityMode ? 'Infinity' : 'Single Player';
    setText('game-over-eyebrow', `${modeName} · Game over`);

    if (!includeLegacyResults) {
        const unrankedChips = '<span class="ranking-display sb-chip sb-chip--accent">'
            + 'Experimental Session · Unranked</span><span class="stat-badge sb-chip">Separate ruleset</span>';
        const unrankedSession = resultCard('green', `Session · ${figures.duration}`, [
            resultRow('Score', score.toLocaleString()),
            resultRow('Status', 'Not added to legacy rankings', 'stat-value--text'),
        ]);
        document.getElementById('final-stats').innerHTML = `
            ${resultsHero(score, unrankedChips)}
            <div class="stats-grid">
                ${performanceCard(gameState, figures)}
                ${paceCard(figures)}
                ${unrankedSession}
            </div>
        `;
        return presentGameOverModal(modalManager, callbacks, shouldPresent);
    }

    try {
        // Rank and career against this mode's own games: an Infinity run is not a
        // Single Player record, and the other way round.
        const rank = await highScoreManager.getRank(score, { mode });
        const snapshot = await highScoreManager.getStatistics();
        const stats = statisticsForMode(snapshot, mode);
        const id = runIdFor(gameState);
        const book = snapshot.recordBook;
        const earlier = book
            ? Object.entries(book.runs || {}).filter(([key, run]) => key !== id && run.mode === mode).map(([, run]) => run)
            : [];
        const base = book ? statisticsForMode(book.base, mode) : null;
        const previous = book
            ? earlier.reduce((best, run) => Math.max(best, run.score || 0), base.highestScore || 0)
            : null;
        // No earlier game of this mode at all: nothing to measure against ("Previous best 0").
        const firstGame = Boolean(book) && !earlier.length && !base.totalGames && !base.highestScore;

        if (!shouldPresent()) {
            return false;
        }

        let previousBestRow = '';
        if (firstGame) {
            previousBestRow = '<p class="run-previous-best">Your first record</p>';
        } else if (previous !== null) {
            const difference = Math.abs(score - previous).toLocaleString();
            const direction = score > previous ? 'higher' : 'lower';
            const delta = score === previous ? 'Tied' : `${difference} ${direction}`;
            previousBestRow = `<p class="run-previous-best">Previous best ${previous.toLocaleString()} · ${delta}</p>`;
        }
        document.getElementById('final-stats').innerHTML = `
            ${resultsHero(score, unsavedChip || rankChips(rank, score))}
            ${previousBestRow}
            <div class="stats-grid">
                ${performanceCard(gameState, figures)}
                ${paceCard(figures)}
                ${careerCard(stats)}
                ${sessionCard(`Session · ${figures.duration}`, score, stats)}
            </div>
            <div class="steam-leaderboard-host" id="steam-leaderboard-host"></div>
        `;

        // Only mount the Steam leaderboard panel when leaderboards are actually
        // available. In a non-Steam/browser build it would render an "unavailable"
        // shell (~260px) that adds nothing but forces the modal to scroll.
        const leaderboardHost = document.getElementById('steam-leaderboard-host');
        if (leaderboardHost && steamLeaderboardsAvailable() && shouldPresent()) {
            const isInfinity = !!gameState?.isInfinityMode;
            const sessionStart = gameState?.infinityStats?.sessionStartTime || gameState.startTime || Date.now();
            const durationSeconds = Math.max(1, Math.round((Date.now() - sessionStart) / 1000));
            const bestCascade = gameState?.infinityStats?.maxComboComplexity || 0;

            const boards = isInfinity
                ? [
                    {
                        id: 'score',
                        label: 'Score',
                        name: STEAM_LEADERBOARDS.INFINITY_HIGH_SCORE,
                        currentScore: score,
                        formatScore: formatNumber,
                    },
                    {
                        id: 'time',
                        label: 'Survival',
                        name: STEAM_LEADERBOARDS.INFINITY_SURVIVAL_TIME,
                        currentScore: durationSeconds,
                        formatScore: formatSeconds,
                    },
                    {
                        id: 'cascade',
                        label: 'Cascade',
                        name: STEAM_LEADERBOARDS.INFINITY_BEST_CASCADE,
                        currentScore: bestCascade,
                        formatScore: formatNumber,
                    },
                ]
                : [
                    {
                        id: 'score',
                        label: 'Score',
                        name: STEAM_LEADERBOARDS.SINGLE_PLAYER_HIGH_SCORE,
                        currentScore: score,
                        formatScore: formatNumber,
                    },
                    {
                        id: 'lines',
                        label: 'Lines',
                        name: STEAM_LEADERBOARDS.SINGLE_PLAYER_LINES,
                        currentScore: lines,
                        formatScore: formatNumber,
                    },
                ];

            const leaderboardPanel = new SteamLeaderboardPanel({
                title: isInfinity ? 'Infinity leaderboards' : 'Single Player leaderboards',
                boards,
                defaultBoardId: boards[0]?.id,
            });

            leaderboardPanel.mount(leaderboardHost);
            modalManager.gameOverLeaderboardPanel = leaderboardPanel;
        }
    } catch (error) {
        if (!shouldPresent()) {
            return false;
        }
        console.error('Error displaying game over stats:', error);
        // Fallback display
        const thisGame = resultCard('purple', 'This game', [
            resultRow('Level', level),
            resultRow('Speed', `${figures.speed}×`),
            resultRow('Lines', lines),
        ]);
        document.getElementById('final-stats').innerHTML = `
            ${resultsHero(score, unsavedChip)}
            <div class="stats-grid">${thisGame}</div>
        `;
    }

    return presentGameOverModal(modalManager, callbacks, shouldPresent);
}

/**
 * Keep clicks inside a results sheet from reaching the document-level "tap anywhere
 * to restart" handler (controls.js): reading the stats or a leaderboard must not start
 * a new game. Tapping the dimmed area around the sheet still does.
 */
function containSheetClicks(modalId) {
    const sheet = typeof document !== 'undefined'
        ? document.getElementById(modalId)?.querySelector?.('.modal-content')
        : null;
    if (!sheet || sheet.dataset.clicksContained === 'true') return;
    sheet.dataset.clicksContained = 'true';
    sheet.addEventListener('click', (event) => event.stopPropagation());
}

/**
 * Render the shared game-over controls and reveal the modal if ownership holds.
 * @param {ModalManager} modalManager
 * @param {Object} callbacks
 * @param {Function} shouldPresent
 * @returns {boolean}
 */
function presentGameOverModal(modalManager, callbacks, shouldPresent) {
    if (!shouldPresent()) return false;

    // Render Buttons
    const buttonsContainer = document.getElementById('game-over-buttons');
    if (buttonsContainer) {
        buttonsContainer.innerHTML = `
            <button type="button" id="game-over-play-again" class="sb-btn sb-btn--primary">
                ${csIcon('play', 16, 'btn-icon-svg')}<span>Play again</span>
                ${PRIMARY_KEYS}
            </button>
            <button type="button" id="game-over-main-menu" class="sb-btn">
                ${csIcon('home', 16, 'btn-icon-svg')}<span>Main menu</span>
                ${BACK_KEYS}
            </button>
        `;

        // The same restart Space, Enter and a controller face button trigger.
        document.getElementById('game-over-play-again')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            // detail 0: activated by a key (Space from hard-drop spam), not the mouse.
            if (e.detail === 0 && !isGameOverArmed(document.getElementById('game-over-modal'))) return;
            if (callbacks.onRestart) callbacks.onRestart();
            else globalThis.window?.startGame?.();
        });

        // Wire up button event listeners
        const mainMenuBtn = document.getElementById('game-over-main-menu');
        if (mainMenuBtn) {
            mainMenuBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                console.log('[Modal] Game Over: Main Menu clicked');
                modalManager.hide('gameOver');
                if (callbacks.onMainMenu) callbacks.onMainMenu();
            });
        }
    }
    containSheetClicks('game-over-modal');

    if (!shouldPresent()) {
        return false;
    }

    modalManager.show('gameOver');
    return true;
}

/**
 * Shows the demo complete modal after replay finishes
 * @param {ModalManager} modalManager - Modal manager instance
 * @param {Object} gameState - Game state at end of demo
 * @param {Object} callbacks - Navigation callbacks { onWatchAgain, onBrowseReplays, onMainMenu }
 * @param {Object} options - Optional presentation policy
 * @param {number} [options.recordedScore] - Score in the original recording, if available
 * @param {Function} [options.shouldPresent] - Ownership predicate checked around async work
 * @returns {Promise<boolean>} Whether the modal was presented
 */
export async function showDemoCompleteModal(
    modalManager,
    gameState,
    highScoreManager,
    callbacks = {},
    options = {},
) {
    const shouldPresent = typeof options.shouldPresent === 'function'
        ? options.shouldPresent
        : () => true;
    if (!shouldPresent()) {
        return false;
    }

    const {
        score = 0, lines = 0, level = 1, dropInterval = LEVEL_SPEEDS[0], startTime, piecesPlaced = 0,
    } = gameState || {};
    const state = {
        score, lines, level, dropInterval, piecesPlaced,
    };

    let duration = 0;
    if (Number.isFinite(gameState?.simTimeMs)) duration = gameState.simTimeMs;
    else if (startTime) duration = Date.now() - startTime;
    const figures = computeResultFigures(state, duration);

    // An imported recording can be older than the current simulation. A replay
    // never posts a score. Keep the two values visible when playback diverges.
    const recorded = options.recordedScore;
    const different = Number.isSafeInteger(recorded) && recorded >= 0 && recorded !== score;

    // Fetch stats
    let rank = 0;
    let stats = {
        highestScore: 0, highestLevel: 0, totalGames: 0, totalLines: 0, totalScore: 0,
    };

    if (highScoreManager) {
        try {
            // As on the game-over sheet: a replay is measured against its own mode's
            // games, never Infinity runs mixed into a Single Player record.
            const mode = gameState?.isInfinityMode ? 'infinity' : 'single';
            if (!different) rank = await highScoreManager.getRank(score, { mode });
            stats = statisticsForMode(await highScoreManager.getStatistics(), mode);
        } catch (e) {
            console.warn('[Modal] Failed to load stats', e);
        }
    }

    if (!shouldPresent()) {
        return false;
    }

    const hero = different
        ? resultsHero(recorded, `<span class="sb-chip">Playback ${score.toLocaleString()}</span>`, 'Recorded score')
        : resultsHero(score, rankChips(rank, score, { replay: true }), 'Replay score');
    document.getElementById('demo-final-stats').innerHTML = `
        ${hero}
        <div class="stats-grid">
            ${performanceCard(state, figures)}
            ${paceCard(figures)}
            ${careerCard(stats)}
            ${sessionCard(`Playback · ${figures.duration}`, score, stats)}
        </div>
    `;

    // Render Buttons
    const buttonsContainer = document.getElementById('demo-complete-buttons');
    if (buttonsContainer) {
        buttonsContainer.innerHTML = `
            <button type="button" id="demo-watch-again" class="sb-btn sb-btn--primary">
                ${csIcon('play', 16, 'btn-icon-svg')}<span>Watch again</span>
                ${PRIMARY_KEYS}
            </button>
            <button type="button" id="demo-browse-replays" class="sb-btn">
                ${csIcon('folder', 16, 'btn-icon-svg')}<span>Browse replays</span>
            </button>
            <button type="button" id="demo-main-menu" class="sb-btn sb-btn--quiet">
                ${csIcon('home', 16, 'btn-icon-svg')}<span>Main menu</span>
            </button>
        `;

        // Wire up button event listeners
        document.getElementById('demo-watch-again').addEventListener('click', () => {
            modalManager.hide('demoComplete');
            if (callbacks.onWatchAgain) callbacks.onWatchAgain();
        });

        document.getElementById('demo-browse-replays').addEventListener('click', () => {
            modalManager.hide('demoComplete');
            if (callbacks.onBrowseReplays) callbacks.onBrowseReplays();
        });

        document.getElementById('demo-main-menu').addEventListener('click', () => {
            modalManager.hide('demoComplete');
            if (callbacks.onMainMenu) callbacks.onMainMenu();
        });
    }

    if (!shouldPresent()) {
        return false;
    }

    modalManager.show('demoComplete');
    return true;
}

/**
 * Shows the settings modal
 * @param {ModalManager} modalManager - Modal manager instance
 */
export function showSettingsModal(modalManager) {
    modalManager.show('settings');
    // Menu navigation is enabled in show() method
}

/** The Records tab shown last, for an opening where the menu names no mode with records. */
let recordsMode = null;
/** What the open Records sheet renders with, set each time it opens. */
let recordsContext = null;
let recordsRender = 0;
let recordsBoard = null;
/**
 * What the sheet read when it opened (records-data.js) and its skyline (skyline-model.js).
 * Null until read, and again when the saved data changed under the open sheet (an import, a
 * Steam Cloud retry): the next render reads it again and redraws the lots.
 */
let recordsData = null;
let recordsSkyline = null;

/** A mode's lot: the menu and the running mode call online versus by its own id. */
const recordsLotOf = (mode) => (mode === 'online-multiplayer' ? 'versus' : mode);

/**
 * Records opens on the asked mode, else the one on the main menu's stage (hovered, focused
 * or last played, so the mode just played after a game over), else the tab shown last.
 */
function pickRecordsMode(requested) {
    if (RECORD_MODES.includes(recordsLotOf(requested))) return recordsLotOf(requested);
    const current = recordsLotOf(document.querySelector?.('#start-modal .sb-menu')?.dataset?.current);
    if (RECORD_MODES.includes(current)) return current;
    return recordsMode || RECORD_MODES[0];
}

/**
 * An empty lot offers its mode, from the main menu only (never over a game), and only where
 * the menu has that mode's card and the card can be played (online versus needs Steam).
 */
function canStartFromRecords(mode) {
    if (!document.getElementById('start-modal')?.classList?.contains('visible')) return false;
    const card = document.getElementById(RECORD_MODE_CARDS[mode]);
    return Boolean(card) && card.dataset?.disabled !== 'true' && !card.classList?.contains('steam-disabled');
}

function syncRecordsTabs(mode) {
    const tabs = Array.from(document.querySelectorAll?.('#high-scores-modal .hs-tab') || []);
    tabs.forEach((tab) => {
        const selected = tab.dataset.mode === mode;
        tab.classList.toggle('active', selected);
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        if (selected) document.getElementById('hs-panel')?.setAttribute('aria-labelledby', tab.id);
    });
}

/**
 * What Records says about Steam Cloud, or null. Only the desktop build (its preload bridge)
 * can reach Steam: in a browser the sync queue only fills, nothing is pending and nothing
 * failed, so it says nothing there. On the desktop a pending or failed sync always shows,
 * with its Retry and recovery copy.
 * @param {{ cloudIssue?: string|null, pendingUploads?: Map<string, unknown>,
 *   uploadingEntries?: Map<string, unknown> } | null | undefined} cloud
 * @param {{ electronAPI?: { invoke?: Function } } | undefined} [win]
 * @returns {string|null}
 */
export function recordsCloudNotice(cloud, win = /** @type {any} */ (globalThis.window)) {
    if (typeof win?.electronAPI?.invoke !== 'function') return null;
    const pending = (cloud?.pendingUploads?.size ?? 0) > 0 || (cloud?.uploadingEntries?.size ?? 0) > 0;
    const recovery = cloud?.cloudIssue || (pending ? 'Steam Cloud sync pending.' : null);
    return recovery && /cloud|recovery|newer game|quota/i.test(recovery) ? recovery : null;
}

async function renderRecordsTab(mode) {
    const { modalManager, highScoreManager, onPlayDemo } = recordsContext;
    const list = document.getElementById('high-scores-list');
    const statistics = document.getElementById('statistics-section');
    const render = ++recordsRender;
    recordsBoard?.destroy();
    recordsBoard = null;
    recordsMode = mode;
    syncRecordsTabs(mode);
    try {
        if (!recordsData) {
            const data = await loadRecordsData(highScoreManager);
            // A newer tab is on its way (it reads the data itself).
            if (render !== recordsRender) return;
            recordsData = data;
            recordsSkyline = skylineOf(data);
            paintSkyline(document.getElementById('hs-tabs'), recordsSkyline);
        }
        const { stats } = recordsData;
        const view = recordsPageHtml(mode, recordsData, {
            canWatch: Boolean(onPlayDemo),
            canStart: canStartFromRecords(mode),
            newPlayer: recordsSkyline.empty,
            perCell: recordsSkyline.lots.find((lot) => lot.id === mode)?.perCell,
        });
        statistics.innerHTML = view.facts;
        // Steam keeps boards for the modes that rank a score or a time; the other lots are local.
        const boards = modeBoards(mode);
        const hasSteamRecords = steamLeaderboardsAvailable() && boards.length > 0;
        list.classList?.toggle('has-steam-records', hasSteamRecords);
        // Focus on the old tab's Play or replay button goes to the new tab's first (Q/E, LB/RB),
        // not to the page with the button the switch removed.
        const hadFocus = Boolean(list.contains?.(document.activeElement));
        list.innerHTML = hasSteamRecords ? `<section class="hs-local-records" aria-label="Local records">${view.list}</section>` : view.list;
        // Another lot's page starts at its top.
        const panel = document.getElementById('hs-panel');
        if (panel) panel.scrollTop = 0;
        if (hadFocus) refocusRecords();
        if (hasSteamRecords) {
            const host = document.createElement('section');
            host.className = 'hs-steam-records';
            list.appendChild(host);
            recordsBoard = new SteamLeaderboardPanel({ boards, title: 'Steam records' });
            recordsBoard.mount(host);
            if (window.electronAPI?.isPackaged || steamService.records?.owner) {
                const button = document.createElement('button');
                button.type = 'button'; button.textContent = 'Import local records';
                button.className = 'sb-btn sb-btn--quiet hs-import';
                button.addEventListener('click', async () => {
                    button.disabled = true;
                    try {
                        const data = await window.electronAPI.invoke('desktop:import-local-records');
                        if (!data) { button.textContent = 'No separate local profile'; return; }
                        const cloud = window.cloudSyncManager;
                        if ((data.odyssey != null || data.solved != null)
                            && !await cloud?.importGuestProgress(data)) throw new Error('Progress import incomplete');
                        await highScoreManager.importHighScores(data.scores || []);
                        if (data.stats) await highScoreManager.importStatistics(asGuestStatistics(data.stats));
                        cloud?.queueUpload('stats.json');
                        cloud?.queueUpload('highscores.json');
                        recordsData = null;
                        await renderRecordsTab(mode);
                    } catch { button.disabled = false; button.textContent = 'Retry local import'; }
                });
                host.appendChild(button);
            }
        }
        const recovery = recordsCloudNotice(globalThis.window?.cloudSyncManager);
        if (recovery) {
            // One quiet line with its two ways on (keystone-modals.css .hs-cloud).
            const notice = document.createElement('div');
            notice.className = 'hs-cloud';
            const message = document.createElement('p');
            message.className = 'hs-cloud__text';
            message.setAttribute('role', 'status');
            message.textContent = `Your local progress is saved. ${recovery}`;
            const actions = document.createElement('div');
            actions.className = 'hs-cloud__actions';
            notice.append(message, actions);
            statistics.appendChild(notice);
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'sb-btn sb-btn--quiet';
            retry.textContent = 'Retry Steam Cloud';
            retry.onclick = async () => {
                retry.disabled = true;
                await window.cloudSyncManager?.syncFromCloud();
                if (render !== recordsRender) return;
                recordsData = null;
                await renderRecordsTab(mode);
            };
            const backup = document.createElement('button');
            backup.type = 'button';
            backup.className = 'sb-btn sb-btn--quiet';
            backup.textContent = 'Save local recovery copy';
            backup.onclick = async () => {
                const raw = Object.fromEntries(Object.keys(localStorage).filter((key) => key.startsWith('steam-recovery/'))
                    .map((key) => [key, localStorage.getItem(key)]));
                const copy = {
                    version: 1,
                    stats: await highScoreManager.getStatistics(),
                    highScores: await highScoreManager.exportHighScores(100),
                    odyssey: localStorage.getItem('serenityBlocks_odysseyProgress'),
                    damagedFiles: raw,
                };
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([JSON.stringify(copy)], { type: 'application/json' }));
                link.download = 'serenity-record-recovery.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            };
            actions.append(retry, backup);
        }
        const allModes = document.getElementById('hs-all-modes');
        if (allModes) allModes.textContent = allModesLine(stats);

        list.querySelectorAll('.play-demo-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const demoId = parseInt(e.currentTarget.dataset.demoId, 10);
                modalManager.hide('highScores');
                onPlayDemo(demoId);
            });
        });
        list.querySelectorAll('.hs-empty__play').forEach((btn) => {
            btn.addEventListener('click', () => {
                document.getElementById('close-high-scores')?.click();
                document.getElementById(btn.dataset.playCard)?.click();
            });
        });
    } catch (error) {
        if (render !== recordsRender) return;
        console.error(`Error loading ${recordModeName(mode)} records:`, error);
        list.innerHTML = '<p class="hs-error">Records could not be loaded. Close this and try again.</p>';
        statistics.innerHTML = '';
    }
}

/** Focus the Records sheet's first control again (its tab's Play or replay, else Close). */
function refocusRecords() {
    const sheet = SHEETS.find((entry) => entry.name === 'highScores');
    const modal = document.getElementById('high-scores-modal');
    if (!modal?.classList?.contains('visible')) return;
    getSheetInitialFocus(sheet, modal)?.focus({ preventScroll: true });
}

/**
 * Move to the previous or next Records tab (Q/E anywhere in the sheet, LB/RB, arrow keys
 * on the tabs). Returns the newly selected tab.
 */
export function stepRecordsTab(direction, from = recordsMode) {
    if (!recordsContext) return null;
    const tabs = Array.from(document.querySelectorAll?.('#high-scores-modal .hs-tab') || []);
    if (!tabs.length) return null;
    const current = Math.max(0, tabs.findIndex((tab) => tab.dataset.mode === from));
    const next = tabs[(current + direction + tabs.length) % tabs.length];
    renderRecordsTab(next.dataset.mode);
    return next;
}

function installRecordsTabs() {
    const tabList = document.getElementById('hs-tabs');
    if (!tabList || tabList.dataset.wired === 'true') return;
    tabList.dataset.wired = 'true';
    tabList.addEventListener('click', (event) => {
        const tab = event.target.closest('.hs-tab');
        if (tab && recordsContext) renderRecordsTab(tab.dataset.mode);
    });
    // Arrow keys move along the tabs and select as they go (WAI-ARIA tabs).
    tabList.addEventListener('keydown', (event) => {
        const tabs = Array.from(tabList.querySelectorAll('.hs-tab'));
        let next = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            const from = event.target.closest('.hs-tab')?.dataset.mode;
            next = stepRecordsTab(event.key === 'ArrowRight' ? 1 : -1, from);
        } else if (event.key === 'Home' || event.key === 'End') {
            next = event.key === 'Home' ? tabs[0] : tabs[tabs.length - 1];
            renderRecordsTab(next.dataset.mode);
        } else {
            return;
        }
        event.preventDefault();
        next?.focus();
    });
    // Q and E switch modes from anywhere in the sheet, as in Settings.
    document.addEventListener('keydown', (event) => {
        if (!document.getElementById('high-scores-modal')?.classList.contains('visible')) return;
        // Settings or the Serenity Hub opened over Records takes Q and E for its own tabs.
        if (document.getElementById('settings-modal')?.classList.contains('visible')) return;
        if (event.defaultPrevented || document.body?.classList?.contains('serenity-hub-open')) return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        const key = event.key?.toLowerCase();
        if (key !== 'q' && key !== 'e') return;
        event.preventDefault();
        // Focus on a lot follows the choice, as it does for the arrows and LB / RB.
        const onLot = Boolean(document.activeElement?.closest?.('#hs-tabs'));
        const next = stepRecordsTab(key === 'e' ? 1 : -1);
        if (onLot) next?.focus?.({ preventScroll: true });
    });
}

/**
 * Shows Records: a skyline of six lots, one per mode that keeps records, each opening its
 * mode's page (records-view.js). The saved data is read again each time the sheet opens.
 * @param {ModalManager} modalManager - Modal manager instance
 * @param {Object} highScoreManager - High score manager instance
 * @param {Function} [onPlayDemo] - Optional callback to play a demo by ID: (demoId) => void
 * @param {{ mode?: string }} [options] - The lot to open on: a RECORD_MODES id or a game mode's own
 */
export async function showHighScoresModal(modalManager, highScoreManager, onPlayDemo = null, { mode = null } = {}) {
    recordsContext = { modalManager, highScoreManager, onPlayDemo };
    recordsData = null;
    installRecordsTabs();
    await renderRecordsTab(pickRecordsMode(mode));

    modalManager.show('highScores');
    // Menu navigation is enabled in show() method
}

/**
 * Closes the high scores modal
 * @param {ModalManager} modalManager - Modal manager instance
 */
export function closeHighScoresModal(modalManager) {
    modalManager.hide('highScores');
    // Menu navigation is disabled in hide() method
}

/**
 * Closes the settings modal
 * @param {ModalManager} modalManager - Modal manager instance
 */
export function closeSettingsModal(modalManager) {
    modalManager.hide('settings');
    // Menu navigation is disabled in hide() method
}

/**
 * Sets up temporary scroll performance mode for the settings modal.
 * Reduces hover/pointer churn while the user is actively scrolling.
 * @param {ModalManager} modalManager - Modal manager instance
 */
export function createSettingsScrollPerformanceController(settingsModal) {
    const scrollIdleDelay = 200;
    let scrollRafId = null;
    let scrollIdleTimeout = null;

    const setScrollPerformanceMode = (enabled) => {
        const isEnabled = enabled && settingsModal.classList.contains('visible');
        settingsModal.classList.toggle('is-scrolling', isEnabled);
        document.body.classList.toggle('settings-scroll-active', isEnabled);
    };

    const clearScrollPerformanceMode = () => {
        if (scrollIdleTimeout) {
            clearTimeout(scrollIdleTimeout);
            scrollIdleTimeout = null;
        }
        if (scrollRafId !== null) {
            cancelAnimationFrame(scrollRafId);
            scrollRafId = null;
        }
        setScrollPerformanceMode(false);
    };

    const onSettingsScroll = () => {
        if (!settingsModal.classList.contains('visible')) return;
        if (scrollRafId !== null) return;

        scrollRafId = requestAnimationFrame(() => {
            scrollRafId = null;
            setScrollPerformanceMode(true);

            if (scrollIdleTimeout) {
                clearTimeout(scrollIdleTimeout);
            }
            scrollIdleTimeout = setTimeout(() => {
                scrollIdleTimeout = null;
                setScrollPerformanceMode(false);
            }, scrollIdleDelay);
        });
    };

    const onModalHidden = (event) => {
        if (event?.detail?.modalName === 'settings') {
            clearScrollPerformanceMode();
        }
    };

    const onModalShown = (event) => {
        if (event?.detail?.modalName === 'settings') {
            clearScrollPerformanceMode();
        }
    };

    return {
        onSettingsScroll,
        onModalHidden,
        onModalShown,
        clearScrollPerformanceMode,
    };
}

export function setupSettingsScrollPerformanceMode(modalManager, signal) {
    const settingsModal = modalManager?.modals?.settings || document.getElementById('settings-modal');
    const scrollContainer = settingsModal?.querySelector('.settings-scroll-container');
    if (!settingsModal || !scrollContainer) return;

    settingsModal.dataset.wheelLock = 'true';
    settingsModal.querySelector('.modal-content')?.setAttribute('data-wheel-lock', 'true');
    scrollContainer.dataset.wheelLock = 'true';

    // Guard against duplicate setup if this initializer is called again.
    if (scrollContainer.dataset.scrollPerfSetup === 'true') return;
    scrollContainer.dataset.scrollPerfSetup = 'true';

    const controller = createSettingsScrollPerformanceController(settingsModal);
    scrollContainer.addEventListener('scroll', controller.onSettingsScroll, { passive: true, signal });
    window.addEventListener('modalHidden', controller.onModalHidden, { signal });
    window.addEventListener('modalShown', controller.onModalShown, { signal });

    // Document-level capture-phase wheel listener for Electron.
    // In Electron's Chromium compositor, event.target can resolve to the canvas
    // beneath the settings modal. Since the modal isn't in the canvas's ancestor
    // chain, the scroll container's native scroll never fires. This capture listener
    // uses elementFromPoint to detect when the cursor is over the settings modal
    // and forwards the scroll delta to the settings-scroll-container.
    //
    // Store the handler reference on the modal element so it can be removed if
    // the modal is destroyed and recreated, preventing listener accumulation.
    if (settingsModal._wheelCaptureHandler) {
        document.removeEventListener('wheel', settingsModal._wheelCaptureHandler, { capture: true });
    }

    const captureWheelHandler = (event) => {
        if (!settingsModal.classList.contains('visible')) return;

        // Don't intercept events on <select> elements — let native dropdowns work
        if (event.target?.closest?.('select, option')) return;

        const topElement = (Number.isFinite(event.clientX) && Number.isFinite(event.clientY))
            ? document.elementFromPoint(event.clientX, event.clientY)
            : null;
        if (!topElement) return;

        // Don't intercept when cursor is over a <select> dropdown
        if (topElement.closest?.('select, option')) return;

        // Check if cursor is over the settings modal
        if (!settingsModal.contains(topElement) && topElement !== settingsModal) return;

        // Already handled natively when event.target is inside the modal
        if (event.target && settingsModal.contains(event.target)) return;

        const delta = normalizeWheelDeltaToPixels(event, {
            lineHeight: 20,
            pageHeight: scrollContainer.clientHeight || 600,
            clampPx: null,
        });
        if (!delta) return;

        const currentTop = Number(scrollContainer.scrollTop) || 0;
        const maxScroll = (scrollContainer.scrollHeight || 0) - (scrollContainer.clientHeight || 0);
        const nextTop = Math.max(0, Math.min(maxScroll, currentTop + delta));
        if (Math.abs(nextTop - currentTop) < 0.5) return;

        scrollContainer.scrollTop = nextTop;
        event.preventDefault();
        event.stopPropagation();
    };

    settingsModal._wheelCaptureHandler = captureWheelHandler;
    document.addEventListener('wheel', captureWheelHandler, { capture: true, passive: false, signal });
    signal?.addEventListener('abort', () => {
        controller.clearScrollPerformanceMode();
        delete scrollContainer.dataset.scrollPerfSetup;
        if (settingsModal._wheelCaptureHandler === captureWheelHandler) {
            delete settingsModal._wheelCaptureHandler;
        }
    }, { once: true });
}

/**
 * Sets up UI button listeners
 * @param {ModalManager} modalManager - Modal manager instance
 * @param {Object} callbacks - Callback functions
 */
export function setupModalUI(modalManager, callbacks) {
    const {
        onSettingsOpen,
        onSettingsClose,
        onHighScoresOpen,
        onHighScoresClose,
        onFullscreenToggle,
        onNextTrack,
        onRandomTheme,
    } = callbacks;

    modalManager.uiListeners?.abort();
    modalManager.uiListeners = new AbortController();
    const { signal } = modalManager.uiListeners;
    setupSettingsScrollPerformanceMode(modalManager, signal);
    // Escape as the way back, focus on open, Tab kept inside the open sheet.
    installSheetInput();
    // The arrow keys walk the open menu as the D-pad does.
    installKeyboardMenuNavigation();

    // Settings button (single player)
    // Global Settings button
    const settingsBtnGlobal = document.getElementById('settings-btn-global');
    if (settingsBtnGlobal) {
        settingsBtnGlobal.addEventListener('click', () => {
            showSettingsModal(modalManager);
            if (onSettingsOpen) onSettingsOpen();
        }, { signal });
    }

    // Serenity Hub icon - The global SerenityHub instance (created in main.js)
    // handles the click event, so no additional handler needed here.
    // The icon's click listener is set up by SerenityHub.createHubIcon().

    // Close settings button. In a game the sheet is one step in from the pause plate: Close,
    // Escape, B and Start go back to the plate there and the game stays paused; from the plate
    // (and from the main menu's Settings) they close the modal, which resumes.
    const closeSettingsBtn = document.getElementById('close-settings');
    if (closeSettingsBtn) {
        closeSettingsBtn.addEventListener('click', () => {
            if (backToPausePlate(modalManager.modals.settings)) return;
            closeSettingsModal(modalManager);
            if (onSettingsClose) onSettingsClose();
        }, { signal });
    }

    // Close settings modal with Escape key
    document.addEventListener('keydown', (event) => {
        // defaultPrevented: an open option list took this Escape (sheet-input.js). A held
        // Escape repeats: the press that opened the pause sheet must not close it again.
        if (event.key === 'Escape' && modalManager.isVisible('settings') && !event.defaultPrevented
            && !event.repeat) {
            event.preventDefault();
            event.stopImmediatePropagation(); // Stop other handlers on same element
            if (backToPausePlate(modalManager.modals.settings)) return;
            console.log('[Modals] Escape pressed, closing settings modal');
            closeSettingsModal(modalManager);
            if (onSettingsClose) onSettingsClose();
        }
    }, { signal });

    // High scores button
    const highScoresBtn = document.getElementById('high-scores-btn');
    if (highScoresBtn) {
        highScoresBtn.addEventListener('click', () => {
            if (onHighScoresOpen) onHighScoresOpen();
        }, { signal });
    }

    // High scores icon button (start screen)
    const highScoresIconBtn = document.getElementById('highscores-icon-btn');
    if (highScoresIconBtn) {
        highScoresIconBtn.addEventListener('click', () => {
            if (onHighScoresOpen) onHighScoresOpen();
        }, { signal });
        // Also handle Enter/Space key for accessibility
        highScoresIconBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (onHighScoresOpen) onHighScoresOpen();
            }
        }, { signal });
    }

    // Close high scores button
    const closeHighScoresBtn = document.getElementById('close-high-scores');
    if (closeHighScoresBtn) {
        closeHighScoresBtn.addEventListener('click', () => {
            closeHighScoresModal(modalManager);
            if (onHighScoresClose) onHighScoresClose();
        }, { signal });
    }

    // Fullscreen toggle
    const fullscreenBtn = document.getElementById('fullscreen-toggle');
    if (fullscreenBtn && onFullscreenToggle) {
        fullscreenBtn.addEventListener('click', onFullscreenToggle, { signal });
    }

    // Next track button
    const nextTrackBtn = document.getElementById('next-track-btn');
    if (nextTrackBtn && onNextTrack) {
        nextTrackBtn.addEventListener('click', onNextTrack, { signal });
    }

    // Random theme button
    const randomThemeBtn = document.getElementById('random-theme-btn');
    if (randomThemeBtn && onRandomTheme) {
        randomThemeBtn.addEventListener('click', onRandomTheme, { signal });
    }
}

/**
 * Toggles fullscreen mode
 */
export function toggleFullScreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch((err) => {
            console.error('Error attempting to enable fullscreen:', err);
        });
    } else if (document.exitFullscreen) {
        document.exitFullscreen();
    }
}
