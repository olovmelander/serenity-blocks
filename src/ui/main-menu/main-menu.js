/**
 * @fileoverview Keystone main menu: the current mode, its stage, keyboard arrows, the
 * dock and the Sukha Sessions entry. Markup: index.html `#start-modal`. Styles:
 * public/styles/keystone-menu.css. Record: docs/MENU_UI_OVERHAUL_2026-10.md.
 *
 * Launching a mode stays where it was: a mode card's click fires `startGameWithMode`
 * (game-mode-ui.js) and gamepad A clicks the focused card. This module only decides
 * which mode is *current* (hovered, focused or last played), describes it on the
 * stage with the player's own progress, and routes the menu's secondary actions.
 */
import '../menu-card-interactions.js';
// Installs the serenity:toast listener at boot (a failed game start is announced as a toast).
import '../components/toast.js';
import { installInputModeTracking, getInputMode } from '../keystone/input-mode.js';
import { installFocusRing } from '../keystone/focus-ring.js';
import { installPlayRail } from '../keystone/play-rail.js';
import { installWorldKey } from '../keystone/world-key-root.js';
import { getThemeIds, getThemeMeta } from '../../themes/theme-registry.js';
import { getThemeCollection } from '../../themes/theme-collection.js';
import { BREATH_WORLDS, breathPosterUrl } from '../effects/breathing/breath-catalogue.js';
import { getBreathCollection as breathCollectionNow } from '../effects/breathing/breath-collection-store.js';
import { BREATH_LADDER, STARTER_SESSIONS } from '../effects/breathing/breath-collection.js';
import { driftOption } from '../serenity-mode/serenity-options.js';
import { sukhaSessionName } from '../effects/breathing/breath-openings.js';
import { formatPracticeTime, readPracticeLog, summarizePractice } from '../effects/breathwork-practice-log.js';
import { statisticsForMode } from '../../core/progression/score-statistics.js';
import { MENU_ART_DIR, StageArt } from './stage-art.js';
import { landingIllustration } from './landing.js';
import { MenuLight } from './menu-light.js';
import { STILLFALL_PUZZLES, openPuzzleIds } from '../../core/stillfall/puzzle-bank.js';
import { installStillfallHud, readSolvedStillfall } from '../stillfall/stillfall-hud.js';
import { chapterRoute } from './chapter-route.js';
import { csIcon } from '../components/cosmic-icons.js';
import { armTwoPressQuit, canQuitDesktop } from '../desktop-quit.js';
import { dockButtons, dockStep, firstFocusCard } from './menu-walk.js';

const LAST_MODE_KEY = 'serenity.menu.lastMode';
const ODYSSEY_PROGRESS_KEY = 'serenityBlocks_odysseyProgress';
const HOVER_SETTLE_MS = 50;

/**
 * Copy and presentation for each entry in the list. Numbers come from live data. `art`
 * names the stage picture in public/assets/menu-art/; `focus` is its object-position on
 * the stage. Odyssey shows the player's chapter (`odyssey-<chapter>.webp`) and Sukha
 * Sessions the poster of their newest session's world instead.
 */
