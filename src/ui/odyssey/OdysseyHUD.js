/**
 * @fileoverview Odyssey Mode HUD Component
 * Displays level objectives, progress, stars, and time during gameplay.
 */

import { getLevelById } from '../../core/odyssey/data/levels.js';
import { CHAPTER_CONFIGS } from '../../core/odyssey/data/chapters.js';
import { OdysseyOpponentBoard } from '../../rendering/phaser/odyssey-opponent-board.js';
import { updateNextQueue } from '../next-queue-ui.js';
import {
    formatOdysseyChainGoal, formatOdysseyMapObjective, formatOdysseyStarCondition,
    formatOdysseyClock, getOdysseyLevelGuide,
} from './objective-copy.js';
import { describeOdysseyDeadline, getOdysseyLevelBriefing, hudRuleText } from './odyssey-level-briefing.js';
import { ODYSSEY_DUEL_KNOCKOUTS, formatOdysseyDuelGoal } from '../../core/odyssey/data/duel-rules.js';
import { ODYSSEY_CHARMS, ODYSSEY_STILL_AIR_MS } from '../../core/odyssey/odyssey-charm-bag.js';
import { ODYSSEY_CHARM_REFUSALS } from '../../core/odyssey/odyssey-charm-use.js';
import { OdysseyCharmIconTray } from './odyssey-charm-icon-stage.js';
import { OdysseyHudFit } from './odyssey-hud-fit.js';
import { getInputMode } from '../keystone/input-mode.js';
import { csIcon } from '../components/cosmic-icons.js';
import { ODYSSEY_STAR_SVG } from './odyssey-orb-art.js';
import { odysseyAtlasLandscapeUrl, shortOdysseyChapterName } from './odyssey-chapter-art.js';
import {
    hudBonusAnnouncement, hudBonusHeading, hudBonusStatus, hudBonusText, hudBonusValue, hudStarAnnouncement,
    hudStarGoal, hudStarStatus, hudStarValue, hudTimeWarning,
} from './odyssey-hud-goals.js';

/** How long a refused press shows its reason under the tray, and the clock its bought seconds. */
const CHARM_FLASH_MS = 1400;
const CLOCK_FLASH_MS = 1200;
const OPPONENT_BOOT_TIMEOUT_MS = 10000;
/** The tray's caption when no charm has anything to say (the tiles wear a pad's buttons). */
const CHARM_CAPTION_PAD_HINT = 'Press a charm\'s button to use';
const CHARM_CAPTION_TOUCH_HINT = 'Tap a charm to use it';
const touchFirst = () => globalThis.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches === true;

/** "1", "1 or 4", "1, 2 or 4"; all four keys read "1–4". */
function listCharmKeys(keys) {
    if (keys.length === ODYSSEY_CHARMS.length) return `${keys[0]}–${keys[keys.length - 1]}`;
    return keys.length > 1 ? `${keys.slice(0, -1).join(', ')} or ${keys[keys.length - 1]}` : keys.join('');
}

/** How the charms that can be used right now are used, on the device in hand. */
function charmCaptionHint(usable = ODYSSEY_CHARMS) {
    if (getInputMode() === 'gamepad') return CHARM_CAPTION_PAD_HINT;
    if (touchFirst()) return CHARM_CAPTION_TOUCH_HINT;
    return `Press ${listCharmKeys(usable.map((charm) => charm.key))} to use`;
}

/** Esc on a keyboard, Menu (☰) on a controller: the glyphs follow the input (keystone.css). */
const PAUSE_KEYS = '<kbd class="sb-kbd" data-key>Esc</kbd><kbd class="sb-kbd" data-pad>&#9776;</kbd>';
const PAUSE_HINT = `${PAUSE_KEYS} Pause`;
const RESUME_HINT = `Paused · ${PAUSE_KEYS} Resume`;

const setText = (element, value) => {
    const text = String(value);
    if (element.textContent !== text) element.textContent = text;
};

const setChipPart = (chip, selector, value) => {
    const part = chip.querySelector?.(selector);
    if (part) setText(part, value);
};

const sentence = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');

/** What a chip has to say: its rule while ready, a countdown, armed, used, or why it cannot be used here. */
function charmStateText(entry) {
    switch (entry.state) {
    case 'active':
        return entry.remainingMs > 0 ? `${Math.ceil(entry.remainingMs / 1000)} s left` : '';
    case 'armed':
        return 'Armed for the next top-out';
    case 'used':
        return 'Used this attempt';
    case 'ready':
        return entry.reason ? sentence(ODYSSEY_CHARM_REFUSALS[entry.reason] || '') : entry.short || '';
    default:
        return '';
    }
}

/**
 * What the tray says at rest, from the tiles it shows: the one charm that can be used with what
 * it does, several with how to use them, and when none can, why (the one tile's own reason).
 * @param {readonly object[]} entries the tiles shown (core/odyssey/odyssey-charm-use.js)
 * @returns {{ id?: string, name?: string, text: string, tone?: string }}
 */
export function describeCharmTrayRest(entries = []) {
    const usable = entries.filter((entry) => entry.state === 'ready' && !entry.reason);
    if (usable.length === 1) {
        const [only] = usable;
        return {
            id: only.id, name: only.name, text: only.short || '', tone: 'ready',
        };
    }
    if (usable.length) return { text: charmCaptionHint(usable) };
    if (entries.length === 1) {
        const [only] = entries;
        return {
            id: only.id, name: only.name, text: charmStateText(only), tone: only.state,
        };
    }
    return { text: entries.length ? 'Nothing to use right now' : charmCaptionHint(), tone: 'idle' };
}

/** What the live region says when a chip's state changes. */
function describeCharmChange(entry, was) {
    if (was === 'active') return `${entry.name} has ended`;
    if (was === 'armed' && entry.state === 'used') return `${entry.name} took the top-out`;
    if (entry.state === 'active') return `${entry.name} active`;
    return `${entry.name} ${entry.state}`;
}

/**
 * OdysseyHUD - Displays odyssey-specific statistics and objectives.
 */
export class OdysseyHUD {
    /**
     * Create HUD component.
     * @param {Object} options - Configuration options.
     */
    constructor(options = {}) {
        this.levelId = options.levelId || 1;
        this.levelConfig = null;
        this.chapterConfig = null;

        this.container = null;
        this.levelNameDisplay = null;
        this.chapterDisplay = null;
        this.objectiveDisplay = null;
        this.progressValue = null;
        this.progressBar = null;
        this.tideDisplay = null;
        this.timeDisplay = null;
        this.starsDisplay = null;
        this.bonusesDisplay = null;
        this.finishHint = null;
        this.onFinish = options.onFinish;
        this.onUseCharm = options.onUseCharm;
        this.onFocusChange = options.onFocusChange;
        this.charmsSection = null;
        this.charmsList = null;
        this.charmChips = new Map();
        this.charmsLive = null;
        this.charmStates = new Map();
        this.charmView = null;
        this.charmFlashTimers = new Map();
        this.charmFlash = null;
        this.charmFocus = null;
        this.charmsCaption = null;
        this.clockFlashTimer = null;
        this.charmIconTray = null;
        this.fit = null;
        this.reducedMotion = options.reducedMotion === true
            || Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
        this.duel = null;
        this.duelPanel = null;
        this.opponentBoard = null;
        this.completedBonuses = new Set();

        this.isVisible = false;
        this.startTime = null;
        this.elapsedTime = 0;
        this.timeLimit = null;
        this.isPaused = false;
        this.isVictoryLap = false;
        this.isGoalReached = false;
        this.awardedStars = null;
        this.goalLabel = null;

        this.metrics = {
            lines: 0,
            score: 0,
            cascades: 0,
            maxCascadeDepth: 0,
            quads: 0,
            singles: 0,
            combo: 0,
            bonuses: 0,
            deaths: 0,
            frags: 0,
        };

        this.animationFrame = null;
        this._initialize();
        this.setFocusMode(Boolean(options.focusMode));
    }

