/**
 * Everything Serenity Mode puts on screen and keeps running beside the theme, in one place:
 * the world bar and its arrows, Drift, the rest timer and its veil, touching the world, the
 * effects tray, short notices, input prompts, the screen wake lock and the media
 * keys.
 *
 * SerenityMode (src/core/game-modes/SerenityMode.js) owns the lifecycle and the key map and
 * calls in here; this module owns the DOM, so the mode stays free of it. Record:
 * docs/SERENITY_MODE_DRIFT_2026-10.md.
 */
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { THEME_MUSIC_CATALOG, resolveMusicTrackKey } from '../../core/progression/theme-music-catalog.js';
import { serenityPrompts } from './serenity-controls.js';
import { getInputMode } from '../keystone/input-mode.js';
import { resolveHubThemeThumbnailUrl } from '../serenity-hub/theme-thumbnail-manifest.js';
import { getThemeMeta } from '../../themes/theme-registry.js';
import { CATEGORY_LABELS } from '../serenity-hub/ThemesTab.js';
import { SerenityWorldBar } from './serenity-world-bar.js';
import { knownAccent, themeAccent } from './serenity-theme-accent.js';
import { SerenityWorldStepper, saveThemeChoice, themeName } from './serenity-world-stepper.js';
import { SerenityDrift } from './serenity-drift.js';
import {
    DEFAULT_DRIFT_PACE, driftOption, nextDriftOption, nextRestOption, normalizeDrift, normalizeDriftPace,
    restChipLabel,
} from './serenity-options.js';
import { REST_FADE_MS, SerenityRestTimer } from './serenity-rest.js';
import { SerenityRestVeil } from './serenity-rest-veil.js';
import { SerenityTouch } from './serenity-touch.js';
import { SerenityEffects } from './serenity-effects.js';
import { SerenityEffectsTray } from './serenity-effects-tray.js';
import {
    hideSerenityNotice, showSerenityNotice, showSongNotice, takeHintVisit, HINT_MS,
} from './serenity-notice.js';
import { ScreenWakeLock } from './serenity-wake-lock.js';
import { SerenityMediaSession } from './serenity-media-session.js';

const HINT_DELAY_MS = 1600;
/** The mode's loading veil can stay a while (a theme seen for the first time): wait for it. */
const LOADING_WAIT_MS = 500;
const LOADING_WAIT_TRIES = 60;
const SONG_TITLES = new Map(THEME_MUSIC_CATALOG.map((song) => [song.trackKey, song]));

/** @param {string|null|undefined} trackKey @returns {{title: string, themeId: string}|null} */
export function songOf(trackKey) {
    const song = trackKey ? SONG_TITLES.get(resolveMusicTrackKey(trackKey)) : null;
    return song ? { title: song.name, themeId: song.themeId } : null;
}

export class SerenityModeUi {
    /** @param {any} mode the SerenityMode instance (its deps, hub and key bindings) */
    constructor(mode) {
        this.mode = mode;
        this.deps = mode.deps || {};
        this.bar = null;
        this.touch = null;
        this.effects = null;
        this.effectsTray = null;
        /**
         * Where Play all has got to, while it runs, and whether it goes round again.
         * @type {{index: number, total: number, repeat: boolean}|null}
         */
        this.effectsTour = null;
        this.resting = false;
        this.resumeMusicAfterRest = false;
        this.restTimer = null;
        this.listeners = [];
        this.hintTimer = null;
        this.restCoveredTheme = false;
        this.lastDriftPace = DEFAULT_DRIFT_PACE;
    }

    get settings() {
        return this.deps.settingsManager?.get?.() || {};
    }

    get guide() {
        return typeof window !== 'undefined' ? window.breathingIndicator || null : null;
    }

    get hubOpen() {
        return this.mode.serenityHub?.isOpen === true;
    }

    /** A Sukha session, or its full-screen preparation, countdown or result, has the screen. */
    get sessionHolds() {
        return this.mode.serenityHub?.sessionsTab?.holdsScreen === true;
    }

    /** Whether the theme is what is on screen (nothing covers it and the mode is running). */
    get worldVisible() {
        const { guide } = this;
        const guideCovers = Boolean(guide?.isActive) && !guide?.isOverTheme;
        return Boolean(this.mode.isRunning) && !this.hubOpen && !guideCovers && !this.resting && !this.sessionHolds;
    }

