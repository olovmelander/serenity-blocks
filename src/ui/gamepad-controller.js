/**
 * @fileoverview Gamepad Controller for Serenity Blocks
 * Handles Xbox controllers and other Bluetooth gamepads
 * Supports up to 4 controllers for local multiplayer
 *
 * One meaning per button, in every mode (docs/CONTROLLER_UX_2026-11.md): Menu (Start) is
 * Settings and the pause sheet; View (Select) is the Serenity Hub (Serenity's `toggleHub`
 * binding; Stillfall's View is its puzzle atlas); A chooses and B goes back in every menu; the
 * D-pad and left stick move focus and repeat when held; LB / RB change tabs; the right stick
 * scrolls a menu (in Infinity's play it looks around the tower). A Steam invite answers to A / B
 * outside play. Panels over the board (Stillfall's atlas, a replay's bar, a spectator's spotlight,
 * the Odyssey finale) take the pad first through setPanelControls.
 */

import { performanceMonitor } from '../utils/performance-monitor.js';
import { readGamepads } from './gamepad-access.js';
import { FOCUSABLE_SELECTOR, SpatialNavigation } from './spatial-navigation.js';
import { getInputMode, hasGamepadActivity, markInputMode } from './keystone/input-mode.js';
import {
    getOpenSheet, getSheetBackControl, getSheetContainer, getSheetFocusables, getSheetInitialFocus,
} from './sheet-input.js';
import { getTopLayerElement, goBackFromTopLayer } from './components/mp-sheet.js';
import { COLS, ROWS } from '../core/constants.js';
import { beginHold, holdDelta } from './hold-timing.js';
import { advanceDas, advanceSoftDrop } from '../core/das.js';
import { clearPlayerInput, enqueueInputEdge } from '../core/player-input-state.js';
import { createOdysseyShowcasePadControls } from './odyssey/odyssey-showcase-input.js';
import { createOdysseyMapPadControls } from './odyssey/odyssey-map-input.js';
import { createOdysseyCharmPadControls } from './odyssey/odyssey-charm-input.js';
import { isGameOverArmed } from './game-over-arm.js';
import { canOpenSerenityHub, openSerenityHub } from './serenity-hub/hub-launcher.js';
import { captureEndedRecently } from './binding-capture-settle.js';
import { getOpenSelectList, openSelectList } from './components/cosmic-select.js';
import { dockButtons, dockStep, firstFocusCard } from './main-menu/menu-walk.js';
import { createBreathingGuidePadControls } from './effects/breathing/breathing-guide-pad.js';
import { closeSettingsOutright, isPausePlate } from './pause-plate.js';

const INSTANT_DAS_REPEAT_LIMIT = COLS;
const INSTANT_SOFT_DROP_REPEAT_LIMIT = ROWS;
/** One menu press from two controllers this close together is one press (claimMenuAction). */
const MENU_PRESS_MERGE_MS = 60;
/** The stick's deadzone stays in this range whatever was saved: 0 let a resting stick drift. */
const MIN_DEADZONE = 0.1;
const MAX_DEADZONE = 0.9;

/**
 * Button mappings for standard gamepad (Xbox layout)
 * Based on the W3C Gamepad API standard mapping
 */
const BUTTON_MAP = {
    A: 0, // Bottom button (A on Xbox, Cross on PS)
    B: 1, // Right button (B on Xbox, Circle on PS)
    X: 2, // Left button (X on Xbox, Square on PS)
    Y: 3, // Top button (Y on Xbox, Triangle on PS)
    LB: 4, // Left bumper
    RB: 5, // Right bumper
    LT: 6, // Left trigger
    RT: 7, // Right trigger
    SELECT: 8, // Select/Back/Share button
    START: 9, // Start/Menu/Options button
    L_STICK: 10, // Left stick press
    R_STICK: 11, // Right stick press
    D_UP: 12, // D-pad up
    D_DOWN: 13, // D-pad down
    D_LEFT: 14, // D-pad left
    D_RIGHT: 15, // D-pad right
};

/**
 * Axis mappings for standard gamepad
 */
const AXIS_MAP = {
    LEFT_STICK_X: 0,
    LEFT_STICK_Y: 1,
    RIGHT_STICK_X: 2,
    RIGHT_STICK_Y: 3,
};

/** What each standard-mapping button is called on screen (Xbox names; ☰ is Menu/Start). */
const PAD_BUTTON_LABELS = Object.freeze([
    'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', '☰', 'L3', 'R3', '↑', '↓', '←', '→', 'Home',
]);

/** Buttons that play the game: pressed while looking around Infinity's tower, the view goes home. */
const EXPLORATION_GAME_BUTTONS = Object.freeze([
    BUTTON_MAP.A, BUTTON_MAP.B, BUTTON_MAP.X, BUTTON_MAP.Y, BUTTON_MAP.LB, BUTTON_MAP.RB,
    BUTTON_MAP.D_UP, BUTTON_MAP.D_DOWN, BUTTON_MAP.D_LEFT, BUTTON_MAP.D_RIGHT,
]);

/**
 * Default gamepad configuration for each player
 * (Used as fallback if custom bindings are not available)
 */
const DEFAULT_GAMEPAD_CONFIG = {
    moveLeft: { type: 'button', index: BUTTON_MAP.D_LEFT, axisNegative: AXIS_MAP.LEFT_STICK_X },
    moveRight: { type: 'button', index: BUTTON_MAP.D_RIGHT, axisPositive: AXIS_MAP.LEFT_STICK_X },
    rotateRight: { type: 'button', index: BUTTON_MAP.A },
    rotateLeft: { type: 'button', index: BUTTON_MAP.Y },
    flip: { type: 'button', index: BUTTON_MAP.X },
    softDrop: { type: 'button', index: BUTTON_MAP.D_DOWN, axisPositive: AXIS_MAP.LEFT_STICK_Y },
    hardDrop: { type: 'button', index: BUTTON_MAP.B },
    pause: { type: 'button', index: BUTTON_MAP.START },
};

/**
 * Serenity's pad shortcuts. Its `toggleHub` is the Hub's button in every mode (View unless
 * rebound): the controller's one way to the Hub, as H is the keyboard's (docs/CONTROLLER_UX_2026-11.md).
 */
const DEFAULT_SERENITY_GAMEPAD_BINDINGS = {
    toggleHub: BUTTON_MAP.SELECT,
    toggleBreathing: BUTTON_MAP.X,
    randomTheme: BUTTON_MAP.L_STICK,
    toggleFullscreen: BUTTON_MAP.R_STICK,
    previousTrack: BUTTON_MAP.LB,
    nextTrack: BUTTON_MAP.RB,
    volumeDown: BUTTON_MAP.LT,
    volumeUp: BUTTON_MAP.RT,
    toggleControlHints: BUTTON_MAP.Y,
    openSettings: BUTTON_MAP.START,
    previousBreathingTechnique: BUTTON_MAP.D_UP,
    nextBreathingTechnique: BUTTON_MAP.D_DOWN,
    confirmSelection: BUTTON_MAP.A,
    closeHub: BUTTON_MAP.B,
    navigateLeft: BUTTON_MAP.D_LEFT,
    navigateRight: BUTTON_MAP.D_RIGHT,
};

const GAMEPLAY_BINDING_ACTIONS = Object.freeze(Object.keys(DEFAULT_GAMEPAD_CONFIG));

/** One Hub press from any route (play, a menu, the open Hub) toggles it once. */
const HUB_TOGGLE_COOLDOWN_MS = 500;
/**
 * The open Hub's tab buttons, whatever Serenity binds to them (its footer prints LB / RB; they
 * used to ride on the rebindable song buttons). An action bound to one waits while it is open.
 */
const HUB_TAB_BUTTONS = new Set([BUTTON_MAP.LB, BUTTON_MAP.RB]);
/** A menu's own buttons: a Hub binding on one of these leaves the menus their meaning (View opens it there). */
const MENU_RESERVED_BUTTONS = new Set([
    BUTTON_MAP.A, BUTTON_MAP.B, BUTTON_MAP.LB, BUTTON_MAP.RB, BUTTON_MAP.START,
    BUTTON_MAP.D_UP, BUTTON_MAP.D_DOWN, BUTTON_MAP.D_LEFT, BUTTON_MAP.D_RIGHT,
]);
/** The right stick scrolls a menu this many px per poll at full tilt (the Hub's own rate). */
const MENU_SCROLL_PX = 15;
/** A surface marked with this attribute holds Start back from Settings (Escape's twin guard). */
const SETTINGS_HOLD_SELECTOR = '[data-blocks-settings]';

/** True when the element scrolls vertically (it overflows and its CSS lets it). */
function scrollsVertically(element) {
    if (!element || element.scrollHeight - element.clientHeight <= 1) return false;
    const view = element.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    const overflowY = view?.getComputedStyle?.(element)?.overflowY || '';
    return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
}

/** The first element inside `root` (itself excluded) that scrolls vertically, in document order. */
function firstScrollableWithin(root) {
    const all = root?.querySelectorAll?.('*') || [];
    for (const element of all) {
        if (scrollsVertically(element)) return element;
    }
    return null;
}

/** The newest Steam invite on screen (invite-toast.js), or null. */
function getInviteToast() {
    if (typeof document === 'undefined') return null;
    const container = document.getElementById?.('invite-toast-container');
    const toast = container?.lastElementChild;
    return toast?.classList?.contains('invite-toast') ? toast : null;
}

function ownBindingsMatch(bindings, cached) {
    const snapshot = cached.values;
    let keyCount = 0;
    for (const key of Reflect.ownKeys(Object(bindings))) {
        if (!Object.prototype.propertyIsEnumerable.call(bindings, key)) continue;
        keyCount += 1;
        if (!Object.hasOwn(snapshot, key) || !Object.is(bindings[key], snapshot[key])) return false;
    }
    return keyCount === cached.keyCount;
}

/**
 * Convert custom bindings to gamepad config format
 */
function convertBindingsToConfig(bindings) {
    if (!bindings) return DEFAULT_GAMEPAD_CONFIG;

    return {
        moveLeft: { type: 'button', index: bindings.moveLeft ?? BUTTON_MAP.D_LEFT, axisNegative: AXIS_MAP.LEFT_STICK_X },
        moveRight: { type: 'button', index: bindings.moveRight ?? BUTTON_MAP.D_RIGHT, axisPositive: AXIS_MAP.LEFT_STICK_X },
        rotateRight: { type: 'button', index: bindings.rotateRight ?? BUTTON_MAP.A },
        rotateLeft: { type: 'button', index: bindings.rotateLeft ?? BUTTON_MAP.Y },
        flip: { type: 'button', index: bindings.flip ?? BUTTON_MAP.X },
        softDrop: { type: 'button', index: bindings.softDrop ?? BUTTON_MAP.D_DOWN, axisPositive: AXIS_MAP.LEFT_STICK_Y },
        hardDrop: { type: 'button', index: bindings.hardDrop ?? BUTTON_MAP.B },
        pause: { type: 'button', index: bindings.pause ?? BUTTON_MAP.START },
    };
}

/**
 * Gamepad Controller Manager
 * Handles gamepad connection, input polling, and action mapping
 */
export class GamepadController {
    constructor() {
        this.gamepads = [null, null, null, null]; // Support for 4 gamepads
        this.previousStates = [{}, {}, {}, {}]; // Previous button/axis states for edge detection
        this.odysseySheetElements = [null, null, null, null];
        // Gameplay buttons held while an Odyssey sheet or any menu owned the pad: they stay
        // latched after it lets go until released (preserveOdysseyInputRelease).
        this.odysseyHeldInputs = [null, null, null, null];
        this.menuOwners = [null, null, null, null]; // the menu that owned each pad last poll
        this.odysseyShowcaseControls = null;
        this.odysseyMapControls = null;
        this.odysseyCharmControls = null;
        // A panel over the board that owns the first pad while it wants it (the Stillfall
        // puzzle list): its process() returning true takes the whole poll from gameplay.
        this.panelControls = null;
        // The breathing guide outside Serenity Mode: B ends a practice (breathing-guide-pad.js).
        this.breathingGuidePad = createBreathingGuidePadControls(this);
        // Counts polls, so an owner can tell a pad it held last poll from one it takes now.
        this.pollCount = 0;
        this.connected = [false, false, false, false];
        this.deadzone = 0.25; // Analog stick deadzone
        this.pollInterval = null;
        this.pollGeneration = 0;
        this.gameActions = null;
        this.enabled = false;
        this.fixedTickInputAdapter = null;
        this.fixedTickTouchedStates = Array.from({ length: 4 }, () => new Set());
        this.fixedTickHeldActions = Array.from({ length: 4 }, () => new Map());
        // Told (slot, action) after a pad's gameplay button goes down and has been handled,
        // whether or not its board took it (local versus: a dead player's button brings them
        // back in free-for-all).
        this.seatPressListener = null;

        // Serenity Mode support
        this.serenityModeActive = false;
        this.serenityModeCallbacks = null;
        // RB / LB: the next or previous theme in play (src/ui/theme-keys.js)
        this.themeStepper = null;

        // DAS (Delayed Auto Shift) states for each gamepad
        this.dasState = [
            {
                left: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                right: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                down: { active: false, intervalAccumulators: 0 },
            },
            {
                left: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                right: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                down: { active: false, intervalAccumulators: 0 },
            },
            {
                left: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                right: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                down: { active: false, intervalAccumulators: 0 },
            },
            {
                left: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                right: {
                    active: false, delayAccumulators: 0, intervalAccumulators: 0, isRepeating: false,
                },
                down: { active: false, intervalAccumulators: 0 },
            },
        ];
        this.dasActions = [
            { left: null, right: null, down: null },
            { left: null, right: null, down: null },
            { left: null, right: null, down: null },
            { left: null, right: null, down: null },
        ];
        this.dasDelay = 120;
        this.dasInterval = 40;
        this.softDropInterval = 50;

        // Custom bindings for each player
        this.customBindings = [null, null, null, null];
        this.bindingConfigCache = [null, null, null, null];
        this.serenityBindingCache = null;

        // Menu navigation state
        this.menuNavigationEnabled = false;
        this.menuFocusTimer = null;
        // A direction held in a menu repeats: once on the press, then after this delay at
        // this rate (menuDirectionFires), as on the Odyssey map and the Stillfall atlas.
        // Without it a long list took one press per row.
        this.menuNavigationRepeatDelay = 420; // ms before repeat starts
        this.menuNavigationRepeatInterval = 180; // ms between repeats
        this.menuRepeat = [{}, {}, {}, {}];
        // The open Hub's held directions (the menus' records are re-latched while it is up).
        this.hubRepeat = [{}, {}, {}, {}];

        // Game mode selection state
        this.gameModeSelectionEnabled = false;
        this.gameModeCards = [];
        this.selectedGameModeIndex = -1;

        // Callback functions
        this.onPauseCallback = null;
        this.onResumeCallback = null;
        this.handleGamepadConnected = (event) => this.onGamepadConnected(event);
        this.handleGamepadDisconnected = (event) => this.onGamepadDisconnected(event);
        // A hidden window can stop animation frames before the first unfocused
        // poll. Stop repeats now and latch the pads on the first foreground poll.
        this.handleWindowBlur = () => {
            this.windowUnfocused = true;
            this.clearAllDasTimers({ dropPhysicalLatches: true });
        };
        this.handleWindowFocus = () => {
            // An inactive document can deny a read and stop polling. A pad
            // that never physically disconnected may send no new event.
            if (!this.enabled || this.pollInterval !== null) return;
            if (this.isInitialized || (this.awaitingForeground && !this.isBackground())) this.rescan();
        };
        this.handleVisibilityChange = () => {
            if (document.hidden) this.handleWindowBlur();
            else this.handleWindowFocus();
        };
        this.isInitialized = false;
        this.awaitingForeground = false;
        // Gate menu toggles until Start is released after a press
        this.waitingForStartRelease = [false, false, false, false];

        console.log('[Gamepad] Controller manager initialized');
    }