const MODES = {
    single: {
        eyebrow: 'Stack · Tempo',
        title: 'Single Player',
        art: { file: 'single', focus: '57% 50%' },
        wordmark: { file: 'single-player', tall: true },
        lede: 'Fit the falling pieces. Clear a row and watch the blocks above cascade into place.',
        action: 'Play',
    },
    infinity: {
        eyebrow: 'Stack · Endurance',
        title: 'Infinity',
        art: { file: 'infinity' },
        wordmark: { file: 'infinity' },
        lede: 'Climb a thousand rows. Leave few holes and set up cascades as deep as your tower.',
        action: 'Play',
    },
    stillfall: {
        eyebrow: 'Stack · Puzzles',
        title: 'Stillfall',
        wordmark: { file: 'stillfall' },
        art: { file: 'stillfall' },
        lede: 'Gravity waits for you. Place a handful of pieces to start a chain reaction.',
        action: 'Play',
    },
    'local-multiplayer': {
        eyebrow: 'Stack · Local versus',
        title: 'Local Versus',
        art: { file: 'local-versus' },
        wordmark: { file: 'local-versus', tall: true },
        lede: 'Play together on one screen. Send rows across the room or team up against bots.',
        action: 'Set up a match',
    },
    'online-multiplayer': {
        eyebrow: 'Stack · Online versus',
        title: 'Online Versus',
        art: { file: 'online-versus' },
        wordmark: { file: 'online-versus', tall: true },
        lede: 'Host a match on Steam, join a lobby or drop into a game in progress.',
        action: 'Find a match',
        unavailableNote: 'Online play runs through Steam. Start Serenity Blocks from Steam to create and join lobbies.',
    },
    serenity: {
        eyebrow: 'Breathe · Worlds and music',
        title: 'Serenity',
        art: { file: 'serenity' },
        wordmark: { file: 'serenity' },
        lede: 'Nothing to play. Watch the worlds move to the music, breathe along or explore the effects.',
        action: 'Enter Serenity',
    },
    sukha: {
        eyebrow: 'Breathe · Guided breathwork',
        title: 'Sukha Sessions',
        wordmark: { file: 'sukha-sessions', tall: true },
        lede: 'Follow a voice through nine breathing sessions. Practice and Odyssey open new worlds.',
        action: 'Choose a session',
    },
    odyssey: {
        eyebrow: 'Ascend',
        title: 'Odyssey',
        wordmark: { file: 'odyssey' },
        lede: 'A journey from the molten core of the Earth to the edge of a black hole — and beyond. Every level brings its own goal and its own world.',
        action: 'Begin the journey',
    },
};

const MODE_ORDER = ['single', 'infinity', 'stillfall', 'local-multiplayer', 'online-multiplayer', 'serenity', 'sukha', 'odyssey'];

/** @type {Record<string, 'up'|'down'|'left'|'right'>} */
const ARROW_DIRECTIONS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
};

/** Sukha sessions in the order the breath path opens them (breath-collection.js). */
const SUKHA_SESSION_ORDER = [...STARTER_SESSIONS, ...BREATH_LADDER.map((step) => step.session)];

const numberFormat = typeof Intl !== 'undefined' ? new Intl.NumberFormat() : null;
const formatNumber = (value) => (numberFormat ? numberFormat.format(value) : String(value));

/**
 * What Serenity holds for this player: the worlds collected (as the Hub counts them), the
 * breathing worlds open, and how it drifts. Read when the stage shows it; either collection
 * missing (storage blocked) leaves that fact at its total.
 */
function readSerenityState() {
    const state = { themes: null, breath: null, drift: 'off' };
    try {
        const collection = getThemeCollection();
        const summary = collection.getSummary();
        state.themes = {
            owned: summary.owned,
            total: summary.total,
            preview: Boolean(summary.developmentUnlockAll),
            firstName: getThemeMeta(collection.getOwnedThemeIds()[0])?.displayName || '',
        };
    } catch { /* the total below */ }
    try {
        const breath = breathCollectionNow();
        state.breath = { open: BREATH_WORLDS.filter(({ id }) => breath.isWorldOpen(id)).length };
    } catch { /* the total below */ }
    const settings = typeof window !== 'undefined' ? window.settingsManager?.get?.() || window.settings : null;
    state.drift = settings?.serenityDrift || 'off';
    return state;
}

/** How many Sukha sessions the player has open, or null when the collection cannot be read. */
function readHaleOpenCount() {
    try {
        const collection = breathCollectionNow();
        return SUKHA_SESSION_ORDER.filter((id) => collection.isSessionOpen(id)).length;
    } catch {
        return null;
    }
}

/**
 * Serenity's facts and note from what the player has (pure, for the tests).
 * @param {{ themes: {owned: number, total: number, preview?: boolean, firstName?: string}|null,
 *   breath: {open: number}|null, drift?: string }} state
 */
