/**
 * @fileoverview Settings Management for Serenity Blocks
 * Handles game settings, persistence to localStorage, and settings UI.
 * The Settings sheet is a Keystone sheet (public/styles/keystone-settings.css). In a game the
 * same modal is the pause: it opens on the breath plate and the sheet is one step in
 * (src/ui/pause-plate.js). Record: docs/MENU_UI_OVERHAUL_2026-10.md.
 */

import { DEFAULT_SETTINGS, GAME_MODES, resolveSoundSet } from '../core/constants.js';
import { isPreferenceId, sharedPreference } from '../core/cloud-preferences.js';
import { CONTROLLER_LAYOUT_VERSION, migrateSerenityPadLayout } from '../core/controller-layout.js';
import { eventBus, EVENTS } from '../events/event-bus.js';
import { readGamepads } from './gamepad-access.js';
import { normalizeCursorSettings } from './components/custom-cursor.js';
import { resolveThemeId } from '../themes/theme-registry.js';
import { randomThemeSeconds } from '../themes/random-theme-rotation.js';
import { resolveMusicTrackKey } from '../core/progression/theme-music-catalog.js';
import { resolveBreathWorldId } from './effects/breathing/breath-catalogue.js';
import { developerSurfacesEnabled } from './developer-surfaces.js';
import { findBoundAction, isBindableKey, normalizeBindingKey } from './binding-keys.js';
import { armTwoPressQuit, canQuitDesktop } from './desktop-quit.js';
import { mutedPlayers, onChatModerationChange, unmutePlayer } from './chat-moderation.js';
import { captureEndedRecently } from './binding-capture-settle.js';
import {
    closePauseView, isPausePlate, openPauseView, openSheetFromPlate, readPauseState, togglePauseFlow, writePausePlate,
} from './pause-plate.js';

/** Saved game modes the game has since renamed: Fault Lines became Stillfall (2026-10-18). */
const RENAMED_GAME_MODES = Object.freeze({ 'fault-lines': GAME_MODES.STILLFALL });

const DEFAULT_CONFIG = {
    gameMode: 'single',
    odysseyAutoContinue: true,
    dasDelay: 120,
    dasInterval: 40,
    softDropInterval: 50,
    musicTrack: DEFAULT_SETTINGS.musicTrack,
    soundSet: 'Zen',
    musicVolume: 1.0,
    sfxVolume: 1.0,
    backgroundMode: 'Level', // 'Level', 'Specific', 'Random'
    backgroundTheme: 'forest',
    themeLinkedMode: true,
    themeLinkedSfx: false,
    autoThemeChange: false,
    randomThemeInterval: 60,
    reducedMotion: false, // calmer board, HUD and world motion; the system preference also turns it on
    // Photosensitivity (ADR-0021): frame-wide flashes become a soft glow, lightning fires once,
    // strobes hold steady; the worlds keep moving. Read live through src/utils/photosensitivity.js.
    reduceFlashing: false,
    pieceLockRipple: true,
    pieceLockRippleColor: '#64c8ff',
    comboPopupEffect: true,
    lineClearEffects: true,
    backgroundComboEffects: true,
    customCursorEnabled: true,
    customCursorIntensity: 'standard',
    customCursorVisibilityPreset: 'standard',
    customCursorReducedMotion: 'system',
    tornadoThemeParams: {
        emissiveColor: '#ff8a3b',
        timeScale: 1.0,
        ribbonWidth: 1.0,
        parabolaStrength: 1.0,
        parabolaOffset: 0.35,
        parabolaAmplitude: 0.45,
        bloomStrength: 1.0,
        bloomRadius: 0.2,
    },
    // Tetromino Visual Settings
    themeBasedTetrominos: true, // Use theme-specific tetromino colors and effects
    controlScheme: 'Keyboard',
    gamepadEnabled: true,
    gamepadDeadzone: 0.25,
    // Display Settings (Phase 1)
    displayMode: 'windowed', // 'windowed' | 'fullscreen' | 'borderless'
    // Resolution is always auto - use renderScale for performance tuning
    renderScale: 1.0, // 0.5 | 0.75 | 1.0 | 1.25 - controls background theme render resolution
    vsyncEnabled: true,
    targetFrameRate: 60, // 30 | 60 | 120 | 144 | 240 | 0 (unlimited)
    effectQuality: 'High', // 'Minimal' | 'Low' | 'Medium' | 'High' | 'Ultra' | 'Extreme' | 'Custom'
    // Advanced Graphics Settings. Bloom, shadows, motion blur, particle and texture quality were
    // stored here with no switch and nothing reading them; removed 2026-12-05 (the tier sets them).
    enableAntialiasing: true,
    showFPSCounter: false,
    // Background Tab Behavior - throttle rendering when tab is hidden
    backgroundTabBehavior: 'reduce', // 'pause' | 'reduce' | 'continue'
    pauseOnFocusLoss: true, // pause a local run on alt-tab, minimize or pad loss (src/ui/focus-pause.js)
    onlineChat: true, // show players' chat in online lobbies, matches and results (src/ui/chat-moderation.js)
    publicMatchChat: false, // also in public matches, with players you don't know (the same module)
    keyBindings: {
        moveLeft: 'ArrowLeft',
        moveRight: 'ArrowRight',
        rotateRight: 'ArrowUp',
        rotateLeft: 'z',
        flip: 'a',
        softDrop: 'ArrowDown',
        hardDrop: 'Space',
    },
    player2KeyBindings: {
        moveLeft: 'a',
        moveRight: 'd',
        rotateRight: 'w',
        rotateLeft: 'q',
        flip: 'e',
        softDrop: 's',
        hardDrop: 'Shift',
    },
    serenityKeyBindings: { ...DEFAULT_SETTINGS.serenityKeyBindings },
    gamepadBindings: {
        moveLeft: 14, // D-pad Left
        moveRight: 15, // D-pad Right
        rotateRight: 0, // A Button
        rotateLeft: 3, // Y Button
        flip: 2, // X Button
        softDrop: 13, // D-pad Down
        hardDrop: 1, // B Button
        pause: 9, // Start Button
    },
    player2GamepadBindings: {
        moveLeft: 14, // D-pad Left
        moveRight: 15, // D-pad Right
        rotateRight: 0, // A Button
        rotateLeft: 3, // Y Button
        flip: 2, // X Button
        softDrop: 13, // D-pad Down
        hardDrop: 1, // B Button
        pause: 9, // Start Button
    },
    player3GamepadBindings: {
        moveLeft: 14,
        moveRight: 15,
        rotateRight: 0,
        rotateLeft: 3,
        flip: 2,
        softDrop: 13,
        hardDrop: 1,
        pause: 9,
    },
    player4GamepadBindings: {
        moveLeft: 14,
        moveRight: 15,
        rotateRight: 0,
        rotateLeft: 3,
        flip: 2,
        softDrop: 13,
        hardDrop: 1,
        pause: 9,
    },
    // View is the Hub's button in every mode (core/controller-layout.js).
    controllerLayoutVersion: CONTROLLER_LAYOUT_VERSION,
    serenityGamepadBindings: {
        toggleHub: 8, // View/Select: the Serenity Hub, in every mode
        toggleBreathing: 2, // X Button
        randomTheme: 10, // Left stick click
        toggleFullscreen: 11, // Right stick click
        previousTrack: 4, // Left bumper
        nextTrack: 5, // Right bumper
        volumeDown: 6, // Left trigger
        volumeUp: 7, // Right trigger
        toggleControlHints: 3, // Y Button
        openSettings: 9, // Start/Options
        previousBreathingTechnique: 12, // D-pad Up
        nextBreathingTechnique: 13, // D-pad Down
        confirmSelection: 0, // A Button
        closeHub: 1, // B Button
        navigateLeft: 14, // D-pad Left
        navigateRight: 15, // D-pad Right
    },
};

const KEYBOARD_BINDING_ACTIONS = [
    'moveLeft',
    'moveRight',
    'rotateRight',
    'rotateLeft',
    'flip',
    'softDrop',
    'hardDrop',
];

const SERENITY_KEYBOARD_BINDING_ACTIONS = [
    'toggleHub',
    'toggleBreathing',
    'cycleBreathingTechnique',
    'randomTheme',
    'toggleFullscreen',
    'toggleControlHints',
    'exitToMenu',
    'previousTheme',
    'nextTheme',
    'volumeUp',
    'volumeDown',
    'previousTrack',
    'nextTrack',
    'toggleMute',
    'toggleDrift',
    'toggleEffects',
];

const SERENITY_GAMEPAD_BINDING_ACTIONS = [
    'toggleHub',
    'toggleBreathing',
    'randomTheme',
    'toggleFullscreen',
    'previousTrack',
    'nextTrack',
    'volumeDown',
    'volumeUp',
    'toggleControlHints',
    'openSettings',
    'previousBreathingTechnique',
    'nextBreathingTechnique',
    'confirmSelection',
    'closeHub',
    'navigateLeft',
    'navigateRight',
];

// The checkboxes use truthiness while effects require a boolean.
// An unreadable incoming value must not switch off active protection.
function normalizeVisualSwitches(settings, previous) {
    let changed = false;
    for (const key of ['reduceFlashing', 'reducedMotion']) {
        const value = settings[key];
        if (typeof value === 'boolean') continue;
        if (value === 1 || value === 'true' || value === '1') settings[key] = true;
        else if (value === 0 || value === 'false' || value === '0') settings[key] = false;
        else settings[key] = previous[key] === true;
        changed = true;
    }
    return changed;
}

// Keep instant repeat (zero) and legacy millisecond values between slider steps.
const INPUT_TIMING_LIMITS = { dasDelay: 300, dasInterval: 100, softDropInterval: 100 };

function normalizeInputTimings(settings) {
    let changed = false;
    for (const [key, maximum] of Object.entries(INPUT_TIMING_LIMITS)) {
        const value = settings[key];
        if (value !== 0 && !(Number.isFinite(value) && value >= 1 && value <= maximum)) {
            settings[key] = DEFAULT_CONFIG[key];
            changed = true;
        }
    }
    return changed;
}

/**
 * Keep the first claim on each input, including a key claimed again by a
 * later default. Reserve the other actions' free defaults before assigning
 * displaced controls. All layouts have a distinct default for every action.
 */
function repairBindingConflicts(bindings, defaults, actions, preferred) {
    const used = new Set();
    const displaced = [];
    // During Cloud merge, locally edited actions have first claim. Leave
    // the usual default order untouched for every other settings path.
    const order = preferred?.length
        ? [...preferred, ...actions.filter((action) => !preferred.includes(action))]
        : actions;
    for (const action of order) {
        const input = bindings[action];
        if (used.has(input)) displaced.push(action);
        else used.add(input);
    }
    if (!displaced.length) return bindings;
    const remaining = [];
    for (const action of displaced) {
        const fallback = defaults[action];
        if (used.has(fallback)) remaining.push(action);
        else {
            bindings[action] = fallback;
            used.add(fallback);
        }
    }
    for (const action of remaining) {
        const available = actions.find((key) => !used.has(defaults[key]));
        bindings[action] = defaults[available];
        used.add(bindings[action]);
    }
    return bindings;
}

function sanitizeBindings(bindings, fallbackBindings, actions, preferred) {
    const sanitized = {};
    for (const action of actions) {
        const value = normalizeBindingKey(bindings?.[action]);
        sanitized[action] = isBindableKey(value) ? value : fallbackBindings[action];
    }
    return repairBindingConflicts(sanitized, fallbackBindings, actions, preferred);
}

const sanitizePlayer1KeyBindings = (bindings, preferred) => sanitizeBindings(
    bindings,
    DEFAULT_CONFIG.keyBindings,
    KEYBOARD_BINDING_ACTIONS,
    preferred,
);
const sanitizePlayer2KeyBindings = (bindings, preferred) => sanitizeBindings(
    bindings,
    DEFAULT_CONFIG.player2KeyBindings,
    KEYBOARD_BINDING_ACTIONS,
    preferred,
);
const sanitizeSerenityKeyBindings = (bindings, preferred) => sanitizeBindings(
    bindings,
    DEFAULT_CONFIG.serenityKeyBindings,
    SERENITY_KEYBOARD_BINDING_ACTIONS,
    preferred,
);

/** Standard-mapping buttons run 0-16; a few pads report a few more. */
const MAX_PAD_BUTTON = 31;

/** View, Menu and Home open and leave menus. */
const MENU_PAD_BUTTONS = new Set([8, 9, 16]);

function acceptsGameplayButton(action, index) {
    return (action === 'pause') === MENU_PAD_BUTTONS.has(index);
}

function sanitizeButtonBindings(bindings, fallbackBindings, actions, preferred) {
    const sanitized = {};
    for (const action of actions) {
        const value = bindings?.[action];
        const allowed = actions === SERENITY_GAMEPAD_BINDING_ACTIONS || acceptsGameplayButton(action, value);
        sanitized[action] = allowed && Number.isInteger(value) && value >= 0 && value <= MAX_PAD_BUTTON
            ? value
            : fallbackBindings[action];
    }
    return repairBindingConflicts(sanitized, fallbackBindings, actions, preferred);
}

const sanitizeSerenityGamepadBindings = (bindings, preferred) => sanitizeButtonBindings(
    bindings,
    DEFAULT_CONFIG.serenityGamepadBindings,
    SERENITY_GAMEPAD_BINDING_ACTIONS,
    preferred,
);

const GAMEPAD_BINDING_KEYS = [
    'gamepadBindings',
    'player2GamepadBindings',
    'player3GamepadBindings',
    'player4GamepadBindings',
];

const DEFAULT_GAMEPAD_BINDINGS = [
    DEFAULT_CONFIG.gamepadBindings,
    DEFAULT_CONFIG.player2GamepadBindings,
    DEFAULT_CONFIG.player3GamepadBindings,
    DEFAULT_CONFIG.player4GamepadBindings,
];

