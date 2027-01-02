/**
 * Sukha sessions: the catalogue in the Hub, and the full-screen flow around a session
 * (prepare → countdown → the session itself in the breathing guide → complete).
 *
 * The catalogue lives in the Hub's tab. Everything after "Begin" is its own full-screen
 * surface, so preparing for twenty minutes of breathwork is never squeezed into a side panel.
 * Timing, voice and stages belong to BreathworkSessionManager; your practice (history and streak)
 * to breathwork-practice-log.js; this file only presents them.
 */
import { PREVIEW_BUTTON, VoicePreview } from './voice-preview.js';
import { journeyLine } from './hub-score.js';
import { csIcon } from '../components/cosmic-icons.js';
import { breathPosterUrl, getBreathWorld } from '../effects/breathing/breath-catalogue.js';
import { SESSION_WORLDS } from '../effects/breathwork-session-manager.js';
import { getBreathCollection } from '../effects/breathing/breath-collection-store.js';
import { announceBreathOpenings, describeOpenings } from '../effects/breathing/breath-openings.js';
import {
    BREATH_SAFETY_ACK, BREATH_WELLNESS_TEXT, breathCautionMarkup, isBreathSafetyRead, isStrongSession,
    setBreathSafetyRead,
} from '../effects/breathing/breath-safety.js';
import { THEME_LOCK_ICON } from './ThemeCollectionView.js';
import {
    MIN_PRACTICE_SECONDS, formatPracticeTime, readPracticeLog, createPracticeRecorder,
    summarizePractice,
} from '../effects/breathwork-practice-log.js';

/**
 * What each session is for. Durations, rounds and holds are read from the manager. The order is
 * the path through them: the short beginner sessions first, the longer practices after.
 */
export const SUKHA_SESSIONS = Object.freeze({
    FIRST: {
        name: 'Sukha First Breath',
        promise: 'Meet the breathing worlds',
        summary: 'Three short rounds and a minute of rest in the Zen Garden.',
        about: 'Begin in the Zen Garden. Follow a lotus, trace a gentle square, then let the moonlight guide '
            + 'a longer breath out.',
        intensity: 'Gentle',
        style: 'Nasal breathing',
    },
    TIDE: {
        name: 'Sukha Tide',
        promise: 'Breathe with the sea',
        summary: 'Even breaths like waves, a little on your own, then a longer ebb.',
        about: 'Breathe through your nose in time with the waves. Try a few breaths on your own before the '
            + 'tide draws back more slowly.',
        intensity: 'Gentle',
        style: 'Nasal breathing',
    },
    ROOTS: {
        name: 'Sukha Roots',
        promise: 'Feel the ground hold you',
        summary: 'A brief rest at the top of each breath and a long breath out.',
        about: 'Feel the ground beneath you. Try a small pause after breathing in, then add a second pause '
            + 'after the long breath out.',
        intensity: 'Gentle',
        style: 'Nasal breathing',
    },
    UNWIND: {
        name: 'Sukha Unwind',
        promise: 'Let the day go',
        summary: 'Out-breaths that grow longer, for a quiet evening.',
        about: 'Follow the northern lights into a longer breath out, with a brief pause at each end. The '
            + 'session ends quietly, without a bell.',
        intensity: 'Gentle',
        style: 'Nasal breathing',
    },
    SUNRISE: {
        name: 'Sukha Sunrise',
        promise: 'A light start to the day',
        summary: 'A light, lively rhythm for the morning, then a steady close.',
        about: 'Start with an even rhythm through your nose. The second round gets quicker for one minute. '
            + 'Keep it light and stop if you feel unwell.',
        intensity: 'Moderate',
        style: 'Nasal breathing',
    },
    REST: {
        name: 'Sukha Nightfall',
        promise: 'Let the day soften',
        summary: 'The four-seven-eight breath, step by step, then a long, quiet rest.',
        about: 'Learn the four-seven-eight rhythm in three steps. Shorten or skip any hold. Drift among the '
            + 'stars between rounds and finish without a bell.',
        intensity: 'Gentle',
        style: '4-7-8 breathing',
    },
    FLOW: {
        name: 'Sukha Mandala',
        promise: 'Find your own rhythm',
        summary: 'A square, a triangle, and a wider square.',
        about: 'Trace a square, a triangle and a wider square. After each round the counting fades, leaving '
            + 'you to follow the light.',
        intensity: 'Moderate',
        style: 'Box and triangle',
    },
    BASE: {
        name: 'Sukha Homecoming',
        promise: 'Come back to yourself',
        summary: 'Rhythmic nasal breathing, quiet holds, and a grounded finish.',
        about: 'Three rounds through the nose, each a little quicker. After each round, pause after breathing '
            + 'out. Tap or press Space when you breathe in to start the recovery breath.',
        intensity: 'Strong',
        style: 'Nasal breathing',
    },
    ELIXIR: {
        name: 'Sukha Phoenix',
        promise: 'Meet your inner spark',
        summary: 'Connected mouth breathing in three rounds, each followed by a quiet hold you end yourself.',
        about: 'Three rounds of connected mouth breathing. Each ends with a pause after breathing out. Tap or '
            + 'press Space when you breathe in to start the recovery breath.',
        intensity: 'Strongest',
        style: 'Mouth breathing',
    },
});

