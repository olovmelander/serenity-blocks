/**
 * BreathingTab - the library of breathing worlds.
 *
 * One featured world with what it does and how its breath is shaped, a Begin button that
 * actually begins, and the twelve worlds as artwork to choose from. Worlds you have not found
 * yet (breath-collection.js) are shown, not hidden: dimmed, with where they are found, and can be
 * previewed but not begun. Catalogue data comes from breath-catalogue.js; the guide
 * (window.breathingIndicator) owns what is playing. A fast-breathing world shows the safety note
 * (breath-safety.js): until it is read here the world can be looked at, not begun, and choosing
 * its card never moves a running practice to it.
 */
import { PREVIEW_BUTTON, VoicePreview } from './voice-preview.js';
import { breathBloom } from './hub-score.js';
import { csIcon } from '../components/cosmic-icons.js';
import {
    BREATH_WORLDS, breathPosterUrl, formatPattern, getBreathWorld, resolveBreathWorldId,
} from '../effects/breathing/breath-catalogue.js';
import { getBreathCollection } from '../effects/breathing/breath-collection-store.js';
import { PRACTICE_MINUTES_PER_STEP } from '../effects/breathing/breath-collection.js';
import {
    BREATH_SAFETY_ACK, BREATH_WELLNESS_TEXT, STRONG_WORLD_BREATHS, breathCautionMarkup, canPractise,
    isBreathSafetyRead, isStrongPattern, setBreathSafetyRead,
} from '../effects/breathing/breath-safety.js';
import { THEME_LOCK_ICON } from './ThemeCollectionView.js';

const RHYTHM_LABELS = ['In', 'Hold', 'Out', 'Rest'];
const SPOKEN_LABELS = ['Inhale', 'Hold', 'Exhale', 'Rest'];

export class BreathingTab {
    constructor(hubInstance, breathingIndicator) {
        this.hub = hubInstance;
        this.preview = new VoicePreview();
        this.breathingIndicator = breathingIndicator;
        this.serenityMode = hubInstance.serenityMode;
        this.collection = this.serenityMode?.deps?.breathCollection || getBreathCollection();
        this.techniques = BREATH_WORLDS;
        /** The world shown in the hero: the one you chose, or one you are only looking at. */
        this.selectedId = null;
        /** The card you chose last was only shown here, not given to the guide (see selectTechnique). */
        this.previewing = false;
        this.container = null;
        this.abortController = new AbortController();
        this.render();
        this.attachEventListeners();
        // A world opening while the tab is open (practice, a synced save) redraws it; marking one
        // seen only touches its card (refresh does that), so focus stays where it is.
        this.unsubscribe = this.collection.subscribe((event) => {
            if (event?.opened?.worlds?.length) this.renderKeepingFocus();
        });
    }

    /** Shown again: open what the evidence now says (a chapter finished, practice), quietly. */
    onShow() {
        this.collection.reconcile({ silent: true });
        this.refresh();
        // Begin is a click away: have the world stage's code ready (no GPU work until it starts).
        this.breathingIndicator?.preloadStage?.();
    }

    renderKeepingFocus() {
        const focused = this.container?.contains(document.activeElement) ? document.activeElement : null;
        const card = focused?.closest?.('.breath-world')?.dataset.techniqueId;
        const id = focused?.id;
        this.render();
        const target = card ? this.container.querySelector(`.breath-world[data-technique-id="${card}"]`)
            : (id && this.container.querySelector(`#${id}`));
        target?.focus?.({ preventScroll: true });
    }

    /** "Inhale 5s → Hold 2s → Exhale 7s → Rest 2s", leaving out skipped phases. */
    formatPattern(pattern) {
        return pattern.map((seconds, index) => (seconds > 0 ? `${SPOKEN_LABELS[index]} ${seconds}s` : ''))
            .filter(Boolean).join(' → ');
    }

    renderRhythm(pattern) {
        const cycle = pattern.reduce((sum, n) => sum + n, 0);
        const percent = (n) => `${(100 * n) / cycle}%`;
        let elapsed = 0;
        return pattern.map((seconds, index) => {
            if (!seconds) return '';
            const start = percent(elapsed);
            elapsed += seconds;
            return `<span class="breath-rhythm__step" data-phase="${index}"
                style="flex-grow:${seconds};--duration:${cycle}s;--start:${start};--end:${percent(elapsed)}">
                <b>${RHYTHM_LABELS[index]}</b><em>${seconds}<small>s</small></em>
            </span>`;
        }).join('');
    }