function applyCursorSettingDefaults(settings) {
    return {
        ...settings,
        ...normalizeCursorSettings(settings),
    };
}

const GAMEPAD_GAMEPLAY_ACTIONS = [...KEYBOARD_BINDING_ACTIONS, 'pause'];

const BINDING_SANITIZERS = {
    keyBindings: sanitizePlayer1KeyBindings,
    player2KeyBindings: sanitizePlayer2KeyBindings,
    serenityKeyBindings: sanitizeSerenityKeyBindings,
    serenityGamepadBindings: sanitizeSerenityGamepadBindings,
    ...Object.fromEntries(GAMEPAD_BINDING_KEYS.map((key, index) => [
        key,
        (bindings, preferred) => sanitizeButtonBindings(
            bindings,
            DEFAULT_GAMEPAD_BINDINGS[index],
            GAMEPAD_GAMEPLAY_ACTIONS,
            preferred,
        ),
    ])),
};

const COLLECTION_CHOICES = ['backgroundTheme', 'musicTrack'];

function validPendingPreference([key, value]) {
    if (!sharedPreference(key)) return false;
    if (value === true) return true;
    if (COLLECTION_CHOICES.includes(key)) return typeof value === 'string';
    return Object.hasOwn(BINDING_SANITIZERS, key) && Array.isArray(value)
        && value.length > 0 && value.length === new Set(value).size
        && value.every((action) => typeof action === 'string' && Object.hasOwn(DEFAULT_CONFIG[key], action));
}

// Only pending fields have revisions. A single layout can contain keys
// saved in several different batches, including before the last restart.
function pendingPaths(pending, fields = Object.keys(pending)) {
    const paths = [];
    for (const key of fields) {
        if (!Object.hasOwn(pending, key)) continue;
        const slots = pending[key];
        if (Array.isArray(slots)) {
            for (const action of slots) paths.push(`${key}.${action}`);
        } else {
            paths.push(key);
        }
    }
    return paths;
}

function pendingRevisions(pending, revisions, fields) {
    const edits = {};
    for (const path of pendingPaths(pending, fields)) {
        const id = revisions.get(path);
        if (isPreferenceId(id)) edits[path] = id;
    }
    return edits;
}

const CURSOR_SETTING_KEYS = [
    'customCursorEnabled', 'customCursorIntensity',
    'customCursorVisibilityPreset', 'customCursorReducedMotion',
];

// Settings contain scalar values and flat binding maps. Compare only changed
// fields without serializing unrelated controls on every slider input.
function settingValuesEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
}

function snapshotSettings(settings) {
    return Object.fromEntries(Object.entries(settings).map(([key, value]) => [
        key, value && typeof value === 'object' ? { ...value } : value,
    ]));
}

const captureSessions = new WeakMap();

// The tile whose capture just ended, so the press that finished it (a controller's
// A, read by menu navigation a frame later) cannot start a new capture at once.
let lastCapture = { element: null, at: 0 };

function noteCaptureEnded(element) {
    const now = Date.now();
    lastCapture = { element, at: now };
    const modal = typeof document !== 'undefined' ? document.getElementById?.('settings-modal') : null;
    modal?.setAttribute?.('data-capture-ended', String(now));
}

function captureJustEnded(element) {
    return lastCapture.element === element && captureEndedRecently(lastCapture.at);
}

const KEY_NAMES = {
    ' ': ['Space', 'Space'],
    Space: ['Space', 'Space'],
    ArrowLeft: ['\u2190', 'Left arrow'],
    ArrowRight: ['\u2192', 'Right arrow'],
    ArrowUp: ['\u2191', 'Up arrow'],
    ArrowDown: ['\u2193', 'Down arrow'],
    Escape: ['Esc', 'Escape'],
    Control: ['Ctrl', 'Control'],
    Backspace: ['\u232b', 'Backspace'],
};

/**
 * How a bound key is drawn on its keycap, and how it is read aloud.
 * @param {string} key - KeyboardEvent.key as stored in the bindings
 * @returns {{text: string, spoken: string}}
 */
export function describeKey(key) {
    if (KEY_NAMES[key]) return { text: KEY_NAMES[key][0], spoken: KEY_NAMES[key][1] };
    const name = String(key ?? '');
    if (name.length === 1) return { text: name.toUpperCase(), spoken: name.toUpperCase() };
    return { text: name, spoken: name };
}

function nameBinding(element, spoken) {
    const label = element.dataset?.actionLabel;
    if (label) element.setAttribute?.('aria-label', `${label}: ${spoken}`);
}

function renderKeyBinding(element, key) {
    if (element.classList?.contains?.('listening')) return;
    const { text, spoken } = describeKey(key);
    element.textContent = text;
    nameBinding(element, spoken);
}

export function cancelSettingsCapture(settingsManager) {
    const cancel = captureSessions.get(settingsManager);
    if (cancel) cancel();
}

/**
 * Settings manager class
 */
export class SettingsManager {
    constructor() {
        this.settings = applyCursorSettingDefaults({ ...DEFAULT_CONFIG });
        this.STORAGE_KEY = 'serenityBlocksSettings';
        this.didLoadFromStorage = false;
        this.storageReadBlocked = false;
        this.dirtyKeys = new Set();
        this.saveTimer = null;
        this.lastSavedJSON = null;
        this.pendingPreferences = {};
        this.preferenceWriteId = null;
        this.preferenceWriter = null;
        this.preferenceRevisions = new Map();
        this.recoveryBaseline = null;
        this.normalizedBindings = Object.fromEntries(
            Object.entries(BINDING_SANITIZERS).map(([key, sanitize]) => {
                this.settings[key] = sanitize(this.settings[key]);
                return [key, this.settings[key]];
            }),
        );
        // A first save must write the initial profile, but only actual
        // changes to the normalized defaults belong to this device.
        this.lastSavedSettings = snapshotSettings(this.settings);
        this.uiAbortController = null;
    }

    /** Steam Cloud subscribes after the settings screen can already save. */
    takeStartupEdits() {
        return Object.keys(this.pendingPreferences);
    }

    // A second action can change while the first is being uploaded.
    // Remember revisions per action, including changes back to an old value.
    bindingEditSnapshot(key) {
        const slots = this.pendingPreferences[key];
        if (!Array.isArray(slots)) return null;
        return new Map(slots.map((action) => [action, this.preferenceRevisions.get(`${key}.${action}`)]));
    }

    // Legacy Cloud upload lists and current profile saves need independent
    // identities, even if a player chooses the very same value again.
    newPreferenceId() {
        return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    }

    savedPreferenceEdits(fields) {
        const edits = pendingRevisions(this.pendingPreferences, this.preferenceRevisions, fields);
        if (!this.preferenceWriter || !Object.keys(edits).length) return null;
        return { writer: this.preferenceWriter, edits };
    }

    _withPreferenceEdits(dirtyKeys, baseline, revisions, revision) {
        const pending = { ...this.pendingPreferences };
        for (const key of dirtyKeys.filter(sharedPreference)) {
            // The playable value can fall back to Forest while the local
            // collection is being restored. Retain the unsent choice itself.
            if (COLLECTION_CHOICES.includes(key) && typeof this.settings[key] === 'string') {
                pending[key] = this.settings[key];
                revisions.set(key, revision);
                continue;
            }
            if (pending[key] === true || !Object.hasOwn(BINDING_SANITIZERS, key)) {
                pending[key] = true;
                revisions.set(key, revision);
                continue;
            }
            const changed = this.getChanges(baseline[key], this.settings[key]);
            const slots = new Set(pending[key]);
            for (const action of Object.keys(changed)) {
                slots.add(action);
                revisions.set(`${key}.${action}`, revision);
            }
            pending[key] = [...slots];
        }
        return pending;
    }

    mergePendingBindings(key, remote) {
        const slots = this.pendingPreferences[key];
        const local = this.settings[key];
        // Older profiles and ledgers tracked whole layouts only.
        if (!Array.isArray(slots) || !slots.length) return local;
        const combined = { ...local, ...remote };
        slots.forEach((action) => { combined[action] = local[action]; });
        return BINDING_SANITIZERS[key](combined, slots);
    }

    // Cloud starts after the menus become usable. Keep unacknowledged
    // changes in the same write as their values, even on a first launch.
    _profileJSON(settings, pending, writeId = this.preferenceWriteId, revisions = this.preferenceRevisions) {
        const writer = this.preferenceWriter || writeId;
        const profile = { ...settings };
        if (Object.keys(pending).length) {
            profile._pendingPreferences = pending;
            profile._preferenceWriteId = writeId;
        }
        if (writer) profile._preferenceRevisions = { writer, edits: pendingRevisions(pending, revisions) };
        return JSON.stringify(profile);
    }

    _restoreReceipt(writeId, pending) {
        if (typeof writeId !== 'string' || !writeId) return;
        const raw = localStorage.getItem(`${this.STORAGE_KEY}.ack`);
        if (!raw) return;
        try {
            const receipt = JSON.parse(raw);
            if (receipt?.id !== writeId || !Array.isArray(receipt.done)) return;
            receipt.done.filter(sharedPreference).forEach((key) => { delete pending[key]; });
            for (const [key, confirmed] of Object.entries(receipt.actions || {})) {
                if (!Array.isArray(pending[key]) || !Array.isArray(confirmed)) continue;
                pending[key] = pending[key].filter((action) => !confirmed.includes(action));
                if (!pending[key].length) delete pending[key];
            }
        } catch (error) {
            console.warn('Unreadable preference receipt', error);
        }
    }

    acknowledgePreferenceEdits(keys, partial = new Map()) {
        if (!partial.size && !keys.some((key) => Object.hasOwn(this.pendingPreferences, key))) return true;
        const pending = { ...this.pendingPreferences };
        keys.forEach((key) => { delete pending[key]; });
        partial.forEach((previous, key) => {
            const current = this.bindingEditSnapshot(key);
            if (!current) return;
            pending[key] = pending[key].filter((slot) => (
                !previous.has(slot) || previous.get(slot) !== current.get(slot)
            ));
            if (!pending[key].length) delete pending[key];
        });
        try {
            const saved = JSON.parse(this.lastSavedJSON);
            const sent = saved._pendingPreferences || {};
            delete saved._pendingPreferences;
            delete saved._preferenceWriteId;
            delete saved._preferenceRevisions;
            const json = this._profileJSON(saved, pending);
            try {
                // Another window might have saved, or a slider may still be
                // debouncing. Only edit metadata on our last durable snapshot.
                if (localStorage.getItem(this.STORAGE_KEY) !== this.lastSavedJSON) return false;
                localStorage.setItem(this.STORAGE_KEY, json);
                this.lastSavedJSON = json;
            } catch (error) {
                // The profile can be locked even when other keys are writable.
                // Keep one small receipt for this exact batch of local choices.
                if (!this.preferenceWriteId) throw error;
                const done = Object.keys(sent).filter((key) => !Object.hasOwn(pending, key));
                const actions = {};
                for (const [key, slots] of Object.entries(sent)) {
                    if (Array.isArray(slots) && Array.isArray(pending[key])) {
                        actions[key] = slots.filter((slot) => !pending[key].includes(slot));
                    }
                }
                const receipt = { id: this.preferenceWriteId, done, actions };
                localStorage.setItem(`${this.STORAGE_KEY}.ack`, JSON.stringify(receipt));
            }
        } catch (error) {
            console.warn('Failed to acknowledge saved preferences:', error);
        }
        // The Cloud write is already confirmed. Keep the live choices in
        // sync with the uploader even if both local writes failed. A restart
        // can recover the same acknowledgment from the Cloud document.
        this.pendingPreferences = pending;
        return true;
    }

    /** Last settled choices, excluding any live slider preview. */
    getSavedSettings() {
        const saved = snapshotSettings(this.lastSavedSettings);
        for (const key of COLLECTION_CHOICES) {
            if (typeof this.pendingPreferences[key] === 'string') saved[key] = this.pendingPreferences[key];
        }
        return saved;
    }

    /** @returns {Object} Current settings */
    get() {
        return this.settings;
    }

    /**
     * Updates settings
     * @param {Object} newSettings - Settings to update
     * @param {boolean} emit - Whether to emit change event
     */
    update(newSettings, emit = true) {
        const previousSettings = this.settings;
        const nextSettings = { ...previousSettings, ...newSettings };
        const touchedKeys = new Set(Object.keys(newSettings));
        normalizeInputTimings(nextSettings);
        normalizeVisualSwitches(nextSettings, previousSettings);
        nextSettings.randomThemeInterval = randomThemeSeconds(nextSettings.randomThemeInterval);
        nextSettings.soundSet = resolveSoundSet(nextSettings.soundSet);

        Object.entries(BINDING_SANITIZERS).forEach(([key, sanitize]) => {
            if (Object.prototype.hasOwnProperty.call(newSettings, key)
                || previousSettings[key] !== this.normalizedBindings[key]) {
                nextSettings[key] = sanitize({ ...previousSettings[key], ...newSettings[key] });
                this.normalizedBindings[key] = nextSettings[key];
                touchedKeys.add(key);
            }
        });
        if (CURSOR_SETTING_KEYS.some((key) => touchedKeys.has(key))) {
            Object.assign(nextSettings, normalizeCursorSettings(nextSettings));
            CURSOR_SETTING_KEYS.forEach((key) => touchedKeys.add(key));
        }

        const changes = {};
        touchedKeys.forEach((key) => {
            if (!settingValuesEqual(previousSettings[key], nextSettings[key])) {
                changes[key] = nextSettings[key];
                this.dirtyKeys.add(key);
            }
        });
        this.settings = nextSettings;
        if (emit) this._notifyChanges(changes);
        return changes;
    }