    start() {
        const { themeManager, settingsManager } = this.deps;
        this.stepper = new SerenityWorldStepper({
            themeManager,
            settingsManager,
            onPreview: () => this.refresh({ announce: true }),
            onSettled: (_theme, ok, { superseded = false } = {}) => {
                if (!ok && !superseded) showSerenityNotice('That theme could not open');
                // A theme seen for the first time can take a few seconds to build: say it arrived.
                this.refresh({ announce: true });
            },
            onAlone: () => this.sayAlone(),
        });
        this.bar = new SerenityWorldBar({
            onStep: (direction) => this.stepWorld(direction),
            onDrift: () => this.setDrift(nextDriftOption(this.drift.pace)),
            onRest: () => this.setRest(nextRestOption(this.restTimer.minutes)),
            onBreathe: () => this.mode._toggleBreathingIndicator(),
            onControls: () => this.mode.serenityHub?.toggleButtonHints(),
            onEffects: () => this.toggleEffects(),
            onStopEffects: () => this.stopEffects(),
            onSkipEffects: (direction) => this.effects?.skip(direction),
        });
        this.drift = new SerenityDrift({
            activeTheme: () => themeManager?.activeThemeName || null,
            pickNextTheme: () => themeManager?.getRandomTheme?.() || null,
            themeForTrack: (trackKey) => songOf(trackKey)?.themeId || null,
            canUse: (id) => themeManager?.canSelectTheme?.(id) !== false
                && themeManager?.isThemeUnlocked?.(id) !== false,
            applyTheme: (id) => {
                // A Sukha session's screens do not change world under it; drift tries again later.
                if (this.sessionHolds) return;
                Promise.resolve(themeManager?.switchTheme?.(id)).catch((error) => {
                    console.warn('[Serenity] Drift could not open a theme:', error);
                });
            },
        });
        this.restTimer = new SerenityRestTimer({ onEnd: () => this.beginRest() });
        this.restVeil = new SerenityRestVeil();
        this.touch = new SerenityTouch({
            isLive: () => this.worldVisible,
            onSwipe: (direction) => this.stepWorld(direction),
            onTouch: () => this.bar?.wake(),
        });
        this.effects = new SerenityEffects({
            colorFor: (shapeKey) => this.pieceColor(shapeKey),
            repeat: this.settings.serenityEffectsRepeat === true,
            onChange: (state) => {
                if (!state.touring) this.effectsTour = null;
                this.effectsTray?.setState(state);
                this._holdForEffects();
                this.refresh();
            },
            onTourStep: (effect, index, total) => {
                // The dock counts ("Effects · 6 of 16"); the notice names the effect.
                this.effectsTour = { index, total, repeat: this.effects.repeat };
                showSerenityNotice(effect.name, 3200);
            },
            onTourDone: () => showSerenityNotice('Every effect played'),
        });
        this.effectsTray = new SerenityEffectsTray({
            onPlay: (id) => this.playEffect(id),
            onPlayAll: () => this.playAllEffects(),
            onRepeat: () => this.toggleEffectsRepeat(),
            onClose: () => this.closeEffects(),
            onStop: () => this.stopEffects(),
        });
        this.effectsTray.setRepeat(this.effects.repeat);
        this.wakeLock = new ScreenWakeLock();
        this.wakeLock.acquire();
        this.media = new SerenityMediaSession({
            play: () => this.setPlayback(true),
            pause: () => this.setPlayback(false),
            next: () => this.stepSong(1),
            previous: () => this.stepSong(-1),
        });
        this.media.start();

        const saved = normalizeDrift(this.settings.serenityDrift);
        this.lastDriftPace = normalizeDriftPace(this.settings.serenityDriftPace || saved);
        this.drift.setPace(saved);
        // Known after the pace: entering the mode does not move away from the theme it opened on.
        this.drift.lastTrack = this.deps.soundManager?.musicTrack || null;
        this._listen();
        this.syncCover();
        this.refresh();
        this.describeSong();
        this._whenWorldShows(0);
    }