export function serenityFacts({ themes, breath, drift = 'off' }) {
    const facts = [];
    let note = '';
    if (themes) {
        facts.push([themes.preview ? 'Worlds available' : 'Worlds collected',
            `${formatNumber(themes.owned)} / ${formatNumber(themes.total)}`]);
        if (themes.owned <= 1 && !themes.preview && themes.firstName) {
            note = `Your first world is ${themes.firstName}. Each Odyssey orb brings another home.`;
        }
    } else {
        facts.push(['Worlds', formatNumber(getThemeIds().length)]);
    }
    facts.push(['Breathing worlds', breath
        ? `${formatNumber(breath.open)} / ${formatNumber(BREATH_WORLDS.length)}`
        : formatNumber(BREATH_WORLDS.length)]);
    facts.push(['Drift', driftOption(drift).label]);
    return { facts, note };
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function readStorage(key) {
    try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
        return null;
    }
}

function writeStorage(key, value) {
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch { /* private browsing: the menu simply forgets */ }
}

/** Saved Odyssey progress, reduced to what the stage shows. */
export function readOdysseyProgress(raw = readStorage(ODYSSEY_PROGRESS_KEY)) {
    if (!raw) return null;
    try {
        const data = JSON.parse(raw);
        const completed = data?.completedLevels && typeof data.completedLevels === 'object'
            ? Object.entries(data.completedLevels)
            : [];
        const completedIds = new Set(completed.map(([id]) => Number(id)).filter(Number.isFinite));
        const stars = completed.reduce((sum, [, entry]) => sum + (Number(entry?.stars) || 0), 0);
        const currentLevel = Number(data?.currentLevel) || 1;
        return {
            completedIds,
            completedCount: completedIds.size,
            stars,
            currentLevel,
            currentChapter: Number(data?.currentChapter) || 1,
            started: completedIds.size > 0 || currentLevel > 1,
        };
    } catch {
        return null;
    }
}

/** The level/chapter shape of the journey, loaded only when Odyssey is first shown. */
let odysseyShapePromise = null;
function loadOdysseyShape() {
    if (!odysseyShapePromise) {
        odysseyShapePromise = import('../../core/odyssey/LevelRegistry.js')
            .then(({ getLevelRegistry }) => {
                const registry = getLevelRegistry();
                const chapters = registry.getAllChapters().map((chapter) => ({
                    id: chapter.id,
                    name: chapter.name,
                    levels: registry.getLevelsInChapter(chapter.id).map((level) => level.id),
                }));
                const levelCount = chapters.reduce((sum, chapter) => sum + chapter.levels.length, 0);
                return { chapters, levelCount };
            })
            .catch(() => null);
    }
    return odysseyShapePromise;
}

/**
 * The chapter the player's next level is in, from the journey's shape: the first chapter on
 * a fresh save. Without the shape, the saved chapter number alone (no name).
 */
export function chapterForProgress(shape, progress) {
    if (!shape) return progress?.currentChapter ? { id: progress.currentChapter, name: '' } : null;
    const level = progress?.currentLevel || 1;
    return shape.chapters.find((entry) => entry.levels.includes(level))
        || shape.chapters.find((entry) => entry.id === progress?.currentChapter)
        || shape.chapters[0]
        || null;
}

/** The furthest session along the breath path that is open (the first one always is). */
export function newestOpenSession(order, isOpen) {
    return order.filter((id) => isOpen(id)).pop() || order[0];
}

/**
 * The newest Sukha session the player has open, for the stage picture: the furthest step of
 * the breath path (breath-collection.js), loaded only when the menu first shows.
 */
let sukhaNewestLoader = null;
function loadHaleNewest() {
    if (!sukhaNewestLoader) {
        sukhaNewestLoader = Promise.all([
            import('../effects/breathing/breath-collection-store.js'),
            import('../effects/breathing/session-worlds.js'),
        ]).then(([{ getBreathCollection }, { SESSION_WORLDS }]) => () => {
            const collection = getBreathCollection();
            const id = newestOpenSession(SUKHA_SESSION_ORDER, (session) => collection.isSessionOpen(session));
            return { id, world: SESSION_WORLDS[id]?.featured || null };
        }).catch(() => null);
    }
    return sukhaNewestLoader;
}