    _notifyChanges(changes) {
        if (typeof window !== 'undefined' && Object.keys(changes).length > 0) {
            window.dispatchEvent(new CustomEvent('settingsChanged', { detail: changes }));
        }
    }

    persistDesktopPolicy({ renderScale, qualityTier, targetFrameRate }) {
        // A slider owns its debounce. A failed user save still needs a local
        // change event when this write retries it alongside the device policy.
        const emitEvent = this.dirtyKeys.size > 0;
        this.update({ renderScale, effectQuality: qualityTier, targetFrameRate }, false);
        if (this.saveTimer === null) this.save({ emitEvent });
    }

    /** Publish an imported profile only after the silent write succeeds.
     * A failed import must never become an edit on the next UI save. */
    applyCloudPreferences(preferences) {
        if (this.storageReadBlocked || this.dirtyKeys.size) return false;
        const previous = this.settings;
        const bindings = { ...this.normalizedBindings };
        const changes = this.update(preferences, false);
        this.save({ emitEvent: false });
        if (this.dirtyKeys.size) {
            this.settings = previous;
            this.normalizedBindings = bindings;
            this.dirtyKeys.clear();
            return false;
        }
        this._notifyChanges(changes);
        return true;
    }

    /**
     * Get changes between old and new settings
     * @param {Object} oldSettings - Old settings
     * @param {Object} newSettings - New settings
     * @returns {Object} Changed keys and values
     */
    getChanges(oldSettings, newSettings) {
        const changes = {};
        Object.keys(newSettings).forEach((key) => {
            if (!settingValuesEqual(oldSettings[key], newSettings[key])) {
                changes[key] = newSettings[key];
            }
        });
        return changes;
    }

    /** An unavailable profile must never turn fallback defaults into saved choices. */
    ensureStorageReady() {
        if (this.storageReadBlocked) this.load();
        return !this.storageReadBlocked;
    }

    _editsSinceReadFailure() {
        const edits = this.getChanges(this.lastSavedSettings, this.settings);
        // Only the individual actions remapped during the outage belong to us.
        for (const key of Object.keys(BINDING_SANITIZERS)) {
            if (edits[key]) edits[key] = this.getChanges(this.lastSavedSettings[key] || {}, edits[key]);
        }
        return edits;
    }

    /**
     * Saves settings to localStorage
     */
    save({ emitEvent = true } = {}) {
        if (this.saveTimer !== null) {
            clearTimeout(this.saveTimer);
            this.saveTimer = null;
        }
        try {
            if (!this.ensureStorageReady()) return false;
            const baseline = this.recoveryBaseline || this.lastSavedSettings;
            const dirtyKeys = Object.keys(this.getChanges(baseline, this.settings));
            const revision = emitEvent && dirtyKeys.some(sharedPreference)
                ? this.newPreferenceId() : this.preferenceWriteId;
            const revisions = new Map(this.preferenceRevisions);
            const pending = emitEvent
                ? this._withPreferenceEdits(dirtyKeys, baseline, revisions, revision) : this.pendingPreferences;
            const json = this._profileJSON(this.settings, pending, revision, revisions);
            if (json === this.lastSavedJSON) {
                this.recoveryBaseline = null;
                this.dirtyKeys.clear();
                return false;
            }
            localStorage.setItem(this.STORAGE_KEY, json);
            this.pendingPreferences = pending;
            // The first saved batch identifies this profile without using an
            // account, machine identifier or device name.
            this.preferenceWriter ||= revision;
            this.preferenceRevisions = revisions;
            this.preferenceWriteId = revision;
            this.lastSavedJSON = json;
            this.lastSavedSettings = snapshotSettings(this.settings);
            this.recoveryBaseline = null;
            this.dirtyKeys.clear();
            if (emitEvent) {
                eventBus.emit(EVENTS.SETTINGS_CHANGED, {
                    settings: { ...this.settings },
                    dirtyKeys,
                    categories: [...new Set(dirtyKeys.map((key) => (
                        key.endsWith('Bindings') ? 'keybinds' : 'settings'
                    )))],
                    source: 'local',
                });
            }
            return true;
        } catch (error) {
            console.error('Failed to save settings:', error);
            return false;
        }
    }

    /** Apply controls live; persist one final value after the drag settles. */
    scheduleSave(delay = 180) {
        if (this.saveTimer !== null) clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            this.saveTimer = null;
            this.save();
        }, delay);
    }

    flushPendingSave() {
        if (this.saveTimer !== null || this.dirtyKeys.size > 0) return this.save();
        return false;
    }

    dispose() {
        cancelSettingsCapture(this);
        this.flushPendingSave();
        this.uiAbortController?.abort();
        this.uiAbortController = null;
    }

    /**
     * Loads settings from localStorage
     * @returns {Object} Loaded settings
     */
    load() {
        const previous = this.settings;
        const beforeRead = this.lastSavedSettings;
        const pending = this.storageReadBlocked ? this._editsSinceReadFailure() : null;
        this.didLoadFromStorage = false;
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY);
            if (saved != null) {
                const loaded = JSON.parse(saved);
                if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)
                    || loaded.schemaVersion > 1 || loaded.controllerLayoutVersion > CONTROLLER_LAYOUT_VERSION) {
                    throw new Error('Invalid or newer settings profile');
                }
                const pendingPreferences = Object.fromEntries(
                    Object.entries(loaded._pendingPreferences || {}).filter(validPendingPreference),
                );
                const writeId = loaded._preferenceWriteId;
                const revisions = loaded._preferenceRevisions;
                this._restoreReceipt(writeId, pendingPreferences);
                delete loaded._pendingPreferences;
                delete loaded._preferenceWriteId;
                delete loaded._preferenceRevisions;
                const loadedKeyBindings = loaded.keyBindings || {};
                const loadedP2KeyBindings = loaded.player2KeyBindings || {};
                const loadedSerenityKeyBindings = loaded.serenityKeyBindings || {};
                // A save from before View became the Hub's button takes the new layout once.
                const loadedSerenityGamepadBindings = migrateSerenityPadLayout(
                    loaded.serenityGamepadBindings,
                    loaded.controllerLayoutVersion,
                );
                const controllerLayoutChanged = loaded.controllerLayoutVersion !== CONTROLLER_LAYOUT_VERSION;
                const sanitizedKeyBindings = sanitizePlayer1KeyBindings({
                    ...DEFAULT_CONFIG.keyBindings,
                    ...loadedKeyBindings,
                });
                const sanitizedP2KeyBindings = sanitizePlayer2KeyBindings({
                    ...DEFAULT_CONFIG.player2KeyBindings,
                    ...loadedP2KeyBindings,
                });
                const sanitizedSerenityKeyBindings = sanitizeSerenityKeyBindings({
                    ...DEFAULT_CONFIG.serenityKeyBindings,
                    ...loadedSerenityKeyBindings,
                });
                const sanitizedSerenityGamepadBindings = sanitizeSerenityGamepadBindings({
                    ...DEFAULT_CONFIG.serenityGamepadBindings,
                    ...loadedSerenityGamepadBindings,
                });
                const sanitizedCursorSettings = normalizeCursorSettings(loaded);
                // A saved background theme can name an id the registry has since
                // retired (e.g. `sky-children-v2`); heal it to the published id
                // so the picker and startup switch both resolve.
                const sanitizedBackgroundTheme = resolveThemeId(
                    loaded.backgroundTheme ?? DEFAULT_CONFIG.backgroundTheme,
                );
                // The same for a saved music track whose song has since been retitled
                // (`ElectricDreams` became `Murmuration` with its theme).
                const sanitizedMusicTrack = resolveMusicTrackKey(
                    loaded.musicTrack ?? DEFAULT_CONFIG.musicTrack,
                );
                // And for a saved mode the game has since renamed or retired (Fault Lines became
                // Stillfall and Waystones was removed, 2026-10-18): startup preloads the saved
                // mode, and an unknown id throws there.
                const savedGameMode = RENAMED_GAME_MODES[loaded.gameMode] ?? loaded.gameMode;
                const sanitizedGameMode = Object.values(GAME_MODES).includes(savedGameMode)
                    ? savedGameMode
                    : DEFAULT_CONFIG.gameMode;

                this.settings = {
                    ...DEFAULT_CONFIG,
                    ...loaded,
                    backgroundTheme: sanitizedBackgroundTheme,
                    musicTrack: sanitizedMusicTrack,
                    soundSet: resolveSoundSet(loaded.soundSet),
                    breathingTechnique: resolveBreathWorldId(loaded.breathingTechnique ?? DEFAULT_CONFIG.breathingTechnique),
                    gameMode: sanitizedGameMode,
                    keyBindings: sanitizedKeyBindings,
                    player2KeyBindings: sanitizedP2KeyBindings,
                    serenityKeyBindings: sanitizedSerenityKeyBindings,
                    serenityGamepadBindings: sanitizedSerenityGamepadBindings,
                    controllerLayoutVersion: CONTROLLER_LAYOUT_VERSION,
                };
                const timingsChanged = normalizeInputTimings(this.settings);
                const visualSwitchesChanged = normalizeVisualSwitches(this.settings, previous);
                const seconds = randomThemeSeconds(this.settings.randomThemeInterval);
                const rotationChanged = seconds !== this.settings.randomThemeInterval;
                this.settings.randomThemeInterval = seconds;
                // Each controller's buttons too (they were taken as saved).
                let gamepadBindingsChanged = false;
                GAMEPAD_BINDING_KEYS.forEach((key, index) => {
                    const savedPad = loaded[key] || {};
                    const sanitized = BINDING_SANITIZERS[key]({ ...DEFAULT_GAMEPAD_BINDINGS[index], ...savedPad });
                    gamepadBindingsChanged ||= JSON.stringify(savedPad) !== JSON.stringify(sanitized);
                    this.settings[key] = sanitized;
                });
                this.settings = applyCursorSettingDefaults(this.settings);
                this.didLoadFromStorage = true;
                this.storageReadBlocked = false;
                this.lastSavedJSON = saved;
                for (const key of COLLECTION_CHOICES) {
                    if (pendingPreferences[key] === true) pendingPreferences[key] = this.settings[key];
                }
                this.pendingPreferences = pendingPreferences;
                this.preferenceWriteId = isPreferenceId(writeId) ? writeId : null;
                this.preferenceWriter = isPreferenceId(revisions?.writer) ? revisions.writer : this.preferenceWriteId;
                this.preferenceRevisions.clear();
                for (const path of pendingPaths(pendingPreferences)) {
                    // A legacy profile only had one identity for the whole batch.
                    const id = revisions === undefined ? writeId : revisions?.edits?.[path];
                    if (isPreferenceId(id)) this.preferenceRevisions.set(path, id);
                }
                this.lastSavedSettings = { ...loaded };
                this.normalizedBindings = Object.fromEntries(
                    Object.keys(BINDING_SANITIZERS).map((key) => [key, this.settings[key]]),
                );

                const keyBindingsChanged = JSON.stringify(loadedKeyBindings) !== JSON.stringify(sanitizedKeyBindings);
                const player2BindingsChanged = JSON.stringify(loadedP2KeyBindings) !== JSON.stringify(sanitizedP2KeyBindings);
                const serenityKeyBindingsChanged = (
                    JSON.stringify(loadedSerenityKeyBindings) !== JSON.stringify(sanitizedSerenityKeyBindings)
                );
                const serenityGamepadBindingsChanged = controllerLayoutChanged || (
                    JSON.stringify(loaded.serenityGamepadBindings || {})
                        !== JSON.stringify(sanitizedSerenityGamepadBindings)
                );
                const cursorSettingsChanged = (
                    loaded.customCursorEnabled !== sanitizedCursorSettings.customCursorEnabled
                    || loaded.customCursorIntensity !== sanitizedCursorSettings.customCursorIntensity
                    || loaded.customCursorVisibilityPreset !== sanitizedCursorSettings.customCursorVisibilityPreset
                    || loaded.customCursorReducedMotion !== sanitizedCursorSettings.customCursorReducedMotion
                );
                const backgroundThemeChanged = (
                    typeof loaded.backgroundTheme === 'string'
                    && loaded.backgroundTheme !== sanitizedBackgroundTheme
                );
                const musicTrackChanged = (
                    typeof loaded.musicTrack === 'string'
                    && loaded.musicTrack !== sanitizedMusicTrack
                );
                const gameModeChanged = loaded.gameMode !== undefined && loaded.gameMode !== sanitizedGameMode;
                // A breathing world renamed since this save (breath-catalogue.js RENAMED_BREATH_WORLDS).
                const breathingTechniqueChanged = typeof loaded.breathingTechnique === 'string'
                    && loaded.breathingTechnique !== this.settings.breathingTechnique;
                if (
                    timingsChanged
                    || visualSwitchesChanged
                    || rotationChanged
                    || keyBindingsChanged
                    || gamepadBindingsChanged
                    || player2BindingsChanged
                    || serenityKeyBindingsChanged
                    || serenityGamepadBindingsChanged
                    || cursorSettingsChanged
                    || backgroundThemeChanged
                    || musicTrackChanged
                    || (loaded.soundSet !== undefined && loaded.soundSet !== this.settings.soundSet)
                    || gameModeChanged
                    || breathingTechniqueChanged
                ) {
                    this.save({ emitEvent: false });
                }
            }
        } catch (error) {
            this.storageReadBlocked = true;
            console.error('Failed to load settings:', error);
            return this.settings;
        }
        this.storageReadBlocked = false;
        if (this.didLoadFromStorage) this.lastSavedSettings = snapshotSettings(this.settings);
        if (!pending || this.didLoadFromStorage) this.dirtyKeys.clear();
        this.recoveryBaseline = null;
        if (pending && this.didLoadFromStorage) {
            // Compare actual choices with the controls the player saw. A
            // recovered profile may already match them, while an automatic
            // reassignment of a displaced key is not a new local choice.
            this.recoveryBaseline = { ...this.lastSavedSettings };
            for (const key of Object.keys(pending)) {
                this.dirtyKeys.add(key);
                if (!Object.hasOwn(BINDING_SANITIZERS, key)) {
                    this.recoveryBaseline[key] = beforeRead[key];
                    continue;
                }
                const actions = Object.keys(pending[key]);
                pending[key] = BINDING_SANITIZERS[key]({ ...this.settings[key], ...pending[key] }, actions);
                const layout = { ...pending[key] };
                for (const action of actions) layout[action] = beforeRead[key][action];
                this.recoveryBaseline[key] = layout;
            }
            this.update(pending, false);
            this._notifyChanges(this.getChanges(previous, this.settings));
        }
        return this.settings;
    }

    /**
     * Apply first-run defaults only after confirming there is no existing profile.
     * @returns {boolean}
     */
    hasPersistedSettings() {
        return this.didLoadFromStorage || this.storageReadBlocked;
    }

    /**
     * Resets settings to defaults
     */
    reset() {
        this.settings = applyCursorSettingDefaults({ ...DEFAULT_CONFIG });
        this.normalizedBindings = Object.fromEntries(
            Object.entries(BINDING_SANITIZERS).map(([key, sanitize]) => {
                this.settings[key] = sanitize(this.settings[key]);
                return [key, this.settings[key]];
            }),
        );
        this.save();
    }

    /**
     * Gets a specific setting value
     * @param {string} key - Setting key
     * @returns {*} Setting value
     */
    getValue(key) {
        return this.settings[key];
    }

    /**
     * Sets a specific setting value
     * @param {string} key - Setting key
     * @param {*} value - Setting value
     */
    setValue(key, value) {
        this.settings[key] = value;
    }
}

