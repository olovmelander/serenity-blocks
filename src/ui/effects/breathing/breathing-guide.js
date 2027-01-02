/**
 * The breathing guide: a full-screen world that breathes with you, and the few words and
 * marks that tell you what to do — a phase, a count, and a bar that shows the whole cycle.
 *
 * This module is on the menu's boot path, so it stays small and three-free: timing, DOM and
 * a CSS orb that works on any device. The living world is a lazily loaded three r186 stage
 * (WebGPU, or its WebGL2 backend) that is attached only when a guide actually starts.
 *
 * Two owners drive it: the player (a standalone practice) or a Sukha session, which takes the
 * rhythm over with setExternalControl() and reports its journey through the session methods.
 *
 * Two presentations for a practice of your own: the breathing world (the default), or, in
 * Serenity Mode, **over the theme**: no world of its own, the theme keeps drawing beneath a
 * light veil that breathes, and the breath is published (src/core/breath-signal.js) so every
 * theme's camera breathes with you. A Sukha session always has its worlds.
 *
 * A practice of your own only runs in a world that is open to you (`canChoose`: found, and for a
 * fast world its safety note read). A fast world breathes its thirty breaths, then rests in slow
 * natural breathing and ends; it is begun again for another round (breath-safety.js).
 */
import {
    BREATH_WORLDS, DEFAULT_BREATH_WORLD, formatPattern, getBreathWorld, resolveBreathWorldId,
} from './breath-catalogue.js';
import {
    BREATH_PHASES, breathLevel, cycleSeconds, isValidPattern, nextPhase,
} from './breath-clock.js';
import {
    STRONG_REST_SECONDS, STRONG_WORLD_BREATHS, createStrongDose, isStrongPattern,
} from './breath-safety.js';
import { setBreathSignal } from '../../../core/breath-signal.js';
import { holdFlashing } from '../../../utils/photosensitivity.js';

const PHASE_WORDS = ['Breathe in', 'Hold', 'Breathe out', 'Rest'];
/** The four parts of a breath the voice can give words to (setCueWords). */
const CUE_PARTS = ['in', 'hold', 'out', 'rest'];
/** No spoken words yet: the world's own are shown. */
const NO_WORDS = Object.freeze({});
const SEGMENT_LABELS = ['In', 'Hold', 'Out', 'Rest'];
const SESSION_STAGE_LABELS = {
    grounding: 'Arrive', active: 'Breathe', retention: 'Hold', carry: 'On your own', recovery: 'Recover', integration: 'Rest',
};
/** What the guide says in the stages that are not counted breaths. */
const GUIDANCE_WORDS = {
    natural: { phase: 'Breathe naturally', hint: 'Let the breath find its own pace' },
    carry: { phase: 'Keep the rhythm', hint: 'On your own now: in, hold, out, hold' },
    closing: { phase: 'Come back gently', hint: 'Open your eyes when you are ready' },
};
/** The picture of the rest after a fast world's breaths: slow, and never counted. */
const REST_PATTERN = Object.freeze([4, 1, 6, 1]);
const REST_WORDS = Object.freeze({
    eyebrow: 'Rest',
    note: `That was ${STRONG_WORLD_BREATHS} breaths. Rest now for a minute or more, breathing slowly `
        + 'and naturally.',
    phase: 'Breathe naturally',
    hint: 'This round is over: begin again after the rest, if you like',
    announce: `${STRONG_WORLD_BREATHS} breaths done. Rest now, and breathe slowly and naturally.`,
});
const CHAPTER_MS = 3600;
const SESSION_ACCENTS = {
    BASE: [125, 211, 252],
    // Keystone gold, as in the Hub (a coral-like accent here read as a primary action).
    ELIXIR: [243, 210, 141],
    REST: [196, 176, 255],
    FLOW: [110, 234, 212],
    // The beginner sessions take the accent of the world they introduce.
    FIRST: [255, 160, 190],
    TIDE: [120, 225, 225],
    ROOTS: [165, 230, 150],
    UNWIND: [110, 240, 190],
    SUNRISE: [255, 190, 90],
};
const QUALITY_ORDER = ['Minimal', 'Low', 'Medium', 'High', 'Ultra', 'Extreme'];
const STAGE_IDLE_MS = 45000;
const LEAVE_MS = 420;