    /**
     * Name the world and show its controls once the loading veil is gone.
     * Allow more reading time on the first three visits.
     */
    _whenWorldShows(tries) {
        this.hintTimer = setTimeout(() => {
            this.hintTimer = null;
            if (document.getElementById('cinematic-loading-overlay') && tries < LOADING_WAIT_TRIES) {
                this._whenWorldShows(tries + 1);
                return;
            }
            if (!this.worldVisible) return;
            if (this.effectsOpen || this.effects?.touring || this.guide?.isActive) return;
            if (takeHintVisit()) this.bar.wake(HINT_MS);
            else this.bar.announce();
        }, tries === 0 ? HINT_DELAY_MS : LOADING_WAIT_MS);
    }

    stop() {
        if (this.hintTimer !== null) clearTimeout(this.hintTimer);
        this.hintTimer = null;
        this.mode.serenityHub?.controlsCard?.close();
        if (this.resting) this.wakeFromRest({ quiet: true });
        this.listeners.forEach((off) => off());
        this.listeners = [];
        this.stepper?.cancel();
        this.drift?.destroy();
        this.restTimer?.cancel();
        this.restVeil?.destroy();
        this.touch?.destroy();
        this.touch = null;
        this.effects?.destroy();
        this.effects = null;
        this.effectsTray?.destroy();
        this.effectsTray = null;
        this.bar?.destroy();
        this.bar = null;
        this.wakeLock?.release();
        this.media?.stop();
        hideSerenityNotice();
        document.documentElement.style.removeProperty('--serenity-accent');
    }

    _listen() {
        const on = (target, type, handler) => {
            target.addEventListener(type, handler);
            this.listeners.push(() => target.removeEventListener(type, handler));
        };
        this.listeners.push(eventBus.on(EVENTS.THEME_CHANGED, () => {
            this.drift.noteThemeChanged();
            this.refresh({ announce: !this.stepper.target });
            this.describeSong();
        }));
        on(window, 'musicTrackChanged', (event) => {
            const trackKey = event.detail?.trackName || this.deps.soundManager?.musicTrack;
            this.drift.noteTrackChanged(trackKey);
            this.refresh({ announce: true });
            this.describeSong();
            const song = songOf(trackKey);
            if (song && !this.worldVisible && !this.hubOpen && !this.resting) showSongNotice(song.title);
        });
        // A wake consumes the whole gesture before a press can reach a tile or the world.
        const wake = (event) => {
            if (!this.resting || event.repeat) return;
            if (event.type === 'pointermove' && event.pointerType !== 'mouse') return;
            event.preventDefault();
            event.stopImmediatePropagation();
            this.wakeFromRest();
        };
        for (const type of ['pointerdown', 'pointermove', 'keydown']) {
            window.addEventListener(type, wake, true);
            this.listeners.push(() => window.removeEventListener(type, wake, true));
        }
        on(window, 'sb:inputmode', () => this.updatePrompts());
        on(window, 'keydown', (event) => this.navigateKeyboard(event));
        on(window, 'serenityHubVisibilityChange', () => this.syncCover());
        on(window, 'serenityControlsRequested', () => this.mode.serenityHub?.toggleButtonHints());
        on(window, 'breathingGuideChange', ({ detail }) => {
            this.syncCover();
            if (detail?.active === false && !detail.session && this.worldVisible
                && !document.querySelector('#settings-modal.visible')) showSerenityNotice('Guide off');
        });
        on(window, 'breathingPresentationChange', () => this.syncCover());
    }

    /** Tab enters the surface in front of you, never hidden menu buttons or the page behind it. */
    navigateKeyboard(event) {
        if (!this.mode.isRunning || this.resting || this.hubOpen || this.sessionHolds
            || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey
            || document.querySelector('#settings-modal.visible, #gamepad-hints-overlay[open]')) return;
        const { bar, guide } = this;
        if (guide?.isExternallyControlled) return;
        if (!guide?.isActive) this.activity();
        if (event.key !== 'Tab') return;
        let targets;
        if (guide?.isActive) {
            targets = [guide.placeButton, guide.previousButton, guide.nextButton, guide.endButton, guide.helpButton];
        } else if (this.effectsOpen) {
            targets = [...this.effectsTray.root.querySelectorAll('button'), bar.controlsChip];
        } else {
            targets = [...bar.dock.querySelectorAll('button'), bar.prev, bar.next, bar.controlsChip,
                document.getElementById('serenity-hub-icon'), document.getElementById('settings-btn-global')];
        }
        const buttons = targets.filter((el) => el && !el.disabled && !el.hidden && el.getClientRects().length);
        if (!buttons.length) return;
        event.preventDefault();
        const index = buttons.indexOf(document.activeElement);
        const next = index < 0 && event.shiftKey ? -1 : index + (event.shiftKey ? -1 : 1);
        buttons[(next + buttons.length) % buttons.length].focus();
        if (!guide?.isActive) bar.announce();
    }