/**
 * Updates the controls display in the settings modal
 * @param {Object} settings - Current settings
 */
export function updateControlsDisplay(settings) {
    const list = document.getElementById('controls-list');
    if (!list) return;

    list.innerHTML = '';

    const actions = [
        'moveLeft',
        'moveRight',
        'rotateRight',
        'rotateLeft',
        'flip',
        'softDrop',
        'hardDrop',
    ];

    if (settings.controlScheme === 'Keyboard') {
        document.querySelectorAll('.key-input').forEach((el) => {
            if (el.parentElement) el.parentElement.style.display = 'contents';
        });

        actions.forEach((action) => {
            if (settings.keyBindings[action]) {
                const title = action.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
                list.innerHTML += `<div>${title}: ${settings.keyBindings[action]}</div>`;
            }
        });
    } else {
        document.querySelectorAll('.key-input').forEach((el) => {
            if (el.parentElement) el.parentElement.style.display = 'none';
        });
        list.innerHTML = '<div>Swipe to move</div><div>Tap to rotate</div><div>Flick down to drop</div>';
    }
}

/**
 * Handles key binding input
 * @param {KeyboardEvent} event - Keyboard event
 * @param {HTMLElement} element - Input element
 * @param {SettingsManager} settingsManager - Settings manager instance
 * @param {Function} updateCallback - Callback to update controls display
 */
function getKeyboardBindingContext(elementId) {
    if (elementId.startsWith('key-serenity-')) {
        return {
            action: elementId.substring('key-serenity-'.length),
            bindingsKey: 'serenityKeyBindings',
            defaultBindings: DEFAULT_CONFIG.serenityKeyBindings,
        };
    }

    if (elementId.startsWith('key-p2-')) {
        return {
            action: elementId.substring(7),
            bindingsKey: 'player2KeyBindings',
            defaultBindings: DEFAULT_CONFIG.player2KeyBindings,
        };
    }

    return {
        action: elementId.substring(4),
        bindingsKey: 'keyBindings',
        defaultBindings: DEFAULT_CONFIG.keyBindings,
    };
}

/** Light the tile whose binding a capture just swapped, so the change is seen. */
function markSwappedTile(element, action, otherAction) {
    const id = String(element?.id || '');
    if (!id.endsWith(action)) return;
    const other = typeof document !== 'undefined'
        ? document.getElementById?.(`${id.slice(0, id.length - action.length)}${otherAction}`)
        : null;
    if (!other?.classList) return;
    other.classList.add('binding-swapped');
    setTimeout(() => other.classList.remove('binding-swapped'), 1600);
}

export function handleKeybinding(event, element, settingsManager, updateCallback) {
    event.preventDefault();

    const elementId = element.id;
    const key = normalizeBindingKey(event.key);
    const settings = settingsManager.get();
    const { action, bindingsKey, defaultBindings } = getKeyboardBindingContext(elementId);
    const currentBindings = settings[bindingsKey] || defaultBindings;
    element.classList.remove('listening');

    // Tab, Caps Lock, a dead key: nothing a control can rely on. The binding stays.
    if (!isBindableKey(key)) {
        renderKeyBinding(element, currentBindings[action]);
        return;
    }

    // A key another action of this set already plays: the two swap keys, so neither is
    // left without one (the capture used to refuse it without a word).
    const holder = findBoundAction(currentBindings, key);
    const swapped = holder && holder !== action ? holder : null;
    const newBindings = {
        ...currentBindings,
        [action]: key,
        ...(swapped ? { [swapped]: currentBindings[action] } : {}),
    };

    settingsManager.update({ [bindingsKey]: newBindings });
    renderKeyBinding(element, key);

    settingsManager.save();
    if (updateCallback) updateCallback();
    if (swapped) markSwappedTile(element, action, swapped);
}

/**
 * Button names for gamepad display
 */
const GAMEPAD_BUTTON_NAMES = {
    0: 'A (Cross)',
    1: 'B (Circle)',
    2: 'X (Square)',
    3: 'Y (Triangle)',
    4: 'LB (L1)',
    5: 'RB (R1)',
    6: 'LT (L2)',
    7: 'RT (R2)',
    8: 'View (Select)',
    9: 'Menu (Start)',
    10: 'L3',
    11: 'R3',
    12: 'D-Up',
    13: 'D-Down',
    14: 'D-Left',
    15: 'D-Right',
    16: 'Home',
};

/**
 * Each button as the hint system's pad keycap prints it (`.sb-kbd[data-pad]` across the game:
 * A, LB, View, ☰ for Menu, ▲▼◀▶ for the D-pad); the words above stay its accessible name.
 */
const GAMEPAD_BUTTON_CAPS = Object.freeze([
    'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', '☰', 'L3', 'R3', '▲', '▼', '◀', '▶', 'Home',
]);

/**
 * A pad binding tile: the button as a pad keycap, its full name ("A (Cross)") as the tile's
 * accessible name and tooltip. Without a document (tests' stubs) the tile says the name.
 */
function renderPadBinding(element, buttonIndex) {
    if (element.classList?.contains?.('listening')) return;
    const name = GAMEPAD_BUTTON_NAMES[buttonIndex] || `Button ${buttonIndex}`;
    const doc = element.ownerDocument || globalThis.document;
    if (typeof element.replaceChildren === 'function' && typeof doc?.createElement === 'function') {
        const cap = doc.createElement('kbd');
        cap.className = 'sb-kbd sb-kbd--pad';
        cap.setAttribute('aria-hidden', 'true');
        cap.textContent = GAMEPAD_BUTTON_CAPS[buttonIndex] || String(buttonIndex);
        element.replaceChildren(cap);
    } else {
        element.textContent = name;
    }
    element.title = name;
    if (element.dataset?.actionLabel) nameBinding(element, name);
    else element.setAttribute?.('aria-label', name);
}

/** Buttons already down when a capture starts (the press that opened it). */
function readHeldButtons(gamepads) {
    const held = new Set();
    Array.from(gamepads).forEach((gamepad) => {
        gamepad?.buttons?.forEach((button, index) => {
            if (button?.pressed || button?.value > 0.3) held.add(`${gamepad.index}:${index}`);
        });
    });
    return held;
}

function getGamepadBindingContext(elementId) {
    if (elementId.startsWith('gamepad-serenity-')) {
        return {
            playerIndex: null,
            action: elementId.substring('gamepad-serenity-'.length),
            bindingsKey: 'serenityGamepadBindings',
            defaultBindings: DEFAULT_CONFIG.serenityGamepadBindings,
        };
    }

    const match = /^gamepad(?:-p(\d))?-(.+)$/.exec(elementId);
    const rawIndex = match && match[1] ? parseInt(match[1], 10) - 1 : 0;
    const playerIndex = Number.isNaN(rawIndex) ? 0 : Math.min(Math.max(rawIndex, 0), GAMEPAD_BINDING_KEYS.length - 1);
    const action = match ? match[2] : elementId;

    return {
        playerIndex,
        action,
        bindingsKey: GAMEPAD_BINDING_KEYS[playerIndex],
        defaultBindings: DEFAULT_GAMEPAD_BINDINGS[playerIndex],
    };
}

/**
 * Handles gamepad binding input
 * @param {HTMLElement} element - Input element
 * @param {SettingsManager} settingsManager - Settings manager instance
 * @param {Function} updateCallback - Callback to update controls display
 */
export function handleGamepadBinding(element, settingsManager, updateCallback) {
    cancelSettingsCapture(settingsManager);
    const {
        playerIndex, action, bindingsKey, defaultBindings,
    } = getGamepadBindingContext(element.id);
    // View, Menu and Home stay the menu's buttons for the game controls: bound to a move
    // they did both (Start opened Settings and dropped the piece). Pause takes only one of
    // them, or a swap would hand its menu button to a move.
    const accepts = (index) => {
        if (playerIndex === null) return true;
        return acceptsGameplayButton(action, index);
    };
    // A press that is still held from opening the capture (A on the tile) is not an answer.
    const unavailable = () => {
        globalThis.window?.dispatchEvent?.(new CustomEvent('serenity:toast', {
            detail: { type: 'error', message: 'Gamepad input is unavailable in this window.' },
        }));
    };
    const initial = readGamepads();
    if (!initial) {
        unavailable();
        return () => {};
    }
    const heldAtStart = readHeldButtons(initial);
    let pollInterval = null;
    let timeout = null;
    let onKeydown = null;
    const cancel = () => {
        clearInterval(pollInterval);
        clearTimeout(timeout);
        if (typeof document !== 'undefined') document.removeEventListener?.('keydown', onKeydown, { capture: true });
        element.classList.remove('listening');
        renderPadBinding(element, (settingsManager.get()[bindingsKey] || defaultBindings)[action]);
        noteCaptureEnded(element);
        if (captureSessions.get(settingsManager) === cancel) captureSessions.delete(settingsManager);
    };
    // Escape cancels the capture (started with Enter on the tile, it otherwise closed the
    // whole sheet and, paused, resumed the game).
    onKeydown = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopImmediatePropagation?.();
        cancel();
    };
    captureSessions.set(settingsManager, cancel);
    if (typeof document !== 'undefined') document.addEventListener?.('keydown', onKeydown, { capture: true });
    element.classList.add('listening');
    element.textContent = 'Press a button\u2026';
    pollInterval = setInterval(() => {
        const gamepads = readGamepads();
        if (!gamepads) {
            cancel();
            unavailable();
            return;
        }
        for (const gamepad of gamepads) {
            if (!gamepad) continue;
            for (let index = 0; index < gamepad.buttons.length; index++) {
                const button = gamepad.buttons[index];
                const heldKey = `${gamepad.index}:${index}`;
                if (!(button.pressed || button.value > 0.3)) {
                    heldAtStart.delete(heldKey);
                    continue;
                }
                if (heldAtStart.has(heldKey)) continue;
                if (!accepts(index)) {
                    element.textContent = action === 'pause' ? 'View, Menu or Home' : 'A menu button · try another';
                    continue;
                }
                // A button another action already plays: the two swap, as on the keyboard.
                const latest = settingsManager.get()[bindingsKey] || defaultBindings;
                const holder = Object.keys(latest).find((name) => latest[name] === index);
                const swapped = holder && holder !== action ? holder : null;
                settingsManager.update({
                    [bindingsKey]: {
                        ...latest,
                        [action]: index,
                        ...(swapped ? { [swapped]: latest[action] } : {}),
                    },
                });
                settingsManager.save();
                if (updateCallback) updateCallback();
                cancel();
                if (swapped) markSwappedTile(element, action, swapped);
                return;
            }
        }
    }, 50);
    timeout = setTimeout(cancel, 10000);
    return cancel;
}

export function startKeyboardBindingCapture(element, settingsManager, updateCallback) {
    cancelSettingsCapture(settingsManager);
    const { action, bindingsKey, defaultBindings } = getKeyboardBindingContext(element.id);
    let timeout = null;
    let onKeydown = null;
    const cancel = () => {
        document.removeEventListener('keydown', onKeydown, { capture: true });
        clearTimeout(timeout);
        element.classList.remove('listening');
        renderKeyBinding(element, (settingsManager.get()[bindingsKey] || defaultBindings)[action]);
        noteCaptureEnded(element);
        if (captureSessions.get(settingsManager) === cancel) captureSessions.delete(settingsManager);
    };
    onKeydown = (event) => {
        // The capture owns this press: Escape cancels the capture only (it no longer
        // also closes Settings), and no other key handler sees the new binding.
        event.stopImmediatePropagation?.();
        // The Enter that opened the capture, held a moment too long, repeats: not an answer.
        if (event.repeat) {
            event.preventDefault();
            return;
        }
        if (event.key === 'Escape') event.preventDefault();
        else handleKeybinding(event, element, settingsManager, updateCallback);
        cancel();
    };
    captureSessions.set(settingsManager, cancel);
    element.classList.add('listening');
    element.textContent = 'Press a key\u2026';
    // Capture phase, so it runs before the document handlers that close Settings.
    document.addEventListener('keydown', onKeydown, { capture: true });
    timeout = setTimeout(cancel, 10000);
    return cancel;
}