    get settings() {
        return this.serenityMode?.deps?.settingsManager?.get?.() || {};
    }

    /**
     * The world the hero shows: what is playing (unless you have since picked a card that is only
     * shown here), else what you picked, else your saved choice.
     */
    heroWorldId() {
        const guide = this.breathingIndicator;
        const playing = guide?.isActive && !guide.isExternallyControlled;
        if (playing && !(this.previewing && this.selectedId)) return guide.currentTechnique;
        if (this.selectedId) return this.selectedId;
        const saved = resolveBreathWorldId(this.settings.breathingTechnique);
        // A found world you chose shows here even while its safety note waits: here it is read.
        if (saved && this.collection.isWorldOpen(saved)) return saved;
        return guide?.allowedWorld?.(saved) || saved || guide?.currentTechnique;
    }

    renderCard(world) {
        const status = this.collection.status('worlds', world.id);
        const { requirement } = status;
        let label = `${world.name}. ${this.formatPattern(world.pattern)}.`;
        if (!status.open) label = `${world.name}, not found yet. ${requirement?.label || ''}.`;
        else if (status.isNew) label = `${world.name}, new. ${this.formatPattern(world.pattern)}.`;
        return `
            <button type="button" class="breath-world${status.open ? '' : ' is-locked'}${status.isNew ? ' is-new' : ''}"
                data-technique-id="${world.id}" style="--world-accent:${world.accent.join(', ')}"
                aria-pressed="false" aria-label="${label}">
                <span class="breath-world__art" style="background-image:url('${breathPosterUrl(world.id)}')" aria-hidden="true"></span>
                ${status.open ? '' : `<span class="breath-world__lock" aria-hidden="true">${THEME_LOCK_ICON}</span>`}
                ${status.isNew ? '<span class="breath-world__new" aria-hidden="true">New</span>' : ''}
                <span class="breath-world__name">${world.name}</span>
                <span class="breath-world__meta">${status.open
        ? `${world.intent} · ${formatPattern(world.pattern)}` : requirement?.short || 'Not found yet'}</span>
            </button>`;
    }