    /** The bar steps aside, and drift waits, whenever something else has the screen. */
    syncCover() {
        if (!this.bar) return;
        const { guide } = this;
        const guideActive = Boolean(guide?.isActive);
        const wasCovered = this.bar.covered;
        this.bar.setCovered(this.hubOpen || guideActive || this.resting || this.sessionHolds);
        if (guideActive) this.updatePrompts();
        if (guideActive && this.effectsOpen) this.closeEffects();
        if (wasCovered && !this.bar.covered) {
            this.bar.announce();
            if (this.effectsOpen && getInputMode() !== 'pointer') this.effectsTray.focusFirst();
        }
        // The tray steps aside with the bar, and what it was playing ends.
        const effectsCovered = this.hubOpen || guideActive || this.resting || this.sessionHolds;
        this.effectsTray?.setCovered(effectsCovered);
        if (effectsCovered) this.effects?.stop();
        if (this.hubOpen) this.drift.hold('hub');
        else this.drift.release('hub');
        // Breathing over the theme leaves the world to drift; its own world or a session covers it.
        if (guideActive && (!guide.isOverTheme || guide.isExternallyControlled)) this.drift.hold('breathing');
        else this.drift.release('breathing');
    }

    /** @param {{announce?: boolean}} [options] */
    refresh({ announce = false } = {}) {
        if (!this.bar) return;
        const { themeManager, soundManager } = this.deps;
        const shown = this.stepper.target || themeManager?.activeThemeName || null;
        const { index, total } = this.stepper.position(shown);
        const drift = driftOption(this.drift.pace);
        const restLeft = this.restTimer.msLeft;
        const accent = this.accentFor(shown);
        this.lastRefreshAt = Date.now();
        this.bar.update({
            name: themeName(shown),
            group: CATEGORY_LABELS[getThemeMeta(shown)?.group] || '',
            index,
            total,
            accent,
            driftFill: this.driftFill(),
            song: songOf(soundManager?.musicTrack)?.title || '',
            driftChip: drift.chip,
            driftLabel: `Drift between themes: ${drift.label.toLowerCase()}`,
            restChip: restChipLabel(restLeft),
            restLabel: restLeft > 0
                ? `Rest timer: ${restChipLabel(restLeft).replace('Rest · ', '')}` : 'Rest timer: off',
            arriving: Boolean(this.stepper.target) || Boolean(themeManager?.isTransitioning),
            effectsOpen: this.effectsOpen,
            effectsTour: this.effectsTour,
        });
        this.updatePrompts();
        this.effectsTray?.setTheme(themeName(shown));
        this.effectsTray?.setNote(this.effectsNote());
        if (announce) this.bar.announce();
    }

    /**
     * The theme's own light (from its artwork, worked out once): known at once when it has been
     * seen, its category's hue until then. Also lent to the notices, the tray and the overlays.
     */
    accentFor(themeId) {
        const accent = knownAccent(themeId);
        document.documentElement.style.setProperty('--serenity-accent', accent.join(', '));
        if (themeId && themeId !== this.accentPending) {
            this.accentPending = themeId;
            themeAccent(themeId).then((rgb) => {
                const shown = this.stepper?.target || this.deps.themeManager?.activeThemeName;
                if (this.bar && shown === themeId && rgb.join() !== accent.join()) this.refresh();
            });
        }
        return accent;
    }

    /**
     * How far the world has come toward its next drift: with the music, the song's own progress
     * while it plays; otherwise drift's clock. Null when it does not drift (or waits).
     */
    driftFill() {
        if (this.drift.pace === 'music') {
            const audio = this.deps.soundManager?.audioElement;
            const { duration, currentTime } = audio || {};
            if (audio && !audio.paused && !this.deps.soundManager?.isMuted && Number.isFinite(duration) && duration > 0
                && !this.drift.isHeld) {
                return { from: currentTime / duration, ms: (duration - currentTime) * 1000 };
            }
        }
        return this.drift.progress();
    }