/**
 * Updates gamepad controls display
 * @param {Object} settings - Current settings
 */
export function updateGamepadControlsDisplay(settings) {
    const actions = ['moveLeft', 'moveRight', 'rotateRight', 'rotateLeft', 'flip', 'softDrop', 'hardDrop', 'pause'];
    const descriptors = [
        { key: 'gamepadBindings', prefix: 'gamepad-' },
        { key: 'player2GamepadBindings', prefix: 'gamepad-p2-' },
        { key: 'player3GamepadBindings', prefix: 'gamepad-p3-' },
        { key: 'player4GamepadBindings', prefix: 'gamepad-p4-' },
    ];

    descriptors.forEach((descriptor, index) => {
        const bindings = settings[descriptor.key] || DEFAULT_GAMEPAD_BINDINGS[index];
        actions.forEach((action) => {
            const element = document.getElementById(`${descriptor.prefix}${action}`);
            if (!element || bindings?.[action] === undefined) return;

            renderPadBinding(element, bindings[action]);
        });
    });
}

/** Refresh the Player 1 and Player 2 keyboard tiles (after a reset or a capture). */
function updateKeyboardControlsDisplay(settings) {
    [
        ['keyBindings', 'key-', DEFAULT_CONFIG.keyBindings],
        ['player2KeyBindings', 'key-p2-', DEFAULT_CONFIG.player2KeyBindings],
    ].forEach(([key, prefix, fallback]) => {
        const bindings = settings[key] || fallback;
        KEYBOARD_BINDING_ACTIONS.forEach((action) => {
            const element = document.getElementById(`${prefix}${action}`);
            if (element && bindings[action]) renderKeyBinding(element, bindings[action]);
        });
    });
}

function updateSerenityControlsDisplay(settings) {
    const keyBindings = settings.serenityKeyBindings || DEFAULT_CONFIG.serenityKeyBindings;
    SERENITY_KEYBOARD_BINDING_ACTIONS.forEach((action) => {
        const element = document.getElementById(`key-serenity-${action}`);
        if (element && keyBindings[action]) {
            renderKeyBinding(element, keyBindings[action]);
        }
    });

    const gamepadBindings = settings.serenityGamepadBindings || DEFAULT_CONFIG.serenityGamepadBindings;
    SERENITY_GAMEPAD_BINDING_ACTIONS.forEach((action) => {
        const element = document.getElementById(`gamepad-serenity-${action}`);
        const buttonIndex = gamepadBindings[action];
        if (element && buttonIndex !== undefined) {
            renderPadBinding(element, buttonIndex);
        }
    });
}

/**
 * The tab strip wraps to a second row (keystone-settings.css), so every tab is normally in
 * view. Where one still cannot fit (a single tab wider than a phone's sheet), the strip
 * scrolls: bring the chosen tab into it. Reads layout once, on a change of tab only.
 * @param {HTMLElement} tab
 */
function revealSettingsTab(tab) {
    const strip = tab?.parentElement;
    if (!strip || !(strip.scrollWidth > strip.clientWidth + 1)) return;
    const box = strip.getBoundingClientRect?.();
    const rect = tab.getBoundingClientRect?.();
    if (!box || !rect) return;
    if (rect.left < box.left) strip.scrollLeft -= box.left - rect.left + 8;
    else if (rect.right > box.right) strip.scrollLeft += rect.right - box.right + 8;
}

/**
 * Sets up settings tab switching
 */
export function activateSettingsTab(settingsModal, targetTab) {
    if (!settingsModal || !targetTab) {
        return false;
    }

    const tab = settingsModal.querySelector(`.settings-tab[data-tab="${targetTab}"]`);
    if (!tab || tab.classList.contains('active')) {
        return false;
    }

    settingsModal.querySelectorAll('.settings-tab').forEach((item) => {
        item.classList.remove('active');
        // Tab pattern: one tab in the Tab order, the selection announced.
        item.setAttribute?.('aria-selected', 'false');
        item.setAttribute?.('tabindex', '-1');
    });
    settingsModal.querySelectorAll('.settings-tab-content').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    tab.setAttribute?.('aria-selected', 'true');
    tab.setAttribute?.('tabindex', '0');
    settingsModal.querySelector(`#settings-${targetTab}`)?.classList.add('active');
    revealSettingsTab(tab);
    // A new section starts at its top, not where the last one was scrolled to.
    const scroller = settingsModal.querySelector('.settings-scroll-container');
    if (scroller) scroller.scrollTop = 0;
    settingsModal.dispatchEvent?.(new CustomEvent('settingsSectionChanged', { detail: { tab: targetTab } }));
    return true;
}

/**
 * Move to the previous or next settings section (Q/E, LB/RB, arrow keys on the tabs).
 * @param {HTMLElement} settingsModal
 * @param {number} direction - -1 or 1
 * @returns {HTMLElement|null} the newly selected tab
 */
export function stepSettingsTab(settingsModal, direction) {
    const tabs = Array.from(settingsModal?.querySelectorAll?.('.settings-tab') || []);
    if (!tabs.length) return null;
    const current = tabs.findIndex((tab) => tab.classList.contains('active'));
    const next = tabs[(current + direction + tabs.length) % tabs.length];
    activateSettingsTab(settingsModal, next.getAttribute('data-tab'));
    return next;
}

export function setupSettingsTabs() {
    const tabsContainer = document.querySelector('#settings-modal .settings-tabs');
    if (!tabsContainer) return;

    // Guard against duplicate listener registration.
    if (tabsContainer.dataset.delegatedClick === 'true') return;
    tabsContainer.dataset.delegatedClick = 'true';

    tabsContainer.addEventListener('click', (event) => {
        const tab = event.target.closest('.settings-tab');
        if (!tab || !tabsContainer.contains(tab)) return;

        const targetTab = tab.getAttribute('data-tab');
        if (!targetTab) return;

        const settingsModal = document.getElementById('settings-modal');
        activateSettingsTab(settingsModal, targetTab);
    });
}

/**
 * Sets up controls sub-tab switching
 */
export function activateControlsSubtab(controlsTab, targetSubtab) {
    if (!controlsTab || !targetSubtab) {
        return false;
    }

    const subtab = controlsTab.querySelector(`.controls-subtab[data-subtab="${targetSubtab}"]`);
    if (!subtab || subtab.classList.contains('active')) {
        return false;
    }

    controlsTab.querySelectorAll('.controls-subtab').forEach((item) => {
        item.classList.remove('active');
        item.removeAttribute?.('aria-current');
    });
    controlsTab.querySelectorAll('.controls-subtab-content').forEach((item) => item.classList.remove('active'));
    subtab.classList.add('active');
    subtab.setAttribute?.('aria-current', 'true');
    controlsTab.querySelector(`#controls-${targetSubtab}`)?.classList.add('active');
    return true;
}

export function setupControlsSubTabs() {
    const controlsNav = document.querySelector('#settings-modal .controls-nav');
    if (!controlsNav) return;

    // Guard against duplicate listener registration.
    if (controlsNav.dataset.delegatedClick === 'true') return;
    controlsNav.dataset.delegatedClick = 'true';

    controlsNav.addEventListener('click', (event) => {
        const subtab = event.target.closest('.controls-subtab');
        if (!subtab || !controlsNav.contains(subtab)) return;

        const targetSubtab = subtab.getAttribute('data-subtab');
        if (!targetSubtab) return;

        const controlsTab = document.getElementById('settings-controls');
        activateControlsSubtab(controlsTab, targetSubtab);
    });
}

/** Fill a range input's track up to its value (the spectrum part of the slider). */
export function syncRangeFill(slider) {
    if (!slider) return;
    const min = Number(slider.min);
    const max = Number(slider.max);
    const value = Number(slider.value);
    const low = Number.isFinite(min) ? min : 0;
    const high = Number.isFinite(max) && max > low ? max : 100;
    const ratio = Number.isFinite(value) ? (value - low) / (high - low) : 0;
    slider.style?.setProperty?.('--sb-fill', `${Math.round(Math.min(1, Math.max(0, ratio)) * 1000) / 10}%`);
}

const CLOUD_TOGGLES = {
    reducedMotion: 'reduced-motion',
    reduceFlashing: 'reduce-flashing',
    themeLinkedSfx: 'theme-linked-sfx',
    themeLinkedMode: 'theme-linked-mode',
    autoThemeChange: 'auto-theme-change',
    pieceLockRipple: 'piece-lock-ripple',
    comboPopupEffect: 'combo-popup-effect',
    lineClearEffects: 'line-clear-effects',
    backgroundComboEffects: 'background-combo-effects',
    themeBasedTetrominos: 'theme-based-tetrominos',
};

const CONTROL_RANGES = {
    musicVolume: 'music-volume',
    sfxVolume: 'sfx-volume',
    dasDelay: 'das-delay',
    dasInterval: 'das-interval',
    softDropInterval: 'soft-drop-interval',
    randomThemeInterval: 'random-theme-interval',
};

/** Reflect externally applied values without firing input handlers or saving again. */
function reflectSavedControls(settings, changed) {
    const keys = changed ? Object.keys(changed) : Object.keys(settings);
    let bindingsChanged = false;
    for (const key of keys) {
        const toggle = CLOUD_TOGGLES[key];
        const id = CONTROL_RANGES[key];
        const value = settings[key];
        if (toggle) {
            const checkbox = document.getElementById(toggle);
            if (checkbox) checkbox.checked = Boolean(value);
        } else if (id) {
            const slider = document.getElementById(id);
            const label = document.getElementById(`${id}-value`);
            const text = String(key.endsWith('Volume') ? Math.round(value * 100) : value);
            if (slider && String(slider.value) !== text) slider.value = text;
            if (label && label.textContent !== text) label.textContent = text;
            syncRangeFill(slider);
        } else if (key === 'soundSet') {
            const menu = document.getElementById('sfx-set');
            if (menu) menu.value = value || 'Zen';
        } else if (key === 'backgroundMode') {
            const menu = document.getElementById('background-mode');
            if (menu) menu.value = value;
            setRandomIntervalVisibility(value === 'Random');
        } else if (key.endsWith('Bindings') || key === 'controlScheme') {
            bindingsChanged = true;
        }
    }
    if (!bindingsChanged) return;
    updateControlsDisplay(settings);
    updateKeyboardControlsDisplay(settings);
    updateGamepadControlsDisplay(settings);
    updateSerenityControlsDisplay(settings);
}

/** A binding tile is a button: named by its row, and Enter or Space starts a capture. */
function prepareBindingTile(input, listen) {
    input.setAttribute?.('role', 'button');
    const label = document.querySelector?.(`label[for="${input.id}"]`)?.textContent?.trim();
    if (label && input.dataset) input.dataset.actionLabel = label;
    listen(input, 'keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        input.click();
    });
}

/**
 * Settings is also the pause: from the main menu it is just Settings (`menu`); while a game
 * is in progress (`pause`) it opens on the breath plate, with Resume and the ways out.
 * Odyssey between orbs (its map, a chapter's arrival, an orb's results) is in a mode but not
 * in a game: the `journey` plate keeps the ways out there without claiming anything is
 * paused. The plate's words and Odyssey's rows are written here (pause-plate.js).
 * @param {HTMLElement} settingsModal
 * @param {import('./pause-plate.js').PauseState} [state]
 * @returns {'pause'|'journey'|'menu'}
 */
export function applySettingsContext(settingsModal, state = readPauseState()) {
    if (!settingsModal) return 'menu';
    settingsModal.setAttribute?.('data-context', state.context);
    if (state.context !== 'menu') writePausePlate(settingsModal, state);
    return state.context;
}