    _initialize() {
        this.container = document.createElement('div');
        this.container.id = 'odyssey-hud';
        this.container.className = 'odyssey-hud';
        this.container.role = 'region';
        this.container.ariaLabel = 'Orb goal and progress';
        this.container.dataset.reducedMotion = String(this.reducedMotion);

        this._createHeaderSection();
        this._createObjectiveSection();
        this._createTimeSection();
        this.details = document.createElement('div');
        this.details.className = 'hud-details';
        this._createDockControls();
        this.container.appendChild(this.details);
        this.details.appendChild(this.levelRules);
        this._createGuideSection();
        this._createStarsSection();
        this._createBonusesSection();
        this._createCharmsSection();
        this._createFinishHint();
        this._createPauseHint();
        // What play decides is spoken once: a star or a bonus earned or missed, and the failure
        // clock at three marks. The clock itself is never a live region.
        this.statusLive = document.createElement('p');
        this.statusLive.className = 'hud-live sb-sr-only';
        this.statusLive.role = 'status';
        this.statusLive.ariaLive = 'polite';
        this.container.appendChild(this.statusLive);
        // The column never scrolls: on a short window it is drawn smaller (odyssey-hud-fit.js).
        this.fit = new OdysseyHudFit(this.container);

        console.log('[OdysseyHUD] Initialized');
    }

    /** The chapter and the orb's number share one line over the orb's name. */
    _createHeaderSection() {
        const section = document.createElement('div');
        section.className = 'hud-section header-section';
        this.header = section;

        const row = document.createElement('div');
        row.className = 'header-row';
        this.chapterDisplay = document.createElement('div');
        this.chapterDisplay.className = 'chapter-label';
        this.chapterDisplay.textContent = 'Chapter 1';
        row.appendChild(this.chapterDisplay);

        this.levelBadge = document.createElement('div');
        this.levelBadge.className = 'level-badge';
        this.levelBadge.textContent = 'Orb 1';
        row.appendChild(this.levelBadge);
        section.appendChild(row);

        this.levelNameDisplay = document.createElement('div');
        this.levelNameDisplay.className = 'level-name';
        this.levelNameDisplay.textContent = 'First Light';
        section.appendChild(this.levelNameDisplay);

        this.container.appendChild(section);
    }

    _createObjectiveSection() {
        const section = document.createElement('div');
        section.className = 'hud-section objective-section';

        this.goalLabel = document.createElement('div');
        this.goalLabel.className = 'hud-label';
        this.goalLabel.textContent = 'Goal';
        section.appendChild(this.goalLabel);

        this.objectiveDisplay = document.createElement('div');
        this.objectiveDisplay.className = 'objective-text';
        // Until the orb's own goal is written (_updateObjectiveDisplay): its fallback words, no figure.
        this.objectiveDisplay.textContent = 'Clear the orb';
        section.appendChild(this.objectiveDisplay);

        this.levelRules = document.createElement('ul');
        this.levelRules.className = 'hud-level-rules';
        this.levelRules.ariaLabel = 'Orb rules';
        this.levelRules.hidden = true;
        this.progressValue = document.createElement('div');
        this.progressValue.className = 'progress-value';
        this.progressValue.textContent = '–';
        section.appendChild(this.progressValue);

        // The bar sits under its number, inside the goal.
        const barContainer = document.createElement('div');
        barContainer.className = 'progress-track';
        this.progressBar = document.createElement('div');
        this.progressBar.className = 'progress-fill';
        barContainer.role = 'progressbar';
        barContainer.ariaLabel = 'Orb progress';
        barContainer.ariaValueMin = '0';
        this.progressTrack = barContainer;
        barContainer.appendChild(this.progressBar);
        section.appendChild(barContainer);

        // The rising tide's next row, on orbs that have one.
        this.tideDisplay = document.createElement('div');
        this.tideDisplay.className = 'hud-tide';
        this.tideDisplay.hidden = true;
        section.appendChild(this.tideDisplay);

        this.container.appendChild(section);
    }

    _createTimeSection() {
        const section = document.createElement('div');
        section.className = 'hud-section time-section';

        this.timeLabel = document.createElement('div');
        this.timeLabel.className = 'hud-label';
        this.timeLabel.textContent = 'Elapsed';
        section.appendChild(this.timeLabel);

        this.timeDisplay = document.createElement('div');
        this.timeDisplay.className = 'time-value';
        this.timeDisplay.textContent = '0:00';
        section.appendChild(this.timeDisplay);

        this.container.appendChild(section);
    }