    render() {
        const container = document.getElementById('tab-breathing');
        if (!container) return;
        this.container = container;
        this.preview.stop();
        const summary = this.collection.summary('worlds');
        const found = summary.open === summary.total ? 'All twelve found' : `${summary.open} of ${summary.total} found`;
        container.innerHTML = `
            <div class="breath-lib hub-composition">
                <section class="breath-lib__hero hub-lead" aria-label="Chosen world">
                    <div class="breath-lib__hero-body">
                        <span class="breath-lib__eyebrow"></span>
                        <h3 class="breath-lib__name" tabindex="-1" aria-live="polite"></h3>
                        <p class="breath-lib__description"></p>
                        <div class="breath-rhythm"></div>
                        <span class="breath-lib__cycle"></span>
                        <div class="breath-lib__guidance">
                            <label class="breath-lib__switch">
                                <input type="checkbox" class="sb-toggle" id="breathing-voice-toggle"
                                    ${this.settings.breathingVoice !== false ? 'checked' : ''}>
                                <b>Voice</b>
                            </label>
                            <label class="breath-lib__switch">
                                <input type="checkbox" class="sb-toggle" id="breathing-text-toggle"
                                    ${this.settings.breathingText !== false ? 'checked' : ''}>
                                <b>Words &amp; counts</b>
                            </label>
                            <small>The guide's voice is AI-generated. Cues fade as you settle in.</small>
                        </div>
                        <div class="breath-lib__caution breath-note" hidden>
                            ${breathCautionMarkup({ icon: csIcon('shield', 15) })}
                            <label class="breath-lib__ack"><input type="checkbox"
                                class="breath-lib__ack-input"><span>${BREATH_SAFETY_ACK}</span></label>
                        </div>
                        <div class="breath-lib__actions">
                            <button type="button" class="sb-btn sb-btn--primary breath-lib__begin"
                                id="breathing-guide-toggle"></button>
                            ${PREVIEW_BUTTON}
                        </div>
                    </div>
                </section>
                <div class="hub-library">
                <section class="breath-lib__notice" hidden>
                    <p>${csIcon('breath', 16)} Your Sukha session is paused while the Hub is open.</p>
                    <button type="button" class="sb-btn breath-open-sessions">Open Sukha sessions</button>
                </section>
                <section>
                    <h3 class="breath-lib__heading">Twelve worlds <small>${found} · each breathes at its own pace</small></h3>
                    <div class="breath-lib__grid" id="breathing-technique-grid" aria-label="Breathing worlds">${this.techniques.map((world) => this.renderCard(world)).join('')}</div>
                    <p class="breath-lib__found-note">${summary.open === summary.total ? 'Every world is yours.'
        : `Each Odyssey chapter you finish opens a world, and the Sukha session that features it. Breathing opens
                        them too: every ${PRACTICE_MINUTES_PER_STEP} minutes of practice opens the next.`}</p>
                </section>
                <section class="breath-lib__sukha">
                    <div>
                        <span class="breath-lib__eyebrow">Guided · 4 to 24 minutes</span>
                        <h3>Sukha sessions</h3>
                        <p>Try First Breath for three short rounds and a minute of quiet rest.</p>
                    </div>
                    <button type="button" class="sb-btn breath-open-sessions breath-lib__sukha-button">
                        Explore Sukha sessions ${csIcon('chevron', 16)}</button>
                </section>
                <section class="breath-lib__settings">
                    <label class="breath-lib__switch">
                        <input type="checkbox" class="sb-toggle" id="breathing-auto-start"
                            ${this.settings.breathingGuideAutoStart ? 'checked' : ''}>
                        <span><b>Begin with Serenity Mode</b><small>Start breathing as soon as Serenity Mode opens</small></span>
                    </label>
                    <label class="breath-lib__switch">
                        <input type="checkbox" class="sb-toggle" id="breathing-over-theme"
                            ${this.settings.breathingOverTheme ? 'checked' : ''}>
                        <span><b>Over the theme</b><small>In Serenity Mode, breathe over the theme you are watching: its camera breathes with you</small></span>
                    </label>
                    <p class="breath-lib__wellness">${BREATH_WELLNESS_TEXT} Breathe comfortably, and return to your natural breath whenever you need to.</p>
                    <div class="breath-lib__keys">
                        <p class="sb-eyebrow sb-eyebrow--quiet">During a practice</p>
                        <ul class="sb-hints">
                            <li><kbd class="sb-kbd" data-key>←</kbd><kbd class="sb-kbd" data-key>→</kbd>
                                <kbd class="sb-kbd" data-pad>◀▶</kbd>Change world</li>
                            <li><kbd class="sb-kbd" data-key>Esc</kbd><kbd class="sb-kbd" data-pad>B</kbd>End it</li>
                        </ul>
                    </div>
                </section>
                </div>
            </div>`;
        this.refresh();
    }