    /**
     * Initialize gamepad support
     * Sets up connection event listeners
     */
    initialize() {
        const pads = readGamepads();
        if (!pads) {
            if (this.isInitialized) this.checkConnectedGamepads([]);
            else if (!this.awaitingForeground && this.isBackground()) {
                // Initialization can run while the page is inactive. No hotplug
                // event is guaranteed for a pad that was already connected.
                this.windowUnfocused = true;
                this.awaitingForeground = true;
                this.listenForFocus();
            }
            console.warn('[Gamepad] Controller input unavailable in this document');
            return false;
        }

        if (this.isInitialized) {
            this.checkConnectedGamepads(pads);
            return true;
        }

        // Listen for gamepad connections
        window.addEventListener('gamepadconnected', this.handleGamepadConnected);
        window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);

        if (!this.awaitingForeground) this.listenForFocus();
        this.awaitingForeground = false;

        // Check for already connected gamepads
        this.checkConnectedGamepads(pads);

        this.isInitialized = true;
        console.log('[Gamepad] Gamepad support initialized');
        return true;
    }

    listenForFocus() {
        // Clear DAS timers when tab loses focus (gamepad polling stops but timers persist)
        window.addEventListener('blur', this.handleWindowBlur);
        window.addEventListener('focus', this.handleWindowFocus);
        document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    isBackground() {
        return this.runtimeUnfocused || (typeof document !== 'undefined'
            && (document.hidden || document.hasFocus?.() === false));
    }

    /**
     * Check for already connected gamepads on initialization
     */
    checkConnectedGamepads(gamepads = readGamepads() ?? []) {
        // Remove stale devices first. A replacement can reuse the same browser
        // index or arrive at a new index when all four seats are occupied.
        for (let slot = 0; slot < this.gamepads.length; slot++) {
            const previous = this.gamepads[slot];
            if (!previous) continue;
            const current = gamepads[previous.index];
            if (!current || current.connected === false || current.id !== previous.id) {
                this.handleSlotDisconnect(slot);
            } else if (previous.connected === false) {
                this.rearmReplacement(slot, current);
            }
        }
        for (const gamepad of gamepads) {
            if (gamepad && gamepad.connected !== false) this.assignGamepadToSlot(gamepad);
        }
    }

    /**
     * Assign a connected gamepad to a slot
     * @param {Gamepad} gamepad - Connected gamepad
     * @returns {number} Slot index or -1 if no slot available
     */
    assignGamepadToSlot(gamepad) {
        if (!gamepad) return -1;

        // Check if this gamepad is already tracked
        let slot = this.gamepads.findIndex((existing) => existing && existing.index === gamepad.index);
        if (slot === -1) {
            slot = this.connected.findIndex((isConnected) => !isConnected);
        }

        if (slot === -1) {
            console.warn(`[Gamepad] Maximum controllers (${this.gamepads.length}) already connected`);
            return -1;
        }

        const wasConnected = this.connected[slot];
        this.gamepads[slot] = gamepad;
        this.connected[slot] = true;
        if (!this.previousStates[slot]) {
            this.previousStates[slot] = {};
        }

        if (!wasConnected) {
            this.clearDasTimers(slot);
            // The button used to wake the controller belongs to the connection.
            this.latchAllHeld(gamepad, slot);
            console.log(`[Gamepad] Controller ${slot + 1} connected:`, gamepad.id);
            window.dispatchEvent(new CustomEvent('gamepadStatusChanged', {
                detail: {
                    slot,
                    connected: true,
                    name: gamepad.id,
                },
            }));

            // Update game mode card focus if in selection mode
            if (this.gameModeSelectionEnabled && this.gameModeCards) {
                this.updateGameModeCardFocus();
            }
        }

        if (!this.pollInterval && this.enabled) {
            this.startPolling();
        }

        return slot;
    }

    resetSlotInput(slot) {
        this.previousStates[slot] = {};
        this.odysseySheetElements[slot] = null;
        this.odysseyHeldInputs[slot] = null;
        this.menuOwners[slot] = null;
        this.waitingForStartRelease[slot] = false;
        if (slot === 0) {
            this.chatStickHeld = false;
            this.odysseyShowcaseControls?.reset();
            this.odysseyMapControls?.reset();
            this.odysseyCharmControls?.reset();
        }
        this.clearFixedTickInput({ dropPhysicalLatches: true, slot });
        this.clearDasTimers(slot);
    }

    // Gamepad.id identifies a model. A replacement can have the same ID and
    // browser index. Keep its local seat but never inherit repeats or presses.
    rearmReplacement(slot, gamepad) {
        this.resetSlotInput(slot);
        this.gamepads[slot] = gamepad;
        this.latchAllHeld(gamepad, slot);
    }

    /**
     * Cleanup when a gamepad slot disconnects
     * @param {number} slot - Slot index
     */
    handleSlotDisconnect(slot) {
        const gamepad = this.gamepads[slot];
        if (gamepad) {
            console.log(`[Gamepad] Controller ${slot + 1} disconnected:`, gamepad.id);
        }

        this.gamepads[slot] = null;
        this.connected[slot] = false;
        this.resetSlotInput(slot);

        window.dispatchEvent(new CustomEvent('gamepadStatusChanged', {
            detail: {
                slot,
                connected: false,
            },
        }));

        // Update game mode card focus if in selection mode
        if (this.gameModeSelectionEnabled && this.gameModeCards) {
            this.updateGameModeCardFocus();
        }

        if (!this.connected.some(Boolean)) {
            this.stopPolling();
        }
    }

    /**
     * Force refresh of connected gamepads (manual rescan)
     */
    rescan() {
        // A denied boot read also skipped installing the hotplug listeners.
        this.initialize();
    }

    /**
     * Handle gamepad connection
     */
    onGamepadConnected(event) {
        const { gamepad } = event;
        const pads = readGamepads();
        if (!pads) {
            this.checkConnectedGamepads([]);
            return;
        }
        if (pads[gamepad.index]) this.checkConnectedGamepads(pads);
        else this.assignGamepadToSlot(gamepad);
    }

    /**
     * Handle gamepad disconnection
     */
    onGamepadDisconnected(event) {
        const { gamepad } = event;

        // A delayed disconnect may refer to a previous occupant of the index.
        const slot = this.gamepads.findIndex((existing) => existing
            && existing.index === gamepad.index && existing.id === gamepad.id);
        if (slot !== -1) {
            const live = readGamepads()?.[gamepad.index];
            if (live?.connected === true && live !== gamepad && live.id === gamepad.id) {
                if (this.gamepads[slot] !== live) this.rearmReplacement(slot, live);
                return;
            }
            this.handleSlotDisconnect(slot);
        }
    }

    /**
     * Set game actions for input handling
     */
    setGameActions(gameActions) {
        this.gameActions = gameActions;
    }

    setFixedTickInputAdapter(adapter = null) {
        this.clearFixedTickInput();
        for (let slot = 0; slot < this.dasState.length; slot += 1) {
            this.clearDasTimers(slot);
        }
        this.fixedTickInputAdapter = adapter
            && typeof adapter.isEnabled === 'function'
            && typeof adapter.resolveGameState === 'function'
            ? adapter
            : null;
    }

    /** @param {((slot: number, action: string) => void) | null} listener */
    setSeatPressListener(listener = null) {
        this.seatPressListener = typeof listener === 'function' ? listener : null;
    }

    /** A pad's gameplay button went down (after the press was handled). */
    notifySeatPress(slot, action) {
        try {
            this.seatPressListener?.(slot, action);
        } catch (error) {
            console.error('[Gamepad] Seat press listener failed:', error);
        }
    }

    resolveFixedTickOwnership(slot) {
        const adapter = this.fixedTickInputAdapter;
        if (!adapter) return { claimed: false, gameState: null };

        let gameState = null;
        try {
            gameState = adapter.resolveGameState(slot) || null;
            return {
                claimed: adapter.isEnabled({ playerIndex: slot, gameState }) === true,
                gameState,
            };
        } catch (error) {
            console.error('[Gamepad] Fixed-tick input adapter failed:', error);
            return { claimed: true, gameState: null };
        }
    }

    isFixedTickPlayerClaimed(slot) {
        return this.resolveFixedTickOwnership(slot).claimed;
    }

    getFixedTickStamp(gameState, slot) {
        const adapter = this.fixedTickInputAdapter;
        const fallback = {
            tick: Math.max(0, Math.floor(Number(gameState?.simFrame) || 0)) + 1,
            subframe: 0,
        };
        if (typeof adapter?.stamp !== 'function') return fallback;

        try {
            const stamp = adapter.stamp({
                gameState, playerIndex: slot, fallback,
            }) || fallback;
            return {
                tick: Number.isInteger(stamp.tick) && stamp.tick >= fallback.tick
                    ? stamp.tick
                    : fallback.tick,
                subframe: Number.isInteger(stamp.subframe)
                    ? Math.min(9, Math.max(0, stamp.subframe))
                    : 0,
            };
        } catch (error) {
            console.error('[Gamepad] Fixed-tick input stamp failed:', error);
            return fallback;
        }
    }

    acceptFixedTickSource(gameState, slot) {
        const { fixedTickInputAdapter: adapter } = this;
        if (typeof adapter?.acceptSource !== 'function') return true;
        try {
            return adapter.acceptSource({ gameState, playerIndex: slot }) === true;
        } catch (error) {
            console.error('[Gamepad] Fixed-tick source policy failed:', error);
            return false;
        }
    }

    releaseFixedTickSource(slot) {
        const { fixedTickInputAdapter: adapter } = this;
        if (typeof adapter?.releaseSource !== 'function') return;
        try {
            adapter.releaseSource({ playerIndex: slot });
        } catch (error) {
            console.error('[Gamepad] Fixed-tick source release failed:', error);
        }
    }

    enqueueFixedTickEdge(gameState, slot, action, value, phase) {
        if (!gameState?.playerInput) return null;
        const edge = enqueueInputEdge(gameState.playerInput, {
            ...this.getFixedTickStamp(gameState, slot),
            action,
            value,
            phase,
        });
        this.fixedTickTouchedStates[slot].add(gameState.playerInput);
        return edge;
    }

    pressFixedTickAction(slot, holdKey, action, value) {
        const { claimed, gameState } = this.resolveFixedTickOwnership(slot);
        if (!claimed) return { handled: false, accepted: false };
        const held = this.fixedTickHeldActions[slot];
        if (holdKey && held.has(holdKey)) return { handled: true, accepted: false };
        if (
            !gameState?.playerInput
            || gameState.isPaused
            || gameState.isGameOver
            || gameState.isStopped
            || gameState.isAlive === false
            || gameState.isReplay
            || gameState.isSeeking
            || gameState.suppressExternalInput
            || !this.acceptFixedTickSource(gameState, slot)
        ) {
            if (holdKey) {
                held.set(holdKey, {
                    gameState: null, action, value, cleared: true,
                });
            }
            return { handled: true, accepted: false };
        }

        const edge = this.enqueueFixedTickEdge(gameState, slot, action, value, 'down');
        if (holdKey) {
            held.set(holdKey, {
                gameState: edge ? gameState : null, action, value, cleared: !edge,
            });
        }
        return { handled: true, accepted: Boolean(edge) };
    }

    releaseFixedTickAction(slot, holdKey) {
        const held = this.fixedTickHeldActions[slot];
        const record = held.get(holdKey);
        held.delete(holdKey);
        if (!record) {
            return {
                handled: this.resolveFixedTickOwnership(slot).claimed,
                accepted: false,
            };
        }
        if (record.cleared || !record.gameState?.playerInput) {
            return { handled: true, accepted: false };
        }

        const ownership = this.resolveFixedTickOwnership(slot);
        if (!ownership.claimed || ownership.gameState !== record.gameState) {
            clearPlayerInput(record.gameState.playerInput);
            return { handled: true, accepted: false };
        }
        const edge = this.enqueueFixedTickEdge(
            record.gameState,
            slot,
            record.action,
            record.value,
            'up',
        );
        return { handled: true, accepted: Boolean(edge) };
    }

    clearFixedTickInput({ dropPhysicalLatches = false, slot = null } = {}) {
        const slots = Number.isInteger(slot)
            ? [slot]
            : this.fixedTickTouchedStates.map((_, index) => index);
        slots.forEach((slotIndex) => {
            this.fixedTickTouchedStates[slotIndex].forEach((state) => clearPlayerInput(state));
            this.fixedTickTouchedStates[slotIndex].clear();
            this.releaseFixedTickSource(slotIndex);
        });
        slots.forEach((slotIndex) => {
            const held = this.fixedTickHeldActions[slotIndex];
            if (dropPhysicalLatches) {
                held.clear();
                return;
            }
            held.forEach((record) => {
                // Keep suppressing repeats without retaining a departed board.
                record.cleared = true;
                record.gameState = null;
            });
        });
    }

    /**
     * Set pause/resume callbacks
     */
    setPauseCallbacks(onPause, onResume) {
        this.onPauseCallback = onPause;
        this.onResumeCallback = onResume;
    }

    /**
     * Enable gamepad input
     */
    enable() {
        this.enabled = true;
        if (this.awaitingForeground) this.handleWindowFocus();
        if (this.connected.some(Boolean) && !this.pollInterval) {
            this.startPolling();
        }
    }

    /**
     * Disable gamepad input
     */
    disable() {
        this.enabled = false;
        this.stopPolling();
        this.clearAllDasTimers();
        this.lastGameplayTime = null;
    }

    /**
     * Start polling gamepads
     */
    startPolling() {
        if (this.pollInterval !== null) return;

        const generation = ++this.pollGeneration;
        this.lastPollTime = performance.now();
        const loop = (timestamp) => {
            if (generation !== this.pollGeneration) return;
            this.lastPollTime = timestamp;
            try {
                this.poll();
            } finally {
                // A failed action still surfaces to the caller, but must not
                // strand input with a spent frame ID. Respect stop/restart.
                if (generation === this.pollGeneration) this.pollInterval = requestAnimationFrame(loop);
            }
        };

        this.pollInterval = requestAnimationFrame(loop);

        console.log('[Gamepad] Started polling via requestAnimationFrame');
    }

    /**
     * Stop polling gamepads
     */
    stopPolling() {
        this.pollGeneration += 1;
        if (this.pollInterval !== null) {
            cancelAnimationFrame(this.pollInterval);
            this.pollInterval = null;
            console.log('[Gamepad] Stopped polling');
        }
    }

    /** Electron reports minimize and focus even when the page misses them. */
    setRuntimeFocused(focused) {
        this.runtimeUnfocused = !focused;
        if (!focused) this.handleWindowBlur();
        else this.handleWindowFocus();
    }

    /**
     * Poll connected gamepads and process input
     */
    poll() {
        if (!this.enabled) return;
        this.pollCount += 1;

        const gamepads = readGamepads();
        if (!gamepads) {
            this.checkConnectedGamepads([]);
            return;
        }

        // Chromium keeps reporting pads while the window is in the background: presses
        // made in another app moved pieces and closed the pause sheet. While unfocused
        // nothing acts and held input lets go; back in focus, what is still held waits
        // for its release.
        if (this.isBackground()) {
            if (!this.windowUnfocused) this.handleWindowBlur();
            return;
        }
        if (this.windowUnfocused) {
            this.windowUnfocused = false;
            this.latchHeldOnConnectedPads(gamepads);
            return;
        }

        for (let slot = 0; slot < this.gamepads.length; slot++) {
            if (!this.connected[slot]) continue;

            const gamepad = this.gamepads[slot];
            if (!gamepad) continue;

            // Get fresh gamepad state
            const freshGamepad = gamepads[gamepad.index];
            if (gamepad.connected === false || !freshGamepad
                || freshGamepad.connected === false || freshGamepad.id !== gamepad.id) {
                // A missing event must still stop both repeat clocks.
                this.checkConnectedGamepads(gamepads);
                continue;
            }
            if (getInputMode() !== 'gamepad' && hasGamepadActivity(freshGamepad, this.deadzone)) {
                markInputMode('gamepad');
            }

            // A Steam invite answers to A (Join) and B (Decline) wherever the pad is not
            // playing a falling-block game; it timed out unanswered on a controller.
            if (this.processInviteToast(freshGamepad, slot)) continue;

            if (this.odysseyShowcaseControls?.process(freshGamepad, slot)) continue;
            // An orb's charms on spare buttons; the ordinary gameplay poll still runs this frame.
            this.odysseyCharmControls?.process(freshGamepad, slot);
            if (this.panelControls?.process(freshGamepad, slot)) continue;

            // The Serenity Hub is a top-layer input owner. Start/game-over
            // modals and game-mode cards can remain visible underneath it, so
            // routing A/B/Start to those first can restart or replace the
            // active game while the player is confirming a theme selection.
            const hubIsOpen = this.serenityModeActive
                && this.serenityModeCallbacks
                && this.serenityModeCallbacks.isHubOpen?.() === true;
            if (hubIsOpen) {
                this.processGamepadInput(freshGamepad, slot);

                // A Hub action can close the panel during this call (notably B).
                // Latch the same physical buttons for the hidden modal/menu
                // owners so a still-held close/confirm press cannot become a
                // fresh restart or game-mode activation on the next poll.
                const previousState = this.previousStates[slot];
                const mainButtons = [
                    BUTTON_MAP.A,
                    BUTTON_MAP.B,
                    BUTTON_MAP.X,
                    BUTTON_MAP.Y,
                    BUTTON_MAP.START,
                ];
                previousState.gameOverButton = mainButtons.some(
                    (buttonIndex) => freshGamepad.buttons[buttonIndex]?.pressed,
                );
                previousState.gameOverBack = freshGamepad.buttons[BUTTON_MAP.B]?.pressed;
                previousState.gameModeSelect = freshGamepad.buttons[BUTTON_MAP.A]?.pressed;
                previousState.gameModeBack = freshGamepad.buttons[BUTTON_MAP.B]?.pressed;
                // ...and for the menu and the game: B that closes the Hub over a menu must
                // not also close that menu, nor hard-drop when it closes over a run; A
                // that confirms must not also rotate.
                this.latchMenuButtons(freshGamepad, slot);
                this.suspendGameplayInput(freshGamepad, slot);
                continue;
            }

            // Defensive DOM fallback for the short interval where the panel is
            // open but its controller callbacks are not yet available.
            if (document.body?.classList?.contains('serenity-hub-open')) {
                continue;
            }

            const menuSheet = this.getMenuSheet();
            // A breathing practice or session the Hub started over any mode owns the pad while
            // no sheet covers it: B ends it, as Escape does (Serenity Mode routes its own).
            if (!menuSheet && this.breathingGuidePad.process(freshGamepad, slot)) {
                this.clearDasTimers(slot);
                continue;
            }
            if (menuSheet?.sheet.odyssey) {
                this.processOdysseySheetInput(freshGamepad, slot, menuSheet);
                continue;
            }
            this.odysseySheetElements[slot] = null;
            // The Odyssey map: D-pad and stick step the path, A plays; Start still falls through.
            this.odysseyMapControls?.process(freshGamepad, slot);

            if (slot === 0 && !this.menuNavigationEnabled) {
                const chat = document.getElementById('chat-input');
                if (chat?.getClientRects?.().length && !chat.disabled) {
                    const pressed = Boolean(freshGamepad.buttons[BUTTON_MAP.L_STICK]?.pressed);
                    if (pressed && !this.chatStickHeld && !this.isGameplayButton(slot, BUTTON_MAP.L_STICK)) {
                        chat.focus();
                        this.openTextKeyboard(chat);
                    }
                    this.chatStickHeld = pressed;
                    if (document.activeElement === chat) {
                        this.suspendGameplayInput(freshGamepad, slot);
                        if (freshGamepad.buttons[BUTTON_MAP.B]?.pressed) chat.blur();
                        continue;
                    }
                }
            }
            // Results can arrive underneath Settings. Only the top sheet takes
            // input, and only the first pad may choose on the results screen.
            if (!menuSheet && document.getElementById('game-over-modal')?.classList.contains('visible')) {
                this.suspendGameplayInput(freshGamepad, slot);
                if (slot === 0) this.processGameOverInput(freshGamepad, slot);
                continue;
            }
            this.previousStates[slot].gameOverArmed = false;

            // Process game mode selection, menu navigation, or game input. A sheet open
            // over the main menu (Settings, Records, Replays) owns the pad: without this
            // the D-pad walked the mode list behind it and A could start a game.
            if (this.gameModeSelectionEnabled && !menuSheet) {
                this.processGameModeSelection(freshGamepad, slot);
            } else if (this.menuNavigationEnabled || menuSheet) {
                this.processMenuOwnedInput(freshGamepad, slot, menuSheet);
            } else {
                this.menuOwners[slot] = null;
                // Always check for Start button to open settings, even without gameActions
                this.processGamepadInput(freshGamepad, slot);
            }
        }
    }

    /**
     * While another surface has the pad, stop both repeat clocks and keep
     * the physical state current. A release here never reaches gameplay.
     */
    suspendGameplayInput(gamepad, slot) {
        this.clearDasTimers(slot);
        if (this.fixedTickTouchedStates[slot].size || this.fixedTickHeldActions[slot].size) {
            this.clearFixedTickInput({ slot, dropPhysicalLatches: true });
        }
        const held = this.getGameplayPressedState(gamepad, slot);
        this.odysseyHeldInputs[slot] = held;
        // Menu Start has its own edge detection. Only copy gameplay actions.
        for (const action of GAMEPLAY_BINDING_ACTIONS) {
            this.previousStates[slot][action] = held[action];
        }
    }

    /** Physical gameplay state, including custom bindings and the analogue stick. */
    getGameplayPressedState(gamepad, slot) {
        const config = this.getGameplayBindingConfig(slot);
        const pressed = {};
        for (const action of GAMEPLAY_BINDING_ACTIONS) {
            pressed[action] = Boolean(this.isButtonPressed(gamepad, config[action]));
        }
        pressed.moveLeft ||= this.isAxisNegative(gamepad, config.moveLeft.axisNegative);
        pressed.moveRight ||= this.isAxisPositive(gamepad, config.moveRight.axisPositive);
        pressed.softDrop ||= this.isAxisPositive(gamepad, config.softDrop.axisPositive);
        pressed.menuStart = Boolean(gamepad.buttons[BUTTON_MAP.START]?.pressed);
        return pressed;
    }

    /**
     * Whether the pad is playing a falling-block game now (its face buttons are moves): no
     * menu, sheet, results screen or Hub owns it, and Serenity Mode (nothing falls) is not on.
     */
    isInLivePlay() {
        if (this.gameModeSelectionEnabled || this.menuNavigationEnabled) return false;
        if (this.serenityModeCallbacks?.isHubOpen?.() === true) return false;
        if (typeof document === 'undefined') return false;
        if (document.body?.classList?.contains('serenity-hub-open')) return false;
        if (document.getElementById?.('game-over-modal')?.classList?.contains('visible')) return false;
        if (this.getMenuSheet()) return false;
        return !this.serenityShortcutsLive();
    }

    /**
     * A Steam invite toast (invite-toast.js): A joins (or queues), B declines, on any pad,
     * wherever the pad is not playing. In play those buttons stay the game's; the toast's
     * glyphs then say ☰ (Settings opens over the game, and A and B answer there). The press
     * that answers is latched, so it cannot also act on the menu or the game beneath.
     * @returns {boolean} true when the press was the invite's
     */
    processInviteToast(gamepad, slot) {
        const previous = this.previousStates[slot];
        const accept = Boolean(gamepad.buttons[BUTTON_MAP.A]?.pressed);
        const decline = Boolean(gamepad.buttons[BUTTON_MAP.B]?.pressed);
        const acceptEdge = accept && !previous.inviteAccept;
        const declineEdge = decline && !previous.inviteDecline;
        previous.inviteAccept = accept;
        previous.inviteDecline = decline;

        const toast = getInviteToast();
        if (!toast) return false;
        const live = this.isInLivePlay();
        const container = toast.parentElement;
        const answers = live ? 'pause' : 'buttons';
        if (container?.dataset && container.dataset.padAnswers !== answers) container.dataset.padAnswers = answers;
        if (live || (!acceptEdge && !declineEdge)) return false;
        if (!this.claimMenuAction(slot, 'invite')) return true;
        this.latchAllHeld(gamepad, slot);
        toast.querySelector(acceptEdge ? '.invite-toast-accept' : '.invite-toast-decline')?.click();
        return true;
    }

    /** A button's on-screen name (A, LB, View, ☰...), for hints that follow the bindings. */
    padButtonLabel(index) {
        return PAD_BUTTON_LABELS[index] || `Button ${index}`;
    }

    /**
     * The button that opens and closes the Serenity Hub in every mode: Serenity's Hub binding
     * (View unless the player rebound it in Settings → Controls → Serenity).
     * @returns {number}
     */
    getHubButton() {
        const button = this.getSerenityGamepadBindings().toggleHub;
        return Number.isInteger(button) ? button : BUTTON_MAP.SELECT;
    }

    /** The Hub's button in a menu: View when the binding is one of the menu's own buttons. */
    getMenuHubButton() {
        const button = this.getHubButton();
        return MENU_RESERVED_BUTTONS.has(button) ? BUTTON_MAP.SELECT : button;
    }

    /** True when the button plays the game for this pad (custom bindings included). */
    isGameplayButton(slot, button) {
        const config = this.getGameplayBindingConfig(slot);
        return GAMEPLAY_BINDING_ACTIONS.some((action) => config[action]?.index === button);
    }

    /**
     * Open or close the Serenity Hub. Before the Hub has loaded (it starts with the deferred
     * services, a moment after the menu) it is built and opened (hub-launcher.js), so the
     * first press in the main menu is never lost. One toggle per HUB_TOGGLE_COOLDOWN_MS, whichever route.
     * @returns {boolean} whether a toggle was made
     */
    toggleSerenityHub() {
        if (!this.hubToggleReady()) return false;
        this.hubToggledAt = performance.now();
        const callbacks = this.serenityModeCallbacks;
        if (typeof callbacks?.toggleHub === 'function') {
            callbacks.toggleHub();
            return true;
        }
        if (!canOpenSerenityHub()) return false;
        openSerenityHub().catch((error) => console.warn('[Gamepad] Could not open the Serenity Hub:', error));
        return true;
    }

    /** False for a moment after the Hub opened or closed: one press is one toggle. */
    hubToggleReady() {
        return performance.now() - (this.hubToggledAt ?? -Infinity) >= HUB_TOGGLE_COOLDOWN_MS;
    }

    /**
     * The Hub's button in play, in every mode but Serenity (which reads its own bindings, and
     * Stillfall, whose View is its puzzle atlas: stillfall-pad-list.js takes it first). A button
     * the player bound to a game control plays that control instead.
     */
    isGameplayHubPressed(gamepad, slot) {
        let button = this.getHubButton();
        // A Hub binding that plays the game here (Y rotates outside Serenity) leaves View the Hub's.
        if (this.isGameplayButton(slot, button)) button = BUTTON_MAP.SELECT;
        return !this.isGameplayButton(slot, button) && Boolean(gamepad.buttons[button]?.pressed);
    }

    processHubButton(gamepad, slot) {
        const previous = this.previousStates[slot];
        const pressed = this.isGameplayHubPressed(gamepad, slot);
        const toggled = pressed && !previous.serenityToggleHub && this.toggleSerenityHub();
        previous.serenityToggleHub = pressed;
        return toggled;
    }

    /**
     * The Hub opened from this pad: what it holds now (a direction still held from play, the
     * button that opened it) waits for its release before it acts in the Hub.
     */
    latchHubButtons(gamepad, slot) {
        const previous = this.previousStates[slot];
        const bindings = this.getSerenityGamepadBindings();
        for (const action of Object.keys(bindings)) {
            const stateKey = `serenity${action.charAt(0).toUpperCase()}${action.slice(1)}`;
            previous[stateKey] = this.isSerenityButtonPressed(gamepad, bindings, action);
        }
        previous.serenityHubStart = this.isSerenityButtonPressed(gamepad, bindings, 'openSettings');
        previous.serenityHubLB = Boolean(gamepad.buttons[BUTTON_MAP.LB]?.pressed);
        previous.serenityHubRB = Boolean(gamepad.buttons[BUTTON_MAP.RB]?.pressed);
        previous.serenityHub_up = previous.serenityPreviousBreathingTechnique
            || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_Y);
        previous.serenityHub_down = previous.serenityNextBreathingTechnique
            || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_Y);
        previous.serenityHub_left = previous.serenityNavigateLeft || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_X);
        previous.serenityHub_right = previous.serenityNavigateRight
            || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_X);
        this.hubRepeat[slot] = {};
    }

    /**
     * The Hub's button in a menu. Over Settings the Hub takes its place, as the sheet's own
     * Serenity Hub button does: Settings closes and the Hub opens in one task, so no frame of
     * play runs between them and the Hub never opens with Settings still under it. Over a
     * multiplayer screen it does nothing (the keyboard's H does nothing there either).
     */
    processMenuHubButton(gamepad, slot, menuSheet = this.getMenuSheet()) {
        const previous = this.previousStates[slot];
        const pressed = Boolean(gamepad.buttons[this.getMenuHubButton()]?.pressed);
        const fires = pressed && !previous.serenityToggleHub;
        previous.serenityToggleHub = pressed;
        if (!fires || menuSheet?.name === 'multiplayer' || !this.hubToggleReady()
            || !this.claimMenuAction(slot, 'hub')) return;
        // From the sheet view of a pause Close would only go back to the plate: close for good.
        if (menuSheet?.name === 'settings' && !closeSettingsOutright()) return;
        if (this.toggleSerenityHub()) this.latchHubButtons(gamepad, slot);
    }

    /**
     * The right stick scrolls the menu: the scroll area holding the focused control, else the
     * nearest one beside it (a chat log next to its field), else the sheet's first. Long text
     * with nothing focusable in it (results tables, help, the URL parameters list) could not
     * be read on a controller. The area is chosen once per push of the stick.
     * @param {Gamepad} gamepad
     * @param {Element|null} root the open sheet or menu
     */
    processMenuScroll(gamepad, root) {
        const value = this.stickAxisValue(gamepad, AXIS_MAP.RIGHT_STICK_Y);
        if (!value || !root) {
            this.menuScrollTarget = null;
            return false;
        }
        let target = this.menuScrollTarget;
        if (!target?.isConnected || !root.contains(target)) {
            target = this.findMenuScrollTarget(root);
            this.menuScrollTarget = target;
        }
        if (!target) return false;
        target.scrollTop = (Number(target.scrollTop) || 0) + value * MENU_SCROLL_PX;
        return true;
    }

    /** @param {Element} root @returns {Element|null} */
    findMenuScrollTarget(root) {
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        let node = active && active !== document.body && root.contains(active) ? active : root;
        while (node) {
            if (scrollsVertically(node)) return node;
            const beside = firstScrollableWithin(node);
            if (beside) return beside;
            if (node === root) break;
            node = node.parentElement;
        }
        return null;
    }

    setOdysseyShowcaseControls(callbacks) {
        const controls = createOdysseyShowcasePadControls(this, callbacks);
        this.odysseyShowcaseControls = controls;
        controls.dispose = () => {
            if (this.odysseyShowcaseControls === controls) this.odysseyShowcaseControls = null;
        };
        return controls;
    }

    /** One attempt's charms on the first controller's spare buttons; dispose() releases them. */
    setOdysseyCharmControls(callbacks) {
        const controls = createOdysseyCharmPadControls(this, callbacks);
        this.odysseyCharmControls = controls;
        controls.dispose = () => {
            if (this.odysseyCharmControls === controls) this.odysseyCharmControls = null;
        };
        return controls;
    }

    /** A board panel's pad owner (see panelControls); dispose() releases it. */
    setPanelControls(controls) {
        this.panelControls = controls;
        controls.dispose = () => {
            if (this.panelControls === controls) this.panelControls = null;
        };
        return controls;
    }

    /** The Odyssey map on the first controller: D-pad and stick travel, A plays. */
    setOdysseyMapControls(callbacks) {
        const controls = createOdysseyMapPadControls(this, callbacks);
        this.odysseyMapControls = controls;
        controls.dispose = () => {
            if (this.odysseyMapControls === controls) this.odysseyMapControls = null;
        };
        return controls;
    }

    /** A completed orb owns the pad; its finishing press cannot also choose a destination. */
    processOdysseySheetInput(gamepad, slot, open) {
        this.suspendGameplayInput(gamepad, slot);
        // The transparent portal/Ready cue still owns input until the next board
        // is ready. Its inert controls cannot receive focus or activate, but Start
        // must not open Settings behind it and held buttons must remain latched.
        if (open.element.inert) {
            this.odysseySheetElements[slot] = null;
            return;
        }
        if (slot === 0 && !open.element.contains(document.activeElement)) {
            getSheetInitialFocus(open.sheet, open.element)?.focus({ preventScroll: true });
        }
        if (this.odysseySheetElements[slot] !== open.element) {
            this.odysseySheetElements[slot] = open.element;
            this.latchMenuButtons(gamepad, slot);
            return;
        }
        this.processMenuNavigation(gamepad, slot, { blockGlobalShortcuts: true });
    }

    /**
     * Whether a menu direction acts this poll: on the press, then while it is held after
     * menuNavigationRepeatDelay, every menuNavigationRepeatInterval. A direction already
     * held when the menu took the pad (latched) waits for its release and never repeats.
     * @param {number} slot
     * @param {string} key previousStates flag (menuUp, gameModeDown...)
     * @param {boolean} pressed
     * @param {boolean} wasPressed
     * @param {Array<Object>} [store] per-slot hold records (the open Hub keeps its own: the
     *   poll re-latches the menu's every frame while the Hub is up)
     */
    menuDirectionFires(slot, key, pressed, wasPressed, store = this.menuRepeat) {
        const holds = store[slot] || (store[slot] = {});
        if (!pressed) {
            delete holds[key];
            return false;
        }
        const now = performance.now();
        if (!wasPressed) {
            holds[key] = { next: now + this.menuNavigationRepeatDelay };
            return true;
        }
        const hold = holds[key];
        if (!hold) {
            holds[key] = { latched: true };
            return false;
        }
        if (hold.latched || now < hold.next) return false;
        hold.next = now + this.menuNavigationRepeatInterval;
        return true;
    }

    /**
     * latchAllHeld for every connected pad.
     * @param {ArrayLike<Gamepad|null>|null} [pads] this poll's navigator.getGamepads(), else read fresh
     */
    latchHeldOnConnectedPads(pads = readGamepads()) {
        if (!pads) return;
        for (let slot = 0; slot < this.gamepads.length; slot++) {
            const fresh = this.connected[slot] && this.gamepads[slot] ? pads[this.gamepads[slot].index] : null;
            if (fresh) this.latchAllHeld(fresh, slot);
        }
    }

    /**
     * Everything held now waits for its release: the menu buttons, the game's, Start and
     * the main menu's. For a press that changes what owns the pad (a restart, the window
     * coming back to the front), whichever owner comes next.
     */
    latchAllHeld(gamepad, slot) {
        this.latchMenuButtons(gamepad, slot);
        this.latchHubButtons(gamepad, slot);
        this.suspendGameplayInput(gamepad, slot);
        const previous = this.previousStates[slot];
        const down = (index) => Boolean(gamepad.buttons[index]?.pressed);
        Object.assign(previous, {
            infoButton: down(BUTTON_MAP.R_STICK),
            // Serenity uses the same physical buttons under different names
            // while resting, in a session, and on its controls card.
            serenitySessionPrimary: previous.serenityConfirmSelection,
            serenitySessionBack: previous.serenityCloseHub,
            serenityWorldLeft: previous.serenityNavigateLeft,
            serenityWorldRight: previous.serenityNavigateRight,
            serenityCardClose: previous.serenityCloseHub || previous.serenityConfirmSelection,
            serenityRestWake: Array.from(gamepad.buttons).some((button) => button?.pressed),
            inviteAccept: down(BUTTON_MAP.A),
            inviteDecline: down(BUTTON_MAP.B),
            gameOverButton: [BUTTON_MAP.A, BUTTON_MAP.B, BUTTON_MAP.X, BUTTON_MAP.Y, BUTTON_MAP.START].some(down),
            gameOverBack: down(BUTTON_MAP.B),
            gameModeSelect: down(BUTTON_MAP.A),
            gameModeBack: down(BUTTON_MAP.B),
            gameModeStart: down(BUTTON_MAP.START),
            gameModeUp: previous.menuUp,
            gameModeDown: previous.menuDown,
            gameModeLeft: previous.menuLeft,
            gameModeRight: previous.menuRight,
        });
        if (!this.serenityModeCallbacks?.isHubOpen?.()) {
            if (this.menuNavigationEnabled || this.gameModeSelectionEnabled) {
                previous.serenityToggleHub = down(this.getMenuHubButton());
            } else if (this.serenityShortcutsLive()) {
                previous.menuStart = previous.serenityHubStart;
            } else {
                previous.serenityToggleHub = this.isGameplayHubPressed(gamepad, slot);
            }
        }
        if (slot === 0) this.chatStickHeld = down(BUTTON_MAP.L_STICK);
        if (down(BUTTON_MAP.START)) this.waitingForStartRelease[slot] = true;
    }

    /** Mark every menu button held now as already down, so it acts only after a release. */
    latchMenuButtons(gamepad, slot) {
        this.menuRepeat[slot] = {};
        const previous = this.previousStates[slot];
        const buttons = {
            menuUp: BUTTON_MAP.D_UP,
            menuDown: BUTTON_MAP.D_DOWN,
            menuLeft: BUTTON_MAP.D_LEFT,
            menuRight: BUTTON_MAP.D_RIGHT,
            menuLB: BUTTON_MAP.LB,
            menuRB: BUTTON_MAP.RB,
            menuSelect: BUTTON_MAP.A,
            menuBack: BUTTON_MAP.B,
            menuStart: BUTTON_MAP.START,
        };
        for (const [key, index] of Object.entries(buttons)) {
            previous[key] = Boolean(gamepad.buttons[index]?.pressed);
        }
        previous.menuUp ||= this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_Y);
        previous.menuDown ||= this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_Y);
        previous.menuLeft ||= this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_X);
        previous.menuRight ||= this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_X);
    }

    /**
     * A menu (Settings, the pause sheet, local results, the lobby screens) owns the pad.
     * Buttons held when it takes over or lets go stay latched until released. B or A that
     * closes the pause sheet used to also hard-drop or rotate on the next poll, and a mash
     * at a knock-out could choose on a results screen that had just appeared (audit
     * INPUT-03).
     */
    processMenuOwnedInput(gamepad, slot, menuSheet) {
        // Kept current while the menu is up; gameplay holds these until they are released.
        this.suspendGameplayInput(gamepad, slot);
        const owner = menuSheet?.element || 'menu';
        if (this.menuOwners[slot] !== owner) {
            // The first poll of a new menu only latches what is already held.
            this.menuOwners[slot] = owner;
            this.latchMenuButtons(gamepad, slot);
            return;
        }
        this.processMenuNavigation(gamepad, slot);
    }

    /** Menu resets cannot turn a held confirmation or direction into a new gameplay press. */
    preserveOdysseyInputRelease(gamepad, slot) {
        const held = this.odysseyHeldInputs[slot];
        if (!held) return;
        const pressed = this.getGameplayPressedState(gamepad, slot);
        let waiting = false;
        for (const action of Object.keys(held)) {
            if (held[action] && pressed[action]) {
                this.previousStates[slot][action] = true;
                waiting = true;
            } else {
                held[action] = false;
            }
        }
        if (!waiting) this.odysseyHeldInputs[slot] = null;
    }

    advanceGameplayInput(timestamp = performance.now(), frameDelta = undefined) {
        if (this.lastGameplayTime === timestamp) return;
        // The loop already chose the keyboard's step. Reconstructing it from wall time
        // made the pad advance farther after a solo or local hitch, and less online.
        const delta = Math.max(0, Number.isFinite(frameDelta)
            ? frameDelta
            : Math.min(100, timestamp - (this.lastGameplayTime ?? timestamp)));
        this.lastGameplayTime = timestamp;

        if (!this.enabled || !this.gameActions) return;

        for (let slot = 0; slot < this.gamepads.length; slot++) {
            if (!this.connected[slot]) continue;
            this.processDasTimers(slot, delta);
        }
    }

    /**
     * Process gamepad input when game over modal is visible.
     * B goes to the main menu (like Escape on the sheet); A, X, Y or Start play again.
     */
    processGameOverInput(gamepad, slot) {
        const prevState = this.previousStates[slot];

        const aPressed = gamepad.buttons[BUTTON_MAP.A]?.pressed;
        const bPressed = Boolean(gamepad.buttons[BUTTON_MAP.B]?.pressed);
        const xPressed = gamepad.buttons[BUTTON_MAP.X]?.pressed;
        const yPressed = gamepad.buttons[BUTTON_MAP.Y]?.pressed;
        const startPressed = gamepad.buttons[BUTTON_MAP.START]?.pressed;

        const anyButtonPressed = aPressed || bPressed || xPressed || yPressed || startPressed;
        const wasAnyButtonPressed = prevState.gameOverButton;

        // The first poll with the sheet up only latches: a button still held from play
        // (rotate is often B) must be released and pressed again.
        if (!prevState.gameOverArmed) {
            prevState.gameOverArmed = true;
            prevState.gameOverBack = bPressed;
            prevState.gameOverButton = anyButtonPressed;
            return;
        }

        // A press as the sheet opens is still play (rotate is often B): only track it (LIFE-12).
        if (!isGameOverArmed(document.getElementById('game-over-modal'))) {
            prevState.gameOverBack = bPressed;
            prevState.gameOverButton = anyButtonPressed;
            return;
        }

        if (bPressed && !prevState.gameOverBack && !wasAnyButtonPressed) {
            prevState.gameOverBack = true;
            prevState.gameOverButton = anyButtonPressed;
            this.latchAllHeld(gamepad, slot);
            document.getElementById('game-over-main-menu')?.click();
            return;
        }
        prevState.gameOverBack = bPressed;

        // Trigger restart on button press (rising edge)
        if (anyButtonPressed && !bPressed && !wasAnyButtonPressed) {
            console.log('[Gamepad] Button pressed on game over screen - restarting');
            // The press that restarts is not the new run's first move: Start reopened
            // Settings over it, and A, X or Y rotated the first piece.
            this.latchAllHeld(gamepad, slot);

            // Call the global startGame function if available
            if (window.startGame) {
                window.startGame();
            } else {
                // Fallback: dispatch a custom event
                window.dispatchEvent(new CustomEvent('gamepadRestart'));
            }
        }

        prevState.gameOverButton = anyButtonPressed;
    }

    /**
     * Enable game mode selection mode
     */
    enableGameModeSelection() {
        this.gameModeSelectionEnabled = true;
        console.log('[Gamepad] Game mode selection enabled');

        // Get all game mode cards
        this.gameModeCards = Array.from(document.querySelectorAll('.game-mode-card'));

        // Make cards focusable
        this.gameModeCards.forEach((card) => {
            const isDisabled = this.isGameModeCardDisabled(card);
            card.setAttribute('tabindex', isDisabled ? '-1' : '0');
        });

        // Clear all previous button states
        this.forgetHeldInput();
        for (let i = 0; i < this.menuRepeat.length; i++) {
            this.menuRepeat[i] = {};
        }
        // Buttons still held as the menu takes the pad (the A or B that left a results
        // screen) wait for their release, as they do for every other menu owner (INPUT-03).
        this.latchHeldOnConnectedPads();

        // Focus the first card or the previously selected one
        if (this.isAnyGamepadConnected() && this.gameModeCards.length > 0) {
            // Default to first card if no selection
            // const index = this.selectedGameModeIndex >= 0 ? this.selectedGameModeIndex : 0;
            // Don't auto-focus immediately to avoid overriding mouse/hover state
            // The first input will trigger focus
            // this.selectedGameModeIndex = index;
        }
    }

    /**
     * Disable game mode selection mode
     */
    disableGameModeSelection() {
        this.gameModeSelectionEnabled = false;
        console.log('[Gamepad] Game mode selection disabled');

        // Remove focus from all cards
        this.gameModeCards.forEach((card) => {
            card.classList.remove('gamepad-focused');
        });

        // Clear all previous button states
        this.forgetHeldInput();
        for (let i = 0; i < this.menuRepeat.length; i++) {
            this.menuRepeat[i] = {};
        }
    }

    /**
     * Update visual focus on game mode cards
     */
    updateGameModeCardFocus() {
        // Only update focus if a gamepad is connected
        if (!this.isAnyGamepadConnected()) {
            // Remove all focus if no gamepad connected
            this.gameModeCards.forEach((card) => {
                card.classList.remove('gamepad-focused');
            });
            return;
        }

        this.gameModeCards.forEach((card, index) => {
            if (index === this.selectedGameModeIndex) {
                card.classList.add('gamepad-focused');
            } else {
                card.classList.remove('gamepad-focused');
            }
        });
    }

    isGameModeCardDisabled(card) {
        return !card
            || card.dataset?.disabled === 'true'
            || card.classList.contains('steam-disabled');
    }

    findNextEnabledCard(current, direction, container) {
        if (!current) return null;
        let candidate = SpatialNavigation.findNextElement(current, direction, container);
        const maxTries = this.gameModeCards.length;
        let tries = 0;
        while (candidate && candidate.classList.contains('game-mode-card') && this.isGameModeCardDisabled(candidate)) {
            tries += 1;
            if (tries >= maxTries) {
                return null;
            }
            candidate = SpatialNavigation.findNextElement(candidate, direction, container);
        }
        return candidate && candidate.classList.contains('game-mode-card') ? candidate : null;
    }

    /**
     * Check if any gamepad is currently connected
     */
    isAnyGamepadConnected() {
        return this.connected.some((isConnected) => isConnected);
    }

    /**
     * Process gamepad input for game mode selection
     */
    processGameModeSelection(gamepad, slot) {
        const prevState = this.previousStates[slot];

        // Every controller walks the menu; one press acts once (claimMenuAction).

        // Get current focused element
        let current = document.activeElement;

        // Check for direction inputs
        const leftPressed = gamepad.buttons[BUTTON_MAP.D_LEFT]?.pressed
            || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_X);
        const rightPressed = gamepad.buttons[BUTTON_MAP.D_RIGHT]?.pressed
            || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_X);
        const upPressed = gamepad.buttons[BUTTON_MAP.D_UP]?.pressed
            || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_Y);
        const downPressed = gamepad.buttons[BUTTON_MAP.D_DOWN]?.pressed
            || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_Y);

        // Check for Select button (A)
        const aPressed = gamepad.buttons[BUTTON_MAP.A]?.pressed;
        const bPressed = Boolean(gamepad.buttons[BUTTON_MAP.B]?.pressed);

        // The menu: the mode list, its stage (Play) and the dock (Hub, Records, Replays,
        // Settings, Quit). The pad walks all of it as the arrow keys do (main-menu.js).
        const menuRoot = document.getElementById('start-modal') || document.body;
        const stage = menuRoot.querySelector?.('.sb-stage') || null;
        const isCard = (element) => Boolean(element?.classList?.contains('game-mode-card'));
        const inMenu = (element) => Boolean(element && element !== document.body && menuRoot.contains(element));
        const currentCard = () => this.gameModeCards[this.selectedGameModeIndex]
            || this.gameModeCards.find((card) => card.classList.contains('is-current'))
            || null;
        // The mode the stage shows (a pointer may have moved it since the pad last did).
        const shownCard = () => this.gameModeCards.find((card) => card.classList.contains('is-current')) || null;

        // Ensure we are focused inside the menu. The press that brings focus in only shows
        // where it is: a direction does not also step on this poll (audit 2026-11-30, N2: the
        // first ↓ skipped the highlighted mode for every player who had not used the pad yet).
        let enteredMenu = false;
        if (!inMenu(current)) {
            // If any direction or Select is pressed, focus the selected/default card
            if ((leftPressed || rightPressed || upPressed || downPressed || aPressed) && this.gameModeCards.length > 0) {
                const isDisabled = (card) => this.isGameModeCardDisabled(card);
                const candidate = firstFocusCard(this.gameModeCards, shownCard() || this.gameModeCards[0], isDisabled);
                if (candidate) {
                    candidate.focus();
                    this.selectedGameModeIndex = this.gameModeCards.indexOf(candidate);
                    current = candidate;
                    enteredMenu = true;
                }
            }
        }

        // Helper to handle navigation
        const handleDirection = (direction, pressed, prevKey) => {
            if (!this.menuDirectionFires(slot, prevKey, pressed, Boolean(prevState[prevKey]))
                || !this.claimMenuAction(slot, direction) || enteredMenu) return pressed;
            if (isCard(current)) {
                // Right goes to the stage's Play, as the → key does.
                const play = direction === 'right' ? stage?.querySelector('[data-action="play"]') : null;
                if (play && play.offsetParent !== null) {
                    play.focus();
                    current = play;
                    return pressed;
                }
                const container = document.querySelector('.game-mode-cards-container') || document.body;
                // Down from the last mode goes on into the dock, as the ↓ key does (menu-walk.js).
                const next = this.findNextEnabledCard(current, direction, container)
                    || (direction === 'down' ? dockButtons(menuRoot)[0] : null);
                if (next) {
                    next.focus();
                    if (isCard(next)) this.selectedGameModeIndex = this.gameModeCards.indexOf(next);
                    current = next;
                }
                return pressed;
            }
            if (!inMenu(current)) return pressed;
            // The dock: left and right walk it, up goes back to the mode the stage shows.
            const dock = dockButtons(menuRoot);
            if (dock.includes(current)) {
                const next = dockStep(current, direction, { dock, modeCard: shownCard() || currentCard() });
                if (next) {
                    next.focus();
                    if (isCard(next)) this.selectedGameModeIndex = this.gameModeCards.indexOf(next);
                    current = next;
                }
                return pressed;
            }
            // Left from the stage goes back to the mode it shows, as the ← key does.
            if (direction === 'left' && stage?.contains(current)) {
                const card = currentCard();
                if (card) {
                    card.focus();
                    current = card;
                    return pressed;
                }
            }
            const next = SpatialNavigation.findNextElement(current, direction, menuRoot);
            if (next && !(isCard(next) && this.isGameModeCardDisabled(next))) {
                next.focus();
                next.scrollIntoView?.({ block: 'nearest' });
                if (isCard(next)) this.selectedGameModeIndex = this.gameModeCards.indexOf(next);
                current = next;
            }
            return pressed;
        };

        // D-pad / Left stick navigation
        prevState.gameModeLeft = handleDirection('left', leftPressed, 'gameModeLeft');
        prevState.gameModeRight = handleDirection('right', rightPressed, 'gameModeRight');
        prevState.gameModeUp = handleDirection('up', upPressed, 'gameModeUp');
        prevState.gameModeDown = handleDirection('down', downPressed, 'gameModeDown');

        // A button - Select game mode, or press the focused Play / dock button
        if (aPressed && !prevState.gameModeSelect && this.claimMenuAction(slot, 'select')) {
            if (isCard(current)) {
                if (this.isGameModeCardDisabled(current)) {
                    prevState.gameModeSelect = aPressed;
                    return;
                }
                console.log('[Gamepad] Selecting game mode card:', current.id);
                current.click();
            } else if (inMenu(current) && current.getAttribute?.('aria-disabled') !== 'true') {
                current.click();
            }
        }
        prevState.gameModeSelect = aPressed;

        // B button - from the stage or the dock, back to the mode list
        if (bPressed && !prevState.gameModeBack && inMenu(current) && !isCard(current)
            && this.claimMenuAction(slot, 'back')) {
            currentCard()?.focus();
        }
        prevState.gameModeBack = bPressed;

        // START button - Open settings
        const startPressed = gamepad.buttons[BUTTON_MAP.START]?.pressed;
        if (this.waitingForStartRelease[slot]) {
            if (!startPressed) {
                this.waitingForStartRelease[slot] = false;
            }
        } else if (startPressed && !prevState.gameModeStart && this.claimMenuAction(slot, 'start')) {
            console.log('[Gamepad] START pressed in game mode selection - opening settings');
            this.toggleSettings(slot);
        }
        prevState.gameModeStart = startPressed;

        // View: the Serenity Hub (built on the first press if it has not loaded yet).
        this.processMenuHubButton(gamepad, slot, null);

        // The right stick scrolls the menu (a short window can cut the stage off).
        this.processMenuScroll(gamepad, document.getElementById('start-modal'));
    }

    /**
     * Enable menu navigation mode
     */
    enableMenuNavigation() {
        this.menuNavigationEnabled = true;
        console.log('[Gamepad] Menu navigation enabled');

        // Clear all previous button states to prevent double-triggering
        // when switching from game mode to menu mode
        this.forgetHeldInput();
        console.log('[Gamepad] Cleared previous button states');

        // A second sheet can open while the first is still rendering. Only
        // the latest opening owns the delayed focus.
        clearTimeout(this.menuFocusTimer);
        this.menuFocusTimer = setTimeout(() => {
            this.menuFocusTimer = null;
            // Only focus if we're still in menu navigation mode
            if (!this.menuNavigationEnabled) {
                console.log('[Gamepad] Menu navigation disabled before focus, skipping');
                return;
            }
            // Only a sheet takes first focus here. The main menu places its own (the mode it
            // remembers, main-menu.js focusCurrentForKeys): the page's first control was its
            // first mode card, so every return to the menu, pad or not, forgot the mode.
            if (!this.getMenuSheet()) return;

            const firstFocusable = this.getFirstFocusableElement();
            if (firstFocusable) {
                // Don't focus the settings button itself to avoid recursion
                if (firstFocusable.id === 'settings-btn-global') {
                    console.log('[Gamepad] Skipping settings button, finding next element');
                    const focusables = this.getFocusableElements();
                    const nextElement = focusables[1] || focusables[0];
                    if (nextElement) {
                        nextElement.focus();
                        console.log('[Gamepad] Focused element:', nextElement);
                    }
                } else {
                    firstFocusable.focus();
                    console.log('[Gamepad] Focused first element:', firstFocusable);
                }
            }
        }, 100);
    }

    /**
     * Disable menu navigation mode
     */
    disableMenuNavigation() {
        clearTimeout(this.menuFocusTimer);
        this.menuFocusTimer = null;
        this.menuNavigationEnabled = false;
        console.log('[Gamepad] Menu navigation disabled');

        // An option list left open closes without choosing.
        getOpenSelectList()?.close();

        // The first pad can close the menu before the others get this poll.
        // A simultaneous Back on another pad must not hard-drop its piece.
        this.forgetHeldInput();
        this.latchHeldOnConnectedPads();
        console.log('[Gamepad] Cleared previous button states');
    }

    /**
     * Process gamepad input for menu navigation
     */
    processMenuNavigation(gamepad, slot, { blockGlobalShortcuts = false } = {}) {
        const prevState = this.previousStates[slot];
        const inputSheet = blockGlobalShortcuts ? this.getMenuSheet()?.element : null;

        // A binding tile is listening, or took its answer a moment ago: the press is its answer
        // (settings.js), not a move, a tab change, Start or the Hub. The capture reads the pads
        // on its own timer and can end before this poll sees the press, which then looked new.
        // Everything held stays latched until released.
        const captureEndedAt = document.getElementById?.('settings-modal')?.getAttribute?.('data-capture-ended');
        if (document.querySelector?.('#settings-modal .key-input.listening') || captureEndedRecently(captureEndedAt)) {
            this.latchAllHeld(gamepad, slot);
            prevState.serenityToggleHub = Boolean(gamepad.buttons[this.getMenuHubButton()]?.pressed);
            return;
        }

        // Every controller drives the menus: a second player can resume the match their
        // Start paused, and a pad that is not the first still reaches the menu. One press
        // acts once, whichever pad it came from (claimMenuAction).
        const pressed = (index) => Boolean(gamepad.buttons[index]?.pressed);
        const fires = (key, isPressed, action) => this.menuDirectionFires(slot, key, isPressed, prevState[key])
            && this.claimMenuAction(slot, action);
        const edge = (key, isPressed, action) => isPressed && !prevState[key] && this.claimMenuAction(slot, action);

        const upPressed = pressed(BUTTON_MAP.D_UP) || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_Y);
        const downPressed = pressed(BUTTON_MAP.D_DOWN) || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_Y);
        const leftPressed = pressed(BUTTON_MAP.D_LEFT) || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_X);
        const rightPressed = pressed(BUTTON_MAP.D_RIGHT) || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_X);

        // An open option list takes the pad: up and down walk its options (held, they repeat as
        // the menus do), A chooses, B closes it and leaves focus on the dropdown. It is the same
        // Keystone list the mouse and Enter open (cosmic-select.js): a Settings select, the local
        // setup's bot skill, handicap and team. Left, right and the shoulders wait meanwhile.
        const list = getOpenSelectList();
        if (list) {
            if (fires('menuUp', upPressed, 'up')) list.move(-1);
            if (fires('menuDown', downPressed, 'down')) list.move(1);
            const aPressed = pressed(BUTTON_MAP.A);
            const bPressed = pressed(BUTTON_MAP.B);
            if (edge('menuSelect', aPressed, 'select')) list.pick();
            if (edge('menuBack', bPressed, 'back')) list.close();
            Object.assign(prevState, {
                menuUp: upPressed,
                menuDown: downPressed,
                menuLeft: leftPressed,
                menuRight: rightPressed,
                menuSelect: aPressed,
                menuBack: bPressed,
                menuLB: pressed(BUTTON_MAP.LB),
                menuRB: pressed(BUTTON_MAP.RB),
                menuStart: pressed(BUTTON_MAP.START),
                serenityToggleHub: pressed(this.getMenuHubButton()),
            });
            return;
        }

        // The right stick scrolls the open sheet (text and tables with nothing to focus).
        this.processMenuScroll(gamepad, inputSheet || this.getMenuSheet()?.element || null);

        // D-pad Up / Left stick up - Navigate up
        if (fires('menuUp', upPressed, 'up')) this.navigateMenu('up');
        prevState.menuUp = upPressed;

        // D-pad Down / Left stick down - Navigate down
        if (fires('menuDown', downPressed, 'down')) this.navigateMenu('down');
        prevState.menuDown = downPressed;

        // D-pad Left / Left stick left - Navigate left (tabs)
        if (fires('menuLeft', leftPressed, 'left')) {
            if (!this.handleControlAdjustment('left')) {
                this.navigateMenu('left');
            }
        }
        prevState.menuLeft = leftPressed;

        // D-pad Right / Left stick right - Navigate right (tabs/subtabs)
        if (fires('menuRight', rightPressed, 'right')) {
            if (!this.handleControlAdjustment('right')) {
                this.navigateMenu('right');
            }
        }
        prevState.menuRight = rightPressed;

        // LB - Previous Main Tab
        const lbPressed = pressed(BUTTON_MAP.LB);
        if (edge('menuLB', lbPressed, 'lb')) {
            this.switchMainTab(-1);
        }
        prevState.menuLB = lbPressed;

        // RB - Next Main Tab
        const rbPressed = pressed(BUTTON_MAP.RB);
        if (edge('menuRB', rbPressed, 'rb')) {
            this.switchMainTab(1);
        }
        prevState.menuRB = rbPressed;

        // A button - Select/Activate
        const aPressed = pressed(BUTTON_MAP.A);
        if (edge('menuSelect', aPressed, 'select')) {
            this.activateMenuItem();
        }
        prevState.menuSelect = aPressed;
        if (blockGlobalShortcuts && this.getMenuSheet()?.element !== inputSheet) return;

        // B button - Back/Close
        const bPressed = pressed(BUTTON_MAP.B);
        if (edge('menuBack', bPressed, 'back')) this.navigateMenuBack();
        prevState.menuBack = bPressed;

        // Odyssey's visible controls own its pause/continue rhythm. Global shortcuts
        // must not open Settings or the Serenity Hub behind a journey transition.
        if (blockGlobalShortcuts) return;

        // Start button - Open/Close settings
        const startPressed = pressed(BUTTON_MAP.START);
        if (this.waitingForStartRelease[slot]) {
            if (!startPressed) {
                this.waitingForStartRelease[slot] = false;
            }
        } else if (edge('menuStart', startPressed, 'start')) {
            this.toggleSettings(slot);
        }
        prevState.menuStart = startPressed;

        // View: the Serenity Hub (over Settings it takes Settings' place).
        this.processMenuHubButton(gamepad, slot);
    }

    /**
     * Whether a menu press acts: the same action from another controller a moment ago was
     * the same press (Steam Input can expose one pad twice), so it acts once.
     * @param {number} slot
     * @param {string} action
     */
    claimMenuAction(slot, action) {
        const now = performance.now();
        const claims = this.menuActionClaims || (this.menuActionClaims = {});
        const last = claims[action];
        if (last && last.slot !== slot && now - last.at < MENU_PRESS_MERGE_MS) return false;
        claims[action] = { slot, at: now };
        return true;
    }

    /**
     * Navigate menu in a direction
     */
    /**
     * Navigate menu in a direction
     */
    navigateMenu(direction) {
        // Get currently focused element
        const current = document.activeElement;
        const sheet = this.getMenuSheet();

        // If nothing is focused, focus the first focusable element
        if (!current || current === document.body || (sheet && !sheet.element.contains(current))) {
            const firstFocusable = this.getFirstFocusableElement();
            if (firstFocusable) {
                firstFocusable.focus();
            }
            return;
        }

        // Use Spatial Navigation to find the best next element
        // We restrict the search to the open sheet if there is one
        const container = getSheetContainer(sheet?.element) || document.body;

        const nextElement = SpatialNavigation.findNextElement(current, direction, container);

        // Nothing further that way: stay put. Tabs change with LB/RB (switchMainTab).
        if (nextElement) {
            nextElement.focus();
            nextElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }

    /**
     * Switch main tabs (LB/RB)
     */
    switchMainTab(direction) {
        const settingsModal = document.getElementById('settings-modal');
        if (settingsModal && settingsModal.classList.contains('visible')) {
            // The pause plate has no sections: LB and RB wait for the sheet.
            if (isPausePlate(settingsModal)) return;
            const tabs = Array.from(document.querySelectorAll('.settings-tab'));
            const activeTab = document.querySelector('.settings-tab.active');

            if (activeTab && tabs.length > 0) {
                const currentIndex = tabs.indexOf(activeTab);
                let nextIndex = currentIndex + direction;

                if (nextIndex < 0) nextIndex = tabs.length - 1;
                if (nextIndex >= tabs.length) nextIndex = 0;

                tabs[nextIndex].click();
                // Focus follows from a tab to the new tab, and out of content the old
                // tab hid (it was lost to the page: no ring, and the D-pad started again
                // from the top). Elsewhere, in the header, it stays where it is.
                const active = document.activeElement;
                if (!active || active === document.body || !settingsModal.contains(active)
                    || active.offsetParent === null || tabs.includes(active)) {
                    tabs[nextIndex].focus({ preventScroll: true });
                }
            }
            // Settings is the top sheet: what lies beneath it (Records, a navigator) stays put.
            return;
        }

        // The Odyssey navigator: LB and RB climb down and up the chapters.
        const navigator = document.getElementById('odyssey-level-select');
        if (navigator && navigator.style.display === 'flex') {
            navigator.querySelector(`[data-navigator-step="${direction < 0 ? -1 : 1}"]:not(:disabled)`)?.click();
        }

        // The charm guide: LB and RB walk the four charms.
        document.getElementById('odyssey-charm-guide')?.stepCharm?.(direction);

        // Records: one tab per mode.
        const recordsModal = document.getElementById('high-scores-modal');
        if (recordsModal && recordsModal.classList.contains('visible')) {
            const tabs = Array.from(recordsModal.querySelectorAll('.hs-tab'));
            const current = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
            if (tabs.length > 0) {
                const next = tabs[(current + direction + tabs.length) % tabs.length];
                next.click();
                const active = document.activeElement;
                if (!active || active === document.body || active.offsetParent === null || tabs.includes(active)) {
                    next.focus({ preventScroll: true });
                }
            }
        }
    }

    /**
     * Navigate between tabs (D-pad)
     */
    navigateTab(direction) {
        // Check if in settings modal
        const settingsModal = document.getElementById('settings-modal');
        if (settingsModal && settingsModal.classList.contains('visible')) {
            // Check if we are in the Controls tab
            const controlsTab = document.querySelector('.settings-tab[data-tab="controls"]');
            const isControlsActive = controlsTab && controlsTab.classList.contains('active');

            // If Controls tab is active, try to navigate subtabs first
            if (isControlsActive) {
                const controlsSubtabs = Array.from(document.querySelectorAll('.controls-subtab'));
                const activeSubtab = document.querySelector('.controls-subtab.active');

                if (activeSubtab && controlsSubtabs.length > 0) {
                    // Check if we are focused on the subtabs or inside the content
                    // If we are focused on a subtab, navigate subtabs
                    // If we are focused on a main tab, navigate main tabs
                    // For now, let's assume if we are in controls, we want to navigate subtabs with D-pad
                    // unless we implement a way to switch focus between main tabs and content.

                    // Actually, let's stick to the plan: LB/RB for main tabs, D-pad for content/subtabs.
                    // But this function is called by D-pad Left/Right in the current implementation.
                    // I will update processMenuNavigation to use LB/RB for main tabs.
                    // So here, if called by D-pad (which calls this function), we should navigate subtabs if in controls.

                    const currentIndex = controlsSubtabs.indexOf(activeSubtab);
                    let nextIndex = currentIndex + direction;

                    if (nextIndex < 0) nextIndex = controlsSubtabs.length - 1;
                    if (nextIndex >= controlsSubtabs.length) nextIndex = 0;

                    controlsSubtabs[nextIndex].click();
                    controlsSubtabs[nextIndex].focus();
                    return; // Handled subtab navigation
                }
            }

            // Navigate main tabs
            const tabs = Array.from(document.querySelectorAll('.settings-tab'));
            const activeTab = document.querySelector('.settings-tab.active');

            if (activeTab && tabs.length > 0) {
                const currentIndex = tabs.indexOf(activeTab);
                let nextIndex = currentIndex + direction;

                if (nextIndex < 0) nextIndex = tabs.length - 1;
                if (nextIndex >= tabs.length) nextIndex = 0;

                tabs[nextIndex].click();
                tabs[nextIndex].focus();
            }
        }
    }

    /**
     * Activate the currently focused menu item
     */
    openTextKeyboard(field) {
        const bounds = field.getBoundingClientRect();
        const rect = {
            x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
        };
        const desktop = globalThis.window?.electronAPI;
        this.dismissTextKeyboard?.();
        const remove = desktop?.on?.('steam:keyboardDismissed', () => {
            if (document.activeElement === field && field.id === 'chat-input') field.blur();
            remove?.();
        });
        this.dismissTextKeyboard = remove;
        Promise.resolve(desktop?.invoke?.('steam:showKeyboard', rect)).then((opened) => {
            if (!opened) remove?.();
        }).catch(() => remove?.());
    }

    activateMenuItem() {
        let current = document.activeElement;
        const sheet = this.getMenuSheet();
        // Chapter arrivals focus a static heading for reading. Resolve its action
        // only when the player presses A, without moving idle reading focus.
        const readingFocus = sheet?.sheet.odyssey && !getSheetFocusables(sheet.element).includes(current);
        // A multiplayer screen names no primary control: with nothing focused there (a host
        // alone, whose Start is disabled; a spectator; a roster rebuilt under the focus) A
        // pressed its first control, Leave. The first A only shows where focus is.
        if (sheet?.name === 'multiplayer' && !sheet.element.contains(current)) {
            const focusables = getSheetFocusables(sheet.element);
            const primary = focusables.find((element) => element.matches?.('.sb-btn--primary, [autofocus]'));
            (primary || focusables[0])?.focus({ preventScroll: false });
            return;
        }
        if (sheet && (!sheet.element.contains(current) || readingFocus)) {
            current = getSheetInitialFocus(sheet.sheet, sheet.element);
            current?.focus({ preventScroll: !sheet.sheet.odyssey });
        }
        if (current && current !== document.body) {
            if (current.matches('input[type="text"], input:not([type]), input[type="search"], textarea')) {
                current.focus();
                this.openTextKeyboard(current);
                return;
            }
            if (current.matches('input[type="range"]')) {
                // Range sliders respond to directional adjustments instead of click
                return;
            }
            // A dropdown opens the Keystone list the mouse and Enter open (cosmic-select.js).
            if (current.matches('select')) {
                openSelectList(current);
                return;
            }
            current.click();
        }
    }

    /**
     * Navigate back / close menu
     */
    navigateMenuBack() {
        const sheet = this.getMenuSheet();
        if (!sheet) return;

        // Multiplayer surfaces share one back stack with Escape (mp-sheet.js).
        if (sheet.name === 'multiplayer') {
            goBackFromTopLayer();
            return;
        }

        if (sheet.name === 'settings') {
            // B while a binding listens is the answer to the capture, not a way out — and
            // so is the B that a capture took a moment ago.
            const settingsModal = sheet.element;
            const endedAt = settingsModal.getAttribute?.('data-capture-ended');
            if (settingsModal.querySelector?.('.listening') || captureEndedRecently(endedAt)) return;
            document.getElementById('close-settings')?.click();
            return;
        }

        // Records and Replays close; replay complete goes back to the main menu.
        getSheetBackControl(sheet)?.click();
    }

    /**
     * The open Keystone sheet that menu navigation is scoped to (game over keeps its
     * own any-button restart in processGameOverInput).
     * @returns {{name: string, element: HTMLElement, sheet: Object}|null}
     */
    getMenuSheet() {
        if (typeof document === 'undefined') return null;
        const sheet = getOpenSheet(document, { exclude: ['gameOver'] });
        if (sheet) return sheet;
        // Local setup, the lobby screens and match results: the pad stays inside them.
        const layer = getTopLayerElement();
        if (!layer || !layer.getClientRects?.().length) return null;
        return { name: 'multiplayer', element: layer, sheet: {} };
    }

    /**
     * Toggle settings menu
     */
    toggleSettings(slot = 0) {
        console.log('[Gamepad] toggleSettings called');

        if (typeof slot === 'number' && slot >= 0 && slot < this.waitingForStartRelease.length) {
            this.waitingForStartRelease[slot] = true;
        }

        const settingsModal = document.getElementById('settings-modal');

        if (settingsModal && settingsModal.classList.contains('visible')) {
            // Settings is open, close it
            console.log('[Gamepad] Settings is open, closing...');
            const closeBtn = document.getElementById('close-settings');
            if (closeBtn) {
                closeBtn.click();
            }
        } else {
            // Settings is closed, open it
            console.log('[Gamepad] Settings is closed, opening...');

            // A passage that keeps Escape from Settings (the Odyssey's return to the map) keeps
            // Start from it too: its pause sheet offered Back to map and Retry mid-return.
            if (document.querySelector?.(SETTINGS_HOLD_SELECTOR)) return;

            // Prevent rapid toggling by adding a small delay flag
            if (this._toggleCooldown) {
                console.log('[Gamepad] Toggle on cooldown, ignoring');
                return;
            }
            this._toggleCooldown = true;
            // One timer per debounce: an earlier one (cut short by the Hub's handoff to Settings)
            // must not end this one early.
            clearTimeout(this._toggleCooldownTimer);
            this._toggleCooldownTimer = setTimeout(() => { this._toggleCooldown = false; }, 500);

            // Try clicking the settings button first
            const settingsBtn = document.getElementById('settings-btn-global');
            if (settingsBtn) {
                console.log('[Gamepad] Clicking settings button');
                settingsBtn.click();
            } else {
                // Fallback: directly show the modal
                console.log('[Gamepad] Settings button not found, showing modal directly');
                if (settingsModal) {
                    settingsModal.classList.add('visible');
                    window.dispatchEvent(new CustomEvent('modalShown', { detail: { modalName: 'settings' } }));
                    this.enableMenuNavigation();
                }
            }
        }
    }

    /**
     * Get all focusable elements in the current view
     */
    getFocusableElements() {
        const sheet = this.getMenuSheet();
        if (sheet) return getSheetFocusables(sheet.element);
        const elements = Array.from(document.querySelectorAll(FOCUSABLE_SELECTOR));

        // Filter out hidden elements
        return elements.filter((el) => {
            const style = window.getComputedStyle(el);
            return style.display !== 'none'
                && style.visibility !== 'hidden'
                && el.offsetParent !== null;
        });
    }

    /**
     * Get the first focusable element
     */
    getFirstFocusableElement() {
        // Inside an open sheet: keep the focus it already placed, or its primary control.
        const sheet = this.getMenuSheet();
        if (sheet) {
            const active = document.activeElement;
            if (active && active !== document.body && sheet.element.contains(active)) return active;
            return getSheetInitialFocus(sheet.sheet, sheet.element);
        }
        const focusable = this.getFocusableElements();
        return focusable.length > 0 ? focusable[0] : null;
    }

    /**
     * Handle adjustments for focused controls (sliders, selects, etc.)
     * @param {'left'|'right'|'up'|'down'} direction
     * @returns {boolean} True if the control handled the input
     */
    handleControlAdjustment(direction) {
        const current = document.activeElement;
        if (!current || current === document.body) {
            return false;
        }

        // Adjust sliders with left/right
        if (current.matches('input[type="range"]')) {
            if (direction !== 'left' && direction !== 'right') {
                return false;
            }

            const stepAttr = Number(current.step);
            const step = !Number.isNaN(stepAttr) && stepAttr > 0 ? stepAttr : 1;
            const minAttr = Number(current.min);
            const maxAttr = Number(current.max);
            const min = !Number.isNaN(minAttr) ? minAttr : 0;
            const max = !Number.isNaN(maxAttr) ? maxAttr : 100;
            const currentValue = Number(current.value);
            const value = Number.isNaN(currentValue) ? min : currentValue;
            const delta = direction === 'left' ? -step : step;
            const nextValue = Math.min(max, Math.max(min, value + delta));

            // Even if the value doesn't change, consume the input to stay on the control
            if (nextValue === value) {
                return true;
            }

            current.value = nextValue;
            current.dispatchEvent(new Event('input', { bubbles: true }));
            current.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }

        return false;
    }

    /**
     * Process input from a gamepad
     */
    processGamepadInput(gamepad, slot) {
        this.preserveOdysseyInputRelease(gamepad, slot);
        const prevState = this.previousStates[slot];
        const hubIsOpen = this.serenityModeActive
            && this.serenityModeCallbacks
            && this.serenityModeCallbacks.isHubOpen?.() === true;

        // The Hub owns every button while visible, including Start. Route it
        // before the global Settings shortcut so Settings cannot open beneath
        // a theme card confirmation.
        if (hubIsOpen || (this.serenityShortcutsLive() && (this.serenityModeCallbacks.controlsOpen?.()
            || this.serenityModeCallbacks.isResting?.() || this._serenityHeldAfterWake))) {
            this.processSerenityModeInput(gamepad, slot);
            return;
        }

        // Handle START button for settings (for player 1 only)
        // BUT skip if menu navigation is enabled (menus handle their own START button)
        if (slot === 0 && !this.menuNavigationEnabled) {
            const settingsButton = this.serenityShortcutsLive()
                ? this.getSerenityGamepadBindings().openSettings
                : BUTTON_MAP.START;
            const startPressed = Number.isInteger(settingsButton) && gamepad.buttons[settingsButton]?.pressed;

            if (this.waitingForStartRelease[slot]) {
                if (!startPressed) {
                    this.waitingForStartRelease[slot] = false;
                }
            } else if (startPressed && !prevState.menuStart) {
                this.toggleSettings(slot);
                // Settings can open synchronously over a running online match.
                // B sampled alongside Start belongs to neither a drop nor Back.
                if (this.menuNavigationEnabled || this.getMenuSheet()) {
                    this.latchAllHeld(gamepad, slot);
                    return;
                }
            }
            prevState.menuStart = startPressed;
        }

        // In Serenity Mode its shortcuts (Hub, breathing, music...) run alongside game input;
        // with the hub open, the early return above already gave it every button. Everywhere
        // else View (the Hub's binding) opens the Hub, as H does on the keyboard.
        if (this.serenityShortcutsLive()) {
            this.processSerenityModeInput(gamepad, slot);
        } else if (slot === 0 && this.processHubButton(gamepad, slot)) {
            // The first Hub open can be asynchronous. Stop play input on this poll.
            this.latchAllHeld(gamepad, slot);
            return;
        }

        // Infinity's exploration (InfinityAscent): the right stick looks around the tower (a pull
        // first, then the game pauses); pressed in (R3) it looks at once. While looking, a game
        // button sends the view home, and that press is held back from the game until released
        // (pressing B to return must not hard-drop).
        if (slot === 0 && this.explorationCallbacks) {
            const callbacks = this.explorationCallbacks;
            const held = Boolean(gamepad.buttons[BUTTON_MAP.R_STICK]?.pressed);
            callbacks.onStick?.(gamepad.axes[AXIS_MAP.RIGHT_STICK_Y] ?? 0, { held, index: gamepad.index });
            const gameInput = EXPLORATION_GAME_BUTTONS.some((index) => gamepad.buttons[index]?.pressed)
                || Math.abs(gamepad.axes[AXIS_MAP.LEFT_STICK_X] ?? 0) > 0.6
                || Math.abs(gamepad.axes[AXIS_MAP.LEFT_STICK_Y] ?? 0) > 0.6;
            if (callbacks.isExploring?.()) {
                if (gameInput && !prevState.explorationGameInput) {
                    prevState.explorationLatch = true;
                    callbacks.onGameInput?.();
                }
                prevState.explorationGameInput = gameInput;
                return;
            }
            prevState.explorationGameInput = gameInput;
            if (prevState.explorationLatch) {
                if (gameInput) return;
                prevState.explorationLatch = false;
            }
            // R3 held keeps its old meaning in Infinity: the stick looks, play waits.
            if (held) return;
        }

        // R3 in play: the mode's overview (online versus: the scoreboard Tab shows).
        if (slot === 0 && this.infoButtonHandler) {
            const pressed = !this.isGameplayButton(slot, BUTTON_MAP.R_STICK)
                && Boolean(gamepad.buttons[BUTTON_MAP.R_STICK]?.pressed);
            if (pressed && !prevState.infoButton) this.infoButtonHandler();
            prevState.infoButton = pressed;
        }

        if (slot === 0 && !this.serenityShortcutsLive()) this.processThemeStepInput(gamepad, slot);

        // Use custom bindings if available, otherwise use default
        const config = this.getGameplayBindingConfig(slot);

        // If no game actions set, we're done (START button handling is already done above)
        if (!this.gameActions) {
            return;
        }

        // Get appropriate action functions based on player slot (0-3 = P1-P4)
        let actions;
        switch (slot) {
        case 0: // Player 1
            actions = {
                move: this.gameActions.move,
                rotate: this.gameActions.rotate,
                softDrop: this.gameActions.softDrop,
                hardDrop: this.gameActions.hardDrop,
                requestMove: this.gameActions.requestMove,
                requestRotate: this.gameActions.requestRotate,
                requestSoftDrop: this.gameActions.requestSoftDrop,
                requestHardDrop: this.gameActions.requestHardDrop,
                pause: this.gameActions.togglePause,
            };
            break;
        case 1: // Player 2
            actions = {
                move: this.gameActions.moveP2,
                rotate: this.gameActions.rotateP2,
                softDrop: this.gameActions.softDropP2,
                hardDrop: this.gameActions.hardDropP2,
                requestMove: this.gameActions.requestMoveP2,
                requestRotate: this.gameActions.requestRotateP2,
                requestSoftDrop: this.gameActions.requestSoftDropP2,
                requestHardDrop: this.gameActions.requestHardDropP2,
                pause: this.gameActions.togglePause,
            };
            break;
        case 2: // Player 3
            actions = {
                move: this.gameActions.moveP3,
                rotate: this.gameActions.rotateP3,
                softDrop: this.gameActions.softDropP3,
                hardDrop: this.gameActions.hardDropP3,
                requestMove: this.gameActions.requestMoveP3,
                requestRotate: this.gameActions.requestRotateP3,
                requestSoftDrop: this.gameActions.requestSoftDropP3,
                requestHardDrop: this.gameActions.requestHardDropP3,
                pause: this.gameActions.togglePause,
            };
            break;
        case 3: // Player 4
            actions = {
                move: this.gameActions.moveP4,
                rotate: this.gameActions.rotateP4,
                softDrop: this.gameActions.softDropP4,
                hardDrop: this.gameActions.hardDropP4,
                requestMove: this.gameActions.requestMoveP4,
                requestRotate: this.gameActions.requestRotateP4,
                requestSoftDrop: this.gameActions.requestSoftDropP4,
                requestHardDrop: this.gameActions.requestHardDropP4,
                pause: this.gameActions.togglePause,
            };
            break;
        default:
            console.warn(`[Gamepad] Invalid player slot: ${slot}`);
            return;
        }

        const fixedTickClaimed = this.isFixedTickPlayerClaimed(slot);
        // The last gameplay button this poll pressed, told to the seat listener at the end.
        let seatPress = null;

        // Process movement (D-pad left/right or left stick X)
        const leftPressed = this.isButtonPressed(gamepad, config.moveLeft)
            || this.isAxisNegative(gamepad, config.moveLeft.axisNegative);
        const rightPressed = this.isButtonPressed(gamepad, config.moveRight)
            || this.isAxisPositive(gamepad, config.moveRight.axisPositive);

        const prevLeft = prevState.moveLeft || false;
        const prevRight = prevState.moveRight || false;

        // Handle left movement
        if (leftPressed && !prevLeft) {
            seatPress = 'moveLeft';
            // Initial press
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, 'left', 'move', -1);
                if (result.accepted) performanceMonitor.recordInputAction();
                this.stopDas(slot, 'left');
            } else if (actions.requestMove || actions.move) {
                (actions.requestMove || actions.move)(-1);
                performanceMonitor.recordInputAction();
                this.startDas(slot, 'left', () => (actions.requestMove || actions.move)?.(-1), performance.now());
            }
        } else if (!leftPressed && prevLeft) {
            // Release
            if (fixedTickClaimed || this.fixedTickHeldActions[slot].has('left')) {
                this.releaseFixedTickAction(slot, 'left');
            }
            this.stopDas(slot, 'left');
        }

        // Handle right movement
        if (rightPressed && !prevRight) {
            seatPress = 'moveRight';
            // Initial press
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, 'right', 'move', 1);
                if (result.accepted) performanceMonitor.recordInputAction();
                this.stopDas(slot, 'right');
            } else if (actions.requestMove || actions.move) {
                (actions.requestMove || actions.move)(1);
                performanceMonitor.recordInputAction();
                this.startDas(slot, 'right', () => (actions.requestMove || actions.move)?.(1), performance.now());
            }
        } else if (!rightPressed && prevRight) {
            // Release
            if (fixedTickClaimed || this.fixedTickHeldActions[slot].has('right')) {
                this.releaseFixedTickAction(slot, 'right');
            }
            this.stopDas(slot, 'right');
        }

        prevState.moveLeft = leftPressed;
        prevState.moveRight = rightPressed;

        // Process soft drop (D-pad down or left stick Y)
        const downPressed = this.isButtonPressed(gamepad, config.softDrop)
            || this.isAxisPositive(gamepad, config.softDrop.axisPositive);
        const prevDown = prevState.softDrop || false;

        if (downPressed && !prevDown) {
            seatPress = 'softDrop';
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, 'down', 'softDrop', null);
                if (result.accepted) performanceMonitor.recordInputAction();
                this.stopDas(slot, 'down');
            } else if (actions.requestSoftDrop || actions.softDrop) {
                (actions.requestSoftDrop || actions.softDrop)();
                performanceMonitor.recordInputAction();
                this.startDas(slot, 'down', () => (actions.requestSoftDrop || actions.softDrop)?.(), performance.now());
            }
        } else if (!downPressed && prevDown) {
            if (fixedTickClaimed || this.fixedTickHeldActions[slot].has('down')) {
                this.releaseFixedTickAction(slot, 'down');
            }
            this.stopDas(slot, 'down');
        }

        prevState.softDrop = downPressed;

        // Process rotation buttons (edge-triggered)
        if (this.isButtonJustPressed(gamepad, config.rotateRight, prevState, 'rotateRight')) {
            seatPress = 'rotateRight';
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, null, 'rotate', 'right');
                if (result.accepted) performanceMonitor.recordInputAction();
            } else if (actions.requestRotate || actions.rotate) {
                (actions.requestRotate || actions.rotate)('right');
                performanceMonitor.recordInputAction();
            }
        }

        if (this.isButtonJustPressed(gamepad, config.rotateLeft, prevState, 'rotateLeft')) {
            seatPress = 'rotateLeft';
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, null, 'rotate', 'left');
                if (result.accepted) performanceMonitor.recordInputAction();
            } else if (actions.requestRotate || actions.rotate) {
                (actions.requestRotate || actions.rotate)('left');
                performanceMonitor.recordInputAction();
            }
        }

        if (this.isButtonJustPressed(gamepad, config.flip, prevState, 'flip')) {
            seatPress = 'flip';
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, null, 'rotate', 'flip');
                if (result.accepted) performanceMonitor.recordInputAction();
            } else if (actions.requestRotate || actions.rotate) {
                (actions.requestRotate || actions.rotate)('flip');
                performanceMonitor.recordInputAction();
            }
        }

        // Process hard drop (edge-triggered)
        if (this.isButtonJustPressed(gamepad, config.hardDrop, prevState, 'hardDrop')) {
            seatPress = 'hardDrop';
            if (fixedTickClaimed) {
                const result = this.pressFixedTickAction(slot, null, 'hardDrop', null);
                if (result.accepted) performanceMonitor.recordInputAction();
            } else if (actions.requestHardDrop || actions.hardDrop) {
                (actions.requestHardDrop || actions.hardDrop)();
                performanceMonitor.recordInputAction();
            }
        }
        if (seatPress) this.notifySeatPress(slot, seatPress);

        // Process pause (edge-triggered)
        if (this.waitingForStartRelease[slot]) {
            // Keep pause state in sync while ignoring the action
            prevState.pause = this.isButtonPressed(gamepad, config.pause);
            // Player 1's is let go with the settings button above; nothing else looks after these.
            if (slot !== 0 && !prevState.pause && !gamepad.buttons[BUTTON_MAP.START]?.pressed) {
                this.waitingForStartRelease[slot] = false;
            }
        } else if (this.isButtonJustPressed(gamepad, config.pause, prevState, 'pause')) {
            if (actions.pause) {
                actions.pause();
            }
        }
    }

    /**
     * Check if a button is currently pressed
     */
    isButtonPressed(gamepad, config) {
        if (!config || config.type !== 'button') return false;
        const button = gamepad.buttons[config.index];
        return button && button.pressed;
    }

    /**
     * Check if an axis is in the negative direction beyond deadzone
     */
    isAxisNegative(gamepad, axisIndex) {
        return this.stickAxisValue(gamepad, axisIndex) < 0;
    }

    /**
     * Check if an axis is in the positive direction beyond deadzone
     */
    isAxisPositive(gamepad, axisIndex) {
        return this.stickAxisValue(gamepad, axisIndex) > 0;
    }

    /**
     * One axis of a stick as play and the menus read it: 0 inside the deadzone, which is a
     * circle (the stick's distance from centre, not each axis alone), and 0 unless this is
     * the stick's stronger axis. A stick pushed left and a little down moved and soft-dropped
     * at once, and a diagonal in a menu moved focus twice (audit INPUT-14).
     * @param {Gamepad} gamepad
     * @param {number} axisIndex 0-1 left stick, 2-3 right stick (x, y)
     */
    stickAxisValue(gamepad, axisIndex) {
        if (!Number.isInteger(axisIndex) || axisIndex < 0) return 0;
        const axes = gamepad?.axes || [];
        const value = Number(axes[axisIndex]) || 0;
        const horizontal = axisIndex % 2 === 0;
        const other = Number(axes[horizontal ? axisIndex + 1 : axisIndex - 1]) || 0;
        if (Math.hypot(value, other) <= this.deadzone) return 0;
        // An exact diagonal reads as horizontal.
        const dominant = horizontal ? Math.abs(value) >= Math.abs(other) : Math.abs(value) > Math.abs(other);
        return dominant ? value : 0;
    }

    /**
     * Check if a button was just pressed (edge detection)
     */
    isButtonJustPressed(gamepad, config, prevState, stateKey) {
        const pressed = this.isButtonPressed(gamepad, config);
        const wasPressed = prevState[stateKey] || false;
        prevState[stateKey] = pressed;
        return pressed && !wasPressed;
    }

    /**
     * Start DAS (Delayed Auto Shift) for continuous movement
     */
    startDas(slot, direction, action, pressedAt = null) {
        this.dasActions[slot][direction] = action;
        beginHold(this.dasState[slot][direction], pressedAt);
    }

    /**
     * Process high-precision DAS timers on the poll loop
     */
    processDasTimers(slot, delta) {
        if (!this.gameActions || !this.enabled) return;
        if (this.isFixedTickPlayerClaimed(slot)) {
            this.clearDasTimers(slot);
            return;
        }

        const processDirection = (dir) => {
            const state = this.dasState[slot][dir];
            const action = this.dasActions[slot][dir];
            if (!state.active || !action) return;

            // For downward movement map to continuous softDrop, custom interval or 50ms default
            if (dir === 'down') {
                advanceSoftDrop(state, holdDelta(state, delta), {
                    softDropInterval: this.softDropInterval,
                    instantLimit: INSTANT_SOFT_DROP_REPEAT_LIMIT,
                }, action);
                return;
            }

            // For left/right movement
            advanceDas(state, holdDelta(state, delta), {
                dasDelay: this.dasDelay,
                dasInterval: this.dasInterval,
                instantLimit: INSTANT_DAS_REPEAT_LIMIT,
            }, action);
        };

        processDirection('left');
        processDirection('right');
        processDirection('down', true);
    }

    /**
     * Stop DAS for a specific direction
     */
    stopDas(slot, direction) {
        const state = this.dasState[slot][direction];
        if (state) {
            state.active = false;
        }
    }

    /**
     * Clear all DAS timers for a specific gamepad
     */
    clearDasTimers(slot) {
        this.stopDas(slot, 'left');
        this.stopDas(slot, 'right');
        this.stopDas(slot, 'down');
    }

    /**
     * Forget what the pads hold, on a switch between play and the menus. A repeat stops when its
     * release is seen, and with these states gone that release never comes: the repeats go with
     * them, or one drives the next run with nothing held.
     */
    forgetHeldInput() {
        this.clearAllDasTimers();
        for (let i = 0; i < this.previousStates.length; i++) {
            this.previousStates[i] = {};
        }
    }

    /**
     * Clear all DAS timers for all gamepads
     */
    clearAllDasTimers({ dropPhysicalLatches = false } = {}) {
        this.odysseyShowcaseControls?.reset();
        this.odysseyMapControls?.reset();
        this.odysseyCharmControls?.reset();
        this.clearFixedTickInput({ dropPhysicalLatches });
        for (let i = 0; i < this.gamepads.length; i++) {
            this.clearDasTimers(i);
        }
    }

    /**
     * Get the first connected gamepad (for simple use cases)
     * @returns {Gamepad|null} The first connected gamepad or null
     */
    getGamepad() {
        // Return the first connected gamepad
        const slot = this.connected.findIndex((isConnected) => isConnected);
        if (slot === -1) return null;

        const gamepad = this.gamepads[slot];
        if (!gamepad) return null;

        // Get fresh gamepad state from the browser API
        return readGamepads()?.[gamepad.index] || null;
    }

    /**
     * Get connection status
     */
    getConnectionStatus() {
        return {
            controller1: {
                connected: this.connected[0],
                name: this.gamepads[0]?.id || null,
                standard: this.gamepads[0] ? this.gamepads[0].mapping === 'standard' : null,
            },
            controller2: {
                connected: this.connected[1],
                name: this.gamepads[1]?.id || null,
                standard: this.gamepads[1] ? this.gamepads[1].mapping === 'standard' : null,
            },
            controller3: {
                connected: this.connected[2],
                name: this.gamepads[2]?.id || null,
                standard: this.gamepads[2] ? this.gamepads[2].mapping === 'standard' : null,
            },
            controller4: {
                connected: this.connected[3],
                name: this.gamepads[3]?.id || null,
                standard: this.gamepads[3] ? this.gamepads[3].mapping === 'standard' : null,
            },
        };
    }

    /**
     * Update DAS settings
     */
    updateDasSettings(dasDelay, dasInterval, softDropInterval = this.softDropInterval) {
        this.dasDelay = dasDelay;
        this.dasInterval = dasInterval;
        this.softDropInterval = softDropInterval;
    }

    /**
     * Update custom bindings for players
     * @param {Object} player1Bindings - Player 1 gamepad bindings
     * @param {Object} player2Bindings - Player 2 gamepad bindings
     */
    updateBindings(player1Bindings, player2Bindings, player3Bindings = null, player4Bindings = null) {
        this.customBindings[0] = player1Bindings;
        this.customBindings[1] = player2Bindings;
        this.customBindings[2] = player3Bindings;
        this.customBindings[3] = player4Bindings;
        this.bindingConfigCache.fill(null);
        console.log('[Gamepad] Updated custom bindings');
    }

    getGameplayBindingConfig(slot) {
        const bindings = this.customBindings[slot];
        if (!bindings) {
            this.bindingConfigCache[slot] = null;
            return DEFAULT_GAMEPAD_CONFIG;
        }

        const cached = this.bindingConfigCache[slot];
        let unchanged = cached?.source === bindings;
        if (unchanged) {
            for (const action of GAMEPLAY_BINDING_ACTIONS) {
                if (!Object.is(bindings[action], cached.values[action])) {
                    unchanged = false;
                    break;
                }
            }
        }
        if (unchanged) return cached.config;

        // Callers can mutate saved binding objects in place before saving. A
        // value snapshot keeps those edits live without allocating eight nested
        // configuration objects for each unchanged controller poll.
        const values = {};
        for (const action of GAMEPLAY_BINDING_ACTIONS) values[action] = bindings[action];
        const config = convertBindingsToConfig(values);
        this.bindingConfigCache[slot] = { source: bindings, values, config };
        return config;
    }

    /**
     * Update deadzone setting
     * @param {number} deadzone - New deadzone value (0-1)
     */
    get deadzone() {
        return this._deadzone;
    }

    set deadzone(value) {
        const number = Number(value);
        this._deadzone = Number.isFinite(number)
            ? Math.min(MAX_DEADZONE, Math.max(MIN_DEADZONE, number))
            : 0.25;
    }

    updateDeadzone(deadzone) {
        this.deadzone = deadzone;
        console.log('[Gamepad] Updated deadzone to', deadzone);
    }

    /**
     * Enable Serenity Mode gamepad input
     * @param {Object} callbacks - Callback functions for Serenity Mode actions
     */
    enableSerenityMode(callbacks) {
        this.serenityModeActive = true;
        this.serenityModeCallbacks = callbacks;
        console.log('[Gamepad] Serenity Mode enabled');
    }

    /**
     * Whether Serenity's pad shortcuts apply during play. The always-loaded Hub registers
     * them at startup, but they belong to Serenity Mode: everywhere else those buttons
     * play the game (Y rotates left, and used to open the Hub mid-run as well).
     * @returns {boolean}
     */
    serenityShortcutsLive() {
        if (!this.serenityModeActive || !this.serenityModeCallbacks) return false;
        const body = typeof document !== 'undefined' ? document.body : null;
        return Boolean(body?.classList?.contains?.('serenity-mode'));
    }

    getSerenityGamepadBindings() {
        const app = typeof window !== 'undefined' ? window : null;
        const savedBindings = app?.settingsManager?.get?.()?.serenityGamepadBindings
            || app?.settings?.serenityGamepadBindings
            || null;

        const cached = this.serenityBindingCache;
        if (cached?.source === savedBindings
            && (!savedBindings || ownBindingsMatch(savedBindings, cached))) {
            return cached.bindings;
        }

        const values = { ...savedBindings };
        const bindings = {
            ...DEFAULT_SERENITY_GAMEPAD_BINDINGS,
            ...values,
        };
        this.serenityBindingCache = {
            source: savedBindings,
            values,
            bindings,
            keyCount: Reflect.ownKeys(values).length,
        };
        return bindings;
    }

    isSerenityButtonPressed(gamepad, bindings, action) {
        const buttonIndex = bindings[action];
        const button = Number.isInteger(buttonIndex) ? gamepad.buttons[buttonIndex] : null;
        return button ? button.pressed === true || button.value > 0.3 : false;
    }

    /**
     * Disable Serenity Mode gamepad input
     */
    disableSerenityMode() {
        this.serenityModeActive = false;
        this.serenityModeCallbacks = null;
        console.log('[Gamepad] Serenity Mode disabled');
    }

    /** @param {((direction: number) => boolean)|null} step RB / LB in play (src/ui/theme-keys.js) */
    setThemeStepper(step) {
        this.themeStepper = step;
    }

    /**
     * RB the next theme, LB the previous, unless a game control is bound there. They keep the
     * menu's last state of the shoulders: a press begun in Settings (where they change tabs)
     * does not step the theme when Settings closes under it.
     */
    processThemeStepInput(gamepad, slot) {
        if (!this.themeStepper) return;
        const prevState = this.previousStates[slot];
        const bound = new Set(Object.values(this.getGameplayBindingConfig(slot)).map((binding) => binding.index));
        const shoulders = [[BUTTON_MAP.RB, 'menuRB', 1], [BUTTON_MAP.LB, 'menuLB', -1]];
        for (const [index, stateKey, direction] of shoulders) {
            const pressed = !bound.has(index) && Boolean(gamepad.buttons[index]?.pressed);
            if (pressed && !prevState[stateKey]) this.themeStepper(direction);
            prevState[stateKey] = pressed;
        }
    }

    /**
     * R3 in play opens the mode's overview, as Tab does on the keyboard (online versus: the
     * scoreboard). One handler at a time; null clears it. Infinity's R3 (a look around the
     * tower) is its exploration, which does not use this.
     * @param {(() => void)|null} handler
     * @returns {() => void} releases the handler (if it is still the one set)
     */
    setInfoButtonHandler(handler) {
        const set = typeof handler === 'function' ? handler : null;
        this.infoButtonHandler = set;
        return () => {
            if (set && this.infoButtonHandler === set) this.infoButtonHandler = null;
        };
    }

    /**
     * Enable Exploration Mode (Infinity: the right stick looks around the tower).
     * @param {{onStick?: (value: number, options: {held: boolean, index: number}) => void,
     *   onGameInput?: () => void, isExploring?: () => boolean}} callbacks
     */
    enableExplorationMode(callbacks) {
        this.explorationCallbacks = callbacks;
        console.log('[Gamepad] Exploration Mode enabled');
    }

    disableExplorationMode() {
        this.explorationCallbacks = null;
        this.previousStates?.forEach?.((state) => {
            if (!state) return;
            state.explorationGameInput = false;
            state.explorationLatch = false;
        });
        console.log('[Gamepad] Exploration Mode disabled');
    }

    /**
     * Process Serenity Mode specific gamepad input
     */
    processSerenityModeInput(gamepad, slot) {
        // Only allow first gamepad to control Serenity Mode
        if (slot !== 0 || !this.serenityModeCallbacks) return;

        // Don't process Serenity input if menu navigation is active (e.g., settings open),
        // unless the Hub is open above that menu: it owns the pad then, and the early return
        // left every button dead until a mouse closed it.
        if (this.menuNavigationEnabled && this.serenityModeCallbacks.isHubOpen?.() !== true) {
            // Log this to debug - this might be why SELECT doesn't work
            const selectPressed = gamepad.buttons[BUTTON_MAP.SELECT]?.pressed;
            if (selectPressed) {
                console.log('[Gamepad] SELECT pressed but menuNavigationEnabled=true, skipping Serenity input!');
            }
            return;
        }

        const prevState = this.previousStates[slot];
        const callbacks = this.serenityModeCallbacks;
        const bindings = this.getSerenityGamepadBindings();
        // While the Hub is open LB and RB are its tabs: an action bound to a shoulder waits. Its
        // press is still recorded (rawActive), so it does not fire as the Hub closes under it.
        const hubTabsOpen = callbacks.isHubOpen?.() === true;
        const heldForHub = (action) => hubTabsOpen && HUB_TAB_BUTTONS.has(bindings[action]);
        const rawActive = (action) => this.isSerenityButtonPressed(gamepad, bindings, action);
        const buttonActive = (action) => !heldForHub(action) && rawActive(action);

        // Resting (Serenity's rest timer has dimmed the screen): any button only wakes it, and
        // nothing else acts until every button is let go.
        const anyPressed = Array.from(gamepad.buttons || []).some((button) => button?.pressed);
        if (callbacks.controlsOpen?.()) {
            const close = rawActive('closeHub') || rawActive('confirmSelection') || rawActive('toggleControlHints');
            if (close && !prevState.serenityCardClose && !prevState.serenityToggleControlHints) callbacks.toggleHints?.();
            prevState.serenityCardClose = close;
            prevState.serenityToggleControlHints = rawActive('toggleControlHints');
            const scroll = this.stickAxisValue(gamepad, AXIS_MAP.RIGHT_STICK_Y);
            if (scroll) callbacks.scrollControls?.(scroll * MENU_SCROLL_PX);
            this._serenityHeldAfterWake = true;
            return;
        }
        prevState.serenityCardClose = false;
        if (callbacks.isResting?.()) {
            if (anyPressed && !prevState.serenityRestWake) callbacks.wakeFromRest?.();
            prevState.serenityRestWake = anyPressed;
            this._serenityHeldAfterWake = true;
            return;
        }
        if (this._serenityHeldAfterWake) {
            if (anyPressed) return;
            this._serenityHeldAfterWake = false;
        }
        prevState.serenityRestWake = anyPressed;
        const onButtonPress = (action, stateKey, handler) => {
            const pressed = rawActive(action);
            if (pressed && !prevState[stateKey] && !heldForHub(action)) {
                handler();
            }
            prevState[stateKey] = pressed;
            return pressed;
        };

        // The Hub's button (View unless rebound) opens and closes it: one press, one toggle,
        // whichever route saw it (play, a menu, the open Hub share the cooldown).
        const hubTogglePressed = rawActive('toggleHub');
        if (hubTogglePressed && !prevState.serenityToggleHub && !heldForHub('toggleHub')) this.toggleSerenityHub();
        prevState.serenityToggleHub = hubTogglePressed;

        onButtonPress('toggleBreathing', 'serenityToggleBreathing', () => {
            callbacks.toggleBreathing?.();
        });

        onButtonPress('randomTheme', 'serenityRandomTheme', () => {
            callbacks.randomTheme?.();
        });

        onButtonPress('toggleFullscreen', 'serenityToggleFullscreen', () => {
            if (!this.explorationCallbacks) {
                callbacks.toggleFullscreen?.();
            }
        });

        onButtonPress('toggleControlHints', 'serenityToggleControlHints', () => {
            callbacks.toggleHints?.();
        });

        // The song buttons change the song with the Hub closed; in the Hub they do nothing.
        onButtonPress('previousTrack', 'serenityPreviousTrack', () => {
            if (!callbacks.isHubOpen?.()) callbacks.previousTrack?.();
        });

        onButtonPress('nextTrack', 'serenityNextTrack', () => {
            if (!callbacks.isHubOpen?.()) callbacks.nextTrack?.();
        });

        // LB and RB switch the open Hub's tabs, as they switch Settings' and Records'.
        const lbPressed = Boolean(gamepad.buttons[BUTTON_MAP.LB]?.pressed);
        const rbPressed = Boolean(gamepad.buttons[BUTTON_MAP.RB]?.pressed);
        if (hubTabsOpen && lbPressed && !prevState.serenityHubLB) callbacks.switchTabLeft?.();
        if (hubTabsOpen && rbPressed && !prevState.serenityHubRB) callbacks.switchTabRight?.();
        prevState.serenityHubLB = lbPressed;
        prevState.serenityHubRB = rbPressed;

        const hubOpen = callbacks.isHubOpen?.() === true;
        // The Hub's four directions: the D-pad (its Serenity bindings) and the left stick.
        const directions = [
            ['up', buttonActive('previousBreathingTechnique') || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_Y)],
            ['down', buttonActive('nextBreathingTechnique') || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_Y)],
            ['left', buttonActive('navigateLeft') || this.isAxisNegative(gamepad, AXIS_MAP.LEFT_STICK_X)],
            ['right', buttonActive('navigateRight') || this.isAxisPositive(gamepad, AXIS_MAP.LEFT_STICK_X)],
        ];

        // The left stick reaches the dock without taking the D-pad's world shortcuts away.
        // Once inside, either moves focus. Latch the same directions in both states so a
        // press that leaves a surface cannot also change the world behind it.
        const navigating = !hubOpen && callbacks.isNavigating?.();
        if (hubOpen || navigating) {
            prevState.serenityPreviousBreathingTechnique = buttonActive('previousBreathingTechnique');
            prevState.serenityNextBreathingTechnique = buttonActive('nextBreathingTechnique');
        } else {
            onButtonPress('previousBreathingTechnique', 'serenityPreviousBreathingTechnique', () => {
                callbacks.previousBreathingTechnique?.();
            });
            onButtonPress('nextBreathingTechnique', 'serenityNextBreathingTechnique', () => {
                callbacks.nextBreathingTechnique?.();
            });
        }

        if (buttonActive('volumeDown')) {
            callbacks.volumeDown?.();
        }

        if (buttonActive('volumeUp')) {
            callbacks.volumeUp?.();
        }

        // Hub-specific controls (only when hub is open)
        if (hubOpen) {
            onButtonPress('confirmSelection', 'serenityConfirmSelection', () => {
                callbacks.confirmSelection?.();
            });

            onButtonPress('closeHub', 'serenityCloseHub', () => {
                callbacks.closeHub?.();
            });

            // Start (Settings' button) still reaches Settings: the Hub gives way to it, as
            // Settings' own Serenity Hub button gives way to the Hub. It closes without
            // resuming play, so no frame of play runs between the two. It used to do nothing.
            const settingsButton = this.getSerenityGamepadBindings().openSettings;
            const startPressed = Number.isInteger(settingsButton) && Boolean(gamepad.buttons[settingsButton]?.pressed);
            if (startPressed && !prevState.serenityHubStart && callbacks.isHubOpen?.() === true
                && !heldForHub('openSettings')) {
                if (typeof callbacks.closeForSettings === 'function') callbacks.closeForSettings();
                else callbacks.closeHub?.();
                if (callbacks.isHubOpen?.() !== true) {
                    this.hubToggledAt = performance.now();
                    // A handoff, not a rapid toggle: inside the debounce of the Start that opened
                    // Settings (before View swapped it for the Hub), the Hub closed and Settings
                    // never opened, leaving the game paused with nothing on screen.
                    this._toggleCooldown = false;
                    this.toggleSettings(slot);
                }
            }
            prevState.serenityHubStart = startPressed;

            // The directions walk the Hub; held, they repeat as the menus do (a long theme
            // grid took one press per card).
            for (const [direction, pressed] of directions) {
                const key = `serenityHub_${direction}`;
                if (this.menuDirectionFires(slot, key, pressed, Boolean(prevState[key]), this.hubRepeat)) {
                    callbacks.navigate?.(direction);
                }
                prevState[key] = pressed;
            }

            // Right stick for scrolling
            const rightStickY = this.stickAxisValue(gamepad, AXIS_MAP.RIGHT_STICK_Y);
            if (rightStickY) {
                callbacks.scrollContent?.(rightStickY * MENU_SCROLL_PX);
            }
            // A press that closes the Hub must not also reach the session behind it.
            prevState.serenitySessionPrimary = rawActive('confirmSelection');
            prevState.serenitySessionBack = rawActive('closeHub');
            prevState.serenityWorldLeft = rawActive('navigateLeft');
            prevState.serenityWorldRight = rawActive('navigateRight');
        } else {
            // With the Hub closed, A and B belong to a Sukha session: A breathes in during an open
            // hold (or pauses), B asks to end; on the session screens they press and step back.
            // With no session, A touches the world.
            onButtonPress('confirmSelection', 'serenitySessionPrimary', () => {
                callbacks.sessionPrimary?.();
            });
            onButtonPress('closeHub', 'serenitySessionBack', () => {
                callbacks.sessionBack?.();
            });
            // The D-pad's left and right change the theme (or, in a practice, its world).
            onButtonPress('navigateLeft', 'serenityWorldLeft', () => {
                if (!navigating) callbacks.stepWorld?.(-1);
            });
            onButtonPress('navigateRight', 'serenityWorldRight', () => {
                if (!navigating) callbacks.stepWorld?.(1);
            });
            prevState.serenityConfirmSelection = buttonActive('confirmSelection');
            prevState.serenityCloseHub = buttonActive('closeHub');
            prevState.serenityHubStart = buttonActive('openSettings');
            for (const [direction, pressed] of directions) {
                const stateKey = `serenityHub_${direction}`;
                const stick = direction === 'up' || direction === 'down' ? AXIS_MAP.LEFT_STICK_Y : AXIS_MAP.LEFT_STICK_X;
                if (pressed && !prevState[stateKey] && (navigating || this.stickAxisValue(gamepad, stick))) {
                    callbacks.moveDock?.(direction);
                }
                prevState[stateKey] = pressed;
            }
            if (this.hubRepeat[slot] && Object.keys(this.hubRepeat[slot]).length) this.hubRepeat[slot] = {};
        }
    }

    /**
     * Cleanup
     */
    destroy() {
        clearTimeout(this.menuFocusTimer);
        this.menuFocusTimer = null;
        this.menuNavigationEnabled = false;
        clearTimeout(this._toggleCooldownTimer);
        this._toggleCooldownTimer = null;
        this._toggleCooldown = false;
        this.disable();
        this.clearFixedTickInput({ dropPhysicalLatches: true });
        this.fixedTickInputAdapter = null;
        this.seatPressListener = null;
        this.disableSerenityMode();
        this.bindingConfigCache.fill(null);
        this.serenityBindingCache = null;
        window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
        window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
        window.removeEventListener('blur', this.handleWindowBlur);
        window.removeEventListener('focus', this.handleWindowFocus);
        document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        this.isInitialized = false;
        this.awaitingForeground = false;
        console.log('[Gamepad] Controller manager destroyed');
    }
}