/** Sheet behaviour: section keys, the pause plate and its two views, slider fills. */
function setupSettingsSheet(listen, signal, settingsManager) {
    const settingsModal = document.getElementById('settings-modal');
    if (!settingsModal) return;

    // Arrow keys move along the tab strip and select as they go (WAI-ARIA tabs).
    const tabList = settingsModal.querySelector?.('.settings-tabs');
    if (tabList) {
        listen(tabList, 'keydown', (event) => {
            const tab = event.target?.closest?.('.settings-tab');
            if (!tab) return;
            const tabs = Array.from(tabList.querySelectorAll('.settings-tab'));
            let next = null;
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                next = stepSettingsTab(settingsModal, event.key === 'ArrowRight' ? 1 : -1);
            } else if (event.key === 'Home' || event.key === 'End') {
                next = event.key === 'Home' ? tabs[0] : tabs[tabs.length - 1];
                activateSettingsTab(settingsModal, next.getAttribute('data-tab'));
            } else {
                return;
            }
            event.preventDefault();
            next?.focus();
        });
    }

    // Q and E switch sections from anywhere in the sheet (LB and RB on a controller).
    if (typeof document.addEventListener === 'function') {
        listen(document, 'keydown', (event) => {
            if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
            const key = String(event.key || '').toLowerCase();
            if ((key !== 'q' && key !== 'e') || !settingsModal.classList.contains('visible')) return;
            // The pause plate has no sections: Q and E wait for the sheet.
            if (isPausePlate(settingsModal)) return;
            if (event.target?.closest?.('select, textarea, input:not([type="range"]):not([type="checkbox"])')) return;
            event.preventDefault();
            stepSettingsTab(settingsModal, key === 'e' ? 1 : -1)?.focus({ preventScroll: true });
        });
    }

    // Resume does exactly what Close does (modals.js closes, main.js resumes the game).
    const resume = document.getElementById('settings-resume-btn');
    if (resume) {
        listen(resume, 'click', () => document.getElementById('close-settings')?.click());
    }

    // The plate's Settings row: on to the sheet. The game stays paused under it.
    const openSheet = document.getElementById('pause-settings-btn');
    if (openSheet) listen(openSheet, 'click', () => openSheetFromPlate(settingsModal));

    // Serenity Hub: close as Resume does, then open the Hub as its tile does. Both happen in
    // this task, so no frame of play runs between them; the Hub pauses again in the modes it
    // pauses. This is how a controller reaches the Hub outside Serenity (Start, then here).
    const hub = document.getElementById('settings-hub-btn');
    if (hub) {
        listen(hub, 'click', () => {
            document.getElementById('close-settings')?.click();
            document.getElementById('serenity-hub-icon')?.click();
        });
    }

    const focusHud = document.getElementById('pause-odyssey-focus');
    if (focusHud) {
        listen(focusHud, 'click', () => {
            const hud = window.serenityBlocks?.gameModeManager?.getCurrentMode?.()?.odysseyHUD;
            if (hud) focusHud.setAttribute('aria-pressed', String(hud.toggleFocusMode()));
        });
    }

    // Odyssey between orbs: whether a clear rides on to the next orb. Saved at once; the plate
    // stays open, and the completion sheet's own switch reads the same setting.
    const flow = document.getElementById('pause-odyssey-flow');
    if (flow) {
        listen(flow, 'click', () => togglePauseFlow(flow, settingsManager));
    }

    // Odyssey: Retry orb, Back to map and Chapters close the sheet as Resume does, then hand
    // the choice to the mode, which owns the veil, the restart, the return and the list.
    settingsModal.querySelectorAll?.('.settings-pause__odyssey').forEach((button) => {
        listen(button, 'click', () => {
            document.getElementById('close-settings')?.click();
            eventBus.emit(EVENTS.ODYSSEY_PAUSE_ACTION, { action: button.dataset?.odysseyAction });
        });
    });

    // Quit game (desktop builds): the last way out, the plate's last row. Two
    // presses, as the main menu's Quit; the desktop shell still runs the game's cleanup (the
    // Odyssey save, the run's autosave) before the window closes.
    const quit = document.getElementById('settings-quit-btn');
    let quitControl = null;
    if (quit && canQuitDesktop()) {
        quit.hidden = false;
        const label = quit.querySelector('span');
        if (label) quitControl = armTwoPressQuit(quit, { label, signal });
    }

    listen(settingsModal, 'input', (event) => {
        if (event.target?.type === 'range') syncRangeFill(event.target);
    });

    if (typeof window !== 'undefined') {
        listen(window, 'modalShown', (event) => {
            if (event.detail?.modalName !== 'settings') return;
            // In a game Settings opens on the pause plate, and the game steps aside.
            const state = readPauseState();
            applySettingsContext(settingsModal, state);
            openPauseView(settingsModal, state);
            settingsModal.querySelectorAll?.('input[type="range"]').forEach(syncRangeFill);
        });
        // A sheet closed while Quit waited for its second press opens again unarmed.
        listen(window, 'modalHidden', (event) => {
            if (event.detail?.modalName !== 'settings') return;
            quitControl?.disarm();
            closePauseView();
        });
    }
}

/**
 * Credits & legal: the credits, third-party notices and licences and the privacy page, read in
 * the game (src/ui/legal/legal-documents.js), loaded when the section is first opened.
 */
/**
 * Settings › General › Online chat: chat on or off, chat in public matches (off unless turned
 * on), and the players muted on this computer (src/ui/chat-moderation.js), each with an Unmute
 * button.
 */
function setupOnlineChatSettings(listen, signal, settingsManager, settings) {
    const toggle = document.getElementById('online-chat-toggle');
    if (toggle) {
        toggle.checked = settings.onlineChat !== false;
        listen(toggle, 'change', (e) => {
            settingsManager.update({ onlineChat: e.target.checked });
            settingsManager.save();
        });
    }
    const publicToggle = document.getElementById('public-chat-toggle');
    if (publicToggle) {
        publicToggle.checked = settings.publicMatchChat === true;
        listen(publicToggle, 'change', (e) => {
            settingsManager.update({ publicMatchChat: e.target.checked });
            settingsManager.save();
        });
    }

    const list = document.getElementById('chat-muted-list');
    if (!list) return;
    const row = ({ steamId, name }) => {
        const item = document.createElement('li');
        item.className = 'chat-muted-row';
        const label = document.createElement('span');
        label.className = 'chat-muted-name';
        label.textContent = name || 'A player';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sb-btn sb-btn--quiet chat-unmute-btn';
        button.textContent = 'Unmute';
        button.setAttribute('aria-label', `Unmute ${name || 'this player'}`);
        button.addEventListener('click', () => {
            const index = [...list.querySelectorAll('.chat-unmute-btn')].indexOf(button);
            unmutePlayer(steamId);
            // The list redraws at once: keep the keyboard on the next row, or the toggle.
            const buttons = list.querySelectorAll('.chat-unmute-btn');
            (buttons[Math.min(index, buttons.length - 1)] || toggle)?.focus({ preventScroll: true });
        });
        item.append(label, button);
        return item;
    };
    const draw = () => {
        const muted = mutedPlayers();
        if (muted.length) {
            list.replaceChildren(...muted.map(row));
        } else {
            const empty = document.createElement('li');
            empty.className = 'chat-muted-empty';
            empty.textContent = 'No one is muted.';
            list.replaceChildren(empty);
        }
    };
    draw();
    const unsubscribe = onChatModerationChange(draw);
    signal.addEventListener('abort', unsubscribe, { once: true });
}

function setupLegalDocuments(listen, signal) {
    const modal = document.getElementById('settings-modal');
    const panel = document.getElementById('settings-legal');
    if (!modal || !panel) return;
    let loading = null;
    const load = () => {
        if (loading || signal.aborted) return;
        loading = import('./legal/legal-documents.js').then(({ createLegalDocumentsView }) => {
            if (signal.aborted) return null;
            const view = createLegalDocumentsView(panel, { signal });
            view.show('credits');
            return view;
        }).catch((error) => {
            loading = null;
            console.warn('[Settings] Credits & legal failed to load:', error);
        });
    };
    listen(modal, 'settingsSectionChanged', (event) => { if (event.detail?.tab === 'legal') load(); });
    if (panel.classList.contains('active')) load();
}

/**
 * Optional development reference, loaded only when its tab is first selected. Release builds
 * have no such tab (src/ui/developer-surfaces.js).
 */
function setupUrlParameterReference(listen, signal) {
    const modal = document.getElementById('settings-modal');
    const panel = document.getElementById('settings-url-parameters');
    if (!modal || !panel) return;
    if (!developerSurfacesEnabled()) {
        document.getElementById('settings-tab-url-parameters')?.remove();
        panel.remove();
        return;
    }
    let loading = null;
    const load = () => {
        if (loading || signal.aborted) return;
        panel.innerHTML = '<p class="setting-help" role="status">Loading URL parameter reference…</p>';
        loading = import('./url-parameters/UrlParametersView.js').then(({ UrlParametersView }) => {
            if (signal.aborted) return null;
            return new UrlParametersView(panel, { signal });
        }).catch((error) => {
            if (signal.aborted) return;
            loading = null;
            panel.innerHTML = '<p class="setting-help" role="status">The reference could not load. '
                + 'Switch sections and return to try again.</p>';
            console.warn('[Settings] URL parameter reference failed to load:', error);
        });
    };
    listen(modal, 'settingsSectionChanged', (event) => { if (event.detail?.tab === 'url-parameters') load(); });
    if (panel.classList.contains('active')) load();
}

/**
 * Initializes settings UI elements
 * @param {SettingsManager} settingsManager - Settings manager instance
 * @param {Object} callbacks - Callback functions
 */