    describeSong() {
        const song = songOf(this.deps.soundManager?.musicTrack);
        if (song) this.media?.describe({ title: song.title, artwork: resolveHubThemeThumbnailUrl(song.themeId) || '' });
    }

    /** The pointer moved: the caption is there for a while (and says where drift has got to). */
    activity() {
        if (!this.worldVisible) return;
        if (Date.now() - (this.lastRefreshAt || 0) > 2000) this.refresh();
        this.bar?.wake();
    }

    sayAlone() {
        showSerenityNotice('Your only theme so far · the Odyssey brings more home');
        this.bar?.announce();
    }

    // ── The world ───────────────────────────────────────────────────────────────────────

    /** Previous (-1) or next (1) theme: the arrows, ← →, a swipe, the D-pad. */
    stepWorld(direction) {
        if (this.wakeFromRest()) return;
        this.stepper.step(direction < 0 ? -1 : 1);
    }

    /** B: a theme from the shuffle deck, kept as your choice like a pick in the Hub. */
    async randomWorld() {
        if (this.wakeFromRest()) return false;
        const { themeManager, settingsManager } = this.deps;
        const before = themeManager?.activeThemeName;
        const others = this.stepper.position().list.filter((id) => id !== before);
        if (!others.length) {
            this.sayAlone();
            return false;
        }
        const ok = await this.mode._randomTheme();
        if (ok) saveThemeChoice(settingsManager, themeManager.activeThemeName);
        return ok;
    }

    /** A controller's A, or a press where nothing else is. */
    touchWorld() {
        if (this.wakeFromRest()) return;
        if (this.worldVisible && !this.guide?.isActive) this.touch?.touch();
    }

    /** The controller is walking the dock or the tray. Otherwise A still touches the world. */
    get navigating() {
        return !this.bar?.covered && Boolean(this.effectsOpen || this.effectsTour
            || this.bar?.dock.contains(document.activeElement));
    }

    movePad(direction) {
        if (this.bar.covered || !this.worldVisible) return;
        if (this.effectsOpen) {
            this.effectsTray.moveFocus(direction);
            return;
        }
        const { dock, effectsChip, stopChip } = this.bar;
        const buttons = [...dock.querySelectorAll('button:not([hidden]):not(:disabled)')];
        const i = buttons.indexOf(document.activeElement);
        // The same four choices form a 2 × 2 grid on a phone. Preserve the column.
        const vertical = direction === 'up' || direction === 'down';
        const rows = !this.effectsTour && buttons.length === 4 && buttons[2].offsetTop !== buttons[0].offsetTop;
        const delta = (direction === 'left' || direction === 'up' ? -1 : 1) * (vertical && rows ? 2 : 1);
        const first = this.effectsTour ? stopChip : effectsChip;
        const target = i < 0 ? first : buttons[(i + delta + buttons.length) % buttons.length];
        this.bar.announce();
        target.focus({ preventScroll: true });
    }

    choosePad() {
        if (!this.hubOpen && this.guide?.switchPlace?.()) return true;
        if (!this.navigating) return false;
        const active = document.activeElement;
        if (this.effectsOpen && !this.effectsTray.root.contains(active)) this.effectsTray.focusFirst();
        else if (!this.effectsOpen && !this.bar.dock.contains(active)) this.bar.focusStop();
        else active.click();
        return true;
    }

    backPad() {
        if (!this.navigating) return false;
        if (this.effectsOpen) this.closeEffects();
        else if (this.effectsTour) this.stopEffects();
        else {
            document.activeElement.blur();
            this.bar.sleep();
        }
        return true;
    }

    // ── Effects ─────────────────────────────────────────────────────────────────────────

    get effectsOpen() {
        return this.effectsTray?.isOpen === true;
    }

    /**
     * E and the bar's chip: the effects tray open or closed.
     * @param {{ fromKey?: boolean }} [options] from the keyboard, focus moves into the tray
     */
    toggleEffects({ fromKey = false } = {}) {
        if (this.wakeFromRest()) return;
        if (this.effectsOpen) this.closeEffects();
        else this.openEffects({ focus: fromKey });
    }