/** Each session's optional intentions; each is spoken from the line intentions/<session>_<id>. */
export const SUKHA_INTENTIONS = {
    FIRST: [
        { id: 'arrive', icon: 'breath', label: 'Just arrive' },
        { id: 'calm', icon: 'wave', label: 'Find calm' },
        { id: 'slow', icon: 'leaf', label: 'Slow down' },
        { id: 'notice', icon: 'star', label: 'Notice my breath' },
    ],
    TIDE: [
        { id: 'calm', icon: 'wave', label: 'Find calm' },
        { id: 'steady', icon: 'balance', label: 'Feel steady' },
        { id: 'release', icon: 'cloud', label: 'Let it wash away' },
        { id: 'present', icon: 'star', label: 'Be here' },
    ],
    ROOTS: [
        { id: 'ground', icon: 'tree', label: 'Ground myself' },
        { id: 'settle', icon: 'leaf', label: 'Settle down' },
        { id: 'strength', icon: 'shield', label: 'Feel my strength' },
        { id: 'home', icon: 'flower', label: 'Feel at home' },
    ],
    UNWIND: [
        { id: 'unwind', icon: 'leaf', label: 'Unwind' },
        { id: 'release', icon: 'cloud', label: 'Let the day go' },
        { id: 'soften', icon: 'flower', label: 'Soften' },
        { id: 'night', icon: 'moon', label: 'Get ready for the night' },
    ],
    SUNRISE: [
        { id: 'wake', icon: 'sun', label: 'Wake up gently' },
        { id: 'energy', icon: 'bolt', label: 'Find my energy' },
        { id: 'clear', icon: 'gem', label: 'Clear my head' },
        { id: 'gratitude', icon: 'flame', label: 'Greet the day' },
    ],
    BASE: [
        { id: 'calm', icon: 'wave', label: 'Find calm' },
        { id: 'focus', icon: 'target', label: 'Find focus' },
        { id: 'ground', icon: 'tree', label: 'Ground myself' },
        { id: 'breathe', icon: 'breath', label: 'Just breathe' },
    ],
    ELIXIR: [
        { id: 'fully', icon: 'breath', label: 'Breathe fully' },
        { id: 'release', icon: 'flame', label: 'Release and let go' },
        { id: 'curious', icon: 'star', label: 'Stay curious' },
        { id: 'gently', icon: 'leaf', label: 'Go gently' },
    ],
    REST: [
        { id: 'sleep', icon: 'moon', label: 'Prepare for sleep' },
        { id: 'unwind', icon: 'leaf', label: 'Unwind' },
        { id: 'restore', icon: 'flower', label: 'Restore' },
        { id: 'peace', icon: 'cloud', label: 'Find peace' },
    ],
    FLOW: [
        { id: 'balance', icon: 'balance', label: 'Find balance' },
        { id: 'clarity', icon: 'gem', label: 'Gain clarity' },
        { id: 'presence', icon: 'star', label: 'Be present' },
        { id: 'rhythm', icon: 'note', label: 'Find rhythm' },
    ],
};
const STAGE_NAMES = {
    grounding: 'Arrive', active: 'Breathe', retention: 'Hold', carry: 'On your own', recovery: 'Recover', integration: 'Rest',
};
const COUNTDOWN = [
    ['3', 'Settle in'],
    ['2', 'Soften your shoulders'],
    ['1', 'Breathe naturally'],
    ['Begin', 'Follow the voice and the light'],
];
const PREFS_KEY = 'serenity.sukhaPrefs';
/** Where the preferences lived before the sessions were renamed (2026-11-03). */
const LEGACY_PREFS_KEY = 'serenity.halePrefs';
const DEFAULT_PREFS = Object.freeze({
    voice: true, sounds: true, vibration: true, safetyAcknowledged: false,
});
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** The live strip's End asks for a second press within this window. */
const END_CONFIRM_MS = 4000;
/** The primary action's keycaps; the body's input class shows the key or the button. */
const KEY_HINTS = '<kbd class="sb-kbd" data-key aria-hidden="true">Enter</kbd>'
    + '<kbd class="sb-kbd" data-pad aria-hidden="true">A</kbd>';

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function formatClock(seconds) {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

function storage() {
    try {
        return window.localStorage || null;
    } catch {
        return null;
    }
}

function readPrefs() {
    try {
        const saved = JSON.parse(storage()?.getItem(PREFS_KEY) || storage()?.getItem(LEGACY_PREFS_KEY) || 'null');
        const prefs = { ...DEFAULT_PREFS, ...(saved && typeof saved === 'object' ? saved : {}) };
        // A hold always ends when you breathe in: the old choice of timed holds is dropped.
        delete prefs.openHolds;
        return prefs;
    } catch {
        return { ...DEFAULT_PREFS };
    }
}

const secondsOf = (phase) => {
    const seconds = phase.type === 'active'
        ? (phase.pattern || []).reduce((sum, part) => sum + part, 0) * phase.breaths : phase.duration;
    return Number.isFinite(seconds) ? seconds : 0;
};

const worldOf = (sessionId, phase) => {
    const worlds = SESSION_WORLDS[sessionId] || SESSION_WORLDS.BASE;
    const choice = worlds[phase.type] || worlds.grounding;
    return Array.isArray(choice) ? choice[Math.max(0, (phase.round || 1) - 1) % choice.length] : choice;
};

export class SessionsTab {
    constructor(hub, sessionManager) {
        this.hub = hub;
        this.preview = new VoicePreview();
        this.sessionManager = sessionManager;
        this.practiceRecorder = createPracticeRecorder(storage);
        this.container = hub.panel.querySelector('#tab-sessions');
        this.active = false;
        this.destroyed = false;
        this.pendingSessionId = null;
        this.selectedIntention = null;
        this.savedPrefs = readPrefs();
        this.voiceGuidance = this.prefs.voice;
        this.step = null;
        this.focusReturn = null;
        this.activeSessionData = null;
        this.completedSession = null;
        this.countdownGeneration = 0;
        this.sessionGeneration = 0;
        this.pendingTimers = new Map();
        this.endArmed = null;
        this.abortController = new AbortController();
        /** Which sessions you have found (breath-collection.js): the others are shown, locked. */
        this.collection = hub.serenityMode?.deps?.breathCollection || getBreathCollection();
        this.render();
        this.renderFlow();
        this.setupEventListeners();
        this.unsubscribeCollection = this.collection.subscribe((event) => {
            if (event?.opened?.sessions?.length) this.render();
        });
    }

    // ── Session facts ───────────────────────────────────────────────────────

    /** Everything the catalogue and the preparation screen say about a session. */
    getSessionDetails(sessionId) {
        const info = SUKHA_SESSIONS[sessionId];
        if (!info) return null;
        const phases = this.sessionManager?.SESSIONS?.[sessionId]?.phases || [];
        const total = phases.reduce((sum, phase) => sum + secondsOf(phase), 0);
        const rounds = this.sessionManager?.SESSIONS?.[sessionId]?.totalRounds || 3;
        const worlds = SESSION_WORLDS[sessionId] || SESSION_WORLDS.BASE;
        // A hold after a round (always yours to end), as against a pause inside a rhythm.
        const hasHolds = phases.some((phase) => phase.type === 'retention');
        const carry = phases.filter((phase) => phase.type === 'carry');
        const paced = phases.filter((phase) => phase.pattern && phase.type !== 'carry');
        // A pause of a second or two between breaths is part of the rhythm, not a hold.
        const longestPause = Math.max(0, ...paced.map(({ pattern }) => Math.max(pattern[1] || 0, pattern[3] || 0)));
        let feature = longestPause ? 'Brief pauses' : 'No breath holds';
        if (hasHolds) feature = 'Holds at your pace';
        // Holds inside the rhythm itself (a square's sides, the seven of four-seven-eight).
        else if (longestPause > 2) feature = `Short holds, up to ${longestPause} sec`;
        return {
            ...info,
            id: sessionId,
            // Holds or fast breathing: the safety note is read before the first one.
            strong: isStrongSession(phases),
            seconds: total,
            duration: `${Math.max(1, Math.ceil(total / 60))} min`,
            rounds,
            hasHolds,
            feature,
            breaths: phases.filter((phase) => phase.type === 'active').reduce((sum, phase) => sum + (phase.breaths || 0), 0),
            carrySeconds: carry.reduce((sum, phase) => sum + secondsOf(phase), 0),
            longestOutBreath: Math.max(0, ...paced.map((phase) => phase.pattern[2] || 0)),
            // The world the session opens with on the path (breath-collection.js), else its first round's.
            featured: worlds.featured || (Array.isArray(worlds.active) ? worlds.active[0] : worlds.active),
            poster: breathPosterUrl(worlds.featured || (Array.isArray(worlds.active) ? worlds.active[0] : worlds.active)),
            stages: phases.map((phase) => ({
                type: phase.type,
                round: phase.round || 0,
                seconds: secondsOf(phase),
                breaths: phase.breaths || 0,
                world: worldOf(sessionId, phase),
                pattern: phase.pattern,
                // An arrival without a rhythm of its own is breathed at your own pace.
                paced: Boolean(phase.pattern),
            })),
        };
    }

    // ── Catalogue (inside the Hub) ──────────────────────────────────────────

    render() {
        if (!this.container) return;
        const cards = Object.keys(SUKHA_SESSIONS).map((sessionId) => {
            const info = this.getSessionDetails(sessionId);
            const status = this.collection.status('sessions', sessionId);
            const begin = status.open ? `<button type="button" class="sb-btn sukha-card__begin" data-session="${sessionId}">
                        Begin ${escapeHtml(info.name)} ${csIcon('chevron', 16)}
                    </button>` : `<button type="button" class="sukha-card__locked" data-session="${sessionId}"
                        aria-label="Discover ${escapeHtml(info.name)}. ${escapeHtml(status.requirement?.label || 'Not found yet')}">
                        ${THEME_LOCK_ICON}<span>${escapeHtml(status.requirement?.label || 'Not found yet')}</span></button>`;
            return `<article class="sukha-card${status.open ? '' : ' is-locked'}${status.isNew ? ' is-new' : ''}" data-session="${sessionId}">
                <div class="sukha-card__art" style="background-image:url('${info.poster}')" aria-hidden="true">
                    ${status.isNew ? '<span class="sukha-card__new">New</span>' : ''}
                </div>
                <div class="sukha-card__body">
                    <h3>${escapeHtml(info.name.replace(/^Sukha /, ''))}</h3>
                    <p class="sukha-card__promise">${escapeHtml(info.promise)}</p>
                    <span class="sukha-card__tag">${info.hasHolds ? 'About ' : ''}${info.duration} · ${escapeHtml(info.intensity)}</span>
                    <p class="sukha-card__mine" data-mine="${sessionId}" hidden></p>
                    ${begin}
                </div>
            </article>`;
        }).join('');
        this.container.innerHTML = `
            <div class="sukha hub-composition">
                <section class="hub-lead sukha-portrait" aria-label="Session details"></section>
                <div class="hub-library">
                <header class="sukha__intro">
                    <h2>Guided journeys</h2>
                    <p>Start with First Breath. Practice or explore Odyssey to find more sessions.</p>
                </header>
                <section class="sukha__practice" aria-label="Your practice" hidden></section>
                <section class="sukha__live" hidden aria-live="polite">
                    <div>
                        <span class="sb-eyebrow sukha__eyebrow">Session in progress · paused while the Hub is open</span>
                        <p class="sukha__live-name"></p>
                    </div>
                    <button type="button" class="sb-btn sb-btn--primary sukha__return">Return to session</button>
                    <button type="button" class="sb-btn sb-btn--quiet sukha__end">End session</button>
                </section>
                <div class="sukha__grid">${cards}</div>
                <p class="sukha__note">${csIcon('breath', 14)} Fast breathing and breath holds are strong practice.
                    Sit or lie down, never practise in or near water or while driving, and slow down or stop if
                    you feel dizzy or tingling.</p>
                </div>
            </div>`;
        this.featureSession(this.featuredId || 'FIRST');
        this.renderPractice();
    }

    featureSession(id) {
        const portrait = this.container?.querySelector('.sukha-portrait');
        const info = this.getSessionDetails(id);
        if (!portrait || !info) return;
        this.featuredId = id;
        const status = this.collection.status('sessions', id);
        const action = status.open
            ? `<button class="sb-btn sb-btn--primary sukha-card__begin" type="button" data-session="${id}"
                    ${this.sessionRunning ? 'disabled' : ''}>Prepare session ${csIcon('chevron', 16)}</button>`
            : `<p class="sukha-portrait__lock">${THEME_LOCK_ICON}${escapeHtml(status.requirement?.label || 'Not found yet')}</p>`;
        portrait.innerHTML = `
            <span class="sb-eyebrow">${escapeHtml(info.intensity)} · ${escapeHtml(info.style)}</span>
            <h3>${escapeHtml(info.name.replace(/^Sukha /, ''))}</h3>
            <p>${escapeHtml(info.summary)}</p>
            ${journeyLine(info.stages)}
            <p class="sukha-facts">${csIcon('clock', 16)} ${info.hasHolds ? 'About ' : ''}${info.duration}
                · ${info.rounds} rounds · ${escapeHtml(info.feature)}</p>
            ${action}`;
        this.hub?.scenery?.remember('sessions', info.poster);
        this.container.querySelectorAll('.sukha-card').forEach((row) => {
            row.classList.toggle('is-featured', row.dataset.session === id);
        });
    }

    /** Your practice: streak, this week, totals, and each session's own line. */
    renderPractice() {
        if (!this.container) return;
        const section = this.container.querySelector('.sukha__practice');
        if (!section) return;
        const summary = summarizePractice(readPracticeLog(storage()));
        section.hidden = !summary.hasHistory;
        Object.keys(SUKHA_SESSIONS).forEach((sessionId) => {
            const line = this.container.querySelector(`[data-mine="${sessionId}"]`);
            if (!line) return;
            const mine = summary.bySession[sessionId];
            const parts = [];
            if (mine?.count) parts.push(`${mine.count} completed`);
            line.hidden = !parts.length;
            line.textContent = parts.length ? `You · ${parts.join(' · ')}` : '';
        });
        if (!summary.hasHistory) return;
        const last = SUKHA_SESSIONS[summary.last?.id]?.name;
        // The last of the seven days is today: practised today, it carries the keystone.
        const week = summary.week.map((day, index) => {
            const date = new Date(day.start);
            const classes = [day.practised ? 'is-practised' : '', index === summary.week.length - 1 ? 'is-today' : '']
                .filter(Boolean).join(' ');
            return `<li class="${classes}" title="${date.toDateString()}"><i></i><span>${WEEKDAYS[date.getDay()]}</span></li>`;
        }).join('');
        const streak = `<b>${summary.streak}</b><span>${summary.streak === 1 ? 'day' : 'days in a row'}</span>`;
        const totals = [
            `${summary.completed} ${summary.completed === 1 ? 'session' : 'sessions'} completed`,
            `${formatPracticeTime(summary.seconds)} of practice`,
            last ? `last: ${last}` : '',
        ].filter(Boolean).join(' · ');
        section.innerHTML = `
            <div class="sukha__streak">${csIcon('flame', 18)}<p>${streak}</p></div>
            <ol class="sukha__week" aria-label="The last seven days">${week}</ol>
            <p class="sukha__totals">${totals}</p>`;
    }

    // ── The full-screen flow ────────────────────────────────────────────────

    renderFlow() {
        const flow = document.createElement('div');
        flow.className = 'sukha-flow serenity-hub';
        flow.hidden = true;
        flow.setAttribute('role', 'dialog');
        flow.setAttribute('aria-modal', 'true');
        flow.setAttribute('aria-labelledby', 'sukha-flow-title');
        // Desktop browsers expose vibrate() too, and it does nothing there: offer it on touch only.
        const canVibrate = Boolean(this.sessionManager?.chimes?.canVibrate)
            && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
        flow.innerHTML = `
            <div class="sukha-flow__art" aria-hidden="true"></div>
            <div class="sukha-flow__panel sukha-flow__panel--prepare" data-panel="prepare">
                <div class="sukha-flow__lead">
                    <button type="button" class="sb-btn sb-btn--quiet sukha-flow__back">
                        ${csIcon('chevron', 16, 'cs-icon--back')} All sessions</button>
                    <span class="sb-eyebrow sukha__eyebrow sukha-flow__facts"></span>
                    <h2 id="sukha-flow-title" class="sukha-flow__name"></h2>
                    <p class="sukha-flow__promise"></p>
                    <p class="sukha-flow__about"></p>
                    <details class="sukha-flow__journey">
                        <summary><span class="sukha-flow__outline"></span>${csIcon('chevron', 16)}</summary>
                        <div class="sukha-flow__track" aria-hidden="true"></div>
                        <ol class="sukha-flow__rounds" aria-label="How the session unfolds"></ol>
                    </details>
                </div>
                <div class="sukha-flow__setup">
                    <h3>Set an intention <small>optional</small></h3>
                    <div class="sukha-flow__intentions" role="group" aria-label="Choose an intention"></div>
                    <div class="sukha-flow__options" role="group" aria-label="Guidance">
                        <div class="sukha-flow__listen">
                            <label class="sukha-flow__switch">
                                <input type="checkbox" class="sb-toggle sukha-flow__voice" checked>
                                <span>Voice guidance <small>The guide's voice is AI-generated.</small></span>
                            </label>
                            ${PREVIEW_BUTTON}
                        </div>
                        <label class="sukha-flow__switch">
                            <input type="checkbox" class="sb-toggle sukha-flow__sounds" checked>
                            <span>Bells <small>Soft tones still mark each breath.</small></span>
                        </label>
                        <label class="sukha-flow__switch" ${canVibrate ? '' : 'hidden'}>
                            <input type="checkbox" class="sb-toggle sukha-flow__vibration" checked>
                            <span>Gentle vibration</span>
                        </label>
                    </div>
                    <div class="sukha-flow__caution breath-note" hidden>
                        ${breathCautionMarkup({ icon: csIcon('shield', 15), closing: BREATH_WELLNESS_TEXT })}
                        <label class="sukha-flow__ack"><input type="checkbox"
                            class="sukha-flow__ack-input"><span>${BREATH_SAFETY_ACK}</span></label>
                    </div>
                    <p class="sukha-flow__safety">Sit or lie down comfortably.
                        Breathe at your own pace whenever you need to. ${BREATH_WELLNESS_TEXT}</p>
                    <button type="button" class="sb-btn sb-btn--primary sukha-flow__begin">
                        <span>Begin session</span>${KEY_HINTS}
                    </button>
                </div>
            </div>
            <div class="sukha-flow__panel sukha-flow__panel--countdown" data-panel="countdown" role="status" aria-live="polite" aria-atomic="true">
                <p class="sukha-flow__intent"></p>
                <div id="sukha-countdown-title" class="sukha-flow__number">3</div>
                <div class="sb-meter sukha-flow__beats" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
                <p class="sukha-flow__message"></p>
                <button type="button" class="sb-btn sb-btn--quiet sukha-flow__cancel">Back to preparation</button>
            </div>
            <div class="sukha-flow__panel sukha-flow__panel--complete" data-panel="complete">
                <span class="sb-eyebrow sukha__eyebrow">Session complete</span>
                <h2 id="sukha-result-title" class="sukha-flow__done-name"></h2>
                <dl class="sukha-flow__stats"></dl>
                <p class="sukha-flow__streak-line" hidden></p>
                <p class="sukha-flow__opened" hidden></p>
                <p class="sukha-flow__closing"></p>
                <div class="sukha-flow__actions">
                    <button type="button" class="sb-btn sb-btn--primary sukha-flow__finish">
                        <span>Done</span>${KEY_HINTS}
                    </button>
                    <button type="button" class="sb-btn sb-btn--quiet sukha-flow__again">Go again</button>
                </div>
            </div>`;
        document.body.appendChild(flow);
        this.flow = flow;
    }

    get flowOpen() { return Boolean(this.flow && !this.flow.hidden); }

    /** Your saved choices: voice, bells, vibration, and the safety note read once. */
    get prefs() { return this.savedPrefs || DEFAULT_PREFS; }

    /** The current safety note has been read (here or in the Breathing tab: breath-safety.js). */
    get safetyRead() { return isBreathSafetyRead(storage()); }

    /**
     * True from Begin until the result is dismissed. The guide stops a moment before the
     * result appears; without this the game behind would resume in that gap.
     */
    get holdsScreen() { return this.flowOpen || this.sessionRunning === true; }

    showStep(step) {
        this.step = step;
        const { flow } = this;
        if (!flow) return;
        flow.dataset.step = step || '';
        flow.hidden = !step;
        const title = {
            prepare: 'sukha-flow-title',
            countdown: 'sukha-countdown-title',
            complete: 'sukha-result-title',
        };
        if (step) flow.setAttribute('aria-labelledby', title[step]);
        flow.scrollTop = 0;
        flow.querySelectorAll('[data-panel]').forEach((panel) => { panel.hidden = panel.dataset.panel !== step; });
        if (step) this.scheduleUI(() => flow.classList.add('is-open'), 20);
        else flow.classList.remove('is-open');
    }

    listen(target, type, handler, options = {}) {
        target?.addEventListener?.(type, handler, { ...options, signal: this.abortController.signal });
    }

    setupEventListeners() {
        if (!this.container) return;
        this.listen(this.container, 'click', (event) => {
            const locked = event.target.closest?.('.sukha-card__locked');
            if (locked) {
                this.featureSession(locked.dataset.session);
                this.container.querySelector('.sukha-portrait')?.scrollIntoView?.({ block: 'nearest' });
                return;
            }
            const begin = event.target.closest?.('.sukha-card__begin');
            if (begin) this.showPrepScreen(begin.dataset.session);
            else if (event.target.closest?.('.sukha__return')) this.hub.hide();
            else if (event.target.closest?.('.sukha__end')) this.requestEndFromHub();
        });
        // Native activation must not also reach a mode's global Space/Enter shortcuts.
        const reveal = (event) => {
            const row = event.target.closest?.('.sukha-card');
            if (row && this.featuredId !== row.dataset.session && !this.sessionRunning) {
                this.featureSession(row.dataset.session);
            }
        };
        this.listen(this.container, 'focusin', reveal);
        this.listen(this.container, 'pointerover', (event) => {
            if (event.pointerType === 'mouse' && !this.hub.panel?.classList.contains('is-scrolling')) reveal(event);
        });
        const keepKeys = (event) => {
            if ((event.key === ' ' || event.key === 'Enter') && event.target.closest?.('button, input, summary')) {
                event.stopPropagation();
            }
        };
        this.listen(this.container, 'keydown', keepKeys);
        this.listen(this.flow, 'keydown', (event) => {
            keepKeys(event);
            this.handleFlowKey(event);
        });
        this.listen(this.flow, 'click', (event) => {
            const { target } = event;
            const intention = target.closest?.('.sukha-flow__intention');
            const preview = target.closest?.('.guide-preview');
            if (preview) {
                this.sessionManager?.audioManager?.stopPlayback();
                const clip = this.sessionManager.SESSIONS[this.pendingSessionId].phases[0].audio.sessionIntro;
                this.preview.toggle(preview, clip);
            } else if (intention) this.selectIntention(intention.dataset.intention, this.pendingSessionId);
            else if (target.closest?.('.sukha-flow__back')) this.hidePrepScreen();
            else if (target.closest?.('.sukha-flow__begin')) this.beginFromPrep();
            else if (target.closest?.('.sukha-flow__cancel')) this.showPrepScreen(this.pendingSessionId);
            else if (target.closest?.('.sukha-flow__finish')) this.closeCompletion();
            else if (target.closest?.('.sukha-flow__again')) this.showPrepScreen(this.completedSession?.sessionId);
        });
        const toggle = (selector, key, apply) => this.listen(this.flow.querySelector(selector), 'change', (event) => {
            this.savePrefs({ [key]: Boolean(event.target.checked) });
            apply?.(Boolean(event.target.checked));
        });
        toggle('.sukha-flow__voice', 'voice', (on) => {
            this.preview.stop();
            this.voiceGuidance = on;
            this.sessionManager?.audioManager?.setEnabled(on);
        });
        toggle('.sukha-flow__sounds', 'sounds');
        toggle('.sukha-flow__vibration', 'vibration');
        toggle('.sukha-flow__ack-input', 'safetyAcknowledged', (read) => {
            setBreathSafetyRead(read, storage());
            this.updateBegin();
        });
        this.listen(window, 'pagehide', this.practiceRecorder.flush);
        this.listen(document, 'visibilitychange', () => {
            this.practiceRecorder.flush();
            if (document.hidden && this.step === 'prepare') this.stopPreviews();
            if (document.hidden && this.step === 'countdown') this.back();
        });
        // The Hub over a running session holds it; closing the Hub lets it continue.
        this.listen(window, 'serenityHubVisibilityChange', (event) => {
            if (!this.sessionRunning || !this.sessionManager?.activeSession) return;
            if (event.detail?.visible) this.sessionManager.suspend?.('hub');
            else this.sessionManager.unsuspend?.('hub');
        });
    }

    savePrefs(changes) {
        this.savedPrefs = { ...this.prefs, ...changes };
        try {
            storage()?.setItem(PREFS_KEY, JSON.stringify(this.savedPrefs));
            storage()?.removeItem?.(LEGACY_PREFS_KEY);
        } catch { /* private browsing: the choice holds for this visit */ }
    }

    handleFlowKey(event) {
        if (!this.flowOpen) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.back();
        } else if (event.key === 'Tab') {
            const panel = this.flow.querySelector(`[data-panel="${this.step}"]`);
            const controls = [...(panel?.querySelectorAll('button:not(:disabled), input, summary') || [])]
                .filter((node) => !node.closest('[hidden]'));
            if (!controls.length) return;
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }
    }

    /** One step back: countdown → preparation → catalogue; a result closes. */
    back() {
        if (this.step === 'countdown') this.showPrepScreen(this.pendingSessionId);
        else if (this.step === 'prepare') this.hidePrepScreen();
        else if (this.step === 'complete') this.closeCompletion();
    }

    /** A gamepad's A inside the flow: press whatever has focus (Begin, Cancel, Done). */
    primaryAction() {
        if (!this.flowOpen) return false;
        const focused = document.activeElement;
        const panel = this.flow.querySelector(`[data-panel="${this.step}"]`);
        const target = focused && panel?.contains?.(focused) ? focused : panel?.querySelector('.sukha-flow__begin, .sukha-flow__finish, .sukha-flow__cancel');
        if (!target || target.disabled) return true;
        target.click?.();
        return true;
    }

    scheduleUI(callback, delay) {
        const timer = setTimeout(() => {
            this.pendingTimers.delete(timer);
            if (!this.destroyed) callback();
        }, delay);
        this.pendingTimers.set(timer, null);
        return timer;
    }

    waitForCountdown(delay) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                this.pendingTimers.delete(timer);
                resolve(true);
            }, delay);
            this.pendingTimers.set(timer, resolve);
        });
    }

    cancelPendingUI() {
        this.countdownGeneration += 1;
        this.pendingTimers.forEach((resolve, timer) => {
            clearTimeout(timer);
            resolve?.(false);
        });
        this.pendingTimers.clear();
        this.endArmed = null;
    }

    /** The journey, stage by stage, with the world each one is set in. */
    renderJourney(sessionId) {
        const info = this.getSessionDetails(sessionId);
        if (!info || !this.flow) return;
        const { flow } = this;
        const thumbs = (stages) => `<span class="sukha-flow__worlds" aria-hidden="true">${stages.map((stage) => (
            `<i style="background-image:url('${breathPosterUrl(stage.world)}')" title="${escapeHtml(getBreathWorld(stage.world).name)}"></i>`
        )).join('')}</span>`;
        // A hold has no length to show: it is over when you breathe in.
        const length = (stage) => (stage.type === 'retention' ? 'at your own pace' : formatClock(stage.seconds));
        flow.querySelector('.sukha-flow__track').innerHTML = info.stages.map((stage) => {
            const title = `${STAGE_NAMES[stage.type]} · ${length(stage)}`;
            return `<i data-type="${stage.type}" style="flex-grow:${Math.max(stage.seconds, 1)}" title="${title}"></i>`;
        }).join('');
        const arrive = info.stages.find((stage) => stage.type === 'grounding');
        const rest = info.stages.find((stage) => stage.type === 'integration');
        const place = (stage) => {
            if (!stage) return '';
            const steps = ['in', 'hold', 'out', 'rest'];
            const rhythm = stage.pattern?.map((seconds, i) => {
                if (!seconds) return '';
                const step = (i === 1 || i === 3) && seconds <= 2 ? 'pause' : steps[i];
                return `${seconds}s ${step}`;
            }).filter(Boolean).join(' · ');
            const name = escapeHtml(getBreathWorld(stage.world).name);
            return `<span class="sukha-flow__place">${name}${rhythm ? ` <small>${rhythm}</small>` : ''}</span>`;
        };
        const row = (stages, label, detail) => (
            `<li>${thumbs(stages)}${place(stages[0])}<b>${label}</b> ${detail}</li>`
        );
        const rounds = [];
        for (let round = 1; round <= info.rounds; round++) {
            const stages = info.stages.filter((stage) => stage.round === round);
            const breathe = stages.find((stage) => stage.type === 'active');
            const hold = stages.find((stage) => stage.type === 'retention');
            const carry = stages.find((stage) => stage.type === 'carry');
            let still = '';
            if (hold) still = ' · hold at your own pace';
            else if (carry) still = ` · ${formatClock(carry.seconds)} on your own`;
            const shown = stages.filter((stage) => stage.type !== 'recovery');
            // Only a round that ends in a recovery breath says so (the beginner rounds do not).
            const recovery = stages.some((stage) => stage.type === 'recovery');
            let after = '';
            if (recovery) after = carry ? ' · reset' : ' · recover';
            const breaths = breathe ? `${breathe.breaths} breaths` : '';
            rounds.push(row(shown, `Round ${round}`, breaths + still + after));
        }
        const pace = arrive?.paced ? 'of slow breathing' : 'at your own pace';
        flow.querySelector('.sukha-flow__rounds').innerHTML = [
            arrive ? row([arrive], 'Arrive', `${formatClock(arrive.seconds)} ${pace}`) : '',
            ...rounds,
            rest ? row([rest], 'Rest', `${formatClock(rest.seconds)} of natural breath`) : '',
        ].join('');
    }

    /** Begin is ready unless a strong session still needs its one-time safety note read. */
    updateBegin() {
        const info = this.getSessionDetails(this.pendingSessionId);
        if (!info || !this.flow) return;
        const caution = info.strong && !this.safetyRead;
        const begin = this.flow.querySelector('.sukha-flow__begin');
        begin.disabled = false;
        if (caution) {
            const read = Boolean(this.flow.querySelector('.sukha-flow__ack-input').checked);
            begin.disabled = !read;
        }
    }

    stopPreviews() {
        this.preview.stop();
        if (!this.sessionManager?.activeSession) this.sessionManager?.audioManager?.stopPlayback();
    }

    /** Open the preparation screen for a session. */
    showPrepScreen(sessionId) {
        if (this.destroyed || (this.sessionRunning && this.sessionManager?.activeSession)) return;
        const info = this.getSessionDetails(sessionId);
        // A session you have not found yet is shown in the catalogue, not begun.
        if (!info || !this.collection.isSessionOpen(sessionId)) return;
        this.collection.markSeen('sessions', sessionId);
        this.cancelPendingUI();
        this.stopPreviews();
        const returning = this.step === 'countdown' && this.pendingSessionId === sessionId;
        this.pendingSessionId = sessionId;
        if (!returning) this.selectedIntention = null;
        this.completedSession = null;
        this.focusReturn = this.container?.querySelector(`.sukha-card__begin[data-session="${sessionId}"]`) || null;
        const { flow } = this;
        flow.dataset.session = sessionId;
        flow.querySelector('.sukha-flow__art').style.backgroundImage = `url('${info.poster}')`;
        const time = info.hasHolds ? `About ${info.duration}` : info.duration;
        flow.querySelector('.sukha-flow__facts').textContent = `${time} · ${info.intensity} · ${info.style}`;
        flow.querySelector('.sukha-flow__name').textContent = info.name;
        const outline = flow.querySelector('.sukha-flow__journey');
        if (!returning) outline.open = !window.matchMedia?.('(max-width: 760px)')?.matches;
        const summary = `${info.rounds} rounds · ${info.breaths} guided breaths`;
        flow.querySelector('.sukha-flow__outline').textContent = summary;
        flow.querySelector('.sukha-flow__promise').textContent = info.promise;
        flow.querySelector('.sukha-flow__about').textContent = info.about;
        this.renderJourney(sessionId);
        flow.querySelector('.sukha-flow__intentions').innerHTML = (SUKHA_INTENTIONS[sessionId] || []).map((intent) => `
            <button type="button" class="sukha-flow__intention" data-intention="${intent.id}" aria-pressed="false">
                ${csIcon(intent.icon, 18)}<span>${escapeHtml(intent.label)}</span>
            </button>`).join('');
        flow.querySelector('.sukha-flow__voice').checked = this.voiceGuidance;
        flow.querySelector('.sukha-flow__sounds').checked = this.prefs.sounds !== false;
        flow.querySelector('.sukha-flow__vibration').checked = this.prefs.vibration !== false;
        const caution = flow.querySelector('.sukha-flow__caution');
        caution.hidden = !info.strong;
        flow.querySelector('.sukha-flow__ack').hidden = this.safetyRead;
        flow.querySelector('.sukha-flow__ack-input').checked = this.safetyRead;
        flow.querySelector('.sukha-flow__safety').hidden = info.strong;
        const begin = flow.querySelector('.sukha-flow__begin');
        this.renderIntention(info);
        this.updateBegin();
        this.showStep('prepare');
        // A solo practice would otherwise continue speaking beneath the preparation screen.
        const guide = this.sessionManager?.indicator;
        if (guide?.isActive && !guide.isExternallyControlled) guide.stop();
        // Fetch the breathing stage's code while you read (no GPU work until you begin).
        this.sessionManager?.indicator?.preloadStage?.();
        // The flow is its own surface: the Hub steps aside but keeps holding gameplay.
        this.hub.hide();
        // Keep focus on a visible control. A safety acknowledgement may be a page below us.
        this.scheduleUI(() => {
            const target = begin.disabled || begin.getBoundingClientRect?.().bottom > window.innerHeight
                ? flow.querySelector('.sukha-flow__back') : begin;
            target.focus?.({ preventScroll: true });
        }, 30);
    }

    /** Leave the flow and return to the catalogue. */
    hidePrepScreen() {
        if (!this.flowOpen && !this.pendingSessionId) return;
        this.cancelPendingUI();
        this.stopPreviews();
        this.showStep(null);
        this.pendingSessionId = null;
        this.selectedIntention = null;
        this.hub.switchTab?.('sessions');
        this.hub.show?.();
        this.focusReturn?.focus?.({ preventScroll: true });
    }

    selectIntention(intentionId, sessionId) {
        const intention = (SUKHA_INTENTIONS[sessionId] || []).find((item) => item.id === intentionId);
        if (!intention) return;
        // Choosing the same intention again clears it: it was always optional.
        this.selectedIntention = this.selectedIntention?.id === intentionId ? null : intention;
        this.stopPreviews();
        if (this.selectedIntention && this.voiceGuidance) {
            this.sessionManager?.audioManager?.playVoice(this.intentionClip(sessionId, intentionId));
        }
        this.renderIntention(this.getSessionDetails(sessionId));
    }

    renderIntention(info) {
        this.flow.querySelectorAll('.sukha-flow__intention').forEach((button) => {
            const pressed = button.dataset.intention === this.selectedIntention?.id;
            button.setAttribute('aria-pressed', String(pressed));
            button.classList.toggle('is-selected', pressed);
        });
        this.flow.querySelector('.sukha-flow__begin').setAttribute('aria-label', this.selectedIntention
            ? `Begin ${info.name} with the intention “${this.selectedIntention.label}”`
            : `Begin ${info.name}. Intention optional.`);
    }

    intentionClip(sessionId, intentionId) {
        return `intentions/${String(sessionId).toLowerCase()}_${intentionId}`;
    }

    /** Begin, from a click: the moment the browser lets sound and vibration start. */
    beginFromPrep() {
        const begin = this.flow?.querySelector('.sukha-flow__begin');
        if (begin?.disabled) return;
        this.sessionManager?.chimes?.prime?.();
        this.startCountdown();
    }

    async startCountdown() {
        this.cancelPendingUI();
        const generation = this.countdownGeneration;
        const sessionId = this.pendingSessionId;
        if (!sessionId || !this.getSessionDetails(sessionId)) return;
        const { flow } = this;
        flow.querySelector('.sukha-flow__intent').textContent = this.selectedIntention
            ? `Your intention · ${this.selectedIntention.label}` : 'Nothing to achieve. Just be here.';
        this.stopPreviews();
        this.showStep('countdown');
        // The countdown is the world's time to compile: the session then opens on it, not on the
        // CSS orb while its shaders build.
        this.sessionManager?.prepareSession?.(sessionId);
        this.scheduleUI(() => flow.querySelector('.sukha-flow__cancel').focus?.({ preventScroll: true }), 30);
        const number = flow.querySelector('.sukha-flow__number');
        const message = flow.querySelector('.sukha-flow__message');
        const beats = Array.from(flow.querySelector('.sukha-flow__beats')?.children || []);
        for (let i = 0; i < COUNTDOWN.length; i++) {
            const last = i === COUNTDOWN.length - 1;
            number.textContent = COUNTDOWN[i][0];
            // One cell per beat; the current one is the keystone dropping into place.
            beats.forEach((cell, beat) => {
                cell.classList?.toggle('is-filled', beat < i);
                cell.classList?.toggle('is-current', beat === i);
            });
            message.textContent = last && !this.voiceGuidance ? 'Follow the light' : COUNTDOWN[i][1];
            number.classList.toggle('is-word', last);
            // Beats are sequential on purpose; cancellation settles the pending wait.
            // eslint-disable-next-line no-await-in-loop
            const elapsed = await this.waitForCountdown(last ? 900 : 1000);
            if (!elapsed || this.destroyed || generation !== this.countdownGeneration) return;
        }
        this.startSession(sessionId);
    }

    startSession(sessionId) {
        if (this.destroyed || !this.getSessionDetails(sessionId) || !this.collection.isSessionOpen(sessionId)) return;
        this.completedSession = null;
        this.sessionRunning = true;
        const generation = ++this.sessionGeneration;
        // Only an intention of this session: each one has its own spoken clip.
        const intention = (SUKHA_INTENTIONS[sessionId] || []).some((item) => item.id === this.selectedIntention?.id)
            ? this.selectedIntention : null;
        this.selectedIntention = intention;
        this.sessionManager.audioManager?.setEnabled(this.voiceGuidance);
        this.sessionManager.onEndRequested = () => this.stopSession();
        this.sessionManager.startSession(
            sessionId,
            (progress) => {
                // Ignore reports from a session that was replaced or ended.
                if (generation === this.sessionGeneration) this.updateLive(progress);
            },
            (stats) => {
                if (this.destroyed || generation !== this.sessionGeneration) return;
                this.activeSessionData = null;
                this.updateLive(null);
                this.hub.breathingTab?.refresh();
                this.showCompletionMessage({ ...stats, sessionId });
            },
            {
                intention: intention ? { ...intention, clip: this.intentionClip(sessionId, intention.id) } : null,
                sounds: this.prefs.sounds !== false,
                vibration: this.prefs.vibration !== false,
            },
        );
        // The session now owns the screen: both the flow and the Hub step aside.
        this.showStep(null);
        this.hub.hide();
    }

    /** The Hub's End asks for a second press: it is a long session to lose by accident. */
    requestEndFromHub() {
        const button = this.container?.querySelector('.sukha__end');
        if (this.endArmed) {
            clearTimeout(this.endArmed);
            this.pendingTimers.delete(this.endArmed);
            this.endArmed = null;
            if (button) button.textContent = 'End session';
            this.stopSession();
            return;
        }
        if (button) button.textContent = 'Press again to end';
        this.endArmed = this.scheduleUI(() => {
            this.endArmed = null;
            if (button) button.textContent = 'End session';
        }, END_CONFIRM_MS);
    }

    /** End the running session without a result (you chose to stop); the time still counts. */
    stopSession() {
        const practised = this.sessionManager.snapshot?.();
        this.sessionGeneration += 1;
        this.sessionRunning = false;
        this.cancelPendingUI();
        this.sessionManager.stopSession();
        if (practised && practised.totalDuration >= MIN_PRACTICE_SECONDS) {
            this.practiceRecorder.record({
                id: practised.sessionId,
                seconds: practised.totalDuration,
                completed: false,
                rounds: practised.rounds,
                breaths: practised.breaths,
                holds: practised.holds,
                intention: practised.intention,
            });
        }
        this.activeSessionData = null;
        this.updateLive(null);
        this.renderPractice();
        // The time counts: it may have opened the next world and session.
        announceBreathOpenings(this.collection.reconcile({ source: 'practice' }));
        this.hub.breathingTab?.refresh();
        this.hub.releaseGameplay?.();
    }

    /** Cancel every session surface without returning focus to the previous mode. */
    cancelForModeChange() {
        if (this.destroyed) return;
        this.practiceRecorder?.flush();
        this.sessionGeneration += 1;
        this.sessionRunning = false;
        this.cancelPendingUI();
        this.preview.stop();
        this.sessionManager.stopSession();
        this.activeSessionData = null;
        this.updateLive(null);
        this.showStep(null);
        this.pendingSessionId = null;
        this.selectedIntention = null;
        this.completedSession = null;
        this.focusReturn = null;
    }

    setActive(active) {
        this.active = Boolean(active) && !this.destroyed;
        if (this.active) {
            this.practiceRecorder.flush();
            // Open what the evidence now says (a chapter finished, practice), quietly.
            this.collection.reconcile({ silent: true });
            this.renderPractice();
            this.updateLive(this.activeSessionData);
        }
    }

    /** Keep the catalogue's "session in progress" strip current while the Hub is open. */
    updateLive(progress) {
        if (this.destroyed) return;
        this.activeSessionData = progress || null;
        if (!this.active || !this.container) return;
        const live = this.container.querySelector('.sukha__live');
        if (!live) return;
        const running = Boolean(progress && this.sessionManager?.activeSession);
        if (live.hidden === running) {
            live.hidden = !running;
            this.container.querySelectorAll('.sukha-card__begin').forEach((button) => { button.disabled = running; });
        }
        if (!running) return;
        const round = progress.round > 0 ? ` · Round ${progress.round} of ${progress.totalRounds}` : '';
        const text = `${progress.sessionName || 'Session'}${round} · ${STAGE_NAMES[progress.phase] || ''}`;
        const name = live.querySelector('.sukha__live-name');
        if (name.textContent !== text) name.textContent = text;
    }

    showCompletionMessage(stats) {
        if (this.destroyed || !this.flow) return;
        const info = this.getSessionDetails(stats.sessionId) || {};
        this.completedSession = stats;
        const holds = Array.isArray(stats.holds) ? stats.holds : [];
        const record = this.practiceRecorder.record({
            id: stats.sessionId,
            seconds: stats.totalDuration,
            completed: true,
            rounds: stats.rounds ?? info.rounds,
            breaths: stats.breaths ?? info.breaths,
            holds,
            intention: stats.intention ?? this.selectedIntention?.label ?? null,
        });
        const { flow } = this;
        flow.dataset.session = stats.sessionId || '';
        if (info.poster) flow.querySelector('.sukha-flow__art').style.backgroundImage = `url('${info.poster}')`;
        flow.querySelector('.sukha-flow__done-name').textContent = stats.sessionName || info.name || 'Sukha session';
        // Holds are never scored: the result counts them and shows no times (the practice log
        // keeps each one's seconds as a note of the sitting).
        const held = holds.filter((hold) => hold.seconds > 0).length;
        let last = ['None', 'Holds'];
        if (held) last = [held, 'Holds at your pace'];
        else if (info.carrySeconds) last = [formatClock(info.carrySeconds), 'On your own'];
        else if (info.longestOutBreath) last = [`${info.longestOutBreath} sec`, 'Longest out-breath'];
        flow.querySelector('.sukha-flow__stats').innerHTML = [
            [formatClock(stats.totalDuration), 'Time for yourself'],
            [stats.rounds ?? info.rounds ?? 3, 'Rounds'],
            [stats.breaths ?? info.breaths ?? 0, 'Guided breaths'],
            last,
        ].map(([value, label]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
        // A strong session is sat once, then left: its result offers Done alone.
        const again = flow.querySelector('.sukha-flow__again');
        again.hidden = info.strong === true;
        again.disabled = again.hidden;
        const summary = summarizePractice(record.log);
        const streak = flow.querySelector('.sukha-flow__streak-line');
        streak.hidden = !record.recorded;
        streak.textContent = record.recorded ? [
            summary.streak > 1 ? `${summary.streak} days in a row` : 'Practised today',
            `${summary.completed} ${summary.completed === 1 ? 'session' : 'sessions'}`,
            `${formatPracticeTime(summary.seconds)} of practice`,
        ].join(' · ') : '';
        // Practice opens the next world and session on the path: said here, where it was earned.
        const opened = describeOpenings(this.collection.reconcile({ source: 'practice' }));
        const openedLine = flow.querySelector('.sukha-flow__opened');
        openedLine.hidden = !opened;
        openedLine.innerHTML = opened
            ? `<span class="sukha-flow__opened-label">New</span> ${escapeHtml(opened.line)}, opened by your practice.` : '';
        const intention = this.selectedIntention?.label || stats.intention;
        const phases = this.sessionManager?.SESSIONS?.[stats.sessionId]?.phases;
        const sleep = phases?.some((phase) => phase.closing === 'sleep');
        const closing = sleep ? 'Stay as you are. There’s nothing more to do.' : 'Take your time coming back.';
        flow.querySelector('.sukha-flow__closing').textContent = intention
            ? `You chose “${intention}”. ${closing}` : closing;
        this.showStep('complete');
        this.scheduleUI(() => flow.querySelector('.sukha-flow__finish').focus?.({ preventScroll: true }), 30);
    }

    closeCompletion() {
        this.sessionRunning = false;
        this.showStep(null);
        this.completedSession = null;
        this.pendingSessionId = null;
        this.selectedIntention = null;
        this.renderPractice();
        this.hub.releaseGameplay?.();
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.practiceRecorder.flush();
        this.active = false;
        this.sessionRunning = false;
        this.sessionGeneration += 1;
        this.cancelPendingUI();
        this.stopPreviews();
        this.abortController.abort();
        this.unsubscribeCollection?.();
        if (this.sessionManager) this.sessionManager.onEndRequested = null;
        this.flow?.remove();
        this.flow = null;
        this.activeSessionData = null;
        this.completedSession = null;
        this.focusReturn = null;
        this.container = null;
    }
}