// The stage is the only path from here to three.js: load it on first use, never at boot.
let stageModulePromise = null;
function loadStageModule() {
    if (!stageModulePromise) {
        stageModulePromise = import('./stage/breath-stage.js').catch((error) => {
            // A failed fetch (a flaky network on the web build) may succeed next time.
            stageModulePromise = null;
            throw error;
        });
    }
    return stageModulePromise;
}

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const formatClock = (seconds) => {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

/** A pad button's cap beside a key's; the body's input class shows the one in use. */
const padcap = (name) => {
    const cap = el('kbd', 'sb-kbd', name);
    cap.dataset.pad = '';
    cap.setAttribute('aria-hidden', 'true');
    return cap;
};

export class BreathingGuide {
    constructor(container) {
        this.container = container;
        this.isActive = false;
        this.isExternallyControlled = false;
        this.showText = true;
        this.currentTechnique = DEFAULT_BREATH_WORLD;
        /**
         * Whether you may practise a world on your own: one you have found (breath-collection.js)
         * and, for a fast world, whose safety note is read (breath-safety.js). Set by the game; a
         * Sukha session sets its worlds through setTechnique, past this.
         * @type {(id: string) => boolean}
         */
        this.canChoose = () => true;
        /** A fast world's breaths, counted across stops and starts (breath-safety.js). */
        this._dose = createStrongDose();
        /** When the rest after a fast world's breaths ends (performance.now()), or null. */
        this._restUntil = null;
        this.world = getBreathWorld(this.currentTechnique);
        /** The cue couplet the voice last spoke in this world (setCueWords), or null. */
        this.cueWords = null;
        this.pattern = [...this.world.pattern];
        this.currentPhase = 'inhale';
        this.phaseStartTime = 0;
        this.animationFrame = null;
        this.onPhaseChangeCallback = null;
        /** Others following the breath, such as the stand-alone voice: see onPhase(). */
        this._phaseListeners = new Set();
        /** Set by a session: receives 'pause', 'resume' or 'end' from the guide's own controls. */
        this.onControl = null;
        this.sessionPhase = null;
        this.sessionProgress = 0;
        this.sessionId = null;
        this.stage = null;
        this.stageToken = 0;
        /** The world a session moves to next, which the stage builds ahead (prepareNext). */
        this.nextTechnique = null;
        this.timers = new Set();
        this._isPaused = false;
        this._hiddenAt = null;
        this._destroyed = false;
        this._presentation = new WeakMap();
        this._journey = [];
        this._progress = {};
        this._progressVisible = false;
        /** How a session's current stage is guided: see setGuidance(). */
        this.guidance = null;
        this.intention = null;
        this._holdReady = false;
        this._chapterTimer = null;
        /** Breathe over the theme rather than in a world (the player's choice: setOverTheme). */
        this.overTheme = false;
        /**
         * Whether over the theme is possible here: Serenity Mode says so (setVeilAllowed), and a
         * guide created after the mode started (deferred boot) asks the page (null: not told).
         */
        this._veilAllowed = null;
        /** Whether this practice is drawn over the theme now. */
        this._veiled = false;
        /** The lungs' fill this frame, published while over the theme. */
        this._fill = 0;
        this._readFill = () => this._fill;

        // Legacy shape read by the Hub and Serenity Mode: id → { name, pattern, description, color }.
        this.techniques = Object.fromEntries(BREATH_WORLDS.map((world) => [world.id, {
            name: world.name,
            pattern: world.pattern,
            description: world.summary,
            color: { r: world.accent[0], g: world.accent[1], b: world.accent[2] },
        }]));

        this._build();
        this._tick = () => this._animate();
        this._onVisibility = () => {
            if (!this.isActive || this._isPaused) return;
            if (document.hidden) {
                this._hiddenAt = performance.now();
                this._cancelFrame();
            } else if (this._hiddenAt !== null) {
                // A standalone practice waits for you; a session's clock belongs to its manager.
                if (!this.isExternallyControlled) this.phaseStartTime += performance.now() - this._hiddenAt;
                this._hiddenAt = null;
                this._animate();
            }
        };
        this._onKey = (event) => this._handleKey(event);
        this._onResize = () => this._syncLayout();
        document.addEventListener('visibilitychange', this._onVisibility);
    }

    _build() {
        this.root = el('div', 'breath-guide');
        this.root.id = 'breathing-guide';
        this.root.hidden = true;
        this.root.dataset.world = this.currentTechnique;
        this.root.dataset.phase = 'inhale';
        this.root.setAttribute('role', 'region');
        this.root.setAttribute('aria-label', 'Breathing guide');

        this.stageHost = el('div', 'breath-guide__stage');
        // Without a GPU the guide still breathes: one soft orb, scaled by the same breath.
        this.fallback = el('div', 'breath-guide__fallback');
        this.fallback.append(el('span', 'breath-guide__orb'), el('span', 'breath-guide__orb breath-guide__orb--ring'));
        this.fallback.setAttribute('aria-hidden', 'true');
        // Over the theme: a veil that opens on the in-breath and closes on the out-breath.
        const veil = el('div', 'breath-guide__veil');
        veil.setAttribute('aria-hidden', 'true');
        const scrim = el('div', 'breath-guide__scrim');
        scrim.setAttribute('aria-hidden', 'true');

        this.eyebrow = el('p', 'breath-guide__eyebrow');
        this.title = el('h2', 'breath-guide__title');
        this.note = el('p', 'breath-guide__note');
        this.intentionLine = el('p', 'breath-guide__intention');
        this.intentionLine.hidden = true;
        const header = el('header', 'breath-guide__header');
        this.placeStatus = el('p', 'breath-guide__place-status');
        header.append(this.eyebrow, this.title, this.note, this.placeStatus, this.intentionLine);

        this.phaseWord = el('div', 'breath-guide__phase', PHASE_WORDS[0]);
        this.phaseWord.setAttribute('role', 'status');
        this.phaseWord.setAttribute('aria-live', 'polite');
        this.phaseWord.setAttribute('aria-atomic', 'true');
        this.count = el('div', 'breath-guide__count');
        this.count.setAttribute('aria-hidden', 'true');
        this.hint = el('div', 'breath-guide__hint');
        this.hint.setAttribute('aria-hidden', 'true');
        this.cue = el('div', 'breath-guide__cue');
        this.cue.append(this.phaseWord, this.count, this.hint);

        // A round's title card, drawn large over the world as the round begins.
        this.chapter = el('div', 'breath-guide__chapter');
        this.chapter.setAttribute('aria-hidden', 'true');
        this.chapterEyebrow = el('p', 'breath-guide__chapter-eyebrow');
        this.chapterTitle = el('p', 'breath-guide__chapter-title');
        this.chapterNote = el('p', 'breath-guide__chapter-note');
        this.chapter.append(this.chapterEyebrow, this.chapterTitle, this.chapterNote);
        // A session speaks its stages here; the phase word would chatter in a fast round.
        this.announcer = el('div', 'breath-guide__announcer sb-sr-only');
        this.announcer.setAttribute('role', 'status');
        this.announcer.setAttribute('aria-live', 'polite');
        this.announcer.setAttribute('aria-atomic', 'true');

        this.cycle = el('div', 'breath-guide__cycle');
        this.cycle.setAttribute('aria-hidden', 'true');
        this.segments = BREATH_PHASES.map((phase, index) => {
            const segment = el('span', 'breath-guide__segment');
            segment.dataset.phase = phase;
            const fill = el('i');
            const label = el('b', '', SEGMENT_LABELS[index]);
            const seconds = el('em');
            segment.append(fill, label, seconds);
            this.cycle.appendChild(segment);
            return {
                segment, fill, label, seconds,
            };
        });

        // A session's journey: one mark per stage, and what the current stage asks of you.
        this.journey = el('div', 'breath-guide__journey');
        this.journey.hidden = true;
        this.journeyTrack = el('div', 'breath-guide__journey-track');
        this.journeyTrack.setAttribute('role', 'progressbar');
        this.journeyTrack.setAttribute('aria-label', 'Session progress');
        this.journeyTrack.setAttribute('aria-valuemin', '0');
        this.journeyTrack.setAttribute('aria-valuemax', '100');
        this.journeyStatus = el('div', 'breath-guide__journey-status');
        this.journeyStage = el('span', 'breath-guide__journey-stage');
        this.journeyDetail = el('span', 'breath-guide__journey-detail');
        this.journeyRemaining = el('span', 'breath-guide__journey-remaining');
        this.journeyStatus.append(this.journeyStage, this.journeyDetail, this.journeyRemaining);
        this.journey.append(this.journeyStatus, this.journeyTrack);

        const button = (action, label, text) => {
            const node = el('button', `breath-guide__button breath-guide__button--${action}`, text);
            node.type = 'button';
            node.dataset.action = action;
            node.setAttribute('aria-label', label);
            return node;
        };
        // A keycap beside a label that never changes (the buttons carry aria-labels).
        const keycap = (node, key) => {
            const cap = el('kbd', 'sb-kbd', key);
            cap.dataset.key = '';
            cap.setAttribute('aria-hidden', 'true');
            node.append(cap);
            return node;
        };
        this.controls = el('div', 'breath-guide__controls');
        this.previousButton = button('previous', 'Previous world', '‹');
        this.nextButton = button('next', 'Next world', '›');
        // Where you breathe: in the world, or over the theme you were watching (Serenity Mode).
        this.helpButton = button('controls', 'Serenity controls', 'Controls');
        this.helpButton.setAttribute('aria-haspopup', 'dialog');
        this.helpCap = el('kbd', 'sb-kbd');
        this.helpCap.setAttribute('aria-hidden', 'true');
        this.helpButton.append(this.helpCap);
        this.placeButton = button('place', 'Breathe over the theme', '');
        this.placeLabel = el('span', '', 'Use theme');
        this.placeCap = padcap('A');
        this.placeButton.append(this.placeLabel, this.placeCap);
        this.placeButton.setAttribute('aria-pressed', 'false');
        this.pauseButton = button('pause', 'Pause session', 'Pause');
        this.endButton = keycap(button('end', 'End practice', 'End'), 'Esc');
        // The pad's End is B wherever the guide runs (backAction): a session asks first, a
        // practice ends (gamepad-controller.js routes B here in every mode, not only Serenity).
        this.endPadCap = padcap('B');
        this.endButton.append(this.endPadCap);
        this.controls.append(this.helpButton, this.previousButton, this.nextButton, this.placeButton, this.pauseButton, this.endButton);
        // A hold ends when you breathe in: this, Space, a pad's A, or a tap anywhere on the world.
        this.breatheButton = keycap(button('breathe', 'Breathe in now', 'Breathe in'), 'Space');
        this.breatheButton.append(padcap('A'));
        // Ending a long session by accident would be unkind: it asks once, and the session
        // waits while it asks.
        this.confirm = el('div', 'breath-guide__confirm');
        this.confirm.hidden = true;
        this.confirm.setAttribute('role', 'alertdialog');
        this.confirm.setAttribute('aria-modal', 'true');
        this.confirm.setAttribute('aria-label', 'End this session?');
        // Asked from a pad: the face buttons as keycaps (A continues, B ends).
        this.confirmHint = el('small', 'breath-guide__confirm-hint');
        this.confirmHint.append(
            el('kbd', 'sb-kbd', 'A'),
            el('span', '', 'Continue'),
            el('kbd', 'sb-kbd', 'B'),
            el('span', '', 'End session'),
        );
        this.confirmHint.hidden = true;
        // Esc on the keyboard, A on a pad (primaryAction) carries the session on.
        const keepGoing = keycap(button('keep-going', 'Continue the session', 'Continue'), 'Esc');
        keepGoing.append(padcap('A'));
        this.confirm.append(
            el('p', '', 'End this session?'),
            button('confirm-end', 'End session', 'End session'),
            keepGoing,
            this.confirmHint,
        );
        this.pausedBadge = el('div', 'breath-guide__paused');
        this.pausedBadge.append(el('b', '', 'Paused'), el('small', '', 'Resume when you are ready'));
        this.pausedBadge.hidden = true;

        this.root.append(
            this.stageHost,
            this.fallback,
            veil,
            scrim,
            header,
            this.chapter,
            this.cue,
            this.cycle,
            this.breatheButton,
            this.journey,
            this.pausedBadge,
            this.controls,
            this.confirm,
            this.announcer,
        );
        this.root.addEventListener('click', (event) => {
            const action = event.target.closest?.('[data-action]')?.dataset.action;
            // Give Space back to the mode after a pointer press in a standalone practice.
            if (event.detail > 0 && !this.isExternallyControlled) event.target.closest?.('button')?.blur();
            if (action) this._act(action);
            else if (this._canBreathe()) this._act('breathe');
        });
        // Native buttons must not also reach a mode's global Space/Enter shortcuts.
        this.root.addEventListener('keydown', (event) => {
            if ((event.key === ' ' || event.key === 'Enter') && event.target.closest?.('button')) event.stopPropagation();
        });
        this.container.appendChild(this.root);
        this._renderWorld();
    }

    // ── Presentation helpers ────────────────────────────────────────────────

    _cache(node) {
        let values = this._presentation.get(node);
        if (!values) {
            values = Object.create(null);
            this._presentation.set(node, values);
        }
        return values;
    }

    _text(node, text) {
        const values = this._cache(node);
        if (values.text === text) return;
        node.textContent = text;
        values.text = text;
    }

    _style(node, property, value) {
        const values = this._cache(node);
        const text = String(value);
        if (values[property] === text) return;
        node.style.setProperty(property, text);
        values[property] = text;
    }

    _later(callback, delay) {
        const timer = setTimeout(() => {
            this.timers.delete(timer);
            if (!this._destroyed) callback();
        }, delay);
        this.timers.add(timer);
        return timer;
    }

    _clearTimers() {
        this.timers.forEach((timer) => clearTimeout(timer));
        this.timers.clear();
        this._chapterTimer = null;
        this._stageTimer = null;
    }

    // Only the current presentation may park the renderer or cover the theme.
    _scheduleStageTimer(callback, delay) {
        if (this._stageTimer != null) {
            clearTimeout(this._stageTimer);
            this.timers.delete(this._stageTimer);
        }
        this._stageTimer = this._later(() => {
            this._stageTimer = null;
            callback();
        }, delay);
    }

    /** Give back a parked renderer after one uninterrupted idle period. */
    _parkStage() {
        this._scheduleStageTimer(() => {
            if (this.isActive && !this._veiled) return;
            this.stageToken += 1; // An expired preparation must not create a renderer later.
            this.stage?.dispose();
            this.stage = null;
        }, STAGE_IDLE_MS);
    }

    _renderWorld() {
        const { world } = this;
        this.root.dataset.world = world.id;
        const accent = (this.isExternallyControlled && SESSION_ACCENTS[this.sessionId]) || world.accent;
        this._style(this.root, '--breath-accent', accent.join(', '));
        if (!this.isExternallyControlled) {
            const resting = this._restUntil !== null;
            const rhythm = `${world.intent} · ${formatPattern(world.pattern)}`;
            this._text(this.eyebrow, resting ? REST_WORDS.eyebrow : rhythm);
            this._text(this.title, world.name);
            this._text(this.note, resting ? REST_WORDS.note : world.summary);
        }
        this._renderPattern();
    }

    /** Size the cycle bar's segments by their share of the breath. */
    _renderPattern() {
        this.segments.forEach(({ segment, seconds, label }, index) => {
            const duration = this.pattern[index];
            segment.hidden = !(duration > 0);
            this._style(segment, 'flex-grow', Math.max(duration, 0.0001));
            this._text(seconds, duration > 0 ? `${Number.isInteger(duration) ? duration : duration.toFixed(1)}` : '');
            // An empty hold inside a session's retention is still a hold, not a rest.
            this._text(label, index === 3 && this.sessionPhase === 'retention' ? 'Hold' : SEGMENT_LABELS[index]);
        });
    }

    _syncLayout() {
        const width = window.innerWidth || 1;
        const height = window.innerHeight || 1;
        const portrait = width / height < 0.8;
        let focus = 0.14;
        if (portrait) focus = 0.24;
        else if (height < 520) focus = 0.08;
        this.focus = focus;
        this.stage?.setFocus(focus);
    }

    _resolveQuality() {
        const setting = window.settingsManager?.get?.()?.effectQuality;
        const name = QUALITY_ORDER.find((tier) => tier.toLowerCase() === String(setting || 'High').toLowerCase()) || 'High';
        // Phones keep the cheap tiers whatever the desktop default says.
        const coarse = window.matchMedia?.('(max-width: 768px), (pointer: coarse)').matches;
        return coarse && QUALITY_ORDER.indexOf(name) > QUALITY_ORDER.indexOf('Low') ? 'Low' : name;
    }

    /**
     * A parked stage built at another Graphics quality goes, so the practice that wants it next
     * builds at the tier now chosen; a parked stage used to carry the old tier into every practice
     * started within STAGE_IDLE_MS. Asked only as a practice starts or a world is prepared, never
     * mid-practice (paused, or back from over the theme): rebuilding then would blink the world,
     * so the new tier waits for the next practice.
     */
    _dropStaleStage() {
        const { stage } = this;
        if (!stage || stage.running || stage.qualityName === this._resolveQuality()) return;
        this.stage = null;
        try { stage.dispose(); } catch { /* a half-built renderer may already be gone */ }
    }

    // ── Lifecycle ───────────────────────────────────────────────────────────

    start() {
        if (this.isActive || this._destroyed) return;
        // A practice of your own begins only in a world open to you: else in one that is.
        if (!this.isExternallyControlled && !this.canChoose(this.currentTechnique)) {
            this.setTechnique(this.allowedWorld(this.currentTechnique));
        }
        this.isActive = true;
        this._isPaused = false;
        this._clearTimers();
        this.root.hidden = false;
        this.root.classList.remove('is-leaving', 'is-paused', 'is-live');
        this.pausedBadge.hidden = true;
        this._closeConfirm();
        this._coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
        // Next frame, so the entrance transition has a starting state to leave.
        this._later(() => this.root.classList.add('is-open'), 20);
        this._syncLayout();
        this._dropStaleStage();
        // Not placed yet: _applyPlace attaches the world, or veils the theme.
        this._veiled = null;
        this._applyPlace();
        document.addEventListener('keydown', this._onKey, true);
        window.addEventListener('resize', this._onResize);
        this.phaseStartTime = performance.now();
        this.currentPhase = BREATH_PHASES[nextPhase(this.pattern, 0)];
        this._enterWorld();
        // A delayed start can finish in an already hidden tab. The first
        // visible frame then resumes a practice or catches up to a journey.
        this._hiddenAt = document.hidden ? this.phaseStartTime : null;
        this._animate();
        this._announce();
    }

    // ── A fast world: thirty breaths, then a rest ───────────────────────────

    /** Whether this practice is a fast world breathed on your own. */
    _isStrongPractice() {
        return this.isActive && !this.isExternallyControlled && isStrongPattern(this.world.pattern);
    }

    /** True while a fast world rests after its breaths. */
    get isResting() {
        return this._restUntil !== null;
    }

    /**
     * The practice is in a world (it began, or moved to one). A fast world opened before its rest
     * is over is still resting, and flashing is held back while a fast world is breathed.
     */
    _enterWorld() {
        const strong = this._isStrongPractice();
        holdFlashing(strong);
        const left = strong ? this._dose.restLeft(performance.now()) : 0;
        if (left > 0) this._beginRest(left);
        else this._endRest();
    }

    /** The breaths are done: slow natural breathing, uncounted, for `ms`; then the practice ends. */
    _beginRest(ms = STRONG_REST_SECONDS * 1000) {
        const now = performance.now();
        this._restUntil = now + ms;
        this.cueWords = null;
        this.pattern = [...REST_PATTERN];
        this.phaseStartTime = now;
        this.currentPhase = BREATH_PHASES[nextPhase(this.pattern, 0)];
        this.setGuidance({ mode: 'natural', phase: REST_WORDS.phase, hint: REST_WORDS.hint });
        this._renderWorld();
        this.announce(REST_WORDS.announce);
    }

    /** Leave the rest (the practice ended, or moved to another world). */
    _endRest() {
        if (this._restUntil === null) return;
        this._restUntil = null;
        if (!this.isExternallyControlled) {
            this.setGuidance(null);
            this.pattern = [...this.world.pattern];
        }
        this._renderWorld();
    }

    /**
     * `wraps` more breaths of a practice of your own were completed. A fast world's thirtieth
     * begins its rest; a rest that is over ends the practice (it is begun again for more).
     */
    _countStrongBreaths(wraps, now) {
        if (this._restUntil !== null) {
            if (now >= this._restUntil) this.stop();
            return;
        }
        if (!this._isStrongPractice()) return;
        for (let i = 0; i < wraps; i++) {
            if (this._dose.breath(now)) {
                this._beginRest();
                return;
            }
        }
    }

    /** Whether breathing over the theme is possible now: only in Serenity Mode. */
    _canVeil() {
        if (this._veilAllowed !== null) return this._veilAllowed;
        return Boolean(document.body?.classList?.contains?.('serenity-mode'));
    }

    /** Whether this practice should be drawn over the theme (only a practice of your own). */
    _wantsVeil() {
        return this.overTheme && this._canVeil() && !this.isExternallyControlled;
    }

    /** Put the practice where it belongs now: in its world, or over the theme. */
    _applyPlace() {
        const veil = this.isActive && this._wantsVeil();
        const changed = veil !== this._veiled || !this.root.classList.contains('is-placed');
        this.root.classList.add('is-placed');
        this.root.classList.toggle('is-over-theme', veil);
        this.root.classList.toggle('can-place', this._canVeil() && !this.isExternallyControlled);
        this._text(this.placeLabel, veil ? 'Use world' : 'Use theme');
        this._text(this.placeStatus, veil ? 'Guide on · Over the theme' : 'Guide on · Own world');
        this.placeButton.setAttribute('aria-label', veil ? 'Breathe in this world of its own' : 'Breathe over the theme');
        this.placeButton.setAttribute('aria-pressed', String(veil));
        if (!this.isActive || !changed) return;
        this._veiled = veil;
        if (veil) {
            // The theme stays on screen and breathes with you; the world's renderer rests.
            this.stageToken += 1;
            this.stage?.stop();
            this.root.classList.remove('is-live');
            window.isThemeCovered = false;
            setBreathSignal(this._readFill);
            this._parkStage();
        } else {
            setBreathSignal(null);
            this._attachStage();
            // Once the guide is opaque the theme behind it is invisible: let it stop drawing.
            this._scheduleStageTimer(() => {
                if (this.isActive && !this._veiled) window.isThemeCovered = true;
            }, 1100);
        }
        window.dispatchEvent(new CustomEvent('breathingPresentationChange', { detail: { overTheme: veil } }));
    }

    /** True while this practice is drawn over the theme. */
    get isOverTheme() {
        return this.isActive && this._veiled;
    }

    /** @param {boolean} on breathe over the theme (where it is allowed) instead of in a world */
    setOverTheme(on) {
        this.overTheme = Boolean(on);
        this._applyPlace();
    }

    /** @param {boolean} allowed Serenity Mode allows breathing over its theme; nothing else does */
    setVeilAllowed(allowed) {
        this._veilAllowed = Boolean(allowed);
        this._applyPlace();
    }

    _attachStage() {
        this.stageToken += 1;
        const token = this.stageToken;
        const live = () => token === this.stageToken && this.isActive && !this._destroyed;
        const begin = (stage) => {
            stage.setFocus(this.focus);
            stage.setSessionPhase(this.sessionPhase, this.sessionProgress);
            stage.setWorld(this.currentTechnique);
            if (!this._isPaused) stage.start().catch((error) => this._stageFailed(error, stage));
            if (this.nextTechnique) this._prepareNextOn(stage);
        };
        if (this.stage) {
            begin(this.stage);
            return;
        }
        loadStageModule().then(({ BreathStage }) => {
            if (!live() || this.stage) return;
            const stage = new BreathStage(this.stageHost, {
                quality: this._resolveQuality(),
                onState: (state) => this._onStageState(state, stage),
            });
            this.stage = stage;
            begin(stage);
        }).catch((error) => this._stageFailed(error, null));
    }

    _onStageState(state, stage) {
        if (stage !== this.stage) return;
        if (state === 'ready') this.root.classList.add('is-live');
        else this.root.classList.remove('is-live');
        if (state === 'lost') this.stage = null;
    }

    _stageFailed(error, stage) {
        if (stage && stage !== this.stage) return;
        this.root.classList.remove('is-live');
        this.stage = null;
        try { stage?.dispose(); } catch { /* a half-built renderer may already be gone */ }
        console.warn('[BreathingGuide] world renderer unavailable, staying on the CSS guide:', error?.message || error);
    }

    stop() {
        if (!this.isActive) return;
        this.isActive = false;
        this._isPaused = false;
        this._hiddenAt = null;
        this.cueWords = null;
        holdFlashing(false);
        this._endRest();
        this.stageToken += 1;
        this._cancelFrame();
        this._clearTimers();
        window.isThemeCovered = false;
        if (this._veiled) setBreathSignal(null);
        this._veiled = false;
        document.removeEventListener('keydown', this._onKey, true);
        window.removeEventListener('resize', this._onResize);
        this.root.classList.remove('is-open', 'is-paused');
        this.root.classList.add('is-leaving');
        this._closeConfirm();
        this._hideChapter();
        // No next stage now: drop the world built ahead for it.
        this.nextTechnique = null;
        if (this.stage) this._prepareNextOn(this.stage);
        this.stage?.stop();
        this._later(() => {
            this.root.hidden = true;
            this.root.classList.remove('is-leaving', 'is-live', 'is-over-theme');
        }, LEAVE_MS);
        // A parked stage still holds a GPU device: give it back once the player has moved on.
        this._parkStage();
        this._announce();
    }

    /**
     * Fetch the stage's code ahead of a practice (the Breathing tab is open, a session is being
     * prepared), so starting one does not wait for it. No renderer and no GPU work: just the module.
     */
    preloadStage() {
        if (this._destroyed) return Promise.resolve(null);
        return loadStageModule().catch(() => null);
    }

    /**
     * Get a world ready while the guide is still closed (a Sukha session's countdown): the stage
     * starts its renderer and compiles the world behind the hidden canvas, so the session opens on
     * its world instead of on the CSS orb while shaders compile. Kept like a parked stage: given
     * back if no practice starts within STAGE_IDLE_MS.
     * @param {string} worldId
     */
    prepare(worldId) {
        if (this.isActive || this._destroyed || !this.techniques[worldId]) return;
        this._parkStage();
        const warm = (stage) => {
            Promise.resolve(stage.prepare?.(worldId)).catch((error) => this._stageFailed(error, stage));
        };
        this._dropStaleStage();
        if (this.stage) {
            warm(this.stage);
            return;
        }
        this.stageToken += 1;
        const token = this.stageToken;
        loadStageModule().then(({ BreathStage }) => {
            // A practice that started meanwhile builds its own stage (_attachStage).
            if (token !== this.stageToken || this.isActive || this._destroyed || this.stage) return;
            const stage = new BreathStage(this.stageHost, {
                quality: this._resolveQuality(),
                onState: (state) => this._onStageState(state, stage),
            });
            this.stage = stage;
            warm(stage);
        }).catch(() => { /* the practice will try again, and fall back to the CSS guide */ });
    }

    /**
     * The world a Sukha session moves to next: the stage builds and compiles it while this one
     * breathes (BreathStage.prepareNext), so the stage change shows it at the end of the dip
     * instead of on the CSS orb while it compiles. null drops it.
     * @param {string|null} worldId
     */
    prepareNext(worldId) {
        // Only while a practice runs: stop() forgets it, so a later practice never inherits it.
        this.nextTechnique = this.isActive && worldId && this.techniques[worldId] ? worldId : null;
        if (this.isActive && !this._veiled && this.stage) this._prepareNextOn(this.stage);
    }

    _prepareNextOn(stage) {
        Promise.resolve(stage.prepareNext?.(this.nextTechnique)).catch(() => {
            // Only a head start: the stage change still builds and compiles the world itself.
        });
    }

    toggle() {
        if (this.isActive) this.stop();
        else this.start();
    }

    _announce() {
        window.dispatchEvent(new CustomEvent('breathingGuideChange', {
            detail: { active: this.isActive, session: this.isExternallyControlled },
        }));
    }

    pause() {
        if (!this.isActive || this._isPaused) return;
        this._isPaused = true;
        this._pausedAt = this._hiddenAt ?? performance.now();
        this._cancelFrame();
        this.stage?.stop();
        this.root.classList.add('is-paused');
        this.pausedBadge.hidden = false;
        this._text(this.pauseButton, 'Resume');
        this.pauseButton.setAttribute('aria-label', 'Resume session');
    }

    resume() {
        if (!this.isActive || !this._isPaused) return;
        this.phaseStartTime += performance.now() - this._pausedAt;
        this._isPaused = false;
        this._hiddenAt = document.hidden ? performance.now() : null;
        this.root.classList.remove('is-paused');
        this.pausedBadge.hidden = true;
        this._text(this.pauseButton, 'Pause');
        this.pauseButton.setAttribute('aria-label', 'Pause session');
        const { stage } = this;
        if (stage && !this._veiled) stage.start().catch((error) => this._stageFailed(error, stage));
        if (!document.hidden) this._animate();
    }

    destroy() {
        this._destroyed = true;
        this.stop();
        this._clearTimers();
        document.removeEventListener('visibilitychange', this._onVisibility);
        this.stage?.dispose();
        this.stage = null;
        this.root.remove();
    }

    // ── Controls ────────────────────────────────────────────────────────────

    _act(action) {
        if (!this.confirm.hidden && action !== 'keep-going' && action !== 'confirm-end') return;
        if (action === 'controls') window.dispatchEvent(new CustomEvent('serenityControlsRequested'));
        else if (action === 'previous') this.cycleTechnique(-1);
        else if (action === 'next') this.cycleTechnique(1);
        else if (action === 'place') {
            // Your choice of where to breathe, kept for next time (the Hub saves it).
            this.setOverTheme(!this._veiled);
            window.dispatchEvent(new CustomEvent('breathingOverThemeChange', { detail: { overTheme: this.overTheme } }));
        } else if (action === 'pause') this.onControl?.(this._isPaused ? 'resume' : 'pause');
        else if (action === 'breathe') {
            if (this._canBreathe()) this.onControl?.('breathe');
        } else if (action === 'end') this.requestEnd();
        else if (action === 'confirm-end') {
            this._closeConfirm();
            this.onControl?.('end');
        } else if (action === 'keep-going') {
            this._closeConfirm();
            this.onControl?.('unsuspend');
            this.endButton.focus?.({ preventScroll: true });
        }
    }

    /** A hold is waiting for you to breathe in (and nothing else is asking first). */
    _canBreathe() {
        return this.isActive && this.isExternallyControlled && this.guidance?.mode === 'open-hold'
            && !this._isPaused && this.confirm.hidden;
    }

    _closeConfirm() {
        this.confirm.hidden = true;
        this.confirmHint.hidden = true;
        this.root.classList.remove('is-confirming');
    }

    /** End a standalone practice at once; ask before ending a session (which waits meanwhile). */
    requestEnd({ fromGamepad = false } = {}) {
        if (!this.isActive) return;
        if (this.isExternallyControlled) {
            if (this.confirm.hidden) {
                this.confirm.hidden = false;
                this.root.classList.add('is-confirming');
                this.onControl?.('suspend');
            }
            this.confirmHint.hidden = !fromGamepad;
            this.confirm.querySelector('[data-action="keep-going"]')?.focus?.({ preventScroll: true });
            return;
        }
        this.stop();
    }

    /** Serenity's standalone guide. The session keeps its own primary and back actions. */
    switchPlace() {
        if (!this.isActive || this.isExternallyControlled || !this._canVeil()) return false;
        this._act('place');
        return true;
    }

    /** A gamepad's A: breathe in during a hold, continue when asked about ending, else pause. */
    primaryAction() {
        if (!this.isActive || !this.isExternallyControlled) return false;
        if (!this.confirm.hidden) this._act('keep-going');
        else this._act(this._canBreathe() ? 'breathe' : 'pause');
        return true;
    }

    /**
     * A gamepad's B, as Escape on the keyboard: a practice of your own ends; a session asks
     * first, and asked already, ends.
     */
    backAction() {
        if (!this.isActive) return false;
        if (!this.isExternallyControlled) {
            this.requestEnd();
            return true;
        }
        if (!this.confirm.hidden) this._act('confirm-end');
        else this.requestEnd({ fromGamepad: true });
        return true;
    }

    _handleKey(event) {
        if (!this.isActive || event.defaultPrevented) return;
        if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // The Hub and other dialogs sit above the guide and own their own keys (Escape in
        // Settings closes Settings, it does not also end the practice).
        if (document.body.classList.contains('serenity-hub-open')) return;
        if (document.getElementById?.('settings-modal')?.classList?.contains('visible')) return;
        if (!this.confirm.hidden) {
            if (event.key === 'Tab') {
                event.preventDefault();
                const buttons = [...this.confirm.querySelectorAll('button')];
                buttons.find((node) => node !== document.activeElement)?.focus();
            } else if (event.key === 'Escape' && !event.repeat) {
                event.preventDefault();
                this._act('keep-going');
            }
            // Let the dialog buttons activate natively. No shortcut behind the dialog may resume it.
            event.stopImmediatePropagation();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) this.requestEnd();
        } else if (this.isExternallyControlled && (event.key === ' ' || event.code === 'Space')) {
            if (event.target?.closest?.('button') && !this._canBreathe()) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            // In an open hold Space is your in-breath; otherwise it pauses.
            if (!event.repeat) this._act(this._canBreathe() ? 'breathe' : 'pause');
        } else if (this.isExternallyControlled && (event.key === 'p' || event.key === 'P')) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat) this._act('pause');
        } else if (!this.isExternallyControlled && !document.body.classList.contains('serenity-mode')
            && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            // In Serenity the mode routes the player's own previous / next bindings.
            event.preventDefault();
            event.stopImmediatePropagation();
            this.cycleTechnique(event.key === 'ArrowRight' ? 1 : -1);
        }
    }

    // ── Technique ───────────────────────────────────────────────────────────

    /**
     * @param {string} techniqueName a world id. A running practice of your own never moves to a
     *   world that is not open to you (canChoose); a session sets its worlds past this.
     */
    setTechnique(techniqueName) {
        if (!this.techniques[techniqueName]) return;
        const changed = techniqueName !== this.currentTechnique;
        const own = !this.isExternallyControlled;
        if (changed && own && this.isActive && !this.canChoose(techniqueName)) return;
        this.currentTechnique = techniqueName;
        this.world = getBreathWorld(techniqueName);
        if (changed || !own) this.cueWords = null;
        this.technique = this.techniques[techniqueName];
        if (own) {
            if (changed) this._endRest();
            this.pattern = [...this.world.pattern];
            if (this.isActive && changed) {
                this.phaseStartTime = performance.now();
                this.currentPhase = BREATH_PHASES[nextPhase(this.pattern, 0)];
                this._enterWorld();
                // The Hub can choose a world as well as the arrow keys. The voice
                // and practice log must follow either change immediately.
                window.dispatchEvent(new CustomEvent('breathingTechniqueChange', { detail: { id: techniqueName } }));
            }
        }
        this._renderWorld();
        if (this.isActive) this.stage?.setWorld(techniqueName);
    }

    /**
     * The words the voice gave a part of this breath: the hint shows them on that part until the
     * voice says others or the world changes, so the screen says what the voice says. A part
     * given as null returns to the world's own words; null alone returns them all.
     * @param {{in?: string|null, hold?: string|null, out?: string|null, rest?: string|null}|null} words
     */
    setCueWords(words) {
        if (!words || typeof words !== 'object') {
            this.cueWords = null;
            return;
        }
        const next = { ...this.cueWords };
        CUE_PARTS.filter((part) => part in words).forEach((part) => {
            if (words[part]) next[part] = String(words[part]);
            else delete next[part];
        });
        this.cueWords = Object.keys(next).length ? next : null;
    }

    /**
     * Follow each phase as it begins, alongside a session's own callback.
     * @param {(phase: string, previous: string) => void} listener
     * @returns {() => void} stops following
     */
    onPhase(listener) {
        this._phaseListeners.add(listener);
        return () => this._phaseListeners.delete(listener);
    }

    /** The world to start on: the one you chose, if it is open to you, else the gentle default. */
    allowedWorld(saved) {
        const id = resolveBreathWorldId(saved);
        if (this.techniques[id] && this.canChoose(id)) return id;
        return this.canChoose(DEFAULT_BREATH_WORLD) ? DEFAULT_BREATH_WORLD : (BREATH_WORLDS.find((world) => this.canChoose(world.id))?.id || DEFAULT_BREATH_WORLD);
    }

    cycleTechnique(direction = 1) {
        if (this.isExternallyControlled) return;
        // Only the worlds open to you (found, and a fast one's safety note read); the current
        // one stays in the ring to step away from.
        const ids = BREATH_WORLDS.map((world) => world.id).filter((id) => id === this.currentTechnique || this.canChoose(id));
        const index = ids.indexOf(this.currentTechnique);
        const next = ids[(index + direction + ids.length) % ids.length];
        if (!next || next === this.currentTechnique) return;
        this.setTechnique(next);
    }

    setShowText(show) {
        this.showText = Boolean(show);
        this.root.classList.toggle('is-wordless', !this.showText);
    }

    // ── Session ownership ───────────────────────────────────────────────────

    setExternalControl(enabled) {
        // A session taking the guide over ends a practice of your own, its rest included.
        this._endRest();
        this.isExternallyControlled = Boolean(enabled);
        if (this.isExternallyControlled) holdFlashing(false);
        this.root.classList.toggle('is-session', this.isExternallyControlled);
        this.journey.hidden = !(this.isExternallyControlled && this._progressVisible);
        // A session announces its stages; a standalone practice speaks each phase.
        this.phaseWord.setAttribute('aria-live', this.isExternallyControlled ? 'off' : 'polite');
        if (!this.isExternallyControlled) {
            this.onControl = null;
            this.sessionId = null;
            this._closeConfirm();
            this.root.removeAttribute('data-session');
            this.pattern = [...this.world.pattern];
            this._text(this.pauseButton, 'Pause');
            this.pauseButton.setAttribute('aria-label', 'Pause session');
            this.setGuidance(null);
            this.setIntention(null);
            this._hideChapter();
        }
        this.endButton.setAttribute('aria-label', this.isExternallyControlled ? 'End session' : 'End practice');
        this._renderWorld();
        // A session breathes in its worlds, never over the theme.
        this._applyPlace();
        if (this.isActive && enabled) this._announce();
    }

    /**
     * How the current stage is guided.
     * @param {{mode: 'paced'|'open-hold'|'carry'|'natural'|'closing',
     *   phase?: string, hint?: string}|null} guidance
     *   `phase` and `hint` replace the mode's own words (a carry's rhythm, a sleep closing)
     */
    setGuidance(guidance) {
        this.guidance = guidance?.mode ? { ...guidance } : null;
        const mode = this.guidance?.mode || '';
        if ((this.root.dataset.guidance || '') !== mode) this.root.dataset.guidance = mode;
        this._holdReady = false;
        this.root.classList.remove('is-hold-ready');
    }

    /** The intention chosen for this session, shown as you arrive and as you rest. */
    setIntention(label) {
        this.intention = label || null;
        this.intentionLine.hidden = !this.intention;
        this._text(this.intentionLine, this.intention ? `Your intention · ${this.intention}` : '');
    }

    /** A title card over the world: a round beginning, the arrival, the rest. */
    showChapter({ eyebrow = '', title = '', note = '' } = {}) {
        if (!this.isActive) return;
        this._text(this.chapterEyebrow, eyebrow);
        this._text(this.chapterTitle, title);
        this._text(this.chapterNote, note);
        this.chapter.classList.remove('is-showing');
        // Reading layout restarts the card's animation when one card follows another.
        this.chapter.getBoundingClientRect?.();
        this.chapter.classList.add('is-showing');
        // The header steps back while the card speaks, so the two never compete.
        this.root.classList.add('is-chaptering');
        if (this._chapterTimer !== null) {
            clearTimeout(this._chapterTimer);
            this.timers.delete(this._chapterTimer);
        }
        this._chapterTimer = this._later(() => this._hideChapter(), CHAPTER_MS);
    }

    _hideChapter() {
        this._chapterTimer = null;
        this.chapter.classList.remove('is-showing');
        this.root.classList.remove('is-chaptering');
    }

    /** Say something to a screen reader (a stage beginning, a hold ready to end). */
    announce(message) {
        if (!message) return;
        // Cleared first, so the same words can be read twice in a row.
        this.announcer.textContent = '';
        this._later(() => { this.announcer.textContent = message; }, 60);
    }

    overridePattern(newPattern) {
        if (!isValidPattern(newPattern)) return;
        this.pattern = [...newPattern];
        this.phaseStartTime = performance.now();
        this.currentPhase = BREATH_PHASES[nextPhase(this.pattern, 0)];
        this._renderPattern();
    }

    /** Restart the cycle on an inhale (a session re-syncs the picture to its spoken cue). */
    resetCycle() {
        if (!this.isActive) return;
        this.phaseStartTime = performance.now();
        this.currentPhase = BREATH_PHASES[nextPhase(this.pattern, 0)];
    }

    setSessionPhase(type, progress = 0) {
        const changed = this.sessionPhase !== type;
        this.sessionPhase = type;
        // A session reports ten times a second: write the attribute only when the stage changes.
        if (this.root.dataset.sessionPhase !== (type || '')) this.root.dataset.sessionPhase = type || '';
        this._style(this.root, '--session-phase-progress', Math.max(0, Math.min(1, progress)).toFixed(4));
        this.sessionProgress = progress;
        if (changed || type === 'integration') this.stage?.setSessionPhase(type, progress);
        if (changed) this._renderPattern();
    }

    /** A session's stage title and what it asks for. */
    setPrompt(text, subText = '') {
        if (!this.isExternallyControlled) return;
        // The eyebrow already includes the current round and total.
        this._text(this.title, (text || '').replace(/^Round \d+\s*•\s*/, ''));
        this._stageNote = subText || '';
        this._text(this.note, this._stageNote);
    }

    /** Replace the note for the length of a spoken line, then restore this stage's instructions. */
    setNarration(text) {
        if (!this.isActive || this.isResting) return;
        this._text(this.note, text || (this.isExternallyControlled ? this._stageNote : this.world.summary) || '');
    }

    /** @param {string|null} sessionId a Sukha session key, e.g. 'FIRST' or 'BASE' */
    setSessionTheme(sessionId) {
        this.sessionId = SESSION_ACCENTS[sessionId] ? sessionId : null;
        if (this.sessionId) this.root.dataset.session = this.sessionId;
        else this.root.removeAttribute('data-session');
        this._renderWorld();
    }

    /**
     * Lay out the session's journey: one mark per stage, sized by its length.
     * @param {{type: string, round: number, seconds: number}[]} stages
     */
    setJourney(stages = []) {
        this._journey = stages;
        this.journeyTrack.replaceChildren(...stages.map((stage) => {
            const mark = el('i', 'breath-guide__journey-mark');
            mark.dataset.type = stage.type;
            mark.style.flexGrow = String(Math.max(stage.seconds, 1));
            mark.appendChild(el('b'));
            return mark;
        }));
        this._journeyMarks = [...this.journeyTrack.children];
        this._journeyIndex = null;
    }

    showProgress(show) {
        this._progressVisible = Boolean(show);
        this.journey.hidden = !(this._progressVisible && this.isExternallyControlled);
        if (this._progressVisible) this._renderProgress();
    }

    /**
     * @param {object} data from the session manager
     * @param {string} [data.sessionName] @param {string} [data.phase] @param {number} [data.phaseIndex]
     * @param {number} [data.phaseProgress] @param {number} [data.round] @param {number} [data.totalRounds]
     * @param {number} [data.breathCount] @param {number} [data.totalBreaths]
     * @param {number} [data.remainingTime] @param {number} [data.sessionProgress]
     * @param {number} [data.sessionRemaining]
     */
    updateProgress(data) {
        // Merged in place: a session reports ten times a second.
        Object.assign(this._progress, data);
        if (this._progressVisible) this._renderProgress();
    }

    _renderProgress() {
        const data = this._progress;
        if (!this.isExternallyControlled) return;
        const round = data.round > 0 ? `Round ${data.round} of ${data.totalRounds}` : '';
        this._text(this.eyebrow, [data.sessionName, round].filter(Boolean).join(' · '));
        this._text(this.journeyStage, SESSION_STAGE_LABELS[data.phase] || '');
        let detail = '';
        if (data.phase === 'active' && data.totalBreaths > 0) {
            detail = `Breath ${Math.min(data.totalBreaths, (data.breathCount || 0) + 1)} of ${data.totalBreaths}`;
        } else if (data.phase === 'retention') {
            // A hold is yours to end: nothing on screen times it.
            detail = 'At your own pace';
        } else if (Number.isFinite(data.remainingTime)) {
            detail = `${formatClock(data.remainingTime)} left`;
        }
        this._renderHold(data);
        this._text(this.journeyDetail, detail);
        const timed = data.phase !== 'retention' && data.phase !== 'integration';
        this._text(this.journeyRemaining, timed && Number.isFinite(data.sessionRemaining)
            ? `${Math.max(1, Math.ceil(data.sessionRemaining / 60))} min to go` : '');
        const percent = Math.round(Math.max(0, Math.min(1, data.sessionProgress ?? 0)) * 100);
        const values = this._cache(this.journeyTrack);
        if (values.now !== percent) {
            this.journeyTrack.setAttribute('aria-valuenow', String(percent));
            values.now = percent;
        }
        const marks = this._journeyMarks || [];
        const index = (data.phaseIndex || 1) - 1;
        if (this._journeyIndex !== index) {
            marks.forEach((mark, i) => {
                let state = 'upcoming';
                if (i < index) state = 'done';
                else if (i === index) state = 'current';
                mark.dataset.state = state;
                if (i !== index) mark.firstChild.style.transform = '';
            });
            this._journeyIndex = index;
        }
        const fill = marks[index]?.firstChild;
        if (fill) this._style(fill, 'transform', `scaleX(${Math.max(0, Math.min(1, data.phaseProgress ?? 0)).toFixed(4)})`);
    }

    /** A hold's reminder has sounded: the Breathe in button glows. Nothing counts the hold. */
    _renderHold(data) {
        if (this.guidance?.mode !== 'open-hold') return;
        const ready = Boolean(data.holdReady);
        if (ready !== this._holdReady) {
            this._holdReady = ready;
            this.root.classList.toggle('is-hold-ready', ready);
        }
    }

    /**
     * What the cue says now: counted breaths, or the words of a stage that is not counted.
     * Asked every frame, so it fills one object rather than building a new one each time.
     */
    _words(index, remaining) {
        const out = this._wordsOut || (this._wordsOut = { phase: '', count: '', hint: '' });
        const mode = this.guidance?.mode;
        if (mode === 'open-hold') {
            // The same words from the first moment of a hold to its last: it is yours to end.
            out.phase = 'Breathe in when you are ready';
            out.count = '';
            out.hint = this._coarse ? 'Tap anywhere to breathe in' : 'Press Space or click to breathe in';
            return out;
        }
        const words = mode && GUIDANCE_WORDS[mode];
        // A session may word its own stage (a rhythm without holds is not "in, hold, out, hold";
        // an evening session closes into sleep, not "come back").
        if (words) {
            const { phase, hint } = this.guidance;
            out.phase = phase || words.phase;
            out.count = '';
            out.hint = hint || words.hint;
            return out;
        }
        // A session's long stillness is timed by its journey strip, not a 120-second count.
        const retention = this.sessionPhase === 'retention';
        // The words the voice last spoke on this part of the breath, else the world's own.
        const spoken = this.cueWords || NO_WORDS;
        const { world } = this;
        let hint = '';
        if (index === 0) hint = spoken.in || world.cues[0];
        else if (index === 2) hint = spoken.out || world.cues[1];
        else if (index === 1) hint = spoken.hold || world.holdCues?.[0] || 'Stay full, stay soft';
        else if (retention) hint = 'Rest in the stillness';
        else hint = spoken.rest || world.restCues?.[0] || 'Stay empty, stay easy';
        out.phase = index === 3 && retention ? 'Hold' : PHASE_WORDS[index];
        out.count = retention ? '' : `${Math.max(1, Math.ceil(remaining))}`;
        // Avoid printing “Breathe in” twice. The count and world still supply the pace.
        out.hint = hint === out.phase ? '' : hint;
        return out;
    }

    // ── Clock ───────────────────────────────────────────────────────────────

    _cancelFrame() {
        if (this.animationFrame !== null) cancelAnimationFrame(this.animationFrame);
        this.animationFrame = null;
    }

    _animate() {
        if (!this.isActive || this._isPaused || document.hidden) return;
        const now = performance.now();
        const previousPhase = this.currentPhase;
        const { pattern } = this;
        let index = BREATH_PHASES.indexOf(this.currentPhase);
        if (index < 0 || !(pattern[index] > 0)) index = nextPhase(pattern, Math.max(index, 0));
        let elapsed = Math.max(0, (now - this.phaseStartTime) / 1000);
        const cycle = cycleSeconds(pattern);
        if (elapsed > cycle * 2) {
            // After a long suspension skip the whole cycles that were missed; never replay their cues.
            const missed = Math.floor(elapsed / cycle) - 1;
            this.phaseStartTime += missed * cycle * 1000;
            elapsed -= missed * cycle;
        }
        // Keep the fractional overshoot and resolve every boundary this frame crossed before
        // telling audio, so a resumed tab never speaks an inhale during its current hold.
        let crossings = 0;
        let wraps = 0;
        while (elapsed >= pattern[index] && crossings < 16) {
            elapsed -= pattern[index];
            this.phaseStartTime += pattern[index] * 1000;
            const next = nextPhase(pattern, index + 1);
            // Back at or before where it was: a whole breath is done.
            if (next <= index) wraps += 1;
            index = next;
            crossings += 1;
        }
        this.currentPhase = BREATH_PHASES[index];
        if (!this.isExternallyControlled) {
            this._countStrongBreaths(wraps, now);
            // The breaths became a rest, or the rest ended the practice: this frame is over.
            if (!this.isActive || this.pattern !== pattern) {
                if (this.isActive) this.animationFrame = requestAnimationFrame(this._tick);
                return;
            }
        }
        // A one-phase pattern wraps onto itself; that is still a boundary for whoever is counting.
        if (crossings > 0) {
            this.onPhaseChangeCallback?.(this.currentPhase, previousPhase);
            this._phaseListeners.forEach((listener) => {
                try { listener(this.currentPhase, previousPhase); } catch (error) { console.warn('[BreathingGuide] phase listener failed:', error); }
            });
        }
        const duration = pattern[index];
        const progress = Math.min(1, elapsed / duration);
        const breath = breathLevel(index, progress);
        this._fill = breath;
        if (this.stage) {
            // One state object for the life of the guide: the stage reads it at once, every frame.
            const state = this._breathState || (this._breathState = { breath: 0, phase: 0, progress: 0 });
            state.breath = breath;
            state.phase = index;
            state.progress = progress;
            this.stage.setBreath(state);
        }
        this._render(index, progress, breath, duration - elapsed);
        this.animationFrame = requestAnimationFrame(this._tick);
    }

    /**
     * One frame of words and marks. Runs every animation frame, so it compares numbers before it
     * builds strings: a hold (or any unchanged value) allocates and writes nothing.
     */
    _render(index, progress, breath, remaining) {
        if (breath !== this._breathShown) {
            this._breathShown = breath;
            this._style(this.root, '--breath', breath.toFixed(4));
        }
        if (this.root.dataset.phase !== BREATH_PHASES[index]) this.root.dataset.phase = BREATH_PHASES[index];
        const words = this._words(index, remaining);
        this._text(this.phaseWord, words.phase);
        this._text(this.count, words.count);
        if ((index === 1 || index === 3) && words.count && progress !== this._arcProgressShown) {
            this._arcProgressShown = progress;
            this._style(this.count, '--remaining-arc', `${((1 - progress) * 360).toFixed(2)}deg`);
        }
        this._text(this.hint, words.hint);
        const { segments } = this;
        for (let i = 0; i < segments.length; i++) {
            const entry = segments[i];
            let amount = 0;
            if (i < index) amount = 1;
            else if (i === index) amount = progress;
            if (entry.amount !== amount) {
                entry.amount = amount;
                this._style(entry.fill, 'transform', `scaleX(${amount.toFixed(4)})`);
            }
            const active = i === index;
            if ((entry.segment.dataset.active === 'true') !== active) entry.segment.dataset.active = String(active);
        }
    }
}

let guideInstance = null;

/** @returns {BreathingGuide} */
export function getBreathingGuide() {
    if (!guideInstance) guideInstance = new BreathingGuide(document.body);
    return guideInstance;
}

/** Called once from main.js; the instance also lives on `window.breathingIndicator`. */
export function initBreathingGuide() {
    return getBreathingGuide();
}