    /** @param {{ focus?: boolean }} [options] */
    openEffects({ focus = false } = {}) {
        if (!this.effectsTray || this.effectsOpen) return;
        if (this.guide?.isActive || !this.worldVisible) {
            showSerenityNotice(this.guide?.isActive ? 'End the guide to try effects' : 'Return to the theme to try effects');
            return;
        }

        this.bar.announce();
        this.effectsTray.open({ focus: focus || getInputMode() !== 'pointer' });
        this._holdForEffects();
        this.refresh();
    }

    /**
     * E, Esc (the tray's own), its ×: close it. Only the tray goes: what is playing plays on,
     * so it can be watched with the whole screen. @returns {boolean} whether it was open
     */
    closeEffects() {
        if (!this.effectsOpen) return false;
        this.effectsTray.close();
        if (!this.bar.covered && getInputMode() !== 'pointer') {
            this.bar.announce();
            this.bar.effectsChip.focus({ preventScroll: true });
        }
        this._holdForEffects();
        this.refresh();
        return true;
    }

    /** Stop what is playing: the dock's Stop, Esc with the tray folded away, the tray's Stop. */
    stopEffects() {
        if (!this.effects) return;
        this.effects.stop();
        this.bar?.announce();
        hideSerenityNotice();
    }

    /** The world you are watching stays while you try its effects and while they play. */
    _holdForEffects() {
        if (!this.drift) return;
        const busy = this.effectsOpen || Boolean(this.effects?.playing) || Boolean(this.effects?.touring);
        if (busy) this.drift.hold('effects');
        else this.drift.release('effects');
    }

    /**
     * Play one effect on the theme on screen (the tray, or the console:
     * `serenityBlocks.gameModeManager.getCurrentMode().playEffect('quad')`).
     * @param {string} id one of EFFECTS (src/ui/serenity-mode/serenity-effects.js)
     * @returns {boolean} whether it played
     */
    playEffect(id) {
        if (this.wakeFromRest() || !this.worldVisible || !this.effects) return false;
        return this.effects.play(id);
    }

    /**
     * Every effect in turn; a second press stops. The tray folds away as it starts, so the theme
     * has the whole screen: each effect is named in a notice, and the dock shows Stop.
     */
    playAllEffects() {
        if (this.wakeFromRest() || !this.worldVisible || !this.effects) return;
        if (this.effects.touring) {
            this.stopEffects();
            return;
        }
        const fromKeyboard = getInputMode() === 'gamepad' || this.effectsTray?.hasKeyboardFocus() === true;
        this.effects.playAll();
        if (this.closeEffects()) {
            // Say where Stop went; from the keyboard, take the focus there too.
            this.bar?.announce();
            if (fromKeyboard) this.bar?.focusStop();
        }
    }

    /**
     * Repeat on or off: Play all goes round again after the last effect, until it is stopped.
     * A round already running follows the choice, and the choice is remembered.
     */
    toggleEffectsRepeat() {
        if (!this.effects) return;
        const on = !this.effects.repeat;
        this.effects.setRepeat(on);
        this.effectsTray?.setRepeat(on);
        if (this.effectsTour) this.effectsTour = { ...this.effectsTour, repeat: on };
        this.deps.settingsManager?.update?.({ serenityEffectsRepeat: on });
        this.deps.settingsManager?.scheduleSave?.();
        this.refresh();
    }

    /** Why the theme may not answer: its reactions are switched off in Settings. */
    effectsNote() {
        return this.settings.backgroundComboEffects === false
            ? 'Theme reactions are off · Settings › Visual › Background reacts to combos'
            : '';
    }

    /** A piece in the theme's own colours, as a game paints it (game.js resolveActiveTetrominoColor). */
    pieceColor(shapeKey) {
        if (this.settings.themeBasedTetrominos === false) return null;
        return this.deps.themeManager?.activeTheme?.getTetrominoConfig?.()?.colors?.[shapeKey] || null;
    }

    // ── Drift and rest ──────────────────────────────────────────────────────────────────

    getDriftState() {
        return { pace: this.drift?.pace || 'off', lastPace: this.lastDriftPace };
    }