    attachEventListeners() {
        if (!this.container) return;
        const { signal } = this.abortController;
        // Native activation must not also toggle a mode's global guide shortcut.
        this.container.addEventListener('keydown', (event) => {
            if ((event.key === ' ' || event.key === 'Enter') && event.target.closest('button, input')) event.stopPropagation();
        }, { signal });
        this.container.addEventListener('click', (event) => {
            const card = event.target.closest('.breath-world');
            const preview = event.target.closest('.guide-preview');
            if (preview && !preview.hidden) {
                this.preview.toggle(preview, `worlds/${this.heroWorldId()}_intro`);
            } else if (card) {
                this.selectTechnique(card.dataset.techniqueId);
                this.hub.revealLead?.('.breath-lib__name');
                const hero = this.container.querySelector('.breath-lib__hero');
                const scroller = this.hub.getScrollContainer?.();
                if (scroller && hero.getBoundingClientRect().top < scroller.getBoundingClientRect().top) {
                    scroller.scrollTop = 0;
                    // Keep keyboard focus in view when the selected card is now below the fold.
                    if (event.detail === 0) hero.querySelector('.breath-lib__name').focus?.({ preventScroll: true });
                }
            } else if (event.target.closest('.breath-open-sessions')) this.hub.switchTab('sessions');
            else if (event.target.closest('.breath-lib__begin')) this.toggleBreathingGuide(!this.breathingIndicator.isActive);
        }, { signal });
        document.addEventListener?.('visibilitychange', () => {
            if (document.hidden) this.preview.stop();
        }, { signal });
        this.container.addEventListener('change', (event) => {
            this.preview.stop();
            if (event.target.id === 'breathing-text-toggle') this.updateSetting('breathingText', event.target.checked);
            else if (event.target.id === 'breathing-auto-start') this.updateSetting('breathingGuideAutoStart', event.target.checked);
            else if (event.target.id === 'breathing-voice-toggle') this.updateSetting('breathingVoice', event.target.checked);
            else if (event.target.id === 'breathing-over-theme') this.updateSetting('breathingOverTheme', event.target.checked);
            else if (event.target.closest?.('.breath-lib__ack-input')) {
                setBreathSafetyRead(Boolean(event.target.checked));
                this.refresh();
            }
        }, { signal });
        // The guide's own "Over the theme" button changes the same choice.
        window.addEventListener('breathingOverThemeChange', (event) => {
            const toggle = this.container?.querySelector('#breathing-over-theme');
            if (toggle) toggle.checked = Boolean(event.detail?.overTheme);
        }, { signal });
        // The guide can change on its own (arrow keys, a gamepad, its End button): the hero follows.
        window.addEventListener('breathingTechniqueChange', (event) => {
            this.selectedId = event.detail?.id || null;
            this.previewing = false;
            this.refresh();
        }, { signal });
        window.addEventListener('breathingGuideChange', () => {
            this.previewing = false;
            this.refresh();
        }, { signal });
    }

    /** Start or stop a standalone practice. Starting closes the Hub: the world needs the screen. */
    toggleBreathingGuide(enabled) {
        const guide = this.breathingIndicator;
        if (guide.isExternallyControlled) return;
        this.preview.stop();
        const worldId = this.heroWorldId();
        // A world not found yet can be looked at, not begun; a fast one waits for the safety note.
        if (enabled && !this.collection.isWorldOpen(worldId)) return;
        if (enabled && this.needsSafetyNote(worldId)) return;
        if (enabled) {
            this.collection.markSeen('worlds', worldId);
            guide.setTechnique(worldId);
            this.serenityMode?.deps?.settingsManager?.update({ breathingTechnique: worldId });
        }
        const mode = this.serenityMode;
        const handler = enabled ? mode?._showBreathingIndicator : mode?._hideBreathingIndicator;
        if (typeof handler === 'function') {
            handler.call(mode);
        } else if (enabled) {
            guide.setTechnique(worldId);
            guide.setShowText(this.settings.breathingText !== false);
            guide.start();
        } else {
            guide.stop();
        }
        const active = Boolean(guide.isActive);
        if (mode) mode.breathingIndicatorActive = active;
        mode?.deps?.settingsManager?.update({ breathingGuideEnabled: active });
        this.refresh();
        if (active) this.hub.hide();
        else this.hub.releaseGameplay?.();
    }

    /**
     * Show a world in the hero. A found world also becomes your choice, and a running practice
     * moves to it. A world not found yet, or a fast one whose safety note is unread, is only shown
     * here (with its note and tick): the guide and any running practice stay as they are.
     */
    selectTechnique(techniqueId) {
        if (this.breathingIndicator.isExternallyControlled) return;
        if (!this.techniques.some((world) => world.id === techniqueId)) return;
        this.preview.stop();
        this.selectedId = techniqueId;
        const found = this.collection.isWorldOpen(techniqueId);
        if (found) this.collection.markSeen('worlds', techniqueId);
        this.previewing = !found || this.needsSafetyNote(techniqueId);
        if (!this.previewing) {
            this.breathingIndicator.setTechnique(techniqueId);
            this.serenityMode?.deps?.settingsManager?.update({ breathingTechnique: techniqueId });
        }
        this.refresh();
    }

    /** A fast-breathing world whose safety note has not been read yet (breath-safety.js). */
    needsSafetyNote(worldId) {
        return !canPractise(getBreathWorld(worldId)?.pattern);
    }

    updateSetting(key, value) {
        this.serenityMode?.deps?.settingsManager?.update({ [key]: value });
        if (key === 'breathingText') this.breathingIndicator.setShowText(value);
        if (key === 'breathingOverTheme') this.breathingIndicator.setOverTheme?.(value);
    }