class MainMenu {
    constructor(root) {
        this.root = root;
        this.modal = root.closest('#start-modal');
        this.stage = root.querySelector('.sb-stage');
        installStillfallHud();
        this.cards = Array.from(root.querySelectorAll('.game-mode-card'));
        this.current = null;
        this.hoverTimer = null;
        this.scoreStats = null;
        this.odysseyShape = null;
        this.sukhaNewest = null;
        this.light = this.modal ? new MenuLight(this.modal) : null;
        this.buildStageShell();
        this.mountQuit();
        this.bind();
        this.setCurrent(this.initialMode(), { immediate: true });
        this.refreshData();
    }

    initialMode() {
        const saved = readStorage(LAST_MODE_KEY);
        // Modes renamed since: Fault Lines (2026-10-18) and the breathing sessions (2026-11-03).
        const remembered = { 'fault-lines': 'stillfall', hale: 'sukha' }[saved] ?? saved;
        if (remembered && MODES[remembered] && this.cardFor(remembered)) return remembered;
        return readOdysseyProgress()?.started ? 'odyssey' : 'single';
    }

    cardFor(mode) {
        return this.cards.find((card) => card.dataset.mode === mode) || null;
    }

    isDisabled(card) {
        return !card || card.dataset.disabled === 'true' || card.classList.contains('steam-disabled');
    }

    /**
     * Desktop builds end the dock with Quit, set apart from the places the dock opens. It
     * takes two presses (src/ui/desktop-quit.js), so a stray controller press never closes
     * the game.
     */
    mountQuit() {
        const dock = this.root.querySelector('.sb-dock');
        if (!canQuitDesktop() || !dock || dock.querySelector('.sb-dock__btn--quit')) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sb-dock__btn sb-dock__btn--quit';
        button.innerHTML = `${csIcon('power', 20)}<span>Quit</span>`;
        armTwoPressQuit(button, { label: button.querySelector('span') });
        dock.appendChild(button);
    }

    buildStageShell() {
        if (!this.stage) return;
        this.stage.innerHTML = '<div class="sb-stage__panel"><div class="sb-stage__content"></div></div>';
        this.panel = this.stage.querySelector('.sb-stage__panel');
        this.diagrams = new Map();
        this.art = new StageArt(this.panel, { isActive: () => this.isMenuActive() });
    }