    /** @param {string} pace */
    setDrift(pace) {
        const next = normalizeDrift(pace);
        if (next !== 'off') this.lastDriftPace = next;
        this.drift.setPace(next);
        this.deps.settingsManager?.update?.({ serenityDrift: next, serenityDriftPace: this.lastDriftPace });
        this.deps.settingsManager?.scheduleSave?.();
        showSerenityNotice(driftOption(next).chip);
        this.refresh();
        window.dispatchEvent(new CustomEvent('serenityDriftChange', { detail: this.getDriftState() }));
    }

    /** D: drift on (at the pace you chose last) or off. */
    toggleDrift() {
        if (this.wakeFromRest()) return;
        this.setDrift(this.drift.isOn ? 'off' : this.lastDriftPace);
    }

    getRestState() {
        return { minutes: this.restTimer?.minutes || 0, msLeft: this.restTimer?.msLeft || 0 };
    }

    /** @param {number} minutes 0 turns it off */
    setRest(minutes) {
        this.restTimer.set(minutes);
        showSerenityNotice(minutes > 0 ? `Rest in ${minutes} min · the music fades and the screen dims` : 'Rest off');
        this.refresh();
        window.dispatchEvent(new CustomEvent('serenityRestChange', { detail: this.getRestState() }));
    }

    /** Time to rest: the music fades and the screen dims, then the theme stops drawing. */
    beginRest() {
        if (this.resting || !this.mode.isRunning) return;
        const { guide } = this;
        if (guide?.isExternallyControlled && guide.isActive) {
            // A Sukha session finishes first; rest a minute after.
            this.restTimer.set(1);
            return;
        }
        this.mode.serenityHub?.controlsCard?.close();
        this.resting = true;
        this.resumeMusicAfterRest = false;
        if (guide?.isActive) this.mode._hideBreathingIndicator?.();
        this.mode.serenityHub?.hide?.();
        this.drift.hold('rest');

        this.syncCover();
        const { soundManager } = this.deps;
        Promise.resolve(soundManager?.fadeMusicVolume?.(0, REST_FADE_MS)).catch(() => {});
        this.restVeil.dim();
        this.restSleepTimer = setTimeout(() => {
            this.restSleepTimer = null;
            if (!this.resting) return;
            // A player who paused before or during the fade wants silence
            // on wake. Remember only playback interrupted by this timer.
            this.resumeMusicAfterRest = soundManager?.isMusicPlaying?.() === true;
            Promise.resolve(soundManager?.pauseAudioElement?.(false)).catch(() => {});
            if (!this.guide?.isActive) {
                window.isThemeCovered = true;
                this.restCoveredTheme = true;
            }
            this.wakeLock.release();
        }, REST_FADE_MS);
        window.dispatchEvent(new CustomEvent('serenityRestChange', { detail: this.getRestState() }));
    }

    /**
     * Any input while resting brings the world back and is used up doing so.
     * @returns {boolean} whether it was resting
     */
    wakeFromRest({ quiet = false } = {}) {
        if (!this.resting) return false;
        this.resting = false;
        if (this.restSleepTimer) clearTimeout(this.restSleepTimer);
        this.restSleepTimer = null;
        this.restVeil.wake();
        if (this.restCoveredTheme) window.isThemeCovered = false;
        this.restCoveredTheme = false;
        const { soundManager } = this.deps;
        if (soundManager) {
            soundManager.cancelMusicVolumeFade?.();
            soundManager.setMusicVolume?.(soundManager.getMusicVolume?.() ?? soundManager.musicVolume ?? 1);
            if (this.resumeMusicAfterRest && !quiet) {
                Promise.resolve(soundManager.resumeBackgroundMusic?.()).catch(() => {});
            }
        }
        this.resumeMusicAfterRest = false;
        if (!quiet) this.wakeLock.acquire();
        this.drift.release('rest');
        this.syncCover();
        this.refresh();
        if (!quiet) {
            this.bar?.announce();
            showSerenityNotice('Welcome back');
        }
        window.dispatchEvent(new CustomEvent('serenityRestChange', { detail: this.getRestState() }));
        return true;
    }

    // ── Music ───────────────────────────────────────────────────────────────────────────