    /** Bring every control in line with the guide's real state. */
    refresh() {
        if (!this.container || !this.breathingIndicator) return;
        const guide = this.breathingIndicator;
        const world = getBreathWorld(this.heroWorldId());
        const status = this.collection.status('worlds', world.id);
        const controlled = Boolean(guide.isExternallyControlled);
        const hero = this.container.querySelector('.breath-lib__hero');
        hero.style.setProperty('--world-accent', world.accent.join(', '));
        hero.dataset.world = world.id;
        hero.classList.toggle('is-locked', !status.open);
        this.hub?.scenery?.remember('breathing', breathPosterUrl(world.id));
        hero.classList.toggle('is-paced', status.open && !isStrongPattern(world.pattern) && !guide.isActive);
        hero.querySelector('.breath-lib__eyebrow').textContent = status.open
            ? `${world.intent} · ${world.summary}` : `${world.intent} · ${status.requirement?.short || 'Not found yet'}`;
        const name = hero.querySelector('.breath-lib__name');
        if (name.textContent !== world.name) name.textContent = world.name;
        hero.querySelector('.breath-lib__description').textContent = world.description;
        const rhythm = hero.querySelector('.breath-rhythm');
        if (rhythm.dataset.world !== world.id) {
            rhythm.dataset.world = world.id;
            rhythm.setAttribute('aria-label', this.formatPattern(world.pattern));
            rhythm.innerHTML = breathBloom(world.pattern) + this.renderRhythm(world.pattern);
        }
        const cycle = world.pattern.reduce((total, seconds) => total + seconds, 0);
        const strongWorld = isStrongPattern(world.pattern);
        // A fast world runs for its breaths, then rests; the others go on as long as you like.
        const pace = strongWorld ? `${STRONG_WORLD_BREATHS} breaths, then a rest`
            : `about ${Number((60 / cycle).toFixed(1))} a minute`;
        hero.querySelector('.breath-lib__cycle').textContent = status.open
            ? `${cycle} s per breath · ${pace}` : `${status.requirement?.label || ''}.`;
        const begin = hero.querySelector('.breath-lib__begin');
        const active = Boolean(guide.isActive) && !controlled;
        if (guide.isActive) this.preview.stop();
        hero.querySelector('.guide-preview').hidden = !status.open || guide.isActive;
        let beginLabel = active ? 'End practice' : `Begin ${world.name}`;
        if (!status.open && !active) {
            beginLabel = status.requirement?.place
                ? `Found in ${status.requirement.place}` : 'Found at the end of the Odyssey';
        }
        begin.setAttribute('aria-label', beginLabel);
        if (status.open && !active) {
            begin.innerHTML = `<span>Begin<span class="breath-lib__begin-name"> ${world.name}</span></span>`;
        } else begin.textContent = beginLabel;
        begin.classList.toggle('is-active', active);
        begin.setAttribute('aria-pressed', String(active));
        // Fast breathing: the note shows with the world, and Begin waits until it is read.
        const strong = status.open && strongWorld;
        const read = isBreathSafetyRead();
        const caution = hero.querySelector('.breath-lib__caution');
        caution.hidden = !strong;
        caution.querySelector('.breath-lib__ack').hidden = read;
        caution.querySelector('.breath-lib__ack-input').checked = read;
        begin.disabled = controlled || (!status.open && !active) || (strong && !read && !active);
        this.container.querySelector('.breath-lib__notice').hidden = !controlled;
        this.container.querySelectorAll('.breath-world').forEach((card) => {
            const pressed = card.dataset.techniqueId === world.id;
            card.classList.toggle('active', pressed);
            card.setAttribute('aria-pressed', String(pressed));
            card.disabled = controlled;
            if (pressed && card.classList.contains('is-new') && !this.collection.status('worlds', world.id).isNew) {
                card.classList.remove('is-new');
                card.querySelector('.breath-world__new')?.remove();
            }
        });
    }

    destroy() {
        this.preview.stop();
        this.abortController.abort();
        this.unsubscribe?.();
        this.hub = null;
        this.breathingIndicator = null;
        this.serenityMode = null;
        this.container = null;
    }
}
