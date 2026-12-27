/**
 * The moment an orb's goal is reached, the well answers before any sheet appears: the theme
 * plays its showpiece reel (the events of a quad, a cascade and a perfect clear, over about two
 * and a quarter seconds), the well's border flares in the chapter's colour with a sweep of light
 * that returns on the final clear, and the chimes play. Then the theme's own answer to the board
 * emptying plays out for a few seconds more before the ceremony covers it. It runs while the
 * attempt drains and saves, so it adds a beat of payoff (the peak the ceremony then confirms)
 * rather than a wait, and the ceremony arrives through an afterglow instead of a cut. A
 * showcase that already celebrated its goal at the start of its lap, a hidden page and
 * reduced motion all keep it short and still.
 *
 * The well also says it in words ("Goal reached", over the goal itself), and the HUD's counter
 * gets its last reading before the attempt retires (showOdysseyGoalReached): the flare, the
 * chimes and the theme alone did not tell a player the orb was won.
 * Styles: `.odyssey-goal-flare` and `.odyssey-goal-word` in public/styles/odyssey-flow.css.
 */
import { replaceActivePiece } from '../../core/active-piece.js';
import { emitEffectStep } from '../serenity-mode/serenity-effects.js';
import { buildOdysseyShowpiece, odysseyShowpieceDuration } from './odyssey-showpiece.js';
import { deepenLightBlue } from '../board-walls.js';

/** The default reel's length: every theme's showpiece holds the stage this long. */
export const GOAL_FLOURISH_MS = odysseyShowpieceDuration(buildOdysseyShowpiece());
const REDUCED_FLOURISH_MS = 280;
/** The CSS flare and sweep finish within this; the ceremony covers the well by then. */
const FLARE_LIFETIME_MS = GOAL_FLOURISH_MS + 900;

// The flourish in flight: its timers and its promise. Untracked, a player leaving within the
// reel still sent the theme's showpiece events to whatever theme came next (audit
// 2026-10-18); clearOdysseyGoalFlourish cancels them and settles the promise with false.
let inFlight = null;

function later(callback, ms) {
    const timer = setTimeout(callback, ms);
    inFlight?.timers.push(timer);
    return timer;
}
const CHAPTER_COLORS = [
    '#f3ac77', '#8cd3ed', '#b5d4a2', '#c8d3f0',
    '#c8b2ed', '#b5a0ee', '#e6a9dd', '#f3b29d',
];

// The well's words for a reached goal, while they stand.
let goalWord = null;

/** "Goal reached" over the goal's own line, in the well: a status a screen reader hears too. */
function showGoalWord(well, goal) {
    removeGoalWord();
    if (typeof document.createElement !== 'function' || typeof well.appendChild !== 'function') return;
    const word = document.createElement('div');
    word.className = 'odyssey-goal-word';
    word.role = 'status';
    [['odyssey-goal-word__title', 'Goal reached'], ['odyssey-goal-word__goal', goal]].forEach(([className, text]) => {
        if (!text) return;
        const line = document.createElement('span');
        line.className = className;
        line.textContent = text;
        word.appendChild(line);
    });
    well.appendChild(word);
    goalWord = word;
}

/** Let the last win lead into the panorama without extending the reel or starting a timer. */
export function markOdysseyFinalGoal(session) {
    if (!goalWord || inFlight?.owner !== session || goalWord.dataset.finale) return;
    goalWord.dataset.finale = 'true';
    goalWord.children[0].textContent = 'Every orb cleared';
}

function removeGoalWord() {
    if (inFlight) inFlight.owner = null;
    goalWord?.remove?.();
    goalWord = null;
}

/**
 * The goal's last reading, before the attempt retires. The loop that fed the HUD stops with the
 * attempt, and a final clear or knockout scored after the HUD's last (throttled) update left the
 * counter short of its goal for the whole flourish: orb 8 stood on "4 / 6" with its next piece
 * in the well, then the results (owner's playtest, 2026-11-26). The counter gets the rules' own
 * figures, time and stars, and the next piece, spawned before the victory check, leaves with
 * the attempt. A showcase lap's HUD already says "Complete"; it gets the label and the stars.
 * @param {object} mode the Odyssey mode
 * @param {object} session the attempt that met its goal, not yet retired
 */