    /** Every picture the stage can show next, fetched once the menu is idle. */
    preloadArt() {
        if (this.artPreloaded || !this.art) return;
        this.artPreloaded = true;
        const run = () => Promise.all([this.ensureOdysseyShape(), this.ensureHaleNewest()]).then(() => {
            this.art.preload(MODE_ORDER.filter((mode) => mode !== this.current).map((mode) => this.artFor(mode)?.src));
        });
        if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2500 });
        else setTimeout(run, 1200);
    }

    ensureOdysseyShape() {
        if (this.odysseyShape) return Promise.resolve(this.odysseyShape);
        return loadOdysseyShape().then((shape) => {
            if (shape && !this.odysseyShape) {
                this.odysseyShape = shape;
                if (this.current === 'odyssey') this.renderStage();
            }
            return shape;
        });
    }

    ensureHaleNewest() {
        if (this.sukhaNewest) return Promise.resolve(this.sukhaNewest);
        return loadHaleNewest().then((newest) => {
            if (newest && !this.sukhaNewest) {
                this.sukhaNewest = newest;
                if (this.current === 'sukha') this.renderStage();
            }
            return newest;
        });
    }

    bind() {
        this.cards.forEach((card) => {
            const { mode } = card.dataset;
            card.addEventListener('pointerenter', () => this.setCurrent(mode));
            card.addEventListener('focus', () => this.setCurrent(mode, { immediate: true }));
        });

        // Sukha Sessions is a list entry, not a game mode: it opens the guided sessions.
        const sukha = this.cardFor('sukha');
        if (sukha) {
            sukha.setAttribute('role', 'button');
            const desc = sukha.querySelector('.mode-card-desc');
            if (desc) {
                desc.id = desc.id || 'mode-desc-sukha';
                sukha.setAttribute('aria-describedby', desc.id);
            }
            sukha.setAttribute('aria-label', 'Sukha Sessions');
            sukha.addEventListener('click', () => this.openHaleSessions());
            sukha.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                event.stopPropagation();
                this.openHaleSessions();
            });
        }

        this.root.querySelectorAll('[data-proxy]').forEach((button) => {
            button.addEventListener('click', () => {
                document.getElementById(button.dataset.proxy)?.click();
            });
        });

        this.stage?.addEventListener('click', (event) => {
            const action = event.target.closest?.('[data-action="play"]');
            if (action && action.getAttribute('aria-disabled') !== 'true') this.activate(this.current);
        });

        document.addEventListener('keydown', (event) => this.onKeyDown(event), true);

        window.addEventListener('startGameWithMode', (event) => {
            const mode = event?.detail?.mode;
            if (MODES[mode]) writeStorage(LAST_MODE_KEY, mode);
        });

        window.addEventListener('modalShown', (event) => {
            if (event?.detail?.modalName !== 'start') return;
            this.refreshData();
            this.focusCurrentForKeys();
            this.preloadArt();
        });

        // Steam availability can change while the menu is open.
        const online = this.cardFor('online-multiplayer');
        if (online && typeof MutationObserver !== 'undefined') {
            new MutationObserver(() => {
                if (this.current === 'online-multiplayer') this.renderStage();
            }).observe(online, { attributes: true, attributeFilter: ['class', 'data-disabled'] });
        }
    }

    isMenuActive() {
        return Boolean(this.modal?.classList.contains('visible'))
            && !document.body.classList.contains('start-modal-covered')
            && !document.body.classList.contains('serenity-hub-open')
            // A Sukha flow or breathing guide started from the menu owns Space and Enter.
            && !document.querySelector('.sukha-flow:not([hidden]), #breathing-guide:not([hidden])');
    }

    /**
     * Arrow keys walk the list and, below its last mode, the dock (menu-walk.js); Enter with
     * nothing focused plays the current mode.
     */
    onKeyDown(event) {
        if (!this.isMenuActive() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const active = document.activeElement;
        const onCard = this.cards.includes(active);
        const idle = !active || active === document.body || active === this.modal;
        const onStage = Boolean(active && this.stage?.contains(active));
        const direction = ARROW_DIRECTIONS[event.key];

        if (direction && !event.shiftKey) {
            const dock = dockButtons(this.root);
            if (dock.includes(active)) {
                const target = dockStep(active, direction, { dock, modeCard: this.cardFor(this.current) });
                // ↓ below the dock keeps its native job (a narrow window's page scrolls).
                if (!target && direction === 'down') return;
                event.preventDefault();
                target?.focus();
                return;
            }
        }

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!onCard && !idle) return;
            event.preventDefault();
            this.step(event.key === 'ArrowDown' ? 1 : -1, onCard ? active : null);
            return;
        }
        if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && idle) {
            // The first press only shows where you are, as ↑ ↓ and the D-pad do.
            event.preventDefault();
            this.step(0, null);
            return;
        }
        if ((event.key === 'Home' || event.key === 'End') && (onCard || idle)) {
            event.preventDefault();
            const list = this.cards.filter((card) => card.offsetParent !== null);
            (event.key === 'Home' ? list[0] : list[list.length - 1])?.focus();
            return;
        }
        if (event.key === 'ArrowRight' && onCard) {
            const play = this.stage?.querySelector('[data-action="play"]');
            if (play && play.offsetParent !== null) {
                event.preventDefault();
                play.focus();
            }
            return;
        }
        if (event.key === 'ArrowLeft' && onStage) {
            event.preventDefault();
            this.cardFor(this.current)?.focus();
            return;
        }
        if ((event.key === 'Enter' || event.key === ' ') && idle) {
            // Without this the global handler would start whichever mode was selected
            // last, not the one the menu is showing.
            event.preventDefault();
            event.stopPropagation();
            this.activate(this.current);
        }
    }

    /**
     * ↑ or ↓ on the list. With nothing focused the first press only focuses the mode the menu
     * shows (it used to step past it). ↓ from the last mode goes on into the dock.
     */
    step(direction, fromCard) {
        const list = this.cards.filter((card) => card.offsetParent !== null);
        if (!list.length) return;
        if (!fromCard || !list.includes(fromCard)) {
            firstFocusCard(list, this.cardFor(this.current), (card) => this.isDisabled(card))?.focus();
            return;
        }
        const start = list.indexOf(fromCard);
        if (direction > 0 && start === list.length - 1) {
            dockButtons(this.root)[0]?.focus();
            return;
        }
        list[Math.max(0, Math.min(list.length - 1, start + direction))]?.focus();
    }

    focusCurrentForKeys() {
        const mode = getInputMode();
        if (mode !== 'keyboard' && mode !== 'gamepad') return;
        // After the gamepad's own first-focus pass, so the remembered mode wins.
        setTimeout(() => {
            if (!this.isMenuActive()) return;
            const active = document.activeElement;
            if (active && active !== document.body && !this.cards.includes(active)) return;
            const card = this.cardFor(this.current);
            if (card && !this.isDisabled(card)) card.focus({ preventScroll: true });
        }, 160);
    }

    activate(mode) {
        if (mode === 'sukha') {
            this.openHaleSessions();
            return;
        }
        const card = this.cardFor(mode);
        if (card && !this.isDisabled(card)) card.click();
    }

    async openHaleSessions() {
        writeStorage(LAST_MODE_KEY, 'sukha');
        const app = typeof window !== 'undefined' ? window.serenityBlocks : null;
        try {
            // The sessions need the breathing guide, which starts with the deferred services.
            await app?.startDeferredDesktopServices?.('menu-sukha');
            const hub = app?.serenityHub || (await app?.initializeGlobalSerenityHub?.());
            if (hub?.openHaleSessions) {
                hub.openHaleSessions();
                return;
            }
        } catch (error) {
            console.warn('[MainMenu] Could not open Sukha sessions directly:', error);
        }
        document.getElementById('sukha-sessions-btn')?.click();
    }

    setCurrent(mode, { immediate = false } = {}) {
        if (!MODES[mode]) return;
        clearTimeout(this.hoverTimer);
        const apply = () => {
            if (mode === this.current) return;
            this.current = mode;
            this.cards.forEach((card) => {
                const current = card.dataset.mode === mode;
                card.classList.toggle('is-current', current);
                if (current) card.setAttribute('aria-current', 'true');
                else card.removeAttribute('aria-current');
            });
            this.root.dataset.current = mode;
            if (this.modal) this.modal.dataset.current = mode;
            this.light?.to(mode);
            this.renderStage();
            // The world behind the menu follows (IntroAnimation.syncMenuLayout).
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('menu:currentChanged', { detail: { mode } }));
            }
        };
        // A pointer sweeping down the list should not flicker the stage.
        if (immediate) apply();
        else this.hoverTimer = setTimeout(apply, HOVER_SETTLE_MS);
    }

    async refreshData() {
        const manager = typeof window !== 'undefined' ? window.serenityBlocks?.highScoreManager : null;
        if (manager?.getStatistics) {
            try {
                this.scoreStats = await manager.getStatistics();
            } catch {
                this.scoreStats = null;
            }
        }
        this.renderStage();
    }

    factsFor(mode) {
        const facts = [];
        let note = '';
        let meter = null;
        let { eyebrow } = MODES[mode];
        let { action } = MODES[mode];

        if (mode === 'single') {
            // Records counts Infinity runs too; this stage is Single Player's own.
            const stats = this.scoreStats ? statisticsForMode(this.scoreStats, 'single') : null;
            if (stats && stats.totalGames > 0) {
                facts.push(['Best score', formatNumber(stats.highestScore || 0)]);
                facts.push(['Highest level', formatNumber(stats.highestLevel || 0)]);
                facts.push(['Games', formatNumber(stats.totalGames)]);
            } else {
                note = 'Your first game sets the score to beat.';
            }
        } else if (mode === 'infinity') {
            facts.push(['Rows', formatNumber(1000)]);
            facts.push(['Goal', 'Biggest cascade']);
        } else if (mode === 'stillfall') {
            const solvedIds = readSolvedStillfall();
            const solved = solvedIds.length;
            const open = openPuzzleIds(solvedIds);
            const tiers = new Set(STILLFALL_PUZZLES.map((puzzle) => puzzle.tier));
            const openTiers = new Set(STILLFALL_PUZZLES.filter((puzzle) => open.has(puzzle.id)).map((p) => p.tier));
            facts.push(['Puzzles solved', `${formatNumber(solved)} / ${formatNumber(STILLFALL_PUZZLES.length)}`]);
            facts.push(['Tiers open', `${openTiers.size} / ${tiers.size}`]);
            if (solved > 0) action = 'Continue';
            else note = 'Solve three in a tier to open the next. Every piece can be taken back.';
        } else if (mode === 'local-multiplayer') {
            facts.push(['Players', '2–4']);
            facts.push(['Bots', 'Any seat']);
            facts.push(['Teams', 'Optional']);
        } else if (mode === 'online-multiplayer') {
            facts.push(['Players', '2–8']);
            facts.push(['Who can join', 'Anyone · Friends · Invite only']);
            // The card's chip already says why; the note says what to do.
            if (this.isDisabled(this.cardFor(mode))) note = MODES[mode].unavailableNote;
        } else if (mode === 'serenity') {
            const serenity = serenityFacts(readSerenityState());
            facts.push(...serenity.facts);
            ({ note } = serenity);
        } else if (mode === 'sukha') {
            const summary = summarizePractice(readPracticeLog());
            const open = readHaleOpenCount();
            facts.push(open === null
                ? ['Sessions', formatNumber(SUKHA_SESSION_ORDER.length)]
                : ['Sessions open', `${formatNumber(open)} / ${formatNumber(SUKHA_SESSION_ORDER.length)}`]);
            if (summary.hasHistory) {
                facts.push(['Streak', `${summary.streak} ${summary.streak === 1 ? 'day' : 'days'}`]);
                facts.push(['Practised', formatPracticeTime(summary.seconds)]);
            } else {
                note = 'Some sessions include long breath holds. Read each session’s notes before you begin.';
            }
        } else if (mode === 'odyssey') {
            const progress = readOdysseyProgress();
            const shape = this.odysseyShape;
            if (shape) eyebrow = `Ascend · ${shape.chapters.length} chapters · ${shape.levelCount} orbs`;
            if (progress?.started) {
                action = 'Continue';
                const total = shape?.levelCount;
                facts.push(['Orbs cleared', total ? `${progress.completedCount} / ${total}` : formatNumber(progress.completedCount)]);
                facts.push(['Stars', total ? `${progress.stars} / ${total * 3}` : formatNumber(progress.stars)]);
                const chapter = this.odysseyChapter(progress);
                if (chapter?.name) facts.push([`Chapter ${chapter.id}`, chapter.name.split(' & ')[0]]);
            }
            if (shape) meter = chapterRoute(shape.chapters, this.odysseyChapter(progress)?.id, progress ?? {});
        }
        return {
            facts, note, meter, eyebrow, action,
        };
    }

    odysseyChapter(progress = readOdysseyProgress()) {
        return chapterForProgress(this.odysseyShape, progress);
    }

    /** The stage picture for a mode: `{ src, focus?, caption? }`, or null. */
    artFor(mode) {
        if (mode === 'odyssey') {
            const chapter = this.odysseyChapter();
            const id = chapter?.id || 1;
            return {
                src: `${MENU_ART_DIR}odyssey-${id}.webp`,
                caption: chapter?.name ? `Chapter ${id} · ${chapter.name.split(' & ')[0]}` : '',
            };
        }
        if (mode === 'sukha') {
            const newest = this.sukhaNewest?.();
            return newest?.world ? { src: breathPosterUrl(newest.world), caption: sukhaSessionName(newest.id) } : null;
        }
        const art = MODES[mode]?.art;
        return art ? { src: `${MENU_ART_DIR}${art.file}.webp`, focus: art.focus } : null;
    }

    // Keep an illustrated position across a stats refresh. Detach it on
    // mode change, so a hidden illustration never keeps animating.
    showLanding(mode, chart) {
        if (this.landingMode === mode && !chart) return;
        this.landingMode = mode;
        this.landing?.remove();
        // The chapter registry arrives asynchronously, and the save can
        // change between visits. Reuse only the static positions.
        if (chart || !this.diagrams.has(mode)) {
            const markup = chart || landingIllustration(mode);
            const layer = markup ? document.createElement('div') : null;
            if (layer) {
                layer.className = chart ? 'sb-landing sb-voyage' : 'sb-landing';
                layer.innerHTML = markup;
            }
            this.diagrams.set(mode, layer);
        }
        this.landing = this.diagrams.get(mode);
        if (this.landing) this.panel.appendChild(this.landing);
    }

    renderStage() {
        if (!this.panel || !this.current) return;
        const mode = this.current;
        const spec = MODES[mode];

        if (mode === 'odyssey' && !this.odysseyShape) this.ensureOdysseyShape();
        if (mode === 'sukha' && !this.sukhaNewest) this.ensureHaleNewest();

        const {
            facts, note, meter, eyebrow, action,
        } = this.factsFor(mode);
        const disabled = mode === 'online-multiplayer' && this.isDisabled(this.cardFor(mode));
        const title = escapeHtml(spec.title);
        const factsHtml = facts.length
            ? `<dl class="sb-stage__facts">${facts.map(([label, value]) => `<div class="sb-stage__fact"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
            : '';

        const content = document.createElement('div');
        content.className = 'sb-stage__content';
        content.innerHTML = `
            <p class="sb-eyebrow">${escapeHtml(eyebrow)}</p>
            <h2 class="sb-stage__title">${title}</h2>
            <p class="sb-stage__lede">${escapeHtml(spec.lede)}</p>
            ${factsHtml}
            ${note ? `<p class="sb-stage__note">${escapeHtml(note)}</p>` : ''}
            <div class="sb-stage__actions">
                <button type="button" class="sb-btn sb-btn--primary" data-action="play"${disabled ? ' aria-disabled="true"' : ''}
                    aria-label="${escapeHtml(`${action} — ${spec.title}`)}">
                    ${disabled ? '' : csIcon('play', 20)}<span>${escapeHtml(disabled ? 'Unavailable' : action)}</span>
                    <kbd class="sb-kbd" data-key aria-hidden="true">Enter</kbd><kbd class="sb-kbd" data-pad aria-hidden="true">A</kbd>
                </button>
            </div>`;

        this.art?.show(this.artFor(mode));
        this.showLanding(mode, meter);

        // Keep focus if it sat on the old stage button.
        const previous = this.panel.querySelector('.sb-stage__content');
        const hadFocus = Boolean(previous?.contains(document.activeElement));
        if (previous) previous.replaceWith(content);
        else this.panel.appendChild(content);
        if (hadFocus) content.querySelector('[data-action="play"]')?.focus({ preventScroll: true });
    }
}

let menu = null;

export function initMainMenu() {
    if (menu || typeof document === 'undefined') return menu;
    const root = document.querySelector('#start-modal .sb-menu');
    if (!root) return null;
    installInputModeTracking();
    installFocusRing();
    installPlayRail();
    installWorldKey();
    menu = new MainMenu(root);
    return menu;
}

export { MODES as MAIN_MENU_MODES, MODE_ORDER as MAIN_MENU_ORDER };

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMainMenu, { once: true });
    } else {
        initMainMenu();
    }
}