export function initializeSettingsUI(settingsManager, callbacks) {
    cancelSettingsCapture(settingsManager);
    settingsManager.uiAbortController?.abort();
    const controller = new AbortController();
    settingsManager.uiAbortController = controller;
    const listen = (target, type, handler, options = {}) => {
        target.addEventListener(type, handler, { ...options, signal: controller.signal });
    };
    const finishInteraction = () => {
        cancelSettingsCapture(settingsManager);
        settingsManager.flushPendingSave?.();
    };
    if (typeof window !== 'undefined') {
        listen(window, 'modalHidden', (event) => {
            if (event.detail?.modalName === 'settings') finishInteraction();
        });
        listen(window, 'pagehide', finishInteraction);
    }
    const persistSlider = () => {
        if (settingsManager.scheduleSave) settingsManager.scheduleSave();
        else settingsManager.save();
    };
    let settings = settingsManager.get();

    let bindingsUpdated = false;
    GAMEPAD_BINDING_KEYS.forEach((key, index) => {
        if (!settings[key]) {
            settingsManager.update({ [key]: { ...DEFAULT_GAMEPAD_BINDINGS[index] } }, false);
            bindingsUpdated = true;
        }
    });
    if (bindingsUpdated) {
        settings = settingsManager.get();
        settingsManager.save();
    }

    // Setup tab switching
    setupSettingsTabs();
    setupLegalDocuments(listen, controller.signal);
    setupUrlParameterReference(listen, controller.signal);
    setupOnlineChatSettings(listen, controller.signal, settingsManager, settings);

    // Setup controls sub-tab switching
    setupControlsSubTabs();

    const detectControllersBtn = document.getElementById('detect-controllers');
    if (detectControllersBtn) {
        listen(detectControllersBtn, 'click', () => {
            if (callbacks && typeof callbacks.onGamepadRescan === 'function') {
                callbacks.onGamepadRescan();
            }
        });
    }

    const resetBindingsBtn = document.getElementById('reset-all-bindings');
    if (resetBindingsBtn) {
        listen(resetBindingsBtn, 'click', () => {
            if (callbacks && typeof callbacks.onResetGamepadBindings === 'function') {
                callbacks.onResetGamepadBindings();
            }
        });
    }

    const applyKeyDefaults = (key) => {
        const defaults = DEFAULT_SETTINGS[key] || DEFAULT_CONFIG[key];
        if (!defaults) return;
        settingsManager.update({ [key]: { ...defaults } });
        settingsManager.save();
        updateControlsDisplay(settingsManager.get());
        updateKeyboardControlsDisplay(settingsManager.get());
        updateSerenityControlsDisplay(settingsManager.get());
    };

    const applyGamepadDefaults = (key) => {
        const defaults = DEFAULT_SETTINGS[key] || DEFAULT_CONFIG[key];
        if (!defaults) return;
        settingsManager.update({ [key]: { ...defaults } });
        settingsManager.save();
        updateGamepadControlsDisplay(settingsManager.get());
        updateSerenityControlsDisplay(settingsManager.get());
    };

    const bindingResetHandlers = {
        'keyboard-player1': () => applyKeyDefaults('keyBindings'),
        'keyboard-player2': () => applyKeyDefaults('player2KeyBindings'),
        'keyboard-serenity': () => applyKeyDefaults('serenityKeyBindings'),
        'gamepad-player1': () => applyGamepadDefaults('gamepadBindings'),
        'gamepad-player2': () => applyGamepadDefaults('player2GamepadBindings'),
        'gamepad-player3': () => applyGamepadDefaults('player3GamepadBindings'),
        'gamepad-player4': () => applyGamepadDefaults('player4GamepadBindings'),
        'gamepad-serenity': () => applyGamepadDefaults('serenityGamepadBindings'),
    };

    document.querySelectorAll('[data-reset-target]').forEach((button) => {
        listen(button, 'click', () => {
            const target = button.getAttribute('data-reset-target');
            const handler = bindingResetHandlers[target];
            if (handler) {
                handler();
                button.blur();
            }
        });
    });

    // Change Game Mode button - returns to start modal
    const changeGameModeBtn = document.getElementById('change-game-mode-btn');
    if (changeGameModeBtn) {
        listen(changeGameModeBtn, 'click', () => {
            console.log('[Settings] Change Game Mode button clicked');
            if (callbacks && callbacks.onChangeGameMode) {
                callbacks.onChangeGameMode();
            }
        });
    }

    const bindTimingSlider = (sliderId, valueId, settingKey, fallbackValue) => {
        const slider = document.getElementById(sliderId);
        const value = document.getElementById(valueId);
        if (!slider || !value) return;

        const initialValue = Number(settings[settingKey] ?? fallbackValue);
        slider.value = Number.isFinite(initialValue) ? initialValue : fallbackValue;
        value.textContent = slider.value;

        listen(slider, 'input', (event) => {
            const parsedValue = parseInt(event.target.value, 10);
            const numericValue = Number.isFinite(parsedValue) ? parsedValue : fallbackValue;
            settingsManager.update({ [settingKey]: numericValue });
            value.textContent = String(numericValue);
            persistSlider();
        });
    };

    bindTimingSlider('das-delay', 'das-delay-value', 'dasDelay', DEFAULT_CONFIG.dasDelay);
    bindTimingSlider('das-interval', 'das-interval-value', 'dasInterval', DEFAULT_CONFIG.dasInterval);
    bindTimingSlider('soft-drop-interval', 'soft-drop-interval-value', 'softDropInterval', DEFAULT_CONFIG.softDropInterval);

    // Music volume slider
    const musicVolumeSlider = document.getElementById('music-volume');
    const musicVolumeValue = document.getElementById('music-volume-value');
    if (musicVolumeSlider && musicVolumeValue) {
        musicVolumeSlider.value = settings.musicVolume * 100;
        musicVolumeValue.textContent = Math.round(settings.musicVolume * 100);

        listen(musicVolumeSlider, 'input', (e) => {
            const volume = parseInt(e.target.value, 10) / 100;
            settingsManager.update({ musicVolume: volume });
            musicVolumeValue.textContent = e.target.value;
            persistSlider();
        });
    }

    // SFX volume slider
    const sfxVolumeSlider = document.getElementById('sfx-volume');
    const sfxVolumeValue = document.getElementById('sfx-volume-value');
    if (sfxVolumeSlider && sfxVolumeValue) {
        sfxVolumeSlider.value = settings.sfxVolume * 100;
        sfxVolumeValue.textContent = Math.round(settings.sfxVolume * 100);

        listen(sfxVolumeSlider, 'input', (e) => {
            const volume = parseInt(e.target.value, 10) / 100;
            settingsManager.update({ sfxVolume: volume });
            sfxVolumeValue.textContent = e.target.value;
            persistSlider();
        });
    }

    if (typeof window !== 'undefined') {
        listen(window, 'modalShown', (event) => {
            if (event.detail?.modalName === 'settings') reflectSavedControls(settingsManager.get());
        });
        listen(window, 'settingsChanged', (event) => {
            reflectSavedControls(settingsManager.get(), event.detail || {});
        });
    }

    // Random theme interval slider
    const randomThemeIntervalSlider = document.getElementById('random-theme-interval');
    const randomThemeIntervalValue = document.getElementById('random-theme-interval-value');
    if (randomThemeIntervalSlider && randomThemeIntervalValue) {
        randomThemeIntervalSlider.value = settings.randomThemeInterval;
        randomThemeIntervalValue.textContent = settings.randomThemeInterval;

        listen(randomThemeIntervalSlider, 'input', (e) => {
            const interval = parseInt(e.target.value, 10);
            settingsManager.update({ randomThemeInterval: interval });
            randomThemeIntervalValue.textContent = e.target.value;
            persistSlider();
        });
    }

    // Background mode selector
    const bgModeSelect = document.getElementById('background-mode');
    if (bgModeSelect) {
        bgModeSelect.value = settings.backgroundMode;

        const handleModeChange = (mode) => {
            if (mode === 'Random') {
                setRandomIntervalVisibility(true);
            } else {
                // 'Level' or 'Specific'
                setRandomIntervalVisibility(false);
            }
        };

        handleModeChange(settings.backgroundMode);

        listen(bgModeSelect, 'change', (e) => {
            const mode = e.target.value;
            settingsManager.update({ backgroundMode: mode });

            if (callbacks.onBackgroundModeChange) {
                callbacks.onBackgroundModeChange(mode);
            }

            handleModeChange(mode);
            settingsManager.save();
        });
    }

    // Theme-Linked SFX toggle
    const themeLinkedSfxSelect = document.getElementById('theme-linked-sfx');
    if (themeLinkedSfxSelect) {
        themeLinkedSfxSelect.checked = !!(settings.themeLinkedSfx ?? false);

        listen(themeLinkedSfxSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ themeLinkedSfx: enabled });
            settingsManager.save();
            console.log(`[Settings] Theme-linked SFX ${enabled ? 'enabled' : 'disabled'}`);

            if (callbacks.onThemeLinkedSfxChange) {
                callbacks.onThemeLinkedSfxChange(enabled);
            }
        });
    }

    // Reduce motion (audit UI-06): read across the board effects, HUDs, Odyssey and the
    // worlds, which also follow the system's reduced-motion preference.
    const reducedMotionToggle = document.getElementById('reduced-motion');
    if (reducedMotionToggle) {
        reducedMotionToggle.checked = !!settings.reducedMotion;
        listen(reducedMotionToggle, 'change', (e) => {
            settingsManager.update({ reducedMotion: e.target.checked });
            settingsManager.save();
        });
    }

    // Reduce flashing effects (photosensitivity, ADR-0021): its own switch, apart from motion.
    // The worlds, the board and the HUD read it live (src/utils/photosensitivity.js); main.js
    // keeps the stylesheet's html.sb-reduce-flashing hook in step.
    const reduceFlashingToggle = document.getElementById('reduce-flashing');
    if (reduceFlashingToggle) {
        reduceFlashingToggle.checked = !!settings.reduceFlashing;
        listen(reduceFlashingToggle, 'change', (e) => {
            settingsManager.update({ reduceFlashing: e.target.checked });
            settingsManager.save();
        });
    }

    // Piece lock ripple toggle & custom color picker
    const pieceLockRippleSelect = document.getElementById('piece-lock-ripple');

    if (pieceLockRippleSelect) {
        pieceLockRippleSelect.checked = !!settings.pieceLockRipple;

        listen(pieceLockRippleSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ pieceLockRipple: enabled });
            settingsManager.save();
        });
    }

    // Combo popup effect toggle
    const comboPopupSelect = document.getElementById('combo-popup-effect');
    if (comboPopupSelect) {
        comboPopupSelect.checked = !!settings.comboPopupEffect;

        listen(comboPopupSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ comboPopupEffect: enabled });
            settingsManager.save();
        });
    }

    // Line clear effects toggle
    const lineClearEffectsSelect = document.getElementById('line-clear-effects');
    if (lineClearEffectsSelect) {
        lineClearEffectsSelect.checked = !!settings.lineClearEffects;

        listen(lineClearEffectsSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ lineClearEffects: enabled });
            settingsManager.save();
        });
    }

    // Background combo effects toggle
    const backgroundComboEffectsSelect = document.getElementById('background-combo-effects');
    if (backgroundComboEffectsSelect) {
        backgroundComboEffectsSelect.checked = !!settings.backgroundComboEffects;

        listen(backgroundComboEffectsSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ backgroundComboEffects: enabled });
            settingsManager.save();
        });
    }

    // Theme-based tetrominos toggle
    const themeBasedTetrominosSelect = document.getElementById('theme-based-tetrominos');
    if (themeBasedTetrominosSelect) {
        themeBasedTetrominosSelect.checked = !!(settings.themeBasedTetrominos ?? true);

        listen(themeBasedTetrominosSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ themeBasedTetrominos: enabled });
            settingsManager.save();
            console.log(`[Settings] Theme-based tetrominos ${enabled ? 'enabled' : 'disabled'}`);
        });
    }

    // Sound effects selector
    const sfxSetSelect = document.getElementById('sfx-set');
    if (sfxSetSelect) {
        sfxSetSelect.value = settings.soundSet || 'Zen';

        listen(sfxSetSelect, 'change', (e) => {
            const soundSet = e.target.value;
            settingsManager.update({ soundSet });

            if (callbacks.onSoundSetChange) {
                callbacks.onSoundSetChange(soundSet);
            }

            settingsManager.save();
        });
    }

    // Theme-linked music toggle
    const themeLinkedSelect = document.getElementById('theme-linked-mode');
    if (themeLinkedSelect) {
        themeLinkedSelect.checked = !!settings.themeLinkedMode;

        listen(themeLinkedSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ themeLinkedMode: enabled });

            if (callbacks.onThemeLinkedModeChange) {
                callbacks.onThemeLinkedModeChange(enabled);
            }

            settingsManager.save();
        });
    }

    // Auto theme change toggle
    const autoThemeChangeSelect = document.getElementById('auto-theme-change');
    if (autoThemeChangeSelect) {
        autoThemeChangeSelect.checked = !!settings.autoThemeChange;

        listen(autoThemeChangeSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ autoThemeChange: enabled });

            if (callbacks.onAutoThemeChangeToggle) {
                callbacks.onAutoThemeChangeToggle(enabled);
            }

            settingsManager.save();
        });
    }

    // Gamepad enabled toggle
    const gamepadEnabledSelect = document.getElementById('gamepad-enabled');
    if (gamepadEnabledSelect) {
        gamepadEnabledSelect.value = settings.gamepadEnabled ? 'true' : 'false';

        listen(gamepadEnabledSelect, 'change', (e) => {
            const enabled = e.target.value === 'true';
            settingsManager.update({ gamepadEnabled: enabled });

            if (callbacks.onGamepadEnabledChange) {
                callbacks.onGamepadEnabledChange(enabled);
            }

            settingsManager.save();
        });
    }

    // Display Settings (Phase 1)
    // Resolution is always auto - use Render Quality for performance tuning

    // Display mode selector
    const displayModeSelect = document.getElementById('display-mode');
    if (displayModeSelect) {
        displayModeSelect.value = settings.displayMode || 'windowed';

        listen(displayModeSelect, 'change', (e) => {
            const displayMode = e.target.value;
            settingsManager.update({ displayMode });
            settingsManager.save();

            // Apply settings immediately
            if (callbacks.onDisplaySettingsApply) {
                callbacks.onDisplaySettingsApply(settingsManager.get());
            }
        });
    }

    // Graphics quality selector
    const graphicsQualitySelect = document.getElementById('graphics-quality');
    if (graphicsQualitySelect) {
        graphicsQualitySelect.value = settings.effectQuality || 'High';

        listen(graphicsQualitySelect, 'change', (e) => {
            const quality = e.target.value;
            settingsManager.update({ effectQuality: quality });
            settingsManager.save();

            // Update performance monitor quality mode if it's active
            if (typeof window !== 'undefined' && window.perfMonitor) {
                import('../utils/performance-monitor.js').then(({ performanceMonitor }) => {
                    performanceMonitor.setQualityMode(quality);
                });
            }

            console.log(`[Settings] Graphics quality changed to: ${quality}`);
        });
    }

    // FPS target selector
    const fpsTargetSelect = document.getElementById('fps-target');
    if (fpsTargetSelect) {
        fpsTargetSelect.value = String(settings.targetFrameRate || 60);

        listen(fpsTargetSelect, 'change', (e) => {
            const fps = parseInt(e.target.value, 10);
            settingsManager.update({ targetFrameRate: fps });
            settingsManager.save();

            console.log(`[Settings] Target frame rate changed to: ${fps}`);

            if (callbacks.onFrameRateSettingsApply) {
                callbacks.onFrameRateSettingsApply(settingsManager.get());
            }
        });
    }

    // VSync toggle
    const vsyncToggle = document.getElementById('vsync-toggle');
    if (vsyncToggle) {
        vsyncToggle.checked = (settings.vsyncEnabled ?? true);

        listen(vsyncToggle, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ vsyncEnabled: enabled });
            settingsManager.save();

            console.log(`[Settings] VSync ${enabled ? 'enabled' : 'disabled'}`);

            if (callbacks.onFrameRateSettingsApply) {
                callbacks.onFrameRateSettingsApply(settingsManager.get());
            }
        });
    }

    // Anti-aliasing toggle
    const pauseOnFocusLossToggle = document.getElementById('pause-on-focus-loss');
    if (pauseOnFocusLossToggle) {
        pauseOnFocusLossToggle.checked = settings.pauseOnFocusLoss ?? true;
        listen(pauseOnFocusLossToggle, 'change', (e) => {
            settingsManager.update({ pauseOnFocusLoss: e.target.checked });
            settingsManager.save();
        });
    }

    const antialiasToggle = document.getElementById('antialiasing-toggle');
    if (antialiasToggle) {
        antialiasToggle.checked = (settings.enableAntialiasing ?? true);

        listen(antialiasToggle, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ enableAntialiasing: enabled });
            settingsManager.save();

            console.log(`[Settings] Anti-aliasing ${enabled ? 'enabled' : 'disabled'}`);

            // Apply immediately - affects newly created theme renderers
            if (callbacks.onDisplaySettingsApply) {
                callbacks.onDisplaySettingsApply(settingsManager.get());
            }
        });
    }

    // FPS counter toggle
    const showFPSCounter = document.getElementById('show-fps-counter');
    if (showFPSCounter) {
        showFPSCounter.checked = !!settings.showFPSCounter;

        listen(showFPSCounter, 'change', (e) => {
            const show = e.target.checked;
            settingsManager.update({ showFPSCounter: show });
            settingsManager.save();

            console.log(`[Settings] FPS counter ${show ? 'shown' : 'hidden'}`);

            // Apply immediately
            if (callbacks.onDisplaySettingsApply) {
                callbacks.onDisplaySettingsApply(settingsManager.get());
            }
        });
    }

    const customCursorEnabledSelect = document.getElementById('custom-cursor-enabled');
    const customCursorIntensitySelect = document.getElementById('custom-cursor-intensity');
    const customCursorVisibilitySelect = document.getElementById('custom-cursor-visibility');
    const customCursorMotionSelect = document.getElementById('custom-cursor-motion');

    const syncCustomCursorControlAvailability = (enabled) => {
        [customCursorIntensitySelect, customCursorVisibilitySelect, customCursorMotionSelect].forEach((control) => {
            if (!control) return;
            control.disabled = !enabled;
        });
    };

    if (customCursorEnabledSelect) {
        customCursorEnabledSelect.checked = (settings.customCursorEnabled ?? true);
        syncCustomCursorControlAvailability(customCursorEnabledSelect.checked);

        listen(customCursorEnabledSelect, 'change', (e) => {
            const enabled = e.target.checked;
            settingsManager.update({ customCursorEnabled: enabled });
            settingsManager.save();
            syncCustomCursorControlAvailability(enabled);
        });
    }

    if (customCursorIntensitySelect) {
        customCursorIntensitySelect.value = settings.customCursorIntensity || 'standard';
        listen(customCursorIntensitySelect, 'change', (e) => {
            settingsManager.update({ customCursorIntensity: e.target.value });
            settingsManager.save();
        });
    }

    if (customCursorVisibilitySelect) {
        customCursorVisibilitySelect.value = settings.customCursorVisibilityPreset || 'standard';
        listen(customCursorVisibilitySelect, 'change', (e) => {
            settingsManager.update({ customCursorVisibilityPreset: e.target.value });
            settingsManager.save();
        });
    }

    if (customCursorMotionSelect) {
        customCursorMotionSelect.value = settings.customCursorReducedMotion || 'system';
        listen(customCursorMotionSelect, 'change', (e) => {
            settingsManager.update({ customCursorReducedMotion: e.target.value });
            settingsManager.save();
        });
    }

    // Render quality slider (controls background theme render resolution)
    const renderQualitySlider = document.getElementById('render-quality');
    const renderQualityValue = document.getElementById('render-quality-value');

    // Helper function to get descriptive label for render quality
    const getRenderQualityLabel = (percent) => {
        if (percent <= 50) return 'Performance';
        if (percent <= 65) return 'Low';
        if (percent <= 80) return 'Balanced';
        if (percent <= 95) return 'High';
        if (percent <= 105) return 'Native';
        return 'Quality';
    };

    if (renderQualitySlider && renderQualityValue) {
        // The worlds apply 50-125 % (clampRenderScale in utils/desktop-performance-policy.js); a scale
        // saved above that by an older slider shows as what is drawn.
        const currentScale = Math.min(1.25, Math.max(0.5, settings.renderScale ?? 1.0));
        const currentPercent = Math.round(currentScale * 100);
        renderQualitySlider.value = currentPercent;
        renderQualityValue.textContent = `${currentPercent}% (${getRenderQualityLabel(currentPercent)})`;

        listen(renderQualitySlider, 'input', (e) => {
            const percent = parseInt(e.target.value, 10);
            const scale = percent / 100;
            renderQualityValue.textContent = `${percent}% (${getRenderQualityLabel(percent)})`;

            settingsManager.update({ renderScale: scale });
            persistSlider();

            console.log(`[Settings] Render quality changed to: ${percent}% (${getRenderQualityLabel(percent)})`);

            // Apply immediately - will affect newly created theme renderers
            if (callbacks.onDisplaySettingsApply) {
                callbacks.onDisplaySettingsApply(settingsManager.get());
            }
        });
    }

    // Background Tab Behavior (throttling when tab is hidden)
    const backgroundTabBehaviorSelect = document.getElementById('background-tab-behavior');
    if (backgroundTabBehaviorSelect) {
        backgroundTabBehaviorSelect.value = settings.backgroundTabBehavior || 'reduce';

        listen(backgroundTabBehaviorSelect, 'change', (e) => {
            const behavior = e.target.value;
            settingsManager.update({ backgroundTabBehavior: behavior });
            settingsManager.save();

            console.log(`[Settings] Background tab behavior changed to: ${behavior}`);

            // Apply immediately
            if (callbacks.onBackgroundTabBehaviorChange) {
                callbacks.onBackgroundTabBehaviorChange(behavior);
            }
        });
    }

    const desktopDevToolsSetting = document.getElementById('desktop-devtools-setting');
    const openDevToolsBtn = document.getElementById('open-devtools-btn');
    const openDevToolsStatus = document.getElementById('open-devtools-status');
    const openDesktopDebugTool = window.electronAPI?.openRendererDebugger || window.electronAPI?.openDevTools;
    if (desktopDevToolsSetting && openDevToolsBtn && openDesktopDebugTool && developerSurfacesEnabled()) {
        const DEVTOOLS_BUTTON_TIMEOUT_MS = 5000;
        let pendingDevToolsRequestId = null;
        let pendingDevToolsTimeoutId = null;
        let remoteDebuggingUrl = null;
        let usesExternalDebugger = false;

        const getPrimaryButtonLabel = () => (
            usesExternalDebugger ? 'Open renderer debugger' : 'Open DevTools'
        );

        const setStatus = (message, tone = 'info') => {
            if (!openDevToolsStatus) {
                return;
            }

            openDevToolsStatus.hidden = !message;
            openDevToolsStatus.textContent = message || '';

            // Colour by tone lives in keystone-settings.css.
            openDevToolsStatus.dataset.tone = tone;
        };

        const clearPendingDevToolsRequest = () => {
            if (pendingDevToolsTimeoutId !== null) {
                clearTimeout(pendingDevToolsTimeoutId);
                pendingDevToolsTimeoutId = null;
            }
            pendingDevToolsRequestId = null;
        };

        const queueButtonReset = (delayMs = 1800) => {
            window.setTimeout(() => {
                openDevToolsBtn.disabled = false;
                openDevToolsBtn.textContent = getPrimaryButtonLabel();
            }, delayMs);
        };

        const applyDiagnosticsSnapshot = (diagnostics) => {
            if (diagnostics?.remoteDebuggingUrl) {
                ({ remoteDebuggingUrl } = diagnostics);
            }
            if (diagnostics?.debugToolsStatus?.packagedExternalDebugger) {
                usesExternalDebugger = true;
                openDevToolsBtn.textContent = getPrimaryButtonLabel();
            }
            return diagnostics;
        };

        const formatFailureMessage = (payload = {}, diagnostics = null) => {
            const logPath = payload.logPath || diagnostics?.logPath || null;
            const failureKind = payload.failureKind || 'error';
            let message = usesExternalDebugger
                ? 'Renderer debugger open failed.'
                : 'DevTools open failed.';

            if (failureKind === 'timeout') {
                message = usesExternalDebugger
                    ? 'Renderer debugger did not report a successful launch before the timeout.'
                    : 'DevTools did not report a successful open before the timeout.';
            } else if (failureKind === 'closed-before-open') {
                message = 'DevTools closed before the open request completed.';
            } else if (payload.errorMessage) {
                message = `${usesExternalDebugger ? 'Renderer debugger' : 'DevTools'} open failed: ${payload.errorMessage}`;
            }

            const lastEntry = diagnostics?.entries?.[diagnostics.entries.length - 1];
            const lastEntryHint = lastEntry?.type ? ` Last event: ${lastEntry.type}.` : '';
            const logHint = logPath ? ` See ${logPath}.` : '';
            const remoteHint = remoteDebuggingUrl
                ? ` Renderer debugger base URL: ${remoteDebuggingUrl}.`
                : '';

            return `${message}${lastEntryHint}${logHint}${remoteHint}`;
        };

        desktopDevToolsSetting.hidden = false;
        Promise.all([
            window.electronAPI.getDevToolsDiagnostics?.(),
            window.electronAPI.getDebugToolsStatus?.(),
        ]).then(([diagnostics, debugToolsStatus]) => {
            applyDiagnosticsSnapshot({
                ...diagnostics,
                debugToolsStatus: debugToolsStatus || diagnostics?.debugToolsStatus,
            });
            if (debugToolsStatus?.packagedExternalDebugger) {
                usesExternalDebugger = true;
                openDevToolsBtn.textContent = getPrimaryButtonLabel();
            }
            if (remoteDebuggingUrl) {
                setStatus(
                    usesExternalDebugger
                        ? `Renderer debugger available at ${remoteDebuggingUrl}.`
                        : `Remote inspector available at ${remoteDebuggingUrl}.`,
                    'info',
                );
            }
        }).catch((error) => {
            console.warn('[Settings] Failed to load DevTools diagnostics:', error);
        });

        if (!openDevToolsBtn.dataset.devtoolsBound) {
            openDevToolsBtn.dataset.devtoolsBound = 'true';

            window.electronAPI.onRuntimeEvent?.(async (payload) => {
                if (!payload?.type || payload.requestId !== pendingDevToolsRequestId) {
                    return;
                }

                if (payload.type === 'devtools-opened') {
                    clearPendingDevToolsRequest();
                    const external = payload.external || usesExternalDebugger;
                    let openedLabel = external ? 'Debugger opened' : 'DevTools open';
                    if (payload.alreadyOpen) openedLabel = 'Already open';
                    openDevToolsBtn.textContent = openedLabel;
                    let openedStatus = remoteDebuggingUrl
                        ? `DevTools opened. Remote inspector available at ${remoteDebuggingUrl}.`
                        : 'DevTools opened.';
                    if (external) {
                        const debuggerUrl = payload.debuggerUrl || remoteDebuggingUrl || '';
                        openedStatus = `Renderer debugger opened. ${debuggerUrl}`.trim();
                    }
                    setStatus(openedStatus, 'success');
                    queueButtonReset();
                    return;
                }

                if (payload.type === 'devtools-open-failed') {
                    clearPendingDevToolsRequest();
                    openDevToolsBtn.textContent = payload.failureKind === 'timeout' ? 'Timed out' : 'Could not open';

                    try {
                        const diagnostics = applyDiagnosticsSnapshot(
                            await window.electronAPI.getDevToolsDiagnostics?.(),
                        );
                        setStatus(formatFailureMessage(payload, diagnostics), 'error');
                    } catch (error) {
                        setStatus(formatFailureMessage(payload), 'error');
                    }

                    queueButtonReset(2200);
                }
            });

            listen(openDevToolsBtn, 'click', async () => {
                clearPendingDevToolsRequest();
                openDevToolsBtn.disabled = true;
                openDevToolsBtn.textContent = usesExternalDebugger ? 'Opening debugger…' : 'Opening…';
                setStatus(
                    usesExternalDebugger
                        ? 'Request accepted. Waiting for the external renderer debugger to launch...'
                        : 'Request accepted. Waiting for the main process to report the result...',
                    'info',
                );

                try {
                    const result = await openDesktopDebugTool();
                    if (!result?.accepted || !result?.requestId) {
                        throw new Error('Main process did not accept the DevTools request.');
                    }

                    pendingDevToolsRequestId = result.requestId;
                    if (result.alreadyOpen) {
                        clearPendingDevToolsRequest();
                        openDevToolsBtn.textContent = 'Already open';
                        setStatus(
                            remoteDebuggingUrl
                                ? `DevTools already open. Remote inspector available at ${remoteDebuggingUrl}.`
                                : 'DevTools already open.',
                            'success',
                        );
                        queueButtonReset();
                        return;
                    }

                    pendingDevToolsTimeoutId = window.setTimeout(async () => {
                        if (pendingDevToolsRequestId !== result.requestId) {
                            return;
                        }

                        clearPendingDevToolsRequest();
                        openDevToolsBtn.textContent = 'Timed out';

                        try {
                            const diagnostics = applyDiagnosticsSnapshot(
                                await window.electronAPI.getDevToolsDiagnostics?.(),
                            );
                            setStatus(formatFailureMessage({ failureKind: 'timeout' }, diagnostics), 'error');
                        } catch (error) {
                            setStatus(formatFailureMessage({ failureKind: 'timeout' }), 'error');
                        }

                        queueButtonReset(2200);
                    }, DEVTOOLS_BUTTON_TIMEOUT_MS);
                } catch (error) {
                    clearPendingDevToolsRequest();
                    console.error('[Settings] Error opening DevTools:', error);
                    openDevToolsBtn.textContent = 'Could not open';

                    try {
                        const diagnostics = applyDiagnosticsSnapshot(
                            await window.electronAPI.getDevToolsDiagnostics?.(),
                        );
                        setStatus(
                            formatFailureMessage({ failureKind: 'error', errorMessage: error.message }, diagnostics),
                            'error',
                        );
                    } catch (diagnosticsError) {
                        setStatus(
                            formatFailureMessage({ failureKind: 'error', errorMessage: error.message }),
                            'error',
                        );
                    }

                    queueButtonReset(2200);
                }
            });
        }
    }

    // Gamepad deadzone slider
    const gamepadDeadzoneSlider = document.getElementById('gamepad-deadzone');
    const gamepadDeadzoneValue = document.getElementById('gamepad-deadzone-value');
    if (gamepadDeadzoneSlider && gamepadDeadzoneValue) {
        gamepadDeadzoneSlider.value = Math.round(settings.gamepadDeadzone * 100);
        gamepadDeadzoneValue.textContent = Math.round(settings.gamepadDeadzone * 100);

        listen(gamepadDeadzoneSlider, 'input', (e) => {
            const deadzone = parseInt(e.target.value, 10) / 100;
            settingsManager.update({ gamepadDeadzone: deadzone });

            if (callbacks.onGamepadDeadzoneChange) {
                callbacks.onGamepadDeadzoneChange(deadzone);
            }

            gamepadDeadzoneValue.textContent = e.target.value;
            persistSlider();
        });
    }

    // Initialize key bindings listeners
    const keyInputs = document.querySelectorAll('.key-input:not(.gamepad-input)');
    keyInputs.forEach((input) => {
        prepareBindingTile(input, listen);
        const context = getKeyboardBindingContext(input.id);
        const currentBindings = settings[context.bindingsKey] || context.defaultBindings;

        if (currentBindings && currentBindings[context.action]) {
            renderKeyBinding(input, currentBindings[context.action]);
        }

        listen(input, 'click', () => {
            if (input.classList.contains('listening') || captureJustEnded(input)) return;
            startKeyboardBindingCapture(input, settingsManager, () => {
                const refreshedSettings = settingsManager.get();
                updateControlsDisplay(refreshedSettings);
                updateKeyboardControlsDisplay(refreshedSettings);
                updateSerenityControlsDisplay(refreshedSettings);
            });
        });
    });

    const gamepadInputs = document.querySelectorAll('.gamepad-input');
    gamepadInputs.forEach((input) => {
        prepareBindingTile(input, listen);
        const context = getGamepadBindingContext(input.id);
        const currentBindings = settings[context.bindingsKey] || context.defaultBindings;
        renderPadBinding(input, currentBindings[context.action]);
        listen(input, 'click', () => {
            if (input.classList.contains('listening') || captureJustEnded(input)) return;
            handleGamepadBinding(input, settingsManager, () => {
                const refreshedSettings = settingsManager.get();
                updateGamepadControlsDisplay(refreshedSettings);
                updateSerenityControlsDisplay(refreshedSettings);
            });
        });
    });

    setupSettingsSheet(listen, controller.signal, settingsManager);

    document.querySelectorAll('#settings-modal input[type="range"]').forEach((slider) => {
        listen(slider, 'change', () => settingsManager.flushPendingSave?.());
        syncRangeFill(slider);
    });

    // Update controls display
    settings = settingsManager.get();
    updateControlsDisplay(settings);
    updateGamepadControlsDisplay(settings);
    updateSerenityControlsDisplay(settings);
}

/**
 * Sets random interval visibility based on background mode
 * @param {boolean} visible - Whether random interval should be visible
 */
export function setRandomIntervalVisibility(visible) {
    const intervalControl = document.getElementById('random-theme-interval-setting');
    if (intervalControl) {
        intervalControl.hidden = !visible;
    }
}