    // Only the phone dock shows these buttons. The desktop rail presents all sections.
    _createDockControls() {
        this.dock = document.createElement('div');
        this.dock.className = 'hud-dock-controls';
        this.dock.role = 'group';
        this.dock.ariaLabel = 'Orb details';
        for (const label of ['Rules', 'Stars', 'Charms']) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.dataset.page = label.toLowerCase();
            button.addEventListener('click', () => this._showDockPage(button.dataset.page));
            this.dock.appendChild(button);
        }
        this.container.appendChild(this.dock);
        this._showDockPage('rules');
    }

    _showDockPage(page) {
        this.container.dataset.page = page;
        for (const button of this.dock.children) {
            button.setAttribute('aria-pressed', String(button.dataset.page === page));
            // A tab marked for something new is marked until it is opened.
            if (button.dataset.page === page) delete button.dataset.fresh;
        }
        this.details.scrollTop = 0;
        this.fit?.schedule();
    }

    _createGuideSection() {
        this.guide = document.createElement('details');
        this.guide.className = 'hud-section level-guide';
        const summary = document.createElement('summary');
        summary.textContent = 'Orb guide';
        this.guide.appendChild(summary);
        this.guideText = document.createElement('p');
        this.guide.appendChild(this.guideText);
        // Unfolding the guide can push the column past the well; the column refits.
        this.guide.addEventListener?.('toggle', () => this.fit?.schedule());
        this.details.appendChild(this.guide);
    }

    _createStarsSection() {
        const section = document.createElement('div');
        section.className = 'hud-section stars-section';

        const label = document.createElement('div');
        label.className = 'hud-label';
        label.textContent = 'Star goals';
        section.appendChild(label);

        this.starsDisplay = document.createElement('div');
        this.starsDisplay.className = 'stars-list';
        this.starViews = [];

        for (let i = 0; i < 3; i++) {
            const starRow = document.createElement('div');
            starRow.className = 'star-row';
            starRow.dataset.star = i + 1;

            // Odyssey's one star (odyssey-orb-art.js), lit in gold as its goal is met.
            const starIcon = document.createElement('div');
            starIcon.className = 'star-icon sb-ody-star';
            starIcon.innerHTML = ODYSSEY_STAR_SVG;

            const reqText = document.createElement('div');
            reqText.className = 'star-requirement';
            reqText.textContent = '...';

            const rank = document.createElement('span');
            rank.className = 'star-rank';
            rank.textContent = String(i + 1);
            rank.ariaHidden = 'true';
            starRow.role = 'group';
            const detail = document.createElement('span');
            detail.className = 'star-detail';
            starRow.appendChild(starIcon);
            starRow.appendChild(rank);
            starRow.appendChild(reqText);
            starRow.appendChild(detail);
            this.starViews.push({
                row: starRow, icon: starIcon, goal: reqText, detail,
            });
            this.starsDisplay.appendChild(starRow);
        }

        section.appendChild(this.starsDisplay);
        this.details.appendChild(section);
    }

    _createBonusesSection() {
        const section = document.createElement('div');
        section.className = 'hud-section bonuses-section';

        const label = document.createElement('div');
        label.className = 'hud-label';
        label.textContent = 'Bonus goals';
        this.bonusLabel = label;
        section.appendChild(label);

        this.bonusesDisplay = document.createElement('div');
        this.bonusesDisplay.className = 'bonuses-list';
        section.appendChild(this.bonusesDisplay);

        this.bonusesSection = section;
        this.details.appendChild(section);
    }

    /**
     * The charm tray: a hotbar of one tile per charm, its icon with the key that uses it, its
     * count and its name, and one caption line under the row that says what the charm that
     * matters right now is doing: a refused press, the tile under the pointer, Still Air's
     * countdown, Hearth armed, or how to use one. Hidden until a charm is held or used this
     * attempt. A click uses the charm; a refused press shows why.
     */
    _createCharmsSection() {
        const section = document.createElement('div');
        section.className = 'hud-section charms-section';
        section.hidden = true;

        const label = document.createElement('div');
        label.className = 'hud-label';
        label.textContent = 'Charms';
        section.appendChild(label);

        this.charmsList = document.createElement('div');
        this.charmsList.className = 'charms-list';
        this.charmsList.role = 'group';
        this.charmsList.ariaLabel = 'Charms held';
        for (const charm of ODYSSEY_CHARMS) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'charm-chip';
            chip.hidden = true;
            if (chip.dataset) chip.dataset.charm = charm.id;
            // The icon slot is drawn into by the icon stage; its glyph shows until then.
            chip.innerHTML = `<span class="charm-chip__icon" data-charm="${charm.id}">`
                + `<span class="charm-chip__glyph" aria-hidden="true">${csIcon('charm', 18, 'cs-icon--solid')}</span>`
                + `<kbd class="charm-chip__key" data-key>${charm.key}</kbd>`
                + '<kbd class="charm-chip__pad" data-pad hidden></kbd>'
                + '<span class="charm-chip__count"></span></span>'
                + `<span class="charm-chip__name">${charm.name}</span>`;
            chip.addEventListener('click', () => {
                const result = this.onUseCharm?.(charm.id);
                if (result && !result.ok && result.reason) this.flashCharmReason(charm.id, result.reason);
                // Space is the hard drop; a tile must not keep the keyboard after a click.
                chip.blur?.();
            });
            chip.addEventListener('pointerenter', () => this._focusCharm(charm.id));
            chip.addEventListener('pointerleave', () => this._focusCharm(null, charm.id));
            chip.addEventListener('focus', () => this._focusCharm(charm.id));
            chip.addEventListener('blur', () => this._focusCharm(null, charm.id));
            this.charmsList.appendChild(chip);
            this.charmChips.set(charm.id, chip);
        }
        section.appendChild(this.charmsList);
        this.charmIconTray = new OdysseyCharmIconTray({ list: this.charmsList, reducedMotion: this.reducedMotion });

        this.charmsCaption = document.createElement('p');
        this.charmsCaption.className = 'charms-caption';
        this.charmsCaption.innerHTML = '<span class="charms-caption__name"></span>'
            + `<span class="charms-caption__text">${charmCaptionHint()}</span>`;
        section.appendChild(this.charmsCaption);
        // A controller picked up (or put down) mid-orb: the how-to line follows it.
        if (!this.onInputMode && typeof window !== 'undefined' && window.addEventListener) {
            this.onInputMode = () => this._renderCharmCaption();
            window.addEventListener('sb:inputmode', this.onInputMode);
        }

        // State changes are spoken once (used, armed, ended); the countdown is not.
        this.charmsLive = document.createElement('p');
        this.charmsLive.className = 'charms-live sb-sr-only';
        this.charmsLive.role = 'status';
        this.charmsLive.ariaLive = 'polite';
        section.appendChild(this.charmsLive);

        this.charmsSection = section;
        this.details.appendChild(section);
    }

    /**
     * The tray as the bag and this attempt stand (core/odyssey/odyssey-charm-use.js
     * describeOdysseyCharmRun). Null or a hidden view hides the tray.
     */
    updateCharms(view) {
        if (!this.charmsSection) return;
        this.charmView = view || null;
        const hidden = !view || view.hidden === true;
        const wasHidden = this.charmsSection.hidden;
        this.charmsSection.hidden = hidden;
        if (hidden && this.container?.dataset?.page === 'charms') this._showDockPage('rules');
        this._toggleStillAir(Boolean(view?.stillAir));
        if (hidden) {
            if (!wasHidden) this.fit?.schedule();
            return;
        }
        const shown = new Map((view.charms || []).map((chip) => [chip.id, chip]));
        // The icons draw once the tray is seen; the chips keep their glyphs until then, or without a GPU.
        if (this.charmIconTray) {
            this.charmIconTray.setStates(Object.fromEntries([...shown.values()].map((chip) => [chip.id, chip.state])));
            this.charmIconTray.init().catch(() => {});
        }
        const spoken = [];
        let rowChanged = wasHidden;
        this.charmChips.forEach((chip, charmId) => {
            const entry = shown.get(charmId);
            if (chip.hidden !== !entry) rowChanged = true;
            chip.hidden = !entry;
            if (!entry) return;
            const was = this.charmStates.get(charmId);
            if (was && was !== entry.state) spoken.push(describeCharmChange(entry, was));
            this.charmStates.set(charmId, entry.state);
            this._renderCharmChip(chip, entry, view.paused);
        });
        this._renderCharmCaption();
        if (spoken.length && this.charmsLive) setText(this.charmsLive, spoken.join('. '));
        if (rowChanged) this.fit?.schedule();
    }

    _renderCharmChip(chip, entry, paused) {
        const stateText = charmStateText(entry);
        if (chip.dataset) {
            chip.dataset.state = entry.state;
            chip.dataset.reason = entry.reason || '';
            if (paused) chip.dataset.paused = 'true';
            else delete chip.dataset.paused;
            // Pointed out until it is used.
            if (entry.state !== 'ready') delete chip.dataset.fresh;
        }
        // Not `disabled`: a tile that cannot act still answers the pointer with its reason.
        const usable = !paused && entry.state === 'ready' && !entry.reason;
        chip.setAttribute?.('aria-disabled', usable ? 'false' : 'true');
        chip.title = entry.title;
        const count = entry.count > 0 ? ` ×${entry.count}` : '';
        chip.ariaLabel = `${entry.title}${count}${stateText ? ` (${stateText})` : ''}`;
        setChipPart(chip, '.charm-chip__count', entry.count > 1 ? `×${entry.count}` : '');
        // Still Air's tile carries its countdown as a bar along its foot.
        const left = entry.state === 'active' && entry.remainingMs > 0
            ? Math.min(1, entry.remainingMs / ODYSSEY_STILL_AIR_MS) : 0;
        chip.style?.setProperty?.('--charm-left', left.toFixed(3));
    }

    /** The tile under the pointer or the keyboard; leaving the tile that had it clears it. */
    _focusCharm(charmId, leaving = null) {
        if (charmId === null && leaving && this.charmFocus !== leaving) return;
        if (this.charmFocus === charmId) return;
        this.charmFocus = charmId;
        this._renderCharmCaption();
    }

    /**
     * The caption: a refused press first, then the tile under the pointer, then Still Air's
     * countdown, then Hearth armed, then the pause, then how to use one.
     */
    _renderCharmCaption() {
        const caption = this.charmsCaption;
        if (!caption) return;
        const entries = this.charmView?.charms || [];
        const entry = (id) => entries.find((candidate) => candidate.id === id);
        const say = (chip) => ({
            id: chip.id, name: chip.name, text: charmStateText(chip), tone: chip.state,
        });
        let said = null;
        if (this.charmFlash) said = { ...this.charmFlash, tone: 'flash' };
        else if (entry(this.charmFocus)) said = say(entry(this.charmFocus));
        else {
            const live = entries.find((candidate) => candidate.state === 'active')
                || entries.find((candidate) => candidate.state === 'armed');
            if (live) said = say(live);
            else if (this.charmView?.paused) said = { text: sentence(ODYSSEY_CHARM_REFUSALS.paused), tone: 'paused' };
        }
        const {
            id = '', name = '', text = '', tone = '',
        } = said || describeCharmTrayRest(entries);
        if (caption.dataset) {
            caption.dataset.charm = id;
            caption.dataset.tone = tone;
        }
        setChipPart(caption, '.charms-caption__name', name);
        setChipPart(caption, '.charms-caption__text', text);
    }

    /** A refused press: the reason under the tray for a moment, the tile lit, then as it was. */
    flashCharmReason(charmId, reason) {
        const chip = this.charmChips?.get(charmId);
        const text = sentence(ODYSSEY_CHARM_REFUSALS[reason]);
        if (!chip || !text) return;
        const timers = this.charmFlashTimers;
        if (timers?.has(charmId)) clearTimeout(timers.get(charmId));
        if (this.charmFlash?.id && this.charmFlash.id !== charmId) {
            const other = this.charmChips?.get(this.charmFlash.id);
            if (other?.dataset) delete other.dataset.flash;
        }
        if (chip.dataset) chip.dataset.flash = 'true';
        const name = ODYSSEY_CHARMS.find((charm) => charm.id === charmId)?.name || charmId;
        this.charmFlash = { id: charmId, name, text };
        this._renderCharmCaption();
        if (this.charmsLive) setText(this.charmsLive, `${name}: ${text}`);
        const timer = setTimeout(() => {
            timers?.delete(charmId);
            if (chip.dataset) delete chip.dataset.flash;
            if (this.charmFlash?.id === charmId) this.charmFlash = null;
            this._renderCharmCaption();
        }, CHARM_FLASH_MS);
        timers?.set(charmId, timer);
    }

    /**
     * Point out charms the journey has just met, or the road has just given: their tiles glow
     * until one is used, the phone dock's Charms tab is marked, and a reader hears what each
     * does. A gift opens the dock on its tile: it was left for this attempt.
     * @param {readonly string[]} ids
     * @param {{ open?: boolean }} [options]
     */
    introduceCharms(ids = [], { open = false } = {}) {
        if (!this.charmsSection || this.charmsSection.hidden) return;
        const shown = ODYSSEY_CHARMS.filter((charm) => ids.includes(charm.id)
            && this.charmChips?.get(charm.id)?.hidden === false);
        if (!shown.length) return;
        shown.forEach((charm) => {
            const chip = this.charmChips.get(charm.id);
            if (chip.dataset) chip.dataset.fresh = 'true';
        });
        const tab = [...(this.dock?.children || [])].find((button) => button.dataset?.page === 'charms');
        if (tab?.dataset) tab.dataset.fresh = 'true';
        if (open) this._showDockPage('charms');
        const said = shown.map((charm) => `${charm.name}: ${charm.short}`).join('. ');
        if (this.charmsLive) setText(this.charmsLive, `New in your bag. ${said}.`);
    }

    /** Controller labels per charm, from the attempt's pad controls; missing labels hide. */
    setCharmPadHints(labels = {}) {
        this.charmChips?.forEach((chip, charmId) => {
            const hint = chip.querySelector?.('[data-pad]');
            if (!hint) return;
            const label = labels?.[charmId] || '';
            hint.textContent = label;
            hint.hidden = !label;
        });
    }

    /** Long Breath: the clock gains the seconds it bought, and flashes once to say so. */
    extendTimeLimit(seconds) {
        if (!this.timeLimit) return;
        this.timeLimit += Math.max(0, Number(seconds) || 0);
        this.updateTime(this.elapsedTime);
        // The rule under the clock names the limit as it stands now.
        if (this.levelRules) this._updateLevelRules();
        this.timeDisplay?.classList?.add('is-extended');
        if (this.clockFlashTimer) clearTimeout(this.clockFlashTimer);
        this.clockFlashTimer = setTimeout(() => {
            this.clockFlashTimer = null;
            this.timeDisplay?.classList?.remove('is-extended');
        }, CLOCK_FLASH_MS);
    }

    /** Still Air: a calm tint on the well's walls while it runs (keystone-solo.css). */
    _toggleStillAir(active) {
        const stage = typeof document !== 'undefined' ? document.querySelector?.('.single-player-stage') : null;
        stage?.toggleAttribute?.('data-still-air', Boolean(active));
    }

    _createFinishHint() {
        this.finishHint = document.createElement('button');
        this.finishHint.type = 'button';
        this.finishHint.className = 'finish-hint sb-btn sb-btn--primary';
        this.finishHint.innerHTML = 'Finish orb <kbd class="sb-kbd" data-key>Enter</kbd>'
            + ' <kbd class="sb-kbd" data-pad>View / Back</kbd>';
        this.finishHint.addEventListener('click', () => {
            if (this.isVictoryLap) this.onFinish?.();
        });
        this.container.appendChild(this.finishHint);
    }

    setFinishGamepadHint(label) {
        const hint = this.finishHint?.querySelector('[data-pad]');
        if (!hint) return;
        hint.textContent = label || '';
        hint.hidden = !label;
    }

    _createPauseHint() {
        this.pauseHint = document.createElement('p');
        this.pauseHint.className = 'odyssey-pause-hint';
        this.pauseHint.innerHTML = PAUSE_HINT;
        this.container.appendChild(this.pauseHint);
    }

    /** Configure a rival duel without owning any gameplay rules or bot simulation. */
    setDuel({ targetFrags = ODYSSEY_DUEL_KNOCKOUTS, botName = 'Rival', difficulty = 1 } = {}) {
        this.duel = { targetFrags: Math.max(1, Number(targetFrags) || ODYSSEY_DUEL_KNOCKOUTS), botName, difficulty };
        this._duelShown = null; // a new duel writes its whole panel on the first update
        this.container.classList.add('is-duel');
        this.objectiveDisplay.textContent = formatOdysseyDuelGoal(botName, this.duel.targetFrags);
        this.guideText.textContent = 'Clear two or more lines with one piece to send attack rows. '
            + `Every time ${botName} tops out, you score a knockout. `
            + 'Duel pieces come in any order, and a landed piece locks on its next step down. '
            + `Both wells reset after every top-out; the first to ${this.duel.targetFrags} knockouts wins.`;
        this.guide.hidden = false;

        if (!this.duelScoreboard) {
            this.duelScoreboard = document.createElement('div');
            this.duelScoreboard.className = 'odyssey-duel-scoreboard';
            this.duelScoreboard.innerHTML = '<div><span>You</span><strong data-player-frags>0</strong></div>'
                + '<span class="odyssey-duel-score-divider" aria-hidden="true">:</span>'
                + '<div><span data-bot-name>Rival</span><strong data-bot-frags>0</strong></div>';
            this.container.querySelector('.objective-section').appendChild(this.duelScoreboard);
            this.playerFragsDisplay = this.duelScoreboard.querySelector('[data-player-frags]');
            this.botFragsDisplay = this.duelScoreboard.querySelector('[data-bot-frags]');
            this.duelRoundDisplay = document.createElement('p');
            this.duelRoundDisplay.className = 'odyssey-duel-round';
            this.duelRoundDisplay.role = 'status';
            this.container.querySelector('.objective-section').appendChild(this.duelRoundDisplay);
            this.playerGarbageDisplay = document.createElement('p');
            this.playerGarbageDisplay.className = 'odyssey-duel-incoming';
            this.container.querySelector('.objective-section').appendChild(this.playerGarbageDisplay);
        }
        this.duelScoreboard.querySelector('[data-bot-name]').textContent = String(botName);
        if (!this.playerGarbageTrack) {
            this.playerGarbageTrack = document.createElement('div');
            this.playerGarbageTrack.id = 'odyssey-player-garbage';
            this.playerGarbageTrack.className = 'odyssey-duel-garbage';
            this.playerGarbageTrack.ariaHidden = 'true';
            this.playerGarbageTrack.hidden = true;
        }
        if (!this.duelPanel) {
            this.duelPanel = document.createElement('aside');
            this.duelPanel.id = 'odyssey-duel-opponent';
            this.duelPanel.className = 'odyssey-duel-opponent';
            this.duelPanel.ariaLabel = 'Rival board';
            this.duelPanel.innerHTML = '<div class="odyssey-duel-opponent__plate">'
                + '<p class="odyssey-duel-opponent__label">Rival</p>'
                + '<h2 class="odyssey-duel-opponent__name"></h2>'
                + '<p class="odyssey-duel-opponent__skill"></p>'
                + '<p class="odyssey-duel-incoming"></p></div>'
                + '<div id="odyssey-duel-next-queue" class="odyssey-duel-opponent__queue" '
                + 'aria-label="Next pieces"></div>'
                + '<div class="odyssey-duel-opponent__well">'
                + '<div class="odyssey-duel-opponent__garbage odyssey-duel-garbage" aria-hidden="true"></div>'
                + '<div class="odyssey-duel-opponent__phaser-host" role="img" '
                + 'aria-label="Live rival board"></div></div>'
                + '<p class="odyssey-duel-opponent__next sb-sr-only"></p>';
            this.botBoardHost = this.duelPanel.querySelector('.odyssey-duel-opponent__phaser-host');
            this.botGarbageTrack = this.duelPanel.querySelector('.odyssey-duel-opponent__garbage');
            this.botNextDisplay = this.duelPanel.querySelector('.odyssey-duel-opponent__next');
            this.botGarbageDisplay = this.duelPanel.querySelector('.odyssey-duel-incoming');
        }
        this.duelPanel.querySelector('.odyssey-duel-opponent__name').textContent = String(botName);
        this.duelPanel.ariaLabel = `${botName}'s board`;
        const skill = this.duelPanel.querySelector('.odyssey-duel-opponent__skill');
        skill.textContent = `Tier ${difficulty}`;
        if (this.chapterConfig) {
            this.duelPanel.dataset.odyChapter = String(this.chapterConfig.id);
            this.duelPanel.style.setProperty('--ody-art', `url("${odysseyAtlasLandscapeUrl(this.chapterConfig)}")`);
        }
        this.updateDuel({ playerFrags: 0, botFrags: 0, round: 1 });
        if (this.isVisible) this.show();
        this.fit?.schedule();
    }

    /** Prepare a canonical Phaser observer before the match becomes playable. */
    async prepareOpponentBoard(gameState, options = {}) {
        const { signal } = options;
        if (signal?.aborted) return null;
        this.opponentBoard?.dispose();
        const observer = new OdysseyOpponentBoard(options);
        this.opponentBoard = observer;
        // Cover both module loading and a renderer that never reaches create.
        // Direct starts have no transition to signal an expired hold.
        let cancel;
        const stopped = new Promise((resolve) => { cancel = () => resolve(false); });
        const timer = setTimeout(cancel, OPPONENT_BOOT_TIMEOUT_MS);
        signal?.addEventListener('abort', cancel, { once: true });
        let published = false;
        try {
            const ready = await Promise.race([observer.prepare(this.botBoardHost, gameState), stopped]);
            if (!ready || signal?.aborted || this.opponentBoard !== observer) return null;
            observer.setPaused(this.isPaused);
            published = true;
            return observer;
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
            if (!published && this.opponentBoard === observer) {
                this.opponentBoard = null;
                observer.dispose();
            }
        }
    }

    getOpponentBoard() {
        return this.opponentBoard;
    }

    /** Publish plain duel numbers and board truth from the mode's runtime. */
    updateDuel({
        playerFrags = 0, botFrags = 0, deaths = botFrags, round = 1,
        playerPendingGarbage = 0, botPendingGarbage = 0,
        paused = this.isPaused, intermission = false, botGrid, botNextPieces,
    } = {}) {
        if (!this.duel) return;
        // Called every frame: only the rival's board redraws each time. The panel's text, aria,
        // queue, danger and the metrics below refresh when a value changes, and the grid-only
        // parts (danger, the bag's order) every eighth frame (audit 2026-10-18).
        const shown = this._duelShown || (this._duelShown = { frame: 0 });
        shown.frame += 1;
        const changed = shown.playerFrags !== playerFrags || shown.botFrags !== botFrags
            || shown.deaths !== deaths || shown.round !== round || shown.paused !== paused
            || shown.intermission !== intermission || shown.playerPendingGarbage !== playerPendingGarbage
            || shown.botPendingGarbage !== botPendingGarbage || shown.nextHead !== botNextPieces?.[0];
        if (!changed && shown.frame % 8 !== 0) {
            this.opponentBoard?.update();
            return;
        }
        Object.assign(shown, {
            playerFrags,
            botFrags,
            deaths,
            round,
            paused,
            intermission,
            playerPendingGarbage,
            botPendingGarbage,
            nextHead: botNextPieces?.[0],
        });
        setText(this.playerFragsDisplay, playerFrags);
        setText(this.botFragsDisplay, botFrags);
        let roundText = `Round ${round}`;
        if (intermission) roundText += ' · Next round starting';
        if (paused) roundText = 'Paused · Both boards are held';
        setText(this.duelRoundDisplay, roundText);
        this.duelScoreboard.ariaLabel = `Knockouts: you ${playerFrags}, ${this.duel.botName} ${botFrags}. `
            + `First to ${this.duel.targetFrags}.`;
        setText(this.playerGarbageDisplay, `Incoming: ${playerPendingGarbage} lines`);
        setText(this.botGarbageDisplay, `Incoming: ${botPendingGarbage} lines`);
        this.playerGarbageDisplay.classList.toggle('has-garbage', playerPendingGarbage > 0);
        this.botGarbageDisplay.classList.toggle('has-garbage', botPendingGarbage > 0);
        if (botNextPieces) {
            setText(this.botNextDisplay, `Next: ${botNextPieces.slice(0, 3).join(' · ')}`);
            updateNextQueue(botNextPieces, 'odyssey-duel-next-queue');
        }
        [[this.playerGarbageTrack, playerPendingGarbage], [this.botGarbageTrack, botPendingGarbage]]
            .forEach(([track, lines]) => {
                if (!track) return;
                const fill = String(Math.min(1, Math.max(0, lines / 20)));
                if (track.style.getPropertyValue('--garbage-fill') !== fill) {
                    track.style.setProperty('--garbage-fill', fill);
                }
                const active = String(lines > 0);
                const heavy = String(lines >= 8);
                if (track.dataset.active !== active) track.dataset.active = active;
                if (track.dataset.heavy !== heavy) track.dataset.heavy = heavy;
            });
        if (Array.isArray(botGrid)) {
            const highestRow = botGrid.findIndex((row) => row.some(Boolean));
            const danger = highestRow >= 0 && (highestRow < 9
                || (this.duelPanel.dataset.danger === 'true' && highestRow < 12));
            if (this.duelPanel.dataset.danger !== String(danger)) this.duelPanel.dataset.danger = String(danger);
        }
        this.opponentBoard?.update();
        this.updateMetrics({ frags: playerFrags, deaths });
        this.setPaused(paused);
    }

    /** Set from the pause plate. Keep the primary goal, hazards, clock, charms and Finish. */
    setFocusMode(active) {
        this.focusMode = Boolean(active);
        this.container.classList.toggle('is-focused', this.focusMode);
        if (active && this.container.dataset.page === 'stars') this._showDockPage('rules');
        if (this.focusMode) this.guide.open = false;
        this.fit?.schedule();
    }

    toggleFocusMode() {
        this.setFocusMode(!this.focusMode);
        this.onFocusChange?.(this.focusMode);
        return this.focusMode;
    }

    /** Snapshot the rail once when the plate opens. No separate clock runs during pause. */
    getPauseSummary() {
        const { type } = this.levelConfig.victory.primary;
        const units = {
            lines: 'lines',
            cascade: 'cascades',
            combo: 'waves',
            quads: 'Quads',
            score: 'points',
            rubble: 'rubble rows',
            time: 'seconds',
            frags: 'knockouts',
            height: 'rows',
        };
        let progress = `${this.progressValue.textContent} ${units[type] || ''}`.trim();
        if (this.duel) {
            progress = `Knockouts · ${this.playerFragsDisplay.textContent} – ${this.botFragsDisplay.textContent}`;
        }
        if (this.isVictoryLap) progress = 'Goal reached';
        return {
            progress,
            clock: `${this.timeLabel.textContent} · ${this.timeDisplay.textContent}`,
            victoryLap: this.isVictoryLap,
            focusMode: this.focusMode,
        };
    }

    setPaused(paused) {
        const isPaused = Boolean(paused);
        if (this.isPaused === isPaused) return;
        this.isPaused = isPaused;
        this.container.classList.toggle('is-paused', this.isPaused);
        this.duelPanel?.classList.toggle('is-paused', this.isPaused);
        this.opponentBoard?.setPaused(this.isPaused);
        this.pauseHint.innerHTML = this.isPaused ? RESUME_HINT : PAUSE_HINT;
    }

    /**
     * Set level and update display.
     * @param {number} levelId - Level ID to display.
     * @param {object} [levelConfig] the orb as it will be played (the held charms applied);
     *   the authored orb when omitted.
     */
    setLevel(levelId, levelConfig = null) {
        this.levelId = levelId;
        this.levelConfig = levelConfig || getLevelById(levelId);

        if (!this.levelConfig) {
            console.error('[OdysseyHUD] Level not found:', levelId);
            return;
        }

        this.chapterConfig = CHAPTER_CONFIGS.find((c) => c.id === this.levelConfig.chapter);

        const { chapter } = this.levelConfig;
        const place = shortOdysseyChapterName(this.chapterConfig?.name);
        this.chapterDisplay.textContent = `Chapter ${chapter}${place ? ` · ${place}` : ''}`;
        if (this.header && this.chapterConfig) {
            this.container.dataset.odyChapter = String(chapter);
            this.container.dataset.goal = this.levelConfig.victory.primary.type;
            this.header.style.setProperty('--ody-art', `url("${odysseyAtlasLandscapeUrl(this.chapterConfig)}")`);
        }
        this.levelNameDisplay.textContent = this.levelConfig.name;
        this.levelBadge.textContent = `Orb ${levelId}`;
        this.guideText.textContent = getOdysseyLevelGuide(this.levelConfig);
        this.guide.hidden = !this.guideText.textContent;

        this._updateObjectiveDisplay();

        const { victory } = this.levelConfig;
        this.timeLimit = victory.failure && victory.failure.type === 'time'
            ? victory.failure.value
            : null;
        this.timeLabel.textContent = this.timeLimit ? 'Time left' : 'Elapsed';

        this._updateBonusesDisplay();
        this._updateStarRequirements();
        this.resetMetrics();
        this._updateLevelRules();
        this.fit?.schedule();

        console.log('[OdysseyHUD] Level set:', levelId, this.levelConfig.name);
    }

    _updateLevelRules() {
        const briefing = getOdysseyLevelBriefing(this.levelConfig);
        // The time limit as it stands: Long Breath lengthens it during an attempt.
        const deadline = (briefing.deadline && this.timeLimit && describeOdysseyDeadline(this.timeLimit))
            || briefing.deadline;
        const rules = briefing.rules.filter((rule) => !this.isVictoryLap || rule !== briefing.deadline)
            .map((rule) => (rule === briefing.deadline ? deadline : rule));
        this.levelRules.replaceChildren();
        rules.forEach((rule) => {
            const item = document.createElement('li');
            item.textContent = hudRuleText(rule);
            this.levelRules.appendChild(item);
        });
        this.levelRules.hidden = rules.length === 0;
    }

    _updateStarRequirements() {
        if (!this.levelConfig?.stars) return;

        this.starConditions = ['one', 'two', 'three'].map((key) => this.levelConfig.stars[key]);
        this.starViews.forEach((view, index) => {
            view.goal.textContent = hudStarGoal(this.levelConfig, index);
            view.row.hidden = !this.starConditions[index];
        });
    }

    _formatStarCondition(condition, starIndex) {
        return formatOdysseyStarCondition(condition, starIndex, this.levelConfig?.victory?.bonuses);
    }

    _updateObjectiveDisplay() {
        if (!this.levelConfig) return;

        const { type, target } = this.levelConfig.victory.primary;
        let objectiveText = '';

        switch (type) {
        case 'lines':
            objectiveText = `Clear ${target} lines`;
            break;
        case 'score':
            objectiveText = `Score ${target.toLocaleString()} points`;
            break;
        case 'cascade':
            objectiveText = `Trigger ${target} cascades`;
            break;
        case 'combo':
            objectiveText = formatOdysseyChainGoal(target);
            break;
        case 'quads':
        case 'rubble':
            objectiveText = formatOdysseyMapObjective({ type, target });
            break;
        case 'time':
            objectiveText = `Survive ${target} seconds`;
            break;
        case 'height':
            objectiveText = `Build to ${target} rows`;
            break;
        case 'frags':
            objectiveText = formatOdysseyDuelGoal(this.duel?.botName || 'the rival', target);
            break;
        default:
            objectiveText = 'Clear the orb';
        }

        this.objectiveDisplay.textContent = objectiveText;
        this.progressValue.textContent = `0 / ${target}`;
        this.progressTrack.ariaValueMax = String(target);
        this.progressTrack.ariaValueNow = '0';
    }

    _updateBonusesDisplay() {
        if (!this.levelConfig) return;

        this.bonusesDisplay.replaceChildren();
        this.bonusViews = [];
        const { bonuses } = this.levelConfig.victory;
        this.bonusesSection.hidden = !bonuses?.length;
        if (!bonuses?.length) return;
        this.bonusLabel.textContent = hudBonusHeading(this.levelConfig);

        bonuses.forEach((bonus, index) => {
            const bonusItem = document.createElement('div');
            bonusItem.className = 'bonus-item';
            bonusItem.dataset.index = index;

            const checkbox = document.createElement('div');
            checkbox.className = 'bonus-checkbox';
            bonusItem.appendChild(checkbox);

            const text = document.createElement('span');
            text.textContent = hudBonusText(bonus);
            bonusItem.appendChild(text);

            const detail = document.createElement('span');
            detail.className = 'bonus-detail';
            bonusItem.appendChild(detail);
            this.bonusesDisplay.appendChild(bonusItem);
            this.bonusViews.push({
                bonus, row: bonusItem, checkbox, detail,
            });
        });
    }

    /**
     * Say a decisive change once, for a screen reader. Changes of one moment share a sentence.
     * Silent once the attempt is over: its outcome sheet tells the whole result.
     */
    _say(words) {
        if (!words || !this.statusLive || this.isGoalReached) return;
        if (this._saying) {
            this._saying.push(words);
            return;
        }
        this._saying = [words];
        queueMicrotask(() => {
            const lines = this._saying || [];
            this._saying = null;
            if (this.statusLive && lines.length) this.statusLive.textContent = lines.join('. ');
        });
    }

    _renderBonus(view, eligible) {
        const {
            bonus, row, checkbox, detail,
        } = view;
        const status = hudBonusStatus(bonus, eligible, this.isGoalReached);
        if (view.status !== status) {
            if (view.status !== undefined) this._say(hudBonusAnnouncement(bonus, status));
            view.status = status;
            row.dataset.state = status;
            row.classList.toggle('is-complete', status === 'earned');
            checkbox.innerHTML = status === 'earned' ? csIcon('check', 12) : '';
            this.fit?.schedule();
        }
        setText(detail, hudBonusValue(bonus, this.metrics, status));
    }

    /**
     * Update metrics from game state.
     * @param {Object} metrics - Current game metrics.
     */
    updateMetrics(metrics) {
        Object.assign(this.metrics, metrics);
        if (Array.isArray(metrics.bonusResults)) {
            this.completedBonuses.clear();
            metrics.bonusResults.forEach((complete, index) => {
                if (complete) this.completedBonuses.add(index);
                const view = this.bonusViews?.[index];
                if (view) this._renderBonus(view, complete);
            });
            this.metrics.bonuses = this.completedBonuses.size;
        }
        this._updateTide();
        this._updateProgress();
        this._checkStars();
    }

    /** The next tide row and the rows risen so far; it keeps counting through a survival lap. */
    _updateTide() {
        if (!this.tideDisplay) return;
        const next = this.metrics.tideNextSeconds;
        const hasTide = Number.isFinite(next);
        this.tideDisplay.hidden = !hasTide;
        if (!hasTide) return;
        setText(this.tideDisplay, `Rubble rises in ${Math.ceil(next)} s · ${this.metrics.tideRows || 0} risen`);
        this.tideDisplay.classList.toggle('is-warning', next <= 1.5);
    }

    _updateProgress() {
        if (!this.levelConfig || this.isVictoryLap) return;

        const { type, target } = this.levelConfig.victory.primary;
        let current = 0;

        switch (type) {
        case 'lines':
            current = this.metrics.lines;
            break;
        case 'score':
            current = this.metrics.score;
            break;
        case 'cascade':
            current = this.metrics.cascades;
            break;
        case 'combo':
            current = this.metrics.combo || 0;
            break;
        case 'quads':
            current = this.metrics.quads || 0;
            break;
        case 'rubble':
            current = this.metrics.rubbleCleared || 0;
            break;
        case 'time':
            current = Math.floor(this.elapsedTime / 1000);
            break;
        case 'height':
            current = this.metrics.height || 0;
            break;
        case 'frags':
            current = this.metrics.frags || 0;
            break;
        default:
            break;
        }
        // Once the rules have called the goal, the counter never reads short of it.
        if (this.isGoalReached) current = Math.max(Number(current) || 0, target);

        setText(this.progressValue, type === 'score'
            ? `${current.toLocaleString()} / ${target.toLocaleString()}`
            : `${current} / ${target}`);

        const percentage = Math.min(100, (current / target) * 100);
        const width = `${percentage}%`;
        if (this.progressBar.style.width !== width) this.progressBar.style.width = width;
        this.progressBar.classList.toggle('is-complete', percentage >= 100);
        this.progressTrack.ariaValueNow = String(Math.min(target, current));
    }

    _checkStars() {
        if (!this.levelConfig) return;
        // The attempt is over: the stars are the ones the rules awarded.
        if (this.awardedStars !== null && this.awardedStars !== undefined) {
            this._updateStars(this.awardedStars);
            return;
        }

        const { stars } = this.levelConfig;
        let earnedStars = 0;

        if (this._meetsCondition(stars.one)) earnedStars = 1;
        if (this._meetsCondition(stars.two)) earnedStars = 2;
        if (this._meetsCondition(stars.three)) earnedStars = 3;

        this._updateStars(earnedStars);
    }

    _meetsCondition(condition) {
        if (!condition) return false;
        for (const [key, value] of Object.entries(condition)) {
            switch (key) {
            case 'lines':
                if (this.metrics.lines < value) return false;
                break;
            case 'score':
                if (this.metrics.score < value) return false;
                break;
            case 'cascades':
                if (this.metrics.cascades < value) return false;
                break;
            case 'maxCascadeDepth':
                if (this.metrics.maxCascadeDepth < value) return false;
                break;
            case 'quads':
                if (this.metrics.quads < value) return false;
                break;
            case 'combo':
                if (this.metrics.combo < value) return false;
                break;
            case 'time':
                if (this.elapsedTime / 1000 > value) return false;
                break;
            case 'survived':
                if (this.elapsedTime / 1000 < value) return false;
                break;
            case 'rubbleCleared':
                if ((this.metrics.rubbleCleared || 0) < value) return false;
                break;
            case 'bonuses':
                if (this.metrics.bonuses < value) return false;
                break;
            case 'frags':
                if (this.metrics.frags < value) return false;
                break;
            case 'maxDeaths':
                if (this.metrics.deaths > value) return false;
                break;
            default:
                return false;
            }
        }
        return true;
    }

    _updateStars(earnedStars) {
        const rows = this.starViews || this.starsDisplay.querySelectorAll('.star-row');
        const available = this.bonusViews?.reduce((sum, view) => sum + Number(view.status !== 'missed'), 0);
        rows.forEach((view, index) => {
            const row = view.row || view;
            const earned = index + 1 <= earnedStars;
            const goal = this.starConditions?.[index];
            let status = earned ? 'earned' : 'pending';
            if (goal) {
                status = hudStarStatus(goal, this, available, earned);
            }
            if (view.status !== status) {
                if (view.status !== undefined) this._say(hudStarAnnouncement(index, status, view.goal?.textContent));
                view.status = status;
                if (row.dataset) row.dataset.state = status;
                row.ariaLabel = `${index + 1} ${index ? 'stars' : 'star'}, ${status}`;
                row.classList.toggle('earned', earned);
                const icon = view.icon || row.querySelector?.('.sb-ody-star');
                icon?.classList.toggle('is-earned', earned);
                this.fit?.schedule();
            }
            if (goal && view.detail) {
                setText(view.detail, hudStarValue(goal, this.starConditions[index - 1], this, status));
            }
        });
    }

    /**
     * Update time display.
     * @param {number} elapsed - Elapsed time in milliseconds.
     */
    updateTime(elapsed) {
        this.elapsedTime = Math.max(0, Number(elapsed) || 0);
        // Clock labels change once a second. At an exact cutoff, a finish still
        // qualifies, so also refresh on the first frame just beyond that instant.
        const tick = Math.floor(this.elapsedTime / 1000) * 2 + Number(this.elapsedTime % 1000 > 0);
        const limit = this.isVictoryLap ? null : this.timeLimit;
        if (tick === this.clockTick && limit === this.clockLimit) return;
        this.clockTick = tick;
        this.clockLimit = limit;

        if (this.timeLimit && !this.isVictoryLap) {
            const remaining = Math.max(0, this.timeLimit * 1000 - this.elapsedTime);
            this._say(hudTimeWarning(this.remainingMs, remaining));
            this.remainingMs = remaining;
            setText(this.timeDisplay, formatOdysseyClock(Math.ceil(remaining / 1000)));
            this.timeDisplay.classList.toggle('is-danger', remaining < 30000);
            this.timeDisplay.classList.toggle('is-warning', remaining >= 30000 && remaining < 60000);
        } else {
            setText(this.timeDisplay, formatOdysseyClock(this.elapsedTime / 1000));
            this.timeDisplay.classList.remove('is-danger', 'is-warning');
        }
        this._updateProgress();
        this._checkStars();
    }

    /**
     * Mark a bonus as complete.
     * @param {number} index - Bonus index.
     */
    completeBons(index) {
        this.completeBonus(index);
    }

    /**
     * Mark a bonus as complete.
     * @param {number} index - Bonus index.
     */
    completeBonus(index) {
        const view = this.bonusViews?.[index];
        if (!view) return;
        this._renderBonus(view, true);
        this.completedBonuses.add(index);
        this.metrics.bonuses = this.completedBonuses.size;
        this._checkStars();
    }

    /**
     * The goal is met and the attempt is over: the counter stands at its goal with a full bar,
     * the label says so, and the stars are the ones the rules awarded. The mode writes the last
     * metrics first (odyssey-goal-flourish.js, showOdysseyGoalReached): the loop that fed this
     * HUD stops with the attempt, and without that last reading the counter stayed short of its
     * goal under the whole celebration.
     * @param {{stars?: number}} [reached] the stars the rules awarded
     */
    markGoalReached({ stars } = {}) {
        this.isGoalReached = true;
        this.bonusViews?.forEach((view, i) => this._renderBonus(view, this.completedBonuses.has(i)));
        this.container?.classList.add('is-goal-reached');
        if (this.goalLabel) setText(this.goalLabel, 'Goal reached');
        if (Number.isFinite(stars)) this.awardedStars = Math.max(0, Math.min(3, Math.floor(stars)));
        this._updateProgress();
        this._checkStars();
        this.fit?.schedule();
    }

    /**
     * Enter victory lap mode.
     */
    enterVictoryLap() {
        this.isVictoryLap = true;
        this.container.classList.add('is-victory-lap');
        this.timeLabel.textContent = 'Elapsed';
        this._updateLevelRules();
        this.updateTime(this.elapsedTime);

        if (this.objectiveDisplay) {
            this.objectiveDisplay.textContent = 'Goal complete · Keep playing for more stars';
        }
        if (this.progressBar) {
            this.progressBar.style.width = '100%';
            this.progressBar.classList.add('is-complete');
        }
        if (this.progressValue) {
            this.progressValue.textContent = 'Complete';
        }

        this._showFinishHint();
        console.log('[OdysseyHUD] Victory lap mode activated');
    }

    /**
     * Exit victory lap mode.
     */
    exitVictoryLap() {
        this.isVictoryLap = false;
        this.container.classList.remove('is-victory-lap');
        this._hideFinishHint();
        this._updateObjectiveDisplay();
        this.timeLabel.textContent = this.timeLimit ? 'Time left' : 'Elapsed';
        this._updateLevelRules();
        this.updateTime(this.elapsedTime);

        console.log('[OdysseyHUD] Victory lap mode deactivated');
    }

    _showFinishHint() {
        this.finishHint?.classList.add('is-visible');
        this.fit?.schedule();
    }

    _hideFinishHint() {
        this.finishHint?.classList.remove('is-visible');
        this.fit?.schedule();
    }

    /**
     * Reset all metrics.
     */
    resetMetrics() {
        this.metrics = {
            lines: 0,
            score: 0,
            cascades: 0,
            maxCascadeDepth: 0,
            quads: 0,
            singles: 0,
            combo: 0,
            bonuses: 0,
            deaths: 0,
            frags: 0,
        };
        this.completedBonuses.clear();
        this.elapsedTime = 0;
        this.clockTick = null;
        // A new attempt has nothing said yet, and its clock has passed no mark.
        this.remainingMs = null;
        this._saying = null;
        if (this.statusLive) this.statusLive.textContent = '';
        this.isVictoryLap = false;
        this.isGoalReached = false;
        this.awardedStars = null;
        if (this.goalLabel) setText(this.goalLabel, 'Goal');
        this.timeLabel.textContent = this.timeLimit ? 'Time left' : 'Elapsed';
        this.container.classList.remove('is-victory-lap', 'is-goal-reached');
        this.progressBar.classList.remove('is-complete');
        this.progressBar.style.width = '0%';
        this.bonusViews?.forEach((view) => this._renderBonus(view));
        this._updateProgress();
        this._updateStars(0);
        this.updateTime(0);
        this._hideFinishHint();
    }

    /**
     * Show HUD.
     */
    show() {
        const stage = document.querySelector('.single-player-stage');

        if (stage && this.container.parentElement !== stage) {
            stage.appendChild(this.container);
        }
        if (stage && this.duelPanel && this.duelPanel.parentElement !== stage) {
            stage.appendChild(this.duelPanel);
        }
        if (this.playerGarbageTrack) {
            const well = stage?.querySelector('#single-player-container .player-board-section');
            if (well && this.playerGarbageTrack.parentElement !== well) well.appendChild(this.playerGarbageTrack);
            this.playerGarbageTrack.hidden = false;
        }

        this.container.classList.add('is-visible');
        this.duelPanel?.classList.add('is-visible');
        this.opponentBoard?.setPaused(this.isPaused);
        this.isVisible = true;
        this.fit?.schedule();
        console.log('[OdysseyHUD] Shown');
    }

    /**
     * Hide HUD.
     */
    hide() {
        this.container.classList.remove('is-visible');
        this.duelPanel?.classList.remove('is-visible');
        if (this.playerGarbageTrack) this.playerGarbageTrack.hidden = true;
        this.opponentBoard?.setPaused(true);
        this.isVisible = false;
        console.log('[OdysseyHUD] Hidden');
    }

    /**
     * Get current level configuration.
     * @returns {Object|null}
     */
    getLevelConfig() {
        return this.levelConfig;
    }

    /**
     * Get current metrics.
     * @returns {Object}
     */
    getMetrics() {
        return { ...this.metrics, elapsedTime: this.elapsedTime };
    }

    /**
     * Destroy HUD and clean up.
     */
    destroy() {
        if (this.onInputMode) window.removeEventListener?.('sb:inputmode', this.onInputMode);
        this.onInputMode = null;
        this.charmFlashTimers?.forEach((timer) => clearTimeout(timer));
        this.charmFlashTimers?.clear();
        if (this.clockFlashTimer) clearTimeout(this.clockFlashTimer);
        this.clockFlashTimer = null;
        this.charmIconTray?.dispose();
        this.charmIconTray = null;
        this.charmFlash = null;
        this.fit?.dispose();
        this.fit = null;
        this._toggleStillAir(false);
        this.opponentBoard?.dispose();
        this.opponentBoard = null;
        if (this.animationFrame) {
            cancelAnimationFrame(this.animationFrame);
        }

        if (this.container && this.container.parentElement) {
            this.container.parentElement.removeChild(this.container);
        }
        this.duelPanel?.remove();
        this.duelPanel = null;
        this.playerGarbageTrack?.remove();
        this.playerGarbageTrack = null;

        console.log('[OdysseyHUD] Destroyed');
    }
}