    /** ↑ ↓ (and LT / RT): music volume, saved like the Hub's slider. */
    nudgeVolume(direction, step = 0.05) {
        if (this.wakeFromRest()) return;
        const { soundManager, settingsManager } = this.deps;
        if (!soundManager) return;
        const current = soundManager.getMusicVolume?.() ?? soundManager.musicVolume ?? 1;
        const next = Math.round(Math.min(1, Math.max(0, current + Math.sign(direction) * step)) * 100) / 100;
        soundManager.setMusicVolume?.(next);
        if (settingsManager?.update) {
            settingsManager.update({ musicVolume: next });
            if (settingsManager.scheduleSave) settingsManager.scheduleSave();
            else settingsManager.save?.();
        }
        const percent = `Music ${Math.round(next * 100)}%`;
        const { controller, key } = serenityPrompts(this.deps);
        const listen = controller ? 'Hub › Music' : key('toggleMute');
        showSerenityNotice(soundManager.isMuted ? `${percent} · muted, ${listen} to listen` : percent);
    }

    /** , . (and the media keys): previous or next song. */
    stepSong(direction) {
        if (this.wakeFromRest()) return;
        const { soundManager } = this.deps;
        if (direction < 0) soundManager?.previousTrack?.();
        else soundManager?.nextTrack?.();
    }

    /** M: music off and on. */
    toggleMute() {
        if (this.wakeFromRest()) return;
        const { soundManager } = this.deps;
        if (!soundManager?.toggleMute) return;
        const muted = soundManager.toggleMute();
        this.mode.serenityHub?.musicTab?.renderMuteState?.(muted);
        showSerenityNotice(muted ? 'Music muted' : 'Music on');
    }

    /** @param {boolean} play */
    setPlayback(play) {
        if (this.wakeFromRest()) return;
        const { soundManager } = this.deps;
        if (!soundManager) return;
        const audio = soundManager.audioElement;
        if (play && (!audio || audio.paused)) {
            Promise.resolve(soundManager.resumeBackgroundMusic?.()).catch(() => {});
            showSerenityNotice('Music playing');
        } else if (!play && audio && !audio.paused) {
            Promise.resolve(soundManager.pauseAudioElement?.(false)).catch(() => {});
            showSerenityNotice('Music paused');
        }
    }

    // ── Screen ──────────────────────────────────────────────────────────────────────────

    toggleFullscreen() {
        if (this.wakeFromRest()) return;
        const leaving = Boolean(document.fullscreenElement);
        const request = leaving ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
        Promise.resolve(request).then(() => {
            showSerenityNotice(leaving ? 'Full screen off' : 'Full screen');
        }).catch(() => showSerenityNotice('Full screen is not available here'));
    }

    notice(message) {
        showSerenityNotice(message);
    }

    breathingShortcut() {
        return serenityPrompts(this.deps).cap('toggleBreathing');
    }

    updatePrompts() {
        const input = getInputMode();
        const prompts = serenityPrompts(this.deps, input);
        const {
            controller, touch, button, cap,
        } = prompts;
        this.effectsTray?.setPrompts(prompts);
        if (this.hubOpen) this.mode.serenityHub.updatePrompts();
        const { guide } = this;
        if (guide?.isActive && !guide.isExternallyControlled) {
            if (guide.helpCap) {
                guide.helpCap.textContent = cap('toggleControlHints');
                guide.helpCap.hidden = touch;
            }
            if (guide.placeCap) guide.placeCap.textContent = button('confirmSelection');
            if (guide.endPadCap) guide.endPadCap.textContent = button('closeHub');
        }
        let watch = 'Just watch. Move the mouse or press Tab to bring the controls back.';
        if (touch) watch = 'Just watch. Tap to bring the controls back.';
        if (input === 'keyboard') watch = 'Just watch. Press Tab to bring the controls back.';
        if (controller) watch = `Just watch. Move the left stick to choose, then press ${button('confirmSelection')}.`;
        this.bar?.setPrompts({
            watch,
            breathe: cap('toggleBreathing'),
            effects: controller ? 'L stick' : cap('toggleEffects'),
            controls: cap('toggleControlHints'),
            drift: controller ? '' : cap('toggleDrift'),
            previous: this.mode.keyFor('previousTheme'),
            next: this.mode.keyFor('nextTheme'),
        });
    }
}