export function showOdysseyGoalReached(mode, session) {
    if (!session) return;
    const hud = mode?.odysseyHUD;
    const engine = session.hybridEngine;
    if (hud) {
        engine?.updateScore?.(session.duel?.score ?? (session.gameState?.score || 0));
        mode._updateOdysseyHUD?.();
        if (session.duel) hud.updateDuel?.(session.duel.getSnapshot());
        // The stars are judged on the engine's clock: the HUD shows that same instant.
        const seconds = Number(engine?.getMetrics?.().time);
        if (Number.isFinite(seconds)) hud.updateTime(seconds * 1000);
        hud.markGoalReached({ stars: engine?.calculateStars?.() });
    }
    if (!session.duel && session.gameState) replaceActivePiece(session.gameState);
}

function pulseWell(well) {
    if (!well?.classList) return;
    well.classList.remove('odyssey-goal-sweep');
    // Restart the sweep cleanly.
    well.getBoundingClientRect?.();
    well.classList.add('odyssey-goal-sweep');
}

/**
 * @param {object} mode the Odyssey mode (sound and level ownership)
 * @param {object} session the retired, completing attempt
 * @param {{reducedMotion?: boolean}} [options]
 * @returns {Promise<boolean|undefined>} true once the showpiece has had its moment on a rendered
 *   well; undefined when the theme only answered in passing or nothing played
 */
export function playOdysseyGoalFlourish(mode, session, { reducedMotion = false } = {}) {
    if (!session || typeof document === 'undefined' || document.hidden
        || session.gameState?.victoryLapStartTime) return Promise.resolve();
    const levelId = session.levelId ?? session.levelConfig?.id;
    const steps = buildOdysseyShowpiece({
        themeId: session.levelConfig?.theme?.primary, levelId, reducedMotion,
    });
    const sfx = mode.deps?.soundManager?.sfxPlayer;
    sfx?.playLevelUp?.();
    const border = document.getElementById?.('single-player-border');
    const well = border?.parentElement;
    // No rendered well (a duel layout, a test harness): the theme still gets the reel's opening
    // events, nothing waits.
    const unrendered = typeof border?.getClientRects === 'function' && border.getClientRects().length === 0;
    if (!border || !well || unrendered) {
        steps.filter((step) => step.at === 0).forEach(emitEffectStep);
        return Promise.resolve();
    }
    clearOdysseyGoalFlourish();
    inFlight = { timers: [], resolve: null };
    const color = CHAPTER_COLORS[(session.levelConfig?.chapter || 1) - 1] || CHAPTER_COLORS[0];
    well.style.setProperty('--odyssey-goal-color', color);
    // The flare ends with the walls in the chapter's colour: never a light blue (board-walls.js).
    well.style.setProperty('--odyssey-goal-wall', deepenLightBlue(color) || color);
    well.dataset.goalReducedMotion = String(reducedMotion);
    // Restart cleanly if an earlier flare is still settling.
    well.getBoundingClientRect?.();
    well.classList.add('odyssey-goal-sweep');
    border.classList.add('odyssey-goal-flare');
    showGoalWord(well, mode.odysseyHUD?.objectiveDisplay?.textContent || '');
    inFlight.owner = session;
    steps.forEach((step) => {
        const play = () => {
            emitEffectStep(step);
            if (step.type === 'perfectClear') {
                sfx?.playPerfectClear?.();
                if (!reducedMotion) pulseWell(well);
            }
        };
        if (step.at <= 0) play();
        else later(play, step.at);
    });
    // A stage hidden mid-flare would replay it when shown again: always retire the classes.
    later(removeFlareClasses, FLARE_LIFETIME_MS);
    const flight = inFlight;
    return new Promise((resolve) => {
        flight.resolve = resolve;
        later(() => resolve(true), reducedMotion ? REDUCED_FLOURISH_MS : GOAL_FLOURISH_MS);
    });
}

function removeFlareClasses() {
    const border = document.getElementById?.('single-player-border');
    border?.classList.remove('odyssey-goal-flare');
    border?.parentElement?.classList.remove('odyssey-goal-sweep');
    removeGoalWord();
}

/** A new attempt or the map must not inherit a flaring well, nor its pending showpiece. */
export function clearOdysseyGoalFlourish() {
    if (inFlight) {
        const { timers, resolve } = inFlight;
        inFlight = null;
        timers.forEach((timer) => clearTimeout(timer));
        resolve?.(false);
    }
    if (typeof document !== 'undefined') removeFlareClasses();
}
